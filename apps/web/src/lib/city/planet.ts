// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BODY, STAND_PORTAL, type Door } from './plan';

/**
 * The other planet, behind the portal of GateCape Village: how its ground rises, what grows on it, where its pool lies
 * and how one walks there. The same for everybody and on every visit, because people who are there see each other.
 * Plain numbers and no picture: the picture is ui/city/planet.ts, its animals are ui/city/beasts.ts. Lengths are
 * metres; one arrives in the middle and looks towards -z, where the two suns stand.
 */
export type Growth = 'shroom' | 'tree' | 'crystal' | 'rock' | 'eye';
export interface Grown { kind: Growth; x: number; z: number; /** The room it takes on the ground. */ r: number; a: number; /** Its size: 1 is usual. */ s: number }

/** How far one can walk, and where the mountains begin. */
export const PLANET_EDGE = 88, POOL = { x: -30, z: -40, r: 15 };
/** The way back: it stands behind somebody who arrives. */
export const RETURN: Door = { app: { id: 'back', name: 'GateCape Village', path: '', colour: '#ffb45a' }, x: 0, z: 9, a: Math.PI, sx: 0, sz: 9 - STAND_PORTAL };

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The height of the ground. Flat where one arrives, low waves farther on, a hollow for the pool, and mountains all round. */
export function high(x: number, z: number): number {
  const d = Math.hypot(x, z), p = Math.hypot(x - POOL.x, z - POOL.z);
  const waves = 1.3 * Math.sin(x * 0.055 + 1.2 * Math.sin(z * 0.031)) + 1.1 * Math.sin(z * 0.062 - x * 0.021 + 0.7) + 0.35 * Math.sin(x * 0.17 + z * 0.13);
  let y = waves * smooth(10, 34, d);
  // The pool: level round its shore, deeper inside.
  y = y * smooth(POOL.r - 1, POOL.r + 14, p) - 1.4 * (1 - smooth(POOL.r - 4, POOL.r + 5, p));
  const m = smooth(PLANET_EDGE + 4, PLANET_EDGE + 80, d); if (m <= 0) return y;
  const a = Math.atan2(x, z), ridge = 1 - Math.abs(Math.sin(a * 5 + Math.sin(a * 3) * 1.4 + d * 0.012)), teeth = 1 - Math.abs(Math.sin(a * 17 + Math.cos(d * 0.05) * 1.3)), fine = 1 - Math.abs(Math.sin(x * 0.11 + Math.sin(z * 0.09) * 1.7));
  // Lower where the suns stand, so that they are over the hills.
  const gap = 1 - 0.62 * Math.exp(-((Math.atan2(x, -z) / 0.55) ** 2));
  return y + m * (10 + 34 * ridge * ridge + 13 * teeth * ridge + 7 * fine) * gap;
}

const row = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
/** What grows and lies there, nothing in anybody's way: off the place of arrival and out of the pool. */
export const GROWN: Grown[] = (() => {
  const rnd = row(77), out: Grown[] = [];
  const put = (kind: Growth, n: number, near: number, room: (s: number) => number, size: () => number, apart: number, where?: () => [number, number]) => {
    for (let tries = 0, got = 0; tries < n * 30 && got < n; tries++) {
      const a = rnd() * Math.PI * 2, d = near + Math.sqrt(rnd()) * (PLANET_EDGE - 3 - near), [x, z] = where ? where() : [Math.sin(a) * d, Math.cos(a) * d], s = size(), r = room(s);
      if (Math.hypot(x, z) > PLANET_EDGE - 2 || Math.hypot(x, z) < 8 || Math.hypot(x - RETURN.x, z - RETURN.z) < 7 + r) continue;
      // The first look over the plain to the suns stays open.
      if (Math.abs(x) < 2.6 + r + Math.max(0, -z) * 0.04 && z < 4 && z > -46) continue;
      if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + r + 1.5 || out.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + apart)) continue;
      out.push({ kind, x, z, r, a: rnd() * 6.283, s }); got++;
    }
  };
  put('shroom', 30, 12, (s) => 0.42 * s, () => 0.7 + rnd() * rnd() * 2.1, 3);
  put('tree', 46, 16, (s) => 0.5 * s, () => 0.8 + rnd() * 0.75, 3.4);
  put('crystal', 22, 13, (s) => 0.9 * s, () => 0.6 + rnd() * 0.9, 2);
  put('rock', 40, 10, (s) => 1.05 * s, () => 0.45 + rnd() * rnd() * 1.9, 1.5);
  // Stalks with an eye stand in groups.
  for (let g = 0; g < 7; g++) { const a = g * 0.9 + 0.35, d = 13 + (g % 3) * 13, cx = Math.sin(a) * d, cz = -Math.cos(a) * d; put('eye', 5, 9, () => 0.16, () => 0.75 + rnd() * 0.6, 0.7, () => [cx + (rnd() - 0.5) * 7, cz + (rnd() - 0.5) * 7]); }
  return out;
})();

/** The two feet of a portal's ring, which one walks round. */
export const feetOf = (p: Door): [number, number][] => [-1, 1].map((s) => [p.x + Math.cos(p.a) * 2.25 * s, p.z - Math.sin(p.a) * 2.25 * s]);

/** Where a walker who wants to be at (x, z) can be. */
export function settlePlanet(x: number, z: number): [number, number] {
  const push = (cx: number, cz: number, r: number) => {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz); if (d >= r) return;
    const k = r / (d || 1), c = Math.cos(0.05), s = Math.sin(0.05), ux = (dx || 0.01) * k, uz = dz * k; x = cx + ux * c - uz * s; z = cz + ux * s + uz * c;
  };
  for (let pass = 0; pass < 2; pass++) for (const g of GROWN) push(g.x, g.z, g.r + BODY * 0.6);
  for (const [fx, fz] of feetOf(RETURN)) push(fx, fz, 0.55 + BODY * 0.6);
  push(POOL.x, POOL.z, POOL.r + BODY);
  const d = Math.hypot(x, z); if (d > PLANET_EDGE) { x *= PLANET_EDGE / d; z *= PLANET_EDGE / d; }
  return [x, z];
}
/** A way on foot: straight, or round the pool. */
export function routePlanet(from: [number, number], to: [number, number]): [number, number][] {
  const [ax, az] = from, [bx, bz] = to, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((POOL.x - ax) * dx + (POOL.z - az) * dz) / l2)), near = Math.hypot(ax + dx * t - POOL.x, az + dz * t - POOL.z);
  if (near > POOL.r + BODY + 0.2) return [to];
  const a = Math.atan2(ax - POOL.x, az - POOL.z); let turn = (Math.atan2(bx - POOL.x, bz - POOL.z) - a) % (Math.PI * 2); if (turn > Math.PI) turn -= Math.PI * 2; if (turn < -Math.PI) turn += Math.PI * 2;
  const n = Math.max(1, Math.ceil(Math.abs(turn) / 0.4)), r = POOL.r + 2;
  return [...Array.from({ length: n }, (_, i): [number, number] => { const b = a + turn * (i + 1) / n; return [POOL.x + Math.sin(b) * r, POOL.z + Math.cos(b) * r]; }), to];
}
export const nearReturn = (x: number, z: number): Door | null => (Math.hypot(x - RETURN.sx, z - RETURN.sz) < 2.6 || Math.hypot(x - RETURN.x, z - RETURN.z) < 2.4 ? RETURN : null);
