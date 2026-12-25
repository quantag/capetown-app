// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The message menu: a long press on a phone opens it, its items in their order, Copy, and Select with Copy, Forward
// and Delete for several messages at once.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const c = await b.newContext(opts); await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URL }); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(80); await p.keyboard.press('Enter'); await p.waitForSelector(`.msg .bubble:has-text("${t}")`); };
const bubble = (t) => `.msg .bubble:has-text("${t}")`;
const gone = (p, t) => p.waitForSelector(bubble(t), { state: 'detached', timeout: 15000 }).then(() => true, () => false);
const labels = (p) => p.$$eval('.menuactions button', (l) => l.map((x) => x.textContent.trim()).join());
const start = async (p, who) => { await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', who); await p.click('.modal button:has-text("Start")'); await p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), who.split('@')[0]); await p.waitForSelector('.composer textarea'); };
/** A finger on the message: held for `ms`, moving by `move` pixels on the way. */
const touch = async (p, sel, ms, move = 0) => {
  const r = await (await p.$(sel)).boundingBox(), cdp = await p.context().newCDPSession(p);
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await p.waitForTimeout(100);
  if (move) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + move, y: y + move }] });
  await p.waitForTimeout(ms - 100);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(150);
};
let A, B;
try {
  A = await mk(`mna${s}@x.com`, { ...devices['iPhone 13'], defaultBrowserType: undefined });
  B = await mk(`mnb${s}@x.com`, { viewport: { width: 1000, height: 760 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const C = await mk(`mnc${s}@x.com`, { viewport: { width: 1000, height: 760 } });
  await start(C, `mnb${s}@x.com`); await say(C, 'hello from c');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await start(B, `mna${s}@x.com`); await say(B, 'Shall we meet at the harbour?');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  for (const t of ['Yes, at seven', 'Bring the blue bag', 'And the tickets']) await say(A, t);
  await B.waitForSelector(bubble('And the tickets'));
  await say(B, 'I have them'); await A.waitForSelector(bubble('I have them'));

  // The long press.
  await touch(A, bubble('Yes, at seven'), 200);
  check('a short tap opens nothing', !(await A.$('.msgmenu')));
  await touch(A, bubble('Yes, at seven'), 1100, 3);
  check('a long press opens the menu, also when the finger trembles, and it stays', !!(await A.$('.msgmenu')));
  check('nothing on the page can be selected by the press', await A.evaluate(() => { getSelection().selectAllChildren(document.body); const none = ['.messages', '.msg', '.chathead', '.menu-backdrop'].every((q) => getComputedStyle(document.querySelector(q)).userSelect === 'none') && getComputedStyle(document.body).userSelect === 'none'; return new Promise((r) => setTimeout(() => r(none && getSelection().isCollapsed), 100)); }));
  check('the message field still can', await A.evaluate(() => getComputedStyle(document.querySelector('.composer textarea')).userSelect === 'text'));
  check('my message: the items in their order', (await labels(A)) === 'Reply,Copy,Edit,Pin,Forward,Save,Delete,Select');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/phone-menu.png` });
  // Safari on an iPhone cuts off what reaches out of a scrolling list (Chromium does not), so the place in the page counts.
  check('the menu is not inside the message list', await A.evaluate(() => !document.querySelector('.msgmenu').closest('.messages, .msgwrap, .chat')));
  await A.tap('.menuactions button[name=copy]');
  check('Copy', (await A.evaluate(() => navigator.clipboard.readText())) === 'Yes, at seven');
  await B.click(bubble('Yes, at seven'), { button: 'right' });
  check('someone else\'s message has no Edit', !/Edit/.test(await labels(B)) && /^Reply,Copy,Pin,Forward,Save,(Report,)?Delete,Select$/.test(await labels(B)));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/computer-menu.png` });

  // The newest message, on phones of several sizes: every item can be seen and pressed, down to Select.
  for (const [w, h] of [[430, 932], [420, 800], [390, 664], [375, 553]]) {
    await A.setViewportSize({ width: w, height: h }); await A.waitForTimeout(200);
    await touch(A, bubble('And the tickets'), 700);
    check(`all items on ${w}x${h}`, await A.evaluate(() => [...document.querySelectorAll('.reactbar button, .menuactions button')].every((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && x.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2)); })));
    if (SHOTS) await A.screenshot({ path: `${SHOTS}/phone-menu-${h}.png` });
    await A.touchscreen.tap(5, 100); await A.waitForSelector('.msgmenu', { state: 'detached' });
  }
  await A.setViewportSize(devices['iPhone 13'].viewport);

  // Select on a computer: Forward takes all of them, in the order of the chat.
  await B.click('.menuactions button[name=select]'); await B.waitForSelector('.selbar');
  check('the bar takes the place of the message field', !(await B.isVisible('.composer')) && /1 selected/.test(await B.textContent('.selbar')));
  await B.click('.msg:has-text("Shall we meet")');
  check('a press on a message ticks it', /2 selected/.test(await B.textContent('.selbar')));
  await B.click('.msg:has-text("Bring the blue bag")'); await B.click('.msg:has-text("Bring the blue bag")');
  check('a second press takes the tick away', /2 selected/.test(await B.textContent('.selbar')));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/computer-select.png` });
  await B.click('.selbar button[name=selforward]'); await B.waitForSelector('.forwardpick');
  check('the picker says how many', /Forward 2 messages/.test(await B.textContent('.forwardpick header')) && !(await B.$('.selbar')));
  await B.click(`.forwardpick li:has-text("mnc${s}")`);
  await C.waitForSelector(bubble('Yes, at seven'), { timeout: 20000 });
  const got = await C.$$eval('.msg .bubble .text', (l) => l.map((x) => x.textContent));
  check('both arrive, the older first', got.indexOf('Shall we meet at the harbour?') > 0 && got.indexOf('Shall we meet at the harbour?') < got.indexOf('Yes, at seven'));

  // Copy several; Escape ends selecting.
  await B.click(bubble('And the tickets'), { button: 'right' }); await B.click('.menuactions button[name=select]');
  await B.click('.msg:has-text("Bring the blue bag")'); await B.click('.selbar button[name=selcopy]');
  check('Copy several: one per line, in the order of the chat', (await B.evaluate(() => navigator.clipboard.readText())) === 'Bring the blue bag\nAnd the tickets');
  await B.click(bubble('And the tickets'), { button: 'right' }); await B.click('.menuactions button[name=select]'); await B.waitForSelector('.selbar');
  await B.keyboard.press('Escape'); await B.waitForSelector('.selbar', { state: 'detached' });
  check('Escape ends it and the message field is back', await B.isVisible('.composer textarea'));

  // Delete several on the phone: mine for both, a mix only for me.
  await touch(A, bubble('Bring the blue bag'), 700); await A.tap('.menuactions button[name=select]');
  await A.tap('.msg:has-text("And the tickets")');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/phone-select.png` });
  await A.tap('.selbar button[name=seldelete]'); await A.waitForSelector('.modal.confirm');
  check('two of mine: for me, or for me and the other', (await A.$$eval('.modal.confirm button[name]', (l) => l.map((x) => x.textContent).join())) === `Delete for me,Delete for me and mnb${s}` && /Delete 2 messages/.test(await A.textContent('.modal.confirm')));
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/phone-delete.png` });
  await A.tap('.modal.confirm button[name=delall]');
  check('deleted here', (await gone(A, 'Bring the blue bag')) && (await gone(A, 'And the tickets')) && !(await A.$('.selbar')));
  check('and at the other side', (await gone(B, 'Bring the blue bag')) && (await gone(B, 'And the tickets')));
  await touch(A, bubble('Yes, at seven'), 700); await A.tap('.menuactions button[name=select]');
  await A.tap('.msg:has-text("I have them")'); await A.tap('.selbar button[name=seldelete]'); await A.waitForSelector('.modal.confirm');
  check('a mix of mine and theirs goes only for me', !(await A.$('.modal.confirm button[name=delall]')));
  await A.tap('.modal.confirm button[name=delme]');
  check('gone here', (await gone(A, 'Yes, at seven')) && (await gone(A, 'I have them')));
  await B.waitForTimeout(1500);
  check('still there for the other side', !!(await B.$(bubble('Yes, at seven'))) && !!(await B.$(bubble('I have them'))));
  console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 4).join(' ')); await A?.screenshot({ path: '/tmp/e2e/menu-a.png' }).catch(() => {}); await B?.screenshot({ path: '/tmp/e2e/menu-b.png' }).catch(() => {}); }
console.log('errors', errors);
await b.close();
