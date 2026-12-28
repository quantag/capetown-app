// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Long names, names without spaces and emoji names: nothing runs out of its box, no button is pushed out of a
// window, an emoji name gets a whole emoji as its avatar letter. And Escape closes the window or menu on top.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
// Signs in, then gives the account its display name the way a Google account would bring it.
async function user(email, name, viewport) {
  const p = await (await b.newContext({ viewport })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  await fetch(`${API}/auth/dev`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, name }) });
  await p.reload(); await p.waitForSelector('.sidebar');
  return p;
}
const LONG = 'Wolfeschlegelsteinhausenbergerdorffvoralternwarengewissenhaft';
const inside = (p, inner, outer) => p.evaluate(([i, o]) => { const a = document.querySelector(i)?.getBoundingClientRect(), c = document.querySelector(o)?.getBoundingClientRect(); return !!a && !!c && a.width > 0 && a.left >= c.left - 1 && a.right <= c.right + 1 && a.right <= innerWidth + 1; }, [inner, outer]);
try {
  const A = await user(`lna${s}@x.com`, 'Bartholomew Christopherson-Featherstonehaugh the Second', { width: 1100, height: 640 });
  const B = await user(`lnb${s}@x.com`, LONG, { width: 800, height: 600 });
  const C = await user(`lnc${s}@x.com`, '😀😀😀😀😀😀😀😀', { width: 800, height: 600 });
  const ids = [await B.evaluate(() => window.capetown.me.id), await C.evaluate(() => window.capetown.me.id)];
  await A.evaluate((ids) => window.capetown.directory(ids), ids);
  await A.evaluate(([ids, t]) => window.capetown.createConversation('group', ids, t), [ids, 'Groupwithaverylongnamewithoutanyspacesatallinsideitsname']);
  await B.waitForSelector('.convlist li.swiperow', { timeout: 20000 }); await B.click('.convlist li.swiperow'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hello from the long name'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  // A private profile is named in a group once its owner has written there.
  await C.waitForSelector('.convlist li.swiperow', { timeout: 20000 }); await C.click('.convlist li.swiperow'); await C.waitForSelector('.composer textarea');
  await C.fill('.composer textarea', 'hi'); await C.waitForTimeout(100); await C.keyboard.press('Enter'); await C.waitForSelector('.bubble:has-text("hi")');
  for (const [label, size] of [['computer', { width: 1100, height: 640 }], ['phone', { width: 390, height: 700 }]]) {
    await A.setViewportSize(size); await A.reload(); await A.waitForSelector('.sidebar');
    // The menu: the name and the address stay inside, the accounts arrow too.
    if (label === 'computer') {
      await A.click('button[title="Menu"]'); await A.waitForSelector('.menu .menuhead');
      check(`${label}: menu head keeps the long name inside`, await inside(A, '.menu .menuhead .mename b', '.menu') && await inside(A, '.menu .menuhead .meline', '.menu') && await inside(A, '.menu .acctarrow', '.menu'));
      await A.keyboard.press('Escape'); await A.waitForSelector('.menu', { state: 'detached', timeout: 3000 }).then(() => check('Escape closes the menu', true), () => check('Escape closes the menu', false));
    }
    await A.click('.convlist li.swiperow:has-text("Groupwith")'); await A.waitForSelector('.bubble:has-text("hello from the long name")', { timeout: 20000 });
    check(`${label}: a long sender name stays inside the message`, await inside(A, '.bubble .author', '.bubble'));
    await A.click('.chathead .title'); await A.waitForSelector('.modal ul.members li');
    check(`${label}: the close button of the group window is reachable`, await inside(A, '.modal header button', '.modal'));
    const rows = await A.evaluate(() => [...document.querySelectorAll('.modal ul.members li')].map((li) => { const r = li.getBoundingClientRect(), m = document.querySelector('.modal').getBoundingClientRect(); const btn = li.querySelector('button[name=removemember]')?.getBoundingClientRect(); return { h: r.height, ok: r.right <= m.right + 1 && (!btn || btn.right <= m.right + 1) }; }));
    check(`${label}: member rows stay inside and are not stretched by a long name`, rows.length === 3 && rows.every((r) => r.ok && r.h <= 64));
    const letters = await A.evaluate(() => [...document.querySelectorAll('.modal ul.members .avatar')].map((a) => a.textContent));
    check(`${label}: an emoji name has a whole emoji as avatar letter`, letters.includes('😀') && !letters.some((t) => /\uFFFD|[\uD800-\uDBFF]$|^[\uDC00-\uDFFF]/.test(t)));
    await A.screenshot({ path: `/tmp/e2e/long-names-${label}.png` });
    await A.keyboard.press('Escape'); await A.waitForSelector('.modal', { state: 'detached', timeout: 3000 }).then(() => check(`${label}: Escape closes the window`, true), () => check(`${label}: Escape closes the window`, false));
    // The profile of the person with the long name.
    await A.click('.bubble .author'); await A.waitForSelector('.hero h2');
    check(`${label}: the name in the profile stays inside`, await A.evaluate(() => { const h = document.querySelector('.hero h2').getBoundingClientRect(); return h.left >= 0 && h.right <= innerWidth + 1; }));
    await A.keyboard.press('Escape'); await A.waitForTimeout(300);
    check(`${label}: Escape closes the profile`, !(await A.$('.hero h2')));
  }
  // A phone held sideways: the main menu and the call menu fit the window and every row can be reached.
  await A.setViewportSize({ width: 700, height: 360 }); await A.reload(); await A.waitForSelector('.sidebar');
  const reach = (sel, last) => A.evaluate(([sel, last]) => { const m = document.querySelector(sel); if (!m) return 'no menu'; const r = m.getBoundingClientRect(); if (r.bottom > innerHeight + 1 || r.top < -1) return `menu ${Math.round(r.top)}..${Math.round(r.bottom)} of ${innerHeight}`; const row = [...m.querySelectorAll('button')].find((x) => x.textContent.includes(last)); if (!row) return 'no row'; row.scrollIntoView({ block: 'nearest' }); const q = row.getBoundingClientRect(); const top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return row.contains(top) || top === row ? 'ok' : 'covered by ' + (top?.className || top?.tagName); }, [sel, last]);
  await A.click('button[title="Menu"]'); await A.waitForSelector('.menu .nightrow');
  const m1 = await reach('.menuwrap .menu', 'Night Mode'); console.log('  main menu', m1);
  check('low window: the last row of the main menu can be reached', m1 === 'ok');
  await A.screenshot({ path: '/tmp/e2e/low-menu.png' });
  await A.keyboard.press('Escape');
  await A.click('.convlist li.swiperow:has-text("Groupwith")'); await A.waitForSelector('.chathead button[title="Voice call"]');
  await A.click('.chathead button[title="Voice call"]', { button: 'right' }); await A.waitForSelector('.menu.callmenu');
  const m2 = await reach('.menu.callmenu', 'Schedule call'); console.log('  call menu', m2);
  check('low window: the last row of the call menu can be reached', m2 === 'ok');
  await A.keyboard.press('Escape');
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
