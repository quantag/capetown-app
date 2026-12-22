// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Chess rules, written for CapeTown: legal moves with check, castling, en passant and promotion; mate, stalemate
 * and the plain draws (bare kings and one minor piece, fifty moves, the same position three times). Both devices
 * of a game run this on every move, so a move the rules do not allow is never shown.
 *
 * Squares are 0..63, a8 = 0, h1 = 63. Pieces are letters: upper case white, lower case black.
 */
export interface Chess {
  b: string[];
  /** Whose move: 'w' or 'b'. */
  turn: 'w' | 'b';
  /** Castling still allowed: any of K Q k q. */
  castle: string;
  /** The square a pawn just jumped over, or -1. */
  ep: number;
  /** Half-moves since a capture or pawn move. */
  half: number;
  /** How often each position came up. */
  seen: Record<string, number>;
}
export interface ChessMove { from: number; to: number; promo?: 'q' | 'r' | 'b' | 'n' }

export const chessStart = (): Chess => {
  const b = [...'rnbqkbnr', ...'pppppppp', ...Array(32).fill(''), ...'PPPPPPPP', ...'RNBQKBNR'];
  const s: Chess = { b, turn: 'w', castle: 'KQkq', ep: -1, half: 0, seen: {} };
  s.seen[key(s)] = 1;
  return s;
};
const key = (s: Chess) => `${s.b.map((p) => p || '.').join('')}${s.turn}${s.castle}${s.ep}`;
const white = (p: string) => p !== '' && p === p.toUpperCase();
const mine = (p: string, t: 'w' | 'b') => p !== '' && white(p) === (t === 'w');
const col = (i: number) => i & 7, row = (i: number) => i >> 3;
const on = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], LINE = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** Is square `sq` attacked by the side `by`? */
function attacked(b: string[], sq: number, by: 'w' | 'b'): boolean {
  const r = row(sq), c = col(sq);
  const is = (rr: number, cc: number, kinds: string) => on(rr, cc) && mine(b[rr * 8 + cc], by) && kinds.includes(b[rr * 8 + cc].toLowerCase());
  const pr = by === 'w' ? r + 1 : r - 1; // a white pawn attacks upwards, so it stands one row below
  if (is(pr, c - 1, 'p') || is(pr, c + 1, 'p')) return true;
  for (const [dr, dc] of KNIGHT) if (is(r + dr, c + dc, 'n')) return true;
  for (const [dr, dc] of [...DIAG, ...LINE]) if (is(r + dr, c + dc, 'k')) return true;
  for (const [dirs, kinds] of [[DIAG, 'bq'], [LINE, 'rq']] as const) {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (on(rr, cc)) {
        const p = b[rr * 8 + cc];
        if (p) { if (mine(p, by) && kinds.includes(p.toLowerCase())) return true; break; }
        rr += dr; cc += dc;
      }
    }
  }
  return false;
}
export const inCheck = (s: Chess, side: 'w' | 'b' = s.turn): boolean => {
  const k = s.b.indexOf(side === 'w' ? 'K' : 'k');
  return k >= 0 && attacked(s.b, k, side === 'w' ? 'b' : 'w');
};

function pseudo(s: Chess): ChessMove[] {
  const out: ChessMove[] = [], { b, turn } = s;
  const add = (from: number, to: number) => {
    if ((b[from] === 'P' && row(to) === 0) || (b[from] === 'p' && row(to) === 7)) for (const promo of ['q', 'r', 'b', 'n'] as const) out.push({ from, to, promo });
    else out.push({ from, to });
  };
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!mine(p, turn)) continue;
    const r = row(i), c = col(i), k = p.toLowerCase();
    if (k === 'p') {
      const d = turn === 'w' ? -1 : 1, home = turn === 'w' ? 6 : 1;
      if (on(r + d, c) && !b[(r + d) * 8 + c]) {
        add(i, (r + d) * 8 + c);
        if (r === home && !b[(r + 2 * d) * 8 + c]) add(i, (r + 2 * d) * 8 + c);
      }
      for (const dc of [-1, 1]) {
        if (!on(r + d, c + dc)) continue;
        const t = (r + d) * 8 + c + dc;
        if ((b[t] && !mine(b[t], turn)) || t === s.ep) add(i, t);
      }
    } else if (k === 'n' || k === 'k') {
      for (const [dr, dc] of k === 'n' ? KNIGHT : [...DIAG, ...LINE]) {
        if (on(r + dr, c + dc) && !mine(b[(r + dr) * 8 + c + dc], turn)) add(i, (r + dr) * 8 + c + dc);
      }
      if (k === 'k') {
        const them = turn === 'w' ? 'b' : 'w', home = turn === 'w' ? 60 : 4;
        if (i === home && !attacked(b, i, them)) {
          const [ks, qs] = turn === 'w' ? ['K', 'Q'] : ['k', 'q'], rook = turn === 'w' ? 'R' : 'r';
          if (s.castle.includes(ks) && b[i + 3] === rook && !b[i + 1] && !b[i + 2] && !attacked(b, i + 1, them)) add(i, i + 2);
          if (s.castle.includes(qs) && b[i - 4] === rook && !b[i - 1] && !b[i - 2] && !b[i - 3] && !attacked(b, i - 1, them)) add(i, i - 2);
        }
      }
    } else {
      for (const [dr, dc] of k === 'b' ? DIAG : k === 'r' ? LINE : [...DIAG, ...LINE]) {
        let rr = r + dr, cc = c + dc;
        while (on(rr, cc)) {
          const t = rr * 8 + cc;
          if (mine(b[t], turn)) break;
          add(i, t);
          if (b[t]) break;
          rr += dr; cc += dc;
        }
      }
    }
  }
  return out;
}

