// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Rooftops, our own run-and-jump game for one player. A runner crosses the roofs of a town from left to right:
 * over the gaps between the houses, past spikes and loose planks, around (or on top of) the sweepers that
 * patrol the roofs, to the door at the end. Five short levels, all drawn by us.
 *
 * Everything here is plain numbers and has no chance in it: the same keys at the same moments give the same
 * run on every device, so a challenge needs no seed. Lengths are in cells, times in seconds. The runner's
 * place (x, y) is the middle of the feet; y grows downwards.
 */
export const ROWS = 11;
/** How many cells of the level are on screen side by side, and how many rows of sky at the top are left out of the picture. */
export const VIEW = 14, TOP = 1;
export const STEP = 1 / 120;
export const LIVES = 3, MAX_LIVES = 5;
export const EMPTY = 0, ROOF = 1, PLANK = 2, SPIKE = 3, COIN = 4, HEART = 5, FLAG = 6, DOOR = 7;
export const POINTS = { coin: 10, stomp: 50, level: 100, second: 5, life: 200 };
/** The runner: half its width and its height. */
export const HW = 0.3, H = 0.9;
/** Running: top speed, and how fast it is gained and lost on a roof and in the air. */
const RUN = 6, GAIN = 60, GAIN_AIR = 36, BRAKE = 70, BRAKE_AIR = 14;
/** Jumping: about three cells high, four and a half far. Letting go early makes the jump lower. */
const GRAV = 40, JUMP = 15.5, CUT = 6, FALL = 20, BOUNCE = 11.5;
/** A jump still counts a moment after the edge, and a moment before the landing. */
const COYOTE = 0.09, BUFFER = 0.11;
/** A loose plank holds this long after the first step on it. */
export const PLANK_TIME = 0.55;
/** A sweeper: half its width, its height, its speed. */
export const SW = 0.36, SH = 0.62;
const SWEEP = 1.7;

export interface Level { name: string; /** Seconds within which every second saved brings points. */ par: number; rows: string[] }
// The levels. # roof and wall, ~ loose plank, ^ spikes, o coin, h heart (a life), F flag (you come back here),
// e sweeper, S start, G the door at the end. Jumps are at most three cells wide and two cells up.
export const LEVELS: Level[] = [
  { name: 'First roofs', par: 25, rows: [
    '',
    '',
    '',
    '',
    '                            ooo',
    '                  oo',
    '         ooo              #######',
    '  S                ####   #######      o o o    G',
    '#############   #######   #######   ##############',
    '#############   #######   #######   ##############',
    '#############   #######   #######   ##############',
  ] },
  { name: 'Loose planks', par: 35, rows: [
    '',
    '',
    '',
    '',
    '',
    '                       o  o                  o',
    '               oo                           ooo',
    '  S        o                  F     o      #####     o    G',
    '#########  ####^^####~~~~~~#############          ###########',
    '#########  ##########      #############          ###########',
    '#########  ##########      #############          ###########',
  ] },
  { name: 'Sweepers', par: 40, rows: [
    '',
    '',
    '',
    '                                        h',
    '                     ooo               ooo',
    '                                      #####',
    '                    #####                     o',
    '  S      e        o     o   e   F ###               o  e  G',
    '##############  ##########################   ~~~  ##########',
    '##############  ##########################        ##########',
    '##############  ##########################        ##########',
  ] },
  { name: 'High and low', par: 50, rows: [
    '',
    '',
    '',
    '',
    '                           oo      ooo                     h',
    '             o            ####            o   o',
    '          ######     ~~~           ####           e     o',
    '  S    e  ######    o         F    ####  ^^  ###########  ~~~      G',
    '################   #####^^#######  ####################         ######',
    '################   ##############  ####################         ######',
    '################   ##############  ####################         ######',
  ] },
  { name: 'Last light', par: 65, rows: [
    '',
    '',
    '',
    '                 o o                 o',
    '                                                  o o o                  h',
    '          oo    #####               e      oo               oo  oo',
    '               ######        o   ########          e                     ~~        G',
    '  S   e       #######   ~~  F    ########  ~~  ########## F ^^  ^^  ###      ~~ ######',
    '#########^^##########      ####  ########      ########################   e     ######',
    '#####################      ####  ########      ###############################  ######',
    '#####################      ####  ########      ###############################  ######',
  ] },
];

