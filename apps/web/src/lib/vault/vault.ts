// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, enc, unb64, uuid } from '../bytes';
import { isLocked, onLock } from '../applock';
import {
  asDevice, byCode, byPassword, bySlow, cleanHead, cleanRec, BOX_MAX, ENTRIES_MAX, FILE_MAX, VAULT_MAX, follows, heldKey, holdKey, KINDS, makeHead, NAME_MAX, newDevice, newEdit, openDevice, openFull, readA, readB, readCode, readDraft, readRec, sealDraft, sealRec, slow, TEXT_MAX, wrapDevice,
  type Closed, type Device, type Full, type Head, type Kind, type Open, type Rec, type Slow,
} from './crypto';
import { dbName } from '../accounts';
import { askFace, dropFace, FaceCancelled, makeFace, saidNoKey } from './face';
import { arrived, bare, changed, cleanLabel, own, readInbox, readState, setLabel, turn, writeInbox, writeState, type Face, type Group, type Inbox, type State } from './store';
import { strength, WEAK } from './words';

/**
 * The open Vault. Opening takes two things: the device secret, which comes from the fingerprint or face check here or
 * from another device of mine (lend.ts), and the master password. While it is open this file holds the key of the list;
 * the key of the secrets is held for a minute, and then the check alone gives it back. A device with no such check
 * holds it until the Vault locks. The vault key itself is not kept: only sealed by what the check gives out. Limits of
 * time are compared at every use: a timer sleeps when the lid is closed.
 */
export const SECRETS_MS = 60_000, IDLE = [1, 5, 15] as const, KEEP_DAYS = 30;
const PAST = 20, WAS = 5, DAY = 86_400_000;
export interface Item extends Open { id: string }
export interface Entry extends Item, Closed {}
/** Needs the fingerprint or face check, or the whole opening, first. */
export class Shut extends Error { constructor() { super('The Vault is locked.'); } }
/** This browser or device gives no key with its check. */
/** `why`: 'refused' = the passkey was made and its first use ended in an error or was cancelled; 'none-made' = the keeper of the passkey said when it was made that it gives no key; 'none-used' = it answered, and no key came. */
export type NoWhy = 'refused' | 'none-made' | 'none-used' | 'none-refused';
export class NoCheck extends Error { constructor(readonly why?: NoWhy) { super('This device has no fingerprint or face check that can protect a Vault.'); } }

interface Session { vault: string; k: string; a: CryptoKey; b: CryptoKey | null; until: number; idle: number; used: number; list: Map<string, Open>
  /** The vault key, sealed by what the check gives out for `salt`. None: this device has no check, or it is not set up. */
  again?: { head: Head; salt: string; box: string };
  /** Opened with the recovery code on a device with no check: to look and to copy, not to change. */
  readOnly?: boolean }
let ses: Session | null = null;
/** The device secret, between the check (or the other device's answer) and the master password. */
interface Both { d: Device; check?: Check }
interface Hand extends Both { until: number }
interface Check { cred: string; salt: string; prf: Uint8Array<ArrayBuffer> }
let held: Hand | null = null;
const HAND_MS = 120_000;
const hand = (): Hand | null => { if (held && Date.now() > held.until) letGo(); return held; };
function letGo() { held?.check?.prf.fill(0); held?.d.s.fill(0); held = null; }
/** Only for a Vault of the first kind, right after opening: what is needed to move it. Two minutes, or while the new code is written down. */
let fresh: { raw: Uint8Array<ArrayBuffer>; slow: Slow; until: number } | null = null;
/** The Vault as it will be when the person has shown that the new code is written down. Until then nothing has changed. */
interface Next { from: string; head: Head; full: Full; d: Device; c: Check; face: Face }
let next: Next | null = null;
const CODE_MS = 15 * 60_000;
const listeners = new Set<() => void>();
export const onVault = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const emit = () => listeners.forEach((f) => f());

const forget = () => { fresh?.raw.fill(0); fresh?.slow.key.fill(0); fresh = null; next?.full.raw.fill(0); next?.d.s.fill(0); next?.c.prf.fill(0); next = null; };
/**
 * Counts how often the Vault was locked. Locking fills what is kept here with zeros, also in the middle of the slow steps
 * below. So each of them works with copies of its own, and none writes anything or opens the Vault after a lock.
 */
let locks = 0;
interface Work { by: Both | null; /** Throws if the Vault was locked since this work began. */ still: () => void; /** This device has no check that gives a key: the device secret may be kept here without one. */ plain?: boolean }
/** Set by the window: whether this device's check gives a key is found out there. */
let plainHere = false;
export const allowPlain = (v: boolean) => { plainHere = v; };
const copied = (b: Both): Both => ({ d: { sid: b.d.sid, s: b.d.s.slice() }, check: b.check && { ...b.check, prf: b.check.prf.slice() } });
const wipe = (b: Both | null) => { b?.d.s.fill(0); b?.check?.prf.fill(0); };
/** `f` gets the first half of opening, if it is done: a copy, wiped at the end. */
async function work<T>(f: (w: Work) => Promise<T>): Promise<T> {
  const n = locks, h = hand(), by = h && copied(h);
  try { return await f({ by, plain: plainHere, still: () => { if (locks !== n) throw new Shut(); } }); } finally { wipe(by); }
}

/**
 * An entry that was being changed when the Vault locked by itself. It stays in memory only, sealed with the key that the
 * lock lets go, so it is as closed as the rest; the next opening gives it back once. Closing the window drops it.
 */
let typing: (() => Draft | null) | null = null, parked: { vault: string; k: string; box: Promise<string | null> } | null = null, drops = 0;
/** Set by the window while an entry is open to be changed: what is typed and not saved, if anything. */
export const whileTyping = (f: (() => Draft | null) | null) => { typing = f; };
export const dropDraft = () => { drops++; typing = null; parked = null; };
function park() {
  const d = ses && !ses.readOnly ? typing?.() : null; typing = null;
  if (ses && d) parked = { vault: ses.vault, k: ses.k, box: sealDraft(ses.vault, ses.k, ses.a, d).catch(() => null) };
}
export async function takeDraft(): Promise<Draft | null> {
  const p = parked, o = ses, n = drops; if (!p || !isOpen() || !o) return null;
  parked = null;
  const box = p.vault === o.vault && p.k === o.k ? await p.box : null;
  const d = box ? await readDraft(o.vault, o.k, o.a, box).catch(() => null) : null;
  // Locked again meanwhile: it waits for the next opening.
  if (n !== drops) return null;
  if (d && ses !== o) { parked ??= p; return null; }
  return d as Draft | null;
}
export function lock() { park(); locks++; forget(); letGo(); if (ses) { ses.list.clear(); ses = null; emit(); } }
/** Something was pressed or typed in the Vault. */
export const touch = () => { if (isOpen()) ses!.used = Date.now(); };
export function isOpen(): boolean {
  if (fresh && Date.now() > fresh.until) forget();
  hand();
  if (!ses) return false;
  const now = Date.now();
  if (now - ses.used > (next ? CODE_MS : ses.idle * 60_000) || now < ses.used - 5000 || isLocked()) { lock(); return false; }
  if (ses.b && now > ses.until) ses.b = null;
  return true;
}
/** Whether secrets can be read now, with no question. */
export const secretsOpen = () => isOpen() && !!ses!.b;
/** The next secret asks again (the page went out of sight). Only where there is a face check to ask for. */
export const closeSecrets = () => { if (ses?.again) ses.b = null; };
function need(): Session & { b: CryptoKey } { if (!isOpen() || !ses!.b) throw new Shut(); return ses as Session & { b: CryptoKey }; }
if (typeof window !== 'undefined') {
  setInterval(isOpen, 5000);
  onLock(() => { if (isLocked()) lock(); });
}

