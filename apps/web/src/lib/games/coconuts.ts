// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Coconuts: GateCape's own catching game for one player. Four palms stand on a beach, two on each side, and each
 * lets coconuts roll down a bamboo chute. A monkey in the middle holds its basket under one of the four chutes. A
 * coconut that rolls off with no basket under it cracks and costs a heart; while the crab is out it carries the
 * coconut away instead, and that costs half a heart. The more coconuts are caught, the faster they come; every
 * hundred the beach gets a new time of day and the pace eases a little. At 200, 500 and every 500 after that all
 * hearts are given back. With three palms one of the four rests, and which one changes now and then.
 * Everything runs and stays on this device: the best scores and the running games are kept in the encrypted local
 * store, nothing is sent anywhere.
 *
 * Every random choice goes through `rnd`, DRAWS times per coconut whatever the player does, so the same seed
 * gives everybody the same coconuts.
 */
export type Mode = '3' | '4';
export const MODES: { id: Mode; name: string }[] = [{ id: '3', name: '3 palms' }, { id: '4', name: '4 palms' }];
/** The chutes: 0 left up, 1 left down, 2 right up, 3 right down. */
export const CHUTES = 4;
/** Hearts, and what a miss costs, counted in halves. */
export const HEARTS = 3, HALVES = HEARTS * 2;
export const STEP = 1 / 120;
/** Seconds a coconut can still be caught after it left the chute, and seconds everything stands still after a miss. */
export const GRACE = 0.12, HALT = 1.1;
export const DRAWS = 3;
export const SCORE_MAX = 100_000;
/** Every so many coconuts another palm rests (three palms). */
const REST_EVERY = 40, REST = [3, 0, 2, 1];
/** The crab: not before this many coconuts, how likely it comes with each one after that, and for how many it stays. */
const CRAB_FROM = 10, CRAB_CHANCE = 0.05, CRAB_STAYS = 14;

/** `p`: the way down the chute, 0 to 1. `off`: seconds since it rolled off the end. */
export interface Nut { c: number; p: number; off: number }
export interface Game {
  mode: Mode; score: number;
  /** Half hearts lost. */
  lost: number;
  phase: 'play' | 'over';
  /** Where the basket is. */
  at: number;
  nuts: Nut[];
  /** The way (in lengths of a chute) until the next coconut starts, and how many have started. */
  next: number; laid: number;
  /** The chute of the last coconut and how many in a row it was. */
  last: number; row: number;
  /** For how many more coconuts the crab stays out (0: it is away). */
  crab: number;
  /** Seconds the game still stands still after a miss. */
  halt: number;
}
export interface Happened { caught: number; started: number; passed: boolean; miss?: { c: number; crab: boolean }; gift: boolean; over: boolean }
export const nothing = (): Happened => ({ caught: 0, started: 0, passed: false, gift: false, over: false });

/** How hard it is, 0 to 1: rises through every hundred, and falls back a little when the next one begins. */
export function heat(mode: Mode, score: number): number {
  return Math.min(1, Math.floor(score / 100) * 0.15 + (score % 100) / 100 * 0.28 + (mode === '4' ? 0.12 : 0));
}
/** Seconds a coconut takes down the chute. */
export const rollTime = (mode: Mode, score: number) => 3.3 - 1.9 * heat(mode, score);
/** The way between two coconuts, in lengths of a chute. */
export const gapOf = (mode: Mode, score: number) => 0.44 - 0.17 * heat(mode, score);
/** The palm that rests now, or -1. */
export const restOf = (g: { mode: Mode; laid: number }) => (g.mode === '3' ? REST[Math.floor(g.laid / REST_EVERY) % REST.length] : -1);
/** Whether all hearts come back at this score. */
export const giftAt = (n: number) => n === 200 || (n > 0 && n % 500 === 0);

export function newGame(mode: Mode): Game {
  return { mode, score: 0, lost: 0, phase: 'play', at: 1, nuts: [], next: 0.05, laid: 0, last: -1, row: 0, crab: 0, halt: 0 };
}

function start(g: Game, rnd: () => number) {
  const pick = rnd(), space = rnd(), luck = rnd();
  const rest = restOf(g);
  const from = [0, 1, 2, 3].filter((c) => c !== rest && !(c === g.last && g.row >= 3));
  const c = from[Math.min(from.length - 1, Math.floor(pick * from.length))];
  g.row = c === g.last ? g.row + 1 : 1; g.last = c;
  if (g.crab > 0) g.crab--;
  else if (g.laid >= CRAB_FROM && luck < CRAB_CHANCE) g.crab = CRAB_STAYS;
  g.laid++;
  g.nuts.push({ c, p: 0, off: 0 });
  g.next += gapOf(g.mode, g.score) * (0.85 + space * 0.5);
}

