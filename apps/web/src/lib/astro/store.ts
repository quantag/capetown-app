// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from '../apiUrl';
import { secureGet, secureSet } from '../storage';
import { arrived, sound, touched, type ToolItem } from '../tools/changed';
import type { Place } from '../weather/places';
import { isOrbits, type Orbits } from './orbits';

/**
 * What Astro keeps, encrypted on the device: the place the sky is shown for, what the map shows, and the last orbits of
 * the satellites for when there is no connection. The place and the switches are the same on all the person's devices.
 */
export interface Kept {
  place: Place | null;
  /** On the map: the lines of the constellations, the names, the satellites. */ lines: boolean; names: boolean; sats: boolean;
  orbits?: { o: Orbits; asked: number };
  /** The version of the place and the switches, for the person's other devices. */ v?: number;
}
const isPlace = (p: any): p is Place => !!p && typeof p.name === 'string' && typeof p.country === 'string' && typeof p.zone === 'string' && (p.state === undefined || typeof p.state === 'string') && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
const trim = (p: Place): Place => ({ name: p.name.slice(0, 200), country: p.country.slice(0, 100), zone: p.zone.slice(0, 100), ...(p.state ? { state: p.state.slice(0, 200) } : {}), lat: p.lat, lon: p.lon });
const flag = (x: unknown, d: boolean): boolean => (typeof x === 'boolean' ? x : d);
const from = (x: any): Kept => ({ place: isPlace(x?.place) ? trim(x.place) : null, lines: flag(x?.lines, true), names: flag(x?.names, true), sats: flag(x?.sats, true) });

export async function read(): Promise<Kept> {
  const x = await secureGet<any>('astro').catch(() => undefined);
  const k = from(x);
  if (x?.orbits && isOrbits(x.orbits.o) && Number.isFinite(x.orbits.asked)) k.orbits = { o: x.orbits.o, asked: x.orbits.asked };
  if (sound(x?.v)) k.v = x.v;
  return k;
}
/** What the person chose, and what their other devices get. The orbits are not part of it. */
const chosen = (k: Kept) => ({ place: k.place, lines: k.lines, names: k.names, sats: k.sats });
let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
/** Keeps it. A choice that differs from what was kept gets a newer version and goes to the other devices. */
export const write = (k: Kept): Promise<void> => turn(async () => {
  const old = await read(), moved = JSON.stringify(chosen(old)) !== JSON.stringify(chosen(k));
  if (moved) k.v = Math.max(Date.now(), (old.v ?? 0) + 1); else if (old.v) k.v = old.v;
  await secureSet('astro', k);
  if (moved) touched();
});
export const astroItems = (): Promise<ToolItem[]> => turn(async () => { const k = await read(); return k.v ? [{ k: 'astro', id: 'astro', v: k.v, d: chosen(k) }] : []; });
/** The place and switches of another device of mine, if they are newer than those here. The orbits that are here stay. */
export const takeAstro = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const i = items.filter((x) => x.k === 'astro' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0], old = await read();
  if (!i || i.v <= (old.v ?? 0)) return false;
  await secureSet('astro', { ...from(i.d), ...(old.orbits ? { orbits: old.orbits } : {}), v: i.v } satisfies Kept);
  arrived();
  return true;
});

/** The town the Weather shows, for somebody who opens Astro the first time: one question less. */
export async function weatherTown(): Promise<Place | null> {
  const x = await secureGet<any>('weather').catch(() => undefined), list: any[] = Array.isArray(x?.places) ? x.places.filter(isPlace) : [];
  const p = list.find((q) => `${q.lat.toFixed(2)},${q.lon.toFixed(2)}` === x?.at) ?? list[0];
  return p ? trim(p) : null;
}

/** How long orbits are good before our server is asked again; it has new ones every few hours. */
export const ORBITS_FRESH_MS = 6 * 3600_000;
/**
 * Asks our server for the orbits of the satellites one can see. Nothing is sent with the question: no account, no
 * token, no place. Where they pass is worked out on the device.
 */
export async function askOrbits(stop?: AbortSignal): Promise<Orbits> {
  const r = await fetch(`${API_URL}/sky/satellites`, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop }).catch((e) => { throw stop?.aborted ? e : new Error('No connection to the server.'); });
  if (r.status === 404) throw new Error('This server has no satellites yet.');
  if (r.status === 429) throw new Error('That was asked too often. Try again in a few minutes.');
  const o = r.ok ? await r.json().catch(() => null) : null;
  if (!isOrbits(o)) throw new Error('The satellites cannot be loaded right now. Try again later.');
  return o;
}
