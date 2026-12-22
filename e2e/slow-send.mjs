// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// On a slow line a sent message is in the chat at once, with a clock, and gets its tick when the server has it.
// It used to appear only after the server's answer, and looked lost for those seconds. It arrives exactly once.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
const page = async () => { const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); return p; };
const first = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
try {
  const A = await page(), B = await page();
  await first(A, `ssa${s}@x.com`); await first(B, `ssb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ssb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `ssb${s}`);
  await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter'); await A.waitForSelector('.bubble:has-text("hello")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  // From here every message A posts takes three seconds to reach the server.
  await A.route(`${API}/conversations/*/messages`, async (r) => { if (r.request().method() === 'POST') await new Promise((x) => setTimeout(x, 3000)); await r.continue(); });
  await A.fill('.composer textarea', 'on a slow line'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  const soon = await A.waitForSelector('.msg:has-text("on a slow line") .pendingtick', { timeout: 1500 }).then(() => true, () => false);
  check('the message is in the chat at once, with a clock', soon && (await A.inputValue('.composer textarea')) === '');
  check('the server does not have it yet', !(await B.$('.bubble:has-text("on a slow line")')));
  await A.fill('.composer textarea', 'and a second one'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await A.waitForSelector('.msg:has-text("and a second one")', { timeout: 1500 });
  await B.waitForSelector('.bubble:has-text("and a second one")', { timeout: 20000 });
  await A.waitForFunction(() => !document.querySelector('.pendingtick'), null, { timeout: 15000 });
  const got = await B.$$eval('.bubble', (l) => l.map((x) => x.textContent).filter((t) => /slow line|second one/.test(t)).map((t) => (t.includes('slow line') ? 1 : 2)));
  check('both arrive once and in order, and the clocks are gone', got.join() === '1,2');
  // A message the server refuses leaves the chat again, comes back into the field, and the reason is shown.
  await A.unroute(`${API}/conversations/*/messages`);
  await A.route(`${API}/conversations/*/messages`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'refused for the test' }) }) : r.continue()));
  await A.fill('.composer textarea', 'not allowed'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await A.waitForSelector('.error.inline', { timeout: 8000 }).catch(() => {});
  console.log('  state', JSON.stringify({ bubble: !!(await A.$('.bubble:has-text("not allowed")')), field: await A.inputValue('.composer textarea'), error: await A.textContent('.error.inline').catch(() => null) }));
  check('a refused message is not left in the chat', !(await A.$('.bubble:has-text("not allowed")')) && (await A.inputValue('.composer textarea')) === 'not allowed' && /refused for the test/.test(await A.textContent('.chat')));
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
