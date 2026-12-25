// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Cellars, the small first-person game for one player. The rules and the levels (each one can be
// finished), keys and the mouse on a computer, the stick and the spark button on a phone (two thumbs at once,
// and the page must not scroll), pause, what is kept on the device, and the picture in the skin's colours.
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
const state = (p) => p.getAttribute('.cellars', 'data-cellars');
const inState = (p, st) => p.waitForFunction((x) => document.querySelector('.cellars')?.dataset.cellars === x, st);
const score = (p) => p.evaluate(() => Number(document.querySelector('.cellars [data-score]').textContent));
const best = (p) => p.evaluate(() => Number(document.querySelector('.cellars [data-best]').textContent));
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('cellars', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('cellars'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__cellars.current; return { phase: g.phase, lives: g.lives, score: g.score, level: g.level, x: g.x, y: g.y, a: g.a, health: g.health, key: g.key, won: g.won, cool: g.cool, left: g.left, move: g.move, turn: g.turn, fire: g.fire }; });
// Puts the player into a level at a place, looking one way, with nothing alive in it.
const stand = (p, level, x, y, a) => p.evaluate(async ([level, x, y, a]) => {
  const m = await import('/src/lib/games/cellars.ts'), g = window.__cellars.current;
  if (g.level !== level) m.startLevel(g, level);
  g.x = x; g.y = y; g.a = a; g.monsters = []; g.left = 0; g.spits = [];
}, [level, x, y, a]);
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]'); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]'); }
  await p.click('.apps button[name=app-cellars]'); await p.waitForSelector('.cellars canvas');
};
// Closing saves the game; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.cellars button[aria-label="Close"]'); await p.waitForSelector('.cellars', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-cellars]'); await p.waitForSelector('.cellars canvas'); };
try {
  const A = await mk(`cl${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, run in the page. Nothing in them is left to chance.
  const rules = await A.evaluate(async () => {
    const m = await import('/src/lib/games/cellars.ts');
    const near = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    const steps = (g, n, input) => { const what = m.nothing(), all = m.nothing(); for (let i = 0; i < n; i++) { if (input) m.setInput(g, ...input); Object.assign(what, m.nothing()); m.step(g, what); for (const k of Object.keys(all)) all[k] = typeof all[k] === 'number' ? all[k] + what[k] : all[k] || what[k]; if (what.lost || what.cleared) break; } return all; };
    // An empty room of one's own: a level with nobody in it.
    const quiet = (level = 1) => { const g = m.newGame(); m.startLevel(g, level); g.monsters = []; g.left = 0; m.begin(g); return g; };
    const monster = (g, kind, x, y) => { const o = { kind, x, y, hp: m.KINDS[kind].hp, awake: false, wait: 0.35, hurt: 0, dying: 0, dead: false }; g.monsters.push(o); g.left++; return o; };
    // The cells that can be walked to from a place; a shut door stops unless `open`.
    const reach = (c, from, open) => { const seen = new Set([from]), q = [from]; for (let n = 0; n < q.length; n++) for (const j of [q[n] - c.w, q[n] + 1, q[n] + c.w, q[n] - 1]) if (!seen.has(j) && (c.cells[j] === m.EMPTY || (open && c.cells[j] === m.DOOR))) { seen.add(j); q.push(j); } return seen; };
    const at = (c, p) => Math.floor(p.y) * c.w + Math.floor(p.x);
    // A test player: it turns to the nearest slime it sees and sends sparks, otherwise walks the shortest way to the key, then to the way down.
    const pilot = (g) => {
      let foe, fd = 1e9;
      for (const o of g.monsters) { if (o.dead || o.dying > 0) continue; const d = Math.hypot(o.x - g.x, o.y - g.y); if (d < 9 && d < fd && m.sees(g, g.x, g.y, o.x, o.y)) { foe = o; fd = d; } }
      if (foe) { const diff = near(Math.atan2(foe.y - g.y, foe.x - g.x) - g.a); m.turnBy(g, Math.max(-0.12, Math.min(0.12, diff))); m.setInput(g, fd < 2.2 ? -1 : 0, g.spits.length ? (Math.floor(g.time * 1.2) % 2 ? 1 : -1) : 0, 0, Math.abs(diff) < 0.2); return; }
      const key = g.items.find((i) => i.kind === 'key' && !i.taken), goal = g.cells.includes(m.DOOR) && !g.key && key ? key : g.exit;
      const w = g.w, f = new Int16Array(g.cells.length).fill(-1), from = at(g, goal), q = [from]; f[from] = 0;
      for (let n = 0; n < q.length; n++) { const i = q[n]; for (const j of [i - w, i + 1, i + w, i - 1]) if (f[j] < 0 && (g.cells[j] === m.EMPTY || (g.cells[j] === m.DOOR && g.key))) { f[j] = f[i] + 1; q.push(j); } }
      const i = at(g, g); let to = i, least = f[i] < 0 ? 1e9 : f[i];
      for (const j of [i - w, i + 1, i + w, i - 1]) if (f[j] >= 0 && f[j] < least) { least = f[j]; to = j; }
      const tx = to === i ? goal.x : (to % w) + 0.5, ty = to === i ? goal.y : Math.floor(to / w) + 0.5, diff = near(Math.atan2(ty - g.y, tx - g.x) - g.a);
      m.turnBy(g, Math.max(-0.12, Math.min(0.12, diff))); m.setInput(g, Math.abs(diff) < 0.5 ? 1 : 0, 0, 0, false);
    };
    const out = {};
    // The levels: a wall all round, one start, one way down behind the one door, the key in front of it,
    // everything in the level can be reached, and the test player gets through.
    out.levels = m.LEVELS.map((l, n) => {
      const c = m.levelCells(n + 1), text = l.rows.join('\n'), count = (ch) => text.split(ch).length - 1;
      const edge = l.rows.every((r, y) => r.length === c.w && /[#B]/.test(r[0]) && /[#B]/.test(r[c.w - 1]) && (y > 0 && y < c.h - 1 || /^[#B]+$/.test(r)));
      const shut = reach(c, at(c, c.start), false), open = reach(c, at(c, c.start), true), key = c.items.find((i) => i.kind === 'key');
      const g = m.newGame(); m.startLevel(g, n + 1); m.begin(g);
      let all = m.nothing(), lost = false, low = m.HEALTH;
      for (let i = 0; i < 60 * 300 && !all.cleared && !all.over; i++) { all = m.nothing(); pilot(g); m.step(g, all); low = Math.min(low, g.health); if (all.lost) { lost = true; m.begin(g); } }
      return {
        edge, one: count('S') === 1 && count('G') === 1 && count('k') === 1 && count('D') === 1,
        key: !!key && shut.has(at(c, key)), locked: !shut.has(at(c, c.exit)) && open.has(at(c, c.exit)),
        all: [...c.items, ...c.monsters].every((i) => open.has(at(c, i))), awayFromStart: c.monsters.every((o) => Math.hypot(o.x - c.start.x, o.y - c.start.y) > 3),
        monsters: c.monsters.length, kinds: new Set(c.monsters.map((o) => o.kind)).size, hearts: c.items.filter((i) => i.kind === 'heart').length,
        finished: all.cleared && !lost, low,
      };
    });
    // Standing, walking, turning.
    { const g = m.newGame(), x0 = g.x, y0 = g.y; steps(g, 60, [1, 0, 0, false]); out.waits = g.x === x0 && g.y === y0 && g.phase === 'ready'; }
    { const g = quiet(); g.x = 2.5; g.y = 2.5; g.a = 0; steps(g, 30, [1, 0, 0, false]); out.walks = Math.abs(g.x - 4.1) < 0.02 && g.y === 2.5;
      g.x = 2.5; g.y = 2.5; steps(g, 30, [0, 1, 0, false]); out.sideways = Math.abs(g.y - 4.1) < 0.02 && Math.abs(g.x - 2.5) < 1e-9;
      g.x = 2.5; g.y = 2.5; steps(g, 30, [1, 1, 0, false]); out.noFaster = Math.abs(Math.hypot(g.x - 2.5, g.y - 2.5) - 1.6) < 0.02;
      g.x = 2.5; g.y = 2.5; steps(g, 300, [-1, 0, 0, false]); out.wall = Math.abs(g.x - (1 + m.R)) < 0.06 && g.y === 2.5;
      g.a = Math.PI / 4; g.x = 2.5; g.y = 1.5; const y1 = g.y; steps(g, 60, [-1, 0, 0, false]); out.slides = g.y < y1 || Math.abs(g.y - (1 + m.R)) < 0.06;
      g.a = 0; steps(g, 60, [0, 0, 1, false]); out.turns = Math.abs(g.a - 2.5) < 0.01; steps(g, 60, [0, 0, -1, false]); out.turnsBack = Math.abs(g.a) < 0.01;
      m.turnBy(g, 0.5); steps(g, 1, [0, 0, 0, false]); out.drag = Math.abs(g.a - 0.5) < 1e-9; m.turnBy(g, NaN); steps(g, 1); out.dragSane = Math.abs(g.a - 0.5) < 1e-9; }
    // The spark: a slime takes two, with a pause between them; it is worth 50.
    { const g = quiet(); g.x = 2.5; g.y = 2.5; g.a = 0; const o = monster(g, m.SLIME, 4.5, 2.5); o.awake = false;
      const one = steps(g, 1, [0, 0, 0, true]); const hp1 = o.hp; const soon = steps(g, 5, [0, 0, 0, true]); const hp2 = o.hp;
      const two = steps(g, 20, [0, 0, 0, true]);
      out.spark = one.shot && one.struck && hp1 === 1 && !soon.shot && hp2 === 1 && two.popped === 1 && g.score === m.POINTS.pop[m.SLIME] && g.left === 0 && o.dying > 0 && o.awake;
      steps(g, 40, [0, 0, 0, false]); out.gone = o.dead; }
    // A spark close beside a slime still counts; one well beside it does not; a wall hides a slime; the nearest is hit first.
    { const g = quiet(); g.x = 2.5; g.y = 2.5; const o = monster(g, m.SLIME, 4.5, 2.5); o.hp = 9;
      g.a = Math.atan2(m.KINDS[m.SLIME].r, 2) + 0.04; g.cool = 0; const close = steps(g, 1, [0, 0, 0, true]);
      g.a = Math.atan2(m.KINDS[m.SLIME].r, 2) + 0.12; g.cool = 0; const wide = steps(g, 1, [0, 0, 0, true]);
      const far = monster(g, m.SLIME, 4.4, 2.5); far.x = 3.6; g.a = 0; g.cool = 0; steps(g, 1, [0, 0, 0, true]);
      out.aim = close.struck && !wide.struck && wide.shot && far.hp === m.KINDS[m.SLIME].hp - 1 && o.hp === 8;
      const w = quiet(); w.x = 4.5; w.y = 1.5; w.a = 0; const hid = monster(w, m.SLIME, 6.5, 1.5); const through = steps(w, 1, [0, 0, 0, true]);
      out.wallHides = through.shot && !through.struck && hid.hp === m.KINDS[m.SLIME].hp && !m.sees(w, 4.5, 1.5, 6.5, 1.5) && m.sees(w, 1.5, 1.5, 4.5, 1.5); }
    // A slime sleeps until it sees you, then comes and touches; a touch costs health.
    { const g = quiet(); g.x = 1.5; g.y = 1.5; g.a = 0; const hid = monster(g, m.SLIME, 6.5, 1.5); steps(g, 120); const slept = !hid.awake && hid.x === 6.5;
      g.monsters = []; const o = monster(g, m.SLIME, 4.5, 3.5); steps(g, 30); const woke = o.awake; const d0 = Math.hypot(o.x - g.x, o.y - g.y);
      steps(g, 60); const d1 = Math.hypot(o.x - g.x, o.y - g.y); const hurt = steps(g, 240);
      out.slime = slept && woke && d1 < d0 - 1 && hurt.hurt && g.health < m.HEALTH && (m.HEALTH - g.health) % m.KINDS[m.SLIME].cost === 0 && Math.hypot(o.x - g.x, o.y - g.y) > 0.5; }
    // Out of sight a slime finds the way round the corner.
    { const g = quiet(); g.x = 1.5; g.y = 1.5; const o = monster(g, m.SLIME, 6.5, 1.5); o.awake = true; steps(g, 60 * 12); out.finds = Math.hypot(o.x - g.x, o.y - g.y) < 1.2; }
    // A spitter keeps its distance and spits; the spit flies slowly, costs health when it lands, and can be stepped away from.
    { const g = quiet(2); g.x = 8.5; g.y = 1.5; g.a = 0; const o = monster(g, m.SPITTER, 14.5, 1.5); o.awake = true;
      steps(g, 30); const spat = g.spits.length === 1 && o.x < 14.5; const hurt = steps(g, 150);
      out.spitter = spat && hurt.hurt && g.health === m.HEALTH - m.KINDS[m.SPITTER].cost && Math.hypot(o.x - g.x, o.y - g.y) > 4;
      const d = quiet(2); d.x = 8.5; d.y = 1.5; const p = monster(d, m.SPITTER, 14.5, 1.5); p.awake = true; steps(d, 30); d.monsters = []; d.y = 4.5; const miss = steps(d, 200); out.dodge = !miss.hurt && d.spits.length === 0 && d.health === m.HEALTH; }
    // A brute takes six sparks and costs more.
    { const g = quiet(2); g.x = 8.5; g.y = 1.5; g.a = 0; const o = monster(g, m.BRUTE, 15.5, 1.5); o.awake = false; let shots = 0; for (let i = 0; i < 400 && o.dying === 0; i++) { const w = steps(g, 1, [-0.0, 0, 0, true]); if (w.shot) shots++; if (g.health < m.HEALTH) break; } out.brute = shots === 6 && g.score === m.POINTS.pop[m.BRUTE] && m.KINDS[m.BRUTE].cost > m.KINDS[m.SLIME].cost; }
    // What lies on the floor: a gem, a heart (only when it helps), the key.
    { const g = quiet(); const gem = g.items.find((i) => i.kind === 'gem'), heart = g.items.find((i) => i.kind === 'heart'), key = g.items.find((i) => i.kind === 'key');
      g.x = gem.x; g.y = gem.y; const a = steps(g, 1); out.gem = a.gems === 1 && gem.taken && g.score === m.POINTS.gem;
      g.x = heart.x; g.y = heart.y; const full = steps(g, 1); g.health = 50; const some = steps(g, 1); out.heart = !full.heart && some.heart && heart.taken && g.health === 50 + m.HEART;
      const h2 = quiet(); const hh = h2.items.find((i) => i.kind === 'heart'); h2.health = 90; h2.x = hh.x; h2.y = hh.y; steps(h2, 1); out.heartMax = h2.health === m.HEALTH;
      // The door: shut without the key, open with it; the way down is behind it.
      const door = g.cells.indexOf(m.DOOR), dx = (door % g.w) + 0.5, dy = Math.floor(door / g.w);
      g.x = dx; g.y = dy - 0.5; g.a = Math.PI / 2; const shut = steps(g, 40, [1, 0, 0, false]); const stopped = g.y < dy && g.cells[door] === m.DOOR;
      g.x = key.x; g.y = key.y; const got = steps(g, 1, [0, 0, 0, false]);
      g.x = dx; g.y = dy - 0.5; const opened = steps(g, 60, [1, 0, 0, false]);
      out.door = shut.locked && !shut.door && stopped && got.key && g.key && opened.door && g.cells[door] === m.EMPTY && g.y > dy + 1; }
    // The way down: the next level with full health, points for the level and for every second saved.
    { const g = quiet(); g.health = 40; g.time = 12.4; g.x = g.exit.x; g.y = g.exit.y; const what = steps(g, 1);
      out.exit = what.cleared && what.bonus === m.POINTS.level + (m.LEVELS[0].par - 12) * m.POINTS.second && g.score === what.bonus && g.level === 2 && g.phase === 'ready' && g.health === m.HEALTH && !g.key && g.startScore === g.score;
      const slow = quiet(); slow.time = 5000; slow.x = slow.exit.x; slow.y = slow.exit.y; out.slowExit = steps(slow, 1).bonus === m.POINTS.level;
      const last = quiet(m.LEVELS.length); last.lives = 2; last.time = 5000; last.x = last.exit.x; last.y = last.exit.y; const end = steps(last, 1);
      out.won = end.over && last.won && last.phase === 'over' && last.score === m.POINTS.level + 2 * m.POINTS.life; }
    // Health gone: a life is lost and the level starts again with the score it began with. The last life ends the game.
    { const g = m.newGame(); g.score = 300; m.startLevel(g, 2); m.begin(g); g.score += 75; g.key = true; g.health = 5; g.x = 5.5; g.y = 3.5; const o = g.monsters.find((x) => x.kind === m.SLIME); o.x = 5.0; o.y = 3.5; o.awake = true; o.wait = 0;
      const what = steps(g, 5); out.life = what.lost && !what.over && g.lives === m.LIVES - 1 && g.phase === 'ready' && g.health === m.HEALTH && g.score === 300 && !g.key && g.x === 1.5 && g.monsters.every((x) => !x.awake);
      m.begin(g); g.lives = 1; g.health = 5; const o2 = g.monsters.find((x) => x.kind === m.SLIME); o2.x = g.x + 0.5; o2.y = g.y; o2.awake = true; o2.wait = 0; const end = steps(g, 5);
      out.over = end.over && g.phase === 'over' && g.lives === 0 && !g.won && g.health === 0; }
    // What is kept: the level, the score the level began with, the lives. Nonsense is not taken.
    { const g = m.newGame(); g.score = 340; g.lives = 2; m.startLevel(g, 3); g.score += 30; const k = m.kept(g), back = m.gameFrom(JSON.parse(JSON.stringify(k)));
      out.keeps = k.level === 3 && k.score === 340 && k.lives === 2 && back.level === 3 && back.score === 340 && back.lives === 2 && back.phase === 'ready' && back.health === m.HEALTH;
      out.nonsense = [undefined, {}, { level: 0, score: 0, lives: 3 }, { level: m.LEVELS.length + 1, score: 0, lives: 3 }, { level: 1, score: -1, lives: 3 }, { level: 1, score: 1.5, lives: 3 }, { level: 1, score: 0, lives: 0 }, { level: 1, score: 0, lives: m.MAX_LIVES + 1 }, { level: '2', score: 0, lives: 3 }, { level: 1, score: 2_000_000, lives: 3 }].every((x) => m.gameFrom(x) === undefined); }
    // The same keys give the same game.
    { const play = () => { const g = m.newGame(); m.begin(g); for (let i = 0; i < 1500; i++) { m.setInput(g, i % 90 < 60 ? 1 : 0, 0, i % 200 < 30 ? 1 : 0, i % 7 === 0); m.step(g, m.nothing()); } return [g.x, g.y, g.a, g.health, g.score, g.monsters.map((o) => [o.x, o.y, o.hp])]; };
      out.same = JSON.stringify(play()) === JSON.stringify(play()); }
    return out;
  });
  rules.levels.forEach((l, i) => check(`level ${i + 1}: walls all round, one start, one key, one door, one way down; the key is in front of the door, the way down behind it; all can be reached (${l.monsters} slimes)`, l.edge && l.one && l.key && l.locked && l.all && l.awayFromStart));
  rules.levels.forEach((l, i) => check(`level ${i + 1} can be finished: a test player gets through without losing a life (lowest health ${l.low})`, l.finished));
  check('the levels get harder: more slimes each time, one kind at first, all three later, a heart in each', rules.levels.every((l, i, a) => l.hearts >= 1 && (i === 0 || l.monsters > a[i - 1].monsters)) && rules.levels[0].kinds === 1 && rules.levels[2].kinds === 3 && rules.levels[3].kinds === 3);
  check('a level waits until the player does something', rules.waits);
  check('walking is 3.2 cells a second, sideways too, and not faster on the slant', rules.walks && rules.sideways && rules.noFaster);
  check('a wall stops you, and you slide along it', rules.wall && rules.slides);
  check('the keys turn 2.5 a second, both ways; a drag turns at once, and nonsense does not', rules.turns && rules.turnsBack && rules.drag && rules.dragSane);
  check('a slime takes two sparks with a pause between them, is worth 50 and is gone after it pops', rules.spark && rules.gone);
  check('a spark close beside a slime counts, one well beside it does not; the nearest is hit; a wall hides', rules.aim && rules.wallHides);
  check('a slime sleeps until it sees you, then comes and touches, which costs health', rules.slime);
  check('out of sight it finds the way round the corner', rules.finds);
  check('a spitter keeps away and spits; the spit costs 10, and stepping aside avoids it', rules.spitter && rules.dodge);
  check('a brute takes six sparks, is worth 200 and costs more', rules.brute);
  check('a gem is 25 points; a heart gives 30 back, up to 100, and stays when you need none', rules.gem && rules.heart && rules.heartMax);
  check('the door is shut without the key and opens with it', rules.door);
  check('the way down: the next level with full health, 200 points and 5 for every second saved', rules.exit && rules.slowExit);
  check('the last way down ends the game as won, with points for the lives left', rules.won);
  check('health gone: a life less, the level as it began, the score it began with; the last life ends the game', rules.life && rules.over);
  check('a game put away keeps its level, the score it entered the level with, and the lives; nonsense is not taken', rules.keeps && rules.nonsense);
  check('the same keys at the same moments give the same game', rules.same);

  // On a computer: the row in Apps, the first picture, keys and the mouse.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]');
  check('Apps lists Dungeon', (await A.textContent('.apps button[name=app-cellars]')).includes('Dungeon'));
  await A.click('.apps button[name=app-cellars]'); await A.waitForSelector('.cellars canvas');
  check('a new game waits at level 1 with three lives and full health', (await state(A)) === 'ready' && (await A.getAttribute('.cellars', 'data-level')) === '1' && (await A.getAttribute('.cellars', 'data-lives')) === '3' && (await A.textContent('.cellars [data-health]')) === '100' && (await A.textContent('.cellars .mzhint')).includes('Under the stairs'));
  await A.waitForTimeout(300); await shot(A, 'cellars-desktop');
  await stand(A, 1, 2.5, 2.5, 0);
  await A.keyboard.down('w'); await inState(A, 'play');
  await A.waitForFunction(() => window.__cellars.current.x > 3.3); await A.keyboard.up('w');
  await A.keyboard.down('ArrowDown'); await A.waitForFunction(() => window.__cellars.current.x < 3); await A.keyboard.up('ArrowDown');
  await A.keyboard.down('d'); await A.waitForFunction(() => window.__cellars.current.y > 3.2); await A.keyboard.up('d');
  await A.keyboard.down('a'); await A.waitForFunction(() => window.__cellars.current.y < 2.9); await A.keyboard.up('a');
  check('W and the down arrow walk, A and D step sideways', true);
  await A.keyboard.down('ArrowRight'); await A.waitForFunction(() => window.__cellars.current.a > 0.5); await A.keyboard.up('ArrowRight');
  await A.keyboard.down('ArrowLeft'); await A.waitForFunction(() => window.__cellars.current.a < 0.2); await A.keyboard.up('ArrowLeft');
  check('the left and right arrows turn', true);
  const still = await game(A); await A.waitForTimeout(150); const still2 = await game(A);
  check('letting go stops everything', still.x === still2.x && still.y === still2.y && still.a === still2.a && still2.move === 0 && still2.turn === 0);
  await A.keyboard.down(' '); await A.waitForFunction(() => window.__cellars.current.cool > 0); await A.keyboard.up(' ');
  check('Space sends a spark', true);
  // The mouse on the picture: dragging turns, and the button sends sparks while it is down.
  const cvA = await A.evaluate(() => { const r = document.querySelector('.clfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  check('on a computer the picture is wide', cvA.w >= 560 && Math.abs(cvA.w / cvA.h - 1.6) < 0.02);
  await A.waitForFunction(() => window.__cellars.current.cool === 0);
  const a0 = (await game(A)).a;
  await A.mouse.move(cvA.x + 200, cvA.y + 150); await A.mouse.down();
  await A.waitForFunction(() => window.__cellars.current.cool > 0);
  await A.mouse.move(cvA.x + 320, cvA.y + 150, { steps: 4 });
  await A.waitForFunction((a) => window.__cellars.current.a > a + 0.3, a0);
  await A.mouse.up();
  await A.waitForFunction(() => !window.__cellars.current.fire);
  check('the mouse turns by dragging and sends sparks while its button is down', true);
  // The right button does the same, and the browser's menu stays closed, also when it is let go beside the picture.
  await A.evaluate(() => { window.__menus = []; window.addEventListener('contextmenu', (e) => window.__menus.push(e.defaultPrevented)); });
  await A.waitForFunction(() => window.__cellars.current.cool === 0);
  const a1 = (await game(A)).a;
  await A.mouse.move(cvA.x + 200, cvA.y + 150); await A.mouse.down({ button: 'right' });
  await A.waitForFunction(() => window.__cellars.current.cool > 0);
  await A.mouse.move(cvA.x + 320, cvA.y + 150, { steps: 4 });
  await A.waitForFunction((a) => window.__cellars.current.a > a + 0.3, a1);
  await A.mouse.move(5, 5); await A.mouse.up({ button: 'right' });
  await A.waitForFunction(() => !window.__cellars.current.fire);
  check('the right button turns and sends sparks too, and no menu opens', await A.evaluate(() => window.__menus.every(Boolean)));
  // Both at once: letting go of one keeps the sparks coming, letting go of the other ends them.
  await A.mouse.move(cvA.x + 200, cvA.y + 150); await A.mouse.down(); await A.mouse.down({ button: 'right' });
  await A.mouse.up(); await A.waitForTimeout(100);
  const one = (await game(A)).fire;
  await A.mouse.up({ button: 'right' }); await A.waitForFunction(() => !window.__cellars.current.fire);
  check('both buttons down: sparks go on until the last one is let go', one);
  // A slime in front: sparks pop it, the score follows.
  await A.evaluate(async () => { const m = await import('/src/lib/games/cellars.ts'), g = window.__cellars.current; g.x = 2.5; g.y = 2.5; g.a = 0; g.monsters = [{ kind: m.SLIME, x: 4.2, y: 2.5, hp: 2, awake: false, wait: 5, hurt: 0, dying: 0, dead: false }]; g.left = 1; });
  await A.waitForTimeout(120); await shot(A, 'cellars-play');
  await A.keyboard.down(' '); await A.waitForFunction(() => window.__cellars.current.left === 0); await A.keyboard.up(' ');
  await A.waitForFunction(() => document.querySelector('.cellars [data-score]').textContent === '50');
  check('popping a slime brings 50 points on screen, and the best score follows', (await best(A)) === 50);
  // Pause: the P key, the button, and leaving the window.
  await A.keyboard.press('p'); await inState(A, 'paused');
  await A.keyboard.down('w'); await A.keyboard.up('w'); await inState(A, 'play');
  check('P pauses, a key goes on', true);
  await A.click('.cellars button[name=cl-pause]'); await inState(A, 'paused');
  const p0 = await game(A); await A.waitForTimeout(250); const p1 = await game(A);
  check('paused: nothing moves', p0.x === p1.x && p0.a === p1.a && (await A.textContent('.cellars .mzhint')).includes('Paused'));
  await A.click('.cellars button[name=cl-pause]'); await inState(A, 'play');
  await A.waitForFunction(() => window.__cellars.current.cool === 0);
  await A.keyboard.down('w'); await A.evaluate(() => window.dispatchEvent(new Event('blur'))); await inState(A, 'paused'); await A.keyboard.up('w');
  check('leaving the window pauses and lets every key go', (await game(A)).move === 0);
  await A.mouse.click(cvA.x + 200, cvA.y + 150); await inState(A, 'play');
  check('a click on the picture goes on after a pause, without a spark', (await game(A)).cool === 0);
  await A.keyboard.press('p'); await inState(A, 'paused');
  await A.mouse.click(cvA.x + 200, cvA.y + 150, { button: 'right' }); await inState(A, 'play');
  check('a click with the right button goes on after a pause too, without a spark', (await game(A)).cool === 0);
  // The key and the door.
  await A.evaluate(() => { const g = window.__cellars.current, d = g.cells.indexOf(3); g.x = (d % g.w) + 0.5; g.y = Math.floor(d / g.w) - 0.5; g.a = Math.PI / 2; });
  await A.keyboard.down('w'); await A.waitForFunction(() => document.querySelector('.cellars [data-clnote]')?.textContent.includes('Locked')); await A.keyboard.up('w');
  check('a shut door says that it is locked', true);
  await A.evaluate(() => { const g = window.__cellars.current, k = g.items.find((i) => i.kind === 'key'); g.x = k.x; g.y = k.y; });
  await A.waitForFunction(() => document.querySelector('.cellars [data-clnote]')?.textContent.includes('You have the key'));
  check('picking up the key says so', (await game(A)).key && (await A.textContent('.cellars [data-clstatus]')).includes('key'));
  await A.evaluate(() => { const g = window.__cellars.current, d = g.cells.indexOf(3); g.x = (d % g.w) + 0.5; g.y = Math.floor(d / g.w) - 0.5; g.a = Math.PI / 2; });
  await A.keyboard.down('w'); await A.waitForFunction(() => document.querySelector('.cellars [data-clnote]')?.textContent.includes('The door is open')); await A.keyboard.up('w');
  check('with the key the door opens', await A.evaluate(() => !window.__cellars.current.cells.includes(3)));
  // The way down leads on: level 2, a note with the points.
  await A.evaluate(() => { const g = window.__cellars.current; g.x = g.exit.x; g.y = g.exit.y; });
  await A.waitForFunction(() => document.querySelector('.cellars')?.dataset.level === '2');
  check('the way down behind it opens level 2, which waits', (await state(A)) === 'ready' && /Under the stairs done: \+\d+/.test(await A.textContent('.cellars [data-clnote]')) && (await A.textContent('.cellars .mzhint')).includes('Long corridor'));
  const afterOne = await score(A);
  // Put away and taken up again: the level, the score and the lives.
  await reopen(A);
  const k1 = await kept(A);
  check('closing keeps the game: level 2 and the score', k1.game?.level === 2 && k1.game.score === afterOne && k1.game.lives === 3 && k1.best === afterOne && (await A.getAttribute('.cellars', 'data-level')) === '2' && (await score(A)) === afterOne);
  // A lost life: one square less, and the level waits again.
  await A.keyboard.down('w'); await inState(A, 'play'); await A.keyboard.up('w');
  await A.evaluate(() => { const g = window.__cellars.current, o = g.monsters[0]; g.health = 4; o.x = g.x + 0.5; o.y = g.y; o.awake = true; o.wait = 0; });
  await A.waitForFunction(() => document.querySelector('.cellars')?.dataset.lives === '2');
  check('a lost life shows, health is full again and the level waits', (await state(A)) === 'ready' && (await A.locator('.cellars .mzlives i.on').count()) === 2 && (await A.textContent('.cellars [data-health]')) === '100' && (await score(A)) === afterOne);
  // New game asks first when something would be lost.
  await A.click('.cellars button[name=cl-new]');
  check('New game asks before it throws a game away', !!(await A.$('.cellars button[name=cl-new-yes]')));
  await A.click('.cellars button[name=cl-new-no]');
  check('Keep playing keeps it', (await A.getAttribute('.cellars', 'data-level')) === '2');
  // The last life.
  await A.keyboard.down('w'); await inState(A, 'play'); await A.keyboard.up('w');
  await A.evaluate(() => { const g = window.__cellars.current, o = g.monsters[0]; g.lives = 1; g.health = 4; o.x = g.x + 0.5; o.y = g.y; o.awake = true; o.wait = 0; });
  await inState(A, 'over');
  check('no life left: Game over with the score', (await A.textContent('.cellars .mzover')).includes('Game over') && (await A.textContent('.cellars .mzover')).includes(`Score ${await score(A)}`));
  await shot(A, 'cellars-over');
  await A.waitForTimeout(250);
  const k2 = await kept(A);
  check('a game that is over is not kept, the best score is', k2.game === undefined && k2.best >= afterOne);
  await A.click('.cellars button[name=cl-again]'); await inState(A, 'ready');
  check('New game starts at level 1 with nothing', (await score(A)) === 0 && (await A.getAttribute('.cellars', 'data-level')) === '1' && (await best(A)) === k2.best);
  // All four cellars: the last way down.
  await stand(A, 4, 2.5, 2.5, 0);
  await A.keyboard.down('w'); await inState(A, 'play'); await A.keyboard.up('w');
  await A.evaluate(() => { const g = window.__cellars.current; g.x = g.exit.x; g.y = g.exit.y; });
  await inState(A, 'over');
  check('the last way down: "You made it!"', (await A.textContent('.cellars .mzover')).includes('You made it!') && (await A.getAttribute('.cellars', 'data-won')) === '');
  // A stored game that cannot be one is not taken.
  await close(A);
  await keep(A, { best: 120, game: { level: 99, score: 10, lives: 3 } });
  await A.click('.apps button[name=app-cellars]'); await A.waitForSelector('.cellars canvas');
  check('a stored game that cannot be one gives a new game; the best score stays', (await A.getAttribute('.cellars', 'data-level')) === '1' && (await score(A)) === 0 && (await best(A)) === 120);

  // The picture in every skin, dark and light: the cellars keep their own dark, the walls are painted (not one
  // flat colour), and a slime and a near wall show in the lamp's light.
  const drawn = (p) => p.evaluate(async () => {
    const m = await import('/src/lib/games/cellars.ts');
    const g = window.__cellars.current; m.startLevel(g, 2); m.begin(g);
    g.monsters = [{ kind: m.SLIME, x: 4.5, y: 6.5, hp: 2, awake: false, wait: 5, hurt: 0, dying: 0, dead: false }]; g.x = 1.5; g.y = 6.5; g.a = 0;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const cv = document.querySelector('.clfield canvas'), c = cv.getContext('2d'), W = cv.width, H = cv.height;
    const px = (x, y) => [...c.getImageData(Math.round(x * W), Math.round(y * H), 1, 1).data].slice(0, 3);
    const lum = (rgb) => { const [r, gr, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
    const t = document.createElement('canvas').getContext('2d'); t.fillStyle = getComputedStyle(cv).getPropertyValue('--bg').trim(); t.fillRect(0, 0, 1, 1);
    const bg = [...t.getImageData(0, 0, 1, 1).data].slice(0, 3), lb = lum(bg), ratio = (rgb) => { const l = lum(rgb); return (Math.max(l, lb) + 0.05) / (Math.min(l, lb) + 0.05); };
    const dist = (a, b2) => Math.max(...a.map((v, i) => Math.abs(v - b2[i])));
    // Straight ahead the corridor is eight cells long; the slime stands three cells away, in the middle of the picture.
    const strip = c.getImageData(Math.round(0.02 * W), Math.round(0.3 * H), 1, Math.round(0.4 * H)).data, tones = new Set();
    for (let i = 0; i < strip.length; i += 4) tones.add(strip[i] >> 3);
    const night = lum([7, 9, 15]), over = (rgb) => (lum(rgb) + 0.05) / (night + 0.05);
    // Its face (eyes, mouth) moves with it, so the body is the greenest point on a line down its middle.
    const body = [...Array(13)].map((_, i) => px(0.5, 0.5 + i * 0.012)).sort((p1, p2) => (p2[1] - Math.max(p2[0], p2[2])) - (p1[1] - Math.max(p1[0], p1[2])))[0];
    return { far: lum(px(0.5, 0.44)), slime: over(body), near: over(px(0.03, 0.4)), green: body, tones: tones.size, skin: lum(bg), mix: dist(bg, [7, 9, 15]) };
  });
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A, false); await A.waitForTimeout(300);
    const d = await drawn(A);
    check(`${skin} ${light ? 'light' : 'dark'}: the far end is dark (${d.far.toFixed(3)}), a slime and a near wall show in the lamp's light (${d.slime.toFixed(1)}, ${d.near.toFixed(1)}), the wall is painted (${d.tones} tones), the slime is green`, d.far < 0.05 && d.slime >= 3 && d.near >= 2 && d.tones >= 5 && d.green[1] > d.green[0] && d.green[1] > d.green[2]);
    await shot(A, `cellars-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: a stick and a spark button under the picture, for two thumbs.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `cm${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")'); await P.waitForSelector('.tabbar');
  await openGame(P, true); await P.waitForTimeout(300);
  const box = (sel) => P.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }, sel);
  const fld = await box('.clfield'), st = await box('.cellars [data-clstick]'), bf = await box('.cellars button[name=cl-fire]'), acts = await box('.cellars .gameacts');
  check('the picture takes the width of the phone and all of it is on screen', fld.w > 310 && fld.x >= 0 && fld.x + fld.w <= 390 && fld.y + fld.h < 780 && fld.h > 220);
  check('the stick and the spark button are big enough for thumbs and on screen, one left and one right, with the other buttons below them', st.w >= 100 && bf.w >= 80 && bf.h >= 80 && [st, bf].every((r) => r.y + r.h <= 780 && r.x >= 0 && r.x + r.w <= 390) && st.cx < 130 && bf.cx > 260 && acts.y + acts.h <= 780);
  await shot(P, 'cellars-phone');
  const cdp = await ctx.newCDPSession(P);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const sy0 = await P.evaluate(() => [window.scrollY, document.querySelector('.cellars .body').scrollTop].join());
  await stand(P, 1, 2.5, 2.5, 0);
  // The left thumb pushes the stick up, then the other thumb sends sparks while the first stays down.
  await touch('touchStart', [[st.cx, st.cy, 1]]); await touch('touchMove', [[st.cx, st.cy - 40, 1]]);
  await inState(P, 'play');
  await P.waitForFunction(() => window.__cellars.current.x > 3.2);
  check('the stick pushed up walks forward, and only forward', Math.abs((await game(P)).a) < 1e-9 && Math.abs((await game(P)).y - 2.5) < 1e-9);
  await touch('touchStart', [[st.cx, st.cy - 40, 1], [bf.cx, bf.cy, 2]]);
  await P.waitForFunction(() => { const g = window.__cellars.current; return g.cool > 0 && g.move > 0.5; });
  check('one thumb walks while the other sends sparks', true);
  // For a lifted finger the list names the finger that goes.
  await touch('touchEnd', [[bf.cx, bf.cy, 2]]);
  await P.waitForFunction(() => !window.__cellars.current.fire && window.__cellars.current.move > 0.5);
  check('lifting the spark thumb keeps the other one walking', true);
  // Down walks back, right and left turn.
  await touch('touchMove', [[st.cx, st.cy + 40, 1]]); await P.waitForFunction(() => window.__cellars.current.move < -0.5);
  await stand(P, 1, 2.5, 2.5, 0);
  await touch('touchMove', [[st.cx + 40, st.cy, 1]]); await P.waitForFunction(() => window.__cellars.current.a > 0.4);
  await touch('touchMove', [[st.cx - 40, st.cy, 1]]); await P.waitForFunction(() => window.__cellars.current.a < 0.1);
  check('the stick pulled down walks back; right and left turn', true);
  await touch('touchEnd', []);
  await P.waitForFunction(() => { const g = window.__cellars.current; return g.move === 0 && g.turn === 0 && !g.fire; });
  check('nothing stays held after the fingers are gone, and the stick springs back', (await P.evaluate(() => document.querySelector('.clstick i').style.transform)) === '');
  // A finger dragged over the picture turns; a short tap on it sends one spark.
  await stand(P, 1, 2.5, 2.5, 0); await P.waitForFunction(() => window.__cellars.current.cool === 0);
  await touch('touchStart', [[fld.x + 100, fld.cy, 1]]); await touch('touchMove', [[fld.x + 160, fld.cy - 30, 1]]); await touch('touchMove', [[fld.x + 220, fld.cy - 60, 1]]);
  await P.waitForFunction(() => window.__cellars.current.a > 0.5);
  await touch('touchEnd', []);
  check('a finger dragged over the picture turns and sends no spark', (await game(P)).cool === 0 && !(await game(P)).fire);
  await touch('touchStart', [[fld.cx, fld.cy, 1]]); await touch('touchEnd', []);
  await P.waitForFunction(() => window.__cellars.current.cool > 0);
  await P.waitForFunction(() => !window.__cellars.current.fire);
  check('a short tap on the picture sends one spark', true);
  // No tap may fall between two steps of the game: a frame that came too early to make a step must keep it.
  let lostTaps = 0;
  for (let i = 0; i < 25; i++) {
    await P.waitForFunction(() => window.__cellars.current.cool === 0 && !window.__cellars.current.fire);
    await touch('touchStart', [[fld.cx, fld.cy, 1]]); await touch('touchEnd', []);
    await P.waitForFunction(() => window.__cellars.current.cool > 0, null, { timeout: 1500 }).catch(() => { lostTaps++; });
  }
  check('twenty-five short taps send twenty-five sparks', lostTaps === 0);
  // Fingers on the picture, the stick and the button do not scroll the page.
  await touch('touchStart', [[st.cx, st.cy, 1]]); await touch('touchMove', [[st.cx, st.cy - 90, 1]]); await touch('touchEnd', []);
  await touch('touchStart', [[bf.cx, bf.cy, 1]]); await touch('touchMove', [[bf.cx, bf.cy - 80, 1]]); await touch('touchEnd', []);
  check('fingers on the picture, the stick and the button do not scroll the page', (await P.evaluate(() => [window.scrollY, document.querySelector('.cellars .body').scrollTop].join())) === sy0);
  // A tap on the picture ends a pause, without a spark.
  await P.waitForFunction(() => window.__cellars.current.cool === 0);
  await P.click('.cellars button[name=cl-pause]'); await inState(P, 'paused');
  await touch('touchStart', [[fld.cx, fld.cy, 1]]); await touch('touchEnd', []); await inState(P, 'play');
  await P.waitForTimeout(100);
  check('a tap on the picture goes on after a pause, without a spark', (await game(P)).cool === 0);
  // With no connection: it is all on the device.
  await ctx.setOffline(true);
  await stand(P, 1, 2.5, 2.5, 0);
  await touch('touchStart', [[st.cx, st.cy, 1]]); await touch('touchMove', [[st.cx, st.cy - 40, 1]]); await P.waitForFunction(() => window.__cellars.current.x > 3.2); await touch('touchEnd', []);
  check('with no connection the game plays on', true);
  await ctx.setOffline(false);
} catch (e) { console.log('FAIL', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors); ok = false; }
await b.close();
console.log(ok ? 'CELLARS OK' : 'CELLARS FAILED');
process.exit(ok ? 0 : 1);
