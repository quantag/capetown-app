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
export const modelUrl = (): string => `${DEPTH.dir}${DEPTH.model.sha256}.onnx`;
