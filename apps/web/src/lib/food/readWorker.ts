// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/// <reference lib="webworker" />
// Reads the text on a photo away from the page, so the page stays alive for the seconds it takes. One photo, one
// answer: the page ends this worker afterwards, and the memory of the models goes with it.
import * as ort from 'onnxruntime-web/wasm';
import { DEPTH } from '../photoedit/depthFiles';
import { alphabetOf, boxes, heightOf, letters, shrink, toFind, toRead, turn, widthOf, type Line, type Picture, type Quad } from './scan';

export interface Ask { lines: ArrayBuffer; latin: ArrayBuffer; cyrillic: ArrayBuffer; latinLetters: string; cyrillicLetters: string; picture: Picture }
export type Answer = { lines: Line[] } | { error: string };

/** The long side of the picture in which lines are looked for. */
const SIDE = 1280;
/** Fewer lines than this are no receipt: a dish with a label is not read any further. */
const FEW = 4;
/** More than this is no receipt either, or one nobody can wait for. */
const MANY = 220;
type Reader = { s: ort.InferenceSession; abc: string[] };

const start = (b: ArrayBuffer) => ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
async function find(s: ort.InferenceSession, p: Picture): Promise<Quad[]> {
  const small = shrink(p, SIDE), out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', toFind(small), [1, 3, small.h, small.w]) });
  return boxes(out[s.outputNames[0]].data as Float32Array, small.w, small.h, p.w / small.w, p.h / small.h);
}
async function read(r: Reader, p: Picture, q: Quad): Promise<{ text: string; sure: number }> {
  const { data, w } = toRead(p, q), out = (await r.s.run({ [r.s.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, 48, w]) }))[r.s.outputNames[0]];
  return letters(out.data as Float32Array, out.dims[1], out.dims[2], r.abc);
}
/** How well a reader gets along with these lines, by the longest of them. */
async function trust(r: Reader, p: Picture, all: Quad[]): Promise<number> {
  const some = [...all].sort((a, b) => widthOf(b) / heightOf(b) - widthOf(a) / heightOf(a)).slice(0, 6);
  let sum = 0;
  for (const q of some) sum += (await read(r, p, q)).sure;
  return some.length ? sum / some.length : 0;
}

self.onmessage = async (e: MessageEvent<Ask>) => {
  const say = (a: Answer) => (self as unknown as Worker).postMessage(a);
  try {
    ort.env.wasm.wasmPaths = new URL(DEPTH.dir, self.location.origin).href;
    // More than one thread needs an isolated page, which the messenger is not.
    ort.env.wasm.numThreads = 1;
    const finder = await start(e.data.lines);
    let p = e.data.picture, found = await find(finder, p);
    if (found.length < FEW || found.length > MANY) return say({ lines: [] });
    const latin: Reader = { s: await start(e.data.latin), abc: alphabetOf(e.data.latinLetters) }, cyrillic: Reader = { s: await start(e.data.cyrillic), abc: alphabetOf(e.data.cyrillicLetters) };
    const best = async (q: Picture, l: Quad[]) => Math.max(await trust(latin, q, l), await trust(cyrillic, q, l));
    // A receipt that lies on its side has boxes higher than wide; one upside down is read badly.
    const side = found.filter((q) => heightOf(q) > widthOf(q) * 1.3).length > found.length / 2;
    let good = side ? 0 : await best(p, found);
    if (good < 0.8) for (const by of side ? [1, 3] as const : [2] as const) {
      const t = turn(p, by), f = await find(finder, t), g = f.length ? await best(t, f) : 0;
      if (g > good) { good = g; p = t; found = f; }
      if (good > 0.85) break;
    }
    const reader = (await trust(cyrillic, p, found)) > (await trust(latin, p, found)) ? cyrillic : latin, lines: Line[] = [];
    for (const q of found) {
      const { text, sure } = await read(reader, p, q);
      if (text && sure > 0.5) lines.push({ text, sure, x0: (q[0].x + q[3].x) / 2, y0: (q[0].y + q[3].y) / 2, x1: (q[1].x + q[2].x) / 2, y1: (q[1].y + q[2].y) / 2, h: heightOf(q) });
    }
    say({ lines });
  } catch (err: any) { say({ error: String(err?.message ?? err) }); }
};
