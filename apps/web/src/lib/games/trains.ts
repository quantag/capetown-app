// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { seeded } from './duel';

/**
 * Trains: CapeTown's own railway game for one player. A town in the top left corner, a town in the bottom right one,
 * and nothing between them. The player picks a piece of rail, puts it on a square, and has to join the towns before
 * the first engines leave. Then trains keep coming from both sides, each to the town of its own colour: the player
 * throws the switches so that they pass each other, and goes on laying track, because more towns open and the trains
 * come closer together. Trains that meet cost a heart; the last heart ends the game. The result is how many seconds
 * it lasted.
 *
 * The land and every train come from the game's seed and from nothing the player does, so the same seed gives
 * everybody the same trains. Nothing leaves the device: the best results and the running games are kept in the
 * encrypted local store.
 */
export type Mode = 'easy' | 'medium' | 'hard';
export const MODES: { id: Mode; name: string }[] = [{ id: 'easy', name: 'Easy' }, { id: 'medium', name: 'Medium' }, { id: 'hard', name: 'Hard' }];
export const W = 10, H = 7;
export const STEP = 1 / 60;
export const SCORE_MAX = 100_000;

interface Tuning {
  hearts: number;
  /** Seconds to build before the first trains leave. */
  build: number;
  /** Squares a second at the start. */
  speed: number;
  /** Seconds between two waves of trains: at the start, the least, and how much each wave takes off. */
  gap: number; least: number; less: number;
  /** Seconds a train waits when it is stopped by hand (0: trains cannot be stopped), and where the rails end. */
  hold: number; wait: number;
  /** When the third, fourth, fifth and sixth town open. */
  opens: number[];
  /** The share of the free squares that is woods and rocks. */
  wild: number;
}
export const TUNING: Record<Mode, Tuning> = {
  easy: { hearts: 3, build: 100, speed: 0.62, gap: 38, least: 11, less: 1.5, hold: 12, wait: 12, opens: [120, 240, 360, 480], wild: 0.14 },
  medium: { hearts: 2, build: 75, speed: 0.85, gap: 31, least: 7, less: 1.5, hold: 8, wait: 5, opens: [70, 140, 220, 300], wild: 0.24 },
  hard: { hearts: 1, build: 55, speed: 1, gap: 27, least: 5, less: 1.5, hold: 0, wait: 0, opens: [45, 90, 140, 200], wild: 0.32 },
};

// ---- Rails ----
/** Sides of a square: 0 north, 1 east, 2 south, 3 west. */
export type Side = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export const opp = (s: number) => (s + 2) % 4;
/**
 * What lies on a square, as one number: 0 nothing, 1 to 6 a rail between two sides (PAIRS), 7 two rails that cross,
 * 8 to 31 a switch: a stem, two legs, and which of the two it is set to.
 */
export const PAIRS: [number, number][] = [[0, 2], [1, 3], [0, 1], [1, 2], [2, 3], [3, 0]];
export const CROSS = 7, SWITCH = 8, CODES = 32;
export const railOf = (a: number, b: number) => PAIRS.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a)) + 1;
export interface Points { stem: number; legs: [number, number]; set: number }
export function pointsOf(code: number): Points | undefined {
  if (code < SWITCH) return undefined;
  const n = code - SWITCH, stem = Math.floor(n / 6), k = Math.floor(n / 2) % 3;
  const straight = opp(stem), right = (stem + 1) % 4, left = (stem + 3) % 4;
  return { stem, legs: k === 0 ? [straight, right] : k === 1 ? [straight, left] : [right, left], set: n % 2 };
}
/** The switch with this stem and these legs, set to the first of them. */
export function switchOf(stem: number, a: number, b: number): number {
  for (let code = SWITCH; code < CODES; code++) { const p = pointsOf(code)!; if (p.stem === stem && p.legs.includes(a) && p.legs.includes(b)) return code + (p.legs[0] === a ? 0 : 1); }
  return 0;
}
/** Every way over a square, as pairs of sides; for a switch the one it is set to comes first. */
export function waysOf(code: number): [number, number][] {
  if (code <= 0) return [];
  if (code < CROSS) return [PAIRS[code - 1]];
  if (code === CROSS) return [PAIRS[0], PAIRS[1]];
  const p = pointsOf(code)!;
  return [[p.stem, p.legs[p.set]], [p.stem, p.legs[1 - p.set]]];
}
/** Where a train that comes in at this side goes out, or -1. From a leg a switch always lets it through to the stem. */
export function outOf(code: number, from: number): number {
  const p = pointsOf(code);
  if (p) return from === p.stem ? p.legs[p.set] : p.legs.includes(from) ? p.stem : -1;
  for (const [a, b] of waysOf(code)) { if (a === from) return b; if (b === from) return a; }
  return -1;
}
export const touches = (code: number, side: number) => waysOf(code).some((w) => w.includes(side));

