// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Online status: contacts see "online" / "last seen …"; with "Nobody" the other side sees nothing and I get only
// a rough "last seen recently".
import { createRequire } from 'node:module';
import { backToChats, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function open(ctx) { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${URL}/app`); return p; }
async function user(email) { const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } }); const p = await open(ctx); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return { p, ctx }; }
const s = Date.now();
const a = await user(`na${s}@x.com`), bb = await user(`nb${s}@x.com`);
const A = a.p; let B = bb.p;
const sub = (p) => p.textContent('.chathead .sub');
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `na${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.chathead'); await B.fill('.composer textarea', 'hi'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")');
  console.log('before accept A sees:', await sub(A));
  await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  await A.fill('.composer textarea', 'hello'); await A.keyboard.press('Enter');
  await A.waitForSelector('.chathead .sub .online', { timeout: 40000 });
  await B.waitForSelector('.chathead .sub .online', { timeout: 40000 });
  console.log('both see:', await sub(A), '/', await sub(B));
  await B.close();
  await A.waitForFunction(() => document.querySelector('.chathead .sub')?.textContent?.startsWith('last seen'), null, { timeout: 40000 });
  console.log('after B leaves, A sees:', (await sub(A)).replace(/\d\d:\d\d.*/, 'HH:MM'));
  B = await open(bb.ctx); await B.waitForSelector('.sidebar'); await B.click('.convlist li:not(.savedrow)');
  await B.waitForSelector('.chathead .sub .online', { timeout: 40000 });
  await settingsPage(A, 'Privacy'); await A.selectOption('select[name=lastSeen]', 'nobody');
  await A.waitForFunction(() => document.querySelector('select[name=lastSeen]')?.value === 'nobody');
  await A.click('.subhead button[aria-label="Back"]'); await backToChats(A);
  await B.waitForFunction(() => !document.querySelector('.chathead .sub')?.textContent?.includes('online'), null, { timeout: 45000 });
  console.log('A set Nobody, B sees:', await sub(B));
  await A.waitForFunction(() => document.querySelector('.chathead .sub')?.textContent === 'last seen recently', null, { timeout: 45000 });
  console.log('A now sees only:', await sub(A));
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/pres-a.png' }); await B.screenshot({ path: '/tmp/e2e/pres-b.png' }).catch(() => {});
}
console.log('errors', errors);
await b.close();
