// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureGetBytes, secureSet, secureSetBytes } from '../storage';
import { arrived, isId, itemsOf, merge, sound, text, touched, type ToolItem } from '../tools/changed';
import type { Format } from './types';

/**
 * The shelf of the reader. A book on it is two things:
 *
 *  - its card: title, author, where the person stopped, their bookmarks. Small, and the same on all of a person's
 *    devices (lib/tools/sync.ts carries it, end-to-end encrypted, like the towns of Weather);
 *  - its file, kept encrypted on this device. Files do not travel between devices: a book of 30 MB is no setting.
 *    On another device the book stands on the shelf without its file; opening the same file there once joins the
 *    two (they are known by the SHA-256 of the file), and reading goes on at the page of the other device.
 *
 * The newest card wins between devices, with one exception: of two places in the same book the one that was read
 * later stays, so a bookmark added on the computer does not send the phone back to yesterday's page.
 */
export interface Place { s: number; o: number; k: number; /** How much of the book is read, 0 to 1. */ p: number; at: number }
export interface Mark { s: number; o: number; words: string; at: number }
export interface BookCard { id: string; v?: number; title: string; author: string; format: Format; size: number; hash: string; added: number; place?: Place; marks: Mark[] }
export interface OnShelf extends BookCard { /** Its file is on this device. */ here: boolean; /** A small picture of the cover, where the file is here. */ cover?: string }
interface Kept { list: BookCard[]; gone: Record<string, number>; here: string[] }

export const BOOKS_MAX = 500, MARKS_MAX = 200, COVER_MAX = 60_000;
const NAME = 'ebooks', fileKey = (id: string) => `ebook:${id}`, coverKey = (id: string) => `ebookcover:${id}`;
const FORMATS: Format[] = ['epub', 'fb2', 'mobi', 'txt', 'cbz'];
const int = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max;

function placeFrom(x: any): Place | undefined {
  if (!x || typeof x !== 'object' || !int(x.s, 100_000) || !int(x.o, 1e9) || !sound(x.at) || typeof x.p !== 'number' || !(x.p >= 0 && x.p <= 1)) return undefined;
  return { s: x.s, o: x.o, k: Number.isInteger(x.k) && Math.abs(x.k) <= 10_000 ? x.k : 0, p: x.p, at: x.at };
}
/** A card that came from outside (another device), checked piece by piece. */
export function cardFrom(id: string, x: any): BookCard | null {
  if (!isId(id) || !x || typeof x !== 'object' || !text(x.title, 300) || !text(x.author, 300) || !FORMATS.includes(x.format) || !int(x.size, 1e10) || typeof x.hash !== 'string' || !/^[0-9a-f]{64}$/.test(x.hash) || !sound(x.added)) return null;
  const marks: Mark[] = (Array.isArray(x.marks) ? x.marks : []).slice(0, MARKS_MAX).filter((m: any) => m && int(m.s, 100_000) && int(m.o, 1e9) && text(m.words, 200) && sound(m.at)).map((m: any) => ({ s: m.s, o: m.o, words: m.words, at: m.at }));
  const place = placeFrom(x.place);
  return { id, title: x.title, author: x.author, format: x.format, size: x.size, hash: x.hash, added: x.added, ...(place ? { place } : {}), marks };
}
const pub = (c: BookCard) => ({ title: c.title, author: c.author, format: c.format, size: c.size, hash: c.hash, added: c.added, ...(c.place ? { place: c.place } : {}), marks: c.marks });

