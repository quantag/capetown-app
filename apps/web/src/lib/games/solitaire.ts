// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Solitaire for one player: the traditional card patience known as Klondike. 28 cards are dealt into seven
 * columns, the rest is the stock. Columns are built downwards in alternating colours, the four suits are built
 * upwards from the ace on the foundations. The game is won when all 52 cards are on the foundations.
 *
 * Everything here is a pure function of the game, and the only randomness is the order of the deck, which comes
 * from the `rng` given to `shuffled`. So the same deck gives the same game on any device.
 */
export type Draw = 1 | 3;
export const DRAWS: Draw[] = [1, 3];
/** A card is a number 0 to 51: suit * 13 + rank. Suits: 0 spades, 1 hearts, 2 diamonds, 3 clubs. Rank 0 is the ace, 12 the king. */
export const suit = (c: number) => Math.floor(c / 13);
export const rank = (c: number) => c % 13;
export const red = (c: number) => suit(c) === 1 || suit(c) === 2;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const RANK_NAMES = ['ace', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king'];
export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
export const cardName = (c: number) => `${RANK_NAMES[rank(c)]} of ${SUIT_NAMES[suit(c)]}`;

/** A column of the table: cards lying face down, and on them the cards lying face up. The last card is on top. */
export interface Pile { down: number[]; up: number[] }
export interface Game {
  draw: Draw;
  /** The deck this game was dealt from, so that the same deal can be started again. */
  deck: number[];
  /** Face down; the last card is drawn first. */
  stock: number[];
  /** Face up; the last card is on top and can be played. */
  waste: number[];
  /** One foundation per suit, in suit order, each from the ace upwards. */
  found: number[][];
  piles: Pile[];
  moves: number;
  seconds: number;
}
/** Where a card is taken from or put: 'w' the waste, 'f0'..'f3' a foundation ('f' as a target: the card's own), 't0'..'t6' a column. */
export type Place = string;

/** A random source from a number, the same on every device (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A random source for a game on this device only. */
export const deviceRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
export function shuffled(rng: () => number): number[] {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = Math.min(i, Math.floor(rng() * (i + 1))); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
/** Deal a deck: column k gets k cards face down and one face up, the other 24 are the stock. */
export function deal(deck: number[], draw: Draw): Game {
  const d = [...deck], piles: Pile[] = [];
  for (let k = 0; k < 7; k++) { const cards = d.splice(d.length - (k + 1), k + 1); piles.push({ down: cards.slice(0, k), up: cards.slice(k) }); }
  return { draw, deck: [...deck], stock: d, waste: [], found: [[], [], [], []], piles, moves: 0, seconds: 0 };
}
export const newGame = (rng: () => number, draw: Draw) => deal(shuffled(rng), draw);

export const home = (g: Game) => g.found.reduce((n, f) => n + f.length, 0);
export const won = (g: Game) => home(g) === 52;
/** May this card go to its foundation now? */
export const canHome = (g: Game, c: number) => rank(c) === g.found[suit(c)].length;
/** May this card (with whatever lies on it) go onto column i? */
export function canStack(g: Game, c: number, i: number): boolean {
  const p = g.piles[i]; if (!p) return false;
  if (!p.up.length) return !p.down.length && rank(c) === 12;
  const top = p.up[p.up.length - 1];
  return red(top) !== red(c) && rank(top) === rank(c) + 1;
}
const idx = (p: Place, max: number) => { const i = Number(p.slice(1)); return p.length === 2 && Number.isInteger(i) && i >= 0 && i < max ? i : -1; };
/** The cards that would be taken: n from the top of a column, or the top card of the waste or of a foundation. */
export function taken(g: Game, from: Place, n = 1): number[] | undefined {
  if (!Number.isInteger(n) || n < 1) return undefined;
  if (from === 'w') return n === 1 && g.waste.length ? [g.waste[g.waste.length - 1]] : undefined;
  if (from[0] === 'f') { const f = g.found[idx(from, 4)]; return n === 1 && f?.length ? [f[f.length - 1]] : undefined; }
  if (from[0] === 't') { const p = g.piles[idx(from, 7)]; return p && n <= p.up.length ? p.up.slice(p.up.length - n) : undefined; }
  return undefined;
}
export function canMove(g: Game, from: Place, to: Place, n = 1): boolean {
  const cards = taken(g, from, n);
  if (!cards || won(g)) return false;
  if (to[0] === 'f') return from[0] !== 'f' && n === 1 && (to === 'f' || idx(to, 4) === suit(cards[0])) && canHome(g, cards[0]);
  if (to[0] === 't') return to !== from && canStack(g, cards[0], idx(to, 7));
  return false;
}
/** Make a move. Gives back the same game when the rules do not allow it. */
export function move(g: Game, from: Place, to: Place, n = 1): Game {
  if (!canMove(g, from, to, n)) return g;
  const cards = taken(g, from, n)!;
  const next: Game = { ...g, waste: [...g.waste], found: g.found.map((f) => [...f]), piles: g.piles.map((p) => ({ down: [...p.down], up: [...p.up] })), moves: g.moves + 1 };
  if (from === 'w') next.waste.pop();
  else if (from[0] === 'f') next.found[idx(from, 4)].pop();
  else {
    const p = next.piles[idx(from, 7)];
    p.up.splice(p.up.length - n, n);
    // The card that is uncovered is turned face up.
    if (!p.up.length && p.down.length) p.up.push(p.down.pop()!);
  }
  if (to[0] === 'f') next.found[suit(cards[0])].push(cards[0]); else next.piles[idx(to, 7)].up.push(...cards);
  return next;
}
/** Turn cards from the stock onto the waste (one or three); with the stock empty, the waste is turned over to be the stock again. */
export function drawCards(g: Game): Game {
  if (won(g) || (!g.stock.length && !g.waste.length)) return g;
  if (!g.stock.length) return { ...g, stock: [...g.waste].reverse(), waste: [], moves: g.moves + 1 };
  const stock = [...g.stock], waste = [...g.waste];
  for (let k = 0; k < g.draw && stock.length; k++) waste.push(stock.pop()!);
  return { ...g, stock, waste, moves: g.moves + 1 };
}
/**
 * Where a tapped card should go: to its foundation if it may, else onto a column with cards, else (a king) to an
 * empty column. A king that already heads its column is not moved to another empty one.
 */
export function bestTarget(g: Game, from: Place, n = 1): Place | undefined {
  const cards = taken(g, from, n);
  if (!cards || from[0] === 'f') return undefined;
  if (canMove(g, from, 'f', n)) return `f${suit(cards[0])}`;
  let empty: Place | undefined;
  for (let i = 0; i < 7; i++) {
    const to = `t${i}`;
    if (!canMove(g, from, to, n)) continue;
    if (g.piles[i].up.length) return to;
    empty ??= to;
  }
  if (empty && from[0] === 't') { const p = g.piles[idx(from, 7)]; if (!p.down.length && p.up.length === n) return undefined; }
  return empty;
}
/** With every card face up the game is as good as won: the rest can be played out by itself. */
export const canFinish = (g: Game) => !won(g) && g.piles.every((p) => !p.down.length) && (g.draw === 1 || (!g.stock.length && !g.waste.length));
/** One step of playing out: a top card goes to its foundation, or a card is drawn. */
export function finishStep(g: Game): Game {
  if (!canFinish(g)) return g;
  for (let i = 0; i < 7; i++) if (canMove(g, `t${i}`, 'f')) return move(g, `t${i}`, 'f');
  if (canMove(g, 'w', 'f')) return move(g, 'w', 'f');
  return drawCards(g);
}
/** Is anything at all left to do? False means the game is stuck. */
export function anyMove(g: Game): boolean {
  if (won(g)) return false;
  if (g.stock.length || g.waste.length > 1) return true;
  if (g.waste.length && bestTarget(g, 'w')) return true;
  for (let i = 0; i < 7; i++) for (let n = 1; n <= g.piles[i].up.length; n++) {
    const from = `t${i}`;
    if (n === 1 && canMove(g, from, 'f')) return true;
    // Moving a run is worth it when it turns a card, empties a column, or frees a card that may go to its foundation.
    const t = bestTarget(g, from, n);
    if (!t || t[0] !== 't') continue;
    const up = g.piles[i].up;
    if (n === up.length || canHome(g, up[up.length - n - 1])) return true;
  }
  return false;
}
/** Minutes and seconds of a game, as 04:07 (and 1:02:09 from an hour on). */
export function gameTime(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

// ---- kept on this device ----
const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59;
const count = (x: unknown, max: number) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? Math.min(x, max) : 0);
const isDraw = (d: unknown): d is Draw => d === 1 || d === 3;
const cards = (x: unknown): x is number[] => Array.isArray(x) && x.length <= 52 && x.every((c) => Number.isInteger(c) && c >= 0 && c < 52);
export interface KeptGame { dr?: unknown; d?: unknown; s?: unknown; w?: unknown; f?: unknown; p?: unknown; m?: unknown; t?: unknown }
interface Kept { draw: Draw; game?: KeptGame; best: Partial<Record<Draw, { t: number; m: number }>>; won: Partial<Record<Draw, number>> }
const KEY = 'solitaire';
/**
 * Stored data is read like anything from outside: a game is taken only when it holds each of the 52 cards once,
 * every foundation runs from its ace, and every face-up run is in order. Anything else is dropped.
 */
export function gameFrom(k: KeptGame | undefined): Game | undefined {
  if (!k || !isDraw(k.dr) || !cards(k.d) || !cards(k.s) || !cards(k.w)) return undefined;
  if (k.d.length !== 52 || new Set(k.d).size !== 52) return undefined;
  if (!Array.isArray(k.f) || k.f.length !== 4 || !k.f.every((n) => Number.isInteger(n) && n >= 0 && n <= 13)) return undefined;
  if (!Array.isArray(k.p) || k.p.length !== 7) return undefined;
  const piles: Pile[] = [];
  for (const p of k.p as { d?: unknown; u?: unknown }[]) {
    if (!p || !cards(p.d) || !cards(p.u) || (p.d.length && !p.u.length) || p.d.length > 6) return undefined;
    for (let i = 1; i < p.u.length; i++) if (red(p.u[i]) === red(p.u[i - 1]) || rank(p.u[i]) !== rank(p.u[i - 1]) - 1) return undefined;
    piles.push({ down: [...p.d], up: [...p.u] });
  }
  const found = (k.f as number[]).map((n, s) => Array.from({ length: n }, (_, r) => s * 13 + r));
  const all = [...k.s, ...k.w, ...found.flat(), ...piles.flatMap((p) => [...p.down, ...p.up])];
  if (all.length !== 52 || new Set(all).size !== 52) return undefined;
  return { draw: k.dr, deck: [...k.d], stock: [...k.s], waste: [...k.w], found, piles, moves: count(k.m, 1e6), seconds: count(k.t, MAX_SECONDS) };
}
/** A running game as plain data for storage; `gameFrom` reads it back. */
export const gameKept = (g: Game): KeptGame => ({ dr: g.draw, d: g.deck, s: g.stock, w: g.waste, f: g.found.map((f) => f.length), p: g.piles.map((p) => ({ d: p.down, u: p.up })), m: g.moves, t: g.seconds });
export interface SolState { draw: Draw; game?: Game; best: Record<Draw, { t: number; m: number }>; won: Record<Draw, number> }
export async function loadSolitaire(): Promise<SolState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  const st: SolState = { draw: isDraw(k?.draw) ? k.draw : 1, best: { 1: { t: 0, m: 0 }, 3: { t: 0, m: 0 } }, won: { 1: 0, 3: 0 } };
  for (const d of DRAWS) { st.best[d] = { t: count(k?.best?.[d]?.t, MAX_SECONDS), m: count(k?.best?.[d]?.m, 1e6) }; st.won[d] = count(k?.won?.[d], 1e9); }
  const g = gameFrom(k?.game);
  if (g && g.draw === st.draw) st.game = g;
  return st;
}
export async function saveSolitaire(st: SolState): Promise<void> {
  const g = st.game;
  const k: Kept = { draw: st.draw, best: st.best, won: st.won };
  if (g) k.game = gameKept(g);
  await secureSet(KEY, k);
}
/** Called when a move has just won the game: counts it, and keeps the time and the number of moves if they are the best. */
export function withWin(st: SolState, g: Game): SolState {
  const b = st.best[g.draw];
  const t = g.seconds > 0 && (!b.t || g.seconds < b.t) ? g.seconds : b.t, m = !b.m || g.moves < b.m ? g.moves : b.m;
  return { ...st, best: { ...st.best, [g.draw]: { t, m } }, won: { ...st.won, [g.draw]: st.won[g.draw] + 1 } };
}
