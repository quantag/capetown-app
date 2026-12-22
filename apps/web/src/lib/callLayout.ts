// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// How the tiles of a video call with several people are laid out. Pure arithmetic, so it can be checked for
// every number of people without a call.

/** Most tiles on one page: more would make faces too small. Further people are on further pages. */
export const pageSize = (portrait: boolean, phone: boolean): number => (portrait ? 8 : phone ? 8 : 9);

/**
 * Columns and rows for n tiles on one page. Upright: one column up to two tiles, then two columns. Sideways and
 * desktop: as close to a square arrangement as fits, wider than tall. An incomplete last row is centred by the
 * styles.
 */
export function gridFor(n: number, portrait: boolean): { cols: number; rows: number } {
  if (n <= 1) return { cols: 1, rows: 1 };
  if (portrait) {
    const cols = n <= 2 ? 1 : 2;
    return { cols, rows: Math.ceil(n / cols) };
  }
  const cols = n <= 3 ? n : n <= 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : Math.ceil(Math.sqrt(n));
  return { cols, rows: Math.ceil(n / cols) };
}

/**
 * Keeps a steady order of people (by the order they came), and brings someone who speaks from a later page to the
 * first page, in place of whoever there has been silent longest. People on the first page never move for speaking.
 */
export function arrange(order: string[], present: string[], speaking: string[], lastSpoke: Map<string, number>, per: number, now: number, pinned: string[] = []): string[] {
  const here = new Set(present);
  const next = order.filter((id) => here.has(id));
  for (const id of present) if (!next.includes(id)) next.push(id);
  for (const id of speaking) lastSpoke.set(id, now);
  if (next.length <= per) return next;
  for (const id of speaking) {
    const at = next.indexOf(id);
    if (at < per) continue;
    let quiet = -1;
    for (let i = 0; i < per; i++) {
      if (pinned.includes(next[i]) || speaking.includes(next[i])) continue;
      if (quiet < 0 || (lastSpoke.get(next[i]) ?? 0) < (lastSpoke.get(next[quiet]) ?? 0)) quiet = i;
    }
    if (quiet < 0) continue;
    [next[quiet], next[at]] = [next[at], next[quiet]];
  }
  return next;
}
