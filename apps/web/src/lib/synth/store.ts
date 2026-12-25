// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { songFrom, type Song } from './song';

/** Tapes are kept on this device only, encrypted, as spreadsheets are. */
export interface TapeInfo { id: string; name: string; at: number }
const LIST = 'tapes', key = (id: string) => `tape:${id}`;
// One write after the other, so that the list never loses an entry to a write that began earlier.
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<TapeInfo[]> => (await secureGet<TapeInfo[]>(LIST)) ?? [];

/** The tapes on this device, the one changed last on top. */
export const listTapes = (): Promise<TapeInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadTape = (id: string): Promise<Song | null> => turn(async () => songFrom(await secureGet(key(id))));
export const saveTape = (s: Song): Promise<void> => turn(async () => {
  await secureSet(key(s.id), s);
  await secureSet(LIST, [{ id: s.id, name: s.name, at: s.at }, ...(await readList()).filter((x) => x.id !== s.id)]);
});
export const deleteTape = (id: string): Promise<void> => turn(async () => {
  await secureSet(LIST, (await readList()).filter((x) => x.id !== id));
  await secureDelete(key(id));
});
