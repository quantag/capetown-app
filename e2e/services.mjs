// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Services offered and needed, and Open to work: only on a public profile, shown and searchable in Browse People,
// erased when the profile goes private.
import { createRequire } from 'node:module';
import { backToChats, menu, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
async function mk(tag) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  const email = `${tag}${s}@x.com`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return { p, email, name: `${tag}${s}`, id: (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id };
}
const call = (u, method, path, body) => u.p.evaluate(async ([api, method, path, body]) => {
  const r = await fetch(api + path, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.text() };
}, [API, method, path, body]);
const row = (p, name) => `.browse li:has-text("@${name}")`;
try {
  const A = await mk('sva'), B = await mk('svb'), C = await mk('svc');
  await settingsPage(B.p, 'My Profile');
  check('a private profile is told that services need a public one', /part of a public profile/.test(await B.p.textContent('.settings')) && !(await B.p.$('.svcform')));
  check('the server refuses services on a private profile', (await call(B, 'POST', '/me/services', { offers: ['Web design'], needs: [], openToWork: true })).status === 400);
  for (const u of [B, C]) await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [u.id, u.name]);
  await B.p.reload(); await B.p.waitForSelector('.sidebar'); await settingsPage(B.p, 'My Profile');
  await B.p.waitForSelector('.svcform');
  await B.p.check('input[name=opentowork]');
  await B.p.fill('input[name=offers-new]', 'Web design'); await B.p.click('button[name=offers-add]');
  await B.p.fill('input[name=offers-new]', 'Event photos'); await B.p.click('button[name=offers-add]');
  await B.p.fill('input[name=needs-new]', 'Wedding photographer'); await B.p.click('button[name=needs-add]');
  check('the form says plainly that this is public and readable by the server', /not encrypted/.test(await B.p.textContent('.settings')) && /the server can read it/.test(await B.p.textContent('.settings')));
  await B.p.click('button[name=saveservices]');
  await B.p.waitForFunction(() => document.querySelector('button[name=saveservices]')?.textContent === 'Saved');
  await B.p.locator('.svcform').scrollIntoViewIfNeeded();
  await B.p.screenshot({ path: '/mnt/project-files/capetown/redesign/services-edit.png' }).catch(() => {});
  const stored = (await db.query('SELECT offers, needs, open_to_work FROM users WHERE id=$1', [B.id])).rows[0];
  check('saved', stored.open_to_work === true && stored.offers.join() === 'Web design,Event photos' && stored.needs.join() === 'Wedding photographer');
  await call(C, 'POST', '/me/services', { offers: ['Bookkeeping'], needs: [], openToWork: false });

  // Browse People: search and filters
  await menu(A.p, 'Browse People');
  await A.p.fill('.modal input', 'web des');
  await A.p.waitForSelector(row(A.p, B.name), { timeout: 8000 });
  const line = await A.p.textContent(row(A.p, B.name));
  check('found by what they offer, with the lists on the row', /Open to work/.test(line) && /Web design/.test(line) && /Wedding photographer/.test(line));
  await A.p.screenshot({ path: '/mnt/project-files/capetown/redesign/services-browse.png' }).catch(() => {});
  await A.p.click('button[name=show-needs]'); await A.p.fill('.modal input', 'photographer');
  await A.p.waitForSelector(row(A.p, B.name), { timeout: 8000 });
  check('"Looking for" finds what they need', true);
  await A.p.click('button[name=show-offers]'); await A.p.waitForTimeout(900);
  check('"Offering" does not match a need', !(await A.p.$(row(A.p, B.name))));
  await A.p.fill('.modal input', `sv`); await A.p.click('button[name=show-work]');
  await A.p.waitForSelector(row(A.p, B.name), { timeout: 8000 }); await A.p.waitForTimeout(500);
  check('"Open to work" lists only those who said so', !(await A.p.$(row(A.p, C.name))));
  await A.p.click(`${row(A.p, B.name)} .memberlink`);
  await A.p.waitForSelector('.profileservices .chip.work', { timeout: 8000 });
  check('the profile card shows the lists', /Event photos/.test(await A.p.textContent('.profileservices')));
  await A.p.screenshot({ path: '/mnt/project-files/capetown/redesign/services-profile.png' }).catch(() => {});

  // Limits, and what happens when the profile stops being public
  const long = await call(B, 'POST', '/me/services', { offers: ['x'.repeat(61)], needs: [], openToWork: false });
  const many = await call(B, 'POST', '/me/services', { offers: Array.from({ length: 9 }, (_, i) => `thing ${i}`), needs: [], openToWork: false });
  check('long lines and long lists are refused', long.status === 400 && many.status === 400);
  const tidy = JSON.parse((await call(B, 'POST', '/me/services', { offers: ['  Web   design ', 'web design', 'Line\nbreak'], needs: [], openToWork: true })).body);
  check('text is tidied and doubles are dropped', tidy.offers.length === 2 && tidy.offers.includes('Line break'));
  check('a private account shows nothing through the profile address', JSON.parse((await call(B, 'GET', `/users/${A.id}/services`)).body).offers.length === 0);
  await db.query('UPDATE users SET unlisted=true WHERE id=$1', [B.id]);
  check('a profile removed from Browse cannot fill the lists', /not listed/.test((await call(B, 'POST', '/me/services', { offers: ['Web design'], needs: [], openToWork: false })).body));
  await db.query('UPDATE users SET unlisted=false WHERE id=$1', [B.id]);
  await call(B, 'POST', '/me/public', { public: false });
  const after = (await db.query('SELECT offers, needs, open_to_work FROM users WHERE id=$1', [B.id])).rows[0];
  check('going private erases the lists on the server', after.offers.length === 0 && after.needs.length === 0 && after.open_to_work === false);
  await call(C, 'POST', '/me/username', { username: null });
  check('removing the @username erases them too', (await db.query('SELECT offers FROM users WHERE id=$1', [C.id])).rows[0].offers.length === 0);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/services-fail-${i}.png` }); }
console.log('errors', errors);
await b.close(); await db.end();
