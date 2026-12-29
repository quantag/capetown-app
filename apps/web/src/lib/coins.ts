// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dbName } from './accounts';
import type { FameGameId } from './fame';
import { onSfx } from './gameSound';

// As in lib/fame.ts: the public games pages belong to no account and must not load the API client.
const api = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T> => (await import('./api')).api<T>(method, path, body);

/**
 * GateCape's own coins, the app's side of apps/server/src/coins.ts, which alone gives them and holds the rules.
 *
 * A won game gives one coin, a place among the first ten of a hall of fame a little chest (the answer to the result says
 * so, lib/fame.ts), and ten coins a day lie on the planet behind the village's portal (lib/city/coins.ts).
 *
 * When is a game won?
 * - Where a game can be won (a field cleared, a puzzle solved, a computer or a person beaten, a trip or a level done),
 *   it says so itself with the sound 'win'.
 * - The games in ENDLESS only ever end. There a game counts as won when it beats one's own best result on this device;
 *   the first game only sets it.
 * - Chess, Checkers, Reversi and Artillery with a person of a chat: their card in the chat tells (`wonWith`).
 *
 * A win against a person is told to the server some minutes later, by chance: its moves pass through the server as
 * encrypted messages, and a win told at once would say what they were. This makes matching them harder, not impossible.
 */
export const ENDLESS: string[] = ['bricks', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'python', 'rooftops', 'cellars', 'pit', 'coconuts', 'homeguard', 'trains', 'builder', 'fashion'];
const IN_CHAT: string[] = ['chess', 'checkers', 'reversi'];

export interface CoinState { /** The server has coins and this is the signed-in app. */ on: boolean; /** How many I have; undefined: not known yet. */ n?: number; /** The server's day, and which of its coins on the planet I have found (a bit each). */ day: string; found: number; chest: number }
let state: CoinState = { on: false, day: '', found: 0, chest: 20 };
const listeners = new Set<(s: CoinState) => void>();
const set = (p: Partial<CoinState>) => { state = { ...state, ...p }; for (const l of listeners) l(state); };
export const coinState = () => state;
export const onCoins = (f: (s: CoinState) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** Something was won, for the picture (ui/Coins.tsx). `first`: my very first coins. */
export interface Won { kind: 'coin' | 'chest'; n: number; first: boolean }
const wonHeard = new Set<(w: Won) => void>();
export const onWon = (f: (w: Won) => void) => { wonHeard.add(f); return () => { wonHeard.delete(f); }; };
const tell = (kind: Won['kind'], n: number, first: boolean) => { for (const f of wonHeard) f({ kind, n, first }); };

/** Called by the signed-in app once the server's abilities are known. */
export function coinsStart(on: boolean): void {
  if (state.on !== on) set({ on });
  if (on) { void readCoins(); plan(); }
}
let reading: Promise<void> | null = null;
export function readCoins(): Promise<void> {
  if (!state.on) return Promise.resolve();
  return (reading ??= api<{ n: number; day: string; found: number; chest: number }>('GET', '/me/coins').then((r) => set({ n: r.n, day: r.day, found: r.found, chest: r.chest })).catch(() => { /* another time */ }).finally(() => { reading = null; }));
}

/** The halls gave a chest with a result (lib/fame.ts). */
export function chestWon(n: number | undefined): void {
  if (!n) return;
  const first = state.n === 0;
  set({ n: (state.n ?? 0) + n });
  tell('chest', n, first);
  void readCoins();
}

/** One of today's coins on the planet, by its number. True: it is mine now, or was already. False: it was not taken; try again later. */
export async function findCoin(spot: number): Promise<boolean> {
  if (!state.on || !state.day) return false;
  if (state.found & (1 << spot)) return true;
  try {
    const first = state.n === 0, r = await api<{ n: number; got: number }>('POST', '/me/coins/find', { day: state.day, spot });
    set({ n: r.n, found: state.found | (1 << spot) });
    if (r.got) tell('coin', r.got, first);
    return true;
  } catch (e) {
    if ((e as { status?: number } | null)?.status === 409) await readCoins();
    return false;
  }
}

// ---------- games won ----------
/** Wins on their way: told when `at` has come, also after the app was closed in between. */
interface Win { game: string; ref: string; at: number; }
const WAITING = `${dbName()}.coinwins`, BESTS = `${dbName()}.coinbests`;
const read = <T>(k: string, none: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? none; } catch { return none; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not kept then */ } };
const random = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Kept at most: with no connection for weeks, older ones are lost. The server counts by the day they arrive. */
const KEPT = 20;
const told = new Set<string>();
function add(w: Win): void {
  const all = read<Win[]>(WAITING, []);
  if (told.has(w.ref) || all.some((x) => x.ref === w.ref)) return;
  write(WAITING, [...all, w].slice(-KEPT));
  plan();
}
function won(game: string, withPeople: boolean): void {
  if (state.on) add({ game, ref: random(), at: Date.now() + (withPeople ? LATER() : 0) });
}
const LATER = () => (2 + Math.random() * 8) * 60_000;

