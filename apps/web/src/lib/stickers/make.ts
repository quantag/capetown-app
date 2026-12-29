// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { boxOf, type Mask } from './mask';
import { STICKER_BYTES } from './store';

/** The side of a sticker in pixels. */
export const SIDE = 512;
/** The photo is worked on with this many points on its longer side: more than a sticker can show. */
export const WORK_SIDE = 900;

/** Something on the sticker that can be moved, sized and turned. Places and sizes are parts of the sticker's side. */
interface Placed { x: number; y: number; /** How large: a line of text by its height, the photo by its longer side. */ size: number; /** In degrees. */ turn: number }
export interface Subject extends Placed { k: 'photo' }
export interface Words extends Placed { k: 'words'; text: string; color: string; font: FontId }
export type Part = Subject | Words;
export interface Outline { width: number; color: string }
/** Everything a sticker is made from. The order of the parts is the order in which they lie on each other. */
export interface Doc { parts: Part[]; outline: Outline }

export const FONTS = [
  { id: 'round', label: 'Round', css: "900 {} 'Arial Rounded MT Bold', 'SF Pro Rounded', ui-rounded, system-ui, 'Segoe UI', Roboto, 'Noto Color Emoji', sans-serif" },
  { id: 'poster', label: 'Poster', css: "900 {} Impact, 'Haettenschweiler', 'Arial Narrow', 'Roboto Condensed', system-ui, 'Noto Color Emoji', sans-serif" },
  { id: 'book', label: 'Book', css: "italic 700 {} Georgia, 'Times New Roman', 'Noto Serif', serif, 'Noto Color Emoji'" },
  { id: 'hand', label: 'Marker', css: "700 {} 'Marker Felt', 'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', cursive, 'Noto Color Emoji'" },
] as const;
export type FontId = (typeof FONTS)[number]['id'];
export const OUTLINES: [name: string, width: number][] = [['None', 0], ['Thin', 0.012], ['Normal', 0.024], ['Wide', 0.04]];
export const COLOURS = ['#ffffff', '#14161a', '#e5333a', '#f7c815', '#35c46a', '#3390ec', '#b455e0', '#ff7ab6'];
export const TEXT_MAX = 40;
const fontOf = (w: Words, px: number) => (FONTS.find((f) => f.id === w.font) ?? FONTS[0]).css.replace('{}', `${px}px`);
const onlyEmoji = (t: string) => /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\s)+$/u.test(t) && !/^[\d#*\s]+$/.test(t);
/** What lies around letters, so that they can be read on anything. */
const rimOf = (color: string) => (color === '#ffffff' || color === '#f7c815' ? '#14161a' : '#ffffff');

export function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('This browser has no memory left for the picture. Close other pages and try again.');
  g.imageSmoothingQuality = 'high';
  return [c, g];
}
/** The part of the photo that stays, cut to its smallest box. null: nothing stays. */
export function cutPicture(photo: HTMLCanvasElement, mask: Mask): HTMLCanvasElement | null {
  const box = boxOf(mask);
  if (!box) return null;
  const [c, g] = canvasOf(box.w, box.h), px = photo.getContext('2d', { willReadFrequently: true })!.getImageData(box.x, box.y, box.w, box.h);
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) { const i = (y * box.w + x) * 4 + 3; px.data[i] = (px.data[i] * mask.a[(y + box.y) * mask.w + x + box.x]) / 255; }
  g.putImageData(px, 0, 0);
  return c;
}

let ruler: CanvasRenderingContext2D | null = null;
/** Width and height of a part before it is turned, in parts of the side. */
export function extent(p: Part, cut: HTMLCanvasElement | null): [number, number] {
  if (p.k === 'photo') { const w = cut?.width ?? 1, h = cut?.height ?? 1, m = Math.max(w, h); return [(p.size * w) / m, (p.size * h) / m]; }
  ruler ??= canvasOf(4, 4)[1];
  ruler.font = fontOf(p, 100);
  const lines = p.text.split('\n');
  return [Math.max(p.size * 0.5, ...lines.map((l) => (ruler!.measureText(l).width / 100) * p.size)), lines.length * p.size * 1.12];
}
/** The uppermost part under a point (parts of the side), or -1. `room` makes small ones easier to catch with a finger. */
export function partAt(d: Doc, cut: HTMLCanvasElement | null, x: number, y: number, room = 0.02): number {
  for (let i = d.parts.length - 1; i >= 0; i--) {
    const p = d.parts[i], [w, h] = extent(p, cut), t = (-p.turn * Math.PI) / 180, dx = x - p.x, dy = y - p.y;
    if (Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) <= w / 2 + room && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) <= h / 2 + room) return i;
  }
  return -1;
}

