// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Post-quantum groups (lib/pq.ts), with the switch set per browser through localStorage 'capetown.pq'.
// 1. A chat made by apps that only publish key packages ("ready") is classical and works as before.
// 2. When one side turns "on", the chat moves to a post-quantum group: same chat, same history, both sides say so.
// 3. Messages go both ways after the move and after a reload; a member can still be added (group chat).
// 4. A device still "off" keeps a chat classical: nothing moves and nothing breaks.
// 5. A second device linked after the move joins the post-quantum group and gets the history.
// 6. A new chat between able devices is post-quantum from the start; Saved Messages keeps working.
// 7. If the app is cut off right after the server took its move, it still follows after a restart.
import { createRequire } from 'node:module';
import { menu } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function page(mode) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  if (process.env.E2E_DEBUG) p.on('console', (m) => { if (m.type() !== 'log' && !m.text().includes('DevTools')) console.log(`   [${mode} ${m.type()}] ${m.text().slice(0, 300)}`); });
  if (mode) await p.addInitScript((m) => { if (!localStorage.getItem('capetown.pq')) localStorage.setItem('capetown.pq', m); }, mode);
  await p.goto(URL);
  return p;
}
async function user(email, mode) {
  const p = await page(mode);
  await p.fill('input[type=email]', email); await p.click('text=Sign in');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar'); return p;
}
const s = Date.now();
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const title = (p, n) => p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), n, { timeout: 15000 });
const open = async (p, name) => { await p.click(`.convlist li:has-text("${name}")`); await title(p, name); };
const sees = (p, t, timeout = 20000) => p.waitForSelector(`.bubble:has-text("${t}")`, { timeout }).then(() => true, () => false);
const moved = (p, timeout = 30000) => p.waitForSelector('.system:has-text("post-quantum encryption")', { timeout }).then(() => true, () => false);
const setMode = async (p, m) => { await p.evaluate((m) => localStorage.setItem('capetown.pq', m), m); await p.reload(); await p.waitForSelector('.sidebar'); };
const startChat = async (p, email) => { await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', email); await p.click('.modal button:has-text("Start")'); await title(p, email.split('@')[0]); await p.waitForSelector('.composer textarea'); };
const accept = async (p) => { await p.click('.convlist li:has-text("Message request")'); await p.click('.request button:has-text("Accept")'); await p.waitForSelector('.composer textarea'); };

try {
  // ---- 1. Both only "ready": classical chat.
  const A = await user(`pa${s}@x.com`, 'ready'), B = await user(`pb${s}@x.com`, 'ready');
  await startChat(A, `pb${s}@x.com`); await say(A, 'before the move');
  await accept(B); await say(B, 'reply before the move');
  check('message both ways before the move', await sees(A, 'reply before the move'));
  check('chat is classical while nobody is "on"', !(await A.textContent('.chathead .sub')).includes('post-quantum') && !(await moved(A, 1500)));

  // ---- 2. Alice turns it on: the chat moves.
  await setMode(A, 'on');
  await open(A, `pb${s}`);
  check('Alice: chat moved to post-quantum', await moved(A));
  check('Bob: chat moved to post-quantum', await moved(B));
  check('history is still there on both sides', (await sees(A, 'before the move', 3000)) && (await sees(B, 'before the move', 3000)) && (await sees(B, 'reply before the move', 3000)));
  check('still one chat in each list', (await A.$$('.convlist li:not(.savedrow)')).length === 1 && (await B.$$('.convlist li:not(.savedrow)')).length === 1);
  await A.waitForFunction(() => document.querySelector('.chathead .sub')?.textContent.includes('post-quantum') || document.querySelector('.chathead .sub .online'), null, { timeout: 5000 }).catch(() => {});

  // ---- 3. Works after the move, and after a reload.
  await say(A, 'after the move'); check('Bob reads after the move', await sees(B, 'after the move'));
  await say(B, 'reply after the move'); check('Alice reads after the move', await sees(A, 'reply after the move'));
  await B.reload(); await B.waitForSelector('.sidebar'); await open(B, `pa${s}`);
  await say(A, 'after reload'); check('Bob reads after a reload', await sees(B, 'after reload'));
  check('the move is announced once', (await B.$$('.system:has-text("post-quantum encryption")')).length === 1);

  // ---- 4. Carol is "off": a group with her stays classical and works; the 1:1 with Bob is untouched.
  const C = await user(`pc${s}@x.com`, 'off');
  await menu(A, 'New Group');
  await A.fill('.modal input[placeholder^="Group name"]', 'Mixed group');
  for (const n of ['pb', 'pc']) { await A.fill('.modal input[name=who]', `${n}${s}@x.com`); await A.click('.modal button:has-text("Add")'); await A.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); }
  await A.click('.modal button:has-text("Create group")'); await title(A, 'Mixed group');
  await say(A, 'hello mixed group');
  await C.waitForSelector('.convlist li:has-text("Mixed group")', { timeout: 20000 }); await C.click('.convlist li:has-text("Mixed group")');
  if (await C.$('.request button:has-text("Accept")')) await C.click('.request button:has-text("Accept")');
  check('a device that is "off" reads the group', await sees(C, 'hello mixed group'));
  await C.waitForSelector('.composer textarea'); await say(C, 'carol in the mixed group');
  check('and is read there', await sees(A, 'carol in the mixed group'));
  check('the mixed group stays classical', !(await moved(A, 4000)));

  // ---- then Carol updates: the group moves, with three people.
  await setMode(C, 'on');
  await C.click('.convlist li:has-text("Mixed group")');
  await A.reload(); await A.waitForSelector('.sidebar'); await open(A, 'Mixed group'); // a reload reconciles right away
  check('group moved once everyone is able (Alice)', await moved(A, 40000));
  await B.waitForSelector('.convlist li:has-text("Mixed group")'); await open(B, 'Mixed group');
  if (await B.$('.request button:has-text("Accept")')) await B.click('.request button:has-text("Accept")');
  check('group moved (Bob, Carol)', (await moved(B)) && (await moved(C)));
  await say(C, 'three of us, post-quantum');
  check('group message reaches both others', (await sees(A, 'three of us, post-quantum')) && (await sees(B, 'three of us, post-quantum')));
  check('group history kept', await sees(B, 'hello mixed group', 3000));

  // ---- 5. Alice links a second device after the moves.
  const A2 = await page('on');
  await A2.fill('input[type=email]', `pa${s}@x.com`); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  await A2.waitForSelector('.convlist li:has-text("Mixed group")', { timeout: 40000 });
  await say(B, 'for the new device too');
  await open(A2, 'Mixed group');
  check('new device reads the post-quantum group', await sees(A2, 'for the new device too', 30000));
  check('new device got the earlier history', await sees(A2, 'hello mixed group', 40000));
  await say(A2, 'sent from the new device'); check('and can send', await sees(C, 'sent from the new device'));

  // ---- 6. New chat between able devices is post-quantum from the start; Saved Messages too.
  await startChat(C, `pb${s}@x.com`); await say(C, 'fresh chat');
  check('a new chat between able devices starts post-quantum', (await C.textContent('.chathead .sub')).includes('post-quantum'));
  const fresh = '.convlist li:has-text("Message request"), .convlist li:has-text("fresh chat")';
  await B.waitForSelector(fresh, { timeout: 20000 }); await B.click(fresh);
  if (await B.$('.request button:has-text("Accept")')) await B.click('.request button:has-text("Accept")');
  await B.waitForSelector('.composer textarea'); check('and works', await sees(B, 'fresh chat'));
  await say(B, 'fresh reply'); check('both ways', await sees(C, 'fresh reply'));
  await C.click('.convlist li:has-text("Saved Messages")'); await title(C, 'Saved Messages');
  await say(C, 'a note to myself'); await C.reload(); await C.waitForSelector('.sidebar'); await open(C, 'Saved Messages');
  check('Saved Messages keeps working', await sees(C, 'a note to myself'));

  // ---- 7. The app is cut off right after the server took its move (answer lost, page reloaded): it still follows.
  const D = await user(`pd${s}@x.com`, 'ready'), E = await user(`pe${s}@x.com`, 'ready');
  await startChat(D, `pe${s}@x.com`); await say(D, 'before the cut'); await accept(E); await say(E, 'reply before the cut'); await sees(D, 'reply before the cut');
  let cut = 0;
  await D.route('**/conversations/*/commit', async (route) => { cut++; await route.fetch().catch(() => {}); await route.abort(); });
  await setMode(D, 'on');
  check('Eve moved (the server took the move)', await moved(E, 30000).then(async (v) => v || (await E.click(`.convlist li:has-text("pd${s}")`).then(() => moved(E, 10000)))));
  check('the answer to Dan was cut', cut === 1);
  await D.unroute('**/conversations/*/commit');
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
