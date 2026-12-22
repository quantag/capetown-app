// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Several accounts in one app: add a second account, switch between them, each keeps its own chats, signing
// one out leaves the other alone, and the first account still uses the database that existed before.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } });
const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message)); P.on('dialog', (d) => d.accept());
const O = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); O.on('pageerror', (e) => errors.push(e.message));
const signIn = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const start = async (p, who) => { await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', who); await p.click('.modal button:has-text("Start")'); await p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), who.split('@')[0]); };
const dbs = (p) => p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => n.startsWith('capetown')).sort());
const menu = async (p) => { await p.click('button[title="Menu"]'); await p.waitForSelector('.menu'); };
try {
  await O.goto(URL); await signIn(O, `other${s}@x.com`);
  await P.goto(URL); await signIn(P, `first${s}@x.com`);
  await start(P, `other${s}@x.com`); await say(P, 'from the first account');
  check('first account uses the original database', (await dbs(P)).join() === 'capetown');
  // Add a second account.
  await menu(P); await P.click('.menu button:has-text("Add Account")');
  await P.waitForSelector('.backto');
  check('sign-in screen offers the way back', (await P.textContent('.backto')).includes(`Back to first${s}`));
  await signIn(P, `second${s}@x.com`);
  check('second account starts empty', (await P.$$('.convlist li.swiperow')).length === 0);
  check('it has its own database', (await dbs(P)).join() === 'capetown,capetown-2');
  await start(P, `other${s}@x.com`); await say(P, 'from the second account');
  // A message for the first account arrives while the second is open.
  await O.waitForSelector('.convlist li:has-text("Message request")');
  await menu(P);
  check('switcher lists the first account', (await P.textContent('.menu')).includes(`first${s}`));
  await P.screenshot({ path: '/tmp/e2e/accounts.png' });
  await P.click(`.menu button.acct:has-text("first${s}")`);
  await P.waitForSelector('.convlist li.swiperow', { timeout: 20000 });
  await P.click('.convlist li.swiperow');
  await P.waitForSelector('.bubble:has-text("from the first account")');
  check('first account: its own history, nothing from the second', !(await P.textContent('.messages')).includes('from the second account') && (await P.$$('.convlist li.swiperow')).length === 1);
  await menu(P);
  check('header shows the first account', (await P.textContent('.menuhead')).includes(`first${s}`));
  // Back to the second, then sign it out: the first stays.
  await P.click(`.menu button.acct:has-text("second${s}")`);
  await P.waitForSelector('.convlist li.swiperow', { timeout: 20000 });
  await P.click('.convlist li.swiperow'); await P.waitForSelector('.bubble:has-text("from the second account")');
  check('second account: its own history', !(await P.textContent('.messages')).includes('from the first account'));
  await P.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((u) => u.includes('/src/lib/engine.ts')) ?? '/src/lib/engine.ts'); await m.engine.logout(); }).catch(() => {}); // signing out reloads the page, which can cut this call short
  await P.waitForSelector('.convlist li.swiperow', { timeout: 20000 });
  await menu(P);
  const m = await P.textContent('.menu');
  check('after signing out the second: back in the first, second gone from the list', m.includes(`first${s}`) && !m.includes(`second${s}`));
  await P.keyboard.press('Escape'); await P.mouse.click(700, 400);
  await P.click('.convlist li.swiperow'); await P.waitForSelector('.bubble:has-text("from the first account")');
  await say(P, 'first still works'); await O.click('.convlist li:has-text("Message request") >> nth=0').catch(() => {});
  check('first account still sends', true);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await P.screenshot({ path: '/tmp/e2e/accounts.png' }); }
console.log('errors', errors);
await b.close();
