// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Empires, a strategy game in real time for one player against the computer: villagers gather food, wood and gold,
 * build a town and train soldiers, and whoever loses the town hall loses the game. Everything here is rules with no
 * screen: the land made from a seed, the ways units find, work, fights, what the player has seen, and the computer's
 * town. The picture is in ui/empires3d, the window in ui/Empires.tsx. A game is plain data, so it can be kept;
 * what is worked out from it (the land, what blocks the way, the sight) lives beside it and is made again by wake().
 */
export const N = 96;
export const LEVELS = ['easy', 'medium', 'hard'] as const;
export type Level = (typeof LEVELS)[number];
export type Res = 'food' | 'wood' | 'gold';
export type UKind = 'villager' | 'sword' | 'archer' | 'knight';
export type BKind = 'hall' | 'house' | 'farm' | 'barracks' | 'tower';
export type Cost = Partial<Record<Res, number>>;
/** What a tile is: grass, water, a tree, a gold rock, a berry bush, bare rock. */
export const GRASS = 0, WATER = 1, TREE = 2, GOLD = 3, BERRY = 4, ROCK = 5;

export const UNITS: Record<UKind, { name: string; many: string; hp: number; atk: number; range: number; cd: number; speed: number; cost: Cost; time: number; sight: number; note: string }> = {
  villager: { name: 'Villager', many: 'villagers', hp: 40, atk: 3, range: 0.9, cd: 1.2, speed: 2.3, cost: { food: 50 }, time: 11, sight: 7, note: 'gathers and builds' },
  sword: { name: 'Swordsman', many: 'swordsmen', hp: 95, atk: 9, range: 0.95, cd: 1, speed: 2.3, cost: { food: 60, gold: 20 }, time: 13, sight: 7, note: 'strong on foot' },
  archer: { name: 'Archer', many: 'archers', hp: 55, atk: 6, range: 6, cd: 1.3, speed: 2.4, cost: { wood: 40, gold: 30 }, time: 13, sight: 8, note: 'shoots from afar' },
  knight: { name: 'Knight', many: 'knights', hp: 170, atk: 14, range: 1.1, cd: 1.1, speed: 3.5, cost: { food: 90, gold: 60 }, time: 19, sight: 8, note: 'fast and heavy' },
};
export const BUILDS: Record<BKind, { name: string; hp: number; size: number; cost: Cost; time: number; pop: number; note: string }> = {
  hall: { name: 'Town Hall', hp: 1300, size: 4, cost: { wood: 400 }, time: 90, pop: 6, note: 'the heart of the town' },
  house: { name: 'House', hp: 380, size: 2, cost: { wood: 40 }, time: 14, pop: 5, note: 'room for 5 more people' },
  farm: { name: 'Farm', hp: 260, size: 3, cost: { wood: 60 }, time: 14, pop: 0, note: 'food that never runs out' },
  barracks: { name: 'Barracks', hp: 800, size: 3, cost: { wood: 120 }, time: 28, pop: 0, note: 'trains soldiers' },
  tower: { name: 'Tower', hp: 620, size: 2, cost: { wood: 50, gold: 70 }, time: 24, pop: 0, note: 'shoots at attackers' },
};
export const TRAINS: Partial<Record<BKind, UKind[]>> = { hall: ['villager'], barracks: ['sword', 'archer', 'knight'] };
export const CAN_BUILD: BKind[] = ['house', 'farm', 'barracks', 'tower'];
export const POP_MAX = 50, CARRY = 10, QUEUE = 5;
const STOCK = { [TREE]: 60, [GOLD]: 450, [BERRY]: 160 } as Record<number, number>;
const RES_OF = { [TREE]: 'wood', [GOLD]: 'gold', [BERRY]: 'food' } as Record<number, Res>;
const KIND_OF: Record<Res, number> = { wood: TREE, gold: GOLD, food: BERRY };
const PACE: Record<Res, number> = { wood: 0.62, gold: 0.58, food: 0.5 };
const TOWER = { atk: 11, range: 8, cd: 1.4 }, FARM_S = 2.1;

export type Job =
  | { t: 'move'; x: number; y: number; march?: boolean }
  | { t: 'hit'; id: number; then?: Job }
  | { t: 'gather'; i: number; r: Res; back?: boolean }
  | { t: 'farm'; id: number }
  | { t: 'build'; id: number };
export interface Unit { id: number; o: number; k: UKind; x: number; y: number; hp: number; /** where it looks, an angle */ f: number; act: 'idle' | 'walk' | 'work' | 'fight'; cd: number; wait: number; scan: number; path?: number[]; job?: Job; carry?: Res; load: number; work: number; out?: boolean; /** how often the way to the work led nowhere */ miss?: number }
export interface Building { id: number; o: number; k: BKind; x: number; y: number; hp: number; built: boolean; prog: number; queue: UKind[]; qt: number; cd: number; rally?: { x: number; y: number }; /** the player has seen it */ seen?: boolean }
export interface Shot { x: number; y: number; tx: number; ty: number; t: number; T: number; id: number; dmg: number; o: number; high: number }
export interface Ev { t: 'die' | 'fall' | 'built' | 'trained' | 'hit' | 'shot' | 'alarm' | 'chop'; x: number; y: number; o: number }
export interface Game {
  seed: number; level: Level; time: number; next: number; end?: 'won' | 'lost';
  res: Record<Res, number>[]; units: Unit[]; builds: Building[]; shots: Shot[]; left: Record<number, number>;
  base: { x: number; y: number }[]; alarm: number; tick: number;
  ai: { size: number; at: number; clock: number; frac: number; /** when the next soldier may be trained */ sold: number };
  /** What the player has explored, packed for keeping. */
  seen?: string; ev: Ev[];
}
export interface Land { kind: Uint8Array; h: Float32Array; tone: Float32Array }
interface Live { land: Land; blk: Uint8Array; vis: Uint8Array; visAt: number }
const lives = new WeakMap<Game, Live>();

