// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { badness, step, type Row } from '../src/watch.js';

const fresh: Row = { down: false, fails: 0, oks: 0, told: false, cert_told: null };
const run = (w: Row, answers: (string | null)[], suspect = false) => answers.map((bad) => { const s = step(w, bad, null, suspect); w = { down: s.down, fails: s.fails, oks: s.oks, told: s.told, cert_told: s.cert_told }; return [s.alert ?? '-', s.nextS, s.down]; });

describe('what an answer means for an alert', () => {
  it('judges as the app does', () => {
    expect(badness({ up: true, status: 200, cert: { until: 1, ok: true } })).toBeNull();
    expect([badness({ up: true, status: 301 }), badness({ up: true, status: 401 }), badness({ up: true, status: 403 }), badness({ up: true, hello: 'SSH-2.0-x' })]).toEqual([null, null, null, null]);
    expect([badness({ up: true, status: 503 }), badness({ up: true, status: 404 }), badness({ up: false, why: 'timeout' }), badness({ up: false }), badness({ up: true, status: 200, cert: { until: 1, ok: false, why: 'CERT_HAS_EXPIRED' } })]).toEqual(['status 503', 'status 404', 'timeout', 'unreachable', 'cert']);
  });
});

describe('what an answer of an API means', () => {
  it('is well with any 2xx, or with the one status that was named', () => {
    expect([badness({ up: true, status: 200 }, {}), badness({ up: true, status: 204 }, {}), badness({ up: true, status: 503 }, { status: 503 })]).toEqual([null, null, null]);
    expect([badness({ up: true, status: 301 }, {}), badness({ up: true, status: 401 }, {}), badness({ up: true, status: 200 }, { status: 204 }), badness({ up: true }, {})]).toEqual(['status 301', 'status 401', 'status 200', 'status 0']);
  });
  it('is bad when the answer does not hold what was asked for, or comes too late', () => {
    expect(badness({ up: true, status: 200, match: true, ms: 80 }, { path: 'status', equals: 'UP', ms: 500 })).toBeNull();
    expect(badness({ up: true, status: 200, match: false, miss: 'value' }, { path: 'status', equals: 'UP' })).toBe('answer value');
    expect(badness({ up: true, status: 200, ms: 900 }, { ms: 500 })).toBe('slow');
    expect(badness({ up: false, why: 'timeout' }, { ms: 500 })).toBe('timeout');
  });
});

describe('a watch', () => {
  it('tells of "down" after two bad answers a minute apart, once, and of "up" after two good ones', () => {
    expect(run({ ...fresh }, ['timeout', 'timeout', 'timeout', null, null, null])).toEqual([
      ['-', 60, false], ['down', 300, true], ['-', 300, true], ['-', 60, true], ['up', 300, false], ['-', 300, false]]);
  });
  it('says nothing about one bad answer between good ones, nor one good one while it is down', () => {
    expect(run({ ...fresh }, ['timeout', null, 'timeout', null]).map((x) => x[0])).toEqual(['-', '-', '-', '-']);
    expect(run({ ...fresh, down: true, told: true, fails: 5 }, [null, 'timeout', null, null]).map((x) => x[0])).toEqual(['-', '-', '-', 'up']);
  });
  it('holds "down" back while most of everything fails, and tells when that has passed', () => {
    let w: Row = { ...fresh };
    for (let i = 0; i < 4; i++) { const s = step(w, 'timeout', null, true); expect([s.alert, s.down, s.nextS]).toEqual([undefined, false, 60]); w = s; }
    expect(step(w, 'timeout', null, false).alert).toBe('down');
    // A hold lets go by itself: after a quarter of an hour of bad answers the person is told anyway, once.
    w = { ...fresh };
    const held = Array.from({ length: 19 }, () => { const x = step(w, 'timeout', null, true); w = x; return x.alert ?? '-'; });
    expect(held.indexOf('down')).toBe(16);
    expect(held.filter((x) => x === 'down').length).toBe(1);
    // What was down before keeps its state, and "up again" is still told.
    expect(step({ ...fresh, down: true, told: true, oks: 1 }, null, null, true).alert).toBe('up');
  });
  it('tells of a certificate two weeks and three days before its end, once each', () => {
    let w: Row = { ...fresh };
    const day = (d: number) => { const s = step(w, null, d, false); w = s; return s.cert; };
    expect([day(60), day(15), day(14), day(13), day(4), day(3), day(2), day(0)]).toEqual([undefined, undefined, 14, undefined, undefined, 3, undefined, undefined]);
    // Renewed, and the next time it comes near its end it is told again.
    expect([day(89), w.cert_told, day(10)]).toEqual([undefined, null, 10]);
    expect(step({ ...fresh }, null, 2, false).cert).toBe(2);
    expect(step({ ...fresh }, 'cert', null, false).cert).toBeUndefined();
  });
});
