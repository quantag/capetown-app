// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Bomber: four little miners in a maze of steel blocks and crates. You put a charge down and run. It blows up along the
 * corridors, breaks crates (some hide a find) and knocks out every miner it reaches, the one who laid it too.
 * The last one standing wins the round. This file has the rules and the computer's miners and knows nothing of a
 * picture or a network; every random number comes in through `rnd`, and a field is made whole from its seed.
 *
 * Places are in cells, the middle of a cell is a whole number. A miner is off the middle along one axis at most.
 */
import { seeded } from './duel';

export const W = 13, H = 11, CELLS = W * H, MINERS = 4, STEP = 1 / 60;
export const FLOOR = 0, ROCK = 1, CRATE = 2, MORE = 3, FAR = 4, SHOES = 5, SHIELD = 6;
export const FUSE = 2.3, BURN = 0.5;
export const MAX_BOMBS = 6, MAX_REACH = 8, MAX_SHOES = 4;
/** After this long the roof comes down, cell by cell along a spiral from the outside to the middle. */
export const CLOSE_S = 75, CLOSE_STEP = 0.36;
export const LIVES = 3;
/** Between people: whoever wins this many rounds wins the match; it never has more than MAX_ROUNDS. */
export const WINS = 2, MAX_ROUNDS = 7;
export const SCORE_MAX = 500_000;
export const THEMES = 5;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export type Dir = -1 | 0 | 1 | 2 | 3;
export type Kind = 'me' | 'bot' | 'net';
export const HOMES: [number, number][] = [[1, 1], [W - 2, H - 2], [W - 2, 1], [1, H - 2]];
export const NAMES = ['Red', 'Blue', 'Green', 'Yellow'];
export const COLOURS = ['#e5533d', '#3d87e0', '#46a552', '#eab02c'];

export interface Miner {
  kind: Kind; x: number; y: number;
  /** Which way the miner looks, and whether they are walking. */
  dir: 0 | 1 | 2 | 3; moving: boolean;
  alive: boolean;
  /** Seconds since the miner was knocked out. */
  down: number;
  bombs: number; reach: number; shoes: number; shield: boolean;
  /** Seconds during which no blast hurts. */
  safe: number;
  /** For the computer: how good (0..1), the cell it walks to, how long it waits, and until it lays the next charge. */
  skill: number; tx: number; ty: number; wait: number; cool: number;
}
export interface Bomb { x: number; y: number; by: number; reach: number; left: number }
/** One cell on fire. `d`: -1 the middle, else the way the flame runs; `tip` at its end. */
export interface Fire { x: number; y: number; by: number; t: number; d: Dir; tip: boolean }
export interface Game {
  phase: 'ready' | 'play' | 'won' | 'over';
  round: number; seed: number;
  /** Seconds in this round; below zero nobody moves yet. `total` counts all rounds. */
  t: number; total: number;
  cells: Uint8Array; hidden: Uint8Array;
  bombs: Bomb[]; fire: Fire[]; who: Miner[]; me: number;
  score: number; lives: number; wins: number[];
  /** Who won the round (or the match, when it is over); -1 for nobody. */
  winner: number;
  /** Who won the last round. */
  last: number;
  /** How long at most one miner has been left; and how long the result still stands before it goes on. */
  settle: number; pause: number;
  /** How many cells of the spiral are closed. */
  closed: number;
  /** A match between people, and whether this device keeps it. */
  net: boolean; keeper: boolean;
}
/** `alt`: a second direction that is held too; it counts when the first one is blocked, so a turn can be asked for early. */
export interface Input { dir: Dir; alt?: Dir; bomb: boolean }
export interface Happened {
  bomb?: { by: number; x: number; y: number; reach: number }[];
  boom?: { x: number; y: number; by: number }[];
  broke?: { x: number; y: number }[];
  got?: { i: number; x: number; y: number; what: number }[];
  out?: { i: number; by: number }[];
  saved?: number[];
  fell?: { x: number; y: number }[];
  /** The round is decided; the solo game goes on with the next one; the game is over. */
  won?: boolean; next?: boolean; over?: boolean;
}

