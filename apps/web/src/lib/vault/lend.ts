// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, concat, enc, unb64 } from '../bytes';
import { asDevice, type Device } from './crypto';

/**
 * One device of mine lends another the device secret: to a new one, which then keeps it behind its own check, or to a
 * computer that has no such check, which forgets it as soon as the Vault is open. The messages go through the encrypted
 * chat of my own devices, which proves who sent them. The secret is encrypted once more, to keys made for this one
 * question, so a third device of the chat can't read it, nor anybody who opens the chat later.
 *
 * What is left is one of my own devices that is in other hands and asks at the moment when I ask with another one. So
 * the person reads four digits on the asking device and types them on the lending one. They are made as in lib/sas.ts:
 *   want   the asking device sends only a hash of its key and a random value;
 *   offer  the lending device answers with its own key and random value, after the person pressed;
 *   show   only now the asking device sends what it had fixed. The digits come from all of it.
 * Nobody can choose a key until the digits fit: that leaves one blind guess in 10,000. There is one question at a time,
 * and after three wrong numbers the lending device answers none for an hour.
 */
export interface LendWire {
  /** `sids`: the secrets that would do. `c`: the hash. */
  want?: { n: string; sids: string[]; c: string };
  offer?: { n: string; to: string; vault: string; sid: string; pub: string; r: string };
  show?: { n: string; to: string; pub: string; r: string };
  give?: { n: string; to: string; box: string };
  /** The question is over: given up, or refused by the person (`no`). */
  over?: { n: string; no?: boolean };
}
/** This device and the way to my others, set by the messenger (store.ts, `own`). */
export interface Line { self: () => string | null; devices: () => Set<string> | null; send: (w: LendWire) => Promise<void> }
let line: Line | null = null;
export const setLine = (l: Line) => { line = l; };

export const LEND_MS = 180_000, WRONG_MAX = 3, REST_MS = 3_600_000;
/** This device's clock may be wrong by so much: a question sent longer ago than that and LEND_MS was held back, and does not appear. */
export const SKEW_MS = 600_000;
const EC = { name: 'ECDH', namedCurve: 'P-256' } as const;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/, is = (x: unknown, len: number): x is string => typeof x === 'string' && x.length === len && B64.test(x);
// In base64: 16 random bytes; 32 of a hash or a random value; 65 of a public key; 12 + 32 + 16 of a sealed secret.
const N = 24, R = 44, PUB = 88, BOX = 80, UUID = /^[0-9a-f-]{36}$/;
const rnd = (n: number) => b64(crypto.getRandomValues(new Uint8Array(n)));
const hash = async (...p: string[]) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(p))));
const fixed = async (n: string, device: string, pub: string, r: string) => b64(await hash('capetown vault lend, fixed', n, device, pub, r));
async function pair(): Promise<{ key: CryptoKey; pub: string }> {
  const p = await crypto.subtle.generateKey(EC, false, ['deriveBits']) as CryptoKeyPair;
  return { key: p.privateKey, pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey))) };
}
/** Everything that both sides have said, in one fixed order. The digits and the key are made from it. */
interface Said { n: string; from: string; to: string; vault: string; sid: string; pubA: string; rA: string; pubB: string; rB: string }
const all = (s: Said) => [s.n, s.from, s.to, s.vault, s.sid, s.pubA, s.rA, s.pubB, s.rB];
async function digits(s: Said): Promise<string> { const h = await hash('capetown vault lend, number', ...all(s)); return String(((h[0] << 24 | h[1] << 16 | h[2] << 8 | h[3]) >>> 0) % 10_000).padStart(4, '0'); }
async function shared(key: CryptoKey, theirs: string, use: KeyUsage, s: Said): Promise<CryptoKey> {
  const pub = await crypto.subtle.importKey('raw', unb64(theirs), EC, false, []);
  const k = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, key, 256), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: await hash('capetown vault lend, key', ...all(s)), info: enc.encode('capetown vault lend') }, k, { name: 'AES-GCM', length: 256 }, false, [use]);
}

