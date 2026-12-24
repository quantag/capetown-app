// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { clockText, replay, takenBy, type Game, type GameKind, type Position } from '../lib/games';
import { chessParse, inCheck, type ChessMove } from '../lib/games/chess';
import { checkersParse } from '../lib/games/checkers';
import { sfx } from '../lib/gameSound';

// What the two board windows share: the one inside a chat (GameBoard.tsx) and the one for two people at one device
// on the public games pages (LocalBoard.tsx). Nothing here knows about accounts or messages.

/**
 * Chess pieces are our own drawings (plain shapes on a 40 by 40 grid), the same on every device, filled in our two
 * colours; checkers and reversi pieces are CSS discs.
 */
/** A pair of round eyes for a piece, so that the chess set is of the same folk as the other games. */
const eyes = (x1: number, x2: number, y: number, r = 1.9) => (
  <g className="pceyes">{[x1, x2].map((x, i) => <g key={i}><circle cx={x} cy={y} r={r} style={{ fill: '#fff', stroke: '#1b1410', strokeWidth: 0.7 }} /><circle cx={x} cy={y + r * 0.2} r={r * 0.5} style={{ fill: '#1b1410', stroke: 'none' }} /></g>)}</g>
);
const BASE = <path d="M9.500 35.500h21v-3.200a1.500 1.500 0 0 0-1.500-1.500h-18a1.500 1.500 0 0 0-1.500 1.500z" />;
const SHAPE: Record<string, ReactNode> = {
  p: <><path d="M14 30.800c.3-6.300 3-8.800 4-12.300h4c1 3.500 3.700 6 4 12.300z" /><circle cx="20" cy="13" r="5.300" />{eyes(17.7, 22.3, 12.6)}{BASE}</>,
  r: <><path d="M11.500 7h4v3.200h2.800V7h3.400v3.200h2.800V7h4v7.500l-3 2.800v9.200l2.500 4.300h-16l2.500-4.300v-9.200l-3-2.800z" />{eyes(17.4, 22.6, 13.8)}{BASE}</>,
  b: <><path d="M20 7c4.300 3.900 6.300 7.400 6.300 10.300 0 2.600-1.500 4.400-2.800 5.400l2 8.100h-11l2-8.100c-1.300-1-2.800-2.800-2.800-5.400C13.700 14.400 15.700 10.900 20 7z" /><circle cx="20" cy="5.200" r="2.100" /><path d="M23.200 10.500l-2 2.600" fill="none" />{eyes(17.7, 22.3, 16.8)}{BASE}</>,
  n: <><path d="M12.500 30.800c-.2-7.200 1.800-10.400 5.700-13.300l-4.900 1.200-2.100-3 6.600-6.900 1.300-4 2.700 3.400c5.300 2 8 6.900 8 13.600v9z" />{eyes(18.3, 18.3, 12, 2.3)}{BASE}</>,
  q: <><path d="M9 11.500l4.200 13.300-.9 6h15.400l-.9-6L31 11.500l-5.300 6.600L24 8.500l-4 8.700-4-8.700-1.700 9.600z" /><circle cx="9" cy="10.300" r="2" /><circle cx="15.800" cy="7.300" r="2" /><circle cx="24.200" cy="7.300" r="2" /><circle cx="31" cy="10.300" r="2" />{eyes(17.3, 22.7, 22.5, 2.1)}{BASE}</>,
  k: <><path d="M20 3.500v7.200M17 6.500h6" fill="none" /><path d="M12.700 30.800c-3.300-5.600-5-10.300-1.700-13.500 3-2.900 7.100-1.200 9 2 1.900-3.200 6-4.900 9-2 3.300 3.200 1.600 7.900-1.700 13.500z" />{eyes(16.6, 23.4, 22.3, 2.1)}{BASE}</>,
};
/** One chess piece: `p` is its letter (k q r b n p), `white` its colour. */
export function Piece({ p, white }: { p: string; white: boolean }) {
  return <svg className={`pc ${white ? 'w' : 'b'}`} viewBox="0 0 40 40" aria-hidden="true">{SHAPE[p]}</svg>;
}
export const PIECE_NAME: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
/** What the two colours are called in a game: Reversi has dark and light discs, and dark moves first. */
export const colourName = (k: GameKind, c: 'w' | 'b') => (k === 'salvo' ? (c === 'w' ? 'blue' : 'orange') : k === 'reversi' ? (c === 'b' ? 'dark' : 'light') : c === 'w' ? 'white' : 'black');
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
    // The piece is pushed to its square: the scrape lasts as long as the way (every stop of a Checkers capture).
    sfx('chalk', g.kind === 'checkers' ? Math.max(1, (checkersParse(g.moves[g.moves.length - 1])?.length ?? 2) - 1) : 1);
    const now = replay(g.kind, g.moves), before = replay(g.kind, g.moves.slice(0, -1));
    const count = (b: string[]) => b.reduce((k, p) => k + (p ? 1 : 0), 0);
    if (now.kind === 'chess' && inCheck(now.s)) sfx('check');
    else sfx(count(now.s.b) < count(before.s.b) ? 'take' : 'place');
  }, [n, over]);
}

