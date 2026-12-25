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
 * Two ways to play: 'adventure' (collect what you build with, eat, fight or avoid what comes in the dark) and 'free'
 * (every cube without end, flying, no monsters).
 */
export const SIZE = 144, HIGH = 56, SEA = 18, CHUNK = 16, ACROSS = SIZE / CHUNK, STEP = 1 / 60;
const LAYER = SIZE * SIZE, CELLS = LAYER * HIGH;

export const AIR = 0, GRASS = 1, EARTH = 2, STONE = 3, SAND = 4, WATER = 5, TRUNK = 6, LEAVES = 7, PLANKS = 8, BRICK = 9, GLASS = 10, LAMP = 11, CRYSTAL = 12,
  PLASTER = 13, RED = 14, YELLOW = 15, BLUE = 16, FLOWER_R = 17, FLOWER_Y = 18, FLOWER_B = 19, TUFT = 20, BASE = 21, SNOW = 22, REDSAND = 23, CACTUS = 24, FIR = 25, COAL_ORE = 26, COPPER_ORE = 27, SUN_ORE = 28,
  BENCH = 29, CHEST = 30, DOOR_X = 31, DOOR_Z = 32, OPEN_X = 33, OPEN_Z = 34, BED = 35, ROPE = 36, TORCH = 37, KILN = 38, SAPLING = 39, SPROUT = 40, CROP = 41, WOOL = 42, MUSHROOM = 43, JELLY = 44,
  // Things that are carried but are no cubes.
  APPLE = 64, DUST = 65, COAL = 66, COPPER = 67, BAR = 68, SUN = 69, CARROT = 70, SEEDS = 71, EGG = 72, STEW = 73, OMELETTE = 74, PEBBLES = 75, SLING = 76, GOO = 77;
export const NAMES: Record<number, string> = {
  [GRASS]: 'Grass', [EARTH]: 'Earth', [STONE]: 'Stone', [SAND]: 'Sand', [TRUNK]: 'Trunk', [LEAVES]: 'Leaves', [PLANKS]: 'Planks', [BRICK]: 'Brick', [GLASS]: 'Glass', [LAMP]: 'Lamp', [CRYSTAL]: 'Crystal',
  [PLASTER]: 'Plaster', [RED]: 'Red', [YELLOW]: 'Yellow', [BLUE]: 'Blue', [FLOWER_R]: 'Protea', [FLOWER_Y]: 'Daisy', [FLOWER_B]: 'Bluebell', [SNOW]: 'Snow', [REDSAND]: 'Red sand', [CACTUS]: 'Cactus', [FIR]: 'Fir leaves',
  [BENCH]: 'Workbench', [CHEST]: 'Chest', [DOOR_X]: 'Door', [BED]: 'Bed', [ROPE]: 'Rope', [TORCH]: 'Torch', [KILN]: 'Kiln', [SAPLING]: 'Sapling', [WOOL]: 'Wool', [MUSHROOM]: 'Glow mushroom', [JELLY]: 'Jelly',
  [APPLE]: 'Apple', [DUST]: 'Glow dust', [COAL]: 'Coal', [COPPER]: 'Copper', [BAR]: 'Copper bar', [SUN]: 'Sunstone', [CARROT]: 'Carrot', [SEEDS]: 'Carrot seeds', [EGG]: 'Egg', [STEW]: 'Stew', [OMELETTE]: 'Omelette', [PEBBLES]: 'Pebbles', [SLING]: 'Sling', [GOO]: 'Goo',
};
/** The order of the things in the bag. */
export const ORDER = [PLANKS, TRUNK, STONE, EARTH, GRASS, SAND, REDSAND, SNOW, TORCH, LAMP, GLASS, BRICK, PLASTER, RED, YELLOW, BLUE, WOOL, JELLY, DOOR_X, CHEST, BED, BENCH, KILN, ROPE, LEAVES, FIR, CACTUS, CRYSTAL, MUSHROOM, FLOWER_R, FLOWER_Y, FLOWER_B, SAPLING, SLING, PEBBLES, SEEDS, CARROT, APPLE, STEW, OMELETTE, EGG, COAL, COPPER, BAR, SUN, DUST, GOO];
/** How much each food fills (of ten), and how many half hearts it heals. */
export const FOOD: Record<number, [number, number]> = { [APPLE]: [3, 1], [CARROT]: [2, 0], [STEW]: [8, 4], [OMELETTE]: [5, 2] };
/** Pictures that stand across each other and are walked through. */
export const isPlant = (k: number) => (k >= FLOWER_R && k <= TUFT) || k === ROPE || k === TORCH || (k >= SAPLING && k <= CROP) || k === MUSHROOM;
export const isDoor = (k: number) => k >= DOOR_X && k <= OPEN_Z;
/** Can one stand on it and not walk through it? */
export const isSolid = (k: number) => k !== AIR && k !== WATER && k !== OPEN_X && k !== OPEN_Z && !isPlant(k);
/** Does it hide what is behind it? */
export const isFull = (k: number) => isSolid(k) && k !== GLASS && k !== DOOR_X && k !== DOOR_Z && k !== BED;
/** Can it be put into the world? */
export const isCube = (k: number) => k > 0 && k < 64;
/** What shines, and how far. */
export const glow = (k: number) => (k === LAMP ? 15 : k === TORCH ? 13 : k === KILN ? 9 : k === MUSHROOM ? 7 : 0);

/** Seconds to dig a cube with bare hands and with the stone, copper and crystal pick. 0: not with that. */
const SOFT: [number, number, number, number] = [0.4, 0.3, 0.2, 0.14], WOOD: [number, number, number, number] = [0.75, 0.5, 0.32, 0.2], HARD: [number, number, number, number] = [1.8, 0.65, 0.35, 0.2], QUICK: [number, number, number, number] = [0.15, 0.12, 0.1, 0.08];
const DIG: Record<number, [number, number, number, number]> = {
  [GRASS]: SOFT, [EARTH]: SOFT, [SAND]: SOFT, [REDSAND]: SOFT, [SNOW]: SOFT, [LEAVES]: QUICK, [FIR]: QUICK, [WOOL]: QUICK, [JELLY]: QUICK, [GLASS]: QUICK, [LAMP]: QUICK, [CACTUS]: SOFT, [TRUNK]: WOOD, [PLANKS]: WOOD, [BENCH]: WOOD, [CHEST]: WOOD, [BED]: SOFT,
  [DOOR_X]: SOFT, [DOOR_Z]: SOFT, [OPEN_X]: SOFT, [OPEN_Z]: SOFT, [STONE]: HARD, [BRICK]: HARD, [KILN]: HARD, [PLASTER]: WOOD, [RED]: WOOD, [YELLOW]: WOOD, [BLUE]: WOOD,
  [COAL_ORE]: [0, 0.8, 0.45, 0.25], [COPPER_ORE]: [0, 1.1, 0.5, 0.3], [CRYSTAL]: [0, 0, 1, 0.45], [SUN_ORE]: [0, 0, 0, 0.9],
};
/** The weakest pick that can dig it, in words. */
export const needsPick = (k: number) => ['', 'the stone pick', 'the copper pick', 'the crystal pick'][DIG[k]?.findIndex((t) => t > 0) ?? 0] ?? '';

