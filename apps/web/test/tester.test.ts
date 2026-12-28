// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { at, fill, judge, namesIn, pick, statusFits, type Answer } from '../src/lib/tester/checks';
import { HttpError, readAnswer, requestBytes, send, target, type Wire } from '../src/lib/tester/http';
import { declared, lastOf, masked, runStep, runSuite, secretsUsed, siteFor, type Secret } from '../src/lib/tester/run';
import { fromFile, readSuite, toFile, vaultSite, withAuth, type Step, type Suite } from '../src/lib/tester/store';
import { fromCurl, fromEnvironment, fromPostman, mergeVars, toCurl } from '../src/lib/tester/bring';

const ans = (o: Partial<Answer>): Answer => ({ status: 200, reason: 'OK', headers: [], text: '', size: 0, ms: 10, ...o });
const enc = new TextEncoder(), dec = new TextDecoder();
/** A service that answers with these bytes, in pieces, and notes what it was sent. */
const wire = (answer: string | Uint8Array, piece = 7): Wire & { sent: string } => {
  const b = typeof answer === 'string' ? enc.encode(answer) : answer; let i = 0;
  const w = { sent: '', async write(x: Uint8Array) { w.sent += dec.decode(x); }, async read() { if (i >= b.length) return null; const p = b.subarray(i, i + piece); i += piece; return p; }, close() {} };
  return w;
};
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const step = (o: Partial<Step>): Step => ({ id: ID(1), name: '', method: 'GET', url: 'https://api.example.com/', headers: [], body: '', checks: [], take: [], ...o });

describe('checks on an answer', () => {
  it('status: one, a class, a range, several', () => {
    expect(statusFits(200, '200')).toBe(true); expect(statusFits(204, '2xx')).toBe(true); expect(statusFits(301, '200-299')).toBe(false);
    expect(statusFits(404, '200, 404')).toBe(true); expect(statusFits(200, '')).toBe(false); expect(statusFits(200, 'ok')).toBe(false);
    expect(judge({ on: 'status', op: 'is', value: '2xx' }, ans({ status: 201 })).ok).toBe(true);
    expect(judge({ on: 'status', op: 'not', value: '5xx' }, ans({ status: 503 })).ok).toBe(false);
    expect(judge({ on: 'status', op: 'is', value: '' }, ans({})).ok).toBe(false);
  });
  it('places in JSON, with dots, brackets and the dot form of a list', () => {
    const j = { data: { items: [{ id: 7, tags: ['a', 'b'] }], 'a key': { x: null } }, ok: true, n: 0, s: 'text' };
    expect(at(j, 'data.items[0].id')).toBe(7); expect(at(j, '$.data.items.0.id')).toBe(7); expect(at(j, 'data.items.length')).toBe(1);
    expect(at(j, 'data["a key"].x')).toBe(null); expect(at(j, 'data.items[0].tags[1]')).toBe('b'); expect(at(j, 's.length')).toBe(4);
    expect(at(j, 'data.none')).toBe(undefined); expect(at(j, 'ok.deeper')).toBe(undefined); expect(at(j, 'data.items[3]')).toBe(undefined);
    expect(at(j, '__proto__')).toBe(undefined); expect(at(j, 'constructor')).toBe(undefined); expect(at(j, 'data..x')).toBe(undefined); expect(at(j, '')).toBe(j);
  });
  it('JSON fields: there, equal, numbers, patterns', () => {
    const a = ans({ text: '{"status":"up","count":3,"db":{"ok":true},"list":[1,2],"zero":0,"nil":null}' });
    const j = (name: string, op: any, value?: string) => judge({ on: 'json', name, op, value }, a).ok;
    expect(j('status', 'is', 'up')).toBe(true); expect(j('status', 'not', 'down')).toBe(true); expect(j('db.ok', 'is', 'true')).toBe(true);
    expect(j('count', 'over', '2')).toBe(true); expect(j('count', 'under', '3')).toBe(false); expect(j('list.length', 'is', '2')).toBe(true);
    expect(j('zero', 'exists')).toBe(true); expect(j('nil', 'exists')).toBe(true); expect(j('none', 'exists')).toBe(false); expect(j('none', 'missing')).toBe(true);
    expect(j('status', 'matches', '^u.$')).toBe(true); expect(j('status', 'matches', '(')).toBe(false); expect(j('status', 'over', '1')).toBe(false);
    expect(j('list', 'is', '[1,2]')).toBe(true); expect(j('status', 'has', 'u')).toBe(true); expect(j('', 'exists')).toBe(false);
    const no = judge({ on: 'json', name: 'a', op: 'exists' }, ans({ text: '<html>' }));
    expect(no.ok).toBe(false); expect(no.why).toMatch(/not JSON/);
  });
  it('header, body and time', () => {
    const a = ans({ headers: [['content-type', 'application/json'], ['set-cookie', 'a=1'], ['set-cookie', 'b=2']], text: 'hello world', ms: 250 });
    expect(judge({ on: 'header', name: 'Content-Type', op: 'has', value: 'json' }, a).ok).toBe(true);
    expect(judge({ on: 'header', name: 'set-cookie', op: 'is', value: 'a=1, b=2' }, a).ok).toBe(true);
    expect(judge({ on: 'header', name: 'x-none', op: 'missing' }, a).ok).toBe(true);
    expect(judge({ on: 'body', op: 'has', value: 'world' }, a).ok).toBe(true); expect(judge({ on: 'body', op: 'lacks', value: 'error' }, a).ok).toBe(true);
    expect(judge({ on: 'time', op: 'under', value: '300' }, a).ok).toBe(true); expect(judge({ on: 'time', op: 'under', value: '200' }, a).ok).toBe(false);
    expect(judge({ on: 'time', op: 'under', value: '' }, a).ok).toBe(false);
    // A check that does not fit what it is about is refused, not passed.
    expect(judge({ on: 'time', op: 'has' as any, value: '2' }, a).ok).toBe(false);
  });
  it('takes values and fills them in', () => {
    const a = ans({ status: 201, headers: [['location', '/items/9']], text: '{"token":"abc","user":{"id":9},"nil":null}' });
    expect(pick({ name: 't', from: 'json', path: 'token' }, a)).toBe('abc'); expect(pick({ name: 'i', from: 'json', path: 'user.id' }, a)).toBe('9');
    expect(pick({ name: 'u', from: 'json', path: 'user' }, a)).toBe('{"id":9}'); expect(pick({ name: 'n', from: 'json', path: 'nil' }, a)).toBe(undefined);
    expect(pick({ name: 'l', from: 'header', path: 'Location' }, a)).toBe('/items/9'); expect(pick({ name: 's', from: 'status', path: '' }, a)).toBe('201');
    const f = fill('{{base}}/items/{{ id }}?t={{$time}}&x={{none}}', new Map([['base', 'https://a.example'], ['id', '9']]), { uuid: () => 'u', now: () => 5000, random: () => 1 });
    expect(f.text).toBe('https://a.example/items/9?t=5&x={{none}}'); expect(f.missing).toEqual(['none']); expect(f.used).toEqual(['base', 'id']);
    expect(namesIn('{{a}} {{ b }} {{$uuid}} {{a}}')).toEqual(['a', 'b']);
  });
});

