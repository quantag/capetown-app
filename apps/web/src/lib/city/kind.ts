// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BODY, STAND_PORTAL, type Door } from './plan';
import { SIDE } from './house';

/**
 * The kind planet, behind the second portal of GateCape Village: a sunny meadow with plots on which people build
 * their houses (lib/city/house.ts). Where the plots lie, how the ground rises, what grows between them and how one
 * walks there. The same for everybody and on every visit. Plain numbers and no picture: the picture is ui/city/kind.ts.
 *
 * PLOTS STAY WHERE THEY ARE: the server keeps a plot by its number, so a plot's place must never move. The list grows
 * at its end only (PLOTS here and in apps/server/src/houses.ts), the farther ones last.
 */
export const PLOTS = 96, HALF = SIDE / 2;
export interface Plot { n: number; /** Its middle, in whole metres. */ x: number; z: number; /** Quarter turns: its front looks to the middle of the meadow. */ q: number }
/** Winding outwards from the middle; each lies at the first place that leaves a path of six metres to all before it. */
export const plots: Plot[] = (() => {
  const out: Plot[] = [];
  for (let i = 0; out.length < PLOTS; i++) {
    const a = i * 2.39996, r = 32 + 1.3 * Math.sqrt(i), x = Math.round(Math.sin(a) * r), z = Math.round(-Math.cos(a) * r);
    // The first look from the portal over the meadow stays open.
    if (Math.abs(x) < HALF + 3 && z < 0 && z > -48) continue;
    if (out.some((p) => Math.abs(p.x - x) < SIDE + 6 && Math.abs(p.z - z) < SIDE + 6)) continue;
    out.push({ n: out.length + 1, x, z, q: Math.abs(x) > Math.abs(z) ? (x > 0 ? 3 : 1) : z > 0 ? 2 : 0 });
  }
  return out;
})();
/** How far one can walk. */
export const KIND_EDGE = Math.ceil(Math.max(...plots.map((p) => Math.hypot(p.x, p.z)))) + 20;
export const POND = { x: 13, z: -5, r: 5.5 }, GREAT_TREE = { x: -12, z: -7, r: 1.5 };
export const KIND_RETURN: Door = { app: { id: 'back', name: 'GateCape Village', path: '', colour: '#7fd6a0' }, x: 0, z: 9, a: Math.PI, sx: 0, sz: 9 - STAND_PORTAL };

const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];
/** A point of the meadow in a plot's own metres (0 to SIDE), and back. */
export const toPlot = (p: Plot, x: number, z: number): [number, number] => { const dx = x - p.x, dz = z - p.z, c = COS[p.q], s = SIN[p.q]; return [dx * c - dz * s + HALF, dx * s + dz * c + HALF]; };
export const fromPlot = (p: Plot, lx: number, lz: number): [number, number] => { const a = lx - HALF, b = lz - HALF, c = COS[p.q], s = SIN[p.q]; return [p.x + a * c + b * s, p.z - a * s + b * c]; };
const TILE = 20, near = new Map<string, Plot[]>();
for (const p of plots) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const k = `${Math.floor(p.x / TILE) + i} ${Math.floor(p.z / TILE) + j}`; near.set(k, [...(near.get(k) ?? []), p]); }
const around = (x: number, z: number) => near.get(`${Math.floor(x / TILE)} ${Math.floor(z / TILE)}`) ?? [];
/** The plot somebody stands on, or right beside (`by` metres). */
export function plotAt(x: number, z: number, by = 0): Plot | null { for (const p of around(x, z)) if (Math.abs(p.x - x) <= HALF + by && Math.abs(p.z - z) <= HALF + by) return p; return null; }
/** How far from the nearest plot's edge, up to about ten metres. */
const off = (x: number, z: number) => { let d = 99; for (const p of around(x, z)) d = Math.min(d, Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) - HALF); return d; };

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The height of the ground: plots lie level at 0, between them it rolls a little, and green hills stand all round. */
export function kindHigh(x: number, z: number): number {
  const d = Math.hypot(x, z), free = smooth(0.4, 5, off(x, z)) * smooth(14, 26, d);
  let y = free * (0.45 + 0.4 * Math.sin(x * 0.16 + 1.1 * Math.sin(z * 0.09)) + 0.35 * Math.sin(z * 0.19 - x * 0.05));
  y -= 1.1 * (1 - smooth(POND.r - 2.5, POND.r + 1, Math.hypot(x - POND.x, z - POND.z)));
  const m = smooth(KIND_EDGE + 2, KIND_EDGE + 90, d); if (m > 0) { const a = Math.atan2(x, z); y += m * (24 + 13 * Math.sin(a * 5 + 1) + 8 * Math.sin(a * 11 + d * 0.02) + 4 * Math.sin(x * 0.05) * Math.cos(z * 0.06)); }
  return y;
}