/** `at`: made next to a workbench or a kiln. */
export interface Recipe { id: string; gives: number; n: number; needs: [number, number][]; at?: 'bench' | 'kiln'; tool?: [Tool, 1 | 2 | 3]; name: string }
export type Tool = 'pick' | 'sword' | 'shield';
const R = (id: string, gives: number, n: number, needs: [number, number][], at?: 'bench' | 'kiln'): Recipe => ({ id, gives, n, needs, at, name: NAMES[gives] });
const T = (id: string, name: string, tool: [Tool, 1 | 2 | 3], needs: [number, number][]): Recipe => ({ id, name, gives: 0, n: 1, tool, needs, at: 'bench' });
export const RECIPES: Recipe[] = [
  R('planks', PLANKS, 4, [[TRUNK, 1]]), R('bench', BENCH, 1, [[PLANKS, 4]]),
  T('pick1', 'Stone pick', ['pick', 1], [[PLANKS, 2], [STONE, 3]]), T('pick2', 'Copper pick', ['pick', 2], [[PLANKS, 2], [BAR, 3]]), T('pick3', 'Crystal pick', ['pick', 3], [[PLANKS, 2], [CRYSTAL, 3]]),
  T('sword1', 'Stone sword', ['sword', 1], [[PLANKS, 1], [STONE, 2]]), T('sword2', 'Copper sword', ['sword', 2], [[PLANKS, 1], [BAR, 2]]), T('sword3', 'Crystal sword', ['sword', 3], [[PLANKS, 1], [CRYSTAL, 4]]),
  T('shield1', 'Copper shield', ['shield', 1], [[PLANKS, 2], [BAR, 4]]), T('shield2', 'Sun shield', ['shield', 2], [[CRYSTAL, 4], [SUN, 2]]),
  R('torch', TORCH, 4, [[PLANKS, 1], [COAL, 1]]), R('lamp', LAMP, 3, [[PLANKS, 2], [CRYSTAL, 1]]), R('lamp2', LAMP, 1, [[PLANKS, 1], [DUST, 2]]),
  R('kiln', KILN, 1, [[STONE, 8]], 'bench'), R('chest', CHEST, 1, [[PLANKS, 6]], 'bench'), R('door', DOOR_X, 1, [[PLANKS, 4]], 'bench'), R('bed', BED, 1, [[WOOL, 3], [PLANKS, 3]], 'bench'), R('sling', SLING, 1, [[PLANKS, 2], [WOOL, 1]], 'bench'),
  R('pebbles', PEBBLES, 8, [[STONE, 1]]), R('rope', ROPE, 6, [[WOOL, 1]]), R('jelly', JELLY, 1, [[GOO, 3]]),
  R('coal', COAL, 1, [[TRUNK, 2]], 'kiln'), R('bar', BAR, 1, [[COPPER, 1], [COAL, 1]], 'kiln'), R('glass', GLASS, 4, [[SAND, 4], [COAL, 1]], 'kiln'), R('brick', BRICK, 4, [[EARTH, 4], [COAL, 1]], 'kiln'),
  R('stew', STEW, 1, [[CARROT, 2], [MUSHROOM, 1]], 'kiln'), R('omelette', OMELETTE, 1, [[EGG, 2]], 'kiln'),
  R('plaster', PLASTER, 6, [[SAND, 4], [STONE, 2]]), R('red', RED, 6, [[PLASTER, 6], [FLOWER_R, 1]]), R('yellow', YELLOW, 6, [[PLASTER, 6], [FLOWER_Y, 1]]), R('blue', BLUE, 6, [[PLASTER, 6], [FLOWER_B, 1]]),
];

/** What to try next, for somebody who has never played: one line at a time under the picture. And what is said when it is done. */
export const GOALS: [string, string][] = [
  ['Dig three trunks of a tree.', 'Trunks!'], ['Open the bag and make planks.', 'Planks!'], ['Make a workbench and put it down.', 'Now you can make real tools'], ['Dig three stones and make a stone pick beside the workbench.', 'Now stone is easy'],
  ['Build a small hut: put twelve cubes somewhere.', 'A good start for a hut'], ['Find coal, the black dots in the rock, and put up a torch.', 'Monsters stay away from the light'], ['Come through a night.', 'You came through the night!'], ['Make a sword beside the workbench.', 'Let them come!'],
  ['Make a kiln out of eight stones.', 'The kiln is hot'], ['Dig copper, the orange dots, and melt it to a bar in the kiln.', 'Your first copper bar'], ['Shear a sheep for its wool.', 'So soft!'], ['Sleep in a bed of your own.', 'Good morning!'],
  ['Make a copper pick.', 'Now crystals can be dug'], ['Beat a Rockling down in a cave.', 'It was no stone after all'], ['Dig crystals and make the crystal pick.', 'The best pick there is'], ['Plant carrot seeds and dig the ripe carrots.', 'Your own garden!'],
  ['Find an old chest in the ruins.', 'What a find!'], ['Climb to the top of the flat mountain.', 'What a view!'], ['Beat the King of the Grumbles. He comes every fifth night.', 'The King is beaten!'],
];

export interface Body { x: number; y: number; z: number; vy: number; ground: boolean; wet: boolean }
export type Kind = 'grumble' | 'sproing' | 'puffcap' | 'flit' | 'rockling' | 'king' | 'penguin' | 'sheep' | 'hen';
export interface Mob extends Body { id: number; kind: Kind; h: number; hp: number; hurt: number; push: [number, number]; think: number; walk: boolean; t: number; /** Until a sheep has wool or a hen an egg again. */ gift: number; /** A Rockling that has noticed somebody. */ awake: boolean }
/** Half hearts it takes away, blows it stands, how fast it walks, how wide and high it is, points for beating it. */
export const MOBS: Record<Kind, { hp: number; hurt: number; v: number; r: number; high: number; bad: boolean; points: number; name: string }> = {
  grumble: { hp: 4, hurt: 2, v: 2.3, r: 0.35, high: 0.9, bad: true, points: 10, name: 'A Grumble' }, sproing: { hp: 3, hurt: 1, v: 4.2, r: 0.32, high: 0.8, bad: true, points: 15, name: 'A Sproing' }, puffcap: { hp: 4, hurt: 1, v: 1.3, r: 0.32, high: 1.1, bad: true, points: 20, name: 'A Puffcap' },
  flit: { hp: 2, hurt: 1, v: 3.8, r: 0.28, high: 0.5, bad: true, points: 15, name: 'A Flit' }, rockling: { hp: 10, hurt: 3, v: 1.9, r: 0.42, high: 0.95, bad: true, points: 40, name: 'A Rockling' }, king: { hp: 36, hurt: 3, v: 2.7, r: 0.75, high: 1.9, bad: true, points: 300, name: 'The King of the Grumbles' },
  penguin: { hp: 1, hurt: 0, v: 0.9, r: 0.3, high: 0.9, bad: false, points: 0, name: 'A penguin' }, sheep: { hp: 1, hurt: 0, v: 0.8, r: 0.4, high: 1, bad: false, points: 0, name: 'A sheep' }, hen: { hp: 1, hurt: 0, v: 1.1, r: 0.25, high: 0.6, bad: false, points: 0, name: 'A hen' },
};
/** What flies: a pebble from the sling, or a spore from a Puffcap. */
export interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; mine: boolean; t: number }
export interface Target { x: number; y: number; z: number; nx: number; ny: number; nz: number; kind: number; d: number }
export type Mode = 'adventure' | 'free';
export type Things = Record<number, number>;
export interface World { seed: number; cells: Uint8Array; sky: Uint8Array; lamp: Uint8Array; edits: Map<number, number>; dirty: Set<number>; start: { x: number; y: number; z: number } }
export const SLOTS = 8, HP = 10, REACH = 5, DAY_S = 360, SCORE_MAX = 1_000_000;
export interface Game {
  world: World; mode: Mode; phase: 'ready' | 'play' | 'out';
  me: Body & { yaw: number; pitch: number; fly: boolean; fell: number; safe: number; since: number; step: number };
  /** Half hearts, and how full one is (0 to 10). */
  hp: number; food: number; inv: Things; quick: number[]; slot: number; tools: Record<Tool, number>;
  /** The time of day, 0 to 1: 0 is sunrise. And which day it is. */
  time: number; day: number; points: number; best: number; goal: number; put: number;
  mobs: Mob[]; shots: Shot[]; next: number; spawnIn: number; /** Seconds until the sling is ready again. */ loaded: number; dig: { i: number; p: number; hit: number } | null; home: { x: number; y: number; z: number }; bed: boolean;
  chests: Map<number, Things>; growing: Map<number, number>; second: number; /** The last night the King came. */ king: number;
}
export interface Input { side: number; ahead: number; jump: boolean; down: boolean; dig: boolean; dir: [number, number, number] }
export interface Happened { dug?: number; at?: [number, number, number]; tick?: number; tap?: boolean; hard?: boolean; says?: string; put?: number; hurt?: boolean; popped?: { x: number; y: number; z: number; kind: Kind }[]; hit?: boolean; squeak?: boolean; gift?: number; night?: boolean; dawn?: boolean; king?: boolean; out?: boolean; heal?: boolean; land?: boolean; splash?: boolean; jump?: boolean; bounce?: boolean; goal?: number; ate?: boolean; door?: boolean; slept?: boolean; shot?: boolean; spat?: boolean; open?: 'chest' | 'make'; chest?: number }

