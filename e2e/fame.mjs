// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Halls of fame: one table of best results per game across everyone who chose to be listed. Nothing is sent
// before a person joins; a name is one person's; a result only replaces a worse one; time games rank the other
// way round; a won game for two counts once; leaving erases everything; staff can take a person out; the public
// games pages have no hall.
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
async function mk(tag, opts = { viewport: { width: 1100, height: 800 } }) {
  const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message));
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
const rowsOf = async (id) => (await db.query('SELECT game, opt, v FROM fame_scores WHERE user_id=$1 UNION ALL SELECT game, opt, v FROM fame_runs WHERE user_id=$1 ORDER BY game, opt, v', [id])).rows;
let refN = 0; const ref = () => (Date.now().toString(16) + String(refN++).padStart(4, '0')).padStart(16, '0').slice(-16);
const run = (u, game, opt, v, r = ref()) => call(u, 'POST', '/fame/run', { game, opt, v, ref: r });
const apps = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); await p.waitForSelector('.apps button[name=app-doubles]'); };
const table = (p) => p.$$eval('.fame .famelist li', (ls) => ls.map((l) => ({ place: l.querySelector('.place').textContent, who: l.querySelector('.who').textContent, res: l.querySelector('.res').textContent, me: l.classList.contains('me') })));
const shown = (p, game, opt = '') => p.waitForFunction(([g, o]) => { const f = document.querySelector('.fame'); return f?.dataset.fame === g && f.dataset.fameOpt === o && (f.querySelector('.famelist') || f.querySelector('[data-fame-empty]')); }, [game, opt]);
try {
  const A = await mk('fma'), B = await mk('fmb'), C = await mk('fmc');
  const an = `Ace ${s % 100000}`, bn = `Bee ${s % 100000}`;
  await db.query(`DELETE FROM fame_scores WHERE game IN ('chess','crates')`); await db.query(`DELETE FROM fame_runs`); // the local database keeps earlier runs

  // Before joining: nothing is kept, whatever is sent.
  check('the server says it has halls of fame', (await call(A, 'GET', '/config')).json.fame === true);
  check('a result from someone who is not listed is refused', (await run(A, 'doubles', '4', 500)).json.code === 'not_joined' && (await call(A, 'POST', '/fame/score', { game: 'crates', opt: '', v: 2 })).json.code === 'not_joined');
  check('and so is a win', (await call(A, 'POST', '/fame/win', { game: 'chess', ref: 'ab'.repeat(16) })).json.code === 'not_joined');

  // Play Doubles a little, then open the hall from the cup in the game's head.
  await apps(A.p);
  check('Apps has the halls of fame row', !!(await A.p.$('.apps button[name=app-fame]')));
  await A.p.click('.apps button[name=app-doubles]'); await A.p.waitForSelector('.doubles .dbltile');
  for (let i = 0; i < 40 && Number(await A.p.textContent('.doubles [data-best]')) < 8; i++) { await A.p.keyboard.press(['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'][i % 4]); await A.p.waitForTimeout(140); }
  const best = Number(await A.p.textContent('.doubles [data-best]'));
  check('a score was made', best >= 8);
  check('during the game a line says that a top ten result gets into the table', /Hall of fame.*top 10 result puts you in/.test(await A.p.textContent('.doubles [data-fame-line=out]')));
  await A.p.waitForTimeout(4000);
  check('nothing was sent while not listed', (await rowsOf(A.id)).length === 0);
  await A.p.click('.doubles button[name=game-fame]');
  await shown(A.p, 'doubles', '4');
  const text = await A.p.textContent('.fame');
  check('the hall opens on the game and board being played, empty', !!(await A.p.$('.fame [data-fame-empty]')));
  check('it says plainly what joining means', /not listed/.test(text) && /everyone who uses GateCape sees them/.test(text) && /anyone on the web, with no account/.test(text) && /not encrypted/.test(text) && /No result is sent before you join/.test(text));
  check('and that results are not checked', /are not checked/.test(text));
  await A.p.screenshot({ path: `${SHOTS}/join.png` }).catch(() => {});
  await A.p.fill('.fame input[name=fame-name]', `  ${an}  `); await A.p.click('.fame button[name=fame-join]');
  await A.p.waitForSelector('.fame [data-fame-name]');
  let t;
  check('joining lists the name; a table of single games takes finished games, not a best so far', (await db.query('SELECT fame_name FROM users WHERE id=$1', [A.id])).rows[0].fame_name === an && (await rowsOf(A.id)).length === 0 && !!(await A.p.waitForSelector('.fame [data-fame-empty]', { timeout: 15000 }).catch(() => null)));

  check('the Challenge button does not carry the cup of the hall of fame', await A.p.evaluate(() => { const d = (sel) => document.querySelector(sel)?.querySelector('path')?.getAttribute('d'); return !!d('.doubles button[name=dbl-duel]') && d('.doubles button[name=dbl-duel]') !== d('.doubles button[name=game-fame]'); }));
  check('the hall of fame has a button that says so', /^Hall of fame/.test(await A.p.textContent('.doubles button[name=game-fame-open]')));
  check('once listed, the line in the game says under which name', (await A.p.textContent('.doubles [data-fame-line=in]')).includes(`you play as ${an}`));
  // Names: one person each, nothing that passes for the service.
  check('the same name in other letters is taken', (await call(B, 'POST', '/fame/me', { name: an.toUpperCase() })).status === 409);
  check('a name of the service is refused', (await call(B, 'POST', '/fame/me', { name: 'GateCape Team' })).status === 400 && (await call(B, 'POST', '/fame/me', { name: 'Supp0rt' })).status === 400);
  check('a name with @ or markup is refused', (await call(B, 'POST', '/fame/me', { name: '@someone' })).status === 400 && (await call(B, 'POST', '/fame/me', { name: '<b>x</b>' })).status === 400 && (await call(B, 'POST', '/fame/me', { name: 'x' })).status === 400);
  await db.query('UPDATE users SET username=$2 WHERE id=$1', [C.id, `fmc${s}`]);
  check('another account\'s @username is refused as a name', (await call(B, 'POST', '/fame/me', { name: `FMC${s}` })).status === 409);
  check('B joins', (await call(B, 'POST', '/fame/me', { name: bn })).json.name === bn);

  // Every finished game among the first ten has a row of its own; one player can hold several.
  check('a best so far is not taken for a table of single games', (await call(B, 'POST', '/fame/score', { game: 'doubles', opt: '4', v: 4000 })).json.kept === false && (await rowsOf(B.id)).length === 0);
  check('a finished game gets a row and is told its place and what its chest holds', JSON.stringify((await run(B, 'doubles', '4', 1000)).json) === JSON.stringify({ ok: true, kept: true, place: 1, coins: 20 }));
  const r500 = ref();
  check('a second player stands behind', (await run(A, 'doubles', '4', 500, r500)).json.place === 2);
  check('the same player\'s next game gets its own row', (await run(A, 'doubles', '4', 800)).json.place === 2 && (await rowsOf(A.id)).length === 2);
  check('a game sent twice counts once', (await run(A, 'doubles', '4', 500, r500)).json.place === 3 && (await rowsOf(A.id)).length === 2);
  check('an equal result stands behind the earlier one', (await run(B, 'doubles', '4', 800)).json.place === 3);
  await A.p.selectOption('.fame select[name=fame-game]', 'mines'); await shown(A.p, 'mines', 'small');
  await A.p.selectOption('.fame select[name=fame-game]', 'doubles'); await shown(A.p, 'doubles', '4');
  await A.p.waitForFunction(() => document.querySelectorAll('.fame .famelist li').length === 4);
  t = await table(A.p);
  check('the table shows every game, mine marked', t.map((r) => `${r.res.replace(/\D/g, '')}${r.me ? '*' : ''}`).join() === '1000,800*,800,500*' && t[1].who === `${an} (you)` && t[0].who === bn);
  await A.p.screenshot({ path: `${SHOTS}/table.png` }).catch(() => {});
  await A.p.click('.fame button[name=fame-opt-5]'); await shown(A.p, 'doubles', '5');
  check('the other board has its own table', !!(await A.p.$('.fame [data-fame-empty]')));
  // Only the first ten: a game below them gets no row, and one that enters pushes the last one out of the table.
  for (let i = 0; i < 7; i++) await run(B, 'doubles', '5', 2000 + i);
  for (let i = 0; i < 3; i++) await run(A, 'doubles', '5', 100 + i);
  check('a game below the first ten gets no row', JSON.stringify((await run(A, 'doubles', '5', 50)).json) === JSON.stringify({ ok: true, kept: false }) && (await run(A, 'doubles', '5', 100)).json.kept === false);
  check('a better game enters', (await run(A, 'doubles', '5', 150)).json.place === 8);
  const five = (await call(C, 'GET', '/fame/top?game=doubles&opt=5')).json;
  check('the table has ten rows, the last one fell out', five.rows.length === 10 && five.rows[9].v === 101 && five.rows[7].v === 150 && five.runs === true);

  // Time: fewer seconds first.
  await run(B, 'mines', 'small', 30); await run(A, 'mines', 'small', 20); await run(A, 'mines', 'small', 27);
  const mines = (await call(C, 'GET', '/fame/top?game=mines&opt=small')).json;
  check('the faster time is first and a slower game of the same player has its own row, shown to someone who is not listed too', mines.rows.map((r) => r.v).join() === '20,27,30' && mines.rows[0].name === an && mines.rows[1].name === an && mines.mine === null);
  check('a table carries names and numbers only', mines.rows.every((r) => Object.keys(r).sort().join() === 'me,name,v') && !mines.staff);
  await A.p.selectOption('.fame select[name=fame-game]', 'mines'); await shown(A.p, 'mines', 'small');
  check('times are shown as minutes and seconds', (await table(A.p)).map((r) => r.res).join() === '0:20,0:27,0:30');
  // The tables that add up keep one row per player.
  check('Treasure still keeps one best number per player', (await call(A, 'POST', '/fame/score', { game: 'crates', opt: '', v: 3 })).json.kept === true && (await call(A, 'POST', '/fame/score', { game: 'crates', opt: '', v: 2 })).json.kept === false && (await run(A, 'crates', '', 3)).status === 400);

  // What cannot be a result.
  const bad = [{ game: 'doubles', opt: '4', v: 0 }, { game: 'doubles', opt: '4', v: 100000001 }, { game: 'doubles', opt: '6', v: 10 }, { game: 'mines', opt: 'small', v: 6000 }, { game: 'chess', opt: '', v: 5 }, { game: 'nogame', opt: '', v: 5 }, { game: 'constructor', opt: '', v: 5 }, { game: 'doubles', opt: '4', v: 1.5 }];
  let refused = true; for (const x of bad) refused = refused && (await run(A, x.game, x.opt, x.v)).status === 400;
  refused = refused && (await call(A, 'POST', '/fame/run', { game: 'doubles', opt: '4', v: 10, ref: 'not hex' })).status === 400;
  check('numbers a game cannot produce are refused', refused);

  // Games for two: a win counts once, and only a real game.
  await A.p.click('.fame button[aria-label="Close"]');
  await A.p.evaluate(async () => { const f = globalThis.__capetownFame; f.fameWin('chess', 'game-one', 24); f.fameWin('chess', 'game-one', 24); f.fameWin('chess', 'game-short', 4); f.fameWin('chess', 'game-two', 31); await f.fameFlush(); });
  check('two won games count as two, a game of four moves does not', (await rowsOf(A.id)).find((r) => r.game === 'chess')?.v === 2);
  const wref = (await db.query(`SELECT encode(ref, 'hex') AS r FROM fame_wins WHERE user_id=$1 LIMIT 1`, [A.id])).rows[0].r;
  check('the same game reported again does not count again', (await call(A, 'POST', '/fame/win', { game: 'chess', ref: wref })).json.kept === false && (await rowsOf(A.id)).find((r) => r.game === 'chess').v === 2);
  check('the server gets a hash, not the id of the game', !/game/.test(wref) && wref.length === 32);

  // The Apps row opens the halls; change of name.
  await A.p.click('.doubles button[aria-label="Close"]');
  await A.p.click('.apps button[name=app-fame]'); await shown(A.p, 'chess', '');
  check('the hall of a game for two counts wins', /Games won/.test(await A.p.textContent('.fame [data-fame-what]')) && (await table(A.p))[0].res === '2');
  await A.p.click('.fame button[name=fame-rename]'); await A.p.fill('.fame input[name=fame-name]', `${an} II`); await A.p.click('.fame button[name=fame-join]');
  await A.p.waitForFunction((n) => document.querySelector('.fame [data-fame-name]')?.textContent === n && document.querySelector('.fame .famelist li.me .who')?.textContent === `${n} (you)`, `${an} II`);
  check('the name can be changed', (await table(A.p))[0].who === `${an} II (you)`);

  // A phone: the table fits.
  const P = await mk('fmp', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await P.p.click('.tabbar button:has-text("Apps")'); await P.p.click('button[name=folder-games]').then(() => P.p.click('button[name=sub-all]')); await P.p.click('.apps button[name=app-fame]'); await shown(P.p, 'chess', '');
  await P.p.selectOption('.fame select[name=fame-game]', 'doubles'); await shown(P.p, 'doubles', '4');
  check('on a phone nothing sticks out of the window', await P.p.evaluate(() => { const m = document.querySelector('.fame').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth && m.bottom <= innerHeight && [...document.querySelectorAll('.fame .body > *')].every((e) => e.getBoundingClientRect().right <= m.right + 1); }));
  await P.p.screenshot({ path: `${SHOTS}/phone.png` }).catch(() => {});

  // Staff: sees who is who and can take a person out; nobody else can.
  check('someone who is not staff cannot remove anybody', (await call(A, 'POST', '/fame/remove', { id: B.id })).status === 404);
  await db.query(`UPDATE users SET role='moderator' WHERE id=$1`, [C.id]);
  await db.query(`INSERT INTO passkeys (id, user_id, public_key) VALUES ($1,$2,'\\x00')`, [`fame-test-${s}`, C.id]);
  check('staff need the passkey for it', (await call(C, 'POST', '/fame/remove', { id: B.id })).json.code === 'passkey_required');
  await db.query('UPDATE sessions SET passkey_at=now() WHERE user_id=$1', [C.id]);
  check('staff get the account behind each row', (await call(C, 'GET', '/fame/top?game=doubles&opt=4')).json.rows.some((r) => r.id === B.id));
  check('staff take B out', (await call(C, 'POST', '/fame/remove', { id: B.id })).status === 200);
  check('the name and the results are gone, and it is in the staff log', (await rowsOf(B.id)).length === 0 && (await db.query(`SELECT 1 FROM mod_log WHERE action='fame-remove' AND target=$1`, [B.id])).rowCount === 1);
  check('B cannot join again', (await call(B, 'POST', '/fame/me', { name: `${bn} again` })).status === 403 && (await call(B, 'GET', '/fame/me')).json.removed === true);
  await db.query('DELETE FROM passkeys WHERE user_id=$1', [C.id]); await db.query(`UPDATE users SET role='user' WHERE id=$1`, [C.id]);

  // Leaving erases everything.
  await A.p.click('.fame button[name=fame-leave]'); await A.p.click('.fame button[name=fame-leave-yes]');
  await A.p.waitForSelector('.fame input[name=fame-name]');
  check('leaving erases the name, the results and the wins', (await rowsOf(A.id)).length === 0 && (await db.query('SELECT fame_name FROM users WHERE id=$1', [A.id])).rows[0].fame_name === null && (await db.query('SELECT 1 FROM fame_wins WHERE user_id=$1', [A.id])).rowCount === 0);
  check('and the table is empty again', !!(await A.p.waitForSelector('.fame [data-fame-empty]')));

  // The end of a game. A Fives board with one free cell: one move fills it, and the game is over with 246.
  const fullBoard = { best: 100, game: { c: Array.from({ length: 81 }, (_, i) => (i === 1 ? 0 : ((i % 9) + 2 * Math.floor(i / 9)) % 5 + 1)), n: [[1, 3]], score: 246, moves: 60 } };
  const playOut = async (p) => {
    await p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('fives', k); }, fullBoard);
    await p.click('.apps button[name=app-fives]'); await p.waitForSelector('.fives .fvcell');
    await p.click('.fives .fvcell[data-p="0"]'); await p.click('.fives .fvcell[data-p="1"]');
    await p.waitForFunction(() => /board is full/i.test(document.querySelector('.fives')?.textContent ?? ''));
  };
  // Someone who is not listed and whose result stands among the first ten is offered the table right there.
  const D = await mk('fmd', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await D.p.click('.tabbar button:has-text("Apps")'); await D.p.click('button[name=folder-games]').then(() => D.p.click('button[name=sub-all]'));
  await playOut(D.p);
  await D.p.waitForSelector('.fameinvite[data-fame-invite=offer]');
  check('not listed, a result in the top ten: the end of the game offers the table with the place', /246 is place 1 in the hall of fame/.test(await D.p.textContent('.fameinvite')) && /are public: in GateCape and on its web page/.test(await D.p.textContent('.fameinvite')));
  check('the note fits the phone and nothing was sent', await D.p.evaluate(() => { const r = document.querySelector('.fameinvite').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }) && (await rowsOf(D.id)).length === 0);
  await D.p.waitForTimeout(500);
  await D.p.screenshot({ path: `${SHOTS}/end-of-game.png` }).catch(() => {});
  // The name has the letters the game itself listens to (W A S D): they must land in the field.
  const dn = `Wasd ${s % 100000}`;
  await D.p.click('.fameinvite input[name=fame-invite-name]'); await D.p.keyboard.type(dn);
  check('the name can be typed while the game is open', (await D.p.inputValue('.fameinvite input[name=fame-invite-name]')) === dn);
  await D.p.click('.fameinvite button[name=fame-invite-join]');
  await D.p.waitForSelector('.fameinvite[data-fame-invite=in]');
  check('a name and one tap: listed, and told the place', /Place 1 in the hall of fame/.test(await D.p.textContent('.fameinvite')) && JSON.stringify(await rowsOf(D.id)) === JSON.stringify([{ game: 'fives', opt: '', v: 246 }]) && (await db.query('SELECT fame_name FROM users WHERE id=$1', [D.id])).rows[0].fame_name === dn);
  await D.p.screenshot({ path: `${SHOTS}/end-of-game-listed.png` }).catch(() => {});
  await D.p.click('.fameinvite button[name=fame-invite-close]'); await D.p.screenshot({ path: `${SHOTS}/line-listed.png` }).catch(() => {});
  await D.p.click('.fives [data-fame-line=in]'); await shown(D.p, 'fives', '');
  check('the line opens the table', (await table(D.p)).find((r) => r.me)?.res === '246');
  // A name that is taken is said in the note.
  const H = await mk('fmh');
  await apps(H.p); await playOut(H.p);
  await H.p.waitForSelector('.fameinvite[data-fame-invite=offer]');
  check('an equal result stands behind the earlier one', /246 is place 2/.test(await H.p.textContent('.fameinvite')));
  await H.p.fill('.fameinvite input[name=fame-invite-name]', dn.toUpperCase()); await H.p.click('.fameinvite button[name=fame-invite-join]');
  check('a taken name is refused in the note', /Somebody else/.test(await (await H.p.waitForSelector('.fameinvite [data-fame-error]')).textContent()) && (await rowsOf(H.id)).length === 0);
  await H.p.click('.fameinvite button[name=fame-invite-close]');
  check('"Not now" puts the note away', !(await H.p.$('.fameinvite')));
  // Someone who is listed: a finished game is in the table by itself, and the note tells the place.
  const E = await mk('fme');
  await apps(E.p); await E.p.click('.apps button[name=app-fame]'); await shown(E.p, 'chess', '');
  await E.p.fill('.fame input[name=fame-name]', `Eve ${s % 100000}`); await E.p.click('.fame button[name=fame-join]'); await E.p.waitForSelector('.fame [data-fame-name]');
  await E.p.click('.fame button[aria-label="Close"]');
  await playOut(E.p);
  await E.p.waitForSelector('.fameinvite[data-fame-invite=in]');
  check('listed: a finished game of Lines reaches the table by itself, and the note tells the place', (await rowsOf(E.id)).some((r) => r.game === 'fives' && r.v === 246) && /Place 2 in the hall of fame/.test(await E.p.textContent('.fameinvite')));
  // A result outside the first ten: nothing is offered.
  for (let i = 0; i < 10; i++) {
    const id = (await db.query(`INSERT INTO users (google_sub, email, name, fame_name) VALUES ($1,$2,'x',$3) RETURNING id`, [`fame-fill-${s}-${i}`, `fill${i}-${s}@x.com`, `Fill ${i} ${s % 100000}`])).rows[0].id;
    await db.query(`INSERT INTO fame_runs (user_id, game, opt, v, ref) VALUES ($1,'fives','',$2,'fill')`, [id, 1000 + i]);
  }
  const K = await mk('fmk');
  await apps(K.p); await playOut(K.p);
  await K.p.waitForTimeout(3000);
  check('a result outside the top ten: no note', !(await K.p.$('.fameinvite')));
  await db.query(`DELETE FROM users WHERE google_sub LIKE $1`, [`fame-fill-${s}-%`]);

  // The first question to the server failed (no connection at the start): it is asked again, not given up.
  const F = await (await b.newContext({ viewport: { width: 1100, height: 800 } })).newPage(); F.on('pageerror', (e) => errors.push(e.message));
  let dropped = 0; await F.route('**/fame/me', (r) => (dropped++ < 1 ? r.abort() : r.continue()));
  await F.goto(URL); await F.fill('input[type=email]', `fmf${s}@x.com`); await F.click('.devlogin button:has-text("Sign in")');
  await F.waitForSelector('.welcome'); await F.click('.welcome button:has-text("Continue")'); await F.waitForSelector('.sidebar');
  await apps(F); await F.click('.apps button[name=app-fame]');
  check('a failed first check of "am I listed" is made again', !!(await F.waitForSelector('.fame input[name=fame-name]', { timeout: 8000 }).catch(() => null)) && dropped >= 2);

  // The public games pages (no account) have no hall and ask the server nothing.
  const G = await (await b.newContext()).newPage(); G.on('pageerror', (e) => errors.push(e.message));
  const asked = []; G.on('request', (r) => { if (r.url().startsWith(API)) asked.push(r.url()); });
  await G.goto('about:blank'); await G.goto(`${URL}/games/doubles/#play`); await G.waitForSelector('.gamemodal button[name=game-sound]');
  check('the public games page has no cup and asks the server only how often the games were played', !(await G.$('button[name=game-fame]')) && asked.every((u) => u === `${API}/plays` || u === `${API}/visit` || u === `${API}/favorites`));
  check('it says in the game that there is no account and results stay in the browser, with a way to sign in', /No account: results stay in this browser/.test(await G.textContent('.gamemodal [data-fame-line=guest]')) && (await G.getAttribute('.gamemodal a[data-fame-line=guest]', 'href')) === 'https://gatecape.app/');
  await G.setViewportSize({ width: 390, height: 844 }); await G.waitForTimeout(300);
  check('the line fits a phone', await G.evaluate(() => { const l = document.querySelector('.gamemodal .gfame').getBoundingClientRect(); return l.left >= 0 && l.right <= innerWidth && l.height < 36; }));
  await G.screenshot({ path: `${SHOTS}/line-guest.png` }).catch(() => {});
} catch (e) { console.log('FAIL', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
