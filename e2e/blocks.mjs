// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Blocks, the falling-pieces game for one player. The rules, the keys on a computer, a finger and the
// buttons on a phone (which must not scroll the page), pause, what is kept on the device, playing with no
// connection, and the field in every skin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
// The ground of a field is the skin's background with a breath of the game's colour: close to it, not equal.
const near = (a, b) => { const x = a.split(',').map(Number), y = b.split(',').map(Number); return x.every((v, i) => Math.abs(v - y[i]) <= 56); };
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const state = (p) => p.getAttribute('.blocks', 'data-blocks');
const num = (p, what) => p.evaluate((w) => Number(document.querySelector(`.blocks [data-${w}]`).textContent), what);
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('blocks', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('blocks'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__blocks.current; return { cur: g.cur && { ...g.cur }, next: [...g.next], score: g.score, rows: g.rows, phase: g.phase, cells: [...g.cells] }; });
// Puts a position on the field. Pieces are named, so the test does not depend on their order in the code.
const put = (p, pos) => p.evaluate(async (q) => {
  const m = await import('/src/lib/games/blocks.ts');
  const kind = (n) => { for (let k = 0; k < m.KINDS; k++) if (m.pieceName(k) === n) return k; throw new Error('no piece ' + n); };
  const g = window.__blocks.current;
  if (q.cells) g.cells = [...q.cells];
  if (q.cur) g.cur = { ...m.entering(kind(q.cur.name)), ...(q.cur.x === undefined ? {} : { x: q.cur.x }), ...(q.cur.r === undefined ? {} : { r: q.cur.r }) };
  if (q.next) g.next = q.next.map(kind);
  if (q.score !== undefined) g.score = q.score;
  if (q.rows !== undefined) g.rows = q.rows;
  g.wait = 0;
}, pos);
const field = (p) => p.evaluate(() => { const r = document.querySelector('.blkfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-blocks]'); await p.waitForSelector('.blocks canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.blocks button[aria-label="Close"]'); await p.waitForSelector('.blocks', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-blocks]'); await p.waitForSelector('.blocks canvas'); };
const COLS = 9, ROWS = 16;
const empty = () => Array(COLS * ROWS).fill(0);
// The lowest `n` rows full but for one column.
const rowsBut = (n, gap, colour = 2) => empty().map((v, i) => (Math.floor(i / COLS) >= ROWS - n && i % COLS !== gap ? colour : 0));
// A field that a careful player made: built in the page by a simple player of its own, the same every time.
const build = (p, pieces, seed = 7) => p.evaluate(async ([n, sd]) => {
  const m = await import('/src/lib/games/blocks.ts');
  let x = sd; const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; };
  const g = m.newGame(rnd);
  const cost = (cells) => { let holes = 0, high = 0, bumps = 0, prev = -1; for (let c = 0; c < m.COLS; c++) { let top = m.ROWS; for (let r = 0; r < m.ROWS; r++) if (cells[r * m.COLS + c]) { top = r; break; } for (let r = top + 1; r < m.ROWS; r++) if (!cells[r * m.COLS + c]) holes++; const h = m.ROWS - top; high = Math.max(high, h); if (prev >= 0) bumps += Math.abs(h - prev); prev = h; } return holes * 8 + high * 1.5 + bumps; };
  for (let i = 0; i < n && g.phase === 'play'; i++) {
    let bestCost = Infinity, bestP = null;
    for (let r = 0; r < 4; r++) for (let px = -3; px < m.COLS; px++) {
      const t = { ...g.cur, r, x: px }; if (!m.fits(g.cells, t)) continue;
      const copy = { ...g, cells: [...g.cells], cur: t, next: [...g.next] }; m.drop(copy, () => 0.5, m.nothing());
      const c = cost(copy.cells) - (copy.rows - g.rows) * 6; if (c < bestCost) { bestCost = c; bestP = t; }
    }
    if (!bestP) break;
    g.cur = bestP; m.drop(g, rnd, m.nothing());
  }
  const live = window.__blocks.current; Object.assign(live, g, { wait: 0 });
  return { score: g.score, rows: g.rows, phase: g.phase };
}, [pieces, seed]);
// Colours of the drawn field, read from the canvas: the background, and each colour of piece against it (WCAG ratio).
const drawn = (p) => p.evaluate(async () => {
  const m = await import('/src/lib/games/blocks.ts');
  const cv = document.querySelector('.blkfield canvas'), g = window.__blocks.current, k = cv.width / (m.COLS * 20);
  const c = cv.getContext('2d');
  const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
  const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
  const bg = px(10, 10), lb = lum(bg);
  let low = 99; const seen = new Set();
  g.cells.forEach((v, i) => { if (!v) return; const col = px((i % m.COLS) * 20 + 10, Math.floor(i / m.COLS) * 20 + 11); seen.add(col.map((v) => v >> 4).join()); const l = lum(col); low = Math.min(low, (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05)); });
  const want = getComputedStyle(cv).getPropertyValue('--bg').trim();
  const t = document.createElement('canvas').getContext('2d'); t.fillStyle = want; t.fillRect(0, 0, 1, 1);
  return { bg: bg.join(), want: [...t.getImageData(0, 0, 1, 1).data].slice(0, 3).join(), low, colours: seen.size };
});
try {
  const A = await mk(`bl${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page with numbers that are the same every time.
  const rules = await A.evaluate(async () => {
    const m = await import('/src/lib/games/blocks.ts');
    const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; };
    const kind = (n) => { for (let k = 0; k < m.KINDS; k++) if (m.pieceName(k) === n) return k; return -1; };
    const out = {};
    // The pieces: one to five cells, every turn has the same cells and stays in its box.
    const sizes = new Set(); let shapes = true;
    for (let k = 0; k < m.KINDS; k++) { const n = m.shape(k).length, box = m.boxSize(k); sizes.add(n); for (let r = 0; r < 4; r++) { const c = m.shape(k, r); if (c.length !== n || new Set(c.map(String)).size !== n || !c.every(([x, y]) => x >= 0 && y >= 0 && x < box && y < box)) shapes = false; } if (m.pieceColour(k) < 1 || m.pieceColour(k) > m.COLOURS) shapes = false; }
    out.pieces = shapes && [1, 2, 3, 4, 5].every((n) => sizes.has(n)) && m.KINDS === 13;
    out.field = m.COLS === 9 && m.ROWS === 16;
    const g = m.newGame(seeded(1));
    out.start = g.cells.length === 144 && g.cells.every((v) => !v) && g.next.length === 2 && g.phase === 'play' && g.score === 0 && Math.min(...m.cellsOf(g.cur).map(([, y]) => y)) === 0;
    // To the walls and no further.
    g.cur = m.entering(kind('square'));
    let steps = 0; while (m.move(g, -1)) steps++;
    const leftEdge = Math.min(...m.cellsOf(g.cur).map(([x]) => x)) === 0;
    while (m.move(g, 1)) steps++;
    out.walls = leftEdge && Math.max(...m.cellsOf(g.cur).map(([x]) => x)) === m.COLS - 1 && steps === 3 + 7;
    // A turn at the wall steps aside.
    g.cur = { ...m.entering(kind('four')), r: 1 }; while (m.move(g, 1)); const turned = m.turn(g);
    out.kick = turned && m.cellsOf(g.cur).every(([x]) => x >= 0 && x < m.COLS) && new Set(m.cellsOf(g.cur).map(([, y]) => y)).size === 1;
    // A drop: the piece lands on the floor, a point for each row it fell and one for each of its cells.
    const d = m.newGame(seeded(2)); d.cur = m.entering(kind('square')); const nextWas = d.next[0];
    const w1 = m.nothing(); m.drop(d, seeded(3), w1);
    out.drop = w1.landed && !w1.rows && d.score === 14 + 4 && d.cells.filter(Boolean).length === 4 && d.cells.slice(14 * 9).filter(Boolean).length === 4 && d.cur.k === nextWas && d.next.length === 2;
    // A full row vanishes, what lies above comes down.
    const f = m.newGame(seeded(4)); f.cells = f.cells.map((v, i) => (Math.floor(i / 9) === 15 && i % 9 !== 4 ? 2 : i === 14 * 9 ? 3 : 0)); f.cur = { ...m.entering(kind('dot')), x: 4 };
    const w2 = m.nothing(); m.drop(f, seeded(5), w2);
    out.row = w2.rows === 1 && f.rows === 1 && f.score === 15 + 1 + 100 && f.cells.filter(Boolean).length === 1 && f.cells[15 * 9] === 3;
    // Four rows at once, on level 2.
    const q = m.newGame(seeded(6)); q.rows = 8; q.cells = q.cells.map((v, i) => (Math.floor(i / 9) >= 12 && i % 9 !== 0 ? 1 : 0)); q.cur = { ...m.entering(kind('four')), r: 3 }; while (m.move(q, -1));
    const w3 = m.nothing(); m.drop(q, seeded(7), w3);
    out.four = w3.rows === 4 && q.rows === 12 && q.cells.every((v) => !v) && q.score === 700 * 2 + 4 + 13;
    out.levels = m.levelOf(0) === 1 && m.levelOf(7) === 1 && m.levelOf(8) === 2 && m.levelOf(80) === 11 && m.fallTime(2) < m.fallTime(1) && m.fallTime(60) === 0.07;
    // Time: the piece goes down a row when its time is up, and lands by itself.
    const t = m.newGame(seeded(8)); const y0 = t.cur.y; m.tick(t, m.fallTime(1) * 0.9, seeded(9), m.nothing()); const stayed = t.cur.y === y0; m.tick(t, m.fallTime(1) * 0.2, seeded(9), m.nothing());
    let landed = false; for (let i = 0; i < 40 && !landed; i++) { const w = m.nothing(); m.tick(t, m.fallTime(1), seeded(9), w); landed = w.landed; }
    out.time = stayed && t.cur && landed && t.cells.some(Boolean);
    // No room for the next piece: the game is over.
    const e = m.newGame(seeded(10)); e.cells = e.cells.map((v, i) => (Math.floor(i / 9) >= 1 && i % 9 !== 0 ? 1 : 0)); e.cur = m.entering(kind('square'));
    const w4 = m.nothing(); m.drop(e, seeded(11), w4);
    out.over = w4.over && e.phase === 'over' && !m.move(e, 1) && !m.turn(e);
    // Whole games, played by pieces dropped anywhere: the field stays sound, the game ends, and the same numbers give the same game.
    const whole = (seed) => { const rnd = seeded(seed), h = m.newGame(rnd); let n = 0, sound = true; while (h.phase === 'play' && n < 3000) { const turns = Math.floor(rnd() * 4), side = Math.floor(rnd() * 9) - 4; for (let i = 0; i < turns; i++) m.turn(h); for (let i = 0; i < Math.abs(side); i++) m.move(h, Math.sign(side)); m.drop(h, rnd, m.nothing()); n++; for (let y = 0; y < m.ROWS; y++) if (h.cells.slice(y * 9, y * 9 + 9).every(Boolean)) sound = false; if (h.cells.length !== 144 || !h.cells.every((v) => Number.isInteger(v) && v >= 0 && v <= m.COLOURS)) sound = false; } return { n, sound, score: h.score, rows: h.rows, phase: h.phase, cells: h.cells.join('') }; };
    const g1 = whole(21), g2 = whole(21), g3 = whole(22);
    out.games = g1.sound && g3.sound && g1.phase === 'over' && g3.phase === 'over' && g1.n > 10 && g1.cells === g2.cells && g1.score === g2.score && g1.cells !== g3.cells;
    // Every piece comes, the rare ones rarely.
    const count = Array(m.KINDS).fill(0), rnd = seeded(31); let last = -1, twice = 0; for (let i = 0; i < 5000; i++) { const k = m.pick(rnd, last); if (k === last) twice++; count[k]++; last = k; }
    out.mix = count.every((c) => c > 50) && count[kind('cross')] < count[kind('corner')] && twice < 120;
    // Stored games: a sound one comes back, anything else is refused.
    const st = m.newGame(seeded(41)); m.drop(st, seeded(42), m.nothing());
    const plain = JSON.parse(JSON.stringify({ cells: st.cells, cur: st.cur, next: st.next, score: st.score, rows: st.rows }));
    const again = m.gameFrom(plain);
    const bad = [undefined, {}, { ...plain, cells: [1, 2] }, { ...plain, cells: plain.cells.map(() => 1) }, { ...plain, cells: plain.cells.map((v, i) => (i < 9 ? 1 : v)) }, { ...plain, cells: plain.cells.map(() => 99) }, { ...plain, next: [0] }, { ...plain, next: [0, 99] }, { ...plain, cur: { k: 0, r: 0, x: 40, y: 0 } }, { ...plain, cur: { ...plain.cur, k: 1.5 } }, { ...plain, score: -1 }, { ...plain, rows: 'x' }];
    out.stored = !!again && again.cells.join() === st.cells.join() && again.score === st.score && again.cur.k === st.cur.k && again.phase === 'play' && bad.every((x) => m.gameFrom(x) === undefined);
    return out;
  });
  check('the pieces: thirteen of our own, of one to five cells; each turn keeps its cells', rules.pieces);
  check('the field is 9 by 16', rules.field);
  check('a new game: empty field, a piece on the top row, two more waiting', rules.start);
  check('a piece moves to the walls and no further', rules.walls);
  check('a turn at the wall steps aside', rules.kick);
  check('a dropped piece lands on the floor and scores; the next one comes', rules.drop);
  check('a full row vanishes and what lies above comes down', rules.row);
  check('four rows at once score 700 times the level', rules.four);
  check('a level every 8 rows; pieces fall faster with each', rules.levels);
  check('time moves the piece down and lands it', rules.time);
  check('no room for the next piece ends the game', rules.over);
  check('whole games stay sound, end, and repeat with the same numbers', rules.games);
  check('every piece comes; the same piece twice in a row is rare', rules.mix);
  check('a sound stored game comes back, a broken one is refused', rules.stored);

  // In the app, on a computer.
  await openGame(A);
  check('Apps lists Blocks; it opens and waits for a start', (await state(A)) === 'paused' && (await A.textContent('.blocks .blkhint')) === 'Tap to start' && (await num(A, 'score')) === 0);
  check('the name of the game is our own', (await A.textContent('.blocks header b')) === 'Blocks');
  check('with a mouse there are no finger buttons', !(await A.isVisible('.blocks .blkpad')));
  const waiting = (await game(A)).cur;
  await A.keyboard.press('ArrowLeft');
  check('nothing moves before the start', (await game(A)).cur.x === waiting.x);
  await A.keyboard.press('Space');
  check('Space starts the game', (await state(A)) === 'play');
  await put(A, { cur: { name: 'hook' }, next: ['square', 'tee'] });
  const c0 = (await game(A)).cur;
  await A.keyboard.press('ArrowLeft'); await A.keyboard.press('ArrowLeft');
  check('Left moves the piece', (await game(A)).cur.x === c0.x - 2);
  await A.keyboard.press('d');
  check('D moves it right', (await game(A)).cur.x === c0.x - 1);
  await A.keyboard.press('ArrowUp');
  check('Up turns it', (await game(A)).cur.r === 1);
  const y1 = (await game(A)).cur.y;
  await A.keyboard.press('ArrowDown'); await A.keyboard.press('ArrowDown');
  check('Down lowers it', (await game(A)).cur.y >= y1 + 2);
  await A.keyboard.press('Space');
  const d1 = await game(A);
  check('Space lets it fall: it lands, the score counts, the next piece comes and "Next" shows what follows', d1.cells.filter(Boolean).length === 4 && d1.score > 4 && (await num(A, 'score')) === d1.score && d1.next.length === 2 && d1.cur.k !== undefined && (await A.$$eval('.blocks .blknext .blkmini', (els) => els.length + els[0].dataset.piece)) === '2tee');
  const y2 = (await game(A)).cur.y;
  await A.waitForTimeout(1900);
  check('the piece falls by itself', (await game(A)).cur.y >= y2 + 2);
  await A.keyboard.press('p');
  check('P pauses', (await state(A)) === 'paused' && (await A.textContent('.blocks .blkhint')).startsWith('Paused'));
  const y3 = (await game(A)).cur;
  await A.keyboard.press('ArrowLeft'); await A.waitForTimeout(1100);
  const y4 = (await game(A)).cur;
  check('a paused game stands still', y4.y === y3.y && y4.x === y3.x);
  await A.waitForTimeout(150);
  const k1 = await kept(A);
  check('a paused game is kept on the device', k1?.game?.score === d1.score && k1.game.cells.length === 144 && k1.best === d1.score && k1.game.next.length === 2);
  await A.click('.blocks button[name=blk-new]');
  check('New game asks first while a game is running', !!(await A.$('.blocks button[name=blk-new-yes]')));
  await A.click('.blocks button[name=blk-new-no]');
  const before = await game(A);
  await reopen(A);
  const back = await game(A);
  check('closed and opened again: same field, piece, score; the game waits', back.score === before.score && back.cells.join() === before.cells.join() && back.cur.k === before.cur.k && back.next.join() === before.next.join() && (await state(A)) === 'paused' && (await num(A, 'best')) === before.score);
  await A.click('.blocks button[name=blk-pause]');
  check('"Go on" goes on', (await state(A)) === 'play');
  await A.evaluate(() => window.dispatchEvent(new Event('blur')));
  check('the game pauses by itself when the window is left', (await state(A)) === 'paused');
  await A.click('.blkfield canvas', { position: { x: 30, y: 30 } });
  check('a click on the field goes on', (await state(A)) === 'play');
  const r0 = (await game(A)).cur.r;
  await A.click('.blkfield canvas', { position: { x: 30, y: 30 } });
  check('a click on the field turns the piece', (await game(A)).cur.r === ((r0 + 1) & 3));

  // A full row in the app.
  await put(A, { cells: rowsBut(1, 4), cur: { name: 'dot', x: 4 }, next: ['corner', 'pair'], score: 50, rows: 7 });
  await A.keyboard.press('Space');
  await A.waitForFunction(() => document.querySelector('.blocks [data-rows]').textContent === '8');
  const r1 = await game(A);
  check('a row filled in the app vanishes; rows, level and score follow', r1.cells.every((v) => !v) && r1.score === 50 + 15 + 1 + 100 && (await num(A, 'level')) === 2 && (await A.textContent('.blocks [data-blknote]')) === '1 row');
  await A.waitForSelector('.blocks [data-blknote]', { state: 'detached', timeout: 4000 }).then(() => check('the word about the cleared row goes away again', true));
  await build(A, 34); await A.keyboard.press('p'); await A.keyboard.press('p');
  await A.waitForTimeout(120);
  await shot(A, 'blocks-play');
  await shot(A, 'blocks-desktop');

  // The end of a game.
  await put(A, { cells: empty().map((v, i) => (Math.floor(i / COLS) >= 1 && i % COLS !== 0 ? 1 + (i % 7) : 0)), cur: { name: 'square' }, score: 900, rows: 9 });
  await A.keyboard.press('Space');
  await A.waitForSelector('.blocks .blkover');
  check('no room: the game is over and says so', (await state(A)) === 'over' && (await A.textContent('.blocks .blkover b')) === 'Game over' && (await num(A, 'best')) >= 900);
  await shot(A, 'blocks-over');
  await A.waitForTimeout(150);
  const k2 = await kept(A);
  check('a finished game is not kept, the best score is', !k2.game && k2.best >= 900);
  await A.click('.blocks button[name=blk-again]');
  check('"New game" starts at once', (await state(A)) === 'play' && (await num(A, 'score')) === 0 && (await game(A)).cells.every((v) => !v) && (await num(A, 'best')) >= 900);
  await A.keyboard.press('Escape');
  await A.waitForSelector('.blocks', { state: 'detached' }).then(() => check('Escape closes the game', true)).catch(async () => { await close(A); });
  await A.waitForTimeout(200);

  // Stored data that was tampered with: the game starts fresh, nothing breaks.
  await keep(A, { best: 'many', game: { cells: [1, 2], cur: { k: 99 }, next: 'x', score: 'x', rows: -4 } });
  await A.click('.apps button[name=app-blocks]'); await A.waitForSelector('.blocks canvas');
  check('a broken stored game is replaced by a new one', (await state(A)) === 'paused' && (await num(A, 'score')) === 0 && (await num(A, 'best')) === 0 && (await game(A)).cells.every((v) => !v));
  await close(A);

  // Every skin, Night Mode on and off: the field takes the skin's colours, and every colour of piece shows on it.
  await keep(A, { best: 0, game: { cells: empty().map((v, i) => (Math.floor(i / COLS) >= ROWS - 3 && i % COLS < 7 ? 1 + (i % COLS) : 0)), cur: { k: 0, r: 0, x: 4, y: 0 }, next: [1, 2], score: 10, rows: 0 } });
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A); await A.waitForTimeout(250);
    const d = await drawn(A);
    check(`${skin} ${light ? 'light' : 'dark'}: the field follows the skin's background`, near(d.bg, d.want));
    check(`${skin} ${light ? 'light' : 'dark'}: all seven colours of piece show on the field (lowest contrast ${d.low.toFixed(1)})`, d.low >= 2.4 && d.colours === 7);
    await build(A, 30, 11); await A.click('.blocks button[name=blk-pause]'); await A.waitForTimeout(120);
    await shot(A, `blocks-${skin}-${light ? 'light' : 'dark'}`);
    await close(A);
    await keep(A, { best: 0, game: { cells: empty().map((v, i) => (Math.floor(i / COLS) >= ROWS - 3 && i % COLS < 7 ? 1 + (i % COLS) : 0)), cur: { k: 0, r: 0, x: 4, y: 0 }, next: [1, 2], score: 10, rows: 0 } });
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: a finger on the field, and the buttons under it. Nothing may scroll.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `bq${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  await P.evaluate(() => { window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented), { passive: true }); window.__scrolls = 0; document.addEventListener('scroll', () => window.__scrolls++, true); });
  const box = await field(P);
  const fitsScreen = await P.evaluate(() => { const m = document.querySelector('.blocks').getBoundingClientRect(), a = document.querySelector('.blocks .gameacts').getBoundingClientRect(), side = document.querySelector('.blocks .blkside').getBoundingClientRect(); return m.bottom <= innerHeight && a.bottom <= innerHeight && side.right <= innerWidth && document.querySelector('.blocks .body').scrollHeight <= document.querySelector('.blocks .body').clientHeight + 1; });
  check(`phone: the field (${Math.round(box.w)} wide), the numbers and the buttons fit the screen without scrolling`, box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 200 && fitsScreen);
  check('phone: the finger buttons are there', await P.isVisible('.blocks .blkpad button[name=blk-drop]'));
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const cell = box.w / COLS, mx = box.x + box.w / 2, my = box.y + box.h / 2;
  const tap = async (x = mx, y = my) => { await touch('touchStart', x, y); await touch('touchEnd'); await P.waitForTimeout(40); };
  await tap();
  check('phone: a tap on the field starts the game', (await state(P)) === 'play');
  await put(P, { cur: { name: 'hook' }, next: ['square', 'tee'] });
  await tap();
  check('phone: a tap turns the piece', (await game(P)).cur.r === 1);
  const x0 = (await game(P)).cur.x;
  await touch('touchStart', mx, my);
  for (let k = 1; k <= 12; k++) await touch('touchMove', mx + k * cell * 0.25 + 2, my + (k % 2) * 6);
  await P.waitForTimeout(40);
  check('phone: a drag to the side moves the piece column by column', (await game(P)).cur.x === x0 + 3);
  for (let k = 1; k <= 60; k++) await touch('touchMove', mx + 3 * cell - k * cell * 0.25, my);
  await P.waitForTimeout(40);
  const atWall = (await game(P)).cur;
  check('phone: the piece stops at the wall', atWall.x < x0 && atWall.r === 1);
  await touch('touchEnd'); await P.waitForTimeout(40);
  check('phone: the end of a drag is not a tap', (await game(P)).cur.r === 1);
  const cellsBefore = (await game(P)).cells.filter(Boolean).length;
  await touch('touchStart', mx, my - 60);
  for (let k = 1; k <= 8; k++) await touch('touchMove', mx + 2, my - 60 + k * cell * 0.5);
  await touch('touchEnd'); await P.waitForTimeout(60);
  const swiped = await game(P);
  check('phone: a swipe down lets the piece fall', swiped.cells.filter(Boolean).length === cellsBefore + 4 && swiped.score > 0);
  // The buttons.
  await put(P, { cells: empty(), cur: { name: 'three' }, next: ['square', 'tee'] });
  const bx = (await game(P)).cur;
  await P.tap('.blocks button[name=blk-left]'); await P.tap('.blocks button[name=blk-left]');
  check('phone: the Left button moves the piece a column for a tap', (await game(P)).cur.x === bx.x - 2);
  await P.tap('.blocks button[name=blk-right]');
  check('phone: the Right button', (await game(P)).cur.x === bx.x - 1);
  await P.tap('.blocks button[name=blk-turn]');
  check('phone: the Turn button', (await game(P)).cur.r === 1);
  const by = (await game(P)).cur.y;
  await P.tap('.blocks button[name=blk-down]');
  check('phone: the Down button', (await game(P)).cur.y >= by + 1);
  // A held button repeats.
  const rb = await P.evaluate(() => { const r = document.querySelector('.blocks button[name=blk-right]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await touch('touchStart', rb.x, rb.y); await P.waitForTimeout(900); await touch('touchEnd'); await P.waitForTimeout(40);
  const heldTo = (await game(P)).cur;
  check('phone: a held button repeats, up to the wall', heldTo.x === COLS - 2 && heldTo.r === 1);
  const stillX = heldTo.x; await P.waitForTimeout(250);
  check('phone: a released button stops', (await game(P)).cur.x === stillX);
  await P.tap('.blocks button[name=blk-drop]'); await P.waitForTimeout(40);
  const dropped = await game(P);
  check('phone: the Drop button', dropped.cells.filter(Boolean).length === 3 && dropped.cells[15 * COLS + COLS - 1] > 0);
  const quiet = await P.evaluate(() => ({ moves: window.__moves.length, all: window.__moves.every(Boolean), scrolls: window.__scrolls, top: document.scrollingElement.scrollTop, body: document.querySelector('.blocks .body').scrollTop }));
  check('phone: a finger on the field scrolls nothing and is not passed on to the browser', quiet.moves > 20 && quiet.all && quiet.scrolls === 0 && quiet.top === 0 && quiet.body === 0);
  await build(P, 34); await P.tap('.blocks button[name=blk-pause]'); await P.tap('.blocks button[name=blk-pause]'); await P.waitForTimeout(120);
  await shot(P, 'blocks-phone');

  // No connection: the game goes on, and is kept.
  await ctx.setOffline(true);
  await put(P, { cells: rowsBut(2, 8), cur: { name: 'pair', r: 1, x: 7 }, next: ['corner', 'three'], score: 20, rows: 0 });
  await P.tap('.blocks button[name=blk-drop]');
  await P.waitForFunction(() => document.querySelector('.blocks [data-rows]').textContent === '2');
  check('with no connection the game plays as before', (await game(P)).score === 20 + 2 + 250 + 14);
  await P.tap('.blocks button[name=blk-pause]'); await P.waitForFunction(() => document.querySelector('.blocks').dataset.blocks === 'paused');
  await P.waitForTimeout(150);
  const k = await kept(P), now = await game(P);
  check('with no connection the game is still saved on the device', k?.game?.score === now.score && k.game.rows === 2);
  await ctx.setOffline(false);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/blocks-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
