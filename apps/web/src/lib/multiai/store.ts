// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureGetBytes, secureSet, secureSetBytes } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, touched, type ToolItem } from '../tools/changed';
import { docSync, type DocSync } from '../tools/docs';
import { AGENTS_MAX, KEYS_MAX, ME_ID, ROOMS_MAX, ROOM_NAME_MAX, TEMPLATES_MAX, TOPICS_MAX, TOPIC_LIMIT, readAgent, readKey, readMe, readRoom, readTemplate, readTopic, type Agent, type KeyRef, type Me, type Room, type Template, type Topic, type TopicInfo } from './model';

/**
 * What MultiAI keeps, encrypted on this device. The AIs, the chats and their characters, and what the person says about
 * themselves go to the person's other devices as lists (lib/tools/sync.ts), the topics as documents (lib/tools/docs.ts).
 * Of a key only its name and the id of its entry in the Vault are here; the key itself never is. A PDF as it was given
 * stays on the device where it was added: the others have its text.
 */
export interface Kept { keys: KeyRef[]; agents: Agent[]; rooms: Room[]; templates: Template[]; me: Me[]; gone: Record<string, Record<string, number>> }
type ListName = 'keys' | 'agents' | 'rooms' | 'templates' | 'me';
const LISTS: { of: ListName; k: string; max: number; read: (id: unknown, d: any) => any }[] = [
  { of: 'keys', k: 'multiai.key', max: KEYS_MAX, read: readKey },
  { of: 'agents', k: 'multiai.agent', max: AGENTS_MAX, read: readAgent },
  { of: 'rooms', k: 'multiai.room', max: ROOMS_MAX, read: readRoom },
  { of: 'templates', k: 'multiai.look', max: TEMPLATES_MAX, read: readTemplate },
  { of: 'me', k: 'multiai.me', max: 1, read: readMe },
];
const NAME = 'multiai';
const pub = ({ id: _i, v: _v, ...d }: { id: string; v?: number }) => d;
export const nothing = (): Kept => ({ keys: [], agents: [], rooms: [], templates: [], me: [], gone: {} });

export async function read(): Promise<Kept> {
  const x = await secureGet<any>(NAME), k = nothing();
  if (!x || typeof x !== 'object') return k;
  for (const l of LISTS) {
    const ids = new Set<string>(), out: any[] = [];
    for (const d of Array.isArray(x[l.of]) ? x[l.of].slice(0, l.max) : []) { const r = l.read(d?.id, d); if (r && !ids.has(r.id)) { ids.add(r.id); if (Number.isInteger(d.v) && d.v > 0) r.v = d.v; out.push(r); } }
    (k[l.of] as any[]) = out;
    const g: Record<string, number> = (k.gone[l.of] = {});
    for (const [id, v] of Object.entries(x.gone?.[l.of] ?? {})) if (isId(id) && typeof v === 'number') g[id] = v;
  }
  return k;
}
let last: Promise<unknown> = Promise.resolve();
function alter(f: (k: Kept) => boolean | void): Promise<Kept> {
  let told = false;
  const run = async () => { const k = await read(); told = f(k) === true; await secureSet(NAME, k); return k; };
  const next = last.then(() => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('gatecape-multiai', run) as Promise<Kept> : run()));
  last = next.catch(() => {});
  return next.then((k) => { if (told) touched(); return k; });
}
/** Changes the lists, one change after the other. What changed goes to the other devices. */
export const change = (f: (k: Kept) => void): Promise<Kept> => alter((k) => {
  const was = structuredClone(k);
  f(k);
  let told = false;
  for (const l of LISTS) { (k[l.of] as any[]) = k[l.of].slice(0, l.max); told = stamp(was[l.of] as any[], k[l.of] as any[], (k.gone[l.of] ??= {}), pub) || told; }
  return told;
});
export const multiAiItems = async (): Promise<ToolItem[]> => { const k = await read(); return LISTS.flatMap((l) => itemsOf(l.k, k[l.of] as any[], k.gone[l.of] ?? {}, pub)); };
/** The lists of another device of mine; the newest version of each thing wins. True: something changed. */
export async function takeMultiAi(items: ToolItem[]): Promise<boolean> {
  if (!items.some((i) => LISTS.some((l) => l.k === i.k))) return false;
  let changed = false;
  await alter((k) => { for (const l of LISTS) { const mine = items.filter((i) => i.k === l.k); if (!mine.length) continue; const r = merge(k[l.of] as any[], (k.gone[l.of] ??= {}), mine, l.max, (id, d) => l.read(id, d)); (k[l.of] as any[]) = r.list; changed = r.changed || changed; } });
  if (changed) arrived();
  return changed;
}
export const meOf = (k: Kept): Me => k.me[0] ?? { id: ME_ID, name: '', about: '', lang: '' };

