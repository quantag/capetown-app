// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Home Guard: CapeTown's own trap game for one player. It is the night before Christmas, burglars are on their way,
 * and a boy has the house to himself. Before they come he searches the rooms for useful things (three fit in his
 * bag), puts one or two of them together to a trap at one of eleven places, and secures the house: bars the front
 * door with a chair, locks the kitchen window, calls the police. Tracks in the snow show which way each burglar will
 * come, and a bubble what he is after. Then they climb in, walk to what they want and carry it out. Every trap costs
 * a burglar some of his nerve; one with none left runs away. A burglar who touches the boy, or gets away with a sack,
 * costs a heart. Each night brings more of them.
 *
 * Everything runs and stays on this device. All chance is in `setUp` (the same number of draws every night), so the
 * same seed gives everybody the same nights.
 */

/* ---------- the house: the units are the points of the picture, 1672 x 941 ---------- */
export const W = 1672, H = 941;
type Box = [number, number, number, number];
export type Room = 'bedroom' | 'hall' | 'kitchen' | 'living' | 'study';
const FLOOR: [Room, Box][] = [
  ['bedroom', [166, 226, 636, 396]], ['hall', [674, 226, 1002, 408]], ['hall', [726, 400, 974, 746]],
  ['kitchen', [1040, 222, 1528, 396]], ['living', [142, 546, 686, 744]], ['study', [1022, 550, 1526, 744]],
];
/** The gaps in the walls between the rooms and the hall, and the way out of the front door. */
const GAPS: Box[] = [[634, 304, 678, 342], [998, 304, 1044, 342], [682, 558, 730, 606], [970, 558, 1026, 606], [798, 740, 900, 790]];
/** What stands on the floor. */
const THINGS: Box[] = [
  [200, 0, 272, 268], [316, 0, 460, 372], [674, 0, 742, 240], [932, 0, 1003, 240],
  [1040, 0, 1112, 268], [1110, 0, 1184, 276], [1182, 0, 1244, 268], [1376, 0, 1438, 266], [1436, 0, 1516, 274], [1253, 284, 1400, 404], [1303, 264, 1350, 290],
  [120, 430, 206, 560], [226, 430, 348, 632], [346, 430, 520, 600], [542, 430, 662, 634], [392, 650, 488, 718], [120, 690, 184, 760],
  [722, 660, 776, 760], [924, 660, 982, 760],
  [1066, 430, 1234, 614], [1250, 430, 1444, 664], [1308, 636, 1382, 708], [1463, 430, 1520, 638], [1464, 684, 1540, 760],
];
/** Where the plaid chair stands before it is pushed away. */
const CHAIR: Box = [188, 652, 282, 752];
const inside = (b: Box, x: number, y: number) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
export const roomAt = (x: number, y: number): Room | undefined => FLOOR.find(([, b]) => inside(b, x, y))?.[0] ?? (GAPS.slice(0, 4).some((b) => inside(b, x, y)) ? 'hall' : undefined);
const open = (x: number, y: number, chair: boolean) =>
  (FLOOR.some(([, b]) => inside(b, x, y)) || GAPS.some((b) => inside(b, x, y))) && !THINGS.some((b) => inside(b, x, y)) && !(chair && inside(CHAIR, x, y));

const CELL = 12, COLS = Math.ceil(W / CELL), ROWS = Math.ceil(H / CELL);
const grids = new Map<boolean, Uint8Array>();
function grid(chair: boolean): Uint8Array {
  let g = grids.get(chair);
  if (!g) { g = new Uint8Array(COLS * ROWS); for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) g[y * COLS + x] = open((x + 0.5) * CELL, (y + 0.5) * CELL, chair) ? 1 : 0; grids.set(chair, g); }
  return g;
}
export interface P { x: number; y: number }
function nearest(g: Uint8Array, p: P): number {
  const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
  let best = -1, bd = Infinity;
  for (let r = 0; r < 40 && (best < 0 || r * CELL < Math.sqrt(bd) + CELL); r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || x < 0 || y < 0 || x >= COLS || y >= ROWS || !g[y * COLS + x]) continue;
    const d = ((x + 0.5) * CELL - p.x) ** 2 + ((y + 0.5) * CELL - p.y) ** 2;
    if (d < bd) { bd = d; best = y * COLS + x; }
  }
  return best;
}
const clear = (a: P, b: P, chair: boolean) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5); for (let i = 1; i < n; i++) if (!open(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, chair)) return false; return true; };
/** The way from `a` to `b` round the furniture, without `a` itself. Ends as near to `b` as one can stand. */
export function way(a: P, b: P, chair: boolean): P[] {
  const g = grid(chair), from = nearest(g, a), to = nearest(g, b);
  if (from < 0 || to < 0) return [];
  const end = open(b.x, b.y, chair) ? b : { x: (to % COLS + 0.5) * CELL, y: (Math.floor(to / COLS) + 0.5) * CELL };
  if (clear(a, end, chair) && open(a.x, a.y, chair)) return [end];
  // A search from the goal over the cells, straight steps 10 and slanted 14, with buckets for the distances.
  const dist = new Int32Array(COLS * ROWS).fill(-1), next = new Int32Array(COLS * ROWS).fill(-1), queue: number[][] = [[to]];
  dist[to] = 0;
  for (let d = 0; d < queue.length; d++) for (const c of queue[d] ?? []) {
    if (dist[c] !== d) continue;
    if (c === from) { d = queue.length; break; }
    const cx = c % COLS;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const n = c + dy * COLS + dx;
      if (cx + dx < 0 || cx + dx >= COLS || n < 0 || n >= g.length || !g[n]) continue;
      if (dx && dy && (!g[c + dx] || !g[c + dy * COLS])) continue;
      const nd = d + (dx && dy ? 14 : 10);
      if (dist[n] >= 0 && dist[n] <= nd) continue;
      dist[n] = nd; next[n] = c; (queue[nd] ??= []).push(n);
    }
  }
  if (dist[from] < 0) return [];
  const cells: P[] = [];
  for (let c = from; c !== to && c >= 0; c = next[c]) cells.push({ x: (c % COLS + 0.5) * CELL, y: (Math.floor(c / COLS) + 0.5) * CELL });
  cells.push(end);
  // Corners only: from each point on to the farthest one in plain sight.
  const out: P[] = []; let at = a;
  for (let i = 0; i < cells.length;) { let j = i; for (let k = i + 1; k < cells.length; k++) if (clear(at, cells[k], chair)) j = k; at = cells[j]; out.push(at); i = j + 1; }
  return out;
}