// ---- The land ----
export const GRASS = 0, WOOD = 1, ROCK = 2, WATER = 3, TOWN = 4;
export interface Town { x: number; y: number; gate: number; opens: number }
export interface Land {
  ground: number[]; towns: Town[];
  /** A way to join the towns that is always free: `main` for the first two, and what changes when town 2 and 3 open. */
  main: Map<number, number>; more: Map<number, number>[];
}
export const at = (x: number, y: number) => y * W + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

/** The land of a seed. The suggested way is drawn first and the woods, rocks and the river go round it. */
export function landOf(seed: string, mode: Mode): Land {
  const { rnd } = seeded(seed), T = TUNING[mode];
  const pick = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  // Both towns are equally far from the middle of the passing place, so trains that leave together meet in it.
  const y = pick(2, 4), x0 = 6 - y, x1 = x0 + 3;
  const c1 = pick(1, Math.min(2, x0 - 1)), c2 = pick(Math.max(7, x1 + 1), 8), side = y + (rnd() < 0.5 ? -1 : 1);
  const main = new Map<number, number>(), put = (x: number, yy: number, code: number) => main.set(at(x, yy), code);
  const WE = railOf(1, 3), NS = railOf(0, 2), up = side < y ? 0 : 2;
  for (let x = 1; x < c1; x++) put(x, 0, WE);
  put(c1, 0, railOf(3, 2));
  for (let yy = 1; yy < y; yy++) put(c1, yy, NS);
  put(c1, y, railOf(0, 1));
  for (let x = c1 + 1; x < c2; x++) put(x, y, WE);
  put(x0, y, switchOf(3, 1, up)); put(x1, y, switchOf(1, 3, up));
  put(x0, side, railOf(opp(up), 1)); put(x1, side, railOf(opp(up), 3));
  for (let x = x0 + 1; x < x1; x++) put(x, side, WE);
  put(c2, y, railOf(3, 2));
  for (let yy = y + 1; yy < H - 1; yy++) put(c2, yy, NS);
  put(c2, H - 1, railOf(0, 1));
  for (let x = c2 + 1; x < W - 1; x++) put(x, H - 1, WE);
  // The third town lies where the main line turns down, the fourth where it came from; both only need a switch.
  const third = new Map([[at(c2, y), switchOf(3, 2, 1)]]), fourth = new Map([[at(c1, y), switchOf(1, 0, 3)]]);
  for (let x = c2 + 1; x < W - 1; x++) third.set(at(x, y), WE);
  for (let x = 1; x < c1; x++) fourth.set(at(x, y), WE);
  const towns: Town[] = [
    { x: 0, y: 0, gate: 1, opens: 0 }, { x: W - 1, y: H - 1, gate: 3, opens: 0 },
    { x: W - 1, y, gate: 3, opens: T.opens[0] }, { x: 0, y, gate: 1, opens: T.opens[1] },
    { x: W - 1, y: 0, gate: 3, opens: T.opens[2] }, { x: 0, y: H - 1, gate: 1, opens: T.opens[3] },
  ];
  const ground = new Array<number>(W * H).fill(GRASS), free = new Set([...main.keys(), ...third.keys(), ...fourth.keys()]);
  for (const t of towns) { ground[at(t.x, t.y)] = TOWN; free.add(at(t.x + DX[t.gate], t.y + DY[t.gate])); }
  // The river runs from top to bottom through the passing place, where every rail of the way lies straight across it.
  if (rnd() < 0.65) {
    let x = pick(x0 + 1, x1 - 1);
    const wet = (xx: number, yy: number) => ground[at(xx, yy)] !== TOWN && xx > 1 && xx < W - 2 && (!free.has(at(xx, yy)) || main.get(at(xx, yy)) === WE);
    for (let yy = 0; yy < H; yy++) {
      if (!wet(x, yy)) break;
      ground[at(x, yy)] = WATER;
      const turn = rnd(), d = turn < 0.3 ? -1 : turn < 0.6 ? 1 : 0;
      if (d && yy < H - 1 && wet(x + d, yy) && wet(x + d, yy + 1)) { x += d; ground[at(x, yy)] = WATER; }
    }
  }
  for (let i = 0; i < W * H; i++) { const a = rnd(), b = rnd(); if (ground[i] === GRASS && !free.has(i) && a < T.wild) ground[i] = b < 0.6 ? WOOD : ROCK; }
  return { ground, towns, main, more: [third, fourth] };
}