export const hold = (g: Game) => g.quick[g.slot] ?? 0;
export const at = (x: number, y: number, z: number) => x + z * SIZE + y * LAYER;
export const inside = (x: number, y: number, z: number) => x >= 0 && z >= 0 && y >= 0 && x < SIZE && z < SIZE && y < HIGH;
/** What is at a place; around the island there is only the sea. */
export const cell = (w: World, x: number, y: number, z: number) => (y < 0 ? BASE : y >= HIGH ? AIR : x < 0 || z < 0 || x >= SIZE || z >= SIZE ? (y <= SEA ? WATER : AIR) : w.cells[x + z * SIZE + y * LAYER]);

// ---- Numbers that look random and are the same for the same seed.
const mix = (a: number) => { a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); return (a ^ (a >>> 16)) >>> 0; };
const chance = (s: number, x: number, y: number, z = 0) => mix(s ^ mix(Math.imul(x, 374761393) ^ mix(Math.imul(y, 668265263) ^ Math.imul(z, 1274126177)))) / 2 ** 32;
const soft = (t: number) => t * t * (3 - 2 * t);
const ramp = (a: number, b: number, v: number) => soft(Math.max(0, Math.min(1, (v - a) / (b - a))));
const mid = (a: number, b: number, t: number) => a + (b - a) * t;
function wave2(s: number, x: number, z: number) { const X = Math.floor(x), Z = Math.floor(z), u = soft(x - X), v = soft(z - Z); return mid(mid(chance(s, X, Z), chance(s, X + 1, Z), u), mid(chance(s, X, Z + 1), chance(s, X + 1, Z + 1), u), v); }
function wave3(s: number, x: number, y: number, z: number) { const Y = Math.floor(y), v = soft(y - Y); return mid(wave2(s + Y * 7919, x, z), wave2(s + (Y + 1) * 7919, x, z), v); }
const hills = (s: number, x: number, z: number) => (wave2(s, x, z) * 4 + wave2(s + 1, x * 2, z * 2) * 2 + wave2(s + 2, x * 4, z * 4)) / 7;

/** The things in the old chests, by what they are worth. */
const LOOT: [number, number][][] = [[[TORCH, 6], [APPLE, 3], [PLANKS, 12]], [[BAR, 3], [SEEDS, 4], [WOOL, 2]], [[CRYSTAL, 3], [STEW, 1], [ROPE, 6]], [[SUN, 1], [CRYSTAL, 2], [BAR, 4]]];