let timer: ReturnType<typeof setTimeout> | undefined, sending = false;
function plan(): void {
  clearTimeout(timer);
  const all = read<Win[]>(WAITING, []);
  if (!state.on || !all.length) return;
  timer = setTimeout(() => { void send(); }, Math.max(0, Math.min(...all.map((w) => w.at)) - Date.now()));
}
async function send(): Promise<void> {
  if (sending) return;
  sending = true;
  let wait = 0;
  try {
    for (const w of read<Win[]>(WAITING, []).filter((x) => x.at <= Date.now())) {
      const first = state.n === 0;
      const r = await api<{ n: number; got: number }>('POST', '/me/coins/win', { game: w.game, ref: w.ref });
      told.add(w.ref);
      write(WAITING, read<Win[]>(WAITING, []).filter((x) => x.ref !== w.ref));
      set({ n: r.n });
      if (r.got) tell('coin', r.got, first);
    }
  } catch (e) {
    // Refused for what it is: it will be refused again. Anything else (no connection): once more in a while.
    if ((e as { status?: number } | null)?.status === 400) write(WAITING, read<Win[]>(WAITING, []).filter((x) => x.at > Date.now()));
    else wait = 60_000;
  } finally { sending = false; }
  if (wait) { clearTimeout(timer); timer = setTimeout(() => { void send(); }, wait); } else plan();
}

/** Watches one game window for won games (ui/GameKit.tsx). `withPeople`: it is played over the network. Returns what stops it. */
export function watchWins(game: FameGameId | 'pizza', withPeople: boolean): () => void {
  if (IN_CHAT.includes(game) || (game === 'salvo' && withPeople) || ENDLESS.includes(game)) return () => {};
  return onSfx((s) => { if (s === 'win') won(game, withPeople); });
}
/** A game of ENDLESS has ended with this result, the higher the better. */
export function endlessDone(game: FameGameId, opt: string, v: number): void {
  if (!state.on || !ENDLESS.includes(game)) return;
  const all = read<Record<string, number>>(BESTS, {}), key = `${game}/${opt}`, had = all[key];
  if (had !== undefined && v <= had) return;
  write(BESTS, { ...all, [key]: v });
  if (had !== undefined) won(game, false);
}
/** The fewest moves of a game in a chat that counts, so that giving up at once is no win. */
const MOVES: Record<string, number> = { chess: 10, checkers: 10, reversi: 10, salvo: 4 };
const FRESH_MS = 10 * 60_000;
/** A game with a person of a chat, which I won just now (`at`: when its last step came). Each of my devices may tell; it counts once. */
export async function wonWith(kind: string, id: string, moves: number, at: number): Promise<void> {
  if (!state.on || !(moves >= (MOVES[kind] ?? Infinity)) || Date.now() - at > FRESH_MS) return;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`gatecape-coin:${id}`)));
  add({ game: kind, ref: [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join(''), at: Date.now() + LATER() });
}

// For the browser tests (e2e/coins.mjs).
if (import.meta.env.DEV) (globalThis as unknown as { __coins?: unknown }).__coins = { coinState, findCoin, readCoins, endlessDone, wonWith, now: () => { write(WAITING, read<Win[]>(WAITING, []).map((w) => ({ ...w, at: 0 }))); return send(); }, waiting: () => read<Win[]>(WAITING, []) };
