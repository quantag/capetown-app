// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Two browsers, an E2EE video call through LiveKit with the key from the MLS exporter.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
async function user(email) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(email + ': ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('      http', r.status(), r.request().method(), r.url().split('?')[0]); });
  page.on('console', (m) => { if (m.location().url.includes('accounts.google.com') || m.text().includes('GSI_LOGGER')) return; if (m.type() === 'error') errors.push(email + ' console: ' + m.text()); });
  await page.addInitScript(() => localStorage.setItem('capetown.sas', '1')); // the code is off for users until its review is done
  await page.goto(URL);
  await page.fill('input[type=email]', email);
  await page.click('text=Sign in'); await page.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await page.$('.welcome')) await page.click('.welcome button:has-text("Continue")');
  await page.waitForSelector('.sidebar', { timeout: 15000 });
  return page;
}
const sfx = Date.now();
const A = await user(`ca${sfx}@x.com`);
const B = await user(`cb${sfx}@x.com`);
try {
  await A.click('button[title="New chat"]');
  await A.fill('.modal input[name=who]', `cb${sfx}@x.com`);
  await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead');
  await A.fill('.composer textarea', 'call me');
  await A.keyboard.press('Enter');
  // B's profile is private: accept A's message request first, or A's call won't ring.
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 });
  await B.click('.convlist li:not(.savedrow)');
  await B.click('.request button:has-text("Accept")');
  await A.click('button[title="Video call"]');
  await A.waitForSelector('.callscreen', { timeout: 20000 });
  await B.waitForSelector('.incoming', { timeout: 15000 });
  console.log('incoming call shown:', await B.textContent('.incoming .who'));
  await B.click('.incoming button:has-text("Answer")');
  await B.waitForSelector('.callscreen', { timeout: 20000 });
  const remoteVideoOk = async (p) => p.waitForFunction(() => [...document.querySelectorAll('.tile video')].filter((v) => v.videoWidth > 0).length >= 2, null, { timeout: 30000 });
  await remoteVideoOk(A);
  await remoteVideoOk(B);
  console.log('remote video decoded on both sides');
  await A.waitForSelector('.sas.ok b', { timeout: 20000 }); await B.waitForSelector('.sas.ok b', { timeout: 20000 });
  const [ca, cb] = [await A.textContent('.sas.ok b'), await B.textContent('.sas.ok b')];
  console.log('verification code:', ca, '| same on both sides:', ca === cb && /^([A-HJKMNP-Z2-9] ){3}[A-HJKMNP-Z2-9]$/.test(ca));
  await A.click('.sas'); console.log('help:', (await A.textContent('.sashelp')).slice(0, 40));
  await A.screenshot({ path: '/tmp/e2e/call-sas.png' }); await A.click('.sashelp');
  console.log('A header:', await A.textContent('.callscreen header'));
  console.log('B tiles:', await B.$$eval('.tile .name', (els) => els.map((e) => e.textContent)));
  await A.click('button[title="More"]');
  await A.waitForSelector('.sheet select');
  const mic = A.locator('.sheet select').first();
  const values = await mic.locator('option').evaluateAll((o) => o.map((x) => x.value));
  await mic.selectOption(values[values.length - 1]);
  await A.waitForTimeout(1000);
  console.log('mic switched, error shown:', await A.$('.sheet .error') !== null);
  await A.click('button[title="More"]');
  await A.click('button[title="Video"]');
  await A.waitForSelector('.avatars', { timeout: 10000 }).catch(() => {});
  console.log('saved prefs:', await A.evaluate(() => localStorage.getItem('capetown.media')));
  await A.screenshot({ path: '/tmp/e2e/call-a.png' });
  // B hangs up: A's call screen closes by itself.
  await B.click('.panel button[title="End"]');
  const closed = await A.waitForSelector('.callscreen', { state: 'detached', timeout: 8000 }).then(() => true, () => false);
  console.log('A call closed after B hung up:', closed);
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/call-fail-a.png' });
  await B.screenshot({ path: '/tmp/e2e/call-fail-b.png' });
}
console.log('errors:', errors.slice(0, 10));
await browser.close();
