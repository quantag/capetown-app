// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Builder, the island of cubes: the world and its rules (the same island from the same seed, every island good to
// start on, light, water, digging, making, walking, eating, planting, doors, beds, ropes, chests, every kind of
// monster and the light that keeps them away, what is kept), then the real thing
// with the mouse, the keys (also on a Cyrillic layout) and fingers. Runs on the public games page: no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
// Without a word: the rules and the computer. Fingers on three screens are builder-touch.mjs, so that a slow machine has
// the usual time for each half. With one: that part only (rules, computer, phone, small or sideways).
const PARTS = process.argv[2] ? [process.argv[2]] : globalThis.builderParts ?? ['rules', 'computer'], part = (name) => PARTS.includes(name);
const SHOTS = '/mnt/project-files/capetown/builder';
// The picture needs WebGL; without a graphics chip the processor works it out, slowly but well enough for a test.
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
// Without a graphics chip drawing takes nearly all the time, on the build machine up to a second a picture. So the
// triangles are drawn only for the screenshots; the game, its frames, the rays under a finger and the shaders run as ever.
const drawLess = () => { for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const was = WebGL2RenderingContext.prototype[f]; WebGL2RenderingContext.prototype[f] = function (...a) { if (window.__draw) was.apply(this, a); }; } };
const shot = async (p, name) => {
  await p.evaluate(() => new Promise((d) => { window.__draw = true; requestAnimationFrame(() => requestAnimationFrame(() => d())); })).catch(() => {});
  await p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}); await p.evaluate(() => { window.__draw = false; }).catch(() => {});
};
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  await p.addInitScript(drawLess); p.setDefaultTimeout(75000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/builder/#play`); await p.waitForSelector('[data-builder=menu]', { timeout: 30000 });
  return p;
};
const state = (p, v) => p.waitForSelector(`.builder[data-builder=${v}]`, { timeout: 60000 });
const G = (p, f, a) => p.evaluate(f, a);
const until = (p, f, a) => p.waitForFunction(f, a, { timeout: 40000 }).then(() => true, () => false);

