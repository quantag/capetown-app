// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Pit: CapeTown's own falling-pieces game in three dimensions, for one player. The player looks straight down into
 * a pit; pieces made of one to four cubes sink away from the eye towards the floor. They can be moved in four
 * directions and turned around all three axes, and every layer that fills up from wall to wall vanishes. The game
 * ends when a new piece has no room at the top. The pit, the set of pieces, the numbers and the scoring are our own.
 * Everything runs and stays on this device: the running game and the best score are kept in the encrypted local
 * store, nothing is sent.
 *
 * Places: x runs to the right, y towards the lower edge of the screen, z away from the eye (0 is the top layer,
 * DEEP - 1 the floor).
 */
export const WIDE = 5, LONG = 5, DEEP = 10;
export const LAYER = WIDE * LONG;
/** Layers that must vanish for the next level. */
export const LAYERS_PER_LEVEL = 3;
/** Points for the layers one piece clears at once (times the level). */
export const LAYER_POINTS = [0, 200, 500, 900, 1400];

export type Cube = [number, number, number];
/**
 * Our set of pieces. The first cube is the one the piece turns around. `w` is how often the piece comes (out of
 * the sum of all), `c` its colour (1 to COLOURS). The last three do not lie flat.
 */
const SET: { name: string; cubes: Cube[]; w: number; c: number }[] = [
  { name: 'dot', cubes: [[0, 0, 0]], w: 3, c: 6 },
  { name: 'pair', cubes: [[0, 0, 0], [1, 0, 0]], w: 6, c: 1 },
  { name: 'three', cubes: [[0, 0, 0], [-1, 0, 0], [1, 0, 0]], w: 8, c: 2 },
  { name: 'corner', cubes: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], w: 9, c: 5 },
  { name: 'square', cubes: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], w: 8, c: 3 },
  { name: 'tee', cubes: [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, 1, 0]], w: 8, c: 4 },
  { name: 'step', cubes: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [-1, 1, 0]], w: 6, c: 7 },
  { name: 'hook', cubes: [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [1, 1, 0]], w: 8, c: 6 },
  { name: 'four', cubes: [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [2, 0, 0]], w: 4, c: 1 },
  { name: 'tripod', cubes: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], w: 4, c: 2 },
  { name: 'twist', cubes: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 1]], w: 3, c: 5 },
  { name: 'twist2', cubes: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 1]], w: 3, c: 3 },
];
export const KINDS = SET.length;
export const COLOURS = 7;
const TOTAL = SET.reduce((n, p) => n + p.w, 0);
export const pieceColour = (k: number) => SET[k].c;
export const pieceName = (k: number) => SET[k].name;
/** The cubes of a piece as it enters, around its turning cube. */
export const shape = (k: number): Cube[] => SET[k].cubes.map((c) => [...c] as Cube);

export type Axis = 'x' | 'y' | 'z';
/** A quarter turn of one cube around an axis through the turning cube; `dir` -1 turns the other way. */
export function spin([x, y, z]: Cube, axis: Axis, dir = 1): Cube {
  if (axis === 'x') return dir > 0 ? [x, -z, y] : [x, z, -y];
  if (axis === 'y') return dir > 0 ? [z, y, -x] : [-z, y, x];
  return dir > 0 ? [-y, x, z] : [y, -x, z];
}
const keyOfCubes = (cubes: Cube[]) => cubes.map((c) => c.join()).join(';');
/** Every way each piece can lie (up to 24), to tell a stored piece from a made-up one. */
const LIES: Set<string>[] = SET.map((p) => {
  const seen = new Set<string>(), todo: Cube[][] = [p.cubes];
  while (todo.length) {
    const cubes = todo.pop()!, key = keyOfCubes(cubes);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const a of ['x', 'y', 'z'] as Axis[]) todo.push(cubes.map((c) => spin(c, a)));
  }
  return seen;
});

/** The falling piece: its kind, its cubes around the turning cube as it lies now, and where the turning cube is. */
export interface Piece { k: number; cubes: Cube[]; x: number; y: number; z: number }
export type Phase = 'play' | 'over';
export interface Game {
  /** WIDE × LONG × DEEP cells, layer by layer from the top, each layer row by row: 0 empty, 1 a landed cube. */
  cells: number[];
  cur: Piece | null;
  /** The piece that comes next. */
  next: number;
  score: number; layers: number; phase: Phase;
  /** Seconds since the piece last sank a layer. */
  wait: number;
}
/** What a move or a stretch of time did. */
export interface Happened { landed: boolean; layers: number; over: boolean }
export const nothing = (): Happened => ({ landed: false, layers: 0, over: false });

