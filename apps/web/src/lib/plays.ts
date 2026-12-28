// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from './apiUrl';
import { onSfx } from './gameSound';
import type { FameGameId } from './fame';
import { visit } from './visit';

/**
 * How often each game was played, by everybody together. The server keeps one number per game (plays.ts there).
 * What is sent is the game's name and nothing else: no account, no token, so the public games pages count the same
 * way. With no connection, or a server that does not count yet, there is simply no number.
 */
const FRESH_MS = 30_000;
let all: Record<string, number> = {}, at = 0, busy: Promise<void> | null = null;
const listeners = new Set<() => void>();
export const onPlays = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** The number as last heard; undefined: not known. */
export const playsOf = (game: FameGameId): number | undefined => all[game];
const plain: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer' };

/** Asks for the numbers, unless they were read a moment ago. */
export function readPlays(): void {
  if (busy || Date.now() - at < FRESH_MS) return;
  busy = fetch(`${API_URL}/plays`, plain)
    .then(async (r) => { if (r.ok) { all = ((await r.json()) as { plays?: Record<string, number> }).plays ?? {}; at = Date.now(); for (const f of listeners) f(); } })
    .catch(() => { /* no connection: no number */ })
    .finally(() => { busy = null; });
}
/** One game began: counted, and a step of the visit (lib/visit.ts). */
export function countPlay(game: FameGameId): void { visit('play', `g:${game}`); add(game); }
function add(game: FameGameId): void {
  fetch(`${API_URL}/plays`, { ...plain, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game }), keepalive: true })
    .then(async (r) => { if (r.ok) { const { n } = (await r.json()) as { n: number }; all = { ...all, [game]: n }; for (const f of listeners) f(); } })
    .catch(() => { /* not counted then */ });
}

/**
 * The same for a game between people, but sent some minutes later (2 to 10, by chance). Its start also passes
 * through the server as an encrypted message or a room, so a count sent at that moment would tell which game that
 * account has begun; for the same reason it is no step of the visit. An app closed before then leaves the game uncounted.
 */
export function countPlayLater(game: FameGameId): void {
  setTimeout(() => add(game), (2 + Math.random() * 8) * 60_000);
}

/** A game counts once somebody has been at it this long after the first press; a window opened by mistake does not. */
export const PLAY_MS = 5000;
/** Games whose window has no "Start over?" question say with this sound that a new game was dealt. */
const DEALT: FameGameId[] = ['solitaire', 'kingdoms'];

/**
 * Watches one game window and counts its games. It works from outside, the same way for every game: the first press
 * or key in the window begins a game, and it counts after PLAY_MS or when it ends, whichever is first. After its
 * end, or when it is given up for a new one, the next press begins the next game. A challenge is one try, so one
 * game. Returns the function that stops it.
 */
export function watchPlays(game: FameGameId, win: Element, once: boolean): () => void {
  let state: 'ready' | 'begun' | 'counted' = 'ready', timer: ReturnType<typeof setTimeout> | undefined;
  const count = () => { clearTimeout(timer); state = 'counted'; countPlay(game); };
  const next = () => { if (once && state === 'counted') return; clearTimeout(timer); state = 'ready'; };
  const begin = () => {
    if (state !== 'ready') return;
    state = 'begun';
    timer = setTimeout(() => {
      // The words over the field (a finished game, a choice before the first one) are up: nothing is being played.
      if (win.querySelector('.gover')) state = 'ready'; else count();
    }, PLAY_MS);
  };
  const press = (e: Event) => {
    const t = e.target as Element | null;
    if (!t?.closest || !win.contains(t) || t.closest('.ghead, .gfame, .gaboutwrap, .gtalk')) return;
    const name = t.closest('button')?.getAttribute('name') ?? '';
    // Given up for a new game: at once in some games, after a question in the others.
    if (/-new-yes$|^(ah|bg|vb)-new$/.test(name)) return next();
    if (/-(new|new-no|again|duel|yes)$|^duel-/.test(name)) return;
    begin();
  };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !(e.key.startsWith('Arrow') || e.key === 'Enter' || e.key.length === 1)) return;
    const t = e.target as Element | null;
    // Typed into a field, or meant for another window or a button.
    if (t !== document.body && !(t?.closest && win.contains(t))) return;
    if (t !== document.body && t!.closest('input, textarea, button, .ghead, .gtalk')) return;
    begin();
  };
  const offSfx = onSfx((s) => {
    // Numbers plays its winning sound at the goal, and the game goes on; a mine that goes off ends a game of Mines.
    if (s === 'over' || (s === 'win' && game !== 'doubles') || (s === 'boom' && game === 'mines')) { if (state === 'begun') count(); next(); }
    else if (s === 'start' && DEALT.includes(game)) next();
  });
  window.addEventListener('pointerdown', press, true);
  window.addEventListener('keydown', key, true);
  return () => { clearTimeout(timer); offSfx(); window.removeEventListener('pointerdown', press, true); window.removeEventListener('keydown', key, true); };
}
