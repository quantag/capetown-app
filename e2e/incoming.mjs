// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The window of an incoming call: fills a phone, stands in the middle on a computer, lies over what is open, its
// buttons work, a call that started with the app in the background rings again, a quiet call is only a strip.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
const user = async (tag) => {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 700 }, permissions: ['camera', 'microphone'] })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', `${tag}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar'); return p;
};
// What a finger or the mouse really hits in the middle of both buttons.
const reachable = (p) => p.evaluate(() => { const l = [...document.querySelectorAll('.incoming button')]; return l.length === 2 && l.every((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && x.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }); });
const gone = (p, sel) => p.waitForSelector(sel, { state: 'detached', timeout: 15000 }).then(() => true, () => false);
const hangUp = async (p) => { await p.click('.panel button[title="End"]'); await gone(p, '.callscreen'); };
try {
  const A = await user('ina'), B = await user('inb');
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `inb${s}@x.com`); await A.click('.modal button:has-text("Start")'); await A.waitForSelector('.composer textarea');
  await A.fill('.composer textarea', 'hi'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // Something is open that lies over everything else.
  await B.evaluate(() => { const d = document.createElement('div'); d.className = 'backdrop photoview'; d.id = 'over'; document.querySelector('.layout').append(d); });
  await A.click('button[title="Video call"]');
  await B.waitForSelector('.incoming.full', { timeout: 15000 }); await B.waitForTimeout(500);
  check('the window names the caller and the kind of call', new RegExp(`ina${s}.*incoming video call`).test(await B.textContent('.incoming .who')));
  for (const [label, width, height] of [['computer', 1000, 700], ['iPhone', 393, 852], ['small phone', 320, 568], ['Android', 412, 915], ['phone on its side', 844, 390]]) {
    await B.setViewportSize({ width, height }); await B.waitForTimeout(150);
    check(`${label}: Decline and Answer can be pressed`, await reachable(B));
    const card = await B.locator('.ringcard').boundingBox();
    if (label === 'computer') check('computer: a window in the middle', card.width < 420 && Math.abs(card.x + card.width / 2 - width / 2) < 2 && Math.abs(card.y + card.height / 2 - height / 2) < 2);
    else check(`${label}: fills the screen`, card.x === 0 && card.y === 0 && card.width === width && card.height === height);
    await B.screenshot({ path: `/tmp/e2e/incoming-${width}.png` });
  }
  await B.setViewportSize({ width: 1000, height: 700 }); await B.evaluate(() => document.getElementById('over').remove());
  await B.click('.incoming button:has-text("Decline")');
  check('Decline closes the window', await gone(B, '.incoming'));
  await hangUp(A); await gone(B, '.callbar');

  // The app was put away, the ring ran out there, and the app is opened within two minutes.
  await A.click('button[title="Voice call"]'); await B.waitForSelector('.incoming.full', { timeout: 15000 });
  await B.evaluate(() => { for (const c of globalThis.capetown.conversations.values()) if (c.activeCall) c.activeCall.at -= 60_000; });
  check('the ring ends by itself', await gone(B, '.incoming'));
  await B.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  check('back in the app the call rings again', await B.waitForSelector('.incoming.full', { timeout: 5000 }).then(() => true, () => false));
  await B.click('.incoming button:has-text("Answer")');
  check('Answer opens the call', await B.waitForSelector('.callscreen', { timeout: 20000 }).then(() => true, () => false));
  await hangUp(B); await gone(A, '.callscreen');
  check('nothing rings after the call', !(await B.$('.incoming')) && await gone(B, '.callbar'));

  // An old call does not start ringing.
  await A.click('button[title="Voice call"]'); await B.waitForSelector('.incoming.full', { timeout: 15000 });
  await B.evaluate(() => { for (const c of globalThis.capetown.conversations.values()) if (c.activeCall) c.activeCall.at -= 130_000; });
  await gone(B, '.incoming'); await B.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await B.waitForTimeout(500);
  check('a call older than two minutes stays quiet', !(await B.$('.incoming')) && !!(await B.$('.callbar')));
  await hangUp(A); await gone(B, '.callbar');

  await A.click('button[title="Voice call"]', { button: 'right' }); await A.click('.callmenu button:has-text("Quiet")');
  await B.waitForSelector('.incoming.quiet', { timeout: 15000 });
  check('a quiet call is only a strip', !(await B.$('.incoming.full')) && (await B.locator('.incoming').boundingBox()).height < 110 && await reachable(B));
} catch (e) { failed = true; console.log('FAIL', e.message.split('\n')[0]); }
if (errors.length) { failed = true; console.log('FAIL page errors', errors.slice(0, 5)); }
await b.close();
process.exit(failed ? 1 : 0);
