// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { docSync, type DocSync } from '../tools/docs';
import { NAME_MAX, PAPER_MAX, paperFrom, type Paper, type PaperInfo } from './model';

/**
 * Where the documents of the Documents tool are kept: encrypted on the device, a list ('papers') and each document
 * under its own name ('paper:<id>'), as the spreadsheets are.
 */
const LIST = 'papers', key = (id: string) => `paper:${id}`;
// One write after the other, so that the list never loses an entry to a write that began earlier.
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<PaperInfo[]> => (await secureGet<PaperInfo[]>(LIST)) ?? [];

/** The documents on this device, the one changed last on top. */
export const listPapers = (): Promise<PaperInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadPaper = (id: string): Promise<Paper | undefined> => turn(() => secureGet<Paper>(key(id)));
const put = (p: Paper): Promise<void> => turn(async () => {
  if (JSON.stringify(p.doc).length > PAPER_MAX) throw new Error('The document is too large. Take out some pictures.');
  await secureSet(key(p.id), p);
  await secureSet(LIST, [{ id: p.id, name: p.name, at: p.at }, ...(await readList()).filter((x) => x.id !== p.id)]);
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await readList();
  await secureSet(LIST, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  return list.find((x) => x.id === id)?.at ?? 0;
});
/**
 * Documents are the same on all of a person's devices (lib/tools/docs.ts): one that changed goes to the others,
 * end-to-end encrypted, up to PAPER_LIMIT; a larger one (many pictures) stays where it is. What comes from another
 * device is rebuilt piece by piece by paperFrom, as a file from outside is.
 */
export const PAPER_LIMIT = 2_500_000, PAPERS_MAX = 300;
export const paperDocs: DocSync = docSync<Paper>({
  k: 'paper', limit: PAPER_LIMIT, max: PAPERS_MAX, nameMax: NAME_MAX,
  list: () => turn(readList), load: loadPaper, put, drop: async (id) => { await drop(id); }, from: paperFrom,
});
export const savePaper = async (p: Paper): Promise<void> => { await put(p); await paperDocs.changed(p.id); };
export const deletePaper = async (id: string): Promise<void> => { await paperDocs.removed(id, await drop(id)); };
