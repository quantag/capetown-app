// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { openDB, type IDBPDatabase } from 'idb';
import { dec, enc } from './bytes';
import { dbName } from './accounts';

/**
 * Local storage. Everything sensitive (MLS state, history, contacts) is encrypted
 * with a non-extractable AES-GCM key that lives only in this browser's IndexedDB.
 */
let dbp: Promise<IDBPDatabase> | null = null;
let storageKey: Promise<CryptoKey> | null = null;
let guest = false;

/**
 * The public games pages (/games) are played with no account. They keep their saved games and best scores in a
 * database of their own, so a visitor's games never touch an account's data on the same device, and the other way
 * round. Called once by those pages before anything is read; the messenger never calls it.
 */
export function guestStore(): void {
  if (dbp) throw new Error('the store is already open');
  guest = true;
}

function db() {
  dbp ??= openDB(guest ? 'capetown-games' : dbName(), 2, {
    upgrade(d, old) {
      if (old < 1) {
        d.createObjectStore('kv');
        d.createObjectStore('secure');
        const m = d.createObjectStore('messages', { keyPath: 'id' });
        m.createIndex('conv', 'conv');
      }
      // Opened photos and files, kept as the ciphertext the server had. Their keys are in the (encrypted) messages.
      if (old < 2) d.createObjectStore('files', { keyPath: 'id' });
    },
    // A newer version of the app (another tab) wants to upgrade the database: let it, and load the new version here.
    blocking() {
      dbp?.then((d) => d.close());
      location.reload();
    },
  });
  return dbp;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await db()).get('kv', key);
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  await (await db()).put('kv', value, key);
}

/**
 * The storage key is created once per browser. Concurrent callers share one promise, and
 * `add` (not `put`) makes a second tab that races us adopt the key that was stored first.
 */
function key(): Promise<CryptoKey> {
  storageKey ??= (async () => {
    const existing = await kvGet<CryptoKey>('storageKey');
    if (existing) return existing;
    const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    try {
      await (await db()).add('kv', k, 'storageKey');
      return k;
    } catch {
      return (await kvGet<CryptoKey>('storageKey'))!;
    }
  })();
  storageKey.catch(() => (storageKey = null));
  return storageKey;
}

async function seal(data: Uint8Array<ArrayBuffer>, aad: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, await key(), data));
  return { iv, ct };
}
async function open(rec: { iv: Uint8Array<ArrayBuffer>; ct: Uint8Array<ArrayBuffer> }, aad: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv, additionalData: enc.encode(aad) }, await key(), rec.ct));
}

export async function secureGetBytes(name: string): Promise<Uint8Array | undefined> {
  const rec = await (await db()).get('secure', name);
  return rec ? open(rec, `secure:${name}`) : undefined;
}
/** Told the name of every entry of the encrypted store that is written or deleted (lib/tools/kept.ts). */
export const secureWritten = new Set<(name: string) => void>();
const written = (name: string) => { for (const f of secureWritten) try { f(name); } catch (e) { console.warn(e); } };
export async function secureSetBytes(name: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  await (await db()).put('secure', await seal(data, `secure:${name}`), name);
  written(name);
}
export async function secureGet<T>(name: string): Promise<T | undefined> {
  const b = await secureGetBytes(name);
  return b ? JSON.parse(dec.decode(b)) : undefined;
}
export async function secureSet(name: string, value: unknown): Promise<void> {
  await secureSetBytes(name, enc.encode(JSON.stringify(value)));
}
export async function secureDelete(name: string): Promise<void> {
  await (await db()).delete('secure', name);
  written(name);
}

/**
 * The text of messages that were read from the store, as it came out of the decryption, by message id. An open chat
 * reads its whole list again at every change anywhere in the app; without this every message of the chat was decrypted
 * again each time. A record that was written again has a new nonce and is decrypted again. What is kept is the text,
 * and every reader gets objects of its own from it, so nobody can change a message for somebody else by accident.
 *
 * The text here is as secret as the store's key: nothing may hand this Map out or log it. A message that is written
 * again or deleted leaves it (before and after the database call, and `changes` keeps a read that was under way at
 * that moment from putting the old text back); the App Lock empties it when it locks, wipeAll at sign-out.
 */
