// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from './api';
import { engine, type Message } from './engine';
import { sfx } from './gameSound';
import { gameName, type GameKind } from './games';
import { isLive, liveTrack, type LiveGame } from './games/race';
import type { TrackId } from './games/buggies';

/**
 * Finding somebody to play with (the server's part: apps/server/src/seek.ts). Pressing "Look for a player" puts me
 * in the game's waiting room, where everybody who opens the game sees my name; I see who else waits and can pick
 * one of them. It goes on while the app is open, whatever else I do in it, until somebody picks me or I stop.
 *
 * When two have found each other, the device of the one who waited makes the chat and the game in it; the other
 * one's device waits for that card and opens it. Both chose this, so the chat needs no message request, and
 * neither becomes the other's contact by it (Conversation.viaLink).
 */
export type SeekGame = GameKind | LiveGame;
export const seekName = (g: SeekGame) => (g === 'buggies' ? 'Rally' : g === 'ahoy' ? 'Pirates' : g === 'bomber' ? 'Bomber' : g === 'volley' ? 'Volleyball' : gameName(g));
export interface Waiting { id: string; opt: string; name: string; picture: string; waited: number }
export interface SeekState {
  /** looking: I sit in the room. joining: I picked somebody and wait for their game. starting: somebody picked me. */
  phase: 'idle' | 'looking' | 'joining' | 'starting';
  game?: SeekGame;
  opt?: string;
  since?: number;
  /** The one I picked. */
  name?: string;
  /** Why it stopped or did not work out, for the person. */
  note?: string;
}
/** The game is there: its card and its chat. */
export interface Found { msgId: string; conv: string; race: boolean }

const BEAT_MS = 20_000;
/** Nobody comes: after this long the search ends by itself, so that nobody is on show who has forgotten it. */
export const LOOK_MS = 30 * 60_000;
const JOIN_MS = 45_000;

