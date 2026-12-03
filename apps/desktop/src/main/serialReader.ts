/**
 * Camera reading in the main process: loads the bundled ONNX model once, on first use, and reads
 * the line pictures the page sends. The heavy work stays here, never in the page.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, nativeImage } from 'electron';
import type { ReadSerialResult } from '../../../web/src/desktop/bridge';
import { describeError, logger } from '../log';
import {
  BadImageError,
  checkLineImage,
  dictionaryPathFor,
  SerialRecognizer,
  type LineImage,
  type SerialReading,
} from '../ocr/recognizer';

/**
 * Installed: <resources>/ocr/rec.onnx (electron-builder extraResources; a native library cannot
 * read from inside the asar archive). Development: build/ocr/rec.onnx, copied by `npm run build`.
 * Its character list dict.txt sits next to it (checked when the model loads).
 */
export const modelPath = () =>
  app.isPackaged
    ? join(process.resourcesPath, 'ocr', 'rec.onnx')
    : join(app.getAppPath(), 'build', 'ocr', 'rec.onnx');

const log = logger('camera');
let recognizer: Promise<SerialRecognizer> | undefined;

/** The model and its character list are both there (the list is checked when the model loads). */
export const cameraReaderAvailable = () =>
  existsSync(modelPath()) && existsSync(dictionaryPathFor(modelPath()));

/** How many of the latest readings are kept for review (a picture and a note each). */
const REVIEW_KEEP = 400;

/**
 * Keeps the picture the model was given, and what it read, in <app data>/camera-debug. A wrong
 * reading can then be looked at: was the line badly framed, or did the model misread a good one?
 * Never throws: this is a convenience, not part of reading.
 */
function keepForReview(img: LineImage, reading: SerialReading, context?: unknown): void {
  try {
    const dir = join(app.getPath('userData'), 'camera-debug');
    mkdirSync(dir, { recursive: true });
    const pixels = img.width * img.height;
    const bgra = Buffer.alloc(pixels * 4);
    for (let i = 0; i < pixels; i++) {
      const p = i * 4;
      bgra[p] = img.data[p + 2]!;
      bgra[p + 1] = img.data[p + 1]!;
      bgra[p + 2] = img.data[p]!;
      bgra[p + 3] = 255;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const png = nativeImage.createFromBitmap(bgra, { width: img.width, height: img.height });
    writeFileSync(join(dir, `${stamp}.png`), png.toPNG());
    // The whole guide box, when the page sent one (a JPEG data URL of a sensible size).
    const jpeg = 'data:image/jpeg;base64,';
    if (typeof context === 'string' && context.startsWith(jpeg) && context.length < 3_000_000) {
      writeFileSync(
        join(dir, `${stamp}-box.jpg`),
        Buffer.from(context.slice(jpeg.length), 'base64'),
      );
    }
    writeFileSync(
      join(dir, `${stamp}.txt`),
      `read: ${reading.raw}\nshown: ${reading.text}\nconfidence: ${reading.confidence.toFixed(3)}\n` +
        `picture: ${img.width}x${img.height}\n`,
    );
    const old = readdirSync(dir)
      .sort()
      .slice(0, -REVIEW_KEEP * 2);
    for (const f of old) rmSync(join(dir, f), { force: true });
  } catch (e) {
    log.warn(`could not keep the reading for review: ${describeError(e)}`);
  }
}

export async function readSerial(
  image: unknown,
  line: 1 | 2 = 1,
  context?: unknown,
): Promise<ReadSerialResult> {
  try {
    checkLineImage(image);
  } catch (e) {
    if (e instanceof BadImageError) return { ok: false, reason: 'bad-image' };
    throw e;
  }
  if (!cameraReaderAvailable()) return { ok: false, reason: 'model-missing' };
  try {
    recognizer ??= SerialRecognizer.load(modelPath()).catch((e: unknown) => {
      // Usually a missing DLL (onnxruntime needs the Visual C++ runtime) or a bad model file.
      log.error(`the camera model could not be loaded from ${modelPath()}: ${describeError(e)}`);
      throw e;
    });
    const r = await recognizer;
    const reading = await r.read(image, line);
    keepForReview(image, reading, context);
    return { ok: true, ...reading };
  } catch (e) {
    recognizer = undefined; // try loading again next time
    log.error(`camera reading failed: ${describeError(e)}`);
    return { ok: false, reason: 'failed' };
  }
}
