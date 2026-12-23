// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { RANKS, rank, suit } from '../lib/games/solitaire';

/**
 * The deck of Solitaire, drawn by us as vector pictures: the four suit marks, the number cards with their marks
 * laid out as on a printed deck, an ace with one large mark, jack, queen and king as small figures, and the back.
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

const GOLD = '#e0ad2e', GOLD_DARK = '#9a7212', SKIN = '#f3d6b6', SKIN_SHADE = '#dcb891';
/** Jack, queen and king: a small figure in a frame, in the colour of its suit. `r` is 10, 11 or 12. */
function court(r: number, s: number) {
  const isRed = s === 1 || s === 2;
  const hair = isRed ? '#7a4a22' : '#33302e';
  const id = `solframe${r}${s}`;
  return (
    <>
      <clipPath id={id}><rect x="15" y="42" width="70" height="88" rx="6" /></clipPath>
      <rect x="15" y="42" width="70" height="88" rx="6" fill={isRed ? '#fdeeea' : '#eaeef6'} />
      <g clipPath={`url(#${id})`}>
        {/* a quiet pattern of the suit behind the figure */}
        <g opacity=".13">{[[26, 54], [74, 54], [24, 84], [76, 84]].map(([x, y], k) => mark(s, x, y, 13, false, k))}</g>
        {/* shoulders and robe */}
        <path d="M17 132C18 108 33 99 50 99s32 9 33 33z" />
        <path d="M17 132C18 108 33 99 50 99s32 9 33 33z" fill="#000" opacity=".12" transform="translate(0 6)" />
        <path d="M37 100.500L50 116l13-15.500" fill="none" stroke={GOLD} strokeWidth="3.200" strokeLinejoin="round" strokeLinecap="round" />
        <g fill="#fff" opacity=".95">{mark(s, 50, 124.500, 10)}</g>
        {/* neck and head */}
        <rect x="44.500" y="86" width="11" height="15" rx="3" fill={SKIN_SHADE} />
        {r === 11 && <path d="M33.500 78C29 50 71 50 66.500 78c1.500 12 0 20-4 24.500L62 76c-4-9-20-9-24 0l-.5 26.500c-4-4.500-5.500-12.500-4-24.500z" fill={hair} />}
        <circle cx="50" cy="75" r="13" fill={SKIN} />
        {r === 12 && <path d="M37 73c0 21 26 21 26 0-3.500 6.500-8 8-13 8s-9.500-1.500-13-8z" fill={hair} />}
        {r === 12 && <path d="M43.500 80.500c3 2.200 10 2.200 13 0" fill="none" stroke={SKIN} strokeWidth="1.600" strokeLinecap="round" />}
        {r === 10 && <path d="M36.500 70c-1.500 8 0 13 3.500 16l.5-15zM63.500 70c1.500 8 0 13-3.500 16l-.5-15z" fill={hair} />}
        {r === 11 && <path d="M37.500 73c2-9 9-11.500 16-8 3 1.500 6 4 9 8-1-10-6-15-12.500-15S38.500 63 37.500 73z" fill={hair} />}
        <circle cx="45" cy="75.500" r="1.500" fill="#2b2622" /><circle cx="55" cy="75.500" r="1.500" fill="#2b2622" />
        {r !== 12 && <path d="M46.500 81.500c2 1.600 5 1.600 7 0" fill="none" stroke="#b0574a" strokeWidth="1.400" strokeLinecap="round" />}
        {/* what they wear on the head */}
        {r === 12 && <>
          <path d="M34 63.500V47l8 8 8-11.500L58 55l8-8v16.500z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" strokeLinejoin="round" />
          <rect x="34" y="60" width="32" height="4.500" rx="1.200" fill={GOLD_DARK} />
          <circle cx="50" cy="52.500" r="2.200" /><circle cx="34.500" cy="47" r="1.800" fill={GOLD} stroke={GOLD_DARK} strokeWidth=".6" /><circle cx="65.500" cy="47" r="1.800" fill={GOLD} stroke={GOLD_DARK} strokeWidth=".6" /><circle cx="50" cy="43.500" r="1.800" fill={GOLD} stroke={GOLD_DARK} strokeWidth=".6" />
        </>}
        {r === 11 && <>
          <path d="M38.500 62l3-9 4 6 4.500-9.500L54.500 59l4-6 3 9c-7.500-2.500-15.500-2.500-23 0z" fill={GOLD} stroke={GOLD_DARK} strokeWidth=".9" strokeLinejoin="round" />
          <circle cx="50" cy="56.500" r="1.900" />
          <path d="M40 97.500c5 5.500 15 5.500 20 0" fill="none" stroke={GOLD} strokeWidth="1.800" strokeLinecap="round" strokeDasharray=".2 3.300" />
        </>}
        {r === 10 && <>
          <path d="M35 68c-1.500-17 31.500-17 30 0z" />
          <rect x="34.500" y="64.500" width="31" height="4.500" rx="1.500" fill={GOLD} stroke={GOLD_DARK} strokeWidth=".7" />
          <path d="M61 58c4-13 14-14 18-7-6 0-11 4-14.500 10z" fill={GOLD} stroke={GOLD_DARK} strokeWidth=".8" strokeLinejoin="round" />
        </>}
      </g>
      <rect x="15" y="42" width="70" height="88" rx="6" fill="none" stroke="currentColor" strokeWidth="1.300" opacity=".55" />
      <rect x="17.800" y="44.800" width="64.400" height="82.400" rx="4" fill="none" stroke={GOLD} strokeWidth=".9" opacity=".9" />
    </>
  );
}

/** The face of card `c`. It takes the colour of its suit from the CSS `color` of the card. */
export function CardFace({ c }: { c: number }) {
  const r = rank(c), s = suit(c), n = r + 1;
  return (
    <svg className="solart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
      <text x={r === 9 ? 5 : 8} y="31" fontSize="31" fontWeight="800" letterSpacing={r === 9 ? -3.5 : 0} style={{ fontVariantNumeric: 'lining-nums' }}>{RANKS[r]}</text>
      {mark(s, 82, 20, 22)}
      {r === 0 && <>
        <circle cx={C} cy={MID} r="33" fill="none" stroke="currentColor" strokeWidth=".9" opacity=".3" />
        <circle cx={C} cy={MID} r="36.500" fill="none" stroke="currentColor" strokeWidth=".5" opacity=".22" strokeDasharray="1.500 3" />
        {mark(s, C, MID, 46)}
      </>}
      {n >= 2 && n <= 10 && LAYOUT[n].at.map(([x, y], k) => mark(s, x, y, LAYOUT[n].size, y > MID + 1, k))}
      {r >= 10 && <g transform="translate(0 3)">{court(r, s)}</g>}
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