/* ---------- things and traps ---------- */
export type Item = 'rope' | 'bucket' | 'marbles' | 'glue' | 'pillow' | 'skate' | 'soap' | 'pan' | 'train' | 'fan' | 'lights' | 'radio';
export const ITEMS: { id: Item; name: string }[] = [
  { id: 'rope', name: 'Rope' }, { id: 'bucket', name: 'Bucket' }, { id: 'marbles', name: 'Marbles' }, { id: 'glue', name: 'Glue' }, { id: 'pillow', name: 'Pillow' }, { id: 'skate', name: 'Skateboard' },
  { id: 'soap', name: 'Soap' }, { id: 'pan', name: 'Pan' }, { id: 'train', name: 'Toy train' }, { id: 'fan', name: 'Fan' }, { id: 'lights', name: 'Lights' }, { id: 'radio', name: 'Radio' },
];
export const itemName = (i: Item) => ITEMS.find((x) => x.id === i)!.name;
/** What a trap does to a burglar. */
export type Effect = 'slip' | 'stuck' | 'bonk' | 'fright' | 'feathers' | 'tangle' | 'soak';
export interface Recipe { id: string; a: Item; b: Item; name: string; power: 2 | 3; effect: Effect; /** Works only in a doorway: something must hang. */ door?: boolean; hint: string }
const r = (a: Item, b: Item, name: string, power: 2 | 3, effect: Effect, hint: string, door = false): Recipe => ({ id: `${a}+${b}`, a, b, name, power, effect, door, hint });
/** The notebook: every pair that makes more than its parts. */
export const RECIPES: Recipe[] = [
  r('rope', 'bucket', 'Surprise shower', 3, 'soak', 'Hang it over a door, full to the brim', true),
  r('rope', 'pan', 'Swinging pan', 3, 'bonk', 'It comes down like a pendulum in a doorway', true),
  r('rope', 'pillow', 'Pillow punch', 2, 'feathers', 'A soft hit, but from above, in a doorway', true),
  r('rope', 'marbles', 'Marble rain', 3, 'slip', 'First on the head, then under the feet, in a doorway', true),
  r('rope', 'radio', 'Voice from nowhere', 2, 'fright', 'Somebody talks above the door, but nobody is there', true),
  r('rope', 'lights', 'Tangle of lights', 2, 'tangle', 'Pretty, bright, and very hard to get out of'),
  r('rope', 'skate', 'Runaway board', 2, 'slip', 'It leaves with him when he touches the string'),
  r('glue', 'pillow', 'Big chicken', 3, 'feathers', 'Sticky first, fluffy after'),
  r('glue', 'skate', 'One-way ride', 3, 'slip', 'He gets on, and cannot get off'),
  r('glue', 'bucket', 'Bucket boot', 2, 'stuck', 'A shoe he did not ask for'),
  r('glue', 'pan', 'Clanking foot', 2, 'stuck', 'Every step sounds like the kitchen'),
  r('glue', 'radio', 'Song that stays', 2, 'fright', 'He takes the music with him, whether he wants or not'),
  r('fan', 'pillow', 'Feather storm', 2, 'feathers', 'Snow inside the house, but warm'),
  r('fan', 'soap', 'Bubble storm', 2, 'slip', 'Pretty to look at, slippery to walk on'),
  r('fan', 'bucket', 'Winter rain', 2, 'soak', 'Water that comes from the side'),
  r('fan', 'radio', 'Howling ghost', 2, 'fright', 'Wind with a voice'),
  r('soap', 'bucket', 'Skating rink', 3, 'slip', 'Wet, foamy, and nothing to hold on to'),
  r('soap', 'skate', 'Express board', 3, 'slip', 'No brakes at all'),
  r('train', 'radio', 'Night express', 2, 'fright', 'It whistles in the dark and comes closer'),
  r('train', 'marbles', 'Marble freight', 2, 'slip', 'A small cargo, delivered under his feet'),
  r('train', 'pan', 'Pan express', 2, 'bonk', 'On rails, at knee height'),
  r('train', 'lights', 'Parade', 2, 'tangle', 'It drives round and round him and shines'),
  r('lights', 'radio', 'Disco fright', 2, 'fright', 'Suddenly there is a party'),
  r('marbles', 'skate', 'Rolling circus', 3, 'slip', 'Wheels on wheels'),
];
export const recipeOf = (a: Item, b: Item) => RECIPES.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
const ALONE: Record<Item, Effect> = { rope: 'slip', bucket: 'stuck', marbles: 'slip', glue: 'stuck', pillow: 'feathers', skate: 'slip', soap: 'slip', pan: 'bonk', train: 'slip', fan: 'fright', lights: 'tangle', radio: 'fright' };

