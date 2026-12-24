// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Invitation to a game for somebody with no account: A takes the link in the "New game" window, a newcomer opens
// it, is told about the game before signing in, signs in, is asked, presses Play and stands at the board, while A
// gets the game in a chat. Also: the link alone starts nothing, a second use opens the running game, an unknown
// game or an unknown person changes nothing, and an old invitation is forgotten.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/game-invite';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const page = async (viewport = { width: 1000, height: 760 }) => { const p = await (await b.newContext({ viewport, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar, .tabbar'); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const local = (link) => link.replace(/^https?:\/\/[^/]+/, URL);
const A = await page(), B = await page({ width: 390, height: 780 }), C = await page(), D = await page();
try {
  await A.goto(URL); await signIn(A, `ga${s}@x.com`);
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]');
  await A.click('button[name=app-chess]'); await A.waitForSelector('[data-gamestart=chess]');
  await A.click('button[name=gameinvite]');
  await A.waitForSelector('[data-gameinvitelink=chess]');
  const link = await A.textContent('.invitelink span');
  check('the link names the game and nothing personal', /\?i=[0-9a-f-]{36}&g=chess$/.test(link) && !link.includes('@') && !link.includes(`ga${s}`));
  check('the text to send speaks of the game', decodeURIComponent(await A.getAttribute('.inviteopts a:has-text("WhatsApp")', 'href')).includes('invites you to a game of Chess'));
  await shot(A, 'link');
  await A.click('.modal button[aria-label="Close"]').catch(() => A.keyboard.press('Escape'));

  // The newcomer, on a phone: told before signing in, asked after it.
  await B.goto(local(link));
  await B.waitForSelector('.linvite.game[data-invited=chess]');
  const note = await B.textContent('.linvite.game');
  check('signed out, the home page says there is a game of Chess', /invited to a game of Chess/.test(note) && !note.includes(`ga${s}`));
  check('the address is cleaned', !B.url().includes('i=') && !B.url().includes('g='));
  check('the invitation is the first thing on the phone, sign-in right under it', await B.evaluate(() => { const top = (q) => document.querySelector(q).getBoundingClientRect().top; return top('.linvite.game') < 200 && top('.card.login') > top('.linvite.game') && top('.card.login') < top('.lpitch h1'); }));
  await shot(B, 'home-phone');
  await signIn(B, `gb${s}@x.com`);
  await B.waitForSelector('[data-gameinvite=chess]');
  check('after sign-in the newcomer is asked, with the name', (await B.textContent('[data-gameinvite=chess]')).includes(`ga${s}`));
  check('nothing has started yet', !(await B.$('.gamemodal[data-gameboard]')) && (await A.$$('.card2.game')).length === 0);
  await B.waitForTimeout(400); await shot(B, 'ask-phone');
  await B.click('button[name=invite-play]');
  await B.waitForSelector('.gamemodal[data-gameboard=chess]', { timeout: 30000 });
  check('Play opens the board', /Your move|Waiting for|You play/.test(await B.textContent('.gamemodal [data-gamestatus]')));
  await B.waitForTimeout(600); await shot(B, 'board-phone');

  // The inviter gets the game in a chat (a private profile gets it as a message request first).
  await A.click('button[aria-label="Back to chats"]').catch(() => {});
  await A.waitForSelector(`.convlist li:not(.savedrow):has-text("gb${s}")`, { timeout: 30000 });
  await A.click(`.convlist li:not(.savedrow):has-text("gb${s}")`);
  if (await A.waitForSelector('.request button:has-text("Accept")', { timeout: 4000 }).catch(() => null)) await A.click('.request button:has-text("Accept")');
  await A.waitForSelector('.card2.game[data-game=chess]', { timeout: 20000 });
  check('the inviter has the game card', true);
  await shot(A, 'inviter');
  // One of them is to move; the move arrives on the other side.
  await A.click('.card2.game button[name=gameopen]'); await A.waitForSelector('.gamemodal[data-gameboard=chess]');
  const mover = (await A.$('.gamemodal[data-turn=mine]')) ? A : B, other = mover === A ? B : A;
  await mover.click('.gamemodal .sq[data-sq="52"]'); await mover.click('.gamemodal .sq[data-sq="36"]');
  await other.waitForSelector('.gamemodal[data-turn=mine]', { timeout: 20000 });
  check('a move goes across', true);

  // The same link once more on the newcomer's device: the running game opens, no second one.
  await B.goto(local(link));
  await B.waitForSelector('[data-gameinvite=chess]', { timeout: 30000 });
  check('a device that has an account goes to the messenger', new globalThis.URL(B.url()).pathname === '/app');
  await B.click('button[name=invite-play]');
  await B.waitForSelector('.gamemodal[data-gameboard=chess]');
  await B.waitForTimeout(1500);
  check('one game at a time: the running game opened', (await B.$$('.card2.game')).length === 1);

  // "Not now" starts nothing; the invitation is used up.
  await C.goto(local(link).replace('g=chess', 'g=reversi'));
  await C.waitForSelector('.linvite.game[data-invited=reversi]');
  await signIn(C, `gc${s}@x.com`);
  await C.waitForSelector('[data-gameinvite=reversi]');
  await C.click('button[name=invite-later]');
  await C.waitForTimeout(800);
  check('Not now: no chat, no game', (await C.$$(`.convlist li:not(.savedrow):has-text("ga${s}")`)).length === 0 && !(await C.$('.gamemodal')));
  await C.reload(); await C.waitForSelector('.sidebar');
  await C.waitForTimeout(1500);
  check('the invitation is asked once', !(await C.$('[data-gameinvite]')));

  // An unknown game is a plain invitation; an unknown person shows nothing; an old invitation is forgotten.
  await D.goto(local(link).replace('g=chess', 'g=poker'));
  await D.waitForSelector('.linvite');
  check('an unknown game is a plain invitation', !(await D.$('.linvite.game')) && (await D.evaluate(() => localStorage.getItem('capetown.invite.game'))) === null);
  await D.evaluate(() => localStorage.setItem('capetown.invite.at', String(Date.now() - 8 * 86400000)));
  await D.reload(); await D.waitForSelector('.lpitch');
  check('an invitation older than a week is forgotten', !(await D.$('.linvite')) && (await D.evaluate(() => localStorage.getItem('capetown.invite'))) === null);
  await D.goto(`${URL}/?i=3f2b8c1e-6a4d-4e0b-9c57-1d2e3f4a5b6c&g=chess`);
  await D.waitForSelector('.linvite.game');
  await signIn(D, `gd${s}@x.com`);
  await D.waitForTimeout(2500);
  check('a person the server does not know: nothing is shown', !(await D.$('[data-gameinvite]')) && !(await D.$('.profiletop')));
  check('no page errors', errors.length === 0);
} catch (e) {
  ok = false; console.log('FAIL', e.message.split('\n')[0]);
  for (const [n, p] of [['a', A], ['b', B], ['c', C], ['d', D]]) await p.screenshot({ path: `/tmp/e2e/gi-${n}.png` }).catch(() => {});
}
console.log('errors', errors);
console.log(ok ? 'PASS' : 'FAIL');
await b.close();
process.exit(ok ? 0 : 1);
