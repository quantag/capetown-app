// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { EUR, PAGE, UAH, USD, readClient, readRates, readRows, type Client, type Rate, type Row } from './mono';

/**
 * What Money keeps, encrypted on this device only and never sent anywhere: which entry of the Vault holds the token
 * (never the token itself), and the last answers of the bank, so that the window has something to show at once and
 * the bank is not asked more often than it allows. It is shown only after the Vault was opened.
 */
export interface Kept {
  /** The Vault's entry with the token. None: no bank is connected. */
  entry?: string;
  /** The currency of the sum of everything. */
  show: number;
  client?: { c: Client; asked: number };
  rates?: { r: Rate[]; asked: number };
  /** By account: the rows that are known, back to `end` (seconds), where the next question for earlier ones ends. */
  rows: Record<string, Rows>;
}
export interface Rows { list: Row[]; end: number; asked: number }
export const SHOWN = [UAH, USD, EUR];
/** Rows kept per account. More can be loaded, and are there while the window is open. */
export const ROWS_KEPT = 2 * PAGE;
const first = (): Kept => ({ show: UAH, rows: {} });
const time = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);

export async function read(): Promise<Kept> {
  const k = first(), x = await secureGet<any>('money').catch(() => undefined);
  if (!x || typeof x !== 'object') return k;
  if (typeof x.entry === 'string' && x.entry.length <= 100) k.entry = x.entry;
  if (SHOWN.includes(x.show)) k.show = x.show;
  if (!k.entry) return k;
  const c = readClient(x.client?.c); if (c) k.client = { c, asked: time(x.client.asked) };
  const r = readRates(x.rates?.r); if (r) k.rates = { r, asked: time(x.rates.asked) };
  const known = new Set(c ? [...c.accounts, ...c.jars, ...c.managed.flatMap((m) => m.accounts)].map((a) => a.id) : []);
  for (const [id, v] of Object.entries<any>(x.rows && typeof x.rows === 'object' ? x.rows : {})) {
    const list = known.has(id) ? readRows(v?.list) : null;
    if (list && time(v.end)) k.rows[id] = { list, end: v.end, asked: time(v.asked) };
  }
  return k;
}
export const write = (k: Kept): Promise<void> => {
  const rows = Object.fromEntries(Object.entries(k.rows).map(([id, v]) => {
    // Cut where the kept rows end, so that "earlier" goes on from there and leaves no gap.
    const list = v.list.slice(0, ROWS_KEPT), cut = list.length < v.list.length;
    return [id, cut ? { ...v, list, end: list[list.length - 1].time } : v];
  }));
  return secureSet('money', { ...k, rows });
};
/** Disconnected: nothing of the bank stays on the device. */
export const forget = (): Promise<void> => secureDelete('money');