// ---------- what an entry may hold ----------
const text = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const time = (x: unknown) => (Number.isSafeInteger(x) && (x as number) > 0 ? x as number : undefined);
function clean(a: Open, b: Closed): { a: Open; b: Closed } {
  const o: Open = { kind: KINDS.includes(a?.kind) ? a.kind : 'note', name: text(a?.name, NAME_MAX), user: text(a?.user, NAME_MAX), site: text(a?.site, 1000) };
  if (a?.public) o.public = text(a.public, TEXT_MAX);
  if (o.kind === 'file' && Number.isSafeInteger(a?.size) && a.size! >= 0) o.size = a.size;
  if (a?.print) o.print = text(a.print, 200);
  if (time(a?.gone)) o.gone = a.gone;
  if (a?.empty === true) o.empty = true;
  if (Array.isArray(a?.past)) o.past = a.past.filter((x) => typeof x === 'string' && x.length === 16).slice(0, PAST);
  // A file's text counts in bytes, which are never fewer than its characters.
  const most = o.kind === 'file' ? FILE_MAX : TEXT_MAX;
  const c: Closed = { secret: text(b?.secret, most), note: text(b?.note, TEXT_MAX) };
  if (b?.pass) c.pass = text(b.pass, 1000);
  if (Array.isArray(b?.was)) c.was = b.was.filter((w) => typeof w?.s === 'string' && time(w.at)).slice(0, o.kind === 'file' ? 1 : WAS).map((w) => ({ s: w.s.slice(0, most), at: w.at }));
  return { a: o, b: c };
}
const same = (x: { a: Open; b: Closed }, y: { a: Open; b: Closed }) => {
  const f = ({ a, b }: { a: Open; b: Closed }) => JSON.stringify([a.kind, a.name, a.user, a.site, a.public ?? '', a.print ?? '', !!a.gone, !!a.empty, b.secret, b.note, b.pass ?? '']);
  return f(x) === f(y);
};

// ---------- putting changes together ----------
interface Parts { id: string; v: number; e: string; a: Open; b: Closed }
/** What is written with: the keys of the vault in `s`. */
interface Pen { a: CryptoKey; b: CryptoKey }
const put = async (s: State, pen: Pen, x: Parts) => { const c = clean(x.a, x.b); s.recs[x.id] = await sealRec(s.head.id, { k: s.head.k, now: pen, all: new Map() }, x.id, x.v, x.e, c.a, c.b); };
const owe = (s: State, id: string) => { s.owed = [...new Set([...(s.owed ?? []), id])]; };
async function copyId(edit: string): Promise<string> {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`vault copy ${edit}`)))].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
/**
 * One entry from another device or a file. A change made on top of the one here replaces it; one that the entry here
 * was already made on top of is old news (also when somebody sends it again on purpose). Two changes that knew
 * nothing of each other are both kept, the older as a second entry: a password is never chosen away silently.
 * Every device comes to the same result, because the second entry's id is made from the change it holds.
 */
async function take(s: State, pen: Pen, x: Parts, revive = false): Promise<void> {
  const m = s.recs[x.id];
  if (m?.e === x.e && !revive) return;
  if (!m) { if (Object.keys(s.recs).length < ENTRIES_MAX * 2) await put(s, pen, x); return; }
  const y: Parts = { id: m.id, v: m.v, e: m.e, a: await readA(s.head.id, pen.a, m), b: await readB(s.head.id, pen.b, m) };
  const newer = async (w: Parts, l: Parts) => { await put(s, pen, { ...w, v: Math.max(w.v, l.v) + 1, e: newEdit(), a: { ...w.a, past: [...new Set([w.e, l.e, ...(w.a.past ?? []), ...(l.a.past ?? [])])].slice(0, PAST) } }); owe(s, x.id); };
  // A backup file was opened on purpose: what it holds and was deleted since comes back.
  if (revive && y.a.gone && !x.a.gone) return newer(x, y);
  if (m.e === x.e) return;
  if (x.a.past?.includes(m.e)) return put(s, pen, x);
  if (y.a.past?.includes(x.e) || (x.v < m.v && (y.a.past?.length ?? 0) >= PAST)) return;
  if (same(x, y)) { if (x.v > y.v || (x.v === y.v && x.e > y.e)) await put(s, pen, x); return; }
  // Deleted on one, changed on the other: the change wins.
  if (!!x.a.gone !== !!y.a.gone) { const [w, l] = x.a.gone ? [y, x] : [x, y]; if (w.v > l.v) { if (w === x) await put(s, pen, x); } else await newer(w, l); return; }
  const [w, l] = x.v > y.v || (x.v === y.v && x.e > y.e) ? [x, y] : [y, x];
  if (w === x) await put(s, pen, x);
  if (l.a.gone) return;
  const id = await copyId(l.e);
  if (s.recs[id]) return;
  await put(s, pen, { id, v: l.v, e: newEdit(), a: { ...l.a, name: `${l.a.name.slice(0, NAME_MAX - 13)} (other copy)`, past: [] }, b: l.b });
  owe(s, id);
}
const parts = async (vault: string, full: Full, r: Rec): Promise<Parts | null> => { const x = await readRec(vault, full.keys, r); return x && { id: r.id, v: r.v, e: r.e, ...clean(x.a, x.b) }; };

