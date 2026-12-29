// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Challenges: the shared multiplayer layer of the one-player games. One person sends a challenge into a chat (a
 * card, an ordinary end-to-end encrypted message). It names a game, an option (board size, level) and a seed.
 * Everyone in the chat can play it once: the seed makes every random choice of the game come out the same for
 * all of them, so they all get the same board, the same field, the same luck. Each player's result is one more
 * encrypted message that names the card, and the card ranks the results.
 *
 * A result is what the player's own device reports. Nothing checks it but the limits below: this is play among
 * people who chose to be in one chat, not a ladder. The server sees no game, no seed and no result.
 *
 * To add a game: give it an entry in DUEL_GAMES, make every random choice of its rules go through one
 * `rnd: () => number`, and let its component take a `DuelRun` (see ui/Duel.tsx for the three that do).
 */
export type DuelGameId = 'doubles' | 'mines' | 'bricks' | 'sudoku' | 'maze' | 'blocks' | 'claim' | 'skyguard' | 'fives' | 'solitaire' | 'python' | 'rooftops' | 'cellars' | 'crates' | 'salvo' | 'pit' | 'coconuts' | 'hanoi' | 'homeguard' | 'trains' | 'fashion';
export interface DuelSpec {
  id: DuelGameId; name: string;
  /** 'score': the higher number wins. 'time': whoever finished wins, the fewer seconds the better; among those who did not finish, the higher number (how far they got) wins. */
  mode: 'score' | 'time';
  /** The choices of board or level; the first is the default. */
  opts: { id: string; name: string }[];
  /** The largest number a result may carry (anything above is not a result of this game). */
  max: number;
  /** What the number of an unfinished 'time' game counts. */
  unit?: string;
}
export const DUEL_GAMES: DuelSpec[] = [
  { id: 'doubles', name: 'Numbers', mode: 'score', opts: [{ id: '4', name: '4×4' }, { id: '5', name: '5×5' }], max: 100_000_000 },
  { id: 'mines', name: 'Mines', mode: 'time', opts: [{ id: 'small', name: 'Small' }, { id: 'medium', name: 'Medium' }, { id: 'large', name: 'Large' }], max: 5999, unit: 'cell' },
  { id: 'bricks', name: 'Bricks', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000_000 },
  { id: 'sudoku', name: 'Sudoku', mode: 'time', opts: [{ id: 'easy', name: 'Easy' }, { id: 'medium', name: 'Medium' }, { id: 'hard', name: 'Hard' }], max: 359_999, unit: 'cell' },
  { id: 'maze', name: 'Maze', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000_000 },
  { id: 'blocks', name: 'Blocks', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000_000 },
  { id: 'pit', name: '3D Blocks', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000_000 },
  { id: 'claim', name: 'Honix', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000_000 },
  { id: 'skyguard', name: 'Paratrooper', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000_000 },
  { id: 'fives', name: 'Lines', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000_000 },
  { id: 'solitaire', name: 'Solitaire', mode: 'time', opts: [{ id: '1', name: 'Turn 1' }, { id: '3', name: 'Turn 3' }], max: 359_999, unit: 'card' },
  { id: 'python', name: 'Snake', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000 },
  { id: 'rooftops', name: 'Runner', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000 },
  { id: 'cellars', name: 'Boom', mode: 'score', opts: [{ id: '', name: '' }], max: 100_000 },
  { id: 'crates', name: 'Treasure', mode: 'time', opts: [{ id: 'easy', name: 'Easy' }, { id: 'medium', name: 'Medium' }, { id: 'hard', name: 'Hard' }], max: 5999, unit: 'chest' },
  { id: 'salvo', name: 'Artillery', mode: 'score', opts: [{ id: 'medium', name: 'Medium' }, { id: 'easy', name: 'Easy' }, { id: 'hard', name: 'Hard' }], max: 1100 },
  { id: 'coconuts', name: 'Coconuts', mode: 'score', opts: [{ id: '3', name: '3 palms' }, { id: '4', name: '4 palms' }], max: 100_000 },
  { id: 'homeguard', name: 'Home Guard', mode: 'score', opts: [{ id: '', name: '' }], max: 500_000 },
  { id: 'trains', name: 'Trains', mode: 'score', opts: [{ id: 'easy', name: 'Easy' }, { id: 'medium', name: 'Medium' }, { id: 'hard', name: 'Hard' }], max: 100_000 },
  { id: 'fashion', name: 'Fashion', mode: 'score', opts: [{ id: '', name: '' }], max: 345 },
  { id: 'hanoi', name: 'Hanoi', mode: 'time', opts: [4, 5, 6, 7, 8].map((n) => ({ id: String(n), name: `${n} discs` })), max: 5999, unit: 'disc' },
];
export const duelSpec = (id: unknown): DuelSpec | undefined => DUEL_GAMES.find((g) => g.id === id);
export const duelName = (id: DuelGameId) => duelSpec(id)?.name ?? 'Game';
export const optName = (id: DuelGameId, opt: string) => duelSpec(id)?.opts.find((o) => o.id === opt)?.name ?? '';

