// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A video in a chat shows a still with a play button and plays full screen inside the page, never in the browser's
// own controls: on an iPhone they lead to the phone's player, which left the whole app pushed down. Also: an offset
// the phone forgot to take back must not move the app.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
const page = async () => { const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); return p; };
const first = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
try {
  const B = await page(); await first(B, `cvb${s}@x.com`);
  const A = await page(); await first(A, `cva${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `cvb${s}@x.com`); await A.click('.modal button:has-text("Start")'); await A.waitForSelector('.composer textarea');
  const attach = () => A.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'); let n = 0;
    const t = setInterval(() => { g.fillStyle = `hsl(${n++ * 9} 70% 45%)`; g.fillRect(0, 0, 320, 180); }, 40);
    const r = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }), parts = []; r.ondataavailable = (e) => parts.push(e.data);
    r.start(); await new Promise((ok) => setTimeout(ok, 2500)); const done = new Promise((ok) => { r.onstop = ok; }); r.stop(); await done; clearInterval(t);
    const dt = new DataTransfer(); dt.items.add(new File(parts, 'clip.webm', { type: 'video/webm' }));
    document.querySelector('.composer textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const send = async () => { await A.click('.sendfiles button:has-text("Send")'); await A.waitForSelector('.sendfiles', { state: 'detached', timeout: 60000 }); };
  await attach(); await send();
  await A.waitForSelector('.bubble .videoopen', { timeout: 30000 });
  check('in the chat: a play button, no browser controls', !(await A.$('.bubble video[controls]')) && /KB|MB/.test(await A.textContent('.videoinfo')));
  if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/video-chat.png` });
  const open = async () => { await A.tap('.videoopen'); await A.waitForSelector('.vplayer video'); };
  const state = () => A.evaluate(() => { const v = document.querySelector('.vplayer video'); return { t: v.currentTime, paused: v.paused, w: document.querySelector('.photoview').offsetWidth, h: document.querySelector('.photoview').offsetHeight, native: v.controls || !v.playsInline }; });
  await open();
  await A.waitForFunction(() => document.querySelector('.vplayer video').currentTime > 0.3, null, { timeout: 10000 });
  if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/video-open.png` });
  let v = await state();
  check('a press plays it over the whole screen, inside the page', v.w === 390 && v.h === 844 && !v.native);
  await A.waitForFunction(() => document.querySelector('.vplayer video').ended, null, { timeout: 15000 });
  await A.tap('button[name=playvideo]');
  await A.waitForFunction(() => { const x = document.querySelector('.vplayer video'); return !x.paused && x.currentTime > 0.1 && x.currentTime < 2; }, null, { timeout: 5000 });
  check('plays again from the start', true);
  await A.tap('button[name=pausevideo]'); v = await state(); check('pause', v.paused);
  await A.evaluate(() => { const i = document.querySelector('input[name=seekvideo]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '1.5'); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await A.waitForTimeout(300); v = await state(); check('the bar moves in the video', Math.abs(v.t - 1.5) < 0.2);
  const [file] = await Promise.all([A.waitForEvent('download'), A.click('button[name=savevideo]')]);
  check('saved under its name', file.suggestedFilename() === 'clip.webm');
  await A.tap('button[name=closevideo]'); await A.waitForSelector('.photoview', { state: 'detached' });
  await open(); await A.keyboard.press('Escape'); await A.waitForSelector('.photoview', { state: 'detached', timeout: 5000 }); check('Escape closes it', true);

  // View once: the same player, and no way to save.
  await attach(); await A.check('.sendfiles .oncetoggle input'); await send();
  await B.tap('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")');
  await B.tap('button.once.open'); await B.waitForFunction(() => document.querySelector('.onceview .vplayer video')?.currentTime > 0.2, null, { timeout: 20000 });
  check('view once: plays in the page, no save button', !(await B.$('.onceview video[controls], .onceview button[name=savevideo]')) && await B.evaluate(() => { const r = document.querySelector('.onceview .vplayer').getBoundingClientRect(); return r.height > 400 && r.bottom < innerHeight; }));

  // The phone reports an old offset although the whole page is visible.
  const top = () => A.evaluate(() => Math.round(document.querySelector('#root').getBoundingClientRect().top));
  const report = (offset, height) => A.evaluate(([offset, height]) => { const w = window.visualViewport; Object.defineProperty(w, 'offsetTop', { configurable: true, get: () => offset }); Object.defineProperty(w, 'height', { configurable: true, get: () => height }); w.dispatchEvent(new Event('resize')); }, [offset, height]);
  await report(68, 844); check('an old offset does not push the app down', await top() === 0);
  await report(300, 500); check('with the keyboard open the app still follows the visible part', await top() === 300);
  await report(68, 844); check('and is back at the top afterwards', await top() === 0);
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
