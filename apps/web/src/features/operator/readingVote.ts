/**
 * Combines several readings of the same engraving (several per camera frame) into one. A single frame
 * can slip on a character (a 3 read as an 8, say); across many frames those slips are random,
 * while the right character comes up again and again, so the most common one at each position
 * wins. Pure functions, tested without a camera.
 */

export interface FrameReading {
  /** The frame's reading, after the silent look-alike correction. */
  text: string;
  /** 0-1, how sure the model was of it. */
  confidence: number;
  /** The reading fits the serial pattern. */
  matchesPattern: boolean;
}

export interface VotedReading {
  text: string;
  /** The result fits the serial pattern (some frame read exactly this and it fitted). */
  matchesPattern: boolean;
  /** Share of the frames that read exactly the result, 0-1. */
  agreement: number;
}

/** Below this share of agreeing frames the operator is told the camera was not sure. */
export const MIN_AGREEMENT = 0.6;

/**
 * The reading most of the frames support, or null when no frame read anything. Frames are first
 * grouped by length (a position only means something between readings of the same length), the
 * commonest length wins, and then each position takes the character with the most confidence
 * behind it.
 */
export function voteReadings(reads: readonly FrameReading[]): VotedReading | null {
  const nonEmpty = reads.filter((r) => r.text.length > 0);
  if (nonEmpty.length === 0) return null;
  // A reading that fits the serial pattern is likelier right than one that does not (a cut that
  // clipped a character, or took in the edge of the part, rarely fits): when any fit, only they vote.
  const fitting = nonEmpty.filter((r) => r.matchesPattern);
  const usable = fitting.length > 0 ? fitting : nonEmpty;

  const byLength = new Map<number, FrameReading[]>();
  for (const r of usable) byLength.set(r.text.length, [...(byLength.get(r.text.length) ?? []), r]);
  const weight = (g: FrameReading[]) => g.reduce((s, r) => s + r.confidence, 0);
  const group = [...byLength.values()].reduce((best, g) =>
    g.length > best.length || (g.length === best.length && weight(g) > weight(best)) ? g : best,
  );

  let text = '';
  for (let i = 0; i < group[0]!.text.length; i++) {
    const score = new Map<string, number>();
    for (const r of group)
      score.set(r.text[i]!, (score.get(r.text[i]!) ?? 0) + r.confidence + 0.001);
    text += [...score.entries()].reduce((best, e) => (e[1] > best[1] ? e : best))[0];
  }

  return {
    text,
    matchesPattern: usable.some((r) => r.text === text && r.matchesPattern),
    agreement: usable.filter((r) => r.text === text).length / reads.length,
  };
}
