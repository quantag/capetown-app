// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { chessApply, chessEnd, chessLegal, chessParse, chessStart, type Chess } from './chess';
import { checkersApply, checkersEnd, checkersLegal, checkersParse, checkersStart, type Checkers } from './checkers';
import { reversiApply, reversiCount, reversiEnd, reversiLegal, reversiParse, reversiStart, type Reversi } from './reversi';

/**
 * A game between the two people of a 1:1 chat. It lives on one message (the card); every move is one more
 * end-to-end encrypted message that names the card. Each device replays the moves with the rules in this folder
 * and takes a move only when the rules allow it, it is that player's turn and it is the next move in order, so
 * neither side (nor the server, which sees none of it) can cheat a position onto the other's screen.
 */
export type GameKind = 'chess' | 'checkers' | 'reversi';
export const isGameKind = (k: unknown): k is GameKind => k === 'chess' || k === 'checkers' || k === 'reversi';
export const GAME_KINDS: { id: GameKind; name: string; hint: string }[] = [
  { id: 'chess', name: 'Chess', hint: 'The classic game, all rules' },
  { id: 'checkers', name: 'Checkers', hint: 'Captures are mandatory, kings move any distance' },
  { id: 'reversi', name: 'Reversi', hint: 'Catch discs between yours to turn them to your colour' },
];
export const gameName = (k: GameKind) => GAME_KINDS.find((g) => g.id === k)?.name ?? 'Game';
export interface GameOver { why: 'count' | 'mate' | 'stalemate' | 'material' | 'fifty' | 'repeat' | 'stuck' | 'quiet' | 'resign' | 'agreed' | 'limit'; winner?: string }
export interface Game {
  kind: GameKind;
  /**
   * User id of who moves first: white in Chess and Checkers, dark in Reversi (see firstColour). The other person
   * of the chat has the other colour. The field keeps its first name, it travels in messages.
   */
  white: string;
  moves: string[];
  /** User id of who offered a draw. It stands until the other player accepts or declines (or the game ends). */
  offer?: string;
  over?: GameOver;
}
export const MAX_MOVES = 600;

/** The colour of the pieces that move first. */
export const firstColour = (k: GameKind): 'w' | 'b' => (k === 'reversi' ? 'b' : 'w');

export type Position = { kind: 'chess'; s: Chess } | { kind: 'checkers'; s: Checkers } | { kind: 'reversi'; s: Reversi };
export function replay(kind: GameKind, moves: string[]): Position {
  if (kind === 'chess') { let s = chessStart(); for (const t of moves) s = chessApply(s, chessParse(t)!); return { kind, s }; }
  if (kind === 'reversi') { let s = reversiStart(); for (const t of moves) s = reversiApply(s, reversiParse(t)!); return { kind, s }; }
  let s = checkersStart(); for (const t of moves) s = checkersApply(s, checkersParse(t)!); return { kind, s };
}
/** Is `text` a legal next move in this game? */
export function legalNext(g: Game, text: string): boolean {
  const p = replay(g.kind, g.moves);
  if (p.kind === 'chess') { const m = chessParse(text); return !!m && chessLegal(p.s, m); }
  if (p.kind === 'reversi') { const m = reversiParse(text); return m !== null && reversiLegal(p.s, m); }
  const m = checkersParse(text); return !!m && checkersLegal(p.s, m);
}
/** After a move: has the game ended by the rules? `black` is the other player's user id. */
export function endAfter(g: Game, black: string): GameOver | undefined {
  const p = replay(g.kind, g.moves);
  if (p.kind === 'reversi') {
    if (!reversiEnd(p.s)) return undefined;
    const [dark, light] = reversiCount(p.s);
    return dark === light ? { why: 'count' } : { why: 'count', winner: dark > light ? g.white : black };
  }
  const toMove = p.s.turn === 'w' ? g.white : black, other = p.s.turn === 'w' ? black : g.white;
  const e = p.kind === 'chess' ? chessEnd(p.s) : checkersEnd(p.s);
  if (!e) return g.moves.length >= MAX_MOVES ? { why: 'limit' } : undefined;
  if (e === 'mate' || e === 'stuck') return { why: e, winner: other };
  void toMove;
  return { why: e };
}
/** User id of who moves next. In Reversi a player with no move is skipped, so the position decides, not the count. */
export function toMove(g: Game, black: string): string {
  if (g.kind === 'reversi') return replay(g.kind, g.moves).s.turn === 'b' ? g.white : black;
  return g.moves.length % 2 === 0 ? g.white : black;
}
/** User id of who made the last move, if there is one. */
export const lastMover = (g: Game, black: string): string | undefined => (g.moves.length ? toMove({ ...g, moves: g.moves.slice(0, -1) }, black) : undefined);
export const END_TEXT: Record<GameOver['why'], string> = {
  count: 'more discs',
  mate: 'checkmate', stalemate: 'stalemate, a draw', material: 'not enough pieces to win, a draw', fifty: 'fifty moves without progress, a draw',
  repeat: 'the same position three times, a draw', stuck: 'no moves left', quiet: 'kings only and no capture for 15 moves, a draw', resign: 'resignation', agreed: 'a draw by agreement', limit: 'the limit of 300 moves each, a draw',
};
