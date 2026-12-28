// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ImageClassifier } from '@mediapipe/tasks-vision';
import { isGuest, needAccount } from '../guest';
import type { Food } from './find';
import { MODEL } from './model';
import { READ, readUrl } from './readFiles';
import type { Table } from './table';

/**
 * Naming the dish on a photo, on the device. The model (./model.ts) knows about two thousand dishes by sight and
 * gives its best guesses; each guess is tied to a food of the table where the table has that dish, or to the nearest
 * kind of food ("a soup"). The person picks one: the model is often wrong and knows nothing of the amount.
 *
 * The photo stays on the device. It is not sent anywhere and not kept; the model is fetched once from our own site
 * (21 MB) and kept by the browser.
 */
export const MODEL_MB = Math.round(MODEL.bytes / 1048576);
export interface Seen {
  dish: string;
  /** How sure the model is, 0 to 1. */
  sure: number;
  /** The food of the table that is this dish, or (with `near`) only the kind of food it is. */
  food?: Food; near?: true;
}
const CACHE = 'capetown-food', WASM = '/mediapipe/wasm';
/** What this version keeps there: the model of dishes, and the files that read a receipt (./read.ts). */
const OURS = new Set([MODEL.url, ...Object.values(READ).map(readUrl)]);
let loading: Promise<ImageClassifier> | null = null;

/** The model is run only when it is byte for byte the file this version was built with, whether fetched now or kept before. */
async function whole(b: Uint8Array): Promise<boolean> {
  if (b.length !== MODEL.bytes) return false;
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource));
  return [...sum].map((x) => x.toString(16).padStart(2, '0')).join('') === MODEL.sha256;
}
async function modelBytes(onProgress?: (mb: number) => void): Promise<Uint8Array> {
  const cache = await caches.open(CACHE).catch(() => null), kept = await cache?.match(MODEL.url).catch(() => undefined);
  if (kept) { const b = new Uint8Array(await kept.arrayBuffer()); if (await whole(b)) return b; await cache?.delete(MODEL.url).catch(() => {}); }
  const r = await fetch(MODEL.url).catch(() => null);
  // A missing file is answered with the app's page: the length tells.
  if (!r?.ok || !r.body || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error('The photo model could not be loaded. Check the connection and try again.');
  const reader = r.body.getReader(), out = new Uint8Array(MODEL.bytes);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > MODEL.bytes) throw new Error('The photo model could not be loaded.');
    out.set(value, n); n += value.length; onProgress?.(n / 1048576);
  }
  if (n !== MODEL.bytes || !(await whole(out))) throw new Error('The photo model could not be loaded. Check the connection and try again.');
  // Old models leave when a new one is kept.
  if (cache) { for (const k of await cache.keys()) if (!OURS.has(new URL(k.url).pathname)) await cache.delete(k); await cache.put(MODEL.url, new Response(out.slice(), { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {}); }
  return out;
}
export const modelKept = async (): Promise<boolean> => !!(await (await caches.open(CACHE).catch(() => null))?.match(MODEL.url).catch(() => undefined));

function load(onProgress?: (mb: number) => void): Promise<ImageClassifier> {
  loading ??= (async () => {
    const [{ ImageClassifier, FilesetResolver }, model] = await Promise.all([import('@mediapipe/tasks-vision'), modelBytes(onProgress)]);
    const files = await FilesetResolver.forVisionTasks(WASM);
    return ImageClassifier.createFromOptions(files, { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', maxResults: 8, scoreThreshold: 0.02 });
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

/** The middle square of a picture, small: what the model looks at. */
export async function square(file: Blob, size = 384): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This file is not a picture that can be read.'); });
  const side = Math.min(bitmap.width, bitmap.height), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas;
}

/** What the picture may show, the likeliest first. On the public pages this asks for the sign-in: the model runs only in the app. */
export async function see(picture: HTMLCanvasElement, table: Table, onProgress?: (mb: number) => void): Promise<Seen[]> {
  if (isGuest()) throw needAccount('Recognising a photo works in the GateCape app, with a free account.');
  const classifier = await load(onProgress), out: Seen[] = [];
  for (const c of classifier.classify(picture).classifications[0]?.categories ?? []) {
    const dish = c.displayName || c.categoryName;
    if (!dish || dish.startsWith('/') || dish.startsWith('__')) continue;
    const food = table.foods[table.dishes[c.index]], near = table.foods[table.near[c.index]];
    out.push({ dish, sure: c.score, ...(food ? { food } : near ? { food: near, near: true as const } : {}) });
  }
  return out;
}
