// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from 'vitest';
import { Budget, takeLine } from '../src/lines.js';
import { dropValues, resetCounters, take } from '../src/shared.js';

const DAY = 24 * 3_600_000;
beforeEach(async () => { await resetCounters(); await dropValues('t-places:'); });

describe('the lines of an account', () => {
  it('are counted by minute, day and place, and a refusal takes nothing', async () => {
    const wide = { minute: 9, day: 9, places: 2 }, tight = { minute: 9, day: 1, places: 9 };
    expect(await takeLine('t', [['a', wide], ['ip', tight]], 'x')).toBe(null);
    for (let i = 0; i < 20; i++) expect(await takeLine('t', [['a', wide], ['ip', tight]], 'x')).toBe('day');
    // The account's own counts still have eight left.
    for (let i = 0; i < 8; i++) expect(await takeLine('t', [['a', wide]], 'x')).toBe(null);
    expect(await takeLine('t', [['a', wide]], 'x')).toBe('busy');
    expect(await takeLine('t', [['b', wide]], 'x')).toBe(null);
    expect(await takeLine('t', [['b', wide]], 'y')).toBe(null);
    expect(await takeLine('t', [['b', wide]], 'z')).toBe('places');
  });
});

describe("a day's bytes", () => {
  it('are one budget for all lines, and what a line did not use goes back', async () => {
    const max = 100 * 1024 * 1024, a = new Budget('t-b', max), b = new Budget('t-b', max);
    expect(await a.open()).toBe(true);
    expect(await b.open()).toBe(true);
    let sent = 0;
    // Two lines on two nodes: together they get the budget, and no more than a few pieces beyond it.
    for (let i = 0; i < 10_000; i++) { if (!(i % 2 ? a : b).spend(64 * 1024)) break; sent += 64 * 1024; await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
    expect(sent).toBeGreaterThan(max * 0.95);
    expect(sent).toBeLessThan(max * 1.05);
    a.close(); b.close();
    expect(await new Budget('t-b', max).open()).toBe(false);

    const c = new Budget('t-c', max);
    await c.open(); c.spend(1000); c.close();
    await new Promise((r) => setTimeout(r, 5));
    expect(await take('t-c', max, DAY, max - 1000)).toBe(true);
    expect(await take('t-c', max, DAY, 1)).toBe(false);
  });
});
