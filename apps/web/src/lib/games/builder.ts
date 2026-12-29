// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Builder, the game of a small island made of cubes: dig, collect, make things, build, and come through the nights.
 * This file is the world and its rules and knows nothing of the screen (ui/builder3d draws it, ui/Builder.tsx has the
 * window and the controls).
 *
 * A world comes from its seed, so only the cubes somebody changed are kept (`edits`). Axes: x to the right, y up,
 * z towards the viewer; one cube is one unit. Looking along yaw 0 is looking along -z. If the making of the island is
 * ever changed, kept worlds must go on with the old way (KeptWorld.v), or their edits land in the wrong places.
 *
 * The island of the seed is the first of many (builderIsles.ts): a boat goes over the sea to the next ones. One island is
 * there at a time; what was changed on the others waits in `others`.
 *
 * Two ways to play: 'adventure' (collect what you build with, eat, fight or avoid what comes in the dark) and 'free'
 * (every cube without end, flying, no monsters).
 */
import { ACROSS, AIR, ANCHOR, APPLE, BAR, BASALT, BASE, BED, BENCH, BLUE, BOAT, BREAD, BRICK, CACTUS, CAP, CARROT, CELLS, CHEST, COAL, COAL_ORE, COCONUT, COPPER, COPPER_ORE, CORAL, CROP, CRYSTAL, DOOR_X, DOOR_Z, DUST, EARTH, EGG, EMBER, FEATHER, FIR, FISH, FLOWER_B, FLOWER_R, FLOWER_Y, FOOD, GLASS, GOLD, GOO, GRASS, GRILL, HIGH, ICE, JELLY, KILN, LAMP, LANTERN, LAST, LAYER, LEAVES, LILAC, MARBLE, MEAT, MOSSY, MUSHROOM, NAMES, OMELETTE, OPEN_X, OPEN_Z, ORDER, PALM, PEBBLES, PICK, PLANKS, PLASTER, RED, REDSAND, ROAST, ROPE, SAND, SAPLING, SEA, SEEDS, SHIELD, SIZE, SLING, SNOW, SPROUT, STEP, STEW, STONE, SUN, SUN_ORE, SWORD, TORCH, TRUNK, TUFT, WATER, WOOL, YELLOW, at, chance, glow, hills, inside, isCube, isDoor, isPlant, isSolid, lasts, mid, ramp, soft, toolOf, wave2, wave3 } from './builderBase';
import type { Tool } from './builderBase';
import { CHART, ISLES, buildings, findsOf, ground, isTaken, isleAt, isleSeed, plants, shore, type Find, type Isle, type Making } from './builderIsles';

export * from './builderBase';
export { CHART, ISLES, isleAt, type Isle } from './builderIsles';
/** Seconds to dig a cube with bare hands and with the wooden, stone, copper and crystal pick. 0: not with that. The harder a thing is, the longer it takes with every tool. */
type Times = [number, number, number, number, number];
const QUICK: Times = [0.35, 0.3, 0.25, 0.2, 0.16], SOFT: Times = [0.8, 0.65, 0.5, 0.38, 0.28], WOOD: Times = [2.6, 1.8, 1.2, 0.8, 0.55], HARD: Times = [6, 2.2, 1.5, 1, 0.7];
const DIG: Record<number, Times> = {
  [GRASS]: SOFT, [EARTH]: SOFT, [SAND]: SOFT, [REDSAND]: SOFT, [SNOW]: SOFT, [LILAC]: SOFT, [ICE]: SOFT, [CORAL]: SOFT, [CAP]: QUICK, [PALM]: QUICK, [LANTERN]: QUICK, [GOLD]: WOOD, [MARBLE]: HARD, [MOSSY]: HARD, [BASALT]: HARD, [EMBER]: [0, 3, 2.2, 1.5, 1], [LEAVES]: QUICK, [FIR]: QUICK, [WOOL]: QUICK, [JELLY]: QUICK, [GLASS]: QUICK, [LAMP]: QUICK, [CACTUS]: SOFT, [TRUNK]: WOOD, [PLANKS]: WOOD, [BENCH]: WOOD, [CHEST]: WOOD, [BED]: SOFT,
  [DOOR_X]: WOOD, [DOOR_Z]: WOOD, [OPEN_X]: WOOD, [OPEN_Z]: WOOD, [STONE]: HARD, [BRICK]: HARD, [KILN]: HARD, [PLASTER]: WOOD, [RED]: WOOD, [YELLOW]: WOOD, [BLUE]: WOOD,
  [COAL_ORE]: [0, 2.6, 1.8, 1.2, 0.85], [COPPER_ORE]: [0, 0, 2.2, 1.5, 1.05], [CRYSTAL]: [0, 0, 0, 2, 1.35], [SUN_ORE]: [0, 0, 0, 0, 1.9],
};
/** Seconds it takes with this pick; 0 if it cannot be done. */
export const digTime = (k: number, pick: number) => DIG[k]?.[pick] ?? 0;
/** The weakest pick that can dig it, in words. */
export const needsPick = (k: number) => ['', 'the wooden pick', 'the stone pick', 'the copper pick', 'the crystal pick'][DIG[k]?.findIndex((t) => t > 0) ?? 0] ?? '';

/** `at`: made next to a workbench or a kiln. */
export interface Recipe { id: string; gives: number; n: number; needs: [number, number][]; at?: 'bench' | 'kiln'; tool?: [Tool, 1 | 2 | 3 | 4]; name: string }
const R = (id: string, gives: number, n: number, needs: [number, number][], at?: 'bench' | 'kiln'): Recipe => ({ id, gives, n, needs, at, name: NAMES[gives] });
const T = (id: string, name: string, tool: [Tool, 1 | 2 | 3 | 4], needs: [number, number][]): Recipe => ({ id, name, gives: { pick: PICK, sword: SWORD, shield: SHIELD }[tool[0]] + tool[1] - 1, n: 1, tool, needs, at: 'bench' });
export const RECIPES: Recipe[] = [
  R('planks', PLANKS, 4, [[TRUNK, 1]]), R('bench', BENCH, 1, [[PLANKS, 4]]),
  T('pick0', 'Wooden pick', ['pick', 1], [[PLANKS, 5]]), T('pick1', 'Stone pick', ['pick', 2], [[PLANKS, 2], [STONE, 3]]), T('pick2', 'Copper pick', ['pick', 3], [[PLANKS, 2], [BAR, 3]]), T('pick3', 'Crystal pick', ['pick', 4], [[PLANKS, 2], [CRYSTAL, 3]]),
  T('sword1', 'Stone sword', ['sword', 1], [[PLANKS, 1], [STONE, 2]]), T('sword2', 'Copper sword', ['sword', 2], [[PLANKS, 1], [BAR, 2]]), T('sword3', 'Crystal sword', ['sword', 3], [[PLANKS, 1], [CRYSTAL, 4]]),
  T('shield1', 'Copper shield', ['shield', 1], [[PLANKS, 2], [BAR, 4]]), T('shield2', 'Sun shield', ['shield', 2], [[CRYSTAL, 4], [SUN, 2]]),
  R('torch', TORCH, 4, [[PLANKS, 1], [COAL, 1]]), R('lamp', LAMP, 3, [[PLANKS, 2], [CRYSTAL, 1]]), R('lamp2', LAMP, 1, [[PLANKS, 1], [DUST, 2]]),
  R('kiln', KILN, 1, [[STONE, 8]], 'bench'), R('chest', CHEST, 1, [[PLANKS, 6]], 'bench'), R('door', DOOR_X, 1, [[PLANKS, 4]], 'bench'), R('bed', BED, 1, [[WOOL, 3], [PLANKS, 3]], 'bench'), R('bed2', BED, 1, [[FEATHER, 6], [PLANKS, 3]], 'bench'), R('boat', BOAT, 1, [[PLANKS, 8]], 'bench'), R('sling', SLING, 1, [[PLANKS, 2], [WOOL, 1]], 'bench'),
  R('pebbles', PEBBLES, 8, [[STONE, 1]]), R('rope', ROPE, 6, [[WOOL, 1]]), R('jelly', JELLY, 1, [[GOO, 3]]),
  R('coal', COAL, 1, [[TRUNK, 2]], 'kiln'), R('bar', BAR, 1, [[COPPER, 1], [COAL, 1]], 'kiln'), R('glass', GLASS, 4, [[SAND, 4], [COAL, 1]], 'kiln'), R('brick', BRICK, 4, [[EARTH, 4], [COAL, 1]], 'kiln'),
  R('stew', STEW, 1, [[CARROT, 2], [MUSHROOM, 1]], 'kiln'), R('bread', BREAD, 1, [[SEEDS, 5]], 'kiln'), R('omelette', OMELETTE, 1, [[EGG, 2]], 'kiln'), R('roast', ROAST, 1, [[MEAT, 1]], 'kiln'), R('grill', GRILL, 1, [[FISH, 1]], 'kiln'),
  R('plaster', PLASTER, 6, [[SAND, 4], [STONE, 2]]), R('red', RED, 6, [[PLASTER, 6], [FLOWER_R, 1]]), R('yellow', YELLOW, 6, [[PLASTER, 6], [FLOWER_Y, 1]]), R('blue', BLUE, 6, [[PLASTER, 6], [FLOWER_B, 1]]),
];

/** What to try next, for somebody who has never played: one line at a time under the picture. And what is said when it is done. */
export const GOALS: [string, string][] = [
  ['Dig three trunks of a tree.', 'Trunks!'], ['Open the bag and make planks.', 'Planks!'], ['Make a workbench and put it down.', 'Now you can make real tools'], ['Beside the workbench make a wooden pick. With it dig stone, and make a stone pick.', 'Now stone is easy'],
  ['Build a small hut: put twelve cubes somewhere.', 'A good start for a hut'], ['Find coal, the black dots in the rock, and put up a torch.', 'Monsters stay away from the light'], ['Come through a night.', 'You came through the night!'], ['Make a sword beside the workbench.', 'Let them come!'],
  ['Make a kiln out of eight stones.', 'The kiln is hot'], ['Dig copper, the orange dots, and melt it to a bar in the kiln.', 'Your first copper bar'], ['Shear a sheep for its wool: do not hit it.', 'So soft!'], ['Sleep in a bed of your own.', 'Good morning!'],
  ['Make a copper pick.', 'Now crystals can be dug'], ['Beat a Rockling down in a cave.', 'It was no stone after all'], ['Dig crystals and make the crystal pick.', 'The best pick there is'], ['Plant carrot seeds and dig the ripe carrots.', 'Your own garden!'],
  ['Find an old chest in the ruins.', 'What a find!'], ['Climb to the top of the flat mountain.', 'What a view!'], ['Beat the King of the Grumbles. He comes every fifth night.', 'The King is beaten!'],
  ['Make a boat beside the workbench, and put it on the sea.', 'All aboard!'], ['Sail to an island on the horizon.', 'Land ahoy! A new island'],
];
/** The order in which the goals are shown. The boat came later, but belongs in the middle. */
const PATH = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 19, 20, 12, 13, 14, 15, 16, 17, 18];

export interface Body { x: number; y: number; z: number; vy: number; ground: boolean; wet: boolean }
export type Kind = 'grumble' | 'sproing' | 'puffcap' | 'flit' | 'rockling' | 'king' | 'penguin' | 'sheep' | 'hen';
export interface Mob extends Body { id: number; kind: Kind; h: number; hp: number; hurt: number; push: [number, number]; think: number; walk: boolean; t: number; /** Until a sheep has wool or a hen an egg again. */ gift: number; /** A Rockling that has noticed somebody. */ awake: boolean }
/** Half hearts it takes away, blows it stands, how fast it walks, how wide and high it is, points for beating it. */
export const MOBS: Record<Kind, { hp: number; hurt: number; v: number; r: number; high: number; bad: boolean; points: number; name: string }> = {
  grumble: { hp: 4, hurt: 3, v: 2.3, r: 0.35, high: 0.9, bad: true, points: 10, name: 'A Grumble' }, sproing: { hp: 3, hurt: 2, v: 4.2, r: 0.32, high: 0.8, bad: true, points: 15, name: 'A Sproing' }, puffcap: { hp: 4, hurt: 2, v: 1.3, r: 0.32, high: 1.1, bad: true, points: 20, name: 'A Puffcap' },
  flit: { hp: 2, hurt: 2, v: 3.8, r: 0.28, high: 0.5, bad: true, points: 15, name: 'A Flit' }, rockling: { hp: 10, hurt: 5, v: 1.9, r: 0.42, high: 0.95, bad: true, points: 40, name: 'A Rockling' }, king: { hp: 36, hurt: 5, v: 2.7, r: 0.75, high: 1.9, bad: true, points: 300, name: 'The King of the Grumbles' },
  penguin: { hp: 4, hurt: 0, v: 0.9, r: 0.3, high: 0.9, bad: false, points: 0, name: 'A penguin' }, sheep: { hp: 5, hurt: 0, v: 0.8, r: 0.4, high: 1, bad: false, points: 0, name: 'A sheep' }, hen: { hp: 3, hurt: 0, v: 1.1, r: 0.25, high: 0.6, bad: false, points: 0, name: 'A hen' },
};
/** What flies: a pebble from the sling, or a spore from a Puffcap. */
export interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; mine: boolean; t: number }
export interface Target { x: number; y: number; z: number; nx: number; ny: number; nz: number; kind: number; d: number }
export type Mode = 'adventure' | 'free';
export type Things = Record<number, number>;
/** One place in the bag or in a chest: what lies there and how many. `w`: how often a tool can still be used. */
export type Stack = { k: number; n: number; w?: number };
export type Bag = (Stack | null)[];
/** A thing on the ground. `wait`: seconds until it can be picked up, so that what was thrown does not come straight back. */
export interface Drop extends Body, Stack { id: number; vx: number; vz: number; t: number; wait: number }
export interface World { seed: number; cells: Uint8Array; sky: Uint8Array; lamp: Uint8Array; edits: Map<number, number>; dirty: Set<number>; start: { x: number; y: number; z: number };
  /** Which island of the chart it is, and the way the first one was made: those from before 1.274 have no other buildings than the ruins. */ isle: [number, number]; kind: Isle; made: 1 | 2; /** What the old chests are, by their place. */ finds: Map<number, Find>;
  /** While others are on the island: every change in the order it was made, as place * 256 + kind, for their devices. */ told?: number[]; /** While a guest does something: what stood where, and what the guest left there. */ mark?: Marks | null }