let state: SeekState = { phase: 'idle' };
const listeners = new Set<() => void>();
const set = (s: SeekState) => { state = s; for (const l of [...listeners]) l(); };
export const seekState = () => state;
export function onSeek(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

let foundHook: ((f: Found) => void) | null = null;
/** The app's main window: opens the game that was found. */
export function onFound(f: (x: Found) => void): () => void { foundHook = f; return () => { if (foundHook === f) foundHook = null; }; }

let seat: string | null = null;
let beat: ReturnType<typeof setInterval> | undefined;
let joinTimer: ReturnType<typeof setTimeout> | undefined;
/** Whom I picked: their game is taken when it comes. */
let partner: string | null = null;
/** The seat of the one I picked. A "no" can come before the server's answer to the pick itself. */
let asked: string | null = null;
/** Counts the searches, so that an answer that comes late cannot touch a newer one. */
let turn = 0;

const isRace: (g: SeekGame) => g is LiveGame = isLive as (g: SeekGame) => g is LiveGame;
function quiet() { clearInterval(beat); clearTimeout(joinTimer); beat = joinTimer = undefined; partner = asked = null; }
const leave = (id: string | null, ok = false) => { if (id) api('POST', '/seek/done', { id, ok }).catch(() => {}); };

/** Sits down in the waiting room of a game. */
export async function look(game: SeekGame, opt = ''): Promise<void> {
  if (state.phase === 'joining' || state.phase === 'starting') return;
  quiet();
  const t = ++turn;
  seat = null;
  set({ phase: 'looking', game, opt, since: Date.now() });
  beat = setInterval(() => { void say(t); }, BEAT_MS);
  await say(t, true);
}
async function say(t: number, first = false): Promise<void> {
  if (t !== turn || state.phase !== 'looking') return;
  if (Date.now() - state.since! > LOOK_MS) { stop('Nobody came in half an hour, so the search has ended. You can start it again.'); return; }
  try {
    const r = await api<{ id: string | null; by?: string }>('POST', '/seek', { game: state.game, opt: state.opt, ...(seat ? { seat } : {}) });
    if (t !== turn) {
      // I stopped, or picked somebody, while this was on its way: the seat must not stay behind.
      if (r.id && r.id !== seat) leave(r.id);
      return;
    }
    if (!r.id) { stop('You are looking for a player on another device.'); return; }
    seat = r.id;
    if (r.by) await picked(r.id, r.by);
  } catch (e: any) {
    // No connection for a moment: the next beat tries again. A refusal at the first try is told.
    if (first && t === turn && navigator.onLine !== false && e?.status) stop(e.message);
  }
}
/** Gets up again. */
export function stop(note?: string): void {
  if (state.phase === 'starting') return;
  turn++;
  quiet();
  leave(seat);
  seat = null;
  set({ phase: 'idle', game: state.game, note });
}
/** Clears the note about the last search. */
export function clearNote(): void { if (state.phase === 'idle' && state.note) set({ phase: 'idle' }); }

/** Who waits in a game's room. People I blocked are left out: only this device knows whom I blocked. */
export async function waiting(game: SeekGame): Promise<Waiting[]> {
  const { seats } = await api<{ seats: (Waiting & { tag: string })[] }>('GET', `/seek?game=${game}`);
  const out: Waiting[] = [];
  for (const s of seats) {
    let mine = false;
    for (const u of engine.blocked) if ((await tagOf(s.id, u)) === s.tag) { mine = true; break; }
    if (!mine) out.push(s);
  }
  return out;
}
async function tagOf(id: string, user: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${id}:${user}`)));
  return btoa(String.fromCharCode(...h)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** How many people wait in each game. */
export const waitingCounts = async (): Promise<Record<string, number>> => (await api<{ counts: Record<string, number> }>('GET', '/seek')).counts;

/** Picks somebody from the list. Their device starts the game; it opens here when it comes. */
export async function pick(w: Waiting, game: SeekGame): Promise<void> {
  if (state.phase === 'joining' || state.phase === 'starting') return;
  const before = state, had = seat;
  const t = ++turn;
  clearInterval(beat);
  asked = w.id;
  set({ phase: 'joining', game, name: w.name });
  let user: string;
  try { user = (await api<{ user: string }>('POST', `/seek/${w.id}/take`)).user; } catch (e: any) {
    if (t !== turn) return;
    asked = null;
    // My own seat is untouched when the pick is refused: I go on looking where I was. If somebody has picked me
    // meanwhile, the first word to the server says so and their game starts.
    if (before.phase === 'looking') {
      seat = had;
      const n = ++turn;
      set({ ...before, note: e.message });
      beat = setInterval(() => { void say(n); }, BEAT_MS);
      void say(n);
    } else set({ phase: 'idle', game, note: e.message });
    return;
  }
  if (t !== turn) return;
  seat = null; // the server has let my own seat go
  partner = user;
  joinTimer = setTimeout(() => { if (t === turn) fail(`${w.name} did not answer. Choose somebody else.`); }, JOIN_MS);
  if (engine.blocked.has(user)) { fail('You blocked this person.'); return; }
  await engine.expectPartner(user).catch(() => {});
  if (t !== turn) return;
  // One game at a time between two people: the unfinished one is opened, on both sides.
  const open = isRace(game) ? undefined : await engine.gameWith(user).catch(() => undefined);
  if (open && t === turn) found({ msgId: open.id, conv: open.conv, race: false });
}
function fail(note: string) { if (partner) engine.forgetPartner(partner); turn++; quiet(); set({ phase: 'idle', game: state.game, note }); }
function found(f: Found) {
  turn++;
  quiet();
  seat = null;
  set({ phase: 'idle' });
  sfx('start');
  foundHook?.(f);
}

/** Somebody picked me: the chat with them and the game in it are made here. */
async function picked(id: string, user: string): Promise<void> {
  if (state.phase !== 'looking' || id !== seat) return;
  const was = state, game = was.game!;
  if (engine.blocked.has(user)) { leave(id); return; }
  const t = ++turn;
  clearInterval(beat);
  set({ ...was, phase: 'starting', note: undefined });
  try {
    const knew = await engine.gameWith(user).catch(() => undefined);
    await engine.expectPartner(user);
    const conv = await engine.chatWithPartner(user);
    const running = isRace(game) ? undefined : knew ?? await engine.runningGame(conv);
    const msgId = isRace(game) ? await engine.startRace(conv, liveTrack(game, was.opt as TrackId))
      : running?.id ?? await engine.startGame(conv, game, crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 'me' : 'them');
    leave(id, true);
    engine.sayPlayerFound(engine.nameOf(user), seekName(game));
    if (t === turn) found({ msgId, conv, race: isRace(game) });
  } catch (e) {
    console.warn('the game with a found player could not start', e);
    // They are told, and I go on looking.
    leave(id);
    engine.forgetPartner(user);
    const n = ++turn;
    set({ ...was, note: 'Somebody picked you, but the game could not start. Still looking.' });
    beat = setInterval(() => { void say(n); }, BEAT_MS);
  }
}

engine.onSeek = (m) => {
  if (m.t === 'seek-picked' && m.by && m.seat) void picked(m.seat, m.by);
  else if (m.t === 'seek-no') { if (state.phase === 'joining' && m.seat === asked) { seat = null; fail('It did not work out with this person. Choose somebody else.'); } }
  else if (m.t === 'seek-elsewhere' && state.phase === 'looking') stop();
};
engine.onGameCard = (m: Message) => {
  if (state.phase !== 'joining' || !partner || m.from !== partner) return;
  const c = engine.conversations.get(m.conv);
  if (c?.kind === 'direct' && (m.race || m.game?.kind === state.game)) found({ msgId: m.id, conv: m.conv, race: !!m.race });
};
