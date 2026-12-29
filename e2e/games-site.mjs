// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The public games pages: /games/ lists the games for a visitor with no account, every game has its own address
// /games/<id>/, opens and can be played there, and nothing of it touches an account's data on the device.
// Needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
// What a visitor's page tells or asks the server: how often each game was played (e2e/plays.mjs), and the steps of the visit (e2e/analytics.mjs).
const PLAYS = `${process.env.API_URL ?? 'http://localhost:8080'}/plays`;
const SHOTS = '/mnt/project-files/capetown/games-web';
const ONE = ['doubles', 'mines', 'bricks', 'sudoku', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'solitaire', 'python', 'rooftops', 'cellars', 'crates', 'salvo', 'buggies', 'rotors', 'pit', 'ahoy', 'coconuts', 'bomber', 'hanoi', 'volley', 'homeguard', 'kingdoms', 'empires', 'preferans', 'trains', 'builder', 'pizza', 'penguins', 'fashion'];
const TWO = ['chess', 'checkers', 'reversi'];
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
try {
  // Without scripts: every address answers with its own title, description, address for search engines and words.
  const ctx0 = await b.newContext({ javaScriptEnabled: false });
  const raw = await ctx0.newPage();
  await raw.goto(`${URL}/games/`);
  check('list page without scripts', /^Free browser games/.test(await raw.title()) && (await raw.locator('a.gplay').count()) === 35 && (await raw.getAttribute('link[rel=canonical]', 'href')).endsWith('/apps/games/'));
  const titles = new Set();
  for (const id of [...ONE, ...TWO]) {
    await raw.goto(`${URL}/games/${id}/`);
    const t = await raw.title(), h1 = await raw.textContent('h1'), canon = await raw.getAttribute('link[rel=canonical]', 'href'), ld = JSON.parse(await raw.textContent('script[type="application/ld+json"]'));
    titles.add(t);
    if (!t.startsWith(h1) || !canon.startsWith('https://gatecape.com/apps/games/') || ld['@type'] !== 'VideoGame' || !(await raw.textContent('.gseo')).includes('How to play')) check(`page of ${id} without scripts`, false);
  }
  check('thirty-five game pages with their own titles', titles.size === 35);
  await raw.goto(`${URL}/games/mines`);
  check('address without the last slash', (await raw.title()).startsWith('Mines'));
  const map = await (await ctx0.request.get(`${URL}/sitemap.xml`)).text();
  check('sitemap lists the games', map.includes('/apps/games/</loc>') && ['chess', 'snake', '3d-blocks', 'pirates'].every((x) => map.includes(`/apps/games/${x}/</loc>`)) && !/gatecape\.com\/games/.test(map));
  await raw.goto(URL);
  check('home page links to the games', (await raw.locator('.seo a[href="/games/"]').count()) === 1 && (await raw.locator('.seo a[href="/games/chess/"]').count()) === 1);
  await ctx0.close();

  for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport, hasTouch: name === 'phone' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    const asked = [];
    p.on('request', (r) => asked.push(r.url()));
    await p.goto(`${URL}/games/`);
    await p.waitForSelector('a.gplay[data-game]');
    check(`${name}: the page replaced the written words`, !(await p.$('.gseo')) && (await p.locator('a.gplay').count()) === 35);
    check(`${name}: nothing sideways`, await p.evaluate(() => document.querySelector('.gsite').scrollWidth <= innerWidth));
    await p.screenshot({ path: `${SHOTS}/list-${name}.png` }).catch(() => {});
    // Every game for one has a page of its own, which opens nothing by itself; Play opens the window over it, and closing leads back to the page.
    let opened = true;
    for (const id of ONE) {
      await p.click(`a.gplay[data-game=${id}]`);
      await p.waitForSelector(`[data-app-page=${id}]`);
      if (await p.$('.gamemodal')) { opened = false; console.log('opens by itself:', id); }
      await p.locator('[data-try]').first().click();
      await p.waitForSelector(`.gamemodal.${id}`);
      const fits = await p.evaluate((id) => { const r = document.querySelector(`.gamemodal.${id}`).getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }, id);
      if (new globalThis.URL(p.url()).pathname !== `/games/${id}/` || !fits || !(await p.title()).includes('free in your browser')) { opened = false; console.log('does not open:', id); }
      await p.waitForTimeout(150);
      await p.click(`.gamemodal.${id} button[aria-label="Close"]`);
      await p.waitForSelector(`.gamemodal.${id}`, { state: 'detached' });
      if (p.url() !== `${URL}/games/${id}/` || !(await p.$('.appage'))) { opened = false; console.log('does not close to its page:', id, p.url()); }
      await p.goBack(); await p.waitForSelector(`a.gplay[data-game=${id}]`);
    }
    check(`${name}: sixteen games for one open and close`, opened);

    // Doubles is played and kept: a move changes the board, and the game is there again after a reload of its address.
    await p.goto('about:blank'); await p.goto(`${URL}/games/doubles/#play`);
    await p.waitForSelector('.gamemodal.doubles');
    const board = () => p.evaluate(() => [...document.querySelectorAll('.gamemodal.doubles .dbltile[data-p]')].map((t) => `${t.dataset.p}:${t.dataset.v}`).sort().join(' '));
    const before = await board();
    for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) { await p.keyboard.press(k); await p.waitForTimeout(260); }
    const after = await board();
    await p.waitForTimeout(400);
    await p.reload(); await p.waitForSelector('.gamemodal.doubles'); await p.waitForTimeout(300);
    check(`${name}: Numbers is played and kept on the device`, before !== after && (await board()) === after);
    // "Challenge" needs a chat: a visitor is told so and shown the way to the messenger.
    await p.click('.gamemodal.doubles button[name$="-duel"], .gamemodal.doubles button:has-text("Challenge")');
    await p.waitForSelector('[data-invite]');
    check(`${name}: Challenge leads to the messenger`, (await p.getAttribute('[data-invite] a.gbtn', 'href')) === '/' && /free account/.test(await p.textContent('[data-invite]')));
    await p.screenshot({ path: `${SHOTS}/invite-${name}.png` }).catch(() => {});
    await p.keyboard.press('Escape');
    await p.waitForSelector('[data-invite]', { state: 'detached' });
    check(`${name}: Escape closes the note first`, !!(await p.$('.gamemodal.doubles')));

    // Chess for two at one device: the shortest mate, taking a move back, a new game, and the game kept over a reload.
    await p.goto('about:blank'); await p.goto(`${URL}/games/chess/#play`);
    await p.waitForSelector('[data-gameboard=chess]');
    if ((await p.getAttribute('[data-gameboard=chess]', 'data-moves')) !== '0') { await p.click('button[name=lb-new]'); await p.waitForSelector('[data-gameboard=chess][data-moves="0"]'); }
    const sq = (n) => { const f = 'abcdefgh'.indexOf(n[0]), r = 8 - Number(n[1]); return r * 8 + f; };
    const move = async (from, to) => { await p.click(`.board [data-sq="${sq(from)}"]`); await p.click(`.board [data-sq="${sq(to)}"]`); };
    await move('f2', 'f3');
    check(`${name}: chess, black is to move after white`, (await p.getAttribute('[data-gameboard=chess]', 'data-turn')) === 'b' && /Black to move/.test(await p.textContent('[data-gamestatus]')));
    await move('e2', 'e4'); // white's pawn while black is to move: nothing happens
    check(`${name}: chess, only the side to move moves`, (await p.getAttribute('[data-gameboard=chess]', 'data-moves')) === '1');
    await move('e7', 'e5'); await move('g2', 'g4');
    await p.waitForTimeout(400); // the game is written after the move
    await p.reload(); await p.waitForSelector('[data-gameboard=chess]');
    check(`${name}: chess is kept over a reload`, (await p.getAttribute('[data-gameboard=chess]', 'data-moves')) === '3');
    await move('d8', 'h4');
    await p.waitForSelector('[data-gameboard=chess][data-turn=over]');
    check(`${name}: chess, mate is seen`, /Black won by checkmate/.test(await p.textContent('[data-gamestatus]')));
    await p.screenshot({ path: `${SHOTS}/chess-${name}.png` }).catch(() => {});
    // The finished game can be taken along: every move, written the way players write them.
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button[name=gamesheet]')]);
    const sheet = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
    check(`${name}: chess, the moves of a finished game can be downloaded`, /^chess-\d{4}-\d\d-\d\d\.txt$/.test(dl.suggestedFilename()) && /^Chess\nWhite: White\nBlack: Black\nDate: \d{4}-\d\d-\d\d\nResult: Black won by checkmate \(0-1\)\n/.test(sheet) && sheet.includes('\n1. f3  e5\n2. g4  Qh4#\n') && /Thinking time: White \d+:\d\d, Black \d+:\d\d/.test(sheet));
    await p.click('button[name=lb-undo]');
    check(`${name}: chess, a move is taken back`, (await p.getAttribute('[data-gameboard=chess]', 'data-moves')) === '3' && (await p.getAttribute('[data-gameboard=chess]', 'data-turn')) === 'b');
    await p.click('button[name=resign]'); await p.click('button[name=resignyes]');
    check(`${name}: chess, giving up`, /White won by resignation/.test(await p.textContent('[data-gamestatus]')));
    await p.click('button[name=lb-new]');
    check(`${name}: chess, a new game`, (await p.getAttribute('[data-gameboard=chess]', 'data-moves')) === '0');
    // A pawn walks to the last row: the piece it becomes is picked from pictures, and what was taken on the way is shown.
    await p.evaluate(() => { window.__moved = 0; new MutationObserver((l) => { for (const x of l) if (x.target.classList?.contains('moving')) window.__moved++; }).observe(document.querySelector('.board'), { subtree: true, attributes: true, attributeFilter: ['class'] }); });
    for (const [a, c] of [['a2', 'a4'], ['b7', 'b5'], ['a4', 'b5'], ['a7', 'a6'], ['b5', 'a6'], ['c8', 'b7'], ['a6', 'b7'], ['h7', 'h6']]) await move(a, c);
    check(`${name}: chess, a piece slides to its square`, (await p.evaluate(() => window.__moved)) >= 8);
    await move('b7', 'a8');
    await p.waitForSelector('[data-promo]');
    check(`${name}: chess, the pawn's new piece is picked from four pictures, no words`, (await p.$$eval('[data-promo] button', (e) => e.map((x) => `${x.name}:${x.textContent.trim()}:${x.querySelector('svg.pc.w') ? 'pic' : ''}:${x.getAttribute('aria-label')}`).join())) === 'promo-q::pic:queen,promo-r::pic:rook,promo-b::pic:bishop,promo-n::pic:knight');
    check(`${name}: chess, the pictures are large enough to press`, await p.$eval('[data-promo] button', (e) => e.getBoundingClientRect().width >= 44));
    await p.click('[data-promo]', { position: { x: 6, y: 6 } });
    check(`${name}: chess, a press beside the pictures puts the pawn back`, !(await p.$('[data-promo]')) && (await p.getAttribute('[data-gameboard=chess]', 'data-moves')) === '8');
    await move('b7', 'a8'); await p.click('button[name=promo-n]');
    await p.waitForSelector('[data-gameboard=chess][data-moves="9"]');
    check(`${name}: chess, the pawn became the picked piece`, (await p.getAttribute(`.board .sq[data-sq="${sq('a8')}"]`, 'data-p')) === 'N');
    check(`${name}: chess, taken pieces are shown for both sides`, (await p.getAttribute('.taken[data-by=w]', 'data-taken')) === 'rbpp' && (await p.getAttribute('.taken[data-by=b]', 'data-taken')) === '' && (await p.$$('.taken[data-by=w] svg.pc.b')).length === 4 && /ahead by 12 points/.test(await p.textContent('.taken[data-by=w]')));
    // Thinking time: a clock per side, the one of the side to move runs, and a move taken back takes its time back.
    const clocks = () => p.$$eval('.taken .tkclock', (e) => e.map((x) => `${x.dataset.clock}${x.classList.contains('on') ? '+' : ''}`));
    const c1 = await clocks();
    await p.waitForTimeout(2200);
    const c2 = await clocks();
    check(`${name}: chess, each side has a clock and black's runs while black thinks`, c1.length === 2 && /\+$/.test(c2[0]) && !/\+$/.test(c2[1]) && parseInt(c2[0]) >= parseInt(c1[0]) + 2 && c2[1] === c1[1] && /^\d+:\d\d$/.test(await p.textContent('.taken[data-by=w] .tkclock')));
    await move('h6', 'h5');
    const c3 = await clocks();
    check(`${name}: chess, the thought time stays with black after the move, and white's clock runs`, parseInt(c3[0]) >= 2 && !/\+$/.test(c3[0]) && /\+$/.test(c3[1]));
    await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('[data-gameboard=chess][data-moves="10"]');
    check(`${name}: chess, the times are kept over a reload`, parseInt((await clocks())[0]) >= 2);
    await p.click('button[name=lb-undo]');
    check(`${name}: chess, a move taken back takes its time back`, parseInt((await clocks())[0]) < 2);
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${SHOTS}/chess-taken-${name}.png` }).catch(() => {});
    await p.click('button[name=lb-new]');
    // Checkers and Reversi: a first move each.
    await p.goto('about:blank'); await p.goto(`${URL}/games/checkers/#play`); await p.waitForSelector('[data-gameboard=checkers]');
    if ((await p.getAttribute('[data-gameboard=checkers]', 'data-moves')) !== '0') await p.click('button[name=lb-new]');
    await p.click('.board .sq.can'); await p.click('.board .sq.target');
    check(`${name}: checkers, a move`, (await p.getAttribute('[data-gameboard=checkers]', 'data-moves')) === '1' && (await p.getAttribute('[data-gameboard=checkers]', 'data-turn')) === 'b');
    await p.goto('about:blank'); await p.goto(`${URL}/games/reversi/#play`); await p.waitForSelector('[data-gameboard=reversi]');
    if ((await p.getAttribute('[data-gameboard=reversi]', 'data-moves')) !== '0') await p.click('button[name=lb-new]');
    check(`${name}: reversi, dark starts`, /Dark to move/.test(await p.textContent('[data-gamestatus]')) && (await p.getAttribute('.revcount', 'data-count')) === '2-2');
    await p.click('.board .sq.target');
    check(`${name}: reversi, a move turns a disc`, (await p.getAttribute('.revcount', 'data-count')) === '4-1');
    await p.screenshot({ path: `${SHOTS}/reversi-${name}.png` }).catch(() => {});
    // Back and forward in the browser follow the games.
    await p.goto(`${URL}/games/`); await p.waitForSelector('a.gplay[data-game]');
    await p.click('a.gplay[data-game=mines]'); await p.locator('[data-try=mines]').first().click(); await p.waitForSelector('.gamemodal.mines');
    await p.goBack(); await p.waitForSelector('.gamemodal.mines', { state: 'detached' });
    await p.goForward(); await p.waitForSelector('.gamemodal.mines');
    check(`${name}: back and forward`, new globalThis.URL(p.url()).pathname === '/games/mines/');
    await p.screenshot({ path: `${SHOTS}/mines-${name}.png` }).catch(() => {});

    // Apart from an account: the games keep their own database, no account list is made, and the page asked for
    // nothing but its own files (no API, no connection for messages, no encryption module).
    const dbs = await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    check(`${name}: its own store`, dbs.length === 1 && dbs[0] === 'capetown-games' && (await p.evaluate(() => localStorage.getItem('capetown.accounts'))) === null);
    const origin = new globalThis.URL(URL).origin;
    const foreign = asked.filter((u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:') && u !== PLAYS && u !== PLAYS.replace('/plays', '/visit') && u !== PLAYS.replace('/plays', '/favorites'));
    const heavy = asked.filter((u) => /mls|engine\.ts|livekit|\/lib\/api\.ts|accounts\.google/.test(u));
    check(`${name}: asks only for its own files`, foreign.length === 0 && heavy.length === 0);
    if (foreign.length || heavy.length) console.log(foreign, heavy);
    await ctx.close();
  }
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'OK' : 'FAIL', `${Math.round((Date.now() - s) / 1000)} s`);
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
