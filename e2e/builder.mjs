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
    const flat = (mode = 'adventure') => { const w = world(3, land); w.edits = new Map(); const g = m.newGame(w, mode); g.phase = 'play'; g.mobs = []; g.spawnIn = g.herd = 1e9; Object.assign(g.me, { x: 65.5, y: T + 1, z: 75.5, fell: T + 1, yaw: 0 }); return g; };
    const set = (g, x, y, z, k) => m.setCell(g.world, 65 + x, T + 1 + y, 75 + z, k), get = (g, x, y, z) => m.cell(g.world, 65 + x, T + 1 + y, 75 + z), rec = (id) => m.RECIPES.find((x) => x.id === id), put = (g, k, n = 9) => { g.bag[0] = { k, n }; g.slot = 0; };
    const has = (g, k) => m.count(g.bag, k), fill = (g, things) => { g.bag.fill(null); Object.entries(things).forEach(([k, n], i) => { g.bag[8 + i] = { k: Number(k), n }; }); }, arm = (g, t, l) => { const k = { pick: m.PICK, sword: m.SWORD, shield: m.SHIELD }[t] + l - 1; if (l) g.bag[31 - 'pick sword shield'.split(' ').indexOf(t)] = { k, n: 1, w: m.lasts(k) }; }, dropped = (g, k) => g.drops.reduce((n, d) => (d.k === k ? n + d.n : n), 0);
    const beast = (g, kind, z = -10, more = {}) => { const q = { id: 77, kind, x: 65.5, y: T + 1, z: 75.5 + z, vy: 0, ground: true, wet: false, h: 0, hp: m.MOBS[kind].hp, hurt: 9, push: [0, 0], think: 0, walk: true, t: 0, gift: 0, awake: false, ...more }; g.mobs.push(q); return q; };
    const night = (more) => { const g = flat(); g.time = 0.7; more?.(g); return g; };
    const g = flat(), dn = [0, -1, -0.001], f = [0, -0.6, -0.8];
    // Digging takes its time, and what was dug can be put back.
    const t = m.look(g, f); go(g, 0.6, { dig: true, dir: f }); const early = m.cell(g.world, t.x, t.y, t.z); go(g, 0.4, { dig: true, dir: f });
    out.dig = early === m.GRASS && m.cell(g.world, t.x, t.y, t.z) === m.AIR && has(g, m.EARTH) === 1 && m.hold(g) === m.EARTH;
    out.put = m.build(g, f, {}) && !has(g, m.EARTH) && !m.build(g, f, {}); put(g, m.STONE, 3); out.self = !m.build(g, dn, {});
    // The way from a trunk to the crystal pick: each step needs the one before it, and tools need their place.
    fill(g, { [m.TRUNK]: 12, [m.STONE]: 30, [m.COPPER]: 6, [m.COAL]: 9 }); const lv = (t) => m.tool(g, t).l; const no = (id) => m.lacks(g, rec(id)), mk = (id) => m.make(g, rec(id), {});
    out.bench = [1, 2, 3, 4, 5].every(() => mk('planks')) && mk('bench') && no('pick0') === 'bench' && (set(g, 2, 0, 2, m.BENCH), mk('pick0')) && lv('pick') === 1 && mk('pick1') && lv('pick') === 2 && no('pick3') === 'things';
    out.kiln = mk('kiln') && no('bar') === 'kiln' && (set(g, -2, 0, 2, m.KILN), mk('bar') && mk('bar') && mk('bar')) && mk('pick2') && lv('pick') === 3;
    const ore = (level, kind) => { const q = flat(); arm(q, 'pick', level); set(q, 0, 1, -2, kind); return go(q, 3, { dig: true, dir: [0, 0, -1] }, (o) => o.dug).dug === kind && q; };
    out.ores = !ore(0, m.COAL_ORE) && has(ore(1, m.COAL_ORE), m.COAL) === 1 && !ore(1, m.COPPER_ORE) && has(ore(2, m.COPPER_ORE), m.COPPER) === 1 && !ore(2, m.CRYSTAL) && has(ore(3, m.CRYSTAL), m.CRYSTAL) === 1 && !ore(3, m.SUN_ORE) && has(ore(4, m.SUN_ORE), m.SUN) === 1;
    // The harder a thing, the longer it takes, with every pick; a better pick is always quicker.
    const hard = [m.LEAVES, m.EARTH, m.TRUNK, m.STONE, m.COAL_ORE, m.COPPER_ORE, m.CRYSTAL, m.SUN_ORE]; out.times = [0, 1, 2, 3, 4].every((l) => { const t = hard.map((k) => m.digTime(k, l)).filter(Boolean); return t.every((v, i) => !i || v > t[i - 1]); }) && hard.every((k) => [1, 2, 3, 4].every((l) => !m.digTime(k, l - 1) || m.digTime(k, l) < m.digTime(k, l - 1))) && m.digTime(m.TRUNK, 0) >= 2;
    // Bare hands break stone and get nothing, and the game says why; the wooden pick gets it.
    const by = (level) => { const q = flat(); arm(q, 'pick', level); set(q, 0, 1, -2, m.STONE); return [q, go(q, 8, { dig: true, dir: [0, 0, -1] }, (o) => o.dug)]; }, [bh, bo] = by(0), [ph, po] = by(1); out.barehands = bo.dug === m.STONE && !has(bh, m.STONE) && /wooden pick/.test(bo.says) && has(ph, m.STONE) === 1 && !po.says;
    // Picks wear out: the last cube, then it is gone; earth costs nothing; better ones last longer. In Free building nothing wears.
    ph.bag[31].w = 1; set(ph, 0, 0, -2, m.EARTH); go(ph, 2, { dig: true, dir: [0, -0.4, -0.9] }, (o) => o.dug); const still1 = ph.bag[31]?.w === 1; set(ph, 0, 1, -2, m.STONE); const br = go(ph, 8, { dig: true, dir: [0, 0, -1] }, (o) => o.dug); out.wear = still1 && br.broke === m.PICK && !ph.bag[31] && has(ph, m.STONE) === 2 && m.LASTS.pick.every((v, i, a) => !i || v > a[i - 1]); const [fq] = [flat('free')]; set(fq, 0, 1, -2, m.STONE); out.wear = out.wear && !go(fq, 1, { dig: true, dir: [0, 0, -1] }, (o) => o.dug).broke;
    // The places of the bag: to their like, into an empty place, half of it, and two change places; full stacks go on in the next place.
    const bg = flat(), B = bg.bag; B[8] = { k: m.STONE, n: 90 }; B[9] = { k: m.STONE, n: 20 }; B[10] = { k: m.PLANKS, n: 7 }; const a1 = m.shift(B, 9, B, 8), a2 = m.shift(B, 10, B, 11, 4), a3 = m.shift(B, 8, B, 10), a4 = m.shift(B, 8, B, 10, 1); out.bag = a1 === 9 && B[9].n === 11 && a2 === 4 && B[11].n === 4 && a3 === 99 && B[8].k === m.PLANKS && B[10].k === m.STONE && a4 === 0; m.send(bg, B, 10); out.bag = out.bag && B[0].k === m.STONE && B[0].n === 99 && !B[10];
    // Thrown out, it lies there and does not come straight back; walked over, it is in the bag again. A full bag leaves it lying.
    const th = flat(); put(th, m.STONE, 5); m.toss(th, th.bag, 0); const t1 = has(th, m.STONE) === 4 && dropped(th, m.STONE) === 1; go(th, 1.5); const away = Math.hypot(th.drops[0].x - th.me.x, th.drops[0].z - th.me.z), t2 = th.drops.length === 1 && th.drops[0].ground && away > 1.5; const got = go(th, 3, { ahead: 1 }); const t3 = !th.drops.length && has(th, m.STONE) === 5 && got.got === m.STONE; m.toss(th, th.bag, 0, Infinity); th.bag.fill(null).forEach((_, i) => { th.bag[i] = { k: m.EARTH, n: 99 }; }); th.drops.forEach((d) => { d.x = th.me.x; d.z = th.me.z; }); go(th, 3); out.throw = t1 && t2 && t3 && dropped(th, m.STONE) === 5;
    out.recipes = m.RECIPES.every((x) => x.needs.every(([k]) => m.NAMES[k]) && m.NAMES[x.gives]) && m.ORDER.every((k) => m.NAMES[k]);
    // Walking: up one cube by itself, not up two; a long fall hurts, jelly throws one back up instead.
    const h = flat(); for (let x = -5; x < 5; x++) { set(h, x, 0, -3, m.STONE); for (const y of [0, 1, 2]) set(h, x, y, -7, m.STONE); } go(h, 5, { ahead: 1 }); out.walk = h.me.z < 70 && h.me.z > 69.2;
    const fl = flat(); fl.me.y += 9; fl.me.fell = fl.me.y; out.fall = go(fl, 3).hurt && fl.hp < 16 && fl.hp >= 1; const je = flat(); set(je, 0, -1, 0, m.JELLY); je.me.y += 9; je.me.fell = je.me.y; const ja = go(je, 3); out.jelly = !!ja.bounce && !ja.hurt;
    // A rope grows downwards and is climbed.
    const ro = flat(); set(ro, 0, 5, -1, m.STONE); put(ro, m.ROPE, 9); set(ro, 0, 4, -1, m.ROPE); for (let i = 0; i < 4; i++) m.build(ro, [0, 2.9 / 3.1, -1 / 3.1], {}); out.rope = get(ro, 0, 3, -1) === m.ROPE && get(ro, 0, 0, -1) === m.ROPE; ro.me.z = 74.5; go(ro, 1, { jump: true }); const up = ro.me.y; go(ro, 6, { down: true }); out.climb = up > T + 3 && ro.me.y < T + 1.1 && ro.hp === 16;
    // The sea runs into a hole beside it, and no further than its level.
    const s = flat(); for (let x = 70; x < 74; x++) for (let y = 13; y <= T; y++) m.setCell(s.world, x, y, 75, m.AIR); let sx = 70; while (m.cell(s.world, sx, m.SEA, 75) !== m.WATER && sx < m.SIZE - 1) m.setCell(s.world, sx++, m.SEA, 75, m.AIR); out.sea = m.cell(s.world, 71, m.SEA, 75) === m.WATER && m.cell(s.world, 71, m.SEA + 1, 75) === m.AIR;
    // Hunger: food goes slowly, eating helps, hearts come back only to who has eaten, and nobody starves to the end.
    const e = flat(); e.hp = 6; e.food = 9; go(e, 40); const healed = e.hp; put(e, m.APPLE, 1); const ate = {}; m.build(e, [0, 0, -1], ate); out.food = healed >= 12 && ate.ate && !has(e, m.APPLE) && e.food > 9; const st = flat(); st.food = 0; go(st, 150); out.starve = st.hp === 3 && st.phase === 'play'; const hu = flat(); hu.food = 5.05; out.hungry = !!go(hu, 4).hungry && hu.food > 4.8;
    // Under water the air runs out, and then it hurts; coming up in time does no harm; in Free building one can stay.
    const pool = (mode) => { const q = flat(mode); for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) for (let y = 0; y < 4; y++) q.world.cells[m.at(65 + x, T + 1 + y, 75 + z)] = m.WATER; return q; }, dr = pool(), d1 = go(dr, 15), safe1 = dr.hp === 16 && !!d1.gasp, d2 = go(dr, 25, still, (o) => o.out), up1 = pool(); go(up1, 12); go(up1, 4, { jump: true }); const fr1 = pool('free'); go(fr1, 60); out.drown = safe1 && !!d2.out && up1.hp === 16 && up1.me.air > 10 && fr1.hp === 16;
    // A door: two cells high, closed to monsters and to oneself, open after one use, gone in one piece.
    const d = flat(); put(d, m.DOOR_X, 1); const at2 = [0, -0.5, -0.86]; m.build(d, at2, {}); const dz = [-1, -2, -3].find((z) => m.isDoor(get(d, 0, 0, z))); const two = get(d, 0, 1, dz) === m.DOOR_X && get(d, 0, 0, dz) === m.DOOR_X; for (const x of [-1, 1]) for (const y of [0, 1]) set(d, x, y, dz, m.STONE); go(d, 1.5, { ahead: 1 }); const shut = d.me.z > 75 + dz + 1; const dd = {}; m.build(d, [0, 0, -1], dd); go(d, 1.5, { ahead: 1 }); out.door = two && shut && !!dd.door && d.me.z < 75 + dz; Object.assign(d.me, { z: 77.5 }); go(d, 4, { dig: true, dir: [0, -0.1, -1] }, (o) => o.dug); out.doorgone = !m.isDoor(get(d, 0, 0, dz)) && !m.isDoor(get(d, 0, 1, dz)) && has(d, m.DOOR_X) === 1;
    // Planting: seeds grow to carrots, a sapling to a tree.
    const p = flat(); put(p, m.SEEDS, 1); m.build(p, f, {}); const [pi] = p.growing.keys(); go(p, 125); out.garden = p.world.cells[pi] === m.CROP; go(p, 1, { dig: true, dir: f }, (o) => o.dug); out.carrots = has(p, m.CARROT) >= 2 && has(p, m.SEEDS) >= 1; const tr = flat(); put(tr, m.SAPLING, 1); m.build(tr, [0, -0.35, -0.93], {}); const [ti] = tr.growing.keys(); go(tr, 185); out.sapling = tr.world.cells[ti] === m.TRUNK && tr.world.cells.reduce((n, k, i) => n + (k === m.LEAVES && base.cells[i] !== k ? 1 : 0), 0) > 10;
    // A chest keeps things; the old ones have something in them; digging a chest gives all of it back.
    const c = flat(); put(c, m.CHEST, 1); c.bag[9] = { k: m.COAL, n: 5 }; m.build(c, f, {}); const co = {}; m.build(c, f, co); m.send(c, c.bag, 9, c.chests.get(co.chest)); const inside = m.count(c.chests.get(co.chest), m.COAL) === 5 && !has(c, m.COAL); const oldOne = w2.cells.indexOf(m.CHEST), og = m.newGame(w2, 'adventure'), loot = m.inChest(og, oldOne, {}); go(c, 4, { dig: true, dir: f }, (o) => o.dug); out.chest = co.open === 'chest' && inside && has(c, m.COAL) === 5 && has(c, m.CHEST) === 1 && loot.filter(Boolean).length >= 2;
    // Animals: wool and eggs to who is kind to them, and again only after a while. Hit, they run; beaten, they leave something, and new ones come.
    const an = flat(), sheep = beast(an, 'sheep', -2, { think: 99, walk: false }); m.build(an, [0, -0.45, -0.9], {}); m.build(an, [0, -0.45, -0.9], {}); out.sheep = has(an, m.WOOL) === 2 && sheep.hp === 5;
    out.animals = ['hen', 'sheep', 'penguin'].every((kind) => { const q = flat(), b = beast(q, kind, -2, { think: 99, walk: false }), dir = [0, (0.4 - 1.52) / 2.3, -2 / 2.3]; const h1 = go(q, 0.1, { dig: true, dir }); go(q, 2.5); const ran = b.hp === m.MOBS[kind].hp - 1 && h1.squeak && Math.hypot(b.x - q.me.x, b.z - q.me.z) > 5; let n = 1; while (q.mobs.includes(b) && n < 20) { Object.assign(b, { x: 65.5, z: 73.5, y: T + 1, hurt: 1, vy: 0, push: [0, 0] }); go(q, 0.02, { dig: true, dir }); n++; } const left = q.drops.map((d) => d.k); return ran && n === m.MOBS[kind].hp && q.hp === 16 && left.includes(kind === 'penguin' ? m.FISH : m.MEAT) && (kind !== 'hen' || left.includes(m.FEATHER)); });
    const herd = m.newGame(world(11), 'adventure'); herd.phase = 'play'; herd.mobs = []; let hz = 3; const hr = () => { hz = (Math.imul(hz, 1664525) + 1013904223) >>> 0; return hz / 2 ** 32; }; for (let i = 0; i < 6; i++) { herd.herd = 0; m.run(herd, m.STEP + 1e-9, still, hr, {}); } out.herd = herd.mobs.filter((q) => !m.MOBS[q.kind].bad).length >= 3;
    // Mushrooms stand on earth or grass only, and can be planted nowhere else.
    out.mushrooms = [w2, world(4711)].every((q) => { let n = 0; for (let i = m.SIZE * m.SIZE; i < q.cells.length; i++) if (q.cells[i] === m.MUSHROOM) { n++; if (![m.EARTH, m.GRASS].includes(q.cells[i - m.SIZE * m.SIZE])) return false; } return n > 20; }); const mu = flat(); put(mu, m.MUSHROOM, 2); set(mu, 0, -1, -2, m.STONE); const onRock = {}, d3 = [0, -1.52 / 2.512, -2 / 2.512]; out.mushrooms = out.mushrooms && !m.build(mu, d3, onRock) && /earth/.test(onRock.says) && (set(mu, 0, -1, -2, m.EARTH), m.build(mu, d3, {}));
    // Each monster hurts somebody who just stands there; none comes into the light or through a wall.
    const bad = Object.keys(m.MOBS).filter((k) => m.MOBS[k].bad); out.monsters = bad.length === 6;
    for (const kind of bad) { const q = night(); beast(q, kind, -7, { awake: true }); if (kind === 'flit') q.mobs[0].y += 3; if (!go(q, 40, still, (o) => o.hurt).hurt) out.monsters = `${kind} never hurts`; }
    out.light = out.light && ['grumble', 'sproing', 'rockling'].every((kind) => { const q = night((g) => { set(g, 0, 0, -1, m.LAMP); }); beast(q, kind, -14, { awake: true }); return !go(q, 25).hurt; });
    out.wall = ['grumble', 'sproing', 'flit', 'puffcap', 'king'].every((kind) => { const q = night((g) => { for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) for (let y = 0; y < 4; y++) if (Math.abs(x) === 2 || Math.abs(z) === 2 || y === 3) set(g, x, y, z, m.PLANKS); }); beast(q, kind, -8); return !go(q, 25).hurt; });
    // Fighting: bare hands need four blows for a Grumble, the best sword one; a shield softens; the sling reaches far.
    const fight = (kind, sword) => { const q = night(); arm(q, 'sword', sword); q.me.safe = 1e9; let n = 0; const b = beast(q, kind, -1.6, { think: 1e9, walk: false }); while (q.mobs.includes(b) && n < 60) { Object.assign(b, { x: 65.5, z: 73.7, y: T + 1, hurt: 1, vy: 0, push: [0, 0] }); if (go(q, 0.02, { dig: true, dir: [0, -0.45, -0.9] }).hit) n++; } return [n, q]; };
    const [n0, q0] = fight('grumble', 0), [n3] = fight('grumble', 3), [nk, qk] = fight('king', 3); out.sword = n0 === 4 && n3 === 1 && dropped(q0, m.DUST) === 1; out.king = nk >= 7 && nk <= 9 && qk.points >= 300 && dropped(qk, m.SUN) === 2 && !!(qk.goal & (1 << 18));
    const sh = night(); arm(sh, 'shield', 2); beast(sh, 'king', -4); go(sh, 20, still, (o) => o.hurt); out.shield = sh.hp === 14 && sh.bag[29].w === m.lasts(m.SHIELD + 1) - 1; const sl = night(); put(sl, m.SLING, 1); sl.bag[9] = { k: m.PEBBLES, n: 5 }; const far = beast(sl, 'grumble', -9, { think: 99, walk: false }); m.build(sl, [0, -0.05, -1], {}); go(sl, 1); out.sling = far.hp === 2 && has(sl, m.PEBBLES) === 4;
    // They come by themselves at night, the King in the fifth; in a dark cave also by day; the morning sun ends them.
    const come = (g, sec) => { let z = 9; const rnd = () => { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; return z / 2 ** 32; }; const seen = new Set(); g.spawnIn = 0; g.me.safe = 1e9; for (let t = 0; t < sec; t += m.STEP) { m.run(g, m.STEP + 1e-9, still, rnd, {}); g.mobs.forEach((q) => seen.add(q.kind)); } return [...seen]; };
    const c1 = come(night(), 40), c5 = come(night((g) => { g.day = 5; }), 60), cd = come(flat(), 30); out.come = c1.length === 1 && c1[0] === 'grumble' && c5.includes('king') && !cd.length || JSON.stringify([c1, c5, cd]);
    const cv = flat(); for (let x = -14; x < 15; x++) for (let z = -14; z < 15; z++) for (let y = -8; y < -4; y++) cv.world.cells[m.at(65 + x, T + 1 + y, 75 + z)] = m.AIR; set(cv, 0, -9, 0, m.STONE); cv.me.y = T - 7; cv.me.fell = cv.me.y; out.cave = come(cv, 60).length > 0; const dawn = night(); beast(dawn, 'grumble', -20); dawn.time = 0.95; const da = go(dawn, 24); out.dawn = !dawn.mobs.length && !!da.popped;
    // A bed: not by day, home from now on, and the night is over.
    const bd = flat(); put(bd, m.BED, 1); m.build(bd, f, {}); const b1 = {}, b2 = {}; m.build(bd, f, b1); bd.time = 0.75; m.build(bd, f, b2); out.bed = !!b1.says && !b1.slept && !!b2.slept && !m.isNight(bd.time) && bd.day === 2 && bd.bed;
    // Knocked out: the next morning at home, with everything, only the points begin again.
    bd.time = 0.7; bd.hp = 1; bd.points = 50; bd.me.x += 9; beast(bd, 'grumble', -3); const oa = go(bd, 15, still, (x) => x.out), was = bd.phase; m.wake(bd); out.out = !!oa.out && was === 'out' && bd.phase === 'play' && bd.hp === 16 && bd.points === 0 && !m.isNight(bd.time) && Math.hypot(bd.me.x - 65.5, bd.me.z - 75.5) < 4;
    // Free building: no hurt, no monsters, flying.
    const fr = flat('free'); fr.spawnIn = 0; fr.time = 0.7; fr.me.fly = true; go(fr, 2, { jump: true }); out.free = fr.me.y > T + 10 && !fr.mobs.length; fr.me.fly = false; go(fr, 4); out.free = out.free && fr.hp === 16 && m.CUBES.length > 30;
    // What is kept comes back as it was, and a damaged copy does no harm.
    const q = world(5), kg = m.newGame(q, 'adventure'); kg.phase = 'play'; m.setCell(q, 50, 40, 60, m.CHEST); kg.chests.set(m.at(50, 40, 60), [null, { k: m.BAR, n: 4 }, ...new Array(22).fill(null)]); Object.assign(kg, { slot: 2, day: 4, points: 321, hp: 7, food: 6.5 }); kg.bag[2] = { k: m.PLANKS, n: 9 }; kg.bag[20] = { k: m.PICK + 1, n: 1, w: 33 }; m.toss(kg, kg.bag, 2, 2); const kept = JSON.parse(JSON.stringify(m.keep(kg))), back = m.resume(world(kept.seed, m.editsOf(kept)), 'adventure', kept);
    out.kept = back.world.cells.every((c, i) => c === q.cells[i]) && m.hold(back) === m.PLANKS && back.bag[2].n === 7 && back.bag[20].w === 33 && dropped(back, m.PLANKS) === 2 && back.day === 4 && back.points === 321 && back.hp === 7 && back.food === 6.5 && back.chests.get(m.at(50, 40, 60))[1].n === 4 && m.editsOf({ ...kept, edits: '%%%' }).size === 0 && !m.isKept({ seed: 'x' });
    // A world from before 1.273: one number for each kind, tools beside the bag, hearts and food up to ten. Nothing of it is lost.
    const all = Object.fromEntries(m.ORDER.map((k) => [k, 150])), { bag: _1, drops: _2, ...rest } = kept, older = { ...rest, inv: all, quick: [m.PLANKS, 0, m.APPLE, 0, 0, 0, 0, 0], tools: [2, 1, 2], hp: 5, food: 10, chests: [[m.at(50, 40, 60), { [m.BAR]: 400, [m.SUN]: 3 }]] }, o1 = m.resume(world(kept.seed, m.editsOf(kept)), 'adventure', older);
    out.older = m.ORDER.every((k) => has(o1, k) === 150) && o1.bag[0].k === m.PLANKS && o1.bag[2].k === m.APPLE && o1.bag.every((x) => !x || x.n <= 99) && m.tool(o1, 'pick').l === 3 && m.tool(o1, 'sword').l === 1 && m.tool(o1, 'shield').l === 2 && o1.hp === 8 && o1.food === 16 && m.count(o1.chests.get(m.at(50, 40, 60)), m.BAR) === 400; const small = m.resume(world(kept.seed), 'adventure', { ...older, inv: { [m.STONE]: 5 } }); out.older = out.older && small.bag.length === 32; const of = m.resume(world(kept.seed), 'free', { ...older, inv: {}, quick: [m.LAMP, 0, m.RED, 0, 0, 0, 0, 0] }); out.older = out.older && of.bag[0].k === m.LAMP && of.bag[2].k === m.RED;
    {
    // Islands from before the boat are made as they always were: these sums may never change.
    const make = (seed, edits, isle, made) => { const it = m.makeWorld(seed, edits, isle, made); let q; do q = it.next(); while (!q.done); return q.value; }, sum = (c) => { let h = 0x811c9dc5; for (let i = 0; i < c.length; i++) h = Math.imul(h ^ c[i], 0x01000193) >>> 0; return h; };
    out.before = sum(make(3, undefined, [0, 0], 1).cells) === 807205912 && sum(make(11, undefined, [0, 0], 1).cells) === 988695185;
    // Every kind of island, with its buildings: one can stand there, get at the chests, and has the wood for another boat.
    out.chart = true; const kinds = new Set(), finds = new Set(); const S = m.SIZE, L = S * S;
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) {
      const w = make(77, undefined, [x, z]), c = w.cells, reached = new Uint8Array(c.length), q = [], go2 = (i) => { if (i >= 0 && i < c.length && !reached[i] && (!m.isSolid(c[i]) || m.isDoor(c[i]))) { reached[i] = 1; q.push(i); } }; kinds.add(w.kind);
      for (let i = c.length - L; i < c.length; i++) go2(i); while (q.length) { const i = q.pop(), X = i % S, Z = Math.floor(i / S) % S; go2(i + L); go2(i - L); if (X) go2(i - 1); if (X < S - 1) go2(i + 1); if (Z) go2(i - S); if (Z < S - 1) go2(i + S); }
      let shut = ''; for (const [i, f] of w.finds) { finds.add(f); if (f !== 'stones' && c[i] === m.CHEST && ![L, -L, 1, -1, S, -S].some((d) => reached[i + d])) shut = f; }
      const g = m.newGame(w, 'adventure'); g.phase = 'play'; g.mobs = []; go(g, 1); let wood = 0; for (const k of c) if (k === m.TRUNK) wood++;
      if (shut || w.finds.size < 4 || wood < 60 || !g.me.ground || g.hp < 16) out.chart = `${w.kind}: ${shut} ${w.finds.size} ${wood} ${g.me.ground} ${g.hp}`;
    }
    if (kinds.size !== 9 || finds.size !== 14) out.chart = `${[...kinds]} ${[...finds]}`;
    // The boat: put on the sea, got into, rowed out until the next island is near, and everything on both islands stays.
    const sea = (g) => { const w = g.world, x = Math.floor(w.start.x); let z = Math.floor(w.start.z); while (m.cell(w, x, m.SEA, z) !== m.WATER || m.cell(w, x, m.SEA, z + 3) !== m.WATER) z++; Object.assign(g.me, { x: x + 0.5, y: m.SEA + 1, z: z - 0.4, yaw: Math.PI, vy: 0 }); }, b1 = m.newGame(make(77), 'adventure'); b1.phase = 'play'; b1.mobs = []; b1.spawnIn = 1e9; sea(b1); put(b1, m.BOAT, 1);
    const dry = {}; m.build(b1, [0, 0.4, -0.9], dry); const o1b = {}; m.build(b1, [0, -0.5, 0.86], o1b); const bo = b1.boats[0], to = [bo.x - b1.me.x, m.SEA + 1.1 - b1.me.y - m.EYE, bo.z - b1.me.z], far = Math.hypot(...to), o2b = {}; m.build(b1, to.map((v) => v / far), o2b);
    const put1 = m.at(70, 40, 70); m.setCell(b1.world, 70, 40, 70, m.GOLD); b1.home = { x: 1, y: 1, z: 1 };
    const trip = go(b1, 40, { ahead: 1 }, (o) => o.sail); out.boat = !!dry.says && !dry.put && o1b.put === m.BOAT && !b1.bag[0] && !!o2b.aboard && trip.sail?.join() === '0,1' && b1.me.boat === bo || JSON.stringify([dry, o1b, o2b, trip, b1.me.z]);
    const next = m.isleOf({ isle: [0, 1] }), o3b = {}, fresh1 = m.arrive(b1, make(77, m.waits(b1, next), next), 0, 1, o3b); go(b1, 1); const there = b1.world.kind === m.isleAt(77, 0, 1) && b1.me.z < 0 && b1.boats.length === 1 && fresh1 && o3b.goal === 20 && b1.points >= 70;
    const land2 = go(b1, 30, { ahead: 1 }, (o) => o.land); const o4b = go(b1, 0.1, { jump: true }); go(b1, 1.5); const dryFeet = !!o4b.ashore && !b1.me.boat && b1.boats.length === 1;
    m.setCell(b1.world, 60, 41, 60, m.VASE); const saved = JSON.parse(JSON.stringify(m.keep(b1))), again1 = m.resume(make(saved.seed, m.editsOf(saved), m.isleOf(saved), saved.v), 'adventure', saved), same2 = again1.world.cells.every((c, i) => c === b1.world.cells[i]) && again1.boats.length === 1 && Object.keys(again1.others).join() === '0,0';
    again1.phase = 'out'; again1.hp = 0; m.wake(again1); go(again1, 1); const woke = again1.me.ground && again1.me.y > m.SEA && again1.world.kind === b1.world.kind;
    m.arrive(again1, make(77, m.waits(again1, [0, 0]), [0, 0]), 0, -1, {}); const backHome = again1.world.cells[put1] === m.GOLD && Object.keys(again1.others).join() === '0,1';
    out.sailing = there && !!land2.land && dryFeet && same2 && woke && backHome || JSON.stringify([there, land2, dryFeet, same2, woke, backHome]);
    // At the edge of the chart there is only sea; a boat can be taken up again; embers burn; every building has its own things.
    const edge = m.newGame(make(77, undefined, [m.CHART, 0]), 'free'); edge.phase = 'play'; Object.assign(edge.me, { x: S + 30, y: 30, z: 70, fly: true, yaw: -Math.PI / 2 }); const end = go(edge, 3, { ahead: 1 }); out.edge = !end.sail && /chart ends/.test(end.says ?? '');
    const up = m.newGame(make(77), 'adventure'); up.phase = 'play'; up.mobs = []; up.spawnIn = 1e9; sea(up); put(up, m.BOAT, 1); m.build(up, [0, -0.5, 0.86], {}); const u = up.boats[0], ud = [u.x - up.me.x, m.SEA + 1.1 - up.me.y - m.EYE, u.z - up.me.z], ul = Math.hypot(...ud); go(up, 1.2, { dig: true, dir: ud.map((v) => v / ul) }); out.taken = up.boats.length === 0 && has(up, m.BOAT) === 1;
    const hot = flat(); set(hot, 0, -1, 0, m.EMBER); go(hot, 0.5); out.ember = hot.hp < 16;
    const vill = make(77, undefined, [0, 1]), vg = m.newGame(vill, 'adventure'), loot = [...vill.finds.keys()].filter((i) => vill.cells[i] === m.CHEST).map((i) => m.inChest(vg, i, {}).filter(Boolean).map((q) => q.k).join()); out.finds = loot.every((l) => l) && new Set(loot).size > 2;
    }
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
  await p.mouse.down(); check('the left button digs and the cube is in the hand', await until(p, () => window.__builder.current.bag.some(Boolean))); await p.mouse.up(); await G(p, () => window.__onTime());
  check('the bar shows it', !!(await p.waitForSelector('.bubar2 .buquick button.on img')));
  const put = await G(p, () => window.__builder.current.put); await p.mouse.click(mx, my, { button: 'right' }); check('the right button builds', await until(p, (n) => window.__builder.current.put === n + 1, put));
  // Walking with the letters of a Cyrillic keyboard.
  const pos = () => G(p, () => { const m = window.__builder.current.me; return [m.x, m.z]; });
  await G(p, () => { window.__builder.current.me.pitch = 0; }); const a = await pos(); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ц', code: 'KeyW', bubbles: true }))); check('W walks, also on a Cyrillic layout', await until(p, (a) => { const m = window.__builder.current.me; return Math.hypot(m.x - a[0], m.z - a[1]) > 0.8; }, a)); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ц', code: 'KeyW', bubbles: true })));
  // Q throws one out of the hand.
  await G(p, () => { const g = window.__builder.current; g.bag.fill(null); g.bag[0] = { k: 3, n: 5 }; g.slot = 0; g.drops = []; }); await p.keyboard.press('q'); check('Q throws one out', await until(p, () => { const g = window.__builder.current; return g.bag[0].n === 4 && g.drops.length === 1; }));
  // The bag stops the game and makes things.
  const bag = (i) => G(p, (i) => { const s = window.__builder.current.bag[i]; return s && [s.k, s.n]; }, i), is = async (i, k, n) => { const s = await bag(i); return k ? s?.[0] === k && s[1] === n : !s; }, mid = async (sel) => { const r = await (await p.$(sel)).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  await G(p, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current; g.drops = []; g.bag.fill(null); g.bag[0] = { k: m.TRUNK, n: 3 }; g.bag[8] = { k: m.STONE, n: 9 }; g.slot = 0; m.setCell(g.world, Math.floor(g.me.x) + 2, Math.floor(g.me.y), Math.floor(g.me.z) + 1, m.BENCH); }); await p.keyboard.press('e'); await p.waitForSelector('[data-bubag=bag]');
  check('the bag stops the game', (await p.getAttribute('.builder', 'data-builder')) === 'paused'); await p.click('button[name=bu-make-planks]'); await p.click('button[name=bu-do-make]'); await p.click('button[name=bu-do-make]'); await p.click('button[name=bu-make-pick0]'); await p.click('button[name=bu-do-make]');
  check('planks and a pick are made', await G(p, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current; return m.tool(g, 'pick').l === 1 && m.count(g.bag, m.PLANKS) === 3 && m.count(g.bag, m.TRUNK) === 1; })); await shot(p, 'make');
  // Things are moved about: with two clicks, by dragging, half of them with the right button, all of them with Shift, one with Q, and out of the window.
  await p.click('button[name=bu-cell-9]'); await p.click('button[name=bu-place-5]'); check('two clicks move a stack', (await is(4, 3, 9)) && (await is(8)));
  const drag = async (from, to) => { await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 }); await p.mouse.move(...to, { steps: 3 }); }; await drag(await mid('button[name=bu-place-5]'), await mid('button[name=bu-cell-20]')); check('what is dragged goes with the mouse', !!(await p.$('.bughost.on img'))); await shot(p, 'bag'); await p.mouse.up(); check('dragging moves a stack', (await is(19, 3, 9)) && (await is(4)));
  await p.click('button[name=bu-cell-20]', { button: 'right' }); await p.click('button[name=bu-cell-21]'); check('the right button takes half', (await is(19, 3, 4)) && (await is(20, 3, 5)));
  await p.click('button[name=bu-cell-21]', { modifiers: ['Shift'] }); check('Shift sends it to the bar', (await is(20)) && (await G(p, () => window.__builder.current.bag.slice(0, 8).some((s) => s?.k === 3 && s.n === 5))));
  await p.hover('button[name=bu-cell-20]'); await p.keyboard.press('q'); check('Q throws one out of the bag', (await is(19, 3, 3)) && (await G(p, () => window.__builder.current.drops.length === 1)));
  const card = await (await p.$('.bucard')).boundingBox(); await drag(await mid('button[name=bu-cell-20]'), [card.x - 60, card.y + 200]); await p.mouse.up(); check('dragged out of the window it is thrown out', (await is(19)) && !!(await p.$('[data-bubag]')) && (await G(p, () => window.__builder.current.drops.length === 2)));
  await p.keyboard.press('Escape'); check('Escape closes only the bag', !(await p.$('[data-bubag]')) && !!(await p.$('.gamemodal.builder')) && !!(await state(p, 'play')));
  await p.keyboard.press('1'); check('a number key chooses', await until(p, () => document.querySelector('[name=bu-slot-1]').classList.contains('on')));
  // A chest in front: the right button opens it, a tap moves things.
  await G(p, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current, x = Math.floor(g.me.x), y = Math.round(g.me.y), z = Math.floor(g.me.z); for (const b of [0, 1, 2]) { m.setCell(g.world, x, y - 1, z - b, m.STONE); for (const a of [0, 1]) m.setCell(g.world, x, y + a, z - b, m.AIR); } m.setCell(g.world, x, y + 1, z - 2, m.CHEST); Object.assign(g.me, { yaw: 0, pitch: 0, x: x + 0.5, y, z: z + 0.5 }); g.mobs = []; });
  await p.waitForTimeout(400); if (!(await G(p, () => !!document.pointerLockElement))) { await p.mouse.click(mx, my); await until(p, () => !!document.pointerLockElement); } await p.mouse.click(mx, my, { button: 'right' }); check('the right button opens a chest', !!(await p.waitForSelector('[data-bubag=chest]', { timeout: 8000 }).catch(() => null)));
  await p.click('button[name=bu-box-1]'); await p.click('button[name=bu-cell-32]'); const one = await G(p, () => { const g = window.__builder.current; return !!g.bag[31] && ![...g.chests.values()][0][0]; }); await p.click('button[name=bu-take-all]'); const none = await G(p, () => ![...window.__builder.current.chests.values()][0].some(Boolean)); await p.click('button[name=bu-cell-32]', { modifiers: ['Shift'] }); check('things go in and out', one && none && (await G(p, () => { const g = window.__builder.current; return !g.bag[31] && [...g.chests.values()][0].filter(Boolean).length === 1; }))); await shot(p, 'chest'); await p.click('button[name=bu-bag-close]'); await state(p, 'play');
  // Knocked out and up again.
  await G(p, () => { const g = window.__builder.current; g.points = 70; g.hp = 1; g.me.safe = 0; g.time = 0.75; g.me.y += 12; g.me.fell = g.me.y; }); await state(p, 'out'); await shot(p, 'out');
  await p.click('button[name=bu-wake]'); await state(p, 'play'); check('up again with everything', (await p.getAttribute('.builder', 'data-hp')) === '16' && (await G(p, () => window.__builder.current.bag.some((s) => s?.k === 90))));
  // The picture fills the window, and U asks for the full screen.
  const f1 = await (await p.$('.builder .gfield')).boundingBox(); check('the picture is the whole window', f1.x === 0 && f1.y === 0 && f1.width === 1280 && f1.height === 860); await p.keyboard.press('u'); check('U: full screen', !!(await p.waitForSelector('.gfull', { timeout: 5000 }).catch(() => null))); await p.keyboard.press('u');
  // Free building beside it, and both are there after closing.
  await p.keyboard.press('p'); await state(p, 'paused'); await p.click('button[name=bu-menu]'); await p.waitForSelector('.bumenu'); check('the menu knows the running island', /Go on: day/.test(await p.textContent('button[name=bu-adventure]')));
  await p.click('button[name=bu-free]'); await state(p, 'play'); await p.keyboard.press('e'); check('free building has every cube', (await p.$$('.buspots.all button')).length >= 30 && (await p.click('button[name=bu-item-14]'), await p.click('button[name=bu-place-3]'), await is(2, 14, 1)) && (await p.getAttribute('.builder', 'data-mode')) === 'free'); await p.keyboard.press('e'); await state(p, 'play');
  await p.keyboard.press('f'); await p.keyboard.down(' '); check('it flies', await until(p, () => { const m = window.__builder.current.me; return m.fly && !m.ground && m.y > window.__builder.current.world.start.y + 2; })); await p.keyboard.up(' '); await shot(p, 'flying');
  // Over the sea to the next island, flying, and the chart in the corner.
  await G(p, () => { const g = window.__builder.current; g.me.fly = true; Object.assign(g.me, { x: 72, y: 32, z: 175, yaw: Math.PI }); }); check('the chart shows on the sea', await until(p, () => !!document.querySelector('[data-buchart="0,0"]')));
  const bar = until(p, () => /Sailing/.test(document.querySelector('[data-buload] .bubar')?.textContent ?? '')); await p.keyboard.down('w'); check('the next island is made on the way', await bar); await state(p, 'play'); await p.keyboard.up('w');
  check('another island', await until(p, () => { const g = window.__builder.current; return g.world.isle.join() === '0,1' && g.others['0,0'] && document.querySelector('[data-buchart="0,1"]'); })); await shot(p, 'e2e-isle');
  await p.keyboard.press('p'); await p.click('.builder button[aria-label=Close]'); await p.waitForTimeout(400); await p.goto('about:blank'); await p.goto(`${URL}/games/builder/#play`); await p.waitForSelector('[data-builder=menu]'); await p.click('button[name=bu-adventure]'); await state(p, 'play'); check('the island is kept', (await G(p, () => { const g = window.__builder.current; return g.bag.some((s) => s?.k === 90) && g.world.edits.size >= 1; })));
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
    const even = async () => { await G(q, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current, x = Math.floor(g.me.x), y = Math.floor(g.me.y + 0.01), z = Math.floor(g.me.z); for (const w of [-2, -1, 0, 1, 2]) for (const d of [0, 1, 2, 3, 4]) { m.setCell(g.world, x + w, y - 1, z - d, m.STONE); for (const u of [0, 1, 2, 3]) if (m.cell(g.world, x + w, y + u, z - d)) m.setCell(g.world, x + w, y + u, z - d, m.AIR); } g.mobs = []; Object.assign(g.me, { x: x + 0.5, y, z: z + 0.5, yaw: 0, pitch: -0.6, vy: 0 }); g.bag[0] = { k: 8, n: 9 }; g.slot = 0; g.drops = []; }); await q.waitForTimeout(150); };
    // Looking down: a finger held on the ground digs it, a short tap builds there.
    await even();
    await G(q, () => { const g = window.__builder.current; g.me.pitch = -0.95; g.bag.fill(null); }); await q.waitForTimeout(150); const [tx, ty] = P(0.6, 0.42);
    await touch('touchStart', [[tx, ty, 3]]); const dug = await until(q, () => window.__builder.current.bag.some(Boolean)); await touch('touchEnd', []); check(`${name}: a finger held on a cube digs it`, dug);
    await even(); const n = await G(q, () => { const g = window.__builder.current; g.me.pitch = -0.95; g.bag[0] = { k: 8, n: 9 }; g.slot = 0; return g.put; }); await q.waitForTimeout(150); await Promise.all([touch('touchStart', [[tx, ty, 4]]), touch('touchEnd', [])]); check(`${name}: a short tap builds`, await until(q, (n) => window.__builder.current.put > n, n));
    // The round buttons.
    const mid = async (s) => { const r = await (await q.$(s)).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    await even(); const inv = await G(q, () => window.__builder.current.bag.reduce((a, b) => a + (b?.n ?? 0), 0)); const [dx, dy] = await mid('button[name=bu-dig]'); await touch('touchStart', [[dx, dy, 5]]); const by = await until(q, (n) => window.__builder.current.bag.reduce((a, b) => a + (b?.n ?? 0), 0) > n, inv); await touch('touchEnd', []); check(`${name}: the Dig button digs while it is held`, by && (await until(q, () => !window.__builder.current.dig)));
    await even();
    const [bx, by2] = await mid('button[name=bu-build]'), m0 = await G(q, () => window.__builder.current.put); await touch('touchStart', [[bx, by2, 6]]); await touch('touchEnd', []); check(`${name}: the Build button builds`, await until(q, (n) => window.__builder.current.put > n, m0));
    const [jx, jy] = await mid('button[name=bu-jump]'); await touch('touchStart', [[jx, jy, 7]]); check(`${name}: it jumps`, await until(q, () => !window.__builder.current.me.ground)); await touch('touchEnd', []);
    await G(q, () => { const g = window.__builder.current; g.me.pitch = -0.1; g.bag.fill(null); [[8, 9], [3, 14], [37, 12], [31, 2], [73, 1], [76, 1], null, null, [6, 3], [75, 24], [66, 7], [92, 1, 130], [78, 4], [79, 2]].forEach((s, i) => { g.bag[i] = s && { k: s[0], n: s[1], ...(s[2] ? { w: s[2] } : {}) }; }); g.drops = []; }); await q.waitForTimeout(400); await shot(q, name); await q.tap('button[name=bu-bag]'); await q.waitForSelector('[data-bubag]'); await shot(q, `${name}-bag`);
    const inIt = await G(q, () => { const c = document.querySelector('.bucard').getBoundingClientRect(); return [...document.querySelectorAll('.bucard > .buspots button, .buhand, [name=bu-do-make]')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right && r.bottom <= Math.min(c.bottom, innerHeight) && r.top >= c.top; }); }); check(`${name}: every place is in the window`, inIt);
    const slot = (i) => G(q, (i) => { const s = window.__builder.current.bag[i]; return s && s.n; }, i); await q.tap('button[name=bu-place-2]'); await q.tap('button[name=bu-half]'); await shot(q, `${name}-half`); await q.tap('button[name=bu-place-7]'); check(`${name}: two taps move half`, (await slot(1)) === 7 && (await slot(6)) === 7);
    const [ax, ay] = await mid('button[name=bu-cell-9]'), [cx, cy] = await mid('button[name=bu-cell-24]'); await touch('touchStart', [[ax, ay, 8]]); await touch('touchMove', [[(ax + cx) / 2, (ay + cy) / 2, 8]]); await touch('touchMove', [[cx, cy, 8]]); await touch('touchEnd', []); check(`${name}: a finger drags a stack`, await until(q, () => { const g = window.__builder.current; return !g.bag[8] && g.bag[23]?.n === 3; }));
    const cd = await (await q.$('.bucard')).boundingBox(), outAt = cd.y > 110 ? [195, cd.y - 30] : [cd.x - 20, 200]; await touch('touchStart', [[cx, cy, 9]]); await touch('touchMove', [[(outAt[0] + cx) / 2, (outAt[1] + cy) / 2, 9]]); await touch('touchMove', [[...outAt, 9]]); await shot(q, `${name}-out`); await touch('touchEnd', []); check(`${name}: dragged out of the window it is thrown out`, await until(q, () => { const g = window.__builder.current; return !g.bag[23] && g.drops.some((d) => d.k === 6 && d.n === 3); }));
    await q.tap('button[name=bu-bag-close]'); check(`${name}: the bag opens and closes`, !!(await state(q, 'play')));
    // A tap on the water puts the boat there, a tap on the boat gets one in, the stick rows, the arrow gets one out.
    await G(q, async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current, w = g.world, x = Math.floor(w.start.x); let z = Math.floor(w.start.z); while (m.cell(w, x, m.SEA, z) !== m.WATER || m.cell(w, x, m.SEA, z + 4) !== m.WATER) z++; g.mobs = []; g.boats = []; g.bag[0] = { k: m.BOAT, n: 1 }; g.slot = 0; for (const e of [0, 1, 2]) m.setCell(w, x, m.SEA, z - e, m.STONE); for (const y of [1, 2, 3]) for (const e of [0, 1, 2]) m.setCell(w, x, m.SEA + y, z - e, m.AIR); Object.assign(g.me, { x: x + 0.5, y: m.SEA + 1, z: z + 0.4, yaw: Math.PI, pitch: -0.5, vy: 0 }); }); await q.waitForTimeout(300);
    const tapMid = async () => { const [x, y] = await mid('.builder canvas'); await touch('touchStart', [[x, y, 11]]); await touch('touchEnd', []); }; await tapMid(); check(`${name}: a tap puts the boat on the sea`, await until(q, () => window.__builder.current.boats.length === 1));
    await G(q, () => { const g = window.__builder.current, b = g.boats[0]; g.me.pitch = Math.atan2(19.1 - g.me.y - 1.52, Math.hypot(b.x - g.me.x, b.z - g.me.z)); }); await q.waitForTimeout(250); await tapMid(); check(`${name}: a tap on it gets one in`, await until(q, () => !!window.__builder.current.me.boat)); await shot(q, `e2e-boat-${name}`);
    const z0 = await G(q, () => window.__builder.current.me.z), [ex, ey] = await mid('.buleft'); await touch('touchStart', [[ex, ey, 12]]); await touch('touchMove', [[ex, ey - 44, 12]]); check(`${name}: the stick rows`, await until(q, (z) => window.__builder.current.me.z > z + 1, z0)); await touch('touchEnd', []);
    const [ux, uy] = await mid('button[name=bu-jump]'); await touch('touchStart', [[ux, uy, 13]]); check(`${name}: the arrow gets one out`, await until(q, () => !window.__builder.current.me.boat)); await touch('touchEnd', []);
    await q.context().close();
  }
} catch (e) { console.log('FAILED', e); ok = false; }
if (errors.length) { console.log('errors:', [...new Set(errors)].slice(0, 6)); ok = false; }
await b.close();
console.log(ok ? 'BUILDER OK' : 'BUILDER FAILED');
process.exit(ok ? 0 : 1);