export const at = (x: number, y: number) => y * W + x;
const inside = (x: number, y: number) => x > 0 && y > 0 && x < W - 1 && y < H - 1;
/** The cells in the order in which the roof comes down. */
export const SPIRAL: number[] = (() => {
  const out: number[] = [], seen = new Set<number>();
  let x = 1, y = 1, d = 1;
  for (let n = 0; n < (W - 2) * (H - 2); n++) {
    out.push(at(x, y)); seen.add(at(x, y));
    if (!inside(x + DX[d], y + DY[d]) || seen.has(at(x + DX[d], y + DY[d]))) d = (d + 1) % 4;
    x += DX[d]; y += DY[d];
  }
  return out;
})();
const TURN_OF = (() => { const a = new Int16Array(CELLS).fill(-1); SPIRAL.forEach((c, n) => { a[c] = n; }); return a; })();
/** In how many seconds the roof comes down on a cell. */
export const closesIn = (g: Game, c: number) => (TURN_OF[c] < 0 ? Infinity : CLOSE_S + TURN_OF[c] * CLOSE_STEP - g.t);

/** Rock that stands or is missing in each of the five mines, as changes to the pillars on every second cell. One quarter; the rest mirrors it. */
const PLANS: { off: [number, number][]; on: [number, number][] }[] = [
  { off: [], on: [] },
  { off: [[4, 4], [6, 2]], on: [] },
  { off: [[6, 4], [2, 4]], on: [[4, 5]] },
  { off: [[4, 2], [6, 4]], on: [[5, 4]] },
  { off: [[2, 2], [4, 4], [6, 4]], on: [[6, 3], [3, 4]] },
];
/** The field of a round, whole from its seed: rock, crates, and what the crates hide. */
export function makeField(round: number, seed: number): { cells: Uint8Array; hidden: Uint8Array } {
  const rnd = seeded(String(seed)).rnd, cells = new Uint8Array(CELLS), hidden = new Uint8Array(CELLS), plan = PLANS[(round - 1) % PLANS.length];
  const L = W - 1, B = H - 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!inside(x, y) || (x % 2 === 0 && y % 2 === 0)) cells[at(x, y)] = ROCK;
  const all = (list: [number, number][], v: number) => { for (const [x, y] of list) for (const [a, b] of [[x, y], [L - x, y], [x, B - y], [L - x, B - y]]) cells[at(a, b)] = v; };
  all(plan.off, FLOOR); all(plan.on, ROCK);
  const free = (x: number, y: number) => HOMES.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) <= 1);
  const crates: number[] = [];
  for (let y = 1; y < B; y++) for (let x = 1; x < L; x++) { const c = at(x, y); if (cells[c] === FLOOR && !free(x, y) && rnd() < 0.76) { cells[c] = CRATE; crates.push(c); } }
  // The finds lie under crates drawn by lot; always the same number of each, so that no field is a poor one.
  for (let i = crates.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [crates[i], crates[j]] = [crates[j], crates[i]]; }
  const finds = [...Array(8).fill(MORE), ...Array(8).fill(FAR), ...Array(5).fill(SHOES), ...Array(3).fill(SHIELD)] as number[];
  finds.forEach((f, n) => { if (n < crates.length) hidden[crates[n]] = f; });
  return { cells, hidden };
}

const newMiner = (kind: Kind, i: number, skill: number): Miner => ({ kind, x: HOMES[i][0], y: HOMES[i][1], dir: i % 2 ? 0 : 2, moving: false, alive: true, down: 0, bombs: 1, reach: 2, shoes: 0, shield: false, safe: 0, skill, tx: HOMES[i][0], ty: HOMES[i][1], wait: 0.2 + i * 0.13, cool: 0 });
/** How good the computer's miner `n` is in a round of the game alone. */
export const skillFor = (round: number, n: number) => Math.min(1, 0.12 + (round - 1) * 0.13 + n * 0.08);
/** Sets the miners and the field for a round. */
export function setRound(g: Game, round: number, seed: number, lead: number) {
  const f = makeField(round, seed);
  g.round = round; g.seed = seed; g.t = -lead; g.cells = f.cells; g.hidden = f.hidden; g.bombs = []; g.fire = []; g.closed = 0; g.settle = 0; g.pause = 0; g.winner = -1; g.phase = 'play';
  let n = 0;
  g.who = g.who.map((m, i) => newMiner(m.kind, i, g.net ? m.skill : m.kind === 'bot' ? skillFor(round, n++) : 1));
}
export const newSeed = (rnd: () => number) => Math.floor(rnd() * 0xffffffff) >>> 0;
export function newGame(rnd: () => number, kinds: Kind[] = ['me', 'bot', 'bot', 'bot'], me = 0, from: Kept = { round: 1, score: 0, lives: LIVES }): Game {
  const g: Game = { phase: 'ready', round: 1, seed: 0, t: 0, total: 0, cells: new Uint8Array(0), hidden: new Uint8Array(0), bombs: [], fire: [], who: kinds.map((k, i) => newMiner(k, i, 0.5)), me, score: from.score, lives: from.lives, wins: kinds.map(() => 0), winner: -1, last: -1, settle: 0, pause: 0, closed: 0, net: false, keeper: false };
  setRound(g, from.round, newSeed(rnd), 0);
  g.phase = 'ready';
  return g;
}

