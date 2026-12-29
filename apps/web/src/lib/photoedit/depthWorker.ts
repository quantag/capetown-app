// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/// <reference lib="webworker" />
// Runs a model that looks at a photo (depth, or the cut-out of the Sticker maker) away from the page, so the page stays alive for the seconds it takes. One photo, one answer:
// the page ends this worker afterwards, and the memory of the model goes with it.
import * as ort from 'onnxruntime-web/wasm';
import { DEPTH } from './depthFiles';

export interface Ask { model: ArrayBuffer; pixels: Float32Array; side: number; input: string; output: string }
export type Answer = { points: Float32Array } | { error: string };

self.onmessage = async (e: MessageEvent<Ask>) => {
  try {
    ort.env.wasm.wasmPaths = new URL(DEPTH.dir, self.location.origin).href;
    // More than one thread needs an isolated page, which the messenger is not.
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(e.data.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    const out = await session.run({ [e.data.input]: new ort.Tensor('float32', e.data.pixels, [1, 3, e.data.side, e.data.side]) });
    const points = new Float32Array(out[e.data.output].data as Float32Array);
    (self as unknown as Worker).postMessage({ points } satisfies Answer, [points.buffer]);
  } catch (err: any) {
    (self as unknown as Worker).postMessage({ error: String(err?.message ?? err) } satisfies Answer);
  }
};
