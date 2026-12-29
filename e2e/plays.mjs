// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// How often each game was played: one number per game for everybody together, shown under the title of the game.
// A game counts once somebody really plays (not when a window is only opened), once per game, and what is sent
// names the game and nobody. The same on the public games pages and in the app of a signed-in person.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = '/mnt/project-files/capetown/plays';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const all = async () => (await (await fetch(`${API}/plays`)).json()).plays;
const add = (body) => fetch(`${API}/plays`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const PAST = 5900; // a little more than PLAY_MS in lib/plays.ts
/** A page that notes what it sends to be counted. */
async function mk(viewport = { width: 1100, height: 800 }, touch = false) {
  const p = await (await b.newContext({ viewport, hasTouch: touch })).newPage();
  p.setDefaultTimeout(120_000); // Empires and the other 3D games start slowly where the processor draws them.
  p.on('pageerror', (e) => { if (e.message !== 'gis is not defined') errors.push(e.message); }); // Google's script may not load on a test machine
  p.sent = [];
  p.on('request', (r) => { if (r.url() === `${API}/plays` && r.method() === 'POST') p.sent.push({ body: r.postData(), auth: !!r.headers().authorization, ref: r.headers().referer }); });
  return p;
}
const open = async (p, id) => { await p.goto('about:blank'); await p.goto(`${URL}/games/${id}/#play`); await p.waitForSelector(`.gamemodal.${id} .gtitle`, { state: 'attached' }); await p.waitForTimeout(700); };
const games = (p) => p.sent.map((x) => JSON.parse(x.body).game).join();
try {
  // The server: a number per game, no account needed, only games it knows.
  const before = await all();
  check('the server has a number for every game', Object.keys(before).length === 35 && Object.values(before).every((n) => Number.isInteger(n) && n >= 0));
  const r = await add({ game: 'claim' });
  check('a game adds one and the answer is the new number', r.status === 200 && (await r.json()).n === before.claim + 1 && (await all()).claim === before.claim + 1);
  check('two at the same moment both count', (await Promise.all([add({ game: 'claim' }), add({ game: 'claim' })])).every((x) => x.ok) && (await all()).claim === before.claim + 3);
  check('what is no game is refused', (await add({ game: 'poker' })).status === 400 && (await add({ game: 'constructor' })).status === 400 && (await add({})).status === 400);

  await Promise.all([
    // Numbers: opened only, then played, then given up for a new one.
    (async () => {
      const p = await mk(); await add({ game: 'doubles' });
      await open(p, 'doubles');
      await p.waitForSelector('.doubles [data-plays]');
      const n = Number(await p.getAttribute('.doubles [data-plays]', 'data-plays'));
      check('the game shows how often it was played', n >= 1 && /^Played [\d,]+ times?$/.test(await p.textContent('.doubles [data-plays]')));
      await p.click('.doubles button[name=game-about]');
      check('"How to play" says what is counted, and that it does not say who', /not who played/.test(await p.textContent('[data-plays-note]')));
      await p.click('button[name=game-about-ok]');
      await p.waitForTimeout(PAST);
      check('a game that is only opened does not count', p.sent.length === 0);
      const keys = async () => { for (let i = 0; i < 8; i++) { await p.keyboard.press(['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'][i % 4]); await p.waitForTimeout(150); } };
      await keys(); await p.waitForTimeout(PAST);
      check('a game that is played counts, and the number goes up', games(p) === 'doubles' && Number(await p.getAttribute('.doubles [data-plays]', 'data-plays')) >= n + 1);
      await keys(); await p.waitForTimeout(PAST);
      check('it counts once, however long it goes on', p.sent.length === 1);
      await p.click('.doubles button[name=dbl-new]'); await p.click('.doubles button[name=dbl-new-no]'); await keys(); await p.waitForTimeout(PAST);
      check('"Start over?" answered with no is still the same game', p.sent.length === 1);
      await p.click('.doubles button[name=dbl-new]'); await p.click('.doubles button[name=dbl-new-yes]'); await p.waitForTimeout(PAST);
      check('a new game nobody plays yet does not count', p.sent.length === 1);
      await keys(); await p.waitForTimeout(PAST);
      check('the new game counts when it is played', games(p) === 'doubles,doubles');
      check('what is sent names the game and nothing else', p.sent.every((x) => x.body === '{"game":"doubles"}' && !x.auth && !x.ref));
    })(),
    // Opened, touched and closed again at once.
    (async () => {
      const p = await mk(); await open(p, 'python');
      await p.keyboard.press('ArrowUp'); await p.waitForTimeout(500);
      await p.click('.python button[aria-label="Close"]'); await p.waitForTimeout(PAST);
      check('a game closed after a moment does not count', p.sent.length === 0);
    })(),
    // A game that ends early counts at its end, and the words over the finished field start nothing.
    (async () => {
      const p = await mk(); await open(p, 'python');
      await p.keyboard.press('ArrowUp'); await p.waitForTimeout(300);
      await p.evaluate(async () => (await import('/src/lib/gameSound.ts')).sfx('over'));
      await p.waitForTimeout(400);
      check('a game that ends early counts at its end', games(p) === 'python');
    })(),
    // Two at one device: the first move begins the game.
    (async () => {
      const p = await mk(); await open(p, 'chess');
      const sq = (n) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]);
      const move = async (a, c) => { await p.click(`.board [data-sq="${sq(a)}"]`); await p.click(`.board [data-sq="${sq(c)}"]`); await p.waitForTimeout(300); };
      await p.click(`.board [data-sq="${sq('e2')}"]`); await p.waitForTimeout(PAST);
      check('chess: picking a piece up is no game yet', p.sent.length === 0);
      await move('d2', 'd4'); await move('d7', 'd5');
      check('chess: the first move counts, the second does not', games(p) === 'chess');
      await p.click('button[name=lb-undo]'); await p.click('button[name=lb-undo]'); await move('e2', 'e4');
      check('chess: a first move taken back and made again is the same game', p.sent.length === 1);
      await p.click('button[name=lb-new]'); await move('e2', 'e4');
      check('chess: a new game counts', games(p) === 'chess,chess');
    })(),
    // Every game for one is counted by the same watcher from outside: a few presses and keys, and one game is sent.
    ...[0, 1, 2, 3].map(async (part) => {
      const p = await mk(), one = Object.keys(before).filter((g) => !['chess', 'checkers', 'reversi'].includes(g)).filter((_, i) => i % 4 === part), bad = [];
      await p.route(`${API}/plays`, (x) => x.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'content-type': 'application/json' }, body: '{"n":1,"plays":{}}' }));
      for (const id of one) {
        await open(p, id);
        p.sent.length = 0;
        const level = p.locator(`.gamemodal.${id} .gover button`).first();
        if (await level.count()) await level.click(); // a choice before the first game
        const box = await p.locator(`.gamemodal.${id} canvas, .gamemodal.${id} .body`).first().boundingBox();
        await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400); await p.keyboard.press('ArrowUp');
        await p.waitForTimeout(PAST);
        // A 3D game may still be drawing its first picture on a machine with no graphics card.
        for (let i = 0; i < 20 && !p.sent.length; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1000); }
        if (games(p) !== id) bad.push(`${id}: ${games(p) || 'nothing'}`);
      }
      check(`played, each counts once: ${one.join(', ')}${bad.length ? ` (${bad.join('; ')})` : ''}`, bad.length === 0);
    }),
    // A server from before this, or no connection: no number, and the game is as before.
    (async () => {
      const p = await mk();
      await p.route(`${API}/plays`, (x) => x.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{"error":"not found"}' }));
      await open(p, 'mines');
      check('an older server: no number, and the game works', !(await p.$('.mines [data-plays]')) && (await p.textContent('.mines .gtitle')) === 'Mines');
    })(),
    // Every game shows its number on a phone, with nothing cut off; also a long number.
    (async () => {
      const p = await mk({ width: 360, height: 740 }, true);
      const ids = Object.keys(before);
      await p.route(`${API}/plays`, (x) => x.request().method() === 'GET' ? x.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ plays: Object.fromEntries(ids.map((i) => [i, 123456])) }) }) : x.abort());
      const bad = [];
      for (const id of ids) {
        await p.goto('about:blank'); await p.goto(`${URL}/games/${id}/#play`); await p.waitForSelector(`.gamemodal.${id} [data-plays]`, { timeout: 15000 }).catch(() => {});
        const t = await p.evaluate((id) => { const s = document.querySelector(`.gamemodal.${id} [data-plays]`), h = s?.closest('.ghead'); return s && { text: s.textContent, cut: s.scrollWidth > s.clientWidth, wide: h.scrollWidth > h.clientWidth, seen: s.getBoundingClientRect().height > 8 }; }, id);
        if (!t || t.text !== 'Played 123,456 times' || t.cut || t.wide || !t.seen) bad.push([id, t]);
      }
      if (bad.length) console.log(JSON.stringify(bad));
      check('every game shows its number on a small phone', bad.length === 0);
    })(),
    // Signed in: the same number, and no token goes with it.
    (async () => {
      const p = await mk();
      await p.goto(URL); await p.fill('input[type=email]', `pl${Date.now()}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
      await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
      await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]'));
      await p.click('.apps button[name=app-sudoku]'); await p.waitForSelector('.gamemodal.sudoku .gtitle'); await p.waitForTimeout(600);
      await p.locator('.gamemodal.sudoku .gfield, .gamemodal.sudoku .garea').first().click(); await p.waitForTimeout(PAST);
      check('signed in: counted the same way, with no sign of the account', p.sent.length === 1 && p.sent[0].body === '{"game":"sudoku"}' && !p.sent[0].auth);
      await p.waitForSelector('.sudoku [data-plays]');
      await p.screenshot({ path: `${SHOTS}/signed-in.png` }).catch(() => {});
    })(),
  ]);
  // One address cannot push a number up without end (the last thing here: the limit then holds for ten minutes).
  let n = 0; while (n < 80 && (await add({ game: 'claim' })).ok) n++;
  check('one address is slowed down', n < 61);
} catch (e) { ok = false; console.log('stopped:', e.message); }
await b.close();
console.log('errors:', errors);
console.log(ok && !errors.length ? 'OK' : 'FAIL');
process.exit(ok && !errors.length ? 0 : 1);