try {
  if (part('rules') || part('computer')) {
  const p = await mk({ viewport: { width: 1280, height: 860 } });
  check('a picture and the two ways to play from the start', !!(await p.$('.buload img')) && (await p.$$('.bumenu button')).length === 2);
  if (part('rules')) {
  const r = await G(p, async () => {
    const m = await import('/src/lib/games/builder.ts'), out = {};
    const world = (seed, edits) => { const it = m.makeWorld(seed, edits); let q; do q = it.next(); while (!q.done); return q.value; };
    const still = { side: 0, ahead: 0, jump: false, down: false, dig: false, dir: [0, 0, -1] };
    const go = (g, sec, input = still, until) => { const all = {}; for (let t = 0; t < sec; t += m.STEP) { const o = {}; m.run(g, m.STEP + 1e-9, { ...still, ...input }, () => 0.5, o); for (const k in o) if (o[k]) all[k] = o[k]; if (until?.(o)) break; } return all; };
    // The same seed, the same island; islands of many seeds have what the game needs and a fair place to begin.
    const w = world(11), w2 = world(11); out.same = w.cells.every((k, i) => k === w2.cells[i]);
    out.islands = true;
    for (let s = 1; s <= 15; s++) {
      const q = world(s * 7919), n = {}; for (const k of q.cells) n[k] = (n[k] ?? 0) + 1; const g = m.newGame(q, 'adventure');
      const near = []; for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) for (let y = 0; y < 14; y++) if (m.cell(q, Math.floor(g.me.x) + x, Math.floor(g.me.y) + y, Math.floor(g.me.z) + z) === m.TRUNK) near.push(1);
      g.phase = 'play'; const a = go(g, 1);
      if (!(n[m.TRUNK] > 80 && n[m.CRYSTAL] > 100 && n[m.FLOWER_R] + n[m.FLOWER_Y] + n[m.FLOWER_B] > 20 && n[m.SNOW] > 300 && n[m.REDSAND] > 300 && n[m.COAL_ORE] > 200 && n[m.COPPER_ORE] > 200 && n[m.SUN_ORE] > 40 && n[m.CHEST] >= 2 && near.length > 8 && g.me.ground && !a.hurt && ['penguin', 'sheep', 'hen'].every((k) => g.mobs.filter((x) => x.kind === k).length > 2))) { out.islands = `seed ${s}: ${JSON.stringify(n)} trunks near ${near.length} ${g.mobs.length}`; break; }
    }
    // After many changes the light is what a whole new count gives.
    let z = 5; const rnd = () => { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; return z / 2 ** 32; };
    for (let i = 0; i < 80; i++) m.setCell(w, 40 + Math.floor(rnd() * 24), 8 + Math.floor(rnd() * 16), 60 + Math.floor(rnd() * 24), [m.AIR, m.STONE, m.LAMP, m.GLASS][Math.floor(rnd() * 4)]);
    const fresh = world(11, w.edits); out.light = fresh.sky.every((v, i) => v === w.sky[i]) && fresh.lamp.every((v, i) => v === w.lamp[i]);
    // A flat piece of land to try things on, its ground at height T.
    const T = 25, base = world(3); for (let x = 40; x < 100; x++) for (let z = 40; z < 100; z++) for (let y = 13; y < m.HIGH; y++) base.cells[m.at(x, y, z)] = y === T ? m.GRASS : y < T ? m.EARTH : m.AIR; const land = new Map([...base.cells].map((k, i) => [i, k]));
    const flat = (mode = 'adventure') => { const w = world(3, land); w.edits = new Map(); const g = m.newGame(w, mode); g.phase = 'play'; g.mobs = []; g.spawnIn = 1e9; Object.assign(g.me, { x: 65.5, y: T + 1, z: 75.5, fell: T + 1, yaw: 0 }); return g; };
    const set = (g, x, y, z, k) => m.setCell(g.world, 65 + x, T + 1 + y, 75 + z, k), get = (g, x, y, z) => m.cell(g.world, 65 + x, T + 1 + y, 75 + z), rec = (id) => m.RECIPES.find((x) => x.id === id), put = (g, k, n = 9) => { g.inv[k] = n; g.quick[0] = k; g.slot = 0; };
    const beast = (g, kind, z = -10, more = {}) => { const q = { id: 77, kind, x: 65.5, y: T + 1, z: 75.5 + z, vy: 0, ground: true, wet: false, h: 0, hp: m.MOBS[kind].hp, hurt: 9, push: [0, 0], think: 0, walk: true, t: 0, gift: 0, awake: false, ...more }; g.mobs.push(q); return q; };
    const night = (more) => { const g = flat(); g.time = 0.7; more?.(g); return g; };
    const g = flat(), dn = [0, -1, -0.001], f = [0, -0.6, -0.8];
    // Digging takes its time, and what was dug can be put back.
    const t = m.look(g, f); go(g, 0.2, { dig: true, dir: f }); const early = m.cell(g.world, t.x, t.y, t.z); go(g, 0.3, { dig: true, dir: f });
    out.dig = early === m.GRASS && m.cell(g.world, t.x, t.y, t.z) === m.AIR && g.inv[m.EARTH] === 1 && m.hold(g) === m.EARTH;
    out.put = m.build(g, f, {}) && !g.inv[m.EARTH] && !m.build(g, f, {}); put(g, m.STONE, 3); out.self = !m.build(g, dn, {});
    // The way from a trunk to the crystal pick: each step needs the one before it, and tools need their place.
    g.inv = { [m.TRUNK]: 9, [m.STONE]: 30, [m.COPPER]: 6, [m.COAL]: 9 }; const no = (id) => m.lacks(g, rec(id)), mk = (id) => m.make(g, rec(id), {});
    out.bench = mk('planks') && mk('planks') && mk('planks') && mk('bench') && no('pick1') === 'bench' && (set(g, 2, 0, 2, m.BENCH), mk('pick1')) && g.tools.pick === 1 && no('pick1') === 'have' && no('pick3') === 'things';
    out.kiln = mk('kiln') && no('bar') === 'kiln' && (set(g, -2, 0, 2, m.KILN), mk('bar') && mk('bar') && mk('bar')) && mk('pick2') && g.tools.pick === 2;
    const ore = (level, kind) => { const q = flat(); q.tools.pick = level; set(q, 0, 1, -2, kind); return go(q, 2, { dig: true, dir: [0, 0, -1] }, (o) => o.dug).dug === kind && q; };
    out.ores = !ore(0, m.COAL_ORE) && ore(1, m.COAL_ORE).inv[m.COAL] === 1 && !ore(1, m.CRYSTAL) && ore(2, m.CRYSTAL).inv[m.CRYSTAL] === 1 && !ore(2, m.SUN_ORE) && ore(3, m.SUN_ORE).inv[m.SUN] === 1;
    out.recipes = m.RECIPES.every((x) => x.needs.every(([k]) => m.NAMES[k]) && m.NAMES[x.gives || 1]) && m.ORDER.every((k) => m.NAMES[k]);
    // Walking: up one cube by itself, not up two; a long fall hurts, jelly throws one back up instead.
    const h = flat(); for (let x = -5; x < 5; x++) { set(h, x, 0, -3, m.STONE); for (const y of [0, 1, 2]) set(h, x, y, -7, m.STONE); } go(h, 5, { ahead: 1 }); out.walk = h.me.z < 70 && h.me.z > 69.2;
    const fl = flat(); fl.me.y += 9; fl.me.fell = fl.me.y; out.fall = go(fl, 3).hurt && fl.hp < 10 && fl.hp >= 1; const je = flat(); set(je, 0, -1, 0, m.JELLY); je.me.y += 9; je.me.fell = je.me.y; const ja = go(je, 3); out.jelly = !!ja.bounce && !ja.hurt;
    // A rope grows downwards and is climbed.
    const ro = flat(); set(ro, 0, 5, -1, m.STONE); put(ro, m.ROPE, 9); set(ro, 0, 4, -1, m.ROPE); for (let i = 0; i < 4; i++) m.build(ro, [0, 2.9 / 3.1, -1 / 3.1], {}); out.rope = get(ro, 0, 3, -1) === m.ROPE && get(ro, 0, 0, -1) === m.ROPE; ro.me.z = 74.5; go(ro, 1, { jump: true }); const up = ro.me.y; go(ro, 6, { down: true }); out.climb = up > T + 3 && ro.me.y < T + 1.1 && ro.hp === 10;
    // The sea runs into a hole beside it, and no further than its level.
    const s = flat(); for (let x = 70; x < 74; x++) for (let y = 13; y <= T; y++) m.setCell(s.world, x, y, 75, m.AIR); let sx = 70; while (m.cell(s.world, sx, m.SEA, 75) !== m.WATER && sx < m.SIZE - 1) m.setCell(s.world, sx++, m.SEA, 75, m.AIR); out.sea = m.cell(s.world, 71, m.SEA, 75) === m.WATER && m.cell(s.world, 71, m.SEA + 1, 75) === m.AIR;
    // Hunger: food goes slowly, eating helps, hearts come back only to who has eaten, and nobody starves to the end.
    const e = flat(); e.hp = 4; e.food = 5; go(e, 40); const healed = e.hp; put(e, m.APPLE, 1); const ate = {}; m.build(e, [0, 0, -1], ate); out.food = healed >= 8 && ate.ate && !e.inv[m.APPLE] && e.food > 6; const st = flat(); st.food = 0; go(st, 150); out.starve = st.hp === 2 && st.phase === 'play';
    // A door: two cells high, closed to monsters and to oneself, open after one use, gone in one piece.
    const d = flat(); put(d, m.DOOR_X, 1); const at2 = [0, -0.5, -0.86]; m.build(d, at2, {}); const dz = [-1, -2, -3].find((z) => m.isDoor(get(d, 0, 0, z))); const two = get(d, 0, 1, dz) === m.DOOR_X && get(d, 0, 0, dz) === m.DOOR_X; for (const x of [-1, 1]) for (const y of [0, 1]) set(d, x, y, dz, m.STONE); go(d, 1.5, { ahead: 1 }); const shut = d.me.z > 75 + dz + 1; const dd = {}; m.build(d, [0, 0, -1], dd); go(d, 1.5, { ahead: 1 }); out.door = two && shut && !!dd.door && d.me.z < 75 + dz; Object.assign(d.me, { z: 77.5 }); go(d, 1, { dig: true, dir: [0, -0.1, -1] }, (o) => o.dug); out.doorgone = !m.isDoor(get(d, 0, 0, dz)) && !m.isDoor(get(d, 0, 1, dz)) && d.inv[m.DOOR_X] === 1;
    // Planting: seeds grow to carrots, a sapling to a tree.
    const p = flat(); put(p, m.SEEDS, 1); m.build(p, f, {}); const [pi] = p.growing.keys(); go(p, 125); out.garden = p.world.cells[pi] === m.CROP; go(p, 1, { dig: true, dir: f }, (o) => o.dug); out.carrots = p.inv[m.CARROT] >= 2 && p.inv[m.SEEDS] >= 1; const tr = flat(); put(tr, m.SAPLING, 1); m.build(tr, [0, -0.35, -0.93], {}); const [ti] = tr.growing.keys(); go(tr, 185); out.sapling = tr.world.cells[ti] === m.TRUNK && tr.world.cells.reduce((n, k, i) => n + (k === m.LEAVES && base.cells[i] !== k ? 1 : 0), 0) > 10;
    // A chest keeps things; the old ones have something in them; digging a chest gives all of it back.
    const c = flat(); put(c, m.CHEST, 1); c.inv[m.COAL] = 5; m.build(c, f, {}); const co = {}; m.build(c, f, co); m.toChest(c, co.chest, m.COAL); const inside = c.chests.get(co.chest)[m.COAL] === 5 && !c.inv[m.COAL]; const oldOne = w2.cells.indexOf(m.CHEST), og = m.newGame(w2, 'adventure'), loot = m.inChest(og, oldOne, {}); go(c, 2, { dig: true, dir: f }, (o) => o.dug); out.chest = co.open === 'chest' && inside && c.inv[m.COAL] === 5 && c.inv[m.CHEST] === 1 && Object.keys(loot).length >= 2;
    // Animals: wool and eggs, and again only after a while. Nobody can hurt them.
    const an = flat(), sheep = beast(an, 'sheep', -2, { think: 99, walk: false }); m.build(an, [0, -0.45, -0.9], {}); m.build(an, [0, -0.45, -0.9], {}); go(an, 2, { dig: true, dir: [0, -0.45, -0.9] }); out.sheep = an.inv[m.WOOL] === 2 && an.mobs.includes(sheep) && sheep.hp === 1;
    // Each monster hurts somebody who just stands there; none comes into the light or through a wall.
    const bad = Object.keys(m.MOBS).filter((k) => m.MOBS[k].bad); out.monsters = bad.length === 6;
    for (const kind of bad) { const q = night(); beast(q, kind, -7, { awake: true }); if (kind === 'flit') q.mobs[0].y += 3; if (!go(q, 40, still, (o) => o.hurt).hurt) out.monsters = `${kind} never hurts`; }
    out.light = out.light && ['grumble', 'sproing', 'rockling'].every((kind) => { const q = night((g) => { set(g, 0, 0, -1, m.LAMP); }); beast(q, kind, -14, { awake: true }); return !go(q, 25).hurt; });
    out.wall = ['grumble', 'sproing', 'flit', 'puffcap', 'king'].every((kind) => { const q = night((g) => { for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) for (let y = 0; y < 4; y++) if (Math.abs(x) === 2 || Math.abs(z) === 2 || y === 3) set(g, x, y, z, m.PLANKS); }); beast(q, kind, -8); return !go(q, 25).hurt; });
    // Fighting: bare hands need four blows for a Grumble, the best sword one; a shield softens; the sling reaches far.
    const fight = (kind, sword) => { const q = night(); q.tools.sword = sword; q.me.safe = 1e9; let n = 0; const b = beast(q, kind, -1.6, { think: 1e9, walk: false }); while (q.mobs.includes(b) && n < 60) { Object.assign(b, { x: 65.5, z: 73.7, y: T + 1, hurt: 1, vy: 0, push: [0, 0] }); if (go(q, 0.02, { dig: true, dir: [0, -0.45, -0.9] }).hit) n++; } return [n, q]; };
    const [n0, q0] = fight('grumble', 0), [n3] = fight('grumble', 3), [nk, qk] = fight('king', 3); out.sword = n0 === 4 && n3 === 1 && q0.inv[m.DUST] === 1; out.king = nk >= 7 && nk <= 9 && qk.points >= 300 && qk.inv[m.SUN] === 2 && !!(qk.goal & (1 << 18));
    const sh = night(); sh.tools.shield = 2; beast(sh, 'king', -4); go(sh, 20, still, (o) => o.hurt); out.shield = sh.hp === 9; const sl = night(); put(sl, m.SLING, 1); sl.inv[m.PEBBLES] = 5; const far = beast(sl, 'grumble', -9, { think: 99, walk: false }); m.build(sl, [0, -0.05, -1], {}); go(sl, 1); out.sling = far.hp === 2 && sl.inv[m.PEBBLES] === 4;
    // They come by themselves at night, the King in the fifth; in a dark cave also by day; the morning sun ends them.
    const come = (g, sec) => { let z = 9; const rnd = () => { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; return z / 2 ** 32; }; const seen = new Set(); g.spawnIn = 0; g.me.safe = 1e9; for (let t = 0; t < sec; t += m.STEP) { m.run(g, m.STEP + 1e-9, still, rnd, {}); g.mobs.forEach((q) => seen.add(q.kind)); } return [...seen]; };
    const c1 = come(night(), 40), c5 = come(night((g) => { g.day = 5; }), 60), cd = come(flat(), 30); out.come = c1.length === 1 && c1[0] === 'grumble' && c5.includes('king') && !cd.length || JSON.stringify([c1, c5, cd]);
    const cv = flat(); for (let x = -14; x < 15; x++) for (let z = -14; z < 15; z++) for (let y = -8; y < -4; y++) cv.world.cells[m.at(65 + x, T + 1 + y, 75 + z)] = m.AIR; set(cv, 0, -9, 0, m.STONE); cv.me.y = T - 7; cv.me.fell = cv.me.y; out.cave = come(cv, 60).length > 0; const dawn = night(); beast(dawn, 'grumble', -20); dawn.time = 0.95; const da = go(dawn, 24); out.dawn = !dawn.mobs.length && !!da.popped;
    // A bed: not by day, home from now on, and the night is over.
    const bd = flat(); put(bd, m.BED, 1); m.build(bd, f, {}); const b1 = {}, b2 = {}; m.build(bd, f, b1); bd.time = 0.75; m.build(bd, f, b2); out.bed = !!b1.says && !b1.slept && !!b2.slept && !m.isNight(bd.time) && bd.day === 2 && bd.bed;
    // Knocked out: the next morning at home, with everything, only the points begin again.
    bd.time = 0.7; bd.hp = 1; bd.points = 50; bd.me.x += 9; beast(bd, 'grumble', -3); const oa = go(bd, 15, still, (x) => x.out), was = bd.phase; m.wake(bd); out.out = !!oa.out && was === 'out' && bd.phase === 'play' && bd.hp === 10 && bd.points === 0 && !m.isNight(bd.time) && Math.hypot(bd.me.x - 65.5, bd.me.z - 75.5) < 4;
    // Free building: no hurt, no monsters, flying.
    const fr = flat('free'); fr.spawnIn = 0; fr.time = 0.7; fr.me.fly = true; go(fr, 2, { jump: true }); out.free = fr.me.y > T + 10 && !fr.mobs.length; fr.me.fly = false; go(fr, 4); out.free = out.free && fr.hp === 10 && m.held(fr).length > 30;
    // What is kept comes back as it was, and a damaged copy does no harm.
    const q = world(5), kg = m.newGame(q, 'adventure'); kg.phase = 'play'; m.setCell(q, 50, 40, 60, m.CHEST); kg.chests.set(m.at(50, 40, 60), { [m.BAR]: 4 }); Object.assign(kg, { inv: { [m.PLANKS]: 9 }, quick: [0, 0, m.PLANKS, 0, 0, 0, 0, 0], slot: 2, day: 4, points: 321, hp: 7, food: 6.5, tools: { pick: 2, sword: 1, shield: 1 } }); const kept = JSON.parse(JSON.stringify(m.keep(kg))), back = m.resume(world(kept.seed, m.editsOf(kept)), 'adventure', kept);
    out.kept = back.world.cells.every((c, i) => c === q.cells[i]) && m.hold(back) === m.PLANKS && back.inv[m.PLANKS] === 9 && back.day === 4 && back.points === 321 && back.hp === 7 && back.food === 6.5 && back.tools.sword === 1 && back.chests.get(m.at(50, 40, 60))[m.BAR] === 4 && m.editsOf({ ...kept, edits: '%%%' }).size === 0 && !m.isKept({ seed: 'x' });
    return out;
  });
  for (const [k, v] of Object.entries(r)) check(`rules, ${k}`, v === true || (console.log('  got', v), false));
  }

  if (part('computer')) {
  // On a computer. The browser holds the mouse for the picture.
  // On a slow machine the word that the mouse is held comes well after the fact. The game must not wait for it.
  await G(p, () => { const late = (e) => { if (!e.isTrusted) return; e.stopImmediatePropagation(); setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 5000); }; window.addEventListener('pointerlockchange', late, true); window.__onTime = () => window.removeEventListener('pointerlockchange', late, true); });
  await p.click('button[name=bu-adventure]'); check('a bar while the island is made', !!(await p.waitForSelector('.bubar, [data-builder=play]')));
  await state(p, 'play'); await shot(p, 'start');
  const c = await p.$('.builder canvas'), box = await c.boundingBox(), mx = box.x + box.width / 2, my = box.y + box.height / 2;
  const yaw = () => G(p, () => window.__builder.current.me.yaw);
  await p.mouse.move(mx, my); if (!(await G(p, () => !!document.pointerLockElement))) { await p.mouse.down(); await p.mouse.up(); } check('the picture holds the mouse', await until(p, () => !!document.pointerLockElement));
  // Some builds of the browser without a window jump about with a held mouse (hundreds of pixels to and fro, all by
  // themselves), so while it is held the movement comes from the test and the browser's own is kept from the game.
  await G(p, () => window.addEventListener('pointermove', (e) => { if (e.isTrusted && document.pointerLockElement) e.stopImmediatePropagation(); }, true));
  const y0 = await yaw(); await G(p, () => document.querySelector('.builder canvas').dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', bubbles: true, movementX: 90, movementY: 0 }))); check('the mouse looks round', await until(p, (y) => window.__builder.current.me.yaw < y - 0.05, y0));
  // Looking down in front of the feet: the left button digs, the right one builds.
  await G(p, () => { const g = window.__builder.current; g.me.pitch = -0.9; g.mobs = []; });
  await p.mouse.down(); check('the left button digs and the cube is in the hand', await until(p, () => Object.keys(window.__builder.current.inv).length > 0)); await p.mouse.up(); await G(p, () => window.__onTime());
  check('the bar shows it', !!(await p.waitForSelector('.bubar2 .buquick button.on img')));
  const put = await G(p, () => window.__builder.current.put); await p.mouse.click(mx, my, { button: 'right' }); check('the right button builds', await until(p, (n) => window.__builder.current.put === n + 1, put));
  // Walking with the letters of a Cyrillic keyboard.
  const pos = () => G(p, () => { const m = window.__builder.current.me; return [m.x, m.z]; });
  await G(p, () => { window.__builder.current.me.pitch = 0; }); const a = await pos(); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ц', code: 'KeyW', bubbles: true }))); check('W walks, also on a Cyrillic layout', await until(p, (a) => { const m = window.__builder.current.me; return Math.hypot(m.x - a[0], m.z - a[1]) > 0.8; }, a)); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ц', code: 'KeyW', bubbles: true })));
  // The bag stops the game and makes things.
  await G(p, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current; g.inv = { [m.TRUNK]: 3, [m.STONE]: 9 }; g.quick = [m.TRUNK, 0, 0, 0, 0, 0, 0, 0]; g.slot = 0; m.setCell(g.world, Math.floor(g.me.x) + 2, Math.floor(g.me.y), Math.floor(g.me.z) + 1, m.BENCH); }); await p.keyboard.press('e'); await p.waitForSelector('[data-bubag=bag]');
  check('the bag stops the game', (await p.getAttribute('.builder', 'data-builder')) === 'paused'); await p.click('button[name=bu-tab-make]'); await p.click('button[name=bu-make-planks]'); await p.click('button[name=bu-make-pick1]');
  check('planks and a pick are made', await G(p, () => { const g = window.__builder.current; return g.tools.pick === 1 && g.inv[8] === 2 && g.inv[3] === 6; })); await shot(p, 'make');
  // A thing goes to the chosen place of the bar.
  await p.click('button[name=bu-tab-bag]'); await p.click('button[name=bu-slot-5]'); await p.click('button[name=bu-item-3]'); check('a tap puts a thing into the bar', await G(p, () => { const g = window.__builder.current; return g.quick[4] === 3 && g.slot === 4 && new Set(g.quick.filter(Boolean)).size === g.quick.filter(Boolean).length; })); await shot(p, 'bag');
  await p.keyboard.press('Escape'); check('Escape closes only the bag', !(await p.$('[data-bubag]')) && !!(await p.$('.gamemodal.builder')) && !!(await state(p, 'play')));
  await p.keyboard.press('1'); check('a number key chooses', await until(p, () => document.querySelector('[name=bu-slot-1]').classList.contains('on')));
  // A chest in front: the right button opens it, a tap moves things.
  await G(p, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current, x = Math.floor(g.me.x), y = Math.floor(g.me.y), z = Math.floor(g.me.z); for (const a of [0, 1]) for (const b of [1, 2]) m.setCell(g.world, x, y + a, z - b, m.AIR); m.setCell(g.world, x, y + 1, z - 2, m.CHEST); Object.assign(g.me, { yaw: 0, pitch: 0, x: x + 0.5, z: z + 0.5 }); g.mobs = []; });
  await p.waitForTimeout(400); if (!(await G(p, () => !!document.pointerLockElement))) { await p.mouse.click(mx, my); await until(p, () => !!document.pointerLockElement); } await p.mouse.click(mx, my, { button: 'right' }); check('the right button opens a chest', !!(await p.waitForSelector('[data-bubag=chest]', { timeout: 8000 }).catch(() => null)));
  await p.click('button[name=bu-take-all]'); await p.click('button[name=bu-in-3]'); check('things go in and out', await G(p, () => { const g = window.__builder.current; return Object.keys(g.inv).length > 3 && !g.inv[3] && Object.values([...g.chests.values()][0])[0] >= 6; })); await shot(p, 'chest'); await p.click('button[name=bu-bag-close]'); await state(p, 'play');
  // Knocked out and up again.
  await G(p, () => { const g = window.__builder.current; g.points = 70; g.hp = 1; g.me.safe = 0; g.time = 0.75; g.me.y += 12; g.me.fell = g.me.y; }); await state(p, 'out'); await shot(p, 'out');
  await p.click('button[name=bu-wake]'); await state(p, 'play'); check('up again with everything', (await p.getAttribute('.builder', 'data-hp')) === '10' && (await G(p, () => window.__builder.current.tools.pick)) === 1);
  // Free building beside it, and both are there after closing.
  await p.keyboard.press('p'); await state(p, 'paused'); await p.click('button[name=bu-menu]'); await p.waitForSelector('.bumenu'); check('the menu knows the running island', /Go on: day/.test(await p.textContent('button[name=bu-adventure]')));
  await p.click('button[name=bu-free]'); await state(p, 'play'); await p.keyboard.press('e'); check('free building has every cube', (await p.$$('.bucells button')).length >= 30 && (await p.getAttribute('.builder', 'data-mode')) === 'free'); await p.keyboard.press('e'); await state(p, 'play');
  await p.keyboard.press('f'); await p.keyboard.down(' '); check('it flies', await until(p, () => { const m = window.__builder.current.me; return m.fly && !m.ground && m.y > window.__builder.current.world.start.y + 2; })); await p.keyboard.up(' '); await shot(p, 'flying');
  await p.keyboard.press('p'); await p.click('.builder button[aria-label=Close]'); await p.waitForTimeout(400); await p.goto('about:blank'); await p.goto(`${URL}/games/builder/#play`); await p.waitForSelector('[data-builder=menu]'); await p.click('button[name=bu-adventure]'); await state(p, 'play'); check('the island is kept', (await G(p, () => { const g = window.__builder.current; return g.tools.pick === 1 && g.world.edits.size >= 1; })));
  }
  }

  // On a phone.
  for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['small', { width: 360, height: 640 }], ['sideways', { width: 844, height: 390 }]].filter(([n]) => part(n))) {
    const q = await mk({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }); await shot(q, `${name}-menu`); await q.tap('button[name=bu-adventure]'); await state(q, 'play');
    const cdp = await q.context().newCDPSession(q), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
    const f = await (await q.$('.builder .gfield')).boundingBox(), P = (x, y) => [f.x + f.width * x, f.y + f.height * y], fits = await G(q, () => { const vw = innerWidth, vh = innerHeight; return [...document.querySelectorAll('.builder .buround, .buquick button, .bubagbtn, .gfield')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= vw + 1 && r.top >= 0 && r.bottom <= vh + 1; }); });
    check(`${name}: everything is on the screen`, fits); check(`${name}: the picture has the room`, f.height > viewport.height * 0.5);
    const at = () => G(q, () => { const m = window.__builder.current.me; return [m.x, m.z, m.yaw]; });
    // Two fingers at once: the left one walks, the right one looks round.
    await G(q, () => { const g = window.__builder.current; g.me.safe = 1e9; g.me.pitch = 0; g.mobs = []; }); const s0 = await at(), [lx, ly] = P(0.2, 0.8), [rx, ry] = P(0.7, 0.35);
    await touch('touchStart', [[lx, ly, 1]]); await touch('touchMove', [[lx, ly - 45, 1]]); await touch('touchStart', [[lx, ly - 45, 1], [rx, ry, 2]]); for (let i = 1; i <= 6; i++) await touch('touchMove', [[lx, ly - 45, 1], [rx + i * 6, ry, 2]]); const both = await until(q, (s) => { const m = window.__builder.current.me; return Math.hypot(m.x - s[0], m.z - s[1]) > 0.6 && m.yaw < s[2] - 0.1; }, s0); await touch('touchEnd', []);
    check(`${name}: one thumb walks while the other looks round`, both);
    // Even ground in front, whatever this island has there and however much was dug: a finger may lie long on a slow machine.
    const even = async () => { await G(q, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current, x = Math.floor(g.me.x), y = Math.floor(g.me.y + 0.01), z = Math.floor(g.me.z); for (const w of [-2, -1, 0, 1, 2]) for (const d of [0, 1, 2, 3, 4]) { m.setCell(g.world, x + w, y - 1, z - d, m.STONE); for (const u of [0, 1, 2, 3]) if (m.cell(g.world, x + w, y + u, z - d)) m.setCell(g.world, x + w, y + u, z - d, m.AIR); } g.mobs = []; Object.assign(g.me, { x: x + 0.5, y, z: z + 0.5, yaw: 0, pitch: -0.6, vy: 0 }); g.inv[8] = 9; g.quick[0] = 8; g.slot = 0; }); await q.waitForTimeout(150); };
    // Looking down: a finger held on the ground digs it, a short tap builds there.
    await even();
    await G(q, () => { const g = window.__builder.current; g.me.pitch = -0.95; g.inv = {}; g.quick.fill(0); }); await q.waitForTimeout(150); const [tx, ty] = P(0.6, 0.42);
    await touch('touchStart', [[tx, ty, 3]]); const dug = await until(q, () => Object.keys(window.__builder.current.inv).length > 0); await touch('touchEnd', []); check(`${name}: a finger held on a cube digs it`, dug);
    await even(); const n = await G(q, () => { const g = window.__builder.current; g.me.pitch = -0.95; g.inv[8] = 9; g.quick[0] = 8; g.slot = 0; return g.put; }); await q.waitForTimeout(150); await Promise.all([touch('touchStart', [[tx, ty, 4]]), touch('touchEnd', [])]); check(`${name}: a short tap builds`, await until(q, (n) => window.__builder.current.put > n, n));
    // The round buttons.
    const mid = async (s) => { const r = await (await q.$(s)).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    await even(); const inv = await G(q, () => Object.values(window.__builder.current.inv).reduce((a, b) => a + b, 0)); const [dx, dy] = await mid('button[name=bu-dig]'); await touch('touchStart', [[dx, dy, 5]]); const by = await until(q, (n) => Object.values(window.__builder.current.inv).reduce((a, b) => a + b, 0) > n, inv); await touch('touchEnd', []); check(`${name}: the Dig button digs while it is held`, by && (await until(q, () => !window.__builder.current.dig)));
    await even();
    const [bx, by2] = await mid('button[name=bu-build]'), m0 = await G(q, () => window.__builder.current.put); await touch('touchStart', [[bx, by2, 6]]); await touch('touchEnd', []); check(`${name}: the Build button builds`, await until(q, (n) => window.__builder.current.put > n, m0));
    const [jx, jy] = await mid('button[name=bu-jump]'); await touch('touchStart', [[jx, jy, 7]]); check(`${name}: it jumps`, await until(q, () => !window.__builder.current.me.ground)); await touch('touchEnd', []);
    await G(q, () => { const g = window.__builder.current; g.me.pitch = -0.1; g.inv = { 8: 9, 6: 3, 3: 14, 37: 12, 31: 2, 73: 1, 76: 1, 75: 24, 66: 7 }; g.quick = [8, 3, 37, 31, 73, 76, 0, 0]; }); await q.waitForTimeout(400); await shot(q, name); await q.tap('button[name=bu-bag]'); await q.waitForSelector('[data-bubag]'); await shot(q, `${name}-bag`); await q.tap('button[name=bu-tab-make]'); await shot(q, `${name}-make`); await q.tap('button[name=bu-bag-close]'); check(`${name}: the bag opens and closes`, !!(await state(q, 'play')));
    await q.context().close();
  }
} catch (e) { console.log('FAILED', e); ok = false; }
if (errors.length) { console.log('errors:', [...new Set(errors)].slice(0, 6)); ok = false; }
await b.close();
console.log(ok ? 'BUILDER OK' : 'BUILDER FAILED');
process.exit(ok ? 0 : 1);
