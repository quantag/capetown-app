// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';
import type { Inside } from './inside';

/**
 * What the Monitor keeps, encrypted on this device: the web sites and servers that the person watches, and what the last
 * checks said. The list goes to the person's other devices, end-to-end encrypted as the settings of the other tools do
 * (lib/tools/sync.ts); the results stay where they were measured. GateCape's server keeps no list: it is asked about
 * one address at a time (apps/server/src/probe.ts).
 */
export interface Site { id: string; kind: 'web'; name: string; url: string; v?: number }
/** `ssh`: the server of the SSH client that it was taken from; only through that one can the Monitor look inside. */
export interface Machine { id: string; kind: 'ssh'; name: string; host: string; port: number; ssh?: string; /** The VPN profile it is reached through: then it is checked from the device (through.ts), not by the server. */ via?: string; v?: number }
/**
 * What an API's answer is to be like. `status`: the one good status (without it every 2xx is good). `ms`: slower than
 * this is bad. `text`: found somewhere in the answer; or `path` and `equals`: the value at a place in its JSON, as
 * status or checks.db.status. The same shape as the server's (apps/server/src/probe.ts, Want).
 */
export interface Want { status?: number; ms?: number; text?: string; path?: string; equals?: string }
/** A service's health address. No key and no header: GateCape's server asks, as anybody could. */
export interface Api { id: string; kind: 'api'; name: string; url: string; want: Want; v?: number }
export type Watched = Site | Machine | Api;
export const PATH = /^[A-Za-z0-9_-]{1,40}(\.[A-Za-z0-9_-]{1,40}){0,5}$/;
/** Reads an expectation; null when it is none. Always the keys in one order, so that two equal ones are equal as text. */
export function wantOf(d: any): Want | null {
  if (d === undefined) return {};
  if (!d || typeof d !== 'object' || Array.isArray(d) || Object.keys(d).some((k) => !['status', 'ms', 'text', 'path', 'equals'].includes(k))) return null;
  const w: Want = {};
  if (d.status !== undefined) { if (!Number.isInteger(d.status) || d.status < 100 || d.status > 599) return null; w.status = d.status; }
  if (d.ms !== undefined) { if (!Number.isInteger(d.ms) || d.ms < 50 || d.ms > 10_000) return null; w.ms = d.ms; }
  if (d.text !== undefined) { if (!text(d.text, 200, 1) || d.path !== undefined) return null; w.text = d.text; }
  if ((d.path === undefined) !== (d.equals === undefined)) return null;
  if (d.path !== undefined) { if (typeof d.path !== 'string' || !PATH.test(d.path) || !text(d.equals, 200)) return null; w.path = d.path; w.equals = d.equals; }
  return w;
}
/** One check. `level`: ok, warn (it answers, but something is to be looked at) or bad. `note` says what, in words. */
export interface Mark { t: number; level: 'ok' | 'warn' | 'bad'; ms?: number; status?: number; note?: string; /** Days the certificate is still good for. */ days?: number; hello?: string }
export interface Kept { list: Watched[]; gone: Record<string, number>; marks: Record<string, Mark[]>; inside: Record<string, { at: number; got: Inside }>; /** Minutes between checks while the window is open. */ every: number }

export const WATCHED_MAX = 30, MARKS_MAX = 120, EVERY = [1, 5, 15, 30, 60, 1440] as const;
const NAME = 'monitor';
const first = (): Kept => ({ list: [], gone: {}, marks: {}, inside: {}, every: 5 });