/** Takes what waits in the inbox and belongs to this vault. Other vaults stay there until their password is typed (join). */
async function absorb(s: State, full: Full, box: Inbox): Promise<void> {
  const mine = own.devices();
  for (const [device, groups] of Object.entries(box)) {
    // A device that is no longer mine has no say any more.
    if (mine && !mine.has(device)) { delete box[device]; continue; }
    for (const [k, g] of Object.entries(groups)) {
      if (g.head.id !== s.head.id || !full.keys.all.has(k)) continue;
      // Written under an earlier key: taken for a month after the change of the password, not for ever.
      if (k === s.head.k || Date.now() < s.head.at + KEEP_DAYS * DAY) {
        for (const r of Object.values(g.recs)) if (r.k === k && s.recs[r.id]?.e !== r.e) { const x = await parts(s.head.id, full, r); if (x) await take(s, full.keys.now, x); }
      }
      delete groups[k];
    }
    if (!Object.keys(groups).length) delete box[device];
  }
}
/** All entries under the present key of `head`, after its key has changed. */
async function reseal(s: State, head: Head, full: Full): Promise<State> {
  const next: State = { ...s, head, recs: {} };
  if (s.face?.sid !== head.sid) { next.cred = s.face?.cred ?? s.cred; delete next.face; }
  if (s.head.v === 1 && head.v === 2) { next.moved = []; next.owedHead = true; }
  for (const r of Object.values(s.recs)) { const x = await parts(s.head.id, full, r); if (!x) throw new Error('An entry could not be read, so nothing was changed. Save a backup and try again.'); await put(next, full.keys.now, x); }
  return next;
}
/** Deleted entries are emptied after 30 days; only the mark stays. */
async function sweep(s: State, pen: Pen, list: Map<string, Open>): Promise<void> {
  for (const [id, a] of list) if (a.gone && !a.empty && Date.now() - a.gone > KEEP_DAYS * DAY) {
    const m = s.recs[id], o: Open = { kind: 'note', name: '', user: '', site: '', gone: a.gone, empty: true, past: [m.e, ...(a.past ?? [])].slice(0, PAST) };
    await put(s, pen, { id, v: m.v + 1, e: newEdit(), a: o, b: { secret: '', note: '' } });
    list.set(id, o); owe(s, id);
  }
}
async function readList(s: State, a: CryptoKey): Promise<Map<string, Open>> {
  const list = new Map<string, Open>();
  await Promise.all(Object.values(s.recs).map(async (r) => { try { list.set(r.id, clean(await readA(s.head.id, a, r), { secret: '', note: '' }).a); } catch { console.warn('an entry of the vault cannot be read'); } }));
  return list;
}
/** The end of every way of opening: takes what has come, writes, and keeps the two keys. The device secret is let go here. */
async function enter(s: State, full: Full, box: Inbox, w: Work, slow?: Slow, readOnly?: boolean): Promise<void> {
  await absorb(s, full, box);
  // Of a device that has not moved yet: what opens its copy with the password alone does not lie here.
  for (const g of Object.values(box)) for (const x of Object.values(g)) if (x.head.id === s.head.id) x.head = bare(s.head, x.head);
  const { a, b } = full.keys.now, list = await readList(s, a), h = w.by?.d.sid === s.head.sid ? w.by : null;
  if (!readOnly) await sweep(s, full.keys.now, list);
  // Lent by another device to one with a check of its own: kept behind that from now on.
  if (h?.check && s.face?.salt !== h.check.salt) { s.face = await wrapped(s.head.id, h.d, h.check); delete s.cred; }
  const again = h?.check ? { head: s.head, salt: h.check.salt, box: await holdKey(s.head, full.raw, h.check.prf, salted(h.check.salt)) } : undefined;
  // From now on the check alone opens it on this device (openByFace); a wrapping of an earlier key is of no use.
  if (s.face) { if (again && s.face.salt === again.salt) s.face.open = again.box; else if (s.face.open && !readOnly && !(await sameHead(s))) delete s.face.open; }
  // A device whose check gives no key keeps the device secret itself, so that the master password alone opens the Vault there.
  if (h && !h.check && w.plain && !s.face && !readOnly) s.own = { sid: h.d.sid, s: b64(h.d.s) };
  if (s.own && (s.own.sid !== s.head.sid || s.face)) delete s.own;
  // Two steps, and a lock between them changes nothing: the state is whole after the first.
  w.still(); await writeState(s); await writeInbox(box);
  try { w.still(); } catch { full.raw.fill(0); slow?.key.fill(0); return; }
  forget(); letGo();
  if (slow && s.head.v === 1) fresh = { raw: full.raw, slow, until: Date.now() + HAND_MS }; else { full.raw.fill(0); slow?.key.fill(0); }
  ses = { vault: s.head.id, k: s.head.k, a, b, until: again ? Date.now() + SECRETS_MS : Infinity, idle: s.idle ?? 5, used: Date.now(), list, again, readOnly };
  emit();
  if (s.owedAll || s.owedHead || s.owed?.length) changed.forEach((f) => f());
}
const salted = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

// ---------- the ways in ----------
export interface Look {
  here: boolean;
  /** This device has none, but another device of mine sent its Vault. */
  coming: boolean;
  /** It opens with the master password and the check together. False: one of the first kind, or none. */
  both: boolean;
  /** The device secrets that would open it, to ask another device for. */
  sids: string[];
  /** This device has the secret behind its own check. */
  face: boolean;
  backupAt?: number; idle: number;
  /** The password was changed on another device, or the Vault moved there to the present kind. */
  newer: boolean;
  /** The check alone opens it on this device. */
  quick: boolean;
  /** This device keeps the device secret itself: the master password alone opens it here. */
  own: boolean;
  /** What the person calls it. Of one that has only come from another device: what that device calls it. */
  name?: string;
  /** Moved from the first kind: the devices that have said that they moved too. */
  moved?: string[];
  readOnly: boolean;
}
const groupsOf = (box: Inbox): Group[] => { const mine = own.devices(); return Object.entries(box).filter(([d]) => !mine || mine.has(d)).flatMap(([, g]) => Object.values(g)); };
/** The last state of the vault `from` that has come from another device, or `from` itself. A head is believed only once its password has opened it. */
const latest = (from: Head, box: Inbox): Head => groupsOf(box).map((g) => g.head).filter((h) => h.id === from.id && h.v >= from.v && h.chain.includes(from.k)).sort((x, y) => y.chain.length - x.chain.length)[0] ?? from;
/** What has come to a device with no Vault, the newest first. */
const came = (box: Inbox): Head[] => [...new Map(groupsOf(box).filter((g, _, l) => !l.some((x) => x.head.id === g.head.id && x.head.v > g.head.v)).sort((x, y) => y.head.v - x.head.v || y.head.chain.length - x.head.chain.length || y.at - x.at).map((g) => [g.head.k, g.head])).values()].slice(0, 4);
export const look = (): Promise<Look> => turn(async () => {
  const s = await readState(), box = await readInbox(), heads = s ? [latest(s.head, box)] : came(box), name = s ? s.label?.n : groupsOf(box).filter((g) => g.head.k === heads[0]?.k && g.label).sort((x, y) => y.label!.at - x.label!.at)[0]?.label?.n, sids = [...new Set(heads.flatMap((h) => h.sid ?? []))];
  return { here: !!s, name, quick: !!s?.face?.open && sids.includes(s.face.sid) && heads[0]?.k === s.head.k, own: !!s?.own && !s.face && sids.includes(s.own.sid), coming: !s && heads.length > 0, both: heads[0]?.v === 2, sids, face: !!s?.face && sids.includes(s.face.sid), backupAt: s?.backupAt, idle: s?.idle ?? 5, newer: !!s && heads[0].k !== s.head.k, moved: s?.moved, readOnly: !!ses?.readOnly };
});
export interface Other { k: string; at: number; count: number; /** The device secret it needs, if it is of the present kind. */ sid?: string }
/** Vaults of my other devices that are not this one: made there before the devices knew of each other. */
export const others = (): Promise<Other[]> => turn(async () => {
  const s = await readState(), out = new Map<string, Other>();
  if (s) for (const g of groupsOf(await readInbox())) if (g.head.k !== s.head.k && !s.head.chain.includes(g.head.k) && !(g.head.id === s.head.id && g.head.chain.includes(s.head.k))) out.set(g.head.k, { k: g.head.k, sid: g.head.sid, at: g.head.at, count: Object.keys(g.recs).length });
  return [...out.values()];
});

