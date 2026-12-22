// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The group window in a low window and on a phone: the member list and the list under "Add members" keep a
// usable height and the window scrolls as a whole (they used to be squeezed to a few pixels).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
async function user(email, viewport) { const p = await (await b.newContext({ viewport })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
try {
  const A = await user(`gia${s}@x.com`, { width: 1100, height: 520 });
  const others = [];
  for (const n of ['b', 'c']) { const P = await user(`gi${n}${s}@x.com`, { width: 800, height: 600 }); others.push(await P.evaluate(() => window.capetown.me.id)); }
  await A.evaluate((ids) => window.capetown.directory(ids), others);
  const id = await A.evaluate((ids) => window.capetown.createConversation('group', ids, 'Fit group'), others);
  for (const [name, size] of [['low window', { width: 1100, height: 520 }], ['phone', { width: 390, height: 700 }], ['phone lying down', { width: 700, height: 360 }]]) {
    await A.setViewportSize(size);
    await A.evaluate((id) => window.capetown.setOpenConversation && null, id);
    if (await A.$('.modal')) { await A.keyboard.press('Escape'); await A.click('.modal header button').catch(() => {}); }
    if (!(await A.$('.chathead'))) await A.click('.convlist li:has-text("Fit group")');
    await A.click('.chathead .title'); await A.waitForSelector('.modal ul.members li');
    const m = await A.evaluate(() => { const body = document.querySelector('.modal .body'), ul = body.querySelector('ul.members'), rows = [...ul.querySelectorAll('li')]; const pl = body.querySelector('.peoplelist'); return { ul: ul.getBoundingClientRect().height, row: rows[0].getBoundingClientRect().height, n: rows.length, scrolls: body.scrollHeight >= body.clientHeight, people: pl ? pl.getBoundingClientRect().height : null, peopleRows: pl ? pl.children.length : 0 }; });
    console.log(' ', name, JSON.stringify(m));
    check(`${name}: the member list is not squeezed`, m.ul >= Math.min(260, m.row * m.n) - 2 && m.row >= 24);
    if (m.people !== null && m.peopleRows) check(`${name}: the list for adding people is not squeezed`, m.people >= 36);
    await A.screenshot({ path: `/tmp/e2e/group-info-${size.width}.png` });
    await A.click('.modal header button');
  }
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