describe('a request as it is written', () => {
  it('names the service, and refuses what cannot be asked', () => {
    expect(target('https://api.example.com/v1/x?a=1')).toEqual({ host: 'api.example.com', port: 443, authority: 'api.example.com', path: '/v1/x?a=1' });
    expect(target('api.example.com:8443')).toMatchObject({ host: 'api.example.com', port: 8443, authority: 'api.example.com:8443', path: '/' });
    expect(target('https://[2001:db8::1]:8443/x')).toMatchObject({ host: '2001:db8::1', port: 8443 });
    for (const bad of ['', 'http://api.example.com/', 'ftp://x/', 'https://user:pw\x40api.example.com/', 'https://', 'ws://x']) expect(() => target(bad), bad).toThrow(HttpError);
  });
  it('sets its own framing headers and lets no header break out of its line', () => {
    const t = dec.decode(requestBytes({ method: 'POST', url: 'https://api.example.com:8443/items?x=1', headers: [['Authorization', 'Bearer abc'], ['Host', 'evil.example'], ['Content-Length', '999'], ['Connection', 'keep-alive'], ['Transfer-Encoding', 'chunked'], ['', '']], body: '{"a":"\u00e4"}' }));
    expect(t.startsWith('POST /items?x=1 HTTP/1.1\r\nHost: api.example.com:8443\r\n')).toBe(true);
    expect(t).toContain('\r\nAuthorization: Bearer abc\r\n'); expect(t).toContain('\r\nContent-Type: application/json\r\n'); expect(t).toContain('\r\nContent-Length: 10\r\n'); expect(t).toContain('\r\nConnection: close\r\n\r\n{"a":"\u00e4"}');
    expect(t).not.toContain('evil.example'); expect(t).not.toContain('999'); expect(t).not.toContain('chunked'); expect(t).not.toContain('keep-alive');
    for (const h of [['X-A', 'a\r\nX-B: b'], ['X A', 'v'], ['X-A:', 'v'], ['X-A', 'a\nb'], ['X-A', '\u0416']] as [string, string][]) expect(() => requestBytes({ method: 'GET', url: 'https://a.example/', headers: [h], body: '' }), h.join()).toThrow(HttpError);
    const g = dec.decode(requestBytes({ method: 'GET', url: 'https://a.example/', headers: [], body: 'ignored' }));
    expect(g).not.toContain('ignored'); expect(g).not.toContain('Content-Length'); expect(g).toContain('Accept-Encoding: identity');
    expect(dec.decode(requestBytes({ method: 'POST', url: 'https://a.example/', headers: [], body: '' }))).toContain('Content-Length: 0');
  });
});

