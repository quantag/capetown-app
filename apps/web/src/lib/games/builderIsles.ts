// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import {
  AIR, ANCHOR, APPLE, BANNER, BAR, BASALT, BASE, BED, BENCH, BLUE, BOAT, BREAD, BRICK, CACTUS, CAP, CARROT, CHEST, COAL, COAL_ORE, COCONUT, COPPER, COPPER_ORE, CORAL, CROP, CRYSTAL, DOOR_X, DOOR_Z, DUST, EARTH, EMBER, FEATHER, FIR, FLOWER_B, FLOWER_R, FLOWER_Y,
  GLASS, GOLD, GRASS, GRILL, HIGH, ICE, JELLY, KILN, LAMP, LANTERN, LAYER, LEAVES, LILAC, MARBLE, MOSSY, MUSHROOM, OMELETTE, PALM, PEBBLES, PICK, PLANKS, PLASTER, RED, REDSAND, ROAST, ROPE, SAND, SEA, SEEDS, SHIELD, SIZE, SLING, SNOW, SPROUT, STEW, STONE, SUN, SUN_ORE, SWORD, TORCH, TRUNK, TUFT, VASE, WATER, WOOL, YELLOW,
  at, chance, hills, inside, isPlant, isSolid, mid, ramp, wave2,
} from './builderBase';

/**
 * The other islands of Builder and the buildings on all of them. The islands lie on a chart, one in every field; the
 * middle of it is the first island (its making is in builder.ts). Which island lies where, and all that stands on it,
 * comes from the seed. Only one island is there at a time: the next one is made when a boat comes near.
 */
export type Isle = 'home' | 'palm' | 'fire' | 'ice' | 'jungle' | 'needles' | 'mushroom' | 'dunes' | 'village';
/** The name, the colours it has on the horizon and on the chart, and how high it stands there. */
export const ISLES: Record<Isle, { name: string; low: string; top: string; high: number }> = {
  home: { name: 'Home', low: '#5fbf73', top: '#a9aebb', high: 25 }, palm: { name: 'Palm Ring', low: '#f3dba0', top: '#48b86a', high: 10 }, fire: { name: 'Fire Mountain', low: '#4b4560', top: '#ff7a2e', high: 30 }, ice: { name: 'Ice Island', low: '#dcebfb', top: '#8fd0f2', high: 20 },
  jungle: { name: 'Green Forest', low: '#2f8f55', top: '#48b05c', high: 20 }, needles: { name: 'Stone Needles', low: '#a1a7b7', top: '#74d47c', high: 26 }, mushroom: { name: 'Mushroom Island', low: '#b58be0', top: '#f0648c', high: 16 }, dunes: { name: 'Red Dunes', low: '#f0a06a', top: '#f3dba0', high: 18 }, village: { name: 'Old Village', low: '#7fd07c', top: '#ea6a4f', high: 12 },
};
/** The chart goes this many islands out from the first one. */
export const CHART = 4;
const KINDS: Isle[] = ['palm', 'fire', 'ice', 'jungle', 'needles', 'mushroom', 'dunes', 'village'];
/** Which island lies there. The eight round the first one are all different; no two side by side are alike further out. */
export function isleAt(seed: number, x: number, z: number): Isle {
  if (!x && !z) return 'home';
  const turn = Math.floor(chance(seed, 7, 77) * 8), ring = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]].findIndex(([a, b]) => a === x && b === z), step = chance(seed, 8, 77) < 0.5 ? 3 : 5;
  return KINDS[(ring >= 0 ? turn + ring * step : turn + x * 3 + z * 5 + 80) % 8];
}
/** Every island has numbers of its own. */
export const isleSeed = (seed: number, x: number, z: number) => (x || z ? Math.floor(chance(seed, x + 50, z + 50, 78) * 2 ** 31) : seed);

/** What the buildings have in their chests. Names, so that a chest knows what it is. */
export type Find = 'hut' | 'stilts' | 'wreck' | 'tower' | 'light' | 'mine' | 'temple' | 'pyramid' | 'mill' | 'igloo' | 'fort' | 'stones' | 'cap' | 'house';
export const findsOf = (f: Find, luck: number): [number, number][] => {
  const all: Record<Find, [number, number][][]> = {
    hut: [[[APPLE, 4], [PLANKS, 10], [ROPE, 6]], [[TORCH, 8], [SEEDS, 5], [WOOL, 3]], [[STEW, 1], [PEBBLES, 16], [SLING, 1]]], stilts: [[[COCONUT, 5], [GRILL, 2], [ROPE, 8]], [[COCONUT, 3], [CORAL, 8], [LAMP, 2]]],
    wreck: [[[BOAT, 1], [WOOL, 6], [ROPE, 12], [BAR, 3]], [[GOLD, 2], [GLASS, 8], [SHIELD, 1]], [[BAR, 5], [LAMP, 4], [CRYSTAL, 1]]], tower: [[[SWORD + 1, 1], [BANNER, 2], [ROAST, 2]], [[SHIELD, 1], [PEBBLES, 30], [BAR, 2]], [[CRYSTAL, 2], [BANNER, 1], [TORCH, 12]]],
    light: [[[LAMP, 6], [GLASS, 12], [BOAT, 1]], [[LAMP, 4], [CRYSTAL, 3], [GRILL, 3]]], mine: [[[COAL, 14], [COPPER, 8], [PICK + 1, 1]], [[BAR, 6], [CRYSTAL, 2], [TORCH, 10]], [[SUN, 1], [COPPER, 10], [PICK + 2, 1]]],
    temple: [[[GOLD, 6], [SUN, 2], [VASE, 2]], [[GOLD, 4], [CRYSTAL, 6], [SWORD + 2, 1]]], pyramid: [[[GOLD, 8], [SUN, 3], [VASE, 3]], [[GOLD, 5], [PICK + 3, 1], [BLUE, 24]]],
    mill: [[[BREAD, 6], [SEEDS, 12], [CARROT, 6]]], igloo: [[[LANTERN, 3], [GRILL, 3], [WOOL, 4]], [[LANTERN, 2], [CRYSTAL, 2], [FEATHER, 6]]], fort: [[[SWORD + 2, 1], [SHIELD + 1, 1], [BANNER, 4]], [[SUN, 2], [BAR, 10], [ROAST, 4]]],
    stones: [[[CRYSTAL, 4], [DUST, 8], [VASE, 1]], [[GOLD, 2], [DUST, 6], [LAMP, 3]]], cap: [[[STEW, 2], [JELLY, 6], [DUST, 6]], [[JELLY, 9], [CAP, 12], [OMELETTE, 2]]], house: [[[BREAD, 2], [WOOL, 3], [APPLE, 3]], [[OMELETTE, 2], [RED, 16], [VASE, 1]], [[BREAD, 3], [SEEDS, 6], [YELLOW, 16]]],
  };
  const l = all[f]; return l[Math.floor(luck * l.length) % l.length];
};

