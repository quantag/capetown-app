// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, dec, enc, unb64 } from '../bytes';
import { askFace, makeFace } from '../vault/face';
import type { Key, Safe, Server } from './store';

/**
 * Passwords and keys that the SSH client keeps on this device. They are encrypted with a random key, and that key only
 * opens with what a passkey of this device gives out after its fingerprint or face check (vault/face.ts). So the check
 * is not a question that a program could answer: without it there is no key. It is asked for at every use, and nothing
 * that opens anything stays in memory after it. What a person wants on all devices goes into the Vault instead.
 */
export class NoCheck extends Error { constructor() { super('This device or browser cannot protect a password with its fingerprint or face check, so nothing is kept here.'); } }

/** Part of the encryption: with another word here nothing that is kept opens any more, whatever the app is called. */
const NAME = 'capetown ssh 1';
const seal = async (key: CryptoKey, data: Uint8Array<ArrayBuffer>, what: string): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(what) }, key, data));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return b64(all);
};
const unseal = async (key: CryptoKey, box: string, what: string): Promise<Uint8Array<ArrayBuffer>> => {
  const x = unb64(box);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.subarray(0, 12), additionalData: enc.encode(what) }, key, x.subarray(12)));
};
const aes = (raw: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function outer(prf: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const k = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(NAME) }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** A passkey that was made while the check after it did not come through: the next try goes on with it. */
let begun = '';
/** The first time: makes the passkey and uses it at once, because some browsers make one and then give no key. */
export async function startSafe(account: string): Promise<{ safe: Safe; key: CryptoKey }> {
  const cred = begun || (begun = await makeFace(account, 'GateCape SSH')), salt = crypto.getRandomValues(new Uint8Array(32));
  let prf: Uint8Array<ArrayBuffer> | null;
  // A second refusal may mean that the passkey is gone again; then the next try makes a new one.
  try { prf = await askFace(cred, salt); } catch (e) { if (tried === cred) begun = ''; tried = cred; throw e; }
  if (!prf) throw new NoCheck();
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const safe = { cred, salt: b64(salt), box: await seal(await outer(prf, salt), raw, `${NAME} key`) }, key = await aes(raw);
  raw.fill(0); prf.fill(0); begun = '';
  return { safe, key };
}
let tried = '';
/** Runs the check and gives the key, for one use. */
export async function openSafe(safe: Safe): Promise<CryptoKey> {
  const salt = unb64(safe.salt), prf = await askFace(safe.cred, salt);
  if (!prf) throw new NoCheck();
  let raw: Uint8Array<ArrayBuffer>;
  try { raw = await unseal(await outer(prf, salt), safe.box, `${NAME} key`); } catch { throw new Error('This check does not open what is kept here.'); }
  const key = await aes(raw);
  raw.fill(0); prf.fill(0);
  return key;
}

/** What a box is for is sealed in with it: a password opens only for the user, address and port it was kept for. */
type Login = Pick<Server, 'id' | 'user' | 'host' | 'port'>;
const forPassword = (s: Login) => JSON.stringify([NAME, 'password', s.id, s.user, s.host, s.port]), forKey = (k: Pick<Key, 'id' | 'print'>) => JSON.stringify([NAME, 'key', k.id, k.print]);
export const sealPassword = (key: CryptoKey, s: Login, password: string) => seal(key, enc.encode(password), forPassword(s));
export const openPassword = async (key: CryptoKey, s: Login, box: string) => dec.decode(await unseal(key, box, forPassword(s)));
export const sealKey = (key: CryptoKey, k: Pick<Key, 'id' | 'print'>, text: string) => seal(key, enc.encode(text), forKey(k));
export const openKey = async (key: CryptoKey, k: Pick<Key, 'id' | 'print'>, box: string) => dec.decode(await unseal(key, box, forKey(k)));
