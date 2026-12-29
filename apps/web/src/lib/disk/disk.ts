// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import { api, ApiError } from '../api';
import { canRun } from '../files/risky';
import { decryptFile, encryptAndUpload, safeMime } from '../attachments';
import { b64, unb64, uuid } from '../bytes';
import { NAME_MAX, cleanName, kidOf, metaKey, newCode, newDiskKey, openMeta, sealMeta, unwrapKey, wrapKey, type Meta } from './crypto';
import { keepSlot, roomMade } from './chats';
import { inboxOf, takeOut, type Inbox } from './inbox';
import { vaultFind, vaultRemove, vaultSave } from '../vault/apps';

/**
 * The Disk: a small drive of files and folders, the same on all of a person's devices (the server's disk.ts).
 * Files are sealed on the device before they leave it, as files in a chat are; names and folders are sealed too.
 * The key for all of it is in the Vault (./crypto.ts): this file asks the Vault for it when the person opens the
 * Disk, and holds it only as long as the Disk's window is open.
 */
export interface Head { kid: string; wrap: string }
interface Row { id: string; file?: string; size: number; meta: string; v: number; at: number }
export interface Listing { head: Head | null; used: number; limit: number; fileMax: number; itemsMax: number; items: Row[] }
/** One file or folder, readable. */
export interface Item { id: string; name: string; parent: string | null; folder: boolean; size: number; time: number; mime: string; v: number; file?: string; meta: Meta }
export interface Open { kid: string; dk: Uint8Array<ArrayBuffer>; key: CryptoKey; /** For the rows that devices wrote while the Disk was closed (./inbox.ts). */ inbox: Inbox }

/** On the public page the Disk is an example (./example.ts): whatever would read or change a real one asks for the sign-in. */
const mine = (): void => { if (isGuest()) throw needAccount('A Disk of your own comes with a free GateCape account: files are encrypted on your device, and its key lies in your Vault.'); };
export class NoDisk extends Error { constructor() { super('This server has no Disk yet.'); } }
export async function listing(): Promise<Listing> {
  mine();
  try { return await api<Listing>('GET', '/disk'); } catch (e) { throw e instanceof ApiError && e.status === 404 ? new NoDisk() : e; }
}

// ---------- the key, in the Vault ----------
const site = (kid: string) => `disk://${kid}`;
const entry = (dk: Uint8Array, kid: string) => ({ kind: 'key' as const, name: 'Disk key', site: site(kid), secret: b64(dk), note: 'The key of your Disk in Apps, Tools. Without it the files on the Disk cannot be read: do not delete or change it.' });
const WHY = 'To open your Disk';
async function opened(dk: Uint8Array<ArrayBuffer>, kid: string): Promise<Open> {
  const inbox = inboxOf(dk, kid);
  // From the first opening on, the files of chats come here by themselves, on all of the person's devices.
  void keepSlot(inbox.slot).catch((e) => console.warn('the letter box of the Disk', e));
  return { kid, dk, key: await metaKey(dk), inbox };
}

/** The key from the Vault, which asks the person to open it. Null: the Vault has no key for this Disk. */
export async function openDisk(head: Head): Promise<Open | null> {
  mine();
  const e = await vaultFind('key', site(head.kid), WHY);
  if (!e) return null;
  let dk: Uint8Array<ArrayBuffer>;
  try { dk = unb64(e.secret.trim()); } catch { return null; }
  return dk.length === 32 && (await kidOf(dk)) === head.kid ? opened(dk, head.kid) : null;
}
/** With the recovery code: the key comes back and goes into the Vault of this device. Null: not the code of this Disk. */
export async function openByCode(head: Head, code: string): Promise<Open | null> {
  mine();
  const dk = await unwrapKey(head.wrap, code, head.kid);
  if (!dk) return null;
  await vaultSave(entry(dk, head.kid), 'To keep the key of your Disk');
  return opened(dk, head.kid);
}
/**
 * A new Disk: its key goes into the Vault first, then the server is told. `code` is shown once. If another device of
 * the account made the Disk in the same moment, that one stands: `open` is then null and the key made here is taken
 * out of the Vault again.
 */