/** An island while it is being made. `taken`: where buildings stand, so that nothing else is put there. */
export interface Making { s: number; kind: Isle; cells: Uint8Array; tops: Int16Array; finds: Map<number, Find>; taken: [number, number, number][] }
export const isTaken = (m: Making, x: number, z: number, more: number) => m.taken.some(([a, b, r]) => Math.max(Math.abs(a - x), Math.abs(b - z)) < r + more);

/** The ground of one column: how high, what lies on top, and what is under it. */
export function ground(kind: Isle, s: number, x: number, z: number): { h: number; crust: number; under: number; holes: boolean } {
  const C = SIZE / 2, X = x - C + 0.5, Z = z - C + 0.5, r = Math.hypot(X, Z) / C, n = hills(s, x / 24, z / 24), fine = wave2(s + 10, x / 9, z / 9), q = r + (n - 0.5) * 0.4, land = ramp(0.92, 0.6, q);
  const out = (h: number, crust: number, under = EARTH, holes = true) => ({ h, crust: h <= SEA + 1.5 && crust !== ICE && crust !== BASALT ? SAND : crust, under: h <= SEA + 1.5 && crust !== BASALT ? SAND : under, holes });
  if (kind === 'palm') {
    // A ring of sand with a lagoon in the middle, open at one side, and a small green island in it.
    const a = Math.atan2(Z, X), gap = chance(s, 1, 9) * 6.28 - 3.14, off = Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))), ring = ramp(0.26, 0.07, Math.abs(r + (n - 0.5) * 0.3 - 0.62)) * ramp(0.16, 0.4, off), heart = ramp(0.24, 0.08, r + (n - 0.5) * 0.15), h = mid(r < 0.62 ? SEA - 4 + fine : 7, SEA + 2.2 + fine * 2.6, Math.max(ring, heart));
    return out(heart > 0.5 ? h + heart * 3 * fine : h, h > SEA + 2.9 ? GRASS : SAND, SAND, false);
  }
  if (kind === 'fire') {
    const d = r + (hills(s + 20, x / 11, z / 11) - 0.5) * 0.16, cone = ramp(0.66, 0.04, d), h = mid(7, SEA + 2 + fine * 2, land) + cone * 25 * ramp(0.95, 0.5, r), a = Math.atan2(Z, X), stream = Math.abs(wave2(s + 50, a * 2.2 + 9 + d * 0.8, 3) - 0.5) < 0.035 && d > 0.13 && d < 0.55;
    if (d < 0.13) return { h: SEA + 17 + d * 30, crust: d < 0.1 ? EMBER : BASALT, under: BASALT, holes: false };
    return out(h, stream ? EMBER : h > SEA + 5 + n * 5 || wave2(s + 51, x / 7, z / 7) > 0.66 ? BASALT : GRASS, h > SEA + 5 ? BASALT : EARTH);
  }
  if (kind === 'ice') {
    const lake = ramp(0.6, 0.72, wave2(s + 60, x / 20, z / 20)) * ramp(0.6, 0.4, r), spike = ramp(0.8, 0.96, wave2(s + 61, x / 5, z / 5)) * land * (1 - lake), h = mid(mid(8, SEA + 2 + fine * 5 + ramp(0.5, 0.8, n) * 8, land), SEA, lake > 0.4 ? 1 : 0);
    return spike > 0.15 ? { h: h + spike * 13, crust: ICE, under: ICE, holes: false } : { h, crust: lake > 0.4 || h <= SEA + 1.4 ? ICE : SNOW, under: lake > 0.4 ? ICE : EARTH, holes: lake < 0.1 };
  }
  if (kind === 'jungle') { const river = Math.abs(wave2(s + 70, x / 26, z / 26) - 0.5) < 0.035 && r < 0.8; return river ? { h: SEA - 2, crust: SAND, under: SAND, holes: false } : out(mid(7, SEA + 2.6 + fine * 4 + n * 9, land), GRASS); }
  if (kind === 'needles') {
    // Pillars of rock with a meadow on top of each, in a shallow sea.
    const p = needle(s, x, z), bank = ramp(0.42, 0.2, q), h = mid(8, SEA - 1.5, ramp(1, 0.75, r));
    if (p && p.d < p.r) return { h: p.top, crust: p.d < p.r - 1 ? GRASS : STONE, under: STONE, holes: false };
    return out(mid(h, SEA + 1.6 + fine, bank), SAND, SAND, false);
  }
  if (kind === 'mushroom') return out(mid(7, SEA + 2.4 + fine * 3 + ramp(0.45, 0.85, n) * 11, land), LILAC);
  if (kind === 'dunes') {
    const mesa = ramp(0.62, 0.68, wave2(s + 80, x / 17, z / 17)) * ramp(0.75, 0.6, r), wave = Math.sin((x + z * 0.5) / 5 + n * 9) * 1.6 + 1.6, oasis = ramp(0.16, 0.08, Math.hypot(X - (chance(s, 2, 9) - 0.5) * 60, Z - 20) / C), h = mid(mid(7, SEA + 3 + wave + n * 2, land), SEA + 15 + fine * 1.5, mesa);
    if (oasis > 0) return oasis > 0.75 ? { h: SEA - 2, crust: SAND, under: SAND, holes: false } : { h: SEA + 1 + (1 - oasis) * 1.4, crust: GRASS, under: EARTH, holes: false };
    return { ...out(h, REDSAND, mesa > 0.1 ? BRICK : REDSAND), holes: mesa > 0.5 };
  }
  // The village lies on an even meadow.
  return out(mid(7, SEA + 3 + ramp(0.55, 0.85, r) * fine * 5, land), GRASS);
}
/** The pillar that is nearest to this place. */
const NEEDLE = 20;
const pillar = (s: number, a: number, b: number) => {
  const x = (a + 0.5) * NEEDLE + (chance(s, a, b, 5) - 0.5) * 7, z = (b + 0.5) * NEEDLE + (chance(s, a, b, 6) - 0.5) * 7, far = Math.hypot(x - SIZE / 2, z - SIZE / 2) / (SIZE / 2);
  return far > 0.82 ? null : { x, z, r: 5 + chance(s, a, b, 7) * 2.6, top: SEA + 7 + Math.floor(chance(s, a, b, 8) * 9 + (1 - far) * 7) };
};
function needle(s: number, x: number, z: number) {
  const A = Math.floor(x / NEEDLE), B = Math.floor(z / NEEDLE); let best: { d: number; r: number; top: number } | null = null;
  for (let b = B - 1; b <= B + 1; b++) for (let a = A - 1; a <= A + 1; a++) { const p = pillar(s, a, b); if (!p) continue; const d = Math.hypot(x - p.x, z - p.z) + (wave2(s + 90, x / 4, z / 4) - 0.5) * 1.8; if (!best || d - p.r < best.d - best.r) best = { d, r: p.r, top: p.top }; }
  return best;
}

