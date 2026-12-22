// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A device that is removed from the account while it is in a call is disconnected from the call by the server
// (its LiveKit token would otherwise stay valid until it expires).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
async function user(email) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(email + ': ' + e.message));
  // The session token, taken from the page's own API requests.
  page.on('request', (r) => { const a = r.headers().authorization; if (a && r.url().startsWith(API)) page.token = a; });
  await page.goto(URL);
  await page.fill('input[type=email]', email);
  await page.click('text=Sign in'); await page.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await page.$('.welcome')) await page.click('.welcome button:has-text("Continue")');
  await page.waitForSelector('.sidebar', { timeout: 15000 });
  return page;
}
const sfx = Date.now();
const A = await user(`ra${sfx}@x.com`);
const B = await user(`rb${sfx}@x.com`);
let ok = false;
try {
  await A.click('button[title="New chat"]');
  await A.fill('.modal input[name=who]', `rb${sfx}@x.com`);
  await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead');
  await A.fill('.composer textarea', 'call me');
  await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 });
  await B.click('.convlist li:not(.savedrow)');
  await B.click('.request button:has-text("Accept")');
  await A.click('button[title="Voice call"]');
  await A.waitForSelector('.callscreen', { timeout: 20000 });
  await B.waitForSelector('.incoming', { timeout: 15000 });
  await B.click('.incoming button:has-text("Answer")');
  await B.waitForSelector('.callscreen', { timeout: 20000 });
  await A.waitForSelector('.callscreen .avatars .big:not(.ringing)', { timeout: 30000 });
  console.log('both in the call');
  // B's device is removed from the account (as "remove device" from another device, or an identity reset, would do).
  const me = await (await fetch(`${API}/me`, { headers: { authorization: B.token } })).json();
  const del = await fetch(`${API}/devices/${me.device.id}`, { method: 'DELETE', headers: { authorization: B.token } });
  console.log('device removed:', del.status);
  await B.waitForSelector('.callscreen', { state: 'detached', timeout: 20000 });
  console.log('B is out of the call');
  await A.waitForFunction(() => !document.querySelector('.callscreen .avatars .big:not(.ringing)'), null, { timeout: 20000 });
  console.log('A no longer sees B in the call');
  ok = true;
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/revoke-a.png' }).catch(() => {}); await B.screenshot({ path: '/tmp/e2e/revoke-b.png' }).catch(() => {});
}
console.log('errors', errors);
await browser.close();
process.exit(ok ? 0 : 1);
