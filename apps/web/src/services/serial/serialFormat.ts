import { LABEL_CODE_LIMITS } from '../../config/label';
import { enText, msg, type Msg } from '../../i18n/core';

/** Why this serial cannot be turned into the company's label code, or null if it can. */
export function labelCodeProblem(codeType: 'barcode' | 'qr', serial: string): string | null {
  const problem = labelCodeProblemMsg(codeType, serial);
  return problem ? enText(problem) : null;
}

/** `labelCodeProblem` as a translatable message. */
export function labelCodeProblemMsg(codeType: 'barcode' | 'qr', serial: string): Msg | null {
  if (codeType === 'barcode') {
    if (serial.length > LABEL_CODE_LIMITS.barcodeMaxLength) {
      return msg('serial.barcodeTooLong', { max: LABEL_CODE_LIMITS.barcodeMaxLength });
    }
    for (let i = 0; i < serial.length; i++) {
      const c = serial.charCodeAt(i);
      if (c < 32 || c > 126) return msg('serial.barcodeAscii');
    }
    return null;
  }
  return serial.length > LABEL_CODE_LIMITS.qrMaxLength ? msg('serial.qrTooLong') : null;
}

/**
 * The format that accepts any serial: an administrator enters `*` (a company must have a non-empty
 * format). On the desktop app the serial's shape is then checked against the patterns the company
 * has been seen to use (see serialShape.ts); elsewhere any serial is accepted.
 */
export const ANY_SERIAL_FORMAT = '*';

/** No strict format: empty, or the "any" setting. */
export function isAnySerialFormat(format: string): boolean {
  const f = format.trim();
  return f === '' || f === ANY_SERIAL_FORMAT;
}

/**
 * Serial format patterns (company.serialFormat), e.g. "13WAA#########".
 *   '#'  = exactly one digit 0-9
 *   any other character = that literal character (compared case-insensitively)
 * The serial must match the pattern's length exactly. An empty pattern means "any non-empty
 * serial". This is the placeholder convention for the sample companies; the real production
 * formats are a business decision (see README).
 */
export function validateSerialFormat(serial: string, format: string): boolean {
  const pattern = format.trim();
  if (isAnySerialFormat(pattern)) return serial.length > 0;
  if (serial.length !== pattern.length) return false;
  for (let i = 0; i < pattern.length; i++) {
    const p = pattern.charAt(i);
    const c = serial.charAt(i);
    if (p === '#') {
      if (c < '0' || c > '9') return false;
    } else if (p.toUpperCase() !== c.toUpperCase()) {
      return false;
    }
  }
  return true;
}

// Characters an OCR engine commonly confuses with the character the format expects.
const AS_DIGIT: Record<string, string> = {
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
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B' };

/**
 * A SUGGESTION only: if `serial` has the right length and every mismatch with the format is a
 * well-known look-alike (e.g. letter O where a digit is required), returns the corrected serial.
 * It is shown to the operator as an option and is never applied automatically; the operator still
 * confirms the final value. Returns null when there is no confident single fix.
 */
export function suggestFormatCorrection(serial: string, format: string): string | null {
  const pattern = format.trim();
  if (isAnySerialFormat(pattern) || serial.length !== pattern.length) return null;
  if (validateSerialFormat(serial, pattern)) return null;
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const p = pattern.charAt(i);
    const c = serial.charAt(i).toUpperCase();
    if (p === '#') {
      if (c >= '0' && c <= '9') out += c;
      else if (AS_DIGIT[c]) out += AS_DIGIT[c];
      else return null;
    } else if (p.toUpperCase() === c) {
      out += c;
    } else if (AS_LETTER[c] === p.toUpperCase()) {
      out += p.toUpperCase();
    } else {
      return null;
    }
  }
  return validateSerialFormat(out, pattern) ? out : null;
}

/**
 * Live format feedback for an OCR reading under review, for the CURRENTLY selected company's
 * format: whether the text now in the field mismatches, and the look-alike fix (if any) for the
 * ORIGINAL reading. Pure, so the UI can recompute it whenever the company or the text changes.
 */
export function ocrFormatFeedback(
  fieldText: string,
  originalReading: string,
  format: string,
): { mismatch: boolean; suggestion: string | null } {
  const pattern = format.trim();
  if (isAnySerialFormat(pattern)) return { mismatch: false, suggestion: null };
  const current = fieldText.trim().toUpperCase();
  const suggestion = suggestFormatCorrection(originalReading.trim().toUpperCase(), pattern);
  return {
    mismatch: current !== '' && !validateSerialFormat(current, pattern),
    suggestion: suggestion !== null && suggestion !== current ? suggestion : null,
  };
}

export function describeSerialFormat(format: string): string {
  return enText(describeSerialFormatMsg(format));
}

/** `describeSerialFormat` as a translatable message (the pattern itself is never translated). */
export function describeSerialFormatMsg(format: string): Msg {
  return isAnySerialFormat(format)
    ? msg('serial.formatAny')
    : msg('serial.formatPattern', { format: format.trim() });
}