// ---- Putting things there.
type Put = (a: number, b: number, c: number, k: number) => void;
/** A building that is being put up: `put` counts from its middle and its floor, turned by quarters; at first its front looks to the south. */
interface Site { put: Put; get: (a: number, b: number, c: number) => number; /** What the ground is made of below a place that hangs in the air. */ foot: (a: number, c: number, k: number) => void; chest: (a: number, b: number, c: number, f: Find) => void; luck: (n: number) => number; /** Clears the air above the floor. */ clear: (r: number, high: number) => void; door: (a: number, b: number, c: number, side?: boolean) => void; y: number }
function site(m: Making, x: number, y: number, z: number, turn: number): Site {
  const { cells, s } = m, to = (a: number, c: number) => (turn === 0 ? [x + a, z + c] : turn === 1 ? [x + c, z - a] : turn === 2 ? [x - a, z - c] : [x - c, z + a]);
  const put: Put = (a, b, c, k) => { const [X, Z] = to(a, c); if (inside(X, y + b, Z) && y + b > 0 && y + b < HIGH - 1) cells[at(X, y + b, Z)] = k; }, get = (a: number, b: number, c: number) => { const [X, Z] = to(a, c); return inside(X, y + b, Z) ? cells[at(X, y + b, Z)] : BASE; };
  return {
    put, get, y, luck: (n) => chance(s, x, z, n + 500),
    foot: (a, c, k) => { for (let b = -1; y + b > 0 && b > -24; b--) { if (isSolid(get(a, b, c))) break; put(a, b, c, k); } },
    chest: (a, b, c, f) => { put(a, b, c, CHEST); const [X, Z] = to(a, c); if (inside(X, y + b, Z)) m.finds.set(at(X, y + b, Z), f); },
    clear: (r, high) => { for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) for (let b = 1; b <= high; b++) put(a, b, c, AIR); },
    door: (a, b, c, side = false) => { const k = side !== (turn % 2 === 1) ? DOOR_Z : DOOR_X; put(a, b, c, k); put(a, b + 1, c, k); },
  };
}
/** Looks for a place: `low` to `high` is how far above the sea, `slack` how uneven it may be, `on` what it stands on. If there is none, the most even of all is taken. Tells the middle and the floor. */
function find(m: Making, salt: number, r: number, low: number, high: number, slack: number, on: number[] | null, stay?: (x: number, z: number) => boolean): [number, number, number] | null {
  const { s, tops, cells } = m, edge = r + 5; let best: [number, number, number] | null = null, least = slack + (r > 8 ? 14 : 5);
  for (let q = 0; q < 900 && least > slack; q++) {
    const x = edge + Math.floor(chance(s, salt, 210, q) * (SIZE - edge * 2)), z = edge + Math.floor(chance(s, salt, 211, q) * (SIZE - edge * 2)), top = tops[x + z * SIZE];
    if (top < SEA + low || top > SEA + high || (on && !on.includes(cells[at(x, top, z)])) || isTaken(m, x, z, r + 2) || (stay && !stay(x, z))) continue;
    let a0 = top, b0 = top; for (let a = -r; a <= r && b0 - a0 < least; a++) for (let b = -r; b <= r; b++) { const t = tops[x + a + (z + b) * SIZE]; if (t < a0) a0 = t; if (t > b0) b0 = t; }
    if (b0 - a0 < least || (b0 - a0 <= slack)) { least = b0 - a0; best = [x, low >= 0 ? Math.max(SEA + 1, Math.round((a0 + b0) / 2)) : top, z]; }
  }
  if (best) m.taken.push([best[0], best[2], r]); return best;
}

const wall = (a: number, c: number, r: number, q = r) => Math.abs(a) === r || Math.abs(c) === q;
const ring = (r: number, f: (a: number, c: number, edge: boolean) => void) => { for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) { const d = Math.hypot(a, c); if (d <= r + 0.35) f(a, c, d > r - 0.65); } };

