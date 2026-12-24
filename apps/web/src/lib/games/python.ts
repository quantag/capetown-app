// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Python: CapeTown's own snake game for one player. A python crawls over a field and never stands still; the
 * player only turns it. The field has no wall: a python that leaves it on one side comes back in on the
 * opposite side. Every apple makes it one cell longer and a little faster. Now
 * and then a golden berry lies on the field for a short while and is worth more. After every few apples a
 * stone appears and stays. The game ends when the python runs into a stone or itself. The rules, the
 * numbers and the look are our own. Everything runs and stays on this device: the running game and the best
 * score are kept in the encrypted local store, nothing is sent anywhere.
 *
 * The field is COLS by ROWS cells; a cell is the number y * COLS + x. Time is in seconds.
 */
export const COLS = 18, ROWS = 24;
/** How long the python is at the start, in cells. */
export const START_LEN = 4;
/** Cells a second: at the start, more for every apple, and the limit. */
export const SPEED = 6, SPEED_UP = 0.15, SPEED_MAX = 13;
export const APPLE = 10, BERRY = 30;
/** A golden berry comes with every BERRY_EVERY-th apple and lies there for BERRY_MOVES moves of the python. */
export const BERRY_EVERY = 5, BERRY_MOVES = 45;
/** A stone comes with every STONE_EVERY-th apple, never closer to the head than STONE_AWAY cells. */
export const STONE_EVERY = 8, STONE_AWAY = 6, MAX_STONES = 24;
/** How many turns can wait for their move (two quick swipes make a U-turn). */
const WAITING = 2;

/** 1 up, 2 right, 3 down, 4 left. */
export type Dir = 1 | 2 | 3 | 4;
const DX = [0, 0, 1, 0, -1], DY = [0, -1, 0, 1, 0];
const opposite = (a: Dir, b: Dir) => a !== b && (a + b) % 2 === 0;
/** 'ready': waits for the player; 'play': the python crawls; 'over': it ran into something (or the field is full). */
export interface Game {
  phase: 'ready' | 'play' | 'over';
  score: number;
  /** Apples eaten so far. */
  eaten: number;
  /** The python's cells, head first. */
  snake: number[];
  /** Where it is heading, and the turns that wait for the next moves. */
  dir: Dir; turns: Dir[];
  /** How far the move into the head's cell is (0 to 1), and the cell the tail left with that move (for drawing). */
  part: number; tailFrom: number;
  /** The apple's cell (-1: there is no free cell left). */
  food: number;
  /** The golden berry's cell (-1: none) and how many moves it still lies there. */
  berry: number; berryLeft: number;
  stones: number[];
  /** True when the game ended with the whole field filled. */
  full: boolean;
}
export interface Happened { ate: number; berry: boolean; stone: boolean; over: boolean }
const nothing = (): Happened => ({ ate: 0, berry: false, stone: false, over: false });

export const speed = (eaten: number) => Math.min(SPEED_MAX, SPEED + SPEED_UP * eaten);
export const cellX = (c: number) => c % COLS, cellY = (c: number) => Math.floor(c / COLS);
/** The cell one step from `c` in direction `d`; a step over the edge lands on the opposite side. */
export const next = (c: number, d: Dir) => ((cellY(c) + DY[d] + ROWS) % ROWS) * COLS + (cellX(c) + DX[d] + COLS) % COLS;
/** Which step (1 to 4) leads from cell `a` to cell `b`, also over the edge; 0 when they are not one step apart. */
export const stepDir = (a: number, b: number): Dir | 0 => ([1, 2, 3, 4] as Dir[]).find((d) => next(a, d) === b) ?? 0;

function free(g: Game): number[] {
  const taken = new Uint8Array(COLS * ROWS);
  for (const c of g.snake) taken[c] = 1;
  for (const c of g.stones) taken[c] = 1;
  if (g.food >= 0) taken[g.food] = 1;
  if (g.berry >= 0) taken[g.berry] = 1;
  const out: number[] = [];
  for (let i = 0; i < taken.length; i++) if (!taken[i]) out.push(i);
  return out;
}
const pick = (cells: number[], rnd: () => number) => (cells.length ? cells[Math.floor(rnd() * cells.length)] : -1);
/**
 * Where a stone may lie: not in the outermost ring of cells and not next to another stone (not even corner to
 * corner), so stones can never close a cell in or leave a dead end, also not across the edge; and not near the head.
 */
export function stoneOk(g: Game, c: number): boolean {
  const x = cellX(c), y = cellY(c), h = g.snake[0];
  if (x < 1 || y < 1 || x > COLS - 2 || y > ROWS - 2) return false;
  if (Math.abs(x - cellX(h)) + Math.abs(y - cellY(h)) < STONE_AWAY) return false;
  return g.stones.every((s) => Math.abs(cellX(s) - x) > 1 || Math.abs(cellY(s) - y) > 1);
}

/** A new game: the python in the middle, heading right, and the first apple. */
export function newGame(rnd: () => number = Math.random): Game {
  const y = Math.floor(ROWS / 2), x = Math.floor(COLS / 2) - 1;
  const snake = Array.from({ length: START_LEN }, (_, i) => y * COLS + x - i);
  const g: Game = { phase: 'ready', score: 0, eaten: 0, snake, dir: 2, turns: [], part: 1, tailFrom: snake[START_LEN - 1], food: -1, berry: -1, berryLeft: 0, stones: [], full: false };
  g.food = pick(free(g), rnd);
  return g;
}
/** Lets the python crawl (after 'ready'). */
export function launch(g: Game): void { if (g.phase === 'ready') g.phase = 'play'; }
/** A turn from the player. It waits for its move; a turn straight back, or one that changes nothing, is dropped. */
export function turn(g: Game, d: Dir): void {
  if (g.phase === 'over') return;
  const last = g.turns.length ? g.turns[g.turns.length - 1] : g.dir;
  if (d === last || opposite(d, last) || g.turns.length >= WAITING) return;
  g.turns.push(d);
}

