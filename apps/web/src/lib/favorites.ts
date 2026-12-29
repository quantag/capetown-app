// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from 'react';
import { ownKey } from './accounts';

/**
 * The games ('g:chess') and tools ('t:sheet') with a star: the folder Favorites of Apps, which is there while one has a
 * star. The person's devices share them, encrypted like every setting (lib/tools/kept.ts), and signing out takes them away.
 *
 * The list also remembers the stars that were taken off, each with its time: "+g:chess:<time> -t:sheet:<time>". So two
 * devices that changed different stars while apart keep both changes, and a star taken off does not come back.
 */
export const FAVORITES = 'capetown.favorites';
const KEY = ownKey(FAVORITES), MOST = 300;
/** A time after the year 2100 is none: later presses must stay possible. A fixed limit, so that every device reads a list the same way. */
const LAST = Date.UTC(2100, 0, 1);
export type StarKind = 'g' | 't';
type Star = { on: boolean; at: number };

const ENTRY = '[+-][gt]:[a-z0-9-]{1,40}:[0-9a-z]{1,9}';
const LIST = new RegExp(`^${ENTRY}( ${ENTRY}){0,${MOST - 1}}$`);
/** What the list may be, also when it comes from another device. */
export const favoritesOk = (v: string | null): boolean => v === null || (v.length <= MOST * 55 && LIST.test(v) && v.split(' ').every((e) => parseInt(e.slice(e.lastIndexOf(':') + 1), 36) < LAST));

function parse(v: string | null): Map<string, Star> {
  const out = new Map<string, Star>();
  if (!v || !favoritesOk(v)) return out;
  for (const e of v.split(' ')) {
    const [kind, id, t] = e.slice(1).split(':'), name = `${kind}:${id}`, at = parseInt(t, 36), old = out.get(name);
    if (!old || at > old.at) out.set(name, { on: e[0] === '+', at });
  }
  return out;
}
const write = (m: Map<string, Star>): string | null => [...m].sort(([a, x], [b, y]) => x.at - y.at || (a < b ? -1 : 1)).slice(-MOST).map(([n, s]) => `${s.on ? '+' : '-'}${n}:${s.at.toString(36)}`).join(' ') || null;

/** Two devices' lists as one: for every app the later press counts; of two at the same time, the star. */
export function joinFavorites(here: string | null, came: string | null): string | null {
  const out = parse(here);
  for (const [n, s] of parse(came)) { const o = out.get(n); if (!o || s.at > o.at || (s.at === o.at && s.on)) out.set(n, s); }
  return write(out);
}

const heard = new Set<() => void>();
const text = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
/** Writes the list, also one that came from another device, and tells the open page. */
export function setFavorites(v: string | null): void {
  try { if (v === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* not kept then */ }
  for (const f of [...heard]) f();
}
export function setStar(kind: StarKind, id: string, on: boolean): void {
  const m = parse(text()), name = `${kind}:${id}`;
  m.set(name, { on, at: Math.max(Date.now(), (m.get(name)?.at ?? 0) + 1) });
  setFavorites(write(m));
}

let last: string | null = null, names: string[] = [];
/** The names of the apps with a star, the first one given first. The same array until something changes. */
export function favorites(): string[] {
  const v = text();
  if (v !== last) { last = v; names = [...parse(v)].filter(([, s]) => s.on).map(([n]) => n); }
  return names;
}
function listen(f: () => void) {
  // Another window of the app writes the same list.
  const other = (e: StorageEvent) => { if (e.key === KEY || e.key === null) f(); };
  heard.add(f); window.addEventListener('storage', other);
  return () => { heard.delete(f); window.removeEventListener('storage', other); };
}
export const useFavorites = (): string[] => useSyncExternalStore(listen, favorites);