/** A house with a pointed roof, a door, windows, a bed and a chest. */
function house(p: Site, f: Find, w: { wall: number; post: number; roof: number; floor: number; foot: number }, old: number) {
  p.clear(5, 9);
  for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) {
    p.put(a, 0, c, w.floor); p.foot(a, c, wall(a, c, 3) ? w.foot : EARTH);
    if (!wall(a, c, 3)) continue; const post = Math.abs(a) === 3 && Math.abs(c) === 3;
    for (let b = 1; b <= 3; b++) p.put(a, b, c, post ? w.post : b === 2 && (Math.abs(a) === 3 ? Math.abs(c) === 1 : c === -3 ? a === 0 : Math.abs(a) === 2) ? GLASS : w.wall);
  }
  // The roof goes up from both sides; an old one has holes.
  for (let c = -4; c <= 4; c++) for (let b = 0; b <= 4; b++) for (const e of b === 4 ? [0] : [-1, 1]) if (p.luck(c * 9 + b * 2 + e) >= old) p.put(e * (4 - b), 4 + b - (b === 4 ? 0 : 0), c, w.roof);
  for (const c of [-3, 3]) for (let b = 4; b <= 7; b++) for (let a = -(6 - b); a <= 6 - b; a++) if (Math.abs(a) < 8 - b) p.put(a, b, c, w.wall);
  p.door(0, 1, 3); p.put(0, 0, 4, w.floor); p.foot(0, 4, w.foot); p.put(-2, 1, -2, BED); p.chest(2, 1, -2, f); p.put(2, 1, 0, p.luck(1) < 0.5 ? BENCH : KILN); p.put(-2, 2, 1, TORCH);
}
/** A hut on four legs over the water, with a rope to climb up. */
function stilts(p: Site) {
  const y = 6; for (const a of [-3, 3]) for (const c of [-3, 3]) for (let b = y - 1; b > -8 && !(b < 0 && isSolid(p.get(a, b, c))); b--) p.put(a, b, c, TRUNK);
  for (let a = -3; a <= 3; a++) for (let c = -3; c <= 4; c++) { p.put(a, y, c, PLANKS); for (let b = 1; b <= 3; b++) p.put(a, y + b, c, c < 3 && wall(a, c, 2) && Math.abs(a) < 3 && c > -3 && !(a === 0 && c === 2) && !(b === 2 && c === 0) ? PLANKS : AIR); }
  for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) { p.put(a, y + 4, c, PALM); if (Math.abs(a) < 3 && Math.abs(c) < 3) p.put(a, y + 5, c, Math.abs(a) < 2 && Math.abs(c) < 2 ? PALM : wall(a, c, 2) ? PALM : AIR); }
  p.put(3, y, 4, ROPE); for (let b = y - 1; b > -6 && !isSolid(p.get(3, b, 4)); b--) p.put(3, b, 4, ROPE);
  p.chest(-1, y + 1, -1, 'stilts'); p.put(1, y + 1, -1, BED); p.put(1, y + 2, 1, TORCH);
}
/** A ship that ran aground: the hull, half a mast and what is left of the sail. */
function wreck(p: Site) {
  const w = [0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 1]; for (let b = 1; b <= 7; b++) for (let a = -3; a <= 3; a++) for (let c = -6; c <= 6; c++) if (isSolid(p.get(a, b, c))) p.put(a, b, c, WATER);
  w.forEach((r, i) => { const c = i - 5; for (let a = -r; a <= r; a++) { p.put(a, 0, c, TRUNK); for (let b = 1; b <= 3; b++) { const side = Math.abs(a) === r, gone = p.luck(a * 7 + c * 31 + b) < 0.22 && b > 1; if (side && !gone) p.put(a, b, c, b === 3 ? TRUNK : PLANKS); } if (Math.abs(a) < r && c > 1 && p.luck(a * 5 + c) > 0.25) p.put(a, 3, c, PLANKS); } p.foot(0, c, SAND); });
  for (let b = 1; b <= 9; b++) p.put(0, b, 0, TRUNK); for (let a = -3; a <= 3; a++) { p.put(a, 9, 0, TRUNK); for (let b = 5; b <= 8; b++) if (a && p.luck(a * 3 + b * 17) > 0.4) p.put(a, b, 0, WOOL); }
  p.chest(0, 1, 3, 'wreck'); p.put(1, 1, 3, LAMP); p.put(1, 1, 4, ANCHOR); p.put(0, 4, 5, TRUNK);
}
/** A round tower with a rope inside and a chest at the top. */
function tower(p: Site, k: number, k2: number, tall: number) {
  p.clear(4, tall + 5);
  for (let b = 0; b <= tall; b++) ring(3, (a, c, edge) => { if (b === 0) { p.put(a, 0, c, k); p.foot(a, c, k); } else if (edge) p.put(a, b, c, b % 5 === 3 && (!a || !c) ? AIR : p.luck(a * 11 + b * 37 + c * 5) < 0.25 ? k2 : k); else p.put(a, b, c, b % 5 === 0 && !(a === 0 && c === -1) ? PLANKS : AIR); });
  for (let b = 1; b <= tall; b++) p.put(0, b, -1, ROPE); for (let b = 1; b <= 2; b++) p.put(0, b, 3, AIR);
  ring(3, (a, c, edge) => { if (edge && (a + c) % 2 === 0) p.put(a, tall + 1, c, k); });
  p.chest(1, tall + 1, 1, 'tower'); p.put(-1, tall + 1, 1, BANNER); p.put(-1, 6, 0, TORCH);
}
/** Red and white, with a great lamp on top. */
function light(p: Site) {
  const tall = 15; p.clear(4, tall + 7);
  for (let b = 0; b <= tall; b++) ring(b < 5 ? 3 : 2, (a, c, edge) => { if (!b) { p.put(a, 0, c, STONE); p.foot(a, c, STONE); } else if (edge) p.put(a, b, c, Math.floor((b - 1) / 3) % 2 ? RED : PLASTER); });
  for (let b = 1; b <= tall; b++) p.put(0, b, 0, ROPE); p.door(0, 1, 3);
  ring(3, (a, c, edge) => { if (a || c) p.put(a, tall + 1, c, PLANKS); if (edge) p.put(a, tall + 2, c, (a + c) % 2 ? AIR : PLANKS); }); p.put(0, tall + 1, 0, ROPE);
  for (const a of [-1, 1]) for (const c of [-1, 1]) for (let b = 2; b <= 4; b++) p.put(a, tall + b, c, GLASS);
  for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { p.put(a, tall + 5, c, a || c ? RED : LAMP); } p.put(0, tall + 4, 0, LAMP); p.put(0, tall + 6, 0, RED); p.chest(2, tall + 2, 0, 'light');
}
/** A little shed over a shaft; down there are tunnels with props, lamps, ore, and a chest at two of the ends. */
function mine(p: Site) {
  const deep = -(p.y - 7), ore = [COAL_ORE, COPPER_ORE, COAL_ORE, COPPER_ORE, CRYSTAL, SUN_ORE]; p.clear(4, 6);
  for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { p.put(a, 0, c, PLANKS); p.foot(a, c, STONE); if (Math.abs(a) === 2 && Math.abs(c) === 2) for (let b = 1; b <= 3; b++) p.put(a, b, c, TRUNK); p.put(a, 4, c, PLANKS); }
  for (let b = 3; b > deep; b--) { for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) if (b < 0 && (a || c) && !isSolid(p.get(a, b, c))) p.put(a, b, c, STONE); p.put(0, b, 0, ROPE); } p.put(0, 1, 2, AIR); p.put(1, 1, 1, TORCH);
  for (const [n, [u, v]] of ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const).entries()) {
    const long = 9 + Math.floor(p.luck(n + 60) * 8);
    for (let i = 0; i <= long; i++) for (let e = -2; e <= 2; e++) for (let b = 0; b <= 4; b++) {
      const a = u * i + v * e, c = v * i + u * e, was = p.get(a, deep + b, c); if (a === 0 && c === 0) { if (!b) p.put(a, deep, c, STONE); continue; }
      const inner = Math.abs(e) < 2 && b > 0 && b < 4 && (i < long || Math.abs(e) < 1);
      if (inner) { const prop = i % 4 === 3 && (Math.abs(e) === 1 || b === 3); p.put(a, deep + b, c, prop ? (b === 3 ? PLANKS : TRUNK) : AIR); }
      else if (i > 1 && was !== TRUNK && was !== PLANKS && was !== CHEST && was !== TORCH) p.put(a, deep + b, c, !b ? STONE : p.luck(a * 13 + b * 71 + c * 29) < 0.16 ? ore[Math.floor(p.luck(a * 3 + b + c * 7) * ore.length)] : isSolid(was) ? was : STONE);
    }
    for (let i = 5; i < long; i += 4) p.put(u * i + v, deep + 2, v * i + u, TORCH);
    if (n % 2 === 0) p.chest(u * (long - 1), deep + 1, v * (long - 1), 'mine');
  }
}
/** Steps of mossy stone up to an altar; under it lies a room one has to dig for, or find the way in from behind. */
function temple(p: Site) {
  const r = 9; p.clear(r + 1, 14);
  for (let b = 0; b <= 4; b++) { const q = r - b * 2 + (b ? 1 : 0); for (let a = -q; a <= q; a++) for (let c = -q; c <= q; c++) for (let e = 0; e < 2; e++) { p.put(a, b * 2 + e - 1, c, p.luck(a * 7 + c * 19 + b * 5 + e) < 0.35 ? STONE : MOSSY); if (!b && !e) p.foot(a, c, STONE); } }
  for (let c = r + 1; c >= 1; c--) for (let a = -1; a <= 1; a++) { const h = Math.min(8, r + 1 - c); p.put(a, h, c, MARBLE); for (let b = h + 1; b < 12; b++) p.put(a, b, c, AIR); p.foot(a, c, STONE); }
  for (const a of [-2, 2]) for (const c of [-2, 2]) for (let b = 9; b <= 11; b++) p.put(a, b, c, MARBLE); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) p.put(a, 12, c, MOSSY);
  p.put(0, 9, -1, GOLD); p.put(-1, 9, -1, VASE); p.put(1, 9, -1, VASE);
  for (let a = -3; a <= 3; a++) for (let c = -4; c <= 2; c++) for (let b = 1; b <= 4; b++) p.put(a, b, c, b < 4 && Math.abs(a) === 3 && c % 2 === 0 ? MARBLE : AIR);
  for (let c = -5; c >= -r - 1; c--) for (let b = 1; b <= 2; b++) p.put(0, b, c, c > -r + 1 && c % 2 === 0 ? ROPE : AIR);
  for (const a of [-2, 2]) { p.put(a, 1, 1, LAMP); p.put(a, 1, -3, BANNER); } p.chest(-1, 1, 1, 'temple'); p.chest(1, 1, 1, 'temple');
}
/** A pyramid of sandstone with a winding way to the room in its middle. */
function pyramid(p: Site) {
  const r = 12; p.clear(r, r + 3); for (let b = 0; b <= r; b++) for (let a = -(r - b); a <= r - b; a++) for (let c = -(r - b); c <= r - b; c++) { p.put(a, b, c, b === r ? GOLD : b > r - 3 ? MARBLE : wall(a, c, r - b) && (a + c + b) % 5 === 0 ? BLUE : SAND); if (!b) p.foot(a, c, SAND); }
  const way = (a0: number, c0: number, a1: number, c1: number) => { for (let a = Math.min(a0, a1); a <= Math.max(a0, a1); a++) for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) for (let b = 1; b <= 3; b++) p.put(a, b, c, b < 3 || (Math.abs(a) < 8 && Math.abs(c) < 8) ? AIR : p.get(a, b, c)); };
  way(0, 7, 0, 12); way(-7, 7, 7, 7); way(7, -6, 7, 7); way(-7, 2, -7, 7); way(-4, -6, 7, -6); way(-4, -6, -4, -4); way(-7, 2, -5, 2);
  for (let a = -3; a <= 3; a++) for (let c = -4; c <= 3; c++) for (let b = 1; b <= 4; b++) p.put(a, b, c, AIR); way(-4, -4, -3, -4);
  for (const [a, c] of [[1, 7], [-6, 7], [7, 0], [3, -6], [-2, -3], [2, 2]]) p.put(a, 2, c, TORCH);
  for (const a of [-3, 3]) for (const c of [-1, 1]) for (let b = 1; b <= 4; b++) p.put(a, b, c, MARBLE); p.put(0, 1, 0, GOLD); p.put(-1, 1, 0, VASE); p.put(1, 1, 0, VASE); p.chest(0, 1, 2, 'pyramid'); p.chest(-7, 1, 3, 'pyramid');
}
/** A windmill with four sails. */
function mill(p: Site) {
  p.clear(5, 15); for (let b = 0; b <= 9; b++) ring(b < 5 ? 3 : 2, (a, c, edge) => { if (!b) { p.put(a, 0, c, STONE); p.foot(a, c, STONE); } else if (edge) p.put(a, b, c, b < 3 ? BRICK : b === 5 && !a ? GLASS : PLASTER); else p.put(a, b, c, b === 5 && !(a === 0 && c === -1) ? PLANKS : AIR); });
  for (let b = 10; b <= 12; b++) ring(12 - b, (a, c) => p.put(a, b, c, RED)); for (let b = 1; b <= 6; b++) p.put(0, b, -1, ROPE); p.door(0, 1, 3);
  p.put(0, 9, 3, TRUNK); for (const [u, v] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) for (let i = 1; i <= 5; i++) { p.put(u * i, 9 + v * i, 4, TRUNK); p.put(u * i + (u * v > 0 ? -1 : 1), 9 + v * i, 4, WOOL); } p.put(0, 9, 4, TRUNK);
  p.chest(1, 1, 0, 'mill'); p.put(-1, 1, 0, KILN); p.chest(1, 6, 0, 'mill'); p.put(-1, 6, 1, VASE);
}
function igloo(p: Site) {
  p.clear(4, 6); ring(4, (a, c) => { p.put(a, 0, c, SNOW); p.foot(a, c, SNOW); }); for (let b = 1; b <= 4; b++) ring(4, (a, c) => { const d = Math.hypot(a, c, b * 1.05 - 0.6); if (d <= 4.2 && d > 3.1) p.put(a, b, c, (a + b + c) % 3 === 0 ? ICE : PLASTER); });
  for (let c = 3; c <= 5; c++) { p.put(0, 0, c, SNOW); p.foot(0, c, SNOW); for (let b = 1; b <= 3; b++) for (let a = -1; a <= 1; a++) p.put(a, b, c, a === 0 && b < 3 ? AIR : PLASTER); } p.put(0, 1, 5, AIR);
  p.put(-2, 1, -1, BED); p.chest(1, 1, -2, 'igloo'); p.put(0, 1, -2, LANTERN);
}
/** Walls, four towers, a gate, and a hall with the treasure. */
function fort(p: Site, k: number, k2: number) {
  const r = 9; p.clear(r + 1, 11);
  for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) {
    p.put(a, 0, c, (a + c) % 2 ? k : k2); p.foot(a, c, k); const corner = Math.abs(a) > r - 3 && Math.abs(c) > r - 3;
    if (wall(a, c, r) || (corner && (Math.abs(a) === r - 2 || Math.abs(c) === r - 2))) for (let b = 1; b <= (corner ? 8 : 5); b++) p.put(a, b, c, p.luck(a * 9 + b * 41 + c * 3) < 0.2 ? k2 : k);
    if (corner) p.put(a, 6, c, PLANKS); if (wall(a, c, r) && (a + c) % 2 === 0) p.put(a, corner ? 9 : 6, c, k);
  }
  for (let a = -1; a <= 1; a++) for (let b = 1; b <= 3; b++) p.put(a, b, r, AIR);
  for (const a of [-2, 2]) p.put(a, 1, r + 1, BANNER); for (const a of [-r + 1, r - 1]) for (const c of [-r + 1, r - 1]) { for (let b = 1; b <= 6; b++) p.put(a, b, c, ROPE); p.put(Math.sign(a) * (r - 2), 1, c, AIR); p.put(Math.sign(a) * (r - 2), 2, c, AIR); }
  for (let a = -3; a <= 3; a++) for (let c = -7; c <= -3; c++) for (let b = 1; b <= 4; b++) p.put(a, b, c, b === 4 ? k : wall(a, c + 5, 3, 2) ? (a === 0 && c === -3 && b < 3 ? AIR : k2) : AIR);
  p.chest(-1, 1, -6, 'fort'); p.chest(1, 1, -6, 'fort'); p.put(0, 1, -6, KILN); p.put(-2, 2, -4, TORCH); p.put(2, 2, -4, TORCH); p.put(5, 1, 0, BENCH); for (const a of [-5, 5]) p.put(a, 1, 5, LAMP);
}
/** A ring of tall stones; what it hides lies under the middle one. */
function stones(p: Site, k: number) {
  p.clear(6, 7); for (let a = -5; a <= 5; a++) for (let c = -5; c <= 5; c++) if (Math.hypot(a, c) < 5.5) p.foot(a, c, EARTH);
  for (let i = 0; i < 8; i++) { const a = Math.round(Math.cos(i / 8 * 6.283) * 5), c = Math.round(Math.sin(i / 8 * 6.283) * 5), h = 3 + Math.floor(p.luck(i) * 3); for (let b = 0; b <= h; b++) p.put(a, b, c, k); p.foot(a, c, k); if (i % 2 === 0 && p.luck(i + 20) > 0.3) p.put(a, h + 1, c, LAMP); }
  for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (let b = -3; b <= 0; b++) p.put(a, b, c, b && !a && !c ? AIR : k); p.put(0, 0, 0, MARBLE); p.put(0, 1, 0, VASE); p.chest(0, -2, 0, 'stones');
}
/** A great mushroom somebody lived in. */
function capHouse(p: Site) {
  p.clear(6, 11); for (let b = 0; b <= 5; b++) ring(3, (a, c, edge) => { if (!b) { p.put(a, 0, c, PLANKS); p.foot(a, c, PLASTER); } else p.put(a, b, c, edge ? (b === 3 && (!a || !c) ? GLASS : PLASTER) : AIR); });
  bigCap(p.put, 5, 5, 0); p.door(0, 1, 3); p.put(-1, 1, -1, BED); p.chest(1, 1, -1, 'cap'); p.put(1, 1, 1, MUSHROOM); p.put(1, 0, 1, EARTH); p.put(0, 5, 0, LAMP);
}
const bigCap = (put: Put, y: number, r: number, c0: number) => { for (let b = 0; b <= 3; b++) { const q = Math.sqrt(Math.max(0, 1 - (b / 3.7) ** 2)) * r; ring(Math.ceil(q), (a, c) => { const d = Math.hypot(a, c); if (d <= q + 0.3 && (b || d > r - 1.7)) put(a, y + b + c0, c, (a * 5 + c * 3 + b * 7 + 700) % 11 < 2 ? PLASTER : CAP); }); } };

