// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Attach menu: Location (sent once, after confirmation) and Contact (card without email; Message and Add to Contacts).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email, geo) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, ...(geo ? { geolocation: { latitude: -33.9249, longitude: 18.4241, accuracy: 20 }, permissions: ['geolocation'] } : {}) })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`ta${s}@x.com`, true), B = await user(`tb${s}@x.com`), C = await user(`tc${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const start = async (p, who) => { await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', who); await p.click('.modal button:has-text("Start")'); await p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), who.split('@')[0]); await p.fill('.composer textarea', 'hello'); await p.waitForTimeout(150); await p.keyboard.press('Enter'); await p.waitForSelector('.bubble:has-text("hello")'); };
const accept = async (p, from) => { await p.click(`.convlist li:has-text("Message request")`); await p.click('.request button:has-text("Accept")'); await p.waitForSelector('.composer textarea'); };
try {
  await start(A, `tb${s}@x.com`); await accept(B);
  await start(A, `tc${s}@x.com`); await accept(C);
  // Location to B.
  await A.click(`.convlist li.swiperow:has-text("tb${s}")`);
  await A.click('.composer button[title="Attach"]');
  const menuText = await A.textContent('.attachmenu');
  check('menu', ['Photo or Video', 'File', 'Location', 'Contact'].every((x) => menuText.includes(x)));
  await A.click('.attachmenu button:has-text("Location")');
  await A.waitForSelector('.modal.confirm button:has-text("Send location")');
  check('nothing sent before confirming', (await B.$('.card2.place')) === null);
  await A.click('.modal.confirm button:has-text("Send location")');
  await B.waitForSelector('.card2.place', { timeout: 15000 });
  const t = await B.textContent('.card2.place');
  check('B sees the place', t.includes('-33.92490, 18.42410') && t.includes('±20 m'));
  check('link opens a maps site, no image loaded', (await B.getAttribute('.card2.place a', 'href')).includes('mlat=-33.92490') && (await B.$('.card2.place img')) === null);
  // Contact C to B.
  await A.click('.composer button[title="Attach"]'); await A.click('.attachmenu button:has-text("Contact")');
  await A.click(`.modal .body li:has-text("tc${s}"), .modal .body button:has-text("tc${s}"), .modal .body label:has-text("tc${s}")`);
  await B.waitForSelector('.card2.contact', { timeout: 15000 });
  const card = await B.textContent('.card2.contact');
  check('card has the name and no email', card.includes(`tc${s}`) && !card.includes('@x.com'));
  await B.screenshot({ path: '/tmp/e2e/attach-cards.png' });
  await B.click('.card2.contact button:has-text("Add to Contacts")');
  await B.waitForFunction(() => !document.querySelector('.card2.contact button.secondary'), null, { timeout: 10000 });
  check('added to contacts', true);
  await B.click('.card2.contact button:has-text("Message")');
  await B.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `tc${s}`, { timeout: 10000 });
  await B.fill('.composer textarea', 'hi from a card'); await B.waitForTimeout(150); await B.keyboard.press('Enter');
  await C.waitForSelector('.convlist li:has-text("Message request")', { timeout: 15000 });
  check('private profile still gets a message request', true);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/attach-a.png' }); await B.screenshot({ path: '/tmp/e2e/attach-b.png' });
}
console.log('errors', errors);
await b.close();