// ---------- the asking device ----------
interface Mine { n: string; sids: string[]; key: CryptoKey; pub: string; r: string; said?: Said; number: (t: string) => void; got: (d: Device | null) => void }
let mine: Mine | null = null;
export interface Question { answer: Promise<Device | null>; end: () => void }
/** Asks my other devices for one of the secrets `sids`. The answer is null when it was refused, given up or too late. `number` gets the digits as soon as a device has answered. */
export async function ask(sids: string[], number: (t: string) => void): Promise<Question> {
  const l = line, self = l?.self();
  if (!l || !self) throw new Error('GateCape is not connected. Try again in a moment.');
  mine?.got(null);
  const { key, pub } = await pair(), r = rnd(32), n = rnd(16);
  let timer: ReturnType<typeof setTimeout>;
  const answer = new Promise<Device | null>((ok) => {
    const got = (d: Device | null) => { clearTimeout(timer); if (mine?.n === n) mine = null; ok(d); };
    mine = { n, sids: sids.slice(0, 4), key, pub, r, number, got };
    // Told as well, so that a device that connects later does not show a question that is over.
    timer = setTimeout(() => end(), LEND_MS);
  });
  const end = () => { if (mine?.n !== n) return; mine.got(null); l.send({ over: { n } }).catch(() => {}); };
  try { await l.send({ want: { n, sids: sids.slice(0, 4), c: await fixed(n, self, pub, r) } }); } catch (e) { end(); throw e; }
  return { answer, end };
}
async function offered(m: Mine, device: string, o: NonNullable<LendWire['offer']>): Promise<void> {
  // The first device that answers; what I have fixed is told once.
  m.said = { n: m.n, from: o.to, to: device, vault: o.vault, sid: o.sid, pubA: m.pub, rA: m.r, pubB: o.pub, rB: o.r };
  const t = await digits(m.said);
  await line!.send({ show: { n: m.n, to: device, pub: m.pub, r: m.r } });
  if (mine === m) m.number(t);
}
async function given(m: Mine, box: string): Promise<void> {
  try {
    const x = unb64(box), k = await shared(m.key, m.said!.pubB, 'decrypt', m.said!);
    const d = await asDevice(m.said!.sid, new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.subarray(0, 12) }, k, x.subarray(12))));
    if (d) m.got(d);
  } catch { console.warn('an answer for the Vault could not be read'); }
}

