// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Claim, the land capture game for one player. The rules, the keys on a computer, swipes on a phone
// (which must not scroll the page), pause, what is kept on the device, playing with no connection, and the
// field in every skin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
// The ground of a field is the skin's background with a breath of the game's colour: close to it, not equal.
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const state = (p) => p.getAttribute('.claim', 'data-claim');
const waitState = (p, st) => p.waitForFunction((x) => document.querySelector('.claim')?.dataset.claim === x, st);
const num = (p, what) => p.evaluate((w) => Number(document.querySelector(`.claim [data-${w}]`).textContent), what);
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('claim', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('claim'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__claim.current; return { x: g.x, y: g.y, dir: g.dir, out: g.out, phase: g.phase, lives: g.lives, score: g.score, level: g.level, percent: g.percent, claimed: g.claimed, line: g.cells.filter((v) => v === 2).length, balls: g.balls.map((x) => ({ ...x })), crawlers: g.crawlers.length }; });
// For steps that must come out the same every time: the balls are parked in the bottom right corner of the water.
const park = (p) => p.evaluate(() => { for (const x of window.__claim.current.balls) { x.x = 36.5; x.y = 48.5; x.vx = 0.01; x.vy = 0.01; } });
const field = (p) => p.evaluate(() => { const r = document.querySelector('.clmfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-claim]'); await p.waitForSelector('.claim canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.claim button[aria-label="Close"]'); await p.waitForSelector('.claim', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-claim]'); await p.waitForSelector('.claim canvas'); };
// A field with the left part of the water (up to column `to`) already land, as it is stored.
const stored = (to) => Array.from({ length: 40 * 52 }, (_, i) => { const x = i % 40, y = Math.floor(i / 40); return x < 2 || y < 2 || x >= 38 || y >= 50 || x < to ? 1 : 0; }).join('');
// Colours of the drawn field, read from the canvas, against the water (WCAG ratio).
const drawn = (p) => p.evaluate(async () => {
  const cv = document.querySelector('.clmfield canvas'), g = window.__claim.current, k = cv.width / 40;
  const c = cv.getContext('2d');
  const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
  const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
  const bg = px(30.5, 30.5), lb = lum(bg);
  const ratio = (rgb) => { const l = lum(rgb); return (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05); };
  const want = getComputedStyle(cv).getPropertyValue('--bg').trim();
  const t = document.createElement('canvas').getContext('2d'); t.fillStyle = want; t.fillRect(0, 0, 1, 1);
  return { bg: bg.join(), want: [...t.getImageData(0, 0, 1, 1).data].slice(0, 3).join(), land: ratio(px(5.5, 20.5)), ball: ratio(px(g.balls[0].x, g.balls[0].y)), crawler: g.crawlers[0] ? ratio(px(g.crawlers[0].x, g.crawlers[0].y)) : 0, player: ratio(px(g.x + 0.5, g.y + 0.12)) };
});
try {
  const A = await mk(`ca${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page with numbers that are the same every time.
  const rules = await A.evaluate(async () => {
    const m = await import('/src/lib/games/claim.ts');
    const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; };
    const rnd = seeded(11);
    const steps = (g, n) => { const out = { claimed: 0, lost: false, cleared: false, over: false }; for (let i = 0; i < n; i++) m.step(g, rnd, out); return out; };
    const parked = (x = 36.5, y = 48.5) => { const g = m.newGame(rnd); for (const q of g.balls) { q.x = x; q.y = y; q.vx = 0.001; q.vy = 0.001; } m.launch(g); return g; };
    const line = (g) => g.cells.filter((v) => v === m.LINE).length;
    const inner = (m.COLS - 2 * m.EDGE) * (m.ROWS - 2 * m.EDGE);
    // A new game.
    const n = m.newGame(rnd);
    const strip = n.cells.every((v, i) => { const x = i % m.COLS, y = Math.floor(i / m.COLS); return (v === m.LAND) === (x < m.EDGE || y < m.EDGE || x >= m.COLS - m.EDGE || y >= m.ROWS - m.EDGE); });
    const start = { phase: n.phase, lives: n.lives, percent: n.percent, balls: n.balls.length, crawlers: n.crawlers.length, onLand: m.at(n, n.x, n.y) === m.LAND, ballsOnWater: n.balls.every((q) => m.at(n, q.x, q.y) === m.SEA && q.y >= 10), strip };
    m.setDir(n, 3); const waits = steps(n, 60) && n.y === 0;
    // A cut straight down the middle: the half with no ball becomes land.
    const g = parked(); m.setDir(g, 3);
    steps(g, 6 * 3 + 1); const going = { y: g.y, out: g.out, line: line(g) };
    m.setDir(g, 1); steps(g, 12); const noBack = g.y > going.y && g.dir === 3;
    m.setDir(g, 3);
    const cut = steps(g, 6 * 60);
    const half = (m.COLS / 2 - m.EDGE) * (m.ROWS - 2 * m.EDGE) + (m.ROWS - 2 * m.EDGE);
    const done = { claimed: cut.claimed, percent: g.percent, score: g.score, out: g.out, line: line(g), y: g.y, leftLand: m.at(g, 5, 20) === m.LAND, rightSea: m.at(g, 30, 20) === m.SEA, lives: g.lives };
    // Balls on both sides of the line: only the line becomes land.
    const both = parked(); both.balls[0].x = 5.5; both.balls[0].y = 40.5; m.setDir(both, 3); const bc = steps(both, 6 * 60);
    // Standing still: on land at once, on the water only when land is reached.
    const st = parked(); m.setDir(st, 2); steps(st, 6 * 4); m.stop(st); steps(st, 30); const x1 = st.x; steps(st, 60);
    const stops = st.x === x1 && st.dir === 0 && x1 > m.COLS / 2;
    const sw = parked(); m.setDir(sw, 3); steps(sw, 6 * 4); m.stop(sw); steps(sw, 6 * 60);
    const walksOn = sw.y === m.ROWS - m.EDGE && sw.dir === 0 && !sw.out && sw.percent > 40;
    const edge = parked(); m.setDir(edge, 1); steps(edge, 30); const atEdge = edge.y === 0 && edge.dir === 0;
    // A ball on the line: the line is gone, a life is lost, the player is back at the start.
    const hit = parked(); m.setDir(hit, 3); steps(hit, 6 * 10); hit.balls[0].x = 24.5; hit.balls[0].y = 5.5; hit.balls[0].vx = -6; hit.balls[0].vy = 0.001;
    const ho = steps(hit, 120);
    const ballHit = ho.lost && hit.lives === m.LIVES - 1 && line(hit) === 0 && hit.phase === 'ready' && hit.y === 0 && !hit.out && hit.percent === 0;
    // Walking into the own line costs a life too.
    const own = parked(); m.setDir(own, 3); steps(own, 6 * 8); m.setDir(own, 2); steps(own, 6 * 3); m.setDir(own, 1); steps(own, 6 * 3); m.setDir(own, 4); const oo = steps(own, 6 * 6);
    const ownHit = oo.lost && own.lives === m.LIVES - 1 && line(own) === 0;
    // Three lives lost: the game is over and stays over.
    const end = parked(); const lives = [];
    for (let k = 0; k < 3; k++) { m.launch(end); m.setDir(end, 3); steps(end, 6 * 10); end.balls[0].x = 24.5; end.balls[0].y = 5.5; end.balls[0].vx = -6; steps(end, 120); lives.push(end.lives); end.balls[0].x = 36.5; end.balls[0].y = 48.5; end.balls[0].vx = 0.001; }
    m.launch(end); m.setDir(end, 3); steps(end, 60);
    const overStays = end.phase === 'over' && end.y === 0;
    // Balls: a long flight stays on the water and keeps its speed.
    const fl = m.newGame(seeded(5)); m.launch(fl); let onWater = true, steady = true;
    // Some land in the way, to bounce off.
    for (let y = 20; y < 30; y++) for (let x = 2; x < 25; x++) fl.cells[y * m.COLS + x] = m.LAND;
    fl.balls[0].x = 30.5; fl.balls[0].y = 40.5; fl.balls[1].x = 9.5; fl.balls[1].y = 6.5; const been = new Set();
    const sp = m.ballSpeed(1);
    for (let i = 0; i < 120 * 120; i++) { m.step(fl, rnd); for (const q of fl.balls) { if (m.at(fl, q.x, q.y) !== m.SEA) onWater = false; if (Math.abs(Math.hypot(q.vx, q.vy) - sp) > 1e-9) steady = false; been.add(Math.floor(q.x) + ',' + Math.floor(q.y)); } }
    const spread = been.size;
    // Crawlers: from level 3, they stay on land and catch a player they touch.
    const cr = m.newGame(rnd); m.startLevel(cr, 3, rnd); m.launch(cr);
    for (const q of cr.balls) { q.vx = 0.001; q.vy = 0.001; }
    let onLand = cr.crawlers.length > 0; const seenCells = new Set();
    for (let i = 0; i < 120 * 60 && cr.phase === 'play'; i++) { m.step(cr, rnd); for (const q of cr.crawlers) { if (m.at(cr, q.x, q.y) !== m.LAND) onLand = false; seenCells.add(Math.floor(q.x) + ',' + Math.floor(q.y)); } if (cr.phase !== 'play') break; }
    const cr2 = m.newGame(rnd); m.startLevel(cr2, 3, rnd); m.launch(cr2); cr2.crawlers[0].x = cr2.x + 2.5; cr2.crawlers[0].y = 0.5; cr2.crawlers[0].vx = -5; cr2.crawlers[0].vy = 0.001;
    const co = steps(cr2, 120);
    // A level done: 75% or more.
    const lv = parked(); lv.score = 0;
    for (let y = m.EDGE; y < m.ROWS - m.EDGE; y++) for (let x = m.EDGE; x < 28; x++) lv.cells[y * m.COLS + x] = m.LAND;
    lv.x = 30; lv.y = 0; lv.fromX = 30; m.setDir(lv, 3);
    const lo = steps(lv, 6 * 60);
    const levelDone = { cleared: lo.cleared, level: lv.level, phase: lv.phase, percent: lv.percent, balls: lv.balls.length, fresh: lv.cells.filter((v) => v === m.LAND).length === m.COLS * m.ROWS - inner, score: lv.score, y: lv.y };
    const l2 = m.newGame(rnd); l2.level = 2; l2.percent = 80; l2.phase = 'play'; m.step(l2, rnd);
    // Stored games.
    const cells = (to) => Array.from({ length: m.COLS * m.ROWS }, (_, i) => { const x = i % m.COLS, y = Math.floor(i / m.COLS); return x < m.EDGE || y < m.EDGE || x >= m.COLS - m.EDGE || y >= m.ROWS - m.EDGE || x < to ? 1 : 0; }).join('');
    const good = m.gameFrom({ level: 4, score: 900, lives: 2, cells: cells(20) }, rnd);
    const bad = [undefined, {}, { level: 0, score: 1, lives: 3, cells: cells(10) }, { level: 1, score: -1, lives: 3, cells: cells(10) }, { level: 1, score: 1, lives: 9, cells: cells(10) }, { level: 1, score: 1, lives: 3, cells: '0101' }, { level: 1, score: 1, lives: 3, cells: cells(10).replace('1', '0') }, { level: 1, score: 1, lives: 3, cells: cells(10).replace('0', '2') }, { level: 1, score: 1, lives: 3, cells: cells(36) }, { level: 1, score: 1, lives: 3, cells: [1, 0] }].every((k) => m.gameFrom(k, rnd) === undefined);
    return {
      start, waits, going, noBack, done, half, inner, both: { claimed: bc.claimed, percent: both.percent }, stops, walksOn, atEdge, ballHit, ownHit, lives: lives.join(), overStays, onWater, steady, spread,
      crawlers: [1, 2, 3, 5, 7, 20].map(m.crawlerCount).join(), ballsBy: [1, 2, 7, 20].map(m.ballCount).join(), faster: m.ballSpeed(5) > m.ballSpeed(1) && m.ballSpeed(500) <= 15,
      onLand, roam: seenCells.size, caught: co.lost && cr2.lives === m.LIVES - 1, levelDone, lifeGiven: l2.lives === m.LIVES + 1 && l2.level === 3,
      good: !!good && good.level === 4 && good.score === 900 && good.lives === 2 && good.phase === 'ready' && good.percent > 30 && good.balls.length === 5 && good.balls.every((q) => m.at(good, q.x, q.y) === m.SEA) && good.crawlers.length === 1, bad,
    };
  });
  check('rules: a new game waits; three lives, two balls on the water, no crawler, land only around the field', rules.start.phase === 'ready' && rules.start.lives === 3 && rules.start.balls === 2 && rules.start.crawlers === 0 && rules.start.onLand && rules.start.ballsOnWater && rules.start.strip && rules.start.percent === 0 && rules.waits);
  check('rules: off the land the player draws a line and cannot turn straight back', rules.going.out && rules.going.line >= 1 && rules.going.y >= 2 && rules.noBack);
  check(`rules: back on land, the line and the water with no ball in it become land (${rules.done.claimed} cells, ${rules.done.percent}%)`, rules.done.claimed === rules.half && rules.done.percent === Math.floor(rules.half * 100 / rules.inner) && rules.done.leftLand && rules.done.rightSea && rules.done.line === 0 && !rules.done.out && rules.done.lives === 3);
  check(`rules: a point a cell, half as much again for a big piece (score ${rules.done.score})`, rules.done.score === rules.half + Math.floor(rules.half / 2));
  check('rules: with a ball on each side only the line becomes land', rules.both.claimed === 48 && rules.both.percent === 2);
  check('rules: asked to stand still, the player stops on land, and on the water walks on to the land first', rules.stops && rules.walksOn && rules.atEdge);
  check('rules: a ball that touches the line ends it and costs a life', rules.ballHit);
  check('rules: walking into the own line costs a life', rules.ownHit);
  check('rules: after the third life the game is over and stays over', rules.lives === '2,1,0' && rules.overStays);
  check(`rules: balls stay on the water, keep their speed and get around (${rules.spread} cells crossed)`, rules.onWater && rules.steady && rules.spread > 300);
  check(`rules: crawlers come with level 3, stay on land (${rules.roam} cells walked) and catch the player`, rules.crawlers === '0,0,1,2,3,3' && rules.onLand && rules.roam > 40 && rules.caught);
  check('rules: every level adds a ball up to eight, and the balls get faster up to a limit', rules.ballsBy === '2,3,8,8' && rules.faster);
  check(`rules: 75% claimed ends the level: fresh field, level 2 with three balls waits (score ${rules.levelDone.score})`, rules.levelDone.cleared && rules.levelDone.level === 2 && rules.levelDone.phase === 'ready' && rules.levelDone.percent === 0 && rules.levelDone.balls === 3 && rules.levelDone.fresh && rules.levelDone.y === 0 && rules.levelDone.score > 100);
  check('rules: every second level gives a life', rules.lifeGiven);
  check('stored data: a real game is taken, anything else is dropped', rules.good && rules.bad);

  // On a computer: the row in Apps, the keys, pause.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Honix next to Bricks, Numbers and Chess', !!(await A.$('.apps button[name=app-claim]')) && !!(await A.$('.apps button[name=app-bricks]')) && !!(await A.$('.apps button[name=app-doubles]')) && !!(await A.$('.apps button[name=app-chess]')));
  await A.click('.apps button[name=app-claim]'); await A.waitForSelector('.claim canvas');
  check('a new game: waiting, level 1, score 0, 0% claimed, three lives', (await state(A)) === 'ready' && (await num(A, 'score')) === 0 && (await num(A, 'percent')) === 0 && (await A.getAttribute('.claim', 'data-lives')) === '3' && (await A.getAttribute('.claim', 'data-level')) === '1');
  await A.waitForTimeout(300);
  await shot(A, 'claim-desktop');
  const f = await field(A);
  check('computer: the whole field is on screen', f.y >= 0 && f.y + f.h <= 760 && f.w >= 250);
  await park(A);
  await A.keyboard.down('ArrowRight'); await waitState(A, 'play'); await A.waitForTimeout(300); await A.keyboard.up('ArrowRight');
  await A.waitForTimeout(150);
  const k1 = await game(A); await A.waitForTimeout(200); const k1b = await game(A);
  check('keys: an arrow starts the level and walks while it is held', k1.x > 22 && k1.y === 0 && k1b.x === k1.x && k1b.dir === 0);
  await A.keyboard.down('a'); await A.waitForTimeout(250); await A.keyboard.up('a'); await A.waitForTimeout(150);
  check('keys: A walks left', (await game(A)).x < k1.x);
  // A cut by keys: down across the water, the key let go half way.
  await park(A);
  await A.keyboard.down('ArrowDown'); await A.waitForTimeout(500); const mid = await game(A); await A.keyboard.up('ArrowDown');
  check('keys: off the land a line is drawn', mid.out && mid.line > 3);
  await shot(A, 'claim-line');
  await A.waitForFunction(() => !window.__claim.current.out && window.__claim.current.percent > 0, null, { timeout: 8000 });
  await A.waitForTimeout(150);
  const cut = await game(A);
  check(`keys: the line reached the land and a piece is claimed (${cut.percent}%, score ${cut.score})`, cut.percent > 10 && cut.score > 100 && cut.dir === 0 && (await num(A, 'percent')) === cut.percent && (await num(A, 'score')) === cut.score && cut.lives === 3);
  check('the piece claimed is shown for a moment', ((await A.textContent('[data-clmnote]').catch(() => '')) ?? '').startsWith('+'));
  await shot(A, 'claim-play');
  await A.click('.claim button[name=clm-pause]');
  check('Pause stops the game', (await state(A)) === 'paused');
  await A.evaluate(() => { const q = window.__claim.current.balls[0]; q.vx = 5; q.vy = 5; });
  const p1 = await game(A); await A.waitForTimeout(300); const p2 = await game(A);
  check('paused: nothing moves', p1.balls[0].x === p2.balls[0].x && p1.balls[0].y === p2.balls[0].y && p1.x === p2.x);
  await A.keyboard.press('p'); await waitState(A, 'play');
  await A.waitForTimeout(100);
  check('P goes on: the balls fly again', (await game(A)).balls[0].x !== p1.balls[0].x);
  await A.keyboard.press('Space');
  check('Space pauses again', (await state(A)) === 'paused');
  await A.waitForTimeout(100);
  const s1 = await kept(A);
  check('a paused game is kept on the device', s1?.game?.score === cut.score && s1.game.cells.length === 2080 && /^[01]+$/.test(s1.game.cells) && s1.best === (await num(A, 'best')));
  await A.click('.claim button[name=clm-new]');
  check('New game asks first while a game is running', !!(await A.$('.claim button[name=clm-new-yes]')));
  await A.click('.claim button[name=clm-new-no]');
  await reopen(A);
  const back = await game(A);
  check('closed and opened again: same level, score, lives and land; the level waits', back.score === cut.score && back.claimed === cut.claimed && back.lives === cut.lives && back.phase === 'ready' && back.y === 0 && (await state(A)) === 'ready');
  check('best score follows the score', (await num(A, 'best')) === back.score);

  // The window loses the focus: the game pauses by itself.
  await A.keyboard.press('Space'); await waitState(A, 'play');
  await A.evaluate(() => window.dispatchEvent(new Event('blur')));
  await waitState(A, 'paused');
  check('the game pauses when the window is left', true);
  await A.click('.clmfield canvas');
  check('a click on the field goes on', (await state(A)) === 'play');

  // A ball meets the line in the app: a life is gone, the level waits.
  await park(A);
  await A.keyboard.down('ArrowRight'); await A.waitForTimeout(200); await A.keyboard.up('ArrowRight');
  await A.keyboard.down('ArrowDown'); await A.waitForFunction(() => window.__claim.current.out);
  await A.evaluate(() => { const g = window.__claim.current, q = g.balls[0]; q.x = g.x + 3.5; q.y = g.y + 0.5; q.vx = -6; q.vy = 0.001; });
  await waitState(A, 'ready'); await A.keyboard.up('ArrowDown');
  const lost = await game(A);
  check('a ball on the line: a life is lost, the line is gone, the level waits', lost.lives === 2 && lost.line === 0 && (await A.getAttribute('.claim', 'data-lives')) === '2' && lost.score === cut.score);
  // The end: the last life.
  await A.evaluate(() => { window.__claim.current.lives = 1; });
  await park(A);
  await A.keyboard.down('ArrowRight'); await A.waitForFunction(() => window.__claim.current.x >= 26); await A.keyboard.up('ArrowRight');
  await A.keyboard.down('ArrowDown'); await A.waitForFunction(() => window.__claim.current.out);
  await A.evaluate(() => { const g = window.__claim.current, q = g.balls[0]; q.x = g.x + 3.5; q.y = g.y + 0.5; q.vx = -6; q.vy = 0.001; });
  await waitState(A, 'over'); await A.keyboard.up('ArrowDown');
  check('the last life lost: Game over', !!(await A.$('.clmover')) && (await A.textContent('.clmover')).includes('Game over'));
  await A.waitForTimeout(150);
  const s2 = await kept(A);
  check('a finished game is not kept, the best score is', !s2.game && s2.best === cut.score);
  await shot(A, 'claim-over');
  await A.click('.clmover button[name=clm-again]');
  check('New game after the end', (await state(A)) === 'ready' && (await num(A, 'score')) === 0 && (await num(A, 'best')) === s2.best && !(await A.$('.clmover')));
  await A.keyboard.press('Escape'); await A.waitForSelector('.claim', { state: 'detached' }); await A.waitForTimeout(200);
  check('Escape closes the game', true);

  // A level done in the app: the next one waits.
  await keep(A, { best: 5000, game: { level: 2, score: 700, lives: 2, cells: stored(28) } });
  await A.click('.apps button[name=app-claim]'); await A.waitForSelector('.claim canvas');
  const taken = await game(A);
  check('a stored game is taken up', taken.score === 700 && (await num(A, 'best')) === 5000 && taken.percent === 72 && taken.level === 2 && taken.balls.length === 3 && (await A.getAttribute('.claim', 'data-lives')) === '2');
  await A.keyboard.down('ArrowRight'); await waitState(A, 'play'); await park(A);
  await A.waitForFunction(() => window.__claim.current.x >= 31); await A.keyboard.up('ArrowRight');
  await A.keyboard.down('ArrowDown');
  await A.waitForFunction(() => window.__claim.current.level === 3, null, { timeout: 8000 }); await A.keyboard.up('ArrowDown');
  await A.waitForTimeout(150);
  const next = await game(A);
  check(`75% reached: level 3 waits with a fresh field, four balls, a crawler and one more life (score ${next.score})`, next.phase === 'ready' && next.percent === 0 && next.balls.length === 4 && next.crawlers === 1 && next.lives === 3 && next.score > 900 && (await A.getAttribute('.claim', 'data-level')) === '3' && (await state(A)) === 'ready');
  await close(A);

  // Stored data that was tampered with: the game starts fresh, nothing breaks.
  await keep(A, { best: 'many', game: { level: 3, score: 'x', lives: 99, cells: '01' } });
  await A.click('.apps button[name=app-claim]'); await A.waitForSelector('.claim canvas');
  check('a broken stored game is replaced by a new one', (await state(A)) === 'ready' && (await num(A, 'score')) === 0 && (await num(A, 'best')) === 0 && (await game(A)).level === 1);
  await close(A);

  // Every skin, Night Mode on and off: the field takes the skin's colours, and land, balls, crawlers and the player show on it.
  await keep(A, { best: 0, game: { level: 3, score: 10, lives: 3, cells: stored(12) } });
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    await A.evaluate(() => { const g = window.__claim.current; g.balls.forEach((q, i) => { q.x = 20.5 + 4 * i; q.y = 30.5 + 3 * i; }); g.x = g.fromX = 25; g.y = g.fromY = 12; g.cells[12 * 40 + 25] = 2; });
    await A.waitForTimeout(250);
    const d = await drawn(A);
    check(`${skin} ${light ? 'light' : 'dark'}: the water is dark in every skin and look`, d.bg.split(',').every((v) => Number(v) < 60));
    check(`${skin} ${light ? 'light' : 'dark'}: all shows on the water (land ${d.land.toFixed(1)}, ball ${d.ball.toFixed(1)}, crawler ${d.crawler.toFixed(1)}, player ${d.player.toFixed(1)})`, d.land >= 2.4 && d.ball >= 2.4 && d.crawler >= 2.4 && d.player >= 2.4);
    await shot(A, `claim-${skin}-${light ? 'light' : 'dark'}`);
    await A.evaluate(() => { const g = window.__claim.current; g.cells[12 * 40 + 25] = 0; g.x = g.fromX = 20; g.y = g.fromY = 0; });
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: swipes steer. Nothing may scroll.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `cp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  await P.evaluate(() => { window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented), { passive: true }); window.__scrolls = 0; document.addEventListener('scroll', () => window.__scrolls++, true); });
  const box = await field(P);
  const fits = await P.evaluate(() => { const m = document.querySelector('.claim').getBoundingClientRect(), a = document.querySelector('.claim .gameacts').getBoundingClientRect(); return m.bottom <= innerHeight && a.bottom <= innerHeight && document.querySelector('.claim .body').scrollHeight <= document.querySelector('.claim .body').clientHeight + 1; });
  check(`phone: the field (${Math.round(box.w)} wide) and the buttons fit the screen without scrolling`, box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 220 && fits);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const swipe = async (dx, dy, lift = true) => { await touch('touchStart', cx, cy); for (let k = 1; k <= 5; k++) await touch('touchMove', cx + dx * k / 5, cy + dy * k / 5); if (lift) await touch('touchEnd'); };
  await swipe(40, 6);
  await waitState(P, 'play'); await park(P);
  await P.waitForTimeout(250);
  const r1 = await game(P);
  check('phone: a swipe starts the level and the player keeps walking that way', r1.x > 22 && r1.dir === 2 && r1.y === 0);
  await touch('touchStart', cx, cy); await touch('touchEnd');
  await P.waitForTimeout(150);
  const r2 = await game(P); await P.waitForTimeout(150);
  check('phone: a tap makes the player stand still', r2.dir === 0 && (await game(P)).x === r2.x && (await state(P)) === 'play');
  // One finger that stays down steers on: left, then down across the water.
  await touch('touchStart', cx, cy);
  for (let k = 1; k <= 4; k++) await touch('touchMove', cx - 10 * k, cy);
  await P.waitForFunction(() => window.__claim.current.x <= 14);
  for (let k = 1; k <= 4; k++) await touch('touchMove', cx - 40, cy + 10 * k);
  await P.waitForFunction(() => window.__claim.current.out);
  await touch('touchEnd');
  await P.waitForFunction(() => !window.__claim.current.out && window.__claim.current.percent > 0, null, { timeout: 8000 });
  const r3 = await game(P);
  check(`phone: steered by one finger, a piece is claimed (${r3.percent}%)`, r3.percent > 10 && r3.lives === 3 && (await num(P, 'percent')) === r3.percent);
  await P.waitForTimeout(200);
  await shot(P, 'claim-phone');
  await P.evaluate(() => window.dispatchEvent(new Event('blur')));
  const quiet = await P.evaluate(() => ({ moves: window.__moves.length, all: window.__moves.every(Boolean), scrolls: window.__scrolls, top: document.scrollingElement.scrollTop, body: document.querySelector('.claim .body').scrollTop }));
  check('phone: a finger on the field scrolls nothing and is not passed on to the browser', quiet.moves >= 10 && quiet.all && quiet.scrolls === 0 && quiet.top === 0 && quiet.body === 0);
  await waitState(P, 'paused');
  await P.tap('.claim button[name=clm-pause]');
  check('phone: buttons answer to a tap', (await state(P)) === 'play');

  // No connection: the game goes on, and is kept.
  await ctx.setOffline(true);
  await park(P);
  const off0 = await game(P);
  await swipe(40, 0); await P.waitForFunction((x) => window.__claim.current.x >= x + 8 || window.__claim.current.x >= 37, off0.x);
  await swipe(0, -40); await P.waitForFunction(() => window.__claim.current.out);
  await P.waitForFunction((n) => !window.__claim.current.out && window.__claim.current.claimed > n, off0.claimed, { timeout: 8000 });
  const off1 = await game(P);
  check('with no connection the game plays as before', off1.score > off0.score && off1.lives === 3);
  await P.tap('.claim button[name=clm-pause]'); await waitState(P, 'paused');
  await P.waitForTimeout(150);
  const k = await kept(P), now = await game(P);
  check('with no connection the game is still saved on the device', k?.game?.score === now.score && k.game.lives === now.lives);
  await ctx.setOffline(false);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/claim-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
