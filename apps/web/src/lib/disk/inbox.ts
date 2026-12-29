// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { b64, concat, dec, enc, pad, unb64, unpad } from '../bytes';
import { ATTACHMENTS, readMeta, type Meta } from './crypto';

/**
 * How a device puts the files of chats on the Disk while the Disk is closed.
 *
 * The Disk key lies in the Vault, and a file that arrives must not make the Vault ask. So the Disk has a letter box:
 * a key pair that comes from the Disk key, always the same one. Whoever has the Disk key can open it. The other half,
 * and a second secret `s`, also from the Disk key, go to the person's own devices with the settings of the apps
 * (../tools/kept.ts), end-to-end encrypted. With these two a device can put a row in, and can read none.
 *  - The server is never told either of them. A row that it wrote itself does not open, because `s` is part of every
 *    row's key, and for the same reason the rows stay closed should the curve be broken one day.
 *  - A row from the letter box can only be a file in the folder Attachments, whatever it says. The folder is known by
 *    its id, which comes from `s`.
 *  - The next device that opens the Disk seals the rows again with the Disk's own key (./disk.ts).
 *  - `tagOf` marks which file of a chat a row came from, so that the server can keep it single without learning it.
 * The strings in here are part of the format, as those in ./crypto.ts.
 */
type Bytes = Uint8Array<ArrayBuffer>;
/** What every device of the person holds. It is no secret that opens anything, and yet goes into no request and no report. */
export interface Slot { kid: string; pub: string; s: string }
/** What only an opened Disk has. */
export interface Inbox { slot: Slot; priv: Uint8Array; dir: string }

const from = (ikm: Uint8Array, info: string, n = 32, salt?: Uint8Array): Bytes => new Uint8Array(hkdf(sha256, ikm, salt, enc.encode(`gatecape disk ${info}`), n));
export function inboxOf(dk: Uint8Array, kid: string): Inbox {
  const priv = from(dk, 'inbox key'), s = from(dk, 'inbox secret');
  return { slot: { kid, pub: b64(x25519.getPublicKey(priv)), s: b64(s) }, priv, dir: dirOf(s) };
}
function dirOf(s: Uint8Array): string {
  const h = from(s, 'inbox folder', 16);
  h[6] = (h[6] & 0x0f) | 0x40; h[8] = (h[8] & 0x3f) | 0x80;
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
export const folderOf = (slot: Slot): string => dirOf(unb64(slot.s));

/** In front of a row from the letter box: no row sealed with the Disk's own key is read as one of these, and the other way round. */
const MARK = 0x49;
const rowKey = (shared: Uint8Array, s: Uint8Array, eph: Uint8Array, pub: Uint8Array): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', from(concat(shared, s), 'inbox row', 32, concat(eph, pub)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const aad = (id: string) => enc.encode(`inbox:${id}`);
export async function putIn(slot: Slot, id: string, m: Meta): Promise<string> {
  const e = crypto.getRandomValues(new Uint8Array(32)), eph = x25519.getPublicKey(e), pub = unb64(slot.pub), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await rowKey(x25519.getSharedSecret(e, pub), unb64(slot.s), eph, pub);
  return b64(concat(new Uint8Array([MARK]), eph, iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(id) }, key, pad(enc.encode(JSON.stringify(m))) as Bytes))));
}
/** What a row from the letter box says. Null: it is none, or not one that a device of the person wrote for this id. */
export async function takeOut(box: Inbox, id: string, sealed: string, folder: boolean): Promise<Meta | null> {
  try {
    const b = unb64(sealed);
    if (b[0] !== MARK || b.length < 62) return null;
    const eph = b.subarray(1, 33), key = await rowKey(x25519.getSharedSecret(box.priv, eph), unb64(box.slot.s), eph, unb64(box.slot.pub));
    const m = readMeta(JSON.parse(dec.decode(unpad(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(33, 45), additionalData: aad(id) }, key, b.subarray(45)))))));
    // The one folder it can be, or a file in it.
    if (folder) return id === box.dir && m && !m.f ? { n: ATTACHMENTS, p: null, ...(m.t ? { t: m.t } : {}) } : null;
    return m?.f && id !== box.dir ? { ...m, p: box.dir, c: 1 } : null;
  } catch { return null; }
}

/**
 * The mark of a file of a chat: the same on all of the person's devices, and nothing to anybody else. It names the
 * sender (the account that the message came from) beside the upload: the id of the upload is whatever the message says,
 * and somebody who names a file of another person must neither take that file off the Disk nor keep it out.
 */
export async function tagOf(slot: Slot, sender: string, upload: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', from(unb64(slot.s), 'inbox tag'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', k, enc.encode(`${sender} ${upload}`))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
