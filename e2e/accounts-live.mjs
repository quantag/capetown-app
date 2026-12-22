// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Several accounts stay up to date while the app is open: an account that is not the open one still receives
// messages (live unread count) and calls (they ring, name the account, and Answer switches to it).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async () => { const p = await (await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const P = await mk(), O = await mk();
const signIn = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const unreadOf = (p, slot) => p.evaluate((n) => JSON.parse(localStorage.getItem('capetown.accounts') ?? '[]').find((a) => a.slot === n)?.unread ?? -1, slot);
try {
  await O.goto(URL); await signIn(O, `lo${s}@x.com`);
  await P.goto(URL); await signIn(P, `la${s}@x.com`);
  await P.click('button[title="New chat"]'); await P.fill('.modal input[name=who]', `lo${s}@x.com`); await P.click('.modal button:has-text("Start")');
  await P.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `lo${s}`);
  await say(P, 'first hello');
  await O.click('.convlist li:has-text("Message request")'); await O.click('.request button:has-text("Accept")'); await O.waitForSelector('.composer textarea');
  await say(O, 'reply one'); await P.waitForSelector('.bubble:has-text("reply one")');
  // Second account on P; the first one goes to the background.
  await P.click('button[title="Menu"]'); await P.click('.menu button:has-text("Add Account")'); await P.waitForSelector('.backto');
  await signIn(P, `lb${s}@x.com`);
  await P.waitForSelector('iframe.bgaccount[data-slot="0"]', { state: 'attached', timeout: 10000 });
  check('one hidden frame, for the first account', (await P.$$('iframe.bgaccount')).length === 1);
  const before = await unreadOf(P, 0);
  await say(O, 'while you are on the other account');
  await P.waitForFunction(() => (JSON.parse(localStorage.getItem('capetown.accounts') ?? '[]').find((a) => a.slot === 0)?.unread ?? 0) > 0, null, { timeout: 20000 });
  check('unread count of the other account goes up live', (await unreadOf(P, 0)) === before + 1);
  await P.waitForSelector('.menudot', { timeout: 5000 });
  check('dot on the menu button', true);
  await P.click('button[title="Menu"]');
  check('switcher shows the count', /1/.test(await P.textContent(`.menu button:has-text("la${s}")`)));
  await P.screenshot({ path: '/tmp/e2e/accounts-live.png' });
  await P.keyboard.press('Escape'); await P.mouse.click(700, 400);
  // No request loop from the hidden frame.
  let n = 0; const count = (r) => { if (r.url().includes(':8080')) n++; }; P.on('request', count); await P.waitForTimeout(4000); P.off('request', count);
  check(`quiet when nothing happens (${n} requests in 4 s)`, n < 8);
  // A call for the first account rings here and names it.
  await O.click('.chathead button[title="Voice call"]');
  await P.waitForSelector('.incoming', { timeout: 20000 });
  const text = await P.textContent('.incoming .who');
  check('call for the other account rings and names it', text.includes(`lo${s}`) && text.includes(`for la${s}`));
  check('ring tone plays', await P.evaluate(() => globalThis.__capetownTones.at(-1) === 'ring'));
  await P.screenshot({ path: '/tmp/e2e/accounts-live-call.png' });
  await P.click('.incoming button:has-text("Answer")');
  await P.waitForSelector('button[aria-label="End"]', { timeout: 30000 });
  check('Answer switches to that account and joins the call', (await P.evaluate(() => localStorage.getItem('capetown.account'))) === '0' && (await P.textContent('.chathead .title')).includes(`lo${s}`));
  await O.waitForFunction(() => document.querySelectorAll('.tile, .callview video, .calltile').length >= 1, null, { timeout: 20000 }).catch(() => {});
  await P.waitForSelector('iframe.bgaccount[data-slot="1"]', { state: 'attached', timeout: 10000 });
  check('now the second account is the hidden one', (await P.$$('iframe.bgaccount')).length === 1);
  check('message that arrived in the background is in the chat', await P.evaluate(() => [...document.querySelectorAll('.bubble')].some((e) => e.textContent.includes('while you are on the other account'))));
  await P.click('button[aria-label="End"]');
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await P.screenshot({ path: '/tmp/e2e/accounts-live-fail.png' }); }
console.log('errors', errors);
await b.close();