function drawPart(g: CanvasRenderingContext2D, p: Part, cut: HTMLCanvasElement | null, side: number) {
  g.save(); g.translate(p.x * side, p.y * side); g.rotate((p.turn * Math.PI) / 180);
  if (p.k === 'photo') { if (cut) { const [w, h] = extent(p, cut); g.drawImage(cut, (-w / 2) * side, (-h / 2) * side, w * side, h * side); } } else {
    const px = p.size * side, lines = p.text.split('\n');
    g.font = fontOf(p, px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    lines.forEach((l, i) => {
      const y = (i - (lines.length - 1) / 2) * px * 1.12 + px * 0.04;
      if (!onlyEmoji(l)) { g.lineWidth = px * 0.2; g.strokeStyle = rimOf(p.color); g.strokeText(l, 0, y); }
      g.fillStyle = p.color; g.fillText(l, 0, y);
    });
  }
  g.restore();
}

/** Draws the sticker onto a canvas of `side` pixels, see-through where nothing is. */
export function drawSticker(d: Doc, cut: HTMLCanvasElement | null, side = SIDE): HTMLCanvasElement {
  const [all, ag] = canvasOf(side, side);
  for (const p of d.parts) drawPart(ag, p, cut, side);
  if (!d.outline.width) return all;
  // The outline: the whole sticker in one colour, laid down all around where it will be.
  const [flat, fg] = canvasOf(side, side);
  fg.drawImage(all, 0, 0); fg.globalCompositeOperation = 'source-in'; fg.fillStyle = d.outline.color; fg.fillRect(0, 0, side, side);
  const [c, g] = canvasOf(side, side), r = d.outline.width * side, n = 32;
  for (const k of [1, 0.55]) for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; g.drawImage(flat, Math.cos(a) * r * k, Math.sin(a) * r * k); }
  g.drawImage(all, 0, 0);
  return c;
}

/** A photo that has just been cut fills the sticker, with room for the widest outline. */
export const fitted = (): Subject => ({ k: 'photo', x: 0.5, y: 0.5, size: 0.9, turn: 0 });

const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, q));
/** The finished sticker as a file: WebP, or PNG where the browser writes no WebP. */
export async function stickerFile(full: HTMLCanvasElement): Promise<File> {
  for (const k of [1, 0.8, 0.62, 0.48, 0.36]) {
    let c = full;
    if (k < 1) { const [s, g] = canvasOf(full.width * k, full.height * k); g.drawImage(full, 0, 0, s.width, s.height); c = s; }
    const webp = await blobOf(c, 'image/webp', 0.9);
    const b = webp?.type === 'image/webp' ? webp : await blobOf(c, 'image/png');
    if (b && b.size <= STICKER_BYTES) return new File([b], b.type === 'image/webp' ? 'Sticker.webp' : 'Sticker.png', { type: b.type });
  }
  throw new Error('The sticker could not be made on this device. Close other pages and try again.');
}
/** Whether anything at all can be seen on it. */
export const isEmpty = (c: HTMLCanvasElement): boolean => { const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) return false; return true; };

/** A sticker that somebody sent, drawn anew as one of mine: only its pixels are taken. */
export async function stickerFrom(b: Blob): Promise<File> {
  let pic: ImageBitmap;
  try { pic = await createImageBitmap(b); } catch { throw new Error('This sticker could not be read.'); }
  const k = Math.min(1, SIDE / Math.max(pic.width, pic.height)), [c, g] = canvasOf(pic.width * k, pic.height * k);
  g.drawImage(pic, 0, 0, c.width, c.height); pic.close();
  return stickerFile(c);
}
