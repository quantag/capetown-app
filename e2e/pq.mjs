// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Post-quantum encryption (lib/pq.ts): chosen by each person in Settings, Privacy and Security. A browser plays an app
// that has not been updated through localStorage 'capetown.pq' = '0' (read by the development server only).
// 1. Offered but chosen by nobody: a chat is classical and works as before.
// 2. Only one side turns it on: the chat stays classical. When the other side does too, the chat moves to a
//    post-quantum group: same chat, same history, both sides show it.
// 3. Messages go both ways after the move and after a reload.
// 4. A group with someone whose app does not offer it stays classical; it moves when that person has it and
//    turns it on. Turning it off afterwards does not move a chat back.
// 5. A second device linked after the move joins the post-quantum group, gets the history and the choice.
// 6. A new chat between people who turned it on is post-quantum from the start; Saved Messages keeps working.
// 7. If the app is cut off right after the server took its move, it still follows after a restart.
import { createRequire } from 'node:module';
import { backToChats, menu, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function page(offered) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  if (process.env.E2E_DEBUG) p.on('console', (m) => { if (m.type() !== 'log' && !/DevTools|vite|gsi|google|ERR_|Failed to load/i.test(m.text())) console.log(`   [${m.type()}] ${m.text().slice(0, 300)}`); });
  if (!offered) await p.addInitScript(() => { if (localStorage.getItem('capetown.pq') === null) localStorage.setItem('capetown.pq', '0'); });
  await p.goto(URL);
  return p;
}
async function user(email, offered = true) {
  const p = await page(offered);
  await p.fill('input[type=email]', email); await p.click('text=Sign in');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar'); return p;
}
const s = Date.now();
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const title = (p, n) => p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), n, { timeout: 15000 });
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const open = async (p, name) => { await p.click(`.convlist li:not(.savedrow):has-text("${name}")`); await title(p, name); await p.waitForSelector('.composer textarea'); };
const sees = (p, t, timeout = 20000) => p.waitForSelector(`.bubble:has-text("${t}")`, { timeout }).then(() => true, () => false);
const moved = (p, timeout = 30000) => p.waitForSelector('.system:has-text("post-quantum encryption")', { timeout }).then(() => true, () => false);
const chip = (p) => p.$('.chathead .pqchip:not(.wait)').then(Boolean);
const waiting = (p) => p.$('.chathead .pqchip.wait').then(Boolean);
const chats = (p) => p.$$('.convlist li:not(.savedrow)').then((l) => l.length);
/** Settings, Privacy and Security: the switch. Returns to the chat list. */
const choose = async (p, on) => {
  await settingsPage(p, 'Privacy'); await p.waitForSelector('input[name=pq]');
  if (on) await p.check('input[name=pq]'); else await p.uncheck('input[name=pq]');
  await p.waitForTimeout(800); // the choice is sent to the chats
  await p.click('.subhead button[aria-label="Back"]'); await backToChats(p);
};
const startChat = async (p, email) => { await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', email); await p.click('.modal button:has-text("Start")'); await title(p, email.split('@')[0]); await p.waitForSelector('.composer textarea'); };
const accept = async (p) => { await p.click('.convlist li:has-text("Message request")'); await p.click('.request button:has-text("Accept")'); await p.waitForSelector('.composer textarea'); };

try {
  // ---- 1. Offered to both, chosen by nobody: classical chat.
  const A = await user(`pa${s}@x.com`), B = await user(`pb${s}@x.com`);
  await startChat(A, `pb${s}@x.com`); await say(A, 'before the move');
  await accept(B); await say(B, 'reply before the move');
  check('message both ways before the move', await sees(A, 'reply before the move'));
  await settingsPage(A, 'Privacy'); await A.waitForSelector('input[name=pq]');
  check('the switch is there, off by default', !(await A.isChecked('input[name=pq]')) && !(await A.isDisabled('input[name=pq]')));
  await A.click('.subhead button[aria-label="Back"]'); await backToChats(A);

  // ---- 2. Only Alice turns it on: nothing moves. Then Bob does: the chat moves.
  await choose(A, true);
  await open(A, `pb${s}`);
  check('one side only: the chat stays classical', !(await moved(A, 6000)) && !(await chip(A)) && !(await moved(B, 500)));
  check('the side that turned it on sees that the chat waits, the other side sees nothing', (await waiting(A)) && !(await waiting(B)));
  await say(A, 'still classical'); check('and keeps working', await sees(B, 'still classical'));
  await choose(B, true);
  await open(B, `pa${s}`);
  check('both sides on: Bob sees the move', await moved(B));
  check('both sides on: Alice sees the move', await moved(A));
  check('both show PQ next to the name', (await chip(A)) && (await chip(B)));
  check('history is still there on both sides', (await sees(A, 'before the move', 3000)) && (await sees(B, 'before the move', 3000)) && (await sees(B, 'reply before the move', 3000)));
  check('still one chat in each list', (await chats(A)) === 1 && (await chats(B)) === 1);

  // ---- 3. Works after the move, and after a reload.
  await say(A, 'after the move'); check('Bob reads after the move', await sees(B, 'after the move'));
  await say(B, 'reply after the move'); check('Alice reads after the move', await sees(A, 'reply after the move'));
  await B.reload(); await B.waitForSelector('.sidebar'); await open(B, `pa${s}`);
  await say(A, 'after reload'); check('Bob reads after a reload', await sees(B, 'after reload'));
  check('the move is announced once', (await B.$$('.system:has-text("post-quantum encryption")')).length === 1);
  check('the choice survives a reload', await (async () => { await settingsPage(B, 'Privacy'); await B.waitForSelector('input[name=pq]'); const v = await B.isChecked('input[name=pq]'); await B.click('.subhead button[aria-label="Back"]'); await backToChats(B); return v; })());

  // ---- 4. Carol's app does not offer it: a group with her stays classical and works.
  const C = await user(`pc${s}@x.com`, false);
  await menu(A, 'New Group');
  await A.fill('.modal input[placeholder^="Group name"]', 'Mixed group');
  for (const n of ['pb', 'pc']) { await A.fill('.modal input[name=who]', `${n}${s}@x.com`); await A.click('.modal button:has-text("Add")'); await A.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); }
  await A.click('.modal button:has-text("Create group")'); await title(A, 'Mixed group');
  await say(A, 'hello mixed group');
  await C.waitForSelector('.convlist li:has-text("Mixed group")', { timeout: 20000 }); await C.click('.convlist li:has-text("Mixed group")');
  if (await C.$('.request button:has-text("Accept")')) await C.click('.request button:has-text("Accept")');
  check('someone without it reads the group', await sees(C, 'hello mixed group'));
  await C.waitForSelector('.composer textarea'); await say(C, 'carol in the mixed group');
  check('and is read there', await sees(A, 'carol in the mixed group'));
  check('the mixed group stays classical', !(await moved(A, 4000)) && !(await chip(A)));
  await settingsPage(C, 'Privacy'); await C.waitForSelector('input[name=pq]');
  check('without the offer the switch is disabled and says so', (await C.isDisabled('input[name=pq]')) && /Not available on this server yet/.test(await C.textContent('.pqnote')));
  await C.click('.subhead button[aria-label="Back"]'); await backToChats(C);
  await B.waitForSelector('.convlist li:has-text("Mixed group")'); await B.click('.convlist li:has-text("Mixed group")'); await title(B, 'Mixed group');
  if (await B.$('.request button:has-text("Accept")')) await B.click('.request button:has-text("Accept")');

  // ---- Carol gets it but leaves it off: still classical. She turns it on: the group moves, with three people.
  await C.evaluate(() => localStorage.setItem('capetown.pq', '1')); await C.reload(); await C.waitForSelector('.sidebar');
  await open(A, `pb${s}`); await open(A, 'Mixed group'); // opening a chat reconciles it
  check('able but not chosen by everyone: stays classical', !(await moved(A, 6000)));
  await choose(C, true);
  await open(C, 'Mixed group');
  check('everyone on: the group moved (Carol)', await moved(C, 40000));
  check('the group moved (Alice, Bob)', (await moved(A)) && (await moved(B)));
  await say(C, 'three of us, post-quantum');
  check('group message reaches both others', (await sees(A, 'three of us, post-quantum')) && (await sees(B, 'three of us, post-quantum')));
  check('group history kept', await sees(B, 'hello mixed group', 3000));
  // Turning it off does not move a chat back.
  await choose(B, false);
  await open(B, 'Mixed group');
  await say(B, 'bob turned it off'); check('after turning it off the chat still works', await sees(A, 'bob turned it off'));
  check('and is still post-quantum', (await chip(B)) && (await chip(A)));
  await choose(B, true);

  // ---- 5. Alice links a second device after the moves.
  const A2 = await page(true);
  await A2.fill('input[type=email]', `pa${s}@x.com`); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  await A2.waitForSelector('.convlist li:has-text("Mixed group")', { timeout: 40000 });
  await open(B, 'Mixed group'); await say(B, 'for the new device too');
  await open(A2, 'Mixed group');
  check('new device reads the post-quantum group', await sees(A2, 'for the new device too', 30000));
  check('new device got the earlier history', await sees(A2, 'hello mixed group', 40000));
  await say(A2, 'sent from the new device'); check('and can send', await sees(C, 'sent from the new device'));
  check('new device has the choice turned on', await (async () => { await settingsPage(A2, 'Privacy'); await A2.waitForSelector('input[name=pq]'); const v = await A2.isChecked('input[name=pq]'); await A2.click('.subhead button[aria-label="Back"]'); await backToChats(A2); return v; })());

  // ---- 6. New chat between people who turned it on is post-quantum from the start; Saved Messages too.
  await startChat(C, `pb${s}@x.com`); await say(C, 'fresh chat');
  check('a new chat between people who turned it on starts post-quantum', await chip(C));
  const fresh = '.convlist li:has-text("Message request"), .convlist li:has-text("fresh chat")';
  await B.waitForSelector(fresh, { timeout: 20000 }); await B.click(fresh);
  if (await B.$('.request button:has-text("Accept")')) await B.click('.request button:has-text("Accept")');
  await B.waitForSelector('.composer textarea'); check('and works', await sees(B, 'fresh chat'));
  await say(B, 'fresh reply'); check('both ways', await sees(C, 'fresh reply'));
  await C.click('.convlist li:has-text("Saved Messages")'); await title(C, 'Saved Messages');
  await say(C, 'a note to myself'); await C.reload(); await C.waitForSelector('.sidebar'); await C.click('.convlist li:has-text("Saved Messages")'); await title(C, 'Saved Messages');
  check('Saved Messages keeps working', await sees(C, 'a note to myself'));

  // ---- 7. The app is cut off right after the server took its move (answer lost, page reloaded): it still follows.
  const D = await user(`pd${s}@x.com`), E = await user(`pe${s}@x.com`);
  await startChat(D, `pe${s}@x.com`); await say(D, 'before the cut'); await accept(E); await say(E, 'reply before the cut'); await sees(D, 'reply before the cut');
  // Eve turns it on first, and her own attempts to move the chat never reach the server, so the move is Dan's.
  await E.route('**/conversations/*/commit', (route) => route.abort());
  await choose(E, true); await open(E, `pd${s}`);
  let cut = 0;
  await D.route('**/conversations/*/commit', async (route) => { cut++; await route.fetch().catch(() => {}); await route.abort(); });
  await choose(D, true);
  check('Eve moved (the server took the move)', await moved(E, 30000));
  check('the answer to Dan was cut', cut === 1);
  await D.unroute('**/conversations/*/commit'); await E.unroute('**/conversations/*/commit');
  await D.reload(); await D.waitForSelector('.sidebar'); await open(D, `pe${s}`);
  check('Dan follows after restarting', await moved(D, 20000));
  await say(D, 'after the cut'); check('Eve reads Dan', await sees(E, 'after the cut'));
  await say(E, 'reply after the cut'); check('Dan reads Eve', await sees(D, 'reply after the cut'));
  check('history kept through the cut', await sees(D, 'before the cut', 3000));
} catch (e) { ok = false; console.log('FAIL', e.message.split('\n').slice(0, 4).join(' | ')); let i = 0; for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/e2e/pq-fail-${i++}.png` }).catch(() => {}); }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'OK' : 'FAIL');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
