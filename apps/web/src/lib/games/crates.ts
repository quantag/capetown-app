// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Crates: CapeTown's own crate-pushing puzzle for one player. A worker walks through a small store room and
 * pushes crates onto the marked spots. A crate can only be pushed, never pulled, and only one at a time, so a
 * crate in a corner stays there: every step can be taken back. A level is done when every crate stands on a spot.
 *
 * The levels are our own. They are made by tools/crates/levels.mjs, which plays each room backwards from its end,
 * so every level can be solved; the comment above a level says how many pushes it needs at the very least.
 * Everything runs and stays on this device: the running level, the levels done and the best results are kept in
 * the encrypted local store, nothing is sent anywhere.
 *
 * A level is rows of text: '#' wall, ' ' floor, '.' spot, '$' crate, '*' crate on a spot, '@' worker, '+' worker
 * on a spot. A cell is the number y * w + x.
 */
export const LEVELS: string[][] = [
  // 1: 1 crate, 3 pushes at least
  ['######', '### ##', '# @ ##', '# $  #', '#   .#', '######'],
  // 2: 1 crate, 4 pushes at least
  ['######', '#    #', '#    #', '#. $##', '#  @ #', '######'],
  // 3: 2 crates, 6 pushes at least
  ['#######', '#     #', '##$.. #', '#@$   #', '#     #', '#######'],
  // 4: 2 crates, 6 pushes at least
  ['#######', '###   #', '# $   #', '# ..$ #', '# ##@ #', '#######'],
  // 5: 2 crates, 8 pushes at least
  ['#######', '#.  ###', '#. $###', '#  $@##', '#     #', '#######'],
  // 6: 2 crates, 12 pushes at least
  ['#######', '#.  # #', '#     #', '#.    #', '# $ $ #', '# ##@ #', '#######'],
  // 7: 2 crates, 12 pushes at least
  ['#######', '# #  .#', '# #  .#', '#  $  #', '#  $@ #', '###   #', '#######'],
  // 8: 2 crates, 13 pushes at least
  ['#######', '# ##  #', '# ##  #', '# $   #', '#.@$  #', '#.##  #', '#######'],
  // 9: 2 crates, 13 pushes at least
  ['#######', '#. ## #', '#.    #', '#     #', '# $ $ #', '####@ #', '#######'],
  // 10: 2 crates, 14 pushes at least
  ['#######', '#. ####', '#.  ###', '#  $  #', '# @$  #', '# ##  #', '#######'],
  // 11: 3 crates, 16 pushes at least
  ['########', '#      #', '# $    #', '# ##   #', '# $ $###', '##  +..#', '########'],
  // 12: 3 crates, 16 pushes at least
  ['########', '#      #', '# $### #', '# $@$  #', '#    . #', '#    ..#', '########'],
  // 13: 3 crates, 17 pushes at least
  ['########', '# . #  #', '#..##$ #', '#  ##  #', '#  $@$ #', '#      #', '########'],
  // 14: 3 crates, 17 pushes at least
  ['########', '#  .   #', '# .   .#', '#      #', '# $ $$ #', '### #@ #', '########'],
  // 15: 3 crates, 18 pushes at least
  ['########', '#.  ####', '#..$$@##', '#    $ #', '#  #   #', '#   #  #', '########'],
  // 16: 3 crates, 21 pushes at least
  ['########', '## ... #', '##$##  #', '#   #  #', '# $@$  #', '##     #', '########'],
  // 17: 3 crates, 24 pushes at least
  ['########', '#    $.#', '##    .#', '##$ ##.#', '##@$####', '#    # #', '#      #', '########'],
  // 18: 3 crates, 25 pushes at least
  ['########', '#   ####', '# $#####', '# $@$  #', '#      #', '#      #', '### ...#', '########'],
  // 19: 3 crates, 25 pushes at least
  ['########', '##@  ###', '# $$ # #', '#  $   #', '###    #', '####  .#', '#####..#', '########'],
  // 20: 3 crates, 26 pushes at least
  ['########', '#   ...#', '##$    #', '##     #', '##$    #', '#  $@###', '#   ####', '########'],
  // 21: 3 crates, 26 pushes at least
  ['########', '#      #', '#  $@$ #', '#### $ #', '#...#  #', '#      #', '#      #', '########'],
  // 22: 3 crates, 26 pushes at least
  ['########', '#     ##', '# $ $ ##', '#####  #', '#@$    #', '####   #', '#...  ##', '########'],
  // 23: 4 crates, 30 pushes at least
  ['#########', '#.#     #', '#..   $##', '#.  ##@##', '#   # $ #', '#  $$   #', '#       #', '#########'],
  // 24: 4 crates, 31 pushes at least
  ['#########', '#  ### .#', '#  #  ..#', '# $ $  .#', '# $ $@###', '#    ####', '# #######', '#########'],
  // 25: 4 crates, 32 pushes at least
  ['#########', '#  # ## #', '#       #', '##  $ $ #', '### ##$ #', '#####   #', '#+*..   #', '#########'],
  // 26: 4 crates, 32 pushes at least
  ['#########', '# .. @  #', '# .  $$##', '# . $   #', '# ##  $##', '#####   #', '#####   #', '#########'],
  // 27: 4 crates, 34 pushes at least
  ['#########', '#  ## ###', '# $ $ ###', '#@$   ###', '###$   ##', '# #   ..#', '#     ..#', '#########'],
  // 28: 4 crates, 44 pushes at least
  ['#########', '####    #', '##  $ ..#', '##$ ##..#', '#   #####', '##    $@#', '#   ##$ #', '#    #  #', '#########'],
  // 29: 4 crates, 45 pushes at least
  ['#########', '#.    # #', '#.    # #', '#.## $# #', '#.#   # #', '#    $  #', '##$  $  #', '##@ #####', '#########'],
  // 30: 4 crates, 50 pushes at least
  ['#########', '#    ## #', '#    ## #', '#  $$$  #', '##   $@ #', '#  ###  #', '# #..   #', '# #..   #', '#########'],
];

