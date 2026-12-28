// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Penguins, a puzzle for one player: a line of penguins hops out of a hole in the ice and waddles on, each one
 * straight ahead, turning only at a wall. The player gives single penguins a job (dig a slope down, bore through the snow,
 * pile up steps, lay a bridge, stand and turn the others back, spread the wings for a long fall) so that enough of
 * them reach the nest.
 *
 * The world is a grid of cells and time goes in steps: in one step every penguin does one thing. Nothing is random,
 * so the same jobs at the same steps always give the same end. The rules, the penguins and all the levels are our own.
 */
export const W = 16, H = 11;
/** A penguin that falls more cells than this without open wings is lost. */
export const SAFE = 3;
/** Steps of snow a penguin piles up, and blocks of a bridge it lays, from one job. */
export const STAIRS = 4, BRIDGE = 4;
/** A new penguin hops out every so many steps. */
export const GAP = 4;
/** A level is called off after this many steps (penguins that walk to and fro for ever). */
export const MAX_STEPS = 1500;

export type Job = 'dig' | 'bore' | 'stairs' | 'bridge' | 'stop' | 'glide';
export const JOBS: Job[] = ['dig', 'bore', 'stairs', 'bridge', 'stop', 'glide'];
export const JOB_NAME: Record<Job, string> = { dig: 'Dig', bore: 'Bore', stairs: 'Steps', bridge: 'Bridge', stop: 'Stop', glide: 'Wings' };
export const JOB_SAYS: Record<Job, string> = {
  dig: 'Digs a slope down through snow',
  bore: 'Bores ahead through snow',
  stairs: `Piles up ${STAIRS} steps of snow`,
  bridge: `Lays ${BRIDGE} blocks over a gap`,
  stop: 'Stands still and turns the others back',
  glide: 'Spreads the wings: no fall is too deep',
};

/** What a cell holds: nothing, rock (for ever), snow (can be dug, bored and piled up). */
export const AIR = 0, ROCK = 1, SNOW = 2;

export interface Level {
  name: string;
  /** Eleven rows of sixteen: ' ' air, '#' rock, 'o' snow, 'H' the hole the penguins come from, 'N' the nest. */
  map: string[];
  /** How many penguins come, and how many must reach the nest. */
  total: number; need: number;
  /** The way they face when they hop out. */
  dir: 1 | -1;
  jobs: Partial<Record<Job, number>>;
  hint: string;
}

export type Doing = 'walk' | 'dig' | 'bore' | 'stairs' | 'bridge' | 'stop';
export interface Penguin {
  x: number; y: number; dir: 1 | -1;
  doing: Doing;
  /** Open wings: stays for good. */
  glide: boolean;
  /** Cells fallen so far in this fall. */
  fall: number;
  /** Blocks left to lay (steps, bridge), and the beat of slow jobs. */
  left: number; beat: number;
  /** 0 on the way, 1 in the nest, 2 lost. */
  end: 0 | 1 | 2;
  /** Where it was one step ago, for the picture. */
  px: number; py: number;
}
export interface Game {
  lv: number;
  cells: Uint8Array;
  hole: number; nest: number;
  t: number;
  out: number; saved: number; lost: number;
  pens: Penguin[];
  left: Record<Job, number>;
  /** Every job given: step, penguin, job. A level can be played again from this. */
  log: [number, number, Job][];
  over: boolean;
}
export interface Happened { hop?: boolean; home?: number; lost?: number; dug?: boolean; laid?: boolean; turned?: boolean; over?: boolean }