export type KindGrowth = 'tree' | 'blossom' | 'flower' | 'cap' | 'stone';
export interface KindGrown { kind: KindGrowth; x: number; z: number; r: number; a: number; s: number }
const row = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
/** What grows between the plots; nothing on a plot, on the way there or before the portal. */
export const KIND_GROWN: KindGrown[] = (() => {
  const rnd = row(12), out: KindGrown[] = [];
  const put = (kind: KindGrowth, n: number, room: number, from: number, size: () => number) => {
    for (let t = 0, got = 0; t < n * 40 && got < n; t++) {
      const a = rnd() * Math.PI * 2, d = from + Math.sqrt(rnd()) * (KIND_EDGE - 2 - from), x = Math.sin(a) * d, z = Math.cos(a) * d, s = size(), r = room * s;
      if (off(x, z) < r + 1.6 || (Math.abs(x) < 6 && z < 14 && z > -46) || Math.hypot(x - POND.x, z - POND.z) < POND.r + r + 1.2 || Math.hypot(x - GREAT_TREE.x, z - GREAT_TREE.z) < 6 + r || out.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 1.6)) continue;
      // No tree between a house and whoever looks at it from the front, or builds there.
      if ((kind === 'tree' || kind === 'blossom') && plots.some((p) => { const [lx, lz] = toPlot(p, x, z); return lx > 1 && lx < SIDE - 1 && lz > SIDE && lz < SIDE + 12; })) continue;
      out.push({ kind, x, z, r, a: rnd() * 6.283, s }); got++;
    }
  };
  put('tree', 70, 0.4, 14, () => 0.8 + rnd() * 0.6); put('blossom', 44, 0.38, 14, () => 0.75 + rnd() * 0.5); put('flower', 46, 0.22, 10, () => 0.7 + rnd() * 0.9); put('cap', 26, 0.45, 12, () => 0.6 + rnd() * 0.8); put('stone', 22, 0.8, 12, () => 0.4 + rnd() * 0.7);
  return out;
})();
const grownNear = new Map<string, KindGrown[]>();
for (const g of KIND_GROWN) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const k = `${Math.floor(g.x / 4) + i} ${Math.floor(g.z / 4) + j}`; grownNear.set(k, [...(grownNear.get(k) ?? []), g]); }

/** Does something a walker can't pass stand in this square metre of a plot? Told by the houses that were built there. */
export type Blocked = (p: Plot, lx: number, lz: number) => boolean;
/** The room a walker takes among furniture: narrower than outside, so that a door of one metre is passed with ease. */
export const SLIM = 0.3;
export function settleKind(x: number, z: number, blocked: Blocked): [number, number] {
  const push = (cx: number, cz: number, r: number) => {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz); if (d >= r) return;
    const k = r / (d || 1), c = Math.cos(0.05), s = Math.sin(0.05), ux = (dx || 0.01) * k, uz = dz * k; x = cx + ux * c - uz * s; z = cz + ux * s + uz * c;
  };
  for (const g of grownNear.get(`${Math.floor(x / 4)} ${Math.floor(z / 4)}`) ?? []) push(g.x, g.z, g.r + BODY * 0.6);
  for (const s of [-1, 1]) push(KIND_RETURN.x + 2.25 * s, KIND_RETURN.z, 0.55 + BODY * 0.6);
  push(POND.x, POND.z, POND.r + BODY); push(GREAT_TREE.x, GREAT_TREE.z, GREAT_TREE.r + BODY);
  const d = Math.hypot(x, z); if (d > KIND_EDGE) { x *= KIND_EDGE / d; z *= KIND_EDGE / d; }
  const p = plotAt(x, z, SLIM); if (!p) return [x, z];
  let [lx, lz] = toPlot(p, x, z), moved = false;
  // Somebody inside of something (a wall was put where they stood) comes out at the nearest free place.
  if (blocked(p, Math.floor(lx), Math.floor(lz))) {
    let best = Infinity, at: [number, number] = [lx, lz];
    for (let i = -1; i <= SIDE; i++) for (let j = -1; j <= SIDE; j++) if (!blocked(p, i, j)) { const nx = Math.max(i + SLIM, Math.min(i + 1 - SLIM, lx)), nz = Math.max(j + SLIM, Math.min(j + 1 - SLIM, lz)), e = (nx - lx) ** 2 + (nz - lz) ** 2; if (e < best) { best = e; at = [nx, nz]; } }
    [lx, lz] = at; moved = true;
  }
  for (let pass = 0; pass < 2; pass++) for (let i = Math.floor(lx - SLIM); i <= Math.floor(lx + SLIM); i++) for (let j = Math.floor(lz - SLIM); j <= Math.floor(lz + SLIM); j++) {
    if (!blocked(p, i, j)) continue;
    const nx = Math.max(i, Math.min(i + 1, lx)), nz = Math.max(j, Math.min(j + 1, lz)), dx = lx - nx, dz = lz - nz, e = Math.hypot(dx, dz);
    if (e >= SLIM || e === 0) continue; lx = nx + dx / e * SLIM; lz = nz + dz / e * SLIM; moved = true;
  }
  return moved ? fromPlot(p, lx, lz) : [x, z];
}

