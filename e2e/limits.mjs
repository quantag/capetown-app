// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Limits that keep one account, or nobody at all, from wearing the server down:
//  - a large body is refused before it is read unless the caller's session is real;
//  - one account cannot fill other devices' queues without end (relay budget);
//  - one account cannot empty another device's supply of key packages.
// Also: one account cannot read or change what belongs to another.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const API = 'http://localhost:8080', URL_ = 'http://localhost:5173';
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const call = async (method, path, token, body) => {
  const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => null);
  let json = null; try { json = await r?.json(); } catch {}
  return { status: r?.status ?? -1, json };
};
const reset = () => fetch(`${API}/dev/reset-limits`, { method: 'POST' });
const s = Date.now();
const b = await chromium.launch();
async function user(email) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  const seen = { token: '', convs: new Set() };
  p.on('request', (r) => {
    const a = r.headers().authorization; if (a?.startsWith('Bearer ')) seen.token = a.slice(7);
    const m = r.url().match(/\/conversations\/([0-9a-f-]{36})\//); if (m) seen.convs.add(m[1]);
  });
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return { p, seen, email };
}
try {
  const A = await user(`la${s}@x.com`), C = await user(`lc${s}@x.com`), B = await user(`lb${s}@x.com`);
  // A and C share a chat; B is a stranger to it.
  await A.p.click('button[title="New chat"]'); await A.p.fill('.modal input[name=who]', C.email); await A.p.click('.modal button:has-text("Start")');
  await A.p.waitForSelector('.composer textarea'); await A.p.fill('.composer textarea', 'between A and C'); await A.p.keyboard.press('Enter');
  await C.p.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 });
  for (let i = 0; i < 40 && ![...A.seen.convs].length; i++) await A.p.waitForTimeout(250);
  const meA = (await call('GET', '/me', A.seen.token)).json, meB = (await call('GET', '/me', B.seen.token)).json, meC = (await call('GET', '/me', C.seen.token)).json;
  // The chat of A and C: the one conversation id C's app also asked about.
  const conv = [...A.seen.convs].find((id) => C.seen.convs.has(id)) ?? [...A.seen.convs].pop();
  check('setup: three approved devices and a chat between two of them', !!(meA?.device?.id && meB?.device?.id && meC?.device?.id && conv));
  const tB = B.seen.token, tA = A.seen.token;
  const payload = Buffer.from('x').toString('base64');

  // ---- one account against another's things ----
  check('a stranger cannot post into the chat', (await call('POST', `/conversations/${conv}/messages`, tB, { payload, epoch: 1 })).status === 403);
  // A message marked for those who run a channel only (views of posts)
  check('a stranger cannot post one into the chat', (await call('POST', `/conversations/${conv}/messages`, tB, { payload, epoch: 1, staff: true })).status === 403);
  check('a member cannot send one where there is no channel', (await call('POST', `/conversations/${conv}/messages`, tA, { payload, epoch: 1, staff: true })).status === 400);
  check('nobody can name admins for a chat that is not their channel', (await call('PUT', `/channels/${conv}/admins`, tB, { admins: [] })).status === 404 && (await call('PUT', `/channels/${conv}/admins`, tA, { admins: [] })).status === 404);
  check('a stranger cannot commit to the chat', [403, 409].includes((await call('POST', `/conversations/${conv}/commit`, tB, { epoch: 1, commit: payload })).status) && (await call('POST', `/conversations/${conv}/commit`, tB, { epoch: 1, commit: payload })).status === 403);
  check('a stranger cannot read the chat’s commit record', (await call('GET', `/conversations/${conv}/commits/0`, tB)).status === 403);
  check('a stranger gets no call pass for the chat', (await call('POST', '/calls/token', tB, { conversationId: conv, callId: 'abcdefgh12' })).status === 403);
  const typing = await call('POST', `/conversations/${conv}/typing`, tB);
  check('a stranger’s typing signal reaches nobody (answered, sent to no one)', typing.status === 200);
  const delDev = await call('DELETE', `/devices/${meA.device.id}`, tB);
  check('a stranger cannot sign out someone else’s device', delDev.status >= 400 && (await call('GET', '/me', tA)).status === 200);
  check('a stranger cannot approve a device for someone else', (await call('POST', `/devices/${meA.device.id}/approve`, tB, { cert: payload, linkCode: '000000' })).status >= 400);
  const up = await call('POST', '/attachments', tA, { size: 10 });
  check('a stranger cannot delete someone else’s file', !!up.json?.id && (await call('DELETE', `/attachments/${up.json.id}`, tB)).status === 404);
  const meB2 = (await call('GET', '/me', tB)).json;
  check('nobody learns another person’s email from the device list', !JSON.stringify((await call('POST', '/users/devices', tB, { userIds: [meA.user.id] })).json ?? {}).includes(A.email));
  check('moderation routes do not exist for an ordinary account', (await call('GET', '/mod/reports', tB)).status === 404 && (await call('GET', '/mod/log', tB)).status === 404 && (await call('POST', '/mod/lift', tB, { target: meA.user.id })).status === 404);
  check('the stranger’s own account is untouched by all this', meB2?.user?.id === meB.user.id);

  // ---- large bodies ----
  await reset();
  const big = JSON.stringify({ credential: 'a'.repeat(300_000) });
  check('a large body without a session is refused unread', (await call('POST', '/auth/google', null, big)).status === 413);
  check('a large body with a made-up session is refused unread', (await call('POST', `/conversations/${conv}/messages`, 'x'.repeat(43), big)).status === 413);
  check('a small sign-in request is still read', (await call('POST', '/auth/google', null, { credential: 'x' })).status !== 413);

  // ---- relay budget: A sends large messages into its own chat until the hour's budget is used ----
  // (run-all.sh sets the budget to 64 MB for the tests; a real server allows 1 GB an hour)
  await reset();
  const chunk = Buffer.alloc(3 * 1024 * 1024 - 1024, 1).toString('base64'); // just under the largest message
  let sentBytes = 0, stopped = 0;
  for (let i = 0; i < 800 && !stopped; i++) {
    if (i % 50 === 49) await reset();
    const r = await call('POST', `/conversations/${conv}/messages`, tA, { payload: chunk, epoch: 1 });
    if (r.status === 429 && r.json?.code === 'relay_limit') stopped = i; else if (r.status === 200) sentBytes += chunk.length * 0.75; else { console.log('unexpected', r.status, r.json); break; }
  }
  check(`flooding a chat stops at the hourly budget (after ${Math.round(sentBytes / 1024 / 1024)} MB)`, stopped > 0 && sentBytes <= 70 * 1024 * 1024);
  check('an ordinary message from someone else still goes through', (await call('POST', `/conversations/${conv}/messages`, C.seen.token, { payload, epoch: 1 })).status === 200);

  // ---- key packages: B cannot empty C's supply ----
  await reset();
  let got = 0;
  for (let i = 0; i < 30; i++) { const r = await call('POST', '/key-packages/claim', tB, { deviceIds: [meC.device.id], suite: 'c' }); if (r.json?.[meC.device.id]) got++; }
  check(`one account gets only a few key packages of the same device per hour (got ${got})`, got > 0 && got <= 10);
  await reset();
  const other = await call('POST', '/key-packages/claim', tA, { deviceIds: [meC.device.id], suite: 'c' });
  check('someone else can still add that device', !!other.json?.[meC.device.id]);
} catch (e) {
  console.log('FAIL', e.message); failed = true;
} finally { await b.close(); await reset().catch(() => {}); }
process.exit(failed ? 1 : 0);
