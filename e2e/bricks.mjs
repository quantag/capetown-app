// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Bricks, the ball-and-bar game for one player. The rules, keys and mouse on a computer, a finger on a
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
const state = (p) => p.getAttribute('.bricks', 'data-bricks');
const score = (p) => p.evaluate(() => Number(document.querySelector('.bricks [data-score]').textContent));
const best = (p) => p.evaluate(() => Number(document.querySelector('.bricks [data-best]').textContent));
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('bricks', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('bricks'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__bricks.current; return { px: g.px, phase: g.phase, lives: g.lives, score: g.score, level: g.level, left: g.left, balls: g.balls.map((x) => ({ ...x })) }; });
const field = (p) => p.evaluate(() => { const r = document.querySelector('.brkfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-bricks]'); await p.waitForSelector('.bricks canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.bricks button[aria-label="Close"]'); await p.waitForSelector('.bricks', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-bricks]'); await p.waitForSelector('.bricks canvas'); };
// Colours of the drawn field, read from the canvas: the background, and each brick of the level against it (WCAG ratio).
const drawn = (p) => p.evaluate(async () => {
  const m = await import('/src/lib/games/bricks.ts');
  const cv = document.querySelector('.brkfield canvas'), g = window.__bricks.current, k = cv.width / m.W;
  const c = cv.getContext('2d');
  const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
  const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
  const bg = px(m.W / 2, m.H - 20), lb = lum(bg);
  let low = 99; const kinds = new Set();
  g.cells.forEach((v, i) => { if (!v) return; const col = px((i % m.COLS) * m.BW + m.BW / 2 + 5, m.TOP + Math.floor(i / m.COLS) * m.BH + m.BH * 0.56); kinds.add(v + ':' + col.map((x) => x >> 4).join()); const l = lum(col); low = Math.min(low, (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05)); });
  const bar = lum(px(g.px, m.PY + m.PH * 0.7)), ball = lum(px(g.balls[0].x, g.balls[0].y));
  const ratio = (l) => (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05);
  const want = getComputedStyle(cv).getPropertyValue('--bg').trim();
  const t = document.createElement('canvas').getContext('2d'); t.fillStyle = want; t.fillRect(0, 0, 1, 1);
  return { bg: bg.join(), want: [...t.getImageData(0, 0, 1, 1).data].slice(0, 3).join(), low, bar: ratio(bar), ball: ratio(ball), colours: new Set([...kinds].map((x) => x.split(':')[1])).size, kinds: new Set([...kinds].map((x) => x.split(':')[0])).size };
});
try {
  const A = await mk(`ba${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page with numbers that are the same every time.
  const rules = await A.evaluate(async () => {
    const m = await import('/src/lib/games/bricks.ts');
    const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; };
    const speedOk = (g) => g.balls.every((x) => Math.abs(Math.hypot(x.vx, x.vy) - m.ballSpeed(g)) < 0.04 * m.ballSpeed(g));
    // A player that keeps the bar under the lowest ball, a little off the middle so the ball changes its angle.
    const follow = (g, k) => { const low = g.balls.reduce((a, x) => (x.y > a.y ? x : a), g.balls[0]); if (low) m.setBar(g, low.x + ((k % 7) - 3) * 5); };
    const levels = [];
    for (let l = 1; l <= m.LEVEL_COUNT + 1; l++) { const c = m.levelCells(l); levels.push(c.length === m.COLS * m.ROWS && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 10) && c.some((v) => v >= 1 && v <= 7) && c.some((v) => v === m.PRIZE)); }
    // Level 1 played to the end.
    const g = m.newGame(), rnd = seeded(7);
    const start = { phase: g.phase, lives: g.lives, left: g.left, onBar: g.balls.length === 1 && g.balls[0].y === m.PY - m.R };
    m.step(g, rnd); const still = g.balls[0].y === m.PY - m.R;
    m.setBar(g, 40); const rides = g.balls[0].x === g.px; m.setBar(g, -500); const kept = g.px === m.PW / 2;
    m.launch(g, rnd);
    const up = g.balls[0].vy < 0 && g.balls[0].vx !== 0 && g.phase === 'play';
    let inside = true, steady = true, steps = 0, hits = 0, bonus = 0;
    const out = { broke: 0, lost: false, cleared: false, over: false };
    while (g.level === 1 && g.phase !== 'over' && steps < 200 * 600) {
      if (g.phase === 'ready') m.launch(g, rnd);
      follow(g, hits);
      const h0 = g.hits; out.caught = undefined;
      m.step(g, rnd, out); steps++;
      if (g.hits > h0) hits++;
      if (out.caught) bonus++;
      if (g.phase === 'play') { if (!speedOk(g)) steady = false; for (const x of g.balls) if (x.x < m.R - 1e-6 || x.x > m.W - m.R + 1e-6 || x.y < m.R - 1e-6) inside = false; }
    }
    const done = { level: g.level, phase: g.phase, lives: g.lives, score: g.score, broke: out.broke, lost: out.lost, bonus, seconds: Math.round(steps / 200), ballBack: g.balls.length === 1 && g.balls[0].y === m.PY - m.R, left: g.left };
    // A ball nobody returns is lost; three of them end the game.
    const l = m.newGame(); let n = 0; const lives = [];
    while (l.phase !== 'over' && n < 200 * 300) { if (l.phase === 'ready') { m.setBar(l, m.W / 2); m.launch(l, rnd); } m.setBar(l, l.balls[0] && l.balls[0].x > m.W / 2 ? 0 : m.W); const o = m.step(l, rnd); if (o.lost) lives.push(l.lives); n++; }
    m.launch(l, rnd); m.step(l, rnd);
    // Hard bricks and blocks, one ball flying straight up at each.
    const shoot = (v) => { const t = m.newGame(), c = Array(m.COLS * m.ROWS).fill(0); c[5] = v; c[119] = 1; m.startLevel(t, 1, c); m.setBar(t, 5.5 * m.BW); m.launch(t, () => 0.5); t.balls[0].vx = 0; const seen = []; let last = v; for (let i = 0; i < 200 * 30 && t.level === 1; i++) { t.balls[0].vx = 0; m.setBar(t, 5.5 * m.BW); m.step(t, rnd); if (t.cells[5] !== last) { last = t.cells[5]; seen.push(last + ':' + t.score); } } return seen.join(' '); };
    // Bonuses: a drop just above the bar is caught.
    const withDrop = (kind) => { const t = m.newGame(); m.launch(t, rnd); t.drops.push({ x: t.px, y: m.PY - 8, kind }); for (let i = 0; i < 40; i++) m.step(t, rnd); return t; };
    const wide = withDrop('wide'), multi = withDrop('multi'), slow = withDrop('slow'), life = withDrop('life');
    const missed = m.newGame(); m.launch(missed, rnd); missed.drops.push({ x: 300, y: m.PY - 8, kind: 'wide' }); m.setBar(missed, 40); for (let i = 0; i < 200; i++) { m.setBar(missed, 40); m.step(missed, rnd); }
    const plain = m.newGame(); m.launch(plain, rnd);
    // Prize bricks and the gun. The ball is held still out of the way, so only the shots act.
    const prizeDrop = (() => { const t = m.newGame(), c = Array(m.COLS * m.ROWS).fill(0); c[5] = m.PRIZE; c[119] = 1; m.startLevel(t, 1, c); m.setBar(t, 5.5 * m.BW); m.launch(t, () => 0.99); for (let i = 0; i < 200 * 30 && t.cells[5]; i++) { t.balls[0].vx = 0; m.step(t, () => 0.99); } return { gone: t.cells[5] === 0, drops: t.drops.map((d) => d.kind).join(), score: t.score }; })();
    const gunGame = (cells) => { const t = m.newGame(), c = Array(m.COLS * m.ROWS).fill(0); c[119] = 1; for (const [i, v] of cells) c[i] = v; m.startLevel(t, 1, c); m.setBar(t, 160); m.launch(t, rnd); t.drops.push({ x: t.px, y: m.PY - 8, kind: 'gun' }); return t; };
    const hold = (t) => { t.balls = [{ x: 10, y: 300, vx: 0, vy: -1 }]; t.hits = 0; };
    // The bar is 60 wide at x 160: its shots fly up at x 136 and 184, columns 4 and 5. In column 4 a plain brick, a block above it and a plain brick behind the block; in column 5 a hard brick.
    const gun = gunGame([[4, 2], [5, m.HARD], [14, m.SOLID], [24, 3]]);
    let fired = 0, maxShots = 0, gunFor = 0; const seenAt = {};
    for (let i = 0; i < 200 * 12; i++) { hold(gun); const o = m.step(gun, rnd); if (o.shot) fired++; if (gun.gun > 0) gunFor++; maxShots = Math.max(maxShots, gun.shots.length); for (const k of [4, 5, 14, 24]) if (!gun.cells[k] && !(k in seenAt)) seenAt[k] = Math.round(i / 200 * 10) / 10; if (i === 200) gun.caughtScore = gun.score; }
    const lostGun = gunGame([]); for (let i = 0; i < 100; i++) { hold(lostGun); m.step(lostGun, rnd); } const hadGun = lostGun.gun > 0 && lostGun.shots.length > 0; lostGun.balls = [{ x: 10, y: m.H + 20, vx: 0, vy: 1 }]; m.step(lostGun, rnd);
    const lastShot = gunGame([[4, 2]]); lastShot.cells[119] = 0; lastShot.left = 1; let cleared = false; for (let i = 0; i < 400 && !cleared; i++) { hold(lastShot); cleared = m.step(lastShot, rnd).cleared; }
    // Stored games.
    const good = m.gameFrom({ level: 3, score: 250, lives: 2, cells: m.levelCells(3) });
    const bad = [undefined, {}, { level: 0, score: 1, lives: 3, cells: m.levelCells(1) }, { level: 1, score: -1, lives: 3, cells: m.levelCells(1) }, { level: 1, score: 1, lives: 9, cells: m.levelCells(1) }, { level: 1, score: 1, lives: 3, cells: [1, 2, 3] }, { level: 1, score: 1, lives: 3, cells: Array(120).fill(0) }, { level: 1, score: 1, lives: 3, cells: Array(120).fill(12) }, { level: 1, score: 1, lives: 3, cells: 'x' }, { level: 1.5, score: 1, lives: 3, cells: m.levelCells(1) }].every((x) => m.gameFrom(x) === undefined);
    return {
      levels: levels.every(Boolean), count: m.LEVEL_COUNT, start, still, rides, kept, up, inside, steady, done, lives: lives.join(), overStays: l.phase === 'over' && l.balls.length === 0,
      hard: shoot(m.HARD), block: shoot(m.SOLID), brick: shoot(3),
      wide: m.barWidth(wide) === m.PW_WIDE && wide.score === 50, multi: multi.balls.length === 3, slow: Math.abs(m.ballSpeed(slow) / m.ballSpeed(plain) - 0.7) < 1e-9, life: life.lives === m.LIVES + 1,
      missed: m.barWidth(missed) === m.PW && missed.drops.length === 0 && missed.score === 0,
      faster: m.ballSpeed({ ...plain, level: 5 }) > m.ballSpeed(plain) && m.ballSpeed({ ...plain, level: 500 }) <= 460,
      prizeDrop, gun: { fired, maxShots, seconds: Math.round(gunFor / 20) / 10, cells: [4, 5, 14, 24].map((k) => gun.cells[k]).join(), seenAt, score: gun.score, left: gun.left, shotsLeft: gun.shots.length, off: gun.gun },
      lostGun: hadGun && lostGun.gun === 0 && lostGun.shots.length === 0 && lostGun.lives === 2, lastShot: cleared && lastShot.level === 2 && lastShot.shots.length === 0 && lastShot.gun === 0,
      storedPrize: !!m.gameFrom({ level: 1, score: 5, lives: 3, cells: m.levelCells(1) }) && m.gameFrom({ level: 1, score: 5, lives: 3, cells: Array(120).fill(11) }) === undefined,
      good: !!good && good.level === 3 && good.score === 250 && good.lives === 2 && good.phase === 'ready' && good.left > 0, bad,
    };
  });
  check(`rules: ${rules.count} levels, each with bricks to break`, rules.levels && rules.count >= 8);
  check('rules: a new game waits with the ball on the bar, three lives', rules.start.phase === 'ready' && rules.start.lives === 3 && rules.start.onBar && rules.still);
  check('rules: the waiting ball rides on the bar, the bar stays in the field', rules.rides && rules.kept);
  check('rules: the ball starts upwards and to one side', rules.up);
  check(`rules: level 1 played to the end in ${rules.done.seconds} s of play: all 20 bricks, then level 2 waits`, rules.done.level === 2 && rules.done.broke === 20 && rules.done.phase === 'ready' && rules.done.ballBack && rules.done.left > 0);
  check(`rules: the score is 10 a brick, 50 a bonus caught (${rules.done.bonus}), 100 for the level (score ${rules.done.score}, lives ${rules.done.lives})`, rules.done.score === 20 * 10 + 100 + 50 * rules.done.bonus && !rules.done.lost && rules.done.lives >= 3);
  check('rules: the ball never leaves the field and keeps its speed', rules.inside && rules.steady);
  check('rules: each ball that is missed costs a life; after the third the game is over and stays over', rules.lives === '2,1,0' && rules.overStays);
  check('rules: a hard brick takes two hits (5 points, then 20)', rules.hard === '8:5 0:25');
  check('rules: a plain brick breaks at once, a block never breaks', rules.brick === '0:10' && rules.block === '');
  check('rules: bonuses caught with the bar: wider bar, three balls, slower ball, one more life', rules.wide && rules.multi && rules.slow && rules.life);
  check('rules: a bonus that is missed does nothing', rules.missed);
  check('rules: later levels are faster, up to a limit', rules.faster);
  check('prize brick: broken by the ball it always drops the gun', rules.prizeDrop.gone && rules.prizeDrop.drops === 'gun' && rules.prizeDrop.score === 10);
  check(`gun: caught, the bar shoots two shots at a time for ${rules.gun.seconds} s (${rules.gun.fired} times), then stops`, rules.gun.seconds === 8 && rules.gun.fired >= 26 && rules.gun.fired <= 28 && rules.gun.maxShots >= 4 && rules.gun.off === 0 && rules.gun.shotsLeft === 0);
  check('gun: a shot breaks a plain brick, a hard brick takes two shots, a block stops the shots and shields the brick behind it', rules.gun.cells === '2,0,9,0' && rules.gun.seenAt[24] < 2 && rules.gun.seenAt[5] > rules.gun.seenAt[24] && rules.gun.score === 50 + 10 + 5 + 20 && rules.gun.left === 2);
  check('gun: gone with a lost life; the last brick shot down ends the level', rules.lostGun && rules.lastShot);
  check('stored data: a game with prize bricks is taken, an unknown kind of brick is not', rules.storedPrize);
  check('stored data: a real game is taken, anything else is dropped', rules.good && rules.bad);

  // On a computer: the row in Apps, Space, the mouse, pause.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Bricks next to Numbers, Chess and Checkers', !!(await A.$('.apps button[name=app-bricks]')) && !!(await A.$('.apps button[name=app-doubles]')) && !!(await A.$('.apps button[name=app-chess]')));
  await A.click('.apps button[name=app-bricks]'); await A.waitForSelector('.bricks canvas');
  check('a new game: waiting, level 1, score 0, three lives', (await state(A)) === 'ready' && (await score(A)) === 0 && (await A.getAttribute('.bricks', 'data-lives')) === '3' && (await A.getAttribute('.bricks', 'data-level')) === '1');
  await A.waitForTimeout(300);
  await shot(A, 'bricks-desktop');
  const f = await field(A);
  check('computer: the whole field is on screen', f.y >= 0 && f.y + f.h <= 760 && f.w >= 250);
  const x0 = (await game(A)).px;
  await A.keyboard.down('ArrowRight'); await A.waitForTimeout(250); await A.keyboard.up('ArrowRight');
  const x1 = (await game(A)).px;
  await A.keyboard.down('a'); await A.waitForTimeout(400); await A.keyboard.up('a');
  const x2 = await game(A);
  check('keys: the arrows (and A, D) move the bar, the waiting ball goes with it', x1 > x0 + 30 && x2.px < x1 - 60 && x2.balls[0].x === x2.px && x2.phase === 'ready');
  await A.keyboard.press('Space');
  await A.waitForFunction(() => document.querySelector('.bricks').dataset.bricks === 'play');
  check('Space starts the ball', (await game(A)).balls[0].vy < 0);
  // The mouse keeps the bar under the ball until some bricks are gone.
  const chase = async (p, until, max = 900) => { for (let i = 0; i < max; i++) { const g = await game(p); if (until(g)) return g; if (g.phase === 'ready') await p.keyboard.press('Space'); const low = g.balls.reduce((a, x) => (x.y > a.y ? x : a), g.balls[0]); if (low) await p.mouse.move(f.x + (low.x + low.vx * 0.03 + 14 * Math.sin(i / 25)) * f.w / 320, f.y + f.h * 0.8); await p.waitForTimeout(12); } return game(p); };
  const played = await chase(A, (g) => g.score >= 40, 1500);
  check(`mouse: the bar follows the pointer and returns the ball; broken bricks count (score ${played.score}, lives ${played.lives})`, played.score >= 40 && played.lives === 3 && (await score(A)) >= 40);
  await shot(A, 'bricks-play');
  // The gun in the app: caught, the bar shoots and the note says so.
  const g0 = await A.evaluate(() => { const g = window.__bricks.current; g.drops.push({ x: g.px, y: 395, kind: 'gun' }); return g.score; });
  await A.waitForFunction(() => window.__bricks.current.shots.length >= 2, null, { timeout: 5000 });
  check('the gun caught in the app: shots fly, the note names the bonus', (await A.textContent('.bricks [data-brknote]')).includes('shoots') && (await game(A)).score >= g0 + 50);
  await shot(A, 'bricks-gun');
  await A.click('.bricks button[name=brk-pause]');
  check('Pause stops the game', (await state(A)) === 'paused');
  const p1 = await game(A); await A.waitForTimeout(300); const p2 = await game(A);
  check('paused: the ball and the bar stand still', p1.balls[0].x === p2.balls[0].x && p1.balls[0].y === p2.balls[0].y && p1.px === p2.px);
  await A.keyboard.press('p'); await A.waitForFunction(() => document.querySelector('.bricks').dataset.bricks === 'play');
  await A.keyboard.press('Space');
  check('P goes on, Space pauses again', (await state(A)) === 'paused');
  await A.waitForTimeout(100);
  const k1 = await kept(A);
  check('a paused game is kept on the device', k1?.game?.score === (await game(A)).score && k1.game.cells.length === 120 && k1.best === (await best(A)));
  await A.click('.bricks button[name=brk-new]');
  check('New game asks first while a game is running', !!(await A.$('.bricks button[name=brk-new-yes]')));
  await A.click('.bricks button[name=brk-new-no]');
  const before = await game(A);
  await reopen(A);
  const back = await game(A);
  check('closed and opened again: same level, score, lives and bricks; the ball waits on the bar', back.score === before.score && back.left === before.left && back.lives === before.lives && back.phase === 'ready' && (await state(A)) === 'ready');
  check('best score follows the score', (await best(A)) === back.score);

  // The window loses the focus: the game pauses by itself.
  await A.keyboard.press('Space'); await A.waitForFunction(() => document.querySelector('.bricks').dataset.bricks === 'play');
  await A.evaluate(() => window.dispatchEvent(new Event('blur')));
  await A.waitForFunction(() => document.querySelector('.bricks').dataset.bricks === 'paused');
  check('the game pauses when the window is left', true);
  await A.click('.brkfield canvas');
  check('a click on the field goes on', (await state(A)) === 'play');

  // The end: the last life is lost.
  await A.evaluate(() => { window.__bricks.current.lives = 1; });
  const endScore = (await game(A)).score;
  for (let i = 0; i < 1500 && (await state(A)) !== 'over'; i++) { const g = await game(A); if (g.balls[0]) await A.mouse.move(f.x + (g.balls[0].x > 160 ? 10 : f.w - 10), f.y + f.h * 0.8); await A.waitForTimeout(15); }
  check('the last ball missed: Game over', (await state(A)) === 'over' && !!(await A.$('.brkover')) && (await A.textContent('.brkover')).includes('Game over'));
  await A.waitForTimeout(150);
  const k2 = await kept(A);
  check('a finished game is not kept, the best score is', !k2.game && k2.best >= endScore && endScore > 0);
  await shot(A, 'bricks-over');
  await A.click('.brkover button[name=brk-again]');
  check('New game after the end', (await state(A)) === 'ready' && (await score(A)) === 0 && (await best(A)) === k2.best && !(await A.$('.brkover')));
  await A.keyboard.press('Escape'); await A.waitForSelector('.bricks', { state: 'detached' }); await A.waitForTimeout(200);
  check('Escape closes the game', true);

  // A level done in the app: the next one waits.
  await keep(A, { best: 5000, game: { level: 1, score: 190, lives: 2, cells: Array(120).fill(0).map((v, i) => (i === 45 ? 2 : 0)) } });
  await A.click('.apps button[name=app-bricks]'); await A.waitForSelector('.bricks canvas');
  check('a stored game is taken up', (await score(A)) === 190 && (await best(A)) === 5000 && (await game(A)).left === 1 && (await A.getAttribute('.bricks', 'data-lives')) === '2');
  const next = await chase(A, (g) => g.level === 2, 3000);
  check('the last brick gone: level 2 waits, 100 points more', next.level === 2 && next.phase === 'ready' && next.score >= 300 && (await A.getAttribute('.bricks', 'data-level')) === '2');
  await close(A);

  // Stored data that was tampered with: the game starts fresh, nothing breaks.
  await keep(A, { best: 'many', game: { level: 3, score: 'x', lives: 99, cells: [1, 2] } });
  await A.click('.apps button[name=app-bricks]'); await A.waitForSelector('.bricks canvas');
  check('a broken stored game is replaced by a new one', (await state(A)) === 'ready' && (await score(A)) === 0 && (await best(A)) === 0 && (await game(A)).left === 20);
  await close(A);

  // Every skin, Night Mode on and off: the field takes the skin's colours, and every brick, the bar and the ball show on it.
  await keep(A, { best: 0, game: { level: 10, score: 10, lives: 3, cells: [...Array(100).fill(0), 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, ...Array(10).fill(0)].slice(0, 120).map((v, i, a) => (i < 60 ? a[100 + (i % 10)] : 0)) } });
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A); await A.waitForTimeout(250);
    const d = await drawn(A);
    check(`${skin} ${light ? 'light' : 'dark'}: the field follows the skin's background`, near(d.bg, d.want));
    check(`${skin} ${light ? 'light' : 'dark'}: every kind of brick shows on the field (lowest contrast ${d.low.toFixed(1)}), bar ${d.bar.toFixed(1)}, ball ${d.ball.toFixed(1)}`, d.low >= 2.4 && d.bar >= 2.4 && d.ball >= 4.5);
    check(`${skin} ${light ? 'light' : 'dark'}: the nine kinds of brick look different`, d.kinds === 9 && d.colours >= 8);
    await shot(A, `bricks-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: the bar follows the finger. Nothing may scroll.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `bp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  await P.evaluate(() => { window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented), { passive: true }); window.__scrolls = 0; document.addEventListener('scroll', () => window.__scrolls++, true); });
  const box = await field(P);
  const fits = await P.evaluate(() => { const m = document.querySelector('.bricks').getBoundingClientRect(), a = document.querySelector('.bricks .gameacts').getBoundingClientRect(); return m.bottom <= innerHeight && a.bottom <= innerHeight && document.querySelector('.bricks .body').scrollHeight <= document.querySelector('.bricks .body').clientHeight + 1; });
  check(`phone: the field (${Math.round(box.w)} wide) and the buttons fit the screen without scrolling`, box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 220 && fits);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const at = (u) => box.x + u * box.w / 320, low = box.y + box.h * 0.95;
  await touch('touchStart', at(160), low);
  for (let k = 1; k <= 10; k++) await touch('touchMove', at(160 + 10 * k), low + (k % 2) * 20);
  await P.waitForTimeout(60);
  const dragged = await game(P);
  check('phone: the bar goes where the finger is, the ball still waits', Math.abs(dragged.px - 260) < 3 && dragged.phase === 'ready' && dragged.balls[0].x === dragged.px);
  for (let k = 1; k <= 12; k++) await touch('touchMove', at(260 - 20 * k), low);
  await P.waitForTimeout(60);
  check('phone: the bar stops at the edge of the field', (await game(P)).px === 30);
  await touch('touchEnd');
  await P.waitForFunction(() => document.querySelector('.bricks').dataset.bricks === 'play');
  check('phone: lifting the finger starts the ball', true);
  // Play by touch: the finger stays down and follows the ball.
  await touch('touchStart', at(30), low);
  let tg = await game(P);
  for (let i = 0; i < 1200 && tg.score < 30 && tg.phase !== 'over'; i++) { if (tg.phase === 'ready') { await touch('touchEnd'); await P.waitForTimeout(30); await touch('touchStart', at(tg.px), low); } const l = tg.balls.reduce((a, x) => (x.y > a.y ? x : a), tg.balls[0]); if (l) await touch('touchMove', at(l.x + l.vx * 0.03 + 14 * Math.sin(i / 25)), low); await P.waitForTimeout(12); tg = await game(P); }
  check('phone: played by touch, bricks break', tg.score >= 30 && (await score(P)) >= 30);
  await shot(P, 'bricks-phone');
  await touch('touchEnd');
  await P.evaluate(() => window.dispatchEvent(new Event('blur')));
  const quiet = await P.evaluate(() => ({ moves: window.__moves.length, all: window.__moves.every(Boolean), scrolls: window.__scrolls, top: document.scrollingElement.scrollTop, body: document.querySelector('.bricks .body').scrollTop }));
  check('phone: a finger on the field scrolls nothing and is not passed on to the browser', quiet.moves > 20 && quiet.all && quiet.scrolls === 0 && quiet.top === 0 && quiet.body === 0);
  // The buttons still work by touch.
  await P.waitForFunction(() => document.querySelector('.bricks').dataset.bricks === 'paused');
  await P.tap('.bricks button[name=brk-pause]');
  check('phone: buttons answer to a tap', (await state(P)) === 'play');

  // No connection: the game goes on, and is kept.
  await ctx.setOffline(true);
  const off0 = (await game(P)).score;
  await touch('touchStart', at(160), low);
  tg = await game(P);
  for (let i = 0; i < 1200 && tg.score < off0 + 20 && tg.phase !== 'over'; i++) { if (tg.phase === 'ready') { await touch('touchEnd'); await P.waitForTimeout(30); await touch('touchStart', at(tg.px), low); } const l = tg.balls.reduce((a, x) => (x.y > a.y ? x : a), tg.balls[0]); if (l) await touch('touchMove', at(l.x + l.vx * 0.03 + 14 * Math.sin(i / 25)), low); await P.waitForTimeout(12); tg = await game(P); }
  check('with no connection the game plays as before', tg.score >= off0 + 20);
  await touch('touchEnd');
  await P.tap('.bricks button[name=brk-pause]'); await P.waitForFunction(() => document.querySelector('.bricks').dataset.bricks === 'paused');
  await P.waitForTimeout(150);
  const k = await kept(P), now = await game(P);
  check('with no connection the game is still saved on the device', k?.game?.score === now.score && k.game.lives === now.lives);
  await ctx.setOffline(false);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/bricks-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