/** One player's result. `done` only counts in a 'time' game: the player finished, and `v` is the seconds it took. */
export interface DuelResult { v: number; done?: boolean }
export interface Duel {
  game: DuelGameId; opt: string; seed: string;
  /** Results by user id. Each person's first result stands. */
  scores: Record<string, DuelResult & { at: number }>;
  /** My own result has not reached the server yet; it is sent again when the card is opened. */
  unsent?: boolean;
}
/** The most results one card keeps (a group can be larger; later ones are not taken). */
export const MAX_SCORES = 200;

export const newSeed = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Reads the challenge part of a message that came from outside. Anything that is not exactly a challenge is none. */
export function duelFrom(x: unknown): Duel | undefined {
  const d = x as { game?: unknown; opt?: unknown; seed?: unknown } | undefined;
  const spec = duelSpec(d?.game);
  if (!d || !spec || typeof d.seed !== 'string' || !/^[0-9a-f]{16}$/.test(d.seed)) return undefined;
  const opt = typeof d.opt === 'string' ? d.opt : spec.opts[0].id;
  if (!spec.opts.some((o) => o.id === opt)) return undefined;
  return { game: spec.id, opt, seed: d.seed, scores: {} };
}
/** Reads a result that came from outside; undefined when it cannot be a result of this game. */
export function resultFrom(game: DuelGameId, w: { v?: unknown; done?: unknown }): DuelResult | undefined {
  const spec = duelSpec(game)!;
  if (typeof w.v !== 'number' || !Number.isInteger(w.v) || w.v < 0 || w.v > spec.max) return undefined;
  return spec.mode === 'time' && w.done === true ? { v: w.v, done: true } : { v: w.v };
}
/** Sorting order of two results: negative when `a` is the better one. */
export function better(game: DuelGameId, a: DuelResult, b: DuelResult): number {
  if (duelSpec(game)!.mode === 'score') return b.v - a.v;
  if (!!a.done !== !!b.done) return a.done ? -1 : 1;
  return a.done ? a.v - b.v : b.v - a.v;
}
/** The results of a card, best first. Equal results share a place; the earlier one is listed first. */
export function ranking(d: Duel): { user: string; r: DuelResult; place: number }[] {
  const rows = Object.entries(d.scores).map(([user, r]) => ({ user, r, at: r.at })).sort((x, y) => better(d.game, x.r, y.r) || x.at - y.at || (x.user < y.user ? -1 : 1));
  let place = 0;
  return rows.map((row, i) => { if (i === 0 || better(d.game, rows[i - 1].r, row.r) !== 0) place = i + 1; return { user: row.user, r: row.r, place }; });
}
const mmss = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
/** A result in words, as the card shows it. */
export function resultText(game: DuelGameId, r: DuelResult): string {
  const spec = duelSpec(game)!;
  if (spec.mode === 'score') return String(r.v);
  return r.done ? mmss(r.v) : `not finished, ${r.v} ${spec.unit ?? 'point'}${r.v === 1 ? '' : 's'}`;
}