/** Levels past the last one done that may be opened, so that one hard level does not stop the game. */
export const AHEAD = 3;
/** The most steps one level keeps (and takes back). */
export const MAX_STEPS = 5000;
/** The clock of a challenge stops counting here (99:59). */
export const MAX_SECS = 5999;

/** 1 up, 2 right, 3 down, 4 left. */
export type Dir = 1 | 2 | 3 | 4;
const DX = [0, 0, 1, 0, -1], DY = [0, -1, 0, 1, 0];
/** A step as a letter: a small one for a walk, a capital for a push. */
const LETTER = ['', 'u', 'r', 'd', 'l'];
const dirOf = (ch: string): Dir | 0 => ('urdl'.indexOf(ch.toLowerCase()) + 1) as Dir | 0;

export interface Room { w: number; h: number; wall: boolean[]; spot: boolean[]; spots: number; crates: number[]; me: number }
const rooms: Room[] = [];
/** The room of level `lv` (from 0) as it starts. */
export function room(lv: number): Room {
  let r = rooms[lv];
  if (!r) {
    const rows = LEVELS[lv], h = rows.length, w = Math.max(...rows.map((x) => x.length));
    r = { w, h, wall: Array<boolean>(w * h).fill(false), spot: Array<boolean>(w * h).fill(false), spots: 0, crates: [], me: 0 };
    rows.forEach((row, y) => { for (let x = 0; x < w; x++) {
      const ch = row[x] ?? ' ', i = y * w + x;
      if (ch === '#') r.wall[i] = true;
      if (ch === '.' || ch === '*' || ch === '+') { r.spot[i] = true; r.spots++; }
      if (ch === '$' || ch === '*') r.crates.push(i);
      if (ch === '@' || ch === '+') r.me = i;
    } });
    rooms[lv] = r;
  }
  return r;
}

export interface Game {
  lv: number;
  /** Where each crate stands; a crate keeps its place in this list for the whole level. */
  crates: number[];
  me: number;
  /** Where the worker looks. */
  dir: Dir;
  /** Every step so far, as letters (see LETTER). */
  steps: string;
  pushes: number;
}
export const newGame = (lv: number): Game => { const r = room(lv); return { lv, crates: [...r.crates], me: r.me, dir: 3, steps: '', pushes: 0 }; };
export const crateAt = (g: Game, cell: number) => g.crates.indexOf(cell);
/** How many crates stand on a spot. */
export const home = (g: Game) => { const r = room(g.lv); return g.crates.reduce((n, c) => n + (r.spot[c] ? 1 : 0), 0); };
export const solved = (g: Game) => home(g) === g.crates.length;

/** One step. 0: the way is shut (a wall, or a crate that cannot move); 1: walked; 2: pushed a crate. A solved level takes no more steps. */
export function step(g: Game, d: Dir): 0 | 1 | 2 {
  const r = room(g.lv), by = DX[d] + DY[d] * r.w, to = g.me + by;
  g.dir = d;
  if (r.wall[to] || g.steps.length >= MAX_STEPS || solved(g)) return 0;
  const i = crateAt(g, to);
  if (i >= 0) {
    const on = to + by;
    if (r.wall[on] || crateAt(g, on) >= 0) return 0;
    g.crates[i] = on; g.me = to; g.steps += LETTER[d].toUpperCase(); g.pushes++;
    return 2;
  }
  g.me = to; g.steps += LETTER[d];
  return 1;
}
/** Takes the last step back (a pushed crate comes back with the worker). False when there is none. */
export function undo(g: Game): boolean {
  const ch = g.steps[g.steps.length - 1], d = ch ? dirOf(ch) : 0;
  if (!d) return false;
  const r = room(g.lv), by = DX[d] + DY[d] * r.w;
  if (ch < 'a') { const i = crateAt(g, g.me + by); if (i >= 0) g.crates[i] = g.me; g.pushes--; }
  g.me -= by; g.dir = d; g.steps = g.steps.slice(0, -1);
  return true;
}