export interface Trap { spot: number; items: Item[]; name: string; power: number; effect: Effect; recipe?: string }
/** What these one or two things make at a place. */
export function trapOf(spot: number, items: Item[]): Trap {
  const rec = items.length === 2 ? recipeOf(items[0], items[1]) : undefined;
  if (rec && (!rec.door || SPOTS[spot].door)) return { spot, items: [...items], name: rec.name, power: rec.power, effect: rec.effect, recipe: rec.id };
  return { spot, items: [...items], name: items.map(itemName).join(' and '), power: 1, effect: ALONE[items[0]] };
}

/** The places for a trap. Every way through the house leads over some of them. */
export const SPOTS: { x: number; y: number; name: string; door: boolean }[] = [
  { x: 848, y: 722, name: 'the front door', door: true }, { x: 850, y: 508, name: 'the hall', door: false },
  { x: 657, y: 324, name: 'the bedroom door', door: true }, { x: 1020, y: 324, name: 'the kitchen door', door: true },
  { x: 706, y: 584, name: 'the living room door', door: true }, { x: 998, y: 584, name: 'the study door', door: true },
  { x: 1285, y: 240, name: 'the kitchen window', door: false }, { x: 206, y: 300, name: 'the bedroom window', door: false },
  { x: 640, y: 664, name: 'the presents', door: false }, { x: 1424, y: 296, name: 'the fridge', door: false }, { x: 1168, y: 680, name: 'the study rug', door: false },
];
/** Where things can be hidden: `x, y` is where one stands to look, `ix, iy` the thing itself. */
export const BOXES: { x: number; y: number; ix: number; iy: number; name: string }[] = [
  { x: 238, y: 278, ix: 238, iy: 240, name: 'the nightstand' }, { x: 472, y: 356, ix: 388, iy: 290, name: 'the bed' }, { x: 540, y: 234, ix: 540, iy: 165, name: 'the toy shelf' }, { x: 314, y: 386, ix: 245, iy: 362, name: 'the toy corner' },
  { x: 712, y: 250, ix: 709, iy: 196, name: 'the left plant' }, { x: 962, y: 250, ix: 963, iy: 196, name: 'the right plant' },
  { x: 1076, y: 280, ix: 1076, iy: 240, name: 'the cupboard' }, { x: 1148, y: 288, ix: 1148, iy: 232, name: 'the stove' }, { x: 1212, y: 280, ix: 1214, iy: 240, name: 'the drawer' }, { x: 1408, y: 280, ix: 1408, iy: 236, name: 'the jars' }, { x: 1482, y: 290, ix: 1475, iy: 206, name: 'the fridge' },
  { x: 437, y: 614, ix: 437, iy: 520, name: 'the stockings' }, { x: 340, y: 640, ix: 286, iy: 560, name: 'the red armchair' }, { x: 440, y: 734, ix: 440, iy: 672, name: 'the coffee table' }, { x: 176, y: 574, ix: 171, iy: 510, name: 'the big plant' },
  { x: 1150, y: 630, ix: 1150, iy: 530, name: 'the bookcase' }, { x: 1412, y: 686, ix: 1412, iy: 640, name: 'the desk' }, { x: 1494, y: 654, ix: 1492, iy: 604, name: 'the cabinet' },
];
const TOYS = 3;
export const BAG = 3;

