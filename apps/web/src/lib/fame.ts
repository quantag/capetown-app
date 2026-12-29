// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The public games pages must not load the API client (they belong to no account), so it is fetched only when
// something is really asked of the server, which happens only in the signed-in app.
const api = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T> => (await import('./api')).api<T>(method, path, body);
const failed = (e: unknown): { status?: number; code?: string } => { const x = e as { status?: unknown; body?: { code?: unknown } } | null; return { status: typeof x?.status === 'number' ? x.status : undefined, code: typeof x?.body?.code === 'string' ? x.body.code : undefined }; };

import { chestWon, endlessDone } from './coins';

/**
 * Halls of fame: for every game one table of the best results of everyone in GateCape who chose to be listed.
 *
 * Unlike everything else about the games, this is not private and not encrypted: a hall is a public list kept
 * by the server. So nothing is sent until the person joins, under a name they pick for the tables. From then on
 * each game hands its best result to `fameBest` (and a won game for two to `fameWin`), and this module sends
 * what is new. Leaving erases the name and the results on the server.
 *
 * Results are what this app reports; the server refuses only numbers a game cannot produce.
 *
 * This module knows nothing of the engine, so the public games pages (no account) can load the game windows:
 * there `fameStart` is never called and nothing here does anything.
 */
export type FameGameId = 'chess' | 'checkers' | 'reversi' | 'doubles' | 'mines' | 'bricks' | 'sudoku' | 'maze' | 'blocks' | 'claim' | 'skyguard' | 'fives' | 'solitaire' | 'python' | 'rooftops' | 'cellars' | 'crates' | 'salvo' | 'buggies' | 'rotors' | 'pit' | 'ahoy' | 'coconuts' | 'bomber' | 'hanoi' | 'volley' | 'homeguard' | 'kingdoms' | 'empires' | 'preferans' | 'trains' | 'builder' | 'pizza' | 'penguins' | 'fashion';
export interface FameSpec {
  id: FameGameId; name: string;
  /** 'score': the higher number wins. 'time': seconds, fewer is better. 'wins': games won against another person. */
  mode: 'score' | 'time' | 'wins';
  /** Board sizes or levels, each with its own table; the first is shown first. */
  opts: { id: string; name: string }[];
  /** What the table ranks, in words. */
  what: string;
  /**
   * Every finished game that stands among the first ten gets a row of its own, so a player can hold several
   * (`fameDone`). Without it the table has one row per player, a number that adds up (`fameBest`, `fameWin`).
   */
  runs?: boolean;
}
const ONE = [{ id: '', name: '' }];
const LEVELS = [{ id: 'easy', name: 'Easy' }, { id: 'medium', name: 'Medium' }, { id: 'hard', name: 'Hard' }];
const WON = 'Games won against another person';
export const FAME_GAMES: FameSpec[] = [
  { id: 'chess', name: 'Chess', mode: 'wins', opts: ONE, what: WON },
  { id: 'checkers', name: 'Checkers', mode: 'wins', opts: ONE, what: WON },
  { id: 'reversi', name: 'Reversi', mode: 'wins', opts: ONE, what: WON },
  { id: 'doubles', name: 'Numbers', mode: 'score', opts: [{ id: '4', name: '4×4' }, { id: '5', name: '5×5' }], what: 'Highest scores, a row for every game', runs: true },
  { id: 'mines', name: 'Mines', mode: 'time', opts: [{ id: 'small', name: 'Small' }, { id: 'medium', name: 'Medium' }, { id: 'large', name: 'Large' }], what: 'Fastest cleared fields, a row for every game', runs: true },
  { id: 'bricks', name: 'Bricks', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'sudoku', name: 'Sudoku', mode: 'time', opts: LEVELS, what: 'Fastest puzzles solved without hints, a row for every game', runs: true },
  { id: 'maze', name: 'Maze', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'blocks', name: 'Blocks', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'claim', name: 'Honix', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'skyguard', name: 'Paratrooper', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'fives', name: 'Lines', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'solitaire', name: 'Solitaire', mode: 'time', opts: [{ id: '1', name: 'Turn 1' }, { id: '3', name: 'Turn 3' }], what: 'Fastest games solved, a row for every game', runs: true },
  { id: 'python', name: 'Snake', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'rooftops', name: 'Runner', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'cellars', name: 'Boom', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'crates', name: 'Treasure', mode: 'score', opts: ONE, what: 'Most levels solved' },
  { id: 'penguins', name: 'Penguins', mode: 'score', opts: ONE, what: 'Most penguins brought home, all levels together' },
  { id: 'fashion', name: 'Fashion', mode: 'score', opts: ONE, what: 'Most points of a show with three themes, a row for every show', runs: true },
  { id: 'salvo', name: 'Artillery', mode: 'score', opts: LEVELS, what: 'Highest scores against the computer, a row for every battle', runs: true },
  { id: 'buggies', name: 'Rally', mode: 'score', opts: [{ id: 'meadow', name: 'Meadow' }, { id: 'orchard', name: 'Orchard' }, { id: 'pond', name: 'Pond' }], what: 'Highest scores of a race: the faster and the further in front, the more. A row for every race', runs: true },
  { id: 'rotors', name: 'Helicopter', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'pit', name: '3D Blocks', mode: 'score', opts: ONE, what: 'Highest scores, a row for every game', runs: true },
  { id: 'ahoy', name: 'Pirates', mode: 'score', opts: ONE, what: 'Highest scores: a win, how fast it came, and the ships you sank. A row for every battle', runs: true },
  { id: 'coconuts', name: 'Coconuts', mode: 'score', opts: [{ id: '3', name: '3 palms' }, { id: '4', name: '4 palms' }], what: 'Most coconuts caught, a row for every game', runs: true },
  { id: 'homeguard', name: 'Home Guard', mode: 'score', opts: [{ id: '', name: '' }], what: 'Most points, a row for every game', runs: true },
  { id: 'hanoi', name: 'Hanoi', mode: 'time', opts: [4, 5, 6, 7, 8].map((n) => ({ id: String(n), name: `${n} discs` })), what: 'Fastest towers moved without hints, a row for every game', runs: true },
  { id: 'bomber', name: 'Bomber', mode: 'score', opts: ONE, what: 'Highest scores: rounds won, miners knocked out, crates broken. A row for every game', runs: true },
  { id: 'volley', name: 'Volleyball', mode: 'score', opts: LEVELS, what: 'Highest scores against the computer: a win, how clear and how fast. A row for every match', runs: true },
  { id: 'kingdoms', name: 'Kingdoms', mode: 'score', opts: LEVELS, what: 'Won lands: the fewer days, the more points. A row for every won game', runs: true },
  { id: 'empires', name: 'Empires', mode: 'score', opts: LEVELS, what: 'Won lands: the sooner, the more points. A row for every won game', runs: true },
  { id: 'preferans', name: 'Preferans', mode: 'score', opts: [6, 10, 20].map((n) => ({ id: String(n), name: `Pool ${n}` })), what: 'Most whists won against the computer without advice, a row for every match', runs: true },
  { id: 'trains', name: 'Trains', mode: 'score', opts: LEVELS, what: 'Seconds the railway lasted, a row for every game', runs: true },
  { id: 'builder', name: 'Builder', mode: 'score', opts: ONE, what: 'Points of an Adventure until one is knocked out: nights, goals, monsters. A row for every one', runs: true },
];
export const fameSpec = (id: string): FameSpec | undefined => FAME_GAMES.find((g) => g.id === id);
/** A game for two counts as won only when it had at least this many moves (a game given up at once is no win). */
export const WIN_MIN_MOVES = 10;
export const FAME_NAME_MAX = 24;

