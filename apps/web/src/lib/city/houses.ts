// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from '../apiUrl';
import { fromText, type House } from './house';

/**
 * The houses of the kind planet as the server tells them to everybody (its houses.ts): asked with no account's word,
 * so that a visitor of gatecape.com and somebody signed in ask in the same way. What a person does with their own
 * house goes through the `Keeper` that the messenger hands in (ownHouse.ts); without it one only looks.
 */
export interface Standing { plot: number; v: number; /** '@anna', or '' when its owner shows no name. */ name: string }
export interface Street { plots: number; houses: Standing[]; /** Taken, with nothing to see there. */ shut: number[] }
export interface Mine {
  /** The name that could stand on my board; '' while my profile is not public. */
  name: string;
  /** An account in its first days: it can't build yet. */
  fresh?: boolean;
  /** A moderator took my house down. */
  removed?: { reason: string; until: string };
  house?: { plot: number; v: number; body: string; showName: boolean };
}
export type Saved = { v: number } | { changed: { v: number; body: string } };
export interface Keeper {
  mine(): Promise<Mine>;
  take(plot: number, showName: boolean): Promise<{ v: number }>;
  save(v: number, body: string): Promise<Saved>;
  name(show: boolean): Promise<void>;
  leave(): Promise<void>;
  report(plot: number, v: number, reason: string): Promise<void>;
  reasons: { id: string; label: string }[];
  /** The app is locked: a key that is pressed now is not meant for the house. */
  locked(): boolean;
  /** Did I block the one with this @name? Then my own device leaves the name out. */
  blocked(name: string): boolean;
}
const whole = (v: unknown, top: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= top;
const NAME = /^@[a-z][a-z0-9_]{2,31}$/i;

async function ask(path: string): Promise<any> {
  const r = await fetch(`${API_URL}${path}`, { credentials: 'omit', signal: AbortSignal.timeout(15_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
/** Who has a house where. null: this server has no houses. */
export async function street(): Promise<Street | null> {
  const s = await ask('/houses'); if (!s) return null;
  const houses = (Array.isArray(s.houses) ? s.houses : []).filter((h: any) => h && whole(h.plot, 999) && whole(h.v, Number.MAX_SAFE_INTEGER)).map((h: any) => ({ plot: h.plot, v: h.v, name: typeof h.name === 'string' && NAME.test(h.name) ? h.name : '' }));
  return { plots: whole(s.plots, 999) ? s.plots : 0, houses, shut: (Array.isArray(s.shut) ? s.shut : []).filter((n: unknown) => whole(n, 999)) };
}
/** One house as it stands now; null when nothing stands there any more. */
export async function houseAt(plot: number): Promise<{ v: number; house: House } | null> {
  const h = await ask(`/houses/${plot}`);
  return h && whole(h.v, Number.MAX_SAFE_INTEGER) && typeof h.body === 'string' ? { v: h.v, house: fromText(h.body.slice(0, 4800)) } : null;
}
