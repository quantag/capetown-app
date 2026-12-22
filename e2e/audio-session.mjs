// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Other apps' audio: CapeTown stays "ambient" (mixes with music) until something really plays or records,
// and goes back to it afterwards. Uses a stand-in for Safari's navigator.audioSession.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const c = await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1000, height: 760 } }); await c.addInitScript(() => { const log = []; let type = 'auto'; Object.defineProperty(navigator, 'audioSession', { value: { get type() { return type; }, set type(v) { type = v; log.push(v); } } }); window.__audioLog = log; }); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const type = (p) => p.evaluate(() => navigator.audioSession.type);
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); };
try {
  const A = await mk(`sa${s}@x.com`), B = await mk(`sb${s}@x.com`);
  check('ambient right after opening the app', (await type(A)) === 'ambient');
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `sb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `sb${s}`);
  await say(A, 'hello'); await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await say(B, 'hi'); await A.waitForSelector('.msg:not(.mine)');
  check('still ambient after tapping, typing, sending and receiving', (await type(A)) === 'ambient' && (await type(B)) === 'ambient' && (await A.evaluate(() => window.__audioLog.every((t) => t === 'ambient'))));
  // Recording a voice message takes the audio and gives it back.
  await A.click('button[aria-label="Record a voice message"]'); await A.waitForSelector('.recbar'); await A.waitForTimeout(1200);
  check('recording takes the audio', (await type(A)) === 'play-and-record');
  await A.click('.recbar button[aria-label="Send recording"]'); await B.waitForSelector('.voicenote, .voice', { timeout: 20000 });
  await A.waitForFunction(() => navigator.audioSession.type === 'ambient', null, { timeout: 5000 });
  check('and gives it back after sending', true);
  // A call: ringing and the call itself take the audio, hanging up gives it back.
  await A.click('.chathead button[title="Voice call"]');
  await B.waitForSelector('.incoming'); await B.waitForFunction(() => navigator.audioSession.type === 'playback', null, { timeout: 5000 });
  check('a ringing call takes the audio', true);
  await B.click('.incoming button:has-text("Answer")'); await B.waitForSelector('button[aria-label="End"]');
  await B.waitForFunction(() => navigator.audioSession.type === 'play-and-record', null, { timeout: 10000 });
  check('the call takes microphone and speaker', (await type(A)) === 'play-and-record');
  await B.click('button[aria-label="End"]');
  await B.waitForFunction(() => navigator.audioSession.type === 'ambient', null, { timeout: 10000 });
  await A.waitForFunction(() => navigator.audioSession.type === 'ambient', null, { timeout: 15000 });
  check('after the call both sides are ambient again', true);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); console.log(await Promise.all(b.contexts().map((c) => c.pages()[0].evaluate(() => window.__audioLog.join(','))))); }
console.log('errors', errors);
await b.close();
