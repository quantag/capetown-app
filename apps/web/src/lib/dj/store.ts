// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, itemsOf, merge, sound, stamp, touched, type ToolItem } from '../tools/changed';
import { TRACKS_MAX, clean, cleanKept, empty, none, type Choice, type Kept, type Marks } from './choice';

/** The DJ app's settings and the marks of tracks, encrypted on this device and the same on all of a person's devices (lib/tools/sync.ts). */
interface Store { set: Choice; tracks: Kept[]; gone: Record<string, number> }
const chosen = ({ v: _, ...c }: Choice) => c, marks = ({ id: _, v: __, ...m }: Kept) => m;
const load = async (): Promise<Store> => {
  const x = await secureGet<any>('dj').catch(() => undefined), gone: Record<string, number> = {};
  for (const [id, v] of Object.entries(x?.gone ?? {})) if (sound(v)) gone[id] = v;
  return { set: clean(x?.set), tracks: (Array.isArray(x?.tracks) ? x.tracks : []).flatMap((t: any) => { const k = cleanKept(t?.id, t); return k ? [{ ...k, ...(sound(t.v) ? { v: t.v } : {}) }] : []; }).slice(0, TRACKS_MAX), gone };
};
let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };

export const readChoice = (): Promise<Choice> => turn(async () => (await load()).set);
export const writeChoice = (c: Choice): Promise<void> => turn(async () => {
  const s = await load(), now = chosen(clean(c));
  if (JSON.stringify(chosen(s.set)) === JSON.stringify(now)) return;
  await secureSet('dj', { ...s, set: { ...now, v: Math.max(Date.now(), (s.set.v ?? 0) + 1) } });
  touched();
});
export const readMarks = (id: string): Promise<Marks> => turn(async () => { const t = (await load()).tracks.find((x) => x.id === id); return t ? marks(t) : none(); });
/** The track worked on last stands first; the oldest ones are forgotten when there are too many. */
export const writeMarks = (id: string, m: Marks): Promise<void> => turn(async () => {
  const s = await load(), k = cleanKept(id, m); if (!k) return;
  const list = [...(empty(k) ? [] : [k]), ...s.tracks.filter((t) => t.id !== id).map((t) => ({ ...t }))].slice(0, TRACKS_MAX);
  if (!stamp(s.tracks, list, s.gone, marks)) return;
  await secureSet('dj', { ...s, tracks: list });
  touched();
});
export const djItems = (): Promise<ToolItem[]> => turn(async () => { const s = await load(); return [...(s.set.v ? [{ k: 'dj', id: 'dj', v: s.set.v, d: chosen(s.set) }] : []), ...itemsOf('dj.track', s.tracks, s.gone, marks)]; });
/** What another device of mine has, where it is newer than what is here. */
export const takeDj = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const s = await load(); let changed = false;
  const i = items.filter((x) => x.k === 'dj' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0];
  if (i && i.v > (s.set.v ?? 0)) { s.set = { ...chosen(clean(i.d)), v: i.v }; changed = true; }
  const m = merge(s.tracks, s.gone, items.filter((x) => x.k === 'dj.track'), TRACKS_MAX, (id, d) => cleanKept(id, d));
  if (m.changed) { s.tracks = m.list; changed = true; }
  if (changed) { await secureSet('dj', s); arrived(); }
  return changed;
});