export const LEVELS: Level[] = [
  {
    name: 'The way home', total: 6, need: 5, dir: 1, jobs: { dig: 2 },
    hint: 'Past the snow the drop is too deep. Press a penguin: it digs a slope down through the snow.',
    map: [
      '                ',
      '                ',
      '                ',
      ' H              ',
      '#########ooo    ',
      '#########ooo    ',
      '#########ooo    ',
      '#########     N ',
      '################',
      '################',
      '################',
    ],
  },
  {
    name: 'Through the drift', total: 8, need: 7, dir: 1, jobs: { bore: 2 },
    hint: 'A drift blocks the way. A penguin with Bore goes right through it.',
    map: [
      '                ',
      '                ',
      '                ',
      '      ooo       ',
      '      ooo       ',
      '      ooo       ',
      '      ooo       ',
      '      ooo       ',
      ' H    ooo     N ',
      '################',
      '################',
    ],
  },
  {
    name: 'Mind the gap', total: 8, need: 7, dir: 1, jobs: { bridge: 2 },
    hint: 'Give Bridge before the edge: the penguin walks on and lays blocks over the gap.',
    map: [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      ' H            N ',
      '#######   ######',
      '#######   ######',
      '#######   ######',
      '                ',
    ],
  },
  {
    name: 'Up we go', total: 8, need: 7, dir: 1, jobs: { stairs: 3 },
    hint: 'The nest is up on the rock. Steps lead four cells up; start them early enough.',
    map: [
      '                ',
      '                ',
      '                ',
      '                ',
      '             N  ',
      '          ######',
      '          ######',
      '          ######',
      ' H        ######',
      '################',
      '################',
    ],
  },
  {
    name: 'Hold the line', total: 8, need: 5, dir: 1, jobs: { stop: 1, dig: 2 },
    hint: 'The cliff on the right is too deep. Let one penguin Stop the others; the snow is on the left.',
    map: [
      '                ',
      '                ',
      '      H         ',
      'ooooo#######    ',
      'ooooo#######    ',
      'ooooo           ',
      '                ',
      '             N  ',
      '################',
      '################',
      '################',
    ],
  },
  {
    name: 'A long way down', total: 8, need: 7, dir: 1, jobs: { glide: 8 },
    hint: 'No way around this cliff. With open Wings a penguin floats down unhurt.',
    map: [
      '                ',
      ' H              ',
      '#####           ',
      '#####           ',
      '#####           ',
      '#####           ',
      '#####           ',
      '#####           ',
      '#####         N ',
      '################',
      '################',
    ],
  },
  {
    name: 'Snow cellar', total: 10, need: 8, dir: 1, jobs: { dig: 2, bore: 2, stop: 1 },
    hint: 'A slope leads down into the cellar. Where snow stands in the way, Bore goes through.',
    map: [
      '                ',
      '  H             ',
      '#oooooooooooooo#',
      '#oooooooooooooo#',
      '#oooooooooooooo#',
      '#     ooooooooo#',
      '#     ooooooooo#',
      '#     ooooo    #',
      '#     ooooo  N #',
      '################',
      '################',
    ],
  },
  {
    name: 'Two floors', total: 10, need: 8, dir: -1, jobs: { stairs: 2, bridge: 2, stop: 1 },
    hint: 'Left first, where a wall turns them. Bridge the hole, then Steps up to the nest.',
    map: [
      '                ',
      '                ',
      '                ',
      '              N ',
      '            ####',
      '            ####',
      '    H           ',
      '######   #######',
      '######   #######',
      '######   #######',
      '                ',
    ],
  },
  {
    name: 'The chimney', total: 10, need: 8, dir: 1, jobs: { dig: 2, glide: 3, stop: 2, bore: 1 },
    hint: 'Dig through the roof over the heap of snow, where the drop is short. Then Bore to the left.',
    map: [
      '                ',
      '   H            ',
      '#oooooooooooo###',
      '#oooooooooooo###',
      '#     #      ###',
      '#     #      ###',
      '#     oooo   ###',
      '#     oooo   ###',
      '# N   oooo   ###',
      '################',
      '################',
    ],
  },
  {
    name: 'Islands', total: 10, need: 8, dir: 1, jobs: { bridge: 4, stairs: 2, stop: 1 },
    hint: 'Three islands. Bridges end after four blocks; the last island lies higher.',
    map: [
      '                ',
      '                ',
      '                ',
      '                ',
      '              N ',
      '            ####',
      ' H          ####',
      '####   ##   ####',
      '####   ##   ####',
      '####   ##   ####',
      '                ',
    ],
  },
  {
    name: 'Over and under', total: 12, need: 9, dir: 1, jobs: { stairs: 2, bore: 2, dig: 2, stop: 2, bridge: 1 },
    hint: 'Over the rock by steps, then down through the snow to the nest below.',
    map: [
      '                ',
      '                ',
      '                ',
      '                ',
      '      ##        ',
      ' H    ##        ',
      '########oooooo##',
      '########oooooo##',
      '##            ##',
      '## N          ##',
      '################',
    ],
  },
  {
    name: 'The last climb', total: 12, need: 9, dir: 1, jobs: { stairs: 4, bridge: 2, bore: 2, dig: 1, stop: 2, glide: 2 },
    hint: 'Everything you know: through the drift, over the gap, and up to the top.',
    map: [
      '                ',
      '             N  ',
      '           #####',
      '           #####',
      '                ',
      '    oo          ',
      ' H  oo          ',
      '#######   ######',
      '#######   ######',
      '#######   ######',
      '                ',
    ],
  },
];

/** The most penguins that can be brought home in all levels together. */
export const ALL = LEVELS.reduce((n, l) => n + l.total, 0);