/** What one guest changed: what stood there before the first change (and what lay in a chest), and what the guest left there. */
export type Marks = Map<number, { was: number; left: number; box?: Bag }>
/** A boat on the water: its middle, where it looks, and how fast it goes. */
export interface Boat { id: number; x: number; z: number; h: number; v: number }
/** What waits on an island one is not on. */
export interface KeptIsle { edits: string; home: number[]; chests: [number, Places][]; growing: [number, number][]; drops: number[][]; boats: number[][]; /** Chests that a guest put there: whose they are. */ whose?: [number, string][] }
/** The bag has rows of eight places, the first of them is the bar under the picture. Up to 99 of a kind lie in one place. */
export const SLOTS = 8, BAG = 32, BOX = 24, STACK = 99, LYING = 80, HP = 16, FULL = 16, AIR_S = 16, HUNGRY = 5, REACH = 5, DAY_S = 360, SCORE_MAX = 1_000_000;
export interface Game {
  world: World; mode: Mode; phase: 'ready' | 'play' | 'out';
  me: Body & { yaw: number; pitch: number; fly: boolean; fell: number; safe: number; since: number; step: number; /** Seconds one can still stay under water. */ air: number; /** The boat one sits in. */ boat: Boat | null };
  boats: Boat[]; others: Record<string, KeptIsle>;
  /** Half hearts, and how full one is (0 to 16). */
  hp: number; food: number; bag: Bag; slot: number; drops: Drop[]; /** Seconds until an animal may come back. */ herd: number;
  /** The time of day, 0 to 1: 0 is sunrise. And which day it is. */
  time: number; day: number; points: number; best: number; goal: number; put: number;
  mobs: Mob[]; shots: Shot[]; next: number; spawnIn: number; /** Seconds until the sling is ready again. */ loaded: number; dig: { i: number; p: number; hit: number } | null; home: { x: number; y: number; z: number }; bed: boolean;
  chests: Map<number, Bag>; growing: Map<number, number>; second: number; /** The last night the King came. */ king: number;
  /** Others on the island (see "Playing together" at the end). On the owner's device each guest is a Game of their own that shares the world with the owner's. */
  folk: Game[]; /** What happened to this guest and is not told yet. */ out?: Happened; whose: Map<number, string>; /** The bags of guests who were here, the newest last. */ kin: [string, Places][];
  /** This is a guest: who, on whose island, and what the owner lets guests do. */ guest?: string; owner?: Game; rights: { build: boolean; chests: boolean };
  /** This device is a guest's: it only moves its own player, and everything else is the owner's word. */ away?: boolean;
}
export interface Input { side: number; ahead: number; jump: boolean; down: boolean; dig: boolean; dir: [number, number, number] }
/** What a guest's device asks the owner's for, because a hand was used or a fall ended. */
export interface Asks { dig?: number; boat?: number; hit?: number; fell?: number }
export interface Happened { asks?: Asks; dug?: number; at?: [number, number, number]; tick?: number; tap?: boolean; hard?: boolean; says?: string; put?: number; hurt?: boolean; popped?: { x: number; y: number; z: number; kind: Kind }[]; hit?: boolean; squeak?: boolean; gift?: number; night?: boolean; dawn?: boolean; king?: boolean; out?: boolean; heal?: boolean; land?: boolean; splash?: boolean; jump?: boolean; bounce?: boolean; goal?: number; ate?: boolean; hungry?: boolean; /** The air is running out. */ gasp?: boolean; door?: boolean; slept?: boolean; shot?: boolean; spat?: boolean; open?: 'chest' | 'make'; chest?: number; /** What was picked up from the ground. */ got?: number; /** A tool that is used up. */ broke?: number; /** Into the boat, or out of it. */ aboard?: boolean; ashore?: boolean; /** The boat is at the edge: to which island, seen from this one. */ sail?: [number, number] }

export const hold = (g: Game) => g.bag[g.slot]?.k ?? 0;
/** What is at a place; around the island there is only the sea. */
export const cell = (w: World, x: number, y: number, z: number) => (y < 0 ? BASE : y >= HIGH ? AIR : x < 0 || z < 0 || x >= SIZE || z >= SIZE ? (y <= SEA ? WATER : AIR) : w.cells[x + z * SIZE + y * LAYER]);

/** The things in the old chests, by what they are worth. */
const LOOT: [number, number][][] = [[[TORCH, 6], [APPLE, 3], [PLANKS, 12]], [[BAR, 3], [SEEDS, 4], [WOOL, 2]], [[CRYSTAL, 3], [STEW, 1], [ROPE, 6]], [[SUN, 1], [CRYSTAL, 2], [BAR, 4]]];

/** Makes the island. It hands back control now and then with how far it is (0 to 1), so that a bar can move. */
export function* makeWorld(seed: number, edits: Map<number, number> = new Map(), isle: [number, number] = [0, 0], made: 1 | 2 = 2): Generator<number, World> {
  const kind = isleAt(seed, ...isle), finds = new Map<number, Find>(); if (kind !== 'home') return yield* makeIsle(seed, edits, isle, kind, made);
  const cells = new Uint8Array(CELLS), tops = new Int16Array(LAYER), cliff = new Uint8Array(LAYER), land1 = new Uint8Array(LAYER), C = SIZE / 2, s = seed | 0;
  // The flat mountain lies in the north, a little to one side. The west of the island is a red desert, the east is cold.
  const mx = C + (chance(s, 1, 2) - 0.5) * 22, mz = C - 23 - chance(s, 3, 4) * 6;
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const r = Math.hypot(x - C + 0.5, z - C + 0.5) / C, n = hills(s, x / 24, z / 24), land = ramp(0.95, 0.6, r + (n - 0.5) * 0.45), i = x + z * SIZE;
      let h = mid(7, SEA + 2.4 + (wave2(s + 9, x / 21, z / 21) * 0.8 + wave2(s + 10, x / 9, z / 9) * 0.2) ** 2 * 13, land);
      const e = Math.hypot((x - mx) / 28, (z - mz) / 17) + (hills(s + 20, x / 9, z / 9) - 0.5) * 0.55, m = ramp(1, 0.74, e) * ramp(0.96, 0.82, r);
      h = mid(h, SEA + 23 + wave2(s + 30, x / 8, z / 8) * 1.8, m);
      const top = Math.max(2, Math.min(HIGH - 9, Math.round(h))), side = (x - C) / C + (wave2(s + 33, x / 13, z / 13) - 0.5) * 0.35;
      // 0 meadow, 1 desert, 2 snow.
      const kind = side < -0.36 && m < 0.5 ? 1 : side > 0.38 || (m > 0.9 && side > 0.12) ? 2 : 0; land1[i] = kind;
      tops[i] = top; cliff[i] = m > 0.12 && m < 0.93 ? 1 : 0;
      const beach = top <= SEA + 1, crust = beach ? SAND : kind === 1 ? REDSAND : kind === 2 ? SNOW : GRASS;
      for (let y = 0; y <= Math.max(top, SEA); y++) {
        let k = y > top ? WATER : y === 0 ? BASE : y < top - 2 || cliff[i] ? STONE : y === top || beach || kind === 1 ? crust : EARTH;
        // Tunnels in the rock, some of them open in the cliffs, and wide halls deep down.
        if (k !== WATER && top > SEA + 2 && y > 1 && (y < top - 2 || cliff[i])) {
          if (tunnel(s, x, y, z)) k = AIR;
        }
        cells[i + y * LAYER] = k;
      }
    }
    if (z % 12 === 11) yield z / SIZE * 0.72;
  }
  // Knots of ore in the rock. Coal is everywhere, copper lower, crystals lower still, sunstone only at the very bottom.
  vein(s, cells, COAL_ORE, 520, 4, 42, 7); vein(s, cells, COPPER_ORE, 330, 2, 28, 6); vein(s, cells, CRYSTAL, 260, 2, 15, 5); vein(s, cells, SUN_ORE, 70, 1, 7, 3);
  // Where the game begins: on the grass in the south, with the mountain in view.
  let sx = Math.floor(C), sz = Math.floor(C) + 20, even = Infinity;
  for (let z = Math.floor(C) + 6; z < SIZE - 16; z += 2) for (let x = Math.floor(C) - 24; x < C + 24; x += 2) {
    const h = tops[x + z * SIZE]; if (cells[at(x, h, z)] !== GRASS) continue;
    // Even ground, nothing high right in front, and not too near the mountain.
    let v = Math.abs(z - C - 24) * 0.5 + Math.abs(x - mx) * 0.3; for (let b = -14; b <= 3; b++) for (let a = -4; a <= 4; a++) v += Math.max(0, tops[x + a + (z + b) * SIZE] - h) * (b > -7 ? 1.6 : 0.8) + Math.max(0, h - 2 - tops[x + a + (z + b) * SIZE]) * 0.4;
    if (v < even) { even = v; sx = x; sz = z; }
  }
  const m: Making = { s, kind, cells, tops, finds, taken: [] }; if (made > 1) buildings(m, (x, z) => Math.hypot(x - sx, z - sz) > 17 && !(Math.abs(x - sx) < 9 && z < sz && z > sz - 26));
  // Trees: round ones and umbrella trees in the meadow, firs in the snow, cactuses in the desert. Then flowers and tufts.
  for (let gz = 1; gz < SIZE / 6 - 1; gz++) for (let gx = 1; gx < SIZE / 6 - 1; gx++) {
    const x = gx * 6 + Math.floor(chance(s, gx, gz, 60) * 5), z = gz * 6 + Math.floor(chance(s, gx, gz, 61) * 5), top = tops[x + z * SIZE], on = cells[at(x, top, z)];
    if (Math.hypot(x - sx, z - sz) < 6 || (Math.abs(x - sx) < 4 && z < sz && z > sz - 18) || isTaken(m, x, z, 3)) continue;
    const p = chance(s, gx, gz, 62);
    if (on === REDSAND) { if (p < 0.4) for (let y = 1; y <= 2 + p * 6; y++) cells[at(x, top + y, z)] = CACTUS; }
    else if (on === SNOW ? p < 0.55 : on === GRASS && p < 0.5) tree(cells, x, top + 1, z, on === SNOW ? 'fir' : chance(s, gx, gz, 63) < 0.3 ? 'flat' : 'round', chance(s, gx, gz, 64));
  }
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    const i = at(x, tops[x + z * SIZE] + 1, z); if (cells[i - LAYER] !== GRASS || cells[i] !== AIR || (x === sx && z === sz)) continue;
    const p = chance(s, x, z, 70), bed = wave2(s + 80, x / 7, z / 7);
    if (bed > 0.6 && p < 0.14) cells[i] = [FLOWER_R, FLOWER_Y, FLOWER_B][Math.floor(wave2(s + 81, x / 12, z / 12) * 2.999)]; else if (p < 0.075) cells[i] = TUFT;
  }
  glowing(s, cells, tops);
  ruins(cells, tops, land1, s, sx, sz, m);
  yield 0.8;
  for (const [i, k] of edits) if (i >= 0 && i < CELLS) cells[i] = k;
  const w: World = { seed, cells, sky: new Uint8Array(CELLS), lamp: new Uint8Array(CELLS), edits, dirty: new Set(), start: { x: sx + 0.5, y: tops[sx + sz * SIZE] + 1, z: sz + 0.5 }, isle, kind: 'home', made, finds };
  relight(w, 0, 0, SIZE - 1, SIZE - 1);
  w.dirty.clear();
  return w;
}
/** Makes one of the other islands. */
function* makeIsle(seed: number, edits: Map<number, number>, isle: [number, number], kind: Isle, made: 1 | 2): Generator<number, World> {
  const cells = new Uint8Array(CELLS), tops = new Int16Array(LAYER), s = isleSeed(seed, ...isle), m: Making = { s, kind, cells, tops, finds: new Map(), taken: [] };
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const q = ground(kind, s, x, z), i = x + z * SIZE, top = tops[i] = Math.max(2, Math.min(HIGH - 9, Math.round(q.h)));
      for (let y = 0; y <= Math.max(top, SEA); y++) {
        let k = y > top ? WATER : y === 0 ? BASE : y === top ? q.crust : y > top - 3 ? q.under : STONE;
        if (q.holes && top > SEA + 2 && y > 1 && y < top - 2 && tunnel(s, x, y, z)) k = AIR;
        cells[i + y * LAYER] = k;
      }
    }
    if (z % 12 === 11) yield z / SIZE * 0.72;
  }
  const much = { fire: [1.6, 1.2, 0.6, 3], ice: [0.6, 0.6, 2.2, 1], dunes: [0.6, 1.8, 0.8, 2] }[kind as string] ?? [1, 1, 1, 1];
  vein(s, cells, COAL_ORE, 520 * much[0], 4, 42, 7); vein(s, cells, COPPER_ORE, 330 * much[1], 2, 28, 6); vein(s, cells, CRYSTAL, 260 * much[2], 2, 15, 5); vein(s, cells, SUN_ORE, 70 * much[3], 1, 7, 3);
  buildings(m); const start = shore(cells, SIZE / 2, SIZE - 2);
  plants(m, (x, y, z, form, p) => tree(cells, x, y, z, form, p), Math.floor(start.x), Math.floor(start.z)); glowing(s, cells, tops); yield 0.8;
  for (const [i, k] of edits) if (i >= 0 && i < CELLS) cells[i] = k;
  const w: World = { seed, cells, sky: new Uint8Array(CELLS), lamp: new Uint8Array(CELLS), edits, dirty: new Set(), start, isle, kind, made, finds: m.finds };
  relight(w, 0, 0, SIZE - 1, SIZE - 1); w.dirty.clear(); return w;
}
/** Tunnels in the rock, and wide halls deep down. */
function tunnel(s: number, x: number, y: number, z: number) {
  const a = Math.abs(wave3(s + 40, x / 10, y / 6, z / 10) - 0.5), b = Math.abs(wave3(s + 5000, x / 10, y / 6, z / 10) - 0.5);
  return (a < 0.08 && b < 0.095) || (y < SEA - 2 && wave3(s + 9000, x / 12, y / 6, z / 12) > 0.74);
}
/** Knots of ore in the rock. */
function vein(s: number, cells: Uint8Array, kind: number, count: number, low: number, high: number, size: number) {
  for (let n = 0; n < count; n++) {
    let x = 4 + Math.floor(chance(s, n, 50, kind) * (SIZE - 8)), z = 4 + Math.floor(chance(s, n, 51, kind) * (SIZE - 8)), y = low + Math.floor(chance(s, n, 52, kind) * (high - low));
    for (let j = 0; j < size; j++) { if (!inside(x, y, z)) break; const i = at(x, y, z); if (cells[i] === STONE) cells[i] = kind; const d = Math.floor(chance(s, n, 53 + j, kind) * 6), q = d & 1 ? 1 : -1; if (d < 2) x += q; else if (d < 4) z += q; else y = Math.max(1, y + q); }
  }
}
/** Mushrooms glow in the caves, on patches of earth. (They used to stand on the bare rock. Only that ground differs, so islands from before go on as they are: what somebody changed there is laid over it.) */
function glowing(s: number, cells: Uint8Array, tops: Int16Array) {
  for (let y = 2; y < SEA + 14; y++) for (let z = 2; z < SIZE - 2; z++) for (let x = 2; x < SIZE - 2; x++) {
    const i = at(x, y, z), under = cells[i - LAYER]; if (cells[i] !== AIR || (under !== STONE && under !== EARTH) || y >= tops[x + z * SIZE] - 3 || chance(s, x, z, y + 300) >= 0.035) continue;
    cells[i] = MUSHROOM; cells[i - LAYER] = EARTH;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = at(x + a, y, z + b); if (!isSolid(cells[j]) && cells[j - LAYER] === STONE && chance(s, x + a, z + b, y + 301) < 0.6) cells[j - LAYER] = EARTH; }
  }
}
/** Puts a tree into free cells, its trunk from (x, y, z) upwards. Hands back what it put where. */
function tree(cells: Uint8Array, x: number, y: number, z: number, form: 'round' | 'flat' | 'fir', p: number, put = (i: number, k: number) => { cells[i] = k; }) {
  const tall = (form === 'round' ? 4 : 5) + Math.floor(p * 2); if (y + tall + 4 >= HIGH) return;
  const leaf = (X: number, Y: number, Z: number) => { if (inside(X, Y, Z) && cells[at(X, Y, Z)] === AIR) put(at(X, Y, Z), form === 'fir' ? FIR : LEAVES); }, top = y - 1;
  if (form === 'flat') { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { if (a * a + b * b <= 10) leaf(x + a, top + tall, z + b); if (a * a + b * b <= 4) leaf(x + a, top + tall + 1, z + b); } }
  else if (form === 'fir') { for (let c = 2; c <= tall + 2; c++) { const r = c > tall + 1 ? 0 : (tall + 2 - c) % 2 ? 1.5 : Math.min(2.5, (tall + 3 - c) * 0.8); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a * a + b * b <= r * r) leaf(x + a, top + c, z + b); } }
  else for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -1; c <= 2; c++) if (a * a + b * b + (c - 0.4) ** 2 * 1.3 <= 5.6) leaf(x + a, top + tall + c, z + b);
  for (let q = 1; q <= tall; q++) put(at(x, top + q, z), TRUNK);
}
/** Old walls somebody left behind, each with a chest: two in the open, one on the mountain, one deep in the rock. */
function ruins(cells: Uint8Array, tops: Int16Array, land: Uint8Array, s: number, sx: number, sz: number, m: Making) {
  for (let n = 0; n < 5; n++) for (let q = 0; q < 400; q++) {
    const x = 14 + Math.floor(chance(s, n, 110, q) * (SIZE - 28)), z = 14 + Math.floor(chance(s, n, 111, q) * (SIZE - 28)), top = tops[x + z * SIZE], want = [1, 2, 0, 0, 0][n], deep = n === 4, high = n === 3;
    if (Math.hypot(x - sx, z - sz) < 22 || top < SEA + 3 || isTaken(m, x, z, 6) || (high ? top < SEA + 21 : deep ? top < SEA + 6 : land[x + z * SIZE] !== want || top > SEA + 12)) continue;
    let flat = true; for (let a = -3; a <= 3 && flat; a++) for (let b = -3; b <= 3; b++) if (Math.abs(tops[x + a + (z + b) * SIZE] - top) > (deep ? 9 : 1)) { flat = false; break; }
    if (!flat) continue;
    const y = deep ? 5 : top;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      const wall = Math.max(Math.abs(a), Math.abs(b)) === 3; cells[at(x + a, y, z + b)] = BRICK;
      for (let c = 1; c <= 5; c++) { const i = at(x + a, y + c, z + b), up = deep ? 4 : 1 + Math.floor(chance(s, x + a, z + b, 112) * 4); if (c > 4 && !deep) { cells[i] = AIR; continue; } cells[i] = wall && c <= up && !(b === 3 && a === 0 && c < 3) ? (chance(s, a, b, c + 113) < 0.3 ? STONE : BRICK) : c === 5 ? BRICK : AIR; }
    }
    cells[at(x, y + 1, z - 2)] = CHEST; if (deep) for (const a of [-2, 2]) { cells[at(x + a, y + 1, z - 2)] = MUSHROOM; cells[at(x + a, y, z - 2)] = EARTH; }
    break;
  }
}

