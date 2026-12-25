// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** What squarePhoto says when no way of reading the file worked. */
export const PHOTO_UNREADABLE = 'This file could not be read as a picture. Try a JPEG or PNG.';

/**
 * Reads a picture file for drawing. First the direct way; if the browser refuses the file that way (an SVG logo,
 * a very large photo on a phone, a format only its picture viewer knows), the way a page shows a picture.
 * Both happen on the device, and the result is only ever drawn onto a canvas: nothing in the file is run.
 */
async function readPicture(file: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; done: () => void }> {
  try {
    const bmp = await createImageBitmap(file);
    if (bmp.width && bmp.height) return { src: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    bmp.close();
  } catch { /* the second way follows */ }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error(PHOTO_UNREADABLE)); img.src = url; });
    // A drawing without a size of its own (some SVG files) is given a square one.
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512;
    if (!img.naturalWidth || !img.naturalHeight) { img.width = w; img.height = h; }
    return { src: img, w, h, done: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(PHOTO_UNREADABLE);
  }
}

/** Crops the centre square of a photo and scales it to 192 px JPEG (about 10 KB) as a data URL. Done on the device. */
export async function squarePhoto(file: Blob): Promise<string> {
  const pic = await readPicture(file);
  try {
    const side = Math.min(pic.w, pic.h);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const g = canvas.getContext('2d');
    if (!g) throw new Error(PHOTO_UNREADABLE);
    // A see-through picture (a logo) gets a white ground: JPEG has no transparency and would turn it black.
    g.fillStyle = '#fff'; g.fillRect(0, 0, 192, 192);
    g.drawImage(pic.src, (pic.w - side) / 2, (pic.h - side) / 2, side, side, 0, 0, 192, 192);
    const out = canvas.toDataURL('image/jpeg', 0.82);
    // A browser that could not make the JPEG answers with something else; say so here, not as a silent nothing.
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(out)) throw new Error(PHOTO_UNREADABLE);
    return out;
  } finally { pic.done(); }
}

/**
 * A photo for the profile: at most 1600 px on the long side, and a small square for the grid, both as new JPEGs.
 * Drawing it anew also leaves behind what a camera writes into the file, such as the place it was taken.
 */
export async function profilePhoto(file: Blob): Promise<{ full: File; thumb: File }> {
  const pic = await readPicture(file);
  try {
    const draw = async (w: number, h: number, sx: number, sy: number, sw: number, sh: number, q: number, name: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h));
      const g = canvas.getContext('2d');
      if (!g) throw new Error(PHOTO_UNREADABLE);
      g.imageSmoothingQuality = 'high';
      g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(pic.src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', q));
      if (blob?.type !== 'image/jpeg') throw new Error(PHOTO_UNREADABLE);
      return new File([blob], name, { type: 'image/jpeg' });
    };
    const scale = Math.min(1, 1600 / Math.max(pic.w, pic.h)), side = Math.min(pic.w, pic.h);
    return {
      full: await draw(pic.w * scale, pic.h * scale, 0, 0, pic.w, pic.h, 0.85, 'photo.jpg'),
      thumb: await draw(Math.min(side, 400), Math.min(side, 400), (pic.w - side) / 2, (pic.h - side) / 2, side, side, 0.78, 'small.jpg'),
    };
  } finally { pic.done(); }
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

/**
 * The picture in a paste (Ctrl+V), if the paste is meant as a picture. A paste into a text field that also carries
 * text stays a text paste: an office program puts a picture of the copied words next to the words themselves.
 */
export function pastedPicture(e: ClipboardEvent): File | null {
  const data = e.clipboardData;
  if (!data) return null;
  const el = e.target instanceof HTMLElement ? e.target : null;
  const inField = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  if (inField && data.getData('text/plain')) return null;
  for (const it of data.items) {
    if (it.kind === 'file' && it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) return f; }
  }
  return null;
}

/** What to call the paste keys on this device, or nothing where there is no keyboard to speak of (a phone). */
export function pasteKeys(): string | null {
  if (typeof matchMedia !== 'function' || !matchMedia('(pointer: fine)').matches) return null;
  return /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘V' : 'Ctrl+V';
}
