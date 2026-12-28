// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { NAME_MAX, songFrom, type Song } from './song';
import { docSync, type DocSync } from '../tools/docs';

/** Tapes are kept on the device, encrypted, as spreadsheets are. */
export interface TapeInfo { id: string; name: string; at: number }
const LIST = 'tapes', key = (id: string) => `tape:${id}`;
// One write after the other, so that the list never loses an entry to a write that began earlier.
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<TapeInfo[]> => (await secureGet<TapeInfo[]>(LIST)) ?? [];

/** The tapes on this device, the one changed last on top. */
export const listTapes = (): Promise<TapeInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadTape = (id: string): Promise<Song | null> => turn(async () => songFrom(await secureGet(key(id))));
const put = (s: Song): Promise<void> => turn(async () => {
  await secureSet(key(s.id), s);
  await secureSet(LIST, [{ id: s.id, name: s.name, at: s.at }, ...(await readList()).filter((x) => x.id !== s.id)]);
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await readList();
  await secureSet(LIST, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  return list.find((x) => x.id === id)?.at ?? 0;
});
/**
 * Tapes are the same on all of a person's devices (lib/tools/docs.ts), end-to-end encrypted. The limit holds a tape
 * with all four microphone recordings at their full length (about 520 000 characters each).
 */
export const TAPE_LIMIT = 2_500_000, TAPES_MAX = 200, MIC_MAX = 600_000;
/** A tape from another device: what songFrom lets through, and recordings that are what the microphone could have made. */
export function tapeFrom(x: unknown): Song | null {
  const s = songFrom(x);
  if (!s) return null;
  s.at = Math.round(s.at);
  s.mics = s.mics.map((m) => (m !== null && m.length <= MIC_MAX && /^[A-Za-z0-9+/]*={0,2}$/.test(m) ? m : null));
  return s;
}
export const tapeDocs: DocSync = docSync<Song>({
  k: 'tape', limit: TAPE_LIMIT, max: TAPES_MAX, nameMax: NAME_MAX,
  list: () => turn(readList), load: loadTape, put, drop: async (id) => { await drop(id); }, from: tapeFrom,
});
export const saveTape = async (s: Song): Promise<void> => { await put(s); await tapeDocs.changed(s.id); };
export const deleteTape = async (id: string): Promise<void> => { await tapeDocs.removed(id, await drop(id)); };