// ---- Light. Two numbers for every cell, 0 to 15: what comes from the sky, and what comes from lamps.
const queue = new Int32Array(CELLS * 2);
/** How much light is lost on the way into a cell; 99 lets none in. */
const loss = (k: number) => (k === AIR || k === GLASS || glow(k) || k === BED || isDoor(k) || isPlant(k) ? 1 : k === WATER || k === LEAVES || k === FIR ? 2 : 99);
/** Works the light out anew between two corners (all heights), with what shines in from around. Marks the changed parts of the world. */
function relight(w: World, x0: number, z0: number, x1: number, z1: number) {
  x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(SIZE - 1, x1); z1 = Math.min(SIZE - 1, z1);
  const { cells } = w, wide = x1 - x0 + 1, deep = z1 - z0 + 1;
  let roof = SEA; for (let y = HIGH - 1; y > SEA && roof === SEA; y--) for (let z = z0; z <= z1 && roof === SEA; z++) for (let x = x0; x <= x1; x++) if (cells[x + z * SIZE + y * LAYER]) { roof = y; break; }
  for (const light of [w.sky, w.lamp]) {
    // Above everything that stands there the sky is simply bright; a lamp shines up a little further.
    const sky = light === w.sky, lid = Math.min(HIGH - 1, roof + (sky ? 1 : 15)), old = new Uint8Array(wide * deep * (lid + 1)); let head = 0, tail = 0;
    for (let y = 0; y <= lid; y++) for (let z = z0; z <= z1; z++) { const r = x0 + z * SIZE + y * LAYER; old.set(light.subarray(r, r + wide), ((y * deep) + z - z0) * wide); light.fill(0, r, r + wide); }
    if (sky) {
      for (let y = lid + 1; y < HIGH; y++) for (let z = z0; z <= z1; z++) light.fill(15, x0 + z * SIZE + y * LAYER, x1 + 1 + z * SIZE + y * LAYER);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { let v = 15; for (let y = lid; y >= 0 && v > 0; y--) { const i = x + z * SIZE + y * LAYER, k = cells[i]; if (k !== AIR) { const c = loss(k); if (c === 99) break; if (c > 1) v -= c - (k === WATER ? 1 : 0); if (v <= 0) break; } light[i] = v; if (v > 1) queue[tail++] = i; } }
    } else for (let y = 0; y <= lid; y++) for (let z = z0; z <= z1; z++) for (let i = x0 + z * SIZE + y * LAYER, e = i + wide; i < e; i++) { const v = glow(cells[i]); if (v) { light[i] = v; queue[tail++] = i; } }
    const edge = (x: number, z: number) => { for (let y = 0; y <= lid; y++) { const i = x + z * SIZE + y * LAYER; if (light[i] > 1) queue[tail++] = i; } };
    if (x0 > 0) for (let z = z0; z <= z1; z++) edge(x0 - 1, z); if (x1 < SIZE - 1) for (let z = z0; z <= z1; z++) edge(x1 + 1, z);
    if (z0 > 0) for (let x = x0; x <= x1; x++) edge(x, z0 - 1); if (z1 < SIZE - 1) for (let x = x0; x <= x1; x++) edge(x, z1 + 1);
    const into = (i: number, v: number) => { const n = v - loss(cells[i]); if (n > light[i]) { light[i] = n; if (n > 1 && tail < queue.length) queue[tail++] = i; } };
    while (head < tail) {
      const i = queue[head++], v = light[i], y = (i / LAYER) | 0, q = i - y * LAYER, z = (q / SIZE) | 0, x = q - z * SIZE, mz = z >= z0 && z <= z1, mx = x >= x0 && x <= x1;
      if (mz && x > x0 && x - 1 <= x1) into(i - 1, v); if (mz && x < x1 && x + 1 >= x0) into(i + 1, v); if (mx && z > z0 && z - 1 <= z1) into(i - SIZE, v); if (mx && z < z1 && z + 1 >= z0) into(i + SIZE, v);
      if (mx && mz) { if (y > 0) into(i - LAYER, v); if (y < lid) into(i + LAYER, v); }
    }
    for (let y = 0, n = 0; y <= lid; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++, n++) if (old[n] !== light[x + z * SIZE + y * LAYER]) touch(w, x, z);
  }
}
/** The parts of the picture that show this column: its own, and the next one where it stands at the edge. */
function touch(w: World, x: number, z: number) {
  const a = Math.max(0, x - 1) >> 4, b = Math.min(SIZE - 1, x + 1) >> 4, c = Math.max(0, z - 1) >> 4, d = Math.min(SIZE - 1, z + 1) >> 4;
  w.dirty.add(a + c * ACROSS); if (b !== a) w.dirty.add(b + c * ACROSS); if (d !== c) { w.dirty.add(a + d * ACROSS); if (b !== a) w.dirty.add(b + d * ACROSS); }
}
/** One cube is another one from now on: noted for the island as it is kept, for the others who are here, and for the guest who did it. */
function change(w: World, i: number, k: number) {
  if (w.mark) { const m = w.mark.get(i); if (m) m.left = k; else w.mark.set(i, { was: w.cells[i], left: k }); }
  w.cells[i] = k; w.edits.set(i, k); w.told?.push(i * 256 + k);
}
/** Changes a cube. The sea runs into what was opened beside it below its level. */
export function setCell(w: World, x: number, y: number, z: number, kind: number) {
  if (!inside(x, y, z)) return;
  let x0 = x, x1 = x, z0 = z, z1 = z;
  const put = (X: number, Y: number, Z: number, k: number) => { change(w, at(X, Y, Z), k); touch(w, X, Z); x0 = Math.min(x0, X); x1 = Math.max(x1, X); z0 = Math.min(z0, Z); z1 = Math.max(z1, Z); };
  put(x, y, z, kind);
  const wet = (X: number, Y: number, Z: number) => Y <= SEA && (cell(w, X, Y + 1, Z) === WATER || cell(w, X - 1, Y, Z) === WATER || cell(w, X + 1, Y, Z) === WATER || cell(w, X, Y, Z - 1) === WATER || cell(w, X, Y, Z + 1) === WATER);
  if (kind === AIR && wet(x, y, z)) {
    const go: [number, number, number][] = [[x, y, z]];
    for (let n = 0; n < go.length && n < 9000; n++) { const [X, Y, Z] = go[n]; if (!inside(X, Y, Z) || Y > SEA) continue; const k = w.cells[at(X, Y, Z)]; if (k !== AIR && !isPlant(k)) continue; put(X, Y, Z, WATER); go.push([X, Y - 1, Z], [X - 1, Y, Z], [X + 1, Y, Z], [X, Y, Z - 1], [X, Y, Z + 1]); }
  }
  relight(w, x0 - 15, z0 - 15, x1 + 15, z1 + 15);
}

// ---- Moving about.
const blocked = (w: World, x: number, y: number, z: number, r: number, h: number) => {
  for (let Y = Math.floor(y); Y <= Math.floor(y + h - 1e-6); Y++) for (let Z = Math.floor(z - r); Z <= Math.floor(z + r - 1e-6); Z++) for (let X = Math.floor(x - r); X <= Math.floor(x + r - 1e-6); X++) if (isSolid(cell(w, X, Y, Z))) return true;
  return false;
};
const EDGE = 1.2;
/** How far a boat (or somebody who flies) goes out on the sea before the next island is reached. */
export const OUT = 34;
/** Nobody gets further out than they are. */
const keepIn = (to: number, now: number, edge: number) => Math.max(Math.min(edge, now), Math.min(Math.max(SIZE - edge, now), to));
/** Moves a body as far as the cubes let it. Tells whether something stood in its way on the ground. */
function move(w: World, b: Body, r: number, h: number, dx: number, dy: number, dz: number, edge = EDGE): boolean {
  let stuck = false;
  if (dx) { const x = keepIn(b.x + dx, b.x, edge); if (!blocked(w, x, b.y, b.z, r, h)) b.x = x; else stuck = true; }
  if (dz) { const z = keepIn(b.z + dz, b.z, edge); if (!blocked(w, b.x, b.y, z, r, h)) b.z = z; else stuck = true; }
  b.ground = false;
  if (dy) {
    const y = b.y + dy;
    if (!blocked(w, b.x, y, b.z, r, h)) b.y = y;
    else if (dy < 0) { b.y = Math.floor(y) + 1; if (blocked(w, b.x, b.y, b.z, r, h)) b.y = Math.ceil(b.y - dy); b.ground = true; b.vy = 0; }
    else { b.y = Math.max(b.y, Math.floor(y + h) - h - 1e-4); b.vy = 0; }
  }
  b.wet = cell(w, Math.floor(b.x), Math.floor(b.y + 0.4), Math.floor(b.z)) === WATER;
  return stuck;
}
/** Is there one cube in the way and room on top of it? Then a hop takes one up. */
const canHop = (w: World, b: Body, r: number, h: number, dx: number, dz: number) => { const l = Math.hypot(dx, dz) || 1, x = b.x + dx / l * 0.35, z = b.z + dz / l * 0.35; return blocked(w, x, b.y, z, r, h) && !blocked(w, x, b.y + 1.02, z, r, h) && !blocked(w, b.x, b.y + 1.02, b.z, r, h); };
export const ME_R = 0.3, ME_H = 1.7, EYE = 1.52;

/** The first cube on a line from the eyes, and the side of it that was met. */
export function look(g: Game, dir: [number, number, number], far = REACH): Target | null {
  const o = [g.me.x, g.me.y + EYE, g.me.z], c = o.map(Math.floor), st = dir.map((d) => (d > 0 ? 1 : -1)), n = [0, 0, 0];
  const dt = dir.map((d) => (d ? Math.abs(1 / d) : Infinity)), t = dir.map((d, i) => (d ? ((d > 0 ? c[i] + 1 : c[i]) - o[i]) / d : Infinity));
  for (let d = 0; d <= far;) {
    const k = cell(g.world, c[0], c[1], c[2]);
    if (k !== AIR && k !== WATER && inside(c[0], c[1], c[2])) return { x: c[0], y: c[1], z: c[2], nx: n[0], ny: n[1], nz: n[2], kind: k, d };
    const a = t[0] < t[1] ? (t[0] < t[2] ? 0 : 2) : t[1] < t[2] ? 1 : 2; d = t[a]; t[a] += dt[a]; c[a] += st[a]; n[0] = n[1] = n[2] = 0; n[a] = -st[a];
  }
  return null;
}
/** The creature on that line, if it is nearer than the first cube. */
export function lookMob(g: Game, dir: [number, number, number]): Mob | null {
  const wall = look(g, dir, 3.8)?.d ?? 3.8; let best: Mob | null = null, bd = wall;
  for (const m of g.mobs) { const wide = MOBS[m.kind].high, v = [m.x - g.me.x, m.y + wide * 0.5 - g.me.y - EYE, m.z - g.me.z], a = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]; if (a < 0 || a > bd + 0.4) continue; if (Math.hypot(v[0] - dir[0] * a, v[1] - dir[1] * a, v[2] - dir[2] * a) < 0.28 + wide * 0.42) { bd = a; best = m; } }
  return best;
}

// ---- The game.
/** 0 in the night, 1 by day, and between them at dawn and dusk. */
export const daylight = (time: number) => Math.min(1, Math.max(0, time < 0.5 ? (time + 0.045) / 0.075 : time < 0.8 ? (0.7 - time) / 0.075 : (time - 0.955) / 0.075));
export const isNight = (time: number) => time > 0.68 && time < 0.95;
const FREE_BAR = [PLANKS, TRUNK, BRICK, GLASS, LAMP, DOOR_X, RED, GRASS];
export function newGame(world: World, mode: Mode, best = 0): Game {
  const s = { ...world.start }, free = mode === 'free';
  const g: Game = {
    world, mode, phase: 'ready', me: { x: s.x, y: s.y, z: s.z, vy: 0, ground: true, wet: false, yaw: 0, pitch: 0.02, fly: false, fell: s.y, safe: 0, since: 99, step: 0, air: AIR_S, boat: null }, boats: [], others: {},
    hp: HP, food: FULL, bag: Array.from({ length: BAG }, (_, i) => (free && i < SLOTS ? { k: FREE_BAR[i], n: 1 } : null)), slot: 0, drops: [], herd: 40, time: 0.06, day: 1, points: 0, best, goal: 0, put: 0,
    mobs: [], shots: [], next: 1, spawnIn: 4, loaded: 0, dig: null, home: s, bed: false, chests: new Map(), growing: new Map(), second: 0, king: 0, folk: [], whose: new Map(), kin: [], rights: { build: true, chests: true },
  };
  settle(g); return g;
}
const mob = (g: Game, kind: Kind, x: number, y: number, z: number): Mob => ({ id: g.next++, kind, x, y, z, vy: 0, ground: false, wet: false, h: chance(g.next, 1, 2) * 6.28, hp: MOBS[kind].hp, hurt: 9, push: [0, 0], think: 0, walk: false, t: 0, gift: 0, awake: false });
/** The highest cube that stands in a column. */
const floorOf = (w: World, x: number, z: number) => { let y = HIGH - 1; while (y > 0 && !isSolid(cell(w, x, y, z))) y--; return y; };
const HERDS: [Kind, number, number[]][] = [['penguin', 8, [SAND]], ['sheep', 9, [GRASS, SNOW]], ['hen', 7, [GRASS]]];
/** Who lives on the other islands. */
const LIVE: Partial<Record<Isle, typeof HERDS>> = { ice: [['penguin', 16, [SAND, SNOW, ICE]], ['sheep', 4, [SNOW]]], village: [['penguin', 4, [SAND]], ['sheep', 12, [GRASS]], ['hen', 12, [GRASS]]], mushroom: [['penguin', 4, [SAND]], ['sheep', 8, [LILAC]], ['hen', 6, [LILAC]]], palm: [['penguin', 12, [SAND]], ['hen', 6, [GRASS]]], dunes: [['penguin', 6, [SAND]], ['hen', 3, [GRASS]]] };
const herdsOf = (w: World) => LIVE[w.kind] ?? HERDS;
const settle = (g: Game) => { for (const [kind, many, ground] of herdsOf(g.world)) animals(g, kind, many, ground); };
const suits = (w: World, kind: Kind, ground: number[], x: number, y: number, z: number) => y > SEA && y < SEA + 14 && (kind !== 'penguin' || y === SEA + 1 || w.kind === 'ice') && ground.includes(cell(w, x, y, z)) && !isSolid(cell(w, x, y + 1, z));
/** Where animals were beaten, new ones come after a while, out of sight, so that the island never runs out of them. */
function born(g: Game, rnd: () => number) {
  const [kind, many, ground] = herdsOf(g.world)[Math.floor(rnd() * herdsOf(g.world).length * 0.999)]; if (g.mobs.filter((m) => m.kind === kind).length >= many) return;
  for (let n = 0; n < 40; n++) { const x = 4 + Math.floor(rnd() * (SIZE - 8)), z = 4 + Math.floor(rnd() * (SIZE - 8)), y = floorOf(g.world, x, z); if (everybody(g).every(({ me }) => Math.hypot(x - me.x, z - me.z) > 24) && suits(g.world, kind, ground, x, y, z)) { g.mobs.push(mob(g, kind, x + 0.5, y + 1, z + 0.5)); return; } }
}
/** Animals live where the ground suits them: penguins on the beaches, sheep and hens on the grass. */
function animals(g: Game, kind: Kind, many: number, ground: number[]) {
  const w = g.world, salt = 90 + kind.length;
  for (let n = 0, tries = 0; n < many && tries < 4000; tries++) {
    const x = 4 + Math.floor(chance(w.seed, tries, salt) * (SIZE - 8)), z = 4 + Math.floor(chance(w.seed, tries, salt + 20) * (SIZE - 8));
    // The first two stand near where the game begins.
    if (n < 2 && tries < 900 && Math.hypot(x - w.start.x, z - w.start.z) > 15) continue;
    const y = floorOf(w, x, z); if (suits(w, kind, ground, x, y, z)) { g.mobs.push(mob(g, kind, x + 0.5, y + 1, z + 0.5)); n++; }
  }
}

