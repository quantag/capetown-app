// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import { SIDE } from './pack';

/**
 * Names the car in a picture, away from the window so that it stays smooth: the model (ONNX Runtime, MIT licence)
 * turns the picture into 512 numbers, and the rows of names.bin that point the same way are the likely cars.
 * The picture comes from the window and the answer goes back to it; nothing here talks to a server.
 */
type Ask = { id: number; start?: { eye: ArrayBuffer; names: ArrayBuffer }; image?: Float32Array };
export type Guess = { q: number; score: number };
export type Answer = { id: number; error?: string; ok?: true; cars?: Guess[]; other?: number };

let session: ort.InferenceSession | null = null;
let ids: Uint32Array, rows: Int8Array, count = 0, width = 0;

async function start(eye: ArrayBuffer, names: ArrayBuffer) {
  const head = new DataView(names);
  if (String.fromCharCode(...new Uint8Array(names, 0, 4)) !== 'CARS') throw new Error('names');
  count = head.getUint32(4, true); width = head.getUint32(8, true);
  ids = new Uint32Array(names.slice(12, 12 + 4 * count)); rows = new Int8Array(names, 12 + 4 * count, count * width);
  // One thread: a page gets more only when it is cut off from other sites, which the messenger is not.
  ort.env.wasm.numThreads = 1;
  session = await ort.InferenceSession.create(eye, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}

async function look(image: Float32Array): Promise<{ cars: Guess[]; other: number }> {
  const out = await session!.run({ image: new ort.Tensor('float32', image, [1, 3, SIDE, SIDE]) });
  const v = out.vector.data as Float32Array, best: Guess[] = [];
  let other = -1;
  for (let r = 0, at = 0; r < count; r++, at += width) {
    let s = 0;
    for (let i = 0; i < width; i++) s += rows[at + i] * v[i];
    s /= 127;
    if (!ids[r]) { if (s > other) other = s; continue; }
    if (best.length < 12 || s > best[best.length - 1].score) {
      best.push({ q: ids[r], score: s }); best.sort((a, b) => b.score - a.score);
      if (best.length > 12) best.pop();
    }
  }
  return { cars: best, other };
}

self.onmessage = async ({ data }: MessageEvent<Ask>) => {
  const say = (a: Omit<Answer, 'id'>) => (self as DedicatedWorkerGlobalScope).postMessage({ id: data.id, ...a } satisfies Answer);
  try {
    if (data.start) { await start(data.start.eye, data.start.names); say({ ok: true }); }
    else if (data.image) say(await look(data.image));
  } catch (e) { say({ error: e instanceof Error ? e.message : String(e) }); }
};
