// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { drawItems, type Item } from '../photoDraw';
import { FULL, draw, fit, sizeOf, type Geom } from './geom';
import { filterOf, isNeutral, levelsOf, render, type Levels, type Look } from './ops';

/** Everything PhotoEdit knows about one edit. The photo itself is never changed: this says how it is drawn. */
export interface Doc { geom: Geom; look: Look; filter: string; strength: number; items: Item[] }
/** A photo opened for editing. */
export interface Photo { src: CanvasImageSource; w: number; h: number; name: string; levels: Levels }

export const PHOTO_UNREADABLE = 'This file could not be read as a picture. Try a JPEG, PNG or WebP.';
/** The largest file that is opened. */
export const OPEN_BYTES = 80 * 1024 * 1024;
const phone = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** The most pixels a picture is worked on with: a phone's browser gives up on larger canvases. */
export const maxArea = (): number => (phone() ? 12_000_000 : 24_000_000);
export const previewSide = (): number => (phone() ? 1024 : 1400);

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('This browser has no memory left for the picture. Close other pages and try again.');
  g.imageSmoothingQuality = 'high';
  return [c, g];
}

/**
 * Reads a picture file. It is only ever drawn onto a canvas: nothing in the file is run. A photo with more pixels
 * than the device can work on is made smaller once, here.
 */
export async function openPhoto(file: Blob, name: string): Promise<Photo> {
  let src: CanvasImageSource, w: number, h: number, done = () => {};
  try {
    const bmp = await createImageBitmap(file);
    if (!bmp.width || !bmp.height) { bmp.close(); throw new Error('empty'); }
    src = bmp; w = bmp.width; h = bmp.height; done = () => bmp.close();
  } catch {
    const url = URL.createObjectURL(file), img = new Image();
    try { await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error(PHOTO_UNREADABLE)); img.src = url; }); } catch { URL.revokeObjectURL(url); throw new Error(PHOTO_UNREADABLE); }
    if (!img.naturalWidth || !img.naturalHeight) { URL.revokeObjectURL(url); throw new Error(PHOTO_UNREADABLE); }
    src = img; w = img.naturalWidth; h = img.naturalHeight; done = () => URL.revokeObjectURL(url);
  }
  // Onto a canvas of our own in every case: the file is let go, and what is kept is pixels only.
  const s = Math.min(1, Math.sqrt(maxArea() / (w * h))), [c, g] = canvasOf(w * s, h * s);
  g.drawImage(src, 0, 0, c.width, c.height); done();
  const [small, sg] = canvasOf(...((k) => [c.width * k, c.height * k] as [number, number])(Math.min(1, 512 / Math.max(c.width, c.height))));
  sg.drawImage(c, 0, 0, small.width, small.height);
  return { src: c, w: c.width, h: c.height, name, levels: levelsOf(sg.getImageData(0, 0, small.width, small.height)) };
}

export interface Size { /** Longest side in pixels; nothing = the photo's own size. */ side?: number; /** Twice the photo's own size. */ enlarge?: boolean }
/** Width and height a saved picture will have. */
export function outSize(p: Photo, d: Doc, size: Size = {}): [number, number] {
  const [w, h] = sizeOf(p.w, p.h, d.geom), s = fit(w, h, size.side ?? Infinity, maxArea(), size.enlarge ? 2 : 1);
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

/** The pixels of the photo in its shape, without look and drawings: what the screen and the result start from. */
export function basePixels(p: Photo, geom: Geom, side: number, area: number, most = 1): ImageData {
  const [w, h] = sizeOf(p.w, p.h, geom), s = fit(w, h, side, area, most), [c, g] = canvasOf(w * s, h * s);
  draw(g, p.src, p.w, p.h, geom, s);
  return g.getImageData(0, 0, c.width, c.height);
}

/** The finished picture on a canvas. `ground` is put behind see-through parts (JPEG has none). */
export function makePicture(p: Photo, d: Doc, size: Size = {}, ground?: string): HTMLCanvasElement {
  const [w, h] = outSize(p, d, size), [fw] = sizeOf(p.w, p.h, d.geom), [c, g] = canvasOf(w, h);
  if (ground) { g.fillStyle = ground; g.fillRect(0, 0, w, h); }
  draw(g, p.src, p.w, p.h, d.geom, w / fw);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const filter = filterOf(d.filter);
  if (!isNeutral(d.look) || filter.id !== 'none') {
    const out = render(g.getImageData(0, 0, w, h), d.look, p.levels, filter, d.strength);
    g.putImageData(new ImageData(out.data as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  }
  drawItems(g, d.items);
  return c;
}

export const KINDS = { jpeg: { label: 'JPEG', type: 'image/jpeg', ext: 'jpg', lossy: true }, png: { label: 'PNG', type: 'image/png', ext: 'png', lossy: false }, webp: { label: 'WebP', type: 'image/webp', ext: 'webp', lossy: true } } as const;
export type Kind = keyof typeof KINDS;
export const baseName = (name: string): string => (name.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'photo');

/** The finished picture as a file. Drawing it anew also leaves behind what a camera writes into a photo, such as the place it was taken. */
export async function toFile(p: Photo, d: Doc, kind: Kind, quality: number, size: Size = {}): Promise<File> {
  const k = KINDS[kind], c = makePicture(p, d, size, kind === 'jpeg' ? '#fff' : undefined);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, k.type, k.lossy ? quality : undefined));
  // A browser that cannot write the kind answers with a PNG or with nothing.
  if (!blob || blob.type !== k.type) throw new Error(kind === 'webp' ? 'This browser cannot save WebP. Choose JPEG or PNG.' : 'The picture could not be made. It may be too large for this device: choose a smaller size.');
  return new File([blob], `${baseName(p.name)}-edit.${k.ext}`, { type: k.type });
}
export { FULL };