// ---------- the land ----------
const rnd = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise of several sizes, 0 to 1. */
export function fbm(x: number, y: number, s: number, oct = 4): number {
  let v = 0, a = 0.5, sum = 0;
  for (let o = 0; o < oct; o++) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const p = hash(xi, yi, s + o), q = hash(xi + 1, yi, s + o), r = hash(xi, yi + 1, s + o), t = hash(xi + 1, yi + 1, s + o);
    v += a * (p + (q - p) * ux + (r - p) * uy + (p - q - r + t) * ux * uy); sum += a; a *= 0.5; x *= 2.03; y *= 2.03;
  }
  return v / sum;
}
const lands = new Map<number, Land>();
/** The land of a seed. Both towns get the same land: it is the same seen from either corner. */
export function makeLand(seed: number): Land {
  const had = lands.get(seed); if (had) return had;
  const kind = new Uint8Array(N * N), h = new Float32Array(N * N), tone = new Float32Array(N * N);
  const sym = (x: number, y: number, f: number, s: number, oct = 4) => (fbm((x + 0.5) * f, (y + 0.5) * f, s, oct) + fbm((N - x - 0.5) * f, (N - y - 0.5) * f, s, oct)) / 2;
  const bases = basesOf();
  const pick = (i: number, s: number) => hash(Math.min(i, N * N - 1 - i), 7, seed + s);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, e = (sym(x, y, 0.05, seed) - 0.5) * 2.1 + 0.5, ridge = sym(x, y, 0.085, seed + 31, 3), wood = sym(x, y, 0.1, seed + 57, 3);
    const d = Math.min(...bases.map((b) => Math.hypot(x + 0.5 - b.x, y + 0.5 - b.y))), keep = Math.min(1, Math.max(0, (d - 7) / 6)), flat = keep * keep * (3 - 2 * keep);
    let v = e < 0.25 ? (e - 0.25) * 9 : (e - 0.25) * 7; v = v * flat + 0.9 * (1 - flat);
    const edge = Math.min(x, y, N - 1 - x, N - 1 - y); if (edge < 3 && v > -0.2) v = Math.max(v, 0.4);
    h[i] = v; tone[i] = pick(i, 3);
    kind[i] = v < 0 ? WATER : d > 9 && ridge > 0.63 && e > 0.52 ? ROCK : d > 7.2 && v > 0.25 && ((wood > 0.56 && pick(i, 1) < 0.82) || pick(i, 2) < 0.022) ? TREE : GRASS;
    if (kind[i] === ROCK) h[i] += (ridge - 0.63) * 22 + 0.6;
  }
  const put = (b: number, dx: number, dy: number, k: number) => { const s = b ? -1 : 1, x = Math.floor(bases[b].x) + (b ? -1 : 0) + dx * s, y = Math.floor(bases[b].y) + (b ? -1 : 0) + dy * s; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return; const i = y * N + x; kind[i] = k; h[i] = Math.max(h[i], 0.5); };
  for (const b of [0, 1]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { if (Math.hypot(dx, dy) <= 3.4 && hash(dx, dy, seed + 5) < 0.85) { put(b, 10 + dx, 5 + dy, TREE); put(b, -3 + dx, -12 + dy, TREE); } }
    for (const [dx, dy] of [[8, -6], [9, -6], [8, -7], [9, -7], [-11, 3], [-12, 3], [-11, 4], [-12, 4]]) put(b, dx, dy, GOLD);
    for (const [dx, dy] of [[-6, -5], [-7, -5], [-6, -6], [-5, -6], [-7, -6], [-5, -5]]) put(b, dx, dy, BERRY);
  }
  // Nobody may be shut off from the gold and the bushes of the own town: a lane leads to each of them.
  for (const b of [0, 1]) for (const [dx, dy] of [[8.5, -6.5], [-11.5, 3.5], [-6, -5.5]]) for (let t = 0; t <= 1; t += 0.02) {
    const s = b ? -1 : 1, x = Math.floor(bases[b].x + dx * s * t), y = Math.floor(bases[b].y + dy * s * t);
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const X = x + p, Y = y + q, i = Y * N + X; if (X < 1 || Y < 1 || X >= N - 1 || Y >= N - 1 || kind[i] === GOLD || kind[i] === BERRY) continue; if (kind[i] === ROCK) h[i] = 1.2; kind[i] = GRASS; h[i] = Math.max(h[i], 0.35); }
  }
  for (const [x, y] of [[47, 47], [48, 47], [47, 48], [48, 48], [30, 34], [31, 34], [30, 35], [65, 61], [64, 61], [65, 60], [70, 76], [71, 76], [25, 19], [24, 19]]) { const i = y * N + x; kind[i] = GOLD; h[i] = Math.max(h[i], 0.5); }
  // One town must be able to walk to the other: if not, a way is cut through water and rock.
  const open = (i: number) => kind[i] === GRASS, a = Math.floor(bases[0].y) * N + Math.floor(bases[0].x), z = Math.floor(bases[1].y) * N + Math.floor(bases[1].x);
  const reach = () => { const seen = new Uint8Array(N * N), q = [a]; seen[a] = 1; for (let n = 0; n < q.length; n++) { const i = q[n], x = i % N; for (const j of [i - N, i + N, x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1]) if (j >= 0 && j < N * N && !seen[j] && open(j)) { seen[j] = 1; q.push(j); } } return seen[z] === 1; };
  if (!reach()) for (let t = 0; t <= 1; t += 0.004) { const x = Math.round(bases[0].x + (bases[1].x - bases[0].x) * t), y = Math.round(bases[0].y + (bases[1].y - bases[0].y) * t); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const i = (y + dy) * N + x + dx; if (kind[i] !== GOLD) { if (kind[i] === ROCK) h[i] = 1.2; kind[i] = GRASS; h[i] = Math.max(h[i], 0.3); } } }
  const land = { kind, h, tone }; lands.set(seed, land); if (lands.size > 3) lands.delete(lands.keys().next().value!);
  return land;
}
function basesOf() { return [{ x: 18, y: N - 18 }, { x: N - 18, y: 18 }]; }
/** How high the ground is at a point, between the middles of the tiles. */
export function heightAt(land: Land, x: number, y: number): number {
  const fx = Math.min(N - 1.001, Math.max(0, x - 0.5)), fy = Math.min(N - 1.001, Math.max(0, y - 0.5)), xi = Math.floor(fx), yi = Math.floor(fy), u = fx - xi, v = fy - yi, i = yi * N + xi, h = land.h;
  return h[i] * (1 - u) * (1 - v) + h[i + 1] * u * (1 - v) + h[i + N] * (1 - u) * v + h[i + N + 1] * u * v;
}

// ---------- what a game is made of ----------
export const landOf = (g: Game): Land => live(g).land;
export const visOf = (g: Game): Uint8Array => live(g).vis;
/** What stands on a tile now: a tree that was cut is grass. */
export const tileOf = (g: Game, i: number): number => { const k = live(g).land.kind[i]; return k >= TREE && k <= BERRY && !(g.left[i] > 0) ? GRASS : k; };
export const sizeOf = (b: Building | BKind) => BUILDS[typeof b === 'string' ? b : b.k].size;
export const midOf = (b: Building) => ({ x: b.x + sizeOf(b) / 2, y: b.y + sizeOf(b) / 2 });
function live(g: Game): Live {
  let L = lives.get(g); if (L) return L;
  const land = makeLand(g.seed), blk = new Uint8Array(N * N), vis = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) { const k = land.kind[i]; blk[i] = k === WATER || k === ROCK || (k >= TREE && g.left[i] > 0) ? 1 : 0; }
  if (g.seen) { const s = atob(g.seen); for (let i = 0; i < N * N; i++) vis[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1; }
  L = { land, blk, vis, visAt: -1 }; lives.set(g, L);
  for (const b of g.builds) stamp(L, b, 1);
  look(g, L);
  return L;
}
function stamp(L: Live, b: Building, v: number) { if (b.k === 'farm') return; const s = sizeOf(b); for (let y = b.y; y < b.y + s; y++) for (let x = b.x; x < b.x + s; x++) L.blk[y * N + x] = v; }
export const wake = (g: Game) => { live(g); };
/** A copy that can be kept: with what the player has explored. */
export function keepable(g: Game): Game {
  const v = live(g).vis; let s = '';
  for (let i = 0; i < N * N; i += 8) { let c = 0; for (let b = 0; b < 8; b++) if (v[i + b]) c |= 1 << b; s += String.fromCharCode(c); }
  return { ...structuredClone({ ...g, ev: [] }), seen: btoa(s) };
}

