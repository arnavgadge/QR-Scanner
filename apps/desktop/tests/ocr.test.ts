import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BadImageError,
  CHARSET,
  ctcDecode,
  dictionaryMatches,
  MODEL_HEIGHT,
  MODEL_WIDTH,
  prepareInput,
  SerialRecognizer,
  type LineImage,
} from '../src/ocr/recognizer';
import { applySecondLinePattern, applySerialPattern } from '../src/ocr/serialPattern';
import { guideRect, lineSize } from '../../web/src/features/operator/cameraGeometry';
import { findFirstLine, findLines } from '../../web/src/features/operator/lineFinder';
import { MIN_AGREEMENT, voteReadings } from '../../web/src/features/operator/readingVote';

describe('serial pattern correction', () => {
  it('leaves a correct serial alone', () => {
    expect(applySerialPattern('10WAG18718J25')).toEqual({
      text: '10WAG18718J25',
      corrected: false,
      matches: true,
    });
  });

  it('silently fixes look-alikes in digit and letter positions', () => {
    // O for 0 (digit positions), 0 for O and 6 for G (letter positions)
    expect(applySerialPattern('1OWA618718J25')).toMatchObject({
      text: '10WAG18718J25',
      corrected: true,
      matches: true,
    });
    expect(applySerialPattern('O8WAR21218J26')).toMatchObject({
      text: '08WAR21218J26',
      corrected: true,
      matches: true,
    });
  });

  it('flags what it cannot fix, and does not touch it', () => {
    // position 2 must be W, and X has no obvious look-alike there
    expect(applySerialPattern('10XAG18718J25')).toEqual({
      text: '10XAG18718J25',
      corrected: false,
      matches: false,
    });
  });

  it('does not guess positions for a reading of the wrong length', () => {
    expect(applySerialPattern('10WAG1871')).toEqual({
      text: '10WAG1871',
      corrected: false,
      matches: false,
    });
    expect(applySerialPattern('')).toMatchObject({ matches: false });
  });

  it('drops one stray stroke at either end (the edge of the part) when that makes it fit', () => {
    expect(applySerialPattern('08WBM05618K261')).toEqual({
      text: '08WBM05618K26',
      corrected: true,
      matches: true,
    });
    expect(applySerialPattern('108WBM05618K26')).toMatchObject({
      text: '08WBM05618K26',
      matches: true,
    });
    // not a stroke-like character, or trimming does not make it fit: left alone
    expect(applySerialPattern('08WBM05618K26X')).toMatchObject({ matches: false });
    expect(applySerialPattern('18WBM05618K26')).toMatchObject({
      text: '18WBM05618K26',
      matches: true,
    });
    expect(applySerialPattern('1WBM05618K2601')).toMatchObject({ matches: false });
  });

  it('normalises case and surrounding spaces', () => {
    expect(applySerialPattern(' 10wag18718j25 ')).toMatchObject({
      text: '10WAG18718J25',
      matches: true,
    });
  });
});

describe('model input', () => {
  const img = (width: number, rgba: [number, number, number, number]): LineImage => ({
    width,
    height: MODEL_HEIGHT,
    data: Uint8ClampedArray.from({ length: width * MODEL_HEIGHT * 4 }, (_, i) => rgba[i % 4]!),
  });

  it('is BGR, scaled to [-1, 1], with the right side padded with 0', () => {
    const plane = MODEL_HEIGHT * MODEL_WIDTH;
    const out = prepareInput(img(100, [255, 0, 51, 255])); // R=255 G=0 B=51
    expect(out).toHaveLength(3 * plane);
    expect(out[0]).toBeCloseTo((51 / 255 - 0.5) / 0.5); // channel 0 = blue
    expect(out[plane]).toBeCloseTo(-1); // channel 1 = green
    expect(out[2 * plane]).toBeCloseTo(1); // channel 2 = red
    expect(out[99]).not.toBe(0);
    expect(out[100]).toBe(0); // padding
    expect(out[MODEL_WIDTH * 47 + 99]).toBeCloseTo((51 / 255 - 0.5) / 0.5); // last row
  });

  it('refuses pictures of the wrong size or length (the page is untrusted)', () => {
    const ok = img(100, [0, 0, 0, 255]);
    for (const bad of [
      { ...ok, height: 47 },
      { ...ok, width: MODEL_WIDTH + 1 },
      { ...ok, width: 3 },
      { ...ok, data: new Uint8ClampedArray(10) },
      { ...ok, width: 1.5 },
      null,
      'x',
    ]) {
      expect(() => prepareInput(bad as never)).toThrow(BadImageError);
    }
  });
});

