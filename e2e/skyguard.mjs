// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Sky Guard, the sky defence game for one player. The rules, keys and mouse on a computer, a finger on
// a phone (which must not scroll the page), pause, the Pulse, what is kept on the device, playing with no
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
const state = (p) => p.getAttribute('.skyguard', 'data-skyguard');
const is = (p, st) => p.waitForFunction((x) => document.querySelector('.skyguard')?.dataset.skyguard === x, st);
const score = (p) => p.evaluate(() => Number(document.querySelector('.skyguard [data-score]').textContent));
const best = (p) => p.evaluate(() => Number(document.querySelector('.skyguard [data-best]').textContent));
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('skyguard', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('skyguard'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__skyguard.current)));
const field = (p) => p.evaluate(() => { const r = document.querySelector('.skyguard .brkfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-skyguard]'); await p.waitForSelector('.skyguard canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.skyguard button[aria-label="Close"]'); await p.waitForSelector('.skyguard', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-skyguard]'); await p.waitForSelector('.skyguard canvas'); };
// Where to point to hit something: the lowest drifter first, then a weight, a dart, an airship. Field units.
const target = (g) => {
  const lead = (x, y, vx, vy) => { let t = 0; for (let i = 0; i < 4; i++) t = Math.hypot(x + vx * t - 160, y + vy * t - 402) / 430; t += 0.03; return { x: x + vx * t, y: y + vy * t }; };
  const sp = Math.min(128, 50 + 6 * g.wave);
  const d = g.drifters.filter((x) => !x.cut).sort((a, c) => c.y - a.y)[0];
  if (d) return lead(d.x, d.y, 0, d.vy);
  if (g.weights[0]) return lead(g.weights[0].x, g.weights[0].y, g.weights[0].vx, g.weights[0].vy);
  if (g.darts[0]) return lead(g.darts[0].x, 158, g.darts[0].dir * 165, 0);
  const sh = g.ships.filter((x) => x.x > 10 && x.x < 310)[0];
  return sh ? lead(sh.x, sh.y, sh.dir * sp, 0) : null;
};
// Colours of the drawn field, read from the canvas (WCAG ratio against the sky).
const drawn = (p) => p.evaluate(async () => {
  const m = await import('/src/lib/games/skyguard.ts');
  const cv = document.querySelector('.skyguard .brkfield canvas'), g = window.__skyguard.current, k = cv.width / m.W;
  const c = cv.getContext('2d');
  const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
  const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
  const bg = px(8, 200), lb = lum(bg);
  const ratio = (rgb) => { const l = lum(rgb); return (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05); };
  // A plane is looked at on its body behind the pilot; a jumper on the side of its body (not the white button) and on its cheek.
  const ships = g.ships.map((x) => px(x.x - 7 * x.dir, x.y - 2.5)), t = m.tip(g);
  const want = getComputedStyle(cv).getPropertyValue('--bg').trim();
  const tc = document.createElement('canvas').getContext('2d'); tc.fillStyle = want; tc.fillRect(0, 0, 1, 1);
  return {
    bg: bg.join(), want: [...tc.getImageData(0, 0, 1, 1).data].slice(0, 3).join(),
    ships: Math.min(...ships.map(ratio)), colours: new Set(ships.map((x) => x.join())).size,
    // A canopy has light and coloured stripes and sways, so it is looked at in several places: its strongest stripe counts.
    canopy: Math.min(...g.drifters.filter((x) => !x.cut).map((x) => Math.max(...[-9, -7, -3, -1.5, 1.5, 3, 7, 9].map((o) => ratio(px(x.x + o, x.y - m.DRIFTER.top - 3)))))), pod: Math.min(...g.drifters.filter((x) => !x.cut).map((x) => Math.max(ratio(px(x.x - 2.2, x.y + 5.2)), ratio(px(x.x - 4.2, x.y - 2.2))))),
    walker: Math.max(ratio(px(g.walkers[0].x, m.GROUND - 7.4)), ratio(px(g.walkers[0].x - 4, m.GROUND - 15))), dart: ratio(px(g.darts[0].x, m.DART.y)), weight: ratio(px(g.weights[0].x, g.weights[0].y)),
    tower: ratio(px(m.TX, m.TY + 14)), barrel: ratio(px((m.TX + t.x) / 2 + (t.x - m.TX) / 4, (m.TY + t.y) / 2 + (t.y - m.TY) / 4)),
  };
});
// A sky with one of everything in it, standing still (the game is paused), for the look in each skin.
const scene = (p) => p.evaluate(() => {
  const g = window.__skyguard.current;
  g.phase = 'play'; g.angle = 0.6; g.charge = 6;
  g.ships = [0, 1, 2, 3, 4, 5].map((c) => ({ x: 40 + c * 48, y: [46, 82, 118][c % 3], dir: c % 2 ? 1 : -1, colour: c, drop: 9 }));
  g.drifters = [0, 1, 2, 3, 4, 5].map((c) => ({ x: 30 + c * 52, y: 220 + (c % 3) * 40, vy: 30, cut: false, colour: c })).concat([{ x: 120, y: 350, vy: 90, cut: true, colour: 2 }]);
  g.walkers = [{ x: 40 }, { x: 250 }]; g.darts = [{ x: 230, dir: -1, thrown: true, at: 80 }]; g.weights = [{ x: 205, y: 200, vx: -30, vy: 110 }];
  g.shots = [{ x: 190, y: 340, vx: 240, vy: -350 }]; g.shipsLeft = 3;
});
try {
  const A = await mk(`sg${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page with numbers that are the same every time.
  const rules = await A.evaluate(async () => {
    const m = await import('/src/lib/games/skyguard.ts');
    const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; };
    // A player that points at the lowest drifter (a little ahead of it) and keeps firing.
    const bot = (g) => {
      const lead = (x, y, vx, vy) => { let t = 0; for (let i = 0; i < 4; i++) t = Math.hypot(x + vx * t - m.TX, y + vy * t - m.TY) / m.SHOT.speed; m.aimAt(g, x + vx * t, y + vy * t); };
      const w = m.waveOf(g.wave), d = g.drifters.filter((x) => !x.cut).sort((a, c) => c.y - a.y)[0];
      if (d) lead(d.x, d.y, 0, d.vy);
      else if (g.weights[0]) lead(g.weights[0].x, g.weights[0].y, g.weights[0].vx, g.weights[0].vy);
      else if (g.darts[0]) lead(g.darts[0].x, m.DART.y, g.darts[0].dir * 165, 0);
      else if (g.ships[0]) lead(g.ships[0].x, g.ships[0].y, g.ships[0].dir * w.shipSpeed, 0);
      g.trigger = true;
      if (g.walkers.length >= 2) m.pulse(g);
    };
    const play = (seed, withBot, waves) => {
      const g = m.newGame(), rnd = seeded(seed);
      let steps = 0, inside = true, maxShots = 0, sawDart = 0, lifeBack = false, bonusOk = true;
      while (g.phase !== 'over' && g.wave <= waves && steps < 120 * 1800) {
        if (g.phase === 'ready') m.begin(g);
        if (withBot) bot(g);
        const l0 = g.lives, sc0 = g.score, out = m.step(g, rnd); steps++;
        maxShots = Math.max(maxShots, g.shots.length);
        if (g.darts.length && !sawDart) sawDart = g.wave;
        if (out.cleared) { lifeBack ||= g.lives === Math.min(m.MAX_LIVES, l0 + 1); bonusOk &&= out.bonus >= 50 && out.bonus <= 100 && g.score - sc0 >= out.bonus && g.phase === 'ready' && !g.shots.length; }
        inside &&= Math.abs(g.angle) <= m.MAX_ANGLE && g.lives >= 0 && g.lives <= m.MAX_LIVES && g.charge >= 0 && g.charge <= m.CHARGE && g.drifters.every((d) => d.y < m.GROUND) && g.walkers.every((k) => k.x >= 0 && k.x <= m.W);
      }
      return { wave: g.wave, score: g.score, lives: g.lives, phase: g.phase, steps, inside, maxShots, sawDart, lifeBack, bonusOk };
    };
    const g = m.newGame();
    const start = { phase: g.phase, lives: g.lives, wave: g.wave, score: g.score, empty: !g.ships.length && !g.shots.length };
    m.step(g, seeded(1)); const waits = !g.ships.length && g.shipsLeft === m.waveOf(1).ships;
    const noShot = !m.fire(g);
    m.setAngle(g, 9); const right = g.angle === m.MAX_ANGLE; m.setAngle(g, NaN); const nan = g.angle === m.MAX_ANGLE;
    m.aimAt(g, 0, m.TY + 50); const low = g.angle === -m.MAX_ANGLE; m.aimAt(g, m.TX, 0); const up = g.angle === 0;
    m.aimAt(g, m.TX + 100, m.TY - 100); const diag = Math.abs(g.angle - Math.PI / 4) < 1e-9;
    m.begin(g);
    const first = m.fire(g), second = m.fire(g);
    // One shot straight up into an airship; one into a canopy; a pod without canopy never walks.
    const h = m.newGame(); m.begin(h); h.shipsLeft = 1; h.nextShip = 1e9; h.dartsLeft = 0;
    h.ships = [{ x: m.TX, y: 82, dir: 1, colour: 0, drop: 99 }];
    h.angle = 0; m.fire(h);
    const never = () => 0.99;
    for (let i = 0; i < 200 && h.ships.length; i++) { h.ships[0].x = m.TX; m.step(h, never); }
    const shipHit = !h.ships.length && h.score === 10 && h.charge === 1 && !h.shots.length;
    // From below the pod covers the middle of its canopy, so the shot goes past the pod into the canopy's edge.
    h.drifters = [{ x: m.TX, y: 200, vy: 0, cut: false, colour: 1 }];
    m.aimAt(h, m.TX + 9.5, 200 - m.DRIFTER.top - 2); h.cool = 0; m.fire(h);
    for (let i = 0; i < 200 && h.shots.length; i++) m.step(h, never);
    const cutOk = h.drifters.length === 1 && h.drifters[0].cut && h.score === 15;
    h.shipsLeft = 0;
    for (let i = 0; i < 600 && h.drifters.length; i++) m.step(h, never);
    const noWalker = !h.drifters.length && !h.walkers.length && h.lives === m.LIVES + 1 && h.wave === 2;
    // A drifter that lands walks to the tower and takes a life; the Pulse needs a full charge and someone to clear.
    const w = m.newGame(); m.begin(w); w.shipsLeft = 0; w.dartsLeft = 0;
    w.drifters = [{ x: 40, y: m.GROUND - 20, vy: 30, cut: false, colour: 0 }, { x: 280, y: m.GROUND - 20, vy: 30, cut: false, colour: 0 }];
    for (let i = 0; i < 120 && w.walkers.length < 2; i++) m.step(w, never);
    const landed = w.walkers.length === 2;
    w.walkers.sort((a, c) => a.x - c.x); m.step(w, never); const walks = w.walkers[0].x > 40 && w.walkers[1].x < 280;
    const early = !m.pulse(w); w.charge = m.CHARGE; const fired = m.pulse(w);
    const pulseOk = landed && walks && early && fired && !w.walkers.length && w.charge === 0 && w.score === 6 && !m.pulse(w);
    const l = m.newGame(); m.begin(l); l.shipsLeft = 1; l.walkers = [{ x: m.TX - 40 }];
    const out = { hits: 0, lost: false, cleared: false, over: false };
    for (let i = 0; i < 600 && !out.lost; i++) m.step(l, never, out);
    const lifeLost = out.lost && l.lives === m.LIVES - 1 && !l.walkers.length && l.phase === 'play';
    // A weight thrown at the tower takes a life too, unless it is shot.
    const d = m.newGame(); m.begin(d); d.shipsLeft = 1; d.nextShip = 99; d.darts = [{ x: 20, dir: 1, thrown: false, at: 90 }];
    const dout = { hits: 0, lost: false, cleared: false, over: false };
    let threw = false;
    for (let i = 0; i < 900 && !dout.lost; i++) { m.step(d, never, dout); threw ||= d.weights.length === 1; }
    const weightOk = threw && dout.lost && d.lives === m.LIVES - 1;
    // The last life.
    const e = m.newGame(); m.begin(e); e.lives = 1; e.walkers = [{ x: m.TX + 20 }]; e.trigger = true;
    const eout = { hits: 0, lost: false, cleared: false, over: false };
    for (let i = 0; i < 300 && e.phase !== 'over'; i++) m.step(e, never, eout);
    const ends = e.phase === 'over' && eout.over && e.lives === 0 && !m.fire(e) && !e.trigger;
    const stays = (() => { const sc = e.score; m.step(e, never); return e.score === sc; })();
    // Stored games.
    const good = m.gameFrom({ wave: 4, score: 320, lives: 5, charge: 7 });
    const from = !!good && good.wave === 4 && good.score === 320 && good.lives === 5 && good.charge === 7 && good.phase === 'ready' && good.dartsLeft === 2 && good.shipsLeft === 13;
    const bad = [undefined, {}, { wave: 0, score: 1, lives: 3, charge: 0 }, { wave: 2, score: -1, lives: 3, charge: 0 }, { wave: 2, score: 1, lives: 7, charge: 0 }, { wave: 2, score: 1, lives: 0, charge: 0 }, { wave: 2, score: 1.5, lives: 3, charge: 0 }, { wave: 2, score: 1, lives: 3, charge: 11 }, { wave: '2', score: 1, lives: 3, charge: 0 }].every((x) => m.gameFrom(x) === undefined);
    const json = JSON.stringify(m.newGame()) === JSON.stringify(JSON.parse(JSON.stringify(m.newGame())));
    return { start, waits, noShot, right, nan, low, up, diag, first, second, shipHit, cutOk, noWalker, pulseOk, lifeLost, weightOk, ends, stays, from, bad, json,
      botA: play(7, true, 5), botB: play(7, true, 5), botC: play(8, true, 5), idle: play(3, false, 99), waves: [1, 2, 3, 9, 40].map((n) => m.waveOf(n)) };
  });
  check('rules: a new game waits at wave 1 with four lives and an empty sky', rules.start.phase === 'ready' && rules.start.lives === 4 && rules.start.wave === 1 && rules.start.score === 0 && rules.start.empty);
  check('rules: nothing moves and nothing fires before the wave is started', rules.waits && rules.noShot);
  check('rules: the barrel stops at its limits, ignores nonsense, and points where it is told', rules.right && rules.nan && rules.low && rules.up && rules.diag);
  check('rules: one shot, then a short wait before the next', rules.first && !rules.second);
  check('rules: a hit airship is gone, gives 10 points and charges the Pulse', rules.shipHit);
  check('rules: a canopy shot off gives 5 points, the pod falls and never walks; the empty sky ends the wave with a life back', rules.cutOk && rules.noWalker);
  check('rules: a landed drifter walks to the tower; the Pulse clears the ground only when it is full', rules.pulseOk);
  check('rules: a walker that arrives takes one life', rules.lifeLost);
  check('rules: a dart throws a weight at the tower, which takes one life', rules.weightOk);
  check('rules: no life left ends the game, and it stays ended', rules.ends && rules.stays);
  check(`rules: a careful player gets through four waves (wave ${rules.botA.wave}, score ${rules.botA.score}, lives ${rules.botA.lives})`, rules.botA.wave >= 5 && rules.botA.score > 400 && rules.botA.inside && rules.botA.lifeBack && rules.botA.bonusOk);
  check(`rules: never more than ${7} shots in the air; darts first come in wave 3`, rules.botA.maxShots <= 7 && rules.botA.sawDart === 3);
  check('rules: the same numbers of chance give the same game, other numbers another', JSON.stringify(rules.botA) === JSON.stringify(rules.botB) && JSON.stringify(rules.botA) !== JSON.stringify(rules.botC));
  check(`rules: a tower that does nothing falls in the first wave (after ${Math.round(rules.idle.steps / 120)} s)`, rules.idle.phase === 'over' && rules.idle.wave === 1 && rules.idle.lives === 0 && rules.idle.inside);
  check('rules: waves grow and stay inside their limits', rules.waves[0].ships === 7 && rules.waves[0].darts === 0 && rules.waves[2].darts === 1 && rules.waves[4].ships === 24 && rules.waves[4].darts === 6 && rules.waves[4].shipSpeed === 128 && rules.waves[4].shipGap === 1.1);
  check('rules: a stored game is taken up, a broken one is refused; a game is plain data', rules.from && rules.bad && rules.json);

  // In the app, on a computer.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Paratrooper next to the other games', !!(await A.$('.apps button[name=app-skyguard]')) && !!(await A.$('.apps button[name=app-doubles]')) && !!(await A.$('.apps button[name=app-chess]')));
  await A.click('.apps button[name=app-skyguard]'); await A.waitForSelector('.skyguard canvas');
  check('a new game: waiting, wave 1, score 0, four lives', (await state(A)) === 'ready' && (await score(A)) === 0 && (await A.getAttribute('.skyguard', 'data-lives')) === '4' && (await A.getAttribute('.skyguard', 'data-wave')) === '1');
  await A.waitForTimeout(300);
  const f = await field(A);
  check('computer: the whole field is on screen', f.y >= 0 && f.y + f.h <= 760 && f.w >= 250);
  const to = (u) => [f.x + u.x * f.w / 320, f.y + u.y * f.h / 460];
  await A.keyboard.down('ArrowRight'); await A.waitForTimeout(250); await A.keyboard.up('ArrowRight');
  const a1 = (await game(A)).angle;
  await A.keyboard.down('a'); await A.waitForTimeout(450); await A.keyboard.up('a');
  const a2 = await game(A);
  check('keys: the arrows (and A, D) turn the barrel; the wave still waits', a1 > 0.3 && a2.angle < a1 - 0.5 && a2.phase === 'ready');
  await A.keyboard.press('Space'); await is(A, 'play');
  check('Space starts the wave', (await game(A)).fired === 0);
  await A.keyboard.down('Space'); await A.waitForTimeout(500); await A.keyboard.up('Space');
  const k1 = await game(A); await A.waitForTimeout(250); const k2 = await game(A);
  check(`keys: Space held fires shot after shot (${k1.fired}), let go it stops`, k1.fired >= 2 && k1.fired <= 4 && k2.fired === k1.fired);
  await A.mouse.move(...to({ x: 260, y: 302 })); await A.waitForTimeout(60);
  const m1 = await game(A);
  check('mouse: the barrel points at the pointer without a click', Math.abs(m1.angle - Math.PI / 4) < 0.03 && m1.fired === k1.fired);
  // The mouse aims a little ahead of what comes down and keeps firing.
  const hunt = async (p, until, max = 2500) => { let g = await game(p); for (let i = 0; i < max && !until(g); i++) { if (g.phase === 'ready') { await p.mouse.up(); await p.keyboard.press('Space'); await p.mouse.down(); } const t = target(g); if (t) await p.mouse.move(...to(t)); if (g.walkers.length && g.charge >= 10) await p.keyboard.press('x'); await p.waitForTimeout(12); g = await game(p); } return g; };
  await A.mouse.down();
  const played = await hunt(A, (g) => (g.score >= 40 && g.ships.length > 0 && g.drifters.length > 0) || g.score >= 60 || g.phase !== 'play');
  check(`mouse: held down it fires, hits count (score ${played.score}, lives ${played.lives})`, played.score >= 40 && played.phase === 'play' && played.wave === 1 && (await score(A)) >= 40);
  await shot(A, 'skyguard-play');
  await shot(A, 'skyguard-desktop');
  await A.mouse.up();
  await A.click('.skyguard button[name=sg-pause]');
  check('Pause stops the game', (await state(A)) === 'paused');
  const p1 = await game(A); await A.waitForTimeout(300); const p2 = await game(A);
  check('paused: nothing moves', JSON.stringify(p1) === JSON.stringify(p2));
  await A.keyboard.press('p'); await is(A, 'play');
  await A.keyboard.press('Enter');
  check('P goes on, Enter pauses again', (await state(A)) === 'paused');
  await A.click('.skyguard button[name=sg-new]');
  check('New game asks first while a game is running', !!(await A.$('.skyguard button[name=sg-new-yes]')));
  await A.click('.skyguard button[name=sg-new-no]');
  await A.keyboard.press('Space'); await is(A, 'play');
  // The window loses the focus: the game pauses by itself.
  await A.evaluate(() => window.dispatchEvent(new Event('blur')));
  await is(A, 'paused');
  check('the game pauses when the window is left', true);
  await A.click('.skyguard .brkfield canvas'); await is(A, 'play');
  check('a click on the field goes on', true);

  // The first wave done: the second waits, and that is what is kept.
  await A.mouse.down();
  const w2 = await hunt(A, (g) => g.wave === 2 || g.phase === 'over', 6000);
  await A.mouse.up();
  // The page shows the new wave a moment after the rules reach it.
  if (w2.wave === 2) await A.waitForFunction(() => document.querySelector('.skyguard').dataset.wave === '2' && !!document.querySelector('[data-sgnote]'));
  check(`the sky is empty: wave 2 waits, with a bonus (score ${w2.score})`, w2.wave === 2 && w2.phase === 'ready' && (await A.getAttribute('.skyguard', 'data-wave')) === '2' && (await A.textContent('[data-sgnote]')).startsWith('Wave 1 done, +'));
  await A.waitForTimeout(200);
  const kw = await kept(A);
  check('the game is kept on the device as it stood when the wave began', kw?.game?.wave === 2 && kw.game.score === w2.score && kw.game.lives === w2.lives && kw.best === (await best(A)));
  await A.keyboard.press('Space'); await is(A, 'play');
  await A.mouse.down(); await hunt(A, (g) => g.score >= w2.score + 20 || g.phase === 'over'); await A.mouse.up();
  await reopen(A);
  const back = await game(A);
  check('closed in the middle of a wave and opened again: the wave starts over with the score it began with', back.wave === 2 && back.score === w2.score && back.lives === w2.lives && back.phase === 'ready' && !back.ships.length && (await best(A)) >= w2.score + 20);

  // The Pulse button.
  await A.keyboard.press('Space'); await is(A, 'play');
  check('the Pulse button waits for its charge', await A.isDisabled('.skyguard button[name=sg-pulse]'));
  await A.evaluate(() => { const g = window.__skyguard.current; g.charge = 10; g.walkers.push({ x: 20 }, { x: 300 }); });
  await A.waitForFunction(() => !document.querySelector('.skyguard button[name=sg-pulse]').disabled);
  await A.click('.skyguard button[name=sg-pulse]');
  const pg = await game(A);
  check('Pulse clears the ground and starts charging again', pg.walkers.length === 0 && pg.charge < 10 && (await state(A)) === 'play');

  // The end: the last life is lost.
  await A.evaluate(() => { const g = window.__skyguard.current; g.lives = 1; g.walkers.push({ x: 140 }); });
  await is(A, 'over');
  check('the last life lost: Game over', !!(await A.$('.skyguard .brkover')) && (await A.textContent('.skyguard .brkover')).includes('Game over'));
  await A.waitForTimeout(200);
  const ko = await kept(A);
  check('a finished game is not kept, the best score is', !ko.game && ko.best >= w2.score + 20);
  await shot(A, 'skyguard-over');
  await A.click('.skyguard button[name=sg-again]');
  check('New game after the end', (await state(A)) === 'ready' && (await score(A)) === 0 && (await best(A)) === ko.best && !(await A.$('.skyguard .brkover')));
  await A.keyboard.press('Escape'); await A.waitForSelector('.skyguard', { state: 'detached' }); await A.waitForTimeout(200);
  check('Escape closes the game', true);

  // Stored data: a good game is taken up, one that was tampered with is replaced.
  await keep(A, { best: 5000, game: { wave: 3, score: 410, lives: 2, charge: 4 } });
  await A.click('.apps button[name=app-skyguard]'); await A.waitForSelector('.skyguard canvas');
  check('a stored game is taken up', (await score(A)) === 410 && (await best(A)) === 5000 && (await A.getAttribute('.skyguard', 'data-lives')) === '2' && (await A.getAttribute('.skyguard', 'data-wave')) === '3');
  await close(A);
  await keep(A, { best: 'many', game: { wave: 3, score: 'x', lives: 99, charge: 4 } });
  await A.click('.apps button[name=app-skyguard]'); await A.waitForSelector('.skyguard canvas');
  check('a broken stored game is replaced by a new one', (await state(A)) === 'ready' && (await score(A)) === 0 && (await best(A)) === 0 && (await A.getAttribute('.skyguard', 'data-wave')) === '1');
  await close(A);

  // Every skin, Night Mode on and off: the field takes the skin's colours, and everything in the sky shows on it.
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    await A.keyboard.press('Space'); await is(A, 'play'); await A.keyboard.press('p'); await is(A, 'paused');
    await scene(A); await A.waitForTimeout(250);
    const d = await drawn(A), name = `${skin} ${light ? 'light' : 'dark'}`;
    check(`${name}: the field follows the skin's background`, near(d.bg, d.want));
    check(`${name}: planes ${d.ships.toFixed(1)}, canopies ${d.canopy.toFixed(1)}, people ${d.pod.toFixed(1)}, walker ${d.walker.toFixed(1)}, dart ${d.dart.toFixed(1)}, weight ${d.weight.toFixed(1)}, tower ${d.tower.toFixed(1)}, barrel ${d.barrel.toFixed(1)} all show on the sky`, Math.min(d.ships, d.canopy, d.weight, d.tower, d.pod, d.walker) >= 2.4 && Math.min(d.dart, d.barrel) >= 4.5 && d.colours === 6);
    await shot(A, `skyguard-${skin}-${light ? 'light' : 'dark'}`);
    await A.evaluate(() => { const g = window.__skyguard.current; g.lives = 0; g.phase = 'over'; });
    await close(A);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: the barrel follows the finger and fires while it is down. Nothing may scroll.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `sp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  await P.evaluate(() => { window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented), { passive: true }); window.__scrolls = 0; document.addEventListener('scroll', () => window.__scrolls++, true); });
  const box = await field(P);
  const fits = await P.evaluate(() => { const m = document.querySelector('.skyguard').getBoundingClientRect(), a = document.querySelector('.skyguard .gameacts').getBoundingClientRect(), bd = document.querySelector('.skyguard .body'); return m.bottom <= innerHeight && a.bottom <= innerHeight && bd.scrollHeight <= bd.clientHeight + 1; });
  check(`phone: the field (${Math.round(box.w)} wide) and the buttons fit the screen without scrolling`, box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 220 && fits);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const at = (u) => [box.x + u.x * box.w / 320, box.y + u.y * box.h / 460];
  await touch('touchStart', ...at({ x: 60, y: 302 }));
  await P.waitForTimeout(60);
  const t0 = await game(P);
  check('phone: a finger turns the barrel; the wave still waits', Math.abs(t0.angle + Math.PI / 4) < 0.03 && t0.phase === 'ready' && t0.fired === 0);
  await touch('touchEnd'); await is(P, 'play');
  check('phone: lifting the finger starts the wave', true);
  await touch('touchStart', ...at({ x: 160, y: 200 }));
  for (let k = 1; k <= 12; k++) { await touch('touchMove', ...at({ x: 160 + 10 * k, y: 200 + (k % 2) * 30 })); await P.waitForTimeout(25); }
  const t1 = await game(P);
  check(`phone: the finger down fires (${t1.fired} shots) and the barrel follows it`, t1.fired >= 2 && t1.angle > 0.3);
  let tg = t1;
  for (let i = 0; i < 2500 && (tg.score < 30 || !tg.ships.length || !tg.drifters.length) && tg.score < 50 && tg.phase === 'play'; i++) { const t = target(tg); if (t) await touch('touchMove', ...at(t)); await P.waitForTimeout(12); tg = await game(P); }
  check(`phone: played by touch, hits count (score ${tg.score})`, tg.score >= 30 && tg.phase === 'play' && (await score(P)) >= 30);
  await shot(P, 'skyguard-phone');
  await touch('touchEnd');
  const f1 = (await game(P)).fired; await P.waitForTimeout(300);
  check('phone: the finger lifted, the firing stops', (await game(P)).fired === f1);
  await P.evaluate(() => window.dispatchEvent(new Event('blur')));
  const quiet = await P.evaluate(() => ({ moves: window.__moves.length, all: window.__moves.every(Boolean), scrolls: window.__scrolls, top: document.scrollingElement.scrollTop, body: document.querySelector('.skyguard .body').scrollTop }));
  check('phone: a finger on the field scrolls nothing and is not passed on to the browser', quiet.moves > 20 && quiet.all && quiet.scrolls === 0 && quiet.top === 0 && quiet.body === 0);
  // The buttons still work by touch.
  await is(P, 'paused');
  await P.tap('.skyguard button[name=sg-pause]');
  check('phone: buttons answer to a tap', (await state(P)) === 'play');

  // No connection: the game goes on.
  await ctx.setOffline(true);
  const off0 = (await game(P)).score;
  await touch('touchStart', ...at({ x: 160, y: 200 }));
  tg = await game(P);
  for (let i = 0; i < 2500 && tg.score < off0 + 20 && tg.wave === 1 && tg.phase === 'play'; i++) { const t = target(tg); if (t) await touch('touchMove', ...at(t)); await P.waitForTimeout(12); tg = await game(P); }
  await touch('touchEnd');
  check('with no connection the game plays as before', tg.score >= off0 + 20);
  await ctx.setOffline(false);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/skyguard-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
