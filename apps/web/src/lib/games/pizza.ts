// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Pizza Driver: a child drives a small car through a town seen from above and learns the road signs. This file is the
 * town, the rules and the other cars; the window is ui/Pizza.tsx, the picture ui/pizzaView.ts.
 *
 * The rules are those of the German road traffic order (StVO), which follows the Vienna Convention on Road Signs:
 * driving on the right; at a crossing with no sign whoever comes from the right goes first (section 8); whoever turns
 * left lets the oncoming traffic pass (section 9); people at a zebra crossing go first (section 26); at amber one waits
 * unless it is too late to stop (section 37). The other cars keep the same rules, so they show how it is done.
 *
 * Nothing ever crashes. A mistake is seen at the line, before it happens: the car stops there and the game says which
 * sign it was. Where only the road is full, the car waits by itself and that is no mistake.
 */

/** North, east, south, west: the way a car is heading. */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export const turned = (d: number, by: number) => ((d + by + 4) % 4) as Dir;
/** From crossing to crossing, half the size of a crossing, the road between two crossings, and a car. A lane is 1 wide. */
export const L = 8, J = 1.4, LEN = L - 2 * J, CAR = 1.3, WIDE = 0.74;
/** Where cars stop: at the end of a road, before a zebra crossing (from Z0 to Z1), and in front of a house. */
export const LINE = LEN - 0.15, Z0 = 2.1, Z1 = 3.1, ZLINE = 1.8, DOOR = LEN / 2 + CAR / 2;
/** Where the signs stand along a road: at the beginning, and before the crossing in two places. */
export const SIGN_START = 1.75, SIGN_END = LEN - 0.35, SIGN_BEFORE = LEN - 1.6;
const FAST = 2.6, SLOW = 1.5, ACC = 4, BRAKE = 8;

/** What a driver meets at the end of a road. `major`: priority road, `next`: priority at this crossing, `none`: no sign. */
export type Control = 'stop' | 'yield' | 'major' | 'next' | 'light' | 'none';
export type SignId = 'stop' | 'yield' | 'major' | 'next' | 'light' | 'zebra' | 'noentry' | 'oneway' | 'only' | 'slow' | 'slowend' | 'right';
export type Mistake = 'stop' | 'yield' | 'right' | 'left' | 'red' | 'amber' | 'entry' | 'only' | 'zebra' | 'speed';

/** A road from crossing `a` to crossing `b`, heading east or south. `way`: 1 only from a to b, -1 only from b to a. */
export interface Road { a: number; b: number; d: Dir; way: 0 | 1 | -1; zebra: boolean; slow: boolean }
/** A house in a block of the town. Its door is at `road`; `lane` is the side of the road next to it. */
export interface House { x: number; y: number; side: Dir; road: number; lane: number }
export interface Town {
  cols: number; rows: number; roads: Road[];
  /** The road that leaves a crossing in each direction, or -1. */
  exits: number[][];
  /** By crossing and heading: the sign, and the ways a blue sign leaves open. */
  control: Control[][]; only: (Dir[] | undefined)[][];
  lights: boolean[]; houses: House[]; shop: number; homes: number[];
}
/** A town is driven in lanes: road * 2, plus 1 for the way back. */
export const laneDir = (t: Town, l: number): Dir => (l & 1 ? turned(t.roads[l >> 1].d, 2) : t.roads[l >> 1].d);
export const laneFrom = (t: Town, l: number) => (l & 1 ? t.roads[l >> 1].b : t.roads[l >> 1].a);
export const laneTo = (t: Town, l: number) => (l & 1 ? t.roads[l >> 1].a : t.roads[l >> 1].b);
/** False for the wrong way of a one-way road. */
export const open = (t: Town, l: number) => { const w = t.roads[l >> 1].way; return !w || w === (l & 1 ? -1 : 1); };
export const degree = (t: Town, n: number) => t.exits[n].filter((r) => r >= 0).length;
/** The lane that leaves crossing `n` in direction `d`, or -1. */
export const laneOut = (t: Town, n: number, d: Dir) => { const r = t.exits[n][d]; return r < 0 ? -1 : t.roads[r].a === n ? r * 2 : r * 2 + 1; };
/** Every way on at the end of a lane, allowed or not (nobody turns round), and only the allowed ones. */
export const waysOf = (t: Town, l: number): number[] => ([0, 1, 2, 3] as Dir[]).filter((d) => d !== turned(laneDir(t, l), 2)).map((d) => laneOut(t, laneTo(t, l), d)).filter((x) => x >= 0);
export const allowed = (t: Town, l: number, to: number) => { const o = t.only[laneTo(t, l)][laneDir(t, l)]; return open(t, to) && (!o || o.includes(laneDir(t, to))); };
export const legalOf = (t: Town, l: number) => waysOf(t, l).filter((x) => allowed(t, l, x));

