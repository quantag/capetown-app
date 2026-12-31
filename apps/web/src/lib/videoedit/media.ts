// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { newId, type Kind, type Source } from './model';

/**
 * VideoEdit: the files of a film. A video, a photo or a piece of music is opened by the browser itself, on this
 * device; nothing is sent anywhere. What the browser cannot play cannot be used (it says so).
 */
export interface Media {
  source: Source;
  /** The file, as an address only this page can read. */
  url: string; file: Blob;
  /** A photo, made small enough for any phone. */
  image?: HTMLCanvasElement;
  /** A small picture for the lists. */
  thumb: string;
}
/** The largest file, the longest video and the largest side of a photo that are taken. */
export const OPEN_BYTES = 2 * 1024 * 1024 * 1024, MAX_SECONDS = 3600, PHOTO_SIDE = 1920, MAX_FILES = 60;
/** A file from the Disk is held in memory whole, so those are smaller and fewer at a time. */
export const DISK_BYTES = 512 * 1024 * 1024;
const VIDEO = /\.(mp4|m4v|mov|webm|mkv|ogv|3gp)$/i, AUDIO = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i, IMAGE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
export const ACCEPT = 'video/*,image/*,audio/*,.mkv,.mov,.m4a,.opus,.flac';
export function kindOf(name: string, type: string): Kind | null {
  if (type.startsWith('video/') || VIDEO.test(name)) return 'video';
  if (type.startsWith('audio/') || AUDIO.test(name)) return 'audio';
  if (type.startsWith('image/') || IMAGE.test(name)) return 'image';
  return null;
}
export const fits = (name: string, type: string): boolean => kindOf(name, type) !== null;

const once = (el: HTMLElement, ok: string, ms: number, what: string) => new Promise<void>((yes, no) => {
  const end = (f: () => void) => { clearTimeout(timer); el.removeEventListener(ok, good); el.removeEventListener('error', bad); f(); };
  const good = () => end(yes), bad = () => end(() => no(new Error(what)));
  const timer = setTimeout(bad, ms);
  el.addEventListener(ok, good); el.addEventListener('error', bad);
});
function small(src: CanvasImageSource, w: number, h: number, side: number): HTMLCanvasElement {
  const k = Math.min(1, side / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
const NOTE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#2b3340"/><path d="M19 33V17l14-3v15" fill="none" stroke="#9fb4cc" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="33" r="3.500" fill="#9fb4cc"/><circle cx="30" cy="29" r="3.500" fill="#9fb4cc"/></svg>');

/** Opens one file and learns what the film needs to know of it: how long it is, how large, and a small picture. */
export async function openMedia(file: Blob, name: string): Promise<Media> {
  const kind = kindOf(name, file.type);
  if (!kind) throw new Error(`${name}: this is no video, photo or sound file.`);
  if (file.size > OPEN_BYTES) throw new Error(`${name}: this file is too large to open here.`);
  const url = URL.createObjectURL(file), id = newId();
  try {
    if (kind === 'image') {
      const img = new Image(); img.src = url;
      await once(img, 'load', 20_000, `${name}: this browser cannot show the picture.`);
      const image = small(img, img.naturalWidth, img.naturalHeight, PHOTO_SIDE);
      return { source: { id, name, kind, dur: 0, w: image.width, h: image.height }, url, file, image, thumb: small(image, image.width, image.height, 160).toDataURL('image/jpeg', 0.7) };
    }
    const el = document.createElement('video');
    el.preload = 'auto'; el.muted = true; el.playsInline = true; el.src = url;
    await once(el, 'loadedmetadata', 30_000, `${name}: this browser cannot play the file. MP4 (H.264) and WebM work nearly everywhere; Convert makes one from other formats.`);
    // A recording of a browser often does not know its own length until its end was looked at.
    if (!Number.isFinite(el.duration)) { el.currentTime = 1e7; await once(el, 'seeked', 15_000, `${name}: the length of this file cannot be read.`).catch(() => {}); }
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    if (dur < 0.1) throw new Error(`${name}: the length of this file cannot be read.`);
    if (dur > MAX_SECONDS) throw new Error(`${name}: longer than an hour, which is too long for this editor.`);
    let thumb = NOTE, w = el.videoWidth, h = el.videoHeight;
    const real: Kind = kind === 'video' && w && h ? 'video' : 'audio';
    if (real === 'video') {
      try { el.currentTime = Math.min(0.5, dur / 3); await once(el, 'seeked', 10_000, ''); thumb = small(el, w, h, 160).toDataURL('image/jpeg', 0.7); } catch { /* a grey tile then */ }
    } else { w = 0; h = 0; }
    el.removeAttribute('src'); el.load();
    return { source: { id, name, kind: real, dur: Math.round(dur * 1000) / 1000, w, h }, url, file, thumb };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}
export const closeMedia = (m: Media) => URL.revokeObjectURL(m.url);

/**
 * Three drawn pictures (a morning, an evening, a night) for the example film and for the small pictures of the
 * libraries. They are drawn here, so the example needs no file and nothing of anyone's.
 */
export function drawn(n: number, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!, sky = g.createLinearGradient(0, 0, 0, h), look = [['#5fb7f2', '#d9f1ff', '#fff3b0', '#2e9d62', '#1b7a4a'], ['#3a2a6b', '#ff8a4c', '#ffd27a', '#5b2d5e', '#2b1a3f'], ['#070b24', '#1c2a5c', '#f4f1dc', '#10203a', '#060d1c']][n % 3];
  sky.addColorStop(0, look[0]); sky.addColorStop(0.75, look[1]); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const u = Math.min(w, h);
  if (n % 3 === 2) { g.fillStyle = '#fff'; for (let i = 0; i < 70; i++) { const x = ((i * 7919) % 1000) / 1000, y = ((i * 6131) % 1000) / 1000; g.globalAlpha = 0.4 + ((i * 37) % 60) / 100; g.fillRect(x * w, y * h * 0.6, u * 0.006, u * 0.006); } g.globalAlpha = 1; }
  g.fillStyle = look[2]; g.beginPath(); g.arc(w * (n % 3 === 1 ? 0.5 : 0.72), h * (n % 3 === 1 ? 0.62 : 0.24), u * (n % 3 === 1 ? 0.2 : 0.11), 0, 7); g.fill();
  for (let k = 0; k < 2; k++) {
    g.fillStyle = look[3 + k]; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= 20; x++) g.lineTo((x / 20) * w, h * (0.66 + k * 0.12) - Math.sin(x * (0.7 + k * 0.5) + n * 2 + k) * h * 0.06 - (k ? 0 : Math.max(0, Math.sin(x * 0.33 + n)) * h * 0.12));
    g.lineTo(w, h); g.closePath(); g.fill();
  }
  return c;
}
export async function drawnMedia(n: number, name: string): Promise<Media> {
  const c = drawn(n, 1280, 1280), file = await new Promise<Blob>((yes, no) => c.toBlob((b) => (b ? yes(b) : no(new Error('The example could not be drawn.'))), 'image/jpeg', 0.9));
  return { source: { id: newId(), name, kind: 'image', dur: 0, w: c.width, h: c.height }, url: URL.createObjectURL(file), file, image: c, thumb: small(c, c.width, c.height, 160).toDataURL('image/jpeg', 0.7) };
}
