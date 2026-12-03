import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { useI18n } from '../../hooks/useI18n';
import { desktopBridge } from '../../desktop/bridge';
import type { MessageKey } from '../../i18n';
import { guideRect, lineSize } from './cameraGeometry';
import { findFirstLine, type FindOptions } from './lineFinder';
import { MIN_AGREEMENT, voteReadings, type FrameReading } from './readingVote';

export interface CameraReading {
  text: string;
  /** False: the reading does not fit the line's pattern; the operator is warned to check it. */
  matchesPattern: boolean;
  /** True: the frames did not agree well; the operator is warned the camera was not sure. */
  unsure: boolean;
}

interface LinePicture {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * The same line is cut three ways per frame (snug, usual, roomy): the model's reading shifts a
 * little with the margin, so the three readings vote together and one unlucky cut does not decide.
 */
const CUTS: readonly FindOptions[] = [
  { padX: 0.1, extendMax: 0.3 },
  { padX: 0.2, extendMax: 0.5 },
  { padX: 0.35, extendMax: 1.0 },
];

/** Frames read per capture, and the pause between them (about a second and a half in all). */
const FRAMES = 10;
const FRAME_GAP_MS = 100;

interface Props {
  /** Which engraved line is being read: 1 = the serial, 2 = the line under it. One line per capture. */
  line: 1 | 2;
  onRead: (reading: CameraReading) => void;
  onClose: () => void;
}

type Status = 'starting' | 'live' | 'reading';

/** The part of the video inside `rect`, drawn 48 pixels high for the model. */
function cutLine(
  video: HTMLVideoElement,
  rect: { x: number; y: number; width: number; height: number },
): LinePicture | null {
  const line = lineSize(rect.width, rect.height);
  const canvas = document.createElement('canvas');
  canvas.width = line.width;
  canvas.height = line.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(video, rect.x, rect.y, rect.width, rect.height, 0, 0, line.width, line.height);
  return {
    width: line.width,
    height: line.height,
    data: ctx.getImageData(0, 0, line.width, line.height).data,
  };
}

/**
 * One frame: the first line of text inside the guide box, cut each way in CUTS and sized for the
 * model. If no text is found, the whole box is read, as before.
 */
function grabLine(video: HTMLVideoElement, withPreview = false) {
  if (!video.videoWidth) return null;
  const box = guideRect(video.videoWidth, video.videoHeight);
  const probe = document.createElement('canvas');
  probe.width = box.width;
  probe.height = box.height;
  const probeCtx = probe.getContext('2d', { willReadFrequently: true });
  if (!probeCtx) return null;
  probeCtx.drawImage(video, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
  const pixels = probeCtx.getImageData(0, 0, box.width, box.height);
  const pictures: LinePicture[] = [];
  let usual: ReturnType<typeof findFirstLine> = null;
  for (const [i, cut] of CUTS.entries()) {
    const found = findFirstLine(pixels, cut);
    if (i === 1) usual = found;
    const picture = cutLine(
      video,
      found ? { ...found, x: box.x + found.x, y: box.y + found.y } : box,
    );
    if (picture) pictures.push(picture);
  }
  // For review only: the whole guide box with the usual cut outlined.
  let preview: string | undefined;
  if (withPreview) {
    probeCtx.strokeStyle = 'red';
    probeCtx.lineWidth = 3;
    if (usual) probeCtx.strokeRect(usual.x, usual.y, usual.width, usual.height);
    preview = probe.toDataURL('image/jpeg', 0.85);
  }
  return { pictures, preview };
}

/** Live camera, a guide box to place the engraving in, and one capture that reads the serial. */
export function CameraCapture({ line, onRead, onClose }: Props) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<Status>('starting');
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [done, setDone] = useState(0);

  // (Re)opens the chosen camera; the first time, the system's default one.
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | undefined;
    (async () => {
      try {
        const video: MediaTrackConstraints = {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        };
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
        if (cancelled) return stream.getTracks().forEach((tr) => tr.stop());
        const el = videoRef.current;
        if (el) {
          el.srcObject = stream;
          await el.play().catch(() => undefined);
        }
        // Camera names are only given once the camera has been allowed.
        const all = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === 'videoinput',
        );
        if (cancelled) return;
        setDevices(all);
        setDeviceId((cur) => cur ?? stream?.getVideoTracks()[0]?.getSettings().deviceId);
        setProblem(null);
        setStatus('live');
      } catch (e) {
        if (cancelled) return;
        const name = e instanceof DOMException ? e.name : '';
        setProblem(name === 'NotFoundError' ? 'camera.none' : 'camera.denied');
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [deviceId]);

  // One capture reads FRAMES frames while the operator holds still, and the readings vote: a slip
  // on one frame is outvoted by the others.
  const capture = useCallback(async () => {
    const bridge = desktopBridge();
    if (!videoRef.current?.videoWidth || !bridge || status !== 'live') return;
    setStatus('reading');
    setProblem(null);
    setDone(0);
    const reads: FrameReading[] = [];
    let failure: MessageKey = 'camera.readFailed';
    for (let i = 0; i < FRAMES; i++) {
      const video = videoRef.current;
      if (!video) return; // the camera was closed meanwhile
      const frame = grabLine(video, i === 0);
      for (const [n, picture] of (frame?.pictures ?? []).entries()) {
        try {
          const r = await bridge.readSerial(picture, line, n === 0 ? frame?.preview : undefined);
          if (r.ok) {
            reads.push({
              text: r.text,
              confidence: r.confidence,
              matchesPattern: r.matchesPattern,
            });
          } else if (r.reason === 'model-missing') {
            failure = 'camera.modelMissing';
            break;
          }
        } catch {
          // this cut is skipped
        }
      }
      if (failure === 'camera.modelMissing') break;
      setDone(i + 1);
      await new Promise((resolve) => setTimeout(resolve, FRAME_GAP_MS));
    }
    const voted = voteReadings(reads);
    if (!voted) {
      setProblem(failure);
      setStatus('live');
      return;
    }
    onRead({
      text: voted.text,
      matchesPattern: voted.matchesPattern,
      unsure: voted.agreement < MIN_AGREEMENT,
    });
  }, [status, line, onRead]);

  // The space bar captures, unless the operator is typing or on a control that uses space itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      e.preventDefault();
      void capture();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [capture]);

  const box = size ? guideRect(size.w, size.h) : null;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <section aria-labelledby="camera-title" className="space-y-3 rounded-lg border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="camera-title" className="text-lg font-bold">
          {t('camera.title')}
        </h2>
        <Button variant="secondary" onClick={onClose} className="min-h-10">
          {t('camera.close')}
        </Button>
      </div>

      {devices.length > 1 && (
        <div>
          <label htmlFor="camera-select" className="block text-sm font-semibold">
            {t('camera.select')}
          </label>
          <select
            id="camera-select"
            value={deviceId ?? ''}
            onChange={(e) => {
              setStatus('starting');
              setSize(null);
              setDeviceId(e.target.value);
            }}
            disabled={status === 'reading'}
            className="mt-1 min-h-touch w-full rounded-md border border-line bg-surface px-3 text-base"
          >
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `${t('camera.title')} ${i + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}

      <div
        className="relative w-full overflow-hidden rounded-md bg-black"
        style={{ aspectRatio: size ? `${size.w} / ${size.h}` : '16 / 9' }}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          onLoadedMetadata={(e) =>
            setSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })
          }
          className="absolute inset-0 h-full w-full object-fill"
        />
        {box && size && (
          <div
            aria-hidden="true"
            data-testid="camera-guide"
            className="absolute rounded border-4 border-action"
            style={{
              left: pct(box.x, size.w),
              top: pct(box.y, size.h),
              width: pct(box.width, size.w),
              height: pct(box.height, size.h),
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.5)',
            }}
          />
        )}
        {status !== 'live' && !problem && (
          <p
            role="status"
            className="absolute inset-0 flex items-center justify-center gap-3 bg-black/60 text-lg font-semibold text-white"
          >
            <span
              aria-hidden="true"
              className="inline-block size-6 animate-spin rounded-full border-4 border-white border-t-transparent"
            />
            {status === 'reading'
              ? t('camera.holdStill', { done, total: FRAMES })
              : t('camera.starting')}
          </p>
        )}
      </div>

      {problem ? (
        <p role="alert" className="font-semibold text-danger">
          {t(problem)}
        </p>
      ) : (
        <p className="text-sm text-ink-muted">
          {t(line === 2 ? 'camera.guideHint2' : 'camera.guideHint')}
        </p>
      )}

      <Button
        onClick={() => void capture()}
        disabled={status !== 'live'}
        className="min-h-14 w-full text-lg"
      >
        {t('camera.capture')}
      </Button>
    </section>
  );
}