// ---------- the lending device ----------
export interface Asked { device: string; n: string; sids: string[]; until: number }
interface Theirs extends Asked { c: string; key?: CryptoKey; pub?: string; r?: string; vault?: string; sid?: string; said?: Said; seen?: () => void }
let theirs: Theirs | null = null, rest = { wrong: 0, until: 0 };
export const onAsked = new Set<() => void>();
const tell = () => onAsked.forEach((f) => f());
const REST = 'capetown.vault-rest';
const resting = () => { try { rest = JSON.parse(localStorage.getItem(REST) ?? '') ?? rest; } catch { /* none yet, or no storage */ } if (rest.until && Date.now() >= rest.until) rest = { wrong: 0, until: 0 }; return rest.until > 0; };
const keepRest = () => { try { localStorage.setItem(REST, JSON.stringify(rest)); } catch { /* it counts until the app is closed */ } };
/** What another device of mine asks for now. */
export function question(): Asked | null { if (theirs && Date.now() >= theirs.until) theirs = null; return theirs; }
const over = (n: string) => { if (theirs?.n !== n) return; theirs = null; tell(); };
export const refuse = (q: Asked) => { over(q.n); line?.send({ over: { n: q.n, no: true } }).catch(() => {}); };
/** The person wants to answer: from now on the other device shows the digits. False: it did not come to that. */
export async function offer(q: Asked, vault: string, sid: string): Promise<boolean> {
  const t = theirs;
  if (!t || t.n !== q.n || t.key || !t.sids.includes(sid) || !line) return false;
  const p = await pair();
  Object.assign(t, { key: p.key, pub: p.pub, r: rnd(32), vault, sid });
  const seen = new Promise<boolean>((ok) => { t.seen = () => ok(true); setTimeout(() => ok(false), 20_000); });
  await line.send({ offer: { n: t.n, to: t.device, vault, sid, pub: t.pub!, r: t.r! } });
  return (await seen) && theirs === t;
}
/** The digits that the person has typed. Wrong: the question is over. */
export async function typed(q: Asked, number: string): Promise<boolean> {
  const t = theirs;
  if (!t || t.n !== q.n || !t.said || resting()) return false;
  if (number.replace(/\D/g, '') === (await digits(t.said))) { rest = { wrong: 0, until: 0 }; keepRest(); return true; }
  rest.wrong++; if (rest.wrong >= WRONG_MAX) rest.until = Date.now() + REST_MS;
  keepRest(); refuse(q);
  return false;
}
/** After `typed` and the check on this device. */
export async function give(q: Asked, number: string, d: Device): Promise<void> {
  const t = theirs;
  if (!t || t.n !== q.n || !t.said || d.sid !== t.sid || number.replace(/\D/g, '') !== (await digits(t.said))) throw new Error('That took too long. Start again on the other device.');
  const iv = crypto.getRandomValues(new Uint8Array(12)), k = await shared(t.key!, t.said.pubA, 'encrypt', t.said);
  await line!.send({ give: { n: t.n, to: t.device, box: b64(concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, d.s)))) } });
  over(t.n);
}
async function shown(t: Theirs, s: NonNullable<LendWire['show']>): Promise<void> {
  if ((await fixed(t.n, t.device, s.pub, s.r)) !== t.c || t.said) { refuse(t); return; }
  t.said = { n: t.n, from: t.device, to: s.to, vault: t.vault!, sid: t.sid!, pubA: s.pub, rA: s.r, pubB: t.pub!, rB: t.r! };
  t.seen?.();
}

/** A message from another device of mine, as the encrypted chat names it. True: it was one of these, and is dealt with. `at`: when it was sent. */
export function hear(device: string, w: LendWire, at: number): boolean {
  if (!w.want && !w.offer && !w.show && !w.give && !w.over) return false;
  const self = line?.self(), known = line?.devices();
  if (!self || device === self || !known?.has(device)) return true;
  if (w.want) {
    const { n, sids, c } = w.want, until = at + LEND_MS + SKEW_MS, now = question();
    if (!is(n, N) || !is(c, R) || !Array.isArray(sids) || !sids.length || sids.length > 4 || !sids.every((x) => is(x, N)) || Date.now() >= until || resting()) return true;
    // One at a time. The same device may ask anew as long as nothing was answered.
    if (now && (now.device !== device || (now as Theirs).key)) return true;
    theirs = { device, n, sids: [...sids], c, until: Math.min(until, Date.now() + LEND_MS) };
    tell();
  } else if (w.offer) {
    const o = w.offer, m = mine;
    if (m && !m.said && o.n === m.n && o.to === self && is(o.pub, PUB) && is(o.r, R) && UUID.test(o.vault) && m.sids.includes(o.sid)) offered(m, device, o).catch(() => m.got(null));
    // Another device of mine is answering: this one need not ask any more.
    else if (theirs && !theirs.key && theirs.n === o.n && theirs.device === o.to) over(o.n);
  } else if (w.show) {
    const s = w.show, t = theirs;
    if (t?.key && t.n === s.n && t.device === device && s.to === self && is(s.pub, PUB) && is(s.r, R)) shown(t, s).catch(() => refuse(t));
  } else if (w.give) {
    const g = w.give, m = mine;
    if (m?.said && g.n === m.n && g.to === self && device === m.said.to && is(g.box, BOX)) void given(m, g.box);
  } else if (w.over) {
    // A refusal counts from the device that answers; the end of a question only from the one that asked.
    if (w.over.no === true && mine?.n === w.over.n && (!mine.said || mine.said.to === device)) mine.got(null);
    else if (theirs?.n === w.over.n && theirs.device === device) over(w.over.n);
  }
  return true;
}