/** Makes the island. It hands back control now and then with how far it is (0 to 1), so that a bar can move. */
export function* makeWorld(seed: number, edits: Map<number, number> = new Map()): Generator<number, World> {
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
          const a = Math.abs(wave3(s + 40, x / 10, y / 6, z / 10) - 0.5), b = Math.abs(wave3(s + 5000, x / 10, y / 6, z / 10) - 0.5);
          if ((a < 0.08 && b < 0.095) || (y < SEA - 2 && wave3(s + 9000, x / 12, y / 6, z / 12) > 0.74)) k = AIR;
        }
        cells[i + y * LAYER] = k;
      }
    }
    if (z % 12 === 11) yield z / SIZE * 0.72;
  }
  // Knots of ore in the rock. Coal is everywhere, copper lower, crystals lower still, sunstone only at the very bottom.
  const vein = (kind: number, count: number, low: number, high: number, size: number) => {
    for (let n = 0; n < count; n++) {
      let x = 4 + Math.floor(chance(s, n, 50, kind) * (SIZE - 8)), z = 4 + Math.floor(chance(s, n, 51, kind) * (SIZE - 8)), y = low + Math.floor(chance(s, n, 52, kind) * (high - low));
      for (let j = 0; j < size; j++) { if (!inside(x, y, z)) break; const i = at(x, y, z); if (cells[i] === STONE) cells[i] = kind; const d = Math.floor(chance(s, n, 53 + j, kind) * 6), q = d & 1 ? 1 : -1; if (d < 2) x += q; else if (d < 4) z += q; else y = Math.max(1, y + q); }
    }
  };
  vein(COAL_ORE, 520, 4, 42, 7); vein(COPPER_ORE, 330, 2, 28, 6); vein(CRYSTAL, 260, 2, 15, 5); vein(SUN_ORE, 70, 1, 7, 3);
  // Where the game begins: on the grass in the south, with the mountain in view.
  let sx = Math.floor(C), sz = Math.floor(C) + 20, even = Infinity;
  for (let z = Math.floor(C) + 6; z < SIZE - 16; z += 2) for (let x = Math.floor(C) - 24; x < C + 24; x += 2) {
    const h = tops[x + z * SIZE]; if (cells[at(x, h, z)] !== GRASS) continue;
    // Even ground, nothing high right in front, and not too near the mountain.
    let v = Math.abs(z - C - 24) * 0.5 + Math.abs(x - mx) * 0.3; for (let b = -14; b <= 3; b++) for (let a = -4; a <= 4; a++) v += Math.max(0, tops[x + a + (z + b) * SIZE] - h) * (b > -7 ? 1.6 : 0.8) + Math.max(0, h - 2 - tops[x + a + (z + b) * SIZE]) * 0.4;
    if (v < even) { even = v; sx = x; sz = z; }
  }
  // Trees: round ones and umbrella trees in the meadow, firs in the snow, cactuses in the desert. Then flowers and tufts.
  for (let gz = 1; gz < SIZE / 6 - 1; gz++) for (let gx = 1; gx < SIZE / 6 - 1; gx++) {
    const x = gx * 6 + Math.floor(chance(s, gx, gz, 60) * 5), z = gz * 6 + Math.floor(chance(s, gx, gz, 61) * 5), top = tops[x + z * SIZE], on = cells[at(x, top, z)];
    if (Math.hypot(x - sx, z - sz) < 6 || (Math.abs(x - sx) < 4 && z < sz && z > sz - 18)) continue;
    const p = chance(s, gx, gz, 62);
    if (on === REDSAND) { if (p < 0.4) for (let y = 1; y <= 2 + p * 6; y++) cells[at(x, top + y, z)] = CACTUS; }
    else if (on === SNOW ? p < 0.55 : on === GRASS && p < 0.5) tree(cells, x, top + 1, z, on === SNOW ? 'fir' : chance(s, gx, gz, 63) < 0.3 ? 'flat' : 'round', chance(s, gx, gz, 64));
  }
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    const i = at(x, tops[x + z * SIZE] + 1, z); if (cells[i - LAYER] !== GRASS || cells[i] !== AIR || (x === sx && z === sz)) continue;
    const p = chance(s, x, z, 70), bed = wave2(s + 80, x / 7, z / 7);
    if (bed > 0.6 && p < 0.14) cells[i] = [FLOWER_R, FLOWER_Y, FLOWER_B][Math.floor(wave2(s + 81, x / 12, z / 12) * 2.999)]; else if (p < 0.075) cells[i] = TUFT;
  }
  // Mushrooms glow on the floors of the caves.
  for (let y = 2; y < SEA + 14; y++) for (let z = 2; z < SIZE - 2; z++) for (let x = 2; x < SIZE - 2; x++) { const i = at(x, y, z); if (cells[i] === AIR && cells[i - LAYER] === STONE && y < tops[x + z * SIZE] - 3 && chance(s, x, z, y + 300) < 0.035) cells[i] = MUSHROOM; }
  ruins(cells, tops, land1, s, sx, sz);
  yield 0.8;
  for (const [i, k] of edits) if (i >= 0 && i < CELLS) cells[i] = k;
  const w: World = { seed, cells, sky: new Uint8Array(CELLS), lamp: new Uint8Array(CELLS), edits, dirty: new Set(), start: { x: sx + 0.5, y: tops[sx + sz * SIZE] + 1, z: sz + 0.5 } };
  relight(w, 0, 0, SIZE - 1, SIZE - 1);
  w.dirty.clear();
  return w;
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
function ruins(cells: Uint8Array, tops: Int16Array, land: Uint8Array, s: number, sx: number, sz: number) {
  for (let n = 0; n < 5; n++) for (let q = 0; q < 400; q++) {
    const x = 14 + Math.floor(chance(s, n, 110, q) * (SIZE - 28)), z = 14 + Math.floor(chance(s, n, 111, q) * (SIZE - 28)), top = tops[x + z * SIZE], want = [1, 2, 0, 0, 0][n], deep = n === 4, high = n === 3;
    if (Math.hypot(x - sx, z - sz) < 22 || top < SEA + 3 || (high ? top < SEA + 21 : deep ? top < SEA + 6 : land[x + z * SIZE] !== want || top > SEA + 12)) continue;
    let flat = true; for (let a = -3; a <= 3 && flat; a++) for (let b = -3; b <= 3; b++) if (Math.abs(tops[x + a + (z + b) * SIZE] - top) > (deep ? 9 : 1)) { flat = false; break; }
    if (!flat) continue;
    const y = deep ? 5 : top;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      const wall = Math.max(Math.abs(a), Math.abs(b)) === 3; cells[at(x + a, y, z + b)] = BRICK;
      for (let c = 1; c <= 5; c++) { const i = at(x + a, y + c, z + b), up = deep ? 4 : 1 + Math.floor(chance(s, x + a, z + b, 112) * 4); if (c > 4 && !deep) { cells[i] = AIR; continue; } cells[i] = wall && c <= up && !(b === 3 && a === 0 && c < 3) ? (chance(s, a, b, c + 113) < 0.3 ? STONE : BRICK) : c === 5 ? BRICK : AIR; }
    }
    cells[at(x, y + 1, z - 2)] = CHEST; if (deep) { cells[at(x - 2, y + 1, z - 2)] = MUSHROOM; cells[at(x + 2, y + 1, z - 2)] = MUSHROOM; }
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
/** Changes a cube. The sea runs into what was opened beside it below its level. */
export function setCell(w: World, x: number, y: number, z: number, kind: number) {
  if (!inside(x, y, z)) return;
  let x0 = x, x1 = x, z0 = z, z1 = z;
  const put = (X: number, Y: number, Z: number, k: number) => { const i = at(X, Y, Z); w.cells[i] = k; w.edits.set(i, k); touch(w, X, Z); x0 = Math.min(x0, X); x1 = Math.max(x1, X); z0 = Math.min(z0, Z); z1 = Math.max(z1, Z); };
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
/** Moves a body as far as the cubes let it. Tells whether something stood in its way on the ground. */
function move(w: World, b: Body, r: number, h: number, dx: number, dy: number, dz: number): boolean {
  let stuck = false;
  if (dx) { const x = Math.max(EDGE, Math.min(SIZE - EDGE, b.x + dx)); if (!blocked(w, x, b.y, b.z, r, h)) b.x = x; else stuck = true; }
  if (dz) { const z = Math.max(EDGE, Math.min(SIZE - EDGE, b.z + dz)); if (!blocked(w, b.x, b.y, z, r, h)) b.z = z; else stuck = true; }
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
    world, mode, phase: 'ready', me: { x: s.x, y: s.y, z: s.z, vy: 0, ground: true, wet: false, yaw: 0, pitch: 0.02, fly: false, fell: s.y, safe: 0, since: 99, step: 0 },
    hp: HP, food: 10, inv: {}, quick: free ? [...FREE_BAR] : new Array(SLOTS).fill(0), slot: 0, tools: { pick: free ? 3 : 0, sword: 0, shield: 0 }, time: 0.06, day: 1, points: 0, best, goal: 0, put: 0,
    mobs: [], shots: [], next: 1, spawnIn: 4, loaded: 0, dig: null, home: s, bed: false, chests: new Map(), growing: new Map(), second: 0, king: 0,
  };
  animals(g, 'penguin', 8, [SAND]); animals(g, 'sheep', 9, [GRASS, SNOW]); animals(g, 'hen', 7, [GRASS]);
  return g;
}
const mob = (g: Game, kind: Kind, x: number, y: number, z: number): Mob => ({ id: g.next++, kind, x, y, z, vy: 0, ground: false, wet: false, h: chance(g.next, 1, 2) * 6.28, hp: MOBS[kind].hp, hurt: 9, push: [0, 0], think: 0, walk: false, t: 0, gift: 0, awake: false });
/** The highest cube that stands in a column. */
const floorOf = (w: World, x: number, z: number) => { let y = HIGH - 1; while (y > 0 && !isSolid(cell(w, x, y, z))) y--; return y; };
/** Animals live where the ground suits them: penguins on the beaches, sheep and hens on the grass. */
function animals(g: Game, kind: Kind, many: number, ground: number[]) {
  const w = g.world, salt = 90 + kind.length;
  for (let n = 0, tries = 0; n < many && tries < 4000; tries++) {
    const x = 4 + Math.floor(chance(w.seed, tries, salt) * (SIZE - 8)), z = 4 + Math.floor(chance(w.seed, tries, salt + 20) * (SIZE - 8));
    // The first two stand near where the game begins.
    if (n < 2 && tries < 900 && Math.hypot(x - w.start.x, z - w.start.z) > 15) continue;
    const y = floorOf(w, x, z); if (y > SEA && y < SEA + 14 && (kind !== 'penguin' || y === SEA + 1) && ground.includes(cell(w, x, y, z)) && !isSolid(cell(w, x, y + 1, z))) { g.mobs.push(mob(g, kind, x + 0.5, y + 1, z + 0.5)); n++; }
  }
}

// ---- The bag, the quick bar, and making things.
/** Can it be used out of the hand? The rest is only there to make things from. */
export const isHandy = (k: number) => isCube(k) || !!FOOD[k] || k === SEEDS || k === SLING;
export const has = (g: Game, k: number) => (g.mode === 'free' ? isCube(k) : (g.inv[k] ?? 0) > 0);
export const held = (g: Game) => ORDER.filter((k) => has(g, k));
function give(g: Game, k: number, n: number) {
  if (g.mode === 'free') return;
  g.inv[k] = Math.min(999, (g.inv[k] ?? 0) + n);
  if (isHandy(k) && !g.quick.includes(k)) { const at = !g.quick[g.slot] ? g.slot : g.quick.indexOf(0); if (at >= 0) g.quick[at] = k; }
}
function spend(g: Game, k: number, n = 1) {
  if (g.mode === 'free') return;
  const left = (g.inv[k] ?? 0) - n; if (left > 0) { g.inv[k] = left; return; }
  delete g.inv[k]; const at = g.quick.indexOf(k); if (at >= 0) g.quick[at] = 0;
}
/** Puts a thing into the chosen place of the quick bar. If it lies in another place, the two change places. */
export function toSlot(g: Game, k: number) { if (!isHandy(k) || !has(g, k)) return; const at = g.quick.indexOf(k); if (at >= 0) g.quick[at] = g.quick[g.slot]; g.quick[g.slot] = k; }
/** Is there a workbench or a kiln within a few steps? */
export function near(g: Game, kind: number) {
  const X = Math.floor(g.me.x), Y = Math.floor(g.me.y), Z = Math.floor(g.me.z);
  for (let y = -3; y <= 4; y++) for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) if (inside(X + x, Y + y, Z + z) && g.world.cells[at(X + x, Y + y, Z + z)] === kind) return true;
  return false;
}
/** Why it cannot be made now: nothing is missing (''), 'things', 'bench', 'kiln', or it is there already ('have'). */
export function lacks(g: Game, r: Recipe): '' | 'things' | 'bench' | 'kiln' | 'have' {
  if (r.tool && g.tools[r.tool[0]] >= r.tool[1]) return 'have';
  if (g.mode === 'free' || !r.needs.every(([k, n]) => (g.inv[k] ?? 0) >= n)) return 'things';
  return r.at && !near(g, r.at === 'bench' ? BENCH : KILN) ? r.at : '';
}
export function make(g: Game, r: Recipe, out: Happened): boolean {
  if (lacks(g, r)) return false;
  for (const [k, n] of r.needs) spend(g, k, n);
  if (r.tool) { const [t, l] = r.tool; g.tools[t] = l; if (t === 'sword') reach(g, 7, out); if (t === 'pick') reach(g, [3, 12, 14][l - 1], out); } else give(g, r.gives, r.n);
  if (r.id === 'planks') reach(g, 1, out); if (r.id === 'bar') reach(g, 9, out);
  return true;
}
/** What lies in a chest. An old one of the ruins is filled when somebody first looks into it. */
export function inChest(g: Game, i: number, out: Happened): Things {
  let c = g.chests.get(i);
  if (!c) { c = {}; const y = Math.floor(i / LAYER), worth = y < 10 ? 3 : y > SEA + 18 ? 2 : Math.floor(chance(g.world.seed, i, 120) * 2); for (const [k, n] of [...LOOT[worth], ...(worth > 1 ? [LOOT[1][0]] : [LOOT[0][0]])]) c[k] = (c[k] ?? 0) + n; g.chests.set(i, c); reach(g, 16, out); score(g, 30); }
  return c;
}
/** Moves all of one thing out of the bag into the chest, or back. */
export function toChest(g: Game, i: number, k: number) { const n = g.inv[k] ?? 0, c = g.chests.get(i); if (!c || !n) return; c[k] = Math.min(999, (c[k] ?? 0) + n); spend(g, k, n); }
export function fromChest(g: Game, i: number, k: number) { const c = g.chests.get(i), n = c?.[k] ?? 0; if (!c || !n) return; delete c[k]; give(g, k, n); }

