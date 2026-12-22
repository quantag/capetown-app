// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Pinned messages: Pin in the message menu, a bar on top of the chat for everyone in it, jump, unpin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 600 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(80); await p.keyboard.press('Enter'); await p.waitForSelector(`.msg .bubble:has-text("${t}")`); };
const menuOf = async (p, t) => { await p.click(`.msg .bubble:has-text("${t}")`, { button: 'right' }); await p.waitForSelector('.msgmenu'); };
const bar = (p) => p.textContent('.pinbar').catch(() => '');
try {
  const A = await mk(`pa${s}@x.com`), B = await mk(`pb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `pb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `pb${s}`);
  await say(A, 'The address is 12 Harbour Road');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  for (let i = 1; i <= 14; i++) await say(A, `filler line ${i}`);
  await say(B, 'Door code is on the gate');
  await A.waitForSelector('.msg .bubble:has-text("Door code is on the gate")');

  await menuOf(A, 'The address is 12 Harbour Road'); await A.click('.msgmenu button[name=pin]');
  await A.waitForSelector('.pinbar'); await B.waitForSelector('.pinbar', { timeout: 15000 });
  check('a pinned message shows on top for both', /Pinned message/.test(await bar(A)) && /12 Harbour Road/.test(await bar(B)));
  await menuOf(B, 'Door code is on the gate'); await B.click('.msgmenu button[name=pin]');
  await A.waitForFunction(() => /2 of 2/.test(document.querySelector('.pinbar')?.textContent ?? ''), null, { timeout: 15000 });
  check('the other person can pin too, the newest shows first', /Door code/.test(await bar(A)));
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/pinned.png' }).catch(() => {});
  await A.click('.pinbar button[name=pinjump]');
  check('the bar moves on to the earlier one', /1 of 2/.test(await bar(A)) && /12 Harbour Road/.test(await bar(A)));
  await A.click('.pinbar button[name=pinjump]');
  await A.waitForFunction(() => { const el = [...document.querySelectorAll('.msg .bubble')].find((x) => x.textContent.includes('12 Harbour Road')); const r = el?.getBoundingClientRect(); const box = document.querySelector('.messages').getBoundingClientRect(); return r && r.top >= box.top && r.bottom <= box.bottom; }, null, { timeout: 5000 });
  check('a tap jumps to the pinned message', true);
  await menuOf(A, 'The address is 12 Harbour Road');
  check('the menu offers Unpin for a pinned message', /Unpin/.test(await A.textContent('.msgmenu button[name=pin]')));
  await A.keyboard.press('Escape'); await A.mouse.click(700, 300);

  // Editing a pinned message updates the bar; unpin and delete clear it
  await menuOf(A, 'The address is 12 Harbour Road'); await A.click('.msgmenu button:has-text("Edit")');
  await A.fill('.composer textarea', 'The address is 14 Harbour Road'); await A.keyboard.press('Enter');
  await B.waitForFunction(() => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.pins); return c?.pins.some((p) => p.text.includes('14 Harbour Road')); }, null, { timeout: 15000 });
  check('an edit reaches the pinned bar', true);
  await B.waitForFunction(() => /Door code/.test(document.querySelector('.pinbar')?.textContent ?? ''));
  await B.click('.pinbar button[name=unpin]');
  await A.waitForFunction(() => { const t = document.querySelector('.pinbar')?.textContent ?? ''; return /14 Harbour Road/.test(t) && !/ of /.test(t); }, null, { timeout: 15000 });
  check('unpin removes it for both', !/Door code/.test(await bar(B)));
  await menuOf(A, 'The address is 14 Harbour Road'); await A.click('.msgmenu button:has-text("Delete")');
  await A.click('.modal button:has-text("Delete for everyone"), button:has-text("Delete for everyone")').catch(() => {});
  await B.waitForSelector('.pinbar', { state: 'detached', timeout: 15000 });
  check('deleting the message removes its pin', !(await A.$('.pinbar')));
  await A.reload(); await A.waitForSelector('.sidebar');
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/pin-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
