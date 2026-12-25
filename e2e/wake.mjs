// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Which closed apps the server wakes by push (the plain "New activity" notice). Two people with two devices each:
// a "computer" that is open and a "phone" that is closed. A message wakes the other person's phone and never my
// own; a move in a game wakes nobody while the other person sits at the app, and their devices when they do not;
// what the apps tell each other by themselves (read marks) wakes nobody. Nothing is really pushed in a test: the
// server keeps a list of the devices it decided to wake (POST /dev/woken, test login only).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const page = async () => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${URL}/app`); return p; };
const user = async (email) => { const p = await page(); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const second = async (first, email, other) => {
  const p = await page();
  await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.click('text=Link to my other device');
  const code = (await p.textContent('.linkcode', { timeout: 15000 })).trim();
  await first.waitForSelector('.modal.approve', { timeout: 15000 }); await first.fill('.modal.approve input', code); await first.click('.modal.approve button:has-text("Approve")');
  await p.waitForSelector('.sidebar', { timeout: 20000 });
  await p.waitForSelector(`.convlist li:has-text("${other}")`, { timeout: 40000 });
  return p;
};
const device = (p) => p.evaluate(() => window.capetown.session.deviceId);
// Devices the server decided to wake since the last look, as names. A push is decided right after the send.
let names = {};
const woken = async (wait = 700) => { await new Promise((r) => setTimeout(r, wait)); const r = await (await fetch(`${API}/dev/woken`, { method: 'POST' })).json(); return [...new Set(r.woken.filter((w) => w.kind === 'activity').map((w) => names[w.device] ?? '?'))].sort().join(','); };
const offline = async (p) => { await p.goto('about:blank'); await p.waitForTimeout(1200); };
try {
  const A = await user(`wa${s}@x.com`), B = await user(`wb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `wb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `wb${s}`);
  await A.fill('.composer textarea', 'hello there'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hi'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg:not(.mine) .bubble');
  const A2 = await second(A, `wa${s}@x.com`, `wb${s}`), B2 = await second(B, `wb${s}@x.com`, `wa${s}`);
  names = { [await device(A)]: 'A-computer', [await device(A2)]: 'A-phone', [await device(B)]: 'B-computer', [await device(B2)]: 'B-phone' };
  check('four devices', Object.keys(names).length === 4);
  const conv = await A.evaluate(() => [...window.capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.saved && !c.hidden && c.userIds.length === 2)?.id);
  const say = (p, text) => p.evaluate(([c, t]) => window.capetown.sendText(c, t), [conv, text]);

  // Everything settles (profiles, presence, lists), then both phones are closed.
  await A.waitForTimeout(3000);
  await offline(A2); await offline(B2);
  await woken(3000);

  // ---- a message ----
  await say(A, 'are you there?');
  check('a message wakes the other person\'s closed phone, and not my own', (await woken()) === 'B-phone');

  // ---- a game, both at their computers ----
  const game = await A.evaluate((c) => window.capetown.startGame(c, 'chess', 'me'), conv);
  check('starting a game is a message: it wakes the other person\'s phone only', (await woken()) === 'B-phone');
  await B.waitForSelector('.card2.game[data-game=chess]');
  const move = (p, mv) => p.evaluate(([g, mv]) => window.capetown.gameMove(g, mv), [game, mv]);
  const waitMoves = (p, n) => p.waitForFunction((n) => Number([...document.querySelectorAll('.card2.game')].pop()?.dataset.moves ?? -1) === n, n, { timeout: 20000 });
  await move(A, 'e2e4'); await waitMoves(B, 1);
  const m1 = await woken();
  await move(B, 'e7e5'); await waitMoves(A, 2);
  const m2 = await woken();
  await move(A, 'g1f3'); await waitMoves(B, 3);
  await move(B, 'b8c6'); await waitMoves(A, 4);
  const m34 = await woken();
  check(`moves while both sit at the app wake no phone (${m1}|${m2}|${m34})`, m1 === '' && m2 === '' && m34 === '');

  // ---- reading wakes nobody ----
  await say(B, 'good game so far'); await A.waitForSelector('.msg:not(.mine) .bubble:has-text("good game so far")');
  check('a message from the other side wakes my phone', (await woken(2500)) === 'A-phone');
  await say(A, 'yes'); await woken(2500);
  check('read marks and the like wake nobody', (await woken(2500)) === '');

  // ---- the other person has left the app: now a move is news ----
  await offline(B);
  await move(A, 'f1c4');
  check('a move wakes the other person when none of their devices is open, and still not my phone', (await woken()) === 'B-computer,B-phone');
  // ---- a new device of mine joins every chat: the apps' own business, no news for any closed app ----
  await woken();
  const A3 = await second(A, `wa${s}@x.com`, `wb${s}`);
  names[await device(A3)] = 'A-tablet';
  await A3.waitForTimeout(2500);
  const linked = await woken(1500);
  check(`linking a device and copying the messages to it wakes nobody (${linked})`, linked === '');

  // ---- somebody new in a group is told ----
  const C = await user(`wc${s}@x.com`), cid = await C.evaluate(() => window.capetown.me.id);
  names[await device(C)] = 'C-computer';
  await offline(C); await woken();
  await A.evaluate((c) => window.capetown.createConversation('group', [c], 'Trip'), cid);
  check('being added to a group wakes the person added, once in the list', (await woken(1500)) === 'C-computer');
  check('page errors', errors.length === 0 || (console.log(errors), false));
} catch (e) { console.error(e); ok = false; }
await b.close();
console.log(ok ? 'WAKE TEST PASSED' : 'WAKE TEST FAILED');
process.exit(ok ? 0 : 1);
