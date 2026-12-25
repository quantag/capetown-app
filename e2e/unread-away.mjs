// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// What a notification announces is unread in the chat list when the window is opened, also in the chat that was
// left open in it. Being read (here, on another device) ends that. Needs no LiveKit.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) { ok = false; console.log(`FAIL ${name}`); } };
const s = Date.now();
const page = async () => {
  const c = await b.newContext({ viewport: { width: 1000, height: 760 } });
  await c.addInitScript(() => {
    if (location.origin === 'null') return;
    window.__told = [];
    window.__hidden = false;
    class N { static permission = 'granted'; static requestPermission = async () => 'granted'; constructor(t, o) { window.__told.push(o.body); } close() {} }
    window.Notification = N;
    Object.defineProperty(document, 'visibilityState', { get: () => (window.__hidden ? 'hidden' : 'visible') });
  });
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${URL}/app`); return p;
};
const user = async (email) => { const p = await page(); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.messages :text("${t}")`); };
const told = (p) => p.evaluate(() => window.__told.splice(0));
const waitTold = (p) => p.waitForFunction(() => window.__told.length > 0, null, { timeout: 15000 });
const hide = (p, on) => p.evaluate((h) => { window.__hidden = h; document.dispatchEvent(new Event('visibilitychange')); }, on);
const badge = (p) => p.evaluate(() => document.querySelector('.convlist li.active .badge')?.textContent ?? null);
const title = (p) => p.evaluate(() => Number(/^\((\d+)\)/.exec(document.title)?.[1] ?? 0));
const readByB = (p) => p.evaluate(async () => { const e = window.capetown, c = [...e.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden); const l = (await e.messages(c.id)).filter((m) => m.mine && m.type === 'text'); return l[l.length - 1].readBy.length > 0; });
try {
  const [A, B] = await Promise.all([user(`ua${s}@x.com`), user(`ub${s}@x.com`)]);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ub${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `ub${s}`);
  await say(A, 'hello there');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // The chat is on the screen and looked at: read at once.
  await say(A, 'looked at');
  await B.waitForSelector('.messages :text("looked at")');
  await A.waitForFunction(() => document.querySelector('.convlist .ticks.read'), null, { timeout: 10000 });
  check('a chat being looked at has no number', (await badge(B)) === null);

  // The window is closed to the icon by the clock with this chat open in it.
  await told(B);
  await hide(B, true);
  await say(A, 'one'); await say(A, 'two');
  await B.waitForSelector('.messages :text("two")', { state: 'attached' });
  await waitTold(B);
  await B.waitForTimeout(500);
  check('told', (await told(B)).length > 0);
  check('the open chat counts them as unread', (await badge(B)) === '2');
  check('so does the window title (the icon by the clock)', (await title(B)) === 2);
  check('the sender is not told they were read', !(await readByB(A)));

  // The window is opened: the number and the line are there to see.
  await hide(B, false);
  await B.waitForTimeout(800);
  check('the number is still there when the window opens', (await badge(B)) === '2');
  check('the line stands above the first new message', await B.evaluate(() => document.querySelector('.newfrom')?.nextElementSibling?.textContent.includes('one') ?? false));
  await B.click('.composer textarea');
  await B.waitForFunction(() => !document.querySelector('.convlist li.active .badge'), null, { timeout: 5000 });
  check('a click in the window reads them', (await title(B)) === 0);
  check('the line stays', (await B.locator('.newfrom').count()) === 1);
  await A.waitForTimeout(700);
  check('now the sender is told', await readByB(A));
  await say(B, 'an answer');
  await B.waitForFunction(() => !document.querySelector('.newfrom'), null, { timeout: 5000 });

  // Only looking at it reads it too, after a few seconds.
  await hide(B, true); await say(A, 'three'); await waitTold(B); await hide(B, false);
  await B.waitForTimeout(500);
  check('unread at first', (await badge(B)) === '1');
  await B.waitForFunction(() => !document.querySelector('.convlist li.active .badge'), null, { timeout: 8000 });

  // Many new ones: the window opens at the first of them.
  await hide(B, true);
  await A.evaluate(async () => { const e = window.capetown, c = [...e.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden); for (let i = 0; i < 30; i++) await e.sendText(c.id, `many ${i}`); });
  await B.waitForFunction(() => document.title.startsWith('(30) '), null, { timeout: 20000 });
  await B.waitForTimeout(400);
  await hide(B, false);
  check('it opens at the first of many', await B.evaluate(() => { const l = document.querySelector('.messages').getBoundingClientRect(), n = document.querySelector('.newfrom')?.getBoundingClientRect(); return !!n && n.top >= l.top - 2 && n.top < l.top + 120; }));
  await B.click('.chathead .title', { trial: true });
  await B.keyboard.press('Shift');

  // A move in a game brings no message, but the notification has a mark in the list behind it.
  await B.waitForFunction(() => !document.querySelector('.convlist li.active .badge'), null, { timeout: 5000 });
  const gid = await A.evaluate(async () => { const e = window.capetown, c = [...e.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden); return e.startGame(c.id, 'chess', 'me'); });
  await B.waitForFunction((id) => window.capetown.messages([...window.capetown.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden).id).then((l) => l.some((m) => m.id === id)), gid, { timeout: 10000 });
  await B.waitForTimeout(400); await told(B);
  await hide(B, true);
  await A.evaluate((id) => window.capetown.gameMove(id, 'e2e4'), gid);
  await waitTold(B);
  check(`the move is told: ${JSON.stringify(await told(B))}`, true);
  await B.waitForTimeout(300);
  await hide(B, false);
  await B.waitForTimeout(300);
  check('and marked in the list', (await B.locator('.convlist li.active .badge.news').count()) === 1 && (await title(B)) === 1);
  await B.click('.composer textarea');
  await B.waitForFunction(() => !document.querySelector('.convlist li.active .badge'), null, { timeout: 5000 });

  // Read on another device of mine before this one got to them: there is nothing to tell.
  await hide(B, true); await told(B);
  await B.evaluate(() => {
    const e = window.capetown, c = [...e.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden);
    // The message and my other device's "read" in one look into the inbox.
    const was = e.processItem.bind(e);
    e.processItem = async (it) => { const n = c.unread; await was(it); if (c.unread > n) await e.applyWire(c.id, `${e.me.id}:other-device`, { t: 'read', upTo: Date.now() + 1000 }, new Date().toISOString()); };
  });
  await say(A, 'read elsewhere');
  await B.waitForSelector('.messages :text("read elsewhere")', { state: 'attached' });
  await B.waitForTimeout(800);
  const late = await told(B);
  check(`read elsewhere tells nothing: ${JSON.stringify(late)}`, late.length === 0);
  check('no page errors', errors.length === 0);
  console.log(ok ? 'PASS unread-away' : 'FAIL unread-away', errors);
} catch (e) {
  console.log('FAIL', e.message, errors);
  ok = false;
} finally {
  await b.close();
  if (!ok) process.exitCode = 1;
}