export const levelOf = (layers: number) => 1 + Math.floor(layers / LAYERS_PER_LEVEL);
/** Seconds a piece stays on one layer: shorter with every level. */
export const fallTime = (level: number) => Math.max(0.16, 1.7 * 0.86 ** (level - 1));

export const at = (x: number, y: number, z: number) => (z * LONG + y) * WIDE + x;
export const cubesOf = (p: Piece): Cube[] => p.cubes.map(([x, y, z]) => [p.x + x, p.y + y, p.z + z]);
/** Does the piece lie inside the pit, on empty cells only? */
export function fits(cells: number[], p: Piece): boolean {
  return cubesOf(p).every(([x, y, z]) => x >= 0 && x < WIDE && y >= 0 && y < LONG && z >= 0 && z < DEEP && !cells[at(x, y, z)]);
}
/** How many cubes lie in each layer, from the top. */
export const filled = (cells: number[]): number[] => Array.from({ length: DEEP }, (_, z) => { let n = 0; for (let i = z * LAYER; i < (z + 1) * LAYER; i++) if (cells[i]) n++; return n; });

/** A piece by its weight. The same piece twice in a row is drawn once more, so it comes rarely. */
export function pick(rng: () => number, avoid = -1): number {
  const one = () => { let n = rng() * TOTAL; for (let k = 0; k < KINDS; k++) { n -= SET[k].w; if (n < 0) return k; } return KINDS - 1; };
  const k = one();
  return k === avoid ? one() : k;
}
/** A new piece in the top layer, in the middle of the pit. */
export function entering(k: number): Piece {
  const cubes = shape(k), min = (i: number) => Math.min(...cubes.map((c) => c[i])), max = (i: number) => Math.max(...cubes.map((c) => c[i]));
  return { k, cubes, x: Math.floor((WIDE - (max(0) - min(0) + 1)) / 2) - min(0), y: Math.floor((LONG - (max(1) - min(1) + 1)) / 2) - min(1), z: -min(2) };
}
function bring(g: Game, rng: () => number, what: Happened) {
  const p = entering(g.next);
  g.next = pick(rng, g.next);
  g.wait = 0;
  if (fits(g.cells, p)) g.cur = p;
  else { g.cur = null; g.phase = 'over'; what.over = true; }
}
export function newGame(rng: () => number = Math.random): Game {
  const a = pick(rng), b = pick(rng, a);
  return { cells: Array<number>(LAYER * DEEP).fill(0), cur: entering(a), next: b, score: 0, layers: 0, phase: 'play', wait: 0 };
}

