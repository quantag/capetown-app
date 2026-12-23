// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Maze: CapeTown's own maze chase game for one player. You run through a maze and pick up every dot, while
 * chasers come after you. A star freezes the chasers for a few seconds; touch a frozen one and it goes back to
 * where it started. The rules, the mazes and the numbers here are our own. Everything runs and stays on this
 * device: the running game and the best score are kept in the encrypted local store, nothing is sent anywhere.
 *
 * The field is COLS by ROWS cells. A position is a cell plus the part of the way (0 to 1) to the next cell.
 * Time is in seconds.
 */
export const COLS = 15, ROWS = 17;
export const LIVES = 3, MAX_LIVES = 5;
/** One step of the game: nobody moves more than a twelfth of a cell in it. */
export const STEP = 1 / 120;
/** A cell: 0 open and empty, 1 wall, 2 a dot, 3 a star. */
export const OPEN = 0, WALL = 1, DOT = 2, STAR = 3;
/** Directions: 0 up, 1 right, 2 down, 3 left; -1 standing. */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export const POINTS = { dot: 10, star: 50, catch: 200 };
/** A new life at every so many points. */
export const LIFE_EVERY = 5000;
/** How near (in cells) a chaser must be to touch you. */
export const TOUCH = 0.6;
const PLAYER_SPEED = 6;
/** After a chaser is sent back, it waits this long before it sets off again. */
const BACK_WAIT = 3;

/** Our own mazes, one after the other and then round again. '#' is a wall. Every corridor leads on: no dead ends. */
const MAZES = [
  [
    '###############',
    '#.............#',
    '#.#.#######.#.#',
    '#.#.#.....#.#.#',
    '#.#.#.#.#.#.#.#',
    '#.....#.#.....#',
    '#.#####.#####.#',
    '#.............#',
    '###.#.###.#.###',
    '#.............#',
    '#.###.#.#.###.#',
    '#.#...#.#...#.#',
    '#.#.###.###.#.#',
    '#.#.........#.#',
    '#.#####.#####.#',
    '#.............#',
    '###############',
  ],
  [
    '###############',
    '#.............#',
    '#.###.###.###.#',
    '#...#.....#...#',
    '###.#.#.#.#.###',
    '#...#.#.#.#...#',
    '#.###.#.#.###.#',
    '#.............#',
    '###.#.###.#.###',
    '#.............#',
    '#.###.#.#.###.#',
    '#...#.#.#.#...#',
    '###.#.#.#.#.###',
    '#...#.#.#.#...#',
    '#.#.#.#.#.#.#.#',
    '#...#.....#...#',
    '###############',
  ],
  [
    '###############',
    '#...#.....#...#',
    '#.#.#.#.#.#.#.#',
    '#...#.#.#.#...#',
    '###.#.#.#.#.###',
    '#...#.....#...#',
    '#.#####.#####.#',
    '#.#...#.#...#.#',
    '#.#.#.#.#.#.#.#',
    '#.............#',
    '#.#.#######.#.#',
    '#...#.....#...#',
    '###.#.###.#.###',
    '#...#.....#...#',
    '#.#.###.###.#.#',
    '#.............#',
    '###############',
  ],
];
export const MAZE_COUNT = MAZES.length;
const at = (x: number, y: number) => y * COLS + x;
/** Where you start, where the chasers start (and go back to), and where the stars lie. The same in every maze. */
export const START = at(7, 15);
export const HOMES = [at(1, 1), at(13, 1), at(5, 5), at(9, 5)];
export const STARS = [at(3, 3), at(11, 3), at(1, 11), at(13, 11)];
/** How strongly each chaser heads for you at a crossing (the rest of the time it turns at random). */
const KEEN = [0.85, 0.45, 0.65, 0.3];

export interface Mover { x: number; y: number; dir: Dir | -1; t: number }
export interface Chaser extends Mover { home: number; wait: number; keen: number }
/** 'ready': everybody stands and waits for your first move; 'play'; 'over': no life left. */
export type Phase = 'ready' | 'play' | 'over';
export interface Game {
  level: number; score: number; lives: number; phase: Phase;
  cells: number[]; left: number;
  me: Mover & { want: Dir | -1 };
  chasers: Chaser[];
  /** Seconds the chasers stay frozen. */
  frozen: number;
  /** Chasers sent back with this star (each next one counts double). */
  chain: number;
  /** Steps to you from every cell, and the cell of yours they were worked out for. */
  dist: number[]; distFor: number;
}
/** What one stretch of play brought, for the screen. */
export interface Happened { ate: number; star: boolean; caught: number; lost: boolean; cleared: boolean; over: boolean; life: boolean }

