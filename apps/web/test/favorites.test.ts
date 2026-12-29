// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FAVORITES, favorites, favoritesOk, joinFavorites, setFavorites, setStar } from '../src/lib/favorites';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
beforeEach(() => { store.clear(); setFavorites(null); });
const at = (n: number) => (1_800_000_000 + n).toString(36);

describe('favorites', () => {
  it('gives a star and takes it off', () => {
    setStar('t', 'cars', true); setStar('g', 'chess', true); expect([...favorites()].sort()).toEqual(['g:chess', 't:cars']);
    setStar('t', 'cars', false); expect(favorites()).toEqual(['g:chess']); expect(favorites()).toBe(favorites());
    setStar('g', 'chess', false); expect(favorites()).toEqual([]); expect(favoritesOk(store.get(FAVORITES)!)).toBe(true);
  });
  it('joins two devices: the later press counts for every app, whichever side it comes from', () => {
    const a = `+g:chess:${at(1)} -t:cars:${at(5)}`, b = `-g:chess:${at(3)} +t:cars:${at(2)} +t:mail:${at(4)}`;
    const both = `-g:chess:${at(3)} +t:mail:${at(4)} -t:cars:${at(5)}`;
    expect(joinFavorites(a, b)).toBe(both); expect(joinFavorites(b, a)).toBe(both); expect(joinFavorites(both, a)).toBe(both);
    expect(joinFavorites(null, a)).toBe(a); expect(joinFavorites(a, null)).toBe(a); expect(joinFavorites(null, null)).toBe(null);
  });
  it('takes nothing that is no list, and a later press wins over a device whose clock is ahead', () => {
    for (const bad of ['', 'chess', '+x:chess:1', '+g:<b>:1', '+g:chess:1  +g:pit:1', `+g:chess:${at(1)} `, `+g:${'a'.repeat(41)}:1`, '+g:chess:zzzzzzzzz', Array(301).fill('+g:chess:1').join(' ')]) expect(favoritesOk(bad)).toBe(false);
    const ahead = `+g:chess:${(Date.now() + 40 * 86_400_000).toString(36)}`; expect(joinFavorites(ahead, null)).toBe(ahead);
    setFavorites(ahead); setStar('g', 'chess', false); expect(favorites()).toEqual([]);
  });
  it('gives every account in this browser stars of its own', async () => {
    setStar('g', 'chess', true); store.set('capetown.account', '1'); vi.resetModules();
    const second = await import('../src/lib/favorites'); expect(second.favorites()).toEqual([]); second.setStar('t', 'mail', true);
    expect(second.favorites()).toEqual(['t:mail']); expect(favorites()).toEqual(['g:chess']);
  });
});
