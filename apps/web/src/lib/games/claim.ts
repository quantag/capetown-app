// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Claim: CapeTown's own land capture game for one player. The field is open water with a strip of land around
 * it. The player walks on land, and can leave it to draw a line across the water; back on land, the line turns
 * into land, and so does every piece of water with no ball in it. Balls fly over the water and end the line (and
 * cost a life) when they touch it. From level 3 on, crawlers walk over the land and must not touch the player.
 * A level is done when enough of the water is claimed. The rules, the numbers and the look are our own.
 * Everything runs and stays on this device: the running game and the best score are kept in the encrypted local
 * store, nothing is sent anywhere.
 *
 * The field is COLS by ROWS cells, a cell is one unit; the screen scales it. Time is in seconds.
 */
export const COLS = 40, ROWS = 52;
/** How thick the land around the field is at the start, in cells. */
export const EDGE = 2;
export const SEA = 0, LAND = 1, LINE = 2;
export const LIVES = 3, MAX_LIVES = 5, MAX_BALLS = 8, MAX_CRAWLERS = 3;
/** The share of the water (in percent) that must be claimed to finish a level. */
export const TARGET = 75;
/** One step of the game. Small enough that nothing moves more than a fifth of a cell. */
export const STEP = 1 / 120;
/** Cells a second. */
export const PLAYER_SPEED = 20, CRAWLER_SPEED = 7;
/** Half the size of a ball and of a crawler, in cells. */
export const R = 0.42;
const INNER = (COLS - 2 * EDGE) * (ROWS - 2 * EDGE);

/** 0 stands still; 1 up, 2 right, 3 down, 4 left. */
export type Dir = 0 | 1 | 2 | 3 | 4;
const DX = [0, 0, 1, 0, -1], DY = [0, -1, 0, 1, 0];
const opposite = (a: Dir, b: Dir) => a !== 0 && b !== 0 && a !== b && (a + b) % 2 === 0;
export interface Mover { x: number; y: number; vx: number; vy: number }
/** 'ready': waits for the player; 'play': everything moves; 'over': no life left. */
export interface Game {
  phase: 'ready' | 'play' | 'over';
  level: number; score: number; lives: number;
  cells: number[];
  /** Cells of land inside the starting strip, and the same as a whole percent of the water there was. */
  claimed: number; percent: number;
  /** The player: the cell it is in, the cell it came from (for drawing), and how far the step between them is (0 to 1). */
  x: number; y: number; fromX: number; fromY: number; part: number;
  /** Where the player is moving, where the keys or the finger want it to go, and whether to stop at the next chance. */
  dir: Dir; want: Dir; halt: boolean;
  /** True while the player is out on the water, drawing a line. */
  out: boolean;
  balls: Mover[]; crawlers: Mover[];
}
export interface Happened { claimed: number; lost: boolean; cleared: boolean; over: boolean }
const nothing = (): Happened => ({ claimed: 0, lost: false, cleared: false, over: false });

export const ballCount = (level: number) => Math.min(MAX_BALLS, level + 1);
export const crawlerCount = (level: number) => (level < 3 ? 0 : Math.min(MAX_CRAWLERS, Math.floor((level - 1) / 2)));
export const ballSpeed = (level: number) => Math.min(15, 8 + 0.7 * level);
export const at = (g: Game, x: number, y: number) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? -1 : g.cells[Math.floor(y) * COLS + Math.floor(x)]);

