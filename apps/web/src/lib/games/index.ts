// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { chessApply, chessEnd, chessLegal, chessParse, chessStart, type Chess } from './chess';
import { checkersApply, checkersEnd, checkersLegal, checkersParse, checkersStart, type Checkers } from './checkers';
import { netLegal, netNow, netSeed } from './salvoNet';
import { reversiApply, reversiCount, reversiEnd, reversiLegal, reversiParse, reversiStart, type Reversi } from './reversi';

/**
 * A game between the two people of a 1:1 chat. It lives on one message (the card); every move is one more
 * end-to-end encrypted message that names the card. Each device replays the moves with the rules in this folder
 * and takes a move only when the rules allow it, it is that player's turn and it is the next move in order, so
 * neither side (nor the server, which sees none of it) can cheat a position onto the other's screen.
 */
export type GameKind = 'chess' | 'checkers' | 'reversi' | 'salvo';
export const isGameKind = (k: unknown): k is GameKind => k === 'chess' || k === 'checkers' || k === 'reversi' || k === 'salvo';
/**
 * Salvo is the one game here that is not a board: a turn of it is a shot, and a move carries what the shot did
 * (lib/games/salvoNet.ts). It has its own window (ui/SalvoNet.tsx) and is started from the Salvo game, so it is
 * not in the list of board games below; `replay` and the other board functions are never asked about it.
 */
export const GAME_KINDS: { id: GameKind; name: string; hint: string }[] = [
  { id: 'chess', name: 'Chess', hint: 'The classic game, all rules' },
  { id: 'checkers', name: 'Checkers', hint: 'Captures are mandatory, kings move any distance' },
  { id: 'reversi', name: 'Reversi', hint: 'Catch discs between yours to turn them to your colour' },
];
export const gameName = (k: GameKind) => (k === 'salvo' ? 'Artillery' : GAME_KINDS.find((g) => g.id === k)?.name ?? 'Game');
export interface GameOver { why: 'out' | 'double' | 'left' | 'count' | 'mate' | 'stalemate' | 'material' | 'fifty' | 'repeat' | 'stuck' | 'quiet' | 'resign' | 'agreed' | 'limit'; winner?: string }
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
  /**
   * The newest game of this chat that the starter's device knew when it started this one ('' for none), and the
   * starter's clock at that moment. Both come with the card and never change, so every device reads the same
   * pair. Two games of one chat with the same `prev` were started without knowing of each other: only the earlier
   * one counts (engine.settleDoubles). Cards from before 1.84 have neither.
   */
  prev?: string;
  t?: number;
  /**
   * How long each move was thought over, in milliseconds, one number per move, and the time of the last move
   * (`last`). In a chat a move's time is the clock of the device that made it, sent with the move; at one device
   * only the time the board was open counts. A game that began before 1.96 has zeros for its earlier moves.
   */
  spent?: number[];
  last?: number;
  /** When this device last saw a step in the game (its own clock; kept on the device only). */
  touched?: number;
}
/** Two games started at once count as doubles only if their starting times are no further apart than this. */
export const DOUBLE_WINDOW = 24 * 3_600_000;
/** After this long with no step from the player who is to move, the other may call the game off. */
export const LEFT_AFTER = 3 * 86_400_000;
export const MAX_MOVES = 600;

/** The colour of the pieces that move first. */
export const firstColour = (k: GameKind): 'w' | 'b' => (k === 'reversi' ? 'b' : 'w');

export type Position = { kind: 'chess'; s: Chess } | { kind: 'checkers'; s: Checkers } | { kind: 'reversi'; s: Reversi };
export function replay(kind: GameKind, moves: string[]): Position {
  if (kind === 'salvo') throw new Error('Artillery keeps no board');
  if (kind === 'chess') { let s = chessStart(); for (const t of moves) s = chessApply(s, chessParse(t)!); return { kind, s }; }
  if (kind === 'reversi') { let s = reversiStart(); for (const t of moves) s = reversiApply(s, reversiParse(t)!); return { kind, s }; }
  let s = checkersStart(); for (const t of moves) s = checkersApply(s, checkersParse(t)!); return { kind, s };
}
/**
 * What each colour has taken so far in Chess or Checkers, in the order it happened: `w` is what white took (black
 * pieces), `b` what black took. Chess pieces are their small letters (q r b n p); in Checkers 'm' is a man and
 * 'k' a king. Reversi takes nothing off the board.
 */
export function takenBy(kind: GameKind, moves: string[]): { w: string[]; b: string[] } {
  const out = { w: [] as string[], b: [] as string[] };
  if (kind === 'chess') {
    let s = chessStart();
    for (const t of moves) {
      const m = chessParse(t)!;
      const hit = s.b[m.to] ? s.b[m.to].toLowerCase() : s.b[m.from].toLowerCase() === 'p' && m.to === s.ep ? 'p' : '';
      if (hit) out[s.turn].push(hit);
      s = chessApply(s, m, false);
    }
  } else if (kind === 'checkers') {
    let s = checkersStart();
    for (const t of moves) {
      const n = checkersApply(s, checkersParse(t)!);
      s.b.forEach((p, i) => { if (p && p.toLowerCase() !== s.turn && n.b[i] !== p) out[s.turn].push(p === p.toUpperCase() ? 'k' : 'm'); });
      s = n;
    }
  }
  return out;
}
/** Is `text` a legal next move in this game? */
export function legalNext(g: Game, text: string): boolean {
  if (g.kind === 'salvo') return netLegal(netSeed(g), g.moves, text);
  const p = replay(g.kind, g.moves);
  if (p.kind === 'chess') { const m = chessParse(text); return !!m && chessLegal(p.s, m); }
  if (p.kind === 'reversi') { const m = reversiParse(text); return m !== null && reversiLegal(p.s, m); }
  const m = checkersParse(text); return !!m && checkersLegal(p.s, m);
}
/** After a move: has the game ended by the rules? `black` is the other player's user id. */
export function endAfter(g: Game, black: string): GameOver | undefined {
  if (g.kind === 'salvo') {
    const w = netNow(netSeed(g), g.moves).winner;
    return w === undefined ? (g.moves.length >= MAX_MOVES ? { why: 'limit' } : undefined) : w === -1 ? { why: 'out' } : { why: 'out', winner: w === 0 ? g.white : black };
  }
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
  out: 'knockout', double: 'two games started at once', left: 'called off',
  count: 'more discs',
  mate: 'checkmate', stalemate: 'stalemate, a draw', material: 'not enough pieces to win, a draw', fifty: 'fifty moves without progress, a draw',
  repeat: 'the same position three times, a draw', stuck: 'no moves left', quiet: 'kings only and no capture for 15 moves, a draw', resign: 'resignation', agreed: 'a draw by agreement', limit: 'the limit of 300 moves each, a draw',
};

/**
 * How long white and black have thought so far, in milliseconds, in a game where the two take turns (Chess,
 * Checkers). Nothing if the game keeps no times.
 */
export function thought(g: Game): { w: number; b: number } | null {
  if (!g.spent || g.spent.length !== g.moves.length) return null;
  const out = { w: 0, b: 0 };
  g.spent.forEach((ms, i) => { out[i % 2 ? 'b' : 'w'] += ms; });
  return out;
}
/** A stretch of time for a clock: 0:07, 12:40, 1:05:09, and from a day on "2d 3h". */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => String(n).padStart(2, '0');
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`;
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