// ---- The bag, its places, and making things.
/** Can it be used out of the hand? The rest is only there to make things from. */
export const isHandy = (k: number) => isCube(k) || !!FOOD[k] || k === SEEDS || k === SLING || k === BOAT || !!toolOf(k);
const most = (k: number) => (toolOf(k) || k === BOAT ? 1 : STACK);
export const count = (bag: Bag, k: number) => bag.reduce((n, s) => (s?.k === k ? n + s.n : n), 0);
/** Is it there to be used? In Free building every cube is, without end. */
export const has = (g: Game, k: number) => (g.mode === 'free' ? isCube(k) || k === BOAT : count(g.bag, k) > 0);
/** Every cube of Free building. */
export const CUBES = ORDER.filter((k) => isCube(k) || k === BOAT);
/** Lays things into the given places: first to their like, then into empty ones. Hands back how many found no room. */
function lay(bag: Bag, k: number, n: number, order: number[], w = lasts(k)): number {
  for (const i of order) { const s = bag[i]; if (n > 0 && s?.k === k && s.n < most(k)) { const q = Math.min(n, STACK - s.n); s.n += q; n -= q; } }
  for (const i of order) if (n > 0 && !bag[i]) { const q = Math.min(n, most(k)); bag[i] = w ? { k, n: q, w } : { k, n: q }; n -= q; }
  return n;
}
const places = (n: number, from = 0) => Array.from({ length: n }, (_, i) => i + from);
/** Where a new thing goes: what can be used comes to the hand and the bar, the rest into the rows above it. */
const fit = (g: Game, k: number) => { const bar = places(SLOTS), up = places(g.bag.length - SLOTS, SLOTS); return isHandy(k) ? [g.slot, ...bar, ...up] : [...up, ...bar]; };
/** Into the bag; what finds no room lies down in front of one's feet. */
function give(g: Game, k: number, n: number, w?: number) {
  if (g.mode === 'free') return;
  const left = lay(g.bag, k, n, fit(g, k), w); if (left) drop(g, k, left, g.me.x, g.me.y + 0.6, g.me.z, 0, 0, 1, 3, w);
}
/** Takes things out of the bag, those above the bar first. */
function spend(g: Game, k: number, n = 1) {
  if (g.mode === 'free') return;
  for (const i of [...places(g.bag.length - SLOTS, SLOTS), ...places(SLOTS)]) { const s = g.bag[i]; if (n <= 0) return; if (s?.k !== k) continue; const q = Math.min(n, s.n); s.n -= q; n -= q; if (!s.n) g.bag[i] = null; }
}
/** Uses one of what is in the hand. When the last one is gone, the next stack of the same comes down from the bag. */
function useUp(g: Game) {
  if (g.mode === 'free') return;
  const s = g.bag[g.slot]; if (!s || --s.n > 0) return;
  g.bag[g.slot] = null; const more = g.bag.findIndex((q, i) => i >= SLOTS && q?.k === s.k); if (more >= 0) { g.bag[g.slot] = g.bag[more]; g.bag[more] = null; }
}
/** Moves `n` things from one place to another, in the bag, in a chest or between them: to their like, into an empty place, or, if the whole stack is moved, the two change places. Tells how many went. */
export function shift(from: Bag, i: number, to: Bag, j: number, n = Infinity): number {
  const a = from[i], b = to[j]; if (!a || j < 0 || j >= to.length || (from === to && i === j)) return 0;
  let q = Math.min(n, a.n);
  if (b && (b.k !== a.k || toolOf(a.k))) { if (q < a.n) return 0; from[i] = b; to[j] = a; return q; }
  if (b) { q = Math.min(q, most(b.k) - b.n); if (q <= 0) return 0; b.n += q; } else to[j] = { ...a, n: q };
  a.n -= q; if (!a.n) from[i] = null; return q;
}
/** Sends a whole stack to where it fits by itself: out of the bar into the rows above and back, or into the open chest and out of it. */
export function send(g: Game, from: Bag, i: number, box?: Bag) {
  const s = from[i]; if (!s) return;
  const to = box ? (from === box ? g.bag : box) : g.bag, order = to === g.bag ? (box ? fit(g, s.k) : i < SLOTS ? places(g.bag.length - SLOTS, SLOTS) : places(SLOTS)) : places(to.length);
  s.n = lay(to, s.k, s.n, order, s.w); if (!s.n) from[i] = null;
}
/** Free building: puts a cube into the bar. */
export function pickCube(g: Game, k: number, slot = g.slot) { if (g.mode === 'free' && (isCube(k) || k === BOAT)) g.bag[slot] = { k, n: 1 }; }

/** Lays a thing on the ground. Too many of them: the oldest go. */
function drop(g: Game, k: number, n: number, x: number, y: number, z: number, vx: number, vz: number, wait: number, vy = 3, w = lasts(k)) {
  if (n <= 0) return; g.drops.push({ id: g.next++, k, n, ...(w ? { w } : {}), x, y, z, vx, vy, vz, ground: false, wet: false, t: 0, wait }); if (g.drops.length > LYING) g.drops.splice(0, g.drops.length - LYING);
}
/** Throws things out of the bag, the way one looks: `n` of the stack in that place. */
export function toss(g: Game, bag: Bag, i: number, n = 1): boolean {
  const s = bag[i]; if (!s || g.phase !== 'play') return false; const q = Math.min(n, s.n), a = g.me.yaw, c = Math.cos(g.me.pitch) * 5.5;
  drop(g, s.k, q, g.me.x - Math.sin(a) * 0.35, g.me.y + EYE - 0.35, g.me.z - Math.cos(a) * 0.35, -Math.sin(a) * c, -Math.cos(a) * c, 1.6, 2.2 + Math.sin(g.me.pitch) * 4, s.w);
  if (g.mode === 'free') return true; s.n -= q; if (!s.n) bag[i] = null; return true;
}
/** The tool that is used: the one in the hand, or else the best one in the bag. Its place, and how good it is (0: none). */
export function tool(g: Game, t: Tool): { at: number; l: number } {
  if (g.mode === 'free') return { at: -1, l: t === 'pick' ? 4 : 0 };
  const h = toolOf(hold(g)); if (h?.[0] === t) return { at: g.slot, l: h[1] };
  let at = -1, l = 0; g.bag.forEach((s, i) => { const q = s && toolOf(s.k); if (q && q[0] === t && (q[1] > l || (q[1] === l && s.w! < g.bag[at]!.w!))) { at = i; l = q[1]; } }); return { at, l };
}
/** Uses the tool once. After its last time it breaks. */
function wear(g: Game, t: Tool, out: Happened) { const { at } = tool(g, t), s = g.bag[at]; if (g.mode === 'free' || !s) return; s.w = (s.w ?? lasts(s.k)) - 1; if (s.w <= 0) { g.bag[at] = null; out.broke = s.k; } }
/** What happened to a guest since it was last told. */
export const heard = (q: Game): Happened => (q.out ??= {});
/** What lies about falls, floats, and comes into the bag of whoever walks over it, as far as there is room. */
function lying(g: Game, out: Happened) {
  const w = g.world, dt = STEP, all = everybody(g).filter((q) => q.phase === 'play');
  for (let n = g.drops.length - 1; n >= 0; n--) {
    const d = g.drops[n]; d.t += dt; d.wait -= dt;
    if (!d.ground || isSolid(cell(w, Math.floor(d.x), Math.floor(d.y - 0.05), Math.floor(d.z))) === false || d.wet) { d.vy = d.wet ? d.vy + (1.4 - d.vy) * Math.min(1, dt * 4) : Math.max(-18, d.vy - 20 * dt); const drag = d.ground || d.wet ? 0.86 : 0.99; d.vx *= drag; d.vz *= drag; move(w, d, 0.12, 0.25, d.vx * dt, d.vy * dt, d.vz * dt); }
    if (d.y < -3) { g.drops.splice(n, 1); continue; }
    if (d.wait > 0) continue;
    for (const q of all) {
      const { me } = q; if (Math.hypot(d.x - me.x, d.z - me.z) > 1.35 || d.y > me.y + 1.8 || d.y < me.y - 1.1) continue;
      const left = g.mode === 'free' ? 0 : lay(q.bag, d.k, d.n, fit(q, d.k), d.w); if (left < d.n) (q === g ? out : heard(q)).got = d.k; d.n = left; if (!left) { g.drops.splice(n, 1); break; } d.wait = 0.5;
    }
  }
}
/** Is there a workbench or a kiln within a few steps? */
export function near(g: Game, kind: number) {
  const X = Math.floor(g.me.x), Y = Math.floor(g.me.y), Z = Math.floor(g.me.z);
  for (let y = -3; y <= 4; y++) for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) if (inside(X + x, Y + y, Z + z) && g.world.cells[at(X + x, Y + y, Z + z)] === kind) return true;
  return false;
}
/** Why it cannot be made now: nothing is missing (''), 'things', 'bench' or 'kiln'. */
export function lacks(g: Game, r: Recipe): '' | 'things' | 'bench' | 'kiln' {
  if (g.mode === 'free' || !r.needs.every(([k, n]) => count(g.bag, k) >= n)) return 'things';
  return r.at && !near(g, r.at === 'bench' ? BENCH : KILN) ? r.at : '';
}
export function make(g: Game, r: Recipe, out: Happened): boolean {
  if (lacks(g, r)) return false;
  for (const [k, n] of r.needs) spend(g, k, n);
  give(g, r.gives, r.n); if (r.tool) { const [t, l] = r.tool; if (t === 'sword') reach(g, 7, out); if (t === 'pick' && l > 1) reach(g, [3, 12, 14][l - 2], out); }
  if (r.id === 'planks') reach(g, 1, out); if (r.id === 'bar') reach(g, 9, out);
  return true;
}
/** What lies in a chest. An old one of the ruins is filled when somebody first looks into it. */
export function inChest(g: Game, i: number, out: Happened): Bag {
  let c = g.chests.get(i);
  if (!c) { c = new Array(BOX).fill(null) as Bag; const y = Math.floor(i / LAYER), f = g.world.finds.get(i), worth = y < 10 ? 3 : y > SEA + 18 ? 2 : Math.floor(chance(g.world.seed, i, 120) * 2); for (const [k, n] of f ? findsOf(f, chance(isleSeed(g.world.seed, ...g.world.isle), i, 120)) : [...LOOT[worth], ...(worth > 1 ? [LOOT[1][0]] : [LOOT[0][0]])]) lay(c, k, n, places(BOX)); g.chests.set(i, c); reach(g, 16, out); score(g, 30); }
  return c;
}
/** A goal is done. Goals may be done out of turn: the line then goes on to the first one that is not. */
function reach(g: Game, n: number, out: Happened) { const bit = 1 << n; if (g.mode === 'free' || g.guest || g.goal & bit) return; g.goal |= bit; out.goal = n; score(g, 20); }
export const nextGoal = (g: Game) => PATH.find((n) => !(g.goal & (1 << n))) ?? -1;
const score = (g: Game, n: number) => { if (g.guest) return; g.points = Math.min(SCORE_MAX, g.points + n); g.best = Math.max(g.best, g.points); };

// ---- The hand: using things, putting cubes down, digging.
/** Everybody who plays on this island, its owner first. */
export const everybody = (g: Game): Game[] => { const o = g.owner ?? g; return [o, ...o.folk]; };
const bodies = (g: Game) => [...everybody(g).map(({ me }) => ({ x: me.x, y: me.y, z: me.z, r: ME_R, h: ME_H })), ...g.mobs.map((m) => ({ x: m.x, y: m.y, z: m.z, r: MOBS[m.kind].r, h: MOBS[m.kind].high }))];
const free = (g: Game, x: number, y: number, z: number) => bodies(g).every((b) => !(x < b.x + b.r && x + 1 > b.x - b.r && z < b.z + b.r && z + 1 > b.z - b.r && y < b.y + b.h && y + 1 > b.y));
/** The lower cell of the door this cell belongs to. */
const doorFoot = (w: World, x: number, y: number, z: number) => { const k = cell(w, x, y, z); let n = 0; while (cell(w, x, y - n - 1, z) === k) n++; return y - (n % 2); };
/** Wool of a sheep, an egg of a hen. A penguin only squeaks. */
function pet(g: Game, m: Mob, out: Happened) {
  out.squeak = true;
  if (m.gift > 0 || g.mode === 'free' || m.kind === 'penguin') return;
  if (m.kind === 'sheep') { give(g, WOOL, 2); m.gift = 120; out.gift = WOOL; reach(g, 10, out); } else { give(g, EGG, 1); m.gift = 60; out.gift = EGG; }
  out.at = [Math.floor(m.x), Math.floor(m.y + 0.3), Math.floor(m.z)];
}
/** Uses what one looks at: opens a door or a chest, sleeps in a bed, goes to work at a bench. */
function use(g: Game, t: Target, out: Happened): boolean {
  const w = g.world, k = t.kind;
  if (isDoor(k)) {
    const y = doorFoot(w, t.x, t.y, t.z), to = k < OPEN_X ? k + 2 : k - 2; if (k >= OPEN_X && !(free(g, t.x, y, t.z) && free(g, t.x, y + 1, t.z))) { out.hard = true; return true; }
    for (const Y of [y, y + 1]) if (cell(w, t.x, Y, t.z) === k) setCell(w, t.x, Y, t.z, to); out.door = true; return true;
  }
  if (k === BED && g.guest) { home(g, t, out); if (isNight(g.time)) out.says = 'The night passes when the owner of the island goes to bed'; return true; }
  if (k === BED) {
    if (!isNight(g.time)) { out.says = 'One can only sleep at night'; if (g.mode === 'adventure') home(g, t, out); return true; }
    if (g.mobs.some((m) => MOBS[m.kind].bad && Math.hypot(m.x - g.me.x, m.y - g.me.y, m.z - g.me.z) < 8)) { out.says = 'Not now: something is near'; out.hard = true; return true; }
    home(g, t, out); if (g.mode === 'adventure') { score(g, 50); reach(g, 6, out); reach(g, 11, out); }
    g.time = 0.02; g.day++; g.hp = HP; g.me.since = 99; g.mobs = g.mobs.filter((m) => !MOBS[m.kind].bad || m.kind === 'rockling'); g.shots = []; out.slept = true; out.dawn = true; return true;
  }
  if (g.mode === 'free') return false;
  if (k === CHEST) { const i = at(t.x, t.y, t.z); if (!mayOpen(g, i)) { out.says = 'This chest belongs to the owner of the island'; out.hard = true; return true; } inChest(g, i, out); out.open = 'chest'; out.chest = i; return true; }
  if (k === BENCH || k === KILN) { out.open = 'make'; return true; }
  return false;
}
/** May this player look into that chest? Guests into their own, and into the others only if the owner lets them. */
export const mayOpen = (g: Game, i: number) => !g.guest || g.rights.chests || g.whose.get(i) === g.guest;
const NO_BUILD = 'Guests may only look round here just now';
function home(g: Game, t: Target, out: Happened) { const was = g.home; g.home = { x: t.x + 0.5, y: t.y + 1, z: t.z + 0.5 }; g.bed = true; if (was.x !== g.home.x || was.z !== g.home.z || was.y !== g.home.y) out.says ??= 'This is your home now'; }