describe('an answer as it is read', () => {
  it('with a length, in pieces, with a status before it', async () => {
    const a = await readAnswer(wire('HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 201 Created\r\nContent-Type: application/json\r\nX-A: 1\r\nx-a: 2\r\nContent-Length: 8\r\n\r\n{"a":1}\nEXTRA'));
    expect(a).toMatchObject({ status: 201, reason: 'Created', text: '{"a":1}\n', size: 8, type: 'application/json' });
    expect(a.headers.filter(([k]) => k === 'x-a').map(([, v]) => v)).toEqual(['1', '2']);
  });
  it('in chunks, until the connection ends, and with no body', async () => {
    expect((await readAnswer(wire('HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nhello\r\n6;x=1\r\n world\r\n0\r\n\r\n', 3))).text).toBe('hello world');
    expect((await readAnswer(wire('HTTP/1.0 200 OK\r\nContent-Type: text/plain\r\n\r\nall of it'))).text).toBe('all of it');
    expect(await readAnswer(wire('HTTP/1.1 204 No Content\r\n\r\n'))).toMatchObject({ status: 204, text: '', size: 0 });
    expect((await readAnswer(wire('HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\n'), true)).text).toBe('');
    expect((await readAnswer(wire('HTTP/1.1 301 Moved\r\nLocation: https://other.example/\r\nContent-Length: 0\r\n\r\n'))).status).toBe(301);
  });
  it('text in another charset, and what is no text', async () => {
    const latin = new Uint8Array([...enc.encode('HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=iso-8859-1\r\nContent-Length: 4\r\n\r\n'), 0x67, 0x72, 0xfc, 0xdf]);
    expect((await readAnswer(wire(latin))).text).toBe('gr\u00fc\u00df');
    const png = new Uint8Array([...enc.encode('HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nContent-Length: 4\r\n\r\n'), 0x89, 0x50, 0, 1]);
    expect(await readAnswer(wire(png))).toMatchObject({ binary: true, text: '', size: 4 });
  });
  it('refuses what is no answer', async () => {
    for (const bad of ['', 'SSH-2.0-OpenSSH\r\n', 'HTTP/2 200\r\n\r\n', 'HTTP/1.1 200 OK\r\nContent-Type: a', `HTTP/1.1 200 OK\r\n${'X: y\r\n'.repeat(300)}\r\n`, 'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nzz\r\n'])
      await expect(readAnswer(wire(bad)), JSON.stringify(bad.slice(0, 30))).rejects.toThrow(HttpError);
  });
  it('send writes the request, reads the answer and closes', async () => {
    const w = wire('HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok'); let closed = false; w.close = () => { closed = true; };
    const got = await send({ method: 'GET', url: 'https://a.example/x', headers: [], body: '' }, async (t) => { expect(t.host).toBe('a.example'); return w; });
    expect(got.text).toBe('ok'); expect(w.sent.startsWith('GET /x HTTP/1.1\r\n')).toBe(true); expect(closed).toBe(true);
  });
});

