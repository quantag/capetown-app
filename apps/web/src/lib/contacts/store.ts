// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, docsChanged, sound, type ToolItem } from '../tools/changed';
import type { DocSync } from '../tools/docs';
import { CARDS_MAX, clean, isId, photoOk, type Card } from './card';

/**
 * What the Contacts tool keeps: the cards, encrypted on this device like the messages. They are other people's
 * details, so they go to the person's own devices and to nobody else: over the hidden own-devices group, end-to-end
 * encrypted, where GateCape's server can read neither a card nor that it is one. No card is ever compared with
 * anything on a server, and nobody in it is told or looked up.
 *
 * Each card has a version, the time of its last change, and the newest wins between devices. A deleted card leaves its
 * id and version behind for 400 days, so that a device that was away does not bring it back. Only the cards that
 * changed travel (`owed`); a device that is linked, or that holds something else, gets all of them (`whole`).
 *
 * Pictures are kept apart from the cards, in sixteen boxes by the first sign of the id: the list is read often, the
 * pictures change seldom.
 */
const KEY = 'contacts-book', BOX = (id: string) => `contacts-photos:${id[0].toLowerCase()}`, BOXES = [...'0123456789abcdef'];
const K = 'contact', GONE_MS = 400 * 86_400_000;
/** How long after a change the card goes to the other devices: not after every field. */
export const SEND_WAIT = 4000;
interface Kept { cards: Card[]; owed: string[] }
type Photos = Record<string, string>;

let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
let timer: ReturnType<typeof setTimeout> | undefined;
const soon = () => { clearTimeout(timer); timer = setTimeout(() => { for (const f of [...docsChanged]) try { f(); } catch (e) { console.warn(e); } }, SEND_WAIT); };

async function read(): Promise<{ cards: Map<string, Card>; owed: Set<string> }> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined), cards = new Map<string, Card>();
  for (const x of Array.isArray(k?.cards) ? k.cards : []) { const c = clean(x); if (c) cards.set(c.id, c); }
  return { cards, owed: new Set((Array.isArray(k?.owed) ? k.owed : []).filter((id) => cards.has(id))) };
}
async function write(cards: Map<string, Card>, owed: Set<string>): Promise<void> {
  const now = Date.now();
  for (const c of cards.values()) if (c.gone && c.v < now - GONE_MS) { cards.delete(c.id); owed.delete(c.id); }
  await secureSet(KEY, { cards: [...cards.values()].map(({ photo: _p, ...c }) => c), owed: [...owed] } satisfies Kept);
}
const box = async (name: string): Promise<Photos> => { const b = await secureGet<Photos>(name).catch(() => undefined); return b && typeof b === 'object' ? b : {}; };
async function photos(ids?: string[]): Promise<Photos> {
  const names = ids ? [...new Set(ids.map(BOX))] : BOXES.map((x) => BOX(x)), all: Photos = {};
  for (const b of await Promise.all(names.map(box))) for (const [id, p] of Object.entries(b)) if (photoOk(p)) all[id] = p;
  return all;
}
/** Sets or removes the pictures of these cards. `undefined`: none. */
async function putPhotos(change: Map<string, string | undefined>): Promise<void> {
  const by = new Map<string, [string, string | undefined][]>();
  for (const e of change) by.set(BOX(e[0]), [...(by.get(BOX(e[0])) ?? []), e]);
  for (const [name, list] of by) {
    const b = await box(name); let moved = false;
    for (const [id, p] of list) { if (p ? b[id] !== p : id in b) moved = true; if (p) b[id] = p; else delete b[id]; }
    if (moved) await secureSet(name, b);
  }
}
const live = (cards: Map<string, Card>) => [...cards.values()].filter((c) => !c.gone);

/** All cards, with their pictures. */
export const loadCards = (): Promise<Card[]> => turn(async () => {
  const { cards } = await read(), ph = await photos();
  return live(cards).map((c) => (ph[c.id] ? { ...c, photo: ph[c.id] } : c));
});

/**
 * Keeps new and changed cards, each with a newer version, and tells the other devices. A card that is as it was is
 * left alone. Returns them as they are kept.
 */
