// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Naming a car in a photo, on the device: the files it needs (./pack.ts), kept after the first download, and the
 * worker that does it (./worker.ts). The photo goes from the window to that worker and nowhere else: nothing here
 * sends it to a server, and it is not kept.
 */
import { isGuest, needAccount } from '../guest';
import { MEAN, PACK, SIDE, STD, packUrl, type PackFile } from './pack';
import type { Answer, Guess } from './worker';

/** The same for every account on the device, and nothing of a person in it. public/sw.js knows this name too, so that a new version of the app leaves the files alone. */
const STORE = 'capetown-cars';

export async function kept(): Promise<boolean> {
  const c = await caches.open(STORE), have = new Set((await c.keys()).map((r) => new URL(r.url).pathname)), known = new Set(PACK.map(packUrl));
  // A file of an older model is of no use to anybody any more.
  for (const path of have) if (!known.has(path)) void c.delete(path);
  return PACK.every((f) => have.has(packUrl(f)));
}
export async function forget(): Promise<void> { await caches.delete(STORE); }

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Fetches what is missing. `got` hears how many bytes have arrived. A file that came whole stays when it is stopped. */
export async function load(got: (bytes: number) => void, signal: AbortSignal): Promise<void> {
  // The public pages may not run the program that reads a picture (their Content-Security-Policy), and naming a car is an action.
  if (isGuest()) throw needAccount('A photo is looked at on your device, by a program that is downloaded once. That works in GateCape, with a free account.');
  const c = await caches.open(STORE);
  let sum = 0;
  for (const f of PACK) {
    if (!(await c.match(packUrl(f)))) {
      const r = await fetch(packUrl(f), { signal, cache: 'no-store' }).catch((e) => { throw signal.aborted ? e : new Error('No connection. The download could not start.'); });
      // A site answers with its home page where it has no such file.
      if (!r.ok || !r.body || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error('This can’t be downloaded right now. Try again later.');
      const parts: Uint8Array<ArrayBuffer>[] = [], reader = r.body.getReader();
      let n = 0;
      try {
        for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; got(sum + Math.min(n, f.bytes)); }
      } catch (e) { throw signal.aborted ? e : new Error('The connection broke. Press Download to go on.'); }
      const whole = await new Blob(parts).arrayBuffer();
      if (hex(await crypto.subtle.digest('SHA-256', whole)) !== f.sha256) throw new Error('The download did not arrive whole. Try again.');
      try { await c.put(packUrl(f), new Response(whole, { headers: { 'content-type': 'application/octet-stream' } })); }
      catch { throw new Error('There is not enough room on this device.'); }
    }
    sum += f.bytes; got(sum);
  }
}
async function file(f: PackFile): Promise<ArrayBuffer> {
  const r = await (await caches.open(STORE)).match(packUrl(f));
  if (!r) throw new Error('The download is missing on this device. Load it again.');
  return r.arrayBuffer();
}

/** WebAssembly with SIMD (iOS 16.4, and other browsers since 2021): a tiny program that uses it is accepted or not. */
export const canSee = () => typeof Worker !== 'undefined' && typeof caches !== 'undefined' && typeof createImageBitmap !== 'undefined' && typeof WebAssembly !== 'undefined'
  && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

/**
 * The middle square of a photo, as the model wants it: 224 points a side, three colours one after another.
 * `canvas` gets the same square to show what was looked at.
 */
export async function square(photo: Blob): Promise<{ image: Float32Array; shown: string }> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This file is not a picture that the browser can read.'); });
  try {
    const side = Math.min(bitmap.width, bitmap.height), draw = (px: number) => {
      const c = document.createElement('canvas'); c.width = c.height = px;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, px, px);
      return { c, g };
    };
    // Halved step by step: one large step down loses the fine lines that tell two cars apart.
    let px = SIDE; while (px * 2 <= side && px < SIDE * 4) px *= 2;
    let big = draw(px);
    while (px > SIDE) { px /= 2; const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(big.c, 0, 0, px, px); big = { c, g }; }
    const d = big.g.getImageData(0, 0, SIDE, SIDE).data, n = SIDE * SIDE, image = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) image[k * n + i] = (d[i * 4 + k] / 255 - MEAN[k]) / STD[k];
    return { image, shown: big.c.toDataURL('image/jpeg', 0.85) };
  } finally { bitmap.close(); }
}

export interface Seen { cars: (Guess & { share: number })[]; /** Nothing in the photo looks like a car. */ none: boolean }
/** The worker with the model in it. Close it when the window closes: it holds about 150 MB. */
export class Eye {
  private worker: Worker | null = null;
  private ready: Promise<unknown> | null = null;
  private asks = new Map<number, { ok: (a: Answer) => void; no: (e: Error) => void }>();
  private n = 0;

  private ask(what: object, move: Transferable[] = []): Promise<Answer> {
    return new Promise((ok, no) => { const id = ++this.n; this.asks.set(id, { ok, no }); this.worker!.postMessage({ id, ...what }, move); });
  }
  private start(): Promise<unknown> {
    return (this.ready ??= (async () => {
      const [eye, names] = await Promise.all(PACK.map(file));
      const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
      w.onmessage = ({ data }: MessageEvent<Answer>) => { const a = this.asks.get(data.id); this.asks.delete(data.id); if (data.error) a?.no(new Error('The photo could not be looked at on this device.')); else a?.ok(data); };
      w.onerror = () => this.stop(new Error('The program that looks at photos could not start. Check the connection and try again.'));
      await this.ask({ start: { eye, names } }, [eye, names]);
    })().catch((e) => { this.stop(e); throw e; }));
  }
  private stop(e: Error) { this.worker?.terminate(); this.worker = null; this.ready = null; for (const a of this.asks.values()) a.no(e); this.asks.clear(); }
  close() { this.stop(new Error('closed')); }

  async see(image: Float32Array): Promise<Seen> {
    await this.start();
    const a = await this.ask({ image }, [image.buffer]), cars = a.cars ?? [];
    // How sure: the model's own scale (100) turns the distances into shares among the likely cars.
    const top = cars[0]?.score ?? 0, e = cars.map((c) => Math.exp(100 * (c.score - top))), all = e.reduce((x, y) => x + y, 0) || 1;
    return { cars: cars.map((c, i) => ({ ...c, share: e[i] / all })), none: !cars.length || (a.other ?? 0) > top };
  }
}