/** Trees and tall things of the other islands. Only free cells are filled. */
export function grown(m: Making, x: number, y: number, z: number, what: 'palm' | 'giant' | 'mushroom', p: number) {
  const { cells } = m, put = (a: number, b: number, c: number, k: number) => { if (inside(x + a, y + b, z + c) && y + b < HIGH - 1 && cells[at(x + a, y + b, z + c)] === AIR) cells[at(x + a, y + b, z + c)] = k; };
  if (what === 'palm') {
    const tall = 5 + Math.floor(p * 3); for (let b = 0; b < tall; b++) put(0, b, 0, TRUNK); put(0, tall, 0, PALM);
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { put(u, tall, v, PALM); put(u * 2, tall, v * 2, PALM); put(u * 3, tall - 1, v * 3, PALM); put(u * 3, tall - 2, v * 3, PALM); } for (const u of [-1, 1]) for (const v of [-1, 1]) { put(u, tall, v, PALM); put(u * 2, tall - 1, v * 2, PALM); }
  } else if (what === 'giant') {
    const tall = 9 + Math.floor(p * 5); if (y + tall + 4 > HIGH) return;
    for (let b = 0; b < tall; b++) { put(0, b, 0, TRUNK); if (b < 2) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (b < 1 + (u + v > 0 ? 1 : 0)) put(u, b, v, TRUNK); }
    for (let b = -1; b <= 2; b++) { const r = b < 0 ? 3 : b < 2 ? 3.6 - b * 0.6 : 1.6; for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) if (Math.hypot(a, c) <= r) put(a, tall + b, c, LEAVES); }
    // Ropes hang down from the crown.
    for (let i = 0; i < 3; i++) { const a = [3, -3, 0][i], c = [0, 1, 3][i]; if (chance(m.s, x + a, z + c, 91) < 0.6) for (let b = tall - 2; b > tall - 7; b--) put(a, b, c, ROPE); }
  } else { const tall = 4 + Math.floor(p * 6), r = 2 + Math.round(p * 2.4); if (y + tall + 4 > HIGH) return; for (let b = 0; b < tall + 1; b++) put(0, b, 0, PLASTER); bigCap(put, tall, r, 0); }
}

