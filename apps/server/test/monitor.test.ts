// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { type Code, type Result, RULES, emptyState, noteApiStart, step } from '../src/monitor-core';

const T = 30_000;
const all = (down: Code[] = []): Result[] => (['api', 'db', 'site'] as Code[]).map((code) => ({ code, ok: !down.includes(code) }));

describe('server monitor rules', () => {
  it('says nothing while everything works', () => {
    const s = emptyState();
    for (let i = 0; i < 500; i++) expect(step(s, all(), 1e9 + i * T)).toBeNull();
  });

  it('ignores a single failed check', () => {
    const s = emptyState();
    expect(step(s, all(['api']), 1e9)).toBeNull();
    expect(step(s, all(), 1e9 + T)).toBeNull();
    expect(step(s, all(), 1e9 + 2 * T)).toBeNull();
  });

  it('alerts once after two failed checks, then once when it works again', () => {
    const s = emptyState();
    let now = 1e9;
    expect(step(s, all(['api']), now)).toBeNull();
    expect(step(s, all(['api']), (now += T))).toEqual({ d: ['api'], u: [] });
    for (let i = 0; i < 10; i++) expect(step(s, all(['api']), (now += T))).toBeNull();
    for (let i = 0; i < RULES.okAfter - 1; i++) expect(step(s, all(), (now += T))).toBeNull();
    expect(step(s, all(), (now += T))).toEqual({ d: [], u: ['api'] });
    for (let i = 0; i < 300; i++) expect(step(s, all(), (now += T))).toBeNull();
  });

  it('puts several broken parts into one alert', () => {
    const s = emptyState();
    step(s, all(['api', 'db']), 1e9);
    expect(step(s, all(['api', 'db']), 1e9 + T)).toEqual({ d: ['api', 'db'], u: [] });
  });

  it('reminds after 30 minutes, then after longer and longer', () => {
    const s = emptyState();
    let now = 1e9;
    const at: number[] = [];
    for (let i = 0; i < 24 * 120; i++, now += T) if (step(s, all(['db']), now)) at.push(Math.round((now - 1e9) / 60_000));
    // First alert, then +30 min, +1 h, +2 h, +4 h, +4 h ...
    expect(at.slice(0, 6)).toEqual([1, 31, 91, 211, 451, 691]);
  });

  it('a part that goes up and down does not flood: never more than six alerts in an hour', () => {
    const s = emptyState();
    let now = 1e9, n = 0;
    // Down for two checks, up for four, over and over, for three hours.
    for (let i = 0; i < 360; i++, now += T) if (step(s, all(i % 6 < 2 ? ['api'] : []), now)) n++;
    expect(n).toBeLessThanOrEqual(18);
    expect(s.sent.length).toBeLessThanOrEqual(RULES.maxPerHour);
  });

  it('sends nothing when the picture is back to what was last told', () => {
    const s = emptyState();
    let now = 1e9;
    step(s, all(['api']), now);
    expect(step(s, all(['api']), (now += T))).not.toBeNull();
    // Recovers and fails again within the shortest gap between alerts: the person was told "api down", still true.
    const quick = { ...RULES, okAfter: 1, failAfter: 1, minGapMs: 5 * T };
    expect(step(s, all(), (now += T), quick)).toBeNull();
    expect(step(s, all(['api']), (now += T), quick)).toBeNull();
    for (let i = 0; i < 10; i++) expect(step(s, all(['api']), (now += T), quick)).toBeNull();
  });

  it('tells a restart loop from the start times the API reports, and one restart is not a loop', () => {
    const s = emptyState();
    let now = 1e9;
    expect(noteApiStart(s, 100, now).ok).toBe(true);
    expect(noteApiStart(s, 200, (now += T)).ok).toBe(true); // one restart (a server update)
    expect(noteApiStart(s, null, (now += T)).ok).toBe(true); // not answering is the "api" check's business
    expect(noteApiStart(s, 300, (now += T)).ok).toBe(true);
    expect(noteApiStart(s, 400, (now += T)).ok).toBe(false); // third restart within ten minutes
    // Quiet for ten minutes: over.
    expect(noteApiStart(s, 400, (now += RULES.loopWindowMs)).ok).toBe(true);
  });

  it('a restart loop alerts even when every health check in between is answered', () => {
    const s = emptyState();
    let now = 1e9, start = 1;
    const alerts = [];
    for (let i = 0; i < 20; i++, now += T) {
      if (i < 8) start++; // restarts between every two checks, yet answers each time
      const a = step(s, [{ code: 'api', ok: true }, noteApiStart(s, start, now)], now);
      if (a) alerts.push(a);
    }
    expect(alerts).toEqual([{ d: ['loop'], u: [] }]);
  });
});
