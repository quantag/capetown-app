// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Block, as people know it from other messengers: the blocked person sees "last seen a long time ago", loses the
// blocker's photo, their messages do not arrive and stay unread, nothing tells them; Unblock gives it all back.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const quiet = async (user) => Number((await db.query('SELECT count(*) AS n FROM quiet_chats WHERE user_id=$1', [user])).rows[0].n);
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const idOf = (p) => p.evaluate(() => window.capetown.me.id);
const until = (p, fn, arg, ms = 25000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);
try {
  const A = await user(`bka${s}@x.com`), B = await user(`bkb${s}@x.com`);
  const a = await idOf(A);
  await A.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 64, 64); await window.capetown.setAvatar(c.toDataURL('image/jpeg')); });
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `bkb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead'); await A.fill('.composer textarea', 'hello'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await B.waitForSelector('.composer textarea'); await B.fill('.composer textarea', 'hi back'); await B.keyboard.press('Enter');
  await A.waitForSelector('.bubble:has-text("hi back")', { timeout: 15000 });
  check('before: B sees A online', await until(B, (a) => window.capetown.statusOf(a) === 'online', a, 40000));
  check('before: B has A\'s photo', await until(B, (a) => !!window.capetown.avatarOf(a), a));
  // A blocks B from the chat row.
  await A.click(`.convlist li.swiperow:has-text("bkb${s}")`, { button: 'right' }); await A.click('.rowmenu button:has-text("Block")'); await A.click('.modal.confirm button.dangerbtn');
  // From here on, everything A's app sends into the chat with B is written down.
  await A.evaluate(() => { const e = window.capetown, orig = e.sendWire.bind(e); window.__sent = []; e.sendWire = (conv, w) => { const c = e.conversations.get(conv); if (c && c.kind === 'direct' && !c.hidden) window.__sent.push(w.t); return orig(conv, w); }; });
  check('blocked person sees "last seen a long time ago"', await until(B, (a) => window.capetown.statusOf(a) === 'last seen a long time ago', a));
  check('and it shows in the chat header', await until(B, () => /last seen a long time ago/.test(document.querySelector('.chathead')?.textContent ?? '')));
  check('blocked person no longer has the photo', await until(B, (a) => !window.capetown.avatarOf(a), a));
  await B.fill('.composer textarea', 'are you there'); await B.keyboard.press('Enter');
  await B.waitForSelector('.bubble:has-text("are you there")');
  await A.waitForTimeout(5000);
  check('their message does not arrive', !(await A.$('.bubble:has-text("are you there")')) && await A.evaluate(() => [...window.capetown.conversations.values()].every((c) => !c.unread)));
  check('and stays unread on their side, with nothing saying "blocked"', await B.evaluate(() => { const t = [...document.querySelectorAll('.msg .ticks')].pop(); return !!t && !t.classList.contains('read') && !/blocked/i.test(document.body.innerText); }));
  // The server is asked not to wake A for that chat, and is told nothing else.
  let q = 0; for (let i = 0; i < 20 && !(q = await quiet(a)); i++) await A.waitForTimeout(500);
  check('the server skips push for the blocked chat', q === 1);
  // A opens the chat and looks around: no sign of life may go to B.
  await A.click(`.convlist li.swiperow:has-text("bkb${s}")`); await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'x'); await A.fill('.composer textarea', ''); await A.waitForTimeout(1500);
  const sent = await A.evaluate(() => window.__sent);
  console.log('  sent to the blocked chat:', JSON.stringify(sent));
  check('only the photo and status withdrawal went to the blocked person', sent.length > 0 && sent.every((t) => t === 'profile' || t === 'presence'));
  // B cannot pull A into a group.
  const groupsBefore = await A.evaluate(() => [...window.capetown.conversations.values()].filter((c) => c.kind === 'group' && !c.left).length);
  await B.evaluate((a) => window.capetown.createConversation('group', [a], 'pulled in'), a);
  await A.waitForTimeout(5000);
  check('a blocked person cannot add me to a group', await A.evaluate((n) => [...window.capetown.conversations.values()].filter((c) => c.kind === 'group' && !c.left).length === n, groupsBefore) && !(await A.$('.convlist li:has-text("pulled in")')));
  await B.screenshot({ path: '/tmp/e2e/block-b.png' });
  // Unblock gives it back.
  await A.evaluate((id) => window.capetown.unblock(id), await idOf(B));
  q = 1; for (let i = 0; i < 20 && (q = await quiet(a)); i++) await A.waitForTimeout(500);
  check('after Unblock the chat may wake A again', q === 0);
  check('after Unblock B sees A online again', await until(B, (a) => window.capetown.statusOf(a) === 'online', a, 40000));
  check('and the photo again', await until(B, (a) => !!window.capetown.avatarOf(a), a));
  await B.fill('.composer textarea', 'hello again'); await B.keyboard.press('Enter');
  check('and messages arrive again', await A.waitForSelector('.bubble:has-text("hello again")', { timeout: 20000 }).then(() => true).catch(() => false));
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close(); await db.end();
process.exit(failed || errors.length ? 1 : 0);