export interface Sweeper { x: number; y: number; dir: 1 | -1; alive: boolean; x0: number }
export type Phase = 'ready' | 'play' | 'over';
export interface Game {
  level: number; score: number; lives: number; phase: Phase;
  /** The last door is reached. */
  won: boolean;
  /** Width of the level in cells, and its cells row by row. */
  w: number; cells: number[];
  x: number; y: number; vx: number; vy: number; face: 1 | -1; ground: boolean;
  /** What the player holds: -1 left, 1 right, and the jump key. */
  dir: -1 | 0 | 1; jump: boolean;
  held: boolean; coyote: number; buffer: number; cut: boolean;
  /** Seconds played in this level, and the coins picked up in it. */
  time: number; coins: number; coinsAll: number;
  /** Where a lost life starts again, and the cell of the flag that set it (-1: the start). */
  spawn: { x: number; y: number }; flag: number;
  /** Loose planks that are giving way (cell to seconds left), and the ones that fell. */
  planks: Record<number, number>; gone: number[];
  sweepers: Sweeper[];
  /** The score with which this level began: what a game that is put away keeps. */
  startScore: number;
}
/** What happened in a stretch of time, for the screen. */
export interface Happened { coins: number; stomped: number; heart: boolean; flag: boolean; jumped: boolean; lost: boolean; cleared: boolean; bonus: number; over: boolean }
export const nothing = (): Happened => ({ coins: 0, stomped: 0, heart: false, flag: false, jumped: false, lost: false, cleared: false, bonus: 0, over: false });

const CODES: Record<string, number> = { '#': ROOF, '~': PLANK, '^': SPIKE, o: COIN, h: HEART, F: FLAG, G: DOOR };
/** A level as cells, with where the runner starts and where the sweepers stand. */
export function levelCells(level: number): { w: number; cells: number[]; start: { x: number; y: number }; sweepers: { x: number; y: number }[] } {
  const rows = LEVELS[level - 1].rows, w = Math.max(...rows.map((r) => r.length));
  const cells: number[] = [], sweepers: { x: number; y: number }[] = [];
  let start = { x: 1.5, y: 8 };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < w; c++) {
    const ch = rows[r]?.[c] ?? ' ';
    if (ch === 'S') start = { x: c + 0.5, y: r + 1 };
    if (ch === 'e') sweepers.push({ x: c + 0.5, y: r + 1 });
    cells.push(CODES[ch] ?? EMPTY);
  }
  return { w, cells, start, sweepers };
}
export const solidAt = (g: Game, c: number, r: number): boolean => {
  if (c < 0 || c >= g.w) return true;
  if (r < 0 || r >= ROWS) return false;
  const v = g.cells[r * g.w + c];
  return v === ROOF || v === PLANK;
};

export function startLevel(g: Game, level: number) {
  const l = levelCells(level);
  g.level = level; g.w = l.w; g.cells = l.cells;
  g.spawn = l.start; g.flag = -1;
  g.sweepers = l.sweepers.map((s, i) => ({ x: s.x, y: s.y, x0: s.x, dir: i % 2 ? 1 : -1, alive: true }));
  g.time = 0; g.coins = 0; g.coinsAll = l.cells.filter((v) => v === COIN).length;
  g.planks = {}; g.gone = [];
  g.startScore = g.score;
  toSpawn(g);
}
function toSpawn(g: Game) {
  // Planks that fell are back, and the sweepers are where they began, so the way from the flag is always open.
  for (const i of g.gone) g.cells[i] = PLANK;
  g.gone = []; g.planks = {};
  for (const s of g.sweepers) s.x = s.x0;
  g.x = g.spawn.x; g.y = g.spawn.y; g.vx = 0; g.vy = 0; g.face = 1; g.ground = true;
  g.coyote = 0; g.buffer = 0; g.cut = false; g.held = true;
  g.phase = 'ready';
}
export function newGame(): Game {
  const g = { score: 0, lives: LIVES, won: false, dir: 0, jump: false } as Game;
  startLevel(g, 1);
  return g;
}
/** What the player holds right now. */
export function setInput(g: Game, dir: -1 | 0 | 1, jump: boolean) { g.dir = dir; g.jump = jump; }
/** A level (or a new life) waits until the player moves. */
export function begin(g: Game) { if (g.phase === 'ready') { g.phase = 'play'; g.held = false; } }