export function newGame(lv: number): Game {
  const L = LEVELS[lv], cells = new Uint8Array(W * H);
  let hole = 0, nest = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = L.map[y]?.[x] ?? ' ', i = y * W + x;
    cells[i] = ch === '#' ? ROCK : ch === 'o' ? SNOW : AIR;
    if (ch === 'H') hole = i; else if (ch === 'N') nest = i;
  }
  const left = { dig: 0, bore: 0, stairs: 0, bridge: 0, stop: 0, glide: 0 };
  for (const j of JOBS) left[j] = L.jobs[j] ?? 0;
  return { lv, cells, hole, nest, t: 0, out: 0, saved: 0, lost: 0, pens: [], left, log: [], over: false };
}

/** What stands at a cell. Beyond the sides and above the top is rock; below the bottom is nothing, and whoever falls there is lost. */
export function at(g: Game, x: number, y: number): number {
  if (x < 0 || x >= W || y < 0) return ROCK;
  if (y >= H) return AIR;
  return g.cells[y * W + x];
}
const solid = (g: Game, x: number, y: number) => at(g, x, y) !== AIR;
const stopperAt = (g: Game, x: number, y: number, but?: Penguin) => g.pens.some((p) => p !== but && !p.end && p.doing === 'stop' && p.x === x && p.y === y);

/** Whether this penguin can take this job now. */
export function canTake(g: Game, i: number, job: Job): boolean {
  const p = g.pens[i];
  if (!p || p.end || g.over || g.left[job] <= 0) return false;
  if (job === 'glide') return !p.glide;
  if (p.fall > 0 || !solid(g, p.x, p.y + 1)) return false;
  if (job === 'stop') return p.doing !== 'stop' && !(p.y * W + p.x === g.hole);
  if (p.doing === job) return false;
  return true;
}
/** Gives the job; false when it cannot be taken. */
export function give(g: Game, i: number, job: Job): boolean {
  if (!canTake(g, i, job)) return false;
  const p = g.pens[i];
  g.left[job]--; g.log.push([g.t, i, job]);
  if (job === 'glide') { p.glide = true; return true; }
  p.doing = job; p.beat = 0;
  p.left = job === 'stairs' ? STAIRS : job === 'bridge' ? BRIDGE : 0;
  return true;
}

/** One step of the whole world. */
export function step(g: Game, h: Happened = {}): void {
  if (g.over) return;
  const L = LEVELS[g.lv];
  g.t++;
  for (const p of g.pens) { p.px = p.x; p.py = p.y; }
  if (g.out < L.total && g.t % GAP === 1) {
    const x = g.hole % W, y = Math.floor(g.hole / W);
    g.pens.push({ x, y, dir: L.dir, doing: 'walk', glide: false, fall: 0, left: 0, beat: 0, end: 0, px: x, py: y });
    g.out++; h.hop = true;
  }
  for (const p of g.pens) {
    if (p.end) continue;
    one(g, p, h);
    if (!p.end && p.y * W + p.x === g.nest && p.fall === 0) { p.end = 1; g.saved++; h.home = (h.home ?? 0) + 1; }
  }
  if (g.t >= MAX_STEPS || (g.out >= L.total && g.pens.every((p) => p.end || p.doing === 'stop'))) { g.over = true; h.over = true; }
}

function lose(g: Game, p: Penguin, h: Happened) { p.end = 2; g.lost++; h.lost = (h.lost ?? 0) + 1; }

