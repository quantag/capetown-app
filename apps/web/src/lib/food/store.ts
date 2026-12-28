// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, docsChanged, isId, sound, text, touched, type ToolItem } from '../tools/changed';
import type { DocSync } from '../tools/docs';
import { N_COUNT } from './n';
import { LIMITS } from './limits';
import type { Me } from './body';

/**
 * What the Food tool keeps: the diary (what was eaten and drunk, each entry with its nutrients as they were worked
 * out when it was written) and the person's own details (sex, weight, height, year of birth, country). All of it is
 * encrypted on the device like the messages, and goes to the person's own devices and to nobody else, over the
 * hidden own-devices group: GateCape's server can read neither an entry nor that it is one. Nothing of it is ever
 * sent to a server to be looked up or judged; the food table and the reckoning are on the device.
 *
 * The diary is kept by month, one box each, so a year of entries is not read and written for one breakfast. Every
 * entry has a version, the time of its last change; the newest wins between devices. A deleted entry leaves its id
 * and version behind for 400 days, so that a device that was away does not bring it back. Only what changed travels
 * (`owed`); a device that is linked gets everything (`whole`).
 */
export interface Entry {
  id: string; v: number;
  /** The day it belongs to, as the person's calendar had it: 2026-12-28. */
  day: string;
  /** When it was eaten or drunk, in ms. The alcohol estimate needs the hour. */
  t: number;
  name: string;
  /** Its weight in grams, and for a drink also its millilitres. */
  g: number; ml?: number;
  drink?: true;
  /** The nutrients of this amount, in the order of N (./find.ts). */
  n: number[];
  /** Which food of the table it is, if it is one: so the amount can be changed later. */
  f?: number;
}
export const ENTRIES_MAX = 30_000, NAME_MAX = 160;
const K = 'food', BOX = (month: string) => `food:${month}`, STATE = 'food-sync', ME = 'food-me', GONE_MS = 400 * 86_400_000;
/** How long after a change an entry goes to the other devices. */
export const SEND_WAIT = 4000;
interface State { months: string[]; gone: Record<string, number>; owed: string[]; count: number }