/** The position after a move. The move is taken as given: check it with chessLegal first. */
export function chessApply(s: Chess, m: ChessMove, track = true): Chess {
  const b = s.b.slice(), p = b[m.from], k = p.toLowerCase(), t = s.turn;
  let ep = -1, half = s.half + 1, castle = s.castle;
  if (k === 'p' || b[m.to]) half = 0;
  if (k === 'p' && m.to === s.ep) b[m.to + (t === 'w' ? 8 : -8)] = '';
  if (k === 'p' && Math.abs(m.to - m.from) === 16) ep = (m.to + m.from) / 2;
  if (k === 'k' && Math.abs(m.to - m.from) === 2) {
    if (m.to > m.from) { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = ''; } else { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = ''; }
  }
  b[m.to] = m.promo ? (t === 'w' ? m.promo.toUpperCase() : m.promo) : p;
  b[m.from] = '';
  if (k === 'k') castle = castle.replace(t === 'w' ? /[KQ]/g : /[kq]/g, '');
  for (const [sq, right] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']] as const) if (m.from === sq || m.to === sq) castle = castle.replace(right, '');
  const n: Chess = { b, turn: t === 'w' ? 'b' : 'w', castle, ep, half, seen: s.seen };
  if (track) { n.seen = { ...s.seen }; const kk = key(n); n.seen[kk] = (n.seen[kk] ?? 0) + 1; }
  return n;
}
export function chessMoves(s: Chess): ChessMove[] {
  return pseudo(s).filter((m) => !inCheck(chessApply(s, m, false), s.turn));
}
export const chessLegal = (s: Chess, m: ChessMove): boolean =>
  chessMoves(s).some((x) => x.from === m.from && x.to === m.to && (x.promo ?? '') === (m.promo ?? ''));

export type ChessEnd = 'mate' | 'stalemate' | 'material' | 'fifty' | 'repeat' | null;
/** How the game stands for the side to move: mate means that side lost. */
export function chessEnd(s: Chess): ChessEnd {
  if (!chessMoves(s).length) return inCheck(s) ? 'mate' : 'stalemate';
  const rest = s.b.filter((p) => p && p.toLowerCase() !== 'k').map((p) => p.toLowerCase());
  if (!rest.length || (rest.length === 1 && 'bn'.includes(rest[0]))) return 'material';
  if (s.half >= 100) return 'fifty';
  if ((s.seen[key(s)] ?? 0) >= 3) return 'repeat';
  return null;
}

const FILES = 'abcdefgh';
export const sqName = (i: number) => `${FILES[col(i)]}${8 - row(i)}`;
/** A move as it travels in a message: "e2e4", "e7e8q". */
export const chessText = (m: ChessMove) => `${sqName(m.from)}${sqName(m.to)}${m.promo ?? ''}`;
export function chessParse(t: unknown): ChessMove | null {
  if (typeof t !== 'string') return null;
  const x = /^([a-h])([1-8])([a-h])([1-8])([qrbn])?$/.exec(t);
  if (!x) return null;
  const sq = (f: string, r: string) => (8 - Number(r)) * 8 + FILES.indexOf(f);
  return { from: sq(x[1], x[2]), to: sq(x[3], x[4]), ...(x[5] ? { promo: x[5] as ChessMove['promo'] } : {}) };
}
/** A position from the usual one-line form (only the first four fields are read). For tests. */
export function chessFromFen(fen: string): Chess {
  const [rows, turn, castle, ep] = fen.split(' ');
  const b: string[] = [];
  for (const ch of rows.replace(/\//g, '')) { if (/\d/.test(ch)) b.push(...Array(Number(ch)).fill('')); else b.push(ch); }
  const s: Chess = { b, turn: turn as 'w' | 'b', castle: castle === '-' ? '' : castle, ep: ep && ep !== '-' ? (8 - Number(ep[1])) * 8 + FILES.indexOf(ep[0]) : -1, half: 0, seen: {} };
  s.seen[key(s)] = 1;
  return s;
}
