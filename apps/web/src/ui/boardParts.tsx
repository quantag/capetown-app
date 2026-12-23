// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, type ReactNode } from 'react';
import { replay, type Game, type GameKind } from '../lib/games';
import { inCheck } from '../lib/games/chess';
import { sfx } from '../lib/gameSound';

// What the two board windows share: the one inside a chat (GameBoard.tsx) and the one for two people at one device
// on the public games pages (LocalBoard.tsx). Nothing here knows about accounts or messages.

/**
 * Chess pieces are our own drawings (plain shapes on a 40 by 40 grid), the same on every device, filled in our two
 * colours; checkers and reversi pieces are CSS discs.
 */
const BASE = <path d="M9.500 35.500h21v-3.200a1.500 1.500 0 0 0-1.500-1.500h-18a1.500 1.500 0 0 0-1.500 1.500z" />;
const SHAPE: Record<string, ReactNode> = {
  p: <><path d="M14 30.800c.3-6.300 3-8.800 4-12.300h4c1 3.500 3.700 6 4 12.300z" /><circle cx="20" cy="13" r="5.300" />{BASE}</>,
  r: <><path d="M11.500 7h4v3.200h2.800V7h3.400v3.200h2.800V7h4v7.500l-3 2.800v9.200l2.500 4.300h-16l2.500-4.300v-9.200l-3-2.800z" />{BASE}</>,
  b: <><path d="M20 7c4.300 3.900 6.300 7.400 6.300 10.300 0 2.600-1.500 4.400-2.800 5.400l2 8.100h-11l2-8.100c-1.300-1-2.800-2.800-2.800-5.400C13.700 14.400 15.700 10.900 20 7z" /><circle cx="20" cy="5.200" r="2.100" /><path d="M22 11.500l-3.600 5.400" fill="none" />{BASE}</>,
  n: <><path d="M12.500 30.800c-.2-7.200 1.800-10.400 5.700-13.300l-4.900 1.200-2.100-3 6.600-6.900 1.300-4 2.700 3.400c5.300 2 8 6.900 8 13.600v9z" /><circle cx="18.300" cy="11.800" r="1" />{BASE}</>,
  q: <><path d="M9 11.500l4.200 13.300-.9 6h15.400l-.9-6L31 11.500l-5.300 6.600L24 8.500l-4 8.700-4-8.700-1.700 9.600z" /><circle cx="9" cy="10.300" r="2" /><circle cx="15.800" cy="7.300" r="2" /><circle cx="24.200" cy="7.300" r="2" /><circle cx="31" cy="10.300" r="2" />{BASE}</>,
  k: <><path d="M20 3.500v7.200M17 6.500h6" fill="none" /><path d="M12.700 30.800c-3.300-5.600-5-10.300-1.700-13.500 3-2.900 7.100-1.200 9 2 1.900-3.200 6-4.900 9-2 3.300 3.200 1.600 7.900-1.700 13.500z" />{BASE}</>,
};
/** One chess piece: `p` is its letter (k q r b n p), `white` its colour. */
export function Piece({ p, white }: { p: string; white: boolean }) {
  return <svg className={`pc ${white ? 'w' : 'b'}`} viewBox="0 0 40 40" aria-hidden="true">{SHAPE[p]}</svg>;
}
export const PIECE_NAME: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
/** What the two colours are called in a game: Reversi has dark and light discs, and dark moves first. */
export const colourName = (k: GameKind, c: 'w' | 'b') => (k === 'reversi' ? (c === 'b' ? 'dark' : 'light') : c === 'w' ? 'white' : 'black');
/** Squares strictly between two squares of one diagonal. */
export function between(a: number, b: number): number[] {
  const dr = Math.sign((b >> 3) - (a >> 3)), dc = Math.sign((b & 7) - (a & 7)), out: number[] = [];
  for (let q = a + dr * 8 + dc; q !== b && q >= 0 && q < 64; q += dr * 8 + dc) out.push(q);
  return out;
}

/**
 * The sounds of a board for two: one for every new move (a capture, a check and turned discs each sound their own
 * way), one for a move taken back, one for the end. Opening a board is silent. `me` is the user id of the person
 * at this device when the game is played in a chat: a lost game then ends on the falling notes.
 */
export function useBoardSound(g: Game | null | undefined, me?: string) {
  const seen = useRef<{ n: number; over: boolean } | null>(null);
  const n = g?.moves.length, over = !!g?.over;
  useEffect(() => {
    if (!g || n === undefined) return;
    const was = seen.current;
    seen.current = { n, over };
    if (!was) return;
    if (over && !was.over) { sfx(me && g.over?.winner && g.over.winner !== me ? 'over' : 'win'); return; }
    if (n < was.n) { sfx(n ? 'undo' : 'start'); return; }
    if (n === was.n) return;
    if (g.kind === 'reversi') { sfx('flip'); return; }
    const now = replay(g.kind, g.moves), before = replay(g.kind, g.moves.slice(0, -1));
    const count = (b: string[]) => b.reduce((k, p) => k + (p ? 1 : 0), 0);
    if (now.kind === 'chess' && inCheck(now.s)) sfx('check');
    else sfx(count(now.s.b) < count(before.s.b) ? 'take' : 'place');
  }, [n, over]);
}
