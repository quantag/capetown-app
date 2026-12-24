// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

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
const forget = () => { localStorage.removeItem(KEY); localStorage.removeItem(GAME_KEY); localStorage.removeItem(AT_KEY); };
const fresh = () => { const at = Number(localStorage.getItem(AT_KEY)); return !at || (Date.now() - at < KEEP_MS && at <= Date.now() + 60_000); };
const stored = () => { const i = localStorage.getItem(KEY); if (i && !fresh()) { forget(); return null; } return i; };
/** The games a link can invite to, with their names. A link with any other id is a plain invitation. */
export const INVITE_GAMES = { chess: 'Chess', checkers: 'Checkers', reversi: 'Reversi' } as const;
export type InviteGame = keyof typeof INVITE_GAMES;
const isGame = (g: string | null): g is InviteGame => !!g && Object.prototype.hasOwnProperty.call(INVITE_GAMES, g);

export const inviteLink = (userId: string, game?: InviteGame) => `${location.origin}/?i=${userId}${game ? `&g=${game}` : ''}`;
export const gameInviteText = (name: string, game: InviteGame) => `${name} invites you to a game of ${INVITE_GAMES[game]} on CapeTown. Open the link, sign in, and the board opens.`;
export const inviteText = (name: string) => `${name} invites you to CapeTown, an end-to-end encrypted messenger for chats and calls.`;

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
  }
  p.delete('i'); p.delete('g');
  history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '') + location.hash);
}

/** The invitation, once: after sign-in the app opens the inviter's profile, or asks about the game they offer. */
export function takeInvite(): { from: string; game?: InviteGame } | null {
  const i = stored(), g = localStorage.getItem(GAME_KEY);
  forget();
  return i ? { from: i, game: isGame(g) ? g : undefined } : null;
}

/** True while an invite waits for sign-in (the home page says so). */
export const hasInvite = () => !!stored();
/** The game of the waiting invitation, if it is one to a game. */
export const invitedGame = (): InviteGame | null => { const g = localStorage.getItem(GAME_KEY); return hasInvite() && isGame(g) ? g : null; };
