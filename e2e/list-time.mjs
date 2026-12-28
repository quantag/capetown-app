// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A chat that reaches a device after its first message was written (the app was closed there): its line in the
// chat list shows the time of that message and the right tick. It used to show the time the chat appeared on
// the device and one tick for a message that had long been read, which looked like a second, missing message.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
const open = async (ctx) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(`${URL}/app`); return p; };
const page = async () => open(await b.newContext({ viewport: { width: 1000, height: 760 } }));
const first = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const line = (p, name) => p.evaluate(async (name) => {
  const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden && x.kind === 'direct' && x.userIds.some((u) => e.nameOf(u) === name));
  if (!c) return null;
  const msgs = (await e.messages(c.id)).filter((m) => m.type !== 'system');
  return { lastAt: c.lastAt, msgAt: msgs.at(-1)?.at, n: msgs.length, readInChat: (msgs.at(-1)?.readBy ?? []).length > 0 };
}, name);
try {
  const A1 = await page(), B = await page();
  await first(A1, `lta${s}@x.com`); await first(B, `ltb${s}@x.com`);
  // A second device of A, approved, then closed.
  let A2 = await page();
  const ctx2 = A2.context();
  await A2.fill('input[type=email]', `lta${s}@x.com`); await A2.click('.devlogin button:has-text("Sign in")'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A1.waitForSelector('.modal.approve', { timeout: 15000 }); await A1.fill('.modal.approve input', code); await A1.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 30000 });
  await A2.waitForTimeout(3000);
  await A2.close();
  // A starts a chat on the first device and writes; B reads it.
  await A1.click('button[title="New chat"]'); await A1.fill('.modal input[name=who]', `ltb${s}@x.com`); await A1.click('.modal button:has-text("Start")');
  await A1.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `ltb${s}`);
  await A1.fill('.composer textarea', 'Test'); await A1.waitForTimeout(100); await A1.keyboard.press('Enter'); await A1.waitForSelector('.bubble:has-text("Test")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.bubble:has-text("Test")');
  await A1.waitForSelector(`.convlist li:has-text("ltb${s}") .ticks.read`, { timeout: 15000 });
  // Times are written the 24-hour way (22:31), also where the browser's language would say AM and PM.
  const shown = await A1.evaluate(() => ({ list: document.querySelector('.convlist li.swiperow .time')?.textContent.trim(), bubble: document.querySelector('.bubble .time, .bubble time, .bubble .stamp')?.textContent.trim() ?? document.querySelector('.bubble')?.textContent, all: document.body.innerText }));
  console.log('  times', JSON.stringify({ list: shown.list, bubble: shown.bubble }));
  check('time in the chat list is 24-hour', /^\d\d:\d\d$/.test(shown.list));
  check('no AM or PM anywhere on screen', !/\d\s?(AM|PM)\b/i.test(shown.all) && /\d\d:\d\d/.test(shown.bubble));
  // Later the second device is opened and gets the chat, the message and the read mark in one go.
  await A1.waitForTimeout(2500);
  A2 = await open(ctx2);
  await A2.waitForSelector(`.convlist li:has-text("ltb${s}")`, { timeout: 30000 });
  await A2.waitForFunction(async (n) => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden && x.kind === 'direct' && x.userIds.some((u) => e.nameOf(u) === n)); return c && (await e.messages(c.id)).some((m) => m.text === 'Test' && m.readBy.length); }, `ltb${s}`, { timeout: 30000 });
  const l2 = await line(A2, `ltb${s}`);
  console.log('  second device', JSON.stringify(l2));
  check('second device: one message', l2.n === 1 && l2.readInChat);
  check('second device: the list shows the time of the message', l2.lastAt === l2.msgAt);
  // The message is stored as read a moment before the list is drawn again, so the tick is waited for (on a busy
  // machine this check used to come too early and fail).
  check('second device: the list shows it as read', !!(await A2.waitForSelector(`.convlist li:has-text("ltb${s}") .ticks.read`, { timeout: 15000 }).catch(() => null)));
  const lb = await line(B, `lta${s}`);
  check('receiver: the list shows the time of the message', lb.lastAt === lb.msgAt);
  // A device that already has the wrong line (from an older version) puts it right once.
  await A2.evaluate(async (n) => { const e = window.capetown, c = [...e.conversations.values()].find((x) => !x.hidden && x.kind === 'direct' && x.userIds.some((u) => e.nameOf(u) === n)); c.lastAt += 11 * 60_000; c.lastReadBy = []; delete c.lastMsgAt; await e.saveConversations(); const r = indexedDB.open(indexedDB.databases ? (await indexedDB.databases()).find((d) => d.name.startsWith('capetown')).name : 'capetown'); await new Promise((res) => { r.onsuccess = res; }); const db = r.result; await new Promise((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete('previewFix1'); t.oncomplete = res; t.onerror = res; }); db.close(); }, `ltb${s}`);
  await A2.reload(); await A2.waitForSelector(`.convlist li:has-text("ltb${s}")`, { timeout: 30000 });
  await A2.waitForSelector(`.convlist li:has-text("ltb${s}") .ticks.read`, { timeout: 15000 }).catch(() => {});
  const l3 = await line(A2, `ltb${s}`);
  check('a wrong line from before is put right at the next start', l3.lastAt === l3.msgAt && !!(await A2.$(`.convlist li:has-text("ltb${s}") .ticks.read`)));
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