function one(g: Game, p: Penguin, h: Happened): void {
  // Snowed in by somebody's block: up and out, if there is room.
  if (solid(g, p.x, p.y) && !solid(g, p.x, p.y - 1)) { p.y--; return; }
  // Nothing underfoot: one cell down.
  if (!solid(g, p.x, p.y + 1)) {
    p.y++; p.fall++; p.doing = 'walk';
    if (p.y >= H) lose(g, p, h);
    return;
  }
  // Landed: this step goes to getting up, or to the end of a penguin that fell too far.
  if (p.fall > 0) {
    const far = p.fall > SAFE && !p.glide; p.fall = 0;
    if (far) lose(g, p, h);
    return;
  }
  const ax = p.x + p.dir;
  switch (p.doing) {
    case 'stop': return;
    case 'dig': {
      // A slope: the cell ahead and the one under it go, and the penguin stands one lower. The others can walk it both ways.
      if (at(g, ax, p.y + 1) === SNOW && at(g, ax, p.y) !== ROCK && !stopperAt(g, ax, p.y)) {
        if (++p.beat % 2) return;
        g.cells[p.y * W + ax] = AIR; g.cells[(p.y + 1) * W + ax] = AIR; p.x = ax; p.y++; h.dug = true;
        return;
      }
      // On rock it walks on until there is snow to dig; once it has dug, the end of the snow ends the job.
      if (p.beat === 0 && !solid(g, ax, p.y) && solid(g, ax, p.y + 1) && !stopperAt(g, ax, p.y)) { p.x = ax; return; }
      p.doing = 'walk'; break;
    }
    case 'bore': {
      const a = at(g, ax, p.y);
      if (a === SNOW) { if (++p.beat % 2) return; g.cells[p.y * W + ax] = AIR; p.x = ax; h.dug = true; return; }
      // In the open it walks up to the snow first; once it has bored, the first open air ends the job.
      if (a === AIR && p.beat === 0 && !stopperAt(g, ax, p.y)) { p.x = ax; return; }
      p.doing = 'walk'; break;
    }
    case 'stairs': {
      const free = p.left > 0 && p.y > 0 && !solid(g, ax, p.y) && !solid(g, ax, p.y - 1) && !solid(g, p.x, p.y - 1) && ax >= 0 && ax < W && !stopperAt(g, ax, p.y);
      if (!free) { p.doing = 'walk'; break; }
      if (++p.beat % 2) return;
      g.cells[p.y * W + ax] = SNOW; p.x = ax; p.y--; p.left--; h.laid = true;
      if (!p.left) p.doing = 'walk';
      return;
    }
    case 'bridge': {
      if (p.left <= 0 || solid(g, ax, p.y) || stopperAt(g, ax, p.y)) { p.doing = 'walk'; break; }
      if (solid(g, ax, p.y + 1)) { p.x = ax; return; }
      if (p.y + 1 >= H) { p.doing = 'walk'; break; }
      g.cells[(p.y + 1) * W + ax] = SNOW; p.x = ax; p.left--; h.laid = true;
      if (!p.left) p.doing = 'walk';
      return;
    }
  }
  // Walking: ahead if it is free, up a step one cell high, else about turn.
  const wall = solid(g, ax, p.y);
  if (!wall && !stopperAt(g, ax, p.y, p)) { p.x = ax; return; }
  if (wall && !solid(g, ax, p.y - 1) && !solid(g, p.x, p.y - 1) && p.y > 0 && !stopperAt(g, ax, p.y - 1, p)) { p.x = ax; p.y--; return; }
  p.dir = (p.dir === 1 ? -1 : 1); h.turned = true;
}

/** Plays a list of jobs on a fresh level to its end (for stored games and for checking the levels). */
export function replay(lv: number, log: [number, number, Job][], until = MAX_STEPS): Game | undefined {
  const g = newGame(lv);
  let k = 0;
  while (!g.over && g.t < until) {
    while (k < log.length && log[k][0] === g.t) { if (!give(g, log[k][1], log[k][2])) return undefined; k++; }
    step(g);
  }
  return k === log.length || g.t >= until ? g : undefined;
}

export const won = (g: Game) => g.saved >= LEVELS[g.lv].need;
/** One to three stars for a level that was won: three when everybody came home. */
export const starsOf = (lv: number, saved: number) => (saved < LEVELS[lv].need ? 0 : saved >= LEVELS[lv].total ? 3 : saved > LEVELS[lv].need ? 2 : 1);

// ---- kept on this device (and, through lib/tools/kept.ts, the same on the person's other devices) ----
const KEY = 'penguins';
export interface Kept {
  /** The level that is open. */
  level: number;
  /** For every level the most penguins brought home in a game that was won; 0 when it was not won yet. */
  best: number[];
}
/** The highest level that may be opened: the one after the first that is not won. */
export function reachable(k: { best: number[] }): number {
  const first = k.best.findIndex((b) => !b);
  return first < 0 ? LEVELS.length - 1 : Math.min(LEVELS.length - 1, first + 1);
}
export const homeAll = (k: { best: number[] }) => k.best.reduce((n, b) => n + b, 0);
export async function loadPenguins(): Promise<Kept> {
  const k = await secureGet<{ level?: unknown; best?: unknown }>(KEY).catch(() => undefined);
  const raw = k?.best && typeof k.best === 'object' ? k.best as Record<string, unknown> : {};
  const best = LEVELS.map((l, i) => { const b = raw[i]; return typeof b === 'number' && Number.isInteger(b) && b >= l.need && b <= l.total ? b : 0; });
  const top = reachable({ best });
  const level = typeof k?.level === 'number' && Number.isInteger(k.level) && k.level >= 0 ? Math.min(k.level, top) : Math.min(top, Math.max(0, best.findIndex((b) => !b)));
  return { level, best };
}
export async function savePenguins(k: Kept): Promise<void> {
  const best: Record<string, number> = {};
  k.best.forEach((b, i) => { if (b) best[i] = b; });
  await secureSet(KEY, { level: k.level, best });
}