export function newGame(level: Level, seed = Math.floor(Math.random() * 2 ** 31)): Game {
  const base = basesOf(), land = makeLand(seed), left: Record<number, number> = {};
  for (let i = 0; i < N * N; i++) if (STOCK[land.kind[i]]) left[i] = STOCK[land.kind[i]];
  const g: Game = { seed, level, time: 0, next: 1, res: [{ food: 200, wood: 200, gold: 100 }, { food: 200, wood: 200, gold: 100 }], units: [], builds: [], shots: [], left, base, alarm: -99, tick: 0, ai: { size: level === 'easy' ? 3 : level === 'medium' ? 5 : 6, at: level === 'easy' ? 540 : level === 'medium' ? 400 : 260, clock: 0, frac: 0, sold: 0 }, ev: [] };
  for (const o of [0, 1]) {
    const b = base[o]; g.builds.push({ id: g.next++, o, k: 'hall', x: Math.floor(b.x) - 2, y: Math.floor(b.y) - 2, hp: BUILDS.hall.hp, built: true, prog: 1, queue: [], qt: 0, cd: 0, seen: o === 0 });
    for (let n = 0; n < 4; n++) spawn(g, o, 'villager', b.x - 1.5 + n, b.y + (o ? -3.5 : 3.5));
  }
  live(g);
  return g;
}
function spawn(g: Game, o: number, k: UKind, x: number, y: number): Unit { const u: Unit = { id: g.next++, o, k, x, y, hp: UNITS[k].hp, f: o ? Math.PI : 0, act: 'idle', cd: 0, wait: 0, scan: Math.random() * 0.5, load: 0, work: 0 }; g.units.push(u); return u; }
export const popOf = (g: Game, o: number) => g.units.reduce((n, u) => n + (u.o === o ? 1 : 0), 0) + g.builds.reduce((n, b) => n + (b.o === o ? b.queue.length : 0), 0);
export const capOf = (g: Game, o: number) => Math.min(POP_MAX, g.builds.reduce((n, b) => n + (b.o === o && b.built ? BUILDS[b.k].pop : 0), 0));
export const afford = (g: Game, o: number, c: Cost) => (Object.keys(c) as Res[]).every((r) => g.res[o][r] >= c[r]!);
const pay = (g: Game, o: number, c: Cost) => { for (const r of Object.keys(c) as Res[]) g.res[o][r] -= c[r]!; };
export const costText = (c: Cost) => (Object.keys(c) as Res[]).map((r) => `${c[r]} ${r}`).join(', ');
export const unitOf = (g: Game, id: number) => g.units.find((u) => u.id === id);
export const buildOf = (g: Game, id: number) => g.builds.find((b) => b.id === id);
/** How far a point is from the walls of a building. */
export const gapTo = (b: Building, x: number, y: number) => { const s = sizeOf(b); return Math.hypot(Math.max(b.x - x, 0, x - b.x - s), Math.max(b.y - y, 0, y - b.y - s)); };

// ---------- ways ----------
const cost = new Float32Array(N * N), from = new Int32Array(N * N), mark = new Uint32Array(N * N), heapF = new Float32Array(N * N * 4), heapI = new Int32Array(N * N * 4);
let gen = 0;
/**
 * The way from a tile to the nearest tile that is within `reach` of a rectangle of tiles (0: inside it), as a list of
 * tiles. A step across a corner needs both sides free. With no way through, the way to the nearest point that can be
 * reached.
 */
function route(L: Live, sx: number, sy: number, x0: number, y0: number, x1: number, y1: number, reach: number): number[] {
  const blk = L.blk, start = sy * N + sx; gen++;
  const far = (x: number, y: number) => { const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1); return Math.max(dx, dy) + 0.41 * Math.min(dx, dy); };
  let n = 0, best = start, bestH = far(sx, sy), done = -1, tries = 0;
  const push = (i: number, f: number) => { let c = n++; while (c > 0) { const p = (c - 1) >> 1; if (heapF[p] <= f) break; heapF[c] = heapF[p]; heapI[c] = heapI[p]; c = p; } heapF[c] = f; heapI[c] = i; };
  const pop = () => { const top = heapI[0], f = heapF[--n], i = heapI[n]; let c = 0; for (;;) { let k = c * 2 + 1; if (k >= n) break; if (k + 1 < n && heapF[k + 1] < heapF[k]) k++; if (heapF[k] >= f) break; heapF[c] = heapF[k]; heapI[c] = heapI[k]; c = k; } heapF[c] = f; heapI[c] = i; return top; };
  cost[start] = 0; from[start] = -1; mark[start] = gen; push(start, bestH);
  while (n > 0 && tries++ < N * N * 3) {
    const i = pop(), x = i % N, y = (i - x) / N, c = cost[i], hh = far(x, y);
    const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1);
    if (Math.max(dx, dy) <= reach && (i === start || !blk[i])) { done = i; break; }
    if (hh < bestH) { bestH = hh; best = i; }
    for (let d = 0; d < 8; d++) {
      const ax = d < 3 ? -1 : d < 5 ? 0 : 1, ay = d === 0 || d === 3 || d === 5 ? -1 : d === 1 || d === 6 ? 0 : 1, X = x + ax, Y = y + ay;
      if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
      const j = Y * N + X; if (blk[j]) continue;
      if (ax && ay && (blk[y * N + X] || blk[Y * N + x])) continue;
      const nc = c + (ax && ay ? 1.41 : 1);
      if (mark[j] === gen && cost[j] <= nc) continue;
      if (n >= heapF.length - 1) continue;
      mark[j] = gen; cost[j] = nc; from[j] = i; push(j, nc + far(X, Y));
    }
  }
  const out: number[] = []; for (let i = done >= 0 ? done : best; i !== start && i >= 0; i = from[i]) out.push(i);
  return out.reverse();
}
/** Nothing stands between two points. */
function clear(L: Live, x0: number, y0: number, x1: number, y1: number): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.3);
  for (let s = 1; s <= n; s++) { const x = x0 + (x1 - x0) * s / n, y = y0 + (y1 - y0) * s / n; for (const [ox, oy] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if (L.blk[Math.floor(y + oy) * N + Math.floor(x + ox)]) return false; }
  return true;
}
/** The free tile nearest to a point. */
export function freeNear(g: Game, x: number, y: number, skip = 0): { x: number; y: number } {
  const L = live(g), cx = Math.floor(x), cy = Math.floor(y);
  for (let r = 0; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= N || Y >= N || L.blk[Y * N + X]) continue;
    if (skip-- <= 0) return { x: X + 0.5, y: Y + 0.5 };
  }
  return { x, y };
}
const tx = (u: { x: number }) => Math.min(N - 1, Math.max(0, Math.floor(u.x)));
const ty = (u: { y: number }) => Math.min(N - 1, Math.max(0, Math.floor(u.y)));
/** Finds the way. Somebody who is on the right tile already, but at its edge, first goes to its middle. */
function goTo(L: Live, u: Unit, x0: number, y0: number, x1: number, y1: number, reach: number) {
  u.path = route(L, tx(u), ty(u), x0, y0, x1, y1, reach);
  if (!u.path.length && Math.hypot(u.x - tx(u) - 0.5, u.y - ty(u) - 0.5) > 0.05) u.path.push(ty(u) * N + tx(u));
}
/** One step along the way. True when the way is at its end. */
function walk(L: Live, u: Unit, dt: number): boolean {
  const p = u.path; if (!p || !p.length) return true;
  // A corner that can be cut is cut, so that nobody walks in steps.
  while (p.length > 1 && clear(L, u.x, u.y, (p[1] % N) + 0.5, Math.floor(p[1] / N) + 0.5)) p.shift();
  if (L.blk[p[0]]) { u.path = undefined; return true; }
  const X = (p[0] % N) + 0.5, Y = Math.floor(p[0] / N) + 0.5, d = Math.hypot(X - u.x, Y - u.y), s = UNITS[u.k].speed * dt;
  if (d <= s) { u.x = X; u.y = Y; p.shift(); } else { u.x += (X - u.x) / d * s; u.y += (Y - u.y) / d * s; u.f = Math.atan2(X - u.x, Y - u.y); }
  u.act = 'walk';
  return !p.length;
}

