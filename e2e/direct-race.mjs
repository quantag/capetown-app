// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Both users start a 1:1 chat with each other at the same moment: there must be one chat, with both messages.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const errors = [];
async function user(email) {
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => errors.push(email + ': ' + e.message));
  await page.goto(URL);
  await page.fill('input[type=email]', email);
  await page.click('text=Sign in'); await page.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await page.$('.welcome')) await page.click('.welcome button:has-text("Continue")');
  await page.waitForSelector('text=No chats yet', { timeout: 15000 });
  return page;
}
const sfx = Date.now();
const A = await user(`ra${sfx}@x.com`);
const B = await user(`rb${sfx}@x.com`);
const start = async (p, other, text) => {
  await p.click('button[title="New chat"]');
  await p.fill('.modal input[name=who]', other);
  await p.click('.modal button:has-text("Start")');
  await p.waitForSelector('.chathead', { timeout: 20000 });
  await p.fill('.composer textarea', text);
  await p.keyboard.press('Enter');
};
let ok = true;
try {
  await Promise.all([start(A, `rb${sfx}@x.com`, 'from A'), start(B, `ra${sfx}@x.com`, 'from B')]);
  for (const [p, n] of [[A, 'A'], [B, 'B']]) {
    await p.waitForSelector('.messages >> text=from A', { timeout: 20000 });
    await p.waitForSelector('.messages >> text=from B', { timeout: 20000 });
    await p.reload();
    await p.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 });
    await p.waitForTimeout(1500);
    const count = await p.$$eval('.convlist li:not(.savedrow)', (l) => l.length);
    await p.click('.convlist li:not(.savedrow)');
    await p.waitForSelector('.messages >> text=from A', { timeout: 15000 });
    await p.waitForSelector('.messages >> text=from B', { timeout: 15000 });
    console.log(n, 'chats in list:', count);
    if (count !== 1) ok = false;
  }
} catch (e) {
  ok = false;
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/race-a.png' });
  await B.screenshot({ path: '/tmp/e2e/race-b.png' });
}
console.log(ok ? 'PASS' : 'FAIL', 'errors:', errors.slice(0, 5));
await browser.close();
process.exit(ok ? 0 : 1);
