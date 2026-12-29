// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Hostile input to every API route, without a session, with a fresh session, and with the session of an approved
// device. No request may end the process or leave an error that nothing caught, none may take long, and wrong
// input is answered as the caller's mistake (4xx), never as a server error.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const API = 'http://localhost:8080', URL_ = 'http://localhost:5173';
const LOG = `${process.env.E2E_LOGS ?? '/tmp/e2e/logs'}/api.log`;
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const health = async () => { try { return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) })).status === 200; } catch { return false; } };
const alerts = () => (existsSync(LOG) ? readFileSync(LOG, 'utf8').split('\n').filter((l) => /ALERT uncaught|unhandledRejection|uncaughtException/.test(l)).length : 0);

// Every route, read from the server's source, so a new route is covered without touching this file.
const src = new URL('../apps/server/src/', import.meta.url);
const routes = [];
const keys = new Set(['id', 'ids', 'token', 'code', 'name']);
for (const f of readdirSync(src).filter((f) => f.endsWith('.ts'))) {
  const text = readFileSync(new URL(f, src), 'utf8');
  for (const m of text.matchAll(/app\.(get|post|put|delete)\(\s*'([^']+)'/g)) routes.push({ method: m[1].toUpperCase(), path: m[2] });
  for (const m of text.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?:z\.|[A-Za-z]+\b(?=\s*[,.})]))/g)) if (m[1].length < 30) keys.add(m[1]);
}
const skip = (r) => r.path === '/ws' || r.path.startsWith('/dev/') || r.path === '/auth/dev' || r.path === '/auth/logout';
const list = routes.filter((r) => !skip(r));
check(`routes found in the source: ${list.length}`, list.length > 60);

const UUID = '00000000-0000-4000-8000-000000000000';
const deep = (n) => { let o = 1; for (let i = 0; i < n; i++) o = { a: [o] }; return o; };
const values = [
  null, true, 0, -1, 1e308, 1.5, '', ' ', 'x', 'A'.repeat(70_000), '\u0000', 'a\u0000b', '\ud800', '%00%ff', "'; DROP TABLE users; --", '../../etc/passwd', '{{7*7}}',
  UUID, 'not-a-uuid', '!!!not base64!!!', 'AAAA', [], [null], [[]], [UUID], Array(2000).fill(UUID), Array(2000).fill('x'), {}, { a: 1 }, { length: 5 }, { toString: 1 }, deep(60),
  '9'.repeat(400), '2026-13-45', 'ＣａｐｅＴｏｗｎ', '\u202e\u200b', -0, 2 ** 53, '1e999',
];
const bodies = [undefined, 'null', '[]', '""', '0', 'true', '{', '{"a":', '{"__proto__":{"x":1},"constructor":{"prototype":{"y":1}}}', '['.repeat(5000) + ']'.repeat(5000), 'x'.repeat(200_000)];
const params = [UUID, 'x', '%00', '..%2f..%2f', 'a'.repeat(3000), '00000000-0000-0000-0000-00000000000g', '%', '%E0%A4%A', '-1', 'null', 'undefined', encodeURIComponent("' OR 1=1 --")];
const queries = ['', '?q=', '?q=%', '?q=%00', `?q=${'a'.repeat(5000)}`, '?q=\\', '?q[]=1&q[]=2', '?q[a]=1', '?exp=x&sig=y&size=-1', '?exp=9e99&sig=&size=1e9', '?show=x&limit=-1&after=x&since=x', '?email=a@b&username=%25_%25'];