// ---------- the device secret ----------
/**
 * The check, to wrap a new secret with: by the Vault's passkey if this device has one, or by a new one. Making one proves
 * nothing yet (some browsers make a passkey and then give no key), so a new one is used at once.
 */
/**
 * A passkey that was made on this device and has not given a key yet, kept over a reload so that every new try does not
 * make one more. `none`: its keeper said at once that it gives no key. FACE_ASK names the way makeFace asks: when that
 * way changes, raise it, and a new passkey is tried.
 */
const FACE_ASK = 1, BEGUN = () => `${dbName()}.vault-face-begun`;
export function begunHere(): { cred?: string; none?: boolean } | null {
  try { const x = JSON.parse(localStorage.getItem(BEGUN()) ?? 'null'); return x && x.v === FACE_ASK && (x.none === true || typeof x.cred === 'string') ? x : null; } catch { return null; }
}
export function setBegun(x: { cred?: string; none?: boolean } | null): void { try { if (x) localStorage.setItem(BEGUN(), JSON.stringify({ ...x, v: FACE_ASK })); else localStorage.removeItem(BEGUN()); } catch { /* private mode */ } }
async function newCheck(account: string, called?: string): Promise<Check> {
  const st = await turn(readState), had = st?.face?.cred ?? st?.cred, label = called ?? st?.label?.n, raw = crypto.getRandomValues(new Uint8Array(32)), salt = b64(raw);
  if (had && had !== unsure) {
    try { const prf = await askFace(had, raw); if (prf) return { cred: had, salt, prf }; }
    // Not confirmed, or the person has deleted that passkey: which of the two a page is not told. The next try makes a new one.
    catch (e) { if (e instanceof FaceCancelled) unsure = had; throw e; }
  }
  // A passkey made a moment ago, with which it did not come to an end, is used again: every new try would leave one more in the person's list.
  const who = dbName(), was = begunHere();
  // Its keeper said that it gives no key: asking the same way again would only leave one more passkey in the person's list.
  if (was?.none) throw new NoCheck('none-made');
  const cred = begun.get(who) ?? was?.cred ?? await makeFace(account, 'GateCape Vault', label);
  begun.set(who, cred); setBegun(saidNoKey(cred) ? { none: true } : { cred });
  // The passkey was made, and its first use is refused: by an error of the system (seen with Windows Hello) or by the
  // person, a page is not told which. Either way this device goes on as one with no check, at once and with no more
  // questions; the person can turn the check on again, and this passkey is used then.
  const prf = await askFace(cred, raw).catch((e) => { if (e instanceof FaceCancelled) { const none = saidNoKey(cred); if (none) dropFace(cred); throw new NoCheck(none ? 'none-refused' : 'refused'); } throw e; });
  begun.delete(who);
  if (prf) setBegun(null);
  if (!prf) { const why: NoWhy = saidNoKey(cred) ? 'none-made' : 'none-used'; dropFace(cred); throw new NoCheck(why); }
  return { cred, salt, prf };
}
let unsure = '';
/** By account: one started for one account is never used for the Vault of another that is opened in the same page. */
const begun = new Map<string, string>();
async function wrapped(vault: string, d: Device, c: Check): Promise<Face> {
  const box = await wrapDevice(vault, d, c.prf, salted(c.salt));
  await openDevice(vault, d.sid, box, c.prf, salted(c.salt));
  return { cred: c.cred, salt: c.salt, box, sid: d.sid, at: Date.now() };
}
// Copied first: `d` may be the one that is let go.
const keep = (d: Device, check?: Check) => { const h: Hand = { ...copied({ d, check }), until: Date.now() + HAND_MS }; letGo(); held = h; };
/** Before a new head is written: the password opens it, with the device secret as it will be read from its wrapping. Otherwise nothing is written. */
async function proven(s: State, k: Slow, by: Both | null): Promise<void> {
  const f = s.face, d = s.head.v === 1 ? null : by?.check && f?.salt === by.check.salt ? await openDevice(s.head.id, f.sid, f.box, by.check.prf, salted(f.salt)) : by && await asDevice(by.d.sid, by.d.s), full = await bySlow(s.head, k, d);
  if (!full) throw new Error('The new lock could not be tested, so nothing was changed. Try again.');
  full.raw.fill(0);
}
/** The first half of opening: the check on this device. False: it can't be used, so another device has to confirm. */
export async function checkHere(): Promise<boolean> {
  const at = await turn(readState), f = at?.face;
  if (!at || !f) return false;
  return work(async (w) => {
    const prf = await askFace(f.cred, salted(f.salt));
    // It gave something else than before: the wrapping stays, it may be the only one there is, and the next time may be right.
    const d = prf && await openDevice(at.head.id, f.sid, f.box, prf, salted(f.salt)).catch(() => null);
    if (!d) return false;
    w.still();
    keep(d, { cred: f.cred, salt: f.salt, prf }); d.s.fill(0); prf.fill(0);
    return true;
  });
}
/** The first half of opening, done on another device of mine. */
export const checkedThere = (d: Device) => keep(d);
/** After that, on a device with a check of its own: the secret is kept behind it as soon as the Vault is open. */
export async function keepHere(account: string): Promise<void> {
  if (!hand()) throw new Shut();
  const c = await newCheck(account), h = hand();
  if (!h) throw new Shut();
  keep(h.d, c);
}
/** Whether the first half is done for one of these secrets. */
export const checked = (sids: string[]) => { const h = hand(); return !!h && sids.includes(h.d.sid); };
/** The vault and the device secret that this device could lend, for one of `sids`. Asks the person nothing. */
export const canLend = (sids: string[]): Promise<{ vault: string; sid: string; called?: string } | null> => turn(async () => { const s = await readState(), f = s?.face; return s && f && f.sid === s.head.sid && sids.includes(f.sid) ? { vault: s.head.id, sid: f.sid, called: s.label?.n } : s?.own && isOpen() && s.own.sid === s.head.sid && sids.includes(s.own.sid) ? { vault: s.head.id, sid: s.own.sid, called: s.label?.n } : null; });
/** For another device of mine: the secret of this one, after the check here. Null: it can't be had. */
export async function secretFor(sid: string): Promise<Device | null> {
  const s = await turn(readState), f = s?.face;
  // A device that keeps the secret itself lends it only while the Vault is open there: the master password was typed then.
  if (s?.own && !f) return s.own.sid === sid && isOpen() ? asDevice(s.own.sid, unb64(s.own.s)) : null;
  if (!s || !f || f.sid !== sid) return null;
  const prf = await askFace(f.cred, salted(f.salt));
  return prf && openDevice(s.head.id, f.sid, f.box, prf, salted(f.salt));
}

