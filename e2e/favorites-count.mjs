// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// How many people have an app in Favorites: one account counts once, whoever says no is not counted, nothing of an
// account stays after it, the public number changes once a day, and the page of an app shows it.
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080', SHOTS = process.env.FAVORITES_SHOTS;
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise((r) => setTimeout(r, 200)); } return false; };
const mk = async (tag) => {
  const p = await (await b.newContext({ viewport: { width: 1100, height: 800 } })).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message));
  const email = `${tag}${s}\x40x.com`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return { p, id: (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id };
};
const call = (u, method, path, body, headers = {}) => u.p.evaluate(async ([url, method, body, headers]) => {
  const r = await fetch(url, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [API + path, method, body, headers]);
const put = (u, ...apps) => call(u, 'PUT', '/me/favorites', { apps });
// Other tests give stars at the same time, so what is counted here are two apps of the lists that no other test stars.
const X = 't:tuner', Y = 't:math';
const stars = async (app) => (await db.query('SELECT count(*)::int AS n FROM app_stars WHERE app=$1', [app])).rows[0].n;
const total = async () => (await (await fetch(`${API}/favorites`)).json()).apps;
const nextDay = () => db.query('DELETE FROM app_stars_day');

try {
  const A = await mk('fca'), B = await mk('fcb'), x0 = await stars(X), y0 = await stars(Y);
  await A.p.click('button[title="Menu"]'); await A.p.click('.menu button[name=menuapps]'); await A.p.click('button[name=folder-music]'); await A.p.click('button[name=star-t-tuner]');
  check('a star is told to the server some seconds later', await until(async () => (await stars(X)) === x0 + 1));
  check('the same star of a second device counts once', (await put(A, X)).body.kept === true && (await stars(X)) === x0 + 1);
  await put(B, X, Y, 't:nonsense', 't:pc');
  check('another person counts too; what is no app, and an app of the admin, does not', (await stars(X)) === x0 + 2 && (await stars(Y)) === y0 + 1 && (await stars('t:nonsense')) === 0 && (await stars('t:pc')) === 0);
  const row = (await db.query('SELECT * FROM app_stars WHERE app=$1', [Y])).rows.at(-1);
  check('a row is the app, a mark and the name of the key', Object.keys(row).join() === 'app,mark,key' && !JSON.stringify(row).includes(B.id));
  await nextDay();
  check('the public number', (await total())[X] === x0 + 2 && !('t:nonsense' in (await total())));
  await put(B, Y);
  check('a star taken off is gone, and the number of the day stays', (await stars(X)) === x0 + 1 && (await total())[X] === x0 + 2);
  await nextDay(); check('the next day has the new one', (await total())[X] === x0 + 1);

  await put(B, X, Y); await nextDay();
  const V = await (await b.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 })).newPage(); V.on('pageerror', (e) => errors.push(e.message));
  let sent; V.on('request', (r) => { if (r.url() === `${API}/favorites`) sent = r.headers(); });
  await V.goto(`${URL}/tools/tuner/`); await V.waitForSelector('[data-stars]');
  check('the page of an app shows it, asked for by nobody', (await V.textContent('[data-stars]')) === `${x0 + 2} people have this in Favorites` && !sent.authorization && !sent.cookie, await V.textContent('[data-stars]'));
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/page-desktop.png` });

  check('signed out: refused', (await fetch(`${API}/me/favorites`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"apps":[]}' })).status === 401);
  check('nonsense: refused', (await call(A, 'PUT', '/me/favorites', { apps: 'x' })).status === 400);

  // App Use switched off: the marks go, and nothing is taken any more, whatever an app sends.
  await call(B, 'PUT', '/me/app-use/choice', { yes: false });
  check('App Use switched off deletes the stars', (await stars(X)) === x0 + 1 && (await stars(Y)) === y0);
  check('and none is taken', (await put(B, X, Y)).body.kept === false && (await stars(Y)) === y0);
  // And the app itself sends nothing then, also after a new start.
  const sentPut = []; A.p.on('request', (r) => { if (r.url() === `${API}/me/favorites` && r.method() === 'PUT') sentPut.push(r.postData()); });
  await call(A, 'PUT', '/me/app-use/choice', { yes: false });
  await A.p.evaluate(() => localStorage.removeItem('capetown.favorites.told')); await A.p.reload(); await A.p.waitForSelector('.sidebar'); await A.p.waitForTimeout(11000);
  check('switched off, the app sends no list', sentPut.length === 0, sentPut.join());
  await call(A, 'PUT', '/me/app-use/choice', { yes: true }); await A.p.reload(); await A.p.waitForSelector('.sidebar');
  check('switched on again, it sends it at the next start', await until(async () => sentPut.length === 1 && (await stars(X)) === x0 + 1), sentPut.join());
  await call(B, 'PUT', '/me/app-use/choice', { yes: true }); await put(B, X, Y);
  check('switched on again they count', (await stars(Y)) === y0 + 1);

  const C = await mk('fcc');
  await db.query("UPDATE sign_ins SET kind='passkey' WHERE user_id=$1", [C.id]);
  check('a new account of our own is not counted in its first days', (await put(C, Y)).body.kept === false && (await stars(Y)) === y0 + 1);
  await db.query("UPDATE sign_ins SET kind='google' WHERE user_id=$1", [C.id]); await put(C, Y);
  // A star of an app that was taken out of the list since then.
  const h = (k, t) => createHmac('sha256', k).update(t).digest(), key = h(process.env.LIVEKIT_API_SECRET ?? 'secret', 'capetown app stars');
  await db.query('INSERT INTO app_stars (app, mark, key) VALUES ($1, $2, $3)', ['t:gone', h(key, `${C.id} t:gone`), h(key, 'id').toString('hex').slice(0, 12)]);
  await db.query('UPDATE users SET suspended_until=now() + interval \'1 day\' WHERE id=$1', [C.id]);
  check('a suspended account adds nothing', (await put(C, X, Y)).body?.kept !== true && (await stars(X)) === x0 + 2);
  await db.query('UPDATE users SET suspended_until=NULL WHERE id=$1', [C.id]);
  check('deleting the account deletes its stars', (await call(C, 'DELETE', '/me', { confirm: 'DELETE' })).status === 200 && (await stars(Y)) === y0 + 1 && (await stars('t:gone')) === 0);

  // Rows of another key are not counted.
  await db.query("INSERT INTO app_stars (app, mark, key) VALUES ($1, decode(md5($2), 'hex'), 'another')", [Y, String(s)]); await nextDay();
  check('marks of another key are not counted', (await total())[Y] === y0 + 1);
  await db.query("DELETE FROM app_stars WHERE key='another'"); await nextDay();
} catch (e) { ok = false; console.log('FAIL', e.message); }
if (errors.length) { ok = false; console.log('page errors:', errors.join(' | ')); }
await b.close(); await db.end();
console.log(ok ? 'favorites-count: all pass' : 'favorites-count: FAILED');
process.exit(ok ? 0 : 1);
