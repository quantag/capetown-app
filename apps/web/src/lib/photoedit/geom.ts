// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The shape of a photo in PhotoEdit: quarter turns, mirroring, straightening by a few degrees and the crop.
 * Nothing here changes the photo itself; it says how the photo is drawn, so every step can be undone.
 */

/** A part of the picture, in fractions of its width and height. */
export interface Rect { x: number; y: number; w: number; h: number }
export interface Geom {
  /** Quarter turns to the right. */
  turns: number;
  /** Mirrored left to right, top to bottom: as the picture is seen after its turns. */
  flipH: boolean; flipV: boolean;
  /** Straightening in degrees, -45..45. The picture is enlarged just enough that no empty corner shows. */
  angle: number;
  /** The part that is kept, of the picture after all of the above. */
  crop: Rect;
}
export const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
export const UPRIGHT: Geom = { turns: 0, flipH: false, flipV: false, angle: 0, crop: FULL };
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The smallest part a crop may be, so that a slip of the finger does not leave a picture of nothing. */
export const MIN_CROP = 0.04;
export function soundRect(r: Rect): Rect {
  const w = clamp(r.w, MIN_CROP, 1), h = clamp(r.h, MIN_CROP, 1);
  return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
}

/** Width and height once the quarter turns are made. */
export const turned = (sw: number, sh: number, g: Geom): [number, number] => (g.turns % 2 ? [sh, sw] : [sw, sh]);
/** How much of a w x h picture is left, as a factor on both sides, when it is tilted and cut upright again with the same shape. */
export function inscribed(w: number, h: number, degrees: number): number {
  const a = Math.abs(degrees) * Math.PI / 180;
  if (!a) return 1;
  const s = Math.sin(a), c = Math.cos(a);
  return Math.min(w / (w * c + h * s), h / (w * s + h * c));
}
/** Width and height of the result in the photo's own pixels. */
export function sizeOf(sw: number, sh: number, g: Geom): [number, number] {
  const [tw, th] = turned(sw, sh, g), k = inscribed(tw, th, g.angle);
  return [tw * k * g.crop.w, th * k * g.crop.h];
}

export function turnRight(g: Geom): Geom {
  const c = g.crop;
  return { ...g, turns: (g.turns + 1) % 4, flipH: g.flipV, flipV: g.flipH, crop: { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w } };
}
export function turnLeft(g: Geom): Geom {
  const c = g.crop;
  return { ...g, turns: (g.turns + 3) % 4, flipH: g.flipV, flipV: g.flipH, crop: { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w } };
}
export const mirror = (g: Geom): Geom => ({ ...g, flipH: !g.flipH, angle: -g.angle, crop: { ...g.crop, x: 1 - g.crop.x - g.crop.w } });

/** The largest crop of a given shape (width / height in pixels), in the middle of where the crop is now. */
export function cropTo(sw: number, sh: number, g: Geom, ratio: number): Rect {
  const [fw, fh] = sizeOf(sw, sh, { ...g, crop: FULL });
  let w = 1, h = (fw / ratio) / fh;
  if (h > 1) { h = 1; w = (fh * ratio) / fw; }
  const cx = g.crop.x + g.crop.w / 2, cy = g.crop.y + g.crop.h / 2;
  return soundRect({ x: cx - w / 2, y: cy - h / 2, w, h });
}

/** What a canvas must offer for draw(): the few calls it uses, so a test can stand in for it. */
export interface Pen { scale(x: number, y: number): void; translate(x: number, y: number): void; rotate(a: number): void; drawImage(src: any, x: number, y: number): void }

/**
 * Draws the photo in its shape. `scale` is the size of the result against the photo's own pixels;
 * the canvas must be Math.round(sizeOf() * scale) large.
 */
export function draw(pen: Pen, src: unknown, sw: number, sh: number, g: Geom, scale: number): void {
  const [tw, th] = turned(sw, sh, g), k = inscribed(tw, th, g.angle), fw = tw * k, fh = th * k;
  pen.scale(scale, scale);
  pen.translate(-g.crop.x * fw, -g.crop.y * fh);
  pen.translate(fw / 2, fh / 2);
  pen.rotate(g.angle * Math.PI / 180);
  pen.scale(g.flipH ? -1 : 1, g.flipV ? -1 : 1);
  pen.rotate(g.turns * Math.PI / 2);
  pen.drawImage(src, -sw / 2, -sh / 2);
}

/** The scale at which a result fits a longest side and a count of pixels. Never above `most` (1 keeps the photo's own size). */
export function fit(w: number, h: number, side: number, area: number, most = 1): number {
  return Math.min(most, side / Math.max(w, h), Math.sqrt(area / (w * h)));
}
