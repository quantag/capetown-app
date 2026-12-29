// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { docSync, type DocSync } from '../tools/docs';
import { DECK_MAX, NAME_MAX, deckFrom, prune, type Deck, type DeckInfo } from './model';

/** Where presentations are kept: encrypted on the device, a list ('decks') and each one under its own name ('deck:<id>'), as the documents are (lib/paper/store.ts). */
const LIST = 'decks', key = (id: string) => `deck:${id}`;
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<DeckInfo[]> => (await secureGet<DeckInfo[]>(LIST)) ?? [];

export const listDecks = (): Promise<DeckInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadDeck = (id: string): Promise<Deck | undefined> => turn(() => secureGet<Deck>(key(id)));
const put = (d: Deck): Promise<void> => turn(async () => {
  if (JSON.stringify(d).length > DECK_MAX) throw new Error('The presentation is too large. Take out some pictures.');
  await secureSet(key(d.id), d);
  await secureSet(LIST, [{ id: d.id, name: d.name, at: d.at }, ...(await readList()).filter((x) => x.id !== d.id)]);
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await readList();
  await secureSet(LIST, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  return list.find((x) => x.id === id)?.at ?? 0;
});
/**
 * The same on all of a person's devices (lib/tools/docs.ts), up to DECK_LIMIT; a larger one stays where it is, and its
 * window says so. What comes from another device is rebuilt piece by piece by deckFrom, as a file from outside is.
 */
export const DECK_LIMIT = 2_500_000, DECKS_MAX = 300;
export const deckDocs: DocSync = docSync<Deck>({
  k: 'deck', limit: DECK_LIMIT, max: DECKS_MAX, nameMax: NAME_MAX,
  list: () => turn(readList), load: loadDeck, put, drop: async (id) => { await drop(id); }, from: deckFrom,
});
/** Keeps it, and says whether it is small enough to go to the other devices. */
export const saveDeck = async (d: Deck): Promise<boolean> => { const p = prune(d); await put(p); await deckDocs.changed(p.id); return JSON.stringify(p).length <= DECK_LIMIT; };
export const deleteDeck = async (id: string): Promise<void> => { await deckDocs.removed(id, await drop(id)); };
