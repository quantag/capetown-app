// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { beat, goodTz, localDay, pending } from '../src/screentime.js';

const T = Date.parse('2026-12-24T12:00:00Z');
const secs = (user: string, day = '2026-12-24') => (pending().get(`${user} ${day}`) ?? 0) / 1000;

describe('screen time', () => {
  it('counts from the first word to the last', () => {
    beat('a', 'd1', true, 0, T);
    beat('a', 'd1', true, 0, T + 25_000);
    beat('a', 'd1', false, 0, T + 30_000);
    beat('a', 'd1', true, 0, T + 600_000); // came back later: the time away is not counted
    beat('a', 'd1', false, 0, T + 605_000);
    expect(secs('a')).toBe(35);
  });
  it('counts two devices at once only once', () => {
    beat('b', 'd1', true, 0, T);
    beat('b', 'd2', true, 0, T + 10_000);
    beat('b', 'd1', true, 0, T + 25_000);
    beat('b', 'd1', false, 0, T + 30_000);
    beat('b', 'd2', false, 0, T + 34_000);
    expect(secs('b')).toBe(34);
  });
  it('does not count a silence, or a device that only says it stopped', () => {
    beat('c', 'd1', true, 0, T);
    beat('c', 'd1', true, 0, T + 3_600_000);
    beat('d', 'd1', false, 0, T);
    beat('d', 'd1', false, 0, T + 20_000);
    expect(secs('c')).toBe(0);
    expect(secs('d')).toBe(0);
  });
  it("uses the person's own date", () => {
    expect(localDay(Date.parse('2026-12-24T23:30:00Z'), -60)).toBe('2026-12-25');
    expect(localDay(Date.parse('2026-12-24T02:00:00Z'), 300)).toBe('2026-12-23');
    expect([goodTz(-60), goodTz(1e9), goodTz('x'), goodTz(1.5), goodTz(undefined)]).toEqual([-60, 0, 0, 0, 0]);
  });
});
