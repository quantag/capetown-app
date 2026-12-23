// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Mines: CapeTown's own mine-clearing game for one player. Some cells of a field hide a mine. Opening a cell
 * shows how many of its up to eight neighbours hide one; opening a mine ends the game. The field is cleared when
 * every cell without a mine is open. Everything here runs and stays on this device: the running game and the best
 * times are kept in the encrypted local store, nothing is sent anywhere.
 */
export const LEVELS = [
  { id: 'small', name: 'Small', w: 9, h: 9, mines: 10 },
  { id: 'medium', name: 'Medium', w: 12, h: 12, mines: 24 },
  { id: 'large', name: 'Large', w: 16, h: 16, mines: 40 },
] as const;
export type LevelId = typeof LEVELS[number]['id'];
export const level = (id: LevelId) => LEVELS.find((l) => l.id === id)!;
/** The clock stops counting here (99:59). */
export const MAX_SECS = 5999;

/** What a cell shows: still closed, open, or closed with a flag on it. */
export const CLOSED = 0, OPEN = 1, FLAG = 2;
export interface Field {
  lv: LevelId; w: number; h: number; count: number;
  /** Where the mines are. Undefined until the first cell is opened: the mines are laid around that cell. */
  mines?: boolean[];
  st: number[];
  over?: 'won' | 'lost';
  /** The mine that was opened, when the game is lost. */
  hit?: number;
  secs: number;
}

export function newField(lv: LevelId): Field {
  const l = level(lv);
  return { lv, w: l.w, h: l.h, count: l.mines, st: Array<number>(l.w * l.h).fill(CLOSED), secs: 0 };
}

/** The up to eight cells around cell `i`. */
export function neighbours(f: { w: number; h: number }, i: number): number[] {
  const x = i % f.w, y = Math.floor(i / f.w), out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if ((dx || dy) && nx >= 0 && ny >= 0 && nx < f.w && ny < f.h) out.push(ny * f.w + nx);
  }
  return out;
}

/** How many mines lie around cell `i` (0 while no mines are laid). */
export const around = (f: Field, i: number): number => (f.mines ? neighbours(f, i).reduce((n, j) => n + (f.mines![j] ? 1 : 0), 0) : 0);
export const flags = (f: Field): number => f.st.reduce((n, s) => n + (s === FLAG ? 1 : 0), 0);
/** Mines not yet marked with a flag (can go below zero with too many flags). */
export const minesLeft = (f: Field): number => f.count - flags(f);

/** Lay the mines at random, but never on the first opened cell or next to it, so the first step always opens an area. */
export function lay(f: Field, first: number, rnd: () => number = random): boolean[] {
  const keep = new Set([first, ...neighbours(f, first)]);
  const free: number[] = [];
  for (let i = 0; i < f.w * f.h; i++) if (!keep.has(i)) free.push(i);
  const mines = Array<boolean>(f.w * f.h).fill(false);
  for (let k = 0; k < f.count && free.length; k++) {
    const j = Math.min(free.length - 1, Math.floor(rnd() * free.length));
    mines[free[j]] = true;
    free[j] = free[free.length - 1]; free.pop();
  }
  return mines;
}

/** Open the cells in `start`; an open cell with no mine around opens its neighbours too. Sets the end of the game. */
function openAll(f: Field, start: number[]): Field {
  const mines = f.mines!, st = f.st.slice();
  const out: Field = { ...f, st };
  const todo = start.filter((i) => st[i] === CLOSED);
  const bad = todo.find((i) => mines[i]);
  if (bad !== undefined) { st[bad] = OPEN; out.over = 'lost'; out.hit = bad; return out; }
  while (todo.length) {
    const i = todo.pop()!;
    if (st[i] !== CLOSED) continue;
    st[i] = OPEN;
    const nb = neighbours(f, i);
    if (!nb.some((j) => mines[j])) for (const j of nb) if (st[j] === CLOSED) todo.push(j);
  }
  if (st.every((s, i) => s === OPEN || mines[i])) {
    out.over = 'won';
    for (let i = 0; i < st.length; i++) if (mines[i]) st[i] = FLAG;
  }
  return out;
}

