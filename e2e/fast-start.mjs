// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The app opens on its stored chats at once, also on a slow network, and asks the server about the session in the
// background. Until the server has answered nothing leaves the device. A session that is over ends as before:
// signed out and wiped, or the suspension screen, and what was typed meanwhile is never sent.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  // net.me decides what happens to the session question: 'pass', 'slow' (3 s), 'hang', or a function that answers it.
  p.net = { me: 'pass' }; p.calls = []; p.times = []; p.sockets = 0; p.socketAt = 0;
  await ctx.route(/localhost:8080/, async (r) => {
    const path = new globalThis.URL(r.request().url()).pathname;
    p.calls.push(`${r.request().method()} ${path}`); p.times.push(Date.now());
    if (path !== '/me' || r.request().method() !== 'GET' || p.net.me === 'pass') return r.continue();
    if (p.net.me === 'hang') return; // never answered
    await new Promise((x) => setTimeout(x, 3000));
    if (p.net.me === 'slow') return r.continue();
    const real = await r.fetch();
    return p.net.me(r, real, await real.json());
  });
  await ctx.routeWebSocket(/localhost:8080/, (ws) => { p.sockets++; p.socketAt = Date.now(); ws.connectToServer(); });
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
}
const s = Date.now();
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const B = await user(`fb${s}@x.com`);
/** A new account with one accepted chat with B. */
async function pair(tag) {
  const mail = `f${tag}${s}@x.com`;
  const A = await user(mail);
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', mail); await B.click('.modal button:has-text("Start")');
  await B.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `f${tag}${s}`); await say(B, `hello ${tag}`);
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  await say(A, `first ${tag}`); await B.waitForSelector(`.bubble:has-text("first ${tag}")`, { timeout: 15000 });
  await A.waitForTimeout(800);
  return A;
}
/** Counts from the moment the new page is there: a read receipt of the page that is going away is not its request. */
const countAnew = (A) => A.once('framenavigated', () => { A.calls.length = 0; A.times.length = 0; A.sockets = 0; });
/** Restart with the given answer to the session question, open the chat and type before the answer is there. */
async function restart(A, how, text) {
  A.net.me = how; countAnew(A);
  const t0 = Date.now();
  await A.reload(); await A.waitForSelector('.convlist li.swiperow', { timeout: 20000 });
  const took = Date.now() - t0;
  await A.click('.convlist li.swiperow'); await A.waitForSelector('.composer textarea');
  await say(A, text);
  return took;
}
const others = (A) => A.calls.filter((c) => c !== 'GET /me' && c !== 'GET /config');
const bHas = async (t) => (await B.$$(`.bubble:has-text("${t}")`)).length;
const signedOut = (p) => p.waitForSelector('input[type=email]', { timeout: 15000 });
let A;
try {
  // 1. Slow answer: chats at once, nothing sent meanwhile, everything goes out after the answer.
  A = await pair('a');
  const took = await restart(A, 'slow', 'typed early');
  check(`chat list shows before the server answers (${took} ms)`, took < 2500);
  check('nothing but the session question left the device', others(A).length === 0 && A.sockets === 0);
  check('the early message waits with a clock', (await A.$$('.msg .ticks.pendingtick')).length === 1);
  await B.waitForSelector('.bubble:has-text("typed early")', { timeout: 20000 });
  await A.waitForFunction(() => !document.querySelector('.msg .ticks.pendingtick'), null, { timeout: 15000 });
  check('sent once the session is confirmed', (await bHas('typed early')) === 1 && A.sockets === 1);
  await say(B, 'reply a'); await A.waitForSelector('.bubble:has-text("reply a")', { timeout: 15000 });
  check('receiving works after a fast start', true);

  // 2. No answer at all: after the time limit the app goes on, as with no network; the message still goes out.
  A.net.me = 'hang'; countAnew(A);
  const t0 = Date.now();
  await A.reload(); await A.waitForSelector('.convlist li.swiperow', { timeout: 20000 });
  await A.click('.convlist li.swiperow'); await say(A, 'after the limit');
  await B.waitForSelector('.bubble:has-text("after the limit")', { timeout: 30000 });
  // The limit is 10 s from the start of the app, which is later than the start of the reload.
  const firstOther = Math.min(A.socketAt, ...A.times.filter((_, i) => A.calls[i] !== 'GET /me' && A.calls[i] !== 'GET /config'));
  check(`held while the question is open, then goes on (first other request after ${firstOther - t0} ms)`, firstOther - t0 >= 10000);
  A.net.me = 'pass';

  // 3. The session is over (signed out elsewhere): signed out and wiped, the early message is never sent.
  const C = await pair('c');
  await restart(C, (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' }), 'never c');
  await signedOut(C);
  check('ended session: signed out, nothing sent', (await C.$('.sidebar')) === null && others(C).length === 0 && C.sockets === 0);
  C.net.me = 'pass';
  await C.reload(); await signedOut(C);
  check('ended session: still signed out after a restart (device wiped)', (await C.$('.sidebar')) === null);

  // 4. The server no longer knows this device: same end.
  const D = await pair('d');
  await restart(D, (r, real, me) => r.fulfill({ response: real, json: { ...me, device: { ...me.device, id: '00000000-0000-4000-8000-000000000000' } } }), 'never d');
  await signedOut(D);
  check('unknown device: signed out, nothing sent', (await D.$('.sidebar')) === null && others(D).length === 0 && D.sockets === 0);

  // 5. Suspended: the suspension screen, nothing sent, and the early message is not kept for later.
  const E = await pair('e');
  await restart(E, (r, real, me) => r.fulfill({ response: real, json: { ...me, suspended: { until: null, reason: 'other' } } }), 'never e');
  await E.waitForSelector('.card.suspended', { timeout: 20000 });
  check('suspended: screen shown, nothing sent', (await E.$('.sidebar')) === null && others(E).length === 0 && E.sockets === 0);
  E.net.me = 'pass';
  await E.reload(); await E.waitForSelector('.convlist li.swiperow', { timeout: 20000 });
  await E.click('.convlist li.swiperow'); await E.waitForSelector('.bubble:has-text("first e")');
  await E.waitForTimeout(3000);
  check('suspended: the early message is gone here and was never delivered', (await E.$$('.bubble:has-text("never e")')).length === 0 && (await bHas('never e')) === 0);
  check('nothing typed on an ended session reached the other side', (await bHas('never c')) + (await bHas('never d')) === 0);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await (A ?? B).screenshot({ path: '/tmp/e2e/fast-start.png' }); }
console.log('errors', errors);
await b.close();
