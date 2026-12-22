// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createRequire } from 'node:module';
import { backToChats, menu, settingsPage } from './ui.mjs'; const { chromium } = createRequire(import.meta.url)('playwright');
const URL = 'http://localhost:5173';
const browser = await chromium.launch();
const errors = [];
async function user(email) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(email + ': ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('      http', r.status(), r.request().method(), r.url().split('?')[0]); });
  page.on('console', (m) => { if (m.location().url.includes('accounts.google.com') || m.text().includes('GSI_LOGGER')) return; if (m.type() === 'error' || m.type()==='warning') errors.push(email + ' console: ' + m.text()); });
  await page.goto(URL);
  await page.fill('input[type=email]', email);
  await page.click('text=Sign in'); await page.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await page.$('.welcome')) await page.click('.welcome button:has-text("Continue")');
  return { ctx, page };
}
const sfx = Date.now();
try {
var A = await user(`alice${sfx}@x.com`);
await A.page.waitForSelector('text=No chats yet', { timeout: 15000 });
const B = await user(`bob${sfx}@x.com`);
await B.page.waitForSelector('text=No chats yet', { timeout: 15000 });
console.log('both registered');
// Alice starts chat with Bob
await A.page.click('button[title="New chat"]');
await A.page.fill('.modal input[name=who]', `bob${sfx}@x.com`);
await A.page.click('.modal button:has-text("Start")');
await A.page.waitForSelector('.chathead');
await A.page.fill('.composer textarea', 'Hello Bob, this is encrypted');
await A.page.keyboard.press('Enter');
await B.page.waitForSelector('.convlist li:has-text("Message request")', { timeout: 15000 });
console.log('bob sees chat in list (as a message request: his profile is private)');
await B.page.click('.convlist li:not(.savedrow)');
await B.page.waitForSelector('.messages >> text=Hello Bob');
await B.page.click('.request button:has-text("Accept")');
await B.page.fill('.composer textarea', 'Hi Alice!');
await B.page.keyboard.press('Enter');
await A.page.waitForSelector('.messages >> text=Hi Alice!', { timeout: 15000 });
console.log('reply received');
// reload bob -> history persisted & still can decrypt
await B.page.reload();
await B.page.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 });
await B.page.click('.convlist li:not(.savedrow)');
await B.page.waitForSelector('.messages >> text=Hello Bob');
await A.page.fill('.composer textarea', 'After reload');
await A.page.keyboard.press('Enter');
await B.page.waitForSelector('.messages >> text=After reload', { timeout: 15000 });
console.log('works after reload');
// Group with Carol
const C = await user(`carol${sfx}@x.com`);
await C.page.waitForSelector('text=No chats yet', { timeout: 15000 });
await menu(A.page, 'New Group');
await A.page.fill('.modal input[placeholder^="Group name"]', 'Team Cape');
for (const n of ['bob', 'carol']) {
  await A.page.fill('.modal input[name=who]', `${n}${sfx}@x.com`);
  await A.page.click('.modal button:has-text("Add")');
  await A.page.waitForSelector(`.modal .person:has-text("${n}${sfx}") input:checked`);
}
await A.page.click('.modal button:has-text("Create group")');
await A.page.waitForSelector('.chathead >> text=Team Cape', { timeout: 15000 });
await A.page.fill('.composer textarea', 'Welcome to the group');
await A.page.keyboard.press('Enter');
await C.page.waitForSelector('text=Team Cape', { timeout: 15000 });
await C.page.click('.convlist li:has-text("Team Cape")');
await C.page.waitForSelector('.messages >> text=Welcome to the group', { timeout: 15000 });
await C.page.fill('.composer textarea', 'Carol here');
await C.page.keyboard.press('Enter');
await B.page.waitForSelector('.convlist >> text=Team Cape', { timeout: 15000 });
await B.page.click('.convlist li:has-text("Team Cape")');
await B.page.waitForSelector('.messages >> text=Carol here', { timeout: 15000 });
console.log('group works');
// Alice second device
const A2ctx = await browser.newContext(); const A2 = await A2ctx.newPage(); globalThis.A2p = A2;
A2.on('pageerror', (e) => errors.push('A2: ' + e.message));
await A2.goto(URL); await A2.fill('input[type=email]', `alice${sfx}@x.com`); await A2.click('text=Sign in');
await A2.click('text=Link to my other device');
const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
console.log('link code', code);
// The first device gets an approval prompt by itself, no need to open Settings.
await A.page.waitForSelector('.modal.approve', { timeout: 10000 });
console.log('approval prompt shown:', await A.page.textContent('.modal.approve p'));
await A.page.fill('.modal.approve input', code);
await A.page.click('.modal.approve button:has-text("Approve")');
await A.page.waitForSelector('.modal.approve', { state: 'detached', timeout: 10000 });
await A2.waitForSelector('.sidebar', { timeout: 20000 });
await A2.waitForSelector('.convlist >> text=Team Cape', { timeout: 30000 });
await B.page.fill('.composer textarea', 'Bob to group incl. new device');
await B.page.keyboard.press('Enter');
await A2.click('.convlist li:has-text("Team Cape")');
await A2.waitForSelector('.messages >> text=Bob to group incl. new device', { timeout: 15000 });
console.log('second device receives');
// History from before the link moves to the new device (end-to-end encrypted bundle).
await A2.waitForSelector('.messages >> text=Carol here', { timeout: 30000 });
console.log('history on new device: old group message present');
// Contacts: rename Bob on the first device; the alias reaches the second device through the own-devices group.
await menu(A.page, 'Contacts');
await A.page.click('.contact:has-text("bob") .item');
await A.page.waitForSelector('.profilecard');
await A.page.click('.profilecard .rowbtn:has-text("Rename")');
await A.page.fill('.profilecard input', 'Bobby');
await A.page.click('.profilecard button:has-text("Save")');
await A.page.waitForSelector('.profilecard h2:has-text("Bobby")');
await A.page.click('.profilecard button[aria-label="Close"]');
await A.page.waitForSelector('.contact:has-text("Bobby")');
await backToChats(A.page);
await A2.waitForSelector('.convlist li:has-text("Bobby")', { timeout: 15000 });
console.log('contact alias synced to second device');
console.log('A2 chats:', await A2.$$eval('.convlist li .name, .convlist li b', (els) => els.map((e) => e.textContent)));
console.log('A sync note:', await A.page.textContent('.syncnote').catch(() => '(cleared)'));
await A.page.screenshot({ path: '/tmp/e2e/alice.png' });
await A2.screenshot({ path: '/tmp/e2e/alice2.png' });
console.log('errors:', errors.filter(e=>!e.includes('Download the React DevTools')).slice(0, 20));
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await A?.page.screenshot({path:'/tmp/e2e/fail-a.png'}).catch(()=>{}); await (globalThis.A2p)?.screenshot({path:'/tmp/e2e/fail-a2.png'}).catch(()=>{}); }
console.log('errors:', errors.slice(0,20));
await browser.close();
