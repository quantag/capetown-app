// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Notifications of an app that is open but not looked at. Messages that waited while the app was closed raise none
// when it starts, they only count as unread; a message that arrives later raises one; what piled up during a lost
// connection comes as one with the number in it. Needs no LiveKit.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const page = async () => {
  const c = await b.newContext({ viewport: { width: 1000, height: 760 } });
  // The window counts as hidden when the test says so, and its notifications are written down instead of shown.
  await c.addInitScript(() => {
    if (location.origin === 'null') return; // about:blank
    window.__told = [];
    window.__hidden = sessionStorage.getItem('hidden') === '1';
    class N { static permission = 'granted'; static requestPermission = async () => 'granted'; constructor(t, o) { window.__told.push(o.body); } close() {} }
    window.Notification = N;
    Object.defineProperty(document, 'visibilityState', { get: () => (window.__hidden ? 'hidden' : 'visible') });
  });
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${URL}/app`); return p;
};
const user = async (email) => { const p = await page(); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.messages :text("${t}")`); };
const told = (p) => p.evaluate(() => window.__told.splice(0));
const unread = (p) => p.evaluate(() => Number(/^\((\d+)\)/.exec(document.title)?.[1] ?? 0));
const waitUnread = (p, n) => p.waitForFunction((k) => document.title.startsWith(`(${k}) `), n, { timeout: 20000 });
try {
  const A = await user(`na${s}@x.com`), B = await user(`nb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `nb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `nb${s}`);
  await say(A, 'hello there');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // B's app is closed while four messages come, then starts without being looked at.
  await B.evaluate(() => sessionStorage.setItem('hidden', '1'));
  await B.goto('about:blank'); await B.waitForTimeout(800);
  for (const t of ['one', 'two', 'three', 'four']) await say(A, t);
  await A.waitForTimeout(500);
  await B.goto(`${URL}/app`);
  await waitUnread(B, 4);
  await B.waitForTimeout(1000);
  check('starting raises no notification', (await told(B)).length === 0);
  check('they count as unread', (await unread(B)) === 4);

  // Running and not looked at: each new message is told, once.
  await say(A, 'five'); await waitUnread(B, 5);
  await B.waitForTimeout(500);
  const live = await told(B);
  check(`a new message is told: ${JSON.stringify(live)}`, live.length === 1 && /^New message from na/.test(live[0]));

  // The connection is lost for a while: one notification for all that came meanwhile.
  await B.context().setOffline(true);
  await B.evaluate(() => window.capetown.ws?.close());
  await B.waitForTimeout(500);
  for (const t of ['six', 'seven', 'eight']) await say(A, t);
  await B.context().setOffline(false);
  await waitUnread(B, 8);
  await B.waitForTimeout(500);
  const after = await told(B);
  check(`one for the whole gap: ${JSON.stringify(after)}`, after.length === 1 && after[0] === '3 new messages');
  check('no page errors', errors.length === 0);
  console.log(ok ? 'PASS notify' : 'FAIL notify', errors);
} catch (e) {
  console.log('FAIL', e.message, errors);
  ok = false;
} finally {
  await b.close();
  if (!ok) process.exitCode = 1;
}