export interface Kept { round: number; score: number; lives: number }
/** What is kept on the device: the best score, and the game at the start of its round. */
export function keptFrom(x: unknown): { best: number; game?: Kept } {
  const o = x as { best?: unknown; game?: { round?: unknown; score?: unknown; lives?: unknown } } | undefined, whole = (v: unknown, a: number, b: number): v is number => Number.isInteger(v) && (v as number) >= a && (v as number) <= b;
  const best = whole(o?.best, 0, SCORE_MAX) ? o!.best as number : 0, k = o?.game;
  return { best, game: k && whole(k.round, 1, 999) && whole(k.score, 0, SCORE_MAX) && whole(k.lives, 1, LIVES) ? { round: k.round, score: k.score, lives: k.lives } : undefined };
}

export const speedOf = (m: Miner) => (3.5 + 0.5 * m.shoes) * (m.kind === 'bot' ? 0.82 + 0.18 * m.skill : 1);
const solid = (v: number) => v === ROCK || v === CRATE;
export const bombAt = (g: Game, x: number, y: number) => g.bombs.find((b) => b.x === x && b.y === y);
/** May this miner step onto the cell? A charge is in the way unless the miner still stands partly on it. */
function shut(g: Game, m: Miner, x: number, y: number): boolean {
  if (solid(g.cells[at(x, y)])) return true;
  return !!bombAt(g, x, y) && (Math.abs(m.x - x) > 0.999 || Math.abs(m.y - y) > 0.999);
}
/** Walks `dist` cells in direction `d`. Beside a corner the miner slides around it, so that a turn need not be exact. */
export function walk(g: Game, m: Miner, d: 0 | 1 | 2 | 3, dist: number): boolean {
  m.dir = d;
  const side = DX[d] !== 0, s = side ? DX[d] : DY[d], x0 = m.x, y0 = m.y;
  for (let guard = 0; dist > 1e-6 && guard < 8; guard++) {
    const along = side ? m.x : m.y, across = side ? m.y : m.x, lane = Math.round(across), off = across - lane;
    const cell = (a: number, l: number): [number, number] => (side ? [a, l] : [l, a]);
    const set = (a: number, l: number) => { if (side) { m.x = a; m.y = l; } else { m.y = a; m.x = l; } };
    if (Math.abs(off) > 1e-6) {
      // Between two lanes: into the nearer one if it is open ahead, else into the other.
      const a = Math.round(along), other = lane + Math.sign(off);
      const to = !shut(g, m, ...cell(a + s, lane)) ? lane : !shut(g, m, ...cell(a + s, other)) ? other : lane;
      if (to === lane && shut(g, m, ...cell(a + s, lane))) break;
      const need = Math.abs(to - across), go = Math.min(need, dist);
      set(a, go === need ? to : across + Math.sign(to - across) * go); dist -= go;
      continue;
    }
    const next = s > 0 ? Math.floor(along + 1e-6) + 1 : Math.ceil(along - 1e-6) - 1;
    if (shut(g, m, ...cell(next, lane))) { set(Math.round(along), lane); break; }
    const need = Math.abs(next - along), go = Math.min(need, dist);
    set(go === need ? next : along + s * go, lane); dist -= go;
  }
  return Math.abs(m.x - x0) + Math.abs(m.y - y0) > 1e-6;
}

