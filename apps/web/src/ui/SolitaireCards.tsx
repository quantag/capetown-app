// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { RANKS, rank, suit } from '../lib/games/solitaire';

/**
 * The deck of Solitaire, drawn by us as vector pictures: the four suit marks, the number cards with their marks
 * laid out as on a printed deck, an ace with one large mark, and the back. Jack, queen and king show a traditional court picture.
 * A card is drawn on a sheet of 100 by 142 units and scaled to whatever size the table gives it.
 */
const W = 100, H = 142;

/** The four suit marks on a 24 by 24 grid (spades, hearts, diamonds, clubs). */
const MARKS: ReactNode[] = [
  <path d="M12 2c5 5 9 8.500 9 12.300 0 2.500-1.900 4.200-4.200 4.200-1.500 0-2.800-.6-3.700-1.700.3 2 1.200 3.700 2.900 5.200H8c1.700-1.500 2.600-3.200 2.900-5.200-.9 1.100-2.200 1.700-3.700 1.700C4.900 18.500 3 16.800 3 14.300 3 10.500 7 7 12 2z" />,
  <path d="M12 21.500C5 15.500 2 11.800 2 8.100 2 5.200 4.200 3 6.900 3c2 0 3.800 1.100 5.100 3 1.300-1.900 3.100-3 5.100-3C19.800 3 22 5.200 22 8.100c0 3.700-3 7.400-10 13.400z" />,
  <path d="M12 1.500l7.800 10.500L12 22.500 4.200 12z" />,
  <><circle cx="12" cy="7" r="4.500" /><circle cx="6.600" cy="13.800" r="4.500" /><circle cx="17.400" cy="13.800" r="4.500" /><path d="M12 11c.2 4.500 1 7.800 3 11H9c2-3.200 2.800-6.500 3-11z" /></>,
];
/** A suit mark by itself, for the empty foundations. */
export const SuitMark = ({ s }: { s: number }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{MARKS[s]}</svg>;

/** One mark with its middle at (x, y); `flip` turns it upside down, as on the lower half of a printed card. */
const mark = (s: number, x: number, y: number, size: number, flip = false, key?: string | number) => (
  <g key={key} transform={`${flip ? `rotate(180 ${x} ${y}) ` : ''}translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`}>{MARKS[s]}</g>
);

// Where the marks of the number cards lie: three columns, rows between TOP and BOTTOM.
const L = 30, C = 50, R = 70, TOP = 53, BOTTOM = 125, MID = (TOP + BOTTOM) / 2;
const third = (k: number) => TOP + ((BOTTOM - TOP) * k) / 3;
const LAYOUT: Record<number, { size: number; at: [number, number][] }> = {
  2: { size: 27, at: [[C, TOP + 3], [C, BOTTOM - 3]] },
  3: { size: 25, at: [[C, TOP + 2], [C, MID], [C, BOTTOM - 2]] },
  4: { size: 24, at: [[L, TOP + 2], [R, TOP + 2], [L, BOTTOM - 2], [R, BOTTOM - 2]] },
  5: { size: 23, at: [[L, TOP + 2], [R, TOP + 2], [C, MID], [L, BOTTOM - 2], [R, BOTTOM - 2]] },
  6: { size: 22, at: [[L, TOP + 1], [R, TOP + 1], [L, MID], [R, MID], [L, BOTTOM - 1], [R, BOTTOM - 1]] },
  7: { size: 21, at: [[L, TOP], [R, TOP], [C, (TOP + MID) / 2], [L, MID], [R, MID], [L, BOTTOM], [R, BOTTOM]] },
  8: { size: 21, at: [[L, TOP], [R, TOP], [C, (TOP + MID) / 2], [L, MID], [R, MID], [C, (MID + BOTTOM) / 2], [L, BOTTOM], [R, BOTTOM]] },
  9: { size: 19, at: [[L, third(0)], [R, third(0)], [L, third(1)], [R, third(1)], [C, MID], [L, third(2)], [R, third(2)], [L, third(3)], [R, third(3)]] },
  10: { size: 19, at: [[L, third(0)], [R, third(0)], [C, third(0.5)], [L, third(1)], [R, third(1)], [L, third(2)], [R, third(2)], [C, third(2.5)], [L, third(3)], [R, third(3)]] },
};

// Jack, queen and king carry a traditional double-headed court picture. The twelve pictures are files of their own
// (assets/cards, from Adrian Kennard's public-domain deck, see NOTICE), loaded when the game is first opened.
const COURT_URLS = import.meta.glob('../assets/cards/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const courtUrl = (r: number, s: number) => COURT_URLS[`../assets/cards/${'SHDC'[s]}${'JQK'[r - 10]}.svg`];
/** Fetch the court pictures ahead of their first use, so that a card that is turned up shows its picture at once. */
export function preloadCourts() { for (const u of Object.values(COURT_URLS)) { const im = new Image(); im.src = u; } }

/** The face of card `c`. It takes the colour of its suit from the CSS `color` of the card. */
export function CardFace({ c }: { c: number }) {
  const r = rank(c), s = suit(c), n = r + 1;
  return (
    <svg className="solart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
      <text x={r === 9 ? 5 : 8} y="31" fontSize="31" fontWeight="800" letterSpacing={r === 9 ? -3.5 : 0} style={{ fontVariantNumeric: 'lining-nums' }}>{RANKS[r]}</text>
      {mark(s, 82, 20, 22)}
      {r === 0 && <>
        <circle cx={C} cy={MID} r={s === 0 ? 40 : 33} fill="none" stroke="currentColor" strokeWidth=".9" opacity=".3" />
        <circle cx={C} cy={MID} r={s === 0 ? 43.500 : 36.500} fill="none" stroke="currentColor" strokeWidth=".5" opacity=".22" strokeDasharray="1.500 3" />
        {mark(s, C, MID, s === 0 ? 62 : 46)}
        {/* the ace of spades is the show card of a deck: ours carries the mountain */}
        {s === 0 && <g fill="none" stroke="#fdfcf7" strokeLinejoin="round">
          <g strokeWidth=".7" opacity=".9">{mark(0, C, MID - 1, 47)}</g>
          <path d="M40.500 95.500l7-12.500 3.200 5 2.500-3.200 6.300 10.700z" fill="#fdfcf7" stroke="none" />
          <circle cx="55.800" cy="80.500" r="1.700" fill="#fdfcf7" stroke="none" />
        </g>}
      </>}
      {n >= 2 && n <= 10 && LAYOUT[n].at.map(([x, y], k) => mark(s, x, y, LAYOUT[n].size, y > MID + 1, k))}
      {r >= 10 && <image href={courtUrl(r, s)} x="14.800" y="38" width="70.400" height="101" preserveAspectRatio="xMidYMid meet" />}
    </svg>
  );
}

/**
 * The same card for a hand that is held as a fan, where only the left edge of most cards can be seen: the suit stands
 * under the rank, as on a printed deck, and the marks of the number cards move a little to the right.
 */
export function FanFace({ c }: { c: number }) {
  const r = rank(c), s = suit(c), n = r + 1;
  return (
    <svg className="solart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
      <text x={r === 9 ? 3 : 6} y="31" fontSize="33" fontWeight="800" letterSpacing={r === 9 ? -4 : 0} style={{ fontVariantNumeric: 'lining-nums' }}>{RANKS[r]}</text>
      {mark(s, 17, 47, 23)}
      {r === 0 && mark(s, 60, 84, 56)}
      {n >= 2 && n <= 10 && <g transform="translate(15 -12) scale(.92 1)">{LAYOUT[n].at.map(([x, y], k) => mark(s, x, y, LAYOUT[n].size, y > MID + 1, k))}</g>}
      {r >= 10 && <image href={courtUrl(r, s)} x="30" y="26" width="67" height="108" preserveAspectRatio="xMidYMid meet" />}
    </svg>
  );
}

/**
 * The picture on the back, kept once in the page; every face-down card points to it (`CardBack`). Its colours are
 * CSS variables of the game (--sol-back, --sol-back-ink), so the back follows the game's colour.
 */
export function CardBackArt() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <pattern id="sollattice" x="10" y="10" width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M5 0l5 5-5 5-5-5z" fill="none" stroke="var(--sol-back-ink)" strokeWidth=".8" opacity=".5" />
          <circle cx="5" cy="5" r=".9" fill="var(--sol-back-ink)" opacity=".75" />
        </pattern>
        <symbol id="solback" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <rect x="5" y="5" width="90" height="132" rx="7" fill="var(--sol-back)" />
          <rect x="10" y="10" width="80" height="122" rx="4" fill="url(#sollattice)" />
          <rect x="10" y="10" width="80" height="122" rx="4" fill="none" stroke="var(--sol-back-ink)" strokeWidth="1.300" opacity=".85" />
          <ellipse cx="50" cy="71" rx="19" ry="23" fill="var(--sol-back)" stroke="var(--sol-back-ink)" strokeWidth="1.300" />
          <ellipse cx="50" cy="71" rx="15.500" ry="19.500" fill="none" stroke="var(--sol-back-ink)" strokeWidth=".6" opacity=".7" />
          {/* our mountain, as on the app's icon */}
          <path d="M37.500 80L47 62.500l4.200 6.800 3.300-4.300L62.500 80z" fill="var(--sol-back-ink)" />
          <circle cx="57.500" cy="59" r="2.300" fill="var(--sol-back-ink)" opacity=".85" />
        </symbol>
      </defs>
    </svg>
  );
}
export const CardBack = () => <svg className="solart" aria-hidden="true"><use href="#solback" /></svg>;