describe('CTC decoding', () => {
  const classes = CHARSET.length + 1;
  /** One step per entry: the class that wins that step (0 = blank). */
  const steps = (winners: number[]) => {
    const p = new Float32Array(winners.length * classes).fill(0.01);
    winners.forEach((c, t) => (p[t * classes + c] = 0.9));
    return p;
  };
  const idx = (ch: string) => CHARSET.indexOf(ch) + 1;

  it('collapses repeats, drops blanks and keeps repeats separated by a blank', () => {
    const p = steps([idx('1'), idx('1'), 0, idx('1'), idx('A'), idx('A'), 0, 0, idx('Z')]);
    expect(ctcDecode(p, 9, classes).text).toBe('11AZ');
  });

  it('reads nothing from all blanks', () => {
    expect(ctcDecode(steps([0, 0, 0]), 3, classes)).toEqual({ text: '', confidence: 0 });
  });

  it('reports the mean probability of the kept characters', () => {
    expect(ctcDecode(steps([idx('5'), 0, idx('6')]), 3, classes).confidence).toBeCloseTo(0.9);
  });
});

describe('guide box', () => {
  it('is 6:1, centred, and inside the picture', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1280, 720],
      [640, 480],
      [320, 800],
    ] as const) {
      const g = guideRect(w, h);
      expect(g.width / g.height).toBeGreaterThan(5.9);
      expect(g.width / g.height).toBeLessThan(6.1);
      expect(g.x).toBeGreaterThanOrEqual(0);
      expect(g.y).toBeGreaterThanOrEqual(0);
      expect(g.x + g.width).toBeLessThanOrEqual(w);
      expect(g.y + g.height).toBeLessThanOrEqual(h);
      expect(Math.abs(g.x * 2 + g.width - w)).toBeLessThanOrEqual(1);
    }
  });

  it('is cut to 48 pixels high and at most 320 wide', () => {
    expect(lineSize(1536, 256)).toEqual({ width: 288, height: 48 });
    expect(lineSize(2000, 200)).toEqual({ width: 320, height: 48 });
  });
});

describe('second line pattern', () => {
  it('accepts 2 letters and 8 digits and fixes look-alikes', () => {
    expect(applySecondLinePattern('WP26011015')).toEqual({
      text: 'WP26011015',
      corrected: false,
      matches: true,
    });
    // I read where a digit belongs; 0 read where a letter belongs
    expect(applySecondLinePattern('WP2601I0I5')).toMatchObject({
      text: 'WP26011015',
      matches: true,
    });
    expect(applySecondLinePattern('W026010I15')).toMatchObject({
      text: 'WP26010115',
      matches: true,
    });
  });

  it('accepts a second line of 8 plain digits, fixing look-alikes and one stray stroke', () => {
    expect(applySecondLinePattern('10172713')).toEqual({
      text: '10172713',
      corrected: false,
      matches: true,
    });
    expect(applySecondLinePattern('1O172713')).toMatchObject({ text: '10172713', matches: true });
    expect(applySecondLinePattern('L10172713')).toMatchObject({ text: '10172713', matches: true });
    expect(applySecondLinePattern('1017271')).toMatchObject({ matches: false });
    expect(applySecondLinePattern('6401727153')).toMatchObject({ matches: false });
  });

  it('corrects a prefix that is one character away from WP, and flags one that is not', () => {
    for (const read of ['OP26011013', 'VP26011013', 'WR26011013', 'W026011013']) {
      expect(applySecondLinePattern(read)).toMatchObject({ text: 'WP26011013', matches: true });
    }
    expect(applySecondLinePattern('AB26011013')).toMatchObject({
      text: 'AB26011013',
      matches: false,
    });
  });

  it('drops one stray stroke at an end, and leaves a wrong length alone', () => {
    expect(applySecondLinePattern('WP260110151')).toMatchObject({
      text: 'WP26011015',
      matches: true,
    });
    expect(applySecondLinePattern('WP2601101')).toMatchObject({ matches: false });
    expect(applySecondLinePattern('')).toMatchObject({ matches: false });
  });
});

