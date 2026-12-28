// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Format, Options } from './formats';

/**
 * Pictures that the browser can read and write by itself: no program is downloaded for them, and they work on the
 * public pages too. The picture is drawn anew, so what a camera wrote into the file (the place, the device, the time)
 * is not in the new one. A photo that lies on its side in the file comes out upright.
 */
export class CannotRead extends Error {}
const MAX_SIDE = 16_384, MAX_POINTS = 100_000_000;
const quality = (o: Options) => (o.quality === 'high' ? 0.92 : o.quality === 'small' ? 0.6 : 0.8);

async function load(file: Blob): Promise<{ w: number; h: number; draw: (c: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  // A drawing (SVG) has no size in points of its own for createImageBitmap in every browser: an <img> reads it everywhere.
  if (file.type !== 'image/svg+xml' && typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
    if (bmp) return { w: bmp.width, h: bmp.height, draw: (c, w, h) => c.drawImage(bmp, 0, 0, w, h), close: () => bmp.close() };
  }
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new CannotRead('This browser cannot read the picture.')); img.src = url; });
  } catch (e) { URL.revokeObjectURL(url); throw e; }
  const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
  return { w, h, draw: (c, cw, ch) => c.drawImage(img, 0, 0, cw, ch), close: () => URL.revokeObjectURL(url) };
}

/** A Windows bitmap, 24 bits a point, written by hand: no browser writes this format. */
function bmp(data: ImageData): Blob {
  const { width: w, height: h } = data, row = Math.ceil((w * 3) / 4) * 4, size = 54 + row * h;
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  out[0] = 66; out[1] = 77; v.setUint32(2, size, true); v.setUint32(10, 54, true);
  v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true); v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
  const src = data.data;
  for (let y = 0; y < h; y++) {
    let at = 54 + (h - 1 - y) * row, i = y * w * 4;
    for (let x = 0; x < w; x++, i += 4) { out[at++] = src[i + 2]; out[at++] = src[i + 1]; out[at++] = src[i]; }
  }
  return new Blob([out], { type: 'image/bmp' });
}

/** True for the formats this browser writes itself. WebP is not written by every one (Safari gives a PNG instead). */
export async function canWrite(f: Format): Promise<boolean> {
  if (!f.canvas) return false;
  if (f.id !== 'webp') return true;
  const c = document.createElement('canvas'); c.width = c.height = 1;
  return new Promise((done) => c.toBlob((b) => done(b?.type === 'image/webp'), 'image/webp'));
}

/** Throws CannotRead when the browser does not know the picture's format; then FFmpeg may. */
export async function convertImage(file: Blob, f: Format, o: Options): Promise<Blob> {
  const src = await load(file).catch((e) => { throw e instanceof CannotRead ? e : new CannotRead('This browser cannot read the picture.'); });
  try {
    const short = Math.min(src.w, src.h), k = o.size && short > o.size ? o.size / short : 1;
    let w = Math.max(1, Math.round(src.w * k)), h = Math.max(1, Math.round(src.h * k));
    // What a browser can draw has an end; a picture beyond it is made smaller instead of coming out empty.
    const fit = Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_POINTS / (w * h)));
    if (fit < 1) { w = Math.max(1, Math.floor(w * fit)); h = Math.max(1, Math.floor(h * fit)); }
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const c = canvas.getContext('2d', { willReadFrequently: f.id === 'bmp' });
    if (!c) throw new Error('This device has no room left for the picture.');
    // Formats without see-through points get white behind the picture, not black.
    if (f.id === 'jpg' || f.id === 'bmp') { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); }
    c.imageSmoothingQuality = 'high';
    src.draw(c, w, h);
    if (f.id === 'bmp') return bmp(c.getImageData(0, 0, w, h));
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, f.mime, f.id === 'png' ? undefined : quality(o)));
    canvas.width = canvas.height = 0;
    if (!blob || blob.type !== f.mime) throw new Error(`This browser cannot write ${f.name}.`);
    return blob;
  } finally { src.close(); }
}