/** A new Vault. Only where there is a check: the master password alone would have to open it otherwise. */
export async function create(password: string, account: string, name = '', plain = false): Promise<string> {
  const label = cleanLabel({ n: name, at: Date.now() });
  const none = async () => { if (await readState()) throw new Error('There is a Vault on this device already.'); };
  await turn(none);
  return work(async (w) => {
    // `plain`, on a device whose check gives no key: the device secret is kept by the device itself, and the master password alone opens the Vault there.
    const c = plain ? undefined : await newCheck(account, label?.n), by: Both = { d: await newDevice(), check: c }, k = await slow(password);
    try {
      const { head, full, code } = await makeHead(k, by.d), state: State = { head, recs: {}, owedAll: true, ...(c ? { face: await wrapped(head.id, by.d, c) } : {}), ...(label ? { label } : {}) };
      await proven(state, k, by);
      return await turn(async () => {
        await none();
        await enter(state, full, await readInbox(), { ...w, by, plain });
        void navigator.storage?.persist?.().catch(() => {});
        return code;
      });
    } finally { wipe(by); k.key.fill(0); }
  });
}
/**
 * Right after opening a Vault of the first kind: what it will be, with a new key, needing both. Gives the new recovery
 * code. Nothing is written before `moveNow`, so whoever stops here still has the Vault as it was. NoCheck: this device
 * can't, and everything stays.
 */
export async function moveFirst(account: string): Promise<string> {
  const ready = () => { if (!isOpen() || !fresh) throw new Shut(); return fresh; };
  ready();
  return work(async (w) => {
    const by: Both = { d: await newDevice(), check: await newCheck(account) };
    try {
      return await turn(async () => {
        // The questions to the person may have taken too long.
        const f = ready(), s = await readState();
        if (!s || s.head.k !== ses!.k || s.head.v !== 1) throw new Shut();
        const k: Slow = { key: f.slow.key.slice(), kdf: f.slow.kdf }, raw = f.raw.slice();
        try {
          const made = await makeHead(k, by.d, { head: s.head, full: await openFull(s.head, raw) }), face = await wrapped(s.head.id, by.d, by.check!);
          await proven({ head: made.head, recs: {}, face }, k, by);
          w.still(); if (fresh !== f) throw new Shut();
          const mine = copied(by);
          next = { from: s.head.k, head: made.head, full: made.full, d: mine.d, c: mine.check!, face };
          f.until = Date.now() + CODE_MS; touch();
          return made.code;
        } finally { k.key.fill(0); raw.fill(0); }
      });
    } finally { wipe(by); }
  });
}
/** The code is written down: now the Vault is the new one, in one step. */
export const moveNow = (): Promise<void> => work((w) => turn(async () => {
  const s = await readState(), box = await readInbox(), n = next, f = fresh;
  if (!isOpen() || !n || !f || !s || s.head.k !== n.from) throw new Shut();
  const by = copied({ d: n.d, check: n.c }), raw = f.raw.slice(), full: Full = { raw: n.full.raw.slice(), keys: n.full.keys };
  try {
    await absorb(s, await openFull(s.head, raw), box);
    const state: State = { ...(await reseal(s, n.head, full)), owedAll: true, face: n.face };
    delete state.cred;
    // An earlier backup still opens with the password alone: it does not count.
    delete state.backupAt;
    await enter(state, full, box, { ...w, by });
  } finally { wipe(by); raw.fill(0); }
}));
/** The other devices were named, and the person knows. */
export const movedSeen = (): Promise<void> => turn(async () => { const s = await readState(); if (s) { delete s.moved; await writeState(s); } emit(); });
/** The check again, for the secrets of an open Vault. False: it can't be used, the Vault has to be opened anew. */
export async function secretsAgain(): Promise<boolean> {
  const o = ses, g = o?.again;
  if (!isOpen() || !o || !g) return false;
  const f = await turn(async () => (await readState())?.face);
  if (!f || f.salt !== g.salt) return false;
  const prf = await askFace(f.cred, salted(f.salt));
  if (!prf || !isOpen() || ses !== o) return false;
  const full = await heldKey(g.head, g.box, prf, salted(g.salt)).catch(() => null);
  if (!full) return false;
  full.raw.fill(0);
  o.b = full.keys.now.b; o.until = Date.now() + SECRETS_MS;
  touch(); emit(); void takeNew();
  return true;
}

// ---------- one step ----------
/** Whether the head on the disk is the one that the kept wrapping of the key was made for. A wrapping can't say so itself, so it is only dropped when the head is known to be another. */
const sameHead = async (s: State): Promise<boolean> => { const was = await readState(); return !!was && was.head.k === s.head.k; };
/** What the check on this device gives: the device secret and the Vault's key. Null: the master password is needed this time. */
async function byFace(w: Work): Promise<{ by: Both; full: Full; open: string } | null> {
  const at = await turn(async () => { const s = await readState(); return s && { s, last: latest(s.head, await readInbox()) }; }), s = at?.s, f = s?.face;
  if (!s || !f?.open || f.sid !== s.head.sid || at!.last.k !== s.head.k) return null;
  const prf = await askFace(f.cred, salted(f.salt));
  if (!prf) return null;
  const d = await openDevice(s.head.id, f.sid, f.box, prf, salted(f.salt)).catch(() => null), full = d && await heldKey(s.head, f.open, prf, salted(f.salt)).catch(() => null);
  if (!d || !full) { prf.fill(0); d?.s.fill(0); return null; }
  w.still();
  return { by: { d, check: { cred: f.cred, salt: f.salt, prf } }, full, open: f.open };
}
/** The state as it is now, if nothing came between the check and this moment. */
async function stillThat(open: string): Promise<{ s: State; box: Inbox } | null> {
  const s = await readState(), box = await readInbox();
  return s && s.face?.open === open && latest(s.head, box).k === s.head.k ? { s, box } : null;
}
/**
 * The check of this device alone opens the Vault, where it was opened with the master password once before (the person's
 * choice of 2026-12-27: one step everywhere). 'password': the master password is needed this time, because the Vault was
 * changed on another device or this device has not opened it yet.
 */