export const mazeOf = (level: number) => MAZES[(level - 1) % MAZES.length];
/** The cells of a level as it starts: walls, a dot in every open cell, stars, and nothing where anybody starts. */
export function levelCells(level: number): number[] {
  const m = mazeOf(level), c: number[] = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) c.push(m[y][x] === '#' ? WALL : DOT);
  for (const s of STARS) c[s] = STAR;
  c[START] = OPEN;
  for (const h of HOMES) c[h] = OPEN;
  return c;
}
export const chaserCount = (level: number) => (level < 2 ? 3 : 4);
export const chaserSpeed = (level: number) => Math.min(5.6, 3.9 + 0.25 * level);
export const freezeTime = (level: number) => Math.max(3, 7.5 - 0.5 * level);
export const playerSpeed = () => PLAYER_SPEED;
/** Where somebody is, in cells (the middle of cell 0,0 is 0,0). */
export const place = (m: Mover) => (m.dir < 0 ? { x: m.x, y: m.y } : { x: m.x + DX[m.dir] * m.t, y: m.y + DY[m.dir] * m.t });
const open = (g: Game, x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && g.cells[at(x, y)] !== WALL;

function standAll(g: Game) {
  g.me = { x: START % COLS, y: Math.floor(START / COLS), dir: -1, t: 0, want: -1 };
  g.chasers = HOMES.slice(0, chaserCount(g.level)).map((h, i) => ({ x: h % COLS, y: Math.floor(h / COLS), dir: -1, t: 0, home: h, wait: i * 1.5, keen: Math.min(0.95, KEEN[i] + 0.02 * (g.level - 1)) }));
  g.frozen = 0; g.chain = 0; g.distFor = -1;
}
export function startLevel(g: Game, level: number, cells?: number[]) {
  g.level = level; g.cells = cells ?? levelCells(level);
  g.left = g.cells.filter((v) => v === DOT || v === STAR).length;
  g.phase = 'ready';
  standAll(g);
}
export function newGame(): Game {
  const g = { score: 0, lives: LIVES, dist: [] } as unknown as Game;
  startLevel(g, 1);
  return g;
}

/** Which way you want to go. The first wish starts the game; turning straight back works at once. */
export function steer(g: Game, d: Dir) {
  if (g.phase === 'over') return;
  g.me.want = d;
  if (g.phase === 'ready') g.phase = 'play';
  const m = g.me;
  if (m.dir >= 0 && m.t > 0 && d === (m.dir + 2) % 4) { m.x += DX[m.dir]; m.y += DY[m.dir]; m.t = 1 - m.t; m.dir = d; }
}

function distances(g: Game) {
  const from = at(g.me.x, g.me.y);
  if (g.distFor === from) return;
  const d = new Array<number>(COLS * ROWS).fill(9999), q = [from];
  d[from] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], x = c % COLS, y = Math.floor(c / COLS);
    for (let k = 0; k < 4; k++) { const nx = x + DX[k], ny = y + DY[k]; if (open(g, nx, ny) && d[at(nx, ny)] > d[c] + 1) { d[at(nx, ny)] = d[c] + 1; q.push(at(nx, ny)); } }
  }
  g.dist = d; g.distFor = from;
}

function addScore(g: Game, n: number, what: Happened) {
  const before = Math.floor(g.score / LIFE_EVERY);
  g.score += n;
  if (Math.floor(g.score / LIFE_EVERY) > before && g.lives < MAX_LIVES) { g.lives++; what.life = true; }
}

function moveMe(g: Game, way: number, what: Happened) {
  const m = g.me;
  while (way > 0) {
    if (m.t === 0) {
      if (m.want >= 0 && open(g, m.x + DX[m.want], m.y + DY[m.want])) m.dir = m.want;
      else if (m.dir >= 0 && !open(g, m.x + DX[m.dir], m.y + DY[m.dir])) m.dir = -1;
      if (m.dir < 0) return;
    }
    const room = 1 - m.t;
    if (way < room) { m.t += way; return; }
    way -= room; m.x += DX[m.dir as Dir]; m.y += DY[m.dir as Dir]; m.t = 0;
    const c = at(m.x, m.y), v = g.cells[c];
    if (v === DOT || v === STAR) {
      g.cells[c] = OPEN; g.left--; what.ate++;
      addScore(g, v === STAR ? POINTS.star : POINTS.dot, what);
      if (v === STAR) { g.frozen = freezeTime(g.level); g.chain = 0; what.star = true; }
    }
  }
}