const isHost = (x: unknown): x is string => text(x, 253, 1) && /^[a-z0-9_.:-]+$/i.test(x);
const isPort = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 65535;
/** A web address as it is kept: http or https, a name, no user or password in it. Null: it is none. */
export function webAddress(typed: string): string | null {
  const t = typed.trim();
  if (!t || /\s/.test(t)) return null;
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`); } catch { return null; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || (!u.hostname.includes('.') && !u.hostname.startsWith('['))) return null;
  u.hash = '';
  return u.href.length <= 600 ? u.href : null;
}
/** Reads what another device or the store says is a watched thing; null when it is none. */
function sane(id: string, d: any): Watched | null {
  if (!d || !text(d.name, 60)) return null;
  if (d.kind === 'web') { const url = typeof d.url === 'string' ? webAddress(d.url) : null; return url && url === d.url ? { id, kind: 'web', name: d.name, url } : null; }
  if (d.kind === 'api') { const url = typeof d.url === 'string' ? webAddress(d.url) : null, want = wantOf(d.want); return url && url === d.url && want ? { id, kind: 'api', name: d.name, url, want } : null; }
  if (d.kind === 'ssh' && isHost(d.host) && isPort(d.port) && (d.ssh === undefined || isId(d.ssh)) && (d.via === undefined || isId(d.via))) return { id, kind: 'ssh', name: d.name, host: d.host.toLowerCase(), port: d.port, ...(d.ssh ? { ssh: d.ssh } : {}), ...(d.via ? { via: d.via } : {}) };
  return null;
}
const pub = (w: Watched) => (w.kind === 'web' ? { kind: w.kind, name: w.name, url: w.url } : w.kind === 'api' ? { kind: w.kind, name: w.name, url: w.url, want: w.want } : { kind: w.kind, name: w.name, host: w.host, port: w.port, ...(w.ssh ? { ssh: w.ssh } : {}), ...(w.via ? { via: w.via } : {}) });

export async function read(): Promise<Kept> {
  const d = first(), x = await secureGet<any>(NAME).catch(() => undefined);
  if (!x) return d;
  const list = (Array.isArray(x.list) ? x.list : []).map((w: any) => { const s = isId(w?.id) ? sane(w.id, w) : null; if (s && Number.isInteger(w.v)) s.v = w.v; return s; }).filter(Boolean).slice(0, WATCHED_MAX) as Watched[];
  const ids = new Set(list.map((w) => w.id)), only = <T,>(o: unknown): Record<string, T> => Object.fromEntries(Object.entries((o ?? {}) as Record<string, T>).filter(([k]) => ids.has(k)));
  return { list, gone: x.gone && typeof x.gone === 'object' ? x.gone : {}, marks: only<Mark[]>(x.marks), inside: only<{ at: number; got: Inside }>(x.inside), every: (EVERY as readonly number[]).includes(x.every) ? x.every : d.every };
}

let line: Promise<unknown> = Promise.resolve();
/** Changes what is kept, one change after the other, also between two windows of the app. What the other devices should know gets its version here. */
export function change(f: (k: Kept) => void): Promise<Kept> {
  let told = false;
  const run = async () => {
    const k = await read(), was = structuredClone(k.list);
    f(k);
    for (const id of Object.keys(k.marks)) if (!k.list.some((w) => w.id === id)) delete k.marks[id];
    for (const id of Object.keys(k.inside)) if (!k.list.some((w) => w.id === id)) delete k.inside[id];
    told = stamp(was, k.list, k.gone, pub);
    await secureSet(NAME, k);
    return k;
  };
  const next = line.then(() => (navigator.locks ? navigator.locks.request('capetown-monitor', run) as Promise<Kept> : run()));
  line = next.catch(() => {});
  return next.then((k) => { if (told) touched(); return k; });
}
/** Adds the result of a check to those of its site or server; the oldest make room. */
export const mark = (id: string, m: Mark): Promise<Kept> => change((k) => { if (k.list.some((w) => w.id === id)) k.marks[id] = [...(k.marks[id] ?? []), m].slice(-MARKS_MAX); });

export async function monitorItems(): Promise<ToolItem[]> { const k = await read(); return itemsOf('monitor', k.list, k.gone, pub); }
/** Takes the list of another device of mine: the newest version of each site or server wins. The results here stay. */
export async function takeMonitor(items: ToolItem[]): Promise<boolean> {
  const mine = items.filter((i) => i.k === 'monitor');
  if (!mine.length) return false;
  let changed = false;
  const run = async () => {
    const k = await read(), m = merge(k.list, k.gone, mine, WATCHED_MAX, (id, d) => sane(id, d));
    if (!m.changed) return;
    k.list = m.list; changed = true;
    for (const id of Object.keys(k.marks)) if (!k.list.some((w) => w.id === id)) delete k.marks[id];
    for (const id of Object.keys(k.inside)) if (!k.list.some((w) => w.id === id)) delete k.inside[id];
    await secureSet(NAME, k);
  };
  const next = line.then(() => (navigator.locks ? navigator.locks.request('capetown-monitor', run) : run()));
  line = next.catch(() => {});
  await next;
  if (changed) arrived();
  return changed;
}

export const titleOf = (w: Watched): string => w.name || (w.kind === 'ssh' ? w.host : new URL(w.url).host);
export const whereOf = (w: Watched): string => (w.kind !== 'ssh' ? w.url.replace(/\/$/, '') : w.port === 22 ? w.host : `${w.host}:${w.port}`);
/** How much of the kept checks answered well, in percent; null with fewer than two. */
export const shareUp = (marks: Mark[] | undefined): number | null => (marks && marks.length > 1 ? Math.round((marks.filter((m) => m.level !== 'bad').length / marks.length) * 1000) / 10 : null);
