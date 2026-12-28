// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the lines of two texts have in common and what not (Myers), with caps set before anything is compared: both
 * sides may be written by a stranger. Plain work with no imports, done in the worker.
 */
export interface Row { /** ' ' in both, '-' only before, '+' only after, '@' lines left out here. */ k: ' ' | '-' | '+' | '@'; t: string; a?: number; b?: number }
export type Diff = { rows: Row[]; added: number; removed: number; cut?: true } | { why: 'binary' | 'large' };
export const DIFF = { bytes: 1024 * 1024, lines: 20_000, steps: 3000, rows: 4000, line: 2000 };
const CONTEXT = 3;

export const isBinary = (b: Uint8Array) => b.subarray(0, 8000).includes(0);
const lines = (t: string) => { const l = t.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };

/** Pairs of equal lines, in order. Null: more differs than is worth finding out. */
function common(a: string[], b: string[]): [number, number][] | null {
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) s++;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - s, m = eb - s, max = Math.min(n + m, DIFF.steps), off = max + 1, mid: [number, number][] = [];
  if (n && m) {
    const v = new Int32Array(2 * max + 3), trace: Int32Array[] = [];
    let end = -1;
    for (let d = 0; d <= max && end < 0; d++) {
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1, y = x - k;
        while (x < n && y < m && a[s + x] === b[s + y]) { x++; y++; }
        v[off + k] = x;
        if (x >= n && y >= m) { end = d; break; }
      }
    }
    if (end < 0) return null;
    for (let d = end, x = n, y = m; d >= 0; d--) {
      const t = trace[d], at = (k: number) => t[k + d + 1], k = x - y;
      const pk = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1, px = d ? at(pk) : 0, py = d ? px - pk : 0;
      while (x > px && y > py) { mid.push([s + --x, s + --y]); }
      x = px; y = py;
    }
    mid.reverse();
  }
  const out: [number, number][] = [];
  for (let i = 0; i < s; i++) out.push([i, i]);
  out.push(...mid.filter(([x, y]) => x >= s && y >= s));
  for (let i = 0; ea + i < a.length; i++) out.push([ea + i, eb + i]);
  return out;
}

/** `before` or `after` null: there was, or is, no such file. */
export function diff(before: Uint8Array | null, after: Uint8Array | null): Diff {
  const x = before ?? new Uint8Array(0), y = after ?? new Uint8Array(0);
  if (isBinary(x) || isBinary(y)) return { why: 'binary' };
  if (x.length > DIFF.bytes || y.length > DIFF.bytes) return { why: 'large' };
  const dec = new TextDecoder(), a = lines(dec.decode(x)), b = lines(dec.decode(y));
  if (a.length > DIFF.lines || b.length > DIFF.lines) return { why: 'large' };
  const pairs = common(a, b);
  const all: Row[] = [];
  let i = 0, j = 0, added = 0, removed = 0;
  const cutLine = (t: string) => (t.length > DIFF.line ? `${t.slice(0, DIFF.line)}…` : t);
  for (const [p, q] of [...(pairs ?? []), [a.length, b.length]]) {
    while (i < p) { all.push({ k: '-', t: cutLine(a[i]), a: ++i }); removed++; }
    while (j < q) { all.push({ k: '+', t: cutLine(b[j]), b: ++j }); added++; }
    if (i < a.length && j < b.length) all.push({ k: ' ', t: cutLine(a[i]), a: ++i, b: ++j });
  }
  // Only what is near a change, with a mark where lines are left out.
  const near = new Uint8Array(all.length);
  all.forEach((r, n) => { if (r.k !== ' ') for (let c = Math.max(0, n - CONTEXT); c <= Math.min(all.length - 1, n + CONTEXT); c++) near[c] = 1; });
  const rows: Row[] = [];
  for (let n = 0; n < all.length; n++) { if (near[n]) rows.push(all[n]); else if (rows[rows.length - 1]?.k !== '@') rows.push({ k: '@', t: '' }); if (rows.length >= DIFF.rows) return { rows, added, removed, cut: true }; }
  return { rows, added, removed };
}