/** One cell to the side (dx) or along the screen (dy). */
export function move(g: Game, dx: number, dy: number): boolean {
  if (g.phase !== 'play' || !g.cur) return false;
  const p = { ...g.cur, x: g.cur.x + dx, y: g.cur.y + dy };
  if (!fits(g.cells, p)) return false;
  g.cur = p; return true;
}
/** The steps a turned piece tries when it has no room where it is: aside, up, then two aside. */
const ROOM: Cube[] = [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [-1, -1, 0], [1, -1, 0], [-1, 1, 0], [1, 1, 0], [-2, 0, 0], [2, 0, 0], [0, -2, 0], [0, 2, 0], [-1, 0, -1], [1, 0, -1], [0, -1, -1], [0, 1, -1], [0, 0, -2]];
/** A quarter turn around one axis. At a wall or next to landed cubes the piece steps aside (or up) if that makes room. */
export function turn(g: Game, axis: Axis, dir = 1): boolean {
  if (g.phase !== 'play' || !g.cur) return false;
  const cubes = g.cur.cubes.map((c) => spin(c, axis, dir));
  for (const [dx, dy, dz] of ROOM) {
    const p = { ...g.cur, cubes, x: g.cur.x + dx, y: g.cur.y + dy, z: g.cur.z + dz };
    if (fits(g.cells, p)) { g.cur = p; return true; }
  }
  return false;
}
/** Where the piece would come to rest if it sank straight down now. */
export function resting(g: Game): Piece | null {
  if (!g.cur) return null;
  const p = { ...g.cur };
  while (fits(g.cells, { ...p, z: p.z + 1 })) p.z++;
  return p;
}
function land(g: Game, rng: () => number, what: Happened) {
  const p = g.cur!;
  what.landed = true;
  for (const [x, y, z] of cubesOf(p)) g.cells[at(x, y, z)] = 1;
  g.score += p.cubes.length;
  // Full layers vanish, and what lies above them comes down.
  const kept: number[] = [];
  let full = 0;
  for (let z = 0; z < DEEP; z++) {
    const layer = g.cells.slice(z * LAYER, (z + 1) * LAYER);
    if (layer.every((v) => v)) full++; else kept.push(...layer);
  }
  if (full) {
    g.score += LAYER_POINTS[Math.min(full, LAYER_POINTS.length - 1)] * levelOf(g.layers);
    g.layers += full; what.layers += full;
    g.cells = [...Array<number>(full * LAYER).fill(0), ...kept];
  }
  bring(g, rng, what);
}
/** One layer down. A piece that cannot sink lands. Returns whether it moved. */
export function down(g: Game, rng: () => number, what: Happened): boolean {
  if (g.phase !== 'play' || !g.cur) return false;
  g.wait = 0;
  const p = { ...g.cur, z: g.cur.z + 1 };
  if (fits(g.cells, p)) { g.cur = p; return true; }
  land(g, rng, what); return false;
}
/** Straight down to where it rests, at once. Two points for every layer it fell. */
export function drop(g: Game, rng: () => number, what: Happened) {
  if (g.phase !== 'play' || !g.cur) return;
  const p = resting(g)!;
  g.score += (p.z - g.cur.z) * 2;
  g.cur = p;
  land(g, rng, what);
}
/** Time passes: the piece sinks a layer whenever its time on the layer is up. */
export function tick(g: Game, dt: number, rng: () => number, what: Happened) {
  if (g.phase !== 'play') return;
  g.wait += dt;
  for (let n = 0; n < DEEP && g.phase === 'play'; n++) {
    const t = fallTime(levelOf(g.layers));
    if (g.wait < t) break;
    const left = g.wait - t;
    if (down(g, rng, what)) g.wait = left;
  }
}

// What is kept on the device.
const KEY = 'pit';
export interface KeptGame { cells: number[]; cur: Piece; next: number; score: number; layers: number }
interface Kept { best: number; game?: KeptGame }
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
/** A stored game is taken only when it is one the rules could have made; anything else is dropped. */
export function gameFrom(k: Partial<KeptGame> | undefined): Game | undefined {
  if (!k || !whole(k.score, 0, Number.MAX_SAFE_INTEGER) || !whole(k.layers, 0, 9_999_999)) return undefined;
  const c = k.cells, p = k.cur as Partial<Piece> | undefined;
  if (!Array.isArray(c) || c.length !== LAYER * DEEP || !c.every((v) => v === 0 || v === 1)) return undefined;
  if (filled(c).some((n) => n === LAYER)) return undefined;
  if (!whole(k.next, 0, KINDS - 1)) return undefined;
  if (!p || !whole(p.k, 0, KINDS - 1) || !whole(p.x, -3, WIDE + 3) || !whole(p.y, -3, LONG + 3) || !whole(p.z, -3, DEEP + 3)) return undefined;
  if (!Array.isArray(p.cubes) || !p.cubes.every((q) => Array.isArray(q) && q.length === 3 && q.every((v) => whole(v, -3, 3)))) return undefined;
  const cubes = p.cubes.map((q) => [...q] as Cube);
  if (!LIES[p.k].has(keyOfCubes(cubes))) return undefined;
  const cur: Piece = { k: p.k, cubes, x: p.x, y: p.y, z: p.z };
  if (!fits(c, cur)) return undefined;
  return { cells: [...c], cur, next: k.next, score: k.score, layers: k.layers, phase: 'play', wait: 0 };
}
export const keptOf = (g: Game): KeptGame => ({ cells: [...g.cells], cur: { ...g.cur!, cubes: g.cur!.cubes.map((c) => [...c] as Cube) }, next: g.next, score: g.score, layers: g.layers });
export interface PitState { best: number; game?: Game }
export async function loadPit(): Promise<PitState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, Number.MAX_SAFE_INTEGER) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which no piece has landed yet, is not kept. */
export async function savePit(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase === 'play' && g.cur && g.score > 0) k.game = keptOf(g);
  await secureSet(KEY, k);
}
