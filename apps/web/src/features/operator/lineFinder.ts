/**
 * Finds the first line of engraved text inside the camera's guide box, so the model is given that
 * line alone, cut tight, however the part sits in the box. Pure functions on pixel data, tested
 * without a camera.
 *
 * Dot-peen text is a band of small, high-contrast dots, lighter or darker than the metal around
 * it. So: measure how much each pixel differs from its neighbourhood ("ink"), find the horizontal
 * bands that hold ink (the lines), take the first band from the top, and keep its widest cluster
 * of ink (so a bright scratch or the edge of the part beside the text does not widen the cut).
 */

export interface PixelPicture {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel, row by row. */
  data: ArrayLike<number>;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * How much room to leave around the text. The model reads slightly differently with a little more
 * or less margin, so a caller can cut the same line several ways and let the readings vote.
 */
export interface FindOptions {
  /** Room at each end of the line, in line heights (default PAD_X). */
  padX?: number;
  /** How far the line may be grown over faint end characters, in line heights (default EXTEND_MAX). */
  extendMax?: number;
}

/** Work on a picture at most this wide: the text is large enough, and it keeps this fast. */
const WORK_WIDTH = 640;

/** Columns this close to the edge of the part are not text either (work-picture pixels). */
const EDGE_MARGIN = 2;

/**
 * A pixel is ink when its contrast is this many standard deviations above the picture's mean.
 * Dots stand out far more than the grain of bare or painted metal, which a lower value turns into
 * a haze of ink over the whole plate.
 */
const INK_SIGMA = 2.5;

/**
 * The strict threshold finds the strong dots; the line is then grown outward along its row while
 * the neighbouring columns still hold at least EXTEND_LEVEL of the line's usual dot density at this
 * weaker threshold, across gaps up to EXTEND_GAP line heights. That brings back faint characters
 * at the ends without letting the grain of the metal in.
 */
const LOW_SIGMA = 1.0;
const EXTEND_LEVEL = 0.5;
const EXTEND_GAP = 0.6;
const EXTEND_OVER_GRAIN = 1.0;
/** The line is never grown by more than this many line heights on either side. */
const EXTEND_MAX = 0.5;

/** A row band is a line when its ink is this far from the typical row towards the busiest row. */
const BAND_LEVEL = 0.3;

/** A column belongs to the text when it holds at least this share of the busiest column's ink. */
const COLUMN_LEVEL = 0.2;

/** The first ink band must be at least this tall (fraction of the box height), or it is noise. */
const MIN_BAND = 0.08;

/**
 * Extra room kept around the text, as a fraction of the line's height. Small at the sides: a wider
 * cut takes in the edge of the part, which the model reads as a stray "1" at either end.
 */
const PAD_X = 0.2;
const PAD_Y = 0.25;

/** Grey levels, averaged down by `factor` in both directions. */
function grey(img: PixelPicture, factor: number): { w: number; h: number; g: Float32Array } {
  const w = Math.floor(img.width / factor);
  const h = Math.floor(img.height / factor);
  const g = new Float32Array(w * h);
  const area = factor * factor;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const p = ((y * factor + dy) * img.width + (x * factor + dx)) * 4;
          sum += 0.299 * img.data[p]! + 0.587 * img.data[p + 1]! + 0.114 * img.data[p + 2]!;
        }
      }
      g[y * w + x] = sum / area;
    }
  }
  return { w, h, g };
}

/** Mean of each pixel's (2r+1)-square neighbourhood, by an integral image. */
function localMean(g: Float32Array, w: number, h: number, r: number): Float32Array {
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x]!;
      integral[(y + 1) * (w + 1) + (x + 1)] = integral[y * (w + 1) + (x + 1)]! + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const sum =
        integral[y1 * (w + 1) + x1]! -
        integral[y0 * (w + 1) + x1]! -
        integral[y1 * (w + 1) + x0]! +
        integral[y0 * (w + 1) + x0]!;
      out[y * w + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

function median(values: ArrayLike<number>): number {
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function smooth(values: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      sum += values[j]!;
      n++;
    }
    out[i] = sum / n;
  }
  return out;
}

/** Runs of indexes where `values` exceeds `limit`; runs closer than `joinGap` are joined. */
function runs(values: ArrayLike<number>, limit: number, joinGap: number): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i <= values.length; i++) {
    const on = i < values.length && values[i]! > limit;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      const last = found[found.length - 1];
      if (last && start - last[1] - 1 <= joinGap) last[1] = i - 1;
      else found.push([start, i - 1]);
      start = -1;
    }
  }
  return found;
}

/**
 * The tight box (in the picture's own pixels) around the first line of text, or null when no text
 * is found. The caller then keeps the whole guide box.
 */
export function findFirstLine(img: PixelPicture, options?: FindOptions): Box | null {
  return findLines(img, 1, options)[0] ?? null;
}

/**
 * Tight boxes around the first `count` lines of text, from the top down (fewer when fewer are
 * found). Each is cut the same way as `findFirstLine`.
 */
