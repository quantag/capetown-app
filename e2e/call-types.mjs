// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Call types: the caller picks Urgent, Normal or Quiet; the receiver's device decides what it accepts.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
async function user(email) { const p = await (await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1000, height: 700 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`ta${s}@x.com`), B = await user(`tb${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const lastTone = (p) => p.evaluate(() => globalThis.__capetownTones.at(-1));
async function callAs(mode) {
  await A.click('.chathead button[aria-label="Voice call"]', { button: 'right' });
  await A.waitForSelector('.callmenu');
  await A.click(`.callmenu button:has-text("${mode}")`);
  await B.waitForSelector('.incoming', { timeout: 15000 });
  await B.waitForTimeout(400);
  const r = { text: await B.textContent('.incoming .who'), cls: await B.getAttribute('.incoming', 'class'), tone: await lastTone(B) };
  await B.click('.incoming button:has-text("Decline")');
  await A.click('button[aria-label="End"]'); await A.waitForSelector('button[aria-label="End"]', { state: 'detached', timeout: 10000 });
  await B.waitForTimeout(300);
  return r;
}
try {
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `tb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `tb${s}`);
  await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hi'); await B.waitForTimeout(100); await B.keyboard.press('Enter'); await A.waitForSelector('.msg:not(.mine)');
  await A.click('.chathead button[aria-label="Voice call"]', { button: 'right' }); await A.waitForSelector('.callmenu');
  await A.screenshot({ path: '/tmp/e2e/call-types.png' });
  await A.mouse.click(300, 400);
  const q = await callAs('Quiet');
  check('quiet call: label and one soft chime', /quiet voice call/.test(q.text) && q.cls.includes('quiet') && q.tone === 'ring-quiet');
  const n = await callAs('Normal');
  check('normal call: usual ring', /incoming voice call/.test(n.text) && n.tone === 'ring');
  let u = await callAs('Urgent');
  check('urgent call from a contact: marked Urgent, urgent ring', /Urgent voice call/.test(u.text) && u.cls.includes('urgent') && u.tone === 'ring-urgent');
  await callAs('Urgent'); await callAs('Urgent');
  u = await callAs('Urgent');
  check('fourth urgent call within the hour rings as normal', /incoming voice call/.test(u.text) && u.tone === 'ring');
  // Receiver turns urgent calls off.
  await B.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.endsWith('.urgent')) localStorage.removeItem(k); });
  await B.click('button[title="Menu"]'); await B.click('.menu button:has-text("Settings")'); await B.click('text=Privacy and Security');
  await B.uncheck('input[name=urgent]'); await B.keyboard.press('Escape');
  await B.reload(); await B.waitForSelector('.sidebar'); await B.click(`.convlist li:has-text("ta${s}")`); await B.waitForSelector('.composer textarea');
  u = await callAs('Urgent');
  check('urgent switched off by the receiver: rings as normal', /incoming voice call/.test(u.text) && u.tone === 'ring');
  check('chat shows the type', await A.evaluate(() => [...document.querySelectorAll('.system')].some((e) => /started an urgent voice call/.test(e.textContent)) && [...document.querySelectorAll('.system')].some((e) => /started a quiet voice call/.test(e.textContent))));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await A.screenshot({ path: '/tmp/e2e/call-types-a.png' }); await B.screenshot({ path: '/tmp/e2e/call-types-b.png' }); }
console.log('errors', errors);
await b.close();