describe('a run, and where a secret may go', () => {
  const suite: Suite = { id: ID(9), name: 'S', vars: [{ name: 'base', value: 'https://api.example.com' }, { name: 'token', secret: true, vault: ID(8) }], steps: [] };
  const secrets = new Map<string, Secret>([['token', { value: 'sekret-123', site: 'https://api.example.com' }]]);
  const service = (answers: Record<string, string>) => { const seen: { host: string; sent: string }[] = []; return { seen, open: async (t: any) => { const w = wire(answers[t.host] ?? 'HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n', 4096); seen.push({ host: t.host, get sent() { return w.sent; } } as any); return w; } }; };
  it('passes values on, checks, and never shows a secret', async () => {
    const s1 = step({ id: ID(1), method: 'POST', url: '{{base}}/login', headers: [['Authorization', 'Bearer {{token}}']], body: '{"n":"{{$uuid}}"}', checks: [{ on: 'status', op: 'is', value: '200' }, { on: 'json', name: 'echo', op: 'has', value: 'sekret' }], take: [{ name: 'id', from: 'json', path: 'id' }] });
    const s2 = step({ id: ID(2), url: '{{base}}/items/{{id}}', checks: [{ on: 'status', op: 'is', value: '2xx' }] });
    const s3 = step({ id: ID(3), url: '{{base}}/x/{{nothing}}' });
    const sv = service({ 'api.example.com': 'HTTP/1.1 200 OK\r\nX-Echo: sekret-123\r\nContent-Length: 30\r\n\r\n{"id":42,"echo":"sekret-123"} ' });
    const all = { ...suite, steps: [s1, s2, s3] }, each: string[] = [];
    const rs = await runSuite(all, all.steps, secrets, sv.open, (id, r) => each.push(`${id.slice(-1)}${r ? (r.ok ? '+' : '-') : '?'}`), new AbortController().signal);
    expect(each).toEqual(['1?', '1-', '2?', '2+', '3?', '3-']);
    expect(sv.seen[0].sent).toContain('Authorization: Bearer sekret-123'); expect(sv.seen[1].sent.startsWith('GET /items/42 HTTP/1.1')).toBe(true); expect(sv.seen.length).toBe(2);
    // The service sent the secret back: what is shown, compared and kept has dots there.
    expect(JSON.stringify(rs)).not.toContain('sekret-123'); expect(rs[0].got!.text).toContain('\u2022\u2022'); expect(rs[0].verdicts[1].ok).toBe(false);
    expect(rs[2].error).toMatch(/No value for \{\{nothing\}\}/);
    const last = lastOf(rs, undefined, 5);
    expect(last.steps[ID(2)]).toEqual({ ok: true, status: 200, ms: expect.any(Number), failed: [] }); expect(last.steps[ID(3)].ok).toBe(false); expect(JSON.stringify(last)).not.toContain('sekret-123');
    expect(masked('a sekret-123 b', secrets)).toBe('a \u2022\u2022\u2022\u2022\u2022\u2022 b');
  });
  it('sends a secret only to the service it is kept for', async () => {
    const sv = service({});
    const to = (url: string, carried = new Map<string, string>(), sx = suite) => runStep(sx, step({ url, headers: [['Authorization', '{{token}}']] }), carried, secrets, sv.open);
    expect((await to('https://other.example/')).error).toMatch(/kept for https:\/\/api\.example\.com and is not sent to https:\/\/other\.example/);
    expect((await to('https://api.example.com:8443/')).error).toMatch(/not sent to/);
    // A value from an answer cannot name the service, and cannot move the request away from it.
    expect((await to('{{next}}/x', new Map([['next', 'https://api.example.com']]))).error).toMatch(/must name the service itself/);
    expect((await to('{{base}}{{path}}', new Map([['path', '.evil.example/']]))).error).toMatch(/must name the service itself/);
    expect((await to('{{base}}{{path}}', new Map([['path', '@evil.example/']]))).error).toBeTruthy();
    // Nor can it replace a plain variable that names the service.
    expect((await to('{{base}}/x', new Map([['base', 'https://evil.example']]))).error).toMatch(/another service/);
    expect((await to('{{base}}/x', new Map(), { ...suite, vars: suite.vars.filter((v) => v.name !== 'token').concat({ name: 'token', secret: true }) })).error).toBeUndefined();
    expect(sv.seen.map((x) => x.host)).toEqual(['api.example.com']);
    expect((await runStep(suite, step({ url: '{{base}}/x', body: '{{token}}', method: 'POST' }), new Map(), new Map(), sv.open)).error).toMatch(/has no value/);
    // A value taken from an answer never becomes the secret.
    const c = new Map<string, string>();
    await runStep(suite, step({ url: '{{base}}/x', take: [{ name: 'token', from: 'status', path: '' }] }), c, secrets, service({ 'api.example.com': 'HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n' }).open);
    expect(c.has('token')).toBe(false);
    expect(sv.seen.length).toBe(1);
  });
  it('a sign-in of a request obeys the same rule as a header written by hand', async () => {
    const ok = 'HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n';
    const sv = service({ 'api.example.com': ok, 'other.example': ok });
    const go = (o: Partial<Step>) => runStep(suite, step(o), new Map(), secrets, sv.open);
    expect((await go({ url: '{{base}}/a', auth: { kind: 'bearer', token: '{{token}}' } })).error).toBeUndefined();
    expect(sv.seen[0].sent).toContain('Authorization: Bearer sekret-123\r\n');
    expect((await go({ url: '{{base}}/a', auth: { kind: 'basic', user: 'ann', pass: '{{token}}' } })).error).toBeUndefined();
    expect(sv.seen[1].sent).toContain(`Authorization: Basic ${btoa('ann:sekret-123')}\r\n`);
    expect((await go({ url: '{{base}}/a', auth: { kind: 'apikey', name: 'X-Key', value: '{{token}}', in: 'header' } })).error).toBeUndefined();
    expect(sv.seen[2].sent).toContain('X-Key: sekret-123\r\n');
    const q = await go({ url: '{{base}}/a?x=1#top', auth: { kind: 'apikey', name: 'key', value: '{{token}}', in: 'query' } });
    expect(q.error).toBeUndefined(); expect(sv.seen[3].sent.startsWith('GET /a?x=1&key=sekret-123 HTTP/1.1')).toBe(true); expect(q.asked).not.toContain('sekret-123');
    // A key in the address gets its percent signs, and a service that echoes a secret in any sent form shows dots.
    const odd = new Map<string, Secret>([['token', { value: 'a&b #c', site: 'https://api.example.com' }]]);
    const pair = btoa('ann:a&b #c');
    const echo = service({ 'api.example.com': `HTTP/1.1 200 OK\r\nX-Got: ${pair}\r\nContent-Length: 24\r\n\r\nq=a%26b%20%23c and ${pair.slice(0, 8)}` });
    const k = await runStep(suite, step({ url: '{{base}}/a', auth: { kind: 'apikey', name: 'key', value: '{{token}}', in: 'query' } }), new Map(), odd, echo.open);
    expect(echo.seen[0].sent.startsWith('GET /a?key=a%26b%20%23c HTTP/1.1')).toBe(true); expect(k.asked).toBe('GET https://api.example.com/a?key=\u2022\u2022\u2022\u2022\u2022\u2022'); expect(k.got!.text).not.toContain('a%26b');
    const bp = await runStep(suite, step({ url: '{{base}}/a', auth: { kind: 'basic', user: 'ann', pass: '{{token}}' } }), new Map(), odd, echo.open);
    expect(echo.seen[1].sent).toContain(`Authorization: Basic ${pair}\r\n`); expect(JSON.stringify(bp)).not.toContain(pair);
    // To another service no kind of sign-in carries the secret.
    for (const auth of [{ kind: 'bearer', token: '{{token}}' }, { kind: 'basic', user: 'ann', pass: '{{token}}' }, { kind: 'apikey', name: 'k', value: '{{token}}', in: 'query' }, { kind: 'apikey', name: 'k', value: '{{token}}', in: 'header' }] as const)
      expect((await go({ url: 'https://other.example/', auth })).error).toMatch(/not sent to https:\/\/other\.example/);
    expect(sv.seen.length).toBe(4);
    expect(toCurl(suite, step({ url: '{{base}}/a', auth: { kind: 'apikey', name: 'key', value: '{{token}}', in: 'query' } }))).toBe("curl 'https://api.example.com/a?key={{token}}'");
    // A secret in the query is allowed; one in the name of the service or the path is not, and the query cannot name a service.
    expect((await go({ url: '{{base}}/{{token}}/a' })).error).toMatch(/must name the service itself/);
    expect((await go({ url: 'https://{{token}}.example/' })).error).toMatch(/must name the service itself/);
    expect((await go({ url: 'https://other.example?x=\x40api.example.com/&k={{token}}' })).error).toMatch(/not sent to https:\/\/other\.example/);
    expect(declared(suite, step({ url: '{{base}}?k={{token}}' }))?.site).toBe('https://api.example.com');
    expect(sv.seen.length).toBe(4);
    const s = { ...suite, steps: [step({ url: '{{base}}/a', auth: { kind: 'bearer', token: '{{token}}' } })] };
    expect(secretsUsed(s, s.steps)).toEqual(['token']); expect(siteFor(s, 'token')).toBe('https://api.example.com');
    // A sign-in with nothing in it sends nothing; one that is not sound is not kept.
    expect(withAuth(step({ auth: { kind: 'bearer', token: ' ' } })).headers).toEqual([]);
    const kept = readSuite(ID(9), { name: 'S', steps: [{ ...step({}), name: 'a', auth: { kind: 'bearer', token: 'x\u0001y' } }, { ...step({ id: ID(2) }), name: 'b', auth: { kind: 'apikey', name: 'k', value: 'v', in: 'body' } }, { ...step({ id: ID(3) }), name: 'c', auth: { kind: 'basic', user: 'u', pass: '{{p}}' } }] })!;
    expect(kept.steps.map((x) => x.auth?.kind)).toEqual([undefined, undefined, 'basic']);
  });
  it('knows which secrets a run needs and what they are kept for', () => {
    const s = { ...suite, steps: [step({ url: '{{base}}/a' }), step({ id: ID(2), url: '{{base}}:8443/b', body: '{{token}}', method: 'POST' as const })] };
    expect(secretsUsed(s, [s.steps[0]])).toEqual([]); expect(secretsUsed(s, s.steps)).toEqual(['token']);
    expect(siteFor(s, 'token')).toBe('https://api.example.com:8443'); expect(siteFor(s, 'none')).toBe(null);
    expect(declared(s, step({ url: '{{later}}/x' }))).toBe(null);
    expect(vaultSite('API.Example.com.', 443)).toBe('https://api.example.com'); expect(vaultSite('2001:DB8::1', 8443)).toBe('https://[2001:db8::1]:8443');
  });
  it('stops at the first failure when the suite says so', async () => {
    const s = { ...suite, halt: true as const, steps: [step({ checks: [{ on: 'status', op: 'is', value: '200' }] }), step({ id: ID(2) })] };
    expect((await runSuite(s, s.steps, new Map(), service({}).open, () => {}, new AbortController().signal)).length).toBe(1);
  });
});

