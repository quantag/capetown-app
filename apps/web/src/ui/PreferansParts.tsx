// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { SUIT_SIGN, bidText, cardName, rankOf, suitOf, trumpOf, MISERE, NT, PASS, type Note, type Seat, type Sheet } from '../lib/games/preferans';
import { CardBack, FanFace } from './SolitaireCards';

/** The pictures of Preferans: a card, a contract, the two players of the computer and the sheet of the score. */

const redSuit = (s: number) => s === 2 || s === 3;
/** The number of a card in the deck of Solitaire, whose drawings are used here (spades, hearts, diamonds, clubs; the ace is 0). */
const drawn = (c: number) => [0, 3, 2, 1][suitOf(c)] * 13 + (rankOf(c) === 7 ? 0 : rankOf(c) + 6);

/** A card; without `c` its back. With `onPick` it is a button. */
export function PlayCard({ c, on, off, onPick, small }: { c?: number; on?: boolean; off?: boolean; onPick?: (c: number) => void; small?: boolean }) {
  const cls = `prfcard${c === undefined ? ' back' : redSuit(suitOf(c)) ? ' red' : ' black'}${on ? ' on' : ''}${off ? ' off' : ''}${small ? ' small' : ''}`;
  if (c === undefined) return <span className={cls}><CardBack /></span>;
  const face = <FanFace c={drawn(c)} />;
  return onPick
    ? <button className={cls} data-c={c} aria-label={cardName(c)} aria-pressed={on} aria-disabled={off || undefined} onClick={() => onPick(c)}>{face}</button>
    : <span className={cls} data-c={c} role="img" aria-label={cardName(c)}>{face}</span>;
}

/** A bid or contract with its suit in colour. */
export function Bid({ b }: { b: number }): ReactNode {
  if (b === PASS || b === MISERE) return bidText(b);
  const t = trumpOf(b);
  return <span className="prfbid">{bidText(b).replace(SUIT_SIGN[t], '')}<i className={t === NT ? 'nt' : redSuit(t) ? 'red' : 'black'}>{SUIT_SIGN[t]}</i></span>;
}

const INK = '#1b2230';
/** Misha the bear and Alisa the fox. */
export function Face({ who, glad }: { who: 'misha' | 'alisa'; glad?: boolean }) {
  const eyes = <><circle cx="24" cy="30" r="3.200" fill={INK} stroke="none" /><circle cx="40" cy="30" r="3.200" fill={INK} stroke="none" /><circle cx="23" cy="29" r="1" fill="#fff" stroke="none" /><circle cx="39" cy="29" r="1" fill="#fff" stroke="none" /></>;
  const smile = <path d={glad ? 'M26 45q6 7 12 0z' : 'M27 46q5 3 10 0'} fill={glad ? '#a33' : 'none'} />;
  return (
    <svg viewBox="0 0 64 64" className="prfface" stroke={INK} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" fill="none" aria-hidden="true">
      {who === 'misha' ? <>
        <circle cx="14" cy="16" r="8" fill="#8a5a34" /><circle cx="50" cy="16" r="8" fill="#8a5a34" /><circle cx="14" cy="16" r="3.500" fill="#d9a877" stroke="none" /><circle cx="50" cy="16" r="3.500" fill="#d9a877" stroke="none" />
        <circle cx="32" cy="34" r="23" fill="#a06a3e" /><ellipse cx="32" cy="42" rx="12" ry="9.500" fill="#edc99a" stroke="none" /><ellipse cx="32" cy="37" rx="4" ry="2.800" fill={INK} stroke="none" />{eyes}{smile}
        <path d="M20 59l12-4 12 4-12 4z" fill="#c8323c" />
      </> : <>
        <path d="M8 6l16 10-14 14zM56 6L40 16l14 14z" fill="#e8772e" /><path d="M12 12l7 5-7 6zM52 12l-7 5 7 6z" fill="#3a2a2a" stroke="none" />
        <path d="M32 12c16 0 24 9 24 20 0 9-14 25-24 27C22 57 8 41 8 32c0-11 8-20 24-20z" fill="#ef8a3c" /><path d="M9 34c7-1 14 3 18 9l5 4 5-4c4-6 11-10 18-9-2 9-13 23-23 25C22 57 11 43 9 34z" fill="#fff4e4" stroke="none" />
        {eyes}<ellipse cx="32" cy="40" rx="3.600" ry="2.600" fill={INK} stroke="none" /><g transform="translate(0 1.500)">{smile}</g>
      </>}
    </svg>
  );
}

