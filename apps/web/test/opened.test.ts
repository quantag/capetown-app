// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OPENED, OPENED_OK, brief, markOpened, openedBefore, wasOpened } from '../src/lib/opened';
import { SITE_GAMES } from '../src/lib/gamesSite';
import { SITE_TOOLS } from '../src/lib/toolsSite';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
beforeEach(() => store.clear());

describe('apps that were opened', () => {
  it('knows an app once it was opened, and a game whose rules were read', () => {
    expect(wasOpened('g', 'chess')).toBe(false); markOpened('g', 'chess'); expect(wasOpened('g', 'chess')).toBe(true); expect(wasOpened('t', 'chess')).toBe(false);
    store.set('capetown.rules', 'maze pit'); expect(wasOpened('g', 'pit')).toBe(true); expect(wasOpened('t', 'pit')).toBe(false);
  });
  it('asks once what was used before, and takes nothing that is no app', async () => {
    const ask = vi.fn(async () => ['t:sheet', 'g:maze', 'x:bad', 't:<b>']);
    const here = () => true; await openedBefore(ask, here); await openedBefore(ask, here);
    expect(ask).toHaveBeenCalledTimes(1); expect(store.get(OPENED)).toBe('asked g:maze t:sheet');
    store.clear(); await expect(openedBefore(async () => { throw new Error('away'); }, here)).rejects.toThrow(); expect(store.size).toBe(0);
  });
  it('writes nothing when the answer comes after signing out, or before the server said what it keeps', async () => {
    await openedBefore(async () => ['t:sheet'], () => false); await openedBefore(async () => null, () => true); expect(store.size).toBe(0);
  });
  it('gives every account in this browser a list of its own', async () => {
    markOpened('g', 'chess'); await openedBefore(async () => ['t:sheet'], () => true); const first = store.get('capetown.opened');
    store.set('capetown.account', '1'); vi.resetModules(); const second = await import('../src/lib/opened');
    // What the second account shares with its own devices is read from its own place, under the same name.
    expect(second.OPENED).toBe(OPENED); expect((await import("../src/lib/accounts")).ownKey(OPENED)).toBe('capetown-2.opened');
    expect(second.wasOpened('g', 'chess')).toBe(false); second.markOpened('g', 'pit'); const ask = vi.fn(async () => ['t:mail']); await second.openedBefore(ask, () => true); expect(ask).toHaveBeenCalledTimes(1);
    expect(store.get('capetown-2.opened')).toBe('asked g:pit t:mail'); expect(store.get('capetown.opened')).toBe(first);
  });
  it('has room for every app, and a short description of each', () => {
    for (const g of SITE_GAMES) markOpened('g', g.id); for (const t of SITE_TOOLS) markOpened('t', t.id);
    expect(store.get(OPENED)).toMatch(OPENED_OK); expect(store.get(OPENED)!.length).toBeLessThan(1500);
    for (const a of [...SITE_GAMES, ...SITE_TOOLS]) { const b = brief(a.lead); expect(a.lead.startsWith(b)).toBe(true); expect(b).toMatch(/[.!?]$/); expect(b.length, a.id).toBeLessThan(240); }
  });
});