/** The other hand. `first` is a fresh press: a button that is held only goes on putting cubes down. */
export function build(g: Game, dir: [number, number, number], out: Happened, first = true): boolean {
  if (g.phase !== 'play') return false;
  const w = g.world, no = () => { out.hard = first; return false; }, t = look(g, dir), k = hold(g);
  if (first) {
    const m = lookMob(g, dir); if (m && !MOBS[m.kind].bad) { pet(g, m, out); return true; }
    if (t && use(g, t, out)) return true;
  }
  if (first && !g.me.boat) { const b = lookBoat(g, dir); if (b && everybody(g).every((q) => q.me.boat !== b)) { g.me.boat = b; g.me.vy = 0; g.me.yaw = turned(g.me.yaw, b.h); out.aboard = true; return true; } }
  if (toolOf(k)) return no();
  const barred = !!g.guest && !g.rights.build; if (barred && k === BOAT) { out.says = NO_BUILD; return no(); }
  if (k === BOAT) return first && launch(g, dir, out);
  if (k === SLING) return shoot(g, dir, out);
  if (!k || !isHandy(k)) return no();
  if (FOOD[k]) { if (!first) return false; if (g.food > FULL - 1 && g.hp >= HP) return no(); g.food = Math.min(FULL, g.food + FOOD[k][0]); g.hp = Math.min(HP, g.hp + FOOD[k][1]); useUp(g); out.ate = true; return true; }
  if (!t) return false; if (barred) { if (first) out.says = NO_BUILD; return no(); }
  let on = isPlant(t.kind), x = on ? t.x : t.x + t.nx, y = on ? t.y : t.y + t.ny, z = on ? t.z : t.z + t.nz;
  // A rope grows downwards from the rope one looks at.
  if (k === ROPE && t.kind === ROPE) { while (cell(w, x, y, z) === ROPE) y--; on = false; if (cell(w, x, y, z) !== AIR) return no(); }
  else if (on && (t.kind < FLOWER_R || t.kind > TUFT)) return no();
  if (!inside(x, y, z) || y >= HIGH - 1 || x < 1 || z < 1 || x >= SIZE - 1 || z >= SIZE - 1 || isSolid(cell(w, x, y, z)) || isDoor(cell(w, x, y, z))) return no();
  const under = cell(w, x, y - 1, z), beside = isSolid(cell(w, x - 1, y, z)) || isSolid(cell(w, x + 1, y, z)) || isSolid(cell(w, x, y, z - 1)) || isSolid(cell(w, x, y, z + 1)), soil = under === GRASS || under === EARTH || under === SNOW || under === LILAC, wet = cell(w, x, y, z) === WATER;
  let what = k;
  if (k === SEEDS) { if (!soil || under === SNOW || wet) { out.says = first ? 'Seeds want grass or earth' : undefined; return no(); } what = SPROUT; }
  else if (k === MUSHROOM && (under === SNOW || !soil)) { out.says = first ? 'Mushrooms want earth or grass' : undefined; return no(); }
  else if (isPlant(k)) { if (wet || !(k === ROPE ? beside || isSolid(cell(w, x, y + 1, z)) || cell(w, x, y + 1, z) === ROPE : k === TORCH ? beside || isSolid(under) : k >= ANCHOR ? isSolid(under) : soil)) return no(); }
  else if (!free(g, x, y, z)) return no();
  if (k === DOOR_X) {
    if (isSolid(cell(w, x, y + 1, z)) || cell(w, x, y + 1, z) === WATER || y + 1 >= HIGH - 1 || !free(g, x, y + 1, z) || !isSolid(under)) return no();
    what = Math.abs(dir[2]) > Math.abs(dir[0]) ? DOOR_X : DOOR_Z; setCell(w, x, y + 1, z, what);
  }
  setCell(w, x, y, z, what); useUp(g); out.put = what; out.at = [x, y, z]; g.put++;
  const i = at(x, y, z); if (what === SPROUT) g.growing.set(i, 80 + chance(i, g.put, 1) * 40); if (what === SAPLING) g.growing.set(i, 120 + chance(i, g.put, 1) * 60); if (what === CHEST) { g.chests.set(i, new Array(BOX).fill(null)); if (g.guest) g.whose.set(i, g.guest); else g.whose.delete(i); }
  if (what === BENCH) reach(g, 2, out); if (g.put >= 12) reach(g, 4, out); if (what === TORCH) reach(g, 5, out); if (what === KILN) reach(g, 8, out);
  return true;
}
/** The angle `to`, written so that it is near to `from`. */
const turned = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** The boat on the line of sight. */
export function lookBoat(g: Game, dir: [number, number, number]): Boat | null {
  const wall = look(g, dir)?.d ?? REACH; let best: Boat | null = null, bd = wall;
  for (const b of g.boats) { if (b === g.me.boat) continue; for (let e = -0.7; e <= 0.7; e += 0.7) { const v = [b.x - Math.sin(b.h) * e - g.me.x, SEA + 1.1 - g.me.y - EYE, b.z - Math.cos(b.h) * e - g.me.z], a = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]; if (a > 0 && a < bd + 0.4 && Math.hypot(v[0] - dir[0] * a, v[1] - dir[1] * a, v[2] - dir[2] * a) < 0.62) { bd = a; best = b; } } }
  return best;
}
/** Is there room for a boat? */
const floats = (w: World, x: number, z: number) => { for (const [a, b] of [[0, 0], [0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]]) { const X = Math.floor(x + a), Z = Math.floor(z + b); if (cell(w, X, SEA, Z) !== WATER || isSolid(cell(w, X, SEA + 1, Z)) || isSolid(cell(w, X, SEA + 2, Z))) return false; } return true; };
export const BOATS = 8;
/** Puts a boat on the water one looks at. */
function launch(g: Game, dir: [number, number, number], out: Happened): boolean {
  const t = look(g, dir, REACH + 1), far = dir[1] < -0.02 ? (SEA + 1 - g.me.y - EYE) / dir[1] : Infinity;
  if (far > REACH + 1 || (t && t.d < far - 0.2)) { out.says = 'A boat wants the water of the sea'; out.hard = true; return false; }
  let x = g.me.x + dir[0] * far, z = g.me.z + dir[2] * far;
  // Not quite enough room there: a little further out will do.
  for (let n = 0; n < 6 && !floats(g.world, x, z); n++) { x += dir[0] * 0.5; z += dir[2] * 0.5; }
  if (!floats(g.world, x, z) || g.boats.some((b) => Math.hypot(b.x - x, b.z - z) < 1.6)) { out.says = 'There is no room for a boat'; out.hard = true; return false; }
  if (g.boats.length >= BOATS) { out.says = 'That is enough boats for one island'; out.hard = true; return false; }
  g.boats.push({ id: g.next++, x, z, h: g.me.yaw, v: 0 }); useUp(g); out.put = BOAT; out.at = [Math.floor(x), SEA, Math.floor(z)]; reach(g, 19, out); return true;
}
/** Rowing: ahead and back, and the boat turns to the sides, the eyes with it. Jumping gets one out. */
function row(g: Game, input: Input, out: Happened) {
  const b = g.me.boat!, me = g.me, w = g.world, dt = STEP, l = Math.max(1, Math.hypot(input.side, input.ahead)), ahead = input.ahead / l;
  const turn = -input.side / l * 1.7 * dt * (ahead < -0.2 ? -1 : 1); b.h += turn; me.yaw += turn; b.v += ((ahead > 0 ? 9 : 3.5) * ahead - b.v) * Math.min(1, dt * 1.3);
  const nx = b.x - Math.sin(b.h) * b.v * dt, nz = b.z - Math.cos(b.h) * b.v * dt, old = !floats(w, b.x, b.z); let hit = false;
  if (old || floats(w, nx, b.z)) b.x = nx; else hit = true; if (old || floats(w, b.x, nz)) b.z = nz; else hit = true; if (hit) { if (Math.abs(b.v) > 3) out.land = true; b.v *= 0.9; }
  b.x = Math.max(-OUT - 1, Math.min(SIZE + OUT + 1, b.x)); b.z = Math.max(-OUT - 1, Math.min(SIZE + OUT + 1, b.z));
  // One sits at the back, so that the bow is in the picture.
  Object.assign(me, { x: b.x + Math.sin(b.h) * 0.5, y: SEA + 0.35, z: b.z + Math.cos(b.h) * 0.5, vy: 0, ground: false, wet: false, fell: SEA + 1 });
  if (input.jump) ashore(g, out); else leave(g, out);
}
/** Out of the boat: onto the land beside it, or else into the water. */
function ashore(g: Game, out: Happened) {
  const w = g.world, me = g.me, b = me.boat!; let best: [number, number, number] | null = null, near = Infinity; me.boat = null; b.v = 0; out.ashore = true;
  for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) for (let y = SEA + 3; y >= SEA; y--) {
    const x = Math.floor(b.x) + a + 0.5, z = Math.floor(b.z) + c + 0.5; if (!isSolid(cell(w, Math.floor(x), y - 1, Math.floor(z))) || cell(w, Math.floor(x), y, Math.floor(z)) === WATER || blocked(w, x, y, z, ME_R, ME_H)) continue;
    // Rather where one looks.
    const d = Math.hypot(x - b.x, z - b.z), v = d + (Math.sin(me.yaw) * (x - b.x) + Math.cos(me.yaw) * (z - b.z)) / (d || 1) * 0.8; if (v < near) { near = v; best = [x, y, z]; } break;
  }
  if (best) [me.x, me.y, me.z] = best; else { me.x += Math.cos(b.h) * 1.3; me.z -= Math.sin(b.h) * 1.3; me.y = SEA + 0.2; } me.vy = 0; me.fell = me.y;
}
/** Far enough out on the sea: the next island comes near. At the edge of the chart there is nothing more. */
function leave(g: Game, out: Happened) {
  const me = g.me, dx = me.x < -OUT ? -1 : me.x > SIZE + OUT ? 1 : 0, dz = dx ? 0 : me.z < -OUT ? -1 : me.z > SIZE + OUT ? 1 : 0; if (!dx && !dz) return;
  const to = [g.world.isle[0] + dx, g.world.isle[1] + dz]; if (Math.max(Math.abs(to[0]), Math.abs(to[1])) > CHART) { out.says = 'Here the chart ends. There is only sea'; if (me.boat) me.boat.v = 0; return; }
  if (g.folk.length || g.world.told || g.away) { out.says = g.away ? 'Only the owner of the island can sail on' : 'Your island is open to others. Close it before you sail on'; if (me.boat) me.boat.v = 0; me.x = Math.max(-OUT, Math.min(SIZE + OUT, me.x)); me.z = Math.max(-OUT, Math.min(SIZE + OUT, me.z)); return; }
  out.sail = [dx, dz];
}
function shoot(g: Game, dir: [number, number, number], out: Happened): boolean {
  if (g.loaded > 0) return false;
  if (g.mode !== 'free' && !count(g.bag, PEBBLES)) { out.says = 'No pebbles. Make some out of stone'; out.hard = true; return false; }
  spend(g, PEBBLES); g.loaded = 0.45; out.shot = true;
  g.shots.push({ x: g.me.x + dir[0] * 0.4, y: g.me.y + EYE - 0.1 + dir[1] * 0.4, z: g.me.z + dir[2] * 0.4, vx: dir[0] * 24, vy: dir[1] * 24 + 1.2, vz: dir[2] * 24, mine: true, t: 0 }); return true;
}
/** What a cube leaves in the bag. */
function leaves(g: Game, k: number, i: number) {
  const luck = chance(g.world.seed + g.day, i, 95), n = GRASS === k ? EARTH : k === COAL_ORE ? COAL : k === COPPER_ORE ? COPPER : k === SUN_ORE ? SUN : isDoor(k) ? DOOR_X : k;
  if (k === TUFT) { if (luck < 0.3) give(g, SEEDS, 1); }
  else if (k === SPROUT) give(g, SEEDS, 1);
  else if (k === CROP) { give(g, CARROT, luck < 0.5 ? 2 : 3); give(g, SEEDS, luck < 0.3 ? 2 : 1); }
  else if (k !== WATER && k !== AIR) give(g, n, 1);
  if (k === LEAVES) { if (luck < 0.12) give(g, APPLE, 1); else if (luck > 0.9) give(g, SAPLING, 1); } if (k === FIR && luck > 0.9) give(g, SAPLING, 1); if (k === PALM && luck < 0.2) give(g, COCONUT, 1);
}
/** Takes a cube away and into the bag. */
function take(g: Game, t: Target, out: Happened) {
  const w = g.world, k = t.kind, i = at(t.x, t.y, t.z); let y = t.y;
  if (isDoor(k)) { y = doorFoot(w, t.x, t.y, t.z); if (cell(w, t.x, y + 1, t.z) === k) setCell(w, t.x, y + 1, t.z, AIR); }
  if (k === CHEST && g.mode === 'adventure') { const c = inChest(g, i, out); if (w.mark && !w.mark.has(i)) w.mark.set(i, { was: k, left: AIR, box: c.map((q) => q && { ...q }) }); for (const q of c) if (q) give(g, q.k, q.n); }
  g.chests.delete(i); g.growing.delete(i); g.whose.delete(i);
  const hard = DIG[k] !== SOFT && DIG[k] !== QUICK && !!DIG[k], bare = !tool(g, 'pick').l;
  setCell(w, t.x, y, t.z, AIR); out.dug = k; out.at = [t.x, t.y, t.z];
  // What grew or stood on it comes off too.
  const above = cell(w, t.x, y + 1, t.z), j = at(t.x, y + 1, t.z);
  if (isPlant(above) && above !== ROPE && isSolid(k)) { setCell(w, t.x, y + 1, t.z, AIR); g.growing.delete(j); leaves(g, above, j); }
  // Bare hands only break stone to dust.
  if (k === STONE && g.mode === 'adventure' && bare) out.says = 'Bare hands only break stone to dust. Make a wooden pick';
  else leaves(g, k, i);
  if (hard) wear(g, 'pick', out);
  if (k === CROP) reach(g, 15, out); if (k === CRYSTAL || k === SUN_ORE) score(g, k === CRYSTAL ? 5 : 15);
  if (k === TRUNK && count(g.bag, TRUNK) >= 3) reach(g, 0, out);
  if (k === BED) forget(g);
}
/** Somebody's bed is gone: whoever slept there wakes up at the beginning again. */
function forget(g: Game) { for (const q of everybody(g)) if (q.bed && cell(q.world, Math.floor(q.home.x), q.home.y - 1, Math.floor(q.home.z)) !== BED) { q.bed = false; q.home = { ...q.world.start }; } }