export async function openByFace(): Promise<'open' | 'password'> {
  return work(async (w) => {
    const x = await byFace(w);
    if (!x) return 'password';
    try { return await turn(async () => { const now = await stillThat(x.open); if (!now) { x.full.raw.fill(0); return 'password' as const; } await enter(now.s, x.full, now.box, { ...w, by: x.by }); return 'open' as const; }); } finally { wipe(x.by); }
  });
}
/** A forgotten master password: a device that opens the Vault with its check sets a new one. A new key and a new recovery code come with it. Null: the present password is needed. */
export async function changeByFace(next: string): Promise<string | null> {
  return work(async (w) => {
    const x = await byFace(w);
    if (!x) return null;
    try { return await turn(async () => { const now = await stillThat(x.open); if (!now) { x.full.raw.fill(0); return null; } return renew(now.s, x.full, now.box, w, next, x.by); }); } finally { wipe(x.by); }
  });
}
/** On a device that keeps the device secret itself: the first half of opening is done by that. False: this device has none. */
export async function ownHere(): Promise<boolean> {
  const s = await turn(readState);
  if (!s?.own || s.face || s.own.sid !== s.head.sid) return false;
  const d = await asDevice(s.own.sid, unb64(s.own.s));
  if (!d) return false;
  keep(d); d.s.fill(0);
  return true;
}

// ---------- the master password ----------
/** 'old': that was the password before it was changed on another device. 'check': the first half has to be done (again). */
export type Opened = 'open' | 'wrong' | 'old' | 'check';
interface Way { full: Full; slow?: Slow }
async function unlockBy(open: (h: Head) => Promise<Way | null>, then: (s: State, w: Way, box: Inbox) => Promise<void>): Promise<Opened> {
  const s = await readState(), box = await readInbox();
  if (!s) {
    for (const h of came(box)) { const w = await open(h); if (w) { const label = groupsOf(box).filter((g) => g.head.k === h.k && g.label).sort((x, y) => y.label!.at - x.label!.at)[0]?.label; await then({ head: h, recs: {}, ...(label ? { label } : {}) }, w, box); return 'open'; } }
    return 'wrong';
  }
  const last = latest(s.head, box);
  if (last.k !== s.head.k) {
    const w = await open(last);
    if (w && (await follows(last, w.full, s.head))) { await then(await reseal(s, last, w.full), w, box); return 'open'; }
    // It opens, but it does not carry the key that this device has: somebody put it there.
    if (w) { for (const g of Object.values(box)) delete g[last.k]; await writeInbox(box); return 'wrong'; }
    return (await open(s.head)) ? 'old' : 'wrong';
  }
  const w = await open(s.head);
  if (!w) return 'wrong';
  await then(s, w, box);
  return 'open';
}
const passwordWay = (password: string, by: Both | null) => async (h: Head): Promise<Way | null> => byPassword(h, password, by?.d);
/** The second half of opening, or the whole of it for a Vault of the first kind. A wrong password leaves the first half done. */
export async function openByPassword(password: string): Promise<Opened> {
  const l = await look();
  if (l.both && !checked(l.sids)) return 'check';
  return work((o) => turn(() => unlockBy(passwordWay(password, o.by), (s, w, box) => enter(s, w.full, box, o, w.slow))));
}
/** The change of the password on the other device was not mine: this device keeps what it has. */
export const refuseNewer = (): Promise<void> => turn(async () => {
  const s = await readState(), box = await readInbox();
  if (s) for (const g of Object.values(box)) for (const k of Object.keys(g)) if (g[k].head.id === s.head.id && g[k].head.chain.includes(s.head.k)) delete g[k];
  await writeInbox(box);
  emit();
});
/** A new key and a new recovery code. `by`: what it needs besides the password from now on. If its secret is `anew`, that goes behind this device's check. */
async function renew(s: State, full: Full, box: Inbox, w: Work, password: string, by: Both | null, anew = false): Promise<string> {
  await absorb(s, full, box);
  const k = await slow(password);
  try {
    const next = await makeHead(k, by?.d ?? null, { head: s.head, full }), state: State = { ...(await reseal(s, next.head, next.full)), owedAll: true };
    if (anew) { state.face = await wrapped(state.head.id, by!.d, by!.check!); delete state.cred; }
    await proven(state, k, by);
    await enter(state, next.full, box, { ...w, by });
    return next.code;
  } finally { k.key.fill(0); full.raw.fill(0); }
}
const codeWay = (code: string) => async (h: Head): Promise<Way | null> => { const full = await byCode(h, code); return full && { full }; };
/** Whether the recovery code is right. */
export const codeFits = (code: string): Promise<boolean> => turn(async () => !!readCode(code) && (await unlockBy(codeWay(code), async (_, w) => { w.full.raw.fill(0); })) === 'open');
/** With the recovery code: a new master password at once, a new device secret and a new code. Null: the code is wrong. */
export async function openByCode(code: string, password: string, account: string): Promise<string | null> {
  return work(async (o) => {
    if (!(await codeFits(code))) return null;
    o.still();
    const by: Both = { d: await newDevice(), check: await newCheck(account) };
    try { return await turn(async () => { let made = ''; return (await unlockBy(codeWay(code), async (s, w, box) => { made = await renew(s, w.full, box, o, password, by, true); })) === 'open' ? made : null; }); } finally { wipe(by); }
  });
}
/** The same on a device with no check: open until it locks, only to read. The code stays good. */
export const openOnce = (code: string): Promise<boolean> => work((o) => turn(async () => !!readCode(code) && (await unlockBy(codeWay(code), (s, w, box) => enter(s, w.full, box, o, undefined, true))) === 'open'));
/**
 * A new master password, a new recovery code and a new key. Null: the present password is wrong. The check comes first (`Shut`).
 * `anew`, after a device was lost: a new device secret as well, so that every other device has to be confirmed once more.
 */
