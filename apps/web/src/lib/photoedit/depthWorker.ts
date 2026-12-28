// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/// <reference lib="webworker" />
// Runs the depth model away from the page, so the page stays alive for the seconds it takes. One photo, one answer:
// the page ends this worker afterwards, and the memory of the model goes with it.
import * as ort from 'onnxruntime-web/wasm';
import { DEPTH } from './depthFiles';

export interface Ask { model: ArrayBuffer; pixels: Float32Array }
export type Answer = { depth: Float32Array } | { error: string };

self.onmessage = async (e: MessageEvent<Ask>) => {
  try {
    ort.env.wasm.wasmPaths = new URL(DEPTH.dir, self.location.origin).href;
    // More than one thread needs an isolated page, which the messenger is not.
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(e.data.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    const out = await session.run({ [DEPTH.model.input]: new ort.Tensor('float32', e.data.pixels, [1, 3, DEPTH.side, DEPTH.side]) });
    const depth = new Float32Array(out[DEPTH.model.output].data as Float32Array);
    (self as unknown as Worker).postMessage({ depth } satisfies Answer, [depth.buffer]);
  } catch (err: any) {
    (self as unknown as Worker).postMessage({ error: String(err?.message ?? err) } satisfies Answer);
  }
};
