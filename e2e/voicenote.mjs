// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Voice messages and round video messages: record with the fake devices, send, and play on the other side.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, permissions: ['camera', 'microphone'] })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`va${s}@x.com`), B = await user(`vb${s}@x.com`);
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `va${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.chathead'); await B.fill('.composer textarea', 'hi'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  // Voice.
  await A.click('.composer .recbtn');
  await A.waitForSelector('.recbar');
  await A.waitForTimeout(2200);
  console.log('timer while recording:', await A.textContent('.rectime'));
  await A.click('.recbar .send');
  await B.waitForSelector('.voicenote', { timeout: 20000 });
  console.log('B voice bubble:', (await B.textContent('.voicemeta')).trim(), '| bars:', await B.$$eval('.wave i', (e) => e.length), '| preview:', await B.textContent('.convlist li .preview'));
  await B.click('.voicenote .playbtn');
  await B.waitForFunction(() => /0:0[1-9] \//.test(document.querySelector('.voicemeta')?.textContent ?? ''), null, { timeout: 15000 });
  console.log('B plays it: true');
  // Cancel leaves nothing.
  await A.click('.composer .recbtn'); await A.waitForSelector('.recbar'); await A.waitForTimeout(1000); await A.click('.recbar .cancel');
  // Round video.
  await A.click('.composer .recswitch');
  await A.click('.composer .recbtn');
  await A.waitForSelector('.roundpreview video');
  await A.waitForTimeout(2500);
  await A.click('.recbar .send');
  await B.waitForSelector('.roundnote video', { timeout: 20000 });
  await B.waitForFunction(() => { const v = document.querySelector('.roundnote video'); return v && v.videoWidth > 0 && v.currentTime > 0.2; }, null, { timeout: 15000 });
  console.log('B round video plays muted:', await B.$eval('.roundnote video', (v) => v.muted), '| size:', await B.$eval('.roundnote video', (v) => `${v.videoWidth}x${v.videoHeight}`));
  await B.click('.roundnote');
  console.log('after tap, sound on:', await B.$eval('.roundnote video', (v) => !v.muted), '| messages on A:', await A.$$eval('.msg.mine', (e) => e.length));
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/voice-round-desktop.png' });
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/vn-a.png' }); await B.screenshot({ path: '/tmp/e2e/vn-b.png' });
}
console.log('errors', errors);
await b.close();