// ---------- orders ----------
export type Target = { x: number; y: number; unit?: number; build?: number; tile?: number };
/** What is under a point, for an order or a choice: a unit first, then a building, then what grows there. */
export function whatAt(g: Game, x: number, y: number, pad = 0.55): Target {
  let unit: Unit | undefined, best = pad;
  const vis = live(g).vis;
  for (const u of g.units) { if (u.o && vis[ty(u) * N + tx(u)] < 2) continue; const d = Math.hypot(u.x - x, u.y - y); if (d < best) { best = d; unit = u; } }
  if (unit) return { x, y, unit: unit.id };
  const b = g.builds.find((q) => (q.o === 0 || q.seen) && gapTo(q, x, y) === 0); if (b) return { x, y, build: b.id };
  const i = Math.floor(y) * N + Math.floor(x); if (x >= 0 && y >= 0 && x < N && y < N && tileOf(g, i) >= TREE && tileOf(g, i) <= BERRY) return { x, y, tile: i };
  return { x, y };
}
/** An order of the player, or of the computer, to some units. Says what they will do, for the sound and the mark. */
export function order(g: Game, ids: number[], t: Target, o = 0): 'move' | 'hit' | 'gather' | 'build' | 'farm' | '' {
  const L = live(g), us = ids.map((id) => unitOf(g, id)).filter((u): u is Unit => !!u && u.o === o); if (!us.length) return '';
  const foe = t.unit !== undefined ? unitOf(g, t.unit) : undefined, b = t.build !== undefined ? buildOf(g, t.build) : undefined;
  let said: ReturnType<typeof order> = '', n = 0;
  for (const u of us) {
    u.path = undefined; u.wait = 0; u.out = false;
    if (foe && foe.o !== o) { u.job = { t: 'hit', id: foe.id }; said = 'hit'; }
    else if (b && b.o !== o) { u.job = { t: 'hit', id: b.id }; said = 'hit'; }
    else if (b && u.k === 'villager' && (!b.built || b.hp < BUILDS[b.k].hp)) { u.job = { t: 'build', id: b.id }; said = 'build'; }
    else if (b && u.k === 'villager' && b.k === 'farm') { u.job = farmFree(g, b, u) ? { t: 'farm', id: b.id } : { t: 'move', x: b.x + 1.5, y: b.y + 1.5 }; said = 'farm'; }
    else if (b && u.k === 'villager' && b.k === 'hall' && u.load) { u.job = { t: 'gather', i: -1, r: u.carry!, back: true }; said = 'move'; }
    else if (t.tile !== undefined && u.k === 'villager' && RES_OF[tileOf(g, t.tile)]) { const r = RES_OF[tileOf(g, t.tile)]; if (u.carry !== r) u.load = 0; u.job = { t: 'gather', i: t.tile, r }; said = 'gather'; }
    else { const p = freeNear(g, t.x, t.y, n++); u.job = { t: 'move', x: p.x, y: p.y }; said ||= 'move'; }
  }
  void L;
  return said;
}
const farmFree = (g: Game, b: Building, me?: Unit) => b.built && !g.units.some((u) => u !== me && u.job?.t === 'farm' && u.job.id === b.id);
/** Whether a building may stand with its corner on a tile. */
export function canPlace(g: Game, o: number, k: BKind, x: number, y: number): boolean {
  const L = live(g), s = sizeOf(k);
  if (x < 1 || y < 1 || x + s > N - 1 || y + s > N - 1) return false;
  for (let Y = y; Y < y + s; Y++) for (let X = x; X < x + s; X++) { const i = Y * N + X; if (L.blk[i] || L.land.h[i] < 0.12 || (o === 0 && !L.vis[i])) return false; }
  return !g.builds.some((b) => b.x < x + s && x < b.x + sizeOf(b) && b.y < y + s && y < b.y + sizeOf(b));
}
/** Begins a building and sends the builders. */
export function place(g: Game, o: number, k: BKind, x: number, y: number, ids: number[]): Building | undefined {
  if (!canPlace(g, o, k, x, y) || !afford(g, o, BUILDS[k].cost)) return undefined;
  pay(g, o, BUILDS[k].cost);
  const b: Building = { id: g.next++, o, k, x, y, hp: BUILDS[k].hp * 0.1, built: false, prog: 0, queue: [], qt: 0, cd: 0, seen: o === 0 };
  g.builds.push(b); stamp(live(g), b, 1);
  for (const id of ids) { const u = unitOf(g, id); if (u && u.o === o && u.k === 'villager') { u.job = { t: 'build', id: b.id }; u.path = undefined; u.wait = 0; } }
  return b;
}
/** Why a building cannot train somebody now, or '' when it does. */
export function train(g: Game, id: number, k: UKind): '' | 'cost' | 'room' | 'full' | 'no' {
  const b = buildOf(g, id); if (!b || !b.built || !TRAINS[b.k]?.includes(k)) return 'no';
  if (b.queue.length >= QUEUE) return 'full';
  if (!afford(g, b.o, UNITS[k].cost)) return 'cost';
  if (popOf(g, b.o) >= capOf(g, b.o)) return 'room';
  pay(g, b.o, UNITS[k].cost); b.queue.push(k);
  return '';
}
/** The nearest tile with something of a kind to gather. */
export function nearestRes(g: Game, r: Res, x: number, y: number, far = 14): number {
  const K = KIND_OF[r], land = live(g).land, cx = Math.floor(x), cy = Math.floor(y); let best = -1, bd = far + 1;
  for (let Y = Math.max(0, cy - far); Y <= Math.min(N - 1, cy + far); Y++) for (let X = Math.max(0, cx - far); X <= Math.min(N - 1, cx + far); X++) {
    const i = Y * N + X; if (land.kind[i] !== K || !(g.left[i] > 0)) continue;
    const d = Math.hypot(X + 0.5 - x, Y + 0.5 - y); if (d < bd) { bd = d; best = i; }
  }
  return best;
}
/** Villagers of an owner with nothing to do. */
export const idlers = (g: Game, o = 0) => g.units.filter((u) => u.o === o && u.k === 'villager' && !u.job);