/** A piece as it stands on a square: a drawn chess piece, or a disc. `p` is the letter the rules use for it. */
export function OnBoard({ kind, p }: { kind: GameKind; p: string }) {
  if (kind === 'chess') return <Piece p={p.toLowerCase()} white={p === p.toUpperCase()} />;
  return <span className={`disc ${p.toLowerCase()}${kind === 'checkers' && p === p.toUpperCase() ? ' king' : ''}`} />;
}

const WORTH: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 };
const ORDER = 'qrbnpkm';
/**
 * What both colours have taken so far (Chess and Checkers), sorted from the strongest piece down, and in Chess how
 * many points of pieces white is ahead on the board (negative: black is ahead).
 */
export function useTaken(g: Game | null | undefined, pos: Position | null): { w: string[]; b: string[]; lead: number } {
  return useMemo(() => {
    if (!g || !pos || g.kind === 'reversi') return { w: [], b: [], lead: 0 };
    const t = takenBy(g.kind, g.moves), sort = (a: string[]) => [...a].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
    const lead = pos.kind === 'chess' ? pos.s.b.reduce((n, p) => n + (p ? (p === p.toUpperCase() ? 1 : -1) * WORTH[p.toLowerCase()] : 0), 0) : 0;
    return { w: sort(t.w), b: sort(t.b), lead };
  }, [g?.kind, g?.moves.length, pos]);
}
const TAKEN_NAME: Record<string, string> = { ...PIECE_NAME, m: 'man' };
/**
 * One line of taken pieces: what the side `by` has taken, drawn small in the colour of the other side. `who` says
 * whose line it is ("You took"); `plus` is that side's lead in points, shown when it is ahead.
 */
/**
 * A player's thinking time: `ms` is what is counted so far; while it is that player's move, `since` is the moment
 * the move began and the clock runs.
 */
