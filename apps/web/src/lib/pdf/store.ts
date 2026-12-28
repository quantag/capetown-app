// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest } from '../guest';
import { secureDelete, secureGet, secureGetBytes, secureSet, secureSetBytes } from '../storage';
import { arrived, sound, touched, type ToolItem } from '../tools/changed';
import { FILE_MAX, SIGNS_MAX, WORKS_MAX, signFrom, workFrom, type Sign, type Work, type WorkInfo } from './model';

/**
 * Where the PDFs tool keeps things, in the encrypted store of this device: a list ('pdfs'), each work under
 * 'pdf:<id>' (its pages and marks) and the bytes of each of its files under 'pdf:<id>:<n>'. The files stay on the
 * device where they were opened: they are too large for the way documents travel between a person's devices.
 *
 * The signatures a person kept ('pdf-signs') are a setting, and settings are the same on all of a person's devices
 * (lib/tools/sync.ts): they travel end-to-end encrypted, the newest list wins.
 *
 * On the public pages nothing of this is written anywhere: a contract somebody opens to try the tool, and the
 * signature they draw, are held only as long as the page is open. A password of a locked file is never kept, here or there.
 */
const LIST = 'pdfs', SIGNS = 'pdf-signs', key = (id: string) => `pdf:${id}`, part = (id: string, n: number) => `pdf:${id}:${n}`;
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<WorkInfo[]> => (isGuest() ? [] : (await secureGet<WorkInfo[]>(LIST)) ?? []);

export const listWorks = (): Promise<WorkInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadWork = (id: string): Promise<{ work: Work; files: Uint8Array[] } | undefined> => turn(async () => {
  if (isGuest()) return undefined;
  const work = workFrom(await secureGet(key(id)));
  if (!work) return undefined;
  const files: Uint8Array[] = [];
  for (let n = 0; n < work.srcs; n++) { const b = await secureGetBytes(part(id, n)); if (!b) return undefined; files.push(b); }
  return { work, files };
});
/**
 * Keeps a work. `files` are written only when given (a new work, or pages of another file were added), from `from` on:
 * the bytes of a file never change. Throws with words for the person when the device has no room.
 */
export const saveWork = (w: Work, files?: Uint8Array[], from = 0): Promise<void> => turn(async () => {
  if (isGuest()) return;
  const list = await readList(), old = list.find((x) => x.id === w.id);
  if (!old && list.length >= WORKS_MAX) throw new Error(`Up to ${WORKS_MAX} PDFs are kept here. Delete one you no longer need.`);
  let bytes = old?.bytes ?? 0;
  try {
    if (files) for (let n = from; n < files.length; n++) { if (files[n].length > FILE_MAX) throw new Error('This file is too large.'); await secureSetBytes(part(w.id, n), new Uint8Array(files[n])); bytes += files[n].length; }
    await secureSet(key(w.id), w);
    await secureSet(LIST, [{ id: w.id, name: w.name, at: w.at, pages: w.pages.length, bytes }, ...list.filter((x) => x.id !== w.id)]);
  } catch (e: any) {
    if (e?.name === 'QuotaExceededError') throw new Error('This device has no room left to keep the PDF. It stays open; save it as a file.');
    throw e;
  }
});
export const deleteWork = (id: string): Promise<void> => turn(async () => {
  if (isGuest()) return;
  const w = workFrom(await secureGet(key(id)));
  await secureSet(LIST, (await readList()).filter((x) => x.id !== id));
  await secureDelete(key(id));
  // Twenty at most; a work that cannot be read any more may still have left files behind.
  for (let n = 0; n < (w?.srcs ?? 20); n++) await secureDelete(part(id, n));
});

// ---------- signatures ----------
interface Kept { signs: Sign[]; v?: number }
let held: Kept = { signs: [] };
const readSigns = async (): Promise<Kept> => {
  if (isGuest()) return held;
  const k = await secureGet<Kept>(SIGNS);
  return { signs: (Array.isArray(k?.signs) ? k.signs : []).map(signFrom).filter((s): s is Sign => !!s).slice(0, SIGNS_MAX), ...(k?.v ? { v: k.v } : {}) };
};
const writeSigns = async (signs: Sign[]): Promise<void> => {
  if (isGuest()) { held = { signs }; return; }
  await secureSet(SIGNS, { signs, v: Date.now() } satisfies Kept);
  touched();
};
export const listSigns = (): Promise<Sign[]> => turn(async () => (await readSigns()).signs);
/** The newest first; the oldest falls out when there are more than five. */
export const keepSign = (s: Sign): Promise<void> => turn(async () => writeSigns([s, ...(await readSigns()).signs.filter((x) => x.id !== s.id)].slice(0, SIGNS_MAX)));
export const dropSign = (id: string): Promise<void> => turn(async () => writeSigns((await readSigns()).signs.filter((x) => x.id !== id)));

/** For lib/tools/sync.ts: what this device tells the person's other devices, and what it takes from them. */
export const pdfItems = (): Promise<ToolItem[]> => turn(async () => {
  const k = await readSigns();
  return k.v ? [{ k: 'pdf.signs', id: 'pdf', v: k.v, d: { signs: k.signs } }] : [];
});
export const takePdf = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const i = items.filter((x) => x.k === 'pdf.signs' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0], old = await readSigns();
  if (!i || i.v <= (old.v ?? 0)) return false;
  const came: unknown[] = Array.isArray((i.d as any).signs) ? (i.d as any).signs : [];
  await secureSet(SIGNS, { signs: came.map(signFrom).filter((s): s is Sign => !!s).slice(0, SIGNS_MAX), v: i.v } satisfies Kept);
  arrived();
  return true;
});
