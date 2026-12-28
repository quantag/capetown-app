// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { EUR, UAH, USD, type Row } from './mono';
import type { Kept } from './store';

/**
 * What Money shows on the public page, where no bank can be connected: made-up cards, a jar and rows, so that the
 * window can be looked around in. Nothing of it is kept, and no bank is asked. Sums are in the smallest unit, as the
 * bank gives them.
 */
export function example(now = Date.now()): Kept {
  const s = Math.floor(now / 1000), H = 3600, D = 86_400;
  let balance = 1_845_230;
  const row = (id: string, ago: number, text: string, amount: number, note = ''): Row => { const r = { id, time: s - ago, text, note, amount, hold: false, balance, who: '' }; balance -= amount; return r; };
  const rows: Row[] = [
    row('e1', 2 * H, 'Harbour Bakery', -18_500),
    row('e2', 7 * H, 'Supermarket', -124_390),
    row('e3', D + 3 * H, 'From: Olena K.', 250_000, 'For the tickets'),
    row('e4', D + 9 * H, 'Mobile top-up', -30_000),
    row('e5', 2 * D + 4 * H, 'Bookshop', -64_000),
    row('e6', 3 * D + 1 * H, 'Salary', 4_200_000),
    row('e7', 3 * D + 6 * H, 'To the jar "Sea"', -500_000),
    row('e8', 5 * D + 2 * H, 'Pharmacy', -41_250),
    row('e9', 6 * D + 8 * H, 'Electricity', -98_700),
    row('e10', 9 * D + 5 * H, 'Cinema', -36_000),
  ];
  return {
    entry: 'example', show: UAH,
    client: { asked: now, c: {
      name: 'Example',
      accounts: [
        { id: 'black', type: 'black', currency: UAH, balance: 2_845_230, credit: 1_000_000, pan: '537541******0147', iban: '' },
        { id: 'usd', type: 'black', currency: USD, balance: 61_200, credit: 0, pan: '537541******0258', iban: '' },
        { id: 'eur', type: 'black', currency: EUR, balance: 23_050, credit: 0, pan: '537541******0369', iban: '' },
      ],
      jars: [{ id: 'sea', title: 'Sea', currency: UAH, balance: 1_750_000, goal: 4_000_000 }],
      managed: [],
    } },
    rates: { asked: now, r: [{ a: USD, b: UAH, buy: 42.1, sell: 42.6, cross: 0 }, { a: EUR, b: UAH, buy: 49.3, sell: 50.1, cross: 0 }, { a: EUR, b: USD, buy: 1.165, sell: 1.18, cross: 0 }] },
    rows: { black: { list: rows, end: s - 31 * D, asked: now } },
  };
}