export const changePassword = (now: string, next: string, anew = false): Promise<string | null> => work((o) => turn(async () => {
  let made = '';
  const s = await readState(), both = s?.head.v === 2;
  if (both && o.by?.d.sid !== s!.head.sid) throw new Shut();
  if (anew && both && !o.by!.check) throw new Error('Do this on a device with a fingerprint, face or PIN check of its own.');
  const by: Both | null = !both ? null : anew ? { d: await newDevice(), check: o.by!.check } : o.by;
  try { return (await unlockBy(passwordWay(now, o.by), async (s, w, box) => { w.slow?.key.fill(0); made = await renew(s, w.full, box, o, next, by, anew && both); })) === 'open' ? made : null; } finally { wipe(by); }
}));

// ---------- entries ----------
export const list = (): Item[] => (isOpen() ? [...ses!.list].filter(([, a]) => !a.gone).map(([id, a]) => ({ id, ...a })).sort((x, y) => x.name.localeCompare(y.name)) : []);
export const deleted = (): Item[] => (isOpen() ? [...ses!.list].filter(([, a]) => a.gone && !a.empty).map(([id, a]) => ({ id, ...a })).sort((x, y) => y.gone! - x.gone!) : []);
/** Every change goes through here: the state as it is on the disk now, with the keys that are open now. */
async function change<T>(f: (s: State, pen: Pen) => Promise<T>): Promise<T> {
  if (need().readOnly) throw new Error('This Vault is open only to read. Open it with the master password to change something.');
  const r = await turn(async () => {
    const o = need(), s = await readState();
    if (!s || s.head.k !== o.k) { lock(); throw new Shut(); }
    const r = await f(s, o);
    await writeState(s);
    if (ses === o) o.list = await readList(s, o.a);
    return r;
  });
  touch(); emit(); changed.forEach((g) => g());
  return r;
}
const read = (id: string): Promise<Parts | null> => {
  need();
  return turn(async () => {
    const o = need(), s = await readState(), r = s?.recs[id];
    if (!s || !r || s.head.k !== o.k) return null;
    return { id, v: r.v, e: r.e, ...clean(await readA(o.vault, o.a, r), await readB(o.vault, o.b, r)) };
  });
};
export async function reveal(id: string): Promise<Entry | null> { const x = await read(id); touch(); return x ? { id, ...x.a, ...x.b } : null; }

export type Draft = { id?: string; kind: Kind; name: string; user?: string; site?: string; public?: string; print?: string; secret: string; note?: string; pass?: string };
async function write(s: State, pen: Pen, d: Draft): Promise<string> {
  const id = d.id ?? uuid(), m = s.recs[id];
  if (!m && Object.keys(s.recs).length >= ENTRIES_MAX) throw new Error(`A Vault holds up to ${ENTRIES_MAX} entries.`);
  if (!d.name.trim()) throw new Error('Give it a name.');
  const size = d.kind === 'file' ? enc.encode(d.secret).length : 0;
  if (d.kind === 'file' ? size > FILE_MAX : d.secret.length > TEXT_MAX) throw new Error(d.kind === 'file' ? `A text file in the Vault can have up to ${FILE_MAX / 1000} KB.` : 'This text is too long for the Vault.');
  if ((d.note?.length ?? 0) > TEXT_MAX) throw new Error('This text is too long for the Vault.');
  const a: Open = { kind: d.kind, name: d.name.trim(), user: d.user ?? '', site: d.site?.trim() ?? '', public: d.public, print: d.print, ...(d.kind === 'file' ? { size } : {}) }, b: Closed = { secret: d.secret, note: d.note ?? '', pass: d.pass };
  if (m) {
    const x = await readA(s.head.id, pen.a, m), y = await readB(s.head.id, pen.b, m);
    a.past = [m.e, ...(x.past ?? [])].slice(0, PAST);
    b.was = y.secret && y.secret !== d.secret ? [{ s: y.secret, at: Date.now() }, ...(y.was ?? [])].slice(0, d.kind === 'file' ? 1 : WAS) : y.was;
  }
  await put(s, pen, { id, v: Math.max(Date.now(), (m?.v ?? 0) + 1), e: newEdit(), a, b });
  if (d.kind === 'file') {
    // A Vault that is too large for a backup or for a new device is worse than a refused file.
    const r = s.recs[id], all = Object.values(s.recs).reduce((n, x) => n + x.a.length + x.b.length + 200, 0);
    const back = () => { if (m) s.recs[id] = m; else delete s.recs[id]; };
    if (r.b.length > BOX_MAX) { back(); throw new Error('This file does not fit in the Vault: it has too many signs that are not text.'); }
    if (all > VAULT_MAX && (!m || r.b.length > m.b.length)) { back(); throw new Error('The Vault is full for text files: together they can have about 9 MB. Delete one that you no longer need, also from Recently deleted.'); }
  }
  owe(s, id);
  return id;
}
export const save = (d: Draft): Promise<string> => change((s, pen) => write(s, pen, d));
const mark = (id: string, gone: number | undefined, empty = false) => change(async (s, pen) => {
  const m = s.recs[id]; if (!m) return;
  const a = await readA(s.head.id, pen.a, m), b = await readB(s.head.id, pen.b, m), past = [m.e, ...(a.past ?? [])].slice(0, PAST);
  await put(s, pen, { id, v: Math.max(Date.now(), m.v + 1), e: newEdit(), a: empty ? { kind: 'note', name: '', user: '', site: '', gone, empty, past } : { ...a, gone, past }, b: empty ? { secret: '', note: '' } : b });
  owe(s, id);
});
export const remove = (id: string) => mark(id, Date.now());
export const bringBack = (id: string) => mark(id, undefined);
export const removeForGood = (id: string) => mark(id, Date.now(), true);
/** Entries from another manager's file. One that is here already, with the same site, name and password, is left out. */
export const addAll = (found: { open: Open; closed: Closed }[]): Promise<{ added: number; had: number }> => change(async (s, pen) => {
  const key = (a: Open, b: Closed) => JSON.stringify([a.name, a.user, a.site, b.secret, b.note]), have = new Set<string>();
  for (const r of Object.values(s.recs)) { const a = await readA(s.head.id, pen.a, r); if (!a.gone) have.add(key(a, await readB(s.head.id, pen.b, r))); }
  let added = 0;
  for (const { open, closed } of found) { const k = key(open, closed); if (have.has(k)) continue; have.add(k); await write(s, pen, { ...open, ...closed }); added++; }
  return { added, had: found.length - added };
});
/** Weak passwords, and those used in more than one place. */
export async function checkup(): Promise<{ weak: string[]; repeated: string[][] }> {
  const weak: string[] = [], by = new Map<string, string[]>();
  need();
  await turn(async () => {
    const o = need(), s = await readState();
    if (!s || s.head.k !== o.k) return;
    for (const [id, a] of o.list) if (!a.gone && a.kind === 'password') {
      const { secret } = await readB(o.vault, o.b, s.recs[id]);
      if (!secret) continue;
      if (strength(secret, a.user.split(/[@.\s]/)) < WEAK) weak.push(id);
      by.set(secret, [...(by.get(secret) ?? []), id]);
    }
  });
  touch();
  return { weak, repeated: [...by.values()].filter((x) => x.length > 1) };
}
/** What the person calls the Vault. */
export const rename = (n: string): Promise<boolean> => setLabel(n);
export const setIdle = (idle: number): Promise<void> => turn(async () => { const s = await readState(); if (!s) return; s.idle = idle; await writeState(s); if (ses) ses.idle = idle; });

