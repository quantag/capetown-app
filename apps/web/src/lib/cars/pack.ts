// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The two files with which a car in a photo is named on the device (made by tools/cars/vectors.py): the half of TinyCLIP ViT-40M/32 (Microsoft, MIT licence) that reads a picture, and what every car
 * of the library looks like to it. They are in no repository (49 MB would stay in its history for good): the build
 * fetches them from SOURCE, puts them next to the site under the first half of their sums (vite.cars.ts) and stops
 * if a file is not the checked one. Plain data: the build reads this file too.
 */
export interface PackFile { from: string; bytes: number; sha256: string }
/** Where the files are published, unchanged for good: a new model gets a new folder here and new sums below. */
export const SOURCE = 'https://github.com/quantag/capetown-app/releases/download/cars-model-1/';
export const EYE: PackFile = { from: 'eye.onnx', bytes: 44988582, sha256: '975b38a606ac24fd0c123bcb4348c0cc102eed8df911b06cdcb0f7d5293b6552' };
export const NAMES: PackFile = { from: 'names.bin', bytes: 4277652, sha256: '746c8f991181f889f2d5f10cec7720c01d412f42b3b787878d7752f031537cf3' };
export const PACK: PackFile[] = [EYE, NAMES];
export const packUrl = (f: PackFile) => `/cars/${f.sha256.slice(0, 32)}.bin`;
export const PACK_BYTES = () => PACK.reduce((n, f) => n + f.bytes, 0);
/** The side of the square picture the model reads, and how its colours are scaled. */
export const SIDE = 224, MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