export function Clock({ ms, since }: { ms: number; since?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  const all = ms + (since === undefined ? 0 : Math.max(0, now - since));
  return <span className={`tkclock${since === undefined ? '' : ' on'}`} data-clock={Math.floor(all / 1000)} role="timer" aria-label={`Thinking time ${clockText(all)}`} title="Thinking time">{clockText(all)}</span>;
}
export function Taken({ kind, by, who, pieces, plus, clock }: { kind: GameKind; by: 'w' | 'b'; who: string; pieces: string[]; plus?: number; clock?: { ms: number; since?: number } }) {
  const theirs = by === 'w' ? 'b' : 'w';
  const words = pieces.length ? pieces.map((p) => TAKEN_NAME[p]).join(', ') : 'nothing yet';
  return (
    <div className="taken" data-taken={pieces.join('')} data-by={by} role="img" aria-label={`${who}: ${words}`}>
      <span className="tkwho">{who}</span>
      <span className="tkrow">
        {pieces.map((p, i) => (
          <span key={i} className={`tk${i && pieces[i - 1] !== p ? ' gap' : ''}`}>
            {kind === 'chess' ? <Piece p={p} white={theirs === 'w'} /> : <span className={`disc ${theirs}${p === 'k' ? ' king' : ''}`} />}
          </span>
        ))}
      </span>
      {!!plus && plus > 0 && <span className="tkplus" data-lead={plus} title="The worth of the pieces on the board: pawn 1, knight and bishop 3, rook 5, queen 9">ahead by {plus} {plus === 1 ? 'point' : 'points'}</span>}
      {clock && <Clock ms={clock.ms} since={clock.since} />}
    </div>
  );
}

/** The four pieces a pawn can become, as pictures over the board. A press beside them puts the pawn back. */
export function PromoPick({ moves, white, onPick, onCancel }: { moves: ChessMove[]; white: boolean; onPick: (m: ChessMove) => void; onCancel: () => void }) {
  return (
    <div className="promopick" data-promo onClick={onCancel}>
      <div className="promobox" role="group" aria-label="Promote the pawn to" onClick={(e) => e.stopPropagation()}>
        {moves.map((x) => (
          <button key={x.promo} type="button" name={`promo-${x.promo}`} title={`Promote to a ${PIECE_NAME[x.promo!]}`} aria-label={PIECE_NAME[x.promo!]} onClick={() => onPick(x)}>
            <Piece p={x.promo!} white={white} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** How long a piece travels from one square to the next stop of its move, in milliseconds. */
const STEP_MS = 230;
export interface Ghost { p: string; delay: number; tick: number }
/**
 * The move that was just made, shown: the piece slides from where it stood (through every stop of a Checkers
 * capture; the rook too when castling), and what it took fades as the piece gets there. Only a move that arrives
 * while the board is open is animated; opening a board, taking a move back or a new game are still. Returns the
 * taken pieces to draw on their old squares for the time of the move ("ghosts").
 */
export function useMoveAnim(board: RefObject<HTMLElement | null>, g: Game | null | undefined): Map<number, Ghost> {
  const st = useRef<{ n: number; live: number; tick: number; played: boolean } | null>(null);
  const n = g?.moves.length;
  if (g && n !== undefined) {
    if (!st.current) st.current = { n, live: -1, tick: 0, played: true };
    else if (st.current.n !== n) st.current = { n, live: n === st.current.n + 1 && g.kind !== 'reversi' ? n : -1, tick: st.current.tick + 1, played: false };
  }
  const live = !!g && st.current?.live === n, tick = st.current?.tick ?? 0;
  // Every piece that moves, as the squares it passes, and every piece that leaves the board.
  const plan = useMemo(() => {
    const paths: number[][] = [], ghosts = new Map<number, Ghost>();
    if (!g || !live) return { paths, ghosts };
    const before = replay(g.kind, g.moves.slice(0, -1)).s.b, now = replay(g.kind, g.moves).s.b, text = g.moves[g.moves.length - 1];
    if (g.kind === 'chess') {
      const m = chessParse(text);
      if (!m) return { paths, ghosts };
      paths.push([m.from, m.to]);
      if (before[m.from].toLowerCase() === 'k' && Math.abs(m.to - m.from) === 2) paths.push(m.to > m.from ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1]);
    } else { const m = checkersParse(text); if (m) paths.push(m); }
    const path = paths[0] ?? [], mover = before[path[0]] ?? '';
    const sideOf = (p: string) => (g.kind === 'chess' ? p === p.toUpperCase() : p.toLowerCase() === 'w');
    before.forEach((p, i) => {
      if (!p || i === path[0] || now[i] === p || sideOf(p) === sideOf(mover)) return;
      let seg = path.findIndex((a, k) => k < path.length - 1 && between(a, path[k + 1]).includes(i));
      if (seg < 0) seg = path.length - 2;
      ghosts.set(i, { p, delay: Math.round((seg + 0.55) * STEP_MS), tick });
    });
    return { paths, ghosts };
  }, [live, tick]);
  useLayoutEffect(() => {
    const s = st.current, root = board.current;
    if (!s || s.played) return;
    s.played = true;
    if (!root || !plan.paths.length || typeof root.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const path of plan.paths) {
      const end = root.querySelector<HTMLElement>(`.sq[data-sq="${path[path.length - 1]}"]`);
      const piece = end?.querySelector<HTMLElement | SVGElement>(':scope > .pc, :scope > .disc');
      if (!end || !piece) continue;
      const home = end.getBoundingClientRect();
      const frames = path.map((sq) => {
        const r = root.querySelector(`.sq[data-sq="${sq}"]`)?.getBoundingClientRect() ?? home;
        return { transform: `translate(${r.left - home.left}px, ${r.top - home.top}px)` };
      });
      end.classList.add('moving');
      const a = piece.animate(frames, { duration: STEP_MS * (path.length - 1), easing: path.length > 2 ? 'linear' : 'cubic-bezier(.3, .1, .25, 1)' });
      const done = () => end.classList.remove('moving');
      a.onfinish = done; a.oncancel = done;
    }
  });
  return live ? plan.ghosts : NO_GHOSTS;
}
const NO_GHOSTS = new Map<number, Ghost>();
