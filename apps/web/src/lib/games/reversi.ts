// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Reversi rules, written for CapeTown. 8 x 8 board, four discs in the middle at the start, dark moves first.
 * A move puts one disc on an empty square so that, in at least one of the eight directions, a straight row of
 * the other colour's discs lies between the new disc and another disc of the mover's colour. All discs caught
 * that way, in every direction, turn to the mover's colour. A move that turns nothing is not allowed. Who has
 * no move is skipped and the other player goes again. The game ends when neither can move (a full board at the
 * latest); who has more discs wins, the same number is a draw. Both devices of a game run this on every move.
 *
 * Squares are 0..63, row 0 at the top. Discs: 'b' dark, 'w' light.
 */
export interface Reversi { b: string[]; turn: 'b' | 'w' }

export const reversiStart = (): Reversi => {
  const b = Array<string>(64).fill('');
  b[27] = 'b'; b[36] = 'b'; b[28] = 'w'; b[35] = 'w';
  return { b, turn: 'b' };
};
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const on = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const opp = (t: 'b' | 'w') => (t === 'b' ? 'w' : 'b');

/** The discs a disc of colour `t` on the empty square `sq` would turn. Empty: not a move. */
export function reversiTurns(b: string[], sq: number, t: 'b' | 'w'): number[] {
  if (b[sq]) return [];
  const out: number[] = [], r = sq >> 3, c = sq & 7, o = opp(t);
  for (const [dr, dc] of DIRS) {
    const row: number[] = [];
    let rr = r + dr, cc = c + dc;
    while (on(rr, cc) && b[rr * 8 + cc] === o) { row.push(rr * 8 + cc); rr += dr; cc += dc; }
    if (row.length && on(rr, cc) && b[rr * 8 + cc] === t) out.push(...row);
  }
  return out;
}
const movesOf = (b: string[], t: 'b' | 'w'): number[] => {
  const out: number[] = [];
  for (let i = 0; i < 64; i++) if (!b[i] && reversiTurns(b, i, t).length) out.push(i);
  return out;
};
/** The squares the side to move can play. Empty only when the game is over. */
export const reversiMoves = (s: Reversi): number[] => movesOf(s.b, s.turn);
export const reversiLegal = (s: Reversi, sq: number): boolean => sq >= 0 && sq < 64 && reversiTurns(s.b, sq, s.turn).length > 0;

/**
 * The position after a move. The move is taken as given: check it with reversiLegal first. The turn passes to
 * the other colour if it has a move; otherwise the mover goes again. When neither has one the game is over.
 */
export function reversiApply(s: Reversi, sq: number): Reversi {
  const b = s.b.slice(), t = s.turn, o = opp(t);
  for (const i of reversiTurns(b, sq, t)) b[i] = t;
  b[sq] = t;
  return { b, turn: movesOf(b, o).length || !movesOf(b, t).length ? o : t };
}
/** [dark, light] discs on the board. */
export const reversiCount = (s: Reversi): [number, number] => [s.b.filter((p) => p === 'b').length, s.b.filter((p) => p === 'w').length];
/** True when neither side can move. */
export const reversiEnd = (s: Reversi): boolean => !reversiMoves(s).length;

/** A move as it travels in a message: the number of the square, "19". */
export const reversiText = (sq: number) => String(sq);
export function reversiParse(t: unknown): number | null {
  if (typeof t !== 'string' || !/^\d{1,2}$/.test(t)) return null;
  const sq = Number(t);
  return sq < 64 ? sq : null;
}