/** What stands on which island. Hands back a free way of telling how far it is. */
export function buildings(m: Making, far: (x: number, z: number) => boolean = () => true) {
  const { s, kind } = m, set = (salt: number, r: number, low: number, high: number, slack: number, on: number[] | null, make: (p: Site) => void) => { const q = find(m, salt, r, low, high, slack, on, far); if (q) make(site(m, ...q, Math.floor(chance(s, salt, 212) * 4))); };
  const wood = { wall: PLANKS, post: TRUNK, roof: BRICK, floor: PLANKS, foot: STONE }, times = (n: number, f: (i: number) => void) => { for (let i = 0; i < n; i++) f(i); };
  const ship = (salt: number) => set(salt, 6, -6, -2, 3, null, wreck), hut = (salt: number, on: number[], more = {}) => set(salt, 4, 2, 16, 2, on, (p) => house(p, 'hut', { ...wood, ...more }, 0.25));
  if (kind === 'home') { hut(1, [GRASS]); hut(2, [SNOW], { roof: TRUNK }); set(3, 4, 2, 26, 3, [GRASS, STONE, SNOW], (p) => tower(p, STONE, MOSSY, 11)); set(4, 5, 3, 14, 3, [GRASS, REDSAND], mine); ship(5); ship(6); set(7, 6, 2, 14, 2, [REDSAND, GRASS], (p) => stones(p, STONE)); set(8, 4, 2, 7, 3, null, light); }
  if (kind === 'palm') { times(3, (i) => set(1 + i, 4, -5, -2, 2, null, stilts)); ship(5); ship(6); set(7, 4, 1, 8, 3, null, light); set(8, 6, 1, 9, 3, [SAND, GRASS], (p) => stones(p, CORAL)); }
  if (kind === 'fire') { set(1, 10, 1, 14, 6, null, (p) => fort(p, BASALT, STONE)); set(2, 5, 3, 22, 5, null, mine); set(3, 4, 4, 24, 4, null, (p) => tower(p, BASALT, STONE, 14)); hut(4, [GRASS, BASALT], { wall: BASALT }); ship(5); }
  if (kind === 'ice') { times(4, (i) => set(1 + i, 5, 1, 14, 2, [SNOW], igloo)); set(6, 5, 2, 18, 4, [SNOW], mine); set(7, 4, 2, 18, 4, [SNOW], (p) => tower(p, ICE, PLASTER, 12)); ship(8); ship(9); }
  if (kind === 'jungle') { set(1, 10, 2, 18, 5, [GRASS], temple); hut(2, [GRASS], { roof: LEAVES }); times(2, (i) => set(3 + i, 6, 2, 18, 3, [GRASS], (p) => stones(p, MOSSY))); set(6, 4, 3, 18, 3, [GRASS], (p) => tower(p, MOSSY, STONE, 14)); ship(7); }
  if (kind === 'needles') { bridges(m); times(3, (i) => set(1 + i, 3, 6, 26, 1, [GRASS], (p) => house(p, 'hut', wood, 0.2))); set(5, 3, 6, 26, 1, [GRASS], (p) => tower(p, STONE, MOSSY, 9)); set(6, 5, 6, 26, 3, null, (p) => stones(p, STONE)); ship(7); ship(8); set(9, 4, -4, -1, 2, null, stilts); }
  if (kind === 'mushroom') { times(4, (i) => set(1 + i, 4, 2, 16, 2, [LILAC], capHouse)); set(6, 6, 2, 16, 3, [LILAC], (p) => stones(p, CRYSTAL)); set(7, 5, 3, 16, 3, [LILAC], mine); ship(8); }
  if (kind === 'dunes') { set(1, 13, 2, 9, 7, null, pyramid); set(2, 6, 2, 18, 3, [REDSAND], (p) => stones(p, MARBLE)); hut(3, [REDSAND], { wall: PLASTER, roof: PLANKS, foot: BRICK }); set(4, 5, 3, 18, 4, [REDSAND], mine); set(5, 4, 3, 18, 3, [REDSAND], (p) => tower(p, BRICK, PLASTER, 10)); ship(6); }
  if (kind === 'village') village(m, set, wood);
}
function village(m: Making, set: (salt: number, r: number, low: number, high: number, slack: number, on: number[] | null, make: (p: Site) => void) => void, wood: { wall: number; post: number; roof: number; floor: number; foot: number }) {
  // Houses in two rows along a street, a well at its middle, fields behind them.
  const { cells, tops, s } = m, C = SIZE / 2;
  for (let x = C - 34; x <= C + 34; x++) for (let z = C - 1; z <= C + 1; z++) { const t = tops[x + z * SIZE]; if (t > SEA) cells[at(x, t, z)] = chance(s, x, z, 220) < 0.7 ? STONE : SAND; }
  for (let i = 0; i < 6; i++) { const x = C - 27 + (i % 3) * 27 + Math.floor(chance(s, i, 221) * 5) - 2, z = C + (i < 3 ? -8 : 8); m.taken.push([x, z, 5]); house(site(m, x, tops[x + z * SIZE], z, i < 3 ? 0 : 2), 'house', { ...wood, wall: [PLASTER, YELLOW, PLANKS, BLUE, PLASTER, BRICK][i], roof: [RED, BRICK, RED, PLANKS, BRICK, TRUNK][i] }, 0.04); }
  const w = site(m, C - 13, tops[C - 13 + C * SIZE], C, 0); m.taken.push([C - 13, C, 3]); w.clear(2, 5); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { w.put(a, 0, c, STONE); if (wall(a, c, 1) && Math.abs(a) < 2 && Math.abs(c) < 2) w.put(a, 1, c, STONE); } for (let b = 0; b > -7; b--) w.put(0, b, 0, w.y + b <= SEA ? WATER : AIR); for (const a of [-1, 1]) for (let b = 2; b <= 3; b++) w.put(a, b, 0, TRUNK); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) w.put(a, 4, c, RED);
  for (const [n, x, z] of [[0, C - 14, C - 20], [1, C + 13, C + 20], [2, C + 14, C - 20]]) { m.taken.push([x, z, 5]); const f = site(m, x, tops[x + z * SIZE], z, 0); f.clear(5, 4); for (let a = -5; a <= 5; a++) for (let c = -4; c <= 4; c++) { const edge = wall(a, c, 5, 4); f.put(a, 0, c, edge ? TRUNK : c === 0 ? WATER : EARTH); f.foot(a, c, EARTH); if (!edge && c) f.put(a, 1, c, f.luck(a * 5 + c * 77 + n) < 0.65 ? CROP : SPROUT); } }
  set(1, 5, 2, 9, 3, [GRASS], mill); set(2, 4, 1, 9, 3, null, light); set(3, 5, 2, 9, 3, [GRASS], mine); set(4, 4, 2, 9, 3, [GRASS], (p) => tower(p, STONE, BRICK, 9)); set(5, 6, -6, -2, 3, null, wreck);
}
/** Bridges of planks between the pillars, and ropes down to the water. */
function bridges(m: Making) {
  const { s, cells, tops } = m, put = (x: number, y: number, z: number, k: number) => { if (inside(x, y, z) && (cells[at(x, y, z)] === AIR || cells[at(x, y, z)] === WATER)) cells[at(x, y, z)] = k; };
  for (let b = 0; b < SIZE / NEEDLE; b++) for (let a = 0; a < SIZE / NEEDLE; a++) {
    const p = pillar(s, a, b); if (!p) continue;
    for (const q of [pillar(s, a + 1, b), pillar(s, a, b + 1)]) {
      if (!q) continue; const long = Math.hypot(q.x - p.x, q.z - p.z), n = Math.ceil(long * 1.5), from = (p.r - 1.5) / long, to = 1 - (q.r - 1.5) / long; if (Math.abs(q.top - p.top) > (to - from) * long * 0.8) continue;
      const side = Math.abs(q.x - p.x) > Math.abs(q.z - p.z) ? [0, 1] : [1, 0];
      for (let i = 0; i <= n; i++) { const t = i / n; if (t < from || t > to) continue; const u = (t - from) / (to - from), y = Math.round(mid(p.top, q.top, u)), x = Math.floor(mid(p.x, q.x, t)), z = Math.floor(mid(p.z, q.z, t)); for (let e = 0; e < 2; e++) put(x + side[0] * e, y, z + side[1] * e, PLANKS); }
    }
    // Two ropes on every pillar, right at the rock.
    for (const u of [-1, 1]) { const z = Math.floor(p.z); for (let d = 3; d < 13; d++) { const x = Math.floor(p.x) + u * d; if (!inside(x, 1, z) || tops[x + z * SIZE] >= p.top) continue; for (let y = p.top; y > SEA - 3 && !isSolid(cells[at(x, y, z)]); y--) put(x, y, z, ROPE); if (cells[at(x, SEA, z)] === ROPE) { /* the way up begins in the water */ } break; } }
  }
}
/** Trees, flowers and all that grows on the island by itself. */
export function plants(m: Making, tree: (x: number, y: number, z: number, form: 'round' | 'flat' | 'fir', p: number) => void, sx: number, sz: number) {
  const { s, cells, tops, kind } = m, G = kind === 'jungle' ? 5 : 6;
  for (let gz = 1; gz < SIZE / G - 1; gz++) for (let gx = 1; gx < SIZE / G - 1; gx++) {
    const x = gx * G + Math.floor(chance(s, gx, gz, 60) * (G - 1)), z = gz * G + Math.floor(chance(s, gx, gz, 61) * (G - 1)), top = tops[x + z * SIZE], on = cells[at(x, top, z)], p = chance(s, gx, gz, 62), q = chance(s, gx, gz, 64);
    if (top <= SEA || isTaken(m, x, z, 3) || Math.hypot(x - sx, z - sz) < 4 || cells[at(x, top + 1, z)] !== AIR) continue;
    if (kind === 'palm' || kind === 'dunes') { if ((on === GRASS && p < 0.7) || (kind === 'palm' && on === SAND && top > SEA + 1 && p < 0.3)) grown(m, x, top + 1, z, 'palm', q); else if (on === REDSAND && p < 0.3) for (let y = 1; y <= 2 + q * 3; y++) cells[at(x, top + y, z)] = CACTUS; }
    else if (kind === 'jungle') { if (on === GRASS && p < 0.86) { if (q < 0.6) grown(m, x, top + 1, z, 'giant', q / 0.6); else tree(x, top + 1, z, 'round', q); } }
    else if (kind === 'mushroom') { if (on === LILAC && p < 0.5) grown(m, x, top + 1, z, 'mushroom', q); else if (on === LILAC && p < 0.62) tree(x, top + 1, z, 'round', q); }
    else if (on === SNOW ? p < 0.4 : on === GRASS && p < (kind === 'village' ? 0.25 : 0.4)) tree(x, top + 1, z, on === SNOW ? 'fir' : p < 0.1 ? 'flat' : 'round', q);
  }
  for (let z = 1; z < SIZE - 1; z++) for (let x = 1; x < SIZE - 1; x++) {
    const top = tops[x + z * SIZE], i = at(x, top + 1, z), on = cells[i - LAYER], p = chance(s, x, z, 70), bed = wave2(s + 80, x / 7, z / 7);
    if (on === SAND && top < SEA && top > SEA - 7 && (kind === 'palm' || kind === 'needles') && cells[i] === WATER && p < 0.05 && !isTaken(m, x, z, 1)) { for (let b = 0; b <= p * 60 && top + 1 + b < SEA; b++) cells[i + b * LAYER] = CORAL; continue; }
    if (cells[i] !== AIR || (on !== GRASS && on !== LILAC)) continue;
    if (on === LILAC) { if (p < 0.03) cells[i] = MUSHROOM; else if (bed > 0.6 && p < 0.12) cells[i] = FLOWER_B; else if (p < 0.08) cells[i] = TUFT; }
    else if (bed > (kind === 'village' ? 0.45 : 0.6) && p < 0.14) cells[i] = [FLOWER_R, FLOWER_Y, FLOWER_B][Math.floor(wave2(s + 81, x / 12, z / 12) * 2.999)]; else if (p < (kind === 'jungle' ? 0.16 : 0.075)) cells[i] = TUFT;
  }
}
/** The nearest place on land where somebody can stand, looking from there towards the middle of the island. */
export function shore(cells: Uint8Array, x: number, z: number): { x: number; y: number; z: number } {
  const C = SIZE / 2, l = Math.hypot(C - x, C - z) || 1;
  for (const far of [0, 6, -6, 12, -12, 20, -20, 30, -30]) for (let d = 0; d < l; d++) {
    const X = Math.floor(x + (C - x) / l * d - (C - z) / l * far), Z = Math.floor(z + (C - z) / l * d + (C - x) / l * far); if (X < 2 || Z < 2 || X > SIZE - 3 || Z > SIZE - 3) continue;
    let y = HIGH - 2; while (y > SEA && !isSolid(cells[at(X, y, Z)])) y--; if (y <= SEA || y > SEA + 4) continue; const k = cells[at(X, y, Z)]; if (k === LEAVES || k === PALM || k === FIR || k === CAP || k === EMBER || k === CACTUS) continue;
    if ([1, 2].every((b) => { const q = cells[at(X, y + b, Z)]; return q === AIR || isPlant(q); })) return { x: X + 0.5, y: y + 1, z: Z + 0.5 };
  }
  return { x: C + 0.5, y: HIGH - 8, z: C + 0.5 };
}
