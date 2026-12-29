// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The coins on the other planet: ten lie there every day, the same for everybody; walking over one picks it up, the
// server counts it, it is gone for me and still lies there for another; a visitor with no account sees them too,
// is told how to collect them, and nothing about it is sent.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.COIN_SHOTS;
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const s = Date.now();
const until = (p, fn, arg, ms = 90000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const page = async (o = { viewport: { width: 1000, height: 700 } }) => { const p = await (await b.newContext(o)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const mk = async (name) => {
  const p = await page();
  await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=city-enter]');
  await until(p, () => document.querySelector('.city')?.dataset.city === 'ready', null, 150000);
  if (await p.$('button[name=citytold]')) await p.click('button[name=citytold]');
  return p;
};
const cross = (p) => p.evaluate(() => window.__city.walk(window.__city.portalAt().x, window.__city.portalAt().z)).then(() => until(p, () => document.querySelector('.city')?.dataset.where === 'planet'));
const left = (p) => p.evaluate(() => window.__city.world().coins.left());
const nearest = (l) => [...l].sort((a, c) => Math.hypot(a.x, a.z) - Math.hypot(c.x, c.z))[0];
const count = async (p) => (await db.query('SELECT n, found FROM coins WHERE user_id=$1', [await p.evaluate(() => window.capetown.me.id)])).rows[0];
try {
  const [A, B] = await Promise.all([mk('cpa'), mk('cpb')]);
  check('A and B come to the planet', (await Promise.all([cross(A), cross(B)])).every(Boolean));
  check('ten coins lie there, and the page says that none is found yet', await until(A, () => window.__city.world().coins.left().length === 10 && document.querySelector('[data-coins-found]')?.dataset.coinsFound === '0'));
  await until(B, () => window.__city.world().coins.left().length === 10);
  const la = await left(A), lb = await left(B), c = nearest(la);
  check('the same ten for both', JSON.stringify(la) === JSON.stringify(lb)); if (JSON.stringify(la) !== JSON.stringify(lb)) console.log(la.length, lb.length, JSON.stringify([la, lb]).slice(0, 900));
  if (SHOTS) { await A.evaluate((c) => window.__city.walk(c.x * 0.75, c.z * 0.75), c); await A.waitForTimeout(6000); await A.screenshot({ path: `${SHOTS}/planet-coin.png` }); }
  await A.evaluate((c) => window.__city.walk(c.x, c.z), c);
  check('walking over one picks it up', await until(A, () => document.querySelector('[data-coins-found]')?.dataset.coinsFound === '1') && await until(A, () => !!document.querySelector('.coinswon[data-won=coin]'), null, 5000));
  if (SHOTS) { await A.waitForTimeout(500); await A.screenshot({ path: `${SHOTS}/planet-found.png` }); }
  const row = await count(A);
  check('the server has counted that one', row.n === 1 && row.found === 1 << c.spot, JSON.stringify(row));
  check('it is gone for A and still lies there for B', (await left(A)).length === 9 && (await left(B)).length === 10 && (await count(B)).n === 0);
  await A.click('button[name=cityback]'); await until(A, () => document.querySelector('.city')?.dataset.where === 'village');
  check('in the village there is no count of coins', !(await A.$('[data-coins-found]')));
  check('coming back, nine lie there', await cross(A) && await until(A, () => window.__city.world().coins.left().length === 9 && document.querySelector('[data-coins-found]')?.dataset.coinsFound === '1'));
  // No connection: the coin stays where it is, and the page says so.
  await B.context().route('**/me/coins/find', (r) => r.abort());
  await B.evaluate((c) => window.__city.walk(c.x, c.z), c);
  check('a coin that could not be counted stays', await until(B, () => !!document.querySelector('[data-coins-said=later]')) && (await left(B)).length === 10);

  // ---------- somebody with no account ----------
  const G = await page(), sent = []; G.on('request', (q) => { if (/\/me\//.test(q.url())) sent.push(q.url()); });
  await G.goto(`${URL}/city/`);
  if (await until(G, () => document.querySelector('.city')?.dataset.city === 'ready', null, 60000)) { await G.click('button[name=cityalone]');
    await cross(G); await until(G, () => window.__city.world().coins.left().length === 10);
    check('a visitor sees the same ten, and no count', JSON.stringify(await left(G)) === JSON.stringify(la) && !(await G.$('[data-coins-found]')));
    await G.evaluate((c) => window.__city.walk(c.x, c.z), c);
    check('touching one says how to collect them', await until(G, () => /Sign in to GateCape/.test(document.querySelector('[data-coins-said=guest]')?.textContent ?? '')));
    check('and nothing is sent, and the coin stays', sent.length === 0 && (await left(G)).length === 10, sent.join());
  } else check('the public village opens', false, `${G.url()} ${(await G.textContent('body')).slice(0, 200)}`);
} catch (e) { ok = false; console.log('FAIL', e.stack); }
check('no errors on the pages', errors.length === 0, errors.join('\n'));
await b.close(); await db.end();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
