/*
 * The "shape" of a serial: which positions are digits, which are letters, and which are other
 * characters. `10WAG18718J25` and `08WAR21218J26` have the same shape (`##@@@#####@##`), so one
 * approved shape covers every prefix of that kind. Pure, shared by the desktop server (which
 * decides) and the pages (which only show it).
 *
 *   '#'  a digit
 *   '@'  a letter A-Z
 *   any other character stands for itself (for example a dash)
 */

export const SHAPE_DIGIT = '#';
export const SHAPE_LETTER = '@';

/** The shape of a serial (already normalised: trimmed, upper case). '' for an empty serial. */
export function serialShape(serial: string): string {
  let shape = '';
  for (const c of serial.toUpperCase()) {
    if (c >= '0' && c <= '9') shape += SHAPE_DIGIT;
    else if (c >= 'A' && c <= 'Z') shape += SHAPE_LETTER;
    else shape += c;
  }
  return shape;
}

/** A run of equal positions in a shape, e.g. 5 digits. Used to describe a shape in words. */
export interface ShapeRun {
  kind: 'digit' | 'letter' | 'other';
  count: number;
  /** For `other`: the characters themselves. */
  text: string;
}

export function shapeRuns(shape: string): ShapeRun[] {
  const runs: ShapeRun[] = [];
  for (const c of shape) {
    const kind = c === SHAPE_DIGIT ? 'digit' : c === SHAPE_LETTER ? 'letter' : 'other';
    const last = runs[runs.length - 1];
    if (last && last.kind === kind && kind !== 'other') last.count++;
    else if (last && last.kind === 'other' && kind === 'other') {
      last.count++;
      last.text += c;
    } else runs.push({ kind, count: 1, text: kind === 'other' ? c : '' });
  }
  return runs;
}
