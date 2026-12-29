// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Pit, the falling-pieces game in three dimensions: the set of pieces and their turns, layers that vanish, the end
// of a game, a simple player of its own that keeps the pit clear, the keys on a computer (also on a Russian
// layout), a finger and the buttons on a phone, pause, what is kept on the device, the sounds, and the picture in
// the dark and the light look.
// Runs on the public games page: needs the web app and the API (the page asks it how often a game was played), no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/pit';
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 56);
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/pit/#play`); await p.waitForSelector('.pit canvas');
  return p;
};
const state = (p) => p.getAttribute('.pit', 'data-pit');
const num = (p, what) => p.evaluate((w) => Number(document.querySelector(`.pit [data-${w}]`).textContent), what);
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('pit'));
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__pit.current; return { cur: g.cur && { ...g.cur, cubes: g.cur.cubes.map((c) => c.join()).join(';') }, next: g.next, score: g.score, layers: g.layers, phase: g.phase, cubes: g.cells.reduce((n, v) => n + v, 0) }; });
// Puts a position into the pit. Pieces are named, so the test does not depend on their order in the code.
// `floor`: the lowest layers full but for the named cells ("x,y" each).
const put = (p, pos) => p.evaluate(async (q) => {
  const m = await import('/src/lib/games/pit.ts');
  const kind = (n) => { for (let k = 0; k < m.KINDS; k++) if (m.pieceName(k) === n) return k; throw new Error('no piece ' + n); };
  const g = window.__pit.current;
  if (q.empty) g.cells.fill(0);
  if (q.floor) q.floor.forEach((gaps, i) => { const z = m.DEEP - 1 - i; for (let y = 0; y < m.LONG; y++) for (let x = 0; x < m.WIDE; x++) g.cells[m.at(x, y, z)] = gaps.includes(`${x},${y}`) ? 0 : 1; });
  if (q.all) g.cells.fill(1, m.LAYER * q.all);
  if (q.cur) g.cur = { ...m.entering(kind(q.cur.name)), ...(q.cur.x === undefined ? {} : { x: q.cur.x }), ...(q.cur.y === undefined ? {} : { y: q.cur.y }), ...(q.cur.z === undefined ? {} : { z: q.cur.z }) };
  if (q.next) g.next = kind(q.next);
  if (q.score !== undefined) g.score = q.score;
  if (q.layers !== undefined) g.layers = q.layers;
  g.wait = 0;
}, pos);
const field = (p) => p.evaluate(() => { const r = document.querySelector('.pit canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
// The colour of the picture at a point given in parts of the field (0..1).
const pixel = (p, fx, fy) => p.evaluate(([fx, fy]) => { const cv = document.querySelector('.pit canvas'), d = cv.getContext('2d').getImageData(Math.round(cv.width * fx), Math.round(cv.height * fy), 1, 1).data; return [d[0], d[1], d[2]]; }, [fx, fy]);
// A place in the pit (cells from the left, from the upper edge, and layers down) as a point of the picture.
const at = (p, x, y, z) => p.evaluate(async ([x, y, z]) => { const v = (await import('/src/ui/Pit.tsx')).pitSee(x, y, z); return [v[0] / 300, v[1] / 300]; }, [x, y, z]);
const lum = ([r, g, b2]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b2); };
const contrast = (a, c) => { const x = lum(a), y = lum(c); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

try {
  const p = await mk({ viewport: { width: 1280, height: 800 } });

  // The rules, asked from the page's own module.
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/pit.ts');
    const names = [], sizes = [];
    let joined = true, turnsBack = true, enters = true;
    for (let k = 0; k < m.KINDS; k++) {
      const cubes = m.shape(k); names.push(m.pieceName(k)); sizes.push(cubes.length);
      // Every cube touches another one, face to face.
      const seen = new Set([cubes[0].join()]), todo = [cubes[0]];
      while (todo.length) { const [x, y, z] = todo.pop(); for (const c of cubes) if (!seen.has(c.join()) && Math.abs(c[0] - x) + Math.abs(c[1] - y) + Math.abs(c[2] - z) === 1) { seen.add(c.join()); todo.push(c); } }
      if (seen.size !== cubes.length) joined = false;
      for (const a of ['x', 'y', 'z']) { let c = cubes; for (let i = 0; i < 4; i++) c = c.map((q) => m.spin(q, a)); if (c.join(';') !== cubes.join(';')) turnsBack = false; if (cubes.map((q) => m.spin(m.spin(q, a), a, -1)).join(';') !== cubes.join(';')) turnsBack = false; }
      const e = m.entering(k); if (!m.fits(Array(m.LAYER * m.DEEP).fill(0), e) || Math.min(...m.cubesOf(e).map((q) => q[2])) !== 0) enters = false;
    }
    const lcg = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
    const kind = (n) => names.indexOf(n);
    // A layer full but for one cell, and the dot above the gap.
    const g = m.newGame(lcg(1));
    for (let y = 0; y < m.LONG; y++) for (let x = 0; x < m.WIDE; x++) if (x !== 3 || y !== 1) g.cells[m.at(x, y, m.DEEP - 1)] = 1;
    g.cells[m.at(0, 0, m.DEEP - 2)] = 1;
    g.cur = { ...m.entering(kind('dot')), x: 3, y: 1 };
    const w = m.nothing(); m.drop(g, lcg(2), w);
    const layer = { layers: g.layers, what: w.layers, score: g.score, fell: g.cells[m.at(0, 0, m.DEEP - 1)] === 1 && g.cells.reduce((n, v) => n + v, 0) === 1 };
    // Two layers at once, on level 2.
    const g2 = m.newGame(lcg(1)); g2.layers = m.LAYERS_PER_LEVEL;
    for (const z of [m.DEEP - 1, m.DEEP - 2]) for (let y = 0; y < m.LONG; y++) for (let x = 0; x < m.WIDE; x++) if (x !== 0 || y !== 0) g2.cells[m.at(x, y, z)] = 1;
    g2.cur = { k: kind('pair'), cubes: [[0, 0, 0], [0, 0, 1]], x: 0, y: 0, z: 0 };
    const w2 = m.nothing(); m.drop(g2, lcg(2), w2);
    // A turn at the wall steps aside; a turn with no room at all is refused.
    const g3 = m.newGame(lcg(1)); g3.cur = { k: kind('three'), cubes: [[0, 0, 0], [0, -1, 0], [0, 1, 0]], x: 0, y: 2, z: 4 };
    const kick = m.turn(g3, 'z') && m.cubesOf(g3.cur).every(([x]) => x >= 0) && g3.cur.x === 1;
    const g4 = m.newGame(lcg(1)); g4.cells.fill(1); for (let z = 0; z < 4; z++) g4.cells[m.at(2, 2, z)] = 0;
    g4.cur = { k: kind('four'), cubes: [[0, 0, 0], [0, 0, -1], [0, 0, 1], [0, 0, 2]], x: 2, y: 2, z: 1 };
    const stuck = !m.turn(g4, 'x') && !m.turn(g4, 'y') && m.turn(g4, 'z') && !m.move(g4, 1, 0);
    // No room at the top ends the game.
    const g5 = m.newGame(lcg(1)); g5.cells.fill(1, m.LAYER); for (let z = 1; z < m.DEEP; z++) g5.cells[m.at(0, 0, z)] = 0;
    g5.next = kind('square'); g5.cur = { ...m.entering(kind('square')) };
    const w5 = m.nothing(); m.drop(g5, lcg(2), w5);
    // The same seed gives the same row of pieces.
    const row = (s) => { const rr = lcg(s), gg = m.newGame(rr), out = [gg.cur.k]; for (let i = 0; i < 40 && gg.phase === 'play'; i++) { m.drop(gg, rr, m.nothing()); out.push(gg.cur?.k); } return out.join(); };
    // Time: a piece sinks one layer when its time is up, and faster on a higher level.
    const g6 = m.newGame(lcg(3)); const z0 = g6.cur.z; m.tick(g6, m.fallTime(1) - 0.01, lcg(4), m.nothing()); const z1 = g6.cur.z; m.tick(g6, 0.02, lcg(4), m.nothing());
    // What is kept is taken back only when the rules could have made it.
    const g7 = m.newGame(lcg(5)); m.drop(g7, lcg(6), m.nothing()); const k7 = m.keptOf(g7);
    const bad = [{ ...k7, cur: { ...k7.cur, cubes: [[0, 0, 0], [2, 0, 0]] } }, { ...k7, cells: k7.cells.map((v, i) => (i >= m.LAYER * (m.DEEP - 1) ? 1 : v)) }, { ...k7, cur: { ...k7.cur, z: m.DEEP } }, { ...k7, next: 99 }, { ...k7, score: -1 }, { ...k7, cells: k7.cells.slice(1) }];
    // A simple player of its own: of every way to lay the piece down it takes the one that leaves the lowest, most even heap.
    const lies = (k) => { const seen = new Map(), todo = [m.shape(k)]; while (todo.length) { const c = todo.pop(), key = c.join(';'); if (seen.has(key)) continue; seen.set(key, c); for (const a of ['x', 'y', 'z']) todo.push(c.map((q) => m.spin(q, a))); } return [...seen.values()]; };
    const cost = (cells) => { let holes = 0, sq = 0; for (let y = 0; y < m.LONG; y++) for (let x = 0; x < m.WIDE; x++) { let top = m.DEEP; for (let z = 0; z < m.DEEP; z++) if (cells[m.at(x, y, z)]) { top = z; break; } for (let z = top + 1; z < m.DEEP; z++) if (!cells[m.at(x, y, z)]) holes++; sq += (m.DEEP - top) ** 2; } return holes * 30 + sq; };
    const rnd = lcg(11), bot = m.newGame(rnd);
    let played = 0;
    for (; played < 220 && bot.phase === 'play'; played++) {
      let bestCost = Infinity, bestP = null;
      for (const cubes of lies(bot.cur.k)) { const minz = Math.min(...cubes.map((q) => q[2])); for (let x = -2; x < m.WIDE + 2; x++) for (let y = -2; y < m.LONG + 2; y++) {
        const t = { k: bot.cur.k, cubes, x, y, z: -minz }; if (!m.fits(bot.cells, t)) continue;
        const copy = { ...bot, cells: [...bot.cells], cur: t }; const w9 = m.nothing(); m.drop(copy, () => 0.5, w9);
        const v = cost(copy.cells) - w9.layers * 400; if (v < bestCost) { bestCost = v; bestP = t; }
      } }
      if (!bestP) break;
      bot.cur = bestP; m.drop(bot, rnd, m.nothing());
    }
    return { names, sizes, joined, turnsBack, enters, layer, two: { layers: g2.layers - m.LAYERS_PER_LEVEL, score: g2.score, empty: g2.cells.every((v) => !v) }, kick, stuck, over: { over: w5.over, phase: g5.phase }, same: row(7) === row(7), other: row(7) !== row(8), sink: [z0, z1, g6.cur.z], faster: m.fallTime(5) < m.fallTime(1) && m.fallTime(60) >= 0.16, takes: !!m.gameFrom(k7), bad: bad.map((k) => !!m.gameFrom(k)), bot: { played, layers: bot.layers, phase: bot.phase, score: bot.score }, pts: m.LAYER_POINTS };
  });
  check(`twelve pieces of one to four cubes, each in one part (${r.sizes.join()})`, r.names.length === 12 && new Set(r.names).size === 12 && r.sizes.every((n) => n >= 1 && n <= 4) && r.joined);
  check('four quarter turns bring a piece back, and a turn the other way undoes a turn', r.turnsBack);
  check('every piece enters in the top layer with room', r.enters);
  check('a full layer vanishes, what lay above comes down, and it counts', r.layer.layers === 1 && r.layer.what === 1 && r.layer.fell && r.layer.score === 1 + (10 - 1) * 2 + r.pts[1]);
  check('two layers at once on level 2 bring more', r.two.layers === 2 && r.two.empty && r.two.score === 2 + 8 * 2 + r.pts[2] * 2);
  check('a turn at the wall steps aside', r.kick);
  check('a piece in a shaft cannot tip over or step aside', r.stuck);
  check('no room for the next piece ends the game', r.over.over && r.over.phase === 'over');
  check('the same seed gives the same pieces, another seed others', r.same && r.other);
  check(`a piece sinks when its time is up (${r.sink.join()})`, r.sink[1] === r.sink[0] && r.sink[2] === r.sink[0] + 1 && r.faster);
  check('a kept game is taken back, a made-up one is not', r.takes && r.bad.every((v) => !v));
  check(`a simple player keeps the pit clear (${r.bot.played} pieces, ${r.bot.layers} layers, ${r.bot.score} points)`, r.bot.played === 220 && r.bot.layers >= 20 && r.bot.phase === 'play');
  check('the words name no other game', !/tetris|blockout|tetromino/i.test(await p.textContent('body')) && !/tetris|blockout/i.test(await p.title()));

  // The window: it waits for a start, and the keys play.
  check('a new game waits for a start', (await state(p)) === 'paused' && /Tap to start/.test(await p.textContent('.pit .ghint')) && (await num(p, 'score')) === 0);
  const n0 = (await heard(p)).length;
  await p.keyboard.press('Space');
  check('Space starts it', (await state(p)) === 'play' && !(await p.$('.pit .ghint')));
  await put(p, { cur: { name: 'hook' } });
  const a0 = (await game(p)).cur;
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowUp');
  const a1 = (await game(p)).cur;
  await p.keyboard.press('d'); await p.keyboard.press('s');
  const a2 = (await game(p)).cur;
  check('arrows and W A S D move the piece in four directions', a1.x === a0.x - 1 && a1.y === a0.y - 1 && a2.x === a0.x && a2.y === a0.y);
  // A Russian layout types other letters on the same keys.
  await p.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ф', code: 'KeyA', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ц', code: 'KeyW', bubbles: true })); });
  const a3 = (await game(p)).cur;
  check('the keys work on a Russian layout', a3.x === a0.x - 1 && a3.y === a0.y - 1);
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown');
  const turns = [];
  for (const k of ['q', 'e', 'r']) { await put(p, { cur: { name: 'hook', z: 3 } }); const before = (await game(p)).cur.cubes; await p.keyboard.press(k); const mid = (await game(p)).cur.cubes; await p.keyboard.press(`Shift+${k.toUpperCase()}`); turns.push(mid !== before && (await game(p)).cur.cubes === before); }
  await put(p, { cur: { name: 'hook', z: 3 } }); const flat = (await game(p)).cur.cubes; await p.keyboard.press('q'); const q1 = (await game(p)).cur.cubes; await put(p, { cur: { name: 'hook', z: 3 } }); await p.keyboard.press('e'); const e1 = (await game(p)).cur.cubes; await put(p, { cur: { name: 'hook', z: 3 } }); await p.keyboard.press('r'); const r1 = (await game(p)).cur.cubes;
  check('Q, E and R turn the piece around three axes, Shift turns it back', turns.every(Boolean) && new Set([flat, q1, e1, r1]).size === 4);
  check('moving and turning are heard', (await heard(p)).slice(n0).includes('tap') && (await heard(p)).slice(n0).includes('turn'));
  await put(p, { empty: true, cur: { name: 'square' }, score: 0 });
  await p.keyboard.press('f');
  check('F sinks the piece one layer', (await game(p)).cur.z === 1);
  const n1 = (await heard(p)).length;
  await p.keyboard.press('Space');
  await p.waitForFunction(() => document.querySelector('.pit [data-score]').textContent !== '0');
  const d1 = await game(p);
  check('Space lets it fall: it lands on the floor, counts, and the next piece comes', d1.cubes === 4 && d1.score === 4 + 8 * 2 && d1.cur.z <= 1 && (await num(p, 'score')) === d1.score && (await heard(p)).slice(n1).includes('land'));
  // By itself the piece sinks layer by layer.
  await put(p, { cur: { name: 'dot' } });
  await p.waitForFunction(() => window.__pit.current.cur.z >= 1, null, { timeout: 4000 });
  check('the piece sinks by itself', true);
  // Pause.
  await p.keyboard.press('p');
  const z1 = (await game(p)).cur;
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('q'); await p.waitForTimeout(2200);
  const z2 = (await game(p)).cur;
  check('P pauses: nothing sinks, moves or turns', (await state(p)) === 'paused' && z2.z === z1.z && z2.x === z1.x && z2.cubes === z1.cubes && /Paused/.test(await p.textContent('.pit .ghint')));
  await p.click('.pit button[name=pit-pause]');
  check('the button goes on', (await state(p)) === 'play');
  // A layer that fills up.
  await put(p, { empty: true, floor: [['2,2']], cur: { name: 'dot', x: 2, y: 2 }, score: 50, layers: 0 });
  const n2 = (await heard(p)).length;
  await p.keyboard.press('Space');
  await p.waitForFunction(() => document.querySelector('.pit [data-layers]').textContent === '1');
  const l1 = await game(p);
  check('a filled layer vanishes, is counted and heard', l1.cubes === 0 && l1.layers === 1 && (await num(p, 'score')) === l1.score && l1.score > 250 && /1 layer/.test(await p.textContent('.pit [data-pitnote]')) && (await heard(p)).slice(n2).includes('line'));
  // What is kept: the game is there again after the page is loaded anew.
  await put(p, { empty: true, floor: [['0,0', '1,0', '2,2'], ['0,0', '1,0', '1,1', '3,3', '4,4', '2,2']], cur: { name: 'tripod', x: 1, y: 2, z: 3 }, next: 'twist', score: 730, layers: 4 });
  await p.keyboard.press('p'); await p.keyboard.press('p'); await p.waitForTimeout(350);
  await shot(p, 'pit-desktop');
  await p.click('.pit button[aria-label="Close"]'); await p.waitForTimeout(300);
  const k1 = await kept(p);
  await p.goto('about:blank'); await p.goto(`${URL}/games/pit/#play`); await p.waitForSelector('.pit canvas'); await p.waitForFunction(() => document.querySelector('.pit [data-score]')?.textContent === '730');
  const back = await game(p);
  check('the game and the best score are kept on the device', k1.best === 730 && k1.game.score === 730 && back.score === 730 && back.layers === 4 && back.cubes === 25 * 2 - 9 && back.cur.z === 3 && (await state(p)) === 'paused' && (await num(p, 'best')) === 730 && (await num(p, 'level')) === 2 && (await p.getAttribute('.pit .pitnext', 'data-next')) === 'twist');

  // The picture, in the dark and the light look: the ground is the skin's, cubes and the see-through piece show on it.
  for (const light of [false, true]) {
    await p.evaluate((l) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); }, light);
    await p.goto('about:blank'); await p.goto(`${URL}/games/pit/#play`); await p.waitForSelector('.pit canvas');
    await put(p, { empty: true, floor: [[]], cur: { name: 'square', x: 2, y: 2, z: 3 } });
    // A floor cannot stay full in a real game; for the picture it may.
    await p.waitForTimeout(250);
    const want = await p.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.querySelector('.pit canvas')).getPropertyValue('--bg').trim(); c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); });
    const edge = await pixel(p, 0.008, 0.5), wall = await pixel(p, 0.08, 0.3), lid = await pixel(p, ...(await at(p, 1.5, 1.7, 9))), glass = await pixel(p, ...(await at(p, 3.55, 3.62, 3))), rim = await pixel(p, ...(await at(p, 4, 3.5, 3)));
    check(`${light ? 'light' : 'dark'}: the ground follows the skin, the walls are near it`, near(edge, want) && near(wall, want));
    check(`${light ? 'light' : 'dark'}: landed cubes show (${contrast(lid, want).toFixed(1)}), the piece is see-through with a clear edge (${contrast(rim, lid).toFixed(1)})`, contrast(lid, want) >= 2.4 && glass.some((v, i) => Math.abs(v - lid[i]) > 6) && near(glass, lid) && contrast(rim, lid) >= 1.5);
    if (light) await shot(p, 'pit-light');
  }
  await p.evaluate(() => { localStorage.removeItem('capetown.theme'); });

  // The end of a game.
  await p.goto('about:blank'); await p.goto(`${URL}/games/pit/#play`); await p.waitForSelector('.pit canvas');
  await p.keyboard.press('Space');
  await put(p, { empty: true, all: 1, cur: { name: 'square' }, next: 'square', score: 900 });
  await p.evaluate(async () => { const m = await import('/src/lib/games/pit.ts'); const g = window.__pit.current; for (let z = 1; z < m.DEEP; z++) g.cells[m.at(0, 0, z)] = 0; });
  const n3 = (await heard(p)).length;
  await p.keyboard.press('Space');
  await p.waitForFunction(() => document.querySelector('.pit')?.dataset.pit === 'over');
  check('a full pit ends the game, with its word and its sound', /Game over/.test(await p.textContent('.pit .gover')) && /Score 904/.test(await p.textContent('.pit .gover')) && (await heard(p)).slice(n3).includes('over') && (await p.isDisabled('.pit button[name=pit-pause]')));
  await p.waitForTimeout(300);
  check('a finished game is not kept, its score is', (await kept(p)).game === undefined && (await kept(p)).best === 904);
  await p.click('.pit button[name=pit-again]');
  check('New game starts with an empty pit', (await state(p)) === 'play' && (await game(p)).cubes === 0 && (await num(p, 'score')) === 0 && (await num(p, 'best')) === 904);
  await p.keyboard.press('Space'); await p.waitForFunction(() => document.querySelector('.pit [data-score]').textContent !== '0');
  await p.click('.pit button[name=pit-new]');
  check('New game in a running game asks first', /Start over/.test(await p.textContent('.pit .gameacts')) && (await state(p)) === 'paused');
  await p.click('.pit button[name=pit-new-no]');
  await p.click('.pit button[name=pit-pause]');
  // A piece with depth is seen to have it: small solid pictures of the piece now and next, and denser glass over a deeper cube.
  const pics = () => p.evaluate(() => { const f = (s) => { const e = document.querySelector(`.pit ${s} svg.pitmini`); return { name: e.dataset.piece, n: e.querySelectorAll('g').length, pts: [...e.querySelectorAll('polygon')].map((q) => q.getAttribute('points')).join(' ') }; }; return { now: f('.pitnow'), next: f('.pitnext') }; });
  await put(p, { empty: true, cur: { name: 'tripod', x: 1, y: 1, z: 2 }, next: 'twist' });
  await p.keyboard.press('p'); await p.keyboard.press('p'); await p.waitForTimeout(250);
  const v0 = await pics();
  check('the pictures Now and Next show every cube of the two pieces', v0.now.name === 'tripod' && v0.now.n === 4 && v0.next.name === 'twist' && v0.next.n === 4);
  const under = await pixel(p, ...(await at(p, 1.5, 1.5, 2))), alone = await pixel(p, ...(await at(p, 2.5, 1.5, 2)));
  check('a cube under another one is seen through the glass', under.reduce((n, v, i) => n + Math.abs(v - alone[i]), 0) > 60);
  await shot(p, 'pit-depth');
  await p.keyboard.press('e'); await p.waitForTimeout(100);
  check('the picture Now turns with the piece', (await pics()).now.pts !== v0.now.pts && (await pics()).next.pts === v0.next.pts);
  // The keys are shown under the pit, and what they say is what they do.
  const keysOn = await p.$$eval('.pit .pitpad kbd', (els) => els.filter((e) => e.offsetWidth).map((e) => e.textContent).join());
  check('a computer shows the key of every turn and of Drop, and the other keys below', keysOn === 'Q,E,R,Space' && (await p.isVisible('.pit [data-pitkeys]')) && /Shift.*turn back/.test(await p.textContent('.pit [data-pitkeys]')));
  let same = true;
  for (const [k, name] of [['q', 'pit-turn'], ['e', 'pit-side'], ['r', 'pit-over']]) { await put(p, { empty: true, cur: { name: 'hook', z: 3 } }); await p.keyboard.press(k); const byKey = (await game(p)).cur.cubes; await put(p, { empty: true, cur: { name: 'hook', z: 3 } }); await p.click(`.pit button[name=${name}]`); if ((await game(p)).cur.cubes !== byKey) same = false; }
  check('a click on a button does what its key does', same);
  await put(p, { empty: true, cur: { name: 'square' } }); await p.click('.pit button[name=pit-turn]'); await p.keyboard.press('Space');
  check('after a click Space still lets the piece fall', (await game(p)).cubes === 4);
  const low = await p.evaluate(() => { const m = document.querySelector('.gamemodal.pit').getBoundingClientRect(), b = document.querySelector('.pit .body'), f = document.querySelector('.pit canvas').getBoundingClientRect(); return { fits: m.bottom <= innerHeight + 1 && b.scrollHeight - b.clientHeight <= 1, w: f.width }; });
  check(`all fits an 800 px high window, the pit stays large (${Math.round(low.w)} px)`, low.fits && low.w >= 400);
  await shot(p, 'pit-keys');
  await p.close();

  // A phone: a finger on the pit, and the buttons under it.
  const ph = await mk({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const fire = (sel, type, x, y, id = 1) => ph.evaluate(([sel, type, x, y, id]) => { const el = document.querySelector(sel); el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, [sel, type, x, y, id]);
  const fit = await ph.evaluate(() => { const m = document.querySelector('.gamemodal.pit').getBoundingClientRect(), f = document.querySelector('.pit canvas').getBoundingClientRect(), pad = document.querySelector('.pit .pitpad').getBoundingClientRect(), acts = document.querySelector('.pit .gameacts').getBoundingClientRect(); return { inside: m.right <= innerWidth + 1 && acts.bottom <= innerHeight + 1, square: Math.abs(f.width - f.height) < 2, wide: f.width, pad: pad.height > 40 && pad.top >= f.bottom, scroll: document.querySelector('.pit .body').scrollHeight - document.querySelector('.pit .body').clientHeight }; });
  check(`phone: the pit is square, fills the width (${Math.round(fit.wide)} px) and all fits the screen`, fit.inside && fit.square && fit.wide >= 340 && fit.pad && fit.scroll <= 1);
  check('phone: the numbers and both pictures fit in one row', await ph.evaluate(() => { const t = document.querySelector('.pit .pittop'), n = document.querySelector('.pit .pitnext').getBoundingClientRect(); return n.right <= innerWidth - 4 && t.scrollWidth <= t.clientWidth + 1 && document.querySelector('.pit .pitnow').getBoundingClientRect().top === n.top; }));
  check('phone: no keys are shown', !(await ph.isVisible('.pit .pitpad kbd')) && !(await ph.isVisible('.pit [data-pitkeys]')));
  const f = await field(ph);
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  await fire('.pit .pitarea', 'pointerdown', cx, cy); await fire('.pit .pitarea', 'pointerup', cx, cy);
  check('phone: a tap starts the game', (await state(ph)) === 'play');
  await put(ph, { empty: true, cur: { name: 'hook', z: 2 } });
  const t0 = (await game(ph)).cur;
  await fire('.pit .pitarea', 'pointerdown', cx, cy); await fire('.pit .pitarea', 'pointerup', cx, cy);
  const t1 = (await game(ph)).cur;
  check('phone: a tap turns the piece', t1.cubes !== t0.cubes && t1.z >= t0.z);
  await put(ph, { empty: true, cur: { name: 'dot', z: 2 } });
  const s0 = (await game(ph)).cur, cell = f.w / 5 * 0.62;
  await fire('.pit .pitarea', 'pointerdown', cx, cy);
  await fire('.pit .pitarea', 'pointermove', cx + cell * 1.1, cy); await fire('.pit .pitarea', 'pointermove', cx + cell * 2.1, cy - cell * 1.1);
  await fire('.pit .pitarea', 'pointerup', cx + cell * 2.1, cy - cell * 1.1);
  const s1 = (await game(ph)).cur;
  check('phone: a drag moves the piece cell by cell, and its end is no tap', s1.x === s0.x + 2 && s1.y === s0.y - 1 && s1.cubes === s0.cubes);
  const pads = [];
  for (const name of ['pit-turn', 'pit-side', 'pit-over']) { await put(ph, { empty: true, cur: { name: 'hook', z: 3 } }); const before = (await game(ph)).cur.cubes; await fire(`.pit button[name=${name}]`, 'pointerdown', 10, 10, 5); pads.push((await game(ph)).cur.cubes); pads.push(before); }
  check('phone: Turn, Tip side and Tip over turn the piece three different ways', new Set(pads).size === 4);
  await put(ph, { empty: true, cur: { name: 'square', z: 0 }, score: 0 });
  await fire('.pit button[name=pit-drop]', 'pointerdown', 10, 10, 6);
  check('phone: Drop lets it fall', (await game(ph)).cubes === 4);
  check('phone: the pit takes the gestures for itself', (await ph.evaluate(() => getComputedStyle(document.querySelector('.pit .pitarea')).touchAction)) === 'none' && (await ph.evaluate(() => { const e = new TouchEvent('touchmove', { bubbles: true, cancelable: true }); document.querySelector('.pit canvas').dispatchEvent(e); return e.defaultPrevented; })));
  await put(ph, { empty: true, floor: [['0,0', '1,0', '2,2'], ['0,0', '1,0', '1,1', '3,3', '4,4', '2,2', '2,3'], ['0,0', '1,0', '1,1', '3,3', '4,4', '2,2', '2,3', '0,1', '0,2', '1,2', '3,2', '4,2', '4,3', '3,4', '2,4', '2,1', '3,0', '4,0']], cur: { name: 'tripod', x: 1, y: 2, z: 2 }, next: 'step', score: 1260, layers: 4 });
  await ph.click('.pit button[name=pit-pause]'); await ph.click('.pit button[name=pit-pause]'); await ph.waitForTimeout(350);
  await shot(ph, 'pit-phone');
  const speed = await ph.evaluate(async () => { const ts = []; let l = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); const n = performance.now(); ts.push(n - l); l = n; } ts.sort((x, y) => x - y); return ts[20]; });
  check(`phone: the picture keeps up (a frame takes ${speed.toFixed(1)} ms)`, speed < 40);
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'pit OK' : 'pit FAILED');
process.exit(ok ? 0 : 1);
