// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// GateCape's own coins: a won game gives one, a place in the top ten a chest, the server takes ten a day from the planet; each thing
// pays once, also when two devices tell it at the same time; leaving the halls and joining again pays nothing twice;
// others see a step, as of the start of the day, and only on a listed public profile.
import { createRequire } from 'node:module';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080', SHOTS = process.env.COIN_SHOTS;
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 2 });
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name, more ?? ''); } };
const s = Date.now();
async function mk(tag, opts = { viewport: { width: 1100, height: 800 } }) {
  const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(e.message));
  const email = `${tag}${s}@x.com`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return { p, id: (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id, token: await p.evaluate(() => globalThis.capetown.session.token) };
}
const call = async (u, method, path, body) => {
  const r = await fetch(API + path, { method, headers: { ...(u ? { authorization: `Bearer ${u.token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = {}; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, text, json };
};
let refN = 0; const ref = () => (Date.now().toString(16) + String(refN++).padStart(4, '0')).padStart(16, '0').slice(-16);
const run = (u, game, opt, v, r = ref()) => call(u, 'POST', '/fame/run', { game, opt, v, ref: r });
const row = async (u) => (await db.query('SELECT * FROM coins WHERE user_id=$1', [u.id])).rows[0];
const falls = async (u) => (await db.query('SELECT game, opt, place FROM coins_fame WHERE user_id=$1', [u.id])).rows;
const n = async (u) => (await call(u, 'GET', '/me/coins')).json.n;
const yesterday = (u) => db.query(`UPDATE coins SET day=day-1 WHERE user_id=$1`, [u.id]);
try {
  await db.query('DELETE FROM fame_scores'); await db.query('DELETE FROM fame_runs'); // the local database keeps earlier runs
  const A = await mk('coa'), B = await mk('cob'), C = await mk('coc');
  const an = `Coa ${s % 100000}`, nick = `coa${s % 1e7}`;
  check('the server says it has coins', (await call(A, 'GET', '/config')).json.coins === true);
  const first = (await call(A, 'GET', '/me/coins')).json, day = first.day;
  check('nobody begins with any', first.n === 0 && first.found === 0 && first.spots === 10 && first.win === 1 && first.chest === 20, first);
  check('without signing in there is nothing', (await call(null, 'GET', '/me/coins')).status === 401);

  // ---------- won games ----------
  const r1 = ref(), win = (u, game, r = ref()) => call(u, 'POST', '/me/coins/win', { game, ref: r });
  check('a won game gives one coin', (await win(A, 'mines', r1)).json.got === 1 && (await n(A)) === 1);
  const twice = await Promise.all([1, 2, 3, 4].map(() => win(A, 'mines', r1)));
  check('the same game told again, also at once, gives nothing', twice.every((r) => r.json.got === 0) && (await n(A)) === 1);
  const at = ref(), both = await Promise.all([win(A, 'chess', at), win(A, 'chess', at), win(A, 'chess', at)]);
  check('one game told by three devices at once counts once', both.reduce((q, r) => q + r.json.got, 0) === 1 && (await n(A)) === 2);
  await win(A, 'mines'); await win(A, 'mines');
  check('a game pays three times a day', (await win(A, 'mines')).json.got === 0 && (await n(A)) === 4);
  for (const g of ['sudoku', 'maze', 'blocks', 'claim', 'fives', 'crates']) for (let i = 0; i < 3; i++) await win(A, g);
  check('all games together pay twenty a day', (await n(A)) === 20 && (await win(A, 'hanoi')).json.got === 0);
  check('what is no game is refused', (await win(A, 'nogame')).status === 400 && (await win(A, 'constructor')).status === 400 && (await win(A, 'mines', 'xyz')).status === 400);
  await yesterday(A);
  check('the next day pays again', (await win(A, 'mines')).json.got === 1 && (await n(A)) === 21);

  // ---------- the planet ----------
  const find = (u, spot, d = day) => call(u, 'POST', '/me/coins/find', { day: d, spot });
  const same = await Promise.all([find(B, 4), find(B, 4), find(B, 4)]);
  check('one coin on the planet taken three times at once is one', same.reduce((q, r) => q + r.json.got, 0) === 1 && (await n(B)) === 1);
  for (let i = 0; i < 10; i++) await find(B, i);
  const all = (await call(B, 'GET', '/me/coins')).json;
  check('ten a day, and the app is told which are taken', all.n === 10 && all.found === 1023, all);
  check('no eleventh, and none before the first', (await find(B, 10)).status === 400 && (await find(B, -1)).status === 400 && (await find(B, 1.5)).status === 400);
  const old = new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10), next = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
  check('no coins of another day', (await find(C, 1, old)).json.code === 'new_day' && (await find(C, 1, next)).status === 409 && (await n(C)) === 0);

  // ---------- the halls ----------
  await call(A, 'POST', '/fame/me', { name: an });
  const before = await n(A), r2 = ref();
  check('a place in the top ten gives a chest', (await run(A, 'doubles', '4', 500, r2)).json.coins === 20 && (await n(A)) === before + 20);
  await Promise.all([run(A, 'doubles', '4', 500, r2), run(A, 'doubles', '4', 600), run(A, 'doubles', '4', 700)]);
  check('the same place again gives nothing', (await n(A)) === before + 20);
  check('and results that arrive together in another table give one chest', (await Promise.all([run(A, 'doubles', '5', 500), run(A, 'doubles', '5', 600), run(A, 'doubles', '5', 700)])).reduce((q, r) => q + (r.json.coins ?? 0), 0) === 20 && (await n(A)) === before + 40);
  await call(B, 'POST', '/fame/me', { name: `Cob ${s % 100000}` });
  await run(B, 'mines', 'small', 10); const b0 = await n(B);
  check('second place: a chest; climbing to the first: another', (await run(A, 'mines', 'small', 20)).json.coins === 20 && (await n(B)) === b0);
  check('three chests a day', (await run(A, 'mines', 'small', 5)).json.coins === 0 && (await n(A)) === before + 60);
  await yesterday(A);
  check('a climb the limit held back is paid when that place is reached on another day', (await run(A, 'mines', 'small', 4)).json.coins === 20 && (await run(A, 'mines', 'small', 3)).json.coins === 0);
  check('a table with one row per player pays too', (await call(A, 'POST', '/fame/score', { game: 'crates', opt: '', v: 3 })).json.coins === 20 && (await call(A, 'POST', '/fame/score', { game: 'crates', opt: '', v: 4 })).json.coins === 0);

  // Leaving forgets the tables, keeps the coins, and joining again pays nothing twice.
  const had = await n(A);
  await call(A, 'DELETE', '/fame/me');
  check('leaving keeps the coins and no word of any table', (await n(A)) === had && (await falls(A)).length === 0 && (await row(A)).fame_before === 100, await row(A));
  await yesterday(A); await call(A, 'POST', '/fame/me', { name: an });
  await run(A, 'doubles', '4', 500); await run(A, 'doubles', '5', 500); await run(A, 'mines', 'small', 3);
  check('the same results after joining again give nothing', (await n(A)) === had, await n(A));

  // Places from before there were coins: once.
  await call(C, 'POST', '/fame/me', { name: `Coc ${s % 100000}` });
  await db.query('DELETE FROM coins WHERE user_id=$1', [C.id]);
  await db.query(`INSERT INTO fame_runs (user_id, game, opt, v, ref) VALUES ($1,'fives','',300,$2),($1,'fives','',400,$3),($1,'blocks','',9000,$4)`, [C.id, ...[0, 1, 2].map(() => ref())]).catch(async (e) => { check('places written by hand', false, e.message); });
  check('places held before there were coins give a chest per table, once', (await Promise.all([1, 2, 3].map(() => n(C)))).length === 3 && (await n(C)) === 40, await n(C));

  // ---------- what others see ----------
  const seen = async (u = B) => [(await call(null, 'GET', `/profiles/${nick}`)).json.coins, (await call(u, 'GET', `/users/${A.id}/services`)).json.coins];
  check('a private profile shows nothing', (await seen()).every((x) => x === undefined));
  await A.p.evaluate(async (x) => { await capetown.setUsername(x); await capetown.setPublic(true); }, nick);
  await db.query(`UPDATE coins SET n=57, earned=130, before=60, day=$2 WHERE user_id=$1`, [A.id, day]);
  check('others see a step, as of the start of the day', JSON.stringify(await seen()) === '["50+","50+"]', await seen());
  await win(A, 'mines');
  check('something won today changes nothing for others', (await seen()).join() === '50+,50+');
  await yesterday(A);
  check('the next day they see the new step, of what was ever earned, not of what is left', (await seen()).join() === '100+,100+', await seen());
  const whole = [await call(null, 'GET', `/profiles/${nick}`), await call(B, 'GET', `/users/${A.id}/services`), await call(null, 'GET', `/looks/${nick}`), await call(B, 'GET', `/users/lookup?username=${nick}`)].map((r) => r.text).join(' ');
  check('no answer to others has the exact number', !/\b(58|131|130|57)\b/.test(whole.replace(/"[0-9a-f-]{36}"/g, '')), whole.slice(0, 400));
  const show = (o) => db.query(`UPDATE users SET page = jsonb_set(COALESCE(page, '{}'), '{show}', $2) WHERE id=$1`, [A.id, JSON.stringify(o)]);
  await show({ coins: false }); check('switched off, nothing is shown', (await seen()).every((x) => x === undefined));
  await show({ coins: false, coinsexact: true }); check('also with the exact number switched on', (await seen()).every((x) => x === undefined));
  await show({ coinsexact: true }); check('the exact number only by its own switch', (await seen()).join() === '58,58', await seen());
  await win(A, 'mines'); check('the exact number too stands still until the next day', (await seen()).join() === '58,58' && (await n(A)) === 59, await seen());
  await show({});
  for (const [what, set, back] of [['not listed', 'unlisted=true', 'unlisted=false'], ['suspended', `suspended_until=now()+interval '1 day'`, 'suspended_until=NULL']]) {
    await db.query(`UPDATE users SET ${set} WHERE id=$1`, [A.id]); check(`${what}: nothing is shown`, (await seen()).every((x) => x === undefined)); await db.query(`UPDATE users SET ${back} WHERE id=$1`, [A.id]);
  }

  // ---------- staff ----------
  await db.query(`UPDATE users SET role='moderator' WHERE id=$1`, [C.id]);
  await db.query(`INSERT INTO passkeys (id, user_id, public_key) VALUES ($1,$2,'\\x00')`, [`coins-test-${s}`, C.id]); await db.query('UPDATE sessions SET passkey_at=now() WHERE user_id=$1', [C.id]);
  const paid = (await row(A)).fame_before + (await db.query('SELECT COALESCE(sum(paid),0)::int AS x FROM coins_fame WHERE user_id=$1', [A.id])).rows[0].x;
  check('staff take A out of the halls', paid === 100 && (await call(C, 'POST', '/fame/remove', { id: A.id })).status === 200, paid);
  const after = await row(A);
  check('what the halls paid goes with it, not below nothing', after.n === 0 && after.earned === 32 && after.fame_before === 0 && (await falls(A)).length === 0, after);
  check('and the staff log says how much', (await db.query(`SELECT * FROM mod_log WHERE action='fame-remove' AND target=$1`, [A.id])).rows.some((r) => /59 coins taken back/.test(JSON.stringify(r))));
  await db.query('DELETE FROM passkeys WHERE user_id=$1', [C.id]); await db.query(`UPDATE users SET role='user' WHERE id=$1`, [C.id]);

  // ---------- the app ----------
  const D = await mk('cod');
  await D.p.waitForFunction(() => globalThis.__coins?.coinState().n === 0);
  await D.p.click('button[title="Menu"]'); await D.p.click('.menu button[name=menuapps]'); await D.p.click('button[name=folder-games]').then(() => D.p.click('button[name=sub-all]'));
  await D.p.click('.apps button[name=app-hanoi]'); await D.p.waitForSelector('.hanoi');
  await D.p.evaluate(async () => { const { sfx } = await import('/src/lib/gameSound.ts'); sfx('win'); });
  await D.p.waitForSelector('.coinswon[data-won=coin]');
  check('a game won in the app shows the coin and, the first time, where coins are seen', /\+1 coin/.test(await D.p.textContent('.coinswon')) && /Your first/.test(await D.p.textContent('.coinswon')) && (await n(D)) === 1);
  if (SHOTS) await D.p.waitForTimeout(800), await D.p.screenshot({ path: `${SHOTS}/coin-won.png` });
  await D.p.waitForSelector('.coinswon', { state: 'detached' });
  await D.p.keyboard.press('Escape');
  await D.p.evaluate(() => { globalThis.__coins.endlessDone('blocks', '', 100); });
  check('the first game of one that only ever ends sets the mark', (await D.p.evaluate(() => globalThis.__coins.waiting().length)) === 0);
  await D.p.evaluate(() => { globalThis.__coins.endlessDone('blocks', '', 100); globalThis.__coins.endlessDone('blocks', '', 150); });
  await D.p.waitForFunction(() => globalThis.__coins.coinState().n === 2);
  await D.p.evaluate(async () => { await globalThis.__coins.wonWith('chess', 'a-game', 24, Date.now()); await globalThis.__coins.wonWith('chess', 'a-game', 24, Date.now()); await globalThis.__coins.wonWith('chess', 'short', 4, Date.now()); await globalThis.__coins.wonWith('chess', 'long-ago', 30, Date.now() - 3600_000); });
  const waits = await D.p.evaluate(() => globalThis.__coins.waiting().map((w) => w.at - Date.now()));
  check('a win against a person waits two to ten minutes, counts once, and only when it is new and was a real game', waits.length === 1 && waits[0] > 110_000 && waits[0] <= 600_000 && (await n(D)) === 2, waits);
  await D.p.evaluate(() => globalThis.__coins.now());
  await D.p.waitForFunction(() => globalThis.__coins.coinState().n === 3);
  await call(D, 'POST', '/fame/me', { name: `Cod ${s % 100000}` });
  await D.p.evaluate(async () => { const { fameRun } = await import('/src/lib/fame.ts'); await fameRun({ game: 'pit', opt: '', v: 5000, ref: 'ab12'.repeat(4) }).catch((e) => { throw e; }); });
  await D.p.waitForSelector('.coinswon[data-won=chest]');
  check('a place in the top ten shows the chest and what is in it', /Top 10: a chest with 20 coins/.test(await D.p.textContent('.coinswon[data-won=chest]')));
  if (SHOTS) await D.p.waitForTimeout(800), await D.p.screenshot({ path: `${SHOTS}/chest-won.png` });
  check('the picture takes no press', await D.p.evaluate(() => getComputedStyle(document.querySelector('.coinswon')).pointerEvents === 'none'));
  await D.p.reload(); await D.p.waitForSelector('.sidebar');
  await D.p.click('button[title="Menu"]'); await D.p.click('.menu button:has-text("Settings")');
  check('my number stands in Settings', (await D.p.waitForSelector('.hero .coincount')) && (await D.p.textContent('.hero .coincount')) === '23 coins');
  if (SHOTS) await D.p.waitForTimeout(800), await D.p.screenshot({ path: `${SHOTS}/coins-settings.png` });

  // The public page, and the switches.
  const E = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); E.on('pageerror', (e) => errors.push(e.message));
  await db.query(`UPDATE coins SET earned=300, before=300, n=300 WHERE user_id=$1`, [A.id]);
  await E.goto(`${URL}/profiles/${nick}`); await E.waitForSelector('.coincount');
  check('the public page shows the step', (await E.textContent('.coincount')) === '250+ coins');
  if (SHOTS) await E.screenshot({ path: `${SHOTS}/coins-page.png` });
  await A.p.reload(); await A.p.waitForSelector('.sidebar');
  await settingsPage(A.p, 'My Profile');
  check('My Profile has both switches', (await A.p.waitForSelector('text=Exact number of coins')) && /which name in the halls of fame is yours/.test(await A.p.textContent('body')));
  if (SHOTS) { await A.p.locator('text=Exact number of coins').scrollIntoViewIfNeeded(); await A.p.screenshot({ path: `${SHOTS}/coins-switches.png` }); }
} catch (e) { ok = false; console.log('FAIL', e.stack); }
check('no errors on the pages', errors.length === 0, errors);
await b.close(); await db.end();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
