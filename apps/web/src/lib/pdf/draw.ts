// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { IMAGE_MAX, LINE, textBox, type Mark } from './model';
import type { TextPicture } from './write';

/** What the browser draws for the PDFs tool: typed words as a picture, and a picture from the device made small enough. */
export const FONT = 'Helvetica, Arial, "Liberation Sans", sans-serif';
/** Where the letters of line `i` stand, from the top of the box, at the size 1. The window and the file use the same number. */
export const baseline = (i: number) => i * LINE + 0.94;

let pen: CanvasRenderingContext2D | null = null;
/** How wide a line is at the size 1. */
export function wide(line: string): number {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = `100px ${FONT}`;
  return pen.measureText(line).width / 100;
}
export const boxOf = (m: { text: string; size: number }) => textBox(m.text, m.size, wide);

const pngOf = (c: HTMLCanvasElement): Promise<Uint8Array> => new Promise((ok, no) => c.toBlob((b) => (b ? void b.arrayBuffer().then((a) => ok(new Uint8Array(a)), no) : no(new Error('The picture could not be made.'))), 'image/png'));

/** The words of a text mark as a picture with a clear background, sharp enough for print (300 dots per inch). */
export async function textPicture(m: Extract<Mark, { kind: 'text' }>): Promise<TextPicture> {
  const { w, h } = boxOf(m), pad = m.size * 0.15;
  // 300 dpi where the picture stays under four million dots.
  const k = Math.min(300 / 72, Math.sqrt(4_000_000 / ((w + pad * 2) * (h + pad * 2))));
  const c = document.createElement('canvas');
  c.width = Math.ceil((w + pad * 2) * k); c.height = Math.ceil((h + pad * 2) * k);
  const g = c.getContext('2d')!;
  g.scale(k, k); g.font = `${m.size}px ${FONT}`; g.fillStyle = m.colour; g.textBaseline = 'alphabetic';
  m.text.split('\n').forEach((line, i) => g.fillText(line, pad, pad + baseline(i) * m.size));
  const png = await pngOf(c);
  c.width = c.height = 0;
  return { png, w: w + pad * 2, h: h + pad * 2 };
}

/** A picture from the device as a mark can hold it: turned the way it was taken, at most 1600 dots wide or high. */
export async function pictureOf(file: Blob): Promise<{ src: string; w: number; h: number }> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Pictures can be PNG, JPEG, WebP or GIF files.');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('This picture could not be read.'); }
  try {
    const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bitmap.width * k)); c.height = Math.max(1, Math.round(bitmap.height * k));
    const g = c.getContext('2d')!;
    const clear = file.type !== 'image/jpeg';
    if (!clear) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(bitmap, 0, 0, c.width, c.height);
    // A picture with a clear background (a scanned signature, a stamp) keeps it; a large one becomes a JPEG on white.
    let src = clear ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88);
    if (src.length > IMAGE_MAX) {
      const d = document.createElement('canvas'); d.width = c.width; d.height = c.height;
      const h = d.getContext('2d')!; h.fillStyle = '#fff'; h.fillRect(0, 0, d.width, d.height); h.drawImage(c, 0, 0);
      for (const q of [0.85, 0.7, 0.5]) { src = d.toDataURL('image/jpeg', q); if (src.length <= IMAGE_MAX) break; }
      d.width = d.height = 0;
    }
    const size = { w: c.width, h: c.height };
    c.width = c.height = 0;
    if (src.length > IMAGE_MAX) throw new Error('This picture is too large.');
    return { src, ...size };
  } finally { bitmap.close(); }
}
