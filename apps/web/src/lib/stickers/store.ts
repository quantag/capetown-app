// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, unb64 } from '../bytes';
import { secureDelete, secureGet, secureSet } from '../storage';
import { isId, text } from '../tools/changed';
import { docSync, type DocSync } from '../tools/docs';

/**
 * The person's own stickers. They are kept on the device, encrypted, and are the same on all of the person's devices
 * (lib/tools/docs.ts), end-to-end encrypted. A pack is only a name that stickers share.
 */
export interface StickerInfo { id: string; /** Not shown; what carries documents between devices wants one. */ name: string; at: number; pack: string; /** When it was made: their order. */ made: number; /** How long its picture is, in characters. */ size?: number }
export interface Sticker extends StickerInfo { type: 'image/webp' | 'image/png'; /** The picture in base64. */ data: string }
/** The largest file of a sticker. A browser that cannot write WebP (an iPhone's) makes a PNG, a smaller one if need be. */
export const STICKER_BYTES = 480_000;
/** All of them together: pictures of an iPhone are larger, and every device keeps them all. */
export const ALL_BYTES = 60_000_000;
export const PACK_MAX = 40, STICKERS_MAX = 300, FIRST_PACK = 'My stickers';
const DATA_MAX = Math.ceil(STICKER_BYTES / 3) * 4, LIST = 'stickers', key = (id: string) => `sticker:${id}`;

/** What the first bytes say a picture is; anything else is no sticker. */
const kindOf = (b: Uint8Array): Sticker['type'] | null => {
  const is = (at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
  return is(0, '\x89PNG\r\n\x1a\n') ? 'image/png' : is(0, 'RIFF') && is(8, 'WEBP') ? 'image/webp' : null;
};
const num = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x > 0 && x < 1e14;
export const packName = (s: string): string => s.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, PACK_MAX);
/** A sticker from the store or from another device, checked; null: not one. */
export function stickerOf(x: any): Sticker | null {
  if (!x || !isId(x.id) || !num(x.at) || !num(x.made) || !text(x.pack, PACK_MAX, 1) || typeof x.data !== 'string' || x.data.length > DATA_MAX || !/^[A-Za-z0-9+/]+={0,2}$/.test(x.data)) return null;
  let head: Uint8Array;
  try { head = unb64(x.data.slice(0, 32)); } catch { return null; }
  const type = kindOf(head);
  return type ? { id: x.id, name: 'Sticker', at: x.at, pack: x.pack, made: x.made, type, data: x.data } : null;
}

// One write after the other, so that the list never loses an entry to a write that began earlier.
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<StickerInfo[]> => (await secureGet<StickerInfo[]>(LIST)) ?? [];
const infoOf = ({ id, name, at, pack, made, data }: Sticker): StickerInfo => ({ id, name, at, pack, made, size: data.length });

/** Something in the list changed on this device or came from another one. */
const changed = new Set<() => void>();
export const onStickers = (f: () => void) => { changed.add(f); return () => { changed.delete(f); }; };
const tell = () => { for (const f of [...changed]) try { f(); } catch (e) { console.warn(e); } };

/** All stickers, the newest first. */
export const listStickers = (): Promise<StickerInfo[]> => turn(async () => (await readList()).sort((a, b) => b.made - a.made));
export const loadSticker = (id: string): Promise<Sticker | null> => turn(async () => stickerOf(await secureGet(key(id))));
const put = (s: Sticker): Promise<void> => turn(async () => {
  await secureSet(key(s.id), s);
  await secureSet(LIST, [infoOf(s), ...(await readList()).filter((x) => x.id !== s.id)]);
  tell();
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await readList();
  await secureSet(LIST, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  tell();
  return list.find((x) => x.id === id)?.at ?? 0;
});
export const stickerDocs: DocSync = docSync<Sticker>({
  k: 'sticker', limit: DATA_MAX + 1000, max: STICKERS_MAX, nameMax: 40,
  list: () => turn(readList), load: loadSticker, put, drop: async (id) => { await drop(id); }, from: stickerOf,
});

/** Puts a picture among the person's stickers. */
export async function addSticker(file: Blob, pack: string): Promise<Sticker> {
  const all = await listStickers();
  if (all.length >= STICKERS_MAX) throw new Error(`There is room for ${STICKERS_MAX} stickers. Delete some first.`);
  if (all.reduce((n, x) => n + (x.size ?? 0) * 0.75, file.size) > ALL_BYTES) throw new Error('Your stickers fill the room there is for them. Delete some first.');
  const now = Date.now(), s = stickerOf({ id: crypto.randomUUID(), at: now, made: now, pack: packName(pack) || FIRST_PACK, data: b64(new Uint8Array(await file.arrayBuffer())) });
  if (!s) throw new Error('This sticker could not be kept.');
  await put(s); await stickerDocs.changed(s.id);
  return s;
}
export async function moveSticker(id: string, pack: string): Promise<void> {
  const s = await loadSticker(id), to = packName(pack);
  if (!s || !to || s.pack === to) return;
  await put({ ...s, pack: to, at: Math.max(Date.now(), s.at + 1) }); await stickerDocs.changed(id);
}
export async function deleteSticker(id: string): Promise<void> { await stickerDocs.removed(id, await drop(id)); }

export const fileOf = (s: Sticker): File => new File([unb64(s.data)], s.type === 'image/webp' ? 'Sticker.webp' : 'Sticker.png', { type: s.type });
/** The packs in the order of their newest sticker. */
export function packsOf(list: StickerInfo[]): { name: string; stickers: StickerInfo[] }[] {
  const by = new Map<string, StickerInfo[]>();
  for (const s of list) by.set(s.pack, [...(by.get(s.pack) ?? []), s]);
  return [...by].map(([name, stickers]) => ({ name, stickers }));
}