/** A result as a table shows it. */
export function fameText(mode: FameSpec['mode'], v: number): string {
  if (mode !== 'time') return v.toLocaleString('en-US').replace(/,/g, '\u2009');
  const p = (n: number) => String(n).padStart(2, '0');
  return v >= 3600 ? `${Math.floor(v / 3600)}:${p(Math.floor(v / 60) % 60)}:${p(v % 60)}` : `${Math.floor(v / 60)}:${p(v % 60)}`;
}

// ---- state ----
export interface FameState {
  /** The server has halls of fame and this is the signed-in app. */
  on: boolean;
  /** My name in the halls; null: not joined; undefined: not known yet. */
  name: string | null | undefined;
  /** A moderator took this account out. */
  removed: boolean;
  /** The public games pages: played with no account, so nothing can reach a hall. */
  guest: boolean;
  /** My rows are also on the public web page of the halls (/games/fame/). */
  web: boolean;
}
let state: FameState = { on: false, name: undefined, removed: false, guest: false, web: false };
const listeners = new Set<(s: FameState) => void>();
const set = (p: Partial<FameState>) => { state = { ...state, ...p }; for (const l of listeners) l(state); };
export const fameState = () => state;
/** Called by the public games pages (no account): the game windows then say that results stay in this browser. */
export const fameGuest = (): void => set({ guest: true });
export const onFame = (f: (s: FameState) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** Bests seen in this session (key "game/opt"), what the server has from us, and what still has to go. */
const seen = new Map<string, number>(), sent = new Map<string, number>(), wins = new Map<string, FameGameId>(), winsSent = new Set<string>();
let who = '', asked = false, timer: ReturnType<typeof setTimeout> | undefined, first = 0;
/** Per "game/opt": how often the best got better in this session and when last (to tell a result made now from one read from the store). */
const made = new Map<string, { n: number; at: number }>(), offered = new Set<string>();
const better = (mode: FameSpec['mode'], a: number, b: number | undefined) => b === undefined || (mode === 'time' ? a < b : a > b);

/** Called by the signed-in app once the server's abilities are known. `account` tells one account from another. */
export function fameStart(on: boolean, account: string): void {
  if (account !== who) { who = account; asked = false; seen.clear(); sent.clear(); wins.clear(); winsSent.clear(); made.clear(); offered.clear(); set({ name: undefined, removed: false, web: false }); }
  if (state.on !== on) set({ on });
  ask();
}
/**
 * Asks the server whether this account is in the halls. Until that is known nothing can be sent, so a failed try
 * (no connection at the start) is made again whenever there is something to send or a table is opened.
 */
function ask(): void {
  if (!state.on || asked) return;
  asked = true;
  api<{ name: string | null; removed?: boolean; web?: boolean }>('GET', '/fame/me').then((r) => { set({ name: r.name, removed: !!r.removed, web: !!r.web }); plan(); }).catch(() => { asked = false; });
}
export const fameAsk = (): void => { if (state.name === undefined) ask(); };
/**
 * For the note at the end of a game: my best of this game and board as this device knows it (for a game for two,
 * the wins not yet counted), and whether it was made in this window (`since`: when the window opened) and not
 * just read from the store. `fameNoted` marks it as spoken of.
 */
export function fameMine(game: FameGameId, opt: string, since: number): { v: number; fresh: boolean; first: boolean } | undefined {
  const key = `${game}/${opt}`;
  if (fameSpec(game)?.mode === 'wins') { const n = [...wins.values()].filter((g) => g === game).length; return n ? { v: n, fresh: true, first: !offered.has(key) } : undefined; }
  const v = seen.get(key), m = made.get(key);
  return v === undefined ? undefined : { v, fresh: !!m && (m.n >= 2 || m.at > since + 2000), first: !offered.has(key) };
}
export function fameNoted(game: FameGameId, opt: string): void { const key = `${game}/${opt}`; offered.add(key); made.set(key, { n: 1, at: 0 }); }
/** The place a result would take among these rows (best first); equal results stand behind the earlier ones. */
export const famePlace = (mode: FameSpec['mode'], rows: { v: number; me?: boolean }[], v: number): number => 1 + rows.filter((r) => !r.me && (mode === 'time' ? r.v <= v : r.v >= v)).length;
/** A result among the first so many is offered the table at the end of a game. */
export const FAME_OFFER_TOP = 10;

/** A game tells its best result so far (0 or less: none yet). Cheap: call it as often as the number is at hand. */
export function fameBest(game: FameGameId, opt: string | number, v: number): void {
  if (!state.on || !(v > 0) || !Number.isInteger(v)) return;
  const spec = fameSpec(game), key = `${game}/${opt}`;
  // A hall of single games takes finished games (fameDone), not a best.
  if (!spec || spec.runs || spec.mode === 'wins' || !better(spec.mode, v, seen.get(key))) return;
  seen.set(key, v);
  const m = made.get(key);
  made.set(key, { n: (m?.n ?? 0) + 1, at: Date.now() });
  plan();
}

/** A finished game of a hall of single games. `ref` marks this one game, so that sending it twice counts once. */
export interface FameRun { game: FameGameId; opt: string; v: number; ref: string }
const doneHeard = new Set<(r: FameRun) => void>();
/** Told of every finished game (the game window listens, to offer the table or tell the place). */
export const onFameDone = (f: (r: FameRun) => void) => { doneHeard.add(f); return () => { doneHeard.delete(f); }; };
/**
 * A game has ended with this result (points, or seconds of a solved game). Not called for a game that was lost
 * or given up where the table ranks times, and never from a challenge. Nothing is sent here: the game window
 * decides, since someone who is not listed is asked first. On the public games pages it offers the way to sign in.
 */
export function fameDone(game: FameGameId, opt: string | number, v: number): void {
  if (!(state.on || state.guest) || !(v > 0) || !Number.isInteger(v) || !fameSpec(game)?.runs) return;
  endlessDone(game, String(opt), v);
  const run: FameRun = { game, opt: String(opt), v, ref: [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('') };
  for (const f of doneHeard) f(run);
}
/** Enter a finished game. The answer says whether it got a row (it stands among the first ten) and its place. */
export async function fameRun(r: FameRun): Promise<{ kept: boolean; place?: number }> {
  try {
    const a = await api<{ kept: boolean; place?: number; coins?: number }>('POST', '/fame/run', r);
    chestWon(a.coins);
    return a;
  } catch (e) {
    if (failed(e).code === 'not_joined') set({ name: null });
    throw e;
  }
}

/** A game for two is over and I won it. `id` is the game's message; only a hash of it leaves the device. */
export function fameWin(game: FameGameId, id: string, moves: number): void {
  if (!state.on || moves < WIN_MIN_MOVES || wins.has(id) || winsSent.has(id) || fameSpec(game)?.mode !== 'wins') return;
  wins.set(id, game);
  plan();
}

// A score that is still climbing is sent when it has stood still for a moment, or after a while at the latest.
const QUIET = 3000, LATEST = 30_000;
function plan(): void {
  if (state.on && state.name === undefined) ask();
  if (!state.on || !state.name) return;
  if (![...seen].some(([k, v]) => sent.get(k) !== v) && !wins.size) return;
  const now = Date.now();
  if (!first) first = now;
  clearTimeout(timer);
  timer = setTimeout(() => { void flush(); }, Math.max(0, Math.min(QUIET, first + LATEST - now)));
}
async function ref(id: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`capetown-fame:${id}`)));
  return [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** One sending at a time; whoever asks while one runs waits for it and then for one more, so that what they wait for holds everything known when they asked. */
let running: Promise<void> = Promise.resolve();
function flush(): Promise<void> {
  const next = running.then(send, send);
  running = next;
  return next;
}
async function send(): Promise<void> {
  first = 0;
  try {
    for (const [key, v] of [...seen]) {
      if (!state.name) break;
      if (sent.get(key) === v) continue;
      const i = key.indexOf('/');
      const a = await api<{ coins?: number }>('POST', '/fame/score', { game: key.slice(0, i), opt: key.slice(i + 1), v });
      sent.set(key, v);
      chestWon(a.coins);
    }
    for (const [id, game] of [...wins]) {
      if (!state.name) break;
      const a = await api<{ coins?: number }>('POST', '/fame/win', { game, ref: await ref(id) });
      wins.delete(id); winsSent.add(id);
      chestWon(a.coins);
    }
  } catch (e) {
    // Not in the halls after all (left on another device): stop sending. Anything else: the next result tries again.
    const f = failed(e);
    if (f.code === 'not_joined') set({ name: null, web: false });
    else if (f.status === 400) { for (const [k, v] of seen) sent.set(k, v); }
    else if (f.status === 429) wins.clear();
  }
}
/** Sends what waits, now (before a table is read, so that it shows the newest). */
export async function fameFlush(): Promise<void> { clearTimeout(timer); await flush(); }

/**
 * Join the halls under this name, or change the name. Everything already seen in this session is sent. A new
 * name is also shown on the public web page (the words next to the name field say so); a change of name leaves
 * that choice as it is.
 */
export async function fameJoin(name: string): Promise<void> {
  const r = await api<{ name: string; web?: boolean }>('POST', '/fame/me', state.name ? { name } : { name, web: true });
  sent.clear();
  set({ name: r.name, web: !!r.web });
  await fameFlush();
}
/** Leave: the server erases the name and every result. */
export async function fameLeave(): Promise<void> {
  await api('DELETE', '/fame/me');
  sent.clear(); winsSent.clear();
  set({ name: null, web: false });
}
/** Show my rows on the public web page of the halls, or take them off it. */
export async function fameWeb(on: boolean): Promise<void> {
  const r = await api<{ web: boolean }>('POST', '/fame/web', { on });
  set({ web: r.web });
}

export interface FameRow { name: string; v: number; me: boolean; id?: string }
export interface FameTop { rows: FameRow[]; mine: { v: number; place: number } | null; total: number; staff: boolean; runs?: boolean }
export const fameTop = (game: FameGameId, opt: string) => api<FameTop>('GET', `/fame/top?game=${encodeURIComponent(game)}&opt=${encodeURIComponent(opt)}`);
/** Staff only. Like every staff call it needs the passkey, used in the last few minutes: asked for when the server says so. */
export async function fameRemove(id: string): Promise<void> {
  try { await api('POST', '/fame/remove', { id }); } catch (e) {
    if (failed(e).code !== 'passkey_required') throw e;
    await (await import('./passkeys')).confirmWithPasskey();
    await api('POST', '/fame/remove', { id });
  }
}

// For the browser tests (e2e/fame.mjs): the running app's own copy of this module.
if (import.meta.env.DEV) (globalThis as unknown as { __capetownFame?: unknown }).__capetownFame = { fameWin, fameFlush, fameState, fameBest, fameDone };
