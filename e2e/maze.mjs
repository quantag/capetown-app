// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Maze, the maze chase game for one player. The rules and the mazes, keys on a computer, swipes on a
// phone (which must not scroll the page), pause, what is kept on the device, playing with no connection, and
// the field in every skin.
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
const state = (p) => p.getAttribute('.maze', 'data-maze');
const inState = (p, st) => p.waitForFunction((x) => document.querySelector('.maze')?.dataset.maze === x, st);
const score = (p) => p.evaluate(() => Number(document.querySelector('.maze [data-score]').textContent));
const best = (p) => p.evaluate(() => Number(document.querySelector('.maze [data-best]').textContent));
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('maze', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('maze'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__maze.current; return { phase: g.phase, lives: g.lives, score: g.score, level: g.level, left: g.left, frozen: g.frozen, me: { ...g.me }, chasers: g.chasers.map((x) => ({ ...x })) }; });
const field = (p) => p.evaluate(() => { const r = document.querySelector('.mzfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-maze]'); await p.waitForSelector('.maze canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.maze button[aria-label="Close"]'); await p.waitForSelector('.maze', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-maze]'); await p.waitForSelector('.maze canvas'); };
// Colours of the drawn field, read from the canvas: the background, and everything on it against it (WCAG ratio).
const drawn = (p) => p.evaluate(async () => {
  const m = await import('/src/lib/games/maze.ts');
  const cv = document.querySelector('.mzfield canvas'), g = window.__maze.current, k = cv.width / m.COLS;
  const c = cv.getContext('2d');
  const px = (x, y) => [...c.getImageData(Math.round((x + 0.5) * k), Math.round((y + 0.5) * k), 1, 1).data].slice(0, 3);
  const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
  // An open cell with nothing in it: the place of the fourth monster, which is not there on level 1.
  const bg = px(m.HOMES[3] % m.COLS, Math.floor(m.HOMES[3] / m.COLS)), lb = lum(bg);
  const ratio = (rgb) => { const l = lum(rgb); return (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05); };
  const dot = g.cells.findIndex((v) => v === m.DOT), star = g.cells.findIndex((v) => v === m.STAR);
  const art = await import('/src/ui/mazeArt.ts');
  const chasers = g.chasers.map((ch, i) => px(ch.x + art.MONSTER_SPOT[i][0], ch.y + art.MONSTER_SPOT[i][1]));
  const [wr, wg, wb] = [1, 3, 5].map((n) => parseInt(art.FIELD.slice(n, n + 2), 16));
  return { bg: bg.join(), want: [wr, wg, wb].join(), wall: ratio(px(0, 0)), me: ratio(px(g.me.x + art.HERO_SPOT[0], g.me.y + art.HERO_SPOT[1])), dot: ratio(px(dot % m.COLS, Math.floor(dot / m.COLS))), star: ratio(px(star % m.COLS, Math.floor(star / m.COLS))), chaser: Math.min(...chasers.map(ratio)), colours: new Set(chasers.map((x) => x.join())).size };
});
try {
  const A = await mk(`za${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page with numbers that are the same every time.
  const rules = await A.evaluate(async () => {
    const m = await import('/src/lib/games/maze.ts');
    const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; };
    const at = (x, y) => y * m.COLS + x;
    const isOpen = (cells, x, y) => x >= 0 && y >= 0 && x < m.COLS && y < m.ROWS && cells[at(x, y)] !== m.WALL;
    const ways = (cells, x, y) => [0, 1, 2, 3].filter((d) => isOpen(cells, x + m.DX[d], y + m.DY[d]));
    // The mazes: the right size, a wall all round, every open cell reachable, no dead end, the same left and right.
    const mazes = [];
    for (let l = 1; l <= m.MAZE_COUNT; l++) {
      const c = m.levelCells(l);
      const opens = c.map((v, i) => (v !== m.WALL ? i : -1)).filter((i) => i >= 0);
      const seen = new Set([m.START]), q = [m.START];
      while (q.length) { const i = q.pop(), x = i % m.COLS, y = Math.floor(i / m.COLS); for (const d of ways(c, x, y)) { const n = at(x + m.DX[d], y + m.DY[d]); if (!seen.has(n)) { seen.add(n); q.push(n); } } }
      let edge = true; for (let x = 0; x < m.COLS; x++) edge = edge && c[at(x, 0)] === m.WALL && c[at(x, m.ROWS - 1)] === m.WALL; for (let y = 0; y < m.ROWS; y++) edge = edge && c[at(0, y)] === m.WALL && c[at(m.COLS - 1, y)] === m.WALL;
      mazes.push({
        size: c.length === m.COLS * m.ROWS, edge, joined: seen.size === opens.length,
        through: opens.every((i) => ways(c, i % m.COLS, Math.floor(i / m.COLS)).length >= 2),
        mirror: c.every((v, i) => (v === m.WALL) === (c[at(m.COLS - 1 - (i % m.COLS), Math.floor(i / m.COLS))] === m.WALL)),
        places: [m.START, ...m.HOMES].every((i) => c[i] === m.OPEN) && m.STARS.every((i) => c[i] === m.STAR),
        dots: c.filter((v) => v === m.DOT).length, text: m.mazeOf(l).join(''),
      });
    }
    const start = m.newGame();
    const first = { phase: start.phase, lives: start.lives, chasers: start.chasers.length, left: start.left, x: start.me.x, y: start.me.y };
    // Nothing moves before your first move.
    const w0 = m.nothing(); m.run(start, 2, seeded(1), w0);
    const still = start.phase === 'ready' && start.me.x === first.x && start.chasers.every((c) => c.dir === -1);

    // You alone in the maze (no chasers): steering, walls, dots, turning back.
    const g = m.newGame(); g.chasers = [];
    m.steer(g, 3);
    const started = g.phase === 'play';
    let w = m.nothing(); m.run(g, 0.25, seeded(1), w);
    const moved = m.place(g.me).x < 7 && m.place(g.me).x > 5 && g.me.y === 15 && w.ate === 1 && g.score === 10;
    // Turning straight back works in the middle of a step.
    const before = m.place(g.me).x; m.steer(g, 1); const same = Math.abs(m.place(g.me).x - before) < 1e-9; w = m.nothing(); m.run(g, 0.05, seeded(1), w);
    const turned = same && m.place(g.me).x > before;
    m.steer(g, 3); w = m.nothing(); m.run(g, 3, seeded(1), w);
    const wall = g.me.x === 1 && g.me.y === 15 && g.me.dir === -1 && g.me.t === 0 && g.score === 60;
    // A wish that cannot be done yet is kept until the next opening.
    const g2 = m.newGame(); g2.chasers = []; m.steer(g2, 1); m.run(g2, 0.1, seeded(1), m.nothing()); m.steer(g2, 0); m.run(g2, 3, seeded(1), m.nothing());
    const waits = g2.me.x === 13 && g2.me.y < 15;

    // A player that walks to the nearest dot clears the level.
    const walk = (gm) => {
      const from = at(gm.me.x, gm.me.y), prev = new Map([[from, -1]]), q = [from];
      for (let i = 0; i < q.length; i++) {
        const c = q[i];
        if (c !== from && (gm.cells[c] === m.DOT || gm.cells[c] === m.STAR)) { let n = c; while (prev.get(n) !== from) n = prev.get(n); const dx = (n % m.COLS) - gm.me.x, dy = Math.floor(n / m.COLS) - gm.me.y; return dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0; }
        for (const d of ways(gm.cells, c % m.COLS, Math.floor(c / m.COLS))) { const n = at((c % m.COLS) + m.DX[d], Math.floor(c / m.COLS) + m.DY[d]); if (!prev.has(n)) { prev.set(n, c); q.push(n); } }
      }
      return -1;
    };
    const g3 = m.newGame(); g3.chasers = [];
    const total = g3.left; let ate = 0, t3 = 0, cleared = false;
    // It looks from the cell it is running to, so the turn is asked for in time.
    const ahead = (gm) => { const me = gm.me; if (me.dir < 0 || me.t === 0) return walk(gm); const x = me.x, y = me.y; me.x += m.DX[me.dir]; me.y += m.DY[me.dir]; const d = gm.cells[at(me.x, me.y)] === m.DOT || gm.cells[at(me.x, me.y)] === m.STAR ? me.dir : walk(gm); me.x = x; me.y = y; return d; };
    while (t3 < 400 && !cleared) { const d = ahead(g3); if (d >= 0) m.steer(g3, d); const h = m.nothing(); m.step(g3, seeded(2), h); if (g3.phase !== 'play' && !h.cleared) break; ate += h.ate; cleared = h.cleared; t3 += m.STEP; }
    const done = { cleared, ate, total, score: g3.score, level: g3.level, phase: g3.phase, left: g3.left, seconds: Math.round(t3), back: g3.me.x === 7 && g3.me.y === 15, four: g3.chasers.length };

    // The chasers: they stay in the corridors, and they find a player who stands still. Each touch costs a life.
    const g4 = m.newGame(); const rnd = seeded(7); const lives = []; let inside = true, t4 = 0;
    while (g4.phase !== 'over' && t4 < 600) {
      if (g4.phase === 'ready') m.steer(g4, 3);
      const h = m.nothing(); m.step(g4, rnd, h); t4 += m.STEP;
      for (const c of g4.chasers) { inside = inside && g4.cells[at(c.x, c.y)] !== m.WALL && (c.dir < 0 || c.t === 0 || g4.cells[at(c.x + m.DX[c.dir], c.y + m.DY[c.dir])] !== m.WALL) && c.t >= 0 && c.t < 1; }
      if (h.lost) lives.push(g4.lives + (g4.phase === 'ready' ? ':ready' : ':over') + (g4.phase === 'ready' ? (g4.me.x === 7 && g4.me.y === 15 && g4.chasers.every((c) => c.x === c.home % m.COLS && c.dir === -1) ? ':back' : ':not') : ''));
    }
    const o = g4.score; m.steer(g4, 1); m.run(g4, 1, rnd, m.nothing());
    const overStays = g4.phase === 'over' && g4.score === o && g4.lives === 0;
    const dotsStay = g4.score === 60 && g4.left === first.left - 6;

    // A star: the chasers stand frozen; a frozen one that you touch goes back, 200 points, the next one 400.
    const g5 = m.newGame();
    g5.me.x = 3; g5.me.y = 2; m.steer(g5, 2);
    for (const c of g5.chasers) c.wait = 5;
    let h5 = m.nothing(); m.run(g5, 0.2, seeded(3), h5);
    const froze = h5.star && g5.frozen > 0 && g5.frozen <= m.freezeTime(1) && g5.score === 50;
    // Two chasers stand frozen in your way, a third far off.
    Object.assign(g5.me, { x: 3, y: 3, t: 0, dir: 2 });
    [[3, 4], [3, 5], [13, 15]].forEach(([x, y], i) => Object.assign(g5.chasers[i], { x, y, t: 0, dir: -1, wait: 0 }));
    h5 = m.nothing(); m.run(g5, 0.25, seeded(3), h5);
    const stood = g5.chasers[2].x === 13 && g5.chasers[2].y === 15 && g5.chasers[2].t === 0;
    const caught = { n: h5.caught, score: g5.score, home: g5.chasers[0].x === 1 && g5.chasers[0].y === 1 && g5.chasers[0].wait > 0 && g5.chasers[1].x === 13 && g5.chasers[1].y === 1, lives: g5.lives };
    // The freeze runs out, and the chasers move again.
    const g6 = m.newGame(); g6.me.x = 3; g6.me.y = 2; m.steer(g6, 2);
    [[13, 15], [13, 13], [11, 15]].forEach(([x, y], i) => Object.assign(g6.chasers[i], { x, y, wait: 0 }));
    m.run(g6, 0.2, seeded(4), m.nothing());
    const c6 = () => g6.chasers.map((c) => `${c.x},${c.y},${c.t}`).join(';');
    const z0 = c6(); m.steer(g6, 3); m.run(g6, m.freezeTime(1) - 0.5, seeded(4), m.nothing()); const z1 = c6(), stillFrozen = g6.frozen > 0;
    m.run(g6, 0.6, seeded(4), m.nothing());
    const thaw = z0 === z1 && stillFrozen && g6.frozen === 0 && c6() !== z1;

    // One more life at every 5000 points, five at most.
    const g7 = m.newGame(); g7.chasers = []; g7.score = 4990; m.steer(g7, 3); const h7 = m.nothing(); m.run(g7, 0.3, seeded(1), h7);
    const g8 = m.newGame(); g8.chasers = []; g8.score = 4990; g8.lives = m.MAX_LIVES; m.steer(g8, 3); m.run(g8, 0.3, seeded(1), m.nothing());
    const life = h7.life && g7.lives === 4 && g7.score === 5000 && g8.lives === m.MAX_LIVES;

    const faster = m.chaserSpeed(2) > m.chaserSpeed(1) && m.chaserSpeed(40) === m.chaserSpeed(41) && m.chaserSpeed(40) < m.playerSpeed() && m.freezeTime(5) < m.freezeTime(1) && m.freezeTime(50) >= 3 && m.chaserCount(1) === 3 && m.chaserCount(2) === 4;

    // What comes back from the store is checked: only a real game of that level is taken.
    const cells = m.levelCells(2); cells[cells.indexOf(m.DOT)] = m.OPEN;
    const good = m.gameFrom({ level: 2, score: 250, lives: 2, cells });
    const wrongWall = [...cells]; wrongWall[0] = m.OPEN;
    const extraStar = [...cells]; extraStar[cells.indexOf(m.DOT)] = m.STAR;
    const empty = cells.map((v) => (v === m.WALL ? v : m.OPEN));
    const bad = [undefined, {}, { level: 0, score: 1, lives: 3, cells }, { level: 2, score: -1, lives: 3, cells }, { level: 2, score: 1.5, lives: 3, cells }, { level: 2, score: 1, lives: 0, cells }, { level: 2, score: 1, lives: 9, cells }, { level: 2, score: 1, lives: 3, cells: cells.slice(1) }, { level: 2, score: 1, lives: 3, cells: 'x' }, { level: 2, score: 1, lives: 3, cells: wrongWall }, { level: 2, score: 1, lives: 3, cells: extraStar }, { level: 2, score: 1, lives: 3, cells: empty }, { level: 1, score: 1, lives: 3, cells }, { level: 2, score: 1, lives: 3, cells: cells.map((v, i) => (i === 20 ? 7 : v)) }]
      .every((k) => m.gameFrom(k) === undefined);
    return { mazes, count: m.MAZE_COUNT, first, still, started, moved, turned, wall, waits, done, lives: lives.join(' '), inside, overStays, dotsStay, froze, stood, caught, thaw, life, faster,
      good: !!good && good.level === 2 && good.score === 250 && good.lives === 2 && good.phase === 'ready' && good.left === done.left - 1 && good.chasers.length === 4, bad };
  });
  check(`rules: ${rules.count} mazes of our own, each closed all round, joined up, with no dead end, the same left and right (${rules.mazes.map((x) => x.dots).join(', ')} dots)`, rules.count >= 3 && rules.mazes.every((x) => x.size && x.edge && x.joined && x.through && x.mirror && x.places && x.dots > 80) && new Set(rules.mazes.map((x) => x.text)).size === rules.count);
  check('rules: a new game waits: three lives, three chasers, nothing moves before your first move', rules.first.phase === 'ready' && rules.first.lives === 3 && rules.first.chasers === 3 && rules.still);
  check('rules: the first move starts the game; a dot is 10 points', rules.started && rules.moved);
  check('rules: turning straight back works at once', rules.turned);
  check('rules: a wall stops you; a turn asked for early is taken at the next opening', rules.wall && rules.waits);
  check(`rules: level 1 walked to the end in ${rules.done.seconds} s: all ${rules.done.total} picked up, then level 2 waits with four chasers`, rules.done.cleared && rules.done.ate === rules.done.total && rules.done.level === 2 && rules.done.phase === 'ready' && rules.done.back && rules.done.four === 4 && rules.done.left > 80);
  check(`rules: the score is 10 a dot and 50 a star (${rules.done.score})`, rules.done.score === (rules.done.total - 4) * 10 + 4 * 50);
  check(`rules: the chasers find a player who stands still; each touch costs a life and everybody goes back (${rules.lives})`, rules.lives === '2:ready:back 1:ready:back 0:over');
  check('rules: the chasers never leave the corridors', rules.inside);
  check('rules: the dots picked up stay picked up after a life is lost; a finished game stays finished', rules.dotsStay && rules.overStays);
  check('rules: a star freezes the chasers', rules.froze && rules.stood);
  check(`rules: frozen chasers that you touch go back to their place: 200 points, then 400 (score ${rules.caught.score})`, rules.caught.n === 2 && rules.caught.score === 50 + 200 + 10 + 400 && rules.caught.home && rules.caught.lives === 3);
  check('rules: the freeze runs out and the chasers move again', rules.thaw);
  check('rules: one more life at 5000 points, five at most', rules.life);
  check('rules: later levels have faster chasers (never as fast as you) and a shorter freeze', rules.faster);
  check(`stored data: a real game is taken (${rules.goodIs}), anything else is dropped`, rules.good && rules.bad);

  // On a computer: the row in Apps, the keys, pause.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Maze next to Bricks, Numbers and Chess', !!(await A.$('.apps button[name=app-maze]')) && !!(await A.$('.apps button[name=app-bricks]')) && !!(await A.$('.apps button[name=app-doubles]')) && !!(await A.$('.apps button[name=app-chess]')));
  await A.click('.apps button[name=app-maze]'); await A.waitForSelector('.maze canvas');
  check('a new game: waiting, level 1, score 0, three lives', (await state(A)) === 'ready' && (await score(A)) === 0 && (await A.getAttribute('.maze', 'data-lives')) === '3' && (await A.getAttribute('.maze', 'data-level')) === '1');
  await A.waitForTimeout(300);
  await shot(A, 'maze-desktop');
  const f = await field(A);
  check('computer: the whole field is on screen', f.y >= 0 && f.y + f.h <= 760 && f.w >= 250);
  await A.keyboard.press('ArrowLeft');
  await inState(A, 'play');
  await A.waitForFunction(() => window.__maze.current.me.x <= 3 || window.__maze.current.phase !== 'play');
  const k0 = await game(A);
  check('keys: an arrow starts the game and you run that way, picking up dots', k0.me.y === 15 && k0.score >= 40 && (await score(A)) >= 40);
  await A.keyboard.press('d');
  await A.waitForFunction((x) => window.__maze.current.me.dir === 1 || window.__maze.current.phase !== 'play', k0.me.x);
  check('keys: W A S D steer too', (await game(A)).me.dir === 1);
  // A keyboard that types other letters (here Russian): the same keys steer and pause. The browser reports the typed letter and the key's place.
  const typed = (key, code) => A.evaluate(([k, c]) => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: c, bubbles: true, cancelable: true })); }, [key, code]);
  await A.evaluate(() => { const g = window.__maze.current; for (const c of g.chasers) c.wait = 99; });
  await typed('ф', 'KeyA');
  const ru1 = (await game(A)).me.dir;
  await typed('В', 'KeyD');
  const ru2 = (await game(A)).me.dir;
  await typed('з', 'KeyP');
  const ru3 = await state(A);
  await typed('з', 'KeyP');
  check('keys: with a Russian keyboard layout the same keys steer (A, D) and pause (P)', ru1 === 3 && ru2 === 1 && ru3 === 'paused' && (await state(A)) === 'play');
  await A.evaluate(() => { const g = window.__maze.current; for (const c of g.chasers) c.wait = 0; });
  await shot(A, 'maze-play');
  await A.click('.maze button[name=mz-pause]');
  check('Pause stops the game', (await state(A)) === 'paused');
  const p1 = await game(A); await A.waitForTimeout(300); const p2 = await game(A);
  check('paused: you and the chasers stand still', p1.me.t === p2.me.t && p1.me.x === p2.me.x && JSON.stringify(p1.chasers) === JSON.stringify(p2.chasers));
  await A.keyboard.press('p'); await inState(A, 'play');
  await A.keyboard.press('Space');
  check('P goes on, Space pauses again', (await state(A)) === 'paused');
  await A.waitForTimeout(100);
  const k1 = await kept(A);
  check('a paused game is kept on the device', k1?.game?.score === (await game(A)).score && k1.game.cells.length === 255 && k1.best === (await best(A)));
  await A.click('.maze button[name=mz-new]');
  check('New game asks first while a game is running', !!(await A.$('.maze button[name=mz-new-yes]')));
  await A.click('.maze button[name=mz-new-no]');
  const before = await game(A);
  await reopen(A);
  const back = await game(A);
  check('closed and opened again: same level, score, lives and dots; everybody waits at the start', back.score === before.score && back.left === before.left && back.lives === before.lives && back.phase === 'ready' && back.me.x === 7 && back.me.y === 15 && (await state(A)) === 'ready');
  check('best score follows the score', (await best(A)) === back.score);

  // The window loses the focus: the game pauses by itself.
  await A.keyboard.press('ArrowRight'); await inState(A, 'play');
  await A.evaluate(() => window.dispatchEvent(new Event('blur')));
  await inState(A, 'paused');
  check('the game pauses when the window is left', true);
  await A.click('.mzfield canvas');
  check('a click on the field goes on', (await state(A)) === 'play');

  // The end: the last life is lost to a chaser.
  await A.evaluate(() => { window.__maze.current.lives = 1; });
  const endScore = (await game(A)).score;
  await A.waitForFunction(() => document.querySelector('.maze').dataset.maze === 'over', null, { timeout: 90000 });
  check('a chaser touched you with the last life: Game over', (await state(A)) === 'over' && !!(await A.$('.mzover')) && (await A.textContent('.mzover')).includes('Game over'));
  await A.waitForTimeout(150);
  const k2 = await kept(A);
  check('a finished game is not kept, the best score is', !k2.game && k2.best >= endScore && endScore > 0);
  await shot(A, 'maze-over');
  await A.click('.mzover button[name=mz-again]');
  check('New game after the end', (await state(A)) === 'ready' && (await score(A)) === 0 && (await best(A)) === k2.best && !(await A.$('.mzover')));
  await A.keyboard.press('Escape'); await A.waitForSelector('.maze', { state: 'detached' }); await A.waitForTimeout(200);
  check('Escape closes the game', true);

  // A level done in the app: the next one waits.
  const lastDot = await A.evaluate(async () => { const m = await import('/src/lib/games/maze.ts'); return m.levelCells(1).map((v, i) => (v === m.WALL ? v : i === m.START - 1 ? m.DOT : m.OPEN)); });
  await keep(A, { best: 5000, game: { level: 1, score: 190, lives: 2, cells: lastDot } });
  await A.click('.apps button[name=app-maze]'); await A.waitForSelector('.maze canvas');
  check('a stored game is taken up', (await score(A)) === 190 && (await best(A)) === 5000 && (await game(A)).left === 1 && (await A.getAttribute('.maze', 'data-lives')) === '2');
  await A.keyboard.press('ArrowLeft');
  await A.waitForFunction(() => window.__maze.current.level === 2);
  const next = await game(A);
  check('the last dot picked up: level 2 waits', next.level === 2 && next.phase === 'ready' && next.score === 200 && next.left > 80 && (await A.getAttribute('.maze', 'data-level')) === '2');
  await close(A);

  // Stored data that was tampered with: the game starts fresh, nothing breaks.
  await keep(A, { best: 'many', game: { level: 3, score: 'x', lives: 99, cells: [1, 2] } });
  await A.click('.apps button[name=app-maze]'); await A.waitForSelector('.maze canvas');
  check('a broken stored game is replaced by a new one', (await state(A)) === 'ready' && (await score(A)) === 0 && (await best(A)) === 0 && (await game(A)).level === 1);
  await close(A);

  // Every skin, Night Mode on and off: the field stays the same dark neon picture, and the walls, the dots, the stars, you and the chasers show on it.
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A); await A.waitForTimeout(250);
    await A.evaluate(() => { for (const c of window.__maze.current.chasers) c.wait = 0; }); await A.waitForTimeout(80);
    const d = await drawn(A);
    check(`${skin} ${light ? 'light' : 'dark'}: the field is the same neon night`, near(d.bg, d.want));
    check(`${skin} ${light ? 'light' : 'dark'}: all shows on the field (walls ${d.wall.toFixed(1)}, dots ${d.dot.toFixed(1)}, star ${d.star.toFixed(1)}, you ${d.me.toFixed(1)}, chasers from ${d.chaser.toFixed(1)})`, d.wall >= 4.5 && d.dot >= 4.5 && d.star >= 4.5 && d.me >= 4.5 && d.chaser >= 4.5);
    check(`${skin} ${light ? 'light' : 'dark'}: the chasers have different colours`, d.colours === 3);
    await shot(A, `maze-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: swipes steer. Nothing may scroll.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `zp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  await P.evaluate(() => { window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented), { passive: true }); window.__scrolls = 0; document.addEventListener('scroll', () => window.__scrolls++, true); });
  const box = await field(P);
  const fits = await P.evaluate(() => { const m = document.querySelector('.maze').getBoundingClientRect(), a = document.querySelector('.maze .gameacts').getBoundingClientRect(); return m.bottom <= innerHeight && a.bottom <= innerHeight && document.querySelector('.maze .body').scrollHeight <= document.querySelector('.maze .body').clientHeight + 1; });
  check(`phone: the field (${Math.round(box.w)} wide) and the buttons fit the screen without scrolling`, box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 300 && fits);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const swipe = async (dx, dy, lift = true) => { await touch('touchStart', cx, cy); for (let k = 1; k <= 6; k++) await touch('touchMove', cx + dx * k / 6, cy + dy * k / 6); if (lift) await touch('touchEnd'); };
  await touch('touchStart', cx, cy); await touch('touchMove', cx - 8, cy + 3); await touch('touchEnd');
  await P.waitForTimeout(60);
  check('phone: a small move of the finger is no swipe', (await game(P)).phase === 'ready');
  await swipe(-70, 6);
  await inState(P, 'play');
  await P.waitForFunction(() => window.__maze.current.me.x <= 4 || window.__maze.current.phase !== 'play');
  const sw = await game(P);
  check('phone: a swipe to the left starts the game and you run left', sw.me.y === 15 && sw.score >= 20 && (await score(P)) >= 20);
  // One long stroke can turn twice: right, then up, without lifting the finger.
  await P.evaluate(() => { const g = window.__maze.current; for (const c of g.chasers) c.wait = 99; });
  await touch('touchStart', cx, cy); for (let k = 1; k <= 6; k++) await touch('touchMove', cx + 10 * k, cy);
  await P.waitForFunction(() => window.__maze.current.me.dir === 1);
  for (let k = 1; k <= 6; k++) await touch('touchMove', cx + 60, cy - 10 * k);
  await P.waitForFunction(() => window.__maze.current.me.want === 0);
  await P.waitForFunction(() => window.__maze.current.me.y < 15, null, { timeout: 8000 });
  check('phone: one stroke can turn more than once (right, then up)', true);
  await touch('touchEnd');
  await shot(P, 'maze-phone');
  await P.evaluate(() => window.dispatchEvent(new Event('blur')));
  const quiet = await P.evaluate(() => ({ moves: window.__moves.length, all: window.__moves.every(Boolean), scrolls: window.__scrolls, top: document.scrollingElement.scrollTop, body: document.querySelector('.maze .body').scrollTop }));
  check('phone: a finger on the field scrolls nothing and is not passed on to the browser', quiet.moves > 15 && quiet.all && quiet.scrolls === 0 && quiet.top === 0 && quiet.body === 0);
  await inState(P, 'paused');
  await touch('touchStart', cx, cy); await touch('touchEnd');
  await inState(P, 'play');
  check('phone: a tap on the field goes on after a pause', true);
  await P.tap('.maze button[name=mz-pause]');
  check('phone: buttons answer to a tap', (await state(P)) === 'paused');

  // No connection: the game goes on, and is kept.
  await ctx.setOffline(true);
  const off0 = (await game(P)).score;
  for (const [dx, dy] of [[-70, 0], [0, 70], [70, 0], [0, -70], [-70, 0], [0, 70]]) { await swipe(dx, dy); await P.waitForTimeout(700); if ((await game(P)).score >= off0 + 20) break; }
  const off1 = await game(P);
  check('with no connection the game plays as before', off1.score >= off0 + 20);
  if ((await state(P)) === 'play') await P.tap('.maze button[name=mz-pause]');
  await inState(P, 'paused');
  await P.waitForTimeout(150);
  const k = await kept(P), now = await game(P);
  check('with no connection the game is still saved on the device', k?.game?.score === now.score && k.game.lives === now.lives);
  await ctx.setOffline(false);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/maze-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