/** A way on foot, in steps of one metre round whatever stands there; straight where nothing does. */
export function routeKind(from: [number, number], to: [number, number], blocked: Blocked): [number, number][] {
  const shut = (x: number, z: number) => {
    const p = plotAt(x, z); if (p) { const [lx, lz] = toPlot(p, x, z); if (blocked(p, Math.floor(lx), Math.floor(lz))) return true; }
    return Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.5 || Math.hypot(x - GREAT_TREE.x, z - GREAT_TREE.z) < GREAT_TREE.r + 0.5;
  };
  const free = (a: [number, number], b: [number, number]) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.2), wx = -(b[1] - a[1]) / (d || 1) * SLIM, wz = (b[0] - a[0]) / (d || 1) * SLIM; for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; if (shut(x + wx, z + wz) || shut(x - wx, z - wz)) return false; } return true; };
  if (free(from, to)) return [to];
  // The middles of the square metres are at halves, on plots and beside them, because plots lie at whole metres.
  const cell = (v: number) => Math.floor(v), key = (x: number, z: number) => x * 4096 + z, sx = cell(from[0]), sz = cell(from[1]), gx = cell(to[0]), gz = cell(to[1]);
  const came = new Map<number, number>(), cost = new Map([[key(sx, sz), 0]]), open: [number, number, number][] = [[0, sx, sz]], guess = (x: number, z: number) => Math.hypot(x - gx, z - gz);
  let best: [number, number, number] = [guess(sx, sz), sx, sz];
  const pop = () => { const top = open[0], last = open.pop()!; if (open.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++; if (open[c][0] >= last[0]) break; open[i] = open[c]; i = c; } open[i] = last; } return top; };
  const add = (v: [number, number, number]) => { let i = open.push(v) - 1; while (i > 0) { const p = (i - 1) >> 1; if (open[p][0] <= v[0]) break; open[i] = open[p]; i = p; } open[i] = v; };
  for (let n = 0; open.length && n < 9000; n++) {
    const [, x, z] = pop(), c = cost.get(key(x, z))!; if (x === gx && z === gz) { best = [0, x, z]; break; }
    const g = guess(x, z); if (g < best[0]) best = [g, x, z];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      if ((!i && !j) || shut(x + i + 0.5, z + j + 0.5) || (i && j && (shut(x + i + 0.5, z + 0.5) || shut(x + 0.5, z + j + 0.5)))) continue;
      const nc = c + (i && j ? 1.415 : 1), k = key(x + i, z + j); if (nc < (cost.get(k) ?? Infinity)) { cost.set(k, nc); came.set(k, key(x, z)); add([nc + guess(x + i, z + j), x + i, z + j]); }
    }
  }
  const back: [number, number][] = []; let at: number | undefined = key(best[1], best[2]);
  while (at !== undefined && at !== key(sx, sz)) { const x = Math.round(at / 4096), z = at - x * 4096; back.push([x + 0.5, z + 0.5]); at = came.get(at); }
  back.reverse(); if (best[0] === 0) back.push(to);
  // Corners only: what can be seen from the last one needs none between.
  const out: [number, number][] = []; let last = from;
  for (let i = 0; i < back.length; i++) if (i === back.length - 1 || !free(last, back[i + 1])) { out.push(back[i]); last = back[i]; }
  return out.length ? out : [from];
}
export const nearKindReturn = (x: number, z: number): Door | null => (Math.hypot(x - KIND_RETURN.sx, z - KIND_RETURN.sz) < 2.6 || Math.hypot(x - KIND_RETURN.x, z - KIND_RETURN.z) < 2.4 ? KIND_RETURN : null);
