// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, docsChanged, isId, sound, type ToolItem } from './changed';

/**
 * Documents of a tool on all of a person's devices: spreadsheets, tapes of the Pocket Synth. They are larger than a
 * list of servers, so they travel in another way than the lists (./sync.ts):
 *
 * - A device says which documents it has with their versions only (`heads`). Who lacks one, or has an older one, asks
 *   for exactly that one (`want`), and gets it whole.
 * - A document that changed here goes to the other devices by itself, once it has been left alone for a while.
 * - The version of a document is the time of its last change (`at`); the newest wins. Each one names the version it was
 *   made from (`w`): where the receiving device holds another one than that, both people's work is kept, the older as
 *   "(other copy)". The same when one device deleted what the other changed.
 * - A document over the limit of its kind stays on the device where it is.
 */
export interface DocInfo { id: string; name: string; at: number }
export interface DocKind<T extends DocInfo> {
  /** The name of the kind in what is sent. */
  k: string;
  /** The largest document that travels, in characters of its JSON, and how many a device takes. */
  limit: number; max: number; nameMax: number;
  list(): Promise<DocInfo[]>;
  load(id: string): Promise<T | null | undefined>;
  /** Writes a document that came from another device, without calling `changed`. */
  put(d: T): Promise<void>;
  drop(id: string): Promise<void>;
  /** A document from outside, checked; null: not one. */
  from(x: unknown): T | null;
}
interface State {
  /** Deleted ones, with the version of the deleting. */
  gone: Record<string, number>;
  /** The version of each document that the other devices and this one last had in common. */
  base: Record<string, number>;
  /** Changed or deleted here and not sent yet. */
  owed: string[];
  /** Too large to travel, at this version. */
  big: Record<string, number>;
}
export interface DocSync {
  k: string;
  changed(id: string): Promise<void>;
  removed(id: string, at: number): Promise<void>;
  heads(): Promise<ToolItem[]>;
  owed(): Promise<{ items: ToolItem[]; done: () => Promise<void> }>;
  full(ids: string[]): Promise<ToolItem[]>;
  take(items: ToolItem[]): Promise<{ changed: boolean; want: string[] }>;
  /** For a kind of many small things: all of them as they are, in place of `heads`, for a device that may lack them. */
  whole?(): Promise<ToolItem[]>;
}

const DAY = 86_400_000, GONE_MS = 400 * DAY;
/** How long a document is left alone before it goes to the other devices: not after every keystroke. */
export const DOC_WAIT = 15_000;

/** Something of a document came from another device: an open window shows it, or closes what was deleted. */
const docArrived = new Set<(k: string, id: string, gone: boolean) => void>();
export const onDocArrived = (f: (k: string, id: string, gone: boolean) => void) => { docArrived.add(f); return () => { docArrived.delete(f); }; };