export function hurt(g: Game, n: number, out: Happened, shield = true) {
  if (g.mode === 'free' || g.me.safe > 0 || g.phase !== 'play' || g.away) return;
  g.hp = Math.max(0, g.hp - (shield ? Math.max(1, Math.round(n * [1, 0.6, 0.35][tool(g, 'shield').l])) : n)); if (shield) wear(g, 'shield', out); g.me.safe = 1.4; g.me.since = 0; out.hurt = true;
  if (!g.hp) { g.phase = 'out'; g.dig = null; out.out = true; }
}
/** After being knocked out: the next morning at home, with everything one had. The points begin again. */
export function wake(g: Game) {
  if (g.bed && cell(g.world, Math.floor(g.home.x), g.home.y - 1, Math.floor(g.home.z)) !== BED) { g.bed = false; g.home = { ...g.world.start }; }
  Object.assign(g.me, { ...g.home, vy: 0, fly: false, fell: g.home.y, air: AIR_S, safe: 3, since: 99, yaw: 0, pitch: 0 });
  // Somebody may have built there: then on top of it.
  while (g.me.y < HIGH && blocked(g.world, g.me.x, g.me.y, g.me.z, ME_R, ME_H)) g.me.y = Math.floor(g.me.y) + 1;
  g.me.fell = g.me.y; g.hp = HP; g.food = Math.max(10, g.food); g.points = 0; g.phase = 'play'; g.dig = null; g.me.boat = null;
  // With others about, the day goes on as it is; only monsters right there are gone.
  if (everybody(g).length > 1) { g.mobs = g.mobs.filter((m) => !MOBS[m.kind].bad || Math.hypot(m.x - g.me.x, m.z - g.me.z) > 14); return; }
  if (g.time > 0.1) g.day++; g.time = 0.06; g.shots = []; g.mobs = g.mobs.filter((m) => !MOBS[m.kind].bad);
}
/** Beating a creature: it is gone in a puff, and what it had with it lies there. */
function beat(g: Game, m: Mob, rnd: () => number, out: Happened) {
  g.mobs.splice(g.mobs.indexOf(m), 1); (out.popped ??= []).push({ x: m.x, y: m.y, z: m.z, kind: m.kind }); score(g, MOBS[m.kind].points); if (g.mode === 'free') return;
  const left: [number, number][] = { grumble: [[DUST, 1]], sproing: [[GOO, 2]], puffcap: [[MUSHROOM, 1], [SEEDS, 1]], flit: [[DUST, 2]], rockling: [[COAL, 2], [STONE, 3], [COPPER, rnd() < 0.5 ? 1 : 0]], king: [[SUN, 2], [DUST, 6]],
    hen: [[MEAT, 1], [FEATHER, 2], [EGG, m.gift > 0 ? 0 : 1]], sheep: [[MEAT, 2], [WOOL, m.gift > 0 ? 0 : 2]], penguin: [[FISH, 2]] }[m.kind] as [number, number][];
  for (const [k, n] of left) { const a = rnd() * Math.PI * 2; drop(g, k, n, m.x, m.y + 0.3, m.z, Math.sin(a) * 1.4, Math.cos(a) * 1.4, 0.5); }
  if (m.kind === 'rockling') reach(g, 13, out); if (m.kind === 'king') reach(g, 18, out);
}
function strike(g: Game, m: Mob, n: number, dir: [number, number], rnd: () => number, out: Happened) {
  const heavy = m.kind === 'king' ? 2 : m.kind === 'rockling' ? 3.5 : 7, half = MOBS.king.hp / 2, was = m.hp;
  m.hurt = 0; m.awake = true; m.push = [dir[0] * heavy, dir[1] * heavy]; if (m.kind !== 'king') m.vy = 4.5; out.hit = true; m.hp -= n;
  // An animal squeaks and runs.
  if (!MOBS[m.kind].bad) { out.squeak = true; m.walk = true; m.think = 0.7; m.h = Math.atan2(dir[0], dir[1]); }
  if (m.hp <= 0) beat(g, m, rnd, out);
  // The King calls for help when he has had half of it.
  else if (m.kind === 'king' && was > half && m.hp <= half) for (const s of [-1.6, 1.6]) if (!blocked(g.world, m.x + s, m.y, m.z, 0.35, 0.9)) g.mobs.push(mob(g, 'grumble', m.x + s, m.y, m.z));
}

function step(g: Game, input: Input, rnd: () => number, out: Happened) {
  const dt = STEP; tick(g, out);
  // Time. A game begins in the morning; the sky is dark for about a minute and a half.
  const was = g.time; g.time += dt / DAY_S;
  if (was < 0.68 && g.time >= 0.68) out.night = true;
  if (was < 0.95 && g.time >= 0.95) { out.dawn = true; if (g.mode === 'adventure') { score(g, 100); reach(g, 6, out); } }
  if (g.time >= 1) { g.time -= 1; g.day++; }
  if ((g.second += dt) >= 1) { g.second -= 1; grow(g); }
  // With others on the island it goes on while its owner lies knocked out.
  if (g.phase === 'play') { live(g, out); body(g, input, out); if (g.phase === 'play') harm(g, out); if (g.phase === 'play') hand(g, input, rnd, out); } if (g.phase !== 'play' && !g.folk.length) return;
  creatures(g, rnd, out); fly(g, rnd, out); lying(g, out);
  if ((g.herd -= dt) <= 0) { g.herd = 40; born(g, rnd); }
}
/** What runs down by itself for one player. */
function tick(g: Game, out: Happened) { void out; const dt = STEP, me = g.me; me.safe = Math.max(0, me.safe - dt); me.since += dt; g.loaded = Math.max(0, g.loaded - dt); }
/** Hunger and getting well again. */
function live(g: Game, out: Happened) {
  const me = g.me, dt = STEP;
  if (g.mode === 'adventure') {
    // One gets hungry in about ten minutes. Who has eaten gets well again after a quiet while; who has not gets weak, but no more than that.
    g.food = Math.max(0, g.food - dt / 39);
    if (g.hp < HP && g.food > 5 && me.since > 8) { g.hp++; g.food -= 0.15; me.since = 5.5; out.heal = true; }
    const full = g.food + dt / 39; if (full > HUNGRY && g.food <= HUNGRY) out.hungry = true;
    if (g.food <= 0 && g.hp > 3 && me.since > 12) { g.hp--; me.since = 4.5; out.hurt = true; }
  }
}
/** Walking, swimming, rowing, flying: only this one player. */
function body(g: Game, input: Input, out: Happened) {
  const me = g.me, w = g.world, dt = STEP;
  if (me.boat) row(g, input, out);
  else {
  // Walking, swimming, climbing, flying.
  const l = Math.max(1, Math.hypot(input.side, input.ahead)), sn = Math.sin(me.yaw), cs = Math.cos(me.yaw), X = Math.floor(me.x), Z = Math.floor(me.z), rope = !me.fly && (cell(w, X, Math.floor(me.y + 0.1), Z) === ROPE || cell(w, X, Math.floor(me.y + 1), Z) === ROPE), v = me.fly ? 9 : me.wet ? 3 : rope && !me.ground ? 2 : 4.4;
  const dx = (input.side * cs - input.ahead * sn) / l * v * dt, dz = (-input.side * sn - input.ahead * cs) / l * v * dt, walking = Math.hypot(dx, dz) > 0.01;
  if (me.fly) { me.vy = ((input.jump ? 1 : 0) - (input.down ? 1 : 0)) * 7; if (me.y > HIGH + 14) me.vy = Math.min(0, me.vy); }
  else if (rope) { me.vy = input.down ? -3.6 : input.jump || input.ahead > 0.3 ? 3.4 : -1.8; if (input.jump && canHop(w, me, ME_R, ME_H, dx, dz)) me.vy = 7; }
  else if (me.wet) { me.vy += ((input.jump || walking ? 2.6 : -1.2) - me.vy) * Math.min(1, dt * 5); if (walking && canHop(w, me, ME_R, ME_H, dx, dz)) me.vy = 7.6; }
  else {
    me.vy = Math.max(-26, me.vy - 24 * dt);
    if (me.ground && (input.jump || (walking && canHop(w, me, ME_R, ME_H, dx, dz)))) { me.vy = input.jump ? 8.1 : 7.4; out.jump = input.jump; }
  }
  const wet = me.wet, ground = me.ground, fast = me.vy; move(w, me, ME_R, ME_H, dx, me.vy * dt, dz, me.fly ? -OUT - 1 : EDGE); if (me.fly) leave(g, out);
  if (me.wet && !wet && fast < -5) out.splash = true;
  if (me.wet || me.fly || rope) me.fell = me.y;
  else if (me.ground) {
    const fall = me.fell - me.y; me.fell = me.y;
    // Jelly throws one back up, and nobody is hurt on it.
    if (cell(w, Math.floor(me.x), Math.floor(me.y - 0.5), Math.floor(me.z)) === JELLY && fall > 0.5) { me.vy = Math.min(18, Math.sqrt(48 * fall) * 0.92 + (input.jump ? 5 : 0)); me.ground = false; out.bounce = true; }
    else { if (!ground && fall > 1.2) out.land = true; if (fall > 4.6) { const n = Math.min(13, Math.floor((fall - 2.8) * 1.6)); if (g.away) (out.asks ??= {}).fell = n; else hurt(g, n, out, false); } }
  } else me.fell = Math.max(me.fell, me.y);
  if (me.fly && me.ground && input.down) me.fly = false;
  if (walking && me.ground) me.step += Math.hypot(dx, dz);
  }
}
/** What a place does to whoever stands there: the water, cactuses, embers. */
function harm(g: Game, out: Happened) {
  const me = g.me, w = g.world, dt = STEP, adventure = g.mode === 'adventure';
  if (me.y > SEA + 21 && me.ground) reach(g, 17, out);
  // Under water one holds one's breath. When the air is gone it hurts, until one comes up or is knocked out.
  if (adventure) {
    if (cell(w, Math.floor(me.x), Math.floor(me.y + EYE), Math.floor(me.z)) === WATER) { const had = me.air; me.air = Math.max(0, had - dt); if (had > 7 && me.air <= 7) out.gasp = true; if (!me.air && me.safe <= 0) hurt(g, 3, out, false); }
    else me.air = Math.min(AIR_S, me.air + dt * 6);
    if (g.phase !== 'play') return;
  }
  // Cactuses prick.
  if (adventure && me.safe <= 0) for (const [a, b] of [[0.42, 0], [-0.42, 0], [0, 0.42], [0, -0.42]]) if (cell(w, Math.floor(me.x + a), Math.floor(me.y + 0.5), Math.floor(me.z + b)) === CACTUS) { hurt(g, 2, out, false); break; }
  if (adventure && me.safe <= 0 && me.ground && cell(w, Math.floor(me.x), Math.floor(me.y - 0.2), Math.floor(me.z)) === EMBER) { hurt(g, 3, out, false); out.says = 'Hot! Do not stand on embers'; }
}
/** Digging, or hitting whoever stands there. */
function hand(g: Game, input: Input, rnd: () => number, out: Happened) {
  const w = g.world, dt = STEP;
  if (g.dig) g.dig.hit = Math.max(0, g.dig.hit - dt);
  if (input.dig) {
    const m = lookMob(g, input.dir);
    if (m) {
      if (m.hurt > 0.35) {
        g.dig = null; out.tap = true;
        if (g.away) { (out.asks ??= {}).hit = m.id; m.hurt = 0; } else { strike(g, m, [1, 2, 3, 5][tool(g, 'sword').l], [input.dir[0], input.dir[2]], rnd, out); wear(g, 'sword', out); }
      }
    } else if (g.boats.length && lookBoat(g, input.dir)) {
      // A boat is taken up again.
      const b = lookBoat(g, input.dir)!; if (g.dig?.i !== -b.id) g.dig = { i: -b.id, p: 0, hit: 0 }; if (g.dig.hit <= 0) { g.dig.hit = 0.22; out.tap = true; out.tick = PLANKS; out.at = [Math.floor(b.x), SEA, Math.floor(b.z)]; }
      if ((g.dig.p += dt / 0.6) >= 1 && g.away) { (out.asks ??= {}).boat = b.id; g.dig = null; }
      else if (g.dig.p >= 1) { g.boats.splice(g.boats.indexOf(b), 1); give(g, BOAT, 1); out.dug = PLANKS; out.at = [Math.floor(b.x), SEA, Math.floor(b.z)]; g.dig = null; }
    } else {
      const t = look(g, input.dir), i = t ? at(t.x, t.y, t.z) : -1;
      if (!t) g.dig = null;
      else {
        if (g.dig?.i !== i) g.dig = { i, p: 0, hit: 0 };
        const edge = t.kind === BASE, time = edge ? 0 : g.mode === 'free' ? 0.16 : isPlant(t.kind) ? 0.12 : digTime(t.kind, tool(g, 'pick').l), d = g.dig!;
        if (d.hit <= 0) { d.hit = 0.22; if (time) { out.tick = t.kind; out.at = [t.x, t.y, t.z]; } else { out.hard = true; if (!edge) out.says = `That needs ${needsPick(t.kind)}`; } out.tap = true; }
        if (time) { d.p += dt / time; if (d.p >= 1) { if (g.away) (out.asks ??= {}).dig = i; else take(g, t, out); g.dig = null; } }
      }
    }
  } else g.dig = null;
}
/** What was planted grows, once a second. */
function grow(g: Game) {
  for (const [i, left] of g.growing) {
    if (left > 1) { g.growing.set(i, left - 1); continue; }
    g.growing.delete(i); const w = g.world, y = Math.floor(i / LAYER), q = i - y * LAYER, z = Math.floor(q / SIZE), x = q - z * SIZE, k = w.cells[i];
    if (k === SPROUT) setCell(w, x, y, z, CROP);
    if (k === SAPLING) {
      // Not while somebody stands where the trunk will be.
      if (!free(g, x, y, z) || !free(g, x, y + 1, z)) { g.growing.set(i, 3); continue; }
      const put: [number, number][] = []; tree(w.cells, x, y, z, w.cells[i - LAYER] === SNOW ? 'fir' : chance(i, g.day, 2) < 0.25 ? 'flat' : 'round', chance(i, g.day, 3), (j, kind) => put.push([j, kind]));
      for (const [j, kind] of put) { const Y = Math.floor(j / LAYER), Q = j - Y * LAYER; if (w.cells[j] === AIR || j === i) { change(w, j, kind); touch(w, Q % SIZE, Math.floor(Q / SIZE)); } }
      if (put.length) relight(w, x - 18, z - 18, x + 18, z + 18);
    }
  }
}

