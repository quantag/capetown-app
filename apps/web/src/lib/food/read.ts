// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import type { Answer, Ask } from './readWorker';
import { READ, readUrl, type ReadPart } from './readFiles';
import type { Line, Picture } from './scan';

/**
 * Reading the text on a photo, on the device: three small models (./readFiles.ts, 5 MB, fetched once from our own
 * site) find the lines and read their letters. The photo is not sent anywhere and not kept. What the lines of a
 * receipt mean is in ./receipt.ts.
 */
const CACHE = 'capetown-food';
/** The long side of the picture that is read: enough for the small print of a long receipt. */
const SIDE = 2800;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** A file is used only when it is byte for byte the one this version was built with, whether fetched now or kept before. */
async function file(part: ReadPart): Promise<ArrayBuffer> {
  const f = READ[part], url = readUrl(f), cache = await caches.open(CACHE).catch(() => null);
  const right = async (b: ArrayBuffer) => b.byteLength === f.bytes && hex(await crypto.subtle.digest('SHA-256', b)) === f.sha256;
  const kept = await cache?.match(url).catch(() => undefined);
  if (kept) { const b = await kept.arrayBuffer(); if (await right(b)) return b; await cache?.delete(url).catch(() => {}); }
  const r = await fetch(url).catch(() => null), b = r?.ok ? await r.arrayBuffer().catch(() => null) : null;
  if (!b || !(await right(b))) throw new Error('What reads receipts could not be loaded. Check the connection and try again.');
  await cache?.put(url, new Response(b.slice(0), { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return b;
}

/** The whole picture, as large as it is needed for reading. */
export async function pictureOf(photo: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This file is not a picture that can be read.'); });
  const k = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k)); canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high'; g.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 1;
  return { w: d.width, h: d.height, rgba: d.data };
}

/** The lines of text on a photo. Empty when there is hardly any text. */
export async function readText(photo: Blob): Promise<Line[]> {
  if (isGuest()) throw needAccount('Reading a receipt works in the GateCape app, with a free account.');
  const picture = await pictureOf(photo);
  const [lines, latin, cyrillic, latinLetters, cyrillicLetters] = await Promise.all([file('lines'), file('latin'), file('cyrillic'), file('latinLetters'), file('cyrillicLetters')]);
  const text = new TextDecoder(), w = new Worker(new URL('./readWorker.ts', import.meta.url), { type: 'module' });
  try {
    const got = await new Promise<Answer>((ok, no) => {
      w.onmessage = (e: MessageEvent<Answer>) => ok(e.data);
      w.onerror = (e) => no(new Error(e.message || 'The reader could not be started.'));
      w.postMessage({ lines, latin, cyrillic, latinLetters: text.decode(latinLetters), cyrillicLetters: text.decode(cyrillicLetters), picture } satisfies Ask, [lines, latin, cyrillic, picture.rgba.buffer]);
    });
    if ('error' in got) { console.warn('receipt', got.error); throw new Error('The text on this photo could not be read on this device. It may be short of memory: close other pages and try again.'); }
    return got.lines;
  } finally { w.terminate(); }
}
