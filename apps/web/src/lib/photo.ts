// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Crops the centre square of a photo and scales it to 192 px JPEG (about 10 KB) as a data URL. Done on the device. */
export async function squarePhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('Could not read this image.');
  });
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const g = canvas.getContext('2d')!;
  // A see-through picture (a logo) gets a white ground: JPEG has no transparency and would turn it black.
  g.fillStyle = '#fff'; g.fillRect(0, 0, 192, 192);
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 192, 192);
  bmp.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}

/** The longest a preview may be as text. Checked on the sending and on the receiving device. */
export const THUMB_MAX = 48_000;
export const validThumb = (t: unknown): t is string => typeof t === 'string' && t.length <= THUMB_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(t);

/**
 * A small preview of a photo (at most 320 px wide or high, JPEG, about 10 to 25 KB) as a data URL. It travels
 * inside the encrypted message, so the chat can show the picture at once, also when the full file is large and
 * is loaded only on request. Made on the device; the server never sees it. Returns nothing for a file that is
 * not a picture this browser can read.
 */
export async function photoThumb(file: Blob): Promise<string | undefined> {
  if (!file.type.startsWith('image/')) return undefined;
  // First a small decode to learn the shape, then the preview itself: the browser scales while it decodes, so a
  // very large photo never sits in memory at full size here.
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { resizeWidth: 320, resizeQuality: 'medium' }); } catch { return undefined; }
  let w = bmp.width, h = bmp.height;
  if (!w || !h) { bmp.close(); return undefined; }
  if (h > 320) { w = Math.max(1, Math.round((w * 320) / h)); h = 320; }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) { bmp.close(); return undefined; }
  // A see-through picture gets a white ground: JPEG has no transparency and would turn it black.
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  for (const q of [0.7, 0.5, 0.3]) { const t = canvas.toDataURL('image/jpeg', q); if (validThumb(t)) return t; }
  return undefined;
}
