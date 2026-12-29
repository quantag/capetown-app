// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Builder: what there is in the world, and the numbers its islands grow from. Used by the rules (builder.ts) and by the making of the islands (builderIsles.ts). */
export const SIZE = 144, HIGH = 56, SEA = 18, CHUNK = 16, ACROSS = SIZE / CHUNK, STEP = 1 / 60;
export const LAYER = SIZE * SIZE, CELLS = LAYER * HIGH;

export const AIR = 0, GRASS = 1, EARTH = 2, STONE = 3, SAND = 4, WATER = 5, TRUNK = 6, LEAVES = 7, PLANKS = 8, BRICK = 9, GLASS = 10, LAMP = 11, CRYSTAL = 12,
  PLASTER = 13, RED = 14, YELLOW = 15, BLUE = 16, FLOWER_R = 17, FLOWER_Y = 18, FLOWER_B = 19, TUFT = 20, BASE = 21, SNOW = 22, REDSAND = 23, CACTUS = 24, FIR = 25, COAL_ORE = 26, COPPER_ORE = 27, SUN_ORE = 28,
  BENCH = 29, CHEST = 30, DOOR_X = 31, DOOR_Z = 32, OPEN_X = 33, OPEN_Z = 34, BED = 35, ROPE = 36, TORCH = 37, KILN = 38, SAPLING = 39, SPROUT = 40, CROP = 41, WOOL = 42, MUSHROOM = 43, JELLY = 44,
  // From the other islands. The last three stand like plants.
  BASALT = 45, EMBER = 46, ICE = 47, MOSSY = 48, CORAL = 49, PALM = 50, MARBLE = 51, LILAC = 52, CAP = 53, GOLD = 54, LANTERN = 55, ANCHOR = 56, BANNER = 57, VASE = 58, LAST = 58,
  // Things that are carried but are no cubes.
  APPLE = 64, DUST = 65, COAL = 66, COPPER = 67, BAR = 68, SUN = 69, CARROT = 70, SEEDS = 71, EGG = 72, STEW = 73, OMELETTE = 74, PEBBLES = 75, SLING = 76, GOO = 77, FEATHER = 78, MEAT = 79, ROAST = 80, FISH = 81, GRILL = 82, BOAT = 83, COCONUT = 84, BREAD = 85,
  // Tools, from the weakest to the best: four picks, three swords, two shields.
  PICK = 90, SWORD = 94, SHIELD = 97;
