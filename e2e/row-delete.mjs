// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The chat list row offers Delete for a chat with one person and Leave for a group or a channel, by swiping left
// (phone) and in the right-click menu (computer). Both ask first.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const s = Date.now();
const mk = async (name, opts = { viewport: { width: 1000, height: 760 } }) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const row = (t) => `.convlist li.swiperow:has-text("${t}")`;
const has = (p, t) => p.$(row(t)).then((x) => !!x);
const gone = (p, t) => p.waitForSelector(row(t), { state: 'detached', timeout: 15000 }).then(() => true, () => false);
const swipe = (p, sel) => p.locator(sel).evaluate((el) => {
  const r = el.getBoundingClientRect(); const y = r.top + r.height / 2;
  const t = (type, x) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })] }));
  t('touchstart', r.right - 20); t('touchmove', r.right - 80); t('touchmove', r.right - 280); t('touchend', 0);
});
const acts = (p) => p.$$eval('.swiperow.swiped .swipeacts button', (x) => x.map((e) => e.textContent).join());
const menu = async (p, t) => { await p.click(row(t), { button: 'right' }); await p.waitForSelector('.rowmenu'); return p.textContent('.rowmenu'); };
try {
  const [A, B] = await Promise.all(['dla', 'dlb'].map((n) => mk(n)));
  const P = await mk('dlp', { ...devices['Pixel 7'] });
  // Chats with one person: B and P write to A, A accepts.
  for (const p of [B, P]) {
    await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', `dla${s}@x.com`); await p.click('.modal button:has-text("Start")');
    await p.waitForSelector('.chathead'); await p.fill('.composer textarea', 'hello'); await p.waitForTimeout(150); await p.keyboard.press('Enter');
    await p.waitForSelector('.bubble:has-text("hello")');
  }
  await A.waitForFunction(() => document.querySelectorAll('.convlist li.swiperow').length === 2, null, { timeout: 15000 });
  check('a request that waits for an answer has no Delete in its menu', !/Delete|Leave/.test(await menu(A, `dlb${s}`)));
  await A.keyboard.press('Escape');
  for (let i = 0; i < 2; i++) { await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea'); }
  // A group and a channel, both with B and P.
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', 'Pier Club'); await pick(A, ['dlb', 'dlp']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Pier Club'), null, { timeout: 20000 });
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Channel")');
  await A.fill('.modal input[name=newtitle]', 'Tide Table'); await pick(A, ['dlb', 'dlp']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Tide Table'), null, { timeout: 20000 });
  await P.click('button[aria-label="Back"]');
  for (const p of [B, P]) { await p.waitForSelector(row('Pier Club'), { timeout: 20000 }); await p.waitForSelector(row('Tide Table'), { timeout: 20000 }); }

  // Computer, a chat with one person: the menu says Delete, asks, Cancel keeps the chat.
  const m = await menu(B, `dla${s}`);
  check('menu of a chat with one person has Delete, not Leave', m.includes('Delete') && !m.includes('Leave') && m.includes('Archive') && m.includes('Block'));
  await B.click('.rowmenu button[name=row-delete]');
  await B.waitForSelector('.modal.goneask');
  check('it asks first, and says what happens', /Delete the chat with dla/.test(await B.textContent('.goneask b')) && /all your devices/.test(await B.textContent('.goneask p')) && (await B.textContent('.goneask button[name=goneyes]')) === 'Delete for me' && (await B.textContent('.goneask button[name=goneboth]')) === `Delete for me and dla${s}`);
  await B.screenshot({ path: '/tmp/e2e/row-delete-ask.png' });
  await B.click('.goneask button:has-text("Cancel")');
  check('Cancel keeps the chat', !(await B.$('.goneask')) && (await has(B, `dla${s}`)));
  // The chat is open on screen while it is deleted: it closes too.
  await B.click(row(`dla${s}`)); await B.waitForSelector('.chathead');
  await menu(B, `dla${s}`); await B.click('.rowmenu button[name=row-delete]'); await B.click('.goneask button[name=goneyes]');
  check('Delete removes the chat from the list', await gone(B, `dla${s}`));
  check('and closes it', await B.waitForSelector('.chathead', { state: 'detached', timeout: 5000 }).then(() => true, () => false));
  await A.click(row(`dlb${s}`)); await A.waitForSelector('.chathead');
  check('"for me": the other person keeps the chat and what I wrote', (await has(A, `dlb${s}`)) && !!(await A.$('.msg .bubble:has-text("hello")')));
  // Computer, a group: Leave.
  const mg = await menu(B, 'Pier Club');
  check('menu of a group has Leave, not Delete or Block', mg.includes('Leave') && !mg.includes('Delete') && !mg.includes('Block'));
  await B.click('.rowmenu button[name=row-delete]');
  check('the question names the group', /Leave Pier Club\?/.test(await B.textContent('.goneask b')) && (await B.textContent('.goneask button[name=goneyes]')) === 'Leave group');
  await B.click('.goneask button[name=goneyes]');
  check('Leave removes the group from the list', await gone(B, 'Pier Club'));
  await A.click(row('Pier Club'));
  check('the others see one member fewer', await A.waitForFunction(() => /2 members/.test(document.querySelector('.chathead .sub')?.textContent ?? ''), null, { timeout: 20000 }).then(() => true, () => false));

  // Phone: swipe left.
  await swipe(P, row(`dla${s}`));
  await P.waitForSelector('.swiperow.swiped .swipeacts button.delete');
  check('swipe on a chat with one person: Block, Delete, Archive', (await acts(P)) === 'Block,Delete,Archive');
  await P.waitForTimeout(400); await P.screenshot({ path: '/tmp/e2e/row-delete-swipe.png' });
  check('all three buttons are on the screen', await P.$$eval('.swiperow.swiped .swipeacts button', (x) => x.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.width >= 60; })));
  await P.click(`${row(`dla${s}`)} .swipebody`);
  await swipe(P, row('Tide Table'));
  await P.waitForSelector('.swiperow.swiped .swipeacts button.delete');
  check('swipe on a channel: Leave, Archive', (await acts(P)) === 'Leave,Archive');
  await P.waitForTimeout(400); await P.screenshot({ path: '/tmp/e2e/row-leave-swipe.png' });
  await P.click('.swiperow.swiped .swipeacts button.delete');
  check('a subscriber is asked about the channel', /Leave Tide Table\?/.test(await P.textContent('.goneask b')) && /no more posts/.test(await P.textContent('.goneask p')) && (await P.textContent('.goneask button[name=goneyes]')) === 'Leave channel');
  await P.screenshot({ path: '/tmp/e2e/row-leave-ask.png' });
  await P.click('.goneask button[name=goneyes]');
  check('the channel is gone from the subscriber\'s list', await gone(P, 'Tide Table'));
  await swipe(P, row('Pier Club'));
  await P.waitForSelector('.swiperow.swiped .swipeacts button.delete');
  check('swipe on a group: Leave, Archive', (await acts(P)) === 'Leave,Archive');
  await P.click(`${row('Pier Club')} .swipebody`);
  // The owner of a channel is told that it stays without an owner.
  await menu(A, 'Tide Table'); await A.click('.rowmenu button[name=row-delete]');
  check('the owner is warned', /You are the owner/.test(await A.textContent('.goneask p')));
  await A.screenshot({ path: '/tmp/e2e/row-leave-owner.png' });
  await A.click('.goneask button:has-text("Cancel")');
  check('the owner still has the channel', await has(A, 'Tide Table'));
  // A chat with one person, deleted for both: what I sent goes from the other person's devices, what they wrote stays.
  await A.click(row(`dlp${s}`)); await A.waitForSelector('.msg .bubble:has-text("hello")');
  await A.fill('.composer textarea', 'answer from A'); await A.waitForTimeout(150); await A.keyboard.press('Enter');
  await A.waitForSelector('.msg .bubble:has-text("answer from A")');
  await A.click('.msg .bubble:has-text("answer from A")', { button: 'right' }); await A.click('.msgmenu button:has-text("Delete")');
  check('a message in a chat with one person: "for me" or "for me and the other"', (await A.textContent('.modal.confirm button[name=delall]')) === `Delete for me and dlp${s}` && (await A.textContent('.modal.confirm button[name=delme]')) === 'Delete for me');
  await A.keyboard.press('Escape'); await A.waitForSelector('.modal.confirm', { state: 'detached' });
  await A.click('.msg .bubble:has-text("hello")', { button: 'right' }); await A.click('.msgmenu button:has-text("Delete")');
  check('someone else\'s message can only go for me', !(await A.$('.modal.confirm button[name=delall]')) && (await A.textContent('.modal.confirm')) === 'Delete for me');
  await A.keyboard.press('Escape'); await A.waitForSelector('.modal.confirm', { state: 'detached' });
  // A second device of the one who deletes: the chat's messages must go there too.
  const P2 = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); P2.on('pageerror', (e) => errors.push(e.message)); await P2.goto(URL);
  await P2.fill('input[type=email]', `dlp${s}@x.com`); await P2.click('.devlogin button:has-text("Sign in")'); await P2.click('text=Link to my other device');
  const code = (await P2.textContent('.linkcode', { timeout: 15000 })).trim();
  await P.waitForSelector('.modal.approve', { timeout: 15000 }); await P.fill('.modal.approve input', code); await P.click('.modal.approve button:has-text("Approve")');
  await P2.waitForSelector('.sidebar', { timeout: 30000 });
  const stored = (p, q) => p.evaluate(async (q) => (await window.capetown.searchMessages(q)).length, q);
  await P2.waitForFunction(() => [...window.capetown.conversations.values()].some((c) => c.kind === 'direct' && !c.hidden && !c.saved && !window.capetown.isOutside(c)), null, { timeout: 60000 });
  await A.fill('.composer textarea', 'late line from A'); await A.waitForTimeout(150); await A.keyboard.press('Enter');
  const until = async (f, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 300))) if (await f()) return true; return false; };
  check('my second device holds the chat before it is deleted', await until(async () => (await stored(P2, 'late line')) === 1));
  await P.waitForFunction(() => !document.querySelector('.modal.approve'));
  await swipe(P, row(`dla${s}`));
  await P.waitForSelector('.swiperow.swiped .swipeacts button.delete'); await P.waitForTimeout(300);
  await P.click('.swiperow.swiped .swipeacts button.delete');
  await P.waitForSelector('.goneask button[name=goneboth]');
  await P.waitForTimeout(300); await P.screenshot({ path: '/tmp/e2e/row-delete-both.png' });
  await P.click('.goneask button[name=goneboth]');
  check('"for both" removes the chat from my list', await gone(P, `dla${s}`));
  check('"for both": what I sent is gone on the other side', await A.waitForSelector('.msg .bubble:has-text("hello")', { state: 'detached', timeout: 15000 }).then(() => true, () => false));
  check('what the other person wrote stays with them', !!(await A.$('.msg .bubble:has-text("answer from A")')) && !!(await A.$('.msg .bubble:has-text("late line from A")')) && (await has(A, `dlp${s}`)));
  check('nothing of the chat is left on my device', await P.evaluate(async () => { const e = window.capetown; const c = [...e.conversations.values()].find((x) => x.kind === 'direct' && x.left); return !!c && (await e.searchMessages('hello')).length === 0 && (await e.searchMessages('answer')).length === 0; }));
  check('on my second device the chat and its messages are gone too', (await gone(P2, `dla${s}`)) && await until(async () => (await stored(P2, 'late line')) === 0 && (await stored(P2, 'hello')) === 0, 20000));
  // After a reload the deleted chat and the left group stay away.
  await B.reload(); await B.waitForSelector('.sidebar'); await B.waitForSelector(row('Tide Table'));
  check('they stay away after a reload', !(await has(B, `dla${s}`)) && !(await has(B, 'Pier Club')));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
}
console.log('errors', errors);
await b.close();