/** Open a closed cell. The very first one lays the mines. A cell with a flag is not opened. */
export function open(f: Field, i: number, rnd: () => number = random): Field {
  if (f.over || f.st[i] !== CLOSED) return f;
  return openAll(f.mines ? f : { ...f, mines: lay(f, i, rnd) }, [i]);
}

/** Put a flag on a closed cell, or take it off. */
export function toggleFlag(f: Field, i: number): Field {
  if (f.over || f.st[i] === OPEN) return f;
  const st = f.st.slice(); st[i] = st[i] === FLAG ? CLOSED : FLAG;
  return { ...f, st };
}

/** On an open number with exactly that many flags around it: open the other cells around it. */
export function openAround(f: Field, i: number): Field {
  if (f.over || !f.mines || f.st[i] !== OPEN) return f;
  const nb = neighbours(f, i), n = around(f, i);
  if (!n || nb.filter((j) => f.st[j] === FLAG).length !== n) return f;
  return openAll(f, nb);
}

function random(): number { return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32; }

// ---- kept on this device ----
/** What is stored per level: the cells with a mine, the state of every cell as one digit each, and the seconds played. */
interface KeptGame { m?: number[]; s: string; secs: number }
interface Kept { level: LevelId; games: Partial<Record<LevelId, KeptGame>>; best: Partial<Record<LevelId, number>> }
const KEY = 'mines';
const isLevel = (x: unknown): x is LevelId => LEVELS.some((l) => l.id === x);
const secs = (x: unknown) => (typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? Math.min(x, MAX_SECS) : 0);
/** Stored data is read like anything from outside: a field that is not a real one is dropped. How the game ended is worked out again, not believed. */
export function fieldFrom(lv: LevelId, g: { m?: unknown; s?: unknown; secs?: unknown } | undefined): Field | undefined {
  const f = newField(lv), size = f.w * f.h;
  if (!g || typeof g.s !== 'string' || g.s.length !== size || !/^[012]+$/.test(g.s)) return undefined;
  f.st = [...g.s].map(Number);
  f.secs = secs(g.secs);
  if (g.m === undefined) return f.st.includes(OPEN) ? undefined : f;
  const m = g.m;
  if (!Array.isArray(m) || m.length !== f.count || !m.every((i) => Number.isInteger(i) && i >= 0 && i < size) || new Set(m).size !== m.length) return undefined;
  const mines = Array<boolean>(size).fill(false);
  for (const i of m as number[]) mines[i] = true;
  f.mines = mines;
  const hit = f.st.findIndex((s, i) => s === OPEN && mines[i]);
  if (hit >= 0) { f.over = 'lost'; f.hit = hit; }
  else if (f.st.every((s, i) => s === OPEN || mines[i])) { f.over = 'won'; f.st = f.st.map((s, i) => (mines[i] ? FLAG : s)); }
  // An open cell with no mine around always has all its neighbours open; a field that breaks this was not made by the game.
  else if (f.st.some((s, i) => s === OPEN && !around(f, i) && neighbours(f, i).some((j) => f.st[j] === CLOSED))) return undefined;
  return f;
}
export interface MinesState { level: LevelId; fields: Partial<Record<LevelId, Field>>; best: Record<LevelId, number> }
export async function loadMines(): Promise<MinesState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  const st: MinesState = { level: isLevel(k?.level) ? k.level : 'small', fields: {}, best: { small: 0, medium: 0, large: 0 } };
  for (const l of LEVELS) {
    st.best[l.id] = secs(k?.best?.[l.id]);
    const f = fieldFrom(l.id, k?.games?.[l.id]);
    if (f) st.fields[l.id] = f;
  }
  return st;
}
export async function saveMines(st: MinesState): Promise<void> {
  const k: Kept = { level: st.level, games: {}, best: st.best };
  for (const l of LEVELS) {
    const f = st.fields[l.id];
    if (f) k.games[l.id] = { m: f.mines ? f.mines.flatMap((x, i) => (x ? [i] : [])) : undefined, s: f.st.join(''), secs: f.secs };
  }
  await secureSet(KEY, k);
}