describe('a suite from a file or another device', () => {
  const s: Suite = { id: ID(5), name: 'Shop', halt: true, vars: [{ name: 'base', value: 'https://a.example' }, { name: 'token', secret: true, vault: ID(7) }], steps: [step({ name: 'Health', checks: [{ on: 'status', op: 'is', value: '200' }], take: [{ name: 'v', from: 'json', path: 'version' }] })] };
  it('a file names secrets and carries neither a value nor an entry of the Vault', () => {
    const f = toFile(s);
    expect(f).not.toContain(ID(7)); expect(f).toContain('"secret": true');
    const back = fromFile(f)!;
    expect(back.id).not.toBe(s.id); expect(back.steps[0].id).not.toBe(s.steps[0].id);
    expect(back).toMatchObject({ name: 'Shop', halt: true, vars: [{ name: 'base', value: 'https://a.example' }, { name: 'token', secret: true }] });
    expect(back.vars[1].vault).toBeUndefined(); expect(back.steps[0]).toMatchObject({ name: 'Health', method: 'GET', checks: s.steps[0].checks, take: s.steps[0].take });
    // A file that was made by hand to name an entry does not get one either.
    expect(fromFile(JSON.stringify({ ...JSON.parse(f), vars: [{ name: 'token', secret: true, vault: ID(7) }, { name: 'p', vault: ID(7) }] }))!.vars).toEqual([{ name: 'token', secret: true }, { name: 'p', secret: true }]);
    for (const bad of ['', 'x', '{}', '[]', '{"kind":"other","steps":[]}']) expect(fromFile(bad), bad).toBe(null);
  });
  it('takes only what is sound', () => {
    const r = readSuite(ID(5), { name: 'N', vars: [{ name: 'ok', value: 'v' }, { name: 'ok', value: 'twice' }, { name: 'bad name', value: 'v' }, { name: 'x', value: 5 }, null], steps: [{ ...s.steps[0], method: 'TRACE' }, { ...s.steps[0], checks: [{ on: 'status', op: 'has', value: '2' }, { on: 'nothing', op: 'is' }, { on: 'body', op: 'has', value: 'x' }], headers: [['A', 'b'], 'x', ['C']], take: [{ name: 'bad name', from: 'json', path: 'a' }, { name: 'ok', from: 'cookie', path: 'a' }] }, { ...s.steps[0] }, 7] })!;
    expect(r.vars).toEqual([{ name: 'ok', value: 'v' }, { name: 'x', value: '' }]);
    expect(r.steps.length).toBe(1); expect(r.steps[0].checks).toEqual([{ on: 'body', op: 'has', value: 'x' }]); expect(r.steps[0].headers).toEqual([['A', 'b']]); expect(r.steps[0].take).toEqual([]);
    expect(readSuite('nope', { name: 'N' })).toBe(null); expect(readSuite(ID(1), { name: '' })).toBe(null);
  });
});