/** A goal is done. Goals may be done out of turn: the line then goes on to the first one that is not. */
function reach(g: Game, n: number, out: Happened) { const bit = 1 << n; if (g.mode === 'free' || g.goal & bit) return; g.goal |= bit; out.goal = n; score(g, 20); }
export const nextGoal = (g: Game) => GOALS.findIndex((_, n) => !(g.goal & (1 << n)));
const score = (g: Game, n: number) => { g.points = Math.min(SCORE_MAX, g.points + n); g.best = Math.max(g.best, g.points); };

// ---- The hand: using things, putting cubes down, digging.
const bodies = (g: Game) => [{ x: g.me.x, y: g.me.y, z: g.me.z, r: ME_R, h: ME_H }, ...g.mobs.map((m) => ({ x: m.x, y: m.y, z: m.z, r: MOBS[m.kind].r, h: MOBS[m.kind].high }))];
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
  if (k === BED) {
    if (!isNight(g.time)) { out.says = 'One can only sleep at night'; if (g.mode === 'adventure') home(g, t, out); return true; }
    if (g.mobs.some((m) => MOBS[m.kind].bad && Math.hypot(m.x - g.me.x, m.y - g.me.y, m.z - g.me.z) < 8)) { out.says = 'Not now: something is near'; out.hard = true; return true; }
    home(g, t, out); if (g.mode === 'adventure') { score(g, 50); reach(g, 6, out); reach(g, 11, out); }
    g.time = 0.02; g.day++; g.hp = HP; g.me.since = 99; g.mobs = g.mobs.filter((m) => !MOBS[m.kind].bad || m.kind === 'rockling'); g.shots = []; out.slept = true; out.dawn = true; return true;
  }
  if (g.mode === 'free') return false;
  if (k === CHEST) { const i = at(t.x, t.y, t.z); inChest(g, i, out); out.open = 'chest'; out.chest = i; return true; }
  if (k === BENCH || k === KILN) { out.open = 'make'; return true; }
  return false;
}
function home(g: Game, t: Target, out: Happened) { const was = g.home; g.home = { x: t.x + 0.5, y: t.y + 1, z: t.z + 0.5 }; g.bed = true; if (was.x !== g.home.x || was.z !== g.home.z || was.y !== g.home.y) out.says ??= 'This is your home now'; }

