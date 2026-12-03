/**
 * The serial format the camera reader knows, and the silent correction of look-alike characters.
 *
 * 13 characters: 2 digits, `W`, 2 letters, 5 digits, 1 letter, 2 digits (e.g. `10WAG18718J26`).
 * This is the engraved serial pattern of the current plates; it is not the per-company
 * `serial_format` an administrator configures (registration still checks that one).
 */

type Rule = 'digit' | 'letter' | 'W';

const SERIAL_PATTERN: readonly Rule[] = [
  'digit',
  'digit',
  'W',
  'letter',
  'letter',
  'digit',
  'digit',
  'digit',
  'digit',
  'digit',
  'letter',
  'digit',
  'digit',
];

/**
 * The second engraved line: 2 letters and 8 digits (e.g. `WP26011015`). Unlike the first line,
 * only its shape is known, not a fixed letter, so only look-alikes are corrected.
 */
const SECOND_LINE_PATTERN: readonly Rule[] = [
  'letter',
  'letter',
  'digit',
  'digit',
  'digit',
  'digit',
  'digit',
  'digit',
  'digit',
  'digit',
];

/** Older plates: the second line is 8 plain digits (e.g. `10172713`). */
const SECOND_LINE_DIGITS: readonly Rule[] = Array<Rule>(8).fill('digit');

/** Letter read where a digit belongs, and the digit it is most likely to be. */
const TO_DIGIT: Readonly<Record<string, string>> = {
  O: '0',
  Q: '0',
  D: '0',
  I: '1',
  L: '1',
  Z: '2',
  S: '5',
  G: '6',
  B: '8',
};

/** Digit read where a letter belongs, and the letter it is most likely to be. */
const TO_LETTER: Readonly<Record<string, string>> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '5': 'S',
  '6': 'G',
  '8': 'B',
};

const isDigit = (c: string) => c >= '0' && c <= '9';
const isLetter = (c: string) => c >= 'A' && c <= 'Z';

function fits(rule: Rule, c: string): boolean {
  return rule === 'digit' ? isDigit(c) : rule === 'letter' ? isLetter(c) : c === 'W';
}

function substitute(rule: Rule, c: string): string | null {
  if (rule === 'digit') return TO_DIGIT[c] ?? null;
  if (rule === 'letter') return TO_LETTER[c] ?? null;
  return c === 'V' ? 'W' : null;
}

export interface PatternResult {
  /** The text after correction (the reading itself when it could not be corrected). */
  text: string;
  /** At least one character was replaced. */
  corrected: boolean;
  /** The text fits the serial pattern. When false the operator must check it. */
  matches: boolean;
}

/** What the edge of the part, seen beside the text, is read as: a thin upright stroke. */
const EDGE_STROKE = new Set(['1', 'I', 'L']);

/**
 * Replaces characters that break their position's rule when there is an obvious look-alike. A
 * reading of the wrong length is returned untouched, except for one extra stroke-like character
 * at either end (the edge of the part): that is dropped when it leaves exactly one reading that
 * fits the pattern. Without the length, the positions mean nothing.
 */
export const applySerialPattern = (reading: string): PatternResult =>
  applyPattern(SERIAL_PATTERN, reading);

/**
 * The second engraved line starts with these two letters on every plate seen so far (`WP26011015`).
 * A reading that is one character away from them (OP, VP, WR...) is corrected; one that differs
 * in both is kept but flagged, so the operator checks it. Change this if other prefixes exist.
 */
export const SECOND_LINE_PREFIX = 'WP';

/**
 * The same for the second engraved line, which has two forms: 8 plain digits, or `WP` + 8 digits.
 * The form is told by the length of the reading.
 */
export function applySecondLinePattern(reading: string): PatternResult {
  const plain = applyPattern(SECOND_LINE_DIGITS, reading);
  if (plain.matches) return plain;
  const r = applyPattern(SECOND_LINE_PATTERN, reading);
  if (!r.matches) return r;
  const wrong = [0, 1].filter((i) => r.text[i] !== SECOND_LINE_PREFIX[i]);
  if (wrong.length === 0) return r;
  if (wrong.length === 1) {
    const i = wrong[0]!;
    return {
      text: r.text.slice(0, i) + SECOND_LINE_PREFIX[i] + r.text.slice(i + 1),
      corrected: true,
      matches: true,
    };
  }
  return { ...r, matches: false };
}

function applyPattern(pattern: readonly Rule[], reading: string): PatternResult {
  const raw = reading.trim().toUpperCase();
  if (raw.length === pattern.length + 1) {
    const trimmed = [
      EDGE_STROKE.has(raw[0]!) ? fitPattern(pattern, raw.slice(1)) : null,
      EDGE_STROKE.has(raw[raw.length - 1]!) ? fitPattern(pattern, raw.slice(0, -1)) : null,
    ].filter((r): r is PatternResult => r !== null && r.matches);
    if (trimmed.length === 1) return { ...trimmed[0]!, corrected: true };
  }
  return fitPattern(pattern, raw);
}

function fitPattern(pattern: readonly Rule[], raw: string): PatternResult {
  if (raw.length !== pattern.length) return { text: raw, corrected: false, matches: false };
  let corrected = false;
  let matches = true;
  let text = '';
  for (let i = 0; i < raw.length; i++) {
    const rule = pattern[i]!;
    let c = raw[i]!;
    if (!fits(rule, c)) {
      const fix = substitute(rule, c);
      if (fix !== null) {
        c = fix;
        corrected = true;
      } else {
        matches = false;
      }
    }
    text += c;
  }
  return { text, corrected, matches };
}
