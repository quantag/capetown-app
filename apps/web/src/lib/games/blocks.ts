// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Blocks: CapeTown's own falling-pieces game for one player. Pieces made of one to five cells fall into a field;
 * the player moves and turns them, and every row that fills up vanishes. The game ends when a new piece has no
 * room. The field, the set of pieces, the numbers and the scoring here are our own. Everything runs and stays on
 * this device: the running game and the best score are kept in the encrypted local store, nothing is sent.
 */
export const COLS = 9, ROWS = 16;
/** Rows that must vanish for the next level. */
export const ROWS_PER_LEVEL = 8;
/** Points for the rows one piece clears at once (times the level). */
export const ROW_POINTS = [0, 100, 250, 450, 700];

/**
 * Our set of pieces, each drawn in a square box that it turns in. `w` is how often the piece comes (out of the
 * sum of all), `c` its colour (1 to COLOURS).
 */
const SET: { name: string; box: string[]; w: number; c: number }[] = [
  { name: 'dot', box: ['#'], w: 3, c: 6 },
  { name: 'pair', box: ['##', '..'], w: 5, c: 1 },
  { name: 'three', box: ['...', '###', '...'], w: 7, c: 2 },
  { name: 'corner', box: ['#.', '##'], w: 8, c: 5 },
  { name: 'square', box: ['##', '##'], w: 8, c: 3 },
  { name: 'tee', box: ['.#.', '###', '...'], w: 8, c: 4 },
  { name: 'step', box: ['.##', '##.', '...'], w: 6, c: 7 },
  { name: 'step2', box: ['##.', '.##', '...'], w: 6, c: 1 },
  { name: 'hook', box: ['..#', '###', '...'], w: 7, c: 6 },
  { name: 'hook2', box: ['#..', '###', '...'], w: 7, c: 2 },
  { name: 'four', box: ['....', '####', '....', '....'], w: 6, c: 5 },
  { name: 'cup', box: ['#.#', '###', '...'], w: 4, c: 3 },
  { name: 'cross', box: ['.#.', '###', '.#.'], w: 2, c: 4 },
];
export const KINDS = SET.length;
export const COLOURS = 7;
const TOTAL = SET.reduce((n, p) => n + p.w, 0);

/** The cells of every piece in each of its four turns, as [x, y] inside its box. */
const SHAPES: [number, number][][][] = SET.map((p) => {
  const n = p.box.length;
  let m = p.box.map((row) => [...row].map((ch) => ch === '#'));
  const turns: [number, number][][] = [];
  for (let t = 0; t < 4; t++) {
    const cells: [number, number][] = [];
    m.forEach((row, y) => row.forEach((on, x) => { if (on) cells.push([x, y]); }));
    turns.push(cells);
    // A quarter turn clockwise.
    m = m.map((row, y) => row.map((_, x) => m[n - 1 - x][y]));
  }
  return turns;
});
export const pieceColour = (k: number) => SET[k].c;
export const pieceName = (k: number) => SET[k].name;
export const boxSize = (k: number) => SET[k].box.length;
export const shape = (k: number, r = 0) => SHAPES[k][r & 3];

/** The falling piece: its kind, its turn (0 to 3) and where the top left corner of its box is. */
export interface Piece { k: number; r: number; x: number; y: number }
export type Phase = 'play' | 'over';
export interface Game {
  /** COLS × ROWS cells, row by row from the top: 0 empty, else the colour of the piece that landed there. */
  cells: number[];
  cur: Piece | null;
  /** The two pieces that come next. */
  next: number[];
  score: number; rows: number; phase: Phase;
  /** Seconds since the piece last went down a row. */
  wait: number;
}
/** What a move or a stretch of time did. */
export interface Happened { landed: boolean; rows: number; over: boolean }
export const nothing = (): Happened => ({ landed: false, rows: 0, over: false });

export const levelOf = (rows: number) => 1 + Math.floor(rows / ROWS_PER_LEVEL);
/** Seconds a piece stays on one row: shorter with every level. */
export const fallTime = (level: number) => Math.max(0.07, 0.85 * 0.87 ** (level - 1));

export const cellsOf = (p: Piece): [number, number][] => shape(p.k, p.r).map(([x, y]) => [p.x + x, p.y + y]);
/** Does the piece lie inside the field, on empty cells only? Above the top edge is allowed. */
export function fits(cells: number[], p: Piece): boolean {
  return cellsOf(p).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !cells[y * COLS + x]));
}

/** A piece by its weight. The same piece twice in a row is drawn once more, so it comes rarely. */
export function pick(rng: () => number, avoid = -1): number {
  const one = () => { let n = rng() * TOTAL; for (let k = 0; k < KINDS; k++) { n -= SET[k].w; if (n < 0) return k; } return KINDS - 1; };
  const k = one();
  return k === avoid ? one() : k;
}
/** A new piece at the top, in the middle, its highest cell on the first row. */
export function entering(k: number): Piece {
  const top = Math.min(...shape(k).map(([, y]) => y));
  return { k, r: 0, x: Math.floor((COLS - boxSize(k)) / 2), y: -top };
}
function bring(g: Game, rng: () => number, what: Happened) {
  const p = entering(g.next.shift()!);
  g.next.push(pick(rng, g.next[g.next.length - 1]));
  g.wait = 0;
  if (fits(g.cells, p)) g.cur = p;
  else { g.cur = null; g.phase = 'over'; what.over = true; }
}
export function newGame(rng: () => number = Math.random): Game {
  const a = pick(rng), b = pick(rng, a), c = pick(rng, b);
  return { cells: Array<number>(COLS * ROWS).fill(0), cur: entering(a), next: [b, c], score: 0, rows: 0, phase: 'play', wait: 0 };
}

