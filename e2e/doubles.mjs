// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Doubles, the game for one player. The rules, keys on a computer, swipes on a phone (which must not
// scroll the page), what is kept on the device, playing with no connection, and the tiles in every skin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
// Contrast of the number on a tile against the tile (WCAG ratio).
const contrast = (p, v) => p.evaluate((v) => {
  const el = document.querySelector(`.dbltile[data-v="${v}"] i`); if (!el) return 0;
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (col) => { c.clearRect(0, 0, 1, 1); c.fillStyle = col; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (col) => { const [r, g, bl] = rgb(col).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const st = getComputedStyle(el), a = lum(st.color), d = lum(st.backgroundColor);
  return (Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05);
}, v);
const board = (p) => p.evaluate(() => { const n = Number(document.querySelector('.doubles').dataset.doubles), c = Array(n * n).fill(0); for (const t of document.querySelectorAll('.dbltile[data-v]')) c[Number(t.dataset.p)] = Number(t.dataset.v); return c; });
const score = (p) => p.evaluate(() => Number(document.querySelector('.doubles [data-score]').textContent));
const best = (p) => p.evaluate(() => Number(document.querySelector('.doubles [data-best]').textContent));
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('doubles', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('doubles'));
// What a slide must give, worked out here and not by the app: every line packed to the front, equal neighbours joined once.
const expectSlide = (c, n, dir) => {
  const out = Array(n * n).fill(0); let gained = 0;
  for (let a = 0; a < n; a++) {
    const idx = []; for (let k = 0; k < n; k++) { const j = dir === 'left' || dir === 'up' ? k : n - 1 - k; idx.push(dir === 'left' || dir === 'right' ? a * n + j : j * n + a); }
    const vals = idx.map((i) => c[i]).filter(Boolean), res = [];
    for (let i = 0; i < vals.length; i++) { if (vals[i] === vals[i + 1]) { res.push(vals[i] * 2); gained += vals[i] * 2; i++; } else res.push(vals[i]); }
    res.forEach((v, i) => { out[idx[i]] = v; });
  }
  return { out, gained };
};
// After a move the board is the slide plus exactly one new 2 or 4 on a cell that was free.
const movedRight = (before, after, n, dir) => {
  const { out } = expectSlide(before, n, dir);
  const diff = after.map((v, i) => (v !== out[i] ? i : -1)).filter((i) => i >= 0);
  return diff.length === 1 && out[diff[0]] === 0 && (after[diff[0]] === 2 || after[diff[0]] === 4);
};
const same = (a, c) => a.length === c.length && a.every((v, i) => v === c[i]);
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-doubles]'); await p.waitForSelector('.doubles .dbltile');
};
const reopen = async (p) => { await p.click('.doubles button[aria-label="Close"]'); await p.waitForSelector('.doubles', { state: 'detached' }); await p.click('.apps button[name=app-doubles]'); await p.waitForSelector('.doubles .dbltile'); };
try {
  const A = await mk(`da${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules.
  const rules = await A.evaluate(async () => {
    const d = await import('/src/lib/games/doubles.ts');
    const mkb = (n, c) => d.boardFrom(n, { c, score: 0 });
    const seq = (xs) => { let i = 0; return () => xs[i++ % xs.length]; };
    const after = d.slide(mkb(4, [2, 2, 2, 2, 4, 0, 4, 8, 0, 0, 0, 2, 2, 4, 2, 4]), 'left');
    const tall = d.slide(mkb(4, [2, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0]), 'down');
    const stuck = mkb(4, [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]);
    const start = d.newBoard(5, seq([0.5, 0.95, 0.1, 0.2]));
    return {
      lines: [[2, 2, 2, 2], [2, 2, 4, 0], [4, 2, 2, 0], [0, 0, 0, 2], [2, 0, 2, 4], [8, 8, 8, 0], [2, 4, 8, 16]].map((l) => d.slideLine(l).line.join()).join(' '),
      left: d.cells(after.board).join(), gained: after.gained, nomove: after.board && d.slide(mkb(4, [2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 'left').moved,
      down: d.cells(tall.board).join(), stuck: d.canMove(stuck), stuckPlay: d.play(stuck, 'left') === undefined,
      canJoin: d.canMove(mkb(4, [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 4])),
      start: d.cells(start).filter(Boolean).sort().join(), startN: d.cells(start).length,
      goal: d.play(mkb(4, [1024, 1024, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 'left').goal === true,
      bad: [d.boardFrom(4, { c: [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }), d.boardFrom(4, { c: [2, 2] }), d.boardFrom(4, { c: Array(16).fill(0) }), d.boardFrom(4, { c: 'x' }), d.boardFrom(4, undefined), d.boardFrom(4, { c: [2 ** 31, ...Array(15).fill(0)] })].every((x) => x === undefined),
      badScore: d.boardFrom(4, { c: [2, ...Array(15).fill(0)], score: -5 }).score,
    };
  });
  check('rules: a line slides to the front and each tile joins once', rules.lines === '4,4,0,0 4,4,0,0 4,4,0,0 2,0,0,0 4,4,0,0 16,8,0,0 2,4,8,16');
  check('rules: a whole board to the left, and the points for it', rules.left === '4,4,0,0,8,8,0,0,2,0,0,0,2,4,2,4' && rules.gained === 16);
  check('rules: down joins from the bottom', rules.down === '0,0,0,0,0,0,0,0,4,0,0,0,8,0,0,0');
  check('rules: a slide that changes nothing is no move', rules.nomove === false);
  check('rules: a full board without equal neighbours is the end; one equal pair is not', rules.stuck === false && rules.stuckPlay && rules.canJoin);
  check('rules: a new game has two tiles (2 or 4)', rules.startN === 25 && rules.start === '2,4');
  check('rules: making 2048 is noted', rules.goal);
  check('stored data that is no real board is dropped', rules.bad && rules.badScore === 0);

  // On a computer: the row in Apps, arrow keys.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Numbers next to Chess and Checkers', !!(await A.$('.apps button[name=app-doubles]')) && !!(await A.$('.apps button[name=app-chess]')));
  await A.click('.apps button[name=app-doubles]'); await A.waitForSelector('.doubles .dbltile');
  check('a new game: 4 by 4, two tiles, score 0', (await board(A)).length === 16 && (await board(A)).filter(Boolean).length === 2 && (await score(A)) === 0);
  let good = true, total = 0, made = 0;
  const keysOf = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' };
  for (let i = 0; i < 60 && (await A.getAttribute('.doubles', 'data-over')) === '0'; i++) {
    const dir = ['left', 'down', 'right', 'up'][i % 4], before = await board(A), sc = await score(A);
    const exp = expectSlide(before, 4, dir);
    await A.keyboard.press(i % 8 < 4 ? keysOf[dir] : { left: 'a', right: 'd', up: 'w', down: 's' }[dir]);
    await A.waitForTimeout(40);
    const after = await board(A);
    if (same(exp.out, before)) { if (!same(after, before)) good = false; continue; }
    made++; total += exp.gained;
    if (!movedRight(before, after, 4, dir) || (await score(A)) !== sc + exp.gained) good = false;
  }
  check(`keys: ${made} moves, each one the slide plus one new tile, the score counts the joined tiles`, good && made >= 20 && (await score(A)) === total);
  check('best score follows the score', (await best(A)) === total && total > 0);
  await shot(A, 'doubles-desktop');

  // Undo takes back one move, once.
  const st1 = await board(A), sc1 = await score(A);
  let dirU = null; for (const d of ['left', 'up', 'right', 'down']) if (!same(expectSlide(st1, 4, d).out, st1)) { dirU = d; break; }
  if (dirU) {
    await A.keyboard.press(keysOf[dirU]); await A.waitForTimeout(40);
    await A.click('.doubles button[name=dbl-undo]');
    check('Undo gives the board and the score before the move, once', same(await board(A), st1) && (await score(A)) === sc1 && (await A.isDisabled('.doubles button[name=dbl-undo]')));
  }

  // Kept on the device: closing the window, and a restart of the app.
  const keptBoard = await board(A), keptScore = await score(A), keptBest = await best(A);
  await reopen(A);
  check('the game is still there after closing the window', same(await board(A), keptBoard) && (await score(A)) === keptScore);
  await A.reload(); await A.waitForSelector('.sidebar');
  await openGame(A);
  check('the game and the best score are still there after a restart', same(await board(A), keptBoard) && (await score(A)) === keptScore && (await best(A)) === keptBest);

  // 5 by 5 is a game of its own.
  await A.click('.doubles button[name=size-5]'); await A.waitForFunction(() => document.querySelector('.doubles').dataset.doubles === '5');
  check('5 by 5: its own new game and its own best score', (await board(A)).length === 25 && (await board(A)).filter(Boolean).length === 2 && (await best(A)) === 0);
  const b5 = await board(A); let d5 = ['left', 'up', 'right', 'down'].find((d) => !same(expectSlide(b5, 5, d).out, b5));
  await A.keyboard.press(keysOf[d5]); await A.waitForTimeout(40);
  check('5 by 5: a move follows the same rules', movedRight(b5, await board(A), 5, d5));
  await A.click('.doubles button[name=size-4]'); await A.waitForFunction(() => document.querySelector('.doubles').dataset.doubles === '4');
  check('back on 4 by 4 the other game waits', same(await board(A), keptBoard));

  // New game asks first while a game runs.
  await A.click('.doubles button[name=dbl-new]');
  check('New game asks before a running game is lost', !!(await A.$('.doubles button[name=dbl-new-yes]')));
  await A.click('.doubles button[name=dbl-new-no]');
  check('"Keep playing" keeps it', same(await board(A), keptBoard));
  await A.click('.doubles button[name=dbl-new]'); await A.click('.doubles button[name=dbl-new-yes]');
  check('"Start over" starts a new game and keeps the best score', (await board(A)).filter(Boolean).length === 2 && (await score(A)) === 0 && (await best(A)) === keptBest);

  // The end of a game, and making 2048.
  await A.click('.doubles button[aria-label="Close"]');
  await keep(A, { size: 4, best: { 4: 99999, 5: 12 }, games: { 4: { c: [8, 16, 8, 16, 16, 8, 16, 8, 8, 16, 8, 16, 32, 64, 128, 128], score: 500 } } });
  await A.click('.apps button[name=app-doubles]'); await A.waitForSelector('.doubles .dbltile');
  await A.keyboard.press('ArrowUp'); await A.waitForTimeout(40);
  check('a key that moves nothing changes nothing', (await score(A)) === 500 && (await board(A)).filter(Boolean).length === 16);
  await A.keyboard.press('ArrowRight'); await A.waitForSelector('.dblover');
  check('no moves left: the game says so, with the score', (await A.textContent('.dblover')).includes('No moves left') && (await score(A)) === 756 && (await A.getAttribute('.doubles', 'data-over')) === '1');
  await shot(A, 'doubles-over');
  await A.click('.dblover button[name=dbl-again]');
  check('New game after the end', (await board(A)).filter(Boolean).length === 2 && !(await A.$('.dblover')) && (await best(A)) === 99999);
  await A.click('.doubles button[aria-label="Close"]');
  await keep(A, { size: 4, best: { 4: 0, 5: 0 }, games: { 4: { c: [1024, 1024, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], score: 20000 } } });
  await A.click('.apps button[name=app-doubles]'); await A.waitForSelector('.doubles .dbltile');
  await A.keyboard.press('ArrowLeft'); await A.waitForSelector('.dbltile[data-v="2048"]');
  check('making 2048 is said, and the game goes on', (await A.textContent('.doubles [data-dblstatus]')).includes('2048') && !(await A.$('.dblover')));
  await A.keyboard.press('Escape'); await A.waitForSelector('.doubles', { state: 'detached' });
  check('Escape closes the game', true);

  // Stored data that was tampered with: the game starts fresh, nothing breaks.
  await keep(A, { size: 9, best: { 4: 'many', 5: -1 }, games: { 4: { c: [3, 5, 7], score: 'x' }, 5: 'no' } });
  await A.click('.apps button[name=app-doubles]'); await A.waitForSelector('.doubles .dbltile');
  check('a broken stored game is replaced by a new one', (await board(A)).length === 16 && (await board(A)).filter(Boolean).length === 2 && (await best(A)) === 0 && (await score(A)) === 0);

  // Every tile in every skin, Night Mode on and off: the number must be readable on its tile.
  const all = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 32768, 131072, 0];
  await A.click('.doubles button[aria-label="Close"]');
  await keep(A, { size: 4, best: { 4: 264000, 5: 0 }, games: { 4: { c: all, score: 264000 } } });
  const fits = () => A.evaluate(() => [...document.querySelectorAll('.dbltile i')].every((el) => { const r = document.createRange(); r.selectNodeContents(el); const t = r.getBoundingClientRect(), o = el.getBoundingClientRect(); return t.width <= o.width - 2 && t.height <= o.height - 2; }));
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    let low = 99, lowAt = 0; for (const v of all.filter(Boolean)) { const c = await contrast(A, v); if (c < low) { low = c; lowAt = v; } }
    check(`${skin} ${light ? 'light' : 'dark'}: every number is readable on its tile (lowest ${low.toFixed(1)} on ${lowAt})`, low >= 4.5);
    check(`${skin} ${light ? 'light' : 'dark'}: every number fits its tile`, await fits());
    const steps = await A.evaluate(() => new Set([...document.querySelectorAll('.dbltile[data-v] i')].slice(0, 12).map((el) => getComputedStyle(el).backgroundColor)).size);
    check(`${skin} ${light ? 'light' : 'dark'}: the first twelve tiles all differ in colour`, steps === 12);
    await shot(A, `doubles-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: swipes. They must move the tiles and must not scroll anything.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `dp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  await P.evaluate(() => { window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented), { passive: true }); window.__scrolls = 0; document.addEventListener('scroll', () => window.__scrolls++, true); });
  const box = await P.evaluate(() => { const r = document.querySelector('.dblboard').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const swipe = async (dir, fromX = box.x + box.w / 2, fromY = box.y + box.h / 2) => {
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fromX, y: fromY }] });
    for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fromX + dx * 15 * k, y: fromY + dy * 15 * k }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await P.waitForTimeout(60);
  };
  check('phone: the board fits the screen', box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 280);
  good = true; made = 0;
  for (let i = 0; i < 24 && (await P.getAttribute('.doubles', 'data-over')) === '0'; i++) {
    const dir = ['up', 'left', 'down', 'right'][i % 4], before = await board(P), exp = expectSlide(before, 4, dir);
    // Also swipes that start at the very edge of the board, next to the edge of the screen.
    await swipe(dir, i % 3 === 1 ? box.x + 6 : undefined, i % 3 === 2 ? box.y + box.h - 6 : undefined);
    const after = await board(P);
    if (same(exp.out, before)) { if (!same(after, before)) good = false; continue; }
    made++; if (!movedRight(before, after, 4, dir)) good = false;
  }
  check(`phone: ${made} swipes, each one move in the direction of the swipe`, good && made >= 8);
  const quiet = await P.evaluate(() => ({ moves: window.__moves.length, all: window.__moves.every(Boolean), scrolls: window.__scrolls, top: document.scrollingElement.scrollTop, body: document.querySelector('.doubles .body').scrollTop }));
  check('phone: a swipe on the board scrolls nothing and is not passed on to the browser', quiet.moves > 20 && quiet.all && quiet.scrolls === 0 && quiet.top === 0 && quiet.body === 0);
  const tiny = await board(P);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 100, y: box.y + 100 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + 108, y: box.y + 103 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await P.waitForTimeout(60);
  check('phone: a touch that hardly moves is no move', same(await board(P), tiny));
  await shot(P, 'doubles-phone');
  // The buttons still work by touch.
  await P.tap('.doubles button[name=size-5]'); await P.waitForFunction(() => document.querySelector('.doubles').dataset.doubles === '5');
  check('phone: buttons answer to a tap', (await board(P)).length === 25);
  await P.tap('.doubles button[name=size-4]');

  // No connection: the game goes on, and is kept.
  await ctx.setOffline(true);
  const off = await board(P); let dOff = ['left', 'up', 'right', 'down'].find((d) => !same(expectSlide(off, 4, d).out, off));
  if (dOff) { await swipe(dOff); check('with no connection a move works as before', movedRight(off, await board(P), 4, dOff)); }
  const offNow = await board(P);
  await P.waitForTimeout(150);
  const k = await kept(P);
  check('with no connection the game is still saved on the device', same(k.games[4].c, offNow));
  await ctx.setOffline(false);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/doubles-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
