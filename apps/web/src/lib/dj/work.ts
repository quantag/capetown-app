// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { analyse, type Found } from './analyse';
import { compose, padSounds } from './compose';
import type { Grid, Pcm } from './player';

/** Looks through a track, or computes one of our own, beside the page. One job, then the worker is closed. */
export type Job = { pads: true; rate: number } | { make: string; rate: number } | { left: Float32Array; right?: Float32Array; rate: number; grid?: Grid };
export type Done = Found & { pcm: Pcm };
const small = (x: Float32Array): Int16Array => { const o = new Int16Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i]; o[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32767); } return o; };

self.onmessage = (e: MessageEvent<Job>) => {
  const j = e.data, tell = (m: unknown, t: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, t);
  if ('pads' in j) { const p = padSounds(j.rate); tell(p, p.map((x) => x.buffer)); return; }
  const { left, right, grid } = 'make' in j ? compose(j.make, j.rate) : { left: j.left, right: j.right, grid: j.grid };
  const found = analyse(left, right, j.rate, grid), pcm: Pcm = { left: small(left), right: right && small(right), rate: j.rate };
  const w = found.wave;
  tell({ ...found, pcm } satisfies Done, [pcm.left.buffer, ...(pcm.right ? [pcm.right.buffer] : []), w.low.buffer, w.mid.buffer, w.high.buffer]);
};