export const saveCards = (list: Card[]): Promise<Card[]> => turn(async () => {
  const { cards, owed } = await read(), now = Date.now(), had = await photos(list.map((c) => c.id)), out: Card[] = [], pics = new Map<string, string | undefined>();
  let room = CARDS_MAX - live(cards).length, moved = false;
  for (const x of list) {
    const old = cards.get(x.id), c = clean({ ...x, v: Math.max(now, (old?.v ?? 0) + 1), gone: undefined });
    if (!c) throw new Error('This card cannot be saved.');
    const was = old && !old.gone ? old : undefined;
    if (was && JSON.stringify({ ...was, v: 0 }) === JSON.stringify({ ...c, photo: undefined, v: 0 }) && (had[c.id] ?? undefined) === c.photo) { out.push({ ...was, ...(c.photo ? { photo: c.photo } : {}) }); continue; }
    if (!was && room-- <= 0) throw new Error(`Contacts holds up to ${CARDS_MAX} cards.`);
    cards.set(c.id, c); owed.add(c.id); pics.set(c.id, c.photo); out.push(c); moved = true;
  }
  if (moved) { await putPhotos(pics); await write(cards, owed); soon(); }
  return out;
});
export const saveCard = async (c: Card): Promise<Card> => (await saveCards([c]))[0];

/** Deletes cards here and on the other devices. */
export const dropCards = (ids: string[]): Promise<void> => turn(async () => {
  const { cards, owed } = await read(), now = Date.now(), pics = new Map<string, string | undefined>();
  for (const id of ids) { const old = cards.get(id); if (!old || old.gone) continue; const stone = clean({ id, v: Math.max(now, old.v + 1), gone: true })!; cards.set(id, stone); owed.add(id); pics.set(id, undefined); }
  if (!pics.size) return;
  await write(cards, owed); await putPhotos(pics); soon();
});

// ---------- the person's other devices ----------
const item = (c: Card, ph: Photos): ToolItem => (c.gone ? { k: K, id: c.id, v: c.v, gone: true } : { k: K, id: c.id, v: c.v, d: ph[c.id] ? { ...c, photo: ph[c.id] } : c });
/** Takes cards from another device: the newer version wins, an equal or older one is left. */
async function take(items: ToolItem[]): Promise<{ changed: boolean; want: string[] }> {
  const mine = items.filter((i) => i.k === K && isId(i.id) && sound(i.v));
  if (!mine.length) return { changed: false, want: [] };
  const { cards, owed } = await read(), pics = new Map<string, string | undefined>(), want: string[] = [];
  let room = CARDS_MAX - live(cards).length;
  for (const i of mine) {
    const id = i.id.toLowerCase(), old = cards.get(id);
    if (old && old.v >= i.v) continue;
    if (i.gone === true) { cards.set(id, clean({ id, v: i.v, gone: true })!); owed.delete(id); pics.set(id, undefined); continue; }
    if (i.d === undefined) { want.push(id); continue; }
    const c = clean({ ...(i.d as object), id, v: i.v, gone: undefined });
    if (!c || ((!old || old.gone) && room-- <= 0)) continue;
    cards.set(id, c); owed.delete(id); pics.set(id, c.photo);
  }
  if (!pics.size) return { changed: false, want };
  await putPhotos(pics); await write(cards, owed);
  arrived();
  return { changed: true, want };
}
export const contactDocs: DocSync & { whole(): Promise<ToolItem[]> } = {
  k: K,
  // The two below are how the documents of other tools say that they changed; cards say it by saveCards and dropCards.
  changed: async () => {}, removed: async () => {},
  heads: () => turn(async () => [...(await read()).cards.values()].map((c) => ({ k: K, id: c.id, v: c.v, ...(c.gone ? { gone: true as const } : {}) }))),
  /** Every card as it is: for a device that was just linked, or that holds something else. */
  whole: () => turn(async () => { const { cards } = await read(), ph = await photos(); return [...cards.values()].map((c) => item(c, ph)); }),
  owed: () => turn(async () => {
    const { cards, owed } = await read(), list = [...owed].map((id) => cards.get(id)!), ph = await photos(list.filter((c) => !c.gone).map((c) => c.id)), items = list.map((c) => item(c, ph));
    return {
      items,
      // A card that changed again while this was on its way is still owed.
      done: () => turn(async () => { const now = await read(); let moved = false; for (const i of items) if (now.cards.get(i.id)?.v === i.v && now.owed.delete(i.id)) moved = true; if (moved) await write(now.cards, now.owed); }),
    };
  }),
  full: (ids) => turn(async () => { const { cards } = await read(), list = ids.map((id) => cards.get(String(id).toLowerCase())).filter((c): c is Card => !!c), ph = await photos(list.map((c) => c.id)); return list.map((c) => item(c, ph)); }),
  take: (items) => turn(() => take(items)),
};