/** The cells a charge would reach from a place: with the crate at the end of a way, not with rock. */
export function reachOf(cells: Uint8Array, x: number, y: number, reach: number): { x: number; y: number; d: Dir; tip: boolean }[] {
  const out: { x: number; y: number; d: Dir; tip: boolean }[] = [{ x, y, d: -1, tip: false }];
  for (let d = 0 as 0 | 1 | 2 | 3; d < 4; d++) for (let n = 1; n <= reach; n++) {
    const cx = x + DX[d] * n, cy = y + DY[d] * n, v = cells[at(cx, cy)];
    if (v === ROCK) break;
    out.push({ x: cx, y: cy, d, tip: n === reach || v === CRATE });
    if (v === CRATE) break;
  }
  return out;
}
/** A charge goes down where the miner stands, if they have one left and the place is free. */
export function lay(g: Game, i: number, out: Happened): boolean {
  const m = g.who[i], x = Math.round(m.x), y = Math.round(m.y);
  if (!m.alive || g.t < 0 || bombAt(g, x, y) || g.cells[at(x, y)] === ROCK || g.bombs.filter((b) => b.by === i).length >= m.bombs) return false;
  g.bombs.push({ x, y, by: i, reach: m.reach, left: FUSE });
  (out.bomb ??= []).push({ by: i, x, y, reach: m.reach });
  return true;
}
function blow(g: Game, b: Bomb, out: Happened) {
  // One charge sets off the next. The crates are cleared away only after all of them, so that two charges at one crate both stop at it.
  const todo = [b], broken = new Set<number>(), burnt = new Set<number>();
  for (let n = 0; n < todo.length; n++) {
    const q = todo[n];
    (out.boom ??= []).push({ x: q.x, y: q.y, by: q.by });
    for (const f of reachOf(g.cells, q.x, q.y, q.reach)) {
      const c = at(f.x, f.y), v = g.cells[c];
      if (v === CRATE) { if (!g.net && q.by === g.me && !broken.has(c)) g.score = Math.min(SCORE_MAX, g.score + 10); broken.add(c); } else if (v > CRATE) burnt.add(c);
      g.fire.push({ x: f.x, y: f.y, by: q.by, t: 0, d: f.d, tip: f.tip });
      const other = bombAt(g, f.x, f.y);
      if (other && !todo.includes(other)) todo.push(other);
    }
  }
  g.bombs = g.bombs.filter((q) => !todo.includes(q));
  for (const c of burnt) g.cells[c] = FLOOR;
  for (const c of broken) { g.cells[c] = g.hidden[c] || FLOOR; (out.broke ??= []).push({ x: c % W, y: Math.floor(c / W) }); }
}

/** What a find does. */
export function take(m: Miner, what: number) {
  if (what === MORE) m.bombs = Math.min(MAX_BOMBS, m.bombs + 1);
  else if (what === FAR) m.reach = Math.min(MAX_REACH, m.reach + 1);
  else if (what === SHOES) m.shoes = Math.min(MAX_SHOES, m.shoes + 1);
  else if (what === SHIELD) m.shield = true;
}
/** Knocks a miner out (the owner of the miner decides that, also between people). */
export function knock(g: Game, i: number, by: number, out: Happened) {
  const m = g.who[i]; if (!m.alive) return;
  m.alive = false; m.down = 0; m.moving = false;
  (out.out ??= []).push({ i, by });
  if (!g.net && by === g.me && i !== g.me) g.score = Math.min(SCORE_MAX, g.score + 200);
}