// ---- The trains ----
/** A piece of the way a train has taken; `a` is -1 where it left a town and `b` is -1 where it came home. */
export interface Seg { x: number; y: number; a: number; b: number }
export interface Train {
  id: number; to: number; cars: number;
  /** Squares a second against the common pace: slow goods trains and fast ones. */
  pace: number;
  segs: Seg[];
  /** How far the front is into the last piece. */
  d: number;
  /** Seconds it still stands because it was told to, and seconds it has stood where the rails end. */
  held: number; lost: number;
}
export interface Due { at: number; from: number; to: number; cars: number; pace: number }
export const CAR = 0.62, ENGINE = 0.78;
export const lengthOf = (t: { cars: number }) => ENGINE + t.cars * CAR;
export const segLen = (s: Seg) => (s.a < 0 || s.b < 0 ? 0.5 : s.b === opp(s.a) ? 1 : Math.PI / 4);

export interface Game {
  seed: string; mode: Mode; land: Land; track: number[];
  /** Seconds since the first trains left; below zero while there is still time to build. */
  time: number;
  hearts: number; phase: 'play' | 'over';
  trains: Train[]; due: Due[]; wave: number; next: number; ids: number;
  /** Trains that came home. */
  home: number;
}
export interface Crash { x: number; y: number; trains: Train[]; kind: 'meet' | 'end' }
export interface Happened { left: Train[]; home: { town: number; train: Train }[]; back: { town: number; train: Train }[]; opened: number[]; crash: Crash[]; stood: Train[]; started: boolean; over: boolean }
export const nothing = (): Happened => ({ left: [], home: [], back: [], opened: [], crash: [], stood: [], started: false, over: false });
export const scoreOf = (g: { time: number }) => Math.min(SCORE_MAX, Math.max(0, Math.floor(g.time)));

export function newGame(mode: Mode, seed: string): Game {
  const g: Game = { seed, mode, land: landOf(seed, mode), track: new Array(W * H).fill(0), time: -TUNING[mode].build, hearts: TUNING[mode].hearts, phase: 'play', trains: [], due: [], wave: 0, next: 0, ids: 0, home: 0 };
  addWave(g);
  return g;
}
/** Whether a town lies on the left edge (the first, the fourth and the sixth do). */
export const isLeft = (town: number) => town === 0 || town === 3 || town === 5;
/** The trains of wave `k`, from the seed alone. The first waves run between the first two towns, one from each. */
export function waveOf(seed: string, mode: Mode, k: number, time: number): Due[] {
  const { rnd } = seeded(`${seed}/${k}`), T = TUNING[mode];
  const open = 2 + T.opens.filter((t) => t <= time).length, r = Array.from({ length: 12 }, rnd);
  if (open === 2) return [0, 1].map((from) => ({ at: time, from, to: 1 - from, cars: 1 + Math.floor(r[from] * Math.min(2.5, 1 + k / 4)), pace: 1 }));
  const n = 2 + (r[0] < (k - 6) / 24 ? 1 : 0), out: Due[] = [], used: number[] = [];
  for (let i = 0; i < n; i++) {
    const froms = Array.from({ length: open }, (_, j) => j).filter((j) => !used.includes(j)), from = froms[Math.floor(r[1 + i * 3] * froms.length)];
    // Trains always cross the land: from a town on the left to one on the right, or back.
    const tos = Array.from({ length: open }, (_, j) => j).filter((j) => isLeft(j) !== isLeft(from)), to = tos[Math.floor(r[2 + i * 3] * tos.length)];
    used.push(from);
    const kind = r[3 + i * 3];
    out.push({ at: time + i * 1.5, from, to, cars: kind > 0.8 ? 1 : 1 + Math.floor(kind * 3), pace: kind > 0.8 ? 1.3 : kind < 0.15 ? 0.8 : 1 });
  }
  return out;
}
function addWave(g: Game) {
  const T = TUNING[g.mode];
  g.due.push(...waveOf(g.seed, g.mode, g.wave, g.next));
  g.next += Math.max(T.least, T.gap - T.less * g.wave); g.wave++;
}
export const speedOf = (g: { mode: Mode; time: number }) => TUNING[g.mode].speed * (1 + Math.min(0.5, Math.max(0, g.time) / 900));
/** The next train out of a town, if it is known already. */
export const nextFrom = (g: Game, town: number) => g.due.reduce<Due | undefined>((a, d) => (d.from === town && (!a || d.at < a.at) ? d : a), undefined);
export const openTown = (g: Game, i: number) => g.land.towns[i].opens <= Math.max(0, g.time);