/** The other hand. `first` is a fresh press: a button that is held only goes on putting cubes down. */
export function build(g: Game, dir: [number, number, number], out: Happened, first = true): boolean {
  if (g.phase !== 'play') return false;
  const w = g.world, no = () => { out.hard = first; return false; }, t = look(g, dir), k = hold(g);
  if (first) {
    const m = lookMob(g, dir); if (m && !MOBS[m.kind].bad) { pet(g, m, out); return true; }
    if (t && use(g, t, out)) return true;
  }
  if (k === SLING) return shoot(g, dir, out);
  if (!k || !has(g, k)) return no();
  if (FOOD[k]) { if (!first) return false; if (g.food > 9.4 && g.hp >= HP) return no(); g.food = Math.min(10, g.food + FOOD[k][0]); g.hp = Math.min(HP, g.hp + FOOD[k][1]); spend(g, k); out.ate = true; return true; }
  if (!t) return false;
  let on = isPlant(t.kind), x = on ? t.x : t.x + t.nx, y = on ? t.y : t.y + t.ny, z = on ? t.z : t.z + t.nz;
  // A rope grows downwards from the rope one looks at.
  if (k === ROPE && t.kind === ROPE) { while (cell(w, x, y, z) === ROPE) y--; on = false; if (cell(w, x, y, z) !== AIR) return no(); }
  else if (on && (t.kind < FLOWER_R || t.kind > TUFT)) return no();
  if (!inside(x, y, z) || y >= HIGH - 1 || x < 1 || z < 1 || x >= SIZE - 1 || z >= SIZE - 1 || isSolid(cell(w, x, y, z)) || isDoor(cell(w, x, y, z))) return no();
  const under = cell(w, x, y - 1, z), beside = isSolid(cell(w, x - 1, y, z)) || isSolid(cell(w, x + 1, y, z)) || isSolid(cell(w, x, y, z - 1)) || isSolid(cell(w, x, y, z + 1)), soil = under === GRASS || under === EARTH || under === SNOW, wet = cell(w, x, y, z) === WATER;
  let what = k;
  if (k === SEEDS) { if (!soil || under === SNOW || wet) { out.says = first ? 'Seeds want grass or earth' : undefined; return no(); } what = SPROUT; }
  else if (isPlant(k)) { if (wet || !(k === ROPE ? beside || isSolid(cell(w, x, y + 1, z)) || cell(w, x, y + 1, z) === ROPE : k === TORCH ? beside || isSolid(under) : k === MUSHROOM ? isSolid(under) : soil)) return no(); }
  else if (!free(g, x, y, z)) return no();
  if (k === DOOR_X) {
    if (isSolid(cell(w, x, y + 1, z)) || cell(w, x, y + 1, z) === WATER || y + 1 >= HIGH - 1 || !free(g, x, y + 1, z) || !isSolid(under)) return no();
    what = Math.abs(dir[2]) > Math.abs(dir[0]) ? DOOR_X : DOOR_Z; setCell(w, x, y + 1, z, what);
  }
  setCell(w, x, y, z, what); spend(g, k); out.put = what; out.at = [x, y, z]; g.put++;
  const i = at(x, y, z); if (what === SPROUT) g.growing.set(i, 80 + chance(i, g.put, 1) * 40); if (what === SAPLING) g.growing.set(i, 120 + chance(i, g.put, 1) * 60); if (what === CHEST) g.chests.set(i, {});
  if (what === BENCH) reach(g, 2, out); if (g.put >= 12) reach(g, 4, out); if (what === TORCH) reach(g, 5, out); if (what === KILN) reach(g, 8, out);
  return true;
}
function shoot(g: Game, dir: [number, number, number], out: Happened): boolean {
  if (g.loaded > 0) return false;
  if (!(g.inv[PEBBLES] > 0)) { out.says = 'No pebbles. Make some out of stone'; out.hard = true; return false; }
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
  if (k === LEAVES) { if (luck < 0.12) give(g, APPLE, 1); else if (luck > 0.9) give(g, SAPLING, 1); } if (k === FIR && luck > 0.9) give(g, SAPLING, 1);
}
/** Takes a cube away and into the bag. */
function take(g: Game, t: Target, out: Happened) {
  const w = g.world, k = t.kind, i = at(t.x, t.y, t.z); let y = t.y;
  if (isDoor(k)) { y = doorFoot(w, t.x, t.y, t.z); if (cell(w, t.x, y + 1, t.z) === k) setCell(w, t.x, y + 1, t.z, AIR); }
  if (k === CHEST && g.mode === 'adventure') { const c = inChest(g, i, out); for (const q of Object.keys(c)) give(g, Number(q), c[Number(q)]); }
  g.chests.delete(i); g.growing.delete(i);
  setCell(w, t.x, y, t.z, AIR); out.dug = k; out.at = [t.x, t.y, t.z];
  // What grew or stood on it comes off too.
  const above = cell(w, t.x, y + 1, t.z), j = at(t.x, y + 1, t.z);
  if (isPlant(above) && above !== ROPE && isSolid(k)) { setCell(w, t.x, y + 1, t.z, AIR); g.growing.delete(j); leaves(g, above, j); }
  leaves(g, k, i);
  if (k === CROP) reach(g, 15, out); if (k === CRYSTAL || k === SUN_ORE) score(g, k === CRYSTAL ? 5 : 15);
  if (k === TRUNK && (g.inv[TRUNK] ?? 0) >= 3) reach(g, 0, out);
  if (k === BED && g.bed && Math.floor(g.home.x) === t.x && Math.floor(g.home.z) === t.z && g.home.y === t.y + 1) { g.bed = false; g.home = { ...w.start }; }
}

function hurt(g: Game, n: number, out: Happened, shield = true) {
  if (g.mode === 'free' || g.me.safe > 0 || g.phase !== 'play') return;
  g.hp = Math.max(0, g.hp - (shield ? Math.max(1, n - g.tools.shield) : n)); g.me.safe = 1.4; g.me.since = 0; out.hurt = true;
  if (!g.hp) { g.phase = 'out'; g.dig = null; out.out = true; }
}
/** After being knocked out: the next morning at home, with everything one had. The points begin again. */
export function wake(g: Game) {
  if (g.bed && cell(g.world, Math.floor(g.home.x), g.home.y - 1, Math.floor(g.home.z)) !== BED) { g.bed = false; g.home = { ...g.world.start }; }
  Object.assign(g.me, { ...g.home, vy: 0, fly: false, fell: g.home.y, safe: 3, since: 99, yaw: 0, pitch: 0 });
  // Somebody may have built there: then on top of it.
  while (g.me.y < HIGH && blocked(g.world, g.me.x, g.me.y, g.me.z, ME_R, ME_H)) g.me.y = Math.floor(g.me.y) + 1;
  g.me.fell = g.me.y; if (g.time > 0.1) g.day++; g.time = 0.06; g.hp = HP; g.food = Math.max(6, g.food); g.points = 0; g.phase = 'play'; g.dig = null; g.shots = []; g.mobs = g.mobs.filter((m) => !MOBS[m.kind].bad);
}
/** Beating a creature: what it leaves, and the points. */
function beat(g: Game, m: Mob, rnd: () => number, out: Happened) {
  g.mobs.splice(g.mobs.indexOf(m), 1); (out.popped ??= []).push({ x: m.x, y: m.y, z: m.z, kind: m.kind }); score(g, MOBS[m.kind].points);
  if (m.kind === 'grumble') give(g, DUST, 1); if (m.kind === 'sproing') give(g, GOO, 2); if (m.kind === 'puffcap') { give(g, MUSHROOM, 1); give(g, SEEDS, 1); } if (m.kind === 'flit') give(g, DUST, 2);
  if (m.kind === 'rockling') { give(g, COAL, 2); give(g, STONE, 3); if (rnd() < 0.5) give(g, COPPER, 1); reach(g, 13, out); } if (m.kind === 'king') { give(g, SUN, 2); give(g, DUST, 6); reach(g, 18, out); }
}
function strike(g: Game, m: Mob, n: number, dir: [number, number], rnd: () => number, out: Happened) {
  const heavy = m.kind === 'king' ? 2 : m.kind === 'rockling' ? 3.5 : 7, half = MOBS.king.hp / 2, was = m.hp;
  m.hurt = 0; m.awake = true; m.push = [dir[0] * heavy, dir[1] * heavy]; if (m.kind !== 'king') m.vy = 4.5; out.hit = true; m.hp -= n;
  if (m.hp <= 0) beat(g, m, rnd, out);
  // The King calls for help when he has had half of it.
  else if (m.kind === 'king' && was > half && m.hp <= half) for (const s of [-1.6, 1.6]) if (!blocked(g.world, m.x + s, m.y, m.z, 0.35, 0.9)) g.mobs.push(mob(g, 'grumble', m.x + s, m.y, m.z));
}

