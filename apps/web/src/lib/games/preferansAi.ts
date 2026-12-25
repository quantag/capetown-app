// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { MISERE, NT, PASS, bids, contracts, hand, ledSuit, levelOf, next, owed, playable, says, shown, suitOf, trickWinner, trumpOf, worth, type Deal, type Game, type Seat, type Trick } from './preferans';
import { Solver } from './preferansSolver';
import { MIS, NT as NTS, SIDE, TRUMP } from './preferansTables';

/**
 * The computer players of Preferans. They do not look at anybody's cards: `imagine` takes only what the player at
 * that seat may know (own cards, open cards, what was played, who had to discard, how the others bid) and deals the
 * rest by chance. Each decision is tried on a number of such deals with the solver, and the best on average is made.
 */
type Rng = () => number;
const bit = (h: number[]) => h.reduce((x, c) => x | 1 << c, 0);
/** What ten cards are worth: tricks with trump `t` (4: no trumps), or on a misère (5) the tricks it would cost. */
export function strength(m: number, t: number): number {
  let v = 0;
  for (let s = 0; s < 4; s++) v += (t === 5 ? MIS : t === NT ? NTS : s === t ? TRUMP : SIDE)[m >>> (s * 8) & 255];
  return v;
}
/** The ways to put two of twelve cards away, best first. */
function drops(h: number[], t: number, n: number): { two: [number, number]; m: number; v: number }[] {
  const all = bit(h), out: { two: [number, number]; m: number; v: number }[] = [];
  for (let i = 0; i < h.length; i++) for (let j = 0; j < i; j++) {
    const m = all & ~(1 << h[i] | 1 << h[j]), v = strength(m, t) * (t === 5 ? -1 : 1);
    if (n === 1) { if (!out.length || v > out[0].v) out[0] = { two: [h[i], h[j]], m, v }; } else out.push({ two: [h[i], h[j]], m, v });
  }
  return n === 1 ? out : out.sort((a, b) => b.v - a.v).slice(0, n);
}

// ---- what is known ----
/** Suits a player has shown not to hold. */
function voids(d: Deal): boolean[][] {
  const out = [0, 1, 2].map(() => [false, false, false, false]), trump = d.contract === undefined ? NT : trumpOf(d.contract);
  for (const t of d.tricks) for (const { s, c } of t.cards) if (suitOf(c) !== t.suit) { out[s][t.suit] = true; if (trump !== NT && suitOf(c) !== trump) out[s][trump] = true; }
  return out;
}
/** The talon cards of an all-pass that have been turned up so far. */
const turned = (d: Deal) => { const done = d.tricks.filter((t) => t.winner !== undefined).length; return d.talon.slice(0, Math.min(2, done + 1)); };

