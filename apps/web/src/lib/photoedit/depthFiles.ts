// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The files behind "3D from a photo" in PhotoEdit. Plain data: the build reads it too (vite.depth.ts).
 *
 * The model is Depth Anything V2 Small (Apache 2.0, see NOTICE): it looks at one photo and says for every point how
 * far away it is. Ours is the published model with its weights stored as bytes (tools/depth/build.py), kept in
 * apps/web/models. The program that runs it is ONNX Runtime (MIT), from its npm package. Both are served from our
 * own site under the names here, and a device compares the model with the sum before using it.
 */
export const DEPTH = {
  /** The folder's name changes with the runtime's version: browsers keep it for good. */
  dir: '/assets/depth-1.31.1/',
  runtime: {
    'ort-wasm-simd-threaded.mjs': '30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3',
    'ort-wasm-simd-threaded.wasm': '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
  } as Record<string, string>,
  model: { from: 'depth-anything-v2-small-q8.onnx', sha256: '0989b27892b36d0f2015fc91921126c0576b7cc5602c4cc2240984a7016c79a8', bytes: 26951822, input: 'l_x_', output: 'select_36' },
  /** The model looks at a square of this many points on a side. */
  side: 518,
  /** What a device downloads once, in MB, for the words on the button. */
  mb: 41,
};
/** A model as the site serves it: its file in apps/web/models, its sum and size, and what its input and answer are called. */
export interface Model { from: string; sha256: string; bytes: number; input: string; output: string }
export const modelUrl = (m: Model = DEPTH.model): string => `${DEPTH.dir}${m.sha256}.onnx`;

/**
 * The model behind the cut-out of the Sticker maker: U2-Net in its small form (Apache 2.0, see NOTICE). It looks at a
 * photo and says for every point whether it belongs to the thing the photo shows. It is run by the same program.
 */
export const CUT = {
  model: { from: 'u2netp.onnx', sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8', bytes: 4574861, input: 'input.1', output: '1959' } as Model,
  side: 320,
  /** What a device downloads once, in MB: the model and the program. */
  mb: 18,
};
