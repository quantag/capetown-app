// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A chat opens where it was left: at the first unread message, else at the place it was scrolled to, else at the newest.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => { if (e.message !== 'gis is not defined') errors.push(e.message); }); // Google's script, no network to Google
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`pa${s}@x.com`), B = await user(`pb${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const title = (p, n) => p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), n, { timeout: 15000 });
// The text of the message at the top of the view, and how far the view is from the end.
const view = (p) => p.evaluate(() => {
  const l = document.querySelector('.messages'), top = l.getBoundingClientRect().top;
  const el = [...l.querySelectorAll('[data-mid]')].find((e) => e.getBoundingClientRect().top > top - 5);
  return { first: el?.querySelector('.bubble')?.textContent.match(/(line|new) \d+(?=\d\d:\d\d)/)?.[0], top: Math.round(el.getBoundingClientRect().top - top), fromEnd: Math.round(l.scrollHeight - l.scrollTop - l.clientHeight) };
});
const settle = async (p) => { let was; for (let i = 0; i < 40; i++) { const v = JSON.stringify(await view(p)); if (v === was) return; was = v; await p.waitForTimeout(150); } };
const openChat = async (p, name) => { await p.click(`.convlist li:has-text("${name}")`); await title(p, name); await p.waitForSelector('.messages [data-mid]'); await settle(p); };
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `pa${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await title(B, `pa${s}`); await B.fill('.composer textarea', 'hello'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  const conv = await A.evaluate(() => [...capetown.conversations.values()].find((c) => c.kind === 'direct').id);
  await A.evaluate(async (conv) => { for (let i = 1; i <= 60; i++) await capetown.sendText(conv, `line ${i}`); }, conv);
  await A.waitForSelector('.bubble:has-text("line 60")'); await settle(A);
  check('a chat with nothing unread opens at the newest message', (await view(A)).fromEnd < 10);

  // Scroll up to line 20, leave, come back.
  await A.evaluate(() => { const l = document.querySelector('.messages'); const el = [...l.querySelectorAll('[data-mid]')].find((b) => /line 20\d\d:/.test(b.textContent)); l.scrollTop += el.getBoundingClientRect().top - l.getBoundingClientRect().top - 3; });
  await settle(A); const left = await view(A);
  check('scrolled up to line 20', left.first === 'line 20' && left.fromEnd > 300);
  await A.click('.convlist li:has-text("Saved Messages")'); await title(A, 'Saved Messages');
  await openChat(A, `pb${s}`);
  let v = await view(A);
  check('comes back where it was left', v.first === left.first && Math.abs(v.top - left.top) <= 2);

  // The same after a restart.
  await A.waitForTimeout(600); await A.reload(); await A.waitForSelector('.sidebar');
  await openChat(A, `pb${s}`);
  v = await view(A);
  check('and after a restart', v.first === left.first && Math.abs(v.top - left.top) <= 2);

  // New messages while the chat is closed: it opens at the first of them, not at the old place and not at the end.
  await A.click('.convlist li:has-text("Saved Messages")'); await title(A, 'Saved Messages');
  const bconv = await B.evaluate(() => [...capetown.conversations.values()].find((c) => c.kind === 'direct').id);
  await B.evaluate(async (conv) => { for (let i = 1; i <= 30; i++) await capetown.sendText(conv, `new ${i}`); }, bconv);
  await A.waitForFunction((n) => [...document.querySelectorAll('.convlist li:not(.savedrow)')].some((li) => li.textContent.includes(n) && li.querySelector('.badge')?.textContent === '30'), `pb${s}`, { timeout: 60000 });
  await openChat(A, `pb${s}`);
  v = await view(A);
  // The line "New messages" is in view, right above the first of them.
  const line = await A.evaluate(() => { const l = document.querySelector('.messages').getBoundingClientRect().top, e = document.querySelector('.messages .newfrom')?.getBoundingClientRect(); return e ? { top: Math.round(e.top - l), bottom: Math.round(e.bottom - l) } : null; });
  check('with unread messages it opens at the first unread', v.first === 'new 1' && v.top < 60 && !!line && line.top >= 0 && line.bottom <= v.top && v.top - line.bottom < 20);

  // Scrolled to the end, it opens at the end again.
  await A.evaluate(() => { const l = document.querySelector('.messages'); l.scrollTop = l.scrollHeight; }); await settle(A);
  await A.click('.convlist li:has-text("Saved Messages")'); await title(A, 'Saved Messages');
  await openChat(A, `pb${s}`);
  check('left at the end, it opens at the end', (await view(A)).fromEnd < 10);
  // Signing out leaves no positions behind.
  await A.evaluate(() => { const l = document.querySelector('.messages'); l.scrollTop = 200; }); await A.waitForTimeout(700);
  check('a position is kept on the device', await A.evaluate(() => (localStorage.getItem('capetown.scrollpos') ?? '{}').length > 4));
  await A.evaluate(() => capetown.logout());
  await A.waitForSelector('input[type=email]', { timeout: 20000 });
  check('and erased on sign-out', await A.evaluate(() => localStorage.getItem('capetown.scrollpos') === null));
  console.log(ok && !errors.length ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/scrollpos-a.png' });
}
console.log('errors', errors);
await b.close();