const plain = new Map<string, { iv: Uint8Array; text: string }>();
let changes = 0;
/** Forgets every kept message text (the App Lock calls this when it locks). */
export function forgetPlain(): void { changes++; plain.clear(); }
const PLAIN_MAX = 20_000;
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
async function openMessage(r: { id: string; iv: Uint8Array<ArrayBuffer>; ct: Uint8Array<ArrayBuffer> }): Promise<string> {
  const had = plain.get(r.id);
  if (had && sameBytes(had.iv, r.iv)) return had.text;
  const at = changes;
  const text = dec.decode(await open(r, `msg:${r.id}`));
  if (at !== changes) return text;
  plain.delete(r.id);
  plain.set(r.id, { iv: r.iv, text });
  if (plain.size > PLAIN_MAX) for (const k of plain.keys()) { plain.delete(k); if (plain.size <= PLAIN_MAX * 0.9) break; }
  return text;
}

export async function putMessage<T extends { id: string; conv: string }>(msg: T): Promise<void> {
  changes++; plain.delete(msg.id);
  const sealed = await seal(enc.encode(JSON.stringify(msg)), `msg:${msg.id}`);
  try { await (await db()).put('messages', { id: msg.id, conv: msg.conv, ...sealed }); } finally { changes++; plain.delete(msg.id); }
}
export async function getMessage<T>(id: string): Promise<T | undefined> {
  const rec = await (await db()).get('messages', id);
  return rec ? JSON.parse(await openMessage(rec)) : undefined;
}
export async function deleteMessage(id: string): Promise<void> {
  changes++; plain.delete(id);
  try { await (await db()).delete('messages', id); } finally { changes++; plain.delete(id); }
}
export async function listMessages<T>(conv: string): Promise<T[]> {
  const recs = await (await db()).getAllFromIndex('messages', 'conv', conv);
  const out = await Promise.all(
    recs.map(async (r) => {
      try {
        return JSON.parse(await openMessage(r)) as T;
      } catch (e) {
        console.warn('unreadable local message', r.id, e);
        return null;
      }
    }),
  );
  return out.filter((m): m is Awaited<T> => m !== null) as T[];
}

export async function wipeAll(): Promise<void> {
  const d = await db();
  await Promise.all(['kv', 'secure', 'messages', 'files'].map((s) => d.clear(s)));
  storageKey = null;
  changes++; plain.clear();
}

// ---------- local copies of opened attachments ----------
export const FILE_CACHE_LIMIT = 500 * 1024 * 1024;
export const FILE_CACHE_MAX_ITEM = 50 * 1024 * 1024;
interface FileRec { id: string; ct: Uint8Array; size: number; used: number }

export async function fileGet(id: string): Promise<Uint8Array | undefined> {
  const d = await db();
  const rec: FileRec | undefined = await d.get('files', id);
  if (!rec) return undefined;
  if (Date.now() - rec.used > 3600_000) d.put('files', { ...rec, used: Date.now() }).catch(() => {});
  return rec.ct;
}
/** Keeps a copy; when the limit is passed, the copies that were opened longest ago go first. */
export async function filePut(id: string, ct: Uint8Array): Promise<void> {
  if (ct.length > FILE_CACHE_MAX_ITEM) return;
  const d = await db();
  try {
    await d.put('files', { id, ct, size: ct.length, used: Date.now() } satisfies FileRec);
    const all = (await fileList(d)).sort((a, b) => a.used - b.used);
    let total = all.reduce((n, r) => n + r.size, 0);
    for (const r of all) {
      if (total <= FILE_CACHE_LIMIT || r.id === id) break;
      await d.delete('files', r.id);
      total -= r.size;
    }
  } catch (e) {
    console.warn('could not keep a local copy', e); // the device is out of space: the file still opens from the server
  }
}
async function fileList(d: IDBPDatabase): Promise<{ id: string; size: number; used: number }[]> {
  const out: { id: string; size: number; used: number }[] = [];
  for (let c = await d.transaction('files').store.openCursor(); c; c = await c.continue()) out.push({ id: c.value.id, size: c.value.size, used: c.value.used });
  return out;
}
export async function fileDelete(id: string): Promise<void> {
  await (await db()).delete('files', id);
}
export async function fileStats(): Promise<{ count: number; bytes: number }> {
  const all = await fileList(await db());
  return { count: all.length, bytes: all.reduce((n, r) => n + r.size, 0) };
}
export async function fileClear(): Promise<void> {
  await (await db()).clear('files');
}
