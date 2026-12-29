// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A game on the public games pages that ends among the first ten of its hall of fame: the page says so and leads to
// the messenger to sign in; the result comes along in the link, waits for the sign-in and is entered by a button.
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
const s = Date.now(), name = `Rec ${s % 100000}`;
const page = async (opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p, tag) => {
  await p.fill('input[type=email]', `${tag}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
};
const rows = async (tag) => (await db.query('SELECT f.game, f.opt, f.v FROM fame_runs f JOIN users u ON u.id=f.user_id WHERE u.email=$1 ORDER BY f.id', [`${tag}${s}@x.com`])).rows;
// The end of a game, told by the page's own copy of the module, as a game does it.
const end = (p, game, opt, v) => p.evaluate(([g, o, v]) => globalThis.__capetownFame.fameDone(g, o, v), [game, opt, v]);
const hashOf = (href) => new globalThis.URL(href).hash;
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
try {
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  await db.query(`DELETE FROM fame_runs WHERE game IN ('rooftops', 'hanoi')`); // the local database keeps earlier runs

  // A visitor: a result among the first ten.
  const G = await page(phone);
  const sent = []; G.on('request', (r) => { if (r.url().startsWith(API)) sent.push(`${r.method()} ${r.url().slice(API.length)} ${r.postData() ?? ''}`); });
  await G.goto('about:blank'); await G.goto(`${URL}/games/rooftops/#play`); await G.waitForSelector('.gamemodal.rooftops [data-fame-line=guest]');
  check('the line for visitors leads to the messenger', (await G.getAttribute('[data-fame-line=guest]', 'href')) === 'https://gatecape.app/');
  await end(G, 'rooftops', '', 321);
  await G.waitForSelector('.fameinvite[data-fame-invite=guest]');
  const text = await G.textContent('.fameinvite'), href = await G.getAttribute('.fameinvite a[data-fame-signin]', 'href');
  check('it says that this is a record and what to do', /A record! 321 is place 1/.test(text) && /sign in to GateCape/.test(text));
  check('the link leads to the messenger and carries the result behind the #', /^https:\/\/gatecape\.app\/#record=rooftops\.\.321\.[0-9a-f]{24}$/.test(href));
  check('the server was not told the result', !sent.some((x) => x.includes('321')) && sent.some((x) => x.startsWith('GET /fame/public')));
  check('the note fits a phone', await G.evaluate(() => { const r = document.querySelector('.fameinvite').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.top >= 0; }));
  await G.waitForTimeout(400); await G.screenshot({ path: `${SHOTS}/record-guest-phone.png` }).catch(() => {});
  await G.click('.fameinvite button[name=fame-invite-close]');
  check('it can be put away', !(await G.$('.fameinvite')));

  // The messenger, signed out: it says why one is here, keeps the result over the sign-in, and offers it.
  const A = await page({ viewport: { width: 1100, height: 800 } });
  await A.goto(`${URL}/app${hashOf(href)}`);
  await A.waitForSelector('[data-record-hint=rooftops]');
  check('the sign-in screen names the result', /Runner: 321/.test(await A.textContent('[data-record-hint]')) && !A.url().includes('record'));
  await A.screenshot({ path: `${SHOTS}/record-signin.png` }).catch(() => {});
  await A.reload(); await A.waitForSelector('[data-record-hint=rooftops]'); // the sign-in may leave the page and come back
  await signIn(A, 'rca');
  await A.waitForSelector('.recordoffer[data-record=rooftops][data-record-place="1"]');
  check('nothing is entered by itself', (await rows('rca')).length === 0);
  await A.fill('.recordoffer input[name=record-name]', name);
  await A.screenshot({ path: `${SHOTS}/record-offer.png` }).catch(() => {});
  await A.click('.recordoffer button[name=record-add]');
  await A.waitForSelector('.recordoffer [data-record-done]');
  check('after the button it is in the hall under that name', (await A.textContent('[data-record-done]')).includes(`place 1 in the Hall of Fame, as ${name}`) && JSON.stringify(await rows('rca')) === JSON.stringify([{ game: 'rooftops', opt: '', v: 321 }]));
  await A.click('.recordoffer button[name=record-table]');
  await A.waitForSelector('.fame[data-fame=rooftops] .famelist li.me');
  check('the table shows it', (await A.textContent('.famelist li.me')).includes('321'));
  await A.keyboard.press('Escape'); await A.reload(); await A.waitForSelector('.sidebar'); await A.waitForTimeout(1500);
  check('it is offered once', !(await A.$('.recordoffer')));

  // The same link again while signed in and listed: asks again, never sends by itself, and counts once.
  await A.goto(`${URL}/app${hashOf(href)}`); await A.waitForSelector('.recordoffer');
  check('who is listed is not asked for a name', !(await A.$('.recordoffer input')) && (await A.textContent('.recordoffer')).includes(name));
  await A.click('.recordoffer button[name=record-add]:not([disabled])'); await A.waitForSelector('.recordoffer [data-record-done]');
  check('a link opened twice counts once', (await rows('rca')).length === 1);
  await A.click('.recordoffer button[aria-label=Close]');

  // "Not now", and links that are no result of a game.
  await A.evaluate(() => { location.hash = '#record=hanoi.4.40.00112233445566778899aabb'; });
  await A.waitForSelector('.recordoffer[data-record=hanoi]');
  check('a level and a time are shown as such', /Hanoi, 4 discs/.test(await A.textContent('.recordoffer')) && (await A.textContent('.recordnum')) === '0:40');
  await A.click('.recordoffer button[name=record-no]');
  for (const bad of ['hanoi.99.40.00112233445566778899aabb', 'chess..5.00112233445566778899aabb', 'rooftops..0.00112233445566778899aabb', 'rooftops..12<b>.00', 'nothing', '__proto__..5.00112233445566778899aabb'])
    await A.evaluate((h) => { location.hash = `#record=${h}`; }, bad);
  await A.waitForTimeout(500);
  check('refused and broken links offer nothing and leave the address', !(await A.$('.recordoffer')) && (await rows('rca')).length === 1 && (await A.evaluate(() => location.hash)) === '');

  // The table is full of better ones: no note for the visitor, and a result that comes late is told so.
  for (let i = 0; i < 10; i++) await db.query(`INSERT INTO fame_runs (user_id, game, opt, v, ref) SELECT id, 'rooftops', '', $2, $3 FROM users WHERE email=$1`, [`rca${s}@x.com`, 5000 + i, `fill${i}`]);
  await A.goto(`${URL}/app#record=rooftops..400.00112233445566778899aabc`); await A.waitForSelector('.recordoffer [data-record-late]');
  check('a result that is no longer among the first ten is told so', !(await A.$('.recordoffer button[name=record-add]')));
  // A fresh public answer: hiding and showing throws the kept one away.
  await A.evaluate(async (api) => { for (const on of [false, true]) await fetch(`${api}/fame/web`, { method: 'POST', headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ on }) }); }, API);
  const H = await page(phone);
  await H.goto('about:blank'); await H.goto(`${URL}/games/rooftops/#play`); await H.waitForSelector('.gamemodal.rooftops [data-fame-line=guest]');
  await end(H, 'rooftops', '', 400); await H.waitForTimeout(1200);
  check('below the first ten: no note', !(await H.$('.fameinvite')));
  await end(H, 'rooftops', '', 9000); await H.waitForSelector('.fameinvite[data-fame-place="1"]');
  await end(H, 'rooftops', '', 10); await H.waitForTimeout(800);
  check('the note of the game before goes when the next one ends lower', !(await H.$('.fameinvite')));
  await db.query(`DELETE FROM fame_runs WHERE game='rooftops'`);

  // A puzzle that ends without words over its field: a solved Mines says the record, and "New game" takes the note away.
  await db.query(`DELETE FROM fame_runs WHERE game='mines'`);
  await H.goto('about:blank'); await H.goto(`${URL}/games/mines/#play`); await H.waitForSelector('.mines .mfc');
  await H.click('button[name=mf-small]'); await H.click('.mfc[data-i="0"]');
  let mines = null;
  for (let i = 0; i < 50 && !mines; i++) { mines = await H.evaluate(async () => (await (await import('/src/lib/storage.ts')).secureGet('mines'))?.games?.small?.m ?? null); if (!mines) await H.waitForTimeout(40); }
  for (;;) {
    const i = await H.evaluate((m) => Number([...document.querySelectorAll('.mfc')].find((c) => c.dataset.s !== 'open' && !m.includes(Number(c.dataset.i)))?.dataset.i ?? -1), mines);
    if (i < 0) break;
    await H.click(`.mfc[data-i="${i}"]`);
  }
  await H.waitForSelector('.fameinvite[data-fame-invite=guest]');
  await H.click('button[name=mf-new]'); await H.waitForTimeout(300);
  check('a new game takes the note of the last one away', !(await H.$('.fameinvite')) && (await H.getAttribute('.mines', 'data-over')) === '0');
} catch (e) { console.log('FAIL', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
