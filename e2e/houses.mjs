// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Houses on the kind planet: who may take a plot, build and change; what everybody sees, also with no account; what
// the server refuses; the name on the board; a report, a house taken down, and that it doesn't come back. Then in the
// browser: through the hidden portal, a plot is taken, a house built piece by piece, and a stranger sees it.
//   node e2e/houses.mjs          everything
//   node e2e/houses.mjs api      only the server; `computer` or `phone`: only that screen
//   SHOTS=<folder>               pictures of the screens; FULL=1: as a strong device draws them
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), SERVER = join(root, 'apps/server'), web = join(root, 'apps/web');
const pg = createRequire(join(SERVER, 'package.json'))('pg');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080', SHOTS = process.env.SHOTS, ONLY = process.argv[2];
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 2 });
const { runnerImport } = await import(join(web, 'node_modules/vite/dist/node/index.js'));
const load = async (file) => (await runnerImport(join(web, 'src/lib', file), { root: web, configFile: false, logLevel: 'error' })).module;
const H = await load('city/house.ts'), K = await load('city/kind.ts');
let ok = true; const errors = [], s = Date.now();
const check = (name, v, more) => { console.log(`${name}:`, !!v, v || more === undefined ? '' : more); if (!v) { ok = false; console.log('FAIL', name); } };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function mk(tag, options = {}, key = false) {
  const ctx = await b.newContext({ viewport: { width: 1200, height: 800 }, ...options }), p = await ctx.newPage(); p.setDefaultTimeout(30000); if (process.env.FULL) await ctx.addInitScript(() => localStorage.setItem('capetown.city.full', '1'));
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  if (key) { const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }); }
  const email = `${tag}${s}@x.com`, name = `${tag}${s % 1e8}`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return { p, name, token: await p.evaluate(() => capetown.session.token), id: (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id };
}
const ask = async (token, method, path, body, more = {}) => { const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...more }, body: body === undefined ? undefined : JSON.stringify(body) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, json, text, head: r.headers }; };
const bytes = (l) => Buffer.from(l.flatMap(([c, k, t = 0, p = 0]) => { const v = c * 8192 + k * 64 + t * 16 + p; return [v >> 16, (v >> 8) & 255, v & 255]; })).toString('base64');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), limits = () => fetch(`${API}/dev/reset-limits`, { method: 'POST' });
// The list is kept for three seconds; a plot nobody of an earlier run holds.
const listed = async (n) => (await ask(null, 'GET', '/houses')).json.houses.find((h) => h.plot === n);
try {
  await limits();
  if (!ONLY || ONLY === 'api') {
  await db.query('DELETE FROM houses'); // of earlier runs of this test
  const ADM = await mk('hadm', {}, true), A = await mk('hann'), B = await mk('hbob'), [N1, N2] = [7, 8];
  await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [A.id, A.name]);

  // ---------- who may ----------
  for (const [m, path, body] of [['GET', '/me/house'], ['POST', '/me/house', { plot: N1, showName: false }], ['PUT', '/me/house', { v: 1, body: '' }], ['POST', '/me/house/name', { show: true }], ['DELETE', '/me/house']]) check(`${m} ${path} without an account is refused`, (await ask(null, m, path, body)).status === 401);
  const from = await ask(null, 'GET', '/houses', undefined, { origin: 'https://gatecape.com' });
  check('the list is for everybody, also from gatecape.com, and not for search engines', from.status === 200 && from.head.get('access-control-allow-origin') === 'https://gatecape.com' && /noindex/.test(from.head.get('x-robots-tag') ?? '') && from.json.plots === 96);
  const pre = await fetch(`${API}/me/house`, { method: 'OPTIONS', headers: { origin: 'https://gatecape.com', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization,content-type' } });
  check('from gatecape.com nothing can be written', pre.headers.get('access-control-allow-origin') !== 'https://gatecape.com' || !/PUT/.test(pre.headers.get('access-control-allow-methods') ?? ''), pre.headers.get('access-control-allow-origin'));

  // An account made here with a name and a passkey builds nothing in its first days.
  await db.query(`INSERT INTO sign_ins (user_id, kind, subject) VALUES ($1, 'passkey', $2)`, [B.id, `test${s}`]);
  const early = await ask(B.token, 'POST', '/me/house', { plot: N1, showName: false }); check('a new account made here can take no plot yet, and is told so beforehand', early.status === 403 && early.json.code === 'new_account' && (await ask(B.token, 'GET', '/me/house')).json.fresh === true, early.text);
  await db.query(`DELETE FROM sign_ins WHERE user_id=$1 AND subject=$2`, [B.id, `test${s}`]);

  // ---------- a plot ----------
  check('a plot outside the planet is refused', (await ask(A.token, 'POST', '/me/house', { plot: 97, showName: false })).status === 400 && (await ask(A.token, 'POST', '/me/house', { plot: 0, showName: false })).status === 400);
  check('the choice of the name must be made', (await ask(A.token, 'POST', '/me/house', { plot: N1 })).status === 400);
  const both = await Promise.all([ask(A.token, 'POST', '/me/house', { plot: N1, showName: true }), ask(B.token, 'POST', '/me/house', { plot: N1, showName: true })]);
  check('two people press at once: one gets the plot, the other is told', both.map((r) => r.status).sort().join() === '200,409' && both.find((r) => r.status === 409).json.code === 'taken', both.map((r) => r.text).join());
  if (both[0].status !== 200) { await ask(B.token, 'DELETE', '/me/house'); await ask(A.token, 'POST', '/me/house', { plot: N1, showName: true }); }
  check('nobody has two plots', (await ask(A.token, 'POST', '/me/house', { plot: N2, showName: true })).json.code === 'has');
  await ask(B.token, 'POST', '/me/house', { plot: N2, showName: true }); await wait(100);
  let list = (await ask(null, 'GET', '/houses')).json;
  check('a public profile shows its name, one that is not public shows none though its owner said yes', list.houses.find((h) => h.plot === N1).name === `@${A.name}` && list.houses.find((h) => h.plot === N2).name === '');
  check('no answer says whose account it is', !JSON.stringify(list).includes(A.id) && list.houses.every((h) => Object.keys(h).sort().join() === 'name,plot,v'));

  // ---------- a house ----------
  let v = (await ask(A.token, 'GET', '/me/house')).json.house.v;
  const start = H.toText(H.STARTS.find((x) => x.id === 'cottage').make()), put = (body, at = v) => ask(A.token, 'PUT', '/me/house', { v: at, body });
  const saved = await put(start); check('the ready cottage is saved', saved.status === 200 && saved.json.v > v, saved.text);
  const old = v; v = saved.json.v;
  const seen = await ask(null, 'GET', `/houses/${N1}`); check('everybody gets exactly that house', seen.json.body === start && seen.json.v === v && Object.keys(seen.json).sort().join() === 'body,plot,v' && /noindex/.test(seen.head.get('x-robots-tag') ?? ''));
  const late = await put('', old); check('a device that comes too late is told, and gets what stands there now', late.status === 409 && late.json.code === 'changed' && late.json.v === v && late.json.body === start);
  for (const [what, body] of [['a cell twice', bytes([[5, 0], [5, 1]])], ['out of order', bytes([[6, 0], [5, 0]])], ['a cell outside', bytes([[1960, 42]])], ['a kind that does not exist', bytes([[5, 48]])], ['a floor in the air', bytes([[5, 42]])], ['a wall under the floor', bytes([[1764, 0]])], ['1201 pieces', bytes(Array.from({ length: 1201 }, (_, i) => [i, 0]))], ['41 trees', bytes(Array.from({ length: 41 }, (_, i) => [i, 30]))], ['bytes left over', Buffer.from([0, 0, 0, 1]).toString('base64')], ['no base64', '***'], ['a very long text', 'A'.repeat(20000)], ['no text', 5]]) check(`refused: ${what}`, (await put(body)).status === 400);
  const most = await put(bytes(Array.from({ length: 1200 }, (_, i) => [i, 0]))); check('1200 pieces are taken', most.status === 200); v = most.json.v;
  const two = await Promise.all([put(start), put(bytes([[1, 0]]))]); check('two devices save at once: one is saved, the other is told', two.map((r) => r.status).sort().join() === '200,409'); v = (await ask(A.token, 'GET', '/me/house')).json.house.v;
  check('the kinds, the floors and the costly ones are the same on both sides', await (async () => { const src = execFileSync('node', ['--import', 'tsx', '-e', "import('./src/houses.ts').then((m) => { console.log(JSON.stringify([m.HOUSE, [...m.FLOOR], [...m.HEAVY]])); process.exit(0); })"], { cwd: SERVER, encoding: 'utf8' }); const [h, floor, heavy] = JSON.parse(src.trim().split('\n').at(-1)), of = (f) => H.KINDS.flatMap((k, i) => (f(k) ? [i] : [])); return h.kinds === H.KINDS.length && h.cells === H.ALL_CELLS && h.floorFrom === H.CELLS && h.pieces === H.MAX_PIECES && h.heavy === H.MAX_HEAVY && floor.join() === of((k) => k.group === 'floor').join() && heavy.join() === of((k) => k.heavy).join(); })());

  // ---------- the name ----------
  await ask(A.token, 'POST', '/me/house/name', { show: false }); check('the name goes at once when its owner takes it away', (await listed(N1)).name === '');
  await ask(A.token, 'POST', '/me/house/name', { show: true }); check('and comes back', (await listed(N1)).name === `@${A.name}`);
  await db.query('UPDATE users SET public=false WHERE id=$1', [A.id]); await wait(3100); check('a profile that is not public any more takes the name off the board', (await listed(N1)).name === '');
  await db.query('UPDATE users SET public=true WHERE id=$1', [A.id]);

  // ---------- suspended ----------
  await db.query(`UPDATE users SET suspended_until=now() + interval '1 day' WHERE id=$1`, [A.id]); await wait(3100);
  list = (await ask(null, 'GET', '/houses')).json;
  check('the house of a suspended account is gone from both answers, and its plot stays taken', !list.houses.some((h) => h.plot === N1) && list.shut.includes(N1) && (await ask(null, 'GET', `/houses/${N1}`)).status === 404 && (await ask(B.token, 'DELETE', '/me/house')).status === 200 && (await ask(B.token, 'POST', '/me/house', { plot: N1, showName: false })).json.code === 'taken');
  await db.query('UPDATE users SET suspended_until=NULL WHERE id=$1', [A.id]); await wait(3100);

  // ---------- the logs ----------
  if (process.env.E2E_LOGS || existsSync('/tmp/e2e/logs/api.log')) { const log = readFileSync(`${process.env.E2E_LOGS ?? '/tmp/e2e/logs'}/api.log`, 'utf8'); check('no line of the server\'s log names a house', !/"url":"\/(me\/)?houses?[/"?]/.test(log)); }
  const line = new RegExp(/SetEnvIf Request_URI "([^"]+)" unlogged/.exec(readFileSync(join(root, 'deploy/apache/capetown-backend-ssl.conf'), 'utf8'))[1]); check('nor of the web server\'s', ['/houses', '/houses/12', '/me/house', '/me/house/name', '/city/ghost', '/visit'].every((u) => line.test(u)) && !line.test('/me'));

  // ---------- a report, and a house taken down ----------
  const report = (token, plot, at) => ask(token, 'POST', '/reports', { house: { plot, v: at }, reason: 'sexual' });
  check('nobody reports their own house', (await report(A.token, N1, v)).status === 404);
  check('a report without an account is refused', (await report(null, N1, v)).status === 401);
  check('a report of what does not stand there any more reaches nobody', (await report(B.token, N1, old)).status === 409 && !(await db.query('SELECT 1 FROM reports WHERE target=$1', [A.id])).rowCount);
  const was = (await ask(null, 'GET', `/houses/${N1}`)).json.body; check('a house is reported', (await report(B.token, N1, v)).status === 200);
  v = (await put(bytes([[3, 2]]))).json.v;
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@${(await db.query('UPDATE users SET username=$2, public=true WHERE id=$1 RETURNING username', [ADM.id, ADM.name])).rows[0].username}`], { cwd: SERVER });
  const p = ADM.p, settings = async () => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.waitForSelector('.settings'); };
  await p.reload(); await p.waitForSelector('.sidebar'); await settings(); await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("Passkeys")');
  await p.fill('input[name=passkeyname]', 'Test key'); await p.click('.passkeys button:has-text("Add a passkey")'); await p.click('.modal.confirm button:has-text("Continue")'); await p.waitForSelector('.codelist'); await p.click('.modal.codes button:has-text("I saved them")'); await p.waitForSelector('.passkey:has-text("Test key")');
  await p.reload(); await p.waitForSelector('.sidebar'); await settings(); await p.click('.settings .rowbtn:has-text("Moderation")');
  const one = `.modcase[data-target="${A.id}"]`; await p.waitForSelector(`${one} [data-modhouse="${N1}"] [data-house=ready]`, { timeout: 40000 }).catch(async (e) => { await p.screenshot({ path: '/tmp/e2e/houses-mod.png' }); throw e; });
  const row = (await db.query('SELECT house_body FROM reports WHERE target=$1', [A.id])).rows[0]; check('the moderator sees the house as it was when it was reported, though it was changed since', row.house_body.toString('base64') === was);
  if (SHOTS) await p.locator(one).screenshot({ path: `${SHOTS}/report.png` });
  await p.click(`${one} button[name=removehouse]`); await p.waitForSelector(one, { state: 'detached' });
  check('taken down, it is gone at once and its plot is free', !(await listed(N1)) && (await ask(null, 'GET', `/houses/${N1}`)).status === 404 && (await ask(B.token, 'POST', '/me/house', { plot: N1, showName: false })).status === 200);
  const mine = (await ask(A.token, 'GET', '/me/house')).json; check('its owner is told why', mine.removed?.reason === 'sexual' && !mine.house);
  check('and what the reporter saw is erased', (await db.query('SELECT house_body FROM reports WHERE target=$1', [A.id])).rows[0].house_body === null);
  await ask(A.token, 'DELETE', '/me/house'); check('giving the plot back and taking another does not undo it', (await ask(A.token, 'POST', '/me/house', { plot: N2, showName: false })).status === 403 && (await put(start)).status === 404);
  await db.query(`UPDATE house_bans SET until=now() - interval '1 second' WHERE user_id=$1`, [A.id]); check('after its time they build again', (await ask(A.token, 'POST', '/me/house', { plot: N2, showName: false })).status === 200);
  await ask(B.token, 'DELETE', '/me/house'); check('a plot that is given back is free', !(await listed(N1)));
  await ask(A.token, 'DELETE', '/me/house'); await limits();
  }

  for (const [size, options] of [['computer', { viewport: { width: 1280, height: 800 } }], ['phone', devices['iPhone 14']]]) {
    if (ONLY && ONLY !== size) continue;
    const U = await mk(`h${size}`, options), p = U.p, hand = size === 'phone', tap = (x, y) => (hand ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
    const shot = async (n, q = p) => { if (SHOTS) { await q.evaluate(() => { const c = globalThis.__city; c?.frame(); }).catch(() => {}); await q.screenshot({ path: `${SHOTS}/${size}-${n}.png` }); } };
    await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [U.id, U.name]);
    // Through the hidden portal: the plan knows where it stands.
    const enter = async (q) => { if (hand) await q.click('.tabbar button:has-text("Apps")'); else { await q.click('button[title="Menu"]'); await q.click('.menu button[name=menuapps]'); } await q.click('button[name=city-enter]'); await q.waitForSelector('.city[data-city=ready]', { timeout: 120000 }); const told = await q.waitForSelector('button[name=citytold]', { timeout: 6000 }).catch(() => null); if (told) await told.click(); };
    const into = async (q) => {
      const door = (await load('city/plan.ts')).plan((await load('citySite.ts')).cityLists()).portals.find((d) => d.app.id === 'kind');
      await q.evaluate((d) => __city.go(d, true), door); await q.waitForSelector('.city[data-near=kind], .city[data-where=kind]'); if (!(await q.$('.city[data-where=kind]'))) await q.click('.cyopen');
      // What it says on arrival goes away by itself, on a slow machine before all the rest is there.
      await q.waitForSelector('.city[data-where=kind]', { timeout: 60000 }); const says = await q.waitForFunction(() => /kind planet/i.test(document.querySelector('.city').textContent), null, { timeout: 10000 }).then(() => true, () => false); await q.waitForSelector('.kind'); return says;
    };
    await enter(p); const told = await into(p); await shot('arrive');
    check(`${size}: through the portal lies the kind planet, and it says so`, told);
    // To a free plot.
    const PLOT = size === 'phone' ? 2 : 1; await db.query('DELETE FROM houses WHERE plot=$1', [PLOT]); await p.evaluate((n) => { const w = __city.world(), [x, z] = w.front(n); __city.walk(x, z); }, PLOT);
    await p.waitForSelector(`.kind[data-plot="${PLOT}"] button[name=kdtake]`, { timeout: 40000 }); await p.click('button[name=kdtake]'); await p.waitForSelector('button[name=kdnamed]'); await shot('name');
    check(`${size}: the name is asked for, nothing is chosen beforehand`, /also people without an account/.test(await p.textContent('button[name=kdnamed]')) && await p.isVisible('button[name=kdunnamed]'));
    await p.click('button[name=kdunnamed]'); await p.waitForSelector('button[name=kdstart-cottage]'); await shot('begin'); await p.click(`button[name=kdstart-${hand ? 'empty' : 'cottage'}]`);
    const on = (x, z, y = 0.05) => p.evaluate(([x, y, z]) => __city.screen(x, y, z), ((q) => [q[0], y, q[1]])(K.fromPlot(K.plots.find((q) => q.n === PLOT), x, z))), count = async () => Number(/(\d+)$/.exec(await p.textContent('.kdcount'))[1]);
    if (hand) {
      // From nothing: two presses make the walls of a room.
      await p.waitForSelector('.kdhint'); await tap(...await on(4.5, 11.5)); await p.waitForTimeout(300); check('phone: the first press lays nothing yet', await count() === 0); await shot('row'); await tap(...await on(9.5, 6.5)); await p.waitForTimeout(400);
      check('phone: two presses make the walls of a room', await count() === 20, await count()); await shot('room');
    }
    await p.waitForSelector('.kind[data-kind=build][data-saved=saved]', { timeout: 20000 }); await p.waitForFunction(() => document.querySelectorAll('.kdkinds img').length > 5, null, { timeout: 60000 }); await p.waitForTimeout(700); await shot('build');
    check(`${size}: what one begins with is saved`, (await db.query('SELECT length(body) AS n FROM houses WHERE user_id=$1', [U.id])).rows[0].n >= (hand ? 60 : 300));
    check(`${size}: while one builds at a house with no name, the device tells no place`, await p.evaluate(() => __city.world().secret === true));
    // A piece is put on the free grass before the house, turned, painted, taken away, and the last step taken back.
    const n0 = await count(); await p.click('button[name=kd-put]');
    await p.click('button[name=kdgroup-garden]'); await p.click('[data-piece=bush]');
    const spot = await on(hand ? 7.5 : 4.5, hand ? 12.5 : 10.5);
    await tap(...spot); await p.waitForFunction((n) => document.querySelector('.kdcount').textContent.endsWith(`· ${n}`), n0 + 1, { timeout: 5000 }).catch(() => {}); check(`${size}: a press puts a piece`, await count() === n0 + 1, `${await count()} ${spot}`);
    await p.click('button[name=kd-take]'); await tap(...spot); await p.waitForTimeout(400); check(`${size}: another takes it away`, await count() === n0, await count());
    await p.click('button[name=kdundo]'); await p.waitForTimeout(300); check(`${size}: Undo brings it back`, await count() === n0 + 1);
    await p.click('button[name=kd-paint]'); await p.click('.kdcolours button[title=Pink]'); await tap(...spot); await p.waitForTimeout(300); await shot('paint');
    await p.click('button[name=kdroof]'); await p.waitForTimeout(500); await shot('inside'); await p.waitForSelector('.kind[data-saved=saved]');
    const h = H.fromText((await db.query('SELECT body FROM houses WHERE user_id=$1', [U.id])).rows[0].body.toString('base64')), bush = [...h.values()].find((q) => H.KINDS[q.k].id === 'bush' && q.p === 6);
    check(`${size}: the pink bush is on the server`, !!bush);
    const box = await p.evaluate(() => { const r = document.querySelector('.kdtools').getBoundingClientRect(); return [r.left, r.right, r.height, innerWidth, innerHeight, document.querySelector('[name=kddone]').getBoundingClientRect().right]; });
    check(`${size}: the bar fits, and Done is always in sight`, box[0] >= 0 && box[1] <= box[3] && box[2] < box[4] * 0.42 && box[5] <= box[3], box.join());
    await p.click('button[name=kddone]'); await p.waitForSelector('button[name=kdmine]'); check(`${size}: after building, beside a house with no name, it still tells none`, await p.evaluate(() => __city.world().secret === true)); await shot('done');
    await p.click('button[name=kdmine]'); await p.check('input[name=kdshow]'); await p.waitForTimeout(500); check(`${size}: the name can be shown later`, (await listed(PLOT)).name === `@${U.name}`); check(`${size}: with the name on the board the device tells its place again`, await p.evaluate(() => __city.world().secret === false)); await p.click('.kdx');
    if (size === 'computer') {
      // Somebody else looks at it, with no account and with one.
      const G = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage(); G.on('pageerror', (e) => errors.push(e.message)); const asked = []; G.on('request', (r) => { if (r.url().startsWith(API)) asked.push([r.method(), r.url(), r.headers().authorization]); });
      await G.goto(`${URL}/games/`); await G.evaluate(() => { history.pushState(null, '', '/city/'); dispatchEvent(new PopStateEvent('popstate')); }); await G.waitForSelector('.city[data-city=ready]', { timeout: 120000 }); await G.click('button[name=cityalone]'); await into(G);
      await G.evaluate((n) => { const [x, z] = __city.world().front(n); __city.walk(x, z); }, PLOT); await G.waitForSelector(`.kind[data-plot="${PLOT}"]`, { timeout: 90000 }); await G.waitForFunction((n) => !__city.world().wanted().includes(n), PLOT, { timeout: 30000 }); await shot('guest', G);
      check('a visitor with no account sees the house and can neither build nor report', !(await G.$('button[name=kdtake], button[name=kdbuild], button[name=kdreport]')) && asked.filter(([, u]) => /\/houses/.test(u)).length > 1 && asked.every(([m, u, a]) => !/house/.test(u) || (m === 'GET' && !a)));
      await G.evaluate(() => { const [x, z] = __city.world().front(3); __city.walk(x, z); }); await G.waitForSelector('.kind[data-plot="3"] a.kdgo', { timeout: 90000 }); check('at a free plot they are told to sign in', /Sign in/.test(await G.textContent('.kdgo')));
      await G.context().close();
    }
    await p.click('button[name=kdmine]'); await p.click('button[name=kdleave]'); await p.waitForSelector('button[name=kdtake]'); check(`${size}: the plot is given back`, !(await listed(PLOT)));
    await p.context().close();
  }
} catch (e) { ok = false; console.log('FAIL', e.stack ?? e); }
console.log('errors:', errors);
await b.close(); await db.end();
process.exit(ok && !errors.length ? 0 : 1);
