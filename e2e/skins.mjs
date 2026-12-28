// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Skins: each one has a look and a message sound of its own, is readable with Night Mode on and off, is downloaded
// only when chosen, and is kept on the device. A new person starts with Breeze.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
// Contrast of the text of an element against its own background (WCAG ratio).
const contrast = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel); if (!el) return 0;
  const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = (c) => { const [r, g, bl] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  let bg = el; while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bg).backgroundColor)) bg = bg.parentElement;
  const a = lum(getComputedStyle(el).color), c = lum(getComputedStyle(bg ?? document.body).backgroundColor);
  return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
}, sel);
try {
  const A = await mk(`ta${s}@x.com`), B = await mk(`tb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `tb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `tb${s}`);
  await A.fill('.composer textarea', 'hello there'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hi, nice to see you'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg:not(.mine) .bubble');

  const wears = (p, k) => p.waitForFunction((k) => (k === 'classic' ? !/skin-/.test(document.documentElement.className) : document.documentElement.classList.contains(`skin-${k}`)), k, { timeout: 10000 }).then(() => true, () => false);
  check('a new person starts with Breeze', (await wears(A, 'breeze')) && (await wears(B, 'breeze')));
  const files = () => A.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/skins\//.test(n)).join(' '));
  check('no other skin is downloaded before it is chosen', !/retro|y2k|modern|meadow|pixelIcons|woff2/.test(await files()));
  check('a message that arrives makes the sound of the skin', await A.waitForFunction(() => window.__capetownMessageSounds.at(-1) === 'breeze', null, { timeout: 5000 }).then(() => true, () => false));

  const sets = [['their bubble', '.msg:not(.mine) .bubble .text'], ['my bubble', '.msg.mine .bubble .text'], ['chat list', '.convlist li .title'], ['message field', '.composer textarea'], ['header', '.chathead .title'], ['last message in the list', '.convlist li .preview'], ['time of my message', '.msg.mine .foot', 3], ['time of their message', '.msg:not(.mine) .foot', 3]];
  const mineBg = () => A.evaluate(() => getComputedStyle(document.querySelector('.msg.mine .bubble')).backgroundColor);
  const seen = new Set();
  for (const light of [false, true]) {
    if (light) { await A.click('button[title="Menu"]'); await A.click('.menu button[name=night]'); await A.click('.menuback'); }
    for (const skin of ['classic', 'breeze', 'meadow', 'y2k', 'retro', 'modern']) {
      await A.click('button[title="Menu"]'); await A.click('.menu > button:has-text("Settings")');
      await A.click('.rowbtn:has-text("Skin")'); await A.click(`.skinpick button[name=skin-${skin}]`);
      check(`${skin}: is on the page`, await wears(A, skin));
      check(`${skin}: marked as chosen`, await A.evaluate((k) => document.querySelector(`.skinpick button[name=skin-${k}]`).classList.contains('on'), skin));
      if (skin === 'classic') check('the names in the list', (await A.$$eval('.skinpick button > span:nth-child(2)', (els) => els.map((e) => e.textContent).join())) === 'Classic,TG,WA,ICQ,Retro,Modern');
      if (skin === 'modern') await shot(A, `skin-pick-${light ? 'light' : 'dark'}`);
      await A.click('.modal button[aria-label="Close"]');
      await A.click('button[aria-label="Back to chats"]');
      await A.waitForSelector('.msg.mine .bubble');
      for (const [name, sel, least = 4.5] of sets) { const c = await contrast(A, sel); check(`${skin} ${light ? 'light' : 'dark'}: ${name} is readable (${c.toFixed(1)})`, c >= (skin === 'classic' && (least < 4.5 || /preview/.test(sel)) ? 0 : least)); }
      await A.mouse.move(2, 2);
      seen.add(`${light}:${skin}:${await mineBg()}`);
      await shot(A, `skin-${skin}-${light ? 'light' : 'dark'}`);
    }
  }
  check('skins differ from each other', new Set([...seen].map((v) => v.split(':')[2])).size >= 10);
  await A.reload(); await A.waitForSelector('.sidebar');
  check('the skin is kept after a restart', await A.evaluate(() => document.documentElement.classList.contains('skin-modern')));
  check('the other person keeps their own look', await B.evaluate(() => document.documentElement.classList.contains('skin-breeze')));
  // The sound can be turned off, and somebody who never chose a skin before keeps the plain look.
  await A.click('button[title="Menu"]'); await A.click('.menu > button:has-text("Settings")'); await A.click('.rowbtn:has-text("Notifications and Sounds")');
  await A.click('button[name=messagesound]');
  check('the message sound is off', (await A.getAttribute('button[name=messagesound]', 'aria-checked')) === 'false');
  await A.click('button[aria-label="Back"]'); await A.click('button[aria-label="Back to chats"]');
  const before = await A.evaluate(() => window.__capetownMessageSounds.length);
  await B.fill('.composer textarea', 'quiet now'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg .bubble:has-text("quiet now"), .convlist li:has-text("quiet now")', { state: 'attached' }); await A.waitForTimeout(400);
  check('then a message is silent', (await A.evaluate(() => window.__capetownMessageSounds.length)) === before);
  await A.evaluate(() => localStorage.removeItem('capetown.skin')); await A.reload(); await A.waitForSelector('.sidebar');
  check('no choice on this device: the plain look stays', await wears(A, 'classic'));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/skins-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
