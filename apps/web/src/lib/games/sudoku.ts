// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Sudoku, a number puzzle for one player. A 9×9 board, some digits given; every row, every column and every 3×3
 * box must hold the digits 1 to 9 once. The puzzles are made on this device, each with exactly one solution.
 * Everything here runs and stays on this device: the running puzzles and the best times are kept in the
 * encrypted local store, nothing is sent anywhere.
 *
 * A board is 81 numbers, row after row; 0 is an empty cell. Notes are one number per cell, bit d-1 for digit d.
 */
export const LEVELS = ['easy', 'medium', 'hard'] as const;
export type Level = typeof LEVELS[number];
export const LEVEL_NAMES: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
/** How many digits a new puzzle of a level shows, when the board allows taking that many away. */
const CLUES: Record<Level, number> = { easy: 40, medium: 32, hard: 26 };
/** No puzzle with fewer given digits than this has only one solution. */
const MIN_CLUES = 17;
const ALL = 0x1ff;

const rowOf = (i: number) => Math.floor(i / 9), colOf = (i: number) => i % 9;
const boxOf = (i: number) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);
/** For every cell the 20 other cells that share its row, column or box. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const out: number[] = [];
  for (let j = 0; j < 81; j++) if (j !== i && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) out.push(j);
  return out;
});
/** The 27 rows, columns and boxes, each as its nine cells. */
export const UNITS: number[][] = (() => {
  const u: number[][] = Array.from({ length: 27 }, () => []);
  for (let i = 0; i < 81; i++) { u[rowOf(i)].push(i); u[9 + colOf(i)].push(i); u[18 + boxOf(i)].push(i); }
  return u;
})();

const bits = (m: number) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
const isBoard = (c: unknown): c is number[] => Array.isArray(c) && c.length === 81 && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 9);
function random(): number { return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32; }
function shuffled<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(rnd() * (i + 1))); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The cells whose digit stands a second time in their row, column or box. */
export function conflicts(c: number[]): boolean[] {
  return c.map((v, i) => v > 0 && PEERS[i].some((j) => c[j] === v));
}

/**
 * Counts the solutions of a board, up to `limit` (2 is enough to know whether there is exactly one), and gives
 * the first one found. With `rnd` the digits are tried in a mixed order, which is how a full board is made.
 */
export function solve(board: number[], limit = 2, rnd?: () => number): { count: number; first?: number[] } {
  const c = [...board], rows = Array<number>(9).fill(0), cols = Array<number>(9).fill(0), boxes = Array<number>(9).fill(0);
  for (let i = 0; i < 81; i++) {
    if (!c[i]) continue;
    const bit = 1 << (c[i] - 1);
    if ((rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]) & bit) return { count: 0 };
    rows[rowOf(i)] |= bit; cols[colOf(i)] |= bit; boxes[boxOf(i)] |= bit;
  }
  let count = 0, first: number[] | undefined;
  const step = (): void => {
    // The empty cell with the fewest digits still possible comes next.
    let at = -1, mask = 0, fewest = 10;
    for (let i = 0; i < 81; i++) {
      if (c[i]) continue;
      const m = ALL & ~(rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]), n = bits(m);
      if (n < fewest) { at = i; mask = m; fewest = n; if (n <= 1) break; }
    }
    if (at < 0) { count++; first ??= [...c]; return; }
    if (!mask) return;
    let ds: number[] = [];
    for (let d = 1; d <= 9; d++) if (mask & (1 << (d - 1))) ds.push(d);
    if (rnd) ds = shuffled(ds, rnd);
    const r = rowOf(at), k = colOf(at), b = boxOf(at);
    for (const d of ds) {
      const bit = 1 << (d - 1);
      c[at] = d; rows[r] |= bit; cols[k] |= bit; boxes[b] |= bit;
      step();
      c[at] = 0; rows[r] &= ~bit; cols[k] &= ~bit; boxes[b] &= ~bit;
      if (count >= limit) return;
    }
  };
  step();
  return { count, first };
}