export type Tool = 'pick' | 'sword' | 'shield';
export const NAMES: Record<number, string> = {
  [GRASS]: 'Grass', [EARTH]: 'Earth', [STONE]: 'Stone', [SAND]: 'Sand', [TRUNK]: 'Trunk', [LEAVES]: 'Leaves', [PLANKS]: 'Planks', [BRICK]: 'Brick', [GLASS]: 'Glass', [LAMP]: 'Lamp', [CRYSTAL]: 'Crystal',
  [PLASTER]: 'Plaster', [RED]: 'Red', [YELLOW]: 'Yellow', [BLUE]: 'Blue', [FLOWER_R]: 'Protea', [FLOWER_Y]: 'Daisy', [FLOWER_B]: 'Bluebell', [SNOW]: 'Snow', [REDSAND]: 'Red sand', [CACTUS]: 'Cactus', [FIR]: 'Fir leaves',
  [BENCH]: 'Workbench', [CHEST]: 'Chest', [DOOR_X]: 'Door', [BED]: 'Bed', [ROPE]: 'Rope', [TORCH]: 'Torch', [KILN]: 'Kiln', [SAPLING]: 'Sapling', [WOOL]: 'Wool', [MUSHROOM]: 'Glow mushroom', [JELLY]: 'Jelly',
  [BASALT]: 'Black rock', [EMBER]: 'Ember', [ICE]: 'Ice', [MOSSY]: 'Mossy stone', [CORAL]: 'Coral', [PALM]: 'Palm leaves', [MARBLE]: 'Marble', [LILAC]: 'Lilac grass', [CAP]: 'Mushroom cap', [GOLD]: 'Gold', [LANTERN]: 'Ice lantern', [ANCHOR]: 'Anchor', [BANNER]: 'Banner', [VASE]: 'Vase',
  [APPLE]: 'Apple', [DUST]: 'Glow dust', [COAL]: 'Coal', [COPPER]: 'Copper', [BAR]: 'Copper bar', [SUN]: 'Sunstone', [CARROT]: 'Carrot', [SEEDS]: 'Carrot seeds', [EGG]: 'Egg', [STEW]: 'Stew', [OMELETTE]: 'Omelette', [PEBBLES]: 'Pebbles', [SLING]: 'Sling', [GOO]: 'Goo', [FEATHER]: 'Feather', [MEAT]: 'Raw meat', [ROAST]: 'Roast', [FISH]: 'Fish', [GRILL]: 'Fried fish', [BOAT]: 'Boat', [COCONUT]: 'Coconut', [BREAD]: 'Bread',
  [PICK]: 'Wooden pick', [PICK + 1]: 'Stone pick', [PICK + 2]: 'Copper pick', [PICK + 3]: 'Crystal pick', [SWORD]: 'Stone sword', [SWORD + 1]: 'Copper sword', [SWORD + 2]: 'Crystal sword', [SHIELD]: 'Copper shield', [SHIELD + 1]: 'Sun shield',
};
/** Everything that can be carried. In Free building the cubes stand in this order. */
export const ORDER = [PLANKS, TRUNK, STONE, EARTH, GRASS, SAND, REDSAND, SNOW, TORCH, LAMP, GLASS, BRICK, PLASTER, RED, YELLOW, BLUE, WOOL, JELLY, DOOR_X, CHEST, BED, BENCH, KILN, ROPE, LEAVES, FIR, CACTUS, CRYSTAL, MUSHROOM, FLOWER_R, FLOWER_Y, FLOWER_B, SAPLING, BASALT, EMBER, ICE, MOSSY, CORAL, PALM, MARBLE, LILAC, CAP, GOLD, LANTERN, ANCHOR, BANNER, VASE, BOAT, SLING, PEBBLES, SEEDS, CARROT, APPLE, COCONUT, BREAD, STEW, ROAST, GRILL, OMELETTE, MEAT, FISH, EGG, FEATHER, COAL, COPPER, BAR, SUN, DUST, GOO];
/** How much each food fills (of sixteen), and how many half hearts it heals. */
export const FOOD: Record<number, [number, number]> = { [APPLE]: [5, 2], [CARROT]: [3, 0], [COCONUT]: [5, 1], [BREAD]: [9, 3], [STEW]: [13, 6], [OMELETTE]: [8, 3], [MEAT]: [3, 0], [ROAST]: [11, 5], [FISH]: [3, 0], [GRILL]: [9, 4] };
/** What kind of tool it is, and how good: 1 is the weakest. */
export const toolOf = (k: number): [Tool, number] | null => (k >= PICK && k < SWORD ? ['pick', k - PICK + 1] : k >= SWORD && k < SHIELD ? ['sword', k - SWORD + 1] : k === SHIELD || k === SHIELD + 1 ? ['shield', k - SHIELD + 1] : null);
/** How often a tool can be used before it breaks: cubes for a pick, blows for a sword, blows it takes for a shield. */
export const LASTS: Record<Tool, number[]> = { pick: [45, 110, 240, 700], sword: [60, 140, 400], shield: [50, 130] };
export const lasts = (k: number) => { const t = toolOf(k); return t ? LASTS[t[0]][t[1] - 1] : 0; };
/** Pictures that stand across each other and are walked through. */
export const isPlant = (k: number) => (k >= FLOWER_R && k <= TUFT) || k === ROPE || k === TORCH || (k >= SAPLING && k <= CROP) || k === MUSHROOM || (k >= ANCHOR && k <= VASE);
export const isDoor = (k: number) => k >= DOOR_X && k <= OPEN_Z;
/** Can one stand on it and not walk through it? */
export const isSolid = (k: number) => k !== AIR && k !== WATER && k !== OPEN_X && k !== OPEN_Z && !isPlant(k);
/** Does it hide what is behind it? */
export const isFull = (k: number) => isSolid(k) && k !== GLASS && k !== DOOR_X && k !== DOOR_Z && k !== BED;
/** Can it be put into the world? */
export const isCube = (k: number) => k > 0 && k < 64;
/** What shines, and how far. */
export const glow = (k: number) => (k === LAMP || k === LANTERN ? 15 : k === EMBER ? 11 : k === TORCH ? 13 : k === KILN ? 9 : k === MUSHROOM ? 7 : 0);

// ---- Numbers that look random and are the same for the same seed.
export const mix = (a: number) => { a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); return (a ^ (a >>> 16)) >>> 0; };
export const chance = (s: number, x: number, y: number, z = 0) => mix(s ^ mix(Math.imul(x, 374761393) ^ mix(Math.imul(y, 668265263) ^ Math.imul(z, 1274126177)))) / 2 ** 32;
export const soft = (t: number) => t * t * (3 - 2 * t);
export const ramp = (a: number, b: number, v: number) => soft(Math.max(0, Math.min(1, (v - a) / (b - a))));
export const mid = (a: number, b: number, t: number) => a + (b - a) * t;
export function wave2(s: number, x: number, z: number) { const X = Math.floor(x), Z = Math.floor(z), u = soft(x - X), v = soft(z - Z); return mid(mid(chance(s, X, Z), chance(s, X + 1, Z), u), mid(chance(s, X, Z + 1), chance(s, X + 1, Z + 1), u), v); }
export function wave3(s: number, x: number, y: number, z: number) { const Y = Math.floor(y), v = soft(y - Y); return mid(wave2(s + Y * 7919, x, z), wave2(s + (Y + 1) * 7919, x, z), v); }
export const hills = (s: number, x: number, z: number) => (wave2(s, x, z) * 4 + wave2(s + 1, x * 2, z * 2) * 2 + wave2(s + 2, x * 4, z * 4)) / 7;
/** Where a cube lies in the list of all of them. */
export const at = (x: number, y: number, z: number) => x + z * SIZE + y * LAYER;
export const inside = (x: number, y: number, z: number) => x >= 0 && z >= 0 && y >= 0 && x < SIZE && z < SIZE && y < HIGH;
