// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { COINS_A_DAY } from '../../lib/city/coins';
import { coinState, findCoin, onCoins, readCoins } from '../../lib/coins';
import { APP_OPEN_URL } from '../../lib/site';
import { Coin } from '../Coins';
import type { CoinField } from './coins';
import type { World } from './world';

/** A place where coins lie (planet.ts). */
export type CoinWorld = World & { coins: CoinField };

/**
 * On the planet: how many of today's coins I have found. It also brings the coins there, takes the one I walk over and
 * tells the server, which alone counts. With no account they lie there too; touching one says how to keep it, and
 * nothing is sent anywhere.
 */
export default function CoinsPanel({ world, account }: { world: World; account: boolean }) {
  const field = (world as Partial<CoinWorld>).coins;
  const [s, setS] = useState(coinState), [said, setSaid] = useState('');
  const mine = account && s.on;
  useEffect(() => { setS(coinState()); void readCoins(); return onCoins(setS); }, []);
  // The server's day; without it (no account) this device's, by the same clock.
  const day = mine ? s.day : account ? '' : new Date().toISOString().slice(0, 10);
  useEffect(() => { if (field && day) field.lay(day, mine ? s.found : 0); }, [field, day, mine, s.found]);
  useEffect(() => {
    if (!field) return;
    let live = true, timer: ReturnType<typeof setTimeout> | undefined;
    const say = (t: string) => { clearTimeout(timer); setSaid(t); timer = setTimeout(() => setSaid(''), 6000); };
    field.onTouch = (spot) => {
      if (!mine) { if (!account) say('guest'); return; }
      void findCoin(spot).then((ok) => { if (!live) return; if (ok) field.take(spot); else say('later'); });
    };
    return () => { live = false; clearTimeout(timer); field.onTouch = null; };
  }, [field, mine, account]);
  if (!field || (account && !mine)) return null;
  const found = Array.from({ length: COINS_A_DAY }, (_, i) => (s.found >> i) & 1).reduce((a, b) => a + b, 0);
  return (
    <>
      {mine && s.day && <output className="cycoins" data-coins-found={found} title="Coins found today. New ones lie here every day."><Coin size={22} /><b>{found}</b> of {COINS_A_DAY} today</output>}
      {said && <p className="cynote" role="status" data-coins-said={said}>{said === 'guest' ? <>A GateCape coin! <a href={APP_OPEN_URL}>Sign in to GateCape</a> to collect them.</> : 'This coin could not be taken just now. Step away and come back to it.'}</p>}
    </>
  );
}
