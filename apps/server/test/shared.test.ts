// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { count, drop, getJson, giveBack, locked, resetCounters, setJson, startShared, stopShared, tableAll, tableDrop, tableGet, tablePut, take } from '../src/shared.js';
import { schedule, type Turns } from '../src/jobs.js';

// Runs on this process's memory, and on Redis as well when the test is started with REDIS_URL.
describe(`shared store (${process.env.REDIS_URL ? 'Redis' : 'memory'})`, () => {
  const k = `t${Date.now()}${Math.random()}`;
  beforeAll(() => startShared());
  afterAll(() => stopShared());

  it('counts in a fixed window', async () => {
    expect((await count(`${k}:a`, 60_000)).n).toBe(1);
    const second = await count(`${k}:a`, 60_000);
    expect(second.n).toBe(2);
    expect(second.leftMs).toBeGreaterThan(50_000);
    expect(second.leftMs).toBeLessThanOrEqual(60_000);
  });

  it('a window ends', async () => {
    await count(`${k}:w`, 150);
    await new Promise((r) => setTimeout(r, 250));
    expect((await count(`${k}:w`, 150)).n).toBe(1);
  });

  it('a budget refuses what does not fit and takes nothing for it', async () => {
    expect(await take(`${k}:b`, 10, 60_000, 6)).toBe(true);
    expect(await take(`${k}:b`, 10, 60_000, 5)).toBe(false);
    expect(await take(`${k}:b`, 10, 60_000, 4)).toBe(true);
    expect(await take(`${k}:b`, 10, 60_000)).toBe(false);
    await giveBack(`${k}:b`, 4);
    expect(await take(`${k}:b`, 10, 60_000, 4)).toBe(true);
  });

  it('many at once never take more than there is', async () => {
    const got = await Promise.all(Array.from({ length: 50 }, () => take(`${k}:c`, 7, 60_000)));
    expect(got.filter(Boolean).length).toBe(7);
  });

  it('reset starts the counters again', async () => {
    await take(`${k}:r`, 1, 60_000);
    await resetCounters();
    expect(await take(`${k}:r`, 1, 60_000)).toBe(true);
  });

  it('keeps a value until its time', async () => {
    await setJson(`${k}:v`, { a: 1 }, 200);
    expect(await getJson(`${k}:v`)).toEqual({ a: 1 });
    await new Promise((r) => setTimeout(r, 300));
    expect(await getJson(`${k}:v`)).toBeNull();
    await setJson(`${k}:v2`, 'x', 60_000);
    await drop(`${k}:v2`);
    expect(await getJson(`${k}:v2`)).toBeNull();
  });

  it('keeps a table', async () => {
    await tablePut(`${k}t`, 'one', { n: 1 }, 60_000);
    await tablePut(`${k}t`, 'two', { n: 2 }, 60_000);
    expect(await tableGet(`${k}t`, 'two')).toEqual({ n: 2 });
    expect((await tableAll<{ n: number }>(`${k}t`)).map((x) => x.n).sort()).toEqual([1, 2]);
    await tableDrop(`${k}t`, 'one');
    expect(await tableAll(`${k}t`)).toEqual([{ n: 2 }]);
    await tableDrop(`${k}t`);
    expect(await tableAll(`${k}t`)).toEqual([]);
  });

  it('a lock lets one in at a time', async () => {
    let inside = 0, most = 0, total = 0;
    await Promise.all(Array.from({ length: 20 }, () => locked(`${k}:l`, async () => {
      most = Math.max(most, ++inside);
      await new Promise((r) => setTimeout(r, 2));
      total++; inside--;
    })));
    expect(most).toBe(1);
    expect(total).toBe(20);
  });

  it('a lock is free again after an error', async () => {
    await expect(locked(`${k}:e`, async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(await locked(`${k}:e`, async () => 5)).toBe(5);
  });
});

describe('a job among several nodes', () => {
  const log = { info: () => {}, warn: () => {}, error: () => {} };
  it('runs on the node that takes the turn, and the other learns how it ended', async () => {
    let takenAt = 0; const state = { okAt: null as number | null, overdue: 0 };
    const turns: Turns = {
      take: async (_n, every) => { if (Date.now() - takenAt < every * 0.9) return false; takenAt = Date.now(); return true; },
      done: async (_n, overdue) => { state.okAt = Date.now(); state.overdue = overdue; },
      last: async () => state,
    };
    let a = 0, b = 0;
    const goA = schedule('shared-a', 60_000, async () => { a++; return 3; }, log, { timers: false, turns });
    const goB = schedule('shared-b', 60_000, async () => { b++; }, log, { timers: false, turns });
    await goA(); await goB(); await goA();
    expect([a, b]).toEqual([1, 0]);
    expect(state.overdue).toBe(3);
  });
  it('runs anyway when the turns cannot be asked', async () => {
    let n = 0;
    const go = schedule('shared-c', 60_000, async () => { n++; }, log, { timers: false, turns: { take: async () => { throw new Error('db'); }, done: async () => {}, last: async () => null } });
    await go();
    expect(n).toBe(1);
  });
});

describe('a Redis that is set but does not answer', () => {
  it('counters go on per node, waits and locks say busy', async () => {
    const had = process.env.REDIS_URL;
    await stopShared();
    const { config } = await import('../src/config.js');
    const url = config.redisUrl;
    (config as { redisUrl: string }).redisUrl = 'redis://127.0.0.1:1';
    try {
      startShared();
      await new Promise((r) => setTimeout(r, 100));
      const t0 = Date.now();
      expect(await take(`down${t0}`, 1, 60_000)).toBe(true);
      expect(await take(`down${t0}`, 1, 60_000)).toBe(false);
      await expect(getJson('x')).rejects.toMatchObject({ statusCode: 503 });
      await expect(setJson('x', 1, 1000)).rejects.toMatchObject({ statusCode: 503 });
      await expect(tableAll('x')).rejects.toMatchObject({ statusCode: 503 });
      await expect(locked('x', async () => 1)).rejects.toMatchObject({ statusCode: 503 });
      expect(Date.now() - t0).toBeLessThan(3000);
    } finally {
      await stopShared();
      (config as { redisUrl: string }).redisUrl = url;
      if (had) startShared();
    }
  });
});
