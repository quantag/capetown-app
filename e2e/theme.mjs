// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Night Mode switch (light theme), the menu layout, and chat backgrounds: for all chats, for one chat, own photo.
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

  // Menu layout
  await A.click('button[title="Menu"]');
  const items = await A.$$eval('.menu > button:not(.acct)', (els) => els.map((e) => e.textContent.trim()));
  check('menu rows in the agreed order', items.join('|') === 'My Profile|New Group|New Channel|Public Channels|Contacts|Calls|Apps|Settings|Install app|Night Mode');
  check('dark by default', await A.evaluate(() => !document.documentElement.classList.contains('light')) && (await A.getAttribute('.menu button[name=night]', 'aria-checked')) === 'true');
  await shot(A, 'menu-dark');
  await A.click('.menu button[name=night]');
  check('Night Mode off gives the light theme', await A.evaluate(() => document.documentElement.classList.contains('light') && getComputedStyle(document.documentElement).colorScheme === 'light'));
  check('menu stays open and shows the switch off', (await A.getAttribute('.menu button[name=night]', 'aria-checked')) === 'false');
  check('title bar colour follows', (await A.getAttribute('meta[name="theme-color"]', 'content')) === '#ffffff');
  await shot(A, 'menu-light');
  await A.click('.menuback');
  for (const [name, sel] of [['their bubble', '.msg:not(.mine) .bubble .text'], ['my bubble', '.msg.mine .bubble .text'], ['chat list', '.convlist li .title'], ['message field', '.composer textarea'], ['header', '.chathead .title']])
    { const c = await contrast(A, sel); check(`light: ${name} is readable (${c.toFixed(1)})`, c >= 4.5); }
  await shot(A, 'light-chat');
  await A.reload(); await A.waitForSelector('.sidebar');
  check('choice survives a reload', await A.evaluate(() => document.documentElement.classList.contains('light')));
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("My Profile")'); await A.waitForSelector('input[name=about]');
  check('My Profile opens the profile page', true);
  await shot(A, 'light-profile');

  // The background belongs to a chat: chosen from the chat's menu, the profile or the group's page
  check('Settings has no app-wide background', !(await A.$('.settings .rowbtn:has-text("Chat Background")')));
  await A.click('button[aria-label="Back"]'); await A.click('button[aria-label="Back to chats"]');
  await A.click(`.convlist li:has-text("tb${s}")`); await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `tb${s}`);
  await A.click('.chathead .title'); await A.click('button[name=chatbg]'); await A.waitForSelector('.bgmodal');
  check('the profile opens the chat background', true);
  await A.click('.bgpicker button[name=bg-ocean]'); await A.waitForSelector('.bgpreview .chatbglayer');
  await shot(A, 'background-settings');
  await A.click('.bgmodal button[aria-label="Close"]'); await A.waitForSelector('.msgwrap .chatbglayer');
  const lightBg = await A.evaluate(() => getComputedStyle(document.querySelector('.msgwrap .chatbglayer')).backgroundImage);
  check('the chat shows the chosen background', /gradient/.test(lightBg));
  await shot(A, 'background-light');
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=night]'); await A.click('.menuback');
  const darkBg = await A.evaluate(() => getComputedStyle(document.querySelector('.msgwrap .chatbglayer')).backgroundImage);
  check('the same background has a dark version', /gradient/.test(darkBg) && darkBg !== lightBg);
  await shot(A, 'background-dark');
  await A.click('.convlist li:has-text("Saved Messages")');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Saved Messages'));
  check('another chat keeps the standard background', !(await A.$('.msgwrap .chatbglayer')));

  // One chat with its own photo
  await A.click(`.convlist li:has-text("tb${s}")`, { button: 'right' }); await A.click('.rowmenu button:has-text("Background")');
  await A.setInputFiles('.bgmodal input[type=file]', '/tmp/e2e/story.jpg');
  await A.waitForSelector('.bgpreview .chatbglayer .photo');
  await A.fill('.bgmodal input[name=dim]', '50'); await A.fill('.bgmodal input[name=blur]', '6');
  await A.click('.bgmodal button[name=bg-save]'); await A.waitForSelector('.bgmodal button[name=bg-save]', { state: 'detached' });
  await shot(A, 'background-photo');
  await A.click('.bgmodal button[aria-label="Close"]');
  await A.click(`.convlist li:has-text("tb${s}")`); await A.waitForSelector('.msgwrap .chatbglayer .photo');
  await A.waitForSelector('.msg:not(.mine) .bubble .text'); await A.waitForSelector('.msg.mine .bubble .text');
  check('this chat shows the photo, dimmed', await A.evaluate(() => { const l = document.querySelector('.msgwrap .chatbglayer'); return !!l?.querySelector('.photo') && getComputedStyle(l.querySelector('.dim')).opacity === '0.5'; }));
  for (const [name, sel] of [['their bubble', '.msg:not(.mine) .bubble .text'], ['my bubble', '.msg.mine .bubble .text']])
    { const c = await contrast(A, sel); check(`on a photo: ${name} is readable (${c.toFixed(1)})`, c >= 4.5); }
  await A.reload(); await A.waitForSelector('.sidebar'); await A.click(`.convlist li:has-text("tb${s}")`);
  await A.waitForSelector('.msgwrap .chatbglayer .photo');
  check('the photo is still there after a reload', true);
  check('the photo is kept only in the encrypted store', await A.evaluate(async () => {
    const dbs = await indexedDB.databases(); let plain = false;
    for (const d of dbs) { const db = await new Promise((r) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); });
      for (const st of db.objectStoreNames) { const all = await new Promise((r) => { const q = db.transaction(st).objectStore(st).getAll(); q.onsuccess = () => r(q.result); });
        if (JSON.stringify(all, (k, v) => (v instanceof Uint8Array || v instanceof ArrayBuffer ? undefined : v))?.includes('data:image/jpeg')) plain = true; } db.close(); }
    return !plain && !Object.values(localStorage).some((v) => v.includes('data:image'));
  }));
  // Back to the background of all chats
  await A.click(`.convlist li:has-text("tb${s}")`, { button: 'right' }); await A.click('.rowmenu button:has-text("Background")');
  await A.click('.bgmodal button[name=bg-default]'); await A.click('.bgmodal button[aria-label="Close"]');
  check('Standard removes it', await A.evaluate(() => !document.querySelector('.msgwrap .chatbglayer')));
  check('the other person sees no background', await B.evaluate(() => !document.querySelector('.chatbglayer')));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/theme-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