interface World { hands: number[]; talon: number[] }
/** A source of deals that fit what the player at seat `me` knows. */
export function imagine(d: Deal, me: Seat, rnd: Rng): () => World {
  const fixed: (number[] | undefined)[] = [undefined, undefined, undefined];
  fixed[me] = d.hands[me];
  const p = d.contract === undefined && d.phase !== 'drop' && d.phase !== 'game' ? undefined : d.declarer;
  if (shown(d)) for (let s = 0; s < 3; s++) if (s !== p) fixed[s] = d.hands[s];
  const allPass = d.phase === 'play' && d.contract === undefined, seen = allPass ? turned(d) : [];
  const gone = new Set<number>(seen);
  for (const t of d.tricks) for (const { c } of t.cards) gone.add(c);
  for (const h of fixed) for (const c of h ?? []) gone.add(c);
  if (p === me) for (const c of d.dropped) gone.add(c);
  const unseen: number[] = []; for (let c = 0; c < 32; c++) if (!gone.has(c)) unseen.push(c);
  // Places for the unseen cards: the hidden hands, and 3 for the two cards that nobody plays.
  const room = [0, 1, 2, 3].map((s) => (s < 3 ? (fixed[s] ? 0 : d.hands[s].length) : 0));
  room[3] = unseen.length - room[0] - room[1] - room[2];
  const no = voids(d), foreign = p !== undefined && p !== me;
  const may = (c: number, s: number) => (s < 3 ? room[s] > 0 && !no[s][suitOf(c)] && !(foreign && s !== p && d.talon.includes(c)) : room[3] > 0);
  const places = new Map(unseen.map((c) => [c, [0, 1, 2, 3].filter((s) => may(c, s))]));
  const played = [0, 1, 2].map((s) => bit(d.tricks.flatMap((t) => t.cards.filter((x) => x.s === s).map((x) => x.c))));
  const deal = (): number[] | null => {
    const left = [...room], out = [0, 0, 0, 0];
    const order = unseen.map((c) => ({ c, k: places.get(c)!.length + rnd() * 0.9 })).sort((a, b) => a.k - b.k);
    for (const { c } of order) {
      const ps = places.get(c)!; let sum = 0; for (const s of ps) sum += left[s];
      if (!sum) return null;
      let x = rnd() * sum, at = ps[0];
      for (const s of ps) { x -= left[s]; if (x < 0) { at = s; break; } }
      out[at] |= 1 << c; left[at]--;
    }
    return out;
  };
  /** How well the words of the auction fit these cards, 0 to 1. */
  const fits = (h: number[]): number => {
    let w = 1;
    for (let s = 0; s < 3; s++) {
      if (s === me) continue;
      const m = h[s] | played[s];
      if (s === p) {
        if (d.contract === undefined) continue;
        const t = d.contract === MISERE ? 5 : trumpOf(d.contract), v = strength(m, t);
        // On average a contract is named with half a trick in hand (measured over some hundred deals).
        const off = t === 5 ? v - 0.8 : levelOf(d.contract) + 0.6 - v;
        if (off > 0) w *= Math.exp(-4 * off * off);
        // Nobody puts away what the contract needs.
        if (room[3] === 2) { const all = m | h[3], best = drops(cards(all), t, 1)[0].v * (t === 5 ? -1 : 1); w *= Math.exp(-1.5 * Math.abs(best - v)); }
      } else if (d.words.find((x) => x.s === s)?.b === PASS && !fixed[s]) {
        let v = 0; for (let t = 0; t < 5; t++) v = Math.max(v, strength(m, t));
        if (v > 5.4) w *= Math.exp(-3 * (v - 5.4));
      }
    }
    return w;
  };
  const base = fixed.map((h) => (h ? bit(h) : 0));
  return () => {
    let best: number[] | null = null, bw = -1;
    for (let k = 0; k < 400; k++) {
      const x = deal(); if (!x) continue;
      const h = [0, 1, 2].map((s) => base[s] | x[s]); h.push(x[3]);
      const w = fits(h);
      if (w > bw) { bw = w; best = h; }
      if (rnd() < w || k > 60) break;
    }
    // Never empty in a real deal: the true cards always fit.
    const h = best ?? [...d.hands.map(bit), 0];
    const rest = cards(h[3]);
    return { hands: h.slice(0, 3), talon: allPass ? [...seen, ...rest] : rest };
  };
}
const cards = (m: number) => { const out: number[] = []; for (let c = 0; c < 32; c++) if (m >>> c & 1) out.push(c); return out; };

// ---- what a result is worth, in whists, against the average of the table ----
const SHARE = 20 / 3;
/** For the declarer: contract `b`, `t` tricks taken, played against a whist. */
function pay(b: number, t: number): number {
  const v = worth(b);
  if (b === MISERE) return t ? -SHARE * v * t : SHARE * v;
  const short = Math.max(0, levelOf(b) - t), miss = Math.max(0, owed(b) - (10 - t));
  return (short ? -SHARE * v * short - 2 * v * short : SHARE * v) - v * (10 - t) + miss * v * (SHARE / 2);
}
/** The same for a hand that is good for about `e` tricks. */
function hope(b: number, e: number): number {
  let sum = 0;
  for (const [x, w] of [[-1.3, 0.12], [-0.6, 0.23], [0, 0.3], [0.6, 0.23], [1.3, 0.12]]) sum += w * pay(b, Math.max(0, Math.min(10, Math.round(e + x))));
  return sum;
}

/** Enough thinking for one decision, counted in positions, so that the same luck gives the same move on any device. */
const EFFORT = 700_000;
type Think<T> = Generator<void, T>;

