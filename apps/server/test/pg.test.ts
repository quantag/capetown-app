// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from 'vitest';
import { DB_LIMITS, SSL_REQUEST, dbHost, dbPort, resetDbLimits, sslAnswer, sslRequest, takeDbLine } from '../src/pg.js';
import { resetCounters } from '../src/shared.js';
import { barred } from '../src/ssh.js';

describe('what the DB line passes', () => {
  it('the app\u2019s first bytes: PostgreSQL\u2019s request for encryption, exactly', () => {
    expect(sslRequest(Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]))).toBe(true);
    expect(sslRequest(SSL_REQUEST)).toBe(true);
    // A start of a session in the clear, a request to stop, the request for GSS encryption, and the request with something behind it.
    for (const b of [[0, 0, 0, 8, 0, 3, 0, 0], [0, 0, 0, 16, 0x04, 0xd2, 0x16, 0x2e, 0, 0, 0, 1, 0, 0, 0, 2], [0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x30], [0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f, 0], [0, 0, 0, 8, 0x04, 0xd2, 0x16], []]) expect(sslRequest(Buffer.from(b)), String(b)).toBe(false);
    for (const t of ['GET / HTTP/1.1\r\n\r\n', 'SSH-2.0-x\r\n', 'EHLO x\r\n', '*1\r\n$4\r\nPING\r\n']) expect(sslRequest(Buffer.from(t, 'latin1')), t).toBe(false);
  });
  it('the far end\u2019s answer: the one byte S, alone', () => {
    expect(sslAnswer(Buffer.from('S'))).toBe('yes');
    expect(sslAnswer(Buffer.from('N'))).toBe('no-tls');
    // More than the byte: what came early in the clear must not reach the app as if it came inside the encryption.
    for (const t of ['SR\0\0\0\x08\0\0\0\0', 'SS', 'S\n', 'NN', 'E\0\0\0\x10', 'HTTP/1.1 400 Bad Request\r\n', 'SSH-2.0-OpenSSH\r\n', '', 's', 'G']) expect(sslAnswer(Buffer.from(t, 'latin1')), JSON.stringify(t)).toBe('not-db');
  });
  it('only ports from 1024 up', () => {
    for (const p of [5432, 6432, 1024, 25060, 65535]) expect(dbPort(p), String(p)).toBe(true);
    for (const p of [22, 25, 80, 443, 993, 1023, 0, -1, 65536, 5432.5, '5432', null, undefined]) expect(dbPort(p), String(p)).toBe(false);
  });
  it('GateCape\u2019s own database is out of reach: by the name of its container, and by its address', () => {
    // docker-compose calls the machines beside the API by one word; such a name is no address for an account.
    for (const h of ['postgres', 'db', 'redis', 'livekit', 'localhost', 'postgres.', 'api']) expect(dbHost(h), h).toBe(false);
    for (const h of ['db.example.com', 'ep-cool-1.eu-central-1.aws.neon.tech', '8.8.8.8', '2a01:4f8::1']) expect(dbHost(h), h).toBe(true);
    for (const h of ['', 'a b.com', 'http://x.com', 5432, null]) expect(dbHost(h), String(h)).toBe(false);
    // Whatever a name leads to: the addresses of the container network, of this machine and of private networks are barred, also for admins.
    const own = new Set(['198.51.100.9']);
    for (const a of ['172.17.0.1', '172.16.0.0', '172.31.255.255', '127.0.0.1', '10.0.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '100.64.0.1']) {
      expect(barred([a], false, own), a).toBe('private');
      expect(barred([a], true, own), a).toBe('private');
      // A name with a public and an inside address is no public one.
      expect(barred(['8.8.8.8', a], false, own), a).toBe('private');
    }
    // This server's public address: admins only. And nobody but an admin while the own addresses are not known yet.
    expect(barred(['198.51.100.9'], false, own)).toBe('private');
    expect(barred(['8.8.8.8'], false, new Set(['8.8.8.8']))).toBe('own');
    expect(barred(['8.8.8.8'], true, new Set(['8.8.8.8']))).toBe(null);
    expect(barred(['8.8.8.8'], false, null)).toBe('not-yet');
    expect(barred(['8.8.8.8'], false, own)).toBe(null);
  });
});

describe('the numbers of the DB line', () => {
  const L = { open: 1, minute: 3, day: 5, places: 2, bytes: 1 };
  beforeEach(async () => { await resetCounters(); await resetDbLimits(); });
  it('few new lines a minute for an account: this is a place to guess passwords from', () => {
    expect(DB_LIMITS.ANYBODY.minute).toBeLessThanOrEqual(8);
    expect(DB_LIMITS.ANYBODY.places).toBeLessThanOrEqual(10);
  });
  it('lines a minute, and a refusal takes nothing', async () => {
    for (let i = 0; i < 3; i++) expect(await takeDbLine([['a', L]], 'x:5432')).toBe(null);
    expect(await takeDbLine([['a', L]], 'x:5432')).toBe('busy');
    expect(await takeDbLine([['b', L]], 'x:5432')).toBe(null);
  });
  it('different databases a day, before anything else is counted', async () => {
    expect(await takeDbLine([['a', L]], 'x:5432')).toBe(null);
    expect(await takeDbLine([['a', L]], 'y:5432')).toBe(null);
    expect(await takeDbLine([['a', L]], 'z:5432')).toBe('places');
    expect(await takeDbLine([['a', L]], 'x:6432')).toBe('places');
    expect(await takeDbLine([['a', L]], 'x:5432')).toBe(null);
    expect(await takeDbLine([['a', L]], 'y:5432')).toBe('busy');
  });
  it('the account and the caller address together: what one refuses, the other gets back', async () => {
    const wide = { ...L, minute: 100, day: 100, places: 100 }, tight = { ...L, minute: 1 };
    expect(await takeDbLine([['a', wide], ['ip:1', tight]], 'x:5432')).toBe(null);
    expect(await takeDbLine([['a', wide], ['ip:1', tight]], 'x:5432')).toBe('busy');
    for (let i = 0; i < 99; i++) expect(await takeDbLine([['a', wide]], 'x:5432'), String(i)).toBe(null);
    expect(await takeDbLine([['a', wide]], 'x:5432')).toBe('busy');
  });
});