let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const run = () => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('capetown-ebooks', f) as Promise<T> : f()); const p = queue.then(run, run); queue = p.catch(() => {}); return p; };
async function read(): Promise<Kept> {
  const x = await secureGet<any>(NAME).catch(() => undefined);
  const list = (Array.isArray(x?.list) ? x.list : []).map((c: any) => { const card = cardFrom(c?.id, c); return card ? { ...card, ...(sound(c.v) ? { v: c.v } : {}) } : null; }).filter(Boolean).slice(0, BOOKS_MAX) as BookCard[];
  const gone: Record<string, number> = {};
  for (const [id, v] of Object.entries(x?.gone ?? {})) if (isId(id) && sound(v)) gone[id] = v;
  return { list, gone, here: (Array.isArray(x?.here) ? x.here : []).filter((id: unknown) => typeof id === 'string' && list.some((c) => c.id === id)) };
}
const write = (k: Kept) => secureSet(NAME, k);
const newer = (c: BookCard, gone: Record<string, number> = {}) => { c.v = Math.max(Date.now(), (c.v ?? gone[c.id] ?? 0) + 1); };

export const hashOf = async (bytes: Uint8Array): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The books, the one read last first, then the ones never opened by when they came. */
export const shelf = (): Promise<OnShelf[]> => turn(async () => {
  const k = await read(), out: OnShelf[] = [];
  for (const c of k.list) {
    const here = k.here.includes(c.id), cover = here ? await secureGet<string>(coverKey(c.id)).catch(() => undefined) : undefined;
    out.push({ ...c, here, ...(typeof cover === 'string' ? { cover } : {}) });
  }
  return out.sort((a, b) => Math.max(b.place?.at ?? 0, b.added) - Math.max(a.place?.at ?? 0, a.added));
});
/**
 * Puts a file on the shelf. A book that is there already (the same file) is not added twice; one that came from
 * another device without its file gets it.
 */
export const addBook = (about: { title: string; author: string; format: Format }, bytes: Uint8Array, cover?: string): Promise<BookCard> => turn(async () => {
  const hash = await hashOf(bytes), k = await read();
  let card = k.list.find((c) => c.hash === hash);
  if (!card) {
    if (k.list.length >= BOOKS_MAX) throw new Error(`The shelf holds up to ${BOOKS_MAX} books. Take one off that you have finished.`);
    card = { id: crypto.randomUUID(), title: about.title.slice(0, 300), author: about.author.slice(0, 300), format: about.format, size: bytes.length, hash, added: Date.now(), marks: [] };
    newer(card); k.list.push(card);
  }
  if (!k.here.includes(card.id)) {
    try { await secureSetBytes(fileKey(card.id), bytes as Uint8Array<ArrayBuffer>); } catch (e: any) { throw new Error(e?.name === 'QuotaExceededError' ? 'This device has no room left for the book.' : `The book could not be kept on this device. ${e?.message ?? ''}`); }
    if (cover && cover.length <= COVER_MAX) await secureSet(coverKey(card.id), cover).catch(() => {});
    k.here.push(card.id);
  }
  await write(k); touched();
  return card;
});
export const fileOf = (id: string): Promise<Uint8Array | undefined> => secureGetBytes(fileKey(id));

const change = (id: string, f: (c: BookCard) => void, tell: boolean): Promise<void> => turn(async () => {
  const k = await read(), c = k.list.find((x) => x.id === id);
  if (!c) return;
  f(c);
  if (tell) newer(c);
  await write(k);
  if (tell) touched();
});
/** Where the person is in a book. `tell`: the other devices learn it (not at every page: when the book is left). */
export const setPlace = (id: string, place: Place, tell: boolean) => change(id, (c) => { c.place = place; }, tell);
export const setMarks = (id: string, marks: Mark[]) => change(id, (c) => { c.marks = marks.slice(0, MARKS_MAX); }, true);
/** Takes a book off the shelf, on all devices. */
export const removeBook = (id: string): Promise<void> => turn(async () => {
  const k = await read(), c = k.list.find((x) => x.id === id);
  if (!c) return;
  k.gone[id] = Math.max(Date.now(), (c.v ?? 0) + 1);
  k.list = k.list.filter((x) => x.id !== id); k.here = k.here.filter((x) => x !== id);
  await write(k);
  await secureDelete(fileKey(id)).catch(() => {}); await secureDelete(coverKey(id)).catch(() => {});
  touched();
});