export function step(g: Game, dt: number, rnd: () => number, out: Happened) {
  if (g.phase !== 'play') return;
  if (g.halt > 0) { g.halt = Math.max(0, g.halt - dt); return; }
  const way = dt / rollTime(g.mode, g.score);
  for (const n of g.nuts) {
    if (n.p < 1) { const third = Math.floor(n.p * 3); n.p = Math.min(1, n.p + way); if (Math.floor(n.p * 3) !== third && n.p < 1) out.passed = true; }
    else n.off += dt;
  }
  g.next -= way;
  if (g.next <= 0) { start(g, rnd); out.started++; }
  for (let i = 0; i < g.nuts.length; i++) {
    const n = g.nuts[i];
    if (n.p < 1) continue;
    if (n.c === g.at) {
      g.nuts.splice(i--, 1);
      if (g.score < SCORE_MAX) g.score++;
      out.caught++;
      if (giftAt(g.score) && g.lost) { g.lost = 0; out.gift = true; }
    } else if (n.off > GRACE) {
      g.nuts.splice(i--, 1);
      const crab = g.crab > 0;
      g.lost = Math.min(HALVES, g.lost + (crab ? 1 : 2));
      out.miss = { c: n.c, crab };
      if (g.lost >= HALVES) { g.phase = 'over'; out.over = true; } else g.halt = HALT;
      return;
    }
  }
}
/** Moves the game on by `time` seconds; returns the rest that did not fill a step. */
export function run(g: Game, time: number, rnd: () => number, out: Happened): number {
  while (time >= STEP && g.phase === 'play') { step(g, STEP, rnd, out); time -= STEP; }
  return g.phase === 'play' ? time : 0;
}

const KEY = 'coconuts';
export interface KeptGame { mode: Mode; score: number; lost: number; at: number; nuts: [number, number][]; next: number; laid: number; last: number; row: number; crab: number }
const whole = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const part = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
export const isMode = (v: unknown): v is Mode => v === '3' || v === '4';
export const keptOf = (g: Game): KeptGame => ({ mode: g.mode, score: g.score, lost: g.lost, at: g.at, nuts: g.nuts.map((n) => [n.c, n.p]), next: Math.max(0, g.next), laid: g.laid, last: g.last, row: g.row, crab: g.crab });
/** A kept game, or none when the rules could not have made it. */
export function gameFrom(k: Partial<KeptGame> | undefined): Game | undefined {
  if (!k || !isMode(k.mode) || !whole(k.score, 0, SCORE_MAX) || !whole(k.lost, 0, HALVES - 1) || !whole(k.at, 0, CHUTES - 1) || !part(k.next, 0, 1)) return undefined;
  if (!whole(k.laid, k.score, Number.MAX_SAFE_INTEGER) || !whole(k.last, -1, CHUTES - 1) || !whole(k.row, 0, 3) || !whole(k.crab, 0, CRAB_STAYS)) return undefined;
  if (!Array.isArray(k.nuts) || k.nuts.length > 12 || !k.nuts.every((n) => Array.isArray(n) && whole(n[0], 0, CHUTES - 1) && part(n[1], 0, 1))) return undefined;
  return { mode: k.mode, score: k.score, lost: k.lost, phase: 'play', at: k.at, nuts: k.nuts.map(([c, p]) => ({ c, p, off: 0 })), next: k.next, laid: k.laid, last: k.last, row: k.row, crab: k.crab, halt: 0 };
}

/** The two characters: the monkey with its coconuts, and for players of 18 and over a woman who catches bottles of beer. */
export type Who = 'monkey' | 'beer';
/** What is kept: the character, the mode played last, and for each mode the best score and the running game. */
export interface Kept { who: Who; mode: Mode; best: Record<Mode, number>; games: Partial<Record<Mode, Game>> }
export async function loadCoconuts(): Promise<Kept> {
  const k = await secureGet<{ who?: unknown; mode?: unknown; best?: Partial<Record<Mode, unknown>>; games?: Partial<Record<Mode, KeptGame>> }>(KEY).catch(() => undefined);
  const best = (m: Mode) => { const v = k?.best?.[m]; return whole(v, 0, SCORE_MAX) ? v : 0; };
  const game = (m: Mode) => { const g = gameFrom(k?.games?.[m]); return g?.mode === m ? g : undefined; };
  return { who: k?.who === 'beer' ? 'beer' : 'monkey', mode: isMode(k?.mode) ? k.mode : '3', best: { 3: best('3'), 4: best('4') }, games: { 3: game('3'), 4: game('4') } };
}
/** A game that is over, or not begun, is not kept. */
export async function saveCoconuts(k: Kept): Promise<void> {
  const games: Partial<Record<Mode, KeptGame>> = {};
  for (const m of ['3', '4'] as Mode[]) { const g = k.games[m]; if (g && g.phase === 'play' && g.laid > 0) games[m] = keptOf(g); }
  await secureSet(KEY, { ...(k.who === 'beer' ? { who: k.who } : {}), mode: k.mode, best: k.best, games });
}