// ---------- the computer's miners ----------
/** In how many seconds each cell burns (Infinity: no danger known), with a charge that is only thought of as well. */
export function dangers(g: Game, extra?: Bomb, blind = 0, own = -1): Float32Array {
  const D = new Float32Array(CELLS).fill(Infinity);
  const list = [...g.bombs.filter((b) => b.by === own || FUSE - b.left >= blind), ...(extra ? [extra] : [])].sort((a, b) => a.left - b.left).map((b) => ({ b, when: Math.max(0, b.left), cells: reachOf(g.cells, b.x, b.y, b.reach) }));
  // A charge that lies in the way of an earlier one goes off with it.
  for (let round = 0; round < list.length; round++) {
    let changed = false;
    for (const p of list) for (const f of p.cells) for (const q of list) if (q.b.x === f.x && q.b.y === f.y && q.when > p.when) { q.when = p.when; changed = true; }
    if (!changed) break;
  }
  for (const p of list) for (const f of p.cells) { const c = at(f.x, f.y); D[c] = Math.min(D[c], p.when); }
  for (const f of g.fire) D[at(f.x, f.y)] = 0;
  if (g.t > CLOSE_S - 3) for (const c of SPIRAL) { const s = closesIn(g, c); if (s > 0 && s < 3) D[c] = Math.min(D[c], s); }
  return D;
}
interface Ways { dist: Int16Array; from: Int16Array; order: number[] }
/** Every cell the miner can walk to without being in a blast on the way. */
function ways(g: Game, m: Miner, D: Float32Array, barred = -1): Ways {
  const start = at(Math.round(m.x), Math.round(m.y)), dist = new Int16Array(CELLS).fill(-1), from = new Int16Array(CELLS).fill(-1), order = [start], per = 1 / speedOf(m);
  dist[start] = 0;
  for (let n = 0; n < order.length; n++) {
    const c = order[n], x = c % W, y = (c / W) | 0;
    for (let d = 0; d < 4; d++) {
      const e = at(x + DX[d], y + DY[d]);
      if (dist[e] >= 0 || e === barred || solid(g.cells[e]) || bombAt(g, x + DX[d], y + DY[d])) continue;
      const come = (dist[c] + 0.4) * per, gone = (dist[c] + 1.65) * per;
      if (!(D[e] === Infinity || gone < D[e] || (closesIn(g, e) > 3 && come > D[e] + BURN + 0.08))) continue;
      dist[e] = dist[c] + 1; from[e] = c; order.push(e);
    }
  }
  return { dist, from, order };
}
const firstStep = (w: Ways, c: number): number => { let k = c; while (w.dist[k] > 1) k = w.from[k]; return k; };
function wayOut(w: Ways, D: Float32Array): number { for (const c of w.order) if (D[c] === Infinity) return c; return -1; }
/** What the computer does next: the neighbour cell it walks to (or stays), and whether it lays a charge first. */
export function think(g: Game, i: number, rnd: () => number): { to: number; bomb: boolean; wait: number } {
  const m = g.who[i], here = at(Math.round(m.x), Math.round(m.y)), hx = here % W, hy = (here / W) | 0, s = m.skill;
  // A weak one sees a new charge only after a moment, and now and then does not look at all.
  const D = dangers(g, undefined, (1 - s) * 1.1, i);
  const stroll = () => { const o = [0, 1, 2, 3].map((d) => at(hx + DX[d], hy + DY[d])).filter((c) => !solid(g.cells[c]) && !bombAt(g, c % W, (c / W) | 0) && (D[c] === Infinity || (D[here] < Infinity && D[c] > 1))); return o.length ? o[Math.floor(rnd() * o.length)] : here; };
  if (D[here] < Infinity) {
    const w = ways(g, m, D), c = wayOut(w, D);
    if (c >= 0) return { to: firstStep(w, c), bomb: false, wait: 0 };
    // No way out is known: to wherever the blast comes last.
    let best = here; for (const q of w.order) if (D[q] > D[best]) best = q;
    return { to: best === here ? stroll() : firstStep(w, best), bomb: false, wait: 0 };
  }
  if (rnd() < (1 - s) * 0.05) return { to: stroll(), bomb: false, wait: rnd() * 0.3 };
  const foes = g.who.filter((q, n) => n !== i && q.alive).map((q) => at(Math.round(q.x), Math.round(q.y)));
  const worth = (c: number) => {
    let boxes = 0, hit = 0;
    for (const f of reachOf(g.cells, c % W, (c / W) | 0, m.reach)) { const e = at(f.x, f.y); if (g.cells[e] === CRATE) boxes++; else if (g.cells[e] > CRATE) boxes -= 1.5; if (foes.includes(e)) hit++; }
    return { boxes, hit };
  };
  const w = ways(g, m, D), can = g.bombs.filter((b) => b.by === i).length < m.bombs && m.cool <= 0;
  if (can) {
    const v = worth(here);
    const D2 = dangers(g, { x: hx, y: hy, by: i, reach: m.reach, left: FUSE });
    // A good one sees when a charge here would leave somebody with no way out.
    const trap = s > 0.35 && g.who.some((q, n) => n !== i && q.alive && Math.abs(q.x - hx) + Math.abs(q.y - hy) < 5 && D2[at(Math.round(q.x), Math.round(q.y))] < Infinity && wayOut(ways(g, q, D2, here), D2) < 0);
    if (trap || v.boxes > 0 || (v.hit > 0 && rnd() < 0.25 + 0.75 * s)) {
      const w2 = ways(g, m, D2), c = wayOut(w2, D2);
      if (c >= 0) return { to: firstStep(w2, c), bomb: true, wait: 0 };
    }
  }
  let best = here, most = 0.01;
  for (const c of w.order) {
    if (D[c] < Infinity || closesIn(g, c) < 5) continue;
    let v = 0;
    if (g.cells[c] > CRATE) v += 6;
    const k = worth(c);
    v += k.boxes > 0 ? 1.6 + k.boxes : 0;
    v += k.hit * (1 + 4 * s);
    // Nothing left to break: towards the others, and with the roof coming down towards the middle.
    for (const f of foes) v += s * 1.2 / (1 + Math.abs(f % W - c % W) + Math.abs(((f / W) | 0) - ((c / W) | 0)));
    if (g.t > CLOSE_S - 12) v += TURN_OF[c] / 12;
    v = v - w.dist[c] * 0.32 + rnd() * 0.4;
    if (c === here) v -= 0.5;
    if (v > most) { most = v; best = c; }
  }
  if (best === here) return { to: here, bomb: false, wait: 0.12 + rnd() * 0.25 };
  const to = firstStep(w, best);
  return { to, bomb: false, wait: D[to] === Infinity && rnd() < (1 - s) * 0.25 ? rnd() * 0.45 : 0 };
}
function drive(g: Game, i: number, rnd: () => number, out: Happened) {
  const m = g.who[i];
  m.cool -= STEP;
  if (m.wait > 0) { m.wait -= STEP; m.moving = false; return; }
  let dist = speedOf(m) * STEP;
  const there = () => Math.abs(m.x - m.tx) + Math.abs(m.y - m.ty) < 1e-6;
  if (there()) {
    const k = think(g, i, rnd);
    if (k.bomb && lay(g, i, out)) m.cool = (1 - m.skill) * 2.6 + rnd() * 0.5;
    m.tx = k.to % W; m.ty = (k.to / W) | 0; m.wait = k.wait;
    if (k.wait > 0 || there()) { m.moving = false; return; }
  }
  // A charge or a fallen rock came into the way: back to the middle of the cell it stands in.
  const d = Math.abs(m.x - m.tx) > 1e-6 ? (m.tx > m.x ? 1 : 3) : m.ty > m.y ? 2 : 0;
  dist = Math.min(dist, Math.abs(m.x - m.tx) + Math.abs(m.y - m.ty));
  m.moving = walk(g, m, d, dist);
  if (!m.moving) { m.tx = Math.round(m.x); m.ty = Math.round(m.y); m.x = m.tx; m.y = m.ty; }
}
/** For tests, and for a device whose player is away: the computer in the place of a player. */
export function pilot(g: Game, i: number, rnd: () => number): { dir: Dir; bomb: boolean } {
  const m = g.who[i], out = { dir: -1 as Dir, bomb: false };
  if (Math.abs(m.x - m.tx) + Math.abs(m.y - m.ty) < 0.07) { const k = think(g, i, rnd); m.tx = k.to % W; m.ty = (k.to / W) | 0; out.bomb = k.bomb; }
  if (Math.abs(m.x - m.tx) > 0.05) out.dir = m.tx > m.x ? 1 : 3; else if (Math.abs(m.y - m.ty) > 0.05) out.dir = m.ty > m.y ? 2 : 0;
  return out;
}