export const ebookItems = (): Promise<ToolItem[]> => turn(async () => { const k = await read(); return itemsOf('ebook', k.list, k.gone, pub); });
/** Takes the cards of another device of mine. The files that are here stay; a book taken off the shelf there loses its file here. */
export const takeEbook = (items: ToolItem[]): Promise<boolean> => {
  const mine = items.filter((i) => i.k === 'ebook');
  if (!mine.length) return Promise.resolve(false);
  return turn(async () => {
    const k = await read(), was = new Set(k.list.map((c) => c.id)), ahead: string[] = [];
    // A book that is here under another card than the one that comes (see below, "two cards, one book"): its file is
    // put under the coming card first, because the same message may already take the card of this device away.
    const brought: string[] = [];
    for (const i of mine) {
      const c = i.gone ? null : cardFrom(i.id, i.d), twin = c && k.list.find((x) => x.hash === c.hash && x.id !== c.id);
      if (!c || !twin || c.id > twin.id || !k.here.includes(twin.id) || k.here.includes(c.id)) continue;
      const bytes = await secureGetBytes(fileKey(twin.id)).catch(() => undefined), cover = await secureGet<string>(coverKey(twin.id)).catch(() => undefined);
      if (!bytes) continue;
      await secureSetBytes(fileKey(c.id), bytes as Uint8Array<ArrayBuffer>); if (cover) await secureSet(coverKey(c.id), cover);
      brought.push(c.id);
    }
    const m = merge(k.list, k.gone, mine, BOOKS_MAX, (id, d, had) => {
      const c = cardFrom(id, d);
      if (!c) return null;
      if (had?.place && (!c.place || had.place.at > c.place.at)) { c.place = had.place; ahead.push(id); }
      return c;
    });
    for (const id of brought) { if (m.list.some((c) => c.id === id)) k.here.push(id); else { await secureDelete(fileKey(id)).catch(() => {}); await secureDelete(coverKey(id)).catch(() => {}); } }
    if (!m.changed) return false;
    k.list = m.list;
    // The same file was put on the shelf of two devices before they knew of each other: two cards, one book. Both
    // devices keep the card with the smaller id, with the later place and all bookmarks, and the file moves under it.
    for (const c of [...k.list]) {
      const win = k.list.filter((x) => x.hash === c.hash).sort((x, y) => (x.id < y.id ? -1 : 1))[0];
      if (win.id === c.id || !k.list.includes(c)) continue;
      if (c.place && (!win.place || c.place.at > win.place.at)) win.place = c.place;
      for (const m of c.marks) if (win.marks.length < MARKS_MAX && !win.marks.some((x) => x.s === m.s && x.o === m.o)) win.marks.push(m);
      if (k.here.includes(c.id) && !k.here.includes(win.id)) {
        const bytes = await secureGetBytes(fileKey(c.id)).catch(() => undefined), cover = await secureGet<string>(coverKey(c.id)).catch(() => undefined);
        if (bytes) { await secureSetBytes(fileKey(win.id), bytes as Uint8Array<ArrayBuffer>); if (cover) await secureSet(coverKey(win.id), cover); k.here.push(win.id); }
      }
      k.gone[c.id] = Math.max(Date.now(), (c.v ?? 0) + 1);
      k.list = k.list.filter((x) => x.id !== c.id);
      if (!ahead.includes(win.id)) ahead.push(win.id);
    }
    for (const id of ahead) { const c = k.list.find((x) => x.id === id); if (c) newer(c); }
    for (const id of was) if (!k.list.some((c) => c.id === id)) { k.here = k.here.filter((x) => x !== id); await secureDelete(fileKey(id)).catch(() => {}); await secureDelete(coverKey(id)).catch(() => {}); }
    await write(k);
    if (ahead.length) touched();
    arrived();
    return true;
  });
};
