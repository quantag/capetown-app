// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { before, ended, mailPort, resetMailLimits, slowed } from '../src/mail.js';

describe('what the mail line passes before TLS', () => {
  const is = (t: string) => before(Buffer.from(t, 'latin1'));
  const hello = Buffer.from([0x16, 0x03, 0x01, 0x00, 0xf0, 0x01, 0x00, 0x00, 0xec, 0x03, 0x03]);
  it('takes the start of a TLS handshake', () => { expect(before(hello)).toBe('tls'); });
  it('takes the words that ask for TLS, one in a frame', () => {
    for (const t of ['EHLO gatecape.app\r\n', 'EHLO [127.0.0.1]\r\n', 'STARTTLS\r\n', 'a1 CAPABILITY\r\n', 'a2 STARTTLS\r\n', 'CAPA\r\n', 'STLS\r\n', 'stls\r\n']) expect(is(t), t).toBe('plain');
  });
  it('takes nothing else: no sign-in, no letter, no second command, no other protocol', () => {
    for (const t of ['a1 LOGIN me secret\r\n', 'USER me\r\n', 'PASS secret\r\n', 'AUTH PLAIN AGEAYg==\r\n', 'MAIL FROM:<a@b.c>\r\n', 'EHLO x\r\nMAIL FROM:<a@b.c>\r\n', 'EHLO x\r\nSTARTTLS\r\n', 'STARTTLS', 'GET / HTTP/1.1\r\n', 'SSH-2.0-x\r\n', 'EHLO x y\r\n', '', '\r\n', `EHLO ${'x'.repeat(300)}\r\n`])
      expect(is(t), JSON.stringify(t)).toBe('no');
    // Other records of TLS, or a handshake that does not begin with the client's hello, do not open the gate.
    for (const b of [[0x17, 0x03, 0x03, 0, 5, 1], [0x16, 0x03, 0x03, 0, 5, 2], [0x16, 0x02, 0x00, 0, 5, 1], [0x16, 0x03, 0x01]]) expect(before(Buffer.from(b)), String(b)).toBe('no');
  });
});

describe('the ports of the mail line', () => {
  it('are those of mail programs, and never 25', () => {
    for (const p of [993, 995, 465, 587, 143, 110]) expect(mailPort(p), String(p)).toBe(true);
    for (const p of [25, 22, 80, 443, 2525, 5432, 6379, 0, -1, 993.5, '993', null, undefined]) expect(mailPort(p), String(p)).toBe(false);
  });
});

describe('many quick lines to a mailbox, as guessing passwords looks', () => {
  it('slow the account down, and only then', async () => {
    await resetMailLimits();
    const t = 1_000_000;
    // Lines that lived long or brought much are a person reading mail.
    for (let i = 0; i < 100; i++) { await ended('reader', 60_000, 2000, t); await ended('reader', 1000, 500_000, t); }
    expect(await slowed('reader', t)).toBe(0);
    for (let i = 0; i < 23; i++) await ended('guesser', 1500, 6000, t + i);
    expect(await slowed('guesser', t + 100)).toBe(0);
    await ended('guesser', 1500, 6000, t + 100);
    // From here each line starts ten seconds after the one before, and a fourth in the queue is refused.
    expect(await slowed('guesser', t + 200)).toBe(0);
    expect(await slowed('guesser', t + 200)).toBe(10_000);
    expect(await slowed('guesser', t + 200)).toBe(20_000);
    expect(await slowed('guesser', t + 200)).toBe(30_000);
    expect(await slowed('guesser', t + 200)).toBe(-1);
    expect(await slowed('other', t + 200)).toBe(0);
    // Ten quiet minutes, and it is forgotten.
    expect(await slowed('guesser', t + 11 * 60_000)).toBe(0);
    expect(await slowed('guesser', t + 11 * 60_000)).toBe(0);
  });
});