/** The place `back` squares behind the front of a train, or undefined while that part is still inside a town. */
export function spot(t: Train, back: number): { x: number; y: number } | undefined {
  let i = t.segs.length - 1, d = t.d - back;
  while (d < 0) { if (--i < 0) return undefined; d += segLen(t.segs[i]); }
  const s = t.segs[i], len = segLen(s);
  if (d > len) return undefined;
  return along(s, d / len);
}
/** The place a share `p` of the way over a piece, in squares from the top left corner of the field. */
export function along(s: Seg, p: number): { x: number; y: number } {
  const cx = s.x + 0.5, cy = s.y + 0.5;
  if (s.a < 0) return { x: cx + DX[s.b] * p / 2, y: cy + DY[s.b] * p / 2 };
  if (s.b < 0) return { x: cx + DX[s.a] * (1 - p) / 2, y: cy + DY[s.a] * (1 - p) / 2 };
  if (s.b === opp(s.a)) return { x: cx + DX[s.b] * (p - 0.5), y: cy + DY[s.b] * (p - 0.5) };
  const kx = cx + (DX[s.a] + DX[s.b]) / 2, ky = cy + (DY[s.a] + DY[s.b]) / 2, w = p * Math.PI / 2;
  return { x: kx - (DX[s.b] * Math.cos(w) + DX[s.a] * Math.sin(w)) / 2, y: ky - (DY[s.b] * Math.cos(w) + DY[s.a] * Math.sin(w)) / 2 };
}
/** The squares a train stands on. */
export function under(t: Train): number[] {
  const out: number[] = []; let left = lengthOf(t) - t.d;
  for (let i = t.segs.length - 1; i >= 0; i--) { out.push(at(t.segs[i].x, t.segs[i].y)); if (left <= 0) break; if (i > 0) left -= segLen(t.segs[i - 1]); }
  return out;
}
export const busy = (g: Game, i: number) => g.trains.some((t) => under(t).includes(i));