/* ---------- the way in, and what they want ---------- */
/** 0 the front door, 1 the kitchen window, 2 the bedroom window (its lock is broken). */
export const ENTRIES: { out: P; in: P; spot: number; room: Room; name: string }[] = [
  { out: { x: 848, y: 846 }, in: { x: 848, y: 764 }, spot: 0, room: 'hall', name: 'the front door' },
  { out: { x: 1306, y: 58 }, in: { x: 1306, y: 232 }, spot: 6, room: 'kitchen', name: 'the kitchen window' },
  { out: { x: 58, y: 270 }, in: { x: 178, y: 296 }, spot: 7, room: 'bedroom', name: 'the bedroom window' },
];
export const LOOT: { x: number; y: number; ix: number; iy: number; spot: number; room: Room; name: string }[] = [
  { x: 598, y: 650, ix: 606, iy: 600, spot: 8, room: 'living', name: 'the presents' }, { x: 1476, y: 292, ix: 1475, iy: 200, spot: 9, room: 'kitchen', name: 'the cake in the fridge' }, { x: 1490, y: 656, ix: 1490, iy: 540, spot: 10, room: 'study', name: 'the globe' },
];
const DOOR: Partial<Record<Room, number>> = { bedroom: 2, kitchen: 3, living: 4, study: 5 };
/** The trap places between an entry and what a burglar wants, in order. */
export function route(entry: number, loot: number): number[] {
  const e = ENTRIES[entry], l = LOOT[loot];
  if (e.room === l.room) return [e.spot, l.spot];
  return [e.spot, ...(DOOR[e.room] === undefined ? [] : [DOOR[e.room]!]), 1, ...(DOOR[l.room] === undefined ? [] : [DOOR[l.room]!]), l.spot];
}
/** The path round the house, for one who finds his entry shut. */
const RING: P[] = [{ x: 848, y: 856 }, { x: 60, y: 862 }, { x: 44, y: 270 }, { x: 44, y: 46 }, { x: 1306, y: 46 }, { x: 1628, y: 46 }, { x: 1628, y: 862 }];
const RING_AT = [0, 4, 2];
function around(from: number, to: number): P[] {
  const a = RING_AT[from], b = RING_AT[to], n = RING.length, one: P[] = [], two: P[] = [];
  for (let i = a; ; i = (i + 1) % n) { one.push(RING[i]); if (i === b) break; }
  for (let i = a; ; i = (i + n - 1) % n) { two.push(RING[i]); if (i === b) break; }
  const len = (p: P[]) => p.reduce((s, q, i) => s + (i ? Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);
  return [...(len(one) <= len(two) ? one : two), ENTRIES[to].out];
}

/* ---------- the burglars ---------- */
export type Kind = 'lanky' | 'stout' | 'big' | 'sneak';
/** The big one breaks through a barred door or window; the sneak steps over traps made of a single thing. */
export const KINDS: Record<Kind, { nerve: number; speed: number; force: number }> = {
  lanky: { nerve: 3, speed: 128, force: 0 }, stout: { nerve: 3, speed: 116, force: 0 }, big: { nerve: 5, speed: 98, force: 4 }, sneak: { nerve: 4, speed: 150, force: 0 },
};
export type Mode = 'wait' | 'come' | 'enter' | 'shut' | 'round' | 'go' | 'take' | 'leave' | 'chase' | 'hit' | 'laugh' | 'flee' | 'climb' | 'gone';
export interface Burglar {
  kind: Kind; x: number; y: number; dx: number; dy: number; mode: Mode; t: number; nerve: number; most: number;
  entry: number; loot: number; hidden: boolean; path: P[]; route: number[]; sack: boolean; effect: Effect; wear: Effect[];
  /** Seconds until he may chase again, and how long this chase has lasted. */
  calm: number; hunt: number; moving: boolean; stole: boolean; police: boolean; saw: number;
}
export type Job = { at: 'box' | 'spot' | 'chair' | 'bar' | 'lock' | 'phone' | 'none'; i: number };
export interface Boy { x: number; y: number; dx: number; dy: number; moving: boolean; path: P[]; job?: Job; /** The job that runs, and how far (0..1). */ doing?: Job; done: number; safe: number }
export type Phase = 'prep' | 'siege' | 'night' | 'over';
export interface Game {
  night: number; score: number; hearts: number; phase: Phase;
  /** Seconds left before they come; in the siege, seconds since it began. */
  time: number; prep: number;
  boy: Boy; bag: Item[]; picked: number[];
  boxes: { item?: Item; seen: boolean }[]; traps: (Trap | undefined)[]; burglars: Burglar[];
  /** Where the plaid chair is: in its place, in the boy's hands, against the front door, or broken aside. */
  chair: 'home' | 'held' | 'door' | 'broken'; lock: 'open' | 'locked' | 'broken'; called: boolean; police: number;
  /** For the page after a night. */
  tally: { scared: number; hits: number; stolen: number; bonus: number }; scared: number;
}
export const HEARTS = 3, SCORE_MAX = 500_000, NIGHT_MAX = 200;
export const POLICE = 48;
export const prepTime = (night: number) => Math.max(70, 115 - night * 5);
export const crowd = (night: number) => Math.min(7, 2 + Math.floor((night - 1) / 2));

export interface Happened {
  found?: { item?: Item; box: number; full: boolean }; set?: Trap; hit: { b: number; trap: Trap }[]; caught?: number; stolen?: number; scared: number[]; entered: number[]; shut: number[]; stepped?: number; broke?: number;
  secured?: 'chair' | 'lock' | 'phone' | 'grab'; police: boolean; siege: boolean; dawn: boolean; over: boolean; started?: Job; drop: number[];
}
export const nothing = (): Happened => ({ hit: [], scared: [], entered: [], shut: [], police: false, siege: false, dawn: false, over: false, drop: [] });

/** How many times `setUp` asks for a random number. */
export const DRAWS = ITEMS.length + BOXES.length + 7 * 3;
/** Lays out a night: which things are in the house and where, and who comes, which way and what for. */
export function setUp(g: Game, rnd: () => number) {
  const n = g.night, draw = Array.from({ length: DRAWS }, () => rnd()); let k = 0;
  const mixed = <T,>(list: T[]) => list.map((v) => [draw[k++], v] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const things = mixed(ITEMS.map((x) => x.id)).filter((x) => x !== 'train').slice(0, n < 3 ? 9 : 10), places = mixed(BOXES.map((_, i) => i)).filter((i) => i !== TOYS);
  g.boxes = BOXES.map(() => ({ seen: false })); g.boxes[TOYS].item = 'train';
  things.forEach((it, i) => { g.boxes[places[i]].item = it; });
  const kinds: Kind[] = n < 3 ? ['lanky', 'stout', 'lanky'] : n < 4 ? ['lanky', 'big', 'stout'] : ['lanky', 'big', 'sneak', 'stout', 'sneak', 'lanky', 'big'];
  g.burglars = Array.from({ length: 7 }, (_, i) => {
    const [e, l, d] = [draw[k++], draw[k++], draw[k++]];
    const kind = kinds[i % kinds.length], entry = Math.min(2, Math.floor(e * 3)), nerve = KINDS[kind].nerve + Math.floor((n - 1) / 4);
    return { kind, ...ENTRIES[entry].out, dx: 0, dy: 1, mode: 'wait' as Mode, t: i ? i * 7.5 + d * 4 : 0, nerve, most: nerve, entry, loot: n === 1 ? 0 : Math.min(2, Math.floor(l * 3)), hidden: n >= 5 && i % 3 === 1, path: [], route: [], sack: false, effect: 'slip' as Effect, wear: [], calm: 0, hunt: 0, moving: false, stole: false, police: false, saw: 0 };
  }).slice(0, crowd(n));
  // On the first nights nobody comes the same way as the one before him.
  if (n < 3) g.burglars.forEach((b, i) => { if (i && b.entry === g.burglars[i - 1].entry) { b.entry = (b.entry + 1) % 3; Object.assign(b, ENTRIES[b.entry].out); } });
  g.phase = 'prep'; g.prep = g.time = prepTime(n);
  g.boy = { x: 850, y: 440, dx: 0, dy: 1, moving: false, path: [], done: 0, safe: 0 };
  g.bag = []; g.picked = []; g.traps = SPOTS.map(() => undefined); g.chair = 'home'; g.lock = 'open'; g.called = false; g.police = 0;
  g.tally = { scared: 0, hits: 0, stolen: 0, bonus: 0 };
}
export function newGame(rnd: () => number, from?: { night: number; score: number; hearts: number; scared: number }): Game {
  const g = { night: from?.night ?? 1, score: from?.score ?? 0, hearts: from?.hearts ?? HEARTS, scared: from?.scared ?? 0 } as Game;
  setUp(g, rnd);
  return g;
}
export function nextNight(g: Game, rnd: () => number) { g.night++; if (g.night % 3 === 1 && g.hearts < HEARTS) g.hearts++; setUp(g, rnd); }
const add = (g: Game, n: number) => { g.score = Math.min(SCORE_MAX, g.score + n); };
/** How many of the three ways to secure the house are done. */
export const secured = (g: Game) => (g.chair === 'door' ? 1 : 0) + (g.lock === 'locked' ? 1 : 0) + (g.called ? 1 : 0);

/* ---------- what the boy can do ---------- */
const JOB_TIME: Record<Job['at'], number> = { box: 0.8, spot: 0.8, chair: 0.5, bar: 0.7, lock: 1.4, phone: 2.6, none: 0 };
export function standAt(j: Job): P {
  if (j.at === 'box') return BOXES[j.i];
  if (j.at === 'spot') return j.i === 4 ? { x: 740, y: 584 } : j.i === 5 ? { x: 962, y: 584 } : j.i === 2 ? { x: 690, y: 324 } : j.i === 3 ? { x: 986, y: 324 } : SPOTS[j.i];
  if (j.at === 'chair') return { x: 298, y: 712 };
  if (j.at === 'bar') return { x: 848, y: 716 };
  if (j.at === 'lock') return { x: 1334, y: 234 };
  return { x: 1290, y: 684 };
}
/** Whether a job makes sense now. */
export function can(g: Game, j: Job): boolean {
  if (g.phase !== 'prep' && g.phase !== 'siege') return false;
  if (j.at === 'bar') return g.chair === 'held';
  if (g.chair === 'held') return false;
  if (j.at === 'box') { const b = g.boxes[j.i]; return !b.seen || !!b.item; }
  if (j.at === 'spot') return !g.traps[j.i] && g.picked.length > 0;
  if (j.at === 'chair') return g.chair === 'home';
  if (j.at === 'lock') return g.lock === 'open';
  if (j.at === 'phone') return !g.called;
  return false;
}
export const jobs = (g: Game): Job[] => [
  ...SPOTS.map((_, i): Job => ({ at: 'spot', i })), ...BOXES.map((_, i): Job => ({ at: 'box', i })),
  { at: 'chair', i: 0 }, { at: 'bar', i: 0 }, { at: 'lock', i: 0 }, { at: 'phone', i: 0 },
].filter((j) => can(g, j as Job)) as Job[];
/** The job within reach. With something picked in the bag a place for a trap comes first. */
export function near(g: Game): Job | undefined {
  let best: Job | undefined, bd = 62;
  for (const j of jobs(g)) { const p = standAt(j), d = Math.hypot(p.x - g.boy.x, p.y - g.boy.y) - (j.at === 'spot' ? 26 : 0); if (d < bd) { bd = d; best = j; } }
  return best;
}
/** Sends the boy to a point, or to a job that he does when he is there. */
export function send(g: Game, to: P, job?: Job) {
  const b = g.boy; if (g.phase !== 'prep' && g.phase !== 'siege') return;
  b.doing = undefined; b.done = 0; b.job = job; b.path = way(b, job ? standAt(job) : to, g.chair === 'home');
}
export function act(g: Game, out: Happened) {
  const j = near(g); if (!j || g.boy.doing) return;
  g.boy.path = []; g.boy.job = undefined; g.boy.doing = j; g.boy.done = 0; out.started = j;
}
export function pick(g: Game, i: number) {
  if (i >= g.bag.length) return;
  g.picked = g.picked.includes(i) ? g.picked.filter((x) => x !== i) : [...g.picked, i].slice(-2);
}
function finish(g: Game, j: Job, out: Happened) {
  if (!can(g, j)) return;
  if (j.at === 'box') {
    const b = g.boxes[j.i]; b.seen = true;
    const full = !!b.item && g.bag.length >= BAG;
    out.found = { item: b.item, box: j.i, full };
    if (b.item && !full) { g.bag.push(b.item); b.item = undefined; }
  } else if (j.at === 'spot') {
    const t = trapOf(j.i, g.picked.map((i) => g.bag[i]));
    g.traps[j.i] = t; g.bag = g.bag.filter((_, i) => !g.picked.includes(i)); g.picked = []; out.set = t;
  } else if (j.at === 'chair') { g.chair = 'held'; out.secured = 'grab'; }
  else if (j.at === 'bar') { g.chair = 'door'; out.secured = 'chair'; }
  else if (j.at === 'lock') { g.lock = 'locked'; out.secured = 'lock'; }
  else if (j.at === 'phone') { g.called = true; g.police = POLICE; out.secured = 'phone'; }
}

/* ---------- time ---------- */
export const STEP = 1 / 60;
const BOY = 270, BOY_CHAIR = 165;
/** How long a burglar is busy with each kind of trap. */
export const HIT_TIME: Record<Effect, number> = { slip: 2.2, stuck: 3.4, bonk: 2.4, fright: 1.7, feathers: 2.4, tangle: 3, soak: 2.2 };
const TAKE = 2.6, SEE = 235, TOUCH = 36;

/** Moves somebody along his path; true when he is there. */
function follow(b: { x: number; y: number; dx: number; dy: number; path: P[] }, way: number): boolean {
  while (b.path.length && way > 0) {
    const p = b.path[0], d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d > 0.5) { b.dx = (p.x - b.x) / d; b.dy = (p.y - b.y) / d; }
    if (d <= way) { b.x = p.x; b.y = p.y; way -= d; b.path.shift(); } else { b.x += b.dx * way; b.y += b.dy * way; way = 0; }
  }
  return !b.path.length;
}
const shut = (g: Game, entry: number) => (entry === 0 ? g.chair === 'door' : entry === 1 ? g.lock === 'locked' : false);

function inward(g: Game, b: Burglar) { b.mode = 'go'; b.route = route(b.entry, b.loot); b.path = []; b.calm = Math.max(b.calm, 0.8); }
function outward(g: Game, b: Burglar, mode: 'leave' | 'flee') {
  b.mode = mode; b.path = [];
  // Back the way he came, from the room he is in now.
  const all = route(b.entry, b.loot).reverse(), here = roomAt(b.x, b.y);
  const rooms: (Room | undefined)[] = all.map((s) => roomAt(SPOTS[s].x, SPOTS[s].y));
  const from = here === ENTRIES[b.entry].room ? all.length - 1 : here === 'hall' ? Math.max(0, all.indexOf(1)) : Math.max(0, rooms.indexOf(here));
  b.route = mode === 'flee' ? [] : all.slice(from);
}
function walk(g: Game, b: Burglar, dt: number, speed: number, goal: P): boolean {
  if (!b.path.length) {
    const next = b.route.length ? SPOTS[b.route[0]] : goal;
    b.path = way(b, next, g.chair === 'home');
  }
  b.moving = true;
  if (!follow(b, speed * dt)) return false;
  if (b.route.length) { b.route.shift(); return false; }
  return true;
}
function spring(g: Game, i: number, out: Happened): boolean {
  const b = g.burglars[i];
  for (const t of g.traps) {
    if (!t) continue;
    const s = SPOTS[t.spot];
    if (Math.hypot(s.x - b.x, s.y - b.y) > (s.door ? 22 : 28)) continue;
    if (b.kind === 'sneak' && t.items.length === 1) { if (out.stepped === undefined && b.saw !== t.spot + 1) { b.saw = t.spot + 1; out.stepped = i; } continue; }
    g.traps[t.spot] = undefined;
    b.nerve = Math.max(0, b.nerve - t.power); b.mode = 'hit'; b.t = HIT_TIME[t.effect]; b.effect = t.effect; b.path = []; b.moving = false;
    if (!b.wear.includes(t.effect)) b.wear.push(t.effect);
    g.tally.hits++; add(g, t.power * 20); out.hit.push({ b: i, trap: t });
    if (b.sack) { b.sack = false; out.drop.push(i); }
    return true;
  }
  return false;
}
function burglar(g: Game, i: number, dt: number, out: Happened) {
  const b = g.burglars[i], k = KINDS[b.kind], boy = g.boy, e = ENTRIES[b.entry], l = LOOT[b.loot];
  b.moving = false; b.calm = Math.max(0, b.calm - dt);
  if (b.mode === 'gone') return;
  if (b.mode === 'wait') { b.t -= dt; if (b.t <= 0) { b.mode = 'come'; b.t = 1.1; out.entered.push(i); } return; }
  if (b.mode === 'come') { b.t -= dt; b.dx = e.in.x - e.out.x; b.dy = e.in.y - e.out.y; const d = Math.hypot(b.dx, b.dy); b.dx /= d; b.dy /= d; if (b.t > 0) return; if (shut(g, b.entry)) { b.mode = 'shut'; b.t = k.force || 3.2; out.shut.push(i); } else { b.mode = 'enter'; b.t = 1.1; } return; }
  if (b.mode === 'shut') {
    b.t -= dt; if (b.t > 0) return;
    if (k.force || !shut(g, b.entry)) { if (shut(g, b.entry)) { if (b.entry === 0) g.chair = 'broken'; else g.lock = 'broken'; out.broke = b.entry; } b.mode = 'enter'; b.t = 1.1; return; }
    // Shut: on to the nearest way in that is open.
    const len = (p: P[]) => p.reduce((s, q, n) => s + (n ? Math.hypot(q.x - p[n - 1].x, q.y - p[n - 1].y) : 0), 0);
    const to = [0, 1, 2].filter((x) => !shut(g, x)).map((x) => ({ x, p: around(b.entry, x) })).sort((p, q) => len(p.p) - len(q.p))[0];
    b.entry = to.x; b.path = to.p; b.mode = 'round'; return;
  }
  if (b.mode === 'round') { b.moving = true; if (follow(b, 215 * dt)) { b.mode = 'come'; b.t = 0.6; } return; }
  if (b.mode === 'enter') { b.t -= dt; const p = 1 - Math.max(0, b.t) / 1.1; b.x = e.out.x + (e.in.x - e.out.x) * p; b.y = e.out.y + (e.in.y - e.out.y) * p; b.moving = true; if (b.t <= 0) inward(g, b); return; }
  if (b.mode === 'climb') {
    b.t -= dt; const p = 1 - Math.max(0, b.t) / 0.7; b.x = e.in.x + (e.out.x - e.in.x) * p; b.y = e.in.y + (e.out.y - e.in.y) * p; b.dx = e.out.x - e.in.x; b.dy = e.out.y - e.in.y; const d = Math.hypot(b.dx, b.dy); b.dx /= d; b.dy /= d; b.moving = true;
    if (b.t > 0) return;
    b.mode = 'gone';
    if (b.sack) { b.stole = true; g.hearts--; g.tally.stolen++; out.stolen = i; if (g.hearts <= 0) { g.hearts = 0; g.phase = 'over'; out.over = true; } }
    return;
  }
  if (b.mode === 'hit') {
    b.t -= dt; if (b.t > 0) return;
    if (b.nerve <= 0) { g.tally.scared++; g.scared++; add(g, 100 + g.night * 10); out.scared.push(i); outward(g, b, 'flee'); }
    else inward2(g, b);
    return;
  }
  if (b.mode === 'laugh') { b.t -= dt; if (b.t <= 0) { b.calm = 6; if (b.sack) outward(g, b, 'leave'); else inward2(g, b); } return; }
  if (b.mode === 'flee') { if (walk(g, b, dt, 300, e.in)) { b.mode = 'climb'; b.t = 0.7; } return; }
  if (spring(g, i, out)) return;
  const d = Math.hypot(boy.x - b.x, boy.y - b.y);
  if (d < TOUCH && !boy.safe) {
    boy.safe = 3.2; boy.path = []; boy.doing = undefined; boy.job = undefined; b.mode = 'laugh'; b.t = 1.6; g.hearts--; out.caught = i;
    if (g.chair === 'held') g.chair = 'broken';
    if (g.hearts <= 0) { g.hearts = 0; g.phase = 'over'; out.over = true; }
    return;
  }
  if (b.mode !== 'chase' && !b.calm && !b.sack && !boy.safe && d < SEE && roomAt(b.x, b.y) === roomAt(boy.x, boy.y)) { b.mode = 'chase'; b.hunt = 0; b.path = []; b.t = 0; }
  if (b.mode === 'chase') {
    b.hunt += dt; b.t -= dt; b.moving = true;
    if (b.hunt > 3.6 || boy.safe || d > SEE * 1.5) { b.calm = 4; inward2(g, b); return; }
    if (b.t <= 0) { b.path = way(b, boy, g.chair === 'home'); b.t = 0.2; }
    follow(b, (k.speed + 62) * dt);
    return;
  }
  if (b.mode === 'go') { if (walk(g, b, dt, k.speed, l)) { b.mode = 'take'; b.t = TAKE; b.dx = 0; b.dy = -1; } return; }
  if (b.mode === 'take') { b.t -= dt; if (b.t <= 0) { b.sack = true; outward(g, b, 'leave'); } return; }
  if (b.mode === 'leave' && walk(g, b, dt, k.speed * 0.9, e.in)) { b.mode = 'climb'; b.t = 0.7; }
}
/** Goes on towards what he wants from where he is now (after a trap, a chase or a laugh). */
function inward2(g: Game, b: Burglar) {
  const all = route(b.entry, b.loot), here = roomAt(b.x, b.y), l = LOOT[b.loot];
  b.mode = 'go'; b.path = [];
  if (here === l.room) { b.route = []; return; }
  if (here === 'hall') { const at = all.indexOf(1); b.route = all.slice(at + (Math.hypot(b.x - SPOTS[1].x, b.y - SPOTS[1].y) < 90 || b.y > 540 && b.x !== 848 && Math.abs(b.x - 850) > 90 ? 1 : 0)); return; }
  b.route = [DOOR[here ?? 'bedroom'] ?? 2, 1, ...(DOOR[l.room] === undefined ? [] : [DOOR[l.room]!]), l.spot];
}

/** What the keys or a stick ask for, -1..1 each way. */
export interface Input { x: number; y: number }
export function step(g: Game, dt: number, input: Input, out: Happened) {
  if (g.phase !== 'prep' && g.phase !== 'siege') return;
  const b = g.boy, home = g.chair === 'home', speed = g.chair === 'held' ? BOY_CHAIR : BOY;
  b.safe = Math.max(0, b.safe - dt); b.moving = false;
  const n = Math.hypot(input.x, input.y);
  if (n > 0.2) {
    b.path = []; b.job = undefined; b.doing = undefined; b.done = 0;
    b.dx = input.x / n; b.dy = input.y / n; b.moving = true;
    const s = speed * dt, free = (x: number, y: number) => y < 758 && open(x, y, home);
    if (free(b.x + b.dx * s, b.y + b.dy * s)) { b.x += b.dx * s; b.y += b.dy * s; }
    else if (Math.abs(b.dx) > 0.01 && free(b.x + Math.sign(b.dx) * s, b.y)) b.x += Math.sign(b.dx) * s;
    else if (Math.abs(b.dy) > 0.01 && free(b.x, b.y + Math.sign(b.dy) * s)) b.y += Math.sign(b.dy) * s;
    else {
      // Beside a gap in the wall: slide along until he is in line with it.
      for (const o of [10, 20, 30, 40]) { let hit = false; for (const q of [-1, 1]) if (Math.abs(b.dx) > Math.abs(b.dy) ? free(b.x + Math.sign(b.dx) * 8, b.y + q * o) && free(b.x, b.y + q * s) : free(b.x + q * o, b.y + Math.sign(b.dy) * 8) && free(b.x + q * s, b.y)) { if (Math.abs(b.dx) > Math.abs(b.dy)) b.y += q * s; else b.x += q * s; hit = true; break; } if (hit) break; }
    }
  } else if (b.doing) {
    b.done += dt / JOB_TIME[b.doing.at];
    if (b.done >= 1) { const j = b.doing; b.doing = undefined; b.done = 0; finish(g, j, out); }
  } else if (b.path.length) { b.moving = true; if (follow(b, speed * dt) && b.job) { const j = b.job; b.job = undefined; if (can(g, j)) { b.doing = j; b.done = 0; out.started = j; } } }
  else if (b.job) { const j = b.job; b.job = undefined; if (can(g, j)) { b.doing = j; b.done = 0; out.started = j; } }

  if (g.phase === 'prep') { g.time -= dt; if (g.time <= 0) begin(g, out); return; }
  g.time += dt;
  if (g.called && g.police > 0) {
    g.police -= dt;
    if (g.police <= 0) { g.police = 0; out.police = true; for (const x of g.burglars) { if (x.mode === 'gone') continue; x.police = true; x.sack = false; if (x.mode === 'wait' || x.mode === 'come' || x.mode === 'shut' || x.mode === 'round' || x.mode === 'enter' || x.mode === 'climb') x.mode = 'gone'; else outward(g, x, 'flee'); add(g, 40); } }
  }
  for (let i = 0; i < g.burglars.length; i++) { burglar(g, i, dt, out); if (out.over) return; }
  if (g.burglars.every((x) => x.mode === 'gone')) {
    g.tally.bonus = 100 * g.night + (g.tally.stolen ? 0 : 100); add(g, g.tally.bonus);
    g.phase = 'night'; out.dawn = true;
  }
}
/** The burglars come now. Time that was left counts. */
export function begin(g: Game, out: Happened) {
  if (g.phase !== 'prep') return;
  add(g, Math.max(0, Math.floor(g.time)) * 2);
  g.phase = 'siege'; g.time = 0; out.siege = true;
}
export function run(g: Game, time: number, input: Input, out: Happened): number {
  while (time >= STEP && (g.phase === 'prep' || g.phase === 'siege')) { step(g, STEP, input, out); time -= STEP; }
  return time >= STEP ? 0 : time;
}

/* ---------- what is kept ---------- */
const KEY = 'homeguard';
const whole = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
/** A game is kept as it stood when its night began. */
export interface KeptGame { night: number; score: number; hearts: number; scared: number }
export function gameFrom(k: Partial<KeptGame> | undefined): KeptGame | undefined {
  if (!k || !whole(k.night, 1, NIGHT_MAX) || !whole(k.score, 0, SCORE_MAX) || !whole(k.hearts, 1, HEARTS) || !whole(k.scared, 0, 1e6)) return undefined;
  return { night: k.night, score: k.score, hearts: k.hearts, scared: k.scared };
}
/** The best score, the traps in the notebook, and the running game. */
export interface Kept { best: number; found: string[]; game?: KeptGame }
export async function loadHomeGuard(): Promise<Kept> {
  const k = await secureGet<{ best?: unknown; found?: unknown; game?: Partial<KeptGame> }>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, SCORE_MAX) ? k!.best as number : 0, found: Array.isArray(k?.found) ? RECIPES.map((x) => x.id).filter((id) => (k!.found as unknown[]).includes(id)) : [], game: gameFrom(k?.game) };
}
export const saveHomeGuard = (k: Kept): Promise<void> => secureSet(KEY, { best: k.best, found: k.found, ...(k.game ? { game: k.game } : {}) });
