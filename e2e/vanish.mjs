// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Disappearing messages: a timer per chat; every device deletes a message when its time is up, and nothing of it stays.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const MARK = `harbour${s}`; // the text that must be gone everywhere afterwards
const page = async () => { const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); return p; };
const mk = async (email) => { const p = await page(); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(80); await p.keyboard.press('Enter'); await p.waitForSelector(`.msg .bubble:has-text("${t}")`); };
const menuOf = async (p, t) => { await p.click(`.msg .bubble:has-text("${t}")`, { button: 'right' }); await p.waitForSelector('.msgmenu'); };
const conv = (p) => p.evaluate(() => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden); return c && { id: c.id, timer: c.timer?.secs ?? 0, lastText: c.lastText ?? '', pins: JSON.stringify(c.pins ?? []) }; });
// Everything this device still knows that could hold the text: stored messages, the list preview, pins, the page.
const traces = (p, mark) => p.evaluate(async (mark) => {
  const e = globalThis.capetown; const out = [];
  for (const c of e.conversations.values()) {
    if (JSON.stringify(c).includes(mark)) out.push('chat record');
    for (const m of await e.messages(c.id)) if (JSON.stringify(m).includes(mark)) out.push('stored message');
  }
  if (JSON.stringify(e.later ?? []).includes(mark)) out.push('scheduled list');
  if (document.body.innerText.includes(mark)) out.push('page');
  return out;
}, mark);
try {
  const A = await mk(`va${s}@x.com`), B = await mk(`vb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `vb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `vb${s}`);
  await say(A, 'an ordinary line that stays');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // Set in the app: the person's profile has the timer.
  await A.click('.chathead .who'); await A.waitForSelector('select[name=timer]');
  check('the setting says what it cannot do', /copying or photographing/.test(await A.textContent('.timerset')));
  await A.selectOption('select[name=timer]', '86400');
  await A.waitForFunction(() => /every device in this chat 1 day after/.test(document.querySelector('.timerset')?.textContent ?? ''));
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/disappearing-setting.png' }).catch(() => {});
  await A.keyboard.press('Escape'); await A.click('.modal .close, .profile .close, button[aria-label="Close"]').catch(() => {});
  await B.waitForFunction(() => /set messages to disappear 1 day after/.test(document.querySelector('.messages, .msgwrap')?.textContent ?? ''), null, { timeout: 15000 });
  check('the other person sees who set it, and the chat shows the timer', (await conv(B)).timer === 86400 && /1 day/.test(await B.textContent('.chathead .timertag')));

  // A short timer for the test (the app offers 1 hour and more).
  const id = (await conv(A)).id;
  await A.evaluate((id) => globalThis.capetown.setTimer(id, 50), id);
  await B.waitForFunction(() => [...globalThis.capetown.conversations.values()].some((c) => c.timer?.secs === 50), null, { timeout: 15000 });
  const t0 = Date.now();
  await A.waitForSelector('.composer textarea');
  await say(A, `meet at the ${MARK} gate`);
  await B.waitForSelector(`.msg .bubble:has-text("${MARK}")`, { timeout: 15000 });
  check('a message sent now has a clock on it for both', !!(await A.$(`.msg:has-text("${MARK}") .vanish`)) && !!(await B.$(`.msg:has-text("${MARK}") .vanish`)));
  await menuOf(B, MARK);
  const menu = await B.textContent('.msgmenu');
  check('it can be neither saved nor pinned', !/Save/.test(menu) && !(await B.$('.msgmenu button[name=pin]')));
  check('saving is refused by the engine too', await B.evaluate(async (mark) => { const e = globalThis.capetown; for (const c of e.conversations.values()) for (const m of await e.messages(c.id)) if (m.text?.includes(mark)) return e.saveMessage(m.id).then(() => false, () => true); return false; }, MARK));
  await B.click('.msgmenu button:has-text("Reply")'); await B.fill('.composer textarea', 'an answer to it'); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg .bubble:has-text("an answer to it")', { timeout: 15000 });
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/disappearing-chat.png' }).catch(() => {});
  // A file sent now is given the same lifetime on the server.
  const up = A.waitForRequest((r) => r.method() === 'POST' && /\/attachments$/.test(r.url()));
  await A.setInputFiles('.composer input[type=file]:not(.mediainput)', { name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('a small file') });
  await A.waitForSelector('.sendfiles'); await A.fill('.sendfiles input', `file ${MARK}`); await A.click('.sendfiles button:has-text("Send")');
  const ttl = (await up).postDataJSON()?.ttl;
  check('its upload asks the server to delete the file by itself', ttl === 50 + 3600);
  await B.waitForSelector(`.msg:has-text("file ${MARK}")`, { timeout: 20000 });

  // A second device of B's, approved while the message is still there.
  const B2 = await page();
  await B2.goto(URL); await B2.fill('input[type=email]', `vb${s}@x.com`); await B2.click('.devlogin button:has-text("Sign in")');
  await B2.click('text=Link to my other device');
  const code = (await B2.textContent('.linkcode', { timeout: 15000 })).trim();
  await B.waitForSelector('.modal.approve', { timeout: 15000 }); await B.fill('.modal.approve input', code); await B.click('.modal.approve button:has-text("Approve")');
  await B2.waitForSelector('.sidebar', { timeout: 30000 });
  for (let i = 0; i < 40; i++) {
    if (await B2.evaluate(async () => { const e = globalThis.capetown; for (const c of e.conversations.values()) if ((await e.messages(c.id)).some((m) => m.text === 'an ordinary line that stays')) return true; return false; })) break;
    await B2.waitForTimeout(1000);
  }
  const early = Date.now() - t0 < 45000 ? await traces(B2, MARK) : null;
  console.log('new device, before the time is up:', early ? (early.length ? 'has the message, with its time' : 'does not have it') : 'time was already up');
  if (early) check('the copy on the new device carries its time', early.length > 0 && await B2.evaluate(async (mark) => { const e = globalThis.capetown; for (const c of e.conversations.values()) for (const m of await e.messages(c.id)) if (m.text?.includes(mark) && !(m.expires > 0)) return false; return true; }, MARK));
  check('the new device got the chat\'s timer', (await conv(B2))?.timer === 50);

  await A.waitForTimeout(Math.max(0, 50000 + 20000 - (Date.now() - t0)));
  for (const [name, p] of [['sender', A], ['recipient', B], ['recipient\'s new device', B2]]) {
    check(`gone on the ${name}`, (await traces(p, MARK)).length === 0);
  }
  check('the ordinary line from before the timer is still there', !!(await A.$('.msg .bubble:has-text("an ordinary line that stays")')) && !!(await B.$('.msg .bubble:has-text("an ordinary line that stays")')));
  await B.fill('.sidebar .search input', MARK); await B.waitForTimeout(800);
  check('search finds nothing', !(await B.$('.convlist .foundmsg')));
  await B.fill('.sidebar .search input', '');
  for (const p of [A, B]) { await p.reload(); await p.waitForSelector('.sidebar'); await p.click('.convlist li:not(.savedrow)'); await p.waitForSelector('.composer textarea'); }
  check('still gone after a reload', (await traces(A, MARK)).length === 0 && (await traces(B, MARK)).length === 0);

  // A message that arrives after its time is never stored: B is offline while A's message lives and dies.
  await A.evaluate((id) => globalThis.capetown.setTimer(id, 5), id);
  await B.waitForFunction(() => [...globalThis.capetown.conversations.values()].some((c) => c.timer?.secs === 5), null, { timeout: 15000 });
  await B.context().setOffline(true);
  await say(A, `late ${MARK}`);
  await A.waitForTimeout(8000);
  await B.context().setOffline(false);
  await A.evaluate((id) => globalThis.capetown.setTimer(id, 0), id);
  await B.waitForFunction(() => /turned off disappearing/.test(document.body.innerText), null, { timeout: 30000 });
  check('a message that arrives too late is never stored', (await traces(B, MARK)).length === 0);
  // A wrong time far in the future is not believed: it would otherwise erase every disappearing message for good.
  check('a server time years ahead is ignored', await B.evaluate(() => { const e = globalThis.capetown; e.sawServerTime(Date.now() + 400 * 86400000); const far = e.now() - Date.now() < 5000; e.sawServerTime(Date.now() + 3600000); const near = e.now() - Date.now() > 3000000; e.seenTime = 1; return far && near; }));
  await say(A, 'after the timer was turned off');
  await B.waitForSelector('.msg .bubble:has-text("after the timer was turned off")', { timeout: 15000 });
  check('with the timer off, messages stay', !(await B.$('.msg:has-text("after the timer was turned off") .vanish')) && (await conv(B)).timer === 0);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/vanish-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
