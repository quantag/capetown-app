// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The public halls of fame on the games pages: /games/fame/ names the champion of every game and /games/fame/<id>/
// shows one game's table, for a visitor with no account. Only people who agreed to be on the web are there (a
// person who joined before the page existed is asked first), and the server gives out names and numbers only.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = '/mnt/project-files/capetown/fame';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
async function mk(tag) {
  const p = await (await b.newContext({ viewport: { width: 1100, height: 800 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  const email = `${tag}${s}@x.com`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return { p, id: (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id };
}
const call = async (u, method, path, body) => {
  const r = await u.p.evaluate(async ([api, method, path, body]) => {
    const r = await fetch(api + path, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, text: await r.text() };
  }, [API, method, path, body]);
  let json = {}; try { json = JSON.parse(r.text); } catch { /* not JSON */ }
  return { ...r, json };
};
let refN = 0; const ref = () => (Date.now().toString(16) + String(refN++).padStart(4, '0')).padStart(16, '0').slice(-16);
const run = (u, game, opt, v) => call(u, 'POST', '/fame/run', { game, opt, v, ref: ref() });
// What anyone gets, with no account.
const open = async () => { const r = await fetch(`${API}/fame/public`); return { status: r.status, cache: r.headers.get('cache-control'), text: await r.text() }; };
const tables = async () => JSON.parse((await open()).text).tables;
const apps = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); await p.waitForSelector('.apps button[name=app-fame]'); };
try {
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  await db.query(`DELETE FROM fame_runs WHERE game IN ('python', 'mines')`); await db.query(`DELETE FROM fame_scores WHERE game = 'crates'`); // the local database keeps earlier runs
  const A = await mk('fsa'), B = await mk('fsb');
  const an = `Ann ${s % 100000}`, bn = `Bob ${s % 100000}`;

  // A joined with an app from before the public page (it sends the name only): listed in the app, not on the web.
  check('joining the old way leaves the web off', (await call(A, 'POST', '/fame/me', { name: an })).json.web === false && (await call(A, 'GET', '/fame/me')).json.web === false);
  await run(A, 'python', '', 300); await run(A, 'mines', 'medium', 95); await call(A, 'POST', '/fame/score', { game: 'crates', opt: '', v: 7 });
  check('the app shows the row to people who are signed in', (await call(B, 'GET', '/fame/top?game=python')).json.rows.some((r) => r.name === an));
  check('who is not signed in cannot read the app\'s tables', (await fetch(`${API}/fame/top?game=python`)).status === 401);
  // B joins with the words that say the tables are public (the app of today).
  check('joining now puts the rows on the web', (await call(B, 'POST', '/fame/me', { name: bn, web: true })).json.web === true);
  await run(B, 'python', '', 200);
  await call(B, 'POST', '/fame/web', { on: true }); // any change of who is shown makes the public answer anew
  let t = await tables();
  check('the public answer has every table', Object.keys(t).length === 59 && Array.isArray(t['chess/']) && Array.isArray(t['salvo/hard']));
  check('it leaves out who was not asked', JSON.stringify(t['python/']) === JSON.stringify([{ name: bn, v: 200 }]) && t['mines/medium'].length === 0 && t['crates/'].length === 0);
  const raw = await open();
  check('it carries names and numbers only, and may be kept for half a minute', raw.status === 200 && /max-age=30/.test(raw.cache) && !raw.text.includes(A.id) && !raw.text.includes(B.id) && !/"(id|me|at|user_id|email|username)"/.test(raw.text));

  // A is asked in the hall of fame, and says yes.
  await A.p.reload(); await A.p.waitForSelector('.sidebar'); // the app learns at its start that this account is listed
  await apps(A.p); await A.p.click('.apps button[name=app-fame]');
  await A.p.waitForSelector('.fame [data-fame-web=off]');
  check('a person from before is told about the web page and asked', /public web page/.test(await A.p.textContent('.fame [data-fame-web]')) && /not on it unless you say so/.test(await A.p.textContent('.fame [data-fame-web]')));
  await A.p.screenshot({ path: `${SHOTS}/web-ask.png` }).catch(() => {});
  await A.p.click('.fame button[name=fame-web-on]');
  await A.p.waitForSelector('.fame [data-fame-web=on]');
  t = await tables();
  check('after the yes the rows are public, best first', JSON.stringify(t['python/']) === JSON.stringify([{ name: an, v: 300 }, { name: bn, v: 200 }]) && t['mines/medium'][0]?.v === 95 && t['crates/'][0]?.v === 7);
  // Someone new who joins in the app is told that the tables are public.
  const C = await mk('fsc');
  await apps(C.p); await C.p.click('.apps button[name=app-fame]'); await C.p.waitForSelector('.fame input[name=fame-name]');
  check('the join words say that the tables are public on the web', /anyone on the web, with no account/.test(await C.p.textContent('.fame .famejoin')));
  await C.p.fill('.fame input[name=fame-name]', `Cy ${s % 100000}`); await C.p.click('.fame button[name=fame-join]');
  await C.p.waitForSelector('.fame [data-fame-web=on]');
  check('joining in the app of today is on the web', (await db.query('SELECT fame_public FROM users WHERE id=$1', [C.id])).rows[0].fame_public === true);

  // A visitor with no account.
  for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, hasTouch: name === 'phone' });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    // The steps of a visit are told with no sign of who it is (e2e/analytics.mjs looks at them).
    const asked = []; p.on('request', (r) => { if (!r.url().startsWith(URL) && !r.url().startsWith('data:') && !(r.method() === 'POST' && r.url() === `${API}/visit` && !r.headers().authorization && !r.headers().cookie)) asked.push(`${r.method()} ${r.url()}`); });
    await p.goto(`${URL}/games/`); await p.waitForSelector('a.gplay[data-game]');
    check(`${name}: the games list asks the server nothing`, asked.length === 0);
    await p.click('.ghero a[data-nav-fame]');
    await p.waitForSelector('[data-fame-site=all] [data-fame-card=python] .fchamp b');
    check(`${name}: the halls open from the games page under their own address`, new globalThis.URL(p.url()).pathname === '/games/fame/' && /^Halls of fame/.test(await p.title()) && (await p.locator('[data-fame-card]').count()) === 34);
    check(`${name}: the champion of each game is named`, (await p.textContent('[data-fame-card=python] .fchamp')).includes(an) && (await p.textContent('[data-fame-card=python] .fchamp .res')) === '300' && /No champion yet/.test(await p.textContent('[data-fame-card=mines] [data-fame-champ=small]')) && (await p.textContent('[data-fame-card=mines] [data-fame-champ=medium]')).includes('1:35'));
    check(`${name}: nothing sideways`, await p.evaluate(() => document.querySelector('.gsite').scrollWidth <= innerWidth));
    await p.screenshot({ path: `${SHOTS}/web-halls-${name}.png` }).catch(() => {});
    await p.click('[data-fame-card=python]');
    await p.waitForSelector('[data-fame-site=python] .famelist li');
    const rows = await p.$$eval('[data-fame-site=python] .famelist li', (ls) => ls.map((l) => `${l.querySelector('.place').textContent} ${l.querySelector('.who').textContent} ${l.querySelector('.res').textContent}`));
    check(`${name}: a game's table under its own address`, new globalThis.URL(p.url()).pathname === '/games/fame/python/' && /^Snake hall of fame/.test(await p.title()) && rows[0] === `1 ${an} 300` && rows[1] === `2 ${bn} 200`);
    await p.screenshot({ path: `${SHOTS}/web-table-${name}.png` }).catch(() => {});
    check(`${name}: the only thing asked of the server is the public tables, with no sign of who asks`, asked.length >= 1 && asked.every((a) => a === `GET ${API}/fame/public`));
    // A direct link to a level.
    await p.goto(`${URL}/games/fame/mines/?level=medium`);
    await p.waitForSelector('[data-fame-site=mines][data-fame-opt=medium] .famelist li');
    check(`${name}: a direct link opens the level it names`, (await p.textContent('[data-fame-site=mines] .famelist li .res')) === '1:35' && (await p.getAttribute('button[name=fame-opt-medium]', 'aria-checked')) === 'true');
    await p.click('button[name=fame-opt-small]'); await p.waitForSelector('[data-fame-site=mines] [data-fame-empty]');
    check(`${name}: another level, and the address follows`, new globalThis.URL(p.url()).search === '' && new globalThis.URL(p.url()).pathname === '/games/fame/mines/');
    await p.click('button[name=fame-opt-large]');
    check(`${name}: the level is in the address`, new globalThis.URL(p.url()).search === '?level=large');
    await p.click('[data-fame-play]'); await p.waitForSelector('.gamemodal.mines');
    check(`${name}: from the table to the game`, new globalThis.URL(p.url()).pathname === '/games/mines/');
    check(`${name}: the game has a cup that leads to its table`, (await p.getAttribute('.gamemodal.mines a[data-fame-site-link]', 'href')) === '/games/fame/mines/');
    await p.goBack(); await p.waitForSelector('[data-fame-site=mines]');
    check(`${name}: back returns to the table`, new globalThis.URL(p.url()).pathname === '/games/fame/mines/');
    await ctx.close();
  }
  // Without scripts every address has its own title and its own address for search engines; the sitemap lists them.
  const ctx0 = await b.newContext({ javaScriptEnabled: false }); const rawp = await ctx0.newPage();
  await rawp.goto(`${URL}/games/fame/`);
  check('the halls page without scripts', /^Halls of fame/.test(await rawp.title()) && (await rawp.getAttribute('link[rel=canonical]', 'href')).endsWith('/apps/games/fame/') && (await rawp.locator('.gseo a[href^="/games/fame/"]').count()) >= 18);
  await rawp.goto(`${URL}/games/fame/chess/`);
  check('a table page without scripts', /^Chess hall of fame/.test(await rawp.title()) && (await rawp.getAttribute('link[rel=canonical]', 'href')).endsWith('/apps/games/fame/chess/') && (await rawp.textContent('h1')) === 'Chess: hall of fame');
  const map = await (await ctx0.request.get(`${URL}/sitemap.xml`)).text();
  check('the sitemap lists the halls', map.includes('/apps/games/fame/</loc>') && map.includes('/apps/games/fame/artillery/</loc>'));
  await ctx0.close();

  // Hiding and leaving take a person off the server's public answer at once.
  await A.p.click('.fame button[name=fame-web-off]'); await A.p.waitForSelector('.fame [data-fame-web=off]');
  t = await tables();
  check('hidden: off the web at once, still in the app', JSON.stringify(t['python/']) === JSON.stringify([{ name: bn, v: 200 }]) && (await call(B, 'GET', '/fame/top?game=python')).json.rows.some((r) => r.name === an));
  check('a change of name keeps the choice', (await call(A, 'POST', '/fame/me', { name: `${an} x` })).json.web === false && (await call(B, 'POST', '/fame/me', { name: `${bn} x` })).json.web === true);
  await call(B, 'DELETE', '/fame/me');
  t = await tables();
  check('left: gone from the web', t['python/'].length === 0 && (await db.query('SELECT fame_public FROM users WHERE id=$1', [B.id])).rows[0].fame_public === false);
  check('joining again the old way does not bring the web back', (await call(B, 'POST', '/fame/me', { name: bn })).json.web === false);
  check('who is not listed cannot switch the web on', (await call(await mk('fsd'), 'POST', '/fame/web', { on: true })).json.code === 'not_joined');
  check('the public address takes no writes', (await fetch(`${API}/fame/public`, { method: 'POST' })).status === 404);
  // Too many reads from one address are slowed down.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  let n = 0; while (n < 80 && (await fetch(`${API}/fame/public`)).status === 200) n++;
  check('reads are limited per address', n === 60);
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
} catch (e) { console.log('FAIL', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
