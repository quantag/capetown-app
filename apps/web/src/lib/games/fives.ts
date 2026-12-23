// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Fives: CapeTown's own bead puzzle for one player. Coloured beads lie on a square board. A move takes one bead to
 * a free cell it can reach through free cells (up, down, left, right). Five or more beads of one colour in a
 * straight line, also slanted, leave the board and give points. A move that clears nothing lets three new beads
 * land; the board shows beforehand where and in which colour. The game ends when the board is full.
 *
 * Every random choice goes through the `rnd` parameter (numbers from 0 up to, not including, 1), so the same
 * `rnd` gives the same game. Everything runs and stays on this device: the running game and the best score are
 * kept in the encrypted local store, nothing is sent anywhere.
 */
export const N = 9;
/** Beads of one colour in a line that leave the board. */
export const NEED = 5;
export const COLOURS = 7;
/** New beads after a move that cleared nothing. */
export const DROP = 3;
const START = 5;

/** A bead that lands after the next move: cell `p` (row * N + column), colour `c` (1 to COLOURS). */
export interface Coming { p: number; c: number }
/** `cells` holds 0 for a free cell, else the colour of the bead there. */
export interface Game { cells: number[]; next: Coming[]; score: number; moves: number; over: boolean }

/** How many colours are in play: the game starts with five, the sixth joins at 100 points, the seventh at 400. */
export const coloursAt = (score: number) => (score < 100 ? 5 : score < 400 ? 6 : COLOURS);
/** Points for beads cleared at once: 5 give 10, 6 give 18, 7 give 28, and so on. */
export const points = (n: number) => (n < NEED ? 0 : n * (n - 3));

const pick = (rnd: () => number, n: number) => Math.min(n - 1, Math.floor(rnd() * n));
const freeOf = (cells: number[]) => { const f: number[] = []; cells.forEach((v, i) => { if (!v) f.push(i); }); return f; };

/** Choose where the next beads land and in which colours: up to `count` different free cells. */
export function plan(cells: number[], score: number, rnd: () => number, count = DROP): Coming[] {
  const free = freeOf(cells), out: Coming[] = [], k = coloursAt(score);
  while (out.length < count && free.length) {
    const p = free.splice(pick(rnd, free.length), 1)[0];
    out.push({ p, c: 1 + pick(rnd, k) });
  }
  return out;
}

const STEPS: [number, number][] = [[0, 1], [1, 0], [1, 1], [1, -1]];
/** The cells of every line of NEED or more equal beads that runs through cell `p`. Empty when there is none. */
export function linesAt(cells: number[], p: number): number[] {
  const c = cells[p]; if (!c) return [];
  const y = Math.floor(p / N), x = p % N, out = new Set<number>();
  for (const [dy, dx] of STEPS) {
    const run = [p];
    for (const s of [1, -1]) {
      for (let k = 1; k < N; k++) {
        const yy = y + dy * k * s, xx = x + dx * k * s;
        if (yy < 0 || yy >= N || xx < 0 || xx >= N || cells[yy * N + xx] !== c) break;
        run.push(yy * N + xx);
      }
    }
    if (run.length >= NEED) for (const q of run) out.add(q);
  }
  return [...out].sort((a, b) => a - b);
}

/** The shortest way from a bead to a free cell through free cells, both ends included. Undefined when there is none. */
export function path(cells: number[], from: number, to: number): number[] | undefined {
  if (from === to || !cells[from] || cells[to] || !(to >= 0 && to < N * N)) return undefined;
  const prev = new Int16Array(N * N).fill(-1);
  const queue = [from]; prev[from] = from;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (p === to) { const way = [to]; for (let q = to; q !== from;) way.push(q = prev[q]); return way.reverse(); }
    const x = p % N;
    for (const q of [p - N, x > 0 ? p - 1 : -1, x < N - 1 ? p + 1 : -1, p + N]) {
      if (q < 0 || q >= N * N || prev[q] >= 0 || cells[q]) continue;
      prev[q] = p; queue.push(q);
    }
  }
  return undefined;
}