/** One column to the side. */
export function move(g: Game, dx: number): boolean {
  if (g.phase !== 'play' || !g.cur) return false;
  const p = { ...g.cur, x: g.cur.x + dx };
  if (!fits(g.cells, p)) return false;
  g.cur = p; return true;
}
/** A quarter turn clockwise. At a wall or next to fallen cells the piece steps aside (or up) if that makes room. */
export function turn(g: Game): boolean {
  if (g.phase !== 'play' || !g.cur) return false;
  for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0]]) {
    const p = { ...g.cur, r: (g.cur.r + 1) & 3, x: g.cur.x + dx, y: g.cur.y + dy };
    if (fits(g.cells, p)) { g.cur = p; return true; }
  }
  return false;
}
/** Where the piece would come to rest if it fell straight down now. */
export function resting(g: Game): Piece | null {
  if (!g.cur) return null;
  const p = { ...g.cur };
  while (fits(g.cells, { ...p, y: p.y + 1 })) p.y++;
  return p;
}
function land(g: Game, rng: () => number, what: Happened) {
  const p = g.cur!, colour = pieceColour(p.k);
  what.landed = true;
  let above = false;
  for (const [x, y] of cellsOf(p)) { if (y < 0) above = true; else g.cells[y * COLS + x] = colour; }
  g.score += shape(p.k).length;
  // Full rows vanish, and what lies above comes down.
  const kept: number[] = [];
  let full = 0;
  for (let y = 0; y < ROWS; y++) {
    const row = g.cells.slice(y * COLS, (y + 1) * COLS);
    if (row.every((v) => v)) full++; else kept.push(...row);
  }
  if (full) {
    g.score += ROW_POINTS[Math.min(full, ROW_POINTS.length - 1)] * levelOf(g.rows);
    g.rows += full; what.rows += full;
    g.cells = [...Array<number>(full * COLS).fill(0), ...kept];
  }
  // A piece that came to rest partly above the field ends the game, unless the rows it filled made room.
  if (above && !full) { g.cur = null; g.phase = 'over'; what.over = true; return; }
  bring(g, rng, what);
}
/** One row down. A piece that cannot go down lands. Returns whether it moved. */
export function down(g: Game, rng: () => number, what: Happened): boolean {
  if (g.phase !== 'play' || !g.cur) return false;
  g.wait = 0;
  const p = { ...g.cur, y: g.cur.y + 1 };
  if (fits(g.cells, p)) { g.cur = p; return true; }
  land(g, rng, what); return false;
}
/** Straight down to where it rests, at once. One point for every row it fell. */
export function drop(g: Game, rng: () => number, what: Happened) {
  if (g.phase !== 'play' || !g.cur) return;
  const p = resting(g)!;
  g.score += p.y - g.cur.y;
  g.cur = p;
  land(g, rng, what);
}
/** Time passes: the piece goes down a row whenever its time on the row is up. */
export function tick(g: Game, dt: number, rng: () => number, what: Happened) {
  if (g.phase !== 'play') return;
  g.wait += dt;
  for (let n = 0; n < ROWS && g.phase === 'play'; n++) {
    const t = fallTime(levelOf(g.rows));
    if (g.wait < t) break;
    const left = g.wait - t;
    if (down(g, rng, what)) g.wait = left;
  }
}

// What is kept on the device.
const KEY = 'blocks';
interface KeptGame { cells: number[]; cur: Piece; next: number[]; score: number; rows: number }
interface Kept { best: number; game?: KeptGame }
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
/** A stored game is taken only when it is one the rules could have made; anything else is dropped. */
export function gameFrom(k: Partial<KeptGame> | undefined): Game | undefined {
  if (!k || !whole(k.score, 0, Number.MAX_SAFE_INTEGER) || !whole(k.rows, 0, 9_999_999)) return undefined;
  const c = k.cells, n = k.next, p = k.cur as Partial<Piece> | undefined;
  if (!Array.isArray(c) || c.length !== COLS * ROWS || !c.every((v) => whole(v, 0, COLOURS))) return undefined;
  for (let y = 0; y < ROWS; y++) if (c.slice(y * COLS, (y + 1) * COLS).every((v) => v)) return undefined;
  if (!Array.isArray(n) || n.length !== 2 || !n.every((v) => whole(v, 0, KINDS - 1))) return undefined;
  if (!p || !whole(p.k, 0, KINDS - 1) || !whole(p.r, 0, 3) || !whole(p.x, -4, COLS) || !whole(p.y, -4, ROWS)) return undefined;
  const cur: Piece = { k: p.k, r: p.r, x: p.x, y: p.y };
  if (!fits(c, cur)) return undefined;
  return { cells: [...c], cur, next: [...n], score: k.score, rows: k.rows, phase: 'play', wait: 0 };
}
export interface BlocksState { best: number; game?: Game }
export async function loadBlocks(): Promise<BlocksState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, Number.MAX_SAFE_INTEGER) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which no piece has landed yet, is not kept. */
export async function saveBlocks(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase === 'play' && g.cur && g.score > 0) k.game = { cells: [...g.cells], cur: { ...g.cur }, next: [...g.next], score: g.score, rows: g.rows };
  await secureSet(KEY, k);
}
