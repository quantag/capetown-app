// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import { DEPTH, modelUrl, type Model } from './depthFiles';
import type { Answer, Ask } from './depthWorker';

/**
 * How far away every point of a photo is, worked out on this device by a model that is downloaded once
 * (depthFiles.ts). The photo goes nowhere. On the public pages this asks for the sign-in: the model and the right
 * to run it are part of the messenger's site only.
 */

/** Kept between visits, and across versions of the app (public/sw.js leaves it alone). */
export const STORE = 'capetown-depth';
/** Nearness for a grid of points: 1 is nearest to the camera, 0 farthest. */
export interface Depth { width: number; height: number; data: Float32Array }

export const canDepth = (): boolean => typeof Worker !== 'undefined' && typeof caches !== 'undefined' && typeof WebAssembly !== 'undefined' && !!globalThis.crypto?.subtle;
/** True when the model is on this device already. */
export async function modelKept(): Promise<boolean> {
  try { return !!(await (await caches.open(STORE)).match(modelUrl())); } catch { return false; }
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** A model from this device, or downloaded and kept. `part`: what the person calls it, "3D part". */
async function fetchModel(m: Model, part: string, say: (text: string) => void, signal?: AbortSignal): Promise<ArrayBuffer> {
  const url = modelUrl(m), c = await caches.open(STORE), had = await c.match(url);
  if (had) {
    const b = await had.arrayBuffer();
    if (hex(await crypto.subtle.digest('SHA-256', b)) === m.sha256) return b;
    await c.delete(url);
  }
  const r = await fetch(url, { signal, cache: 'no-store' }).catch((e) => { throw signal?.aborted ? e : new Error(`No connection. The ${part} could not be downloaded.`); });
  if (!r.ok || !r.body) throw new Error(`The ${part} could not be downloaded. Try again later.`);
  const whole = new Uint8Array(m.bytes), reader = r.body.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > whole.length) throw new Error(`The ${part} did not arrive whole. Try again.`);
    whole.set(value, at); at += value.length;
    say(`Downloading ${Math.round((at / whole.length) * 100)}%`);
  }
  if (at !== whole.length || hex(await crypto.subtle.digest('SHA-256', whole.buffer)) !== m.sha256) throw new Error(`The ${part} did not arrive whole. Try again.`);
  // Kept for next time; a device that is full simply downloads again.
  await c.put(url, new Response(whole.slice(), { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return whole.buffer;
}

/** Lets a model look at a picture, made into a square of `side` points, in a worker of its own. Gives its answer for every point. */
export async function askModel(m: Model, side: number, part: string, picture: CanvasImageSource, say: (text: string) => void, signal?: AbortSignal): Promise<Float32Array> {
  const c = document.createElement('canvas'); c.width = c.height = side;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('This browser has no memory left for the picture. Close other pages and try again.');
  g.imageSmoothingQuality = 'high'; g.drawImage(picture, 0, 0, side, side);
  const pixels = modelInput(g.getImageData(0, 0, side, side).data);
  const bytes = await fetchModel(m, part, say, signal);
  say('Looking at the photo…');
  const w = new Worker(new URL('./depthWorker.ts', import.meta.url), { type: 'module' });
  try {
    const got = await new Promise<Answer>((ok, no) => {
      w.onmessage = (e: MessageEvent<Answer>) => ok(e.data);
      w.onerror = (e) => no(new Error(e.message || `The ${part} could not be started.`));
      signal?.addEventListener('abort', () => no(new DOMException('Stopped', 'AbortError')));
      w.postMessage({ model: bytes, pixels, side, input: m.input, output: m.output } satisfies Ask, [bytes, pixels.buffer]);
    });
    if ('error' in got) { console.warn(part, got.error); throw new Error(`The ${part} did not work on this device. It may be short of memory: close other pages and try again.`); }
    return got.points;
  } finally { w.terminate(); }
}

/** The photo as the models want it: a square, three planes of numbers. */
export function modelInput(rgba: Uint8ClampedArray): Float32Array {
  const n = rgba.length / 4, out = new Float32Array(n * 3), mean = [0.485, 0.456, 0.406], dev = [0.229, 0.224, 0.225];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / 255 - mean[c]) / dev[c];
  return out;
}
/** The model's answer as nearness between 0 and 1, with single wild points left out of the scale, and a little smoothing. */
export function soundDepth(raw: Float32Array, side: number): Depth {
  const sorted = raw.filter((v) => Number.isFinite(v)).sort(), lo = sorted[Math.floor(sorted.length * 0.01)] ?? 0, hi = sorted[Math.floor(sorted.length * 0.99)] ?? 1, span = hi - lo || 1;
  const a = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) { const v = (raw[i] - lo) / span; a[i] = v < 0 || !(v === v) ? 0 : v > 1 ? 1 : v; }
  const out = new Float32Array(raw.length);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    let sum = 0, count = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < side && xx >= 0 && xx < side) { sum += a[yy * side + xx]; count++; } }
    out[y * side + x] = sum / count;
  }
  return { width: side, height: side, data: out };
}

/**
 * Works out the depth of a picture. Takes a few seconds on a computer and up to half a minute on a phone.
 * `say` gets words for the person while it goes on.
 */
export async function depthOf(picture: CanvasImageSource, say: (text: string) => void, signal?: AbortSignal): Promise<Depth> {
  if (isGuest()) throw needAccount('Making 3D from a photo works in GateCape, with a free account. It is done on your device there.');
  if (!canDepth()) throw new Error('This browser cannot make 3D from a photo.');
  return soundDepth(await askModel(DEPTH.model, DEPTH.side, '3D part', picture, say, signal), DEPTH.side);
}
