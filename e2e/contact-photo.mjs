// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Own photo for a contact: set from the profile and from Contacts, shown with a dashed ring, seen only by me, synced to my devices.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const sent = [];
const watch = (p) => { p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => sent.push(r.postData() ?? '')); p.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(String(f.payload)))); };
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); watch(p); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`pa${s}@x.com`), B = await user(`pb${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const title = (p, n) => p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), n, { timeout: 15000 });
const rowPhoto = (p) => p.$eval(`.sidebar .convlist li:has-text("pb${s}") .avatar`, (e) => ({ own: e.classList.contains('ownphoto'), img: e.tagName === 'IMG', src: e.getAttribute('src')?.slice(0, 40) }));
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `pa${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await title(B, `pa${s}`); await B.fill('.composer textarea', 'hello'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  check('no ring before', !(await rowPhoto(A)).own);

  // Set from the profile.
  await A.click('.chathead .avatar'); await A.waitForSelector('.profilecard');
  await A.setInputFiles('.profilecard input[name=contactphoto]', '/tmp/e2e/story.jpg');
  await A.waitForSelector('.profilecard [data-ownphoto]');
  check('the profile says the photo was set by me', /Photo set by you/.test(await A.textContent('.profilecard [data-ownphoto]')));
  check('the profile photo carries the dashed ring', await A.$eval('.profilecard .heroavatar .avatar', (e) => e.classList.contains('ownphoto') && getComputedStyle(e).outlineStyle === 'dashed'));
  await A.click('.profilecard .profiletop button[aria-label=Close]');
  let r = await rowPhoto(A);
  check('the chat list shows my photo for them, with the ring', r.own && r.img && r.src.startsWith('data:image/jpeg'));
  check('the chat header too', await A.$eval('.chathead .avatar', (e) => e.classList.contains('ownphoto')));

  // Their own later photo change does not replace mine.
  await B.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); await capetown.setAvatar(c.toDataURL('image/jpeg', 0.8)); });
  await A.waitForFunction(() => [...capetown.contacts.values()].some((c) => c.avatarV && c.avatar), null, { timeout: 30000 });
  check('their own new photo does not replace mine', (await rowPhoto(A)).own);
  check('they see nothing of it', await B.evaluate(() => ![...capetown.contacts.values()].some((c) => c.myPhoto)));

  // A second device gets it, and a later change too.
  const A2 = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); watch(A2);
  await A2.goto(URL); await A2.fill('input[type=email]', `pa${s}@x.com`); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  await A2.waitForSelector(`.sidebar .convlist li:has-text("pb${s}") img.avatar.ownphoto`, { timeout: 60000 });
  check('a newly linked device has my photo for them', true);

  // Reset from Contacts on the new device: both devices go back to their own photo.
  await A2.click('button[title="Menu"]'); await A2.click('.menu button:has-text("Contacts")');
  if (!(await A2.$('.contacts .contact'))) { await A2.evaluate(() => { const c = [...capetown.contacts.values()].find((c) => c.myPhoto); return capetown.updateContact(c.id, { saved: true }); }); }
  await A2.waitForSelector('.contacts .contact button[name=resetphoto]', { timeout: 20000 });
  await A2.click('.contacts .contact button[name=resetphoto]');
  await A.waitForFunction((n) => !document.querySelector(`.sidebar .convlist li .avatar.ownphoto`), null, { timeout: 30000 });
  check('Reset Photo on one device reaches the other', !(await rowPhoto(A)).own);
  await A2.setInputFiles('.contacts .contact input[name=contactphoto]', '/tmp/e2e/kb.png');
  await A.waitForSelector(`.sidebar .convlist li:has-text("pb${s}") img.avatar.ownphoto`, { timeout: 30000 });
  check('a photo set in Contacts reaches the other device', true);
  await A.screenshot({ path: '/tmp/e2e/contact-photo.png' });

  check('no picture left a device in the clear', !sent.some((x) => x.includes('data:image/')));
  console.log(ok && !errors.length ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n').slice(0, 3).join(' / ').slice(0, 400));
  await A.screenshot({ path: '/tmp/e2e/contact-photo-fail.png' });
}
console.log('errors', errors);
await b.close();