/**
 * Can the board be finished with the two plainest steps alone: a cell where only one digit is possible, and a
 * digit that has only one place left in a row, column or box? Easy and Medium puzzles are made so that it can.
 */
export function plainSolvable(board: number[]): boolean {
  const c = [...board];
  const cand = (i: number) => { let m = ALL; for (const j of PEERS[i]) if (c[j]) m &= ~(1 << (c[j] - 1)); return m; };
  for (;;) {
    let put = false, left = 0;
    for (let i = 0; i < 81; i++) {
      if (c[i]) continue;
      const m = cand(i);
      if (!m) return false;
      if (bits(m) === 1) { c[i] = Math.log2(m) + 1; put = true; } else left++;
    }
    for (const u of UNITS) for (let d = 1; d <= 9; d++) {
      if (u.some((i) => c[i] === d)) continue;
      const places = u.filter((i) => !c[i] && cand(i) & (1 << (d - 1)));
      if (!places.length) return false;
      if (places.length === 1) { c[places[0]] = d; put = true; }
    }
    if (!left && c.every((v) => v)) return true;
    if (!put) return false;
  }
}

/** One puzzle: what is given, its one solution, what the player has put in, the notes, and the time spent. */
export interface Puzzle { level: Level; given: number[]; solution: number[]; cells: number[]; notes: number[]; seconds: number; hints: number }
export const solved = (p: Puzzle) => p.cells.every((v, i) => v === p.solution[i]);
export const started = (p: Puzzle) => p.cells.some((v, i) => v !== p.given[i]) || p.notes.some((n) => n);
/** How often each digit stands on the board (index 1 to 9). */
export const digitCounts = (c: number[]) => { const n = Array<number>(10).fill(0); for (const v of c) n[v]++; return n; };

/**
 * A new puzzle. First a full board is made, then digits are taken away one by one, in a mixed order, as long as
 * the puzzle keeps exactly one solution (for Easy and Medium: as long as the plain steps still solve it).
 */
export function newPuzzle(level: Level, rnd: () => number = random): Puzzle {
  const solution = solve(Array<number>(81).fill(0), 1, rnd).first!;
  const given = [...solution];
  let clues = 81;
  for (const i of shuffled([...Array(81).keys()], rnd)) {
    if (clues <= CLUES[level]) break;
    const v = given[i];
    given[i] = 0;
    if (level === 'hard' ? solve(given, 2).count === 1 : plainSolvable(given)) clues--; else given[i] = v;
  }
  return { level, given, solution, cells: [...given], notes: Array<number>(81).fill(0), seconds: 0, hints: 0 };
}