const EPS = 1e-6;
function lose(g: Game, what: Happened) {
  g.lives--; what.lost = true;
  if (g.lives <= 0) { g.lives = 0; g.phase = 'over'; what.over = true; return; }
  toSpawn(g);
}
function clear(g: Game, what: Happened) {
  const bonus = POINTS.level + Math.max(0, LEVELS[g.level - 1].par - Math.floor(g.time)) * POINTS.second;
  g.score += bonus; what.cleared = true; what.bonus = bonus;
  if (g.level >= LEVELS.length) { g.score += g.lives * POINTS.life; g.won = true; g.phase = 'over'; what.over = true; return; }
  startLevel(g, g.level + 1);
}

/** One step of STEP seconds. */
export function step(g: Game, what: Happened) {
  if (g.phase !== 'play') return;
  g.time += STEP;
  // Running.
  const onRoof = g.ground;
  if (g.dir) {
    g.face = g.dir;
    g.vx += g.dir * (onRoof ? GAIN : GAIN_AIR) * STEP;
    if (g.vx > RUN) g.vx = RUN; if (g.vx < -RUN) g.vx = -RUN;
  } else {
    const b = (onRoof ? BRAKE : BRAKE_AIR) * STEP;
    g.vx = Math.abs(g.vx) <= b ? 0 : g.vx - Math.sign(g.vx) * b;
  }
  // Jumping.
  if (g.jump && !g.held) g.buffer = BUFFER;
  g.held = g.jump;
  g.coyote = onRoof ? COYOTE : g.coyote - STEP;
  if (g.buffer > 0 && g.coyote > 0) { g.vy = -JUMP; g.buffer = 0; g.coyote = 0; g.ground = false; g.cut = true; what.jumped = true; }
  g.buffer -= STEP;
  if (g.cut && !g.jump && g.vy < -CUT) g.vy = -CUT;
  g.vy = Math.min(FALL, g.vy + GRAV * STEP);

  // Sideways, then up or down; a roof stops each on its own.
  g.x += g.vx * STEP;
  const top = Math.floor(g.y - H + EPS), bottom = Math.floor(g.y - EPS);
  if (g.vx > 0) { const c = Math.floor(g.x + HW); for (let r = top; r <= bottom; r++) if (solidAt(g, c, r)) { g.x = c - HW - EPS; g.vx = 0; break; } }
  else if (g.vx < 0) { const c = Math.floor(g.x - HW); for (let r = top; r <= bottom; r++) if (solidAt(g, c, r)) { g.x = c + 1 + HW + EPS; g.vx = 0; break; } }
  const before = g.y;
  g.y += g.vy * STEP;
  const left = Math.floor(g.x - HW + EPS), right = Math.floor(g.x + HW - EPS);
  g.ground = false;
  if (g.vy >= 0) {
    const r = Math.floor(g.y);
    for (let c = left; c <= right; c++) if (solidAt(g, c, r) && before <= r + EPS) { g.y = r; g.vy = 0; g.ground = true; break; }
  } else {
    const r = Math.floor(g.y - H);
    for (let c = left; c <= right; c++) if (solidAt(g, c, r)) { g.y = r + 1 + H + EPS; g.vy = 0; break; }
  }

  // Loose planks start to give way under the feet, and fall when their time is up.
  if (g.ground) for (let c = left; c <= right; c++) { const i = g.y * g.w + c; if (c >= 0 && c < g.w && g.y < ROWS && g.cells[i] === PLANK && !(i in g.planks)) g.planks[i] = PLANK_TIME; }
  for (const k of Object.keys(g.planks)) { const i = Number(k); if ((g.planks[i] -= STEP) <= 0) { delete g.planks[i]; g.cells[i] = EMPTY; g.gone.push(i); } }

  // The sweepers walk their roof from end to end.
  for (const s of g.sweepers) {
    if (!s.alive) continue;
    const nx = s.x + s.dir * SWEEP * STEP, c = Math.floor(nx + s.dir * SW), r = Math.round(s.y) - 1;
    if (c < 0 || c >= g.w || solidAt(g, c, r) || !solidAt(g, c, r + 1) || g.cells[r * g.w + c] === SPIKE) s.dir = s.dir === 1 ? -1 : 1; else s.x = nx;
    if (Math.abs(g.x - s.x) < HW + SW && g.y > s.y - SH && g.y - H < s.y) {
      // From above it is switched off and the runner bounces; from the side it costs a life.
      if (g.vy > 0 && before <= s.y - SH + 0.3) { s.alive = false; g.score += POINTS.stomp; what.stomped++; g.vy = -BOUNCE; g.cut = false; g.ground = false; }
      else { lose(g, what); return; }
    }
  }

  // What the runner touches.
  for (let r = Math.max(0, Math.floor(g.y - H)); r <= Math.min(ROWS - 1, Math.floor(g.y - EPS)); r++) for (let c = Math.max(0, Math.floor(g.x - HW)); c <= Math.min(g.w - 1, Math.floor(g.x + HW)); c++) {
    const i = r * g.w + c, v = g.cells[i];
    if (v === EMPTY || v === ROOF || v === PLANK) continue;
    if (v === COIN) { g.cells[i] = EMPTY; g.score += POINTS.coin; g.coins++; what.coins++; }
    else if (v === HEART) { g.cells[i] = EMPTY; if (g.lives < MAX_LIVES) g.lives++; what.heart = true; }
    else if (v === FLAG) { if (g.flag !== i) { g.flag = i; g.spawn = { x: c + 0.5, y: r + 1 }; what.flag = true; } }
    else if (v === SPIKE) { if (g.y > r + 0.5 && g.x + HW > c + 0.15 && g.x - HW < c + 0.85) { lose(g, what); return; } }
    else if (v === DOOR) { if (Math.abs(g.x - (c + 0.5)) < 0.5) { clear(g, what); return; } }
  }
  // Between the houses it goes all the way down.
  if (g.y > ROWS + 2) lose(g, what);
}
/** Plays `time` seconds; returns what is left over for the next call. Stops when a life is lost or a level is done. */
export function run(g: Game, time: number, what: Happened): number {
  while (time >= STEP && g.phase === 'play') { step(g, what); time -= STEP; if (what.lost || what.cleared) return 0; }
  return g.phase === 'play' ? time : 0;
}

// What is kept on the device: the level you are in, the score you entered it with, and your lives.
const KEY = 'rooftops';
export interface KeptGame { level: number; score: number; lives: number }
interface Kept { best: number; game?: KeptGame }
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
export const kept = (g: Game): KeptGame => ({ level: g.level, score: g.startScore, lives: g.lives });
export function gameFrom(k: { level?: unknown; score?: unknown; lives?: unknown } | undefined): Game | undefined {
  if (!k || !whole(k.level, 1, LEVELS.length) || !whole(k.lives, 1, MAX_LIVES) || !whole(k.score, 0, 1_000_000)) return undefined;
  const g = newGame();
  g.score = k.score; g.lives = k.lives;
  startLevel(g, k.level);
  return g;
}
export interface RooftopsState { best: number; game?: Game }
export async function loadRooftops(): Promise<RooftopsState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, 1_000_000) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which nothing has happened yet, is not kept. */
export async function saveRooftops(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase !== 'over' && (g.level > 1 || g.lives !== LIVES)) k.game = kept(g);
  await secureSet(KEY, k);
}
