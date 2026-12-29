// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, concat, dec, enc, pad, unb64, unpad } from '../bytes';

/**
 * The keys of the Disk.
 *
 * One Disk key per account: 32 random bytes, made on a device. It lives in the person's Vault, behind the master
 * password and the fingerprint or face check, and reaches their other devices with the Vault. This file never keeps it.
 *  - What the server's list says about a file or a folder (name, folder, the file's own key) is sealed with a key
 *    derived from it, bound to the row's id, and padded so that the length of a name does not show.
 *  - `kid` names the key without giving it away, so that a device can tell whether it holds the right one.
 *  - For somebody who lost every device and the Vault with them, the Disk key is also sealed with a recovery code
 *    of 125 random bits that only the person has (on paper). That sealed copy is what the server keeps.
 * The strings in here are part of the format: changing one makes every Disk unreadable.
 */
type Bytes = Uint8Array<ArrayBuffer>;
const rnd = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
async function branch(raw: Uint8Array, info: string, salt: Uint8Array = new Uint8Array(0)): Promise<CryptoKey> {
  const k = await crypto.subtle.importKey('raw', raw as Bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: salt as Bytes, info: enc.encode(`gatecape disk ${info}`) }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key: CryptoKey, data: Uint8Array, aad: string): Promise<Bytes> {
  const iv = rnd(12);
  return concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, data as Bytes)));
}
const unseal = async (key: CryptoKey, box: Uint8Array, aad: string): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.subarray(0, 12) as Bytes, additionalData: enc.encode(aad) }, key, box.subarray(12) as Bytes));

export const newDiskKey = (): Bytes => rnd(32);
export async function kidOf(dk: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', concat(enc.encode('gatecape disk key id'), dk)));
  return b64(h.subarray(0, 16)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---------- the recovery code: 25 signs, 125 random bits ----------
const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => [...rnd(25)].map((x) => SIGNS[x & 31]).join('').replace(/(.{5})(?=.)/g, '$1-');
/** As it was typed: small letters, spaces and look-alike signs are taken for what they mean. Null: that is no code. */
export function readCode(t: string): string | null {
  const s = t.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === 25 && [...s].every((c) => SIGNS.includes(c)) ? s : null;
}
/** The Disk key sealed with the code, for the server to keep. */
export async function wrapKey(dk: Uint8Array, code: string, kid: string): Promise<string> {
  const salt = rnd(16);
  return b64(concat(salt, await seal(await branch(enc.encode(readCode(code)!), 'recovery', salt), dk, `wrap:${kid}`)));
}
/** Null: this is not the code of this Disk. */
export async function unwrapKey(wrap: string, code: string, kid: string): Promise<Bytes | null> {
  const c = readCode(code);
  if (!c) return null;
  try {
    const box = unb64(wrap), dk = await unseal(await branch(enc.encode(c), 'recovery', box.subarray(0, 16)), box.subarray(16), `wrap:${kid}`);
    return dk.length === 32 && (await kidOf(dk)) === kid ? dk : null;
  } catch { return null; }
}

// ---------- what a row says ----------
/** A file's own key and what proves its bytes, as for a file in a chat. */
/** `id`: the upload these belong to, so that a row pointed at other bytes is seen as such. */
export interface FileKey { id: string; key: string; nonce: string; chunk: number; sha256: string }
/** `p`: the folder it lies in (null: the top). `t`: when the file was last changed, as its device said. `s`: its size. `c`: it came from a chat by itself. */
export interface Meta { n: string; p: string | null; t?: number; m?: string; s?: number; f?: FileKey; c?: 1 }
export const metaKey = (dk: Uint8Array) => branch(dk, 'names');
export const sealMeta = async (key: CryptoKey, id: string, m: Meta): Promise<string> => b64(await seal(key, pad(enc.encode(JSON.stringify(m))), `item:${id}`));
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, B64 = /^[A-Za-z0-9+/]{1,64}={0,2}$/;
export const NAME_MAX = 200;
/** The folder that the files of chats come into (./inbox.ts). */
export const ATTACHMENTS = 'Attachments';
/** What a row says, taken over field by field. Null: not what a row may say. */
export function readMeta(x: any): Meta | null {
  if (!x || typeof x.n !== 'string' || !x.n || x.n.length > NAME_MAX || !(x.p === null || (typeof x.p === 'string' && ID.test(x.p)))) return null;
  const f = x.f;
  if (f !== undefined && !(f && typeof f.id === 'string' && ID.test(f.id) && B64.test(f.key) && B64.test(f.nonce) && B64.test(f.sha256) && f.chunk === 64 * 1024)) return null;
  return { n: x.n, p: x.p, ...(Number.isFinite(x.t) ? { t: x.t } : {}), ...(typeof x.m === 'string' ? { m: x.m.slice(0, 200) } : {}), ...(Number.isFinite(x.s) && x.s >= 0 ? { s: x.s } : {}), ...(f ? { f: { id: f.id, key: f.key, nonce: f.nonce, chunk: f.chunk, sha256: f.sha256 } } : {}), ...(x.c === 1 ? { c: 1 as const } : {}) };
}
/** Null: not sealed with this key for this row, or not what a row may say. */
export async function openMeta(key: CryptoKey, id: string, sealed: string): Promise<Meta | null> {
  try { return readMeta(JSON.parse(dec.decode(unpad(await unseal(key, unb64(sealed), `item:${id}`))))); } catch { return null; }
}
/** A name as it may stand in a list: no path signs, no control characters, no signs that turn the text round or are not to be seen (as ../bigFile.ts), not empty, not too long. */
export function cleanName(t: string): string | null {
  const n = t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\\/]/g, '_').trim().slice(0, NAME_MAX);
  return n && n !== '.' && n !== '..' ? n : null;
}
