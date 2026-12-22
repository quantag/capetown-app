// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { chessApply, chessEnd, chessLegal, chessParse, chessStart, type Chess } from './chess';
import { checkersApply, checkersEnd, checkersLegal, checkersParse, checkersStart, type Checkers } from './checkers';

/**
 * A game between the two people of a 1:1 chat. It lives on one message (the card); every move is one more
 * end-to-end encrypted message that names the card. Each device replays the moves with the rules in this folder
 * and takes a move only when the rules allow it, it is that player's turn and it is the next move in order, so
 * neither side (nor the server, which sees none of it) can cheat a position onto the other's screen.
 */
export type GameKind = 'chess' | 'checkers';
export const GAME_KINDS: { id: GameKind; name: string; hint: string }[] = [
  { id: 'chess', name: 'Chess', hint: 'The classic game, all rules' },
  { id: 'checkers', name: 'Checkers', hint: 'Captures are mandatory, kings move any distance' },
];
export const gameName = (k: GameKind) => GAME_KINDS.find((g) => g.id === k)?.name ?? 'Game';
export interface GameOver { why: 'mate' | 'stalemate' | 'material' | 'fifty' | 'repeat' | 'stuck' | 'quiet' | 'resign' | 'agreed' | 'limit'; winner?: string }
export interface Game {
  kind: GameKind;
  /** User id of who plays white (and moves first). The other person of the chat plays black. */
  white: string;
  moves: string[];
  /** User id of who offered a draw. It stands until the other player accepts or declines (or the game ends). */
  offer?: string;
  over?: GameOver;
}
export const MAX_MOVES = 600;

export type Position = { kind: 'chess'; s: Chess } | { kind: 'checkers'; s: Checkers };
export function replay(kind: GameKind, moves: string[]): Position {
  if (kind === 'chess') { let s = chessStart(); for (const t of moves) s = chessApply(s, chessParse(t)!); return { kind, s }; }
  let s = checkersStart(); for (const t of moves) s = checkersApply(s, checkersParse(t)!); return { kind, s };
}
/** Is `text` a legal next move in this game? */
export function legalNext(g: Game, text: string): boolean {
  const p = replay(g.kind, g.moves);
  if (p.kind === 'chess') { const m = chessParse(text); return !!m && chessLegal(p.s, m); }
  const m = checkersParse(text); return !!m && checkersLegal(p.s, m);
}
/** After a move: has the game ended by the rules? `black` is the other player's user id. */
export function endAfter(g: Game, black: string): GameOver | undefined {
  const p = replay(g.kind, g.moves);
  const toMove = p.s.turn === 'w' ? g.white : black, other = p.s.turn === 'w' ? black : g.white;
  const e = p.kind === 'chess' ? chessEnd(p.s) : checkersEnd(p.s);
  if (!e) return g.moves.length >= MAX_MOVES ? { why: 'limit' } : undefined;
  if (e === 'mate' || e === 'stuck') return { why: e, winner: other };
  void toMove;
  return { why: e };
}
/** User id of who moves next. */
export const toMove = (g: Game, black: string) => (g.moves.length % 2 === 0 ? g.white : black);
export const END_TEXT: Record<GameOver['why'], string> = {
  mate: 'checkmate', stalemate: 'stalemate, a draw', material: 'not enough pieces to win, a draw', fifty: 'fifty moves without progress, a draw',
  repeat: 'the same position three times, a draw', stuck: 'no moves left', quiet: 'kings only and no capture for 15 moves, a draw', resign: 'resignation', agreed: 'a draw by agreement', limit: 'the limit of 300 moves each, a draw',
};
