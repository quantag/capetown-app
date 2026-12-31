// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Analytics: a visit from another site over the plain pages, a game and the sign-in to a new account is one visit with
// its steps, and nothing in the database or the browser says whose it was. Only the admin reads it. Needs VISITS=1
// (run-all.sh sets it) and no LiveKit.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfo } from './fixtures/info-build.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const DEV = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const pg = createRequire(new URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const rows = async (q, a = []) => (await db.query(q, a)).rows;
const SERVER = fileURLToPath(new URL('../apps/server', import.meta.url));
let ok = true;
const check = (name, v, more = '') => { console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v ? '' : ` ${more}`}`); if (!v) ok = false; };
const until = async (f, ms = 10000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 150)); } };
const s = Date.now();
// A browser of its own for each visitor: a headless one is taken for a robot and not counted.
const ua = (who) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36 T${s}${who}`;

const dir = mkdtempSync(join(tmpdir(), 'analytics-'));
process.env.VITE_API_URL = API;
buildInfo(dir);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer((q, r) => {
  let file = join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); r.end(readFileSync(file));
});
await new Promise((go) => server.listen(0, 'localhost', go));
const SITE = `http://localhost:${server.address().port}`;
const b = await chromium.launch();
const errors = [];
async function browser(who, more = {}) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 800 }, userAgent: ua(who), timezoneId: 'Europe/Kyiv', locale: 'uk-UA', ...more });
  const p = await ctx.newPage(); p.setDefaultTimeout(30000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  p.told = []; p.on('request', async (r) => { if (r.url() === `${API}/visit` && r.method() === 'POST') { const x = { body: r.postData() ?? '' }; p.told.push(x); const h = await r.allHeaders().catch(() => ({})); Object.assign(x, { auth: h.authorization, cookie: h.cookie, ref: h.referer }); } });
  return p;
}
const signIn = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const stepsOf = async (id) => (await rows('SELECT kind, name FROM visit_steps WHERE visit_id=$1 ORDER BY n', [id])).map((r) => `${r.kind} ${r.name}`.trim());
const post = (body, headers = {}) => fetch(`${API}/visit`, { method: 'POST', headers: { 'content-type': 'text/plain', 'user-agent': ua('raw'), ...headers }, body });
const call = (p, path) => p.evaluate(async ([api, path]) => { const r = await fetch(api + path, { headers: { authorization: `Bearer ${globalThis.capetown.session.token}` } }); return { status: r.status, body: await r.json().catch(() => null) }; }, [API, path]);
const PATH = '/mod/admin/visits';
try {
  await db.query('DELETE FROM visits');
  // ---------- one newcomer, all the way ----------
  const A = await browser('a');
  await A.goto(`${SITE}/?utm_campaign=january`, { referer: 'https://www.reddit.com/r/games/comments/secretpage' });
  const visit = await until(async () => (await rows('SELECT * FROM visits'))[0]);
  check('a visit begins: source, campaign, country, language, device', visit && visit.source === 'Reddit' && visit.campaign === 'january' && visit.country === 'UA' && visit.lang === 'uk' && visit.device === 'Windows' && visit.landing === '/' && visit.first, JSON.stringify(visit));
  check('no time of day is kept, anywhere', (await rows("SELECT 1 FROM information_schema.columns WHERE table_name IN ('visits','visit_steps','visit_sums') AND data_type LIKE 'timestamp%'")).length === 0);
  await A.click('a[href="/apps/"]'); await A.waitForSelector('[data-folder=games]');
  await A.goto('about:blank'); await A.goto(`${SITE}/games/mines/#play`); await A.waitForSelector('.mines .mfc');
  await A.locator('.mines .mfc').nth(40).click();
  check('playing is a step', await until(async () => (await stepsOf(visit.id)).includes('play g:mines'), 15000), (await stepsOf(visit.id)).join(' | '));
  await A.goto('about:blank'); await A.goto(`${SITE}/tools/tester/#try`); await A.waitForSelector('.trybar');
  await A.goto(`${DEV}/app`); await A.waitForSelector('input[type=email]');
  await until(async () => (await stepsOf(visit.id)).includes('login'));
  const email = `visita${s}@x.com`;
  await signIn(A, email);
  await until(async () => (await rows('SELECT signup FROM visits WHERE id=$1', [visit.id]))[0].signup);
  const steps = await stepsOf(visit.id);
  const want = ['page /', 'page /apps/', 'page /games/mines/', 'open g:mines', 'play g:mines', 'page /tools/tester/', 'open t:tester', 'page @app', 'login', 'signup'];
  check('the pages, the game, the tool, the sign-in and the new account are one visit, in order', want.every((x, i) => i === 0 || steps.indexOf(x) > steps.indexOf(want[i - 1])) && (await rows('SELECT 1 FROM visits')).length === 1, steps.join(' | '));
  const done = (await rows('SELECT * FROM visits'))[0];
  check('marked: opened, played, saw the sign-in, made an account, no account before', done.opened && done.played && done.login && done.signup && !done.member, JSON.stringify(done));
  const { id: userId } = (await rows('SELECT id FROM users WHERE email=$1', [email]))[0];
  const kept = JSON.stringify([await rows('SELECT * FROM visits'), await rows('SELECT * FROM visit_steps')]);
  check('nothing kept says who it was', ![userId, email, 'visita', 'secretpage', '127.0.0.1', '::1', `T${s}`, 'Mozilla'].some((x) => kept.includes(x)));
  check('no token, cookie or address of the page goes with a step', A.told.length > 6 && A.told.every((x) => !x.auth && !x.cookie && !x.ref));
  await A.goto(`${SITE}/help/`); await A.waitForSelector('h1');
  // With an account, what is opened is a sum of the day and no step.
  const count = (await stepsOf(visit.id)).length, sum = async () => (await rows("SELECT coalesce(sum(n),0)::int AS n FROM visit_sums WHERE app='t:math' AND kind='open'"))[0].n, had = await sum();
  await A.goto(`${DEV}/apps/tools/math/`); await until(async () => (await sum()) > had);
  const after = (await stepsOf(visit.id)).slice(count);
  check('every step in the messenger says that somebody is signed in', A.told.slice(-3).some((x) => /"open".*"m":true/.test(x.body)), A.told.slice(-3).map((x) => x.body).join(' '));
  check('after the sign-in an opened app is only added up, not listed', (await sum()) === had + 1 && !after.some((x) => /math/.test(x)), after.join(' | '));
  await A.goto(`${SITE}/help/`); await A.waitForSelector('h1');
  // g_state is the cookie of Google's sign-in button: here both sites are "localhost", which cookies do not tell apart by port.
  // capetown.opened is the village's list of opened apps (lib/opened.ts): it stays in the browser and the visits know nothing of it.
  const left = await A.evaluate(() => [...document.cookie.split('; ').filter((c) => !c.startsWith('g_state=')), ...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => k && k !== 'capetown.opened'));
  check('nothing of it is stored in the browser', !left.length, left.join(', '));

  // ---------- who is not counted ----------
  const quiet = await browser('gpc');
  await quiet.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  await quiet.goto(SITE); await quiet.waitForTimeout(500); await quiet.goto('about:blank'); await quiet.goto(`${SITE}/games/mines/#play`); await quiet.waitForSelector('.mines .mfc'); await quiet.waitForTimeout(500);
  check('a browser that asks not to be tracked sends nothing', quiet.told.length === 0);
  await post('{"k":"page","n":"/"}', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
  check('a robot is not counted', (await rows('SELECT 1 FROM visits')).length === 1);

  await post('{"k":"page","n":"/"}', { 'user-agent': ua('dnt'), dnt: '1' }); await post('{"k":"page","n":"/"}', { 'user-agent': ua('gpc2'), 'sec-gpc': '1' });
  check('the server heeds the same wish by the header', (await rows('SELECT 1 FROM visits')).length === 1);
  const pages = [...readFileSync(join(dir, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/[^/]+([^<]*)/g)].map((m) => m[1].replace(/^\/(fr|es|de|it|uk|ar|hi|zh)(?=\/)/, '')); // a visit is told without the language (info.js)
  const names = execFileSync('npx', ['tsx', '-e', `Promise.all([import('./src/visits.ts'), import('../web/src/lib/addresses.ts')]).then(([m, a]) => { console.log(JSON.stringify(${JSON.stringify(pages)}.map((p) => { const n = a.named(p); return n ? a.counted(n) : p; }).filter((p) => m.nameOf('page', p) === 'other'))); process.exit(0); })`], { cwd: SERVER, env: process.env, encoding: 'utf8' });
  check('every page of the site is in the list of the server (a new game or tool gets its id in visits.ts)', pages.length > 60 && names.trim().endsWith('[]'), names);
  const log = readFileSync('/tmp/e2e/logs/api.log', { encoding: 'utf8', flag: 'a+' });
  // Another test (new-address) asks by OPTIONS whether the information site may send steps; that is no step.
  check('no log line for a step', !/"method":"(?!OPTIONS)[A-Z]+","url":"\/visit"/.test(log));

  // ---------- made-up steps ----------
  check('rubbish is refused', (await post('nonsense')).status === 400 && (await post('{"k":"signup"}')).status === 400 && (await post('null')).status === 400 && (await post('x'.repeat(5000))).status === 413);
  await post('{"k":"open","n":"g:mines"}');
  check('only a page begins a visit', (await rows('SELECT 1 FROM visits')).length === 1);
  await post(JSON.stringify({ k: 'page', n: '/profiles/anna', s: `Bob${'@'}example.org`, c: '<b>x</b>', r: 'evil.example/anna', z: 'Mars/One' }));
  const raw = (await rows('SELECT * FROM visits WHERE id <> $1', [visit.id]))[0];
  check('what could name somebody, or is no plain word, is dropped', raw.landing === 'other' && raw.source === 'Direct' && raw.campaign === '' && raw.country === '', JSON.stringify(raw));
  await Promise.all('chess checkers reversi doubles mines bricks sudoku maze blocks claim skyguard fives solitaire python rooftops cellars penguins crates salvo buggies'.split(' ').map((g) => post(JSON.stringify({ k: 'page', n: `/games/${g}/` }))));
  check('steps that come at once are all in the one visit', (await rows('SELECT steps FROM visits WHERE id=$1', [raw.id]))[0].steps === 21 && (await rows('SELECT 1 FROM visits')).length === 2);

  await post(JSON.stringify({ k: 'open', n: 'g:chess', m: true }));
  check('an opening that overtakes its page is only added up as well', !(await stepsOf(raw.id)).includes('open g:chess'));
  // What the shared store holds: nothing outlives the day or the pause, and who is here now stands under no visit's id.
  const { Redis } = createRequire(new URL('../apps/server/package.json', import.meta.url))('ioredis');
  const store = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379'), keys = await store.keys('*visit*'), left24 = 86_400_000 - (Date.now() % 86_400_000);
  const lives = await Promise.all(keys.map(async (k) => [k, await store.pttl(k)]));
  check('codes and key end with the day', lives.filter(([k]) => !k.endsWith('n:visits')).every(([, t]) => t === -2 || (t > 0 && t <= left24 + 1000)), JSON.stringify(lives));
  const here = JSON.stringify(await store.hgetall(keys.find((k) => k.endsWith('visits-now')) ?? 'none')), ids = (await rows('SELECT id FROM visits')).map((r) => String(r.id));
  check('who is here now stands under a made-up name', here.length > 4 && !ids.some((id) => here.includes(id)), here);
  await store.quit();

  // From here on that visit counts as one of somebody with an account: newcomers are the other two.
  // ---------- reading it ----------
  check('nobody without a session reads it', (await fetch(API + PATH)).status === 401);
  await A.goto(`${DEV}/app`); await A.waitForSelector('.sidebar');
  check('an ordinary user does not get it', (await call(A, PATH)).status === 404);
  const M = await browser('m');
  const cdp = await M.context().newCDPSession(M); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await M.goto(`${DEV}/app`); await signIn(M, `visitm${s}@x.com`);
  await db.query('UPDATE users SET username=$2, public=true WHERE email=$1', [`visitm${s}@x.com`, `visitm${s}`]);
  await M.click('button[title="Menu"]'); await M.click('.menu button:has-text("Settings")'); await M.click('.settings .rowbtn:has-text("Privacy and Security")'); await M.click('.settings .rowbtn:has-text("Passkeys")');
  await M.fill('input[name=passkeyname]', 'Test key'); await M.click('.passkeys button:has-text("Add a passkey")'); await M.click('.modal.confirm button:has-text("Continue")'); await M.waitForSelector('.codelist'); await M.click('.modal.codes button:has-text("I saved them")'); await M.waitForSelector('.passkey:has-text("Test key")');
  const tools = async (p) => { await p.goto(`${DEV}/app`); await p.waitForSelector('.sidebar'); await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-tools]'); await p.waitForSelector('button[name=tool-math]'); };
  await tools(M);
  check('without the role there is no Analytics card', !(await M.$('button[name=tool-analytics]')));
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@visitm${s}`], { cwd: SERVER, env: process.env });
  await M.waitForTimeout(500); const before = M.told.length;
  await tools(M); await M.click('button[name=folderback]'); await M.click('button[name=folder-admin]'); await M.waitForSelector('button[name=tool-analytics]');
  await M.click('button[name=tool-analytics]'); await M.waitForSelector('[data-analytics] [data-far=came]');
  check("the admin's own messenger is not counted", M.told.slice(before).every((x) => /"stay"/.test(x.body)), JSON.stringify(M.told.slice(before)));
  const far = (id) => M.textContent(`[data-far=${id}] .adside b`).then(Number);
  check('how far they get', (await far('came')) === 2 && (await far('played')) === 1 && (await far('signup')) === 2, `${await far('came')} ${await far('played')} ${await far('signup')}`);
  check('who is here now, and the pages', Number(await M.textContent('[data-sum=now] b')) >= 2);
  await M.click('button[name=an-tab-who]');
  check('where they come from', /Reddit/.test(await M.textContent('[data-group=Reddit]')) && /Direct/.test(await M.textContent('[data-group=Direct]')));
  await M.click('button[name=an-dim-country]'); check('the country by its name', /Ukraine/.test(await M.textContent('[data-group=UA]')));
  await M.click('button[name=an-dim-source]'); await M.click('[data-group=Reddit]'); await M.waitForSelector('button[name=an-only-off]');
  await M.click('button[name=an-tab-overview]'); await M.waitForSelector('[data-far=came]');
  check('only the visits of one source', (await far('came')) === 1 && (await far('signup')) === 1);
  await M.click('button[name=an-tab-visits]'); await M.click('button[name=an-visit]');
  const told = await M.textContent('.advsteps');
  check('one visit step by step, in words', /Home page/.test(told) && /Played Mines/.test(told) && /Opened Tester/.test(told) && /Made an account/.test(told), told);
  await M.click('button[name=an-tab-do]'); check('the pages they see', /Home page/.test(await M.textContent('[data-vpage="/"]'))); check('what they open', /Mines/.test(await M.textContent('[data-vapp="g:mines"]')));
  await M.click('button[name=an-tab-overview]'); await M.click('button[name=an-only-off]'); await M.click('button[name=an-span-1]'); await M.waitForSelector('[data-far=came]');
  check('today alone', await until(async () => (await far('came').catch(() => 0)) === 2));
  const all = await call(M, `${PATH}?who=all`);
  check('the answer holds no email, id of an account or address', all.status === 200 && !/@x\.com|user_id|127\.0\.0\.1|Mozilla/.test(JSON.stringify(all.body)) && !JSON.stringify(all.body).includes(userId));
  check('wrong questions are refused', (await call(M, `${PATH}?days=1000`)).status === 400 && (await call(M, `${PATH}?by=id&is=1`)).status === 400);
  const odd = await call(M, `${PATH}?by=source&is=${encodeURIComponent("x' OR '1'='1")}`);
  check('a made-up source finds nothing', odd.status === 200 && odd.body.sums.visits === 0);
  await M.setViewportSize({ width: 390, height: 800 });
  for (const t of ['overview', 'who', 'do', 'visits']) { await M.click(`button[name=an-tab-${t}]`); check(`fits a phone: ${t}`, await M.evaluate(() => { const e = document.querySelector('.admin .body'); return e.scrollWidth <= e.clientWidth + 1 && [...document.querySelectorAll('.adtabs button')].every((x) => x.scrollWidth <= x.clientWidth + 1); })); }
  await db.query("UPDATE sessions SET passkey_at = now() - interval '1 hour'");
  check('with an old passkey the server asks for it', (await call(M, PATH)).body?.code === 'passkey_required');
} catch (e) { console.log('FAIL', e.message); ok = false; }
if (errors.length) { console.log('FAIL page errors', errors); ok = false; }
await b.close(); await db.end(); server.close(); rmSync(dir, { recursive: true, force: true });
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
