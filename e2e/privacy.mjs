// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Message requests: A has a private profile (default). B writes first -> A sees a request; B's call does not ring.
// After A accepts, B's call rings. Then A sets "Who can call me: Nobody" and B's call doesn't ring again.
import { createRequire } from 'node:module';
import { backToChats, menu, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
async function user(email) { const p = await (await b.newContext({ permissions: ['camera', 'microphone'] })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`pa${s}@x.com`), B = await user(`pb${s}@x.com`);
const call = async () => {
  await B.click('button[title="Voice call"]');
  await B.waitForSelector('.callscreen');
  const rang = await A.waitForSelector('.incoming', { timeout: 6000 }).then(() => true, () => false);
  await B.click('.panel button[title="End"]');
  await B.waitForSelector('.callscreen', { state: 'detached' });
  if (rang) await A.click('.incoming button:has-text("Decline")').catch(() => {});
  return rang;
};
try {
  await B.click('button[title="New chat"]');
  await B.fill('.modal input[name=who]', `pa${s}@x.com`);
  await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.chathead');
  await B.fill('.composer textarea', 'hello stranger');
  await B.keyboard.press('Enter');
  await A.waitForSelector('.convlist li:has-text("Message request")', { timeout: 15000 });
  await A.click('.convlist li:has-text("Message request")');
  await A.waitForSelector('.request');
  console.log('request bar:', await A.textContent('.request p'));
  console.log('call rings before accept:', await call());
  await A.click('.request button:has-text("Accept")');
  await A.waitForSelector('.composer textarea');
  console.log('call rings after accept:', await call());
  await settingsPage(A, 'Privacy');
  await A.waitForSelector('select[name=calls]');
  await A.selectOption('select[name=calls]', 'nobody');
  await A.waitForFunction(() => document.querySelector('select[name=calls]')?.value === 'nobody');
  await A.click('.subhead button[aria-label="Back"]');
  await backToChats(A);
  console.log('call rings with Nobody:', await call());
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/priv-a.png' });
  await B.screenshot({ path: '/tmp/e2e/priv-b.png' });
}
console.log('errors', errors);
await b.close();
