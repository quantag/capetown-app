// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Calm offline behaviour: one "Waiting for network" line, messages written offline are kept (also across a
// restart of the app), show a clock, and go out once and in order when the connection returns. A flapping
// connection causes no duplicates, no error pop-ups, no sign-out and no request loop.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  // "Offline" here = the API and its WebSocket are unreachable while the app's own files still load.
  let down = false;
  await ctx.route(/localhost:8080/, (r) => (down ? r.abort('internetdisconnected') : r.continue()));
  await ctx.routeWebSocket(/localhost:8080/, (ws) => { if (down) return ws.close(); const server = ws.connectToServer(); p.__close = () => { try { ws.close(); server.close(); } catch {} }; });
  p.net = async (on) => { down = !on; if (!on) p.__close?.(); else await p.evaluate(() => window.dispatchEvent(new Event('online'))); };
  let api = 0; p.on('request', (r) => { if (r.url().includes(':8080')) api++; }); p.apiCount = () => api;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
}
const s = Date.now();
const A = await user(`oa${s}@x.com`), B = await user(`ob${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const texts = (p) => p.$$eval('.msg .bubble .text', (els) => els.map((e) => e.textContent));
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `oa${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `oa${s}`); await say(B, 'hello');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  await say(A, 'online one'); await B.waitForSelector('.bubble:has-text("online one")', { timeout: 15000 });

  await A.net(false);
  await A.waitForSelector('.netline', { timeout: 10000 });
  check('one quiet "Waiting for network" line', (await A.textContent('.netline')).includes('Waiting for network') && (await A.$('.error')) === null && (await A.$('.toast')) === null);
  await say(A, 'offline one'); await say(A, 'offline two');
  check('offline messages show a clock', (await A.$$('.msg .ticks[title="Waiting for network"]')).length === 2);
  check('field is empty, no error shown', (await A.inputValue('.composer textarea')) === '' && (await A.$('.error')) === null);
  // No request loop while offline.
  const n0 = A.apiCount(); await A.waitForTimeout(6000);
  check(`few requests while offline (${A.apiCount() - n0} in 6 s)`, A.apiCount() - n0 < 12);
  // Close and reopen the app, still offline: signed in, history and queued messages are there.
  await A.reload(); await A.waitForSelector('.sidebar', { timeout: 20000 });
  check('still signed in after an offline start', (await A.$('.devlogin')) === null);
  await A.click('.convlist li.swiperow');
  await A.waitForSelector('.bubble:has-text("offline two")');
  check('queued messages survive a restart', (await A.$$('.msg .ticks[title="Waiting for network"]')).length === 2 && (await texts(A)).includes('online one'));
  await say(A, 'offline three');
  await A.screenshot({ path: '/tmp/e2e/offline.png' });
  // A flapping connection, then back for good.
  for (let i = 0; i < 4; i++) { await A.net(true); await A.waitForTimeout(250); await A.net(false); await A.waitForTimeout(250); }
  await A.net(true);
  await B.waitForSelector('.bubble:has-text("offline three")', { timeout: 30000 });
  await A.waitForFunction(() => document.querySelectorAll('.msg .ticks[title="Waiting for network"]').length === 0, null, { timeout: 15000 });
  await B.waitForTimeout(1500);
  const got = (await texts(B)).filter((t) => t.startsWith('offline'));
  check(`delivered once and in order: ${got.join(', ')}`, got.join() === 'offline one,offline two,offline three');
  check('line gone when back online', (await A.$('.netline')) === null);
  await say(B, 'welcome back'); await A.waitForSelector('.bubble:has-text("welcome back")', { timeout: 15000 });
  check('receiving works again', true);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await A.screenshot({ path: '/tmp/e2e/offline.png' }); }
console.log('errors', errors);
await b.close();
