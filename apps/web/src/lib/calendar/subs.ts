// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';
import { COLOURS, cleanEvent, type CalEvent } from './dates';

/**
 * Calendars of other services that the person follows by their address (a subscription): public holidays, a team's
 * calendar, their own calendar elsewhere. They are read-only here and live apart from the person's own events, so a
 * calendar from outside can never change or remove one of those.
 *
 * The list of them is the same on all of the person's devices (lib/tools/sync.ts). The events are not sent between
 * devices: each device fetches for itself (./fetch.ts) and keeps what it got, encrypted, for when there is no
 * connection. An address that is a secret (a private link) is not in the list at all: it is an entry of the Vault,
 * and the list holds that entry's id and the site it belongs to.
 *
 * Nothing is held in memory here: every call reads what is kept, so an account that leaves this device takes
 * everything along with its storage.
 */
export interface Sub {
  id: string; v?: number; name: string; colour: number;
  /** The address, when it is no secret. */
  address?: string;
  /** The Vault entry that holds a secret address, and the site (https://host) that address belongs to. */
  vault?: string; site?: string;
  /** A calendar of an account at a calendar server (CalDAV): where it lies at `site`. The Vault entry then holds the account's name and password. */
  dav?: string;
  /** Not shown for now. */
  off?: true;
}
interface Kept { subs: Sub[]; gone: Record<string, number> }
/** What this device got the last time it asked. */
export interface Got { at: number; mark?: string; events: CalEvent[]; /** Entries that were left out. */ lost?: number; error?: string }
/** By itself a calendar is fetched again after three hours, and after a failure not sooner than five minutes later. */
export const STALE_MS = 3 * 3_600_000, AGAIN_MS = 5 * 60_000;
export const SUBS_MAX = 20, SUB_EVENTS_MAX = 2000, NAME_MAX = 60;
const KEY = 'calendar-subs', K = 'calendar.sub', got = (id: string) => `calendar-sub.${id}`;
const SITE = /^https:\/\/[a-z0-9.-]{1,253}(:\d{1,5})?$/i;

/** A subscription as it may be kept, or null. It can come from another device, so nothing in it is taken on trust. */
export function cleanSub(id: string, d: unknown): Sub | null {
  const x = d as Partial<Sub> | null;
  if (!isId(id) || !x || typeof x !== 'object' || !text(x.name, NAME_MAX, 1)) return null;
  const out: Sub = { id, name: x.name.trim() || 'Calendar', colour: Number.isInteger(x.colour) && x.colour! >= 0 && x.colour! < COLOURS ? x.colour! : 0 };
  if (isId(x.vault) && typeof x.site === 'string' && SITE.test(x.site)) { out.vault = x.vault; out.site = x.site.toLowerCase(); if (x.dav !== undefined) { if (!text(x.dav, 1000, 1) || !x.dav.startsWith('/') || /[\s?#]/.test(x.dav)) return null; out.dav = x.dav; } }
  else if (text(x.address, 2000, 12) && /^https:\/\//i.test(x.address)) { try { const u = new URL(x.address); if (u.protocol !== 'https:' || u.username || u.password) return null; out.address = u.href; } catch { return null; } }
  else return null;
  if (x.off === true) out.off = true;
  return out;
}
const pub = ({ id: _i, v: _v, ...rest }: Sub) => rest;
async function read(): Promise<Kept> {
  const k = await secureGet<Kept>(KEY).catch(() => undefined), subs: Sub[] = [];
  for (const s of Array.isArray(k?.subs) ? k.subs : []) { const c = cleanSub(s?.id, s); if (c && subs.length < SUBS_MAX) subs.push({ ...c, ...(typeof s.v === 'number' ? { v: s.v } : {}) }); }
  return { subs, gone: k?.gone && typeof k.gone === 'object' ? Object.fromEntries(Object.entries(k.gone).filter(([id, v]) => isId(id) && typeof v === 'number')) : {} };
}
let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
const change = (f: (list: Sub[]) => Sub[]): Promise<void> => turn(async () => {
  const k = await read(), was = k.subs.map((s) => ({ ...s })), now = f(k.subs);
  const told = stamp(was, now, k.gone, pub);
  await secureSet(KEY, { subs: now, gone: k.gone } satisfies Kept);
  if (told) touched();
});

export const subs = async (): Promise<Sub[]> => (await read()).subs;
/** Keeps a new or changed subscription. */
export async function putSub(s: Sub): Promise<void> {
  const c = cleanSub(s.id, s);
  if (!c) throw new Error('This calendar cannot be kept.');
  await change((list) => {
    const at = list.findIndex((x) => x.id === s.id);
    if (at < 0 && list.length >= SUBS_MAX) throw new Error(`You can follow up to ${SUBS_MAX} calendars.`);
    return at < 0 ? [...list, c] : list.map((x) => (x.id === s.id ? c : x));
  });
}
export async function dropSub(id: string): Promise<void> {
  await change((list) => list.filter((x) => x.id !== id));
  await secureDelete(got(id)).catch(() => {});
}

/** What this device has of a calendar; null before its first fetch. */
export async function subGot(id: string): Promise<Got | null> {
  const g = await secureGet<Got>(got(id)).catch(() => undefined);
  if (!g || typeof g.at !== 'number' || !Array.isArray(g.events)) return null;
  return g;
}
/** Keeps what was fetched. The events were read from a file of somebody else and are cleaned once more; none reminds. */
export async function keepGot(id: string, g: { at: number; mark?: string; events: Omit<CalEvent, 'v'>[]; lost?: number }): Promise<Got> {
  const events: CalEvent[] = [];
  let lost = g.lost ?? 0;
  for (const e of g.events) {
    const { remind: _r, colour: _c, ...rest } = e as CalEvent, c = events.length < SUB_EVENTS_MAX ? cleanEvent({ ...rest, v: 1 }) : null;
    if (c) events.push(c); else lost++;
  }
  const out: Got = { at: g.at, events, ...(g.mark ? { mark: g.mark } : {}), ...(lost ? { lost } : {}) };
  await secureSet(got(id), out);
  return out;
}
/** The last try failed; what was fetched before stays. */
export async function keepError(id: string, error: string): Promise<void> {
  const g = await subGot(id);
  await secureSet(got(id), { at: g?.at ?? 0, events: g?.events ?? [], ...(g?.mark ? { mark: g.mark } : {}), error: error.slice(0, 300) } satisfies Got);
}
/** The site answered that nothing changed. */
export async function keepSame(id: string, at: number): Promise<void> {
  const g = await subGot(id);
  if (g) await secureSet(got(id), { at, events: g.events, ...(g.mark ? { mark: g.mark } : {}), ...(g.lost ? { lost: g.lost } : {}) } satisfies Got);
}

// ---------- the list on all devices ----------
export const subItems = (): Promise<ToolItem[]> => turn(async () => { const k = await read(); return itemsOf(K, k.subs, k.gone, pub); });
export const takeSubs = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const mine = items.filter((i) => i.k === K);
  if (!mine.length) return false;
  const k = await read(), before = new Set(k.subs.map((s) => s.id));
  const r = merge(k.subs, k.gone, mine, SUBS_MAX, (id, d) => cleanSub(id, d));
  if (!r.changed) return false;
  await secureSet(KEY, { subs: r.list, gone: k.gone } satisfies Kept);
  // What a calendar that is gone left on this device goes too.
  const now = new Set(r.list.map((s) => s.id));
  for (const id of before) if (!now.has(id)) await secureDelete(got(id)).catch(() => {});
  arrived();
  return true;
});
