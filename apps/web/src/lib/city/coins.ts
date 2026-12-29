// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { PLANET_EDGE, POOL, RETURN, settlePlanet } from './planet';

/**
 * Where the coins of a day lie on the planet: ten places, worked out from the day alone, so they are the same for
 * everybody and the server need not know them. Each is a place one can really stand on, away from the arrival, the
 * way back, the pool and the other coins. Everybody finds their own: a coin taken by one still lies there for another.
 */
export const COINS_A_DAY = 10;
/** How near one must come to pick one up, in metres. */
export const REACH = 1.5;
export function coinPlaces(day: string): [number, number][] {
  let seed = 2166136261; for (const c of `coins ${day}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out: [number, number][] = [];
  for (let tries = 0; out.length < COINS_A_DAY && tries < 5000; tries++) {
    // Some near, most far: the first is met soon, for the last one has to look.
    const a = rnd() * Math.PI * 2, d = out.length < 2 ? 14 + rnd() * 12 : 20 + Math.sqrt(rnd()) * (PLANET_EDGE - 26), x = Math.sin(a) * d, z = Math.cos(a) * d, [sx, sz] = settlePlanet(x, z);
    if (Math.hypot(sx - x, sz - z) > 1e-6 || Math.hypot(x - RETURN.x, z - RETURN.z) < 9 || Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 2.5) continue;
    if (out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 14)) continue;
    out.push([x, z]);
  }
  return out;
}