export async function makeDisk(): Promise<{ head: Head; open: Open | null; code: string }> {
  mine();
  const dk = newDiskKey(), kid = await kidOf(dk), code = newCode();
  const id = await vaultSave(entry(dk, kid), 'To keep the key of your new Disk');
  const head = await api<Head>('POST', '/disk/head', { kid, wrap: await wrapKey(dk, code, kid) });
  if (head.kid !== kid) { await vaultRemove(id, 'To take out a key that is not needed').catch(() => {}); return { head, open: null, code: '' }; }
  return { head, open: await opened(dk, kid), code };
}
/** A new recovery code; the one before stops working. */
export async function newRecoveryCode(o: Open): Promise<string> {
  mine();
  const code = newCode();
  await api('PUT', '/disk/head', { kid: o.kid, wrap: await wrapKey(o.dk, code, o.kid) });
  return code;
}

// ---------- the list ----------
/** What the rows say. A row that this key does not open is left out and counted. */
export async function readItems(o: Open, rows: Row[]): Promise<{ items: Item[]; unread: number }> {
  const items: Item[] = [], came: Item[] = [];
  let unread = 0;
  for (const r of rows) {
    let m = await openMeta(o.key, r.id, r.meta), fresh = false;
    if (!m) { m = await takeOut(o.inbox, r.id, r.meta, !r.file); fresh = !!m; }
    // The sender of a chat said what such a file is: only a picture, a sound or a film is believed, and not of a name that can run.
    if (m?.c) { const t = safeMime(m.m ?? ''); m.m = t === 'application/octet-stream' || canRun(m.n) ? '' : t; }
    if (!m || !!m.f !== !!r.file || (m.f && m.f.id !== r.file)) { unread++; continue; }
    items.push({ id: r.id, name: m.n, parent: m.p, folder: !r.file, size: m.s ?? 0, time: m.t ?? r.at, mime: m.m ?? '', v: r.v, file: r.file, meta: m });
    if (fresh) came.push(items[items.length - 1]);
  }
  if (came.length) sealAgain(o, items, came);
  // Something whose folder is gone (deleted on another device at the same moment) shows at the top, not nowhere.
  const folders = new Set(items.filter((i) => i.folder).map((i) => i.id));
  for (const i of items) if (i.parent && !folders.has(i.parent)) i.parent = null;
  return { items, unread };
}
/**
 * Rows from the letter box, sealed again with the Disk's own key, which is quicker to read. Their names are made
 * single now: a phone calls every photo "image.jpg", and the device that put a file in cannot see what is there.
 */
function sealAgain(o: Open, items: Item[], came: Item[]): void {
  for (const i of came.sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : 1))) if (!i.folder) { i.name = freeName(items.filter((x) => x !== i), i.parent, i.name); i.meta = { ...i.meta, n: i.name }; }
  void (async () => {
    for (let at = 0; at < came.length; at += 200) await api('POST', '/disk/attachments/sealed', { items: await Promise.all(came.slice(at, at + 200).map(async (i) => ({ id: i.id, meta: await sealMeta(o.key, i.id, i.meta) }))) });
  })().catch((e) => console.warn('files of chats on the Disk', e));
}
export const childrenOf = (items: Item[], parent: string | null) => items.filter((i) => i.parent === parent).sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
/** A folder with everything in it, at any depth. */
export function within(items: Item[], id: string): Item[] {
  const out: Item[] = [], todo = [id];
  while (todo.length) { const p = todo.pop()!; for (const i of items) if (i.id === p || i.parent === p) { if (!out.includes(i)) { out.push(i); if (i.id !== p) todo.push(i.id); } } }
  return out;
}
export const pathOf = (items: Item[], id: string | null): Item[] => { const out: Item[] = []; for (let x = items.find((i) => i.id === id), n = 0; x && n < 100; x = items.find((i) => i.id === x!.parent), n++) out.unshift(x); return out; };

export { cleanName };
const taken = (items: Item[], parent: string | null, name: string, but?: string) => items.some((i) => i.parent === parent && i.id !== but && i.name.toLowerCase() === name.toLowerCase());
/** "report.pdf" beside a "report.pdf" becomes "report (2).pdf". */
export function freeName(items: Item[], parent: string | null, name: string): string {
  if (!taken(items, parent, name)) return name;
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 2; ; n++) { const x = `${stem.slice(0, NAME_MAX - ext.length - 8)} (${n})${ext}`; if (!taken(items, parent, x)) return x; }
}

