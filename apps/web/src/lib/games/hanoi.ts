// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Hanoi, the old puzzle of the tower for one player. Discs of different sizes stand on three pegs. One disc is moved
 * at a time, only the top one of a peg, and never onto a smaller one. The tower starts on the left peg and has to
 * stand on the right one. With n discs that takes 2^n - 1 moves at the very least.
 *
 * As a challenge the discs start scattered over the pegs (by the challenge's seed), so that knowing the usual order
 * by heart does not help; the goal is the same.
 *
 * Everything stays on this device, in the encrypted local store: a running game for each size and the best results.
 */
/** The sizes of the tower that can be played. */
export const SIZES = [4, 5, 6, 7, 8] as const;
export type Peg = 0 | 1 | 2;
/** The peg the tower has to stand on. */
export const GOAL: Peg = 2;
/** The clock stops here (the largest result of the hall of fame and of a challenge), and so many moves are kept. */
export const MAX_SECS = 5999, MAX_MOVES = 5000;

export interface Game {
  n: number;
  /** Where every disc started: the peg of disc 1 (the smallest), 2, ... as a digit each. */
  from: string;
  /** For each peg its discs from the bottom up; 1 is the smallest. */
  pegs: number[][];
  /** The moves so far, one digit each: from * 3 + to. */
  moves: string;
  secs: number;
  /** Moves shown by the game. A game with hints gets no best result and no place in the hall of fame. */
  hints: number;
}

export const least = (n: number) => 2 ** n - 1;
const isSize = (n: unknown): n is number => (SIZES as readonly unknown[]).includes(n);

export function newGame(n: number, from = '0'.repeat(n)): Game {
  const pegs: number[][] = [[], [], []];
  for (let d = n; d >= 1; d--) pegs[Number(from[d - 1])].push(d);
  return { n, from, pegs, moves: '', secs: 0, hints: 0 };
}
/** The scattered start of a challenge: the same for everyone who has the same random numbers. The largest disc is never at home yet. */
export function scattered(n: number, rnd: () => number): string {
  let s = '';
  for (let d = 1; d < n; d++) s += Math.min(2, Math.floor(rnd() * 3));
  return s + Math.min(1, Math.floor(rnd() * 2));
}

export const topOf = (g: Game, p: Peg): number => g.pegs[p][g.pegs[p].length - 1] ?? 0;
export const solved = (g: Game) => g.pegs[GOAL].length === g.n;
export const allowed = (g: Game, a: Peg, b: Peg) => { const d = topOf(g, a), on = topOf(g, b); return a !== b && d > 0 && (on === 0 || d < on) && !solved(g) && g.moves.length < MAX_MOVES; };
/** Moves the top disc of peg `a` onto peg `b`; false when the rules do not allow it. */
export function move(g: Game, a: Peg, b: Peg): boolean {
  if (!allowed(g, a, b)) return false;
  g.pegs[b].push(g.pegs[a].pop()!);
  g.moves += a * 3 + b;
  return true;
}
export function undo(g: Game): boolean {
  if (!g.moves) return false;
  const m = Number(g.moves[g.moves.length - 1]);
  g.pegs[Math.floor(m / 3)].push(g.pegs[m % 3].pop()!);
  g.moves = g.moves.slice(0, -1);
  return true;
}
/** How many discs lie where they have to stay: from the largest up, without a gap, on the goal. */
export function home(g: Game): number { let k = 0; while (g.pegs[GOAL][k] === g.n - k) k++; return k; }

/** The best next move from any position, and how many moves are still needed with it. */
export function best(g: Game): { a: Peg; b: Peg; left: number } | undefined {
  const at: number[] = []; g.pegs.forEach((p, i) => { for (const d of p) at[d] = i; });
  // From the largest disc down: a disc that is not where it has to go needs all the smaller ones on the third peg first.
  let want: number = GOAL, next: { a: Peg; b: Peg } | undefined, left = 0;
  for (let d = g.n; d >= 1; d--) if (at[d] !== want) { next = { a: at[d] as Peg, b: want as Peg }; left += 2 ** (d - 1); want = 3 - at[d] - want; }
  return next && { ...next, left };
}

// ---- kept on this device ----
export interface Best { secs: number; moves: number }
export interface HanoiState {
  size: number;
  /** For each size the game that is being played, when one is. */
  games: Record<number, Game | undefined>;
  /** For each size the fastest time and, on its own, the fewest moves. */
  best: Record<number, Best | undefined>;
}
const KEY = 'hanoi';
export const keptFrom = (g: Game) => ({ n: g.n, from: g.from, moves: g.moves, secs: g.secs, hints: g.hints });
const count = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max;
/** Stored data is read like anything from outside: the moves are made again by the rules, and what the rules do not allow is dropped. */
export function gameFrom(x: unknown): Game | undefined {
  const k = x as Partial<ReturnType<typeof keptFrom>> | undefined;
  if (!k || !isSize(k.n) || typeof k.from !== 'string' || k.from.length !== k.n || !/^[012]+$/.test(k.from)) return undefined;
  if (typeof k.moves !== 'string' || k.moves.length > MAX_MOVES || !/^[0-8]*$/.test(k.moves) || !count(k.secs, MAX_SECS) || !count(k.hints, MAX_MOVES)) return undefined;
  const g = newGame(k.n, k.from);
  for (const ch of k.moves) if (!move(g, Math.floor(Number(ch) / 3) as Peg, (Number(ch) % 3) as Peg)) return undefined;
  g.secs = k.secs; g.hints = k.hints;
  return g;
}
export async function loadHanoi(): Promise<HanoiState> {
  const k = await secureGet<{ size?: unknown; games?: Record<string, unknown>; best?: Record<string, Partial<Best>> }>(KEY).catch(() => undefined);
  const st: HanoiState = { size: isSize(k?.size) ? k.size : SIZES[0], games: {}, best: {} };
  for (const n of SIZES) {
    const g = gameFrom(k?.games?.[n]), b = k?.best?.[n];
    // Outside a challenge every game starts as a tower on the left.
    if (g && g.n === n && !/[12]/.test(g.from) && !solved(g)) st.games[n] = g;
    if (b && count(b.secs, MAX_SECS) && count(b.moves, MAX_MOVES) && b.secs >= 1 && b.moves >= least(n)) st.best[n] = { secs: b.secs, moves: b.moves };
  }
  return st;
}
export async function saveHanoi(st: HanoiState): Promise<void> {
  const games: Record<number, unknown> = {};
  for (const n of SIZES) { const g = st.games[n]; if (g && (g.moves || g.secs) && !solved(g)) games[n] = keptFrom(g); }
  await secureSet(KEY, { size: st.size, games, best: st.best });
}