function step(g: Game, input: Input, rnd: () => number, out: Happened) {
  const me = g.me, w = g.world, dt = STEP, adventure = g.mode === 'adventure';
  me.safe = Math.max(0, me.safe - dt); me.since += dt; g.loaded = Math.max(0, g.loaded - dt);
  // Time. A game begins in the morning; the sky is dark for about a minute and a half.
  const was = g.time; g.time += dt / DAY_S;
  if (was < 0.68 && g.time >= 0.68) out.night = true;
  if (was < 0.95 && g.time >= 0.95) { out.dawn = true; if (adventure) { score(g, 100); reach(g, 6, out); } }
  if (g.time >= 1) { g.time -= 1; g.day++; }
  if ((g.second += dt) >= 1) { g.second -= 1; grow(g); }
  if (adventure) {
    // One gets hungry in about ten minutes. Who has eaten gets well again after a quiet while; who has not gets weak, but no more than that.
    g.food = Math.max(0, g.food - dt / 62);
    if (g.hp < HP && g.food > 3 && me.since > 8) { g.hp++; g.food -= 0.15; me.since = 4; out.heal = true; }
    if (g.food <= 0 && g.hp > 2 && me.since > 12) { g.hp--; me.since = 0; out.hurt = true; }
  }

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
  const wet = me.wet, ground = me.ground, fast = me.vy; move(w, me, ME_R, ME_H, dx, me.vy * dt, dz);
  if (me.wet && !wet && fast < -5) out.splash = true;
  if (me.wet || me.fly || rope) me.fell = me.y;
  else if (me.ground) {
    const fall = me.fell - me.y; me.fell = me.y;
    // Jelly throws one back up, and nobody is hurt on it.
    if (cell(w, Math.floor(me.x), Math.floor(me.y - 0.5), Math.floor(me.z)) === JELLY && fall > 0.5) { me.vy = Math.min(18, Math.sqrt(48 * fall) * 0.92 + (input.jump ? 5 : 0)); me.ground = false; out.bounce = true; }
    else { if (!ground && fall > 1.2) out.land = true; if (fall > 4.6) hurt(g, Math.min(8, Math.floor(fall - 2.8)), out, false); }
  } else me.fell = Math.max(me.fell, me.y);
  if (me.fly && me.ground && input.down) me.fly = false;
  if (walking && me.ground) me.step += Math.hypot(dx, dz);
  if (g.phase !== 'play') return;
  if (me.y > SEA + 21 && me.ground) reach(g, 17, out);
  // Cactuses prick.
  if (adventure && me.safe <= 0) for (const [a, b] of [[0.42, 0], [-0.42, 0], [0, 0.42], [0, -0.42]]) if (cell(w, Math.floor(me.x + a), Math.floor(me.y + 0.5), Math.floor(me.z + b)) === CACTUS) { hurt(g, 1, out, false); break; }

  // Digging, or hitting whoever stands there.
  if (g.dig) g.dig.hit = Math.max(0, g.dig.hit - dt);
  if (input.dig) {
    const m = lookMob(g, input.dir);
    if (m) {
      if (m.hurt > 0.35) {
        g.dig = null; out.tap = true;
        if (MOBS[m.kind].bad) strike(g, m, [1, 2, 3, 5][g.tools.sword], [input.dir[0], input.dir[2]], rnd, out);
        else { m.hurt = 0; m.vy = 4; m.think = 2; m.walk = true; m.h = Math.atan2(input.dir[0], input.dir[2]); pet(g, m, out); }
      }
    } else {
      const t = look(g, input.dir), i = t ? at(t.x, t.y, t.z) : -1;
      if (!t) g.dig = null;
      else {
        if (g.dig?.i !== i) g.dig = { i, p: 0, hit: 0 };
        const edge = t.kind === BASE, time = edge ? 0 : g.mode === 'free' ? 0.16 : isPlant(t.kind) ? 0.12 : DIG[t.kind]?.[g.tools.pick] ?? 0, d = g.dig!;
        if (d.hit <= 0) { d.hit = 0.22; if (time) { out.tick = t.kind; out.at = [t.x, t.y, t.z]; } else { out.hard = true; if (!edge) out.says = `That needs ${needsPick(t.kind)}`; } out.tap = true; }
        if (time) { d.p += dt / time; if (d.p >= 1) { take(g, t, out); g.dig = null; } }
      }
    }
  } else g.dig = null;
  creatures(g, rnd, out); fly(g, rnd, out);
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
      for (const [j, kind] of put) { const Y = Math.floor(j / LAYER), Q = j - Y * LAYER; if (w.cells[j] === AIR || j === i) { w.cells[j] = kind; w.edits.set(j, kind); touch(w, Q % SIZE, Math.floor(Q / SIZE)); } }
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
  const w = g.world, me = g.me, bad = g.mobs.filter((m) => MOBS[m.kind].bad).length, below = skyAt(w, { ...me, y: me.y + 1 }) < 3;
  if (below) {
    if (bad >= 4) return;
    const a = rnd() * Math.PI * 2, d = 7 + rnd() * 9, x = Math.floor(me.x + Math.sin(a) * d), z = Math.floor(me.z + Math.cos(a) * d); if (x < 2 || z < 2 || x > SIZE - 3 || z > SIZE - 3) return;
    for (let y = Math.min(HIGH - 3, Math.floor(me.y) + 4); y > Math.max(1, me.y - 6); y--) { const i = at(x, y, z), on = w.cells[i - LAYER]; if (w.cells[i] === AIR && w.cells[i + LAYER] === AIR && (on === STONE || on === EARTH || on === COAL_ORE || on === COPPER_ORE) && !w.sky[i] && w.lamp[i] < 4) { const p = rnd(); g.mobs.push(mob(g, p < 0.45 ? 'rockling' : p < 0.7 ? 'flit' : 'grumble', x + 0.5, y, z + 0.5)); return; } }
    return;
  }
  if (!isNight(g.time) || bad >= Math.min(7, 1 + g.day)) return;
  const a = rnd() * Math.PI * 2, d = 13 + rnd() * 9, x = Math.floor(me.x + Math.sin(a) * d), z = Math.floor(me.z + Math.cos(a) * d), king = g.day % 5 === 0 && g.king !== g.day && g.time > 0.7;
  if (x < 3 || z < 3 || x > SIZE - 4 || z > SIZE - 4) return;
  const y = floorOf(w, x, z), i = at(x, y + 1, z), on = w.cells[i - LAYER]; if (y <= SEA || on === LEAVES || on === FIR || on === CACTUS || w.lamp[i] >= 4 || Math.abs(y - me.y) > 14) return;
  if (king) { if (blocked(w, x + 0.5, y + 1, z + 0.5, 0.75, 1.9)) return; g.king = g.day; out.king = true; g.mobs.push(mob(g, 'king', x + 0.5, y + 1, z + 0.5)); return; }
  const p = rnd(), kind: Kind = g.day < 2 || p < 0.45 ? 'grumble' : g.day < 3 || p < 0.68 ? 'sproing' : p < 0.85 ? 'puffcap' : 'flit';
  g.mobs.push(mob(g, kind, x + 0.5, y + 1, z + 0.5));
}
function creatures(g: Game, rnd: () => number, out: Happened) {
  const w = g.world, me = g.me, dt = STEP, bright = daylight(g.time) > 0.5, play = g.phase === 'play';
  if (g.mode === 'adventure' && (g.spawnIn -= dt) <= 0) { g.spawnIn = isNight(g.time) ? 4 : 5; spawn(g, rnd, out); }
  for (let n = g.mobs.length - 1; n >= 0; n--) {
    const m = g.mobs[n], is = MOBS[m.kind], bad = is.bad; m.t += dt; m.hurt += dt; m.think -= dt; if (m.gift > 0) m.gift -= dt;
    const ex = me.x - m.x, ez = me.z - m.z, ey = me.y - m.y, far = Math.hypot(ex, ez), to = Math.atan2(ex, ez);
    // Monsters burst in the light of day.
    if (bad && (far > 44 || (bright && skyAt(w, m) >= 8) || m.y < -2)) { g.mobs.splice(n, 1); if (far < 30) (out.popped ??= []).push({ x: m.x, y: m.y, z: m.z, kind: m.kind }); continue; }
    const after = bad && far < (m.kind === 'king' ? 40 : 18) && Math.abs(ey) < 14 && g.phase === 'play', mind = m.think <= 0; let v = is.v;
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
    else if (mind) { m.walk = rnd() < 0.5; m.h += (rnd() - 0.5) * 3; m.think = 1.2 + rnd() * 2.8; }
    // A Sproing only moves in leaps.
    if (m.kind === 'sproing') { if (m.ground) { v = 0; if (m.walk && after && m.gift <= 0) { m.vy = 9.5 + rnd() * 2.2; m.gift = 1.1 + rnd() * 0.6; m.ground = false; v = is.v; } } }
    if (!bad && m.hurt < 2.2) v = 3; if (!m.walk || m.hurt <= (bad ? 0.4 : 0.2)) v = 0;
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
      hurt(g, is.hurt, out); m.push = [-ex / (far || 1) * 5, -ez / (far || 1) * 5]; if (m.kind === 'flit') { m.awake = true; m.think = 0; }
      if (!me.fly) { me.vy = 5; me.ground = false; me.fell = me.y; }
    }
  }
}
/** Pebbles and spores on their way. */
function fly(g: Game, rnd: () => number, out: Happened) {
  const w = g.world, dt = STEP, me = g.me;
  for (let n = g.shots.length - 1; n >= 0; n--) {
    const s = g.shots[n]; s.t += dt; if (s.mine) s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; let gone = s.t > 4 || isSolid(cell(w, Math.floor(s.x), Math.floor(s.y), Math.floor(s.z)));
    if (!gone && s.mine) { const m = g.mobs.find((q) => { const is = MOBS[q.kind]; return is.bad && Math.hypot(q.x - s.x, q.z - s.z) < is.r + 0.25 && s.y > q.y - 0.2 && s.y < q.y + is.high + 0.25; }); if (m) { gone = true; const l = Math.hypot(s.vx, s.vz) || 1; strike(g, m, 2, [s.vx / l, s.vz / l], rnd, out); } }
    else if (!gone && Math.hypot(me.x - s.x, me.z - s.z) < 0.5 && s.y > me.y && s.y < me.y + ME_H) { gone = true; hurt(g, MOBS.puffcap.hurt, out); }
    if (gone) g.shots.splice(n, 1);
  }
}