export function docSync<T extends DocInfo>(o: DocKind<T>): DocSync {
  const KEY = `${o.k}-sync`;
  let queue: Promise<unknown> = Promise.resolve();
  const turn = <R>(f: () => Promise<R>): Promise<R> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
  const read = async (): Promise<State> => {
    const s = await secureGet<Partial<State>>(KEY).catch(() => undefined);
    return { gone: { ...s?.gone }, base: { ...s?.base }, owed: Array.isArray(s?.owed) ? [...s!.owed!] : [], big: { ...s?.big } };
  };
  const write = (s: State) => secureSet(KEY, s);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => { for (const f of [...docsChanged]) try { f(); } catch (e) { console.warn(e); } }, DOC_WAIT); };
  /** Refused in this visit: not asked for again and again. */
  const refused = new Map<string, number>();

  /** A document as it travels, or null when it is too large. */
  const item = (d: T, s: State): ToolItem | null => {
    if (!isId(d.id) || !sound(d.at)) return null;
    if (JSON.stringify(d).length > o.limit) { s.big[d.id] = d.at; return null; }
    delete s.big[d.id];
    return { k: o.k, id: d.id, v: d.at, ...(s.base[d.id] !== undefined ? { w: s.base[d.id] } : {}), d };
  };
  const stone = (id: string, s: State): ToolItem => ({ k: o.k, id, v: s.gone[id], gone: true, ...(s.base[id] !== undefined ? { w: s.base[id] } : {}) });
  /** What this device has and the others never saw is kept beside what comes in its place. */
  const keepCopy = async (id: string, s: State) => {
    const d = await o.load(id);
    if (!d) return;
    const copy: T = { ...d, id: crypto.randomUUID(), name: `${d.name.slice(0, o.nameMax - 13)} (other copy)`, at: Date.now() };
    await o.put(copy);
    s.owed.push(copy.id);
  };

  return {
    k: o.k,
    changed: (id) => turn(async () => {
      const s = await read();
      if (!s.owed.includes(id)) { s.owed.push(id); await write(s); }
      soon();
    }),
    removed: (id, at) => turn(async () => {
      const s = await read(), now = Date.now();
      s.gone[id] = Math.max(now, (Number.isFinite(at) ? at : 0) + 1); delete s.big[id];
      for (const [k, v] of Object.entries(s.gone)) if (v < now - GONE_MS) { delete s.gone[k]; delete s.base[k]; }
      if (!s.owed.includes(id)) s.owed.push(id);
      await write(s);
      soon();
    }),
    heads: () => turn(async () => {
      const s = await read(), list = await o.list();
      return [
        ...list.filter((x) => isId(x.id) && sound(x.at) && s.big[x.id] !== x.at).map((x) => ({ k: o.k, id: x.id, v: x.at })),
        ...Object.keys(s.gone).filter((id) => !list.some((x) => x.id === id)).map((id) => stone(id, s)),
      ];
    }),
    owed: () => turn(async () => {
      const s = await read(), list = await o.list(), items: ToolItem[] = [];
      for (const id of s.owed) {
        const here = list.find((x) => x.id === id);
        if (!here) { if (s.gone[id] !== undefined) items.push(stone(id, s)); continue; }
        const d = await o.load(id), i = d && item(d, s);
        if (i) items.push(i);
      }
      await write(s);
      return {
        items,
        // What changed again while this was on its way is still owed.
        done: () => turn(async () => {
          const s = await read(), list = await o.list();
          for (const i of items) {
            if (i.gone) { delete s.base[i.id]; if (s.gone[i.id] === i.v) s.owed = s.owed.filter((x) => x !== i.id); continue; }
            s.base[i.id] = i.v;
            if (list.find((x) => x.id === i.id)?.at === i.v) s.owed = s.owed.filter((x) => x !== i.id);
          }
          // Neither a document nor a deleted one: nothing to send for it any more. Too large ones wait until they change.
          s.owed = s.owed.filter((id) => (list.some((x) => x.id === id) ? s.big[id] === undefined : s.gone[id] !== undefined));
          await write(s);
        }),
      };
    }),
    full: (ids) => turn(async () => {
      const s = await read(), items: ToolItem[] = [];
      for (const id of ids) {
        if (!isId(id)) continue;
        const d = await o.load(id).catch(() => undefined), i = d && item(d, s);
        if (i) { items.push(i); s.base[id] = i.v; }
      }
      await write(s);
      return items;
    }),
    take: (items) => turn(async () => {
      const mine = items.filter((i) => i.k === o.k);
      if (!mine.length) return { changed: false, want: [] };
      const s = await read(), want: string[] = [];
      let list = await o.list(), changed = false;
      for (const i of mine) {
        if (!isId(i.id) || !sound(i.v)) continue;
        const here = list.find((x) => x.id === i.id);
        if ((here ? here.at : s.gone[i.id] ?? 0) >= i.v) continue;
        // The other device made its version from another one than this device holds: nothing of this one is lost.
        const apart = !!here && i.w !== here.at;
        if (i.gone === true) {
          if (here) { if (apart) await keepCopy(i.id, s); await o.drop(i.id); list = await o.list(); docArrived.forEach((f) => f(o.k, i.id, true)); }
          s.gone[i.id] = i.v; delete s.base[i.id]; delete s.big[i.id]; s.owed = s.owed.filter((x) => x !== i.id);
          changed = true;
          continue;
        }
        if (i.d === undefined) { if (refused.get(i.id) !== i.v) want.push(i.id); continue; }
        const d = (!here && list.length >= o.max) || JSON.stringify(i.d).length > o.limit ? null : o.from(i.d);
        if (!d || d.id !== i.id) { refused.set(i.id, i.v); continue; }
        if (apart) await keepCopy(i.id, s);
        d.at = i.v;
        await o.put(d);
        s.base[i.id] = i.v; delete s.gone[i.id]; delete s.big[i.id]; s.owed = s.owed.filter((x) => x !== i.id);
        list = await o.list();
        changed = true;
        docArrived.forEach((f) => f(o.k, i.id, false));
      }
      await write(s);
      if (s.owed.length) soon();
      if (changed) arrived();
      return { changed, want };
    }),
  };
}