/**
 * The random numbers of a challenge: the same seed gives the same row of numbers (0 up to, not including, 1) on
 * every device. `n` counts how many were taken, so a game that was put away can go on from the same place.
 * (Mulberry32, a small public-domain generator; it decides tiles and bonuses, nothing secret.)
 */
export interface Seeded { rnd: () => number; readonly n: number }
export function seeded(seed: string, n = 0): Seeded {
  // The seed's 64 bits folded into 32 (FNV-1a over its characters).
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  const count = Number.isSafeInteger(n) && n > 0 ? n : 0;
  let a = (h + Math.imul(count, 0x6D2B79F5)) | 0, taken = count;
  return {
    rnd: () => {
      taken++;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    get n() { return taken; },
  };
}

/** What a game's component gets when it is played as a challenge instead of from its own store. */
export interface DuelRun {
  seed: string; opt: string;
  /** The game as it was put away earlier on this device (the game's own stored form), if it was started before. */
  saved?: unknown;
  /** Put the running game away (the game's own stored form, plain JSON). */
  save: (data: unknown) => void;
  /** The game has ended: this is the result. Called once. */
  finish: (r: DuelResult) => void;
  /** How far the running game is (a score, or cells or cards so far). The others in the chat see it move. Call it as often as it changes; it is sent at most every few seconds. */
  live?: (v: number) => void;
}

/**
 * Live progress: while someone plays a challenge, their app tells the chat how far they are, so a challenge that
 * several people open at the same time is a race they can watch. It is sent at most every PROG_EVERY ms and only
 * when the number changed, as an encrypted message that wakes no closed app; it is shown only while it is fresh
 * and is never stored.
 *
 * Progress tells the chat that the player is in the app right now. So it is not sent at all when the player hides
 * their online status from the people of that chat (the same test as for the online status itself), and not in
 * chats of more than LIVE_MAX_MEMBERS people. The result still arrives either way.
 */
export const PROG_EVERY = 5000, LIVE_FRESH = 25_000, LIVE_MAX_SENDS = 300;
/** Progress is sent only in chats of at most this many people: every update is a stored message for each member's every device. */
export const LIVE_MAX_MEMBERS = 20;
export interface Live { v: number; at: number }
/** Progress in words. In a game ranked by time the number counts cells or cards so far. */
export function liveText(game: DuelGameId, v: number): string {
  const spec = duelSpec(game)!;
  return spec.mode === 'score' ? String(v) : `${v} ${spec.unit ?? 'point'}${v === 1 ? '' : 's'}`;
}
/** Reads a progress number that came from outside. */
export function liveFrom(game: DuelGameId, v: unknown): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= duelSpec(game)!.max ? v : undefined;
}

// ---- kept on this device ----
/** Running challenge games by card id, in the encrypted local store. Only the newest few are kept. */
type Runs = Record<string, { at: number; data: unknown }>;
const KEY = 'duelruns', KEEP = 12;
let chain: Promise<unknown> = Promise.resolve();
const readRuns = async (): Promise<Runs> => { const r = await secureGet<Runs>(KEY).catch(() => undefined); return r && typeof r === 'object' && !Array.isArray(r) ? r : {}; };
export async function loadRun(id: string): Promise<unknown> {
  await chain.catch(() => {});
  return (await readRuns())[id]?.data;
}
/** One write after the other, so an older state can never land on top of a newer one. `data` undefined: forget the run. */
export function keepRun(id: string, data: unknown): Promise<void> {
  const next = chain.catch(() => {}).then(async () => {
    const runs = await readRuns();
    if (data === undefined) { if (!(id in runs)) return; delete runs[id]; } else runs[id] = { at: Date.now(), data };
    const ids = Object.keys(runs).sort((a, b) => runs[b].at - runs[a].at);
    for (const old of ids.slice(KEEP)) delete runs[old];
    await secureSet(KEY, runs);
  });
  chain = next;
  return next.catch(() => {});
}