const put = (o: Open, id: string, m: Meta, more: { file?: string; v?: number } = {}) => sealMeta(o.key, id, m).then((meta) => api<{ v: number; at: number }>('PUT', `/disk/items/${id}`, { meta, ...more }));
export async function newFolder(o: Open, items: Item[], parent: string | null, typed: string): Promise<string> {
  mine();
  const name = cleanName(typed);
  if (!name) throw new Error('Give the folder a name.');
  if (taken(items, parent, name)) throw new Error('There is something with this name here already.');
  const id = uuid();
  await put(o, id, { n: name, p: parent, t: Date.now() });
  return id;
}
export async function rename(o: Open, items: Item[], i: Item, typed: string): Promise<void> {
  mine();
  const name = cleanName(typed);
  if (!name) throw new Error('Give it a name.');
  if (taken(items, i.parent, name, i.id)) throw new Error('There is something with this name here already.');
  await put(o, i.id, { ...i.meta, n: name }, { v: i.v });
}
export async function move(o: Open, items: Item[], i: Item, to: string | null): Promise<void> {
  mine();
  if (i.folder && to && within(items, i.id).some((x) => x.id === to)) throw new Error('A folder cannot be moved into itself.');
  await put(o, i.id, { ...i.meta, n: freeName(items.filter((x) => x.id !== i.id), to, i.name), p: to }, { v: i.v });
}
/** A new folder and a new name in one step (FM). `instead` holds that name now: the caller takes it away afterwards. */
export async function moveAs(o: Open, items: Item[], i: Item, to: string | null, typed: string, instead?: Item): Promise<string> {
  mine();
  const name = cleanName(typed);
  if (!name) throw new Error('Give it a name.');
  if (i.folder && to && within(items, i.id).some((x) => x.id === to)) throw new Error('A folder cannot be moved into itself.');
  if (taken(items.filter((x) => x.id !== instead?.id), to, name, i.id)) throw new Error('There is something with this name here already.');
  await put(o, i.id, { ...i.meta, n: name, p: to }, { v: i.v });
  return name;
}
/** Deletes files and folders with everything in them. Gives what the Disk holds afterwards, in bytes. */
export async function remove(items: Item[], which: Item[]): Promise<number> {
  mine();
  const ids = new Set<string>();
  for (const i of which) for (const x of i.folder ? within(items, i.id) : [i]) ids.add(x.id);
  const { used } = await api<{ used: number }>('POST', '/disk/delete', { ids: [...ids] });
  roomMade();
  return used;
}

// ---------- files ----------
/** Seals a file on this device, uploads it and writes it into the list. `onProgress` goes from 0 to 1. Gives the id of its row. `chat`: it is a copy of a file that came from a chat (Meta.c). */
export async function upload(o: Open, items: Item[], parent: string | null, file: File, onProgress?: (p: number) => void, chat?: true): Promise<string> {
  mine();
  const name = freeName(items, parent, cleanName(file.name) ?? 'file');
  // An upload that broke off would count against the room for a day: it is taken back at once where that is possible.
  const ref = await encryptAndUpload(file, onProgress, undefined, 'disk', (id) => { void api('DELETE', `/attachments/${id}`).catch(() => {}); });
  const id = uuid();
  await put(o, id, { n: name, p: parent, t: file.lastModified || Date.now(), m: file.type || '', s: file.size, ...(chat ? { c: 1 as const } : {}), f: { id: ref.id, key: ref.key, nonce: ref.nonce, chunk: ref.chunk, sha256: ref.sha256 } }, { file: ref.id });
  return id;
}
/** Fetches a file and opens it on this device. Nothing of it is kept here afterwards. */
export async function download(i: Item, stop?: AbortSignal): Promise<Blob> {
  mine();
  if (!i.file || !i.meta.f) throw new Error('This is a folder.');
  const { downloadUrl } = await api<{ downloadUrl: string }>('GET', `/attachments/${i.file}`);
  const res = await fetch(downloadUrl, { signal: stop, cache: 'no-store' });
  if (res.status === 404 || res.status === 410) throw new Error('This file is no longer on the server.');
  if (!res.ok) throw new Error(`The file could not be fetched (${res.status}).`);
  return decryptFile({ name: i.name, mime: i.mime, size: i.size, ...i.meta.f }, new Uint8Array(await res.arrayBuffer()));
}

export { sizeText } from './room';