/** What has come while the Vault is open. It is taken at once if the secrets are open too; otherwise it waits for the next check. */
export const takeNew = (): Promise<void> => turn(async () => {
  if (!secretsOpen() || ses!.readOnly) return;
  const o = need(), s = await readState(), box = await readInbox();
  if (!s || s.head.k !== o.k || !groupsOf(box).some((g) => g.head.k === o.k)) return;
  const now: Pen = { a: o.a, b: o.b };
  await absorb(s, { raw: new Uint8Array(0), keys: { k: o.k, now, all: new Map([[o.k, now]]) } }, box);
  await writeState(s); await writeInbox(box);
  if (ses === o) { o.list = await readList(s, o.a); emit(); }
  if (s.owed?.length) changed.forEach((f) => f());
}).catch((e) => console.warn('the vault of the other device was not taken', e));
arrived.add(() => { void takeNew(); emit(); });

/**
 * Two vaults of the same person become one: this device takes over the other's, with its master password, and brings its
 * own entries into it. Both passwords were typed by then, and another device has lent the other vault's secret. False: the other's password is wrong.
 */
export async function join(k: string, password: string): Promise<boolean> {
  need();
  return work((y) => turn(async () => {
    const o = need(), s = await readState(), box = await readInbox(), g = groupsOf(box).find((x) => x.head.k === k);
    if (!s || !g || s.head.k !== o.k) throw new Shut();
    if (g.head.v < s.head.v) throw new Error('Open the other Vault on its own device first, so that it asks for Face ID or a fingerprint as well. Or join them there.');
    const w = await byPassword(g.head, password, y.by?.d);
    if (!w) return false;
    const { full } = w, next: State = { head: g.head, recs: {}, owedAll: true, cred: s.face?.cred ?? s.cred, joined: [...new Set([...(s.joined ?? []), s.head.k])].filter((x) => x !== k).slice(-20), idle: s.idle, backupAt: undefined, label: s.label };
    for (const dev of Object.values(box)) if (dev[k]) { for (const r of Object.values(dev[k].recs)) if (r.k === k) { const x = await parts(g.head.id, full, r); if (x) await take(next, full.keys.now, x); } delete dev[k]; }
    for (const r of Object.values(s.recs)) await take(next, full.keys.now, { id: r.id, v: r.v, e: r.e, ...clean(await readA(o.vault, o.a, r), await readB(o.vault, o.b, r)) });
    await enter(next, full, box, y, w.slow);
    return true;
  }));
}

// ---------- the backup file ----------
const FILE = 'capetown-vault';
/** The Vault as it is kept, still encrypted: the recovery code of this day opens it anywhere, the master password only on a device of this Vault. */
export const backup = (): Promise<File> => turn(async () => {
  const s = await readState();
  if (!s) throw new Error('There is no Vault on this device.');
  const day = new Date().toISOString().slice(0, 10);
  return new File([JSON.stringify({ file: FILE, version: s.head.v, head: s.head, recs: Object.values(s.recs) })], `GateCape-Vault-${s.label ? `${s.label.n.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40)}-` : ''}${day}.json`, { type: 'application/json' });
});
export const backedUp = (): Promise<void> => turn(async () => { const s = await readState(); if (s) { s.backupAt = Date.now(); await writeState(s); } });
export interface Saved { head: Head; recs: Rec[] }
export function readBackup(t: string): Saved {
  let x: any;
  try { x = JSON.parse(t); } catch { x = null; }
  const head = x?.file === FILE && (x.version === 1 || x.version === 2) ? cleanHead(x.head) : null;
  if (!head || head.v !== x.version || !Array.isArray(x.recs) || x.recs.length > ENTRIES_MAX * 2) throw new Error('This is not a backup of a GateCape Vault.');
  const recs = x.recs.map(cleanRec);
  if (recs.some((r: Rec | null) => !r || r.k !== head.k)) throw new Error('This backup is damaged.');
  return { head, recs };
}
export interface Plan { added: number; changed: number; back: number; apply: () => Promise<void> }
/**
 * `key` is the recovery code of that day, or the master password of that day. The password needs the device secret too,
 * if the backup is of the present kind: the check comes first then, and it has to be a device of that Vault.
 * On a device with no Vault the backup becomes its Vault: 'open', or 'placed', which still has to be opened with the
 * code. Otherwise it says what it would change here, and does it only on `apply`. Null: wrong key.
 */
export const restore = (f: Saved, key: string): Promise<Plan | 'open' | 'placed' | null> => work(async (y) => {
  const w: Way | null = readCode(key) ? await codeWay(key)(f.head) : await byPassword(f.head, key, y.by?.d);
  letGo();
  if (!w) return null;
  const { full } = w;
  const all: Parts[] = [];
  for (const r of f.recs) { const x = await parts(f.head.id, full, r); if (!x) throw new Error('This backup is damaged.'); all.push(x); }
  const first = await turn(async () => {
    if (await readState()) return false;
    const s: State = { head: f.head, recs: Object.fromEntries(f.recs.map((r) => [r.id, r])), owedAll: true, backupAt: Date.now() };
    if (w.slow && f.head.v === 1) { await enter(s, full, await readInbox(), y, w.slow); return 'open' as const; }
    y.still(); await writeState(s); emit();
    return 'placed' as const;
  });
  if (first) return first;
  full.raw.fill(0);
  need();
  return turn(async () => {
    const o = need(), s = await readState();
    if (!s || s.head.k !== o.k) throw new Shut();
    const before = { ...s.recs }, trial: State = { ...s, recs: { ...s.recs } };
    for (const x of all) await take(trial, o, x, true);
    const diff = Object.values(trial.recs).filter((r) => before[r.id]?.e !== r.e), names = o.list;
    const back = diff.filter((r) => names.get(r.id)?.gone).length, added = diff.filter((r) => !before[r.id]).length;
    return { added, back, changed: diff.length - added - back, apply: () => change(async (now, pen) => { for (const x of all) { const e = now.recs[x.id]?.e; await take(now, pen, x, true); if (now.recs[x.id]?.e !== e) owe(now, x.id); } }) };
  });
});
