// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, concat, dec, enc, randomId, unb64, uuid } from '../bytes';

/**
 * The Vault's cryptography, with nothing about storage, windows or other devices.
 *
 * A vault has one random 256-bit key. It is never written down as it is, only wrapped, in two ways:
 *  - by a key made of two things together: the master password (stretched with Argon2id) and the device secret, 32
 *    random bytes that the person never sees. A device keeps that secret only wrapped by what its fingerprint or face
 *    check gives out (WebAuthn PRF), or keeps none and is lent it by another device (lend.ts). So neither the password
 *    nor the check opens anything alone, and whoever has a copy of the vault can't even try passwords on it;
 *  - by the recovery code.
 * The first kind of head (v 1) had no device secret: the password alone opened it. Such vaults are read, and moved to
 * the present kind the next time they are opened on a device with a check.
 *
 * From the vault key come three others (HKDF): `a` for what the list shows, `b` for the secrets, and one for the ring.
 * They are apart so that the open list needs only `a`: `b` is forgotten after a minute (vault.ts).
 *
 * A new master password or recovery code makes a new vault key. The old keys go into the ring, wrapped under the new
 * one: an entry that another device wrote just before it heard of the change can still be read, while somebody who
 * knows the old password can't read anything written after it.
 *
 * Every wrapped thing is AES-256-GCM and is bound to its place (vault, key, entry, version, edit, part), so that
 * nothing can be swapped for something else, an old version passed off as a new one, or the title of one edit put
 * next to the password of another. The ring is bound to the whole head, so opening it proves every line of the head.
 */
export interface Head {
  /** 2: the master password and the device secret together. 1: the password alone, as it was before. */
  v: 1 | 2;
  /** The name of the device secret, made from it (nameOf), so that a secret can be checked before the password is. v 2 only. */
  sid?: string;
  /** The vault. */
  id: string;
  /** The name of its present key, and of the earlier ones, oldest first. */
  k: string;
  chain: string[];
  at: number;
  kdf: Cost & { salt: string };
  /** The vault key under the master password (v 2: with the device secret), and under the recovery code. */
  pw: string;
  rc: { salt: string; box: string };
  /** The earlier keys, under the present one. */
  ring: string;
}
/** An entry as it is kept and sent: `a` what the list shows, `b` its secrets. `v` grows with every change, `e` is the random name of this one change. */
export interface Rec { id: string; v: number; e: string; k: string; a: string; b: string }

/** `file`: a text file. Its name is the entry's name, its text is the secret. */
export type Kind = 'password' | 'ssh' | 'key' | 'note' | 'file';
export const KINDS: Kind[] = ['password', 'ssh', 'key', 'note', 'file'];
export interface Open { kind: Kind; name: string; user: string; site: string; /** A text file: its size in bytes. */ size?: number; /** SSH: the public key and its fingerprint. */ public?: string; print?: string;
  /** When it was deleted. For 30 days it can be brought back; then only this mark is left (`empty`), so that it does not return from another device. */
  gone?: number; empty?: boolean;
  /** The names of the changes before this one, the last one first. */
  past?: string[] }
export interface Was { s: string; at: number }
export interface Closed { secret: string; note: string; pass?: string; /** Earlier values of `secret`, the last one first. */ was?: Was[] }

/** How a master password is made into a key: Argon2id (RFC 9106). `m` is memory in KiB, `t` the number of passes. */
export interface Cost { m: number; t: number }
/** What new vaults use. 64 MiB makes every guess expensive also for somebody with many graphics cards. */
export const COST: Cost = { m: 65_536, t: 3 };
/** What is accepted from a file or another device: never cheaper than this, and nothing that would freeze a phone. */
export const goodCost = (c: Cost) => Number.isInteger(c?.m) && Number.isInteger(c?.t) && c.m >= 65_536 && c.m <= 262_144 && c.t >= 3 && c.t <= 10;

interface Pair { a: CryptoKey; b: CryptoKey }
export interface Keys { k: string; now: Pair; all: Map<string, Pair> }
/** The vault key itself and the keys made from it. The bytes are needed only to wrap them anew; vault.ts drops them at once. */
export interface Full { raw: Uint8Array<ArrayBuffer>; keys: Keys }

const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const at = (...p: (string | number)[]) => enc.encode(JSON.stringify(['capetown-vault-1', ...p]));
/** The same for a part of the head. From version 2 on the version and the device secret's name are in it. */
const atHead = (h: { v: 1 | 2; sid?: string }, ...p: (string | number)[]) => (h.v === 2 ? enc.encode(JSON.stringify(['capetown-vault-2', h.sid!, ...p])) : at(...p));