/** The shortest allowed way from lane `from` (its end) to the road of a house, as lanes, `from` first. */
export function wayTo(t: Town, from: number, road: number): number[] | undefined {
  const before = new Map<number, number>([[from, -1]]), q = [from];
  for (let i = 0; i < q.length; i++) {
    const l = q[i];
    if (l >> 1 === road && i) { const w: number[] = []; for (let x = l; x >= 0; x = before.get(x)!) w.unshift(x); return w; }
    for (const x of legalOf(t, l)) if (!before.has(x)) { before.set(x, l); q.push(x); }
  }
  return undefined;
}
const reach = (t: Town, from: number) => { const seen = new Set([from]); for (const l of seen) for (const x of legalOf(t, l)) seen.add(x); return seen; };

// ---------------------------------------------------------------------------------------------------- the twenty trips

export interface Trip { cols: number; rows: number; cars: number; drops: number; news: SignId[]; has: SignId[]; hint: boolean }
const T = (cols: number, rows: number, cars: number, drops: number, news: SignId[], has: SignId[], hint = false): Trip => ({ cols, rows, cars, drops, news, has: [...news, ...has], hint });
/** One or two new signs in each of the first eight trips, then everything together. */
export const TRIPS: Trip[] = [
  T(3, 2, 2, 1, ['stop', 'major'], [], true), T(3, 3, 3, 2, ['yield'], ['stop'], true), T(3, 3, 3, 2, ['zebra'], ['yield'], true), T(3, 3, 4, 2, ['light'], ['yield'], true),
  T(3, 3, 3, 3, ['noentry', 'oneway'], ['stop']), T(3, 3, 3, 3, ['only'], ['yield', 'light']), T(3, 3, 3, 3, ['slow', 'slowend'], ['stop', 'zebra']), T(3, 3, 4, 3, ['right', 'next'], ['yield']),
  T(4, 3, 5, 3, [], ['stop', 'yield', 'zebra', 'light']), T(4, 3, 5, 3, [], ['yield', 'noentry', 'only', 'slow']),
  T(4, 3, 5, 3, [], ['right', 'zebra', 'stop']), T(4, 3, 5, 3, [], ['light', 'noentry', 'zebra', 'yield']), T(4, 3, 6, 3, [], ['right', 'only', 'slow']), T(4, 3, 6, 3, [], ['light', 'stop', 'slow', 'zebra']),
  T(4, 3, 6, 3, [], ['yield', 'noentry', 'only', 'stop']), T(4, 3, 6, 3, [], ['right', 'light', 'zebra', 'yield']), T(4, 3, 6, 3, [], ['noentry', 'slow', 'light', 'stop']), T(4, 3, 7, 4, [], ['only', 'zebra', 'light', 'yield']),
  T(4, 3, 7, 4, [], ['right', 'noentry', 'slow', 'yield', 'zebra']), T(4, 3, 7, 4, [], ['right', 'stop', 'yield', 'light', 'zebra', 'noentry', 'only', 'slow']),
];