export const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x);
export const dayOf = (t: number): string => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** An entry from the store or from another device, checked; null: not one. */
export function clean(x: any): Entry | null {
  if (!x || !isId(x.id) || !sound(x.v) || !isDay(x.day) || !text(x.name, NAME_MAX, 1)) return null;
  if (!Number.isFinite(x.t) || x.t <= 0 || !(x.g > 0) || x.g > 20_000) return null;
  if (!Array.isArray(x.n) || x.n.length !== N_COUNT || !x.n.every((v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6)) return null;
  return { id: x.id.toLowerCase(), v: x.v, day: x.day, t: x.t, name: x.name, g: x.g, ...(x.ml > 0 && x.ml < 20_000 ? { ml: x.ml } : {}), ...(x.drink === true ? { drink: true } : {}), n: x.n.map((v: number) => Math.round(v * 100) / 100), ...(Number.isInteger(x.f) && x.f >= 0 ? { f: x.f } : {}) };
}

let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
let timer: ReturnType<typeof setTimeout> | undefined;
const soon = () => { clearTimeout(timer); timer = setTimeout(() => { for (const f of [...docsChanged]) try { f(); } catch (e) { console.warn(e); } }, SEND_WAIT); };

async function state(): Promise<State> {
  const s = await secureGet<Partial<State>>(STATE).catch(() => undefined);
  return { months: Array.isArray(s?.months) ? s.months.filter((m) => /^\d{4}-\d\d$/.test(m)) : [], gone: { ...s?.gone }, owed: Array.isArray(s?.owed) ? s.owed.filter(isId) : [], count: Number.isInteger(s?.count) ? s!.count! : 0 };
}
async function month(m: string): Promise<Map<string, Entry>> {
  const list = await secureGet<unknown[]>(BOX(m)).catch(() => undefined), out = new Map<string, Entry>();
  for (const x of Array.isArray(list) ? list : []) { const e = clean(x); if (e && e.day.startsWith(m)) out.set(e.id, e); }
  return out;
}
const put = (m: string, box: Map<string, Entry>) => secureSet(BOX(m), [...box.values()]);
async function keep(s: State): Promise<void> {
  const now = Date.now();
  for (const [id, v] of Object.entries(s.gone)) if (v < now - GONE_MS) delete s.gone[id];
  await secureSet(STATE, s);
}
/** Where an entry is, when only its id is known. */
async function whereIs(s: State, id: string): Promise<{ m: string; box: Map<string, Entry> } | null> {
  for (const m of [...s.months].reverse()) { const box = await month(m); if (box.has(id)) return { m, box }; }
  return null;
}

/** The entries of these days, the earliest first. */
export const entriesOf = (days: string[]): Promise<Entry[]> => turn(async () => {
  const out: Entry[] = [];
  for (const m of new Set(days.map((d) => d.slice(0, 7)))) for (const e of (await month(m)).values()) if (days.includes(e.day)) out.push(e);
  return out.sort((a, b) => a.t - b.t);
});

/** The entries of the newest `count` days that have any, and whether there are older ones. */
export const newestDays = (count: number): Promise<{ entries: Entry[]; more: boolean }> => turn(async () => {
  const byDay = new Map<string, Entry[]>();
  for (const m of [...(await state()).months].reverse()) {
    for (const e of (await month(m)).values()) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
    if (byDay.size > count) break;
  }
  const days = [...byDay.keys()].sort().reverse();
  return { entries: days.slice(0, count).flatMap((d) => byDay.get(d)!), more: days.length > count };
});

/** Writes new and changed entries, each with a newer version, and tells the other devices. Returns them as kept. */
export const saveEntries = (list: Omit<Entry, 'v'>[]): Promise<Entry[]> => turn(async () => {
  const s = await state(), now = Date.now(), out: Entry[] = [], boxes = new Map<string, Map<string, Entry>>();
  const box = async (m: string) => boxes.get(m) ?? boxes.set(m, await month(m)).get(m)!;
  for (const x of list) {
    const m = String(x.day).slice(0, 7), b = await box(m);
    let old = b.get(x.id);
    // An entry moved to a day of another month leaves its old box.
    if (!old) { const at = await whereIs(s, x.id); if (at && at.m !== m) { old = at.box.get(x.id); (await box(at.m)).delete(x.id); } }
    const e = clean({ ...x, v: Math.max(now, (old?.v ?? s.gone[x.id] ?? 0) + 1) });
    if (!e) throw new Error('This entry cannot be saved.');
    if (!old && s.count >= ENTRIES_MAX) throw new Error(`The diary holds up to ${ENTRIES_MAX} entries. Delete old ones first.`);
    if (!old) s.count++;
    b.set(e.id, e); delete s.gone[e.id];
    if (!s.owed.includes(e.id)) s.owed.push(e.id);
    if (!s.months.includes(m)) s.months = [...s.months, m].sort();
    out.push(e);
  }
  for (const [m, b] of boxes) await put(m, b);
  await keep(s);
  if (out.length) soon();
  return out;
});

/** Deletes entries here and on the other devices. */
export const dropEntries = (list: { id: string; day: string }[]): Promise<void> => turn(async () => {
  const s = await state(), now = Date.now();
  let moved = false;
  for (const m of new Set(list.map((e) => e.day.slice(0, 7)))) {
    const b = await month(m);
    for (const { id } of list) { const old = b.get(id); if (!old) continue; b.delete(id); s.gone[id] = Math.max(now, old.v + 1); s.count = Math.max(0, s.count - 1); if (!s.owed.includes(id)) s.owed.push(id); moved = true; }
    await put(m, b);
  }
  if (moved) { await keep(s); soon(); }
});

// ---------- the person's other devices ----------
async function everything(s: State): Promise<Entry[]> { const out: Entry[] = []; for (const m of s.months) out.push(...(await month(m)).values()); return out; }
const stones = (s: State): ToolItem[] => Object.entries(s.gone).map(([id, v]) => ({ k: K, id, v, gone: true as const }));
async function take(items: ToolItem[]): Promise<{ changed: boolean; want: string[] }> {
  const mine = items.filter((i) => i.k === K && isId(i.id) && sound(i.v));
  if (!mine.length) return { changed: false, want: [] };
  const s = await state(), want: string[] = [], boxes = new Map<string, Map<string, Entry>>();
  const box = async (m: string) => boxes.get(m) ?? boxes.set(m, await month(m)).get(m)!;
  let changed = false;
  for (const i of mine) {
    const id = i.id.toLowerCase();
    if ((s.gone[id] ?? 0) >= i.v) continue;
    if (i.gone === true) {
      const at = await whereIs(s, id), b = at && await box(at.m), old = b?.get(id);
      if (old && old.v >= i.v) continue;
      if (old) { b!.delete(id); s.count = Math.max(0, s.count - 1); }
      s.gone[id] = i.v; s.owed = s.owed.filter((x) => x !== id); changed = true;
      continue;
    }
    if (i.d === undefined) { const at = await whereIs(s, id); if (!at || at.box.get(id)!.v < i.v) want.push(id); continue; }
    const e = clean({ ...(i.d as object), id, v: i.v });
    if (!e) continue;
    const m = e.day.slice(0, 7), b = await box(m);
    let old = b.get(id);
    if (!old) { const at = await whereIs(s, id); if (at && at.m !== m) { old = at.box.get(id); if (old && old.v < i.v) (await box(at.m)).delete(id); } }
    if (old && old.v >= i.v) continue;
    if (!old && s.count >= ENTRIES_MAX) continue;
    if (!old) s.count++;
    b.set(id, e); delete s.gone[id]; s.owed = s.owed.filter((x) => x !== id);
    if (!s.months.includes(m)) s.months = [...s.months, m].sort();
    changed = true;
  }
  if (!changed) return { changed, want };
  for (const [m, b] of boxes) await put(m, b);
  await keep(s);
  arrived();
  return { changed, want };
}
export const foodDocs: DocSync & { whole(): Promise<ToolItem[]> } = {
  k: K,
  // How the documents of other tools say that they changed; entries say it by saveEntries and dropEntries.
  changed: async () => {}, removed: async () => {},
  heads: () => turn(async () => { const s = await state(); return [...(await everything(s)).map((e) => ({ k: K, id: e.id, v: e.v })), ...stones(s)]; }),
  whole: () => turn(async () => { const s = await state(); return [...(await everything(s)).map((e) => ({ k: K, id: e.id, v: e.v, d: e })), ...stones(s)]; }),
  owed: () => turn(async () => {
    const s = await state(), items: ToolItem[] = [];
    for (const id of s.owed) {
      if (s.gone[id] !== undefined) { items.push({ k: K, id, v: s.gone[id], gone: true }); continue; }
      const e = (await whereIs(s, id))?.box.get(id);
      if (e) items.push({ k: K, id, v: e.v, d: e });
    }
    return {
      items,
      // What changed again while this was on its way is still owed.
      done: () => turn(async () => {
        const now = await state(), sent = new Map(items.map((i) => [i.id, i.v]));
        const left: string[] = [];
        for (const id of now.owed) {
          if (!sent.has(id)) { left.push(id); continue; }
          const v = now.gone[id] ?? (await whereIs(now, id))?.box.get(id)?.v;
          if (v !== undefined && v !== sent.get(id)) left.push(id);
        }
        if (left.length !== now.owed.length) { now.owed = left; await keep(now); }
      }),
    };
  }),
  full: (ids) => turn(async () => { const s = await state(), out: ToolItem[] = []; for (const raw of ids) { const id = String(raw).toLowerCase(), e = isId(id) ? (await whereIs(s, id))?.box.get(id) : undefined; if (e) out.push({ k: K, id, v: e.v, d: e }); } return out; }),
  take: (items) => turn(() => take(items)),
};

// ---------- the person's own details ----------
const num = (x: unknown, min: number, max: number): number | undefined => (typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? x : undefined);
/** The details from the store or from another device, each one checked on its own. */
export function cleanMe(x: any): Me {
  const kg = num(x?.kg, 25, 400), cm = num(x?.cm, 100, 260), born = num(x?.born, 1900, new Date().getFullYear());
  return {
    ...(x?.sex === 'm' || x?.sex === 'f' ? { sex: x.sex } : {}), ...(kg ? { kg } : {}), ...(cm ? { cm } : {}), ...(born && Number.isInteger(born) ? { born } : {}),
    ...([1, 2, 3, 4].includes(x?.move) ? { move: x.move } : {}), ...(LIMITS.some((l) => l.code === x?.country) ? { country: x.country } : {}), ...(x?.fresh === true ? { fresh: true } : {}),
  };
}
export const readMe = async (): Promise<Me & { v?: number }> => { const x = await secureGet<any>(ME).catch(() => undefined); return { ...cleanMe(x), ...(sound(x?.v) ? { v: x.v } : {}) }; };
export const writeMe = (me: Me): Promise<void> => turn(async () => {
  const old = await readMe(), next = cleanMe(me);
  if (JSON.stringify(cleanMe(old)) === JSON.stringify(next)) return;
  await secureSet(ME, { ...next, v: Math.max(Date.now(), (old.v ?? 0) + 1) });
  touched();
});
export const meItems = async (): Promise<ToolItem[]> => { const me = await readMe(); return me.v ? [{ k: 'food.me', id: 'me', v: me.v, d: cleanMe(me) }] : []; };
/** The details that another device of mine has, if they are newer than those here. */
export const takeMe = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const i = items.filter((x) => x.k === 'food.me' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0], old = await readMe();
  if (!i || i.v <= (old.v ?? 0)) return false;
  await secureSet(ME, { ...cleanMe(i.d), v: i.v });
  arrived();
  return true;
});
