// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

declare module 'diff3' {
  export default function diff3Merge(a: string[], o: string[], b: string[]): { ok?: string[]; conflict?: { a: string[]; o: string[]; b: string[]; aIndex: number; oIndex: number; bIndex: number } }[];
}
