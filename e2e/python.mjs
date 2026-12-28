// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Python, the snake game for one player. The rules, the keys on a computer, swipes on a phone
// (which must not scroll the page), pause, what is kept on the device, playing with no connection, and the
// field in every skin.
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
const state = (p) => p.getAttribute('.python', 'data-python');
const waitState = (p, st) => p.waitForFunction((x) => document.querySelector('.python')?.dataset.python === x, st);
const num = (p, what) => p.evaluate((w) => Number(document.querySelector(`.python [data-${w}]`).textContent), what);
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('python', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('python'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__python.current; return { x: g.snake[0] % 18, y: Math.floor(g.snake[0] / 18), len: g.snake.length, dir: g.dir, phase: g.phase, score: g.score, eaten: g.eaten, food: g.food, berry: g.berry, stones: g.stones.length, part: g.part }; });
// So that a test step has all the time it needs: something in the page turns the python round and round a
// rectangle well inside the field, and keeps the apple out of its way unless the test puts one there.
const pilot = (p, on) => p.evaluate(async (on) => {
  clearInterval(window.__pilot); if (!on) return;
  const m = await import('/src/lib/games/python.ts');
  window.__pilot = setInterval(() => {
    const g = window.__python?.current; if (!g || g.phase !== 'play' || g.turns.length) return;
    const x = g.snake[0] % 18, y = Math.floor(g.snake[0] / 18);
    if (g.dir === 1 && y <= 3) m.turn(g, 2); else if (g.dir === 2 && x >= 14) m.turn(g, 3); else if (g.dir === 3 && y >= 20) m.turn(g, 4); else if (g.dir === 4 && x <= 3) m.turn(g, 1);
    if (!window.__appleSet) g.food = 0;
  }, 10);
}, on);
// An apple two cells in front of the head.
const appleAhead = (p) => p.evaluate(() => { const g = window.__python.current, dx = [0, 0, 1, 0, -1][g.dir], dy = [0, -1, 0, 1, 0][g.dir]; window.__appleSet = true; g.food = g.snake[0] + 2 * dx + 2 * dy * 18; });
const field = (p) => p.evaluate(() => { const r = document.querySelector('.pyfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-python]'); await p.waitForSelector('.python canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.python button[aria-label="Close"]'); await p.waitForSelector('.python', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-python]'); await p.waitForSelector('.python canvas'); };
// A stored game: a python of 4 + eaten cells (up to 16) lying in row 5, heading right, with a stone where the rules allow one.
const stored = (eaten, extra = {}) => ({ score: 10 * eaten, eaten, snake: Array.from({ length: 4 + eaten }, (_, i) => 5 * 18 + 15 - i), dir: 2, food: 15 * 18 + 9, stones: eaten >= 8 ? [10 * 18 + 4] : [], ...extra });
// Colours of the drawn field, read from the canvas, against the field's background (WCAG ratio).
const drawn = (p) => p.evaluate(async () => {
  const cv = document.querySelector('.pyfield canvas'), g = window.__python.current, k = cv.width / 18;
  const c = cv.getContext('2d');
  const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
  const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
  // Cell 1,0 is one of the cells without the chequer's tint.
  const bg = px(1.5, 0.5), lb = lum(bg);
  const ratio = (rgb) => { const l = lum(rgb); return (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05); };
  const want = getComputedStyle(cv).getPropertyValue('--bg').trim();
  const t = document.createElement('canvas').getContext('2d'); t.fillStyle = want; t.fillRect(0, 0, 1, 1);
  const mid = (cell) => [cell % 18 + 0.5, Math.floor(cell / 18) + 0.5];
  const [bx, by] = mid(g.snake[2]), [ax, ay] = mid(g.food), [sx, sy] = mid(g.stones[0]);
  return { bg: bg.join(), want: [...t.getImageData(0, 0, 1, 1).data].slice(0, 3).join(), body: ratio(px(bx, by + 0.28)), apple: ratio(px(ax, ay + 0.05)), stone: ratio(px(sx, sy)) };
});
try {
  const A = await mk(`py${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page with numbers that are the same every time.
  const rules = await A.evaluate(async () => {
    const m = await import('/src/lib/games/python.ts');
    const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; };
    const rnd = seeded(11);
    const X = m.cellX, Y = m.cellY, at = (x, y) => y * m.COLS + x;
    // Exactly n moves, whatever the speed.
    const moves = (g, n, r = rnd) => { const out = { ate: 0, berry: false, stone: false, over: false }; for (let i = 0; i < n && g.phase === 'play'; i++) m.run(g, (1 - g.part) / m.speed(g.eaten) + 1e-9, r, out); return out; };
    const lying = (cells, dir, extra = {}) => { const g = m.newGame(rnd); g.snake = cells; g.dir = dir; g.tailFrom = cells[cells.length - 1]; g.food = at(0, 0); Object.assign(g, extra); m.launch(g); return g; };
    const row = (x, y, n) => Array.from({ length: n }, (_, i) => at(x - i, y));
    // A new game.
    const n = m.newGame(rnd);
    const start = { phase: n.phase, len: n.snake.length, dir: n.dir, score: n.score, line: n.snake.every((c, i) => Y(c) === 12 && X(c) === 8 - i), foodFree: n.food >= 0 && !n.snake.includes(n.food), stones: n.stones.length, berry: n.berry };
    m.run(n, 2, rnd); const waits = X(n.snake[0]) === 8 && n.phase === 'ready';
    m.launch(n); n.food = at(0, 0); moves(n, 3);
    const crawls = X(n.snake[0]) === 11 && Y(n.snake[0]) === 12 && n.snake.length === 4 && X(n.snake[3]) === 8;
    // Turns: never straight back; two can wait, and each takes its own move.
    const t = lying(row(8, 12, 4), 2);
    m.turn(t, 4); const noBack = t.turns.length === 0;
    m.turn(t, 2); const noSame = t.turns.length === 0;
    m.turn(t, 1); m.turn(t, 4); m.turn(t, 3); const two = t.turns.join() === '1,4';
    moves(t, 1); const up = X(t.snake[0]) === 8 && Y(t.snake[0]) === 11 && t.dir === 1;
    moves(t, 1); const round = X(t.snake[0]) === 7 && Y(t.snake[0]) === 11 && t.dir === 4;
    // An apple: one cell longer, ten points, a little faster, a new apple on a free cell.
    const e = lying(row(8, 12, 4), 2, { food: at(10, 12) });
    const v0 = m.speed(e.eaten); const eo = moves(e, 2);
    const ate = { ate: eo.ate, len: e.snake.length, score: e.score, eaten: e.eaten, faster: m.speed(e.eaten) > v0, food: e.food >= 0 && !e.snake.includes(e.food), tail: X(e.snake[e.snake.length - 1]) };
    // No wall: out on one side, back in on the opposite side, on all four sides.
    const w = lying(row(16, 3, 4), 2); const wo = moves(w, 3);
    const wrapRight = !wo.over && w.phase === 'play' && w.snake.map((c) => `${X(c)},${Y(c)}`).join(' ') === '1,3 0,3 17,3 16,3';
    const wl = lying([at(1, 7), at(2, 7), at(3, 7), at(4, 7)], 4); moves(wl, 2);
    const wu = lying([at(5, 1), at(5, 2), at(5, 3), at(5, 4)], 1); moves(wu, 2);
    const wd = lying([at(9, 22), at(9, 21), at(9, 20), at(9, 19)], 3); moves(wd, 2);
    const wrapOthers = wl.phase === 'play' && wl.snake[0] === at(17, 7) && wu.phase === 'play' && wu.snake[0] === at(5, 23) && wd.phase === 'play' && wd.snake[0] === at(9, 0);
    // An apple, a stone and the own body on the far side are met like anywhere else.
    const wa = lying(row(16, 3, 4), 2, { food: at(0, 3) }); const wao = moves(wa, 2);
    const ws = lying(row(16, 3, 4), 2, { stones: [at(0, 3)] }); const wso = moves(ws, 2);
    const wb = lying([at(17, 5), at(16, 5), at(16, 6), at(17, 6), at(0, 6), at(0, 5), at(0, 4)], 2); const wbo = moves(wb, 1);
    const wrapMeets = wao.ate === 1 && wa.snake.length === 5 && wso.over && wbo.over;
    // A python lying over the edge can be stored and read back.
    const wk = m.gameFrom(JSON.parse(JSON.stringify(m.keptFrom(w))));
    const wrapKept = !!wk && wk.snake.join() === w.snake.join() && wk.dir === 2;
    const dead = lying(row(8, 12, 4), 2, { stones: [at(9, 12)] }); moves(dead, 1);
    m.turn(dead, 1); m.run(dead, 5, rnd); const overStays = dead.phase === 'over' && dead.snake[0] === at(8, 12);
    const self = lying(row(8, 12, 6), 2); m.turn(self, 3); moves(self, 1); m.turn(self, 4); moves(self, 1); m.turn(self, 1); const so = moves(self, 1);
    const bites = so.over && self.phase === 'over';
    // A python of four in a square: the head goes where the tail just left.
    const sq = lying(row(8, 12, 4), 2); m.turn(sq, 3); moves(sq, 1); m.turn(sq, 4); moves(sq, 1); m.turn(sq, 1); moves(sq, 1); m.turn(sq, 2); moves(sq, 1); m.turn(sq, 3); moves(sq, 1);
    const tailFree = sq.phase === 'play';
    const st = lying(row(8, 12, 4), 2, { stones: [at(11, 12)] }); const sto = moves(st, 4);
    const stone = sto.over && X(st.snake[0]) === 10;
    // The eighth apple brings a stone, the fifth a golden berry.
    const g8 = lying(row(8, 12, 4 + 7), 2, { eaten: 7, score: 70, food: at(9, 12) }); const o8 = moves(g8, 1);
    const stoneCame = o8.stone && g8.stones.length === 1 && X(g8.stones[0]) >= 1 && X(g8.stones[0]) <= 16 && Y(g8.stones[0]) >= 1 && Y(g8.stones[0]) <= 22 && Math.abs(X(g8.stones[0]) - 9) + Math.abs(Y(g8.stones[0]) - 12) >= m.STONE_AWAY && g8.berry < 0;
    const g5 = lying(row(8, 5, 4 + 4), 2, { eaten: 4, score: 40, food: at(9, 5) }); moves(g5, 1);
    const berryCame = g5.berry >= 0 && g5.berryLeft === m.BERRY_MOVES && !g5.snake.includes(g5.berry) && g5.berry !== g5.food && g5.stones.length === 0;
    g5.food = at(0, 23); g5.berry = at(11, 5); const bo = moves(g5, 2);
    const berryEaten = bo.berry && g5.score === 50 + m.BERRY && g5.snake.length === 9 && g5.berry < 0;
    const gone = lying(row(4, 2, 4), 2, { berry: at(0, 23), berryLeft: 3 }); moves(gone, 2); const still = gone.berry >= 0; moves(gone, 1);
    const berryGoes = still && gone.berry < 0 && gone.score === 0;
    // However the time is cut up, the same turns on the same moves give the same game.
    const play = (slice) => {
      const r = seeded(77), g = m.newGame(r); m.launch(g);
      const plan = { 4: 3, 9: 4, 12: 1, 20: 2, 26: 3, 31: 4 };
      let done = 0, tm = 0;
      while (done < 40 && g.phase === 'play') {
        if (plan[done]) m.turn(g, plan[done]);
        const need = (1 - g.part) / m.speed(g.eaten); let left = need + 1e-9;
        while (left > 0) { const d = Math.min(slice, left); m.run(g, d, r); left -= d; tm += d; }
        done++;
      }
      return JSON.stringify([g.snake, g.food, g.score, g.phase, g.stones, g.berry]);
    };
    const sameCut = play(1) === play(0.004) && play(0.004) === play(0.0131);
    // A long game played by a simple helper: what lies on the field is always in a free cell, stones never touch.
    const bot = (seed) => {
      const r = seeded(seed), g = m.newGame(r); m.launch(g);
      let fine = true, n = 0;
      const blocked = (c, x, y) => x < 0 || y < 0 || x >= m.COLS || y >= m.ROWS || g.stones.includes(c) || g.snake.slice(0, -1).includes(c);
      while (g.phase === 'play' && n++ < 6000) {
        const hx = X(g.snake[0]), hy = Y(g.snake[0]);
        const opts = [1, 2, 3, 4].filter((d) => (d + g.dir) % 2 !== 0 || d === g.dir).map((d) => { const x = hx + [0, 0, 1, 0, -1][d], y = hy + [0, -1, 0, 1, 0][d]; return { d, x, y, bad: blocked(at(x, y), x, y), far: Math.abs(x - X(g.food)) + Math.abs(y - Y(g.food)) }; }).filter((o) => !o.bad).sort((p, q) => p.far - q.far);
        if (opts.length && opts[0].d !== g.dir) m.turn(g, opts[0].d);
        moves(g, 1, r);
        if (g.phase !== 'play') break;
        if (g.snake.includes(g.food) || g.stones.includes(g.food) || (g.berry >= 0 && (g.snake.includes(g.berry) || g.stones.includes(g.berry) || g.berry === g.food))) fine = false;
        if (new Set(g.snake).size !== g.snake.length || g.snake.length !== m.START_LEN + g.eaten || g.stones.some((c) => g.snake.includes(c))) fine = false;
        for (const a of g.stones) { if (X(a) < 1 || Y(a) < 1 || X(a) > m.COLS - 2 || Y(a) > m.ROWS - 2) fine = false; for (const q of g.stones) if (a !== q && Math.abs(X(a) - X(q)) <= 1 && Math.abs(Y(a) - Y(q)) <= 1) fine = false; }
      }
      // What it was can be stored and read back.
      const k = m.keptFrom(g), back = m.gameFrom(JSON.parse(JSON.stringify(k)));
      return { fine, eaten: g.eaten, stones: g.stones.length, score: g.score, back: !!back && back.snake.join() === g.snake.join() && back.score === g.score && back.stones.join() === g.stones.join() && back.phase === 'ready' };
    };
    const bots = [3, 8, 21, 34].map(bot);
    // Stored games.
    const good = (eaten, extra = {}) => ({ score: 10 * eaten, eaten, snake: Array.from({ length: 4 + eaten }, (_, i) => at(15 - i, 5)), dir: 2, food: at(9, 15), stones: eaten >= 8 ? [at(4, 10)] : [], ...extra });
    const g1 = m.gameFrom(good(9, { score: 120 }));
    const bad = [undefined, {}, good(2, { score: 10 }), good(2, { score: 500 }), good(2, { eaten: 3 }), good(2, { dir: 4 }), good(2, { dir: 0 }), good(2, { food: at(15, 5) }), good(2, { food: 9999 }), good(2, { snake: [at(15, 5), at(14, 5), at(13, 5), at(11, 5), at(10, 5), at(9, 5)] }), good(2, { snake: [at(15, 5), at(14, 5), at(15, 5), at(14, 5), at(13, 5), at(12, 5)] }), good(2, { stones: [at(4, 10)] }), good(9, { stones: [at(0, 10)] }), good(9, { stones: [at(12, 5)] }), good(16, { stones: [at(4, 10), at(5, 11)] }), good(9, { stones: 'x' }), good(2, { snake: 'x' }), good(9, { food: at(4, 10) })].every((k) => m.gameFrom(k) === undefined);
    return {
      start, waits, crawls, noBack, noSame, two, up, round, ate, wrapRight, wrapOthers, wrapMeets, wrapKept, overStays, bites, tailFree, stone, stoneCame, berryCame, berryEaten, berryGoes, sameCut, bots,
      speeds: [m.speed(0), m.speed(10), m.speed(1000)].join(),
      good: !!g1 && g1.phase === 'ready' && g1.score === 120 && g1.snake.length === 13 && g1.stones.length === 1 && g1.berry < 0, bad,
    };
  });
  check('rules: a new game waits; a python of four in the middle heading right, an apple on a free cell, no stone', rules.start.phase === 'ready' && rules.start.len === 4 && rules.start.dir === 2 && rules.start.score === 0 && rules.start.line && rules.start.foodFree && rules.start.stones === 0 && rules.start.berry === -1 && rules.waits);
  check('rules: once started it crawls on by itself, cell by cell, and keeps its length', rules.crawls);
  check('rules: no turn straight back; two turns can wait and each takes its own move', rules.noBack && rules.noSame && rules.two && rules.up && rules.round);
  check('rules: an apple gives ten points, one more cell, more speed and a new apple on a free cell', rules.ate.ate === 1 && rules.ate.len === 5 && rules.ate.score === 10 && rules.ate.eaten === 1 && rules.ate.faster && rules.ate.food && rules.ate.tail === 6);
  check('rules: no wall: out on one side, back in on the opposite side, on all four sides', rules.wrapRight && rules.wrapOthers);
  check('rules: an apple, a stone and the own body are met across the edge too, and such a python can be stored', rules.wrapMeets && rules.wrapKept);
  check('rules: a game that is over stays over', rules.overStays);
  check('rules: biting the own body ends the game, but the cell the tail is leaving is free', rules.bites && rules.tailFree);
  check('rules: a stone ends the game', rules.stone);
  check('rules: the eighth apple brings a stone, away from the edge and from the head', rules.stoneCame);
  check('rules: the fifth apple brings a golden berry: 30 points, no growth, gone after a while', rules.berryCame && rules.berryEaten && rules.berryGoes);
  check(`rules: the speed grows with the apples up to a limit (${rules.speeds})`, rules.speeds === '6,7.5,13');
  check('rules: the game does not depend on how the time is cut up', rules.sameCut);
  check(`rules: long games by a helper keep the field in order (apples ${rules.bots.map((x) => x.eaten).join()}, stones ${rules.bots.map((x) => x.stones).join()})`, rules.bots.every((x) => x.fine && x.back) && rules.bots.some((x) => x.eaten >= 16 && x.stones >= 2));
  check('stored data: a real game is taken, anything else is dropped', rules.good && rules.bad);

  // On a computer: the row in Apps, the keys, pause.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Snake next to Solitaire, Numbers and Chess', !!(await A.$('.apps button[name=app-python]')) && !!(await A.$('.apps button[name=app-solitaire]')) && !!(await A.$('.apps button[name=app-doubles]')) && !!(await A.$('.apps button[name=app-chess]')));
  await A.click('.apps button[name=app-python]'); await A.waitForSelector('.python canvas');
  check('a new game: waiting, score 0, length 4', (await state(A)) === 'ready' && (await num(A, 'score')) === 0 && (await num(A, 'len')) === 4 && (await num(A, 'best')) === 0);
  await A.waitForTimeout(300);
  await shot(A, 'python-desktop');
  const f = await field(A);
  check('computer: the whole field is on screen', f.y >= 0 && f.y + f.h <= 760 && f.w >= 250);
  await pilot(A, true);
  await A.keyboard.press('ArrowUp'); await waitState(A, 'play');
  await A.waitForFunction(() => window.__python.current.snake[0] < 12 * 18);
  const k1 = await game(A);
  check('keys: an arrow starts the game and turns the python', k1.dir === 1 && k1.x === 8 && k1.y < 12);
  await A.waitForFunction(() => window.__python.current.dir === 2);
  await A.keyboard.press('s'); await A.waitForFunction(() => window.__python.current.dir === 3);
  check('keys: S turns down', true);
  await A.click('.python button[name=py-pause]');
  check('Pause stops the game', (await state(A)) === 'paused');
  const p1 = await game(A); await A.waitForTimeout(300); const p2 = await game(A);
  check('paused: nothing moves', p1.x === p2.x && p1.y === p2.y && p1.part === p2.part);
  await A.keyboard.press('p'); await waitState(A, 'play');
  await A.waitForFunction((y) => Math.floor(window.__python.current.snake[0] / 18) !== y || window.__python.current.dir !== 3, p1.y);
  check('P goes on: the python crawls again', true);
  await A.keyboard.press('Space');
  check('Space pauses again', (await state(A)) === 'paused');
  // An apple in its way.
  await appleAhead(A);
  await A.keyboard.press('Space'); await waitState(A, 'play');
  await A.waitForFunction(() => window.__python.current.eaten === 1);
  await A.evaluate(() => { window.__appleSet = false; });
  await A.waitForFunction(() => document.querySelector('.python [data-score]').textContent === '10');
  check('an apple eaten: score 10, length 5, shown at once', (await num(A, 'len')) === 5 && (await num(A, 'best')) === 10 && (await A.getAttribute('.python', 'data-len')) === '5');
  await A.waitForTimeout(250);
  await shot(A, 'python-play');
  // Leaving the window pauses.
  await A.evaluate(() => window.dispatchEvent(new Event('blur')));
  check('the game pauses when the window is left', (await state(A)) === 'paused');
  await A.waitForTimeout(150);
  const s1 = await kept(A);
  check('the paused game is kept on the device', s1.best === 10 && s1.game?.eaten === 1 && s1.game.snake.length === 5 && s1.game.score === 10);
  // Closed and opened again: the same game, waiting.
  await reopen(A);
  const back = await game(A);
  check('closed and opened again: the same game waits to go on', (await state(A)) === 'ready' && back.score === 10 && back.len === 5 && (await num(A, 'best')) === 10 && (await A.textContent('.pyhint')).includes('go on'));
  // New game asks first.
  await A.click('.python button[name=py-new]');
  check('New game in a running game asks first', !!(await A.$('.python button[name=py-new-yes]')));
  await A.click('.python button[name=py-new-no]');
  check('Keep playing keeps it', (await num(A, 'score')) === 10 && !(await A.$('.python button[name=py-new-yes]')));
  // Over the edge in the app: the game goes on, and the python is drawn on both sides.
  await pilot(A, false);
  await A.evaluate(() => { const g = window.__python.current; g.snake = Array.from({ length: 12 }, (_, i) => 20 * 18 + 16 - i); g.tailFrom = g.snake[11]; g.dir = 2; g.turns = []; g.food = 0; });
  await A.keyboard.press('Space'); await waitState(A, 'play');
  await A.waitForFunction(() => window.__python.current.snake[0] === 20 * 18 + 1);
  await A.keyboard.press('Space'); await A.waitForTimeout(100);
  const both = await A.evaluate(() => {
    const cv = document.querySelector('.pyfield canvas'), k = cv.width / 18, c = cv.getContext('2d'), g = window.__python.current;
    const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
    const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    const xs = g.snake.map((q) => q % 18), body = xs.slice(1, -1), ground = px(9.5, 22.5);
    const left = body.find((x) => x <= 3), right = body.find((x) => x >= 14), gap = [...Array(18).keys()].find((x) => !xs.includes(x));
    // A little below the middle of a cell there is body, but none of its marks. The head's eyes may reach into the
    // cell behind it, so the strongest of three points across the cell counts.
    const across = (x) => Math.max(...[0.2, 0.5, 0.8].map((d) => far(px(x + d, 20.78), ground)));
    return { xs: xs.join(), row: g.snake.every((q) => Math.floor(q / 18) === 20), left: left === undefined ? -1 : across(left), right: right === undefined ? -1 : across(right), gap: far(px(gap + 0.5, 20.78), ground) };
  });
  check(`over the right edge: the game goes on and the python shows on both sides (${both.xs})`, (await state(A)) === 'paused' && both.row && both.left > 40 && both.right > 40 && both.gap < 25);
  await shot(A, 'python-wrap');
  // The end: into a stone.
  await A.evaluate(() => { const g = window.__python.current; g.stones = [20 * 18 + (g.snake[0] % 18 + 3) % 18]; g.turns = []; });
  await A.keyboard.press('Space'); await waitState(A, 'over');
  check('into a stone: Game over', !!(await A.$('.pyover')) && (await A.textContent('.pyover')).includes('Game over') && (await A.textContent('.pyover')).includes('Score 10'));
  await A.waitForTimeout(200);
  const s2 = await kept(A);
  check('a finished game is not kept, the best score is', !s2.game && s2.best === 10);
  await shot(A, 'python-over');
  await A.keyboard.press('ArrowLeft'); await A.waitForTimeout(100);
  check('over stays over', (await state(A)) === 'over');
  await A.click('.pyover button[name=py-again]');
  check('New game after the end', (await state(A)) === 'ready' && (await num(A, 'score')) === 0 && (await num(A, 'best')) === 10 && (await num(A, 'len')) === 4 && !(await A.$('.pyover')));
  await A.keyboard.press('Escape'); await A.waitForSelector('.python', { state: 'detached' }); await A.waitForTimeout(200);
  check('Escape closes the game', true);

  // A stored game is taken up; one that was tampered with is replaced.
  await keep(A, { best: 900, game: stored(9) });
  await A.click('.apps button[name=app-python]'); await A.waitForSelector('.python canvas');
  const taken = await game(A);
  check('a stored game is taken up', taken.score === 90 && taken.len === 13 && taken.stones === 1 && (await num(A, 'best')) === 900 && (await state(A)) === 'ready');
  await close(A);
  await keep(A, { best: 'many', game: { score: 'x', eaten: 2, snake: [1, 2], dir: 9, food: -4, stones: 7 } });
  await A.click('.apps button[name=app-python]'); await A.waitForSelector('.python canvas');
  check('a broken stored game is replaced by a new one', (await state(A)) === 'ready' && (await num(A, 'score')) === 0 && (await num(A, 'best')) === 0 && (await num(A, 'len')) === 4);
  await close(A);

  // Every skin, Night Mode on and off: the field takes the skin's colours, and python, apple and stones show on it.
  await keep(A, { best: 0, game: stored(9) });
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    await A.evaluate(() => { const g = window.__python.current; g.berry = 17 * 18 + 5; g.berryLeft = 40; });
    await A.waitForTimeout(250);
    const d = await drawn(A);
    check(`${skin} ${light ? 'light' : 'dark'}: the field follows the skin's background`, near(d.bg, d.want));
    check(`${skin} ${light ? 'light' : 'dark'}: all shows on the field (python ${d.body.toFixed(1)}, apple ${d.apple.toFixed(1)}, stone ${d.stone.toFixed(1)})`, d.body >= 2.4 && d.apple >= 2.4 && d.stone >= 2.4);
    await shot(A, `python-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: swipes turn. Nothing may scroll.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `pp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  await P.evaluate(() => { window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented), { passive: true }); window.__scrolls = 0; document.addEventListener('scroll', () => window.__scrolls++, true); });
  const box = await field(P);
  const fits = await P.evaluate(() => { const m = document.querySelector('.python').getBoundingClientRect(), a = document.querySelector('.python .gameacts').getBoundingClientRect(); return m.bottom <= innerHeight && a.bottom <= innerHeight && document.querySelector('.python .body').scrollHeight <= document.querySelector('.python .body').clientHeight + 1; });
  check(`phone: the field (${Math.round(box.w)} wide) and the buttons fit the screen without scrolling`, box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 220 && fits);
  await P.waitForTimeout(200);
  await shot(P, 'python-phone');
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const swipe = async (dx, dy, lift = true) => { await touch('touchStart', cx, cy); for (let k = 1; k <= 5; k++) await touch('touchMove', cx + dx * k / 5, cy + dy * k / 5); if (lift) await touch('touchEnd'); };
  await pilot(P, true);
  await swipe(6, 40);
  await waitState(P, 'play');
  await P.waitForFunction(() => window.__python.current.dir === 3 && window.__python.current.snake[0] >= 13 * 18);
  check('phone: a swipe starts the game and turns the python', (await game(P)).x === 8);
  // One finger that stays down turns again: left, then up.
  await touch('touchStart', cx, cy);
  for (let k = 1; k <= 4; k++) await touch('touchMove', cx - 10 * k, cy);
  await P.waitForFunction(() => window.__python.current.dir === 4);
  for (let k = 1; k <= 4; k++) await touch('touchMove', cx - 40, cy - 10 * k);
  await P.waitForFunction(() => window.__python.current.dir === 1);
  await touch('touchEnd');
  check('phone: a finger that stays down turns it again and again', true);
  await P.click('.python button[name=py-pause]');
  check('phone: Pause', (await state(P)) === 'paused');
  await touch('touchStart', cx, cy); await touch('touchEnd');
  await waitState(P, 'play');
  check('phone: a tap goes on', true);
  const sc = await P.evaluate(() => ({ moves: window.__moves, scrolls: window.__scrolls, y: window.scrollY }));
  check('phone: swipes on the field do not scroll the page', sc.moves.length > 5 && sc.moves.every(Boolean) && sc.scrolls === 0 && sc.y === 0);
  // With no connection: an apple, a pause, and the game is kept.
  await ctx.setOffline(true);
  await appleAhead(P);
  await P.waitForFunction(() => window.__python.current.eaten === 1);
  await P.evaluate(() => { window.__appleSet = false; });
  await P.click('.python button[name=py-pause]'); await P.waitForTimeout(200);
  const off = await kept(P);
  check('with no connection the game plays on and is kept', off.game?.eaten === 1 && off.best === 10);
  await ctx.setOffline(false);

  check('no page errors', errors.length === 0);
  if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED:', e.message); ok = false; } finally { await b.close(); }
console.log(ok ? 'PYTHON OK' : 'PYTHON FAILED');
process.exit(ok ? 0 : 1);
