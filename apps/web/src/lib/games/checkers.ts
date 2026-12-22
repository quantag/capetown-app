// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Checkers rules, written for CapeTown. 8 x 8 board, white moves first. A man moves one square forward and
 * captures forward and backward. A king moves and captures along a diagonal at any distance. Capturing is
 * mandatory and a capture is carried on as long as one is possible; the player picks among the possible ones.
 * Captured pieces leave the board after the whole move and none can be jumped twice. A man that reaches the far
 * row while capturing goes on as a king. Who cannot move loses. Thirty half-moves of kings only, with no
 * capture, are a draw. Both devices of a game run this on every move.
 *
 * Squares are 0..63, row 0 at the top (black's side). Pieces: 'w' 'b' men, 'W' 'B' kings.
 */
export interface Checkers { b: string[]; turn: 'w' | 'b'; quiet: number }
/** A move is the squares the piece stands on, from the first to the last. */
export type CheckersMove = number[];

export const checkersStart = (): Checkers => {
  const b = Array<string>(64).fill('');
  for (let i = 0; i < 64; i++) { const r = i >> 3; if (((r + (i & 7)) & 1) === 1) b[i] = r < 3 ? 'b' : r > 4 ? 'w' : ''; }
  return { b, turn: 'w', quiet: 0 };
};
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const on = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const side = (p: string) => (p ? (p.toLowerCase() as 'w' | 'b') : '');
const lastRow = (t: 'w' | 'b') => (t === 'w' ? 0 : 7);

/** Every complete capture of the piece on `from`. */
function captures(s: Checkers, from: number): CheckersMove[] {
  const out: CheckersMove[] = [], { b, turn } = s;
  const free = (i: number) => !b[i] || i === from;
  /** One more jump from `pos`: [square jumped over, landing squares]. */
  const jumps = (pos: number, king: boolean, taken: Set<number>): [number, number[]][] => {
    const res: [number, number[]][] = [], r = pos >> 3, c = pos & 7;
    for (const [dr, dc] of DIRS) {
      let rr = r + dr, cc = c + dc;
      if (king) while (on(rr, cc) && free(rr * 8 + cc)) { rr += dr; cc += dc; }
      if (!on(rr, cc)) continue;
      const over = rr * 8 + cc;
      if (free(over) || side(b[over]) === turn || taken.has(over)) continue;
      const lands: number[] = [];
      rr += dr; cc += dc;
      while (on(rr, cc) && free(rr * 8 + cc)) { lands.push(rr * 8 + cc); if (!king) break; rr += dr; cc += dc; }
      if (lands.length) res.push([over, lands]);
    }
    return res;
  };
  const walk = (path: number[], king: boolean, taken: Set<number>) => {
    const pos = path[path.length - 1];
    let any = false;
    for (const [over, lands] of jumps(pos, king, taken)) {
      const t2 = new Set(taken).add(over);
      const kingAt = (l: number) => king || (l >> 3) === lastRow(turn);
      // A king must land where the capture can go on, if such a square exists.
      const goOn = lands.filter((l) => jumps(l, kingAt(l), t2).length > 0);
      for (const l of goOn.length ? goOn : lands) { any = true; walk([...path, l], kingAt(l), t2); }
    }
    if (!any && path.length > 1) out.push(path);
  };
  walk([from], b[from] === b[from].toUpperCase(), new Set());
  return out;
}

export function checkersMoves(s: Checkers): CheckersMove[] {
  const { b, turn } = s;
  const own = b.map((p, i) => (side(p) === turn ? i : -1)).filter((i) => i >= 0);
  const caps = own.flatMap((i) => captures(s, i));
  if (caps.length) return caps;
  const out: CheckersMove[] = [];
  for (const i of own) {
    const king = b[i] === b[i].toUpperCase(), r = i >> 3, c = i & 7;
    for (const [dr, dc] of DIRS) {
      if (!king && dr !== (turn === 'w' ? -1 : 1)) continue;
      let rr = r + dr, cc = c + dc;
      while (on(rr, cc) && !b[rr * 8 + cc]) { out.push([i, rr * 8 + cc]); if (!king) break; rr += dr; cc += dc; }
    }
  }
  return out;
}
export const checkersLegal = (s: Checkers, m: CheckersMove): boolean => checkersMoves(s).some((x) => x.length === m.length && x.every((v, i) => v === m[i]));

/** The position after a move. The move is taken as given: check it with checkersLegal first. */
export function checkersApply(s: Checkers, m: CheckersMove): Checkers {
  const b = s.b.slice(), t = s.turn;
  let p = b[m[0]], took = false;
  const wasMan = p === p.toLowerCase();
  b[m[0]] = '';
  for (let i = 1; i < m.length; i++) {
    const dr = Math.sign((m[i] >> 3) - (m[i - 1] >> 3)), dc = Math.sign((m[i] & 7) - (m[i - 1] & 7));
    for (let q = m[i - 1] + dr * 8 + dc; q !== m[i]; q += dr * 8 + dc) if (b[q]) { b[q] = ''; took = true; }
    if ((m[i] >> 3) === lastRow(t)) p = p.toUpperCase();
  }
  b[m[m.length - 1]] = p;
  return { b, turn: t === 'w' ? 'b' : 'w', quiet: took || wasMan ? 0 : s.quiet + 1 };
}
export type CheckersEnd = 'stuck' | 'quiet' | null;
/** 'stuck': the side to move has no move and lost. */
export const checkersEnd = (s: Checkers): CheckersEnd => (!checkersMoves(s).length ? 'stuck' : s.quiet >= 30 ? 'quiet' : null);

/** A move as it travels in a message: square numbers joined by dashes, "41-34" or "41-27-13". */
export const checkersText = (m: CheckersMove) => m.join('-');
export function checkersParse(t: unknown): CheckersMove | null {
  if (typeof t !== 'string' || !/^\d{1,2}(-\d{1,2}){1,12}$/.test(t)) return null;
  const m = t.split('-').map(Number);
  return m.every((v) => v >= 0 && v < 64) ? m : null;
}