/** Moves the game on by `time` seconds and hands back what is left of it (less than one step). */
export function run(g: Game, time: number, input: Input, rnd: () => number, out: Happened): number { while (time >= STEP && g.phase === 'play') { step(g, input, rnd, out); time -= STEP; } return g.phase === 'play' ? time : 0; }

// ---- What is kept on the device.
/** `v` is the way the island was made (see the top). */
export interface KeptWorld { v: 1; seed: number; edits: string; me: number[]; hp: number; food: number; inv: Things; quick: number[]; slot: number; tools: number[]; time: number; day: number; points: number; goal: number; put: number; home: number[]; chests: [number, Things][]; growing: [number, number][]; king: number }
export function keep(g: Game): KeptWorld {
  const a = new Uint32Array(g.world.edits.size); let n = 0; for (const [i, k] of g.world.edits) a[n++] = i * 256 + k;
  const b = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  const m = g.me, r = (v: number) => Math.round(v * 1000) / 1000;
  return {
    v: 1, seed: g.world.seed, edits: btoa(s), me: [m.x, m.y, m.z, m.yaw, m.pitch, m.fly ? 1 : 0].map(r), hp: g.hp, food: r(g.food), inv: { ...g.inv }, quick: [...g.quick], slot: g.slot, tools: [g.tools.pick, g.tools.sword, g.tools.shield], time: g.time, day: g.day, points: g.points, goal: g.goal, put: g.put,
    home: g.bed ? [g.home.x, g.home.y, g.home.z] : [], chests: [...g.chests].map(([i, c]) => [i, { ...c }]), growing: [...g.growing], king: g.king,
  };
}
export function editsOf(k: KeptWorld): Map<number, number> {
  const out = new Map<number, number>();
  try { const s = atob(k.edits), b = new Uint8Array(s.length & ~3); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); for (const v of new Uint32Array(b.buffer)) { const i = Math.floor(v / 256), q = v % 256; if (i < CELLS && q <= JELLY) out.set(i, q); } } catch { /* a damaged copy: the island as it was made */ }
  return out;
}
const num = (v: unknown, a: number, b: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : or);
const whole = (v: unknown, a: number, b: number, or: number) => Math.floor(num(v, a, b, or));
const things = (v: unknown) => { const out: Things = {}; if (v && typeof v === 'object') for (const k of ORDER) { const n = whole((v as Things)[k], 0, 999, 0); if (n) out[k] = n; } return out; };
const list = (v: unknown) => (Array.isArray(v) ? v : []) as unknown[];
export const isKept = (k: unknown): k is KeptWorld => !!k && typeof k === 'object' && (k as KeptWorld).v === 1 && Number.isInteger((k as KeptWorld).seed) && typeof (k as KeptWorld).edits === 'string' && Array.isArray((k as KeptWorld).me);
/** The game as it was left, in its world. */
export function resume(world: World, mode: Mode, k: KeptWorld, best = 0): Game {
  const g = newGame(world, mode, best), m = g.me, tool = list(k.tools), h = list(k.home), quick = list(k.quick);
  m.x = num(k.me[0], EDGE, SIZE - EDGE, m.x); m.y = num(k.me[1], 1, HIGH + 15, m.y); m.z = num(k.me[2], EDGE, SIZE - EDGE, m.z); m.yaw = num(k.me[3], -1e4, 1e4, 0); m.pitch = num(k.me[4], -1.5, 1.5, 0); m.fly = mode === 'free' && !!k.me[5]; m.ground = false; m.safe = 2;
  while (m.y < HIGH && blocked(world, m.x, m.y, m.z, ME_R, ME_H)) m.y = Math.floor(m.y) + 1; m.fell = m.y;
  if (mode === 'adventure') {
    g.inv = things(k.inv); g.tools = { pick: whole(tool[0], 0, 3, 0), sword: whole(tool[1], 0, 3, 0), shield: whole(tool[2], 0, 2, 0) };
    g.hp = whole(k.hp, 1, HP, HP); g.food = num(k.food, 0, 10, 10); g.points = whole(k.points, 0, SCORE_MAX, 0); g.goal = whole(k.goal, 0, 2 ** GOALS.length - 1, 0); g.king = whole(k.king, 0, 1e6, 0);
    for (const c of list(k.chests)) if (Array.isArray(c) && world.cells[c[0] as number] === CHEST) g.chests.set(c[0] as number, things(c[1]));
  }
  for (const c of list(k.growing)) if (Array.isArray(c) && (world.cells[c[0] as number] === SPROUT || world.cells[c[0] as number] === SAPLING)) g.growing.set(c[0] as number, num(c[1], 1, 999, 60));
  if (h.length === 3) { g.home = { x: num(h[0], 1, SIZE, m.x), y: num(h[1], 1, HIGH, m.y), z: num(h[2], 1, SIZE, m.z) }; g.bed = true; }
  g.time = num(k.time, 0, 0.9999, 0.06); g.day = whole(k.day, 1, 1e6, 1); g.put = whole(k.put, 0, 1e9, 0); g.slot = whole(k.slot, 0, SLOTS - 1, 0);
  g.quick = Array.from({ length: SLOTS }, (_, n) => { const q = whole(quick[n], 0, 99, 0); return q && isHandy(q) && has(g, q) ? q : 0; });
  return g;
}
