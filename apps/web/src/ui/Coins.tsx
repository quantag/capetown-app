// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { coinState, onCoins, onWon, type Won } from '../lib/coins';
import './coins.css';

/** A GateCape coin: gold, with the mountain of the app's sign on it. */
export const Coin = ({ size = 20 }: { size?: number }) => (
  <svg className="coinpic" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="24" cy="25.500" r="21" fill="#8f5a0a" /><circle cx="24" cy="23" r="21" fill="#f2b42c" /><circle cx="24" cy="23" r="16.500" fill="#d9921a" /><circle cx="24" cy="24" r="15.500" fill="#ffcf57" />
    <path d="M12.500 32 21 17.500l4.200 6.800 2.600-3.800L35.500 32z" fill="#b9760f" /><path d="M21 17.500l-3.300 5.700 2.400 1.700 1.700-1.500 2.100 1.300 1-1z" fill="#fff6d8" />
    <path d="M8.500 17A17 17 0 0 1 20 6.800" fill="none" stroke="#fff3c4" strokeWidth="2.600" strokeLinecap="round" />
  </svg>
);
/** The little chest a place in the first ten brings. */
export const Chest = ({ size = 64 }: { size?: number }) => (
  <svg className="coinpic" width={size} height={size} viewBox="0 0 96 96" aria-hidden="true">
    <path d="M14 38C14 20 26 10 48 10s34 10 34 28l-5 5H19z" fill="#7a431c" /><path d="M20 37c0-13 9-21 28-21s28 8 28 21z" fill="#4e280f" />
    <path d="M14 38C14 20 26 10 48 10s34 10 34 28h-7c0-14-9-21-27-21s-27 7-27 21z" fill="#f0b13a" />
    <g fill="#ffcf57" stroke="#b9760f" strokeWidth="1.800"><circle cx="30" cy="44" r="9" /><circle cx="66" cy="44" r="9" /><circle cx="48" cy="36" r="10" /><circle cx="40" cy="45" r="9" /><circle cx="57" cy="46" r="9" /></g>
    <path d="M12 48h72v32a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6z" fill="#9a5826" /><path d="M12 62h72v3H12zM12 74h72v2.500H12z" fill="#7a431c" />
    <path d="M10 46h76v8H10zM18 54h8v32h-8zM70 54h8v32h-8z" fill="#f0b13a" /><rect x="40" y="48" width="16" height="18" rx="4" fill="#ffd977" stroke="#b9760f" strokeWidth="2" /><path d="M48 53a3 3 0 0 1 1.600 5.500L50 62h-4l.4-3.500A3 3 0 0 1 48 53z" fill="#7a431c" />
  </svg>
);
export const coinWords = (n: number | string) => `${typeof n === 'number' ? n.toLocaleString('en-US') : n} ${n === 1 || n === '1' ? 'coin' : 'coins'}`;

/** How many coins somebody has, as their profile shows it: the number, or a step such as "50+". */
export function CoinCount({ n }: { n: number | string }) {
  return <div className="coincount" data-coins={n}><Coin size={18} /><span>{coinWords(n)}</span></div>;
}
/** My own, always up to date. */
export function MyCoins() {
  const [s, setS] = useState(coinState);
  useEffect(() => { setS(coinState()); return onCoins(setS); }, []);
  return s.on && s.n !== undefined ? <CoinCount n={s.n} /> : null;
}

/** The picture of what was just won. It lies over everything, takes no press, and goes by itself. */
export function CoinsWon({ page }: { /** I have a public page, so others see a step of the number. */ page: boolean }) {
  const [now, setNow] = useState<(Won & { id: number }) | null>(null);
  const line = useRef<(Won & { id: number })[]>([]), id = useRef(0), busy = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const next = () => {
      const w = line.current.shift(); busy.current = !!w; setNow(w ?? null);
      if (w) timer.current = setTimeout(next, w.first ? 7000 : w.kind === 'chest' ? 4200 : 2400);
    };
    const off = onWon((w) => { line.current.push({ ...w, id: ++id.current }); if (!busy.current) next(); });
    return () => { off(); clearTimeout(timer.current); };
  }, []);
  if (!now) return null;
  return (
    <div className="coinswon" role="status" key={now.id} data-won={now.kind} data-won-n={now.n}>
      {now.kind === 'chest' ? <Chest size={104} /> : <Coin size={64} />}
      <b>{now.kind === 'chest' ? `Top 10: a chest with ${coinWords(now.n)}` : `+${coinWords(now.n)}`}</b>
      {now.first && <span>Your first! You see your coins in Settings.{page ? ' Your public page shows them as a step, such as 10+. My Profile has the switch.' : ''}</span>}
    </div>
  );
}
