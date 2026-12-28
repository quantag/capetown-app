// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer as http } from 'node:http';
import { createServer as https } from 'node:https';
import { createServer as tcp, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Want, askSsh, askWeb, holds, targetOf, webTarget } from '../src/probe.js';

const open: Server[] = [];
const port = (s: Server) => new Promise<number>((done) => { open.push(s); s.listen(0, '127.0.0.1', () => done((s.address() as AddressInfo).port)); });
afterAll(() => { for (const s of open) s.close(); });

describe('a web address for the Monitor', () => {
  it('is http or https, with a name or an address, at a port of web sites', () => {
    expect(webTarget('https://Example.org/health?x=1')).toEqual({ host: 'example.org', port: 443, secure: true, path: '/health?x=1', hostHeader: 'example.org' });
    expect(webTarget('http://example.org:8080')).toMatchObject({ host: 'example.org', port: 8080, secure: false, path: '/', hostHeader: 'example.org:8080' });
    expect(webTarget('https://[2001:db8::1]/')).toMatchObject({ host: '2001:db8::1', port: 443 });
    expect(webTarget('https://example.org/a b\r\nX: y')?.path).toBe('/a%20bX:%20y');
  });
  it('is nothing else', () => {
    for (const bad of ['ftp://example.org/', 'example.org', 'https://user:pw\x40example.org/', 'http://example.org:22/', 'http://example.org:25/', 'https://exa mple.org/', 'file:///etc/passwd', 'https://-x.org/', '']) expect(webTarget(bad), bad).toBeNull();
  });
});

describe('what the answer of an API is to hold', () => {
  it('a text anywhere, or a value at a place in its JSON', () => {
    const body = JSON.stringify({ status: 'UP', n: 3, ok: true, none: null, checks: { db: { status: 'DOWN' } }, list: ['a', 'b'] });
    expect(holds(body, { text: '"status":"UP"' })).toEqual({ match: true });
    expect(holds(body, { text: 'up' })).toEqual({ match: false, miss: 'text' });
    expect([holds(body, { path: 'status', equals: 'UP' }), holds(body, { path: 'n', equals: '3' }), holds(body, { path: 'ok', equals: 'true' }), holds(body, { path: 'none', equals: 'null' }), holds(body, { path: 'list.1', equals: 'b' })].every((x) => x.match)).toBe(true);
    expect(holds(body, { path: 'checks.db.status', equals: 'UP' })).toEqual({ match: false, miss: 'value' });
    expect(holds(body, { path: 'checks.db', equals: 'UP' })).toEqual({ match: false, miss: 'value' });
    expect(holds(body, { path: 'checks.cache.status', equals: 'UP' })).toEqual({ match: false, miss: 'field' });
    expect(holds(body, { path: 'constructor', equals: 'x' }).miss).toBe('field');
    expect(holds('<html>', { path: 'status', equals: 'UP' })).toEqual({ match: false, miss: 'not-json' });
  });
  it('is one of the two, of a sober size', () => {
    for (const ok of [{}, { text: 'UP' }, { path: 'a.b_c.0', equals: '' }]) expect(Want.safeParse(ok).success).toBe(true);
    for (const bad of [{ text: '' }, { text: 'x', path: 'a', equals: 'b' }, { path: 'a' }, { equals: 'b' }, { path: 'a..b', equals: '' }, { path: 'a[0]', equals: '' }, { path: '__proto__.x.y.z.a.b.c', equals: '' }, { text: 'x'.repeat(201) }, { text: 'x', header: 'y' }]) expect(Want.safeParse(bad).success).toBe(false);
    expect(targetOf({ kind: 'api', url: 'https://api.example.org/health', want: { text: 'UP' } })).toMatchObject({ host: 'api.example.org', port: 443, want: { text: 'UP' } });
    expect((targetOf({ kind: 'web', url: 'https://api.example.org/health' }) as { want?: unknown }).want).toBeUndefined();
  });
  it('is read from the answer, up to a size, and only yes or no comes back', async () => {
    const p = await port(http((q, r) => {
      if (q.url === '/big') { r.writeHead(200); r.write('x'.repeat(40_000)); r.write('x'.repeat(40_000)); return; }
      r.writeHead(q.url === '/bad' ? 500 : 200, { 'content-type': 'application/json' });
      r.end(JSON.stringify({ status: q.url === '/bad' ? 'DOWN' : 'UP', secret: 'words of the service' }));
    }));
    const ask = (path: string, want: Want) => askWeb('127.0.0.1', webTarget(`http://api.example:${p}${path}`)!, 3000, want);
    const good = await ask('/health', { path: 'status', equals: 'UP' });
    expect(good).toMatchObject({ up: true, status: 200, match: true }); expect(JSON.stringify(good)).not.toContain('words');
    expect(await ask('/bad', { path: 'status', equals: 'UP' })).toMatchObject({ up: true, status: 500, match: false, miss: 'value' });
    expect(await ask('/health', { text: 'DOWN' })).toMatchObject({ match: false, miss: 'text' });
    expect(await ask('/big', { text: 'y' })).toMatchObject({ up: true, status: 200, match: false, miss: 'long' });
  });
});