/** The steps that walk the worker to `cell` without pushing anything, the shortest way; undefined when there is no way. */
export function wayTo(g: Game, cell: number): Dir[] | undefined {
  const r = room(g.lv);
  if (cell < 0 || cell >= r.w * r.h || r.wall[cell] || crateAt(g, cell) >= 0) return undefined;
  const from = new Map<number, [number, Dir]>(), queue = [g.me];
  for (let q = 0; q < queue.length && !from.has(cell); q++) {
    const c = queue[q];
    for (const d of [1, 2, 3, 4] as Dir[]) {
      const t = c + DX[d] + DY[d] * r.w;
      if (t === g.me || from.has(t) || r.wall[t] || crateAt(g, t) >= 0) continue;
      from.set(t, [c, d]); queue.push(t);
    }
  }
  if (cell === g.me) return [];
  if (!from.has(cell)) return undefined;
  const out: Dir[] = [];
  for (let c = cell; c !== g.me;) { const [p, d] = from.get(c)!; out.unshift(d); c = p; }
  return out;
}
/** The direction from the worker to a cell right next to it, or 0. */
export function nextTo(g: Game, cell: number): Dir | 0 {
  const r = room(g.lv);
  for (const d of [1, 2, 3, 4] as Dir[]) if (g.me + DX[d] + DY[d] * r.w === cell) return d;
  return 0;
}

/**
 * A crate that can never move again and is not on a spot: it stands in a corner of two walls. Such a level
 * cannot be finished any more without taking steps back. (Only this plainest case is told; a level can be lost
 * in other ways too.) Returns the crate's place in the list, or -1.
 */
export function cornered(g: Game): number {
  const r = room(g.lv);
  return g.crates.findIndex((c) => !r.spot[c] && (r.wall[c - 1] || r.wall[c + 1]) && (r.wall[c - r.w] || r.wall[c + r.w]));
}

// ---- kept on this device ----
const KEY = 'crates';
interface Kept { level: number; best: Record<string, number>; game?: { lv: number; steps: string } }
export interface CratesState {
  /** The level that is open. */
  level: number;
  /** For every level: the fewest steps it was done in, 0 when it was not done yet. */
  best: number[];
  /** The level as it was left, when it was left in the middle. */
  game?: Game;
}
/** How many levels are done. */
export const doneCount = (st: { best: number[] }) => st.best.reduce((n, b) => n + (b ? 1 : 0), 0);
/** The highest level that may be opened: AHEAD past the first one that is not done. */
export function reachable(st: { best: number[] }): number {
  const first = st.best.findIndex((b) => !b);
  return first < 0 ? LEVELS.length - 1 : Math.min(LEVELS.length - 1, first + AHEAD - 1);
}
const isLevel = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < LEVELS.length;
/**
 * Stored data is read like anything from outside: the steps are played again on the level, by the rules, and a
 * row of steps that the rules do not allow is dropped.
 */
export function gameFrom(k: { lv?: unknown; steps?: unknown } | undefined): Game | undefined {
  if (!k || !isLevel(k.lv) || typeof k.steps !== 'string' || k.steps.length > MAX_STEPS || !/^[urdlURDL]*$/.test(k.steps)) return undefined;
  const g = newGame(k.lv);
  for (const ch of k.steps) {
    const how = step(g, dirOf(ch) as Dir);
    if (how !== (ch < 'a' ? 2 : 1)) return undefined;
  }
  return g;
}
export const keptFrom = (g: Game) => ({ lv: g.lv, steps: g.steps });
export async function loadCrates(): Promise<CratesState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  const best = LEVELS.map((_, i) => { const b = (k?.best as Record<string, unknown> | undefined)?.[i]; return typeof b === 'number' && Number.isInteger(b) && b > 0 && b <= MAX_STEPS ? b : 0; });
  const st: CratesState = { level: 0, best };
  const top = reachable(st);
  st.level = isLevel(k?.level) ? Math.min(k.level, top) : Math.min(top, Math.max(0, best.findIndex((b) => !b)));
  const g = gameFrom(k?.game);
  if (g && g.lv === st.level && g.steps && !solved(g)) st.game = g;
  return st;
}
export async function saveCrates(st: CratesState): Promise<void> {
  const best: Record<string, number> = {};
  st.best.forEach((b, i) => { if (b) best[i] = b; });
  const k: Kept = { level: st.level, best, game: st.game && st.game.steps && !solved(st.game) ? keptFrom(st.game) : undefined };
  await secureSet(KEY, k);
}

// ---- as a challenge ----
/** The three kinds of challenge: each takes its level from one part of the set. */
export const BANDS = [{ id: 'easy', name: 'Easy', from: 3, to: 11 }, { id: 'medium', name: 'Medium', from: 12, to: 20 }, { id: 'hard', name: 'Hard', from: 21, to: 29 }] as const;
/** The level of a challenge: the same for everyone who has the same first random number. */
export function duelLevel(opt: string, rnd: () => number): number {
  const b = BANDS.find((x) => x.id === opt) ?? BANDS[0], to = Math.min(b.to, LEVELS.length - 1), from = Math.min(b.from, to);
  return from + Math.min(to - from, Math.floor(rnd() * (to - from + 1)));
}
