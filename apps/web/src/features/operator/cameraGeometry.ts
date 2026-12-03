/**
 * Where the guide box sits in the camera picture, and how the part inside it is cut out and sized
 * for the recognition model. Pure functions, so they can be tested without a camera.
 */

/** The guide box is a wide, short rectangle, like one engraved line. */
export const GUIDE_ASPECT = 6;
const GUIDE_WIDTH_FRACTION = 0.8;
const GUIDE_MAX_HEIGHT_FRACTION = 0.6;

/** The recognition model reads lines 48 pixels high and at most 320 wide. */
export const LINE_HEIGHT = 48;
export const LINE_MAX_WIDTH = 320;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The guide box in video pixels, centred in a picture of videoWidth x videoHeight. */
export function guideRect(videoWidth: number, videoHeight: number): Rect {
  let width = videoWidth * GUIDE_WIDTH_FRACTION;
  let height = width / GUIDE_ASPECT;
  if (height > videoHeight * GUIDE_MAX_HEIGHT_FRACTION) {
    height = videoHeight * GUIDE_MAX_HEIGHT_FRACTION;
    width = height * GUIDE_ASPECT;
  }
  return {
    x: Math.round((videoWidth - width) / 2),
    y: Math.round((videoHeight - height) / 2),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** Size to draw the cut-out at: 48 high, same proportions, never wider than the model takes. */
export function lineSize(cropWidth: number, cropHeight: number): { width: number; height: number } {
  const width = Math.round((LINE_HEIGHT * cropWidth) / cropHeight);
  return { width: Math.min(LINE_MAX_WIDTH, Math.max(8, width)), height: LINE_HEIGHT };
}
