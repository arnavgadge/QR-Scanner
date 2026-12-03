/**
 * Reads a serial line from a picture with the bundled ONNX recognition model (PaddleOCR
 * PP-OCRv5 mobile recognition, fine-tuned on dot-peen engravings), entirely on this computer.
 *
 * Model input: float32 [1, 3, 48, 320], BGR channel order, (x / 255 - 0.5) / 0.5, the line
 * resized to height 48 (width at most 320) and right-padded with 0. Output: CTC probabilities
 * [1, T, 37]; index 0 is the blank, then the characters 0-9 A-Z in order (ml/.../dict.txt).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { applySecondLinePattern, applySerialPattern } from './serialPattern';

export const MODEL_HEIGHT = 48;
export const MODEL_WIDTH = 320;
export const CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * The model's character list (one character per line, the training dict.txt) must be exactly
 * CHARSET: a model retrained with another alphabet would otherwise read wrong characters silently.
 * scripts/build-main.mjs runs the same check at build time.
 */
export function dictionaryMatches(dictText: string): boolean {
  const lines = dictText.replace(/\r/g, '').split('\n');
  if (lines[lines.length - 1] === '') lines.pop(); // the file's final newline
  return lines.join('') === CHARSET && lines.every((l) => l.length === 1);
}

/** dict.txt sits next to rec.onnx (build/ocr in development, resources/ocr when installed). */
export const dictionaryPathFor = (modelPath: string) => join(dirname(modelPath), 'dict.txt');

/** A line picture already resized to MODEL_HEIGHT rows (the page does this on a canvas). */
export interface LineImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel, row by row. */
  data: ArrayLike<number>;
}

export class BadImageError extends Error {}

/** Checks what arrives from the page; it is untrusted input. */
export function checkLineImage(img: unknown): asserts img is LineImage {
  const i = img as Partial<LineImage> | null;
  if (
    !i ||
    !Number.isInteger(i.width) ||
    !Number.isInteger(i.height) ||
    i.height !== MODEL_HEIGHT ||
    i.width! < 8 ||
    i.width! > MODEL_WIDTH ||
    !i.data ||
    typeof i.data.length !== 'number' ||
    i.data.length !== i.width! * i.height! * 4
  ) {
    throw new BadImageError(
      `expected an RGBA picture ${MODEL_HEIGHT} pixels high and 8-${MODEL_WIDTH} wide`,
    );
  }
}

/** RGBA picture -> model input (BGR, normalised to [-1, 1], right-padded with 0). */
export function prepareInput(img: LineImage): Float32Array {
  checkLineImage(img);
  const plane = MODEL_HEIGHT * MODEL_WIDTH;
  const out = new Float32Array(3 * plane);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const p = (y * img.width + x) * 4;
      const o = y * MODEL_WIDTH + x;
      out[o] = (img.data[p + 2]! / 255 - 0.5) / 0.5; // B
      out[plane + o] = (img.data[p + 1]! / 255 - 0.5) / 0.5; // G
      out[2 * plane + o] = (img.data[p]! / 255 - 0.5) / 0.5; // R
    }
  }
  return out;
}

export interface Decoded {
  text: string;
  /** Mean probability of the characters that were kept (0 when nothing was read). */
  confidence: number;
}

/** Greedy CTC decoding: best class per step, repeats collapsed, blanks (index 0) removed. */
export function ctcDecode(probs: ArrayLike<number>, steps: number, classes: number): Decoded {
  let text = '';
  let sum = 0;
  let kept = 0;
  let previous = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    for (let c = 1; c < classes; c++) {
      if (probs[t * classes + c]! > probs[t * classes + best]!) best = c;
    }
    if (best !== 0 && best !== previous) {
      const ch = CHARSET[best - 1];
      if (ch !== undefined) {
        text += ch;
        sum += probs[t * classes + best]!;
        kept++;
      }
    }
    previous = best;
  }
  return { text, confidence: kept === 0 ? 0 : sum / kept };
}

export interface SerialReading {
  /** The serial to show (after the silent look-alike correction). */
  text: string;
  /** What the model read, before correction. */
  raw: string;
  confidence: number;
  corrected: boolean;
  /** Fits the serial pattern; when false the operator is warned to check it. */
  matchesPattern: boolean;
}

interface Session {
  inputNames: readonly string[];
  run(
    feeds: Record<string, unknown>,
  ): Promise<Record<string, { data: ArrayLike<number>; dims: readonly number[] }>>;
}

/** One loaded model. Created once; `read` calls are queued so the CPU is never shared. */
export class SerialRecognizer {
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly session: Session,
    private readonly makeTensor: (data: Float32Array, dims: number[]) => unknown,
  ) {}

  static async load(modelPath: string): Promise<SerialRecognizer> {
    const dictPath = dictionaryPathFor(modelPath);
    let dict: string;
    try {
      dict = readFileSync(dictPath, 'utf8');
    } catch (e) {
      throw new Error(`the model's character list is missing: ${dictPath}`, { cause: e });
    }
    if (!dictionaryMatches(dict)) {
      throw new Error(
        `the model's character list (${dictPath}) does not match the app's (${CHARSET})`,
      );
    }
    // Loaded here, not at the top: the pure functions above work (and are tested) without the
    // native module.
    const ort = await import('onnxruntime-node');
    const session = (await ort.InferenceSession.create(modelPath, {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all',
      // Errors only: the converted model triggers dozens of harmless "unused initializer" warnings.
      logSeverityLevel: 3,
    })) as unknown as Session;
    return new SerialRecognizer(session, (data, dims) => new ort.Tensor('float32', data, dims));
  }

  /** `line` 1 is the serial; 2 is the second engraved line (its own pattern). */
  read(img: LineImage, line: 1 | 2 = 1): Promise<SerialReading> {
    const run = this.queue.then(() => this.readNow(img, line));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async readNow(img: LineImage, line: 1 | 2): Promise<SerialReading> {
    const input = prepareInput(img);
    const tensor = this.makeTensor(input, [1, 3, MODEL_HEIGHT, MODEL_WIDTH]);
    const outputs = await this.session.run({ [this.session.inputNames[0]!]: tensor });
    const out = Object.values(outputs)[0]!;
    const [, steps, classes] = out.dims as [number, number, number];
    const decoded = ctcDecode(out.data, steps, classes);
    const pattern = (line === 2 ? applySecondLinePattern : applySerialPattern)(decoded.text);
    return {
      text: pattern.text,
      raw: decoded.text,
      confidence: decoded.confidence,
      corrected: pattern.corrected,
      matchesPattern: pattern.matches,
    };
  }
}