/** Put digit `v` into cell `i` (0 takes the digit out). Given cells and a solved puzzle do not change. */
export function setCell(p: Puzzle, i: number, v: number): Puzzle {
  if (!(i >= 0 && i < 81) || !(v >= 0 && v <= 9) || p.given[i] || solved(p) || p.cells[i] === v) return p;
  const cells = [...p.cells], notes = [...p.notes];
  cells[i] = v;
  if (v) {
    // The cell's own notes go, and so does this digit in the notes of its row, column and box.
    notes[i] = 0;
    for (const j of PEERS[i]) notes[j] &= ~(1 << (v - 1));
  }
  return { ...p, cells, notes };
}
/** Write or wipe the small note `v` in an empty cell. */
export function toggleNote(p: Puzzle, i: number, v: number): Puzzle {
  if (!(i >= 0 && i < 81) || !(v >= 1 && v <= 9) || p.given[i] || p.cells[i] || solved(p)) return p;
  const notes = [...p.notes];
  notes[i] ^= 1 << (v - 1);
  return { ...p, notes };
}
/** A hint puts the right digit into a cell: the chosen one if it is empty or wrong, else the first such cell. */
export function hint(p: Puzzle, i?: number): { puzzle: Puzzle; at: number } | undefined {
  const open = (k: number) => !p.given[k] && p.cells[k] !== p.solution[k];
  const at = i !== undefined && i >= 0 && i < 81 && open(i) ? i : p.cells.findIndex((_, k) => open(k));
  if (at < 0) return undefined;
  return { puzzle: { ...setCell({ ...p, cells: p.cells.map((v, k) => (k === at ? 0 : v)) }, at, p.solution[at]), hints: p.hints + 1 }, at };
}
/** Minutes and seconds of a game, as 04:07 (and 1:02:09 from an hour on). */
export function gameTime(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

// ---- kept on this device ----
const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59;
const count = (x: unknown, max: number) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? Math.min(x, max) : 0);
/** What is stored: the level last played, per level the running puzzle, the best time and how many were solved. */
interface Kept {
  level: Level;
  games: Partial<Record<Level, { g: number[]; c: number[]; n: number[]; t: number; h: number }>>;
  best: Partial<Record<Level, number>>;
  won: Partial<Record<Level, number>>;
}
const KEY = 'sudoku';
const isLevel = (l: unknown): l is Level => LEVELS.includes(l as Level);
/**
 * Stored data is read like anything from outside. The solution is not stored at all: it is worked out again from
 * the given digits, and a board that is not a real puzzle (broken, or with more than one solution) is dropped.
 */
export function puzzleFrom(level: Level, k: { g?: unknown; c?: unknown; n?: unknown; t?: unknown; h?: unknown } | undefined): Puzzle | undefined {
  const g = k?.g;
  if (!isBoard(g) || g.filter((v) => v).length < MIN_CLUES) return undefined;
  const s = solve(g, 2);
  if (s.count !== 1) return undefined;
  const c = k!.c, n = k!.n;
  const cells = isBoard(c) && c.every((v, i) => !g[i] || v === g[i]) ? [...c] : [...g];
  const notes = Array.isArray(n) && n.length === 81 && n.every((v) => Number.isInteger(v) && v >= 0 && v <= ALL) ? n.map((v: number, i) => (cells[i] ? 0 : v)) : Array<number>(81).fill(0);
  return { level, given: [...g], solution: s.first!, cells, notes, seconds: count(k!.t, MAX_SECONDS), hints: count(k!.h, 81) };
}
export interface SudokuState { level: Level; puzzles: Partial<Record<Level, Puzzle>>; best: Record<Level, number>; won: Record<Level, number> }
export async function loadSudoku(): Promise<SudokuState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  const st: SudokuState = { level: isLevel(k?.level) ? k.level : 'easy', puzzles: {}, best: { easy: 0, medium: 0, hard: 0 }, won: { easy: 0, medium: 0, hard: 0 } };
  for (const l of LEVELS) {
    st.best[l] = count(k?.best?.[l], MAX_SECONDS);
    st.won[l] = count(k?.won?.[l], 1e9);
    const p = puzzleFrom(l, k?.games?.[l]);
    if (p) st.puzzles[l] = p;
  }
  return st;
}
export async function saveSudoku(st: SudokuState): Promise<void> {
  const k: Kept = { level: st.level, games: {}, best: st.best, won: st.won };
  for (const l of LEVELS) { const p = st.puzzles[l]; if (p) k.games[l] = { g: p.given, c: p.cells, n: p.notes, t: p.seconds, h: p.hints }; }
  await secureSet(KEY, k);
}
/**
 * Called when a move has just solved the puzzle: counts it, and keeps the time if it is the best one of its level.
 * A puzzle solved with hints is counted, but its time is not kept as a best time.
 */
export function withWin(st: SudokuState, p: Puzzle): SudokuState {
  const best = p.hints === 0 && p.seconds > 0 && (!st.best[p.level] || p.seconds < st.best[p.level]) ? p.seconds : st.best[p.level];
  return { ...st, best: { ...st.best, [p.level]: best }, won: { ...st.won, [p.level]: st.won[p.level] + 1 } };
}
