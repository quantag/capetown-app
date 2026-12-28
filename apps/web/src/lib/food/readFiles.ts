// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The files that read a receipt (./read.ts): small models of PaddleOCR (Apache 2.0, see apps/web/models/food/NOTICE)
 * made by tools/food/receipt.py. One finds the lines of text on a photo, one reads Latin letters, one Cyrillic.
 * Plain data: the build reads it too (vite.food.ts). The program that runs them is the one PhotoEdit has
 * (../photoedit/depthFiles.ts).
 */
export interface ReadFile { from: string; sha256: string; bytes: number }
export const READ = {
  lines: { from: 'receipt-lines.onnx', sha256: 'c8d903b10ce40d8fc7f470958f3d585f177e7f7be7443ad8ad59daea088380e1', bytes: 521044 },
  latin: { from: 'receipt-latin.onnx', sha256: 'ad510898e152d1db3acae5e791f50a1395a68e393ddf357dc4c3f6363016ed9d', bytes: 2131479 },
  cyrillic: { from: 'receipt-cyrillic.onnx', sha256: '077976896f10c62064a4dfc1c86617c75dc9963b6d68a6fcacac5d958290be7b', bytes: 2133285 },
  latinLetters: { from: 'receipt-latin.txt', sha256: '7274e68c7675355e45dd75c360c83faa0d0624de33a704c799a7da8897662201', bytes: 2617 },
  cyrillicLetters: { from: 'receipt-cyrillic.txt', sha256: '90822a96058eb83f8e637ace75f90cbd36c41253f9dbdfb88fcf5a2bdd50d669', bytes: 2782 },
} satisfies Record<string, ReadFile>;
export type ReadPart = keyof typeof READ;
/** Under its sum as its name, so browsers may keep it for good. */
export const readUrl = (f: ReadFile): string => `/food/${f.sha256.slice(0, 16)}.bin`;