const lampAt = (w: World, m: Body) => { const x = Math.floor(m.x), y = Math.floor(m.y + 0.2), z = Math.floor(m.z); return inside(x, y, z) ? w.lamp[at(x, y, z)] : 0; };
const skyAt = (w: World, m: Body) => { const x = Math.floor(m.x), y = Math.floor(m.y + 0.5), z = Math.floor(m.z); return inside(x, y, z) ? w.sky[at(x, y, z)] : 15; };
/** Can one see the other's middle over there? */
const sees = (w: World, a: Body, b: Body) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 2); for (let i = 1; i < n; i++) { const t = i / n; if (isSolid(cell(w, Math.floor(mid(a.x, b.x, t)), Math.floor(mid(a.y + 0.8, b.y + 1.2, t)), Math.floor(mid(a.z, b.z, t))))) return false; } return true; };
/** Lets monsters come: out of the dark at night, and in the caves at any time. Never where a lamp shines. */
function spawn(g: Game, rnd: () => number, out: Happened) {
  const all = everybody(g).filter((q) => q.phase === 'play'); if (!all.length) return;
  const w = g.world, me = all[all.length > 1 ? Math.floor(rnd() * all.length * 0.999) : 0].me, bad = g.mobs.filter((m) => MOBS[m.kind].bad).length, below = skyAt(w, { ...me, y: me.y + 1 }) < 3;
  if (below) {
    if (bad >= 4) return;
    const a = rnd() * Math.PI * 2, d = 7 + rnd() * 9, x = Math.floor(me.x + Math.sin(a) * d), z = Math.floor(me.z + Math.cos(a) * d); if (x < 2 || z < 2 || x > SIZE - 3 || z > SIZE - 3) return;
    for (let y = Math.min(HIGH - 3, Math.floor(me.y) + 4); y > Math.max(1, me.y - 6); y--) { const i = at(x, y, z), on = w.cells[i - LAYER]; if (w.cells[i] === AIR && w.cells[i + LAYER] === AIR && (on === STONE || on === EARTH || on === BASALT || on === REDSAND || on === MOSSY || on === PLANKS || on === COAL_ORE || on === COPPER_ORE) && !w.sky[i] && w.lamp[i] < 4) { const p = rnd(); g.mobs.push(mob(g, p < 0.45 ? 'rockling' : p < 0.7 ? 'flit' : 'grumble', x + 0.5, y, z + 0.5)); return; } }
    return;
  }
  if (!isNight(g.time) || bad >= Math.min(7, 1 + g.day)) return;
  const a = rnd() * Math.PI * 2, d = 13 + rnd() * 9, x = Math.floor(me.x + Math.sin(a) * d), z = Math.floor(me.z + Math.cos(a) * d), king = g.day % 5 === 0 && g.king !== g.day && g.time > 0.7;
  if (x < 3 || z < 3 || x > SIZE - 4 || z > SIZE - 4) return;
  const y = floorOf(w, x, z), i = at(x, y + 1, z), on = w.cells[i - LAYER]; if (y <= SEA || on === LEAVES || on === FIR || on === CACTUS || on === PALM || on === CAP || on === EMBER || w.lamp[i] >= 4 || Math.abs(y - me.y) > 14) return;
  if (king) { if (blocked(w, x + 0.5, y + 1, z + 0.5, 0.75, 1.9)) return; g.king = g.day; out.king = true; g.mobs.push(mob(g, 'king', x + 0.5, y + 1, z + 0.5)); return; }
  // Some islands have monsters of their own.
  const own = ({ mushroom: 'puffcap', fire: 'rockling', jungle: 'flit', palm: 'sproing', ice: 'sproing' } as Partial<Record<Isle, Kind>>)[w.kind], p = rnd(), kind: Kind = own && rnd() < 0.45 ? own : g.day < 2 || p < 0.45 ? 'grumble' : g.day < 3 || p < 0.68 ? 'sproing' : p < 0.85 ? 'puffcap' : 'flit';
  g.mobs.push(mob(g, kind, x + 0.5, y + 1, z + 0.5));
}
function creatures(g: Game, rnd: () => number, out: Happened) {
  const w = g.world, dt = STEP, bright = daylight(g.time) > 0.5, all = everybody(g), up = all.filter((q) => q.phase === 'play');
  if (g.mode === 'adventure' && (g.spawnIn -= dt) <= 0) { g.spawnIn = isNight(g.time) ? 4 : 5; spawn(g, rnd, out); }
  for (let n = g.mobs.length - 1; n >= 0; n--) {
    const m = g.mobs[n], is = MOBS[m.kind], bad = is.bad; m.t += dt; m.hurt += dt; m.think -= dt; if (m.gift > 0) m.gift -= dt;
    // It minds whoever is nearest.
    let whom = up[0] ?? g, close = Infinity; if (up.length > 1) for (const q of up) { const d = Math.hypot(q.me.x - m.x, q.me.z - m.z) + Math.abs(q.me.y - m.y); if (d < close) { close = d; whom = q; } }
    const me = whom.me, play = whom.phase === 'play', mine = whom === g ? out : heard(whom);
    const ex = me.x - m.x, ez = me.z - m.z, ey = me.y - m.y, far = Math.hypot(ex, ez), to = Math.atan2(ex, ez);
    // Monsters burst in the light of day.
    if (bad && (far > 44 || (bright && skyAt(w, m) >= 8) || m.y < -2)) { g.mobs.splice(n, 1); if (far < 30) (out.popped ??= []).push({ x: m.x, y: m.y, z: m.z, kind: m.kind }); continue; }
    const after = bad && far < (m.kind === 'king' ? 40 : 18) && Math.abs(ey) < 14 && play, mind = m.think <= 0; let v = is.v;
    if (m.kind === 'flit') {
      if (after) { if (mind) { m.h = m.hurt < 1.5 || m.awake ? to + Math.PI + (rnd() - 0.5) : to + (rnd() - 0.5) * 0.9; m.awake = false; m.think = 0.5; } m.walk = true; } else if (mind) { m.walk = true; m.h += (rnd() - 0.5) * 3; m.think = 1 + rnd() * 2; }
      const want = after ? me.y + 1 + Math.sin(m.t * 3) * 0.7 + (far > 5 ? 1.5 : 0) : m.y + Math.sin(m.t * 2) * 0.6; m.vy += (Math.max(-3.5, Math.min(3.5, (want - m.y) * 3)) - m.vy) * Math.min(1, dt * 6);
    } else if (m.kind === 'rockling') {
      if (!m.awake && far < 4.2 && Math.abs(ey) < 3 && sees(w, m, me)) { m.awake = true; m.think = 0.5; m.vy = 4; }
      m.walk = m.awake && after; if (m.walk && mind) { m.h = to; m.think = 0.3; } if (m.awake && far > 14) m.awake = false;
    } else if (m.kind === 'puffcap' && after) {
      if (mind) { const back = far < 5; m.walk = back || far > 9; m.h = back ? to + Math.PI : to; m.think = 0.6; }
      if (!m.walk) m.h = to;
      if ((m.gift <= 0) && far < 12 && sees(w, m, me)) { m.gift = 2.6 + rnd(); const l = Math.hypot(ex, ey + 0.4, ez) || 1; g.shots.push({ x: m.x, y: m.y + 0.9, z: m.z, vx: ex / l * 6.5, vy: (ey + 0.4) / l * 6.5, vz: ez / l * 6.5, mine: false, t: 0 }); out.spat = true; }
    } else if (after) { if (mind) { m.h = to + (rnd() - 0.5) * 0.5; m.think = 0.3; } m.walk = true; }
    // An animal that was hit runs from whoever did it, for a few seconds.
    else if (!bad && m.hurt < 4) { if (mind) { m.h = to + Math.PI + (rnd() - 0.5) * 1.4; m.think = 0.6; } m.walk = true; }
    else if (mind) { m.walk = rnd() < 0.5; m.h += (rnd() - 0.5) * 3; m.think = 1.2 + rnd() * 2.8; }
    // A Sproing only moves in leaps.
    if (m.kind === 'sproing') { if (m.ground) { v = 0; if (m.walk && after && m.gift <= 0) { m.vy = 9.5 + rnd() * 2.2; m.gift = 1.1 + rnd() * 0.6; m.ground = false; v = is.v; } } }
    if (!bad && m.hurt < 4) v = 3.4; if (!m.walk || m.hurt <= (bad ? 0.4 : 0.2)) v = 0;
    let dx = Math.sin(m.h) * v * dt, dz = Math.cos(m.h) * v * dt;
    // Not into the light. And an animal stays off cliffs and out of the water.
    if (v) {
      const X = Math.floor(m.x + Math.sin(m.h) * (is.r + 0.3)), Z = Math.floor(m.z + Math.cos(m.h) * (is.r + 0.3)), Y = Math.floor(m.y + 0.2);
      const shy = bad && inside(X, Y, Z) && w.lamp[at(X, Y, Z)] >= (m.kind === 'king' ? 12 : 8) && w.lamp[at(X, Y, Z)] > lampAt(w, m), cliff = !bad && m.kind !== 'penguin' && m.ground && !isSolid(cell(w, X, Y, Z)) && !isSolid(cell(w, X, Y - 1, Z)) && !isSolid(cell(w, X, Y - 2, Z));
      if (shy || cliff) { dx = dz = 0; m.h += Math.PI * (0.5 + rnd()); m.think = 1; }
    }
    m.push[0] *= 0.9; m.push[1] *= 0.9; const px = m.push[0] * dt, pz = m.push[1] * dt;
    if (m.kind !== 'flit') { if (m.wet) m.vy += (1.6 - m.vy) * Math.min(1, dt * 4); else m.vy = Math.max(-20, m.vy - 24 * dt); if (v && m.kind !== 'sproing' && (m.ground || m.wet) && canHop(w, m, is.r, is.high, dx, dz)) m.vy = 7.5; }
    if (move(w, m, is.r, is.high, dx + px, m.vy * dt, dz + pz) && !bad && m.ground) m.think = Math.min(m.think, 0.2);
    if (is.hurt && play && g.mode === 'adventure' && m.hurt > 0.5 && (m.kind !== 'rockling' || m.awake) && Math.hypot(me.x - m.x, me.z - m.z) < is.r + 0.5 && me.y < m.y + is.high && me.y + ME_H > m.y && me.safe <= 0) {
      hurt(whom, is.hurt, mine); m.push = [-ex / (far || 1) * 5, -ez / (far || 1) * 5]; if (m.kind === 'flit') { m.awake = true; m.think = 0; }
      if (!me.fly && !me.boat) { me.vy = 5; me.ground = false; me.fell = me.y; }
    }
  }
}
/** Pebbles and spores on their way. */
function fly(g: Game, rnd: () => number, out: Happened) {
  const w = g.world, dt = STEP;
  for (let n = g.shots.length - 1; n >= 0; n--) {
    const s = g.shots[n]; s.t += dt; if (s.mine) s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; let gone = s.t > 4 || isSolid(cell(w, Math.floor(s.x), Math.floor(s.y), Math.floor(s.z)));
    if (!gone && s.mine) { const m = g.mobs.find((q) => { const is = MOBS[q.kind]; return Math.hypot(q.x - s.x, q.z - s.z) < is.r + 0.25 && s.y > q.y - 0.2 && s.y < q.y + is.high + 0.25; }); if (m) { gone = true; const l = Math.hypot(s.vx, s.vz) || 1; strike(g, m, 2, [s.vx / l, s.vz / l], rnd, out); } }
    else if (!gone) for (const q of everybody(g)) if (q.phase === 'play' && Math.hypot(q.me.x - s.x, q.me.z - s.z) < 0.5 && s.y > q.me.y && s.y < q.me.y + ME_H) { gone = true; hurt(q, MOBS.puffcap.hurt, q === g ? out : heard(q)); break; }
    if (gone) g.shots.splice(n, 1);
  }
}

/** Moves the game on by `time` seconds and hands back what is left of it (less than one step). */
export function run(g: Game, time: number, input: Input, rnd: () => number, out: Happened): number { const on = () => g.phase === 'play' || (g.phase === 'out' && g.folk.length > 0); while (time >= STEP && on()) { step(g, input, rnd, out); for (const q of g.folk) guestStep(q); time -= STEP; } return on() ? time : 0; }

// ---- What is kept on the device.
/** `v` is the way the island was made (see the top). */
export interface KeptWorld { v: 1 | 2; /** Where on the chart one is; the rest of this belongs to that island. */ isle?: number[]; boats?: number[][]; /** Sits in the last of the boats. */ aboard?: 1; /** The other islands one has been to. */ others?: Record<string, KeptIsle>; seed: number; edits: string; me: number[]; hp: number; food: number; /** The places of the bag and of a chest: kind and how many, or 0. */ bag: Places; drops?: number[][];
  /** Up to 1.272 a bag was one number for each kind, and hearts and food went to ten. */ kin?: [string, Places][]; whose?: [number, string][]; inv?: Things; quick?: number[]; tools?: number[]; slot: number; time: number; day: number; points: number; goal: number; put: number; home: number[]; chests: [number, Places | Things][]; growing: [number, number][]; king: number }
type Places = (number[] | 0)[];
const flatBag = (b: Bag): Places => b.map((s) => (s ? (s.w ? [s.k, s.n, s.w] : [s.k, s.n]) : 0));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Everything that belongs to the island one is on. */
const isleNow = (g: Game): KeptIsle => {
  const a = new Uint32Array(g.world.edits.size); let n = 0; for (const [i, k] of g.world.edits) a[n++] = i * 256 + k;
  const b = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return { edits: btoa(s), home: g.bed ? [g.home.x, g.home.y, g.home.z] : [], chests: [...g.chests].map(([i, c]) => [i, flatBag(c)]), growing: [...g.growing], drops: g.drops.map((d) => [d.k, d.n, d.x, d.y, d.z, d.w ?? 0].map(r3)), boats: g.boats.filter((q) => q !== g.me.boat).map((q) => [q.x, q.z, q.h].map(r3)), ...(g.whose.size ? { whose: [...g.whose] } : {}) };
};
export function keep(g: Game): KeptWorld {
  const m = g.me, now = isleNow(g), b = m.boat; if (b) now.boats.push([b.x, b.z, b.h].map(r3));
  return {
    v: g.world.made, seed: g.world.seed, isle: [...g.world.isle], ...now, ...(b ? { aboard: 1 as const } : {}), others: g.others, me: [m.x, m.y, m.z, m.yaw, m.pitch, m.fly ? 1 : 0].map(r3), hp: g.hp, food: r3(g.food), bag: flatBag(g.bag), slot: g.slot, time: g.time, day: g.day, points: g.points, goal: g.goal, put: g.put, king: g.king, ...(g.kin.length || g.folk.length ? { kin: kinOf(g) } : {}),
  };
}
/** What was changed on an island. */
export function editsOf(k: { edits: string }): Map<number, number> {
  const out = new Map<number, number>();
  try { const s = atob(k.edits), b = new Uint8Array(s.length & ~3); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); for (const v of new Uint32Array(b.buffer)) { const i = Math.floor(v / 256), q = v % 256; if (i < CELLS && q <= LAST) out.set(i, q); } } catch { /* a damaged copy: the island as it was made */ }
  return out;
}
const num = (v: unknown, a: number, b: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : or);
const whole = (v: unknown, a: number, b: number, or: number) => Math.floor(num(v, a, b, or));
const list = (v: unknown) => (Array.isArray(v) ? v : []) as unknown[];
const things = (v: unknown) => { const out: Things = {}; if (v && typeof v === 'object') for (const k of ORDER) { const n = whole((v as Things)[k], 0, 999, 0); if (n) out[k] = n; } return out; };
/** The places as they were kept. */
const unflat = (v: unknown, size: number): Bag => { const a = list(v).slice(0, 512).map((q) => { const k = Array.isArray(q) ? whole(q[0], 0, 999, 0) : 0; return NAMES[k] ? { k, n: whole((q as unknown[])[1], 1, most(k), 1), ...(toolOf(k) ? { w: whole((q as unknown[])[2], 1, lasts(k), lasts(k)) } : {}) } : null; }); while (a.length > size && a.slice(-SLOTS).every((s) => !s)) a.length -= SLOTS; while (a.length < size || a.length % SLOTS) a.push(null); return a; };
/** Things of the old kind, laid into places. There are as many rows as it takes, so that nothing is lost. */
const layOut = (t: Things, size: number, bar: number[] = []): Bag => {
  const b: Bag = new Array(size).fill(null); t = { ...t };
  bar.forEach((k, i) => { if (k && t[k]) { const n = Math.min(STACK, t[k]); b[i] = { k, n }; t[k] -= n; } });
  for (const k of ORDER) while (t[k] > 0) { let i = b.findIndex((s, j) => !s && j >= bar.length); if (i < 0) { i = b.length; b.push(...new Array(SLOTS).fill(null)); } const n = Math.min(STACK, t[k]); b[i] = { k, n }; t[k] -= n; }
  return b;
};
export const isKept = (k: unknown): k is KeptWorld => !!k && typeof k === 'object' && ((k as KeptWorld).v === 1 || (k as KeptWorld).v === 2) && Number.isInteger((k as KeptWorld).seed) && typeof (k as KeptWorld).edits === 'string' && Array.isArray((k as KeptWorld).me);
/** Which island of the chart a kept game is on. */
export const isleOf = (k: KeptWorld): [number, number] => [whole(k.isle?.[0], -CHART, CHART, 0), whole(k.isle?.[1], -CHART, CHART, 0)];
const isIsle = (v: unknown): v is KeptIsle => !!v && typeof v === 'object' && typeof (v as KeptIsle).edits === 'string';
/** Puts back what belongs to this island: chests, plants, what lies about, boats, and the bed. */
function lands(g: Game, k: KeptIsle | KeptWorld) {
  const { world } = g, m = g.me, far = (v: unknown, or: number) => num(v, -OUT, SIZE + OUT, or);
  if (g.mode === 'adventure') {
    for (const d of list(k.drops).slice(-LYING)) if (Array.isArray(d) && NAMES[d[0] as number]) drop(g, d[0] as number, whole(d[1], 1, STACK * 11, 1), num(d[2], EDGE, SIZE - EDGE, m.x), num(d[3], 0, HIGH, m.y), num(d[4], EDGE, SIZE - EDGE, m.z), 0, 0, 0.5, 0, lasts(d[0] as number) && whole(d[5], 1, lasts(d[0] as number), 1));
    for (const c of list(k.chests)) if (Array.isArray(c) && world.cells[c[0] as number] === CHEST) g.chests.set(c[0] as number, Array.isArray(c[1]) ? unflat(c[1], BOX) : layOut(things(c[1]), BOX));
  }
  for (const c of list(k.whose)) if (Array.isArray(c) && typeof c[1] === 'string' && g.chests.has(c[0] as number)) g.whose.set(c[0] as number, c[1]);
  for (const c of list(k.growing)) if (Array.isArray(c) && (world.cells[c[0] as number] === SPROUT || world.cells[c[0] as number] === SAPLING)) g.growing.set(c[0] as number, num(c[1], 1, 999, 60));
  for (const b of list(k.boats).slice(0, BOATS + 1)) if (Array.isArray(b)) g.boats.push({ id: g.next++, x: far(b[0], 0), z: far(b[1], 0), h: num(b[2], -1e4, 1e4, 0), v: 0 });
  const h = list(k.home); if (h.length === 3) { g.home = { x: num(h[0], 1, SIZE, m.x), y: num(h[1], 1, HIGH, m.y), z: num(h[2], 1, SIZE, m.z) }; g.bed = true; }
}
const nameOf = (i: readonly number[]) => `${i[0]},${i[1]}`;
/** The islands one has been to, by their places on the chart. */
export const seen = (g: Game) => new Set([...Object.keys(g.others), '0,0', nameOf(g.world.isle)]);
/** What was changed on the island one sails to, or nothing if one has never been there. */
export const waits = (g: Game, isle: [number, number]) => { const k = g.others[nameOf(isle)]; return k ? editsOf(k) : undefined; };
/** Comes to another island, in the boat or flying: `dx`, `dz` is the way one went. Tells whether it is a new one. */
export function arrive(g: Game, world: World, dx: number, dz: number, out: Happened): boolean {
  const me = g.me, b = me.boat, fresh = !g.others[nameOf(world.isle)] && nameOf(world.isle) !== '0,0'; g.others[nameOf(g.world.isle)] = isleNow(g);
  const put = (q: { x: number; z: number }) => { if (dx) q.x = dx > 0 ? -OUT + 1 : SIZE + OUT - 1; if (dz) q.z = dz > 0 ? -OUT + 1 : SIZE + OUT - 1; };
  Object.assign(g, { world, mobs: [], shots: [], drops: [], chests: new Map(), growing: new Map(), whose: new Map(), boats: [], dig: null, bed: false, spawnIn: 6 }); put(me); if (b) put(b);
  g.home = shore(world.cells, me.x, me.z); const k = g.others[nameOf(world.isle)]; if (k) { lands(g, k); delete g.others[nameOf(world.isle)]; } if (b) g.boats.push(b); settle(g);
  if (fresh) { score(g, 50); reach(g, 20, out); } return fresh;
}
/** The game as it was left, in its world. */
export function resume(world: World, mode: Mode, k: KeptWorld, best = 0): Game {
  const g = newGame(world, mode, best), m = g.me, was = list(k.tools), old = !Array.isArray(k.bag), quick = Array.from({ length: SLOTS }, (_, n) => whole(list(k.quick)[n], 0, 99, 0));
  m.x = num(k.me[0], -OUT, SIZE + OUT, m.x); m.y = num(k.me[1], 1, HIGH + 15, m.y); m.z = num(k.me[2], -OUT, SIZE + OUT, m.z); m.yaw = num(k.me[3], -1e4, 1e4, 0); m.pitch = num(k.me[4], -1.5, 1.5, 0); m.fly = mode === 'free' && !!k.me[5]; m.ground = false; m.safe = 2;
  while (m.y < HIGH && blocked(world, m.x, m.y, m.z, ME_R, ME_H)) m.y = Math.floor(m.y) + 1; m.fell = m.y;
  if (mode === 'adventure') {
    // Before, tools were no things in the bag and lasted for ever, and the stone pick was the first.
    g.bag = old ? layOut(things(k.inv), BAG, quick) : unflat(k.bag, BAG);
    if (old) [PICK + 1, SWORD, SHIELD].forEach((first, i) => { const l = whole(was[i], 0, i === 2 ? 2 : 3, 0); if (l && lay(g.bag, first + l - 1, 1, places(g.bag.length))) g.bag.push({ k: first + l - 1, n: 1, w: lasts(first + l - 1) }, ...new Array(SLOTS - 1).fill(null)); });
    g.hp = old ? Math.ceil(num(k.hp, 1, 10, 10) * 1.6) : whole(k.hp, 1, HP, HP); g.food = old ? num(k.food, 0, 10, 10) * 1.6 : num(k.food, 0, FULL, FULL);
    g.points = whole(k.points, 0, SCORE_MAX, 0); g.goal = whole(k.goal, 0, 2 ** GOALS.length - 1, 0); g.king = whole(k.king, 0, 1e6, 0);
  }
  if (k.others && typeof k.others === 'object') for (const [name, q] of Object.entries(k.others)) if (/^-?\d,-?\d$/.test(name) && isIsle(q)) g.others[name] = q;
  for (const c of list(k.kin).slice(-KIN)) if (Array.isArray(c) && typeof c[0] === 'string') g.kin.push([c[0], flatBag(unflat(c[1], BAG))]);
  if (nameOf(world.isle) !== '0,0') g.home = shore(world.cells, m.x, m.z);
  lands(g, k); if (k.aboard && g.boats.length) m.boat = g.boats[g.boats.length - 1];
  g.time = num(k.time, 0, 0.9999, 0.06); g.day = whole(k.day, 1, 1e6, 1); g.put = whole(k.put, 0, 1e9, 0); g.slot = whole(k.slot, 0, SLOTS - 1, 0);
  if (mode === 'free') g.bag = old ? Array.from({ length: BAG }, (_, i) => (i < SLOTS && isCube(quick[i]) && NAMES[quick[i]] ? { k: quick[i], n: 1 } : null)) : unflat(k.bag, BAG);
  return g;
}