function* bid(g: Game, me: Seat, rnd: Rng): Think<string> {
  const d = g.deal, can = bids(d);
  if (can.length === 1) return `b${PASS}`;
  const low = can.find((b) => b !== PASS && b !== MISERE), world = imagine(d, me, rnd);
  let play = -Infinity;
  if (low !== undefined) {
    let sum = 0; const N = 50;
    for (let k = 0; k < N; k++) {
      const h = [...d.hands[me], ...world().talon]; let top = -Infinity;
      for (let t = 0; t < 5; t++) {
        const e = drops(h, t, 1)[0].v;
        for (let l = Math.max(6, Math.floor(e) - 1); l <= Math.min(10, Math.ceil(e)); l++) for (const b of can) if (b !== PASS && b !== MISERE && levelOf(b) === l && trumpOf(b) === t) top = Math.max(top, hope(b, e));
        for (const b of can) if (b === low && trumpOf(b) === t) top = Math.max(top, hope(b, e));
      }
      // Nothing cheap fits any more: at worst the lowest contract in some other suit.
      if (top === -Infinity) for (let t = 0; t < 5; t++) top = Math.max(top, hope(levelOf(low) < 10 ? low + 5 + (low < MISERE && low + 5 >= MISERE ? 1 : 0) : low, drops(h, t, 1)[0].v));
      sum += top; if (k % 5 === 4) yield;
    }
    play = sum / N;
  }
  if (can.includes(MISERE)) {
    // First a quick look, then the real thing: would this misère be caught?
    let rough = 0; for (let k = 0; k < 30; k++) rough -= drops([...d.hands[me], ...world().talon], 5, 1)[0].v / 30;
    if (rough < 2.2) {
      const solver = new Solver(NT, me, false); let sum = 0, n = 0;
      while (n < 24 && solver.nodes < EFFORT) {
        const w = world(), h = [...w.hands]; h[me] = drops([...d.hands[me], ...w.talon], 5, 1)[0].m;
        sum += pay(MISERE, solver.solve(h, d.first)); n++; yield;
      }
      if (sum / n > Math.max(0, play)) return `b${MISERE}`;
    }
  }
  return `b${low !== undefined && play > LIMIT ? low : PASS}`;
}
/** A bid may lose a little on average: leaving everything to the others or to an all-pass costs too. */
const LIMIT = -4;

function* drop(g: Game, me: Seat, rnd: Rng): Think<string> {
  const d = g.deal, h = d.hands[me], world = imagine(d, me, rnd);
  if (d.high === MISERE) {
    const list = drops(h, 5, 8), sum = list.map(() => 0), solver = new Solver(NT, me, false);
    for (let k = 0; k < 24 && solver.nodes < EFFORT; k++) {
      const w = world().hands;
      for (let i = 0; i < list.length; i++) { const x = [...w]; x[me] = list[i].m; sum[i] += solver.solve(x, d.first); yield; }
    }
    return word('d', list[sum.indexOf(Math.min(...sum))].two);
  }
  // For each suit the few best ways; what each contract would bring decides.
  const list: { two: [number, number]; m: number; t: number; v: number }[] = [];
  for (let t = 0; t < 5; t++) for (const x of drops(h, t, 3)) list.push({ ...x, t, v: Math.max(...open(d.high, t).map((b) => hope(b, x.v))) });
  list.sort((a, b) => b.v - a.v); list.length = 6;
  let best = list[0], top = -Infinity; const deals = Array.from({ length: 16 }, () => world().hands);
  for (const x of list) {
    const e = yield* tricks(deals, x.m, me, x.t, d.first), v = Math.max(...open(d.high, x.t).map((b) => mean(e.map((n) => pay(b, n)))));
    if (v > top) { top = v; best = x; }
  }
  return word('d', best.two);
}
const word = (k: string, two: number[]) => `${k}${two[0]}.${two[1]}`;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
/** The contracts with trump `t` that are not below `high`. */
const open = (high: number, t: number) => { const out: number[] = []; for (let b = high; b <= 25; b++) if (b !== MISERE && trumpOf(b) === t) out.push(b); return out.length ? out : [25]; };
function* tricks(deals: number[][], m: number, me: Seat, t: number, first: Seat): Think<number[]> {
  const solver = new Solver(t, me, true), out: number[] = [];
  for (const h of deals) { const x = [...h]; x[me] = m; out.push(solver.solve(x, first)); yield; }
  return out;
}
function* name(g: Game, me: Seat, rnd: Rng): Think<string> {
  const d = g.deal, world = imagine(d, me, rnd), m = bit(d.hands[me]), deals = Array.from({ length: 30 }, () => world().hands), can = contracts(d);
  let best = can[0], top = -Infinity;
  for (let t = 0; t < 5; t++) {
    const mine = can.filter((b) => trumpOf(b) === t); if (!mine.length) continue;
    const e = yield* tricks(deals, m, me, t, d.first);
    for (const b of mine) { const v = mean(e.map((n) => pay(b, n))); if (v > top) { top = v; best = b; } }
  }
  return `g${best}`;
}