let sent = 0, slow = [], fives = new Map(), down = false, limited = 0, cut = 0;
async function send(method, path, token, body, raw) {
  if (down) return;
  // The limits would answer most of this with 429 before the route's own code runs; the test server can reset them.
  if (++sent % 10 === 0) await fetch(`${API}/dev/reset-limits`, { method: 'POST' }).catch(() => {});
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  let payload;
  if (raw !== undefined) { payload = raw; headers['content-type'] = 'application/json'; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
  const t0 = Date.now();
  let status = 0;
  try {
    const r = await fetch(API + path, { method, headers, body: method === 'GET' ? undefined : payload, signal: AbortSignal.timeout(15_000) });
    status = r.status;
    await r.arrayBuffer().catch(() => {});
  } catch {
    // A connection the server closed after its previous answer looks like this once; the second try tells.
    try {
      const r = await fetch(API + path, { method, headers, body: method === 'GET' ? undefined : payload, signal: AbortSignal.timeout(15_000) });
      status = r.status;
      await r.arrayBuffer().catch(() => {});
    } catch { status = -1; }
  }
  const ms = Date.now() - t0;
  const where = `${method} ${path.split('?')[0].replace(/[0-9a-f-]{36}/g, ':id').slice(0, 60)}`;
  if (ms > 3000) slow.push(`${where} ${ms} ms`);
  if (status === 429) limited++;
  // The server may close the connection on a body far over the limit before the client has sent it all.
  if (status === -1) cut++;
  // A town with good numbers: nobody plays MET Norway in this test, and 503 is how the API says that it has no forecast.
  if (status === 503 && where === 'POST /weather') return;
  // The same for Astro's orbits: nobody plays the source of the satellites here, and 503 says that there are none right now.
  if (status === 503 && where === 'POST /sky/satellites') return;
  if (status >= 500) { const k = `${where} -> ${status}${token ? '' : ' (no session)'}`; fives.set(k, (fives.get(k) ?? 0) + 1); }
  if (status === -1 && !(await health())) { down = true; console.log(`FAIL the API stopped answering after ${where}`); failed = true; }
}
const fill = (path, v) => path.replace(/:[A-Za-z]+/g, () => v);

// Sessions: none, a fresh account without a device, and an approved device (taken from the web app's own requests).
const fresh = (await (await fetch(`${API}/auth/dev`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `hz${Date.now()}@x.com` }) })).json()).token;
const b = await chromium.launch();
let deviceToken = '';
try {
  const p = await (await b.newContext()).newPage();
  p.on('request', (r) => { const a = r.headers().authorization; if (a?.startsWith('Bearer ') && /\/inbox|\/conversations/.test(r.url())) deviceToken = a.slice(7); });
  await p.goto(URL_); await p.fill('input[type=email]', `hd${Date.now()}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  for (let i = 0; i < 20 && !deviceToken; i++) await p.waitForTimeout(250);
} finally { await b.close(); }
check('got the session of an approved device', !!deviceToken && typeof fresh === 'string');
const before = alerts();

const keyList = [...keys];
// Written out once: some are many megabytes, and every route gets them all.
const filled = values.map((v) => JSON.stringify(Object.fromEntries(keyList.map((k) => [k, v]))));
// Four routes at a time: one after the other the whole list takes five minutes.
for (const token of [null, fresh, deviceToken]) {
  const left = [...list];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let r; !down && (r = left.shift());) {
    const base = fill(r.path, UUID);
    // 1. malformed bodies and raw JSON of the wrong kind
    if (r.method !== 'GET') for (const raw of bodies) await send(r.method, base, token, undefined, raw);
    // 2. hostile path parameters and query strings
    if (r.path.includes(':')) for (const v of params) await send(r.method, fill(r.path, v), token, r.method === 'GET' ? undefined : {});
    for (const q of queries) await send(r.method, base + q, token, r.method === 'GET' ? undefined : {});
    // 3. every field name the server knows, all set to the same hostile value
    if (r.method !== 'GET') for (const raw of filled) await send(r.method, base, token, undefined, raw);
  } }));
  if (down) break;
}
// 4. odd requests
await send('POST', '/auth/google', null, undefined, '{"credential":"' + 'a.'.repeat(50_000) + '"}');
for (const h of ['Bearer', 'Bearer ', 'Bearer ' + 'x'.repeat(100_000), 'Basic AAAA', 'bearer null', 'Bearer \u00ff']) {
  try { await fetch(`${API}/me`, { headers: { authorization: h }, signal: AbortSignal.timeout(5000) }); } catch { /* refused by the client or the server */ }
}
await Promise.all(Array.from({ length: 200 }, () => send('GET', '/me', deviceToken)));
await Promise.all(Array.from({ length: 30 }, () => send('POST', '/conversations', deviceToken, undefined, '['.repeat(100_000))));

await new Promise((r) => setTimeout(r, 1500));
console.log(`largest bodies: ${filled.map((f) => f.length).sort((a, b) => b - a).slice(0, 5).join(' ')}`);
console.log(`requests sent: ${sent} (answered \"too many requests\": ${limited}, connection closed by the server on an oversized body: ${cut})`);
check('most requests reached the routes, not the request limit', limited < sent / 10);
check('the API still answers', await health());
check('no error went uncaught in the API', alerts() === before);
check('no request took longer than 3 seconds', slow.length === 0);
if (slow.length) console.log(slow.slice(0, 20).join('\n'));
check('wrong input is never answered with a server error', fives.size === 0);
if (fives.size) console.log(`server errors (5xx) for wrong input:\n${[...fives].map(([k, n]) => `  ${k}  x${n}`).join('\n')}`);
await fetch(`${API}/dev/reset-limits`, { method: 'POST' }).catch(() => {});
process.exit(failed ? 1 : 0);