// ---- Playing together. The owner's device plays the island; guests move their own player and ask for the rest (lib/builderSession.ts).
export const KIN = 8, GUESTS = 3;
/** What a guest shares with the owner: everything that belongs to the island. */
const SHARED = ['world', 'mode', 'mobs', 'shots', 'drops', 'boats', 'chests', 'growing', 'whose', 'time', 'day', 'next', 'folk', 'rights', 'others'] as const;
const kinOf = (g: Game): [string, Places][] => { const now = g.folk.map((q) => [q.guest!, flatBag(q.bag)] as [string, Places]); return [...g.kin.filter(([u]) => !now.some(([v]) => v === u)), ...now].slice(-KIN); };
/** Somebody comes to the island, with the bag of the last visit. */
export function welcome(g: Game, user: string): Game {
  const q = newGame0(g), at = g.kin.find(([u]) => u === user);
  for (const k of SHARED) Object.defineProperty(q, k, { get: () => g[k], set: (v) => { (g as unknown as Record<string, unknown>)[k] = v; }, enumerable: false });
  q.guest = user; q.owner = g; q.phase = 'play'; if (at && g.mode === 'adventure') q.bag = unflat(at[1], BAG);
  // Beside the owner, or where the island begins if the owner is on the water or in the air.
  const m = g.me, near = g.phase === 'play' && !m.boat && !m.fly && !m.wet && m.x > 0 && m.z > 0 && m.x < SIZE && m.z < SIZE, to = near ? m : g.world.start;
  Object.assign(q.me, { x: to.x, y: to.y, z: to.z, yaw: m.yaw, safe: 3 }); while (q.me.y < HIGH && blocked(g.world, q.me.x, q.me.y, q.me.z, ME_R, ME_H)) q.me.y = Math.floor(q.me.y) + 1; q.me.fell = q.me.y;
  q.home = { ...g.world.start }; g.folk.push(q); return q;
}
const newGame0 = (g: Game): Game => { const { x, y, z } = g.world.start, free = g.mode === 'free'; return { me: { x, y, z, vy: 0, ground: false, wet: false, yaw: 0, pitch: 0, fly: false, fell: y, safe: 0, since: 99, step: 0, air: AIR_S, boat: null }, hp: HP, food: FULL, bag: Array.from({ length: BAG }, (_, i) => (free && i < SLOTS ? { k: FREE_BAR[i], n: 1 } : null)), slot: 0, herd: 0, points: 0, best: 0, goal: 0, put: 0, spawnIn: 0, loaded: 0, dig: null, home: { x, y, z }, bed: false, second: 0, king: 0, kin: [] } as unknown as Game; };
/** A guest is gone. The bag waits for the next visit, unless the owner wants nothing more of that person. */
export function farewell(g: Game, q: Game, forGood = false) { g.kin = forGood ? g.kin.filter(([u]) => u !== q.guest) : kinOf(g); g.folk = g.folk.filter((x) => x !== q); if (forGood) g.kin = g.kin.filter(([u]) => u !== q.guest); if (q.me.boat) q.me.boat.v = 0; }
/** What the owner's device works out for a guest: hunger, water, cactuses. Where the guest walks, the guest's device says. */
function guestStep(q: Game) { const out = heard(q); tick(q, out); if (q.phase !== 'play') return; live(q, out); harm(q, out); }
/** Moves the player of this device on somebody else's island. */
export function roam(g: Game, time: number, input: Input, rnd: () => number, out: Happened): number {
  while (time >= STEP && g.phase === 'play') {
    const was = g.time; g.time += STEP / DAY_S; if (g.time >= 1) g.time -= 1; if (was < 0.68 && g.time >= 0.68) out.night = true;
    tick(g, out); body(g, input, out); const w = g.world, me = g.me;
    if (g.mode === 'adventure') { if (cell(w, Math.floor(me.x), Math.floor(me.y + EYE), Math.floor(me.z)) === WATER) { const had = me.air; me.air = Math.max(0, had - STEP); if (had > 7 && me.air <= 7) out.gasp = true; } else me.air = Math.min(AIR_S, me.air + STEP * 6); }
    hand(g, input, rnd, out); for (const m of g.mobs) { m.t += STEP; m.hurt += STEP; } for (const s of g.shots) { s.t += STEP; if (s.mine) s.vy -= 12 * STEP; s.x += s.vx * STEP; s.y += s.vy * STEP; s.z += s.vz * STEP; } for (const d of g.drops) d.t += STEP; time -= STEP;
  }
  return g.phase === 'play' ? time : 0;
}
/** Where a guest says to be. */
export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; fly: boolean; ground: boolean; boat: boolean; h: number; slot: number }
/** Takes a guest's word for where the player is, if one can get there in that time. */
export function moved(q: Game, p: Pose, secs: number): number | undefined {
  const me = q.me, flat = Math.hypot(p.x - me.x, p.z - me.z), need = Math.max(flat / 11, (p.y - me.y) / 19, (me.y - p.y) / 27); if (q.phase !== 'play') return undefined;
  if (need > secs || (p.fly && q.mode !== 'free')) return undefined;
  if (blocked(q.world, p.x, p.y + 0.02, p.z, ME_R - 0.06, ME_H - 0.1) && !blocked(q.world, me.x, me.y + 0.02, me.z, ME_R - 0.06, ME_H - 0.1)) return undefined;
  if (me.boat) { if (p.boat) { const b = me.boat; b.x = p.x - Math.sin(p.h) * 0.5; b.z = p.z - Math.cos(p.h) * 0.5; b.h = p.h; } else { me.boat.v = 0; me.boat = null; } }
  me.step += flat; Object.assign(me, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, fly: p.fly, ground: p.ground, fell: p.y, wet: cell(q.world, Math.floor(p.x), Math.floor(p.y + 0.4), Math.floor(p.z)) === WATER }); q.slot = p.slot; return need;
}
type Dir = [number, number, number];
const bench = <T>(g: Game, marks: Marks, f: () => T): T => { g.world.mark = marks; try { return f(); } finally { g.world.mark = null; } };
/** How long this guest needs for the cube, or 0 if it cannot be dug. */
export const digsIn = (q: Game, k: number) => (k === BASE ? 0 : q.mode === 'free' ? 0.16 : isPlant(k) ? 0.12 : digTime(k, tool(q, 'pick').l));
/** A guest digs a cube: it must be the one on the line of sight, and one the guest may dig. */
export function guestDigs(q: Game, i: number, dir: Dir, marks: Marks): boolean {
  const out = heard(q), t = look(q, dir, REACH + 0.6); if (!t || at(t.x, t.y, t.z) !== i || q.phase !== 'play' || !digsIn(q, t.kind)) return false;
  if (!q.rights.build) { out.says = NO_BUILD; return false; }
  if (t.kind === CHEST && !mayOpen(q, i)) { out.says = 'This chest belongs to the owner of the island'; return false; }
  bench(q, marks, () => take(q, t, out)); return true;
}
/** A guest uses the other hand: puts down, opens, eats, shoots, gets in. */
export const guestUses = (q: Game, dir: Dir, first: boolean, marks: Marks) => bench(q, marks, () => build(q, dir, heard(q), first));
/** A guest hits a creature that is near enough and in sight. */
export function guestHits(q: Game, id: number, dir: Dir, rnd: () => number): boolean {
  const m = q.mobs.find((x) => x.id === id), out = heard(q); if (!m || q.phase !== 'play' || m.hurt <= 0.3 || Math.hypot(m.x - q.me.x, m.y - q.me.y, m.z - q.me.z) > 5 || !sees(q.world, q.me, m)) return false;
  const l = Math.hypot(dir[0], dir[2]) || 1; strike(q, m, [1, 2, 3, 5][tool(q, 'sword').l], [dir[0] / l, dir[2] / l], rnd, out); wear(q, 'sword', out); return true;
}
/** A guest takes up a boat nobody sits in. */
export function guestLifts(q: Game, id: number): boolean {
  const b = q.boats.find((x) => x.id === id), out = heard(q); if (!b || q.phase !== 'play' || everybody(q).some((x) => x.me.boat === b) || Math.hypot(b.x - q.me.x, SEA + 1 - q.me.y, b.z - q.me.z) > REACH + 1.5) return false;
  if (!q.rights.build) { out.says = NO_BUILD; return false; }
  q.boats.splice(q.boats.indexOf(b), 1); give(q, BOAT, 1); out.dug = PLANKS; out.at = [Math.floor(b.x), SEA, Math.floor(b.z)]; return true;
}
/** Takes back what one guest did, wherever the cube is still as the guest left it. Hands back how many cubes that were. */
export function undo(g: Game, marks: Marks): number {
  let n = 0; const w = g.world, lit = lighter(w);
  for (const [i, m] of marks) {
    if (w.cells[i] !== m.left || m.left === m.was) continue;
    if (m.left === CHEST) { g.chests.delete(i); g.whose.delete(i); } g.growing.delete(i);
    change(w, i, m.was); lit.at(i); if (m.box) g.chests.set(i, m.box.map((s) => s && { ...s })); if (m.was === SPROUT || m.was === SAPLING) g.growing.set(i, 60); n++;
  }
  lit.end(); marks.clear(); forget(g);
  for (const { me } of everybody(g)) { while (me.y < HIGH && blocked(w, me.x, me.y, me.z, ME_R, ME_H)) me.y = Math.floor(me.y) + 1; }
  return n;
}
/** The island as it was before others came, laid over a kept game. What is in the bag stays. */
export function putBack(k: KeptWorld, before: KeptWorld): KeptWorld {
  const { edits, home, chests, growing, drops, boats, whose } = before, isle: KeptIsle = { edits, home, chests: chests as [number, Places][], growing, drops: drops ?? [], boats: boats ?? [], ...(whose ? { whose } : {}) };
  const here = isleOf(k), there = isleOf(before); if (k.seed !== before.seed || k.v !== before.v) return k;
  if (nameOf(here) !== nameOf(there)) return { ...k, others: { ...k.others, [nameOf(there)]: isle } };
  const { aboard, whose: old, ...rest } = k; void aboard; void old; return { ...rest, ...isle };
}
/** The changes that came from the owner's device, on a guest's. */
export function laid(w: World, list: Uint32Array | number[]) {
  const lit = lighter(w);
  for (const v of list) { const i = Math.floor(v / 256), k = v % 256; if (w.cells[i] === k) continue; w.cells[i] = k; w.edits.set(i, k); lit.at(i); }
  lit.end();
}
/** Collects changed places and works the light out once for each part of the island where they lie. */
function lighter(w: World) {
  const boxes: number[][] = [];
  return {
    at(i: number) { const q = i % LAYER, z = Math.floor(q / SIZE), x = q - z * SIZE; touch(w, x, z); const b = boxes.find((o) => Math.max(o[2], x) - Math.min(o[0], x) < 40 && Math.max(o[3], z) - Math.min(o[1], z) < 40); if (b) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); } else boxes.push([x, z, x, z]); },
    end() { for (const b of boxes) relight(w, b[0] - 15, b[1] - 15, b[2] + 15, b[3] + 15); },
  };
}
