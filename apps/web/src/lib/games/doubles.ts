// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Doubles: CapeTown's own game for one player. Number tiles lie on a square board. A move slides all of them to
 * one side; two equal tiles that meet join into one of twice the number, and a new small tile appears. The game
 * ends when nothing can move. Everything here runs and stays on this device: the running game and the best score
 * are kept in the encrypted local store, nothing is sent anywhere.
 */
export type Dir = 'left' | 'right' | 'up' | 'down';
export const DIRS: Dir[] = ['left', 'right', 'up', 'down'];
export const SIZES = [4, 5] as const;
export type Size = typeof SIZES[number];
/** The tile a game aims for. Reaching it is announced once; the game goes on after it. */
export const GOAL = 2048;

/** One tile: its number `v` at cell `p` (row * size + column). `gone` tiles have just joined another one and only finish their slide. */
export interface Piece { id: number; v: number; p: number; gone?: boolean; born?: 'new' | 'join' }
export interface Board { n: Size; tiles: Piece[]; score: number; next: number; goal?: boolean }

/** One row or column, front first (zeros are empty cells): slide to the front, each tile joins at most once. */
export function slideLine(line: number[]): { line: number[]; gained: number } {
  const out: number[] = [];
  let gained = 0, open = true;
  for (const v of line) {
    if (!v) continue;
    if (open && out.length && out[out.length - 1] === v) { out[out.length - 1] = v * 2; gained += v * 2; open = false; }
    else { out.push(v); open = true; }
  }
  // `open` only guards the tile made last: a tile that was just made must not join again in the same move.
  while (out.length < line.length) out.push(0);
  return { line: out, gained };
}

/** The cells of the lines of an n×n board in the order a move to `dir` meets them, front first. */
export function lines(n: number, dir: Dir): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < n; a++) {
    const l: number[] = [];
    for (let b = 0; b < n; b++) {
      const k = dir === 'left' || dir === 'up' ? b : n - 1 - b;
      l.push(dir === 'left' || dir === 'right' ? a * n + k : k * n + a);
    }
    out.push(l);
  }
  return out;
}

export const cells = (b: Board): number[] => { const c = Array<number>(b.n * b.n).fill(0); for (const t of b.tiles) if (!t.gone) c[t.p] = t.v; return c; };

/** Slide the board to one side. `moved` is false when nothing changed (then it is not a move). No new tile yet. */
export function slide(b: Board, dir: Dir): { board: Board; moved: boolean; gained: number } {
  const at = new Map<number, Piece>();
  for (const t of b.tiles) if (!t.gone) at.set(t.p, t);
  const tiles: Piece[] = [];
  let moved = false, gained = 0, next = b.next;
  for (const l of lines(b.n, dir)) {
    let slot = 0, last: Piece | undefined;
    for (const p of l) {
      const t = at.get(p);
      if (!t) continue;
      if (last && last.v === t.v && !last.gone && last.born !== 'join') {
        // The two tiles end in the same cell; one new tile of twice the number takes their place.
        const to = last.p;
        last.gone = true;
        tiles.push({ id: t.id, v: t.v, p: to, gone: true }, last = { id: next++, v: t.v * 2, p: to, born: 'join' });
        gained += t.v * 2; moved = true;
      } else {
        const to = l[slot++];
        if (to !== p) moved = true;
        tiles.push(last = { id: t.id, v: t.v, p: to });
      }
    }
  }
  return { board: { n: b.n, tiles, score: b.score + gained, next, goal: b.goal }, moved, gained };
}

/** Put one new tile on a free cell: a 2 nine times out of ten, else a 4. `rnd` gives numbers from 0 up to (not including) 1. */
export function addTile(b: Board, rnd: () => number = random): Board {
  const c = cells(b), free = c.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!free.length) return b;
  const p = free[Math.min(free.length - 1, Math.floor(rnd() * free.length))];
  return { ...b, tiles: [...b.tiles, { id: b.next, v: rnd() < 0.9 ? 2 : 4, p, born: 'new' }], next: b.next + 1 };
}

export function canMove(b: Board): boolean {
  const c = cells(b), n = b.n;
  for (let i = 0; i < c.length; i++) {
    if (!c[i]) return true;
    if (i % n < n - 1 && c[i] === c[i + 1]) return true;
    if (i + n < c.length && c[i] === c[i + n]) return true;
  }
  return false;
}
export const highest = (b: Board) => Math.max(0, ...cells(b));

export function newBoard(n: Size, rnd: () => number = random): Board {
  return addTile(addTile({ n, tiles: [], score: 0, next: 1 }, rnd), rnd);
}

/** A whole move: slide, then a new tile. Returns undefined when nothing can slide that way. */
export function play(b: Board, dir: Dir, rnd: () => number = random): Board | undefined {
  const r = slide(b, dir);
  if (!r.moved) return undefined;
  const out = addTile(r.board, rnd);
  if (!out.goal && highest(out) >= GOAL) out.goal = true;
  return out;
}

function random(): number { return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32; }

// ---- kept on this device ----
/** What is stored: per board size the running game (as plain numbers) and the best score. */
interface Kept { size: Size; games: Partial<Record<Size, { c: number[]; score: number; goal?: boolean }>>; best: Partial<Record<Size, number>> }
const KEY = 'doubles';
const isSize = (n: unknown): n is Size => SIZES.includes(n as Size);
const score = (x: unknown) => (typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : 0);
/** Stored data is read like anything from outside: a board that is not a real one is dropped. */
export function boardFrom(n: Size, g: { c?: unknown; score?: unknown; goal?: unknown } | undefined): Board | undefined {
  const c = g?.c;
  if (!Array.isArray(c) || c.length !== n * n) return undefined;
  if (!c.every((v) => v === 0 || (Number.isInteger(v) && v >= 2 && v <= 2 ** 30 && (v & (v - 1)) === 0))) return undefined;
  if (!c.some((v) => v)) return undefined;
  let next = 1;
  const tiles: Piece[] = [];
  c.forEach((v: number, p) => { if (v) tiles.push({ id: next++, v, p }); });
  return { n, tiles, score: score(g!.score), next, goal: g!.goal === true };
}
export interface DoublesState { size: Size; boards: Partial<Record<Size, Board>>; best: Record<Size, number> }
export async function loadDoubles(): Promise<DoublesState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  const st: DoublesState = { size: isSize(k?.size) ? k.size : 4, boards: {}, best: { 4: 0, 5: 0 } };
  for (const n of SIZES) {
    st.best[n] = score(k?.best?.[n]);
    const b = boardFrom(n, k?.games?.[n]);
    if (b) st.boards[n] = b;
  }
  return st;
}
export async function saveDoubles(st: DoublesState): Promise<void> {
  const k: Kept = { size: st.size, games: {}, best: st.best };
  for (const n of SIZES) { const b = st.boards[n]; if (b) k.games[n] = { c: cells(b), score: b.score, goal: b.goal }; }
  await secureSet(KEY, k);
}
