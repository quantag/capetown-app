// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Three browsers: A calls B (1:1), then A adds C. The call moves to a new MLS group:
// B follows automatically, C gets an incoming call for the group and answers.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
async function user(email) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(email + ': ' + e.message));
  await page.goto(URL);
  await page.fill('input[type=email]', email);
  await page.click('text=Sign in'); await page.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await page.$('.welcome')) await page.click('.welcome button:has-text("Continue")');
  await page.waitForSelector('.sidebar', { timeout: 15000 });
  return page;
}
const sfx = Date.now();
const [ea, eb, ec] = ['a', 'b', 'c'].map((x) => `t${x}${sfx}@x.com`);
const A = await user(ea), B = await user(eb), C = await user(ec);
const names = (p) => p.$$eval('.callscreen .avatars .big span, .callscreen .tile .name', (els) => els.map((e) => e.textContent));
try {
  await A.click('button[title="New chat"]');
  await A.fill('.modal input[name=who]', eb);
  await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead');
  await A.fill('.composer textarea', 'hi');
  await A.keyboard.press('Enter');
  // B's profile is private: accept A's message request first, or A's call won't ring.
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 });
  await B.click('.convlist li:not(.savedrow)');
  await B.click('.request button:has-text("Accept")');
  await A.click('button[title="Voice call"]');
  await A.waitForSelector('.callscreen', { timeout: 20000 });
  await B.waitForSelector('.incoming', { timeout: 15000 });
  await B.click('.incoming button:has-text("Answer")');
  await B.waitForSelector('.callscreen', { timeout: 20000 });
  await A.waitForTimeout(2000);
  await A.screenshot({ path: '/tmp/e2e/add-a-before.png' });
  await A.click('.panel button[title="Add"]');
  await A.fill('.modal input[name=who]', ec);
  await A.click('.modal button:has-text("Add")');
  await C.waitForSelector('.incoming', { timeout: 30000 });
  console.log('C incoming:', await C.textContent('.incoming .who'));
  await C.click('.incoming button:has-text("Answer")');
  await C.waitForSelector('.callscreen', { timeout: 20000 });
  const three = (p) => p.waitForFunction(() => document.querySelectorAll('.callscreen .avatars .big, .callscreen .tile').length >= 2 && document.querySelector('.callscreen .avatars .big span'), null, { timeout: 30000 });
  await Promise.all([three(A), three(B), three(C)]);
  await A.waitForTimeout(3000);
  for (const [n, p] of [['A', A], ['B', B], ['C', C]]) console.log(n, 'title:', await p.textContent('.callscreen .title b'), 'e2ee:', await p.textContent('.callscreen .e2ee'), 'sees:', await names(p));
  await A.screenshot({ path: '/tmp/e2e/add-a-after.png' });
  // Group call: add a fourth person through the header button.
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  for (const [n, p] of [['a', A], ['b', B], ['c', C]]) await p.screenshot({ path: `/tmp/e2e/add-fail-${n}.png` });
}
console.log('errors:', errors.slice(0, 10));
await browser.close();