function moveChaser(g: Game, c: Chaser, way: number, rnd: () => number) {
  while (way > 0) {
    if (c.t === 0) {
      const back = c.dir < 0 ? -1 : (c.dir + 2) % 4;
      let ways: Dir[] = ([0, 1, 2, 3] as Dir[]).filter((d) => d !== back && open(g, c.x + DX[d], c.y + DY[d]));
      if (!ways.length) ways = back >= 0 ? [back as Dir] : [];
      if (!ways.length) { c.dir = -1; return; }
      let pick = ways[Math.floor(rnd() * ways.length) % ways.length];
      if (rnd() < c.keen) { distances(g); let best = 99999; for (const d of ways) { const n = g.dist[at(c.x + DX[d], c.y + DY[d])]; if (n < best) { best = n; pick = d; } } }
      c.dir = pick;
    }
    const room = 1 - c.t;
    if (way < room) { c.t += way; return; }
    way -= room; c.x += DX[c.dir as Dir]; c.y += DY[c.dir as Dir]; c.t = 0;
  }
}

/** Moves the game on by one STEP. */
export function step(g: Game, rnd: () => number, what: Happened) {
  if (g.phase !== 'play') return;
  moveMe(g, PLAYER_SPEED * STEP, what);
  if (g.left <= 0) { what.cleared = true; startLevel(g, g.level + 1); return; }
  const still = g.frozen > 0;
  if (still) g.frozen = Math.max(0, g.frozen - STEP);
  const p = place(g.me);
  for (const c of g.chasers) {
    const hx = c.home % COLS, hy = Math.floor(c.home / COLS);
    if (c.wait > 0) {
      // A waiting chaser does not set off while you stand right next to its place.
      if (c.wait > STEP || Math.hypot(p.x - hx, p.y - hy) > 2.5) c.wait = Math.max(0, c.wait - STEP);
      continue;
    }
    if (!still) moveChaser(g, c, chaserSpeed(g.level) * STEP, rnd);
    const q = place(c);
    if (Math.hypot(p.x - q.x, p.y - q.y) >= TOUCH) continue;
    if (still) {
      what.caught++; g.chain++;
      addScore(g, POINTS.catch * Math.min(8, 2 ** (g.chain - 1)), what);
      c.x = hx; c.y = hy; c.dir = -1; c.t = 0; c.wait = BACK_WAIT;
    } else {
      what.lost = true; g.lives--;
      if (g.lives <= 0) { g.phase = 'over'; what.over = true; } else { standAll(g); g.phase = 'ready'; }
      return;
    }
  }
}
/** Runs the game for `time` seconds in whole steps and gives back the time that is left over. */
export function run(g: Game, time: number, rnd: () => number, what: Happened): number {
  while (time >= STEP && g.phase === 'play') { step(g, rnd, what); time -= STEP; if (what.lost || what.cleared) return 0; }
  return g.phase === 'play' ? time : 0;
}
export const nothing = (): Happened => ({ ate: 0, star: false, caught: 0, lost: false, cleared: false, over: false, life: false });

// What is kept on the device.
const KEY = 'maze';
interface Kept { best: number; game?: { level: number; score: number; lives: number; cells: number[] } }
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
/** A kept game is taken only if it fits the maze of its level: the same walls, and something left to pick up. */
export function gameFrom(k: { level?: unknown; score?: unknown; lives?: unknown; cells?: unknown } | undefined): Game | undefined {
  if (!k || !whole(k.level, 1, 9999) || !whole(k.lives, 1, MAX_LIVES) || !whole(k.score, 0, Number.MAX_SAFE_INTEGER)) return undefined;
  const c = k.cells, full = levelCells(k.level);
  if (!Array.isArray(c) || c.length !== full.length) return undefined;
  if (!c.every((v, i) => (full[i] === WALL ? v === WALL : v === OPEN || v === full[i]))) return undefined;
  if (!c.some((v) => v === DOT || v === STAR)) return undefined;
  const g = newGame();
  g.score = k.score; g.lives = k.lives;
  startLevel(g, k.level, [...c]);
  return g;
}
export interface MazeState { best: number; game?: Game }
export async function loadMaze(): Promise<MazeState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, Number.MAX_SAFE_INTEGER) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which nothing has happened yet, is not kept. */
export async function saveMaze(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase !== 'over' && (g.score > 0 || g.level > 1 || g.lives !== LIVES)) k.game = { level: g.level, score: g.score, lives: g.lives, cells: [...g.cells] };
  await secureSet(KEY, k);
}