describe('voting across frames', () => {
  const frame = (text: string, confidence = 0.9, matchesPattern = true) => ({
    text,
    confidence,
    matchesPattern,
  });
  const GOOD = '08WBG33218K26';

  it('outvotes a slip on a few frames', () => {
    const reads = [
      ...Array.from({ length: 7 }, () => frame(GOOD)),
      frame('08WB8J3218K26', 0.88, false),
      frame('08WBG53218K26'),
      frame('08WBG33218K25'),
    ];
    expect(voteReadings(reads)).toEqual({ text: GOOD, matchesPattern: true, agreement: 0.7 });
  });

  it('votes position by position when no frame is right on its own', () => {
    // Each frame has one different slip; together they give the right serial.
    const reads = [frame('18WBG33218K26'), frame('08WBG33218K25'), frame('08WB833218K26')];
    const voted = voteReadings(reads)!;
    expect(voted.text).toBe(GOOD);
    expect(voted.agreement).toBe(0); // no single frame read it, so the camera is "not sure"
  });

  it('only compares readings of the same length', () => {
    const reads = [frame(GOOD), frame(GOOD), frame('08WBG3321'), frame('0')];
    expect(voteReadings(reads)!.text).toBe(GOOD);
  });

  it('lets readings that fit the pattern outvote more numerous ones that do not', () => {
    // A cut that clipped the leading character gives the same wrong, shorter reading every time.
    const clipped = Array.from({ length: 6 }, () => frame('2WAV08618I26', 0.95, false));
    const whole = Array.from({ length: 3 }, () => frame('12WAS18618J26', 0.9));
    const voted = voteReadings([...clipped, ...whole])!;
    expect(voted).toMatchObject({ text: '12WAS18618J26', matchesPattern: true });
    expect(voted.agreement).toBeLessThan(MIN_AGREEMENT); // still flagged: only a third of the reads
  });

  it('reports low agreement, and an unfitting result as not matching', () => {
    const reads = [frame('08WBG33218K26'), frame('08WBG53218K26'), frame('08WBG93218K26')];
    const voted = voteReadings(reads)!;
    expect(voted.agreement).toBeLessThan(MIN_AGREEMENT);
    const odd = voteReadings([
      frame('XXWBG33218K26', 0.9, false),
      frame('XXWBG33218K26', 0.9, false),
    ])!;
    expect(odd.matchesPattern).toBe(false);
  });

  it('gives nothing when no frame read anything', () => {
    expect(voteReadings([])).toBeNull();
    expect(voteReadings([frame('')])).toBeNull();
  });
});

