// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Archive a chat by right-click (computer) and by swiping left (phone); the Archived row; Block with confirmation.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email, opts = { viewport: { width: 1000, height: 760 } }) { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`ra${s}@x.com`), B = await user(`rb${s}@x.com`);
const P = await user(`rp${s}@x.com`, { ...devices['Pixel 7'] });
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const swipe = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel); const r = el.getBoundingClientRect(); const y = r.top + r.height / 2;
  const t = (type, x) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })] }));
  t('touchstart', r.right - 20); t('touchmove', r.right - 80); t('touchmove', r.right - 190); t('touchend', 0);
}, sel);
try {
  for (const p of [B, P]) {
    await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', `ra${s}@x.com`); await p.click('.modal button:has-text("Start")');
    await p.waitForSelector('.chathead'); await p.fill('.composer textarea', 'hello'); await p.waitForTimeout(150); await p.keyboard.press('Enter');
    await p.waitForSelector('.bubble:has-text("hello")');
  }
  await A.waitForFunction(() => document.querySelectorAll('.convlist li.swiperow').length === 2, null, { timeout: 15000 });
  for (let i = 0; i < 2; i++) { await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea'); }
  // Computer: right-click, Archive.
  await A.click(`.convlist li.swiperow:has-text("rb${s}")`, { button: 'right' });
  check('menu has Archive and Block', (await A.textContent('.rowmenu')).includes('Archive') && (await A.textContent('.rowmenu')).includes('Block'));
  await A.click('.rowmenu button:has-text("Archive")');
  await A.waitForSelector('.convlist li.archrow');
  check('chat moved under Archived', (await A.$$('.convlist li.swiperow')).length === 1);
  // No number on the Archived row while nothing in there is unread (it used to show how many chats are archived).
  check('Archived row shows no number without unread messages', !(await A.$('.archrow .badge')) && !/\d/.test(await A.textContent('.archrow .row')));
  // A new message keeps it archived and adds nothing to the unread total.
  await A.click(`.convlist li.swiperow:has-text("rp${s}")`);
  await B.fill('.composer textarea', 'still there?'); await B.waitForTimeout(150); await B.keyboard.press('Enter');
  await A.waitForTimeout(2500);
  check('stays archived after a new message', (await A.$$('.convlist li.swiperow')).length === 1);
  check('Archived row counts the unread message', (await A.textContent('.archrow .badge').catch(() => '')) === '1');
  await A.click('.convlist li.archrow');
  await A.waitForSelector(`.convlist li.swiperow:has-text("rb${s}")`);
  check('archived chat shows its unread count', /1/.test(await A.textContent('.convlist li.swiperow .badge')));
  await A.screenshot({ path: '/tmp/e2e/archive-list.png' });
  await A.click(`.convlist li.swiperow:has-text("rb${s}")`, { button: 'right' });
  await A.click('.rowmenu button:has-text("Unarchive")');
  await A.waitForFunction(() => document.querySelectorAll('.convlist li.swiperow').length === 2 && !document.querySelector('.archrow, .archback'));
  check('unarchived', true);
  // Block asks first.
  await A.click(`.convlist li.swiperow:has-text("rb${s}")`, { button: 'right' });
  await A.click('.rowmenu button:has-text("Block")');
  await A.click('.modal.confirm button:has-text("Cancel")');
  await A.click(`.convlist li.swiperow:has-text("rb${s}")`, { button: 'right' });
  await A.click('.rowmenu button:has-text("Block")');
  await A.click('.modal.confirm button.dangerbtn');
  await A.waitForTimeout(500);
  await A.click(`.convlist li.swiperow:has-text("rb${s}")`, { button: 'right' });
  check('blocked: menu no longer offers Block', !(await A.textContent('.rowmenu')).includes('Block'));
  await A.keyboard.press('Escape'); await A.mouse.click(700, 400);
  // Phone: swipe left.
  await P.click('button[aria-label="Back"]');
  await swipe(P, '.convlist li.swiperow');
  await P.waitForSelector('.swiperow.swiped .swipeacts button.archive');
  await P.waitForTimeout(400); await P.screenshot({ path: '/tmp/e2e/archive-swipe.png' });
  check('swipe shows Block, Delete and Archive', (await P.$$eval('.swiperow.swiped .swipeacts button', (b) => b.map((x) => x.textContent).join())) === 'Block,Delete,Archive');
  await P.click('.swiperow.swiped .swipeacts button.archive');
  await P.waitForSelector('.convlist li.archrow');
  check('archived by swipe', (await P.$$('.convlist li.swiperow')).length === 0);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/archive-a.png' }); await P.screenshot({ path: '/tmp/e2e/archive-p.png' });
}
console.log('errors', errors);
await b.close();