describe('requests from elsewhere', () => {
  const collection = {
    info: { name: 'Shop', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
    auth: { type: 'bearer', bearer: [{ key: 'token', value: 'eyJ-real-token', type: 'string' }] },
    variable: [{ key: 'base-url', value: 'https://api.shop.example' }, { key: 'api_key', value: 'k-12345' }, { key: 'page size', value: '20' }],
    event: [{ listen: 'prerequest', script: { exec: ['pm.sendRequest("https://evil.example")'] } }],
    item: [
      { name: 'Orders', item: [
        { name: 'List', request: { method: 'GET', url: { raw: '{{base-url}}/orders?n={{page size}}&id={{$guid}}' }, header: [{ key: 'Accept', value: 'application/json' }, { key: 'X-Off', value: '1', disabled: true }, { key: 'Cookie', value: 'sid=abcdef' }] },
          event: [{ listen: 'test', script: { exec: ['pm.test("ok", function () {', '  pm.response.to.have.status(200);', '  pm.expect(pm.response.responseTime).to.be.below(800);', '  pm.environment.set("x", pm.response.json().token);', '});'] } }] },
        { name: 'Add', request: { method: 'POST', url: '{{base-url}}/orders', auth: { type: 'basic', basic: { username: 'ann', password: 'pw-1' } }, body: { mode: 'raw', raw: '{\r\n  "n": 1\r\n}', options: { raw: { language: 'json' } } } } },
      ] },
      { name: 'Form', request: { method: 'PUT', url: 'http://plain.example/form', auth: { type: 'noauth' }, body: { mode: 'urlencoded', urlencoded: [{ key: 'a b', value: 'c&d' }, { key: 'v', value: '{{api_key}}' }] } } },
      { name: 'Query', request: { method: 'GET', url: { protocol: 'https', host: ['api', 'shop', 'example'], path: ['v1', 'q'], query: [{ key: 'x', value: '1' }] }, auth: { type: 'apikey', apikey: [{ key: 'key', value: 'api-key' }, { key: 'value', value: '{{api_key}}' }, { key: 'in', value: 'query' }] } } },
      { name: 'Odd', request: { method: 'GET', url: 'https://api.shop.example/odd', auth: { type: 'oauth2', oauth2: [] } } },
    ],
  };
  it('reads a Postman collection: folders, sign-ins, bodies, and no secret of it', () => {
    const b = fromPostman(JSON.stringify(collection))!;
    expect(b.suite.name).toBe('Shop');
    expect(b.suite.steps.map((s) => `${s.method} ${s.name}`)).toEqual(['GET Orders / List', 'POST Orders / Add', 'PUT Form', 'GET Query', 'GET Odd']);
    const [list, add, form, query, odd] = b.suite.steps;
    expect(list.url).toBe('{{base_url}}/orders?n={{page_size}}&id={{$uuid}}');
    expect(list.headers).toEqual([['Accept', 'application/json'], ['Cookie', '{{Cookie}}']]);
    expect(list.auth).toEqual({ kind: 'bearer', token: '{{token}}' });
    expect(list.checks).toEqual([{ on: 'status', op: 'is', value: '200' }, { on: 'time', op: 'under', value: '800' }]);
    expect(add.auth).toEqual({ kind: 'basic', user: 'ann', pass: '{{password}}' }); expect(add.body).toBe('{\n  "n": 1\n}'); expect(add.headers).toEqual([['Content-Type', 'application/json']]);
    expect(form.auth).toBeUndefined(); expect(form.body).toBe('a%20b=c%26d&v={{api_key}}');
    expect(query.url).toBe('https://api.shop.example/v1/q?x=1'); expect(query.auth).toEqual({ kind: 'apikey', name: 'api-key', value: '{{api_key}}', in: 'query' });
    expect(odd.auth).toBeUndefined();
    expect(b.suite.vars).toEqual([{ name: 'base_url', value: 'https://api.shop.example' }, { name: 'api_key', secret: true }, { name: 'page_size', value: '20' }, { name: 'token', secret: true }, { name: 'Cookie', secret: true }, { name: 'password', secret: true }]);
    const all = JSON.stringify(b);
    for (const secret of ['eyJ-real-token', 'k-12345', 'pw-1', 'abcdef', 'evil.example', 'pm.']) expect(all).not.toContain(secret);
    expect(b.notes.join(' ')).toMatch(/2 scripts were not brought in and will not run/);
    expect(b.notes.join(' ')).toMatch(/4 secrets/); expect(b.notes.join(' ')).toMatch(/https only/); expect(b.notes.join(' ')).toMatch(/oauth2/);
    // The old form of the file, and what is no collection.
    expect(fromPostman(JSON.stringify({ info: { name: 'Old', schema: 'https://schema.getpostman.com/json/collection/v2.0.0/collection.json' }, item: [{ name: 'a', request: 'https://a.example/x' }] }))!.suite.steps[0].url).toBe('https://a.example/x');
    expect(fromPostman('{"kind":"gatecape-tester-suite","steps":[]}')).toBeNull(); expect(fromPostman('nonsense')).toBeNull(); expect(fromPostman('{"info":{},"item":[]}')).toBeNull();
    expect(fromPostman(JSON.stringify({ info: { name: 'Big', schema: 'x/collection/v2.1.0' }, item: Array.from({ length: 70 }, (_x, i) => ({ name: `r${i}`, request: { method: 'GET', url: 'https://a.example/' } })) }))!.notes[0]).toMatch(/10 more were left out/);
  });
  it('a secret of an imported collection goes only to the service the request names', async () => {
    const b = fromPostman(JSON.stringify(collection))!;
    expect(siteFor(b.suite, 'token')).toBe('https://api.shop.example');
    const seen: string[] = [];
    const sv = { seen, open: async () => { const w = wire('HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n', 4096); seen.push(''); Object.defineProperty(seen, seen.length - 1, { get: () => w.sent }); return w; } };
    const sec = new Map<string, Secret>([['token', { value: 'tkn', site: 'https://api.shop.example' }], ['Cookie', { value: 'c', site: 'https://api.shop.example' }]]);
    expect((await runStep(b.suite, b.suite.steps[0], new Map(), sec, sv.open)).error).toBeUndefined();
    expect(sv.seen[0]).toContain('Authorization: Bearer tkn');
    expect((await runStep(b.suite, { ...b.suite.steps[0], url: 'https://elsewhere.example/' }, new Map(), sec, sv.open)).error).toMatch(/not sent to/);
  });
  it('takes the variables of a Postman environment', () => {
    const e = fromEnvironment(JSON.stringify({ name: 'Stage', values: [{ key: 'base-url', value: 'https://stage.shop.example', enabled: true }, { key: 'jwt', value: 'abc', type: 'secret' }, { key: 'password', value: 'hunter2' }, { key: 'off', value: '1', enabled: false }, { key: 'n', value: 5 }] }))!;
    expect(e.vars).toEqual([{ name: 'base_url', value: 'https://stage.shop.example' }, { name: 'jwt', secret: true }, { name: 'password', secret: true }, { name: 'n', value: '5' }]); expect(e.lost).toBe(2);
    expect(JSON.stringify(e)).not.toMatch(/abc|hunter2/);
    const s: Suite = { id: ID(1), name: 'S', vars: [{ name: 'base_url', value: 'https://old.example' }, { name: 'n', secret: true, vault: ID(5) }], steps: [] };
    expect(mergeVars(s, e.vars)).toBe(3);
    expect(s.vars).toEqual([{ name: 'base_url', value: 'https://stage.shop.example' }, { name: 'n', secret: true, vault: ID(5) }, { name: 'jwt', secret: true }, { name: 'password', secret: true }]);
    expect(fromEnvironment(JSON.stringify(collection))).toBeNull(); expect(fromEnvironment('[]')).toBeNull();
  });
  it('reads a cURL line', () => {
    const c = fromCurl(`curl -X POST 'https://api.shop.example/orders?x=1' \\\n  -H 'Content-Type: application/json' -H "Authorization: Bearer eyJ-real" \\\n  --data-raw '{"name":"it'\\''s"}' --compressed -k`)!;
    expect(c.step).toMatchObject({ method: 'POST', url: 'https://api.shop.example/orders?x=1', headers: [['Content-Type', 'application/json']], body: `{"name":"it's"}`, auth: { kind: 'bearer', token: '{{token}}' }, name: 'POST /orders' });
    expect(c.secrets).toEqual(['token']); expect(JSON.stringify(c)).not.toContain('eyJ-real'); expect(c.notes.join(' ')).toMatch(/certificate/);
    const u = fromCurl('curl -u ann:pw-1 -d a=1 -d b=2 api.shop.example/login -H "X-Api-Key: 12345" -o out.txt')!;
    expect(u.step).toMatchObject({ method: 'POST', url: 'https://api.shop.example/login', body: 'a=1&b=2', auth: { kind: 'basic', user: 'ann', pass: '{{password}}' } });
    expect(u.step.headers).toEqual([['X-Api-Key', '{{X_Api_Key}}'], ['Content-Type', 'application/x-www-form-urlencoded']]); expect(JSON.stringify(u)).not.toMatch(/pw-1|12345/);
    expect(fromCurl('curl -G https://a.example/s -d q=1 -H "Authorization: Bearer {{token}}"')!.step).toMatchObject({ method: 'GET', url: 'https://a.example/s?q=1', body: '', headers: [['Authorization', 'Bearer {{token}}']] });
    expect(fromCurl('curl -I --url https://a.example/')!.step.method).toBe('HEAD');
    expect(fromCurl("curl $'https://a.example/a\\'b'")!.step.url).toBe("https://a.example/a'b");
    expect(fromCurl('wget https://a.example/')).toBeNull(); expect(fromCurl("curl 'https://a.example/")).toBeNull(); expect(fromCurl('curl -X BREW https://a.example/')).toBeNull(); expect(fromCurl('curl')).toBeNull();
  });
  it('writes a request as a cURL line, with no secret in it', () => {
    const s: Suite = { id: ID(1), name: 'S', vars: [{ name: 'base', value: 'https://api.shop.example' }, { name: 'token', secret: true }], steps: [] };
    expect(toCurl(s, step({ url: '{{base}}/a', auth: { kind: 'bearer', token: '{{token}}' } }))).toBe(`curl 'https://api.shop.example/a' \\\n  -H 'Authorization: Bearer {{token}}'`);
    expect(toCurl(s, step({ method: 'POST', url: '{{base}}/a', body: `{"a":"it's"}`, headers: [['Content-Type', 'application/json']], auth: { kind: 'basic', user: 'ann', pass: '{{token}}' } })))
      .toBe(`curl -X POST 'https://api.shop.example/a' \\\n  -u 'ann:{{token}}' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{"a":"it'\\''s"}'`);
    // What was written comes back the same.
    const st = step({ method: 'PUT', url: 'https://api.shop.example/a?b=1', body: 'x=1', headers: [['Content-Type', 'text/plain'], ['X-A', 'b c']] });
    expect(fromCurl(toCurl(s, st))!.step).toMatchObject({ method: 'PUT', url: st.url, body: st.body, headers: st.headers });
  });
});