export function newGame(rnd: () => number = random): Game {
  const cells = Array<number>(N * N).fill(0);
  for (const b of plan(cells, 0, rnd, START)) cells[b.p] = b.c;
  return { cells, next: plan(cells, 0, rnd), score: 0, moves: 0, over: false };
}

/** What one move did, for the screen: the way the bead took, what it cleared, what landed after it and what that cleared. */
export interface Moved { game: Game; way: number[]; cleared: Coming[]; landed: Coming[]; cleared2: Coming[] }

/** A whole move. Returns undefined when it is not allowed (no bead there, cell taken, no way, game over). */
export function move(g: Game, from: number, to: number, rnd: () => number = random): Moved | undefined {
  if (g.over) return undefined;
  const way = path(g.cells, from, to);
  if (!way) return undefined;
  const cells = g.cells.slice();
  cells[to] = cells[from]; cells[from] = 0;
  let score = g.score;
  const take = (ps: number[]): Coming[] => { const out = ps.map((p) => ({ p, c: cells[p] })); for (const p of ps) cells[p] = 0; score += points(ps.length); return out; };
  const cleared = take(linesAt(cells, to));
  // A move that cleared a line is free: nothing lands. Only an emptied board gets new beads at once.
  if (cleared.length && cells.some((v) => v)) return { game: { cells, next: g.next, score, moves: g.moves + 1, over: false }, way, cleared, landed: [], cleared2: [] };
  const landed: Coming[] = [];
  for (const b of g.next) {
    let p = b.p;
    if (cells[p]) { const free = freeOf(cells); if (!free.length) break; p = free[pick(rnd, free.length)]; }
    cells[p] = b.c; landed.push({ p, c: b.c });
  }
  const hit = new Set<number>();
  for (const b of landed) for (const q of linesAt(cells, b.p)) hit.add(q);
  const cleared2 = take([...hit].sort((a, b) => a - b));
  const next = plan(cells, score, rnd);
  return { game: { cells, next, score, moves: g.moves + 1, over: !next.length }, way, cleared, landed, cleared2 };
}

function random(): number { return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32; }

// ---- kept on this device ----
/** A game as plain numbers: the cells, the coming beads as [cell, colour] pairs, the score and the number of moves. */
export interface KeptGame { c: number[]; n: [number, number][]; score: number; moves: number }
interface Kept { best: number; game?: KeptGame }
const KEY = 'fives';
const whole = (x: unknown) => (typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : 0);
const colour = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= COLOURS;

export const toKept = (g: Game): KeptGame => ({ c: g.cells.slice(), n: g.next.map((b) => [b.p, b.c]), score: g.score, moves: g.moves });
/** Stored data is read like anything from outside: what is not a real running game is dropped. */
export function gameFrom(k: { c?: unknown; n?: unknown; score?: unknown; moves?: unknown } | undefined): Game | undefined {
  const c = k?.c, n = k?.n;
  if (!Array.isArray(c) || c.length !== N * N || !c.every((v) => v === 0 || colour(v))) return undefined;
  if (!c.some((v) => v) || !Array.isArray(n) || n.length < 1 || n.length > DROP) return undefined;
  const next: Coming[] = [], seen = new Set<number>();
  for (const b of n) {
    if (!Array.isArray(b) || b.length !== 2 || !Number.isInteger(b[0]) || b[0] < 0 || b[0] >= N * N || c[b[0]] !== 0 || seen.has(b[0]) || !colour(b[1])) return undefined;
    seen.add(b[0]); next.push({ p: b[0], c: b[1] });
  }
  return { cells: c.slice(), next, score: whole(k!.score), moves: whole(k!.moves), over: false };
}
export interface FivesState { game?: Game; best: number }
export async function loadFives(): Promise<FivesState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { game: gameFrom(k?.game), best: whole(k?.best) };
}
/** A finished game is not kept: the next opening starts a new one. */
export async function saveFives(st: FivesState): Promise<void> {
  const k: Kept = { best: st.best };
  if (st.game && !st.game.over) k.game = toKept(st.game);
  await secureSet(KEY, k);
}