async function seal(key: CryptoKey, data: Uint8Array<ArrayBuffer>, aad: Uint8Array<ArrayBuffer>): Promise<string> {
  const iv = rnd(12);
  return b64(concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, data))));
}
async function unseal(key: CryptoKey, box: string, aad: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const x = unb64(box);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.subarray(0, 12), additionalData: aad }, key, x.subarray(12)));
}
const aes = (raw: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function branch(raw: Uint8Array<ArrayBuffer>, info: string, salt: Uint8Array<ArrayBuffer> = new Uint8Array(32)): Promise<CryptoKey> {
  const k = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(`capetown vault ${info}`) }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const pair = async (raw: Uint8Array<ArrayBuffer>): Promise<Pair> => ({ a: await branch(raw, 'list'), b: await branch(raw, 'secrets') });

/** The slow step, in a worker of its own; in the page only where workers can't be had (tests, a very old browser). */
export async function stretch(password: string, salt: Uint8Array, cost: Cost): Promise<Uint8Array<ArrayBuffer>> {
  if (!goodCost(cost)) throw new Error('This Vault was made with settings that are not safe.');
  if (typeof Worker === 'undefined') return (await import('./kdf')).stretchHere(password, salt, cost) as Uint8Array<ArrayBuffer>;
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise((ok, no) => {
      w.onmessage = (e) => (e.data.key ? ok(e.data.key) : no(new Error('This device has too little free memory to open the Vault. Close other apps and try again.')));
      w.onerror = () => no(new Error('The Vault could not be opened. Load GateCape again and try once more.'));
      w.postMessage({ password, salt, cost });
    });
  } finally { w.terminate(); }
}

// ---------- the recovery code: 25 signs, 125 random bits ----------
const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => [...rnd(25)].map((x) => SIGNS[x & 31]).join('').replace(/(.{5})(?=.)/g, '$1-');
/** As it was typed: small letters, spaces and look-alike signs are taken for what they mean. Null: that is no code. */
export function readCode(t: string): string | null {
  const s = t.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === 25 && [...s].every((c) => SIGNS.includes(c)) ? s : null;
}
const codeKey = (code: string, salt: Uint8Array<ArrayBuffer>) => branch(enc.encode(readCode(code)!), 'recovery', salt);