export function findLines(img: PixelPicture, count: number, options: FindOptions = {}): Box[] {
  if (img.width < 16 || img.height < 8) return [];
  const factor = Math.max(1, Math.floor(img.width / WORK_WIDTH));
  const { w, h, g } = grey(img, factor);
  if (w < 16 || h < 8) return [];

  // Ink: how far each pixel is from its surroundings, whether the dots are lighter or darker.
  const mean = localMean(g, w, h, Math.max(2, Math.round(h / 14)));
  const contrast = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < contrast.length; i++) {
    contrast[i] = Math.abs(g[i]! - mean[i]!);
    sum += contrast[i]!;
  }
  const avg = sum / contrast.length;
  let variance = 0;
  for (let i = 0; i < contrast.length; i++) variance += (contrast[i]! - avg) ** 2;
  const sd = Math.sqrt(variance / contrast.length);
  const limit = Math.max(10, avg + INK_SIGMA * sd);
  const lowLimit = Math.max(8, avg + LOW_SIGMA * sd);
  const ink = new Uint8Array(w * h);
  const lowInk = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) {
    ink[i] = contrast[i]! > limit ? 1 : 0;
    lowInk[i] = contrast[i]! > lowLimit ? 1 : 0;
  }

  // Lines: horizontal bands that hold clearly more ink than the typical row.
  const rows = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) n += ink[y * w + x]!;
    rows[y] = n;
  }
  const rowsSmooth = smooth(rows, Math.max(1, Math.round(h / 60)));
  const base = median(rowsSmooth);
  const peak = Math.max(...rowsSmooth);
  if (peak - base < 3) return [];
  const bands = runs(rowsSmooth, base + BAND_LEVEL * (peak - base), Math.round(h * 0.03)).filter(
    ([a, b]) => b - a + 1 >= h * MIN_BAND,
  );
  const boxes: Box[] = [];
  for (const [top, bottom] of bands.slice(0, count)) {
    const box = boxAround(top, bottom);
    if (box) boxes.push(box);
  }
  return boxes;

  /** The box around one band: its widest cluster of ink, with a little room. */
  function boxAround(top: number, bottom: number): Box | null {
    const bandHeight = bottom - top + 1;

    // Along the line: the widest cluster of ink; gaps up to about a line's height stay inside it.
    const cols = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let y = top; y <= bottom; y++) n += ink[y * w + x]!;
      cols[x] = n;
    }
    // The edge of the part (or a scratch) is ink that runs up and down past the line, which text
    // never does. Left in, it joins the text and the model reads it as stray characters.
    const outside = h - bandHeight;
    const edge = new Uint8Array(w);
    if (outside >= h * 0.2) {
      for (let x = 0; x < w; x++) {
        let n = 0;
        for (let y = 0; y < h; y++) if (y < top || y > bottom) n += ink[y * w + x]!;
        if (n > outside * 0.5) edge[x] = 1;
      }
    }
    const nearEdge = (x: number) => {
      for (let d = -EDGE_MARGIN; d <= EDGE_MARGIN; d++) if (edge[x + d]) return true;
      return false;
    };
    for (let x = 0; x < w; x++) if (nearEdge(x)) cols[x] = 0;
    const colsSmooth = smooth(cols, 1);
    const clusters = runs(
      colsSmooth,
      Math.max(0.5, COLUMN_LEVEL * Math.max(...colsSmooth)),
      bandHeight,
    );
    if (clusters.length === 0) return null;
    const weight = ([a, b]: [number, number]) => cols.slice(a, b + 1).reduce((s, v) => s + v, 0);
    const core = clusters.reduce((best, c) => (weight(c) > weight(best) ? c : best));

    // Grow the line outward over columns that still look like text (faint characters at the ends).
    const density = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let y = top; y <= bottom; y++) n += lowInk[y * w + x]!;
      density[x] = n;
    }
    const usual = median(Array.from(density.slice(core[0], core[1] + 1)).filter((v) => v > 0));
    let left = core[0];
    let right = core[1];
    if (usual > 0) {
      // Plain grain (outside the line) gives this much weak ink per column; text must clearly beat it.
      const outsideLine = Array.from(density).filter(
        (v, x) => v > 0 && (x < core[0] || x > core[1]),
      );
      const grain = outsideLine.sort((a, b) => a - b)[Math.floor(outsideLine.length * 0.5)] ?? 0;
      const need = Math.max(EXTEND_LEVEL * usual, EXTEND_OVER_GRAIN * grain);
      const maxGap = bandHeight * EXTEND_GAP;
      const reach = bandHeight * (options.extendMax ?? EXTEND_MAX);
      for (
        let x = left - 1, gap = 0;
        x >= 0 && gap <= maxGap && !nearEdge(x) && core[0] - x <= reach;
        x--
      ) {
        if (density[x]! >= need) {
          left = x;
          gap = 0;
        } else gap++;
      }
      for (
        let x = right + 1, gap = 0;
        x < w && gap <= maxGap && !nearEdge(x) && x - core[1] <= reach;
        x++
      ) {
        if (density[x]! >= need) {
          right = x;
          gap = 0;
        } else gap++;
      }
    }

    // Room around the text, but never over the edge of the part.
    const padX = bandHeight * (options.padX ?? PAD_X);
    const padY = bandHeight * PAD_Y;
    let lo = Math.max(0, Math.floor(left - padX));
    while (lo < left && nearEdge(lo)) lo++;
    let hi = Math.min(w - 1, Math.ceil(right + padX));
    while (hi > right && nearEdge(hi)) hi--;
    const x0 = Math.floor(lo * factor);
    const x1 = Math.min(img.width, Math.ceil((hi + 1) * factor));
    const y0 = Math.max(0, Math.floor((top - padY) * factor));
    const y1 = Math.min(img.height, Math.ceil((bottom + 1 + padY) * factor));
    if (x1 - x0 < 16 || y1 - y0 < 8) return null;
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
}
