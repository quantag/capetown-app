// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Kingdoms, the strategy game in turns: the land that is made, whole games of the computer against itself, marches,
// battles, training, what is read back from the store, orders by mouse and by finger, the end of a game, and how it
// fits on a phone. Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/kingdoms';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/kingdoms/#play`); await p.waitForSelector('.kingdoms button[name=kg-start-easy]');
  return p;
};
const attr = (p, a) => p.getAttribute('.kingdoms', `data-${a}`);
const idle = (p) => p.waitForFunction(() => document.querySelector('.kingdoms').dataset.kingdoms !== 'busy', null, { timeout: 60000 });
/** Puts a fixed land on the table, so that the test knows what stands where. */
const fixed = (p, seed = 7919) => p.evaluate(async (seed) => {
  const m = await import('/src/lib/games/kingdoms.ts'), k = window.__kingdoms, g = m.newGame('easy', seed);
  k.drop(); k.game.current = g; k.view.look(g.castles[0].x, g.castles[0].y, true); k.again();
}, seed);
/** Where a tile is on the page. */
const place = (p, x, y) => p.evaluate(([x, y]) => { const v = window.__kingdoms.view, c = document.querySelector('.kgmap canvas'), q = c.getBoundingClientRect(), s = c.width / q.width; v.look(x, y, true); return [q.x + (c.width / 2 + ((x + 0.5) * 24 - v.cam.x) * v.z) / s, q.y + (c.height / 2 + ((y + 0.5) * 24 - v.cam.y) * v.z) / s]; }, [x, y]);
const fits = (p) => p.evaluate(() => { const e = document.querySelector('.kgend').getBoundingClientRect(), m = document.querySelector('.kgmap').getBoundingClientRect(), k = document.querySelector('.kgcard'), b = document.querySelector('.kgbar'); return { end: e.bottom <= innerHeight + 0.5 && e.right <= innerWidth && e.height >= 36, map: m.height, card: k.scrollHeight - k.clientHeight, bar: b.scrollWidth <= b.clientWidth + 1, page: document.documentElement.scrollWidth <= innerWidth }; });