describe('line finder', () => {
  const W = 600;
  const H = 100;
  /** Grey background with rows of small bright dots, like dot-peen text. */
  function picture(
    lines: Array<{ y: number; x0: number; x1: number }>,
    scratch?: { x0: number; x1: number },
  ) {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) data.set([70, 70, 70, 255], i * 4);
    const put = (x: number, y: number) => {
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        data.set([230, 230, 230, 255], ((y + dy) * W + x + dx) * 4);
      }
    };
    for (const l of lines) {
      for (let x = l.x0; x < l.x1; x += 4) {
        for (let r = 0; r < 18; r += 4) if ((x * 7 + r * 3) % 5 !== 0) put(x, l.y + r);
      }
    }
    if (scratch) {
      for (let y = 0; y < H - 1; y++) for (let x = scratch.x0; x < scratch.x1; x++) put(x, y);
    }
    return { width: W, height: H, data };
  }

  it('cuts out the first of two lines, and not the second', () => {
    const box = findFirstLine(
      picture([
        { y: 18, x0: 100, x1: 380 },
        { y: 56, x0: 100, x1: 380 },
      ]),
    )!;
    expect(box).not.toBeNull();
    expect(box.x).toBeLessThanOrEqual(100);
    expect(box.x + box.width).toBeGreaterThanOrEqual(378); // the last dot is at 376-377
    expect(box.x).toBeGreaterThan(40); // tight: not the whole box
    expect(box.x + box.width).toBeLessThan(400);
    expect(box.y).toBeLessThanOrEqual(18);
    expect(box.y + box.height).toBeGreaterThanOrEqual(36);
    expect(box.y + box.height).toBeLessThan(56); // does not reach the second line
  });

  it('finds the first two lines, top down, each tight', () => {
    const boxes = findLines(
      picture([
        { y: 14, x0: 100, x1: 380 },
        { y: 58, x0: 100, x1: 300 },
      ]),
      2,
    );
    expect(boxes).toHaveLength(2);
    expect(boxes[0]!.y).toBeLessThan(boxes[1]!.y);
    expect(boxes[0]!.y + boxes[0]!.height).toBeLessThanOrEqual(boxes[1]!.y + 2);
    expect(boxes[1]!.x + boxes[1]!.width).toBeLessThan(340); // the shorter second line is not padded out
    expect(findLines(picture([{ y: 30, x0: 100, x1: 380 }]), 2)).toHaveLength(1);
  });

  it('finds a single line wherever it sits', () => {
    const box = findFirstLine(picture([{ y: 60, x0: 300, x1: 500 }]))!;
    expect(box.x).toBeLessThanOrEqual(300);
    expect(box.x + box.width).toBeGreaterThanOrEqual(498);
    expect(box.y).toBeGreaterThan(30);
  });

  it('is not widened by a bright scratch beside the text', () => {
    const box = findFirstLine(picture([{ y: 30, x0: 80, x1: 340 }], { x0: 520, x1: 530 }))!;
    expect(box.x + box.width).toBeLessThan(480);
  });

  it('leaves out the edge of the part right beside the text', () => {
    // A bright line from top to bottom, 12 pixels from the text: closer than a line is tall.
    const lines = [
      { y: 18, x0: 100, x1: 380 },
      { y: 56, x0: 100, x1: 380 },
    ];
    const [first, second] = findLines(picture(lines, { x0: 84, x1: 88 }), 2);
    expect(first!.x).toBeGreaterThan(88);
    expect(second!.x).toBeGreaterThan(88);
    expect(first!.x + first!.width).toBeGreaterThanOrEqual(378);
  });

  it('finds nothing in a plain picture', () => {
    const data = new Uint8ClampedArray(W * H * 4).fill(90);
    expect(findFirstLine({ width: W, height: H, data })).toBeNull();
  });
});

// Runs the bundled model when it has been built into build/ocr (npm run build). CI sets
// VICIMUS_REQUIRE_MODEL_TEST=1, so there a missing model fails instead of skipping.
const model = join(__dirname, '..', 'build', 'ocr', 'rec.onnx');
const modelRequired = process.env.VICIMUS_REQUIRE_MODEL_TEST === '1';
describe.skipIf(!existsSync(model) && !modelRequired)('bundled model', () => {
  it('loads (through the dict.txt check) and gives a reading for a blank picture', async () => {
    expect(existsSync(model), `${model} is missing: run npm run build first`).toBe(true);
    const r = await SerialRecognizer.load(model);
    const blank: LineImage = {
      width: 288,
      height: MODEL_HEIGHT,
      data: new Uint8ClampedArray(288 * MODEL_HEIGHT * 4).fill(128),
    };
    const reading = await r.read(blank);
    expect(typeof reading.text).toBe('string');
    expect(reading.confidence).toBeGreaterThanOrEqual(0);
  });
});

describe("the model's character list (dict.txt)", () => {
  const dict = [...CHARSET].join('\n') + '\n';

  it('accepts the training dict, with or without a final newline or CRLF', () => {
    expect(dictionaryMatches(dict)).toBe(true);
    expect(dictionaryMatches(dict.trimEnd())).toBe(true);
    expect(dictionaryMatches(dict.replace(/\n/g, '\r\n'))).toBe(true);
  });

  it('refuses another alphabet, order or an extra character', () => {
    expect(dictionaryMatches([...CHARSET].reverse().join('\n'))).toBe(false);
    expect(dictionaryMatches(dict + ' \n')).toBe(false);
    expect(dictionaryMatches(dict.replace('\nZ\n', '\n'))).toBe(false);
    expect(dictionaryMatches(CHARSET)).toBe(false); // not one per line
  });

  it('a model whose dict.txt is missing or different does not load', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vicimus-dict-'));
    const model = join(dir, 'rec.onnx');
    writeFileSync(model, 'not a model');
    await expect(SerialRecognizer.load(model)).rejects.toThrow(/character list is missing/);
    writeFileSync(join(dir, 'dict.txt'), 'A\nB\n');
    await expect(SerialRecognizer.load(model)).rejects.toThrow(/does not match/);
  });
});