// ---------- the clockwork ----------
export function step(g: Game, input: Input, rnd: () => number, out: Happened) {
  if (g.phase === 'ready' || g.phase === 'over') return;
  g.t += STEP; if (g.phase === 'play') g.total += STEP;
  if (g.t < 0) return;
  g.who.forEach((m, i) => {
    if (!m.alive) { m.down += STEP; return; }
    m.safe = Math.max(0, m.safe - STEP);
    if (m.kind === 'net') return;
    if (m.kind === 'bot') { if (g.phase === 'play') drive(g, i, rnd, out); else m.moving = false; }
    else { if (input.bomb) lay(g, i, out); const d = speedOf(m) * STEP, alt = input.alt ?? -1; m.moving = input.dir >= 0 && (walk(g, m, input.dir as 0, d) || (alt >= 0 && walk(g, m, alt as 0, d))); if (input.dir >= 0 && !m.moving) m.dir = input.dir as 0; }
    const x = Math.round(m.x), y = Math.round(m.y), c = at(x, y), v = g.cells[c];
    if (v > CRATE) { take(m, v); g.cells[c] = FLOOR; (out.got ??= []).push({ i, x, y, what: v }); if (i === g.me && !g.net) g.score = Math.min(SCORE_MAX, g.score + 30); }
  });
  for (const b of g.bombs) b.left -= STEP;
  for (;;) { const b = g.bombs.find((q) => q.left <= 0); if (!b) break; blow(g, b, out); }
  for (const f of g.fire) f.t += STEP;
  g.fire = g.fire.filter((f) => f.t < BURN);
  // The roof.
  while (g.closed < SPIRAL.length && g.t >= CLOSE_S + g.closed * CLOSE_STEP) {
    const c = SPIRAL[g.closed++], x = c % W, y = (c / W) | 0;
    if (g.cells[c] !== ROCK) (out.fell ??= []).push({ x, y });
    g.cells[c] = ROCK; g.bombs = g.bombs.filter((b) => b.x !== x || b.y !== y);
  }
  if (g.phase === 'play') g.who.forEach((m, i) => {
    if (!m.alive || m.kind === 'net') return;
    const x = Math.round(m.x), y = Math.round(m.y);
    if (g.cells[at(x, y)] === ROCK) { knock(g, i, -1, out); return; }
    if (m.safe > 0) return;
    const f = g.fire.find((q) => q.x === x && q.y === y); if (!f) return;
    if (m.shield) { m.shield = false; m.safe = 1.5; (out.saved ??= []).push(i); return; }
    knock(g, i, f.by, out);
  });
  if (g.phase === 'play') {
    const left = g.who.map((_, i) => i).filter((i) => g.who[i].alive), lost = !g.net && !g.who[g.me].alive;
    g.settle = left.length <= 1 || lost ? g.settle + STEP : 0;
    // A moment later, because the last two may fall to the same blast.
    if (g.settle > 0.9 && (!g.net || g.keeper)) decide(g, lost ? -1 : left[0] ?? -1, out);
    return;
  }
  g.pause -= STEP;
  if (g.pause > 0 || g.net) return;
  if (g.lives <= 0) { g.phase = 'over'; g.winner = -1; out.over = true; return; }
  setRound(g, g.winner === g.me ? g.round + 1 : g.round, newSeed(rnd), 1.2); out.next = true;
}
/** The round has its winner (or none). Alone that is a round won or a life lost; between people it may end the match. */
export function decide(g: Game, winner: number, out: Happened) {
  g.phase = 'won'; g.winner = g.last = winner; g.pause = g.net ? 3.2 : 2.2; out.won = true;
  if (g.net) { if (winner >= 0) g.wins[winner]++; settleMatch(g, out); return; }
  if (winner === g.me) g.score = Math.min(SCORE_MAX, g.score + 500 + 100 * g.round + Math.max(0, Math.round((CLOSE_S - g.t) * 5))); else g.lives--;
}
/** Is the match decided? */
export function settleMatch(g: Game, out: Happened) {
  if (Math.max(...g.wins) < WINS && g.round < MAX_ROUNDS) return;
  g.phase = 'over'; g.winner = standings(g)[0]; out.over = true;
}
/** From first to last in a match. */
export const standings = (g: Game) => g.wins.map((_, i) => i).sort((a, b) => g.wins[b] - g.wins[a] || (b === g.winner ? 1 : 0) - (a === g.winner ? 1 : 0) || a - b);
/** Moves the game on by `time` seconds in whole steps; returns what is left over. A charge is laid in the first step only. */
export function run(g: Game, time: number, input: Input, rnd: () => number, out: Happened): number {
  let bomb = input.bomb;
  while (time >= STEP) { step(g, { ...input, bomb }, rnd, out); bomb = false; time -= STEP; }
  return time;
}
/** A charge laid by somebody on another device. */
export function addBomb(g: Game, b: { by: number; x: number; y: number; reach: number }, left: number) {
  if (g.t < -1 || bombAt(g, b.x, b.y) || solid(g.cells[at(b.x, b.y)])) return false;
  g.bombs.push({ x: b.x, y: b.y, by: b.by, reach: b.reach, left });
  return true;
}
/** The clock of this device stood still for a while: the charges that went off meanwhile are gone without a blast here. */
export function catchUp(g: Game, t: number) { const d = t - g.t; g.t = t; if (d > 0) { for (const b of g.bombs) b.left -= d; g.bombs = g.bombs.filter((b) => b.left > 0); g.fire = []; } }
