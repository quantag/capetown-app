// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { resetCounters } from '../src/shared.js';
import { AI, CALENDAR, calendarPort, GIT, PICTURES, TESTER, resetTesterLimits, takeLine, testerPort, tlsHello } from '../src/tester.js';

describe('what the Tester line passes', () => {
  it('only the first record of a TLS handshake opens it', () => {
    expect(tlsHello(Buffer.from([0x16, 0x03, 0x01, 0x00, 0xf0, 0x01, 0x00, 0x00, 0xec, 0x03, 0x03]))).toBe(true);
    for (const t of ['GET / HTTP/1.1\r\nHost: x\r\n\r\n', 'POST /login HTTP/1.1\r\n', 'CONNECT a:443 HTTP/1.1\r\n', 'SSH-2.0-x\r\n', 'EHLO x\r\n', 'STARTTLS\r\n', '', '\r\n', 'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'])
      expect(tlsHello(Buffer.from(t, 'latin1')), JSON.stringify(t)).toBe(false);
    for (const b of [[0x17, 0x03, 0x03, 0, 5, 1], [0x16, 0x03, 0x03, 0, 5, 2], [0x16, 0x02, 0x00, 0, 5, 1], [0x16, 0x03, 0x04, 0, 5, 1], [0x16, 0x03, 0x01]]) expect(tlsHello(Buffer.from(b)), String(b)).toBe(false);
  });
  it('only port 443 and ports from 1024 up', () => {
    for (const p of [443, 1024, 8080, 8443, 3000, 65535]) expect(testerPort(p), String(p)).toBe(true);
    for (const p of [80, 22, 25, 53, 110, 143, 465, 587, 993, 995, 1023, 0, -1, 65536, 443.5, '443', null, undefined]) expect(testerPort(p), String(p)).toBe(false);
  });
});

describe('the numbers of the Tester line', () => {
  const L = { minute: 3, day: 5, places: 2, bytes: 1, open: 1 };
  beforeEach(async () => { await resetCounters(); await resetTesterLimits(); });
  it('lines a minute, and a refusal takes nothing', async () => {
    for (let i = 0; i < 3; i++) expect(await takeLine([['a', L]], 'x:443')).toBe(null);
    expect(await takeLine([['a', L]], 'x:443')).toBe('busy');
    expect(await takeLine([['b', L]], 'x:443')).toBe(null);
  });
  it('different services a day, before anything else is counted', async () => {
    expect(await takeLine([['a', L]], 'x:443')).toBe(null);
    expect(await takeLine([['a', L]], 'y:443')).toBe(null);
    expect(await takeLine([['a', L]], 'z:443')).toBe('places');
    expect(await takeLine([['a', L]], 'x:8443')).toBe('places');
    // The refused ones used up no line of the minute: the third line to a known service still goes.
    expect(await takeLine([['a', L]], 'x:443')).toBe(null);
    expect(await takeLine([['a', L]], 'y:443')).toBe('busy');
  });
  it('the account and the caller address together: what one refuses, the other gets back', async () => {
    const wide = { ...L, minute: 100, day: 100, places: 100 }, tight = { ...L, minute: 1 };
    expect(await takeLine([['a', wide], ['ip:1', tight]], 'x:443')).toBe(null);
    expect(await takeLine([['a', wide], ['ip:1', tight]], 'x:443')).toBe('busy');
    // The account's count went back, so 99 are left of its hundred, not 98.
    for (let i = 0; i < 99; i++) expect(await takeLine([['a', wide]], 'x:443'), String(i)).toBe(null);
    expect(await takeLine([['a', wide]], 'x:443')).toBe('busy');
  });
  it('the Calendar counts apart: neither uses up the other', async () => {
    for (let i = 0; i < 3; i++) expect(await takeLine([['a', L]], 'x:443')).toBe(null);
    expect(await takeLine([['a', L]], 'x:443')).toBe('busy');
    for (let i = 0; i < 3; i++) expect(await takeLine([['a', L]], 'x:443', CALENDAR)).toBe(null);
    expect(await takeLine([['a', L]], 'x:443', CALENDAR)).toBe('busy');
    // And its different services are its own two.
    await resetCounters();
    expect(await takeLine([['a', L]], 'y:443', CALENDAR)).toBe(null);
    expect(await takeLine([['a', L]], 'z:443', CALENDAR)).toBe('places');
    expect(await takeLine([['a', L]], 'y:443')).toBe(null);
  });
  it('MultiAI counts apart too, with the Tester\u2019s ports and longer lines', async () => {
    for (let i = 0; i < 3; i++) expect(await takeLine([['a', L]], 'x:443')).toBe(null);
    expect(await takeLine([['a', L]], 'x:443')).toBe('busy');
    expect(await takeLine([['a', L]], 'x:443', AI)).toBe(null);
    expect(AI.port(8443)).toBe(true);
    expect(AI.port(25)).toBe(false);
  });
  it('Git counts apart from both, and has the Calendar\u2019s port', async () => {
    for (let i = 0; i < 3; i++) expect(await takeLine([['a', L]], 'x:443')).toBe(null);
    for (let i = 0; i < 3; i++) expect(await takeLine([['a', L]], 'x:443', CALENDAR)).toBe(null);
    for (let i = 0; i < 3; i++) expect(await takeLine([['a', L]], 'x:443', GIT)).toBe(null);
    expect(await takeLine([['a', L]], 'x:443', GIT)).toBe('busy');
    await resetCounters();
    expect(await takeLine([['a', L]], 'y:443', GIT)).toBe(null);
    expect(await takeLine([['a', L]], 'z:443', GIT)).toBe('places');
    expect(GIT.port).toBe(calendarPort);
    expect(new Set([GIT, CALENDAR, AI, TESTER, PICTURES].map((k) => k.table)).size).toBe(5);
    expect(PICTURES.port).toBe(calendarPort);
  });
  it('what each kind may carry', () => {
    const MB = 1024 ** 2, of = (k: typeof AI) => [k.room.anybody.places, k.room.anybody.day, k.room.anybody.bytes / MB, k.room.sent / MB, k.room.got / MB, k.room.quietMs / 1000, k.room.lifeMs / 1000];
    expect(of(TESTER)).toEqual([10, 500, 50, 1, 8, 30, 60]);
    expect(of(CALENDAR)).toEqual(of(TESTER));
    expect(of(PICTURES)).toEqual([60, 900, 150, 1 / 32, 8, 30, 60]);
    // Small requests by the hundred: the pieces a day's bytes are taken in must leave room for every line of the day.
    const a = PICTURES.room.anybody;
    expect(a.out! / PICTURES.room.outSlab!).toBeGreaterThanOrEqual(a.day);
    expect(a.bytes / PICTURES.room.slab!).toBeGreaterThanOrEqual(a.day);
    expect([TESTER, CALENDAR, GIT, AI, PICTURES].filter((k) => k.strangers)).toEqual([PICTURES]);
    expect(of(GIT)).toEqual([6, 600, 500, 60, 110, 60, 600]);
    expect(of(AI)).toEqual([5, 500, 50, 2, 8, 180, 600]);
    expect(AI.room.admin).toBe(TESTER.room.admin);
    expect(AI.room.address).toBe(TESTER.room.address);
  });
  it('the Calendar reaches port 443 alone', () => {
    expect(calendarPort(443)).toBe(true);
    // (With SSH_RELAY_PRIVATE, the setting of a test machine or a closed network, it follows the Tester's ports.)
    for (const p of [80, 8443, 1024, 993, '443', null]) expect(calendarPort(p), String(p)).toBe(config.sshRelayPrivate ? testerPort(p) : false);
  });
});
