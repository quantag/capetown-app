// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// App use: which apps an account opens, when and about how long. The app does not announce it; everybody sees their own
// list in Settings and can switch it off, which deletes it; the admin reads it by person in Analytics. Needs APP_USE=1 and
// VISITS=1 (run-all.sh sets them) and no LiveKit.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const one = async (q, a = []) => (await db.query(q, a)).rows[0];
const SERVER = fileURLToPath(new globalThis.URL('../apps/server', import.meta.url));
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
async function mk(tag, withAuth, gpc = false) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36 U${s}${tag}` });
  if (gpc) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  const p = await ctx.newPage(); p.told = []; p.on('request', (r) => { if (r.url().includes('/me/app-use') && r.method() === 'POST') p.told.push(r.postData()); }); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  if (withAuth) {
    const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  }
  const email = `${tag}${s}@x.com`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  const { id } = await one('SELECT id FROM users WHERE email=$1', [email]);
  await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [id, `${tag}${s}`]);
  return { p, id, name: `${tag}${s}` };
}
const call = (u, path, method = 'GET', body) => u.p.evaluate(async ([api, path, method, body]) => {
  const r = await fetch(api + path, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [API, path, method, body]);
const settings = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.waitForSelector('.settings'); };
const addPasskey = async (p) => {
  await settings(p); await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("Passkeys")');
  await p.fill('input[name=passkeyname]', 'Test key'); await p.click('.passkeys button:has-text("Add a passkey")');
  await p.click('.modal.confirm button:has-text("Continue")'); await p.waitForSelector('.codelist', { timeout: 15000 });
  await p.click('.modal.codes button:has-text("I saved them")'); await p.waitForSelector('.passkey:has-text("Test key")');
};
const apps = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); };
const closeWin = async (p) => { await p.click('.backdrop.top .modal header button[aria-label=Close]'); };
const until = async (f, ms = 8000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 150)); } };
const rows = async (q, a = []) => (await db.query(q, a)).rows;
const kept = async (id) => [...await rows('SELECT app FROM app_use WHERE user_id=$1', [id]), ...await rows('SELECT app FROM app_opens WHERE user_id=$1', [id])].map((r) => r.app);
const opensOf = (id) => rows('SELECT n, app, at, long FROM app_opens WHERE user_id=$1 ORDER BY day, n', [id]);
const home = async (p) => { await p.goto(URL + '/app'); await p.waitForSelector('.sidebar'); };
const mines = async (p) => { await apps(p); await p.click('button[name=folder-games]'); await p.click('button[name=sub-all]'); await p.click('.apps button[name=app-mines]'); await p.waitForSelector('.mines .mfc', { timeout: 20000 }); };
const own = async (p) => { await home(p); await settings(p); await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("App Use")'); await p.waitForSelector('button[name=appuse]'); };
const PATH = '/mod/admin/people-use';
try {
  const A = await mk('una', false);
  await apps(A.p); await A.p.waitForSelector('.appfolders');
  check('the app asks and says nothing', !/may GateCape see|administrator/i.test(await A.p.textContent('body')));
  await home(A.p); await mines(A.p);
  const first = await until(async () => (await opensOf(A.id))[0]);
  check('an opening is kept, to a quarter of an hour', first?.app === 'g:mines' && first.n === 1 && first.long === 0 && first.at.getTime() % 900_000 === 0 && Date.now() - first.at < 900_000 + 5000);
  check('its length only ever grows, in bands', (await call(A, '/me/app-use/long', 'POST', { app: 'g:mines', n: 1, long: 2 })).status === 204 && (await call(A, '/me/app-use/long', 'POST', { app: 'g:mines', n: 1, long: 1 })).status === 204 && (await opensOf(A.id))[0].long === 2);
  await call(A, '/me/app-use/long', 'POST', { app: 't:sheet', n: 1, long: 5 });
  check('and only for the app it was opened with', (await opensOf(A.id))[0].long === 2);

  // ---------- where people meet ----------
  const chess = await call(A, '/me/app-use', 'POST', { app: 'g:chess', several: false }), duel = await call(A, '/me/app-use', 'POST', { app: 'g:maze', several: true });
  const day = await rows("SELECT app, last_at FROM app_use WHERE user_id=$1 AND app IN ('g:chess','g:maze')", [A.id]);
  check('of games with others only the day is kept', chess.body.n === null && duel.body.n === null && day.length === 2 && day.every((r) => r.last_at.getTime() % 86_400_000 === 0) && !(await opensOf(A.id)).some((r) => /chess|maze/.test(r.app)));
  check('and the order shows no gap for them', (await call(A, '/me/app-use', 'POST', { app: 't:sheet', several: false })).body.n === 2);
  await call(A, '/me/app-use', 'POST', { app: 'g:somebody', several: false });
  check('an app that we do not have is not kept', !(await kept(A.id)).includes('g:somebody'));
  await db.query("INSERT INTO app_opens (user_id, day, n, app, at) SELECT $1, (now() AT TIME ZONE 'utc')::date, n, 'g:pit', date_bin('15 minutes', now(), '2001-01-01') FROM generate_series(3, 300) n", [A.id]);
  check('a day lists 300 openings at most', (await call(A, '/me/app-use', 'POST', { app: 't:sheet', several: false })).body.n === null && (await opensOf(A.id)).length === 300);
  await db.query("DELETE FROM app_opens WHERE app='g:pit' AND user_id=$1", [A.id]);

  const bare = (more, body) => A.p.evaluate(() => globalThis.capetown.session.token).then((t) => fetch(`${API}/me/app-use`, { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json', ...more }, body: JSON.stringify(body) }));
  check('a version that does not say whether others play is refused', (await bare({}, { app: 'g:mines' })).status === 400);
  check('the server itself keeps nothing of a browser that asks not to be tracked', (await (await bare({ 'sec-gpc': '1' }, { app: 't:math', several: false })).json()).n === null && !(await kept(A.id)).includes('t:math'));

  // A challenge, in the browser: its table, then the game itself within the same half minute.
  const D = await mk('dua', false), E = await mk('eve', false);
  await D.p.evaluate((id) => globalThis.capetown.createConversation('direct', [id]), E.id);
  await mines(D.p); await until(async () => (await opensOf(D.id)).length === 1);
  await db.query('DELETE FROM app_opens WHERE user_id=$1', [D.id]); await db.query('DELETE FROM app_use WHERE user_id=$1', [D.id]);
  await D.p.click('.mines button[name=mf-duel]'); await D.p.waitForSelector('[data-duelstart=mines]'); await D.p.waitForTimeout(500);
  check('the picker of a challenge is no opening', (await kept(D.id)).length === 0);
  await D.p.click('[data-duelstart] .picklist li'); await D.p.waitForSelector('.mines[data-duel=play]');
  check('a challenge is kept with its day alone, also right after the same game alone', (await until(async () => (await kept(D.id)).length === 1)) && (await opensOf(D.id)).length === 0 && (await rows('SELECT last_at FROM app_use WHERE user_id=$1', [D.id]))[0].last_at.getTime() % 86_400_000 === 0);
  await home(D.p); await db.query('DELETE FROM app_use WHERE user_id=$1', [D.id]);
  await apps(D.p); await D.p.click('button[name=folder-games]'); await D.p.click('button[name=sub-all]'); await D.p.click('.apps [data-duelrow=mines]'); await D.p.waitForSelector('[data-dueltable=mines]'); await D.p.waitForTimeout(800);
  check('nor is the table of one an opening', (await kept(D.id)).length === 0);

  // ---------- not joined to visits ----------
  const visits = await rows("SELECT 1 FROM information_schema.columns WHERE table_name LIKE 'visit%' AND column_name = 'user_id'");
  check('no visit names an account', visits.length === 0);
  const seen = async () => (await rows('SELECT count(*)::int AS n FROM visits'))[0].n;
  const post = (body) => fetch(`${API}/visit`, { method: 'POST', headers: { 'content-type': 'text/plain', 'user-agent': `Mozilla/5.0 (Windows NT 10.0) Chrome/140 V${s}` }, body: JSON.stringify(body) });
  const n0 = await seen();
  await post({ k: 'page', n: '/' });
  const n1 = await seen(); await post({ k: 'page', n: '@app', m: true });
  check('a visit is deleted when it turns out to be of somebody with an account', n1 === n0 + 1 && (await seen()) === n0);
  await post({ k: 'open', n: 't:math', m: true }); await post({ k: 'page', n: '/help/' });
  check('and does not begin again', (await seen()) === n0);

  // ---------- one's own list ----------
  await own(A.p); await A.p.waitForSelector('[data-use-open="g:mines"]');
  check('beside the switch: who sees it, and the way to the Privacy page', /administrator sees it with your name/.test(await A.p.textContent('.appuse')) && (await A.p.getAttribute('.appuse a', 'href')).endsWith('/privacy/#which-apps-you-open'));
  const mine = await A.p.textContent('[data-use-days]');
  check('everybody sees their own list', /Mines/.test(mine) && /5 to 15 min/.test(mine) && /about \d\d:\d\d/.test(mine) && /this dayChess/.test(mine), mine);
  if (process.env.USE_SHOTS) await A.p.screenshot({ path: `${process.env.USE_SHOTS}/mine.png` });

  // ---------- the admin ----------
  const G = await mk('gpc', false, true);
  await apps(G.p); await G.p.waitForSelector('.appfolders'); await home(G.p); await mines(G.p); await G.p.waitForTimeout(1000);
  check('a browser that asks not to be tracked sends nothing', G.p.told.length === 0 && (await kept(G.id)).length === 0);
  await own(G.p);
  check('and its switch is off', (await G.p.getAttribute('button[name=appuse]', 'aria-checked')) === 'false');
  await G.p.click('button[name=appuse]'); await G.p.waitForSelector('button[name=appuse][aria-checked=true]'); await home(G.p); await mines(G.p);
  check('until its person switches it on', !!(await until(async () => (await kept(G.id)).length)));
  const M = await mk('mia', true);
  check('nobody without a session, and no ordinary user, reads it', (await fetch(API + PATH)).status === 401 && (await call(A, PATH)).status === 404 && (await call(A, `${PATH}?user=${M.id}`)).status === 404);
  await addPasskey(M.p);
  await db.query("UPDATE users SET role='moderator' WHERE id=$1", [M.id]);
  check('nor does a moderator', (await call(M, PATH)).status === 404);
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@${M.name}`], { cwd: SERVER, env: process.env });
  await home(M.p); await apps(M.p); await M.p.click('button[name=folder-admin]'); await M.p.click('button[name=tool-analytics]'); await M.p.waitForSelector('[data-analytics]');
  await M.p.click('button[name=an-tab-people]'); await M.p.waitForSelector(`[data-use-person="${A.id}"]`, { timeout: 20000 });
  const line = await M.p.textContent(`[data-use-person="${A.id}"]`);
  check('People: who, their apps and how often', line.includes(A.name) && /Spreadsheet/.test(line) && /\d+ apps?, \d+ times?/.test(line), line);
  check('and how many switched it off', /^\d+$/.test(await M.p.textContent('[data-sum=use-off] b')));
  if (process.env.USE_SHOTS) await M.p.screenshot({ path: `${process.env.USE_SHOTS}/people.png` });
  await M.p.click(`[data-use-person="${A.id}"]`); await M.p.waitForSelector('[data-use-open="g:mines"]');
  if (process.env.USE_SHOTS) await M.p.screenshot({ path: `${process.env.USE_SHOTS}/person.png` });
  await M.p.click('button[name=ad-back]');
  await M.p.setViewportSize({ width: 390, height: 800 });
  check('fits a phone', await M.p.evaluate(() => { const e = document.querySelector('.admin .body'); return e.scrollWidth <= e.clientWidth + 1 && [...document.querySelectorAll('.adtabs button')].every((x) => x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().right <= x.parentElement.getBoundingClientRect().right); }));
  if (process.env.USE_SHOTS) await M.p.screenshot({ path: `${process.env.USE_SHOTS}/people-phone.png` });
  const all = await call(M, PATH);
  check('the answer holds no email', all.status === 200 && !/@x\.com/.test(JSON.stringify(all.body)));
  check('that the admin looked is in the staff log', (await rows("SELECT 1 FROM mod_log WHERE actor=$1 AND action='app-use-viewed'", [M.id])).length === 1);
  await db.query("UPDATE sessions SET passkey_at = now() - interval '1 hour' WHERE user_id=$1", [M.id]);
  check('with an old passkey the server asks for it', (await call(M, PATH)).body?.code === 'passkey_required');

  // ---------- switching off ----------
  await own(A.p);
  if (process.env.USE_SHOTS) await A.p.screenshot({ path: `${process.env.USE_SHOTS}/mine.png` });
  await A.p.click('button[name=appuse]'); await A.p.waitForSelector('button[name=appuse][aria-checked=false]');
  check('switching off deletes everything at once', (await kept(A.id)).length === 0 && !(await A.p.$('[data-use-days]')));
  await call(A, '/me/app-use', 'POST', { app: 'g:mines', several: false });
  check('then the server keeps nothing, whatever is sent', (await kept(A.id)).length === 0);
  await home(A.p); A.p.told.length = 0; await mines(A.p); await A.p.waitForTimeout(1000);
  check('and the app sends nothing', A.p.told.length === 0, A.p.told.join());
  await call(A, '/me/app-use/choice', 'PUT', { yes: true });
  await Promise.all([...Array(10)].map((_, i) => (i === 5 ? call(A, '/me/app-use/choice', 'PUT', { yes: false }) : call(A, '/me/app-use', 'POST', { app: 't:sheet', several: false }))));
  check('also against openings at the same moment', (await kept(A.id)).length === 0);
  const log = readFileSync('/tmp/e2e/logs/api.log', { encoding: 'utf8', flag: 'a+' });
  // The browser's question before a request (OPTIONS) names no app, account or address.
  check('no log line for app use', !log.split('\n').some((l) => /"url":"\/me\/app-use/.test(l) && !/"method":"OPTIONS"/.test(l)));
} catch (e) { console.log('FAILED', e.message); ok = false; }
if (errors.length) { console.log('page errors', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