/** Where two trains touch, if they do. */
function meet(a: Train, b: Train): { x: number; y: number } | undefined {
  const pa = spot(a, 0), pb = spot(b, 0), la = lengthOf(a), lb = lengthOf(b);
  if (pa && pb && Math.hypot(pa.x - pb.x, pa.y - pb.y) > la + lb + 0.5) return undefined;
  for (let i = 0.12; i < la; i += 0.24) {
    const p = spot(a, i); if (!p) continue;
    for (let j = 0.12; j < lb; j += 0.24) { const q = spot(b, j); if (q && Math.abs(p.x - q.x) < 0.34 && Math.hypot(p.x - q.x, p.y - q.y) < 0.34) return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
  }
  return undefined;
}

export function step(g: Game, dt: number, out: Happened) {
  if (g.phase !== 'play') return;
  const T = TUNING[g.mode], was = g.time;
  g.time += dt;
  if (was < 0 && g.time >= 0) out.started = true;
  g.land.towns.forEach((t, i) => { if (t.opens > 0 && was < t.opens && g.time >= t.opens) out.opened.push(i); });
  while (g.next - g.time < T.least + 12) addWave(g);
  // Out of the towns: a train leaves when its time has come and nobody stands in the gate.
  for (let i = 0; i < g.due.length; i++) {
    const d = g.due[i], t = g.land.towns[d.from];
    if (d.at > g.time || busy(g, at(t.x, t.y))) continue;
    g.due.splice(i--, 1);
    const n: Train = { id: g.ids++, to: d.to, cars: d.cars, pace: d.pace, segs: [{ x: t.x, y: t.y, a: -1, b: t.gate }], d: 0, held: 0, lost: 0 };
    g.trains.push(n); out.left.push(n);
  }
  const v = speedOf(g), gone = new Set<Train>();
  for (const t of g.trains) {
    if (t.held > 0) { t.held = Math.max(0, t.held - dt); continue; }
    t.d += v * t.pace * dt;
    for (;;) {
      const s = t.segs[t.segs.length - 1], len = segLen(s);
      if (s.b < 0) { if (t.d >= len + lengthOf(t)) { const town = g.land.towns.findIndex((w) => w.x === s.x && w.y === s.y); gone.add(t); arrive(g, t, town, out); } break; }
      if (t.d < len) { t.lost = 0; break; }
      const x = s.x + DX[s.b], y = s.y + DY[s.b], from = opp(s.b), i = at(x, y), ok = inside(x, y);
      const town = ok && g.land.ground[i] === TOWN ? g.land.towns.findIndex((w, k) => w.x === x && w.y === y && w.gate === from && openTown(g, k)) : -1;
      const to = ok && town < 0 ? outOf(g.track[i], from) : -1;
      if (town < 0 && to < 0) {
        // The rails end here: it brakes and waits a little for the next piece, then it runs off.
        t.d = len; if (!t.lost) out.stood.push(t);
        t.lost += dt;
        if (t.lost > T.wait) { gone.add(t); const p = spot(t, 0) ?? { x: s.x + 0.5, y: s.y + 0.5 }; out.crash.push({ ...p, trains: [t], kind: 'end' }); }
        break;
      }
      t.d -= len; t.lost = 0;
      t.segs.push({ x, y, a: from, b: town >= 0 ? -1 : to });
      if (t.segs.length > 9) t.segs.shift();
    }
  }
  for (let i = 0; i < g.trains.length; i++) for (let j = i + 1; j < g.trains.length; j++) {
    const a = g.trains[i], b = g.trains[j]; if (gone.has(a) || gone.has(b)) continue;
    const p = meet(a, b); if (p) { gone.add(a); gone.add(b); out.crash.push({ ...p, trains: [a, b], kind: 'meet' }); }
  }
  if (gone.size) g.trains = g.trains.filter((t) => !gone.has(t));
  if (out.crash.length) {
    g.hearts = Math.max(0, g.hearts - out.crash.length);
    if (!g.hearts) { g.phase = 'over'; out.over = true; }
  }
}
/** A train came into a town. In a wrong one it turns round and comes out again, on its way to the right one. */
function arrive(g: Game, t: Train, town: number, out: Happened) {
  if (town === t.to) { g.home++; out.home.push({ town, train: t }); return; }
  out.back.push({ town, train: t });
  g.due.push({ at: g.time + 4, from: town, to: t.to, cars: t.cars, pace: t.pace });
}
/** Moves the game on by `time` seconds; returns the rest that did not fill a step. */
export function run(g: Game, time: number, out: Happened): number {
  while (time >= STEP && g.phase === 'play') { const n = out.crash.length, w = n ? nothing() : out; step(g, STEP, w); if (n) { out.crash.push(...w.crash); out.over ||= w.over; } time -= STEP; }
  return g.phase === 'play' ? time : 0;
}
/** The trains that will touch another one within `sec` seconds if nobody does anything. */
export function danger(g: Game, sec = 4): Set<number> {
  const c: Game = { ...g, trains: g.trains.map((t) => ({ ...t, segs: t.segs.slice() })), due: [], next: Infinity, hearts: 99, phase: 'play' }, out = new Set<number>();
  for (let t = 0; t < sec && c.trains.length > 1; t += 0.1) { const w = nothing(); step(c, 0.1, w); for (const k of w.crash) if (k.kind === 'meet') for (const n of k.trains) out.add(n.id); }
  return out;
}

// ---- What the player does ----
/** What lies in the tray: 1 to 7 are the rails and the crossing by their number, 8 is a switch, 0 takes a piece away. */
export type Tool = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type Did = 'laid' | 'turned' | 'gone' | 'same' | 'land' | 'water' | 'busy';
/** Whether something joins this side of a square from outside. */
function joined(g: Game, x: number, y: number, side: number): boolean {
  const nx = x + DX[side], ny = y + DY[side]; if (!inside(nx, ny)) return false;
  const i = at(nx, ny);
  return g.land.ground[i] === TOWN ? g.land.towns.some((t) => t.x === nx && t.y === ny && t.gate === opp(side)) : touches(g.track[i], opp(side));
}
/** The ways a switch can lie on a square, best first: it keeps the rail that is there and joins the most neighbours. */
function switchesFor(g: Game, x: number, y: number): number[] {
  const code = g.track[at(x, y)], sides = [0, 1, 2, 3].map((s) => joined(g, x, y, s)), rail = code > 0 && code < CROSS ? PAIRS[code - 1] : undefined;
  const all: { code: number; n: number }[] = [];
  for (let c = SWITCH; c < CODES; c += 2) {
    const p = pointsOf(c)!; if (rail && !waysOf(c).some((w) => railOf(w[0], w[1]) === code)) continue;
    all.push({ code: c, n: [p.stem, ...p.legs].filter((s) => sides[s]).length });
  }
  const most = Math.max(...all.map((a) => a.n)), best = all.filter((a) => a.n === most).map((a) => a.code);
  // The rail that was there stays the way it is set to, so that laying a switch changes nothing for a train.
  return best.map((c) => (rail && railOf(...waysOf(c)[0]) !== code ? c + 1 : c));
}
/** Puts a piece on a square, or takes it away. */
export function lay(g: Game, x: number, y: number, tool: Tool): Did {
  if (!inside(x, y)) return 'land';
  const i = at(x, y), ground = g.land.ground[i], was = g.track[i];
  if (tool === 0) { if (!was) return 'same'; if (busy(g, i)) return 'busy'; g.track[i] = 0; return 'gone'; }
  if (ground === WATER && tool !== 1 && tool !== 2) return 'water';
  if (ground !== GRASS && ground !== WATER) return 'land';
  if (tool < SWITCH && was === tool) return 'same';
  if (busy(g, i)) return 'busy';
  if (tool < SWITCH) { g.track[i] = tool; return 'laid'; }
  if (was < SWITCH) { g.track[i] = switchesFor(g, x, y)[0]; return 'laid'; }
  const list = switchesFor(g, x, y), turn = list.length > 1 ? list : Array.from({ length: 12 }, (_, k) => SWITCH + k * 2), k = turn.findIndex((c) => c >> 1 === was >> 1);
  g.track[i] = turn[(k + 1) % turn.length];
  return 'turned';
}
/** Throws a switch; not while a train is on it. */
export function throwAt(g: Game, x: number, y: number): boolean {
  const i = at(x, y); if (!inside(x, y) || g.track[i] < SWITCH || busy(g, i)) return false;
  g.track[i] ^= 1; return true;
}
/** Stops a train for a while, or sends it on. */
export function holdTrain(g: Game, id: number): 'stop' | 'go' | undefined {
  const t = g.trains.find((n) => n.id === id), hold = TUNING[g.mode].hold; if (!t || !hold) return undefined;
  if (t.held > 0) { t.held = 0; return 'go'; }
  t.held = hold; return 'stop';
}
/** The suggested way with the towns that are open now (or open soon). */
export function planOf(g: Game): Map<number, number> {
  const out = new Map(g.land.main);
  g.land.more.forEach((m, k) => { if (g.land.towns[2 + k].opens - 40 <= g.time) for (const [i, c] of m) out.set(i, c); });
  return out;
}

// ---- What is kept ----
const KEY = 'trains';
export interface KeptGame { mode: Mode; seed: string; track: number[]; time: number; hearts: number; trains: Train[]; due: Due[]; wave: number; next: number; ids: number; home: number }
const whole = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const part = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
export const isMode = (v: unknown): v is Mode => v === 'easy' || v === 'medium' || v === 'hard';
export const keptOf = (g: Game): KeptGame => ({ mode: g.mode, seed: g.seed, track: g.track.slice(), time: g.time, hearts: g.hearts, trains: g.trains.map((t) => ({ ...t, segs: t.segs.map((s) => ({ ...s })) })), due: g.due.map((d) => ({ ...d })), wave: g.wave, next: g.next, ids: g.ids, home: g.home });
const isTrain = (t: Partial<Train> | undefined): boolean => !!t && whole(t.id, 0, 1e9) && whole(t.to, 0, 5) && whole(t.cars, 0, 4) && part(t.pace, 0.5, 2) && part(t.d, 0, 6) && part(t.held, 0, 60) && part(t.lost, 0, 60)
  && Array.isArray(t.segs) && t.segs.length > 0 && t.segs.length < 12 && t.segs.every((s) => s && whole(s.x, 0, W - 1) && whole(s.y, 0, H - 1) && whole(s.a, -1, 3) && whole(s.b, -1, 3) && s.a !== s.b);
const isDue = (d: Partial<Due> | undefined): boolean => !!d && part(d.at, 0, 2 * SCORE_MAX) && whole(d.from, 0, 5) && whole(d.to, 0, 5) && whole(d.cars, 0, 4) && part(d.pace, 0.5, 2);
/** A kept game, or none when the rules could not have made it. */
export function gameFrom(k: Partial<KeptGame> | undefined): Game | undefined {
  if (!k || !isMode(k.mode) || typeof k.seed !== 'string' || !/^[\w-]{1,64}$/.test(k.seed) || !part(k.time, -TUNING[k.mode].build, SCORE_MAX) || !whole(k.hearts, 1, TUNING[k.mode].hearts)) return undefined;
  if (!whole(k.wave, 1, 1e6) || !part(k.next, 0, 2 * SCORE_MAX) || !whole(k.ids, 0, 1e9) || !whole(k.home, 0, k.ids)) return undefined;
  if (!Array.isArray(k.track) || k.track.length !== W * H || !k.track.every((c) => whole(c, 0, CODES - 1))) return undefined;
  if (!Array.isArray(k.trains) || k.trains.length > 60 || !k.trains.every(isTrain) || !Array.isArray(k.due) || k.due.length > 200 || !k.due.every(isDue)) return undefined;
  const land = landOf(k.seed, k.mode);
  if (k.track.some((c, i) => c && land.ground[i] !== GRASS && !(land.ground[i] === WATER && c <= 2))) return undefined;
  return { mode: k.mode, seed: k.seed, land, track: k.track.slice(), time: k.time, hearts: k.hearts, phase: 'play', trains: k.trains.map((t) => ({ ...t, segs: t.segs.map((s) => ({ ...s })) })), due: k.due.map((d) => ({ ...d })), wave: k.wave, next: k.next, ids: k.ids, home: k.home };
}
/** What is kept: the level played last, and for each level the best result and the running game. */
export interface Kept { mode: Mode; best: Record<Mode, number>; games: Partial<Record<Mode, Game>> }
export async function loadTrains(): Promise<Kept> {
  const k = await secureGet<{ mode?: unknown; best?: Partial<Record<Mode, unknown>>; games?: Partial<Record<Mode, KeptGame>> }>(KEY).catch(() => undefined);
  const best = (m: Mode) => { const v = k?.best?.[m]; return whole(v, 0, SCORE_MAX) ? v : 0; };
  const game = (m: Mode) => { const g = gameFrom(k?.games?.[m]); return g?.mode === m ? g : undefined; };
  return { mode: isMode(k?.mode) ? k.mode : 'easy', best: { easy: best('easy'), medium: best('medium'), hard: best('hard') }, games: { easy: game('easy'), medium: game('medium'), hard: game('hard') } };
}
/** A game that is over, or not begun, is not kept. */
export async function saveTrains(k: Kept): Promise<void> {
  const games: Partial<Record<Mode, KeptGame>> = {};
  for (const { id } of MODES) { const g = k.games[id]; if (g && g.phase === 'play' && g.time > -TUNING[id].build) games[id] = keptOf(g); }
  await secureSet(KEY, { mode: k.mode, best: k.best, games });
}
