// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Takes the place of apps/web/src/lib/storage.ts (the browser's database) with the same functions over src/store.ts.
import { hooks } from '../env';
import { store } from '../store';

export async function kvGet<T>(key: string): Promise<T | undefined> { return store().get<T>('kv', key); }
export async function kvSet(key: string, value: unknown): Promise<void> { store().set('kv', key, value); }

export async function secureGetBytes(name: string): Promise<Uint8Array | undefined> { const b = store().getBytes('secure', name); return b && new Uint8Array(b); }
export async function secureSetBytes(name: string, data: Uint8Array): Promise<void> { store().setBytes('secure', name, data); }
export async function secureGet<T>(name: string): Promise<T | undefined> {
  const b = store().getBytes('secure', name);
  return b ? (JSON.parse(b.toString('utf8')) as T) : undefined;
}
export async function secureSet(name: string, value: unknown): Promise<void> { store().setBytes('secure', name, Buffer.from(JSON.stringify(value))); }
export async function secureDelete(name: string): Promise<void> { store().delete('secure', name); }

export async function putMessage<T extends { id: string; conv: string }>(msg: T): Promise<void> { store().putMessage(msg); hooks.stored(msg.id); }
export async function getMessage<T>(id: string): Promise<T | undefined> { return store().getMessage<T>(id); }
export async function deleteMessage(id: string): Promise<void> { store().deleteMessage(id); }
export async function listMessages<T>(conv: string): Promise<T[]> { return store().listMessages<T>(conv); }
export async function wipeAll(): Promise<void> { store().wipe(); }
/** The web app forgets kept message text when it locks; nothing is kept here. */
export function forgetPlain(): void {}

// Opened files are not kept a second time here: who wants a file saves it.
export const FILE_CACHE_LIMIT = 0;
export const FILE_CACHE_MAX_ITEM = 0;
export async function fileGet(_id: string): Promise<Uint8Array | undefined> { return undefined; }
export async function filePut(_id: string, _ct: Uint8Array): Promise<void> {}
export async function fileDelete(_id: string): Promise<void> {}
export async function fileStats(): Promise<{ count: number; bytes: number }> { return { count: 0, bytes: 0 }; }
export async function fileClear(): Promise<void> {}
export function guestStore(): void { throw new Error('not here'); }
