// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Where `what` stands in `text`, letter case aside: [start, end) of each place, none over another. `what` is plain text, never a pattern. */
export function findAll(text: string, what: string): [number, number][] {
  if (!what) return [];
  // Not by comparing lower-case copies: some letters change their length there, and every later place would be off.
  const re = new RegExp(what.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'), 'giu');
  return Array.from(text.matchAll(re), (m) => [m.index, m.index + m[0].length]);
}

/** At most this many places are marked on each side of the current one: a single letter can stand in a file 200,000 times. */
export const MARKED = 200;
export interface Piece { s: string; /** The number of the place, for a marked piece. */ n?: number }
/** The text cut into pieces, the places around number `at` marked. The pieces together are always the whole text. */
export function marked(text: string, places: [number, number][], at: number): Piece[] {
  const out: Piece[] = []; let end = 0;
  for (let n = Math.max(0, at - MARKED); n < Math.min(places.length, at + MARKED + 1); n++) {
    const [a, b] = places[n]!;
    if (a > end) out.push({ s: text.slice(end, a) });
    out.push({ s: text.slice(a, b), n }); end = b;
  }
  if (end < text.length) out.push({ s: text.slice(end) });
  return out;
}