// ---------------------------------------------------------------- the topics
const INDEX = 'multiai-topics', key = (id: string) => `multiai-topic:${id}`, fileKey = (id: string) => `multiai-file:${id}`;
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(() => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('gatecape-multiai-topics', f) as Promise<T> : f())); queue = p.catch(() => {}); return p; };
const index = async (): Promise<TopicInfo[]> => { const l = await secureGet<TopicInfo[]>(INDEX); return Array.isArray(l) ? l : []; };
/** The topics on this device, the one that was last talked in on top. */
export const listTopics = (): Promise<TopicInfo[]> => turn(async () => (await index()).sort((a, b) => b.at - a.at));
export const loadTopic = (id: string): Promise<Topic | null> => turn(async () => readTopic(await secureGet(key(id))));
/** Which topic each PDF on this device belongs to: with it a PDF is found that no topic names any more. */
const OWNERS = 'multiai-files';
const owners = async (): Promise<Record<string, string>> => { const o = await secureGet<Record<string, string>>(OWNERS); return o && typeof o === 'object' ? o : {}; };
const shed = async (gone: (id: string, topic: string) => boolean): Promise<void> => {
  const o = await owners(), l = Object.keys(o).filter((id) => gone(id, o[id]));
  if (!l.length) return;
  for (const id of l) { await secureDelete(fileKey(id)); delete o[id]; }
  await secureSet(OWNERS, o);
};
const put = (t: Topic): Promise<void> => turn(async () => {
  // A file can have been taken out on another device.
  await shed((id, topic) => topic === t.id && !t.files.some((f) => f.id === id));
  await secureSet(key(t.id), t);
  await secureSet(INDEX, [{ id: t.id, name: t.name, at: t.at, room: t.room, n: t.msgs.filter((m) => m.role === 'human' || m.role === 'turn').length }, ...(await index()).filter((x) => x.id !== t.id)]);
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await index();
  await secureSet(INDEX, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  await shed((_f, topic) => topic === id);
  return list.find((x) => x.id === id)?.at ?? 0;
});
export const topicDocs: DocSync = docSync<Topic>({ k: 'multiai.topic', limit: TOPIC_LIMIT, max: TOPICS_MAX, nameMax: ROOM_NAME_MAX, list: () => turn(index), load: loadTopic, put, drop: async (id) => { await drop(id); }, from: readTopic });
/** Keeps a topic. Its `at` rises with every change, also on a device whose clock is behind. */
export async function saveTopic(t: Topic): Promise<void> { t.at = Math.max(Date.now(), t.at + 1); await put(t); await topicDocs.changed(t.id); }
export async function deleteTopic(id: string): Promise<void> { await topicDocs.removed(id, await drop(id)); }

/** The PDFs as they were given, on this device only. */
export const keepPdf = (topic: string, id: string, b: Uint8Array<ArrayBuffer>): Promise<void> => turn(async () => { await secureSet(OWNERS, { ...(await owners()), [id]: topic }); await secureSetBytes(fileKey(id), b); });
export const pdfBytes = (id: string): Promise<Uint8Array | undefined> => secureGetBytes(fileKey(id));
export const dropPdf = (id: string): Promise<void> => turn(() => shed((f) => f === id));
/** At the start: PDFs of topics that were never kept, left by a window that was closed too fast to clear them. */
export const sweepPdfs = (): Promise<void> => turn(async () => { const l = new Set((await index()).map((t) => t.id)); await shed((_f, topic) => !l.has(topic)); });