// ---------- time ----------
const STEP = 0.05;
/** Lets time pass. The window calls it with what the clock says; the game goes on in steps of a twentieth second. */
export function run(g: Game, dt: number): void { g.tick += Math.min(dt, 0.25); while (g.tick >= STEP && !g.end) { g.tick -= STEP; step(g, STEP); } }
function ev(g: Game, t: Ev['t'], x: number, y: number, o: number) { if (g.ev.length < 60) g.ev.push({ t, x, y, o }); }
function hurt(g: Game, L: Live, id: number, dmg: number, by?: Unit | Building) {
  const u = unitOf(g, id);
  if (u) {
    u.hp -= dmg; ev(g, 'hit', u.x, u.y, u.o);
    if (u.o === 0 && g.time - g.alarm > 12) { g.alarm = g.time; ev(g, 'alarm', u.x, u.y, 0); }
    if (u.hp <= 0) { g.units.splice(g.units.indexOf(u), 1); ev(g, 'die', u.x, u.y, u.o); return; }
    if (by && 'act' in by && u.k !== 'villager' && (!u.job || (u.job.t === 'move' && u.job.march))) u.job = { t: 'hit', id: by.id, then: u.job };
    return;
  }
  const b = buildOf(g, id); if (!b) return;
  b.hp -= dmg; const m = midOf(b);
  if (b.o === 0 && g.time - g.alarm > 12) { g.alarm = g.time; ev(g, 'alarm', m.x, m.y, 0); }
  if (b.hp <= 0) {
    g.builds.splice(g.builds.indexOf(b), 1); stamp(L, b, 0); ev(g, 'fall', m.x, m.y, b.o);
    if (b.k === 'hall' && !g.builds.some((q) => q.o === b.o && q.k === 'hall')) g.end = b.o === 0 ? 'lost' : 'won';
  }
}
/** The nearest foe of a unit or tower within a distance: people first, then buildings if asked. */
function foeNear(g: Game, o: number, x: number, y: number, far: number, walls: boolean): number {
  let best = -1, bd = far;
  for (const u of g.units) if (u.o !== o) { const d = Math.hypot(u.x - x, u.y - y); if (d < bd) { bd = d; best = u.id; } }
  if (best < 0 && walls) for (const b of g.builds) if (b.o !== o) { const d = gapTo(b, x, y); if (d < bd) { bd = d; best = b.id; } }
  return best;
}
function unitStep(g: Game, L: Live, u: Unit, dt: number) {
  const S = UNITS[u.k], rate = u.o ? (g.level === 'easy' ? 0.7 : g.level === 'medium' ? 0.9 : 1.15) : 1;
  u.cd = Math.max(0, u.cd - dt); u.scan -= dt;
  if (u.wait > 0) { u.wait -= dt; u.act = 'idle'; return; }
  const soldier = u.k !== 'villager', j = u.job;
  if (soldier && u.scan <= 0 && (!j || (j.t === 'move' && j.march))) {
    u.scan = 0.5; const id = foeNear(g, u.o, u.x, u.y, S.sight, !!j);
    if (id >= 0) { u.job = { t: 'hit', id, then: j }; u.path = undefined; return; }
  }
  if (!j) { u.act = 'idle'; return; }
  const near = (x0: number, y0: number, x1: number, y1: number, reach: number, ok: number) => {
    const d = Math.hypot(Math.max(x0 - u.x, 0, u.x - x1 - 1), Math.max(y0 - u.y, 0, u.y - y1 - 1));
    if (d <= ok) { u.path = undefined; return true; }
    if (!u.path) { goTo(L, u, x0, y0, x1, y1, reach); if (!u.path!.length) { u.path = undefined; u.wait = 0.6; return false; } }
    if (walk(L, u, dt)) { u.path = undefined; const d2 = Math.hypot(Math.max(x0 - u.x, 0, u.x - x1 - 1), Math.max(y0 - u.y, 0, u.y - y1 - 1)); if (d2 > ok) u.wait = 0.4; }
    return false;
  };
  const face = (x: number, y: number) => { u.f = Math.atan2(x - u.x, y - u.y); };
  switch (j.t) {
    case 'move': {
      const X = Math.floor(j.x), Y = Math.floor(j.y);
      if (!u.path) { if (Math.hypot(j.x - u.x, j.y - u.y) < 0.3) { u.job = undefined; u.act = 'idle'; break; } goTo(L, u, X, Y, X, Y, 0); if (!u.path!.length) { u.job = undefined; u.path = undefined; break; } }
      if (walk(L, u, dt)) { u.job = undefined; u.path = undefined; u.act = 'idle'; }
      break;
    }
    case 'hit': {
      const foe = unitOf(g, j.id), b = foe ? undefined : buildOf(g, j.id);
      if ((!foe && !b) || (foe ?? b)!.o === u.o) { u.job = j.then; u.path = undefined; u.act = 'idle'; break; }
      const d = foe ? Math.hypot(foe.x - u.x, foe.y - u.y) : gapTo(b!, u.x, u.y), fx = foe ? foe.x : midOf(b!).x, fy = foe ? foe.y : midOf(b!).y;
      if (d <= S.range + 0.25) {
        u.path = undefined; u.act = 'fight'; face(fx, fy);
        if (u.cd <= 0) {
          u.cd = S.cd; u.work = 0;
          const dmg = S.atk * (b ? (u.k === 'archer' ? 0.35 : u.k === 'villager' ? 0.5 : 0.7) : 1);
          if (S.range > 2) { g.shots.push({ x: u.x, y: u.y, tx: fx, ty: fy, t: 0, T: Math.max(0.15, d / 14), id: j.id, dmg, o: u.o, high: 1.3 }); ev(g, 'shot', u.x, u.y, u.o); }
          else hurt(g, L, j.id, dmg, u);
        }
      } else {
        // The way is looked for again now and then, because the other one walks too.
        if (u.scan <= 0 || !u.path) { u.scan = 0.7; if (foe) goTo(L, u, tx(foe), ty(foe), tx(foe), ty(foe), S.range > 2 ? 3 : 0); else goTo(L, u, b!.x, b!.y, b!.x + sizeOf(b!) - 1, b!.y + sizeOf(b!) - 1, 1); if (!u.path!.length) { u.path = undefined; u.wait = 0.5; break; } }
        if (walk(L, u, dt)) u.path = undefined;
      }
      break;
    }
    case 'gather': {
      if (j.back) {
        let hall: Building | undefined, hd = 1e9; for (const b of g.builds) if (b.o === u.o && b.k === 'hall' && b.built) { const d = gapTo(b, u.x, u.y); if (d < hd) { hd = d; hall = b; } }
        if (!hall) { u.job = undefined; break; }
        if (near(hall.x, hall.y, hall.x + 3, hall.y + 3, 1, 1.25)) {
          if (u.carry) { let n = u.load * rate; if (u.o) { g.ai.frac += n % 1; n = Math.floor(n); if (g.ai.frac >= 1) { n++; g.ai.frac--; } } g.res[u.o][u.carry] += n; }
          u.load = 0; j.back = false;
          if (j.i < 0 || !(g.left[j.i] > 0)) { const i = nearestRes(g, j.r, j.i < 0 ? u.x : (j.i % N) + 0.5, j.i < 0 ? u.y : Math.floor(j.i / N) + 0.5); if (i < 0) u.job = undefined; else j.i = i; }
        }
        break;
      }
      if (j.i < 0 || !(g.left[j.i] > 0)) { const i = j.i < 0 ? -1 : nearestRes(g, j.r, (j.i % N) + 0.5, Math.floor(j.i / N) + 0.5); if (i >= 0) { j.i = i; u.path = undefined; } else if (u.load) j.back = true; else u.job = undefined; break; }
      const X = j.i % N, Y = (j.i - X) / N;
      if (near(X, Y, X, Y, 1, 0.75)) {
        u.miss = 0; u.act = 'work'; face(X + 0.5, Y + 0.5); u.carry = j.r; u.work += dt;
        if (u.work >= PACE[j.r]) {
          u.work = 0; u.load++; g.left[j.i]--; if (j.r !== 'food' && u.o === 0 && L.vis[j.i] === 2) ev(g, 'chop', u.x, u.y, 0);
          if (g.left[j.i] <= 0) { delete g.left[j.i]; L.blk[j.i] = 0; }
          if (u.load >= CARRY) { j.back = true; u.path = undefined; }
        }
      } else if (!u.path && u.wait > 0) {
        // It cannot be reached, a tree deep in the wood for instance: take what is nearest to here, or give up.
        const i = nearestRes(g, j.r, u.x, u.y, 8); u.miss = (u.miss ?? 0) + 1;
        if (u.miss > 4) { u.miss = 0; u.job = undefined; } else if (i >= 0) j.i = i;
      }
      break;
    }
    case 'farm': {
      const b = buildOf(g, j.id); if (!b || !b.built || !farmFree(g, b, u)) { u.job = undefined; break; }
      if (near(b.x + 1, b.y + 1, b.x + 1, b.y + 1, 0, 0.9)) { u.act = 'work'; u.f += dt * 0.5; u.work += dt * rate; if (u.work >= FARM_S) { u.work -= FARM_S; g.res[u.o].food++; } }
      break;
    }
    case 'build': {
      const b = buildOf(g, j.id); if (!b || b.o !== u.o || (b.built && b.hp >= BUILDS[b.k].hp)) { u.job = b?.k === 'farm' && b.built && u.o === b.o && farmFree(g, b, u) ? { t: 'farm', id: b.id } : undefined; u.path = undefined; break; }
      const s = sizeOf(b), farm = b.k === 'farm';
      if (near(b.x, b.y, b.x + s - 1, b.y + s - 1, farm ? 0 : 1, farm ? 0.2 : 1.2)) {
        const T = BUILDS[b.k]; u.act = 'work'; face(b.x + s / 2, b.y + s / 2); u.work += dt; if (u.work > 0.7) { u.work = 0; if (u.o === 0) ev(g, 'chop', u.x, u.y, 0); }
        if (!b.built) { b.prog = Math.min(1, b.prog + dt / T.time); b.hp = Math.min(T.hp, b.hp + T.hp * 0.9 * dt / T.time); if (b.prog >= 1) { b.built = true; ev(g, 'built', b.x + s / 2, b.y + s / 2, b.o); } }
        else b.hp = Math.min(T.hp, b.hp + dt * 12);
      }
      break;
    }
  }
}
function buildStep(g: Game, L: Live, b: Building, dt: number) {
  if (!b.built) return;
  if (b.queue.length) {
    b.qt += dt;
    if (b.qt >= UNITS[b.queue[0]].time) {
      const s = sizeOf(b), m = midOf(b), aim = b.rally ?? { x: m.x, y: b.y + (b.o ? -1 : s + 1) }, p = freeNear(g, m.x + Math.sign(aim.x - m.x) * (s / 2 + 0.5), m.y + Math.sign(aim.y - m.y || 1) * (s / 2 + 0.5));
      const u = spawn(g, b.o, b.queue.shift()!, p.x, p.y); b.qt = 0; ev(g, 'trained', p.x, p.y, b.o);
      if (b.rally) { const t = whatAt(g, b.rally.x, b.rally.y, 0); order(g, [u.id], t.tile !== undefined ? t : { x: b.rally.x, y: b.rally.y }, b.o); }
    }
  } else b.qt = 0;
  if (b.k === 'tower') {
    b.cd -= dt;
    if (b.cd <= 0) { const m = midOf(b), id = foeNear(g, b.o, m.x, m.y, TOWER.range, false); b.cd = id < 0 ? 0.4 : TOWER.cd; if (id >= 0) { const f = unitOf(g, id)!; g.shots.push({ x: m.x, y: m.y, tx: f.x, ty: f.y, t: 0, T: Math.max(0.2, Math.hypot(f.x - m.x, f.y - m.y) / 15), id, dmg: TOWER.atk, o: b.o, high: 4.6 }); ev(g, 'shot', m.x, m.y, b.o); } }
  }
}
/** What the player sees: everything near the player's own people and houses. What was seen once stays known. */
function look(g: Game, L: Live) {
  const v = L.vis; for (let i = 0; i < v.length; i++) if (v[i] === 2) v[i] = 1;
  const ring = (cx: number, cy: number, r: number) => { const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(N - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(N - 1, Math.ceil(cy + r)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) v[y * N + x] = 2; };
  for (const u of g.units) if (u.o === 0) ring(u.x, u.y, UNITS[u.k].sight);
  for (const b of g.builds) if (b.o === 0) { const m = midOf(b); ring(m.x, m.y, b.k === 'tower' ? 10 : 7); }
  for (const b of g.builds) if (b.o && !b.seen) { const m = midOf(b); if (v[Math.floor(m.y) * N + Math.floor(m.x)] === 2) b.seen = true; }
  L.visAt = g.time;
}
function step(g: Game, dt: number) {
  const L = live(g); g.time += dt;
  for (const u of [...g.units]) if (u.hp > 0) unitStep(g, L, u, dt);
  for (const b of [...g.builds]) buildStep(g, L, b, dt);
  for (let i = g.shots.length - 1; i >= 0; i--) { const s = g.shots[i]; s.t += dt; const f = unitOf(g, s.id); if (f) { s.tx = f.x; s.ty = f.y; } if (s.t >= s.T) { g.shots.splice(i, 1); hurt(g, L, s.id, s.dmg, g.units.find((u) => u.o === s.o && Math.hypot(u.x - s.x, u.y - s.y) < 0.6)); } }
  // Nobody stands inside another, and nobody inside a wall.
  const us = g.units;
  for (let a = 0; a < us.length; a++) {
    const u = us[a];
    for (let b = a + 1; b < us.length; b++) { const w = us[b], dx = w.x - u.x, dy = w.y - u.y, d2 = dx * dx + dy * dy; if (d2 < 0.2 && d2 > 1e-6) { const d = Math.sqrt(d2), p = (0.45 - d) * 0.25, ox = dx / d * p, oy = dy / d * p; if (u.act !== 'work' && !L.blk[Math.floor(u.y - oy) * N + Math.floor(u.x - ox)]) { u.x -= ox; u.y -= oy; } if (w.act !== 'work' && !L.blk[Math.floor(w.y + oy) * N + Math.floor(w.x + ox)]) { w.x += ox; w.y += oy; } } else if (d2 <= 1e-6) { w.x += 0.05 * (b % 2 ? 1 : -1); w.y += 0.04; } }
    if (L.blk[ty(u) * N + tx(u)]) { const p = freeNear(g, u.x, u.y), d = Math.hypot(p.x - u.x, p.y - u.y) || 1; u.x += (p.x - u.x) / d * Math.min(d, 4 * dt); u.y += (p.y - u.y) / d * Math.min(d, 4 * dt); u.path = undefined; }
    u.x = Math.min(N - 0.6, Math.max(0.6, u.x)); u.y = Math.min(N - 0.6, Math.max(0.6, u.y));
  }
  if (g.time - L.visAt >= 0.3) look(g, L);
  g.ai.clock -= dt; if (g.ai.clock <= 0) { g.ai.clock = 1; think(g, L); }
}

// ---------- the computer's town ----------
/** Where the computer may put a building: the free place nearest to its hall, with room to walk around it. */
function siteFor(g: Game, o: number, k: BKind): { x: number; y: number } | undefined {
  const L = live(g), c = g.base[o], s = sizeOf(k);
  const room = (x: number, y: number) => { for (let Y = y - 1; Y <= y + s; Y++) for (let X = x - 1; X <= x + s; X++) { if (X < 0 || Y < 0 || X >= N || Y >= N) return false; const i = Y * N + X; if (L.blk[i] && L.land.kind[i] === GRASS) return false; if (g.builds.some((b) => b.k === 'farm' && gapTo(b, X + 0.5, Y + 0.5) === 0)) return false; } return canPlace(g, o, k, x, y); };
  for (let r = 4; r < 16; r++) for (let n = 0; n < 40; n++) { const a = hash(n, r, g.seed + g.builds.length) * 6.283, x = Math.round(c.x + Math.cos(a) * r - s / 2), y = Math.round(c.y + Math.sin(a) * r - s / 2); if (room(x, y)) return { x, y }; }
  return undefined;
}
function think(g: Game, L: Live) {
  const o = 1, me = g.res[o], hall = g.builds.find((b) => b.o === o && b.k === 'hall'); if (!hall) return;
  const lvl = LEVELS.indexOf(g.level), home = midOf(hall);
  const vill = g.units.filter((u) => u.o === o && u.k === 'villager'), army = g.units.filter((u) => u.o === o && u.k !== 'villager');
  const mine = g.builds.filter((b) => b.o === o), count = (k: BKind) => mine.filter((b) => b.k === k).length, rising = mine.some((b) => !b.built);
  const pop = popOf(g, o), cap = capOf(g, o), barracks = mine.find((b) => b.k === 'barracks' && b.built);
  // Somebody at the gates: everybody who is at home goes for them, and the villagers under attack help.
  let threat = -1, td = 14; for (const u of g.units) if (u.o !== o) { const d = Math.min(...mine.map((b) => gapTo(b, u.x, u.y))); if (d < td) { td = d; threat = u.id; } }
  if (threat >= 0) for (const u of army) if (!u.out && u.job?.t !== 'hit') { u.job = { t: 'hit', id: threat }; u.path = undefined; }
  // Work for idle hands. Food first, then wood, then gold once soldiers are wanted.
  const doing = (r: Res) => vill.filter((u) => (u.job?.t === 'gather' && u.job.r === r) || (r === 'food' && u.job?.t === 'farm')).length;
  const want: Record<Res, number> = barracks || count('barracks') ? { food: 0.42, wood: 0.3, gold: 0.28 } : { food: 0.55, wood: 0.45, gold: 0 };
  for (const u of vill) {
    if (u.job) continue;
    const order3 = (['food', 'wood', 'gold'] as Res[]).filter((r) => want[r] > 0).sort((a, b) => doing(a) / want[a] - doing(b) / want[b]);
    for (const r of order3) {
      if (r === 'food') { const f = mine.find((b) => b.k === 'farm' && farmFree(g, b)); if (f) { u.job = { t: 'farm', id: f.id }; break; } }
      const i = nearestRes(g, r, home.x, home.y, r === 'food' ? 16 : 26); if (i >= 0) { u.job = { t: 'gather', i, r }; break; }
    }
    u.path = undefined;
  }
  const builder = () => vill.find((u) => u.job?.t === 'gather' && u.job.r === 'wood') ?? vill.find((u) => u.job?.t !== 'build');
  const raise = (k: BKind) => { const at = siteFor(g, o, k), w = builder(); if (at && w) place(g, o, k, at.x, at.y, [w.id]); };
  const cost1 = (k: BKind) => afford(g, o, BUILDS[k].cost);
  // Somebody whose building is not finished goes back to it.
  for (const b of mine) if (!b.built && !vill.some((u) => u.job?.t === 'build' && u.job.id === b.id)) { const w = builder(); if (w) { w.job = { t: 'build', id: b.id }; w.path = undefined; } }
  if (!rising) {
    if (cap < POP_MAX && cap - pop <= 2 && cost1('house')) raise('house');
    else if (!count('barracks') && vill.length >= 6 && cost1('barracks')) raise('barracks');
    else if (count('farm') < 3 + lvl * 2 && vill.length >= 7 && me.wood >= 60 + (count('barracks') ? 0 : 120) && (nearestRes(g, 'food', home.x, home.y, 16) < 0 || doing('food') > count('farm') + 3)) raise('farm');
    else if (lvl > 0 && barracks && count('tower') < lvl && g.time > 260 && cost1('tower') && me.wood > 150) raise('tower');
    else if (lvl === 2 && barracks && count('barracks') < 2 && g.time > 420 && me.wood > 220) raise('barracks');
  }
  const villWant = [9, 13, 18][lvl];
  if (vill.length + hall.queue.length < villWant && hall.queue.length < 2 && me.food >= 50 && (me.food >= 110 || !barracks)) train(g, hall.id, 'villager');
  for (const b of mine) if (b.k === 'barracks' && b.built && b.queue.length < 1 && g.time >= (g.ai.sold || 0) && army.length < [9, 20, 40][lvl]) {
    const n = army.length + g.next;
    const k: UKind = n % 4 === 3 && me.food >= 90 && me.gold >= 60 ? 'knight' : n % 2 ? 'archer' : 'sword';
    if (!train(g, b.id, k) || !train(g, b.id, k === 'sword' ? 'archer' : 'sword')) g.ai.sold = g.time + [52, 38, 18][lvl];
  }
  // The attack: when enough soldiers stand at home and the time has come, they all go.
  const atHome = army.filter((u) => !u.out), foeHall = g.builds.find((b) => b.o === 0 && b.k === 'hall');
  if (foeHall && g.time >= g.ai.at && atHome.length >= g.ai.size) {
    const m = midOf(foeHall); let n = 0;
    for (const u of atHome.slice(0, g.ai.size + 2)) { const p = freeNear(g, m.x, m.y + 4, n++); u.out = true; u.job = { t: 'move', x: p.x, y: p.y, march: true }; u.path = undefined; }
    g.ai.size = Math.min(22, g.ai.size + 1 + lvl); g.ai.at = g.time + [190, 140, 100][lvl];
  }
  for (const u of army) if (u.out && !u.job) { const id = foeNear(g, o, u.x, u.y, 200, true); if (id >= 0) u.job = { t: 'hit', id }; else u.out = false; }
  for (const u of army) if (!u.out && !u.job && Math.hypot(u.x - home.x, u.y - home.y) > 9) { const p = freeNear(g, home.x + (hash(u.id, 1, 2) - 0.5) * 8, home.y + 5 * (hash(u.id, 3, 4) - 0.2)); u.job = { t: 'move', x: p.x, y: p.y }; }
  void L;
}

// ---------- the end, and what is kept ----------
/** Points for a won game: the sooner, the more. */
export const SCORE_MAX = 3600;
export const score = (g: Game) => (g.end === 'won' ? Math.max(100, SCORE_MAX - Math.floor(g.time)) : 0);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export interface Kept { level: Level; best: Partial<Record<Level, number>>; game?: Game }
const KEY = 'empires';
const fin = (...v: unknown[]) => v.every((x) => typeof x === 'number' && Number.isFinite(x));
const onLand = (x: unknown, y: unknown) => fin(x, y) && (x as number) >= 0 && (y as number) >= 0 && (x as number) < N && (y as number) < N;
function jobOk(j: Job | undefined, deep = 0): boolean {
  if (j === undefined) return true; if (!j || typeof j !== 'object' || deep > 4) return false;
  return j.t === 'move' ? onLand(j.x, j.y) : j.t === 'hit' ? fin(j.id) && jobOk(j.then, deep + 1) : j.t === 'gather' ? Number.isInteger(j.i) && j.i >= -1 && j.i < N * N && Object.hasOwn(KIND_OF, j.r) : j.t === 'farm' || j.t === 'build' ? fin(j.id) : false;
}
function readGame(q: Game): Game | undefined {
  if (typeof q !== 'object' || q.end || !LEVELS.includes(q.level) || !Number.isInteger(q.seed) || !fin(q.time, q.next, q.alarm, q.ai?.size, q.ai?.at, q.ai?.frac) || q.time < 0) return undefined;
  if (!Array.isArray(q.units) || !Array.isArray(q.builds) || q.units.length > 200 || q.builds.length > 200 || !q.left || typeof q.left !== 'object') return undefined;
  if (q.res?.length !== 2 || !q.res.every((r) => fin(r.food, r.wood, r.gold) && Math.min(r.food, r.wood, r.gold) >= 0)) return undefined;
  if (!q.units.every((u) => Object.hasOwn(UNITS, u.k) && (u.o === 0 || u.o === 1) && onLand(u.x, u.y) && fin(u.id, u.hp, u.f, u.cd, u.wait, u.scan, u.load, u.work) && jobOk(u.job) && (u.carry === undefined || Object.hasOwn(KIND_OF, u.carry)))) return undefined;
  if (!q.builds.every((b) => Object.hasOwn(BUILDS, b.k) && (b.o === 0 || b.o === 1) && Number.isInteger(b.x) && Number.isInteger(b.y) && b.x >= 0 && b.y >= 0 && b.x + BUILDS[b.k].size <= N && b.y + BUILDS[b.k].size <= N && fin(b.id, b.hp, b.prog, b.qt, b.cd) && Array.isArray(b.queue) && b.queue.length <= QUEUE && b.queue.every((k) => TRAINS[b.k]?.includes(k)) && (!b.rally || onLand(b.rally.x, b.rally.y)))) return undefined;
  if (![0, 1].every((o) => q.builds.some((b) => b.o === o && b.k === 'hall'))) return undefined;
  const land = makeLand(q.seed), left: Record<number, number> = {};
  for (let i = 0; i < N * N; i++) { const v = q.left[i], top = STOCK[land.kind[i]]; if (top && fin(v) && v > 0) left[i] = Math.min(top, Math.floor(v)); }
  const g: Game = { ...q, left, ev: [], shots: [], tick: 0, base: basesOf(), units: q.units.map((u) => ({ ...u, path: undefined })), ai: { size: q.ai.size, at: q.ai.at, frac: q.ai.frac, clock: 0, sold: fin(q.ai.sold) ? q.ai.sold : 0 }, seen: typeof q.seen === 'string' && q.seen.length >= Math.ceil(N * N / 24) * 4 ? q.seen : undefined };
  wake(g); return g;
}
export async function loadEmpires(): Promise<Kept> {
  const k = await secureGet<Kept>(KEY).catch(() => undefined), out: Kept = { level: 'easy', best: {} };
  if (!k || typeof k !== 'object') return out;
  if (LEVELS.includes(k.level)) out.level = k.level;
  for (const l of LEVELS) { const v = Number(k.best?.[l]); if (v > 0 && v <= SCORE_MAX) out.best[l] = Math.floor(v); }
  // The game may come from another device, so it is read as something from outside: what is not whole is dropped.
  try { const g = k.game && readGame(k.game); if (g) out.game = g; } catch { /* a game that cannot be read is dropped */ }
  return out;
}
export const saveEmpires = (k: Kept) => secureSet(KEY, k);
