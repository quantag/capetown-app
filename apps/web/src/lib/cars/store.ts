// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import { secureGet, secureSet } from '../storage';
import { arrived, sound, touched, type ToolItem } from '../tools/changed';

/**
 * "My cars": the cars somebody marked in the library, by their Wikidata numbers. Kept encrypted on the device and the
 * same on all of the person's devices (lib/tools/sync.ts); the newer list wins. Photos are never kept.
 */
export interface Kept { mine: number[]; v?: number }
export const MINE_MAX = 300;
const clean = (x: unknown): number[] => [...new Set((Array.isArray(x) ? x : []).filter((n): n is number => Number.isInteger(n) && n > 0 && n < 2 ** 32))].slice(0, MINE_MAX);

export async function read(): Promise<Kept> {
  const x = await secureGet<any>('cars').catch(() => undefined);
  return { mine: clean(x?.mine), ...(sound(x?.v) ? { v: x.v } : {}) };
}
let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
/** Marks a car or takes the mark away. With no account it asks for the sign-in: a list is kept in an account. */
export const mark = (q: number, on: boolean): Promise<Kept> => turn(async () => {
  if (isGuest()) throw needAccount('Your own list of cars is kept in your account, on all your devices. That works in GateCape, with a free account.');
  const old = await read(), mine = on ? clean([q, ...old.mine]) : old.mine.filter((x) => x !== q);
  const k: Kept = { mine, v: Math.max(Date.now(), (old.v ?? 0) + 1) };
  await secureSet('cars', k);
  touched();
  return k;
});
export const carItems = (): Promise<ToolItem[]> => turn(async () => { const k = await read(); return k.v ? [{ k: 'cars', id: 'cars', v: k.v, d: { mine: k.mine } }] : []; });
export const takeCars = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const i = items.filter((x) => x.k === 'cars' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0], old = await read();
  if (!i || i.v <= (old.v ?? 0)) return false;
  await secureSet('cars', { mine: clean((i.d as any).mine), v: i.v } satisfies Kept);
  arrived();
  return true;
});
