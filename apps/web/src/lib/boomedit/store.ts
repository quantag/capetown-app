// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { docSync, type DocSync } from '../tools/docs';
import { NAME_MAX, mapFrom, tidy, type BoomMap, type MapInfo } from './model';

/** Where the maps of BoomEditor are kept: encrypted on the device, a list ('boommaps') and each one under its own name ('boommap:<id>'), as the documents are (lib/paper/store.ts). */
const LIST = 'boommaps', key = (id: string) => `boommap:${id}`;
export const MAPS_MAX = 300, MAP_LIMIT = 120_000;
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<MapInfo[]> => (await secureGet<MapInfo[]>(LIST)) ?? [];

export const listMaps = (): Promise<MapInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadMap = (id: string): Promise<BoomMap | null> => turn(async () => mapFrom(await secureGet<unknown>(key(id))));
const put = (m: BoomMap): Promise<void> => turn(async () => {
  await secureSet(key(m.id), m);
  await secureSet(LIST, [{ id: m.id, name: m.name, at: m.at }, ...(await readList()).filter((x) => x.id !== m.id)]);
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await readList();
  await secureSet(LIST, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  return list.find((x) => x.id === id)?.at ?? 0;
});
/** The same on all of a person's devices (lib/tools/docs.ts). What comes from another device is checked by mapFrom, as a file from outside is. */
export const mapDocs: DocSync = docSync<BoomMap>({
  k: 'boommap', limit: MAP_LIMIT, max: MAPS_MAX, nameMax: NAME_MAX,
  list: () => turn(readList), load: loadMap, put, drop: async (id) => { await drop(id); }, from: mapFrom,
});
export const saveMap = async (m: BoomMap): Promise<void> => { const t = tidy(m); await put(t); await mapDocs.changed(t.id); };
export const deleteMap = async (id: string): Promise<void> => { await mapDocs.removed(id, await drop(id)); };
