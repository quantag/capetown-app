// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createServer, type Http2Server, type ServerHttp2Stream, type IncomingHttpHeaders } from 'node:http2';
import { generateKeyPairSync, verify } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Apns, APNS_TOKEN } from '../src/apns.js';
import { mayRing, phoneCallId } from '../src/wakeup.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const key = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const token = 'ab'.repeat(32);
let server: Http2Server, apns: Apns;
const seen: { headers: IncomingHttpHeaders; body: any }[] = [];
let answer: { status: number; body?: object } = { status: 200 };

beforeAll(async () => {
  server = createServer();
  server.on('stream', (st: ServerHttp2Stream, headers) => {
    let text = '';
    st.setEncoding('utf8').on('data', (d) => { text += d; }).on('end', () => {
      seen.push({ headers, body: JSON.parse(text) });
      st.respond({ ':status': answer.status }); st.end(answer.body ? JSON.stringify(answer.body) : '');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  apns = new Apns({ key, keyId: 'ABCDEFGHIJ', teamId: 'KLMNOPQRST', topic: 'app.getcapetown', host: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
});
afterAll(() => { apns.close(); server.close(); });

describe('Apple push', () => {
  it('sends a notice with a ticket Apple can check', async () => {
    expect(await apns.send({ token, type: 'alert', ttl: 3600, collapse: 'capetown-activity', payload: { aps: { alert: 'x' } } })).toBe('sent');
    const { headers, body } = seen.at(-1)!;
    expect(headers[':path']).toBe(`/3/device/${token}`);
    expect(headers['apns-topic']).toBe('app.getcapetown');
    expect(headers['apns-push-type']).toBe('alert');
    expect(headers['apns-collapse-id']).toBe('capetown-activity');
    expect(body).toEqual({ aps: { alert: 'x' } });
    const [h, b, s] = String(headers.authorization).replace('bearer ', '').split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'ABCDEFGHIJ' });
    expect(JSON.parse(Buffer.from(b, 'base64url').toString()).iss).toBe('KLMNOPQRST');
    expect(verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(true);
  });
  it('rings with the topic for calls and keeps one ticket', async () => {
    const before = seen.at(-1)!.headers.authorization;
    expect(await apns.send({ token, type: 'voip', ttl: 40, payload: { call: 'id' } })).toBe('sent');
    expect(seen.at(-1)!.headers['apns-topic']).toBe('app.getcapetown.voip');
    expect(seen.at(-1)!.headers.authorization).toBe(before);
  });
  it('tells a removed app from a passing failure', async () => {
    const send = () => apns.send({ token, type: 'alert', ttl: 0, payload: {} });
    answer = { status: 410, body: { reason: 'Unregistered' } }; expect(await send()).toBe('gone');
    answer = { status: 400, body: { reason: 'BadDeviceToken' } }; expect(await send()).toBe('gone');
    answer = { status: 503, body: { reason: 'ServiceUnavailable' } }; expect(await send()).toBe('failed');
  });
  it('fails quietly when Apple cannot be reached', async () => {
    const lost = new Apns({ key, keyId: 'A', teamId: 'B', topic: 't', host: 'http://127.0.0.1:1' });
    expect(await lost.send({ token, type: 'alert', ttl: 0, payload: {} })).toBe('failed');
  });
  it('takes only hex tokens, so nothing else gets into the address', () => {
    expect(APNS_TOKEN.test(token)).toBe(true);
    for (const bad of ['', 'AB'.repeat(32), `${token}/../x`, 'ab'.repeat(200)]) expect(APNS_TOKEN.test(bad)).toBe(false);
  });
});

describe('ringing', () => {
  it('gives one call another id on every phone, always the same one there', () => {
    const c = '6f1c0f0e-1d1b-4a43-9d7e-0a7c5b1f2e3d', a = phoneCallId(c, 'one');
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(phoneCallId(c, 'one')).toBe(a);
    expect(phoneCallId(c, 'two')).not.toBe(a);
  });
  it('stops one account from ringing a person without end', async () => {
    // Counted in the shared store (memory here), in a window of an hour; other names than any other run's.
    const d = `d${Date.now()}`;
    for (let i = 0; i < 10; i++) expect(await mayRing(d, 'c')).toBe(true);
    expect(await mayRing(d, 'c')).toBe(false);
    expect(await mayRing(d, 'other')).toBe(true);
  });
});