/** The field at the start of a level: water with a strip of land around it. */
export function freshCells(): number[] {
  const c = new Array<number>(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) c[y * COLS + x] = x < EDGE || y < EDGE || x >= COLS - EDGE || y >= ROWS - EDGE ? LAND : SEA;
  return c;
}
function count(g: Game) {
  let n = 0;
  for (let y = EDGE; y < ROWS - EDGE; y++) for (let x = EDGE; x < COLS - EDGE; x++) if (g.cells[y * COLS + x] === LAND) n++;
  g.claimed = n; g.percent = Math.floor(n * 100 / INNER);
}
function home(g: Game) {
  g.x = g.fromX = COLS / 2; g.y = g.fromY = 0; g.part = 1; g.dir = 0; g.want = 0; g.halt = false; g.out = false;
  // Crawlers start on the bottom strip, as far from the player as the field allows.
  const n = g.crawlers.length;
  g.crawlers.forEach((c, i) => { c.x = COLS * (i + 1) / (n + 1); c.y = ROWS - EDGE / 2; });
}
/** Starts a level: a fresh field (or the given one), new balls on the water, the player at the top. */
export function startLevel(g: Game, level: number, rnd: () => number = Math.random, cells?: number[]): void {
  g.level = level; g.cells = cells ?? freshCells(); g.phase = 'ready';
  count(g);
  const sea: number[] = [];
  // New balls keep away from the top, where the player starts.
  for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === SEA && Math.floor(i / COLS) >= 10) sea.push(i);
  if (!sea.length) for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === SEA) sea.push(i);
  const s = ballSpeed(level) / Math.SQRT2;
  g.balls = [];
  for (let i = 0; i < ballCount(level) && sea.length; i++) {
    const c = sea[Math.floor(rnd() * sea.length)];
    g.balls.push({ x: (c % COLS) + 0.5, y: Math.floor(c / COLS) + 0.5, vx: rnd() < 0.5 ? s : -s, vy: rnd() < 0.5 ? s : -s });
  }
  const cs = CRAWLER_SPEED / Math.SQRT2;
  g.crawlers = Array.from({ length: crawlerCount(level) }, (_, i) => ({ x: 0, y: 0, vx: i % 2 ? -cs : cs, vy: -cs }));
  home(g);
}
export function newGame(rnd: () => number = Math.random): Game {
  const g: Game = { phase: 'ready', level: 1, score: 0, lives: LIVES, cells: [], claimed: 0, percent: 0, x: 0, y: 0, fromX: 0, fromY: 0, part: 1, dir: 0, want: 0, halt: false, out: false, balls: [], crawlers: [] };
  startLevel(g, 1, rnd);
  return g;
}
/** Lets the level run (after 'ready'). */
export function launch(g: Game): void { if (g.phase === 'ready') g.phase = 'play'; }
/** Where the player should go. Out on the water there is no turning straight back. */
export function setDir(g: Game, d: Dir): void { if (g.phase === 'over' || !d) return; g.want = d; g.halt = false; }
/** Asks the player to stand still. It does so on land (after at least one step); on the water it walks on until it reaches land. */
export function stop(g: Game): void { if (g.want) g.halt = true; }

/** The line is done: it turns into land, and so does all water that no ball can reach. Returns how many cells that were. */
function claim(g: Game): number {
  const c = g.cells, seen = new Uint8Array(c.length), todo: number[] = [];
  for (const b of g.balls) { const i = Math.floor(b.y) * COLS + Math.floor(b.x); if (c[i] === SEA && !seen[i]) { seen[i] = 1; todo.push(i); } }
  while (todo.length) {
    const i = todo.pop()!, x = i % COLS;
    for (const j of [i - COLS, i + COLS, x > 0 ? i - 1 : -1, x < COLS - 1 ? i + 1 : -1]) if (j >= 0 && j < c.length && c[j] === SEA && !seen[j]) { seen[j] = 1; todo.push(j); }
  }
  let n = 0;
  for (let i = 0; i < c.length; i++) if (c[i] === LINE || (c[i] === SEA && !seen[i])) { c[i] = LAND; n++; }
  return n;
}
function loseLife(g: Game, out: Happened) {
  for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === LINE) g.cells[i] = SEA;
  g.lives--; out.lost = true;
  home(g);
  if (g.lives <= 0) { g.phase = 'over'; out.over = true; } else g.phase = 'ready';
}
/** The player takes one step of one cell, if it wants to and can. Returns false when the step cost a life. */
function walk(g: Game, out: Happened): boolean {
  g.fromX = g.x; g.fromY = g.y;
  let d: Dir = g.want;
  if (g.out) { if (!d || opposite(d, g.dir)) d = g.dir; } else if (g.halt && g.dir) { d = 0; g.want = 0; g.halt = false; }
  const nx = g.x + DX[d], ny = g.y + DY[d];
  if (!d || nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) { g.dir = 0; return true; }
  const to = g.cells[ny * COLS + nx];
  if (to === LINE) { loseLife(g, out); return false; }
  g.x = nx; g.y = ny; g.dir = d;
  if (to === SEA) { g.cells[ny * COLS + nx] = LINE; g.out = true; }
  else if (g.out) {
    g.out = false;
    const n = claim(g), before = g.percent;
    count(g);
    // A point for each cell, and half as much again for a big piece (5% of the water or more in one go).
    g.score += n + (g.percent - before >= 5 ? Math.floor(n / 2) : 0);
    out.claimed += n;
    if (g.halt) { g.want = 0; g.halt = false; g.dir = 0; }
  }
  return true;
}
/** Moves a ball (over water) or a crawler (over land) and turns it at the edge of what it moves on. */
function fly(g: Game, m: Mover, dt: number, on: number): void {
  const ok = (x: number, y: number) => { const v = at(g, x, y); return v === on || (on === SEA && v === LINE); };
  const nx = m.x + m.vx * dt;
  if (ok(nx + Math.sign(m.vx) * R, m.y)) m.x = nx; else m.vx = -m.vx;
  const ny = m.y + m.vy * dt;
  if (ok(m.x, ny + Math.sign(m.vy) * R)) m.y = ny; else m.vy = -m.vy;
}