// ---------- the device secret ----------
export interface Device { sid: string; s: Uint8Array<ArrayBuffer> }
/** 128 bits of a hash. The secret is random, so its name gives nothing away. */
export const nameOf = async (s: Uint8Array<ArrayBuffer>) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', concat(enc.encode('capetown vault device secret'), s))).slice(0, 16));
export async function newDevice(): Promise<Device> { const s = rnd(32); return { sid: await nameOf(s), s }; }
/** Null: these are not the bytes that `sid` names. */
export const asDevice = async (sid: string, s: Uint8Array<ArrayBuffer>): Promise<Device | null> => (s.length === 32 && (await nameOf(s)) === sid ? { sid, s } : null);
// The wrapping on this device, by what its check gives out. It is bound to the vault and the secret's name: a new master password leaves it as it is.
export const wrapDevice = async (vault: string, d: Device, prf: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>) => seal(await branch(prf, `device ${vault} ${d.sid}`, salt), d.s, at('device', vault, d.sid));
export async function openDevice(vault: string, sid: string, box: string, prf: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<Device> {
  const d = await asDevice(sid, await unseal(await branch(prf, `device ${vault} ${sid}`, salt), box, at('device', vault, sid)));
  if (!d) throw new Error('This is not the secret of this device.');
  return d;
}
/** The vault key while the Vault is open, in memory only, so that the check alone gives the secrets back after a minute. */
export const holdKey = async (h: Head, raw: Uint8Array<ArrayBuffer>, prf: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>) => seal(await branch(prf, `open ${h.id} ${h.k}`, salt), raw, at('open', h.id, h.k));
export const heldKey = async (h: Head, box: string, prf: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<Full> => openFull(h, await unseal(await branch(prf, `open ${h.id} ${h.k}`, salt), box, at('open', h.id, h.k)));

// ---------- the head ----------
/** A master password after its slow step. It can be used again for the next head without asking for the password. */
export interface Slow { key: Uint8Array<ArrayBuffer>; kdf: Head['kdf'] }
export async function slow(password: string, cost: Cost = COST): Promise<Slow> { const salt = rnd(16); return { key: await stretch(password, salt, cost), kdf: { ...cost, salt: b64(salt) } }; }
/** What wraps the vault key: the stretched password alone (v 1), or with the device secret. */
const passKey = (s: Slow, id: string, d: Device | null) => (d ? branch(concat(s.key, d.s), `password and device ${id} ${d.sid}`, unb64(s.kdf.salt)) : aes(s.key));
/** A new vault, or with `from` the same vault with a new key and recovery code. With no `device` it is one of the first kind. */
export async function makeHead(password: string | Slow, device: Device | null, from?: { head: Head; full: Full }): Promise<{ head: Head; full: Full; code: string }> {
  const s = typeof password === 'string' ? await slow(password) : password;
  const raw = rnd(32), id = from?.head.id ?? uuid(), k = uuid(), time = Date.now(), rcSalt = rnd(16), code = newCode();
  const old: Record<string, string> = from ? { ...(await readRing(from.head, from.full.raw)), [from.head.k]: b64(from.full.raw) } : {};
  const chain = from ? [...from.head.chain, from.head.k] : [];
  const kind = device ? { v: 2 as const, sid: device.sid } : { v: 1 as const };
  const head: Omit<Head, 'ring'> = {
    ...kind, id, k, chain, at: time, kdf: s.kdf,
    pw: await seal(await passKey(s, id, device), raw, atHead(kind, 'pw', id, k, time)),
    rc: { salt: b64(rcSalt), box: await seal(await codeKey(code, rcSalt), raw, atHead(kind, 'rc', id, k, time)) },
  };
  const whole: Head = { ...head, ring: await seal(await branch(raw, 'ring'), enc.encode(JSON.stringify(old)), headAt(head)) };
  return { head: whole, full: await openFull(whole, raw), code };
}
/** The whole head but the ring, in one fixed order. */
const headAt = (h: Omit<Head, 'ring'>) => atHead(h, 'head', h.id, h.k, h.at, JSON.stringify(h.chain), h.kdf.m, h.kdf.t, h.kdf.salt, h.pw, h.rc.salt, h.rc.box);
async function readRing(h: Head, raw: Uint8Array<ArrayBuffer>): Promise<Record<string, string>> {
  return JSON.parse(dec.decode(await unseal(await branch(raw, 'ring'), h.ring, headAt(h))));
}
/** The keys of a vault from its key. Throws when the key is not this vault's. */
export async function openFull(h: Head, raw: Uint8Array<ArrayBuffer>): Promise<Full> {
  const ring = await readRing(h, raw).catch(() => null), all = new Map<string, Pair>();
  if (!ring || h.chain.some((k) => !ring[k])) throw new Error('This Vault is damaged. Open a backup of it.');
  for (const k of h.chain) all.set(k, await pair(unb64(ring[k])));
  const now = await pair(raw);
  all.set(h.k, now);
  return { raw, keys: { k: h.k, now, all } };
}
/** Whether `newer` carries the very key that opens `mine`: only then it is a later state of the same vault, and not one that somebody slipped in. */
export async function follows(newer: Head, full: Full, mine: Head): Promise<boolean> {
  if (newer.id !== mine.id || !newer.chain.includes(mine.k)) return false;
  try { await readRing(mine, unb64((await readRing(newer, full.raw))[mine.k])); return true; } catch { return false; }
}
/** The password is right, or null. A head of the present kind needs the device secret that it names as well. */
export async function byPassword(h: Head, password: string, device?: Device | null): Promise<{ full: Full; slow: Slow } | null> {
  if (h.v === 2 && device?.sid !== h.sid) return null;
  const s: Slow = { key: await stretch(password, unb64(h.kdf.salt), h.kdf), kdf: h.kdf }, full = await bySlow(h, s, device);
  return full && { full, slow: s };
}
/** The same with a password whose slow step is done already. */
export async function bySlow(h: Head, s: Slow, device?: Device | null): Promise<Full | null> {
  if (h.v === 2 && device?.sid !== h.sid) return null;
  let raw: Uint8Array<ArrayBuffer>;
  try { raw = await unseal(await passKey(s, h.id, h.v === 2 ? device! : null), h.pw, atHead(h, 'pw', h.id, h.k, h.at)); } catch { return null; }
  return openFull(h, raw);
}
export async function byCode(h: Head, code: string): Promise<Full | null> {
  if (!readCode(code)) return null;
  let raw: Uint8Array<ArrayBuffer>;
  try { raw = await unseal(await codeKey(code, unb64(h.rc.salt)), h.rc.box, atHead(h, 'rc', h.id, h.k, h.at)); } catch { return null; }
  return openFull(h, raw);
}
// ---------- entries ----------
/** Spaces at the end bring the text to steps of 256 bytes, so that the length of a password can't be seen. */
function padded(x: unknown): Uint8Array<ArrayBuffer> {
  const t = enc.encode(JSON.stringify(x)), out = new Uint8Array(Math.ceil(t.length / 256) * 256).fill(32);
  out.set(t);
  return out;
}
export const newEdit = () => randomId(12);
export async function sealRec(vault: string, keys: Keys, id: string, v: number, e: string, a: Open, b: Closed): Promise<Rec> {
  return { id, v, e, k: keys.k, a: await seal(keys.now.a, padded(a), at('a', vault, keys.k, id, v, e)), b: await seal(keys.now.b, padded(b), at('b', vault, keys.k, id, v, e)) };
}
/** What was being typed when the Vault locked, under the key of the list: only opening the same Vault gives it back. */
export const sealDraft = (vault: string, k: string, key: CryptoKey, x: unknown): Promise<string> => seal(key, enc.encode(JSON.stringify(x)), at('draft', vault, k));
export const readDraft = async (vault: string, k: string, key: CryptoKey, box: string): Promise<unknown> => JSON.parse(dec.decode(await unseal(key, box, at('draft', vault, k))));
export const readA = async (vault: string, key: CryptoKey, r: Rec): Promise<Open> => JSON.parse(dec.decode(await unseal(key, r.a, at('a', vault, r.k, r.id, r.v, r.e))));
export const readB = async (vault: string, key: CryptoKey, r: Rec): Promise<Closed> => JSON.parse(dec.decode(await unseal(key, r.b, at('b', vault, r.k, r.id, r.v, r.e))));
/** Both parts of an entry under any key of this vault. Null: it is not a whole entry of this vault. */
export async function readRec(vault: string, keys: Keys, r: Rec): Promise<{ a: Open; b: Closed } | null> {
  const p = keys.all.get(r.k);
  if (!p) return null;
  try { return { a: await readA(vault, p.a, r), b: await readB(vault, p.b, r) }; } catch { return null; }
}

// ---------- what comes from outside: a file or another device ----------
export const NAME_MAX = 200, TEXT_MAX = 20_000, ENTRIES_MAX = 5000;
/** A text file, in bytes. The whole Vault travels between the person's devices in encrypted messages and is kept as one record, so it is no place for large files. */
export const FILE_MAX = 200_000;
/** The whole sealed Vault, in characters, that a new text file may bring it to (about 9 MB of text). Another device keeps what it was sent
 *  in one piece of up to 30,000,000 until both keys are there, and a backup file is read up to 60 MB: this stays far below both. */
export const VAULT_MAX = 12_000_000, BOX_MAX = 2_000_000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, BOX = /^[A-Za-z0-9+/]+={0,2}$/;
const isId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);
const isBox = (x: unknown, max: number): x is string => typeof x === 'string' && x.length >= 24 && x.length <= max && x.length % 4 === 0 && BOX.test(x);
const isSalt = (x: unknown): x is string => typeof x === 'string' && x.length === 24 && BOX.test(x);
const isTime = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0;
export function cleanHead(x: any): Head | null {
  if (!x || (x.v !== 1 && x.v !== 2) || (x.v === 2 ? !isSalt(x.sid) : x.sid !== undefined) || !isId(x.id) || !isId(x.k) || !Array.isArray(x.chain) || x.chain.length > 500 || !x.chain.every(isId) || new Set([...x.chain, x.k]).size !== x.chain.length + 1 || !isTime(x.at)) return null;
  if (!x.kdf || !goodCost(x.kdf) || !isSalt(x.kdf.salt) || !isBox(x.pw, 200) || !isSalt(x.rc?.salt) || !isBox(x.rc?.box, 200) || !isBox(x.ring, 200_000)) return null;
  return { v: x.v, ...(x.v === 2 ? { sid: x.sid } : {}), id: x.id, k: x.k, chain: [...x.chain], at: x.at, kdf: { m: x.kdf.m, t: x.kdf.t, salt: x.kdf.salt }, pw: x.pw, rc: { salt: x.rc.salt, box: x.rc.box }, ring: x.ring };
}
export function cleanRec(x: any): Rec | null {
  return x && isId(x.id) && isTime(x.v) && typeof x.e === 'string' && /^[\w-]{16}$/.test(x.e) && isId(x.k) && isBox(x.a, 100_000) && isBox(x.b, BOX_MAX) ? { id: x.id, v: x.v, e: x.e, k: x.k, a: x.a, b: x.b } : null;
}