describe('asking a web site', () => {
  it('gives the status and the time, reads no body and follows no redirect', async () => {
    const seen: { url?: string; host?: string; agent?: string; method?: string }[] = [];
    const p = await port(http((q, r) => {
      seen.push({ url: q.url, host: q.headers.host, agent: q.headers['user-agent'], method: q.method });
      if (q.url === '/moved') { r.writeHead(301, { location: 'http://127.0.0.1:1/' }); return r.end(); }
      r.writeHead(q.url === '/down' ? 503 : 200);
      // A body with no end: the check must not wait for it.
      r.write('x'.repeat(1000));
    }));
    const ask = (path: string) => askWeb('127.0.0.1', webTarget(`http://site.example:${p}${path}`)!);
    const ok = await ask('/health?a=1');
    expect(ok).toMatchObject({ up: true, status: 200 }); expect(ok.ms).toBeGreaterThanOrEqual(0); expect(ok.cert).toBeUndefined();
    // The agent's name ends with the address of the Monitor's page when INFO_ORIGIN is set, as in the browser tests' run.
    expect(seen[0]).toEqual({ url: '/health?a=1', host: `site.example:${p}`, agent: expect.stringMatching(/^GateCape-Monitor\/1\.0( \(\+https?:\/\/[^ )]+\/apps\/tools\/monitor\/\))?$/), method: 'GET' });
    expect(await ask('/down')).toMatchObject({ up: true, status: 503 });
    expect(await ask('/moved')).toMatchObject({ up: true, status: 301 });
    expect(seen).toHaveLength(3);
  });
  it('says what is wrong when nothing answers as a web site', async () => {
    const closed = await port(tcp()); open.pop()!.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(await askWeb('127.0.0.1', webTarget(`http://x.example:${closed}/`)!)).toEqual({ up: false, why: 'refused' });
    const silent = await port(tcp(() => {}));
    expect(await askWeb('127.0.0.1', webTarget(`http://x.example:${silent}/`)!, 300)).toEqual({ up: false, why: 'timeout' });
    const other = await port(tcp((s) => { s.on('error', () => {}); s.end('SSH-2.0-OpenSSH_9.6\r\n'); }));
    expect(await askWeb('127.0.0.1', webTarget(`http://x.example:${other}/`)!)).toEqual({ up: false, why: 'not-http' });
    expect((await askWeb('127.0.0.1', webTarget(`https://x.example:${other}/`)!)).why).toBe('tls');
  });
  it('reports the certificate and goes on when it is not trusted', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'probe-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-days', '20', '-subj', '/CN=site.example', '-keyout', join(dir, 'k'), '-out', join(dir, 'c')], { stdio: 'ignore' });
    const p = await port(https({ key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')) }, (_q, r) => { r.writeHead(204); r.end(); }));
    const r = await askWeb('127.0.0.1', webTarget(`https://site.example:${p}/`)!);
    expect(r).toMatchObject({ up: true, status: 204 });
    expect(r.cert!.ok).toBe(false); expect(r.cert!.why).toMatch(/SELF_SIGNED|UNABLE/);
    const days = (r.cert!.until - Date.now() / 1000) / 86400;
    expect(days).toBeGreaterThan(19); expect(days).toBeLessThan(20.1);
  });
});

describe('asking a server', () => {
  it('waits for the greeting of SSH and sends nothing', async () => {
    let got = 0;
    const p = await port(tcp((s) => { s.on('data', (b) => { got += b.length; }); s.on('error', () => {}); s.write('hello there\r\nSSH-2.0-OpenSSH_9.6p1 Ubuntu-3\r\n'); }));
    const r = await askSsh('127.0.0.1', p);
    expect(r).toMatchObject({ up: true, hello: 'SSH-2.0-OpenSSH_9.6p1 Ubuntu-3' });
    expect(got).toBe(0);
  });
  it('tells a port that is closed, silent or something else', async () => {
    const closed = await port(tcp()); open.pop()!.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(await askSsh('127.0.0.1', closed)).toEqual({ up: false, why: 'refused' });
    const silent = await port(tcp(() => {}));
    expect(await askSsh('127.0.0.1', silent, 300)).toEqual({ up: false, why: 'not-ssh' });
    const web = await port(tcp((s) => { s.on('error', () => {}); s.end('HTTP/1.1 400 Bad Request\r\n\r\n'); }));
    expect(await askSsh('127.0.0.1', web)).toEqual({ up: false, why: 'not-ssh' });
    const long = await port(tcp((s) => { s.on('error', () => {}); s.write('x'.repeat(9000)); }));
    expect(await askSsh('127.0.0.1', long)).toEqual({ up: false, why: 'not-ssh' });
  });
});
