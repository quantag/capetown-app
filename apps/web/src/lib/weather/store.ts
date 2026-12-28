// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from '../apiUrl';
import { secureGet, secureSet } from '../storage';
import { arrived, sound, touched, type ToolItem } from '../tools/changed';
import { isForecast, units, type Forecast, type TempUnit, type WindUnit } from './forecast';
import type { Place } from './places';

/** What the Weather tool keeps, encrypted on this device only: the chosen towns, the units, and the last forecasts for when there is no connection. */
export interface Kept { places: Place[]; at: string | null; temp: TempUnit; wind: WindUnit; /** The person chose the units themselves. */ mine?: boolean; got: Record<string, { f: Forecast; asked: number }>; /** The version of the towns and units, for the person's other devices. */ v?: number; /** Chosen before devices shared their towns, and not joined with another device's yet. */ apart?: true }
export const PLACES_MAX = 12;
export const keyOf = (p: Place): string => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

const isPlace = (p: any): p is Place => !!p && typeof p.name === 'string' && typeof p.country === 'string' && typeof p.zone === 'string' && (p.state === undefined || typeof p.state === 'string') && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
/** Celsius and km/h for everybody: the language of a browser says little about where somebody lives. Other units only by the person's own choice. */
const first = (): Kept => ({ places: [], at: null, temp: 'c', wind: 'kmh', got: {} });
export async function read(): Promise<Kept> {
  const d = first(), x = await secureGet<any>('weather').catch(() => undefined);
  if (!x) return d;
  const places = (Array.isArray(x.places) ? x.places : []).filter(isPlace).slice(0, PLACES_MAX), keys = new Set(places.map(keyOf));
  const got = Object.fromEntries(Object.entries(x.got ?? {}).filter(([k, v]: [string, any]) => keys.has(k) && isForecast(v?.f) && Number.isFinite(v.asked))) as Kept['got'];
  return { places, at: keys.has(x.at) ? x.at : places.length ? keyOf(places[0]) : null, ...units(x, d), got, ...(sound(x.v) ? { v: x.v } : {}), ...(x.apart === true ? { apart: true as const } : {}) };
}
/** The towns and the units: what the person chose, and what their other devices get. Forecasts are not part of it. */
const chosen = (k: Kept) => ({ places: k.places, temp: k.temp, wind: k.wind, ...(k.mine ? { mine: true } : {}) });
let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
/** Keeps it. A choice that differs from what was kept gets a newer version and goes to the other devices. */
export const write = (k: Kept): Promise<void> => turn(async () => {
  const old = await read(), moved = JSON.stringify(chosen(old)) !== JSON.stringify(chosen(k));
  if (moved) k.v = Math.max(Date.now(), (old.v ?? 0) + 1); else if (old.v) k.v = old.v;
  if (old.apart && !k.apart) k.apart = true;
  await secureSet('weather', k);
  if (moved) touched();
});
/**
 * Towns that were chosen before the devices shared them have no version. They get one the first time this is asked, so
 * that they go to the other devices too; `apart` says that they were never joined with another device's.
 */
export const weatherItems = (): Promise<ToolItem[]> => turn(async () => {
  const k = await read();
  if (!k.v && (k.places.length || k.mine)) { k.v = Date.now(); k.apart = true; await secureSet('weather', k); }
  return k.v ? [{ k: 'weather', id: 'weather', v: k.v, d: chosen(k) }] : [];
});
/**
 * The towns and units of another device of mine, if they are newer than those here. The forecasts that are here stay.
 * Towns that this device chose on its own before the devices shared them are not lost to the other device's list: they
 * are added to it, once, and the joined list goes back.
 */
export const takeWeather = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const i = items.filter((x) => x.k === 'weather' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0], old = await read();
  if (!i || i.v <= (old.v ?? 0)) return false;
  const d = i.d as any, came: Place[] = (Array.isArray(d.places) ? d.places : []).filter(isPlace).slice(0, PLACES_MAX).map((p: Place) => ({ name: p.name.slice(0, 200), country: p.country.slice(0, 100), zone: p.zone.slice(0, 100), ...(p.state ? { state: p.state.slice(0, 200) } : {}), lat: p.lat, lon: p.lon }));
  const has = new Set<string>(came.map(keyOf)), own = old.apart || !old.v ? old.places.filter((p) => !has.has(keyOf(p))) : [];
  const places = [...came, ...own].slice(0, PLACES_MAX), joined = places.length > came.length;
  const keys = new Set<string>(places.map(keyOf));
  await secureSet('weather', { places, at: old.at && keys.has(old.at) ? old.at : places.length ? keyOf(places[0]) : null, ...units(d), got: Object.fromEntries(Object.entries(old.got).filter(([k]) => keys.has(k))), v: joined ? Math.max(Date.now(), i.v + 1) : i.v } satisfies Kept);
  if (joined) touched();
  arrived();
  return true;
});

/**
 * Asks our server, which asks MET Norway. Sent are the town's coordinates and nothing else: no account and no token,
 * so the server cannot tell from the request who looks.
 */
export async function ask(p: Place, stop: AbortSignal): Promise<Forecast> {
  const r = await fetch(`${API_URL}/weather`, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lat: p.lat, lon: p.lon }), signal: stop }).catch((e) => { throw stop.aborted ? e : new Error('No connection to the server.'); });
  if (r.status === 404) throw new Error('This server has no weather yet.');
  if (r.status === 429) throw new Error('That was a lot of towns. Try again in a few minutes.');
  const f = r.ok ? await r.json().catch(() => null) : null;
  if (!isForecast(f)) throw new Error('The forecast cannot be loaded right now. Try again in a few minutes.');
  return f;
}