function dice(seed: string): () => number {
  let h = 2166136261; for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function mixed<A>(a: A[], rnd: () => number): A[] { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

/** What a driver on a lane is shown, in the order it comes. */
export function signsOn(t: Town, l: number): { id: SignId; s: number }[] {
  const r = t.roads[l >> 1], n = laneTo(t, l), d = laneDir(t, l), c = t.control[n][d], out: { id: SignId; s: number }[] = [];
  if (r.way) out.push({ id: 'oneway', s: 0.7 });
  if (r.slow) out.push({ id: 'slow', s: SIGN_START }, { id: 'slowend', s: SIGN_BEFORE });
  if (r.zebra) out.push({ id: 'zebra', s: ZLINE });
  if (t.only[n][d]) out.push({ id: 'only', s: LINE });
  if (c !== 'none') out.push({ id: c, s: LINE }); else if (degree(t, n) > 2) out.push({ id: 'right', s: LINE });
  return out;
}

function tryTown(trip: Trip, tall: boolean, rnd: () => number): Town | undefined {
  const cols = tall ? trip.rows : trip.cols, rows = tall ? trip.cols : trip.rows, has = new Set(trip.has), N = cols * rows, pick = <A>(a: A[]) => a[Math.floor(rnd() * a.length)];
  const all: Road[] = [];
  for (let n = 0; n < N; n++) { if (n % cols < cols - 1) all.push({ a: n, b: n + 1, d: 1, way: 0, zebra: false, slow: false }); if (n + cols < N) all.push({ a: n, b: n + cols, d: 2, way: 0, zebra: false, slow: false }); }
  // Take a few roads away, so that no two towns look the same. No dead ends, and every place stays on a round trip.
  let roads = all;
  const whole = (rs: Road[]) => { const seen = new Set([0]); for (const n of seen) for (const r of rs) { if (r.a === n) seen.add(r.b); if (r.b === n) seen.add(r.a); } return seen.size === N; };
  let gone = N > 9 ? 3 : N > 6 ? 1 : 0;
  for (const r of mixed(all, rnd)) { if (!gone) break; const rest = roads.filter((x) => x !== r); if (rest.every((x) => whole(rest.filter((y) => y !== x)))) { roads = rest; gone--; } }
  const t: Town = { cols, rows, roads, exits: Array.from({ length: N }, () => [-1, -1, -1, -1]), control: Array.from({ length: N }, () => ['none', 'none', 'none', 'none'] as Control[]), only: Array.from({ length: N }, () => [undefined, undefined, undefined, undefined]), lights: Array(N).fill(false), houses: [], shop: 0, homes: [] };
  roads.forEach((r, i) => { t.exits[r.a][r.d] = i; t.exits[r.b][turned(r.d, 2)] = i; });

  // Who goes first: lights, a sign on every road that meets there, or no sign at all.
  const kinds = (['stop', 'yield', 'light', 'right'] as const).filter((k) => has.has(k)), at = mixed([...Array(N).keys()].filter((n) => degree(t, n) > 2), rnd);
  if (at.length < kinds.length) return undefined;
  at.forEach((n, i) => {
    const k = i < kinds.length ? kinds[i] : pick(kinds as unknown as typeof kinds[number][]);
    if (k === 'right') return;
    if (k === 'light') { t.lights[n] = true; t.control[n] = ['light', 'light', 'light', 'light']; return; }
    const gap = t.exits[n].findIndex((r) => r < 0), axis = gap < 0 ? Math.floor(rnd() * 2) : 1 - (gap % 2);
    // The yellow diamond counts until another sign ends it. Where crossings without a sign may follow, the sign for
    // "priority at the next crossing" is the right one.
    for (let d = 0; d < 4; d++) t.control[n][d] = d % 2 === axis ? (has.has('right') ? 'next' : 'major') : k;
  });

  const free = new Set(roads.keys());
  const take = (n: number, ok: (i: number) => boolean, f: (r: Road) => void) => { let k = n; for (const i of mixed([...free], rnd)) { if (!k) break; if (ok(i)) { f(roads[i]); free.delete(i); k--; } } return !k; };
  const some = N > 9 ? 3 : 2, crossing = (i: number) => degree(t, roads[i].a) > 2 || degree(t, roads[i].b) > 2;
  if (has.has('noentry') && !take(some, (i) => degree(t, roads[i].a) > 2 && degree(t, roads[i].b) > 2, (r) => { r.way = rnd() < 0.5 ? 1 : -1; })) return undefined;
  if (has.has('slow') && !take(some, crossing, (r) => { r.slow = true; })) return undefined;
  if (has.has('zebra') && !take(some, crossing, (r) => { r.zebra = true; })) return undefined;
  if (has.has('only')) {
    const spots: [number, number][] = [];
    for (let l = 0; l < roads.length * 2; l++) if (open(t, l) && !roads[l >> 1].slow && degree(t, laneTo(t, l)) > 2 && legalOf(t, l).length > 1) spots.push([laneTo(t, l), l]);
    if (spots.length < some) return undefined;
    for (const [n, l] of mixed(spots, rnd).slice(0, some)) { const w = legalOf(t, l).map((x) => laneDir(t, x)), out = pick(w); t.only[n][laneDir(t, l)] = w.filter((d) => d !== out); }
  }

  // A house in every block, its door at a road with no crossing for people and no speed limit.
  for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) {
    const n = y * cols + x, sides = [t.exits[n][1], t.exits[n + 1][2], t.exits[n + cols][1], t.exits[n][2]];
    const s = mixed([0, 1, 2, 3], rnd).find((i) => sides[i] >= 0 && free.has(sides[i]) && !t.houses.some((h) => h.road === sides[i]) && open(t, sides[i] * 2 + (i > 1 ? 1 : 0)));
    if (s !== undefined) t.houses.push({ x, y, side: s as Dir, road: sides[s], lane: sides[s] * 2 + (s > 1 ? 1 : 0) });
  }
  if (t.houses.length < trip.drops + 1) return undefined;
  const order = mixed([...t.houses.keys()], rnd); t.shop = order[0]; t.homes = order.slice(1, trip.drops + 1);

  // From wherever a driver may get to, every house can be reached, and no road ends in signs that forbid everything.
  const start = t.houses[t.shop].lane;
  for (let l = 0; l < roads.length * 2; l++) if (open(t, l) && !legalOf(t, l).length) return undefined;
  const can = reach(t, start); if (can.size < 4) return undefined;
  for (const l of can) for (const h of t.homes) if (!wayTo(t, l, t.houses[h].road)) return undefined;
  // The way there is no matter of one corner, and it leads past what is new in this trip.
  const seen = new Set<SignId>(); let l = start, long = 0;
  for (const h of t.homes) { const w = wayTo(t, l, t.houses[h].road)!; long += w.length; w.slice(0, -1).forEach((x) => { for (const s of signsOn(t, x)) seen.add(s.id); for (const y of waysOf(t, x)) if (!open(t, y)) seen.add('noentry'); }); l = w[w.length - 1]; }
  if (long < trip.drops * 4) return undefined;
  if (trip.news.some((k) => !seen.has(k)) || trip.has.filter((k) => seen.has(k)).length < Math.min(trip.has.length, 5) - 1) return undefined;
  return t;
}
/** The town of a trip (0 to 19), always the same one; `tall` for a phone held upright. */
export function townOf(trip: number, tall: boolean): Town {
  for (let k = 0; k < 20000; k++) { const t = tryTown(TRIPS[trip], tall, dice(`pizza-${trip}-${tall}-${k}`)); if (t) return t; }
  throw new Error('no town');
}

// ---------------------------------------------------------------------------------------------------- where things are

export const nodeX = (t: Town, n: number) => (n % t.cols) * L, nodeY = (t: Town, n: number) => Math.floor(n / t.cols) * L;
export interface Spot { x: number; y: number; a: number }
/** A place on a lane; `side` is the distance to the right of the middle of the road. */
export function onLane(t: Town, l: number, s: number, side = 0.5): Spot {
  const n = laneFrom(t, l), d = laneDir(t, l), r = turned(d, 1);
  return { x: nodeX(t, n) + DX[d] * (J + s) + DX[r] * side, y: nodeY(t, n) + DY[d] * (J + s) + DY[r] * side, a: (d * Math.PI) / 2 };
}
const RIGHT = J - 0.5, LEFT = J + 0.5;
/** The way over a crossing from heading `d` to heading `e`: how long it is, and a place on it seen from the middle. */
export const turnLen = (d: number, e: number) => { const k = turned(e, -d); return k === 0 ? 2 * J : (Math.PI / 2) * (k === 1 ? RIGHT : LEFT); };
export function onTurn(d: Dir, e: Dir, s: number): Spot {
  const r = turned(d, 1), k = turned(e, -d), px = -DX[d] * J + DX[r] * 0.5, py = -DY[d] * J + DY[r] * 0.5, a = (d * Math.PI) / 2;
  if (k === 0) return { x: px + DX[d] * s, y: py + DY[d] * s, a };
  const R = k === 1 ? RIGHT : LEFT, m = k === 1 ? 1 : -1, w = s / R, f = R * Math.sin(w), g = m * R * (1 - Math.cos(w));
  return { x: px + DX[d] * f + DX[r] * g, y: py + DY[d] * f + DY[r] * g, a: a + m * w };
}

export interface Car {
  id: number; lane: number;
  /** The lane it came from, the one it goes to next (the player's follows the arrow), and whether its front is on the crossing. */
  prev: number; next: number; box: boolean;
  /** How far its front is, along the lane or over the crossing. */
  s: number; v: number;
  /** Seconds it has been standing; it stood still at this line; it has made up its mind to cross. */
  wait: number; stood: boolean; go: boolean; pace: number;
}
/** A place on the car, `back` behind its front. */
export function carAt(t: Town, c: Car, back: number): Spot {
  const over = (from: number, to: number, s: number): Spot => { const n = laneTo(t, from), p = onTurn(laneDir(t, from), laneDir(t, to), s); return { x: p.x + nodeX(t, n), y: p.y + nodeY(t, n), a: p.a }; };
  const s = c.s - back;
  if (c.box) return s >= 0 ? over(c.lane, c.next, s) : onLane(t, c.lane, LEN + s);
  if (s >= 0 || c.prev < 0) return onLane(t, c.lane, s);
  return over(c.prev, c.lane, turnLen(laneDir(t, c.prev), laneDir(t, c.lane)) + s);
}

/** People at a zebra crossing: nobody, coming, waiting, crossing, leaving. `side`: which pavement they start from. */
export interface Walker { road: number; state: 0 | 1 | 2 | 3 | 4; t: number; side: 1 | -1; look: number }
export const COMING = 1.3, CROSSING = 2.9, LEAVING = 1.4;

export interface Game {
  trip: number; town: Town; tall: boolean; time: number; phase: 'play' | 'over'; me: Car; cars: Car[]; walkers: Walker[];
  /** How many pizzas are delivered; seconds of handing one over that are left. */
  home: number; hand: number;
  /** The low gear (30). */
  slow: boolean; mistakes: Mistake[];
  /** The arrow that was held when the car came round the last corner: it does not brake although it may point back. */
  held: number;
  /** The arrow that is held now, or -1. */
  want: number; rnd: () => number;
}
export interface Happened { mistake?: Mistake; which?: boolean; delivered?: boolean; done?: boolean; left?: boolean; walks?: boolean }

export const GREEN = 5, AMBER = 2, CYCLE = 18;
export type Light = 'green' | 'amber' | 'red' | 'ready';
/** The light for a heading, and how long it has been so. "ready" is red and amber together: still stop. */
export function lightOf(g: { time: number }, n: number, d: Dir): { is: Light; since: number } {
  const p = (g.time + n * 5 + (d % 2 ? CYCLE / 2 : 0)) % CYCLE;
  return p < GREEN ? { is: 'green', since: p } : p < GREEN + AMBER ? { is: 'amber', since: p - GREEN } : p < CYCLE - 1 ? { is: 'red', since: p - GREEN - AMBER } : { is: 'ready', since: p - CYCLE + 1 };
}

const car = (id: number, lane: number, s: number, pace: number): Car => ({ id, lane, prev: -1, next: -1, box: false, s, v: 0, wait: 0, stood: false, go: false, pace });
export function newGame(trip: number, tall: boolean): Game {
  const town = townOf(trip, tall), rnd = dice(`cars-${trip}-${tall}`), shop = town.houses[town.shop].lane;
  const g: Game = { trip, town, tall, time: 0, phase: 'play', me: car(0, shop, DOOR, 1), cars: [], walkers: [], home: 0, hand: 0, slow: false, mistakes: [], held: -1, want: -1, rnd };
  const lanes = mixed([...Array(town.roads.length * 2).keys()].filter((l) => open(town, l) && l !== shop && !town.roads[l >> 1].zebra), rnd);
  for (let i = 0; i < Math.min(TRIPS[trip].cars, lanes.length); i++) { const c = car(i + 1, lanes[i], 2 + rnd() * 1.5, 0.86 + rnd() * 0.12); c.next = nextFor(g, c); g.cars.push(c); }
  town.roads.forEach((r, i) => { if (r.zebra) g.walkers.push({ road: i, state: 0, t: 1 + rnd() * 3, side: rnd() < 0.5 ? 1 : -1, look: Math.floor(rnd() * 4) }); });
  return g;
}
const nextFor = (g: Game, c: Car) => { const w = legalOf(g.town, c.lane); return w[Math.floor(g.rnd() * w.length)]; };
export const starsOf = (mistakes: number) => (mistakes === 0 ? 3 : mistakes < 3 ? 2 : 1);

// ---------------------------------------------------------------------------------------------------- who goes first

const rank = (c: Control) => (c === 'major' || c === 'next' ? 1 : c === 'stop' || c === 'yield' ? -1 : 0);
/** True when a car heading `b` towards `be` goes before one heading `d` towards `de` at crossing `n`. */
export function before(t: Town, n: number, b: Dir, be: Dir, d: Dir, de: Dir): 'yield' | 'right' | 'left' | undefined {
  const rb = rank(t.control[n][b]), rd = rank(t.control[n][d]);
  if (rb !== rd) return rb > rd ? 'yield' : undefined;
  if (b === turned(d, 2)) return de === turned(d, -1) && be !== turned(b, -1) ? 'left' : undefined;
  return !t.lights[n] && b === turned(d, -1) ? 'right' : undefined;
}
const STEP_AT = 0.3;
/** Do the two ways over a crossing touch, the second one from `from` on? */
const paths = new Map<string, Spot[]>();
const pathOf = (d: Dir, e: Dir) => { const k = `${d}${e}`; let p = paths.get(k); if (!p) { p = []; const n = turnLen(d, e); for (let s = 0; s <= n + CAR; s += STEP_AT) { const q = onTurn(d, e, Math.min(s, n)), o = Math.max(0, s - n); p.push({ x: q.x + DX[e] * o, y: q.y + DY[e] * o, a: 0 }); } paths.set(k, p); } return p; };
export function meet(d: Dir, e: Dir, b: Dir, be: Dir, from = 0): boolean {
  const p = pathOf(d, e), q = pathOf(b, be);
  for (let j = Math.max(0, Math.floor(from / STEP_AT)); j < q.length; j++) for (const a of p) if (Math.hypot(a.x - q[j].x, a.y - q[j].y) < WIDE + 0.12) return true;
  return false;
}

/** The crossing a car stands on with any part of it, and the way it takes over it. */
function crossingOf(t: Town, c: Car): { n: number; from: number; to: number; s: number } | undefined {
  if (c.box) return { n: laneTo(t, c.lane), from: c.lane, to: c.next, s: c.s };
  if (c.prev >= 0 && c.s < CAR) return { n: laneFrom(t, c.lane), from: c.prev, to: c.lane, s: turnLen(laneDir(t, c.prev), laneDir(t, c.lane)) + c.s };
  return undefined;
}
const everyone = (g: Game) => [g.me, ...g.cars];
const cruise = (g: Game, c: Car) => (c === g.me ? (g.slow ? SLOW : FAST) : (g.town.roads[c.lane >> 1].slow && !c.box && c.s < SIGN_BEFORE + CAR ? SLOW * 0.96 : FAST) * c.pace);
/** Is there room behind the last car on a lane? */
const room = (g: Game, l: number, but: Car) => everyone(g).every((o) => o === but || o.box || o.lane !== l || o.s - CAR > CAR + 0.35);

/**
 * Looks at a crossing for a car that wants to go from its lane to `to`. `rule`: somebody who goes first is coming
 * (within `soon` seconds) or already on the crossing. `full`: the way is not free, whoever's fault that is.
 */
function look(g: Game, c: Car, to: number, soon: number): { rule?: 'yield' | 'right' | 'left'; full: boolean } {
  const t = g.town, n = laneTo(t, c.lane), d = laneDir(t, c.lane), e = laneDir(t, to); let rule: 'yield' | 'right' | 'left' | undefined, full = !room(g, to, c);
  for (const o of everyone(g)) {
    if (o === c) continue;
    const x = crossingOf(t, o);
    if (x && x.n === n) {
      const b = laneDir(t, x.from), be = laneDir(t, x.to);
      if (x.from === c.lane) { if (x.s < CAR + 0.4) full = true; continue; }
      if (meet(d, e, b, be, x.s - CAR)) { const r = before(t, n, b, be, d, e); if (r && x.s < turnLen(b, be)) rule ??= r; full = true; }
      if (x.to !== to || o.box) continue;
    }
    if (o.box || o.lane === c.lane || laneTo(t, o.lane) !== n) continue;
    const next = o === g.me ? choose(g) : o.next; if (next < 0) continue;
    const b = laneDir(t, o.lane), be = laneDir(t, next); if (!meet(d, e, b, be)) continue;
    if (o.go || (o === g.me && LINE - o.s < 0.9 && o.v > 0.8)) full = true;
    if (t.lights[n] && !['green', 'amber'].includes(lightOf(g, n, b).is)) continue;
    const r = before(t, n, b, be, d, e); if (!r) continue;
    // Somebody who has been standing for a while is not coming (the player looking at the map, or a knot of cars).
    if (o.wait > (o === g.me ? 1.5 : 3.5)) continue;
    if ((LINE - o.s) / Math.max(o.v, cruise(g, o) * 0.8) < soon) rule ??= r;
  }
  return { rule, full };
}

/** The way the player's car takes at the next crossing: where the arrow points, else straight on, else the only way. -1: say which. */
export function choose(g: Game): number {
  const t = g.town, c = g.me; if (c.box) return c.next;
  const ways = waysOf(t, c.lane), d = laneDir(t, c.lane), by = (e: number) => ways.find((l) => laneDir(t, l) === e);
  return by(g.want) ?? by(d) ?? (ways.length === 1 ? ways[0] : -1);
}
/** The house the next pizza goes to. */
export const goalOf = (g: Game) => g.town.houses[g.town.homes[Math.min(g.home, g.town.homes.length - 1)]];

/** The distance from a car's front to the line of the zebra crossing on its lane or the one after, or Infinity. */
function toZebra(g: Game, c: Car, road: number, next: number): number {
  if (c.lane >> 1 === road && !c.box) return ZLINE - c.s;
  if (next >= 0 && next >> 1 === road) return (c.box ? 0 : LEN - c.s) + turnLen(laneDir(g.town, c.lane), laneDir(g.town, next)) - (c.box ? c.s : 0) + ZLINE;
  return Infinity;
}
const overZebra = (g: Game, road: number) => everyone(g).some((c) => !c.box && c.lane >> 1 === road && c.s > ZLINE + 0.08 && c.s - CAR < Z1);

function walk(g: Game, w: Walker, dt: number, h: Happened) {
  w.t -= dt;
  if (w.state === 0) {
    if (w.t > 0) return;
    // Nobody steps up to the road right in front of the player: there must be time to see them and stop.
    const far = toZebra(g, g.me, w.road, choose(g));
    if (far > 0 && far < 2.7 && g.me.v > 0.1) return;
    w.state = 1; w.t = COMING; return;
  }
  if (w.state === 1) { if (w.t <= 0) w.state = 2; return; }
  if (w.state === 2) {
    if (overZebra(g, w.road)) return;
    for (const c of everyone(g)) { const far = toZebra(g, c, w.road, c === g.me ? choose(g) : c.next); if (far > -0.1 && far < 2.4 && c.v > 0.5) return; }
    w.state = 3; w.t = CROSSING; h.walks = true; return;
  }
  if (w.t > 0) return;
  if (w.state === 3) { w.state = 4; w.t = LEAVING; } else { w.state = 0; w.t = 4 + g.rnd() * 6; w.side = g.rnd() < 0.5 ? 1 : -1; w.look = (w.look + 1) % 4; }
}
const asked = (g: Game, road: number) => g.walkers.some((w) => w.road === road && w.state > 0 && w.state < 4);

/** The room in front of a car up to the next one, over the crossing too. */
function gapOf(g: Game, c: Car, next: number): number {
  let gap = Infinity;
  for (const o of everyone(g)) {
    if (o === c) continue;
    if (!c.box) {
      if (o.lane === c.lane && !o.box && o.s > c.s) gap = Math.min(gap, o.s - CAR - c.s);
      const x = crossingOf(g.town, o); if (x && x.from === c.lane && x.s < CAR) gap = Math.min(gap, LEN - c.s + x.s - CAR);
    } else if (next >= 0 && o.lane === next && !o.box) gap = Math.min(gap, turnLen(laneDir(g.town, c.lane), laneDir(g.town, next)) - c.s + o.s - CAR);
  }
  return gap - 0.32;
}

/** Moves a car on by `dt`: up to speed `to`, and standing still after `room` at the latest. */
function drive(g: Game, c: Car, dt: number, to: number, space: number) {
  const max = Math.min(to, Math.sqrt(2 * BRAKE * 0.8 * Math.max(0, space)));
  c.v = c.v < max ? Math.min(max, c.v + ACC * dt) : Math.max(max, c.v - BRAKE * 1.6 * dt);
  c.s += Math.min(c.v * dt, Math.max(0, space));
  if (c.v < 0.06 || space < 0.012) { c.v = Math.min(c.v, 0.05); c.wait += dt; if (!c.box && Math.abs(LINE - c.s) < 1.15 && c.wait > 0.35) c.stood = true; } else c.wait = 0;
  const t = g.town;
  if (!c.box && c.s >= LEN && c.next >= 0) { c.s -= LEN; c.box = true; }
  if (c.box) {
    const n = turnLen(laneDir(t, c.lane), laneDir(t, c.next));
    if (c.s >= n) { c.s -= n; c.prev = c.lane; c.lane = c.next; c.box = false; c.go = false; c.stood = false; c.next = -1; return true; }
  }
  return false;
}

function others(g: Game, c: Car, dt: number) {
  let space = gapOf(g, c, c.next);
  if (!c.box) {
    const r = c.lane >> 1, z = ZLINE - c.s, stopIn = (c.v * c.v) / (2 * BRAKE * 0.8);
    // Before a zebra crossing: people first, and never stop on it because of the cars in front.
    if (g.town.roads[r].zebra && z > -0.05 && z >= stopIn - 0.1 && (asked(g, r) || everyone(g).some((o) => o !== c && !o.box && o.lane === c.lane && o.s > c.s && o.s - CAR < Z1 + CAR + 0.35))) space = Math.min(space, z);
    if (!c.go) {
      const far = LINE - c.s; space = Math.min(space, far);
      if (far < stopIn + 0.25) {
        const t = g.town, n = laneTo(t, c.lane), d = laneDir(t, c.lane), k = t.control[n][d], l = k === 'light' ? lightOf(g, n, d).is : 'green';
        if (l === 'green' && (k !== 'stop' || c.stood)) { const x = look(g, c, c.next, 2.1); if (!x.rule && !x.full) { c.go = true; space = gapOf(g, c, c.next); } }
      }
    }
  }
  if (drive(g, c, dt, cruise(g, c), space)) c.next = nextFor(g, c);
}

/** The player's car. The arrow says where to; letting go stops. */
function player(g: Game, dt: number, h: Happened) {
  const c = g.me, t = g.town, d = laneDir(t, c.lane), to = choose(g), oops = (m: Mistake) => { c.v = 0; g.mistakes.push(m); h.mistake = m; if (m === 'speed') g.slow = true; };
  if (g.held >= 0 && g.want !== g.held) g.held = -1;
  // The car leaves a crossing for people, or one for cars, before it stops.
  const clear = c.box || (c.prev >= 0 && c.s < CAR + 0.05) || (t.roads[c.lane >> 1].zebra && c.s > ZLINE + 0.02 && c.s - CAR < Z1 + 0.05);
  const goes = g.want >= 0 && !(g.want === turned(d, 2) && g.held < 0);
  let space = gapOf(g, c, c.box ? c.next : to), door = Infinity;
  if (!c.box) {
    const r = c.lane >> 1, z = ZLINE - c.s;
    if (t.roads[r].zebra && z > -0.01) {
      if (everyone(g).some((o) => o !== c && !o.box && o.lane === c.lane && o.s > c.s && o.s - CAR < Z1 + CAR + 0.35)) space = Math.min(space, z);
      else if ((goes || clear) && z < 0.03 + c.v * dt && asked(g, r)) { oops('zebra'); return; }
    }
    if (goalOf(g).road === r && DOOR - c.s > -0.02) { door = DOOR - c.s; space = Math.min(space, door); }
    const far = LINE - c.s;
    if (!c.go) {
      if (to < 0) { space = Math.min(space, far); if (far < 0.05 && goes) h.which = true; }
      else {
        const n = laneTo(t, c.lane), x = far < 1 ? look(g, c, to, 1.1) : undefined;
        const k = t.control[n][d], light = k === 'light' ? lightOf(g, n, d) : undefined;
        const wrong: Mistake | undefined = !open(t, to) ? 'entry' : !allowed(t, c.lane, to) ? 'only' : k === 'stop' && !c.stood ? 'stop' : light && (light.is === 'red' || light.is === 'ready') ? 'red' : light?.is === 'amber' && light.since > 1.1 ? 'amber' : x?.rule;
        if (goes && wrong && far < 0.03 + c.v * dt) { oops(wrong); c.s = Math.min(c.s, LINE); return; }
        if (!wrong && x?.full) space = Math.min(space, far);
        else if (goes && !wrong && far < 0.03 + c.v * dt) { c.go = true; c.next = to; }
        else if (!goes) space = Math.min(space, Math.max(far, 0));
      }
    }
    if (t.roads[r].slow && c.s > SIGN_START + 0.55 && c.s < SIGN_BEFORE && c.v > SLOW * 1.25) { oops('speed'); return; }
  }
  if (drive(g, c, dt, goes || clear ? cruise(g, c) : 0, space)) g.held = g.want;
  if (door < 0.03 && c.v < 0.1 && !c.box) {
    g.home++; g.hand = 1.6; h.delivered = true; c.go = false;
    if (g.home >= t.homes.length) { g.phase = 'over'; h.done = true; }
  }
}

/** One step of the town (at most 0.05 seconds). While a pizza is handed over the player's car waits. */
export function step(g: Game, dt: number, want: number, h: Happened): void {
  g.time += dt; g.want = want;
  for (const w of g.walkers) walk(g, w, dt, h);
  if (g.hand > 0) { g.hand -= dt; g.me.v = 0; } else if (g.phase === 'play') player(g, dt, h);
  if (!h.mistake) for (const c of g.cars) others(g, c, dt);
}

/** The way that is left to the next house, as lanes, the one the car is on first. */
export function routeOf(g: Game): number[] { const l = g.me.box ? g.me.next : g.me.lane, r = goalOf(g).road; return l >> 1 === r && (g.me.box || g.me.s <= DOOR) ? [l] : wayTo(g.town, l, r) ?? [l]; }
/** The sign that comes next for the player, for the large picture beside the arrows. */
export function signAhead(g: Game): SignId | undefined {
  const c = g.me, l = c.box ? c.next : c.lane, s = c.box ? -1 : c.s, to = c.box ? -1 : choose(g);
  if (to >= 0 && !open(g.town, to)) return 'noentry';
  return signsOn(g.town, l).find((x) => x.s >= s - 0.3)?.id;
}

// ---------------------------------------------------------------------------------------------------- what is kept

const KEY = 'pizza';
export interface Kept { trip: number; stars: number[] }
export async function loadPizza(): Promise<Kept> {
  const k = await secureGet<{ trip?: unknown; stars?: unknown }>(KEY).catch(() => undefined), raw = Array.isArray(k?.stars) ? k.stars : [];
  const stars = TRIPS.map((_, i) => (Number.isInteger(raw[i]) && raw[i] >= 0 && raw[i] <= 3 ? (raw[i] as number) : 0));
  const last = Math.min(TRIPS.length - 1, stars.findIndex((s) => !s) < 0 ? TRIPS.length - 1 : stars.findIndex((s) => !s));
  return { trip: Number.isInteger(k?.trip) && (k!.trip as number) >= 0 && (k!.trip as number) <= last ? (k!.trip as number) : last, stars };
}
export const savePizza = (k: Kept) => secureSet(KEY, { trip: k.trip, stars: k.stars });
/** Trips open one after the other. */
export const openTrips = (stars: number[]) => { const i = stars.findIndex((s) => !s); return i < 0 ? TRIPS.length : i + 1; };