/** The python moves on by one cell. */
function move(g: Game, rnd: () => number, out: Happened): void {
  if (g.turns.length) g.dir = g.turns.shift()!;
  // Over the edge of the field it comes back in on the opposite side.
  const head = g.snake[0], to = next(head, g.dir);
  const grows = to === g.food, tail = g.snake[g.snake.length - 1];
  // The cell the tail is leaving in this same move is free to enter.
  const hit = g.stones.includes(to) || g.snake.some((c, i) => c === to && (grows || i < g.snake.length - 1));
  if (hit) { g.phase = 'over'; g.part = 1; out.over = true; return; }
  g.snake.unshift(to);
  g.tailFrom = tail;
  if (!grows) g.snake.pop();
  if (g.berry >= 0 && to === g.berry) { g.score += BERRY; g.berry = -1; g.berryLeft = 0; out.berry = true; }
  else if (g.berry >= 0 && --g.berryLeft <= 0) g.berry = -1;
  if (!grows) return;
  g.score += APPLE; g.eaten++; out.ate++;
  g.food = -1;
  if (g.eaten % STONE_EVERY === 0 && g.stones.length < MAX_STONES) {
    const s = pick(free(g).filter((c) => stoneOk(g, c)), rnd);
    if (s >= 0) { g.stones.push(s); out.stone = true; }
  }
  g.food = pick(free(g), rnd);
  if (g.food < 0) { g.phase = 'over'; g.full = true; g.part = 1; out.over = true; return; }
  if (g.eaten % BERRY_EVERY === 0 && g.berry < 0) {
    g.berry = pick(free(g), rnd);
    g.berryLeft = g.berry >= 0 ? BERRY_MOVES : 0;
  }
}
/** Runs the game for `seconds`. The outcome depends only on the turns and the moves they fall on, not on how the time is cut up. */
export function run(g: Game, seconds: number, rnd: () => number = Math.random, out: Happened = nothing()): Happened {
  while (seconds > 0 && g.phase === 'play') {
    const v = speed(g.eaten), need = (1 - g.part) / v;
    if (seconds < need) { g.part += seconds * v; break; }
    seconds -= need;
    g.part = 0;
    move(g, rnd, out);
  }
  return out;
}

// ---- kept on this device ----
/** The stored form of a running game. A berry on the field is not kept. */
export interface KeptGame { score: number; eaten: number; snake: number[]; dir: number; food: number; stones: number[] }
interface Kept { best: number; game?: KeptGame }
const KEY = 'python';
const whole = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
const cellList = (x: unknown, max: number): x is number[] => Array.isArray(x) && x.length <= max && x.every((c) => whole(c, 0, COLS * ROWS - 1)) && new Set(x).size === x.length;
export function keptFrom(g: Game): KeptGame {
  return { score: g.score, eaten: g.eaten, snake: [...g.snake], dir: g.dir, food: g.food, stones: [...g.stones] };
}
/** Stored data is read like anything from outside: a game that is not a real one is dropped. It comes back waiting. */
export function gameFrom(k: Partial<Record<keyof KeptGame, unknown>> | undefined): Game | undefined {
  if (!k || !whole(k.eaten, 0, COLS * ROWS) || !whole(k.dir, 1, 4)) return undefined;
  if (!whole(k.score, APPLE * k.eaten, APPLE * k.eaten + BERRY * (Math.floor(k.eaten / BERRY_EVERY) + 1))) return undefined;
  if (!cellList(k.snake, COLS * ROWS) || k.snake.length !== START_LEN + k.eaten) return undefined;
  if (!cellList(k.stones, Math.min(MAX_STONES, Math.floor(k.eaten / STONE_EVERY)))) return undefined;
  const snake = k.snake, stones = k.stones, dir = k.dir as Dir;
  // The python is one unbroken line, and it came into the head's cell the way it is heading.
  // (Two cells on opposite edges are one step apart too.)
  for (let i = 1; i < snake.length; i++) if (!stepDir(snake[i], snake[i - 1])) return undefined;
  if (next(snake[1], dir) !== snake[0]) return undefined;
  if (!whole(k.food, 0, COLS * ROWS - 1) || snake.includes(k.food) || stones.includes(k.food) || stones.some((s) => snake.includes(s))) return undefined;
  const g: Game = { phase: 'ready', score: k.score, eaten: k.eaten, snake: [...snake], dir, turns: [], part: 1, tailFrom: snake[snake.length - 1], food: k.food, berry: -1, berryLeft: 0, stones: [], full: false };
  // Stones only where the rules could have put them (the head has moved since, so its distance is not asked).
  for (const s of stones) {
    const x = cellX(s), y = cellY(s);
    if (x < 1 || y < 1 || x > COLS - 2 || y > ROWS - 2 || g.stones.some((o) => Math.abs(cellX(o) - x) <= 1 && Math.abs(cellY(o) - y) <= 1)) return undefined;
    g.stones.push(s);
  }
  return g;
}
export interface PythonState { best: number; game?: Game }
export async function loadPython(): Promise<PythonState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, Number.MAX_SAFE_INTEGER) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which nothing has happened yet, is not kept. */
export async function savePython(best: number, g: Game | undefined): Promise<void> {
  const keep = g && g.phase !== 'over' && (g.eaten > 0 || g.score > 0);
  const k: Kept = { best, ...(keep ? { game: keptFrom(g) } : {}) };
  await secureSet(KEY, k);
}