function* whist(g: Game, me: Seat, rnd: Rng): Think<string> {
  const d = g.deal, b = d.contract!, v = worth(b), need = owed(b), world = imagine(d, me, rnd), p = d.declarer!;
  const joined = d.whisters.length > 0;
  if (joined) {
    // The other one plays anyway. Going along pays only for tricks of one's own.
    const solver = new Solver(trumpOf(b), me, true); let sum = 0;
    for (let k = 0; k < 20; k++) { sum += solver.solve(world().hands, d.first) / 20; yield; }
    return sum >= (levelOf(b) >= 8 ? 0.8 : need / 2 - 0.35) ? 'ww' : 'wp';
  }
  const solver = new Solver(trumpOf(b), p, true); let sum = 0;
  for (let k = 0; k < 30; k++) {
    const t = solver.solve(world().hands, d.first), mine = 10 - t, short = Math.max(0, levelOf(b) - t), miss = Math.max(0, need - mine);
    sum += (v * mine + short * v * (1 + SHARE / 2) - miss * v * SHARE - (short ? 0 : 0.5 * v)) / 30; yield;
  }
  const half = says(d).includes('h') ? (need / 2) * v : 0;
  return sum > half ? 'ww' : half ? 'wh' : 'wp';
}

function* card(g: Game, me: Seat, rnd: Rng): Think<string> {
  const d = g.deal, s = d.turn, can = playable(d), b = d.contract, trump = b === undefined ? NT : trumpOf(b);
  const last = d.tricks[d.tricks.length - 1], now: Trick | undefined = last && last.winner === undefined ? last : undefined;
  // Neighbours in one hand are the same card; of those the lowest is tried.
  const mine = bit(d.hands[s]), out = new Set(d.tricks.flatMap((t) => (t === now ? [] : t.cards.map((x) => x.c)))); 
  const list = can.filter((c) => { for (let x = c - 1; x >= 0 && suitOf(x) === suitOf(c); x--) { if (mine >>> x & 1) return false; if (!out.has(x)) return true; } return true; });
  if (list.length === 1) return `c${list[0]}`;
  const world = imagine(d, me, rnd), hero = b === undefined ? s : d.declarer!, wants = b !== undefined && b !== MISERE;
  const solvers = new Map<number, Solver>(), sum = list.map(() => 0);
  let nodes = 0;
  const N = b === undefined ? 24 : 32;
  for (let k = 0; k < N && nodes < EFFORT; k++) {
    const w = world(), key = b === undefined && w.talon.length > 1 ? suitOf(w.talon[1]) : 0;
    let sv = solvers.get(key);
    if (!sv) { sv = new Solver(trump, hero, wants, d.first, b === undefined ? { 10: suitOf(d.talon[0]), 9: key } : {}); solvers.set(key, sv); }
    const was = sv.nodes;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], h = [...w.hands]; h[s] &= ~(1 << c);
      const t: Trick = { lead: now?.lead ?? s, suit: now?.suit ?? ledSuit(d) ?? suitOf(c), cards: [...(now?.cards ?? []), { s, c }] };
      let n = d.taken[hero];
      if (t.cards.length < 3) n += sv.solve(h, next(s), t.cards.map((x) => x.c), t.suit);
      else { const to = trickWinner(t, trump); n += (to === hero ? 1 : 0) + sv.solve(h, b === undefined && d.tricks.length < 3 ? d.first : to); }
      sum[i] += b === undefined ? -n + (n ? 0 : 1) : (s === hero ? 1 : -1) * pay(b, n) / 10;
      yield;
    }
    nodes += sv.nodes - was;
  }
  // Equal on average: the lower card, so that nothing is thrown away.
  let best = 0;
  for (let i = 1; i < list.length; i++) { const x = sum[i] - sum[best]; if (x > 1e-6 || (x > -1e-6 && (list[i] & 7) < (list[best] & 7))) best = i; }
  return `c${list[best]}`;
}

/** The next word of the computer player at seat `me`. It is worked out in small steps, one for each `yield`. */
export function* think(g: Game, me: Seat, rnd: Rng): Think<string> {
  switch (g.deal.phase) {
    case 'bid': return yield* bid(g, me, rnd);
    case 'drop': return yield* drop(g, me, rnd);
    case 'game': return yield* name(g, me, rnd);
    case 'whist': return yield* whist(g, me, rnd);
    case 'how': return 'o1';
    default: return yield* card(g, me, rnd);
  }
}
/** Who has to decide now. */
export const decides = (g: Game): Seat => (g.deal.phase === 'play' ? hand(g.deal, g.deal.turn) : g.deal.turn);
