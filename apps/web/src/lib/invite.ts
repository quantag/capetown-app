// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { linkOrigin } from './place';

/**
 * Invite links: https://<site>/?i=<my user id>. The id is a random code (never the email or the @username), so a
 * private profile can share a link without becoming searchable. Our server sends no invitations and never learns
 * who was invited: the person shares the link themselves in the app they choose.
 *
 * An invitation to a game is the same link with the game's id added: /?i=<my user id>&g=chess. It carries nothing
 * else. Opening it starts nothing: after sign-in the app shows who invites and asks, and only "Play" opens a chat
 * with that person and starts the game there, the normal way.
 */
const KEY = 'capetown.invite';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GAME_KEY = 'capetown.invite.game';
/** When the link was opened. An invitation nobody signed in for is forgotten after a week. */
const AT_KEY = 'capetown.invite.at';
const KEEP_MS = 7 * 86_400_000;
/** The one-time code of a game invitation. It comes in the link's fragment (after #), which no server is sent. */
const CODE_KEY = 'capetown.invite.code';
const CODE = /^[A-Za-z0-9_-]{22,64}$/;
const forget = () => { localStorage.removeItem(KEY); localStorage.removeItem(GAME_KEY); localStorage.removeItem(AT_KEY); localStorage.removeItem(CODE_KEY); };
const fresh = () => { const at = Number(localStorage.getItem(AT_KEY)); return !at || (Date.now() - at < KEEP_MS && at <= Date.now() + 60_000); };
const stored = () => { const i = localStorage.getItem(KEY); if (i && !fresh()) { forget(); return null; } return i; };
/** The games a link can invite to, with their names. A link with any other id is a plain invitation. */
export const INVITE_GAMES = { chess: 'Chess', checkers: 'Checkers', reversi: 'Reversi', buggies: 'Rally', ahoy: 'Pirates', bomber: 'Bomber', volley: 'Volleyball' } as const;
export type InviteGame = keyof typeof INVITE_GAMES;
/** The games several people play at the same time: their card in the chat is joined, there is no board. */
export const LIVE_INVITES: Partial<Record<InviteGame, { a: string; the: string; ask: string; title: string }>> = {
  buggies: { a: 'a toy car race, Rally', the: 'the race', ask: 'A toy car race?', title: 'Invite to a race' },
  ahoy: { a: 'a battle at sea, Pirates', the: 'the battle', ask: 'A battle at sea?', title: 'Invite to a battle' },
  bomber: { a: 'a game with bombs, Bomber', the: 'the match', ask: 'A game of Bomber?', title: 'Invite to a game of Bomber' },
  volley: { a: 'a match of beach volleyball', the: 'the match', ask: 'A match of beach volleyball?', title: 'Invite to a match' },
};
const isGame = (g: string | null): g is InviteGame => !!g && Object.prototype.hasOwnProperty.call(INVITE_GAMES, g);

export const inviteLink = (userId: string, game?: InviteGame, code?: string) => `${linkOrigin()}/?i=${userId}${game ? `&g=${game}` : ''}${game && code ? `#k=${code}` : ''}`;
export const gameInviteText = (name: string, game: InviteGame) => (game === 'buggies' ? `${name} invites you to a toy car race (Rally) on GateCape. Open the link, sign in, and you are at the starting line.` : game === 'ahoy' ? `${name} invites you to a battle at sea (Pirates) on GateCape. Open the link, sign in, and you are in the harbour.` : game === 'bomber' ? `${name} invites you to a game of Bomber on GateCape. Open the link, sign in, and you are in the maze.` : game === 'volley' ? `${name} invites you to a match of beach volleyball on GateCape. Open the link, sign in, and you are on the beach.` : `${name} invites you to a game of ${INVITE_GAMES[game]} on GateCape. Open the link, sign in, and the board opens.`);
export const inviteText = (name: string) => `${name} invites you to GateCape, an end-to-end encrypted messenger for chats and calls.`;

/** Called at start-up: remembers an invite from the address bar (it must survive sign-in) and cleans the URL. */
export function captureInvite() {
  const p = new URLSearchParams(location.search);
  const i = p.get('i');
  if (!i) return;
  const g = p.get('g');
  if (UUID.test(i)) {
    localStorage.setItem(KEY, i.toLowerCase());
    localStorage.setItem(AT_KEY, String(Date.now()));
    if (isGame(g)) localStorage.setItem(GAME_KEY, g); else localStorage.removeItem(GAME_KEY);
    const k = /^#k=(.+)$/.exec(location.hash)?.[1];
    if (isGame(g) && k && CODE.test(k)) localStorage.setItem(CODE_KEY, k); else localStorage.removeItem(CODE_KEY);
  }
  p.delete('i'); p.delete('g');
  history.replaceState(history.state, '', location.pathname + (p.size ? `?${p}` : '') + (location.hash.startsWith('#k=') ? '' : location.hash));
}

/** The invitation, once: after sign-in the app opens the inviter's profile, or asks about the game they offer. */
export function takeInvite(): { from: string; game?: InviteGame; code?: string } | null {
  const i = stored(), g = localStorage.getItem(GAME_KEY), k = localStorage.getItem(CODE_KEY);
  forget();
  return i ? { from: i, game: isGame(g) ? g : undefined, code: isGame(g) && k && CODE.test(k) ? k : undefined } : null;
}

/** True while an invite waits for sign-in (the home page says so). */
export const hasInvite = () => !!stored();
/** The game of the waiting invitation, if it is one to a game. */
export const invitedGame = (): InviteGame | null => { const g = localStorage.getItem(GAME_KEY); return hasInvite() && isGame(g) ? g : null; };
