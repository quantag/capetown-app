// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Rooftops, the run-and-jump game for one player. The rules and the levels (each one can be finished),
// keys on a computer, the three buttons on a phone (two thumbs at once, and the page must not scroll), pause,
// what is kept on the device, and the night scene, the same in every skin.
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
const state = (p) => p.getAttribute('.rooftops', 'data-rooftops');
const inState = (p, st) => p.waitForFunction((x) => document.querySelector('.rooftops')?.dataset.rooftops === x, st);
const score = (p) => p.evaluate(() => Number(document.querySelector('.rooftops [data-score]').textContent));
const best = (p) => p.evaluate(() => Number(document.querySelector('.rooftops [data-best]').textContent));
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('rooftops', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('rooftops'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__rooftops.current; return { phase: g.phase, lives: g.lives, score: g.score, level: g.level, x: g.x, y: g.y, vy: g.vy, ground: g.ground, won: g.won, coins: g.coins }; });
// Puts the runner on the roof in column x of a level, with no sweeper near.
const stand = (p, level, x) => p.evaluate(async ([level, x]) => {
  const m = await import('/src/lib/games/rooftops.ts'), g = window.__rooftops.current;
  if (g.level !== level) m.startLevel(g, level);
  let y = 0; while (y < m.ROWS && !m.solidAt(g, Math.floor(x), y)) y++;
  g.x = x; g.y = y; g.vx = 0; g.vy = 0; g.ground = true; g.sweepers = [];
}, [level, x]);
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-rooftops]'); await p.waitForSelector('.rooftops canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.rooftops button[aria-label="Close"]'); await p.waitForSelector('.rooftops', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-rooftops]'); await p.waitForSelector('.rooftops canvas'); };
// One run through each level, found by tools/rooftops-solve.ts (see there for what the digits mean).
const RUNS = [
  '0000000000000000000000000000100000000000110000000000011000000000000000000000001000000000000000000000000000000000000', // First roofs: 7.7 s
  '00000000000000000010000000000000010000000000000000000000000000000000000000000000000000000000000011000000000000000000100000000000000000000000', // Loose planks: 9.3 s
  '00000000000000000000000000000001000000000000000000000000000000000000000000000100000000000000000000000100000000000000100000000000000000000000', // Sweepers: 9.3 s
  '000000000000000011100000000000000000111000000000000000000000000000000000000000111000000000000110000000000110000000000000000000000000000010000000000010000000000000', // High and low: 10.8 s
  '0000000000000000001000000001100011000000000000001000000000000000000000000111000000000000000000000010000000001000000000000000000000000000000000011000000001100000001000000000000000000001100000010000010000', // Last light: 13.5 s
];
try {
  const A = await mk(`rf${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page. Nothing in them is left to chance.
  const rules = await A.evaluate(async (RUNS) => {
    const m = await import('/src/lib/games/rooftops.ts');
    const at = (g, x, y) => g.cells[y * g.w + x];
    const find = (g, v) => { const i = g.cells.indexOf(v); return { x: i % g.w, y: Math.floor(i / g.w) }; };
    const steps = (g, n, dir = 0, jump = false) => { const what = m.nothing(); m.setInput(g, dir, jump); for (let i = 0; i < n && !what.lost && !what.cleared; i++) m.step(g, what); return what; };
    const put = (g, x, y) => { g.x = x; g.y = y; g.vx = 0; g.vy = 0; g.ground = true; };
    const out = {};
    // The levels: the right height, one start on a roof, one door with a roof under it, a flag stands on a roof,
    // and a recorded run reaches the door of each.
    out.levels = m.LEVELS.map((l, n) => {
      const c = m.levelCells(n + 1), g = m.newGame(); m.startLevel(g, n + 1);
      const text = l.rows.join('\n'), door = find(g, m.DOOR);
      const flags = g.cells.map((v, i) => (v === m.FLAG ? i : -1)).filter((i) => i >= 0);
      const doorOk = door.x > c.w - 8 && at(g, door.x, door.y + 1) === m.ROOF, flagsOk = flags.every((i) => g.cells[i + g.w] === m.ROOF);
      g.sweepers = []; m.begin(g);
      const moves = [[1, false], [1, true], [0, false], [0, true], [-1, false], [-1, true]];
      let what = m.nothing();
      for (const ch of RUNS[n]) { what = steps(g, 8, ...moves[Number(ch)]); if (what.lost || what.cleared) break; }
      return {
        rows: l.rows.length === m.ROWS, one: (text.match(/S/g) ?? []).length === 1 && (text.match(/G/g) ?? []).length === 1,
        start: m.solidAt(g, Math.floor(c.start.x), c.start.y) && !m.solidAt(g, Math.floor(c.start.x), c.start.y - 1),
        door: doorOk, flags: flagsOk,
        sweepers: c.sweepers.length, coins: g.coinsAll,
        finished: what.cleared && !what.lost, time: g.level === n + 1 ? g.time : 0,
      };
    });
    out.last = (() => { const g = m.newGame(); m.startLevel(g, m.LEVELS.length); g.sweepers = []; m.begin(g); const before = g.score; const moves = [[1, false], [1, true], [0, false], [0, true], [-1, false], [-1, true]]; let what = m.nothing(); for (const ch of RUNS[m.LEVELS.length - 1]) { what = steps(g, 8, ...moves[Number(ch)]); if (what.cleared) break; } return { won: g.won, over: g.phase === 'over' && what.over, lifeBonus: g.score - before - what.bonus - g.coins * m.POINTS.coin === g.lives * m.POINTS.life }; })();
    // Standing, running, jumping.
    { const g = m.newGame(); const y0 = g.y; steps(g, 60, 1); out.waits = g.x === m.levelCells(1).start.x && g.phase === 'ready';
      m.begin(g); steps(g, 120); out.stands = g.y === y0 && g.ground && g.vx === 0;
      const x0 = g.x; steps(g, 120, 1); out.runs = g.x - x0 > 4 && g.x - x0 < 6.5 && g.face === 1;
      steps(g, 60); out.stops = g.vx === 0;
      let top = g.y; steps(g, 1, 0, true); for (let i = 0; i < 120; i++) { steps(g, 1, 0, true); top = Math.min(top, g.y); } out.jump = y0 - top;
      out.lands = g.ground && g.y === y0;
      steps(g, 2, 0, false); let low = g.y; steps(g, 1, 0, true); steps(g, 6, 0, true); for (let i = 0; i < 120; i++) { steps(g, 1, 0, false); low = Math.min(low, g.y); } out.hop = y0 - low;
      // Holding the key does not jump again and again.
      steps(g, 3, 0, false); steps(g, 200, 0, true); steps(g, 30, 0, true); out.oneJump = g.ground; }
    // A wall stops the runner; the left end of the level does too.
    { const g = m.newGame(); m.begin(g); steps(g, 400, -1); out.leftEnd = Math.abs(g.x - m.HW) < 0.01 && g.lives === m.LIVES; }
    // Between the houses a life is lost, and the runner starts again where the level began.
    { const g = m.newGame(); m.begin(g); const gap = (() => { for (let x = 0; x < g.w; x++) if (!m.solidAt(g, x, 8) && !m.solidAt(g, x, 9) && !m.solidAt(g, x, 10)) return x; })();
      put(g, gap - 0.5, 8); const what = steps(g, 400, 1);
      out.fall = what.lost && !what.over && g.lives === m.LIVES - 1 && g.phase === 'ready' && g.x === m.levelCells(1).start.x; }
    // A coin, and the count of coins.
    { const g = m.newGame(); m.begin(g); const c = find(g, m.COIN); put(g, c.x + 0.5, c.y + 1); g.ground = false; const what = steps(g, 1);
      out.coin = what.coins === 1 && g.score === m.POINTS.coin && g.coins === 1 && at(g, c.x, c.y) === m.EMPTY; }
    // Spikes cost a life; jumping over them does not.
    { const g = m.newGame(); m.startLevel(g, 2); m.begin(g); const sp = find(g, m.SPIKE);
      put(g, sp.x - 0.4, sp.y); const what = steps(g, 200, 1); out.spike = what.lost && g.lives === m.LIVES - 1;
      m.begin(g); put(g, sp.x - 1.4, sp.y); steps(g, 30, 1); const over = steps(g, 80, 1, true); out.overSpikes = !over.lost && g.x > sp.x + 2 && g.lives === m.LIVES - 1; }
    // A loose plank holds a moment, then falls; after a lost life it is back.
    { const g = m.newGame(); m.startLevel(g, 2); m.begin(g); const pl = find(g, m.PLANK), i = pl.y * g.w + pl.x;
      put(g, pl.x + 0.5, pl.y); steps(g, 1); const started = i in g.planks;
      steps(g, Math.round(m.PLANK_TIME * 120) - 10); const holds = g.cells[i] === m.PLANK && g.ground;
      const what = steps(g, 400); out.plank = started && holds && what.lost && g.cells[i] === m.PLANK && g.gone.length === 0; }
    // A sweeper walks its roof from end to end and never leaves it; from the side it costs a life, from above it is switched off.
    { const g = m.newGame(); m.startLevel(g, 3); m.begin(g); const sw = g.sweepers[0]; put(g, 2.5, 8);
      let min = sw.x, max = sw.x, onRoof = true; for (let i = 0; i < 3000; i++) { const what = m.nothing(); g.x = 2.5; g.y = 2; g.vy = 0; m.step(g, what); min = Math.min(min, sw.x); max = Math.max(max, sw.x); onRoof = onRoof && m.solidAt(g, Math.floor(sw.x), Math.round(sw.y)); }
      out.patrol = onRoof && max - min > 4 && min > 0.3 && max < 13.7;
      put(g, sw.x - 1.2, sw.y); sw.dir = -1; const side = steps(g, 200, 1); out.side = side.lost && g.lives === m.LIVES - 1;
      m.begin(g); g.sweepers.forEach((x) => { x.x = x.x0; }); const sw2 = g.sweepers[0]; g.x = sw2.x; g.y = sw2.y - 2; g.vx = 0; g.vy = 0; g.ground = false;
      const before = g.score, top = steps(g, 60); out.stomp = !top.lost && top.stomped === 1 && !sw2.alive && g.score === before + m.POINTS.stomp && g.lives === m.LIVES - 1; }
    // A flag: the next lost life starts there. A heart gives a life, up to the limit.
    { const g = m.newGame(); m.startLevel(g, 2); m.begin(g); const f = find(g, m.FLAG); put(g, f.x + 0.5, f.y + 1); const what = steps(g, 1);
      g.y = m.ROWS + 5; g.ground = false; const lost = steps(g, 5); out.flag = what.flag && lost.lost && g.x === f.x + 0.5 && g.y === f.y + 1;
      m.startLevel(g, 3); m.begin(g); const h = find(g, m.HEART); g.lives = 2; put(g, h.x + 0.5, h.y + 1); g.ground = false; const got = steps(g, 1); out.heart = got.heart && g.lives === 3 && at(g, h.x, h.y) === m.EMPTY;
      m.startLevel(g, 3); m.begin(g); g.lives = m.MAX_LIVES; put(g, h.x + 0.5, h.y + 1); g.ground = false; steps(g, 1); out.heartMax = g.lives === m.MAX_LIVES; }
    // The door: the next level, points for the level and for every second saved.
    { const g = m.newGame(); m.begin(g); const d = find(g, m.DOOR); g.time = 5.2; put(g, d.x + 0.5, d.y + 1); const what = steps(g, 1);
      out.doorClears = what.cleared && what.bonus === m.POINTS.level + (m.LEVELS[0].par - 5) * m.POINTS.second && g.score === what.bonus && g.level === 2 && g.phase === 'ready' && g.startScore === g.score;
      const slow = m.newGame(); m.begin(slow); slow.time = 500; put(slow, d.x + 0.5, d.y + 1); out.slowDoor = steps(slow, 1).bonus === m.POINTS.level; }
    // The last life: the game is over.
    { const g = m.newGame(); m.begin(g); g.lives = 1; g.y = m.ROWS + 5; g.ground = false; const what = steps(g, 5); out.over = what.over && g.phase === 'over' && g.lives === 0 && !g.won; }
    // What is kept: the level, the score the level began with, the lives. Nonsense is not taken.
    { const g = m.newGame(); g.score = 340; g.lives = 2; m.startLevel(g, 3); g.score += 30; const k = m.kept(g), back = m.gameFrom(JSON.parse(JSON.stringify(k)));
      out.keeps = k.level === 3 && k.score === 340 && k.lives === 2 && back.level === 3 && back.score === 340 && back.lives === 2 && back.phase === 'ready' && back.coins === 0;
      out.nonsense = [undefined, {}, { level: 0, score: 0, lives: 3 }, { level: m.LEVELS.length + 1, score: 0, lives: 3 }, { level: 1, score: -1, lives: 3 }, { level: 1, score: 1.5, lives: 3 }, { level: 1, score: 0, lives: 0 }, { level: 1, score: 0, lives: m.MAX_LIVES + 1 }, { level: '2', score: 0, lives: 3 }, { level: 1, score: 2_000_000, lives: 3 }].every((x) => m.gameFrom(x) === undefined); }
    return out;
  }, RUNS);
  rules.levels.forEach((l, i) => check(`level ${i + 1}: eleven rows, one start on a roof, one door at the far end, flags on roofs (${l.coins} coins, ${l.sweepers} sweepers)`, l.rows && l.one && l.start && l.door && l.flags && l.coins >= 8));
  rules.levels.forEach((l, i) => check(`level ${i + 1} can be finished: a recorded run reaches the door`, l.finished));
  check('the levels get harder: more sweepers later, none in the first two', rules.levels[0].sweepers === 0 && rules.levels[1].sweepers === 0 && rules.levels[4].sweepers >= 3);
  check('the last door ends the game as won, with points for the lives left', rules.last.won && rules.last.over && rules.last.lifeBonus);
  check('a level waits until the player moves', rules.waits);
  check('the runner stands still on a roof, runs about six cells a second and stops', rules.stands && rules.runs && rules.stops);
  check(`a held jump is about three cells high (${rules.jump.toFixed(2)}), a short press much lower (${rules.hop.toFixed(2)})`, rules.jump > 2.8 && rules.jump < 3.2 && rules.hop > 0.5 && rules.hop < 1.6 && rules.lands);
  check('holding the jump key jumps once', rules.oneJump);
  check('the left end of the level is a wall', rules.leftEnd);
  check('falling between the houses costs a life and starts the level again', rules.fall);
  check('a coin is 10 points and is counted', rules.coin);
  check('spikes cost a life; a jump clears them', rules.spike && rules.overSpikes);
  check('a loose plank holds a moment, then falls; after a lost life it is back', rules.plank);
  check('a sweeper stays on its roof; from the side it costs a life, from above it is switched off for 50', rules.patrol && rules.side && rules.stomp);
  check('a flag is where the next life starts; a heart gives a life, up to five', rules.flag && rules.heart && rules.heartMax);
  check('the door: the next level, 100 points and 5 for every second saved', rules.doorClears && rules.slowDoor);
  check('the last life ends the game', rules.over);
  check('a game put away keeps its level, the score it entered the level with, and the lives; nonsense is not taken', rules.keeps && rules.nonsense);

  // On a computer: the row in Apps, the first picture, keys.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Runner', (await A.textContent('.apps button[name=app-rooftops]')).includes('Runner'));
  await A.click('.apps button[name=app-rooftops]'); await A.waitForSelector('.rooftops canvas');
  check('a new game waits at level 1 with three lives', (await state(A)) === 'ready' && (await A.getAttribute('.rooftops', 'data-level')) === '1' && (await A.getAttribute('.rooftops', 'data-lives')) === '3' && (await A.textContent('.rooftops .mzhint')).includes('First roofs'));
  await A.waitForTimeout(300); await shot(A, 'rooftops-desktop');
  const g0 = await game(A);
  await A.keyboard.down('ArrowRight'); await inState(A, 'play');
  await A.waitForFunction((x) => window.__rooftops.current.x > x + 2, g0.x);
  await A.keyboard.down(' ');
  await A.waitForFunction((y) => window.__rooftops.current.y < y - 1.5, g0.y);
  check('the right arrow runs, Space jumps while running', true);
  await A.keyboard.up(' '); await A.keyboard.up('ArrowRight');
  await A.waitForFunction(() => { const g = window.__rooftops.current; return g.phase !== 'play' || (g.ground && g.vx === 0); });
  const g1 = await game(A);
  check('letting go stops the runner', g1.phase !== 'play' || (g1.ground && g1.x > g0.x + 2));
  // A and D and W do the same.
  await stand(A, 1, 3.5); await A.evaluate(() => { const g = window.__rooftops.current; g.phase = 'play'; });
  await A.keyboard.down('d'); await A.waitForFunction(() => window.__rooftops.current.x > 4.5); await A.keyboard.up('d');
  await A.keyboard.down('a'); await A.waitForFunction(() => window.__rooftops.current.vx < 0); await A.keyboard.up('a');
  await A.keyboard.down('w'); await A.waitForFunction(() => !window.__rooftops.current.ground); await A.keyboard.up('w');
  check('D, A and W run and jump too', true);
  await A.waitForFunction(() => window.__rooftops.current.ground);
  await shot(A, 'rooftops-play');
  // Pause: the P key, the button, and leaving the window.
  await A.keyboard.press('p'); await inState(A, 'paused');
  const p0 = await game(A); await A.waitForTimeout(250); const p1 = await game(A);
  check('P pauses: nothing moves', p0.x === p1.x && (await A.textContent('.rooftops .mzhint')).includes('Paused'));
  await A.keyboard.press('p'); await inState(A, 'play');
  await A.click('.rooftops button[name=rf-pause]'); await inState(A, 'paused');
  await A.click('.rooftops button[name=rf-pause]'); await inState(A, 'play');
  await A.evaluate(() => window.dispatchEvent(new Event('blur'))); await inState(A, 'paused');
  check('the Pause button and leaving the window pause too', true);
  await A.keyboard.down('ArrowRight'); await inState(A, 'play'); await A.keyboard.up('ArrowRight');
  check('a key goes on after a pause', true);
  // Coins count in the row of numbers.
  await A.waitForFunction(() => window.__rooftops.current.ground);
  await A.evaluate(async () => { const m = await import('/src/lib/games/rooftops.ts'), g = window.__rooftops.current, i = g.cells.indexOf(m.COIN); g.x = (i % g.w) + 0.5; g.y = Math.floor(i / g.w) + 1; g.vy = 0; });
  await A.waitForFunction(() => /^[1-9]\d*\/\d+$/.test(document.querySelector('.rooftops [data-coins]').textContent));
  check('the coins picked up are counted on screen, and the score follows', (await score(A)) >= 10 && (await best(A)) === (await score(A)));
  // The door leads on: level 2, a note with the points.
  await A.evaluate(async () => { const m = await import('/src/lib/games/rooftops.ts'), g = window.__rooftops.current, i = g.cells.indexOf(m.DOOR); g.x = (i % g.w) + 0.5; g.y = Math.floor(i / g.w) + 1; g.vx = 0; g.vy = 0; });
  await A.waitForFunction(() => document.querySelector('.rooftops')?.dataset.level === '2');
  check('the door opens level 2, which waits, and a note says what the level brought', (await state(A)) === 'ready' && /First roofs done: \+\d+/.test(await A.textContent('.rooftops [data-rfnote]')) && (await A.textContent('.rooftops .mzhint')).includes('Loose planks'));
  const afterOne = await score(A);
  // Put away and taken up again: the level, the score and the lives.
  await reopen(A);
  const k1 = await kept(A);
  check('closing keeps the game: level 2 and the score', k1.game?.level === 2 && k1.game.score === afterOne && k1.game.lives === 3 && k1.best === afterOne && (await A.getAttribute('.rooftops', 'data-level')) === '2' && (await score(A)) === afterOne);
  // A lost life: one square less, the runner is back at the start of the level.
  await A.keyboard.down('ArrowRight'); await inState(A, 'play'); await A.keyboard.up('ArrowRight');
  await A.evaluate(() => { const g = window.__rooftops.current; g.y = 14; g.ground = false; });
  await A.waitForFunction(() => document.querySelector('.rooftops')?.dataset.lives === '2');
  check('a lost life shows, and the level waits again', (await state(A)) === 'ready' && (await A.locator('.rooftops .mzlives i.on').count()) === 2);
  // New game asks first when something would be lost.
  await A.click('.rooftops button[name=rf-new]');
  check('New game asks before it throws a game away', !!(await A.$('.rooftops button[name=rf-new-yes]')));
  await A.click('.rooftops button[name=rf-new-no]');
  check('Keep playing keeps it', (await A.getAttribute('.rooftops', 'data-level')) === '2');
  // The last life.
  await A.keyboard.down('ArrowRight'); await inState(A, 'play'); await A.keyboard.up('ArrowRight');
  await A.evaluate(() => { const g = window.__rooftops.current; g.lives = 1; g.y = 14; g.ground = false; });
  await inState(A, 'over');
  check('no life left: Game over with the score', (await A.textContent('.rooftops .mzover')).includes('Game over') && (await A.textContent('.rooftops .mzover')).includes(`Score ${await score(A)}`));
  await shot(A, 'rooftops-over');
  await A.waitForTimeout(250);
  const k2 = await kept(A);
  check('a game that is over is not kept, the best score is', k2.game === undefined && k2.best >= afterOne);
  await A.click('.rooftops button[name=rf-again]'); await inState(A, 'ready');
  check('New game starts at level 1 with nothing', (await score(A)) === 0 && (await A.getAttribute('.rooftops', 'data-level')) === '1' && (await best(A)) === k2.best);
  // The whole town: the last door.
  await stand(A, 5, 2.5);
  await A.keyboard.down('ArrowRight'); await inState(A, 'play'); await A.keyboard.up('ArrowRight');
  await A.evaluate(async () => { const m = await import('/src/lib/games/rooftops.ts'), g = window.__rooftops.current, i = g.cells.indexOf(m.DOOR); g.x = (i % g.w) + 0.5; g.y = Math.floor(i / g.w) + 1; g.vx = 0; g.vy = 0; });
  await inState(A, 'over');
  check('the last door: "You made it!"', (await A.textContent('.rooftops .mzover')).includes('You made it!') && (await A.getAttribute('.rooftops', 'data-won')) === '');
  // A stored game that cannot be one is not taken.
  await close(A);
  await keep(A, { best: 120, game: { level: 99, score: 10, lives: 3 } });
  await A.click('.apps button[name=app-rooftops]'); await A.waitForSelector('.rooftops canvas');
  check('a stored game that cannot be one gives a new game; the best score stays', (await A.getAttribute('.rooftops', 'data-level')) === '1' && (await score(A)) === 0 && (await best(A)) === 120);

  // The field is a night scene with its own colours, the same in every skin, and the runner shows on it.
  const drawn = (p) => p.evaluate(async () => {
    const m = await import('/src/lib/games/rooftops.ts');
    const cv = document.querySelector('.rffield canvas'), g = window.__rooftops.current, k = cv.width / m.VIEW, c = cv.getContext('2d');
    const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round((y - m.TOP) * k), 1, 1).data].slice(0, 3);
    const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
    const bg = px(6, 1.5), lb = lum(bg), ratio = (rgb) => { const l = lum(rgb); return (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05); };
    return { bg: bg.join(), dark: lb < 0.03, me: Math.max(ratio(px(g.x, g.y - 0.62)), ratio(px(g.x, g.y - 0.09))), edge: ratio(px(g.x + 1.5, g.y + 0.04)) };
  });
  let night;
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A, false); await A.waitForTimeout(300);
    const d = await drawn(A);
    check(`${skin} ${light ? 'light' : 'dark'}: the same night sky in every skin`, d.bg === (night ??= d.bg) && d.dark);
    check(`${skin} ${light ? 'light' : 'dark'}: runner and roof edge show on it (${d.me.toFixed(1)}, ${d.edge.toFixed(1)})`, d.me >= 2.4 && d.edge >= 3);
    await shot(A, `rooftops-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });
  // Every level has its own scene, drawn from what is made once per level.
  const skies = [];
  for (let lv = 1; lv <= 5; lv++) { await A.evaluate(async (l) => { const m = await import('/src/lib/games/rooftops.ts'); m.startLevel(window.__rooftops.current, l); }, lv); await A.waitForTimeout(200); const d = await drawn(A); skies.push(d.bg); check(`level ${lv}: runner and roof edge show on the scene (${d.me.toFixed(1)}, ${d.edge.toFixed(1)})`, d.me >= 2.4 && d.edge >= 3); }
  check('five levels, five skies', new Set(skies).size === 5);

  // On a phone: three buttons under the field, for two thumbs.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `rg${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")'); await P.waitForSelector('.tabbar');
  await openGame(P, true); await P.waitForTimeout(300);
  const box = (sel) => P.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }, sel);
  const fld = await box('.rffield'), bl = await box('.rooftops button[name=rf-left]'), br = await box('.rooftops button[name=rf-right]'), bj = await box('.rooftops button[name=rf-jump]'), acts = await box('.rooftops .gameacts');
  check('the field takes the width of the phone and all of it is on screen', fld.w > 310 && fld.x >= 0 && fld.x + fld.w <= 390 && fld.y + fld.h < 780);
  check('the three buttons are big enough for thumbs and on screen, with the other buttons below them', [bl, br, bj].every((r) => r.w >= 60 && r.h >= 52 && r.y + r.h <= 780 && r.x >= 0 && r.x + r.w <= 390) && bl.cx < br.cx && br.cx < 195 && bj.cx > 250 && acts.y + acts.h <= 780);
  await shot(P, 'rooftops-phone');
  const cdp = await ctx.newCDPSession(P);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const sy0 = await P.evaluate(() => [window.scrollY, document.querySelector('.rooftops .body').scrollTop].join());
  const x0 = (await game(P)).x;
  // The left thumb holds "right", then the other thumb jumps while the first stays down.
  await touch('touchStart', [[br.cx, br.cy, 1]]);
  await inState(P, 'play');
  await P.waitForFunction((x) => window.__rooftops.current.x > x + 1.5, x0);
  await touch('touchStart', [[br.cx, br.cy, 1], [bj.cx, bj.cy, 2]]);
  await P.waitForFunction(() => { const g = window.__rooftops.current; return !g.ground && g.vx > 3; });
  check('one thumb holds right while the other jumps', true);
  await touch('touchEnd', [[br.cx, br.cy, 1]]);
  const xr = (await game(P)).x;
  await P.waitForFunction((x) => window.__rooftops.current.x > x + 0.8 || window.__rooftops.current.phase !== 'play', xr);
  check('lifting the jump thumb keeps the other one running', true);
  await touch('touchEnd', []);
  await P.waitForFunction(() => { const g = window.__rooftops.current; return g.phase !== 'play' || (g.ground && g.vx === 0); });
  await stand(P, 1, 6.5); await P.evaluate(() => { window.__rooftops.current.phase = 'play'; });
  await touch('touchStart', [[bl.cx, bl.cy, 1]]);
  await P.waitForFunction(() => window.__rooftops.current.x < 5.5);
  await touch('touchEnd', []);
  check('the left button runs left', true);
  // A finger dragged over the field and the buttons does not scroll the page.
  await touch('touchStart', [[fld.x + 100, fld.y + 150, 1]]); await touch('touchMove', [[fld.x + 100, fld.y + 60, 1]]); await touch('touchMove', [[fld.x + 100, fld.y + 20, 1]]); await touch('touchEnd', []);
  await touch('touchStart', [[bj.cx, bj.cy, 1]]); await touch('touchMove', [[bj.cx, bj.cy - 80, 1]]); await touch('touchEnd', []);
  check('fingers on the field and on the buttons do not scroll the page', (await P.evaluate(() => [window.scrollY, document.querySelector('.rooftops .body').scrollTop].join())) === sy0);
  await P.waitForFunction(() => !window.__rooftops.current.jump && window.__rooftops.current.dir === 0);
  check('nothing stays held after the fingers are gone', true);
  // A tap on the picture ends a pause.
  await P.evaluate(() => { window.__rooftops.current.phase = 'play'; }); await P.click('.rooftops button[name=rf-pause]'); await inState(P, 'paused');
  await P.touchscreen.tap(fld.x + fld.w / 2, fld.y + fld.h / 2); await inState(P, 'play');
  check('a tap on the picture goes on after a pause', true);
  // With no connection: it is all on the device.
  await ctx.setOffline(true);
  await stand(P, 1, 3.5);
  await touch('touchStart', [[br.cx, br.cy, 1]]); await P.waitForFunction(() => window.__rooftops.current.x > 5); await touch('touchEnd', []);
  check('with no connection the game plays on', true);
  await ctx.setOffline(false);
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
await b.close();
console.log(ok ? 'ROOFTOPS OK' : 'ROOFTOPS FAILED');
process.exit(ok ? 0 : 1);