try {
  const p = await mk({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/kingdoms.ts'), L = await import('/src/lib/games/kingdomsMap.ts');
    let lands = true, sound = true, ends = 0, days = 0, wins = 0;
    for (let s = 1; s <= 25; s++) {
      const g = m.newGame('medium', s * 104729), f = m.field({ ...g, armies: [], castles: g.castles.map((c) => ({ ...c, o: 0 })) }, 0, g.castles[0].x, g.castles[0].y);
      if (g.castles.length !== 12 || g.sites.length !== 12 || ![...g.castles, ...g.sites].every((c) => f.cost[L.at(c.x, c.y)] < Infinity)) lands = false;
      if (s > 8) continue;
      // Three computers play the whole game; after every turn it must still be a game the store would take back.
      while (!g.end && g.day < 200) { for (const x of m.think(g, g.turn)) void x; m.nextTurn(g); if (!m.gameFrom(g) || g.gold.some((v) => v < 0)) sound = false; }
      if (g.end) ends++; if (g.end === 'won') wins++; days += g.day;
    }
    // The dice belong to the game: the same seed plays the same way.
    const play = () => { const g = m.newGame('hard', 5); for (let i = 0; i < 9; i++) { for (const x of m.think(g, g.turn)) void x; m.nextTurn(g); } return JSON.stringify(g); };
    const u = (k) => ({ k, m: m.KINDS[k].moves }), none = { walls: 0, cover: 0 }, wall = { walls: 2, cover: 0 };
    const four = ['s', 's', 's', 's'].map(u), hero = { ...u('h'), n: 'x', xp: 0, relic: 0 };
    const chances = m.odds(four, four, none) > 0.35 && m.odds(four, four, none) < 0.65 && m.odds(four, four, wall) < 0.35 && m.odds([...four, hero], four, none) > 0.9 && m.odds(four, [], wall) === 1;
    // A march: as far as the moves last, and never more than eight on one tile.
    const g = m.newGame('easy', 3), a = g.armies.find((x) => x.o === 0), c = g.castles.find((x) => x.o === 3), f = m.field(g, 0, a.x, a.y), way = m.pathTo(f, c.x, c.y), n = a.u.length;
    const x = m.march(g, a.id, [0, 1], way), sent = g.armies.find((q) => q.id === x.id);
    const step = sent.u.length === 2 && a.u.length === n - 2 && x.way.every((s) => s.c <= 12) && x.way.length > 0;
    const full = m.newGame('easy', 3), h = full.armies.find((q) => q.o === 0), t = m.pathTo(m.field(full, 0, h.x, h.y), h.x, h.y + 1);
    full.armies.push({ id: 900, o: 0, x: h.x, y: h.y + 1, u: Array.from({ length: 6 }, () => u('s')) });
    const crowd = m.march(full, h.id, [0, 1, 2], t) === undefined && !!m.march(full, h.id, [0, 1], t) && full.armies.find((q) => q.id === 900).u.length === 8;
    // Training: ready after its days, paid on that day, and not without the gold.
    const q = m.newGame('easy', 9), home = q.castles[0]; q.day = 2; m.setMake(home, 'k'); const men = m.armyAt(q, home.x, home.y).u.length;
    const round = () => { m.nextTurn(q); m.nextTurn(q); m.nextTurn(q); }; round(); const one = m.armyAt(q, home.x, home.y).u.length; round(); const two = m.armyAt(q, home.x, home.y).u.length;
    q.gold[0] = 0; for (const c of q.castles) if (c.o === 0) c.gold = 0; round(); round(); const three = m.armyAt(q, home.x, home.y).u.length;
    const kept = JSON.parse(JSON.stringify(m.newGame('hard', 4))), no = (f) => { const z = structuredClone(kept); f(z); return !m.gameFrom(z); };
    const bad = [no((z) => { z.land.ground = 'x'; }), no((z) => { z.armies[0].x = 99; }), no((z) => { z.armies[0].u = []; }), no((z) => { z.armies[0].u[0].m = 1e9; }), no((z) => { z.armies[0].u[0].k = 'constructor'; }), no((z) => { z.gold[0] = -5; }), no((z) => { z.castles.pop(); }), !m.gameFrom(undefined), !m.gameFrom('x')].every(Boolean);
    return { lands, sound, ends, wins, days: days / 8, same: play() === play(), chances, step, crowd, train: one === men && two === men + 1 && three === two, kept: JSON.stringify(m.gameFrom(kept)) === JSON.stringify(kept), bad };
  });
  check('every land has twelve castles, eight villages and four ruins, all within reach', r.lands);
  check(`eight whole games of the computer come to an end (${r.wins} for the Stag, ${r.days} days on average)`, r.ends === 8 && r.sound);
  check('the dice are part of the game', r.same);
  check('walls help the defenders, a hero helps his army', r.chances);
  check('a part of an army can march, as far as its moves last', r.step);
  check('never more than eight in one army', r.crowd);
  check('a knight takes two days and has to be paid', r.train);
  check('a kept game is taken back, a broken one is not', r.kept && r.bad);

  await shot(p, 'start');
  await p.click('.kingdoms button[name=kg-start-medium]');
  check('a new game opens at the home castle with its army chosen', (await attr(p, 'day')) === '1' && (await attr(p, 'castles')) === '1' && (await attr(p, 'sel')) !== '' && (await p.textContent('[data-kgwho]')) === 'Stagholm');
  await fixed(p); await p.waitForTimeout(200);

  // Orders with the mouse: the castle, who goes along, the way, the chances, the attack.
  const w = await p.evaluate(async () => { const m = await import('/src/lib/games/kingdoms.ts'), L = await import('/src/lib/games/kingdomsMap.ts'), g = window.__kingdoms.game.current, h = g.castles[0], f = m.field(g, 0, h.x, h.y); const c = g.castles.filter((c) => c.o === 3).sort((a, b) => f.cost[L.at(a.x, a.y)] - f.cost[L.at(b.x, b.y)])[0]; return { h: [h.x, h.y], c: [c.x, c.y], name: c.name }; });
  await p.mouse.click(...await place(p, ...w.h));
  check('a click on the castle opens it: one stays at home, the others go along', (await p.locator('.kgunits button').count()) === 5 && (await p.locator('.kgunits button.on').count()) === 4 && (await p.locator('.kgtrain button').count()) === 4);
  await p.click('button[name=kg-make-a]');
  check('the castle trains archers now', /^Archer/.test(await p.textContent('[data-kgmake]')));
  await p.mouse.click(...await place(p, ...w.c));
  await p.waitForSelector('.kgask'); await p.waitForTimeout(150);
  check(`a click on a free castle shows the way and the chances (${await p.getAttribute('.kgask', 'data-chance')}%)`, (await attr(p, 'aim')) === 'attack' && Number(await p.getAttribute('.kgask', 'data-chance')) > 50);
  await shot(p, 'attack');
  for (let i = 0; i < 5 && (await attr(p, 'castles')) === '1'; i++) {
    await idle(p);
    if (!(await attr(p, 'aim'))) { const at = await p.evaluate(async () => { const m = await import('/src/lib/games/kingdoms.ts'), a = window.__kingdoms.game.current.armies.find((a) => a.o === 0 && m.heroOf(a.u)); return a && [a.x, a.y]; }); if (!at) break; if (!(await attr(p, 'sel'))) await p.mouse.click(...await place(p, ...at)); if (!(await attr(p, 'aim'))) await p.mouse.click(...await place(p, ...w.c)); }
    await p.click('button[name=kg-go]');
    const fought = await p.waitForFunction(() => window.__kingdoms.view.fighting || document.querySelector('.kingdoms').dataset.kingdoms === 'play', null, { timeout: 20000 }).then(() => p.evaluate(() => window.__kingdoms.view.fighting));
    if (fought) { await p.waitForTimeout(700); await shot(p, 'battle'); }
    await idle(p);
    if ((await attr(p, 'castles')) === '1') { const d = await attr(p, 'day'); await p.keyboard.press('e'); await p.waitForFunction((d) => document.querySelector('.kingdoms').dataset.day !== d, d, { timeout: 60000 }); await idle(p); }
  }
  check(`the army marches there and takes ${w.name} (day ${await attr(p, 'day')})`, (await attr(p, 'castles')) === '2');
  check('with sounds', (await p.evaluate(() => [...globalThis.__capetownSfx])).includes('flag'));
  const d0 = Number(await attr(p, 'day')); await p.click('button[name=kg-end]'); await p.waitForFunction((d) => Number(document.querySelector('.kingdoms').dataset.day) === d + 1, d0, { timeout: 60000 }); await idle(p);
  check('End Turn: the others play and a new day begins', !(await p.$('.kgask')) && (await attr(p, 'castles')) >= '1');
  await p.keyboard.press('n'); check('N chooses the next army', (await attr(p, 'sel')) !== '');
  const cam = () => p.evaluate(() => ({ ...window.__kingdoms.view.cam })), c0 = await cam();
  await p.evaluate(() => window.__kingdoms.view.look(19, 13, true)); const c1 = await cam();
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ф', code: 'KeyA' }))); await p.waitForTimeout(300); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ф', code: 'KeyA' })));
  check('the keys move the map, on a Russian layout too', (await cam()).x < c1.x - 20 && !!c0);

  // Closed and opened again.
  const before = await p.evaluate(() => JSON.stringify(window.__kingdoms.game.current)); await p.waitForTimeout(200);
  await p.reload(); await p.waitForFunction(() => document.querySelector('.kingdoms')?.dataset.kingdoms === 'play');
  check('the game goes on where it was', (await p.evaluate(() => JSON.stringify(window.__kingdoms.game.current))) === before);

  // The others' turn can be followed: a march on the player's castle is announced, slow, in sight, and its end is not told early.
  const siege = () => p.evaluate(async () => {
    const m = await import('/src/lib/games/kingdoms.ts'), L = await import('/src/lib/games/kingdomsMap.ts'), k = window.__kingdoms, g = m.newGame('hard', 11), c = g.castles[0], u = (k) => ({ k, m: m.KINDS[k].moves });
    k.drop(); g.alive[2] = false; g.armies = []; g.castles.forEach((q) => { if (q.o === 2) q.o = 0; });
    const f = m.field(g, 0, c.x, c.y), way = g.land.ground.length && [...Array(L.W * L.H).keys()].filter((i) => f.cost[i] >= 5 && f.cost[i] <= 8 && !m.castleOn(g, i % L.W, Math.floor(i / L.W)))[0];
    g.armies.push({ id: 700, o: 0, x: c.x, y: c.y, u: [u('s')] }, { id: 701, o: 1, x: way % L.W, y: Math.floor(way / L.W), u: ['k', 'k', 'k', 'k', 'k', 'k'].map(u) });
    k.game.current = g; k.view.look(30, 20, true); k.again();
    const v = k.view, seen = window.__seen = []; if (!v.play0) { v.play0 = v.play; }
    v.play = async (x, full, pace) => { const t = performance.now(), d = document.querySelector('.kingdoms'), had = d.dataset.castles, e = x.way[x.way.length - 1]; let note = ''; setTimeout(() => { note = document.querySelector('[data-kgnote]')?.textContent ?? ''; }, 250); await v.play0.call(v, x, full, pace); seen.push({ pace, note, n: x.way.length, ms: performance.now() - t, had, took: x.castle?.name, sees: v.sees(e.x, e.y) }); };
    return c.name;
  });
  const town = await siege(), mineBefore = await attr(p, 'castles'), dayS = Number(await attr(p, 'day'));
  await p.click('button[name=kg-end]'); await p.waitForFunction((d) => Number(document.querySelector('.kingdoms').dataset.day) === d + 1, dayS, { timeout: 60000 }); await idle(p);
  const hit = (await p.evaluate(() => window.__seen)).find((x) => x.took === town); console.log(hit);
  check('an attack on a castle is announced, slow enough and in sight', hit?.pace === 'watch' && /^The Lion: \d soldiers march on /.test(hit.note) && hit.ms > 1500 && hit.sees);
  check('its end is not told before it is seen', hit?.had === mineBefore && Number(await attr(p, 'castles')) < Number(mineBefore));
  await siege(); const s0 = Date.now(); await p.click('button[name=kg-end]'); await p.waitForTimeout(700); await p.click('button[name=kg-skip]');
  await p.waitForFunction((d) => Number(document.querySelector('.kingdoms').dataset.day) === d + 1, dayS, { timeout: 60000 }); await idle(p);
  const quick = Date.now() - s0; check(`Skip goes straight to the next day (${quick} ms), the news is still told`, quick < 2500 && (await p.textContent('[data-kgnote]')).includes(`take ${town} from you`));

  // The last castles of the others fall: the end.
  await p.evaluate(async () => {
    const m = await import('/src/lib/games/kingdoms.ts'), k = window.__kingdoms, g = m.newGame('hard', 11); k.drop(); k.game.current = g; g.alive[2] = false; g.armies = g.armies.filter((a) => a.o < 1);
    g.castles.forEach((c) => { if (c.o === 2) c.o = 0; }); const c = g.castles[1], a = g.armies[0]; a.x = c.x; a.y = c.y + 1; k.view.look(c.x, c.y, true); k.again();
  });
  const last = await p.evaluate(() => { const c = window.__kingdoms.game.current.castles[1]; return [c.x, c.y]; });
  await p.mouse.click(...await place(p, last[0], last[1] + 1)); await p.mouse.click(...await place(p, ...last)); await p.click('button[name=kg-go]');
  await p.waitForSelector('.kingdoms[data-kingdoms=won] .kgover');
  check('with the last castle the land is won, with points', /2000 points/.test(await p.textContent('.kgover')) && (await p.evaluate(() => window.__kingdoms.kept.current.best.hard)) === 2000);
  await shot(p, 'won');
  await p.context().close();

  // Phones: a tap shows the way, a second one goes; everything fits.
  for (const [name, vw, vh] of [['phone', 390, 844], ['small phone', 360, 600], ['sideways', 844, 390]]) {
    const q = await mk({ viewport: { width: vw, height: vh }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await q.tap('button[name=kg-start-easy]'); await fixed(q); await q.waitForTimeout(150);
    await q.touchscreen.tap(...await place(q, ...w.h)); await q.waitForTimeout(100);
    const f = await fits(q); check(`${name}: map, castle and buttons fit ${JSON.stringify(f)}`, f.end && f.bar && f.page && f.card <= 1 && f.map > (vh > 700 ? 380 : 180));
    await shot(q, `${name.replace(' ', '-')}-castle`);
    const ground = await q.evaluate(() => { const g = window.__kingdoms.game.current, h = g.castles[0]; return [h.x, h.y + 2]; });
    await q.touchscreen.tap(...await place(q, ...ground)); await q.waitForSelector('.kgask');
    const hit = await q.evaluate(() => { const a = document.querySelector('.kgask').getBoundingClientRect(), m = document.querySelector('.kgmap').getBoundingClientRect(); return a.top >= m.top && a.left >= 0 && a.right <= innerWidth && a.bottom <= m.bottom; });
    await q.touchscreen.tap(...await place(q, ...ground)); await idle(q);
    check(`${name}: a tap shows the way, a second one goes`, hit && await q.evaluate(([x, y]) => window.__kingdoms.game.current.armies.some((a) => a.o === 0 && a.x === x && a.y === y), ground));
    await q.waitForTimeout(150); await shot(q, name.replace(' ', '-'));
    await q.context().close();
  }
} catch (e) { ok = false; console.log(e); }
check('no errors in the browser', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
await b.close();
console.log(ok ? 'kingdoms OK' : 'kingdoms FAILED');
process.exit(ok ? 0 : 1);