/**
 * The score as players draw it: a sheet cut into three, one part for each player. Inside each part from the middle
 * outwards: the hill (penalties), the pool (games made) and the whists against each of the other two.
 * `me` is at the bottom, the next player on the left. Numbers changed by the last deal are marked.
 */
export function ScoreSheet({ sheet, size, me, names, notes }: { sheet: Sheet; size: number; me: Seat; names: string[]; notes: Note[] }) {
  // A long name must not run over the lines of the sheet; the label for a screen reader has it in full.
  const short = (n: string) => ([...n].length > 12 ? `${[...n].slice(0, 11).join('')}…` : n);
  const l = ((me + 1) % 3) as Seat, r = ((me + 2) % 3) as Seat;
  const X = 160, Y = 122, at = (k: number) => ({ x0: X - X * k, x1: X + X * k, y0: Y - Y * k, y1: Y + 158 * k });
  const box = (k: number) => { const q = at(k); return <rect x={q.x0} y={q.y0} width={q.x1 - q.x0} height={q.y1 - q.y0} />; };
  const fresh = (s: Seat, kind: Note['kind'], to?: Seat) => notes.some((n) => n.s === s && n.kind === kind && n.to === to);
  const num = (x: number, y: number, v: number, s: Seat, kind: Note['kind'], to?: Seat) => <text key={`${s}${kind}${to ?? ''}`} x={x} y={y} className={`${kind}${fresh(s, kind, to) ? ' fresh' : ''}`} data-mark={`${s}-${kind}${to === undefined ? '' : `-${to}`}`}>{v}</text>;
  const tag = (x: number, y: number, s: string) => <text key={`t${x}.${y}`} x={x} y={y} className="tag">{s}</text>;
  const line = (n: string) => `against ${n === 'You' ? 'you' : short(n)}`;
  return (
    <svg className="prfsheet" viewBox="-2 -2 324 284" role="img" aria-label={`Score. ${[me, l, r].map((s) => `${names[s]}: pool ${sheet.pool[s]}, hill ${sheet.hill[s]}, whists ${sheet.whist[s].map((w, i) => (i === s ? '' : `${w} against ${names[i]}`)).filter(Boolean).join(' and ')}`).join('. ')}.`}>
      <g className="lines">{box(1)}{box(0.7)}{box(0.4)}<path d={`M${X} ${Y}V0M${X} ${Y}L0 280M${X} ${Y}L320 280M${X} 233V280M0 122H48M272 122H320`} /></g>
      <circle cx={X} cy={Y} r="17" /><text x={X} y={Y + 6} className="size">{size}</text>
      {num(X, 173, sheet.hill[me], me, 'hill')}{num(X, 216, sheet.pool[me], me, 'pool')}{num(100, 262, sheet.whist[me][l], me, 'whist', l)}{num(220, 262, sheet.whist[me][r], me, 'whist', r)}
      {num(118, 105, sheet.hill[l], l, 'hill')}{num(70, 105, sheet.pool[l], l, 'pool')}{num(24, 180, sheet.whist[l][me], l, 'whist', me)}{num(24, 82, sheet.whist[l][r], l, 'whist', r)}
      {num(202, 105, sheet.hill[r], r, 'hill')}{num(250, 105, sheet.pool[r], r, 'pool')}{num(296, 180, sheet.whist[r][me], r, 'whist', me)}{num(296, 82, sheet.whist[r][l], r, 'whist', l)}
      <text x="80" y="24" className="who">{short(names[l])}</text><text x="240" y="24" className="who">{short(names[r])}</text>
      {tag(X, 184, 'hill')}{tag(X, 227, 'pool')}{tag(118, 116, 'hill')}{tag(70, 116, 'pool')}{tag(202, 116, 'hill')}{tag(250, 116, 'pool')}
      {tag(100, 274, line(names[l]))}{tag(220, 274, line(names[r]))}{tag(24, 192, line('You'))}{tag(296, 192, line('You'))}{tag(24, 94, short(names[r]))}{tag(296, 94, short(names[l]))}
    </svg>
  );
}