/** One step of STEP seconds. Does nothing unless the level is running. */
export function step(g: Game, rnd: () => number = Math.random, out: Happened = nothing()): Happened {
  if (g.phase !== 'play') return out;
  g.part += PLAYER_SPEED * STEP;
  if (g.part >= 1) {
    if (!walk(g, out)) return out;
    g.part = g.dir ? g.part - 1 : 1;
  }
  for (const b of g.balls) {
    fly(g, b, STEP, SEA);
    // A ball on the line ends it.
    if (at(g, b.x, b.y) === LINE || at(g, b.x + R, b.y) === LINE || at(g, b.x - R, b.y) === LINE || at(g, b.x, b.y + R) === LINE || at(g, b.x, b.y - R) === LINE) { loseLife(g, out); return out; }
  }
  for (const c of g.crawlers) {
    fly(g, c, STEP, LAND);
    if (Math.hypot(c.x - (g.x + 0.5), c.y - (g.y + 0.5)) < 0.85) { loseLife(g, out); return out; }
  }
  if (g.percent >= TARGET) {
    // Finishing a level: 100 points, 10 more for each percent above the target, and a life after every second level.
    g.score += 100 + 10 * (g.percent - TARGET); out.cleared = true;
    if (g.level % 2 === 0 && g.lives < MAX_LIVES) g.lives++;
    startLevel(g, g.level + 1, rnd);
  }
  return out;
}
/** Runs the game for `seconds` (in whole steps; what is left over is returned for the next call). */
export function run(g: Game, seconds: number, rnd: () => number = Math.random, out: Happened = nothing()): number {
  while (seconds >= STEP && g.phase === 'play') { step(g, rnd, out); seconds -= STEP; }
  return g.phase === 'play' ? seconds : 0;
}

// ---- kept on this device ----
/** What is stored: the best score, and the running game (the field as a string of 0 and 1; a line in progress is not kept). */
interface Kept { best: number; game?: { level: number; score: number; lives: number; cells: string } }
const KEY = 'claim';
const whole = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
/** Stored data is read like anything from outside: a game that is not a real one is dropped. */
export function gameFrom(k: { level?: unknown; score?: unknown; lives?: unknown; cells?: unknown } | undefined, rnd: () => number = Math.random): Game | undefined {
  if (!k || !whole(k.level, 1, 9999) || !whole(k.lives, 1, MAX_LIVES) || !whole(k.score, 0, Number.MAX_SAFE_INTEGER)) return undefined;
  if (typeof k.cells !== 'string' || k.cells.length !== COLS * ROWS || !/^[01]+$/.test(k.cells)) return undefined;
  const cells = Array.from(k.cells, Number), start = freshCells();
  // The strip around the field is always land, and a level that is already done is not a running game.
  if (start.some((v, i) => v === LAND && cells[i] !== LAND)) return undefined;
  const g = newGame(rnd);
  g.score = k.score; g.lives = k.lives;
  startLevel(g, k.level, rnd, cells);
  return g.percent >= TARGET ? undefined : g;
}
export interface ClaimState { best: number; game?: Game }
export async function loadClaim(): Promise<ClaimState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, Number.MAX_SAFE_INTEGER) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which nothing has happened yet, is not kept. */
export async function saveClaim(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase !== 'over' && (g.score > 0 || g.level > 1 || g.lives !== LIVES)) k.game = { level: g.level, score: g.score, lives: g.lives, cells: g.cells.map((v) => (v === LAND ? 1 : 0)).join('') };
  await secureSet(KEY, k);
}
