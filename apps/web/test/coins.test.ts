// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { COINS_A_DAY, coinPlaces } from '../src/lib/city/coins';
import { PLANET_EDGE, POOL, RETURN, settlePlanet } from '../src/lib/city/planet';

describe('the coins of a day on the planet', () => {
  const days = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2026, 11, 29) + i * 86_400_000).toISOString().slice(0, 10));
  it('are ten on every day, each where one can stand, away from the arrival, the way back, the pool and each other', () => {
    for (const day of days) {
      const l = coinPlaces(day);
      expect(l.length, day).toBe(COINS_A_DAY);
      l.forEach(([x, z], i) => {
        const [sx, sz] = settlePlanet(x, z);
        expect(Math.hypot(sx - x, sz - z)).toBeLessThan(1e-6);
        expect(Math.hypot(x, z)).toBeGreaterThan(12); expect(Math.hypot(x, z)).toBeLessThan(PLANET_EDGE);
        expect(Math.hypot(x - RETURN.x, z - RETURN.z)).toBeGreaterThanOrEqual(9);
        expect(Math.hypot(x - POOL.x, z - POOL.z)).toBeGreaterThan(POOL.r + 2);
        for (const [ox, oz] of l.slice(0, i)) expect(Math.hypot(ox - x, oz - z)).toBeGreaterThanOrEqual(14);
      });
    }
  });
  it('are the same for everybody and others on another day', () => {
    expect(coinPlaces(days[0])).toEqual(coinPlaces(days[0]));
    expect(new Set(days.map((d) => coinPlaces(d).join())).size).toBe(days.length);
  });
});
