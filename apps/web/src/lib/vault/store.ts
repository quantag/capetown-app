// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet } from '../storage';
import { dbName } from '../accounts';
import { b64, enc } from '../bytes';
import { cleanHead, cleanRec, ENTRIES_MAX, type Head, type Rec } from './crypto';
import { hear, setLine, type LendWire } from './lend';

/**
 * What the Vault keeps on this device and tells the person's other devices. Everything here is ciphertext: this file
 * holds no key and can open nothing, so the messenger (lib/engine.ts) can use it while the Vault is locked.
 *
 * What another device sends is not mixed with the entries here. It waits in the inbox, apart for each device, until
 * the Vault is opened; only then can it be told whether it is genuine and newer (vault.ts).
 */
/** The device secret `sid`, wrapped by the fingerprint or face check of the passkey `cred`. */
/** `open`: the Vault's key of the present head, wrapped with what the check gives out, so that the check alone opens the Vault here. */
export interface Face { cred: string; salt: string; box: string; sid: string; at: number; open?: string }
export interface State {
  head: Head;
  recs: Record<string, Rec>;
  /** It stays on this device: not sent, not in a backup. */
  face?: Face;
  /**
   * On a device whose check gives no key (a computer where Windows Hello or the browser can't): the device secret, kept in this
   * device's own encrypted store and behind nothing else, so that the master password alone opens the Vault here. It stays on
   * this device like `face`: not sent, not in a backup.
   */
  own?: { sid: string; s: string };
  /** The Vault's passkey on this device, to be used again when there is a new secret to wrap. */
  cred?: string;
  /** Entries (or, `all`, everything) that my other devices have not been sent yet. */
  owed?: string[]; owedAll?: boolean;
  /** Keys of vaults that were joined into this one: the other devices can forget them. */
  joined?: string[];
  /** Moved here from the first kind, which the password alone opens: the devices that have said since that they moved as well. */
  moved?: string[];
  /** My other devices have not been told yet that this one has moved. */
  owedHead?: boolean;
  backupAt?: number;
  idle?: number;
  /** What the person calls this Vault, to tell it from the Vault of another account. Not a secret: it is shown while the Vault is locked. */
  label?: Label; owedLabel?: boolean;
}
export interface Label { n: string; at: number }
export const LABEL_MAX = 40;
export const cleanLabel = (x: any, now = Date.now()): Label | null => {
  const n = typeof x?.n === 'string' ? x.n.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069\u200b-\u200f\u061c\u2060\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX) : '';
  return n && typeof x.at === 'number' && Number.isFinite(x.at) && x.at > 0 && x.at <= now + 86_400_000 ? { n, at: x.at } : null;
};
export interface Group { head: Head; recs: Record<string, Rec>; at: number; label?: Label }
/** By device, then by the name of the key. */
export type Inbox = Record<string, Record<string, Group>>;
export type VaultWire = { t: 'vault'; head?: Head; recs?: Rec[]; ask?: string; joined?: string[]; label?: Label } & LendWire;

const VAULT = 'vault', INBOX = 'vault-inbox';

// One change after the other, also between two windows of the app.
let queue: Promise<unknown> = Promise.resolve();
export function turn<T>(f: () => Promise<T>): Promise<T> {
  const g = () => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request(`${dbName()}.vault`, f) as Promise<T> : f());
  const p = queue.then(g, g);
  queue = p.catch(() => {});
  return p;
}
export async function readState(): Promise<State | null> {
  const s = (await secureGet<State>(VAULT)) ?? null;
  // Before the device secret the check opened a Vault with no password: that wrapping goes at once, the passkey stays in use.
  if (s?.face && !s.face.sid) { s.cred = s.face.cred; delete s.face; await secureSet(VAULT, s); }
  return s;
}
/** The head and all entries are one record, so a closed tab leaves either the old state or the new one. */
export const writeState = (s: State) => secureSet(VAULT, s);
export const readInbox = async (): Promise<Inbox> => (await secureGet<Inbox>(INBOX)) ?? {};
export const writeInbox = (i: Inbox) => (Object.keys(i).length ? secureSet(INBOX, i) : secureDelete(INBOX));
/** A new name for the Vault here; my other devices are told. */
export const setLabel = (n: string): Promise<boolean> => turn(async () => {
  const s = await readState(), l = cleanLabel({ n, at: Math.max(Date.now(), (s?.label?.at ?? 0) + 1) });
  if (!s || !l) return false;
  s.label = l; s.owedLabel = true; await writeState(s); changed.forEach((f) => f()); arrived.forEach((f) => f());
  return true;
});
export const eraseVault = () => turn(async () => { await secureDelete(VAULT); await secureDelete(INBOX); });
export const vaultHere = () => turn(async () => !!(await readState()));

/** Something changed: the messenger sends it to my other devices, an open window looks again. */
export const changed = new Set<() => void>(), arrived = new Set<() => void>();
/** My devices as the messenger knows them now, set by it. What a removed device sent is not taken. */
export const own: { devices: () => Set<string> | null; self: () => string | null; send: (w: VaultWire) => Promise<void> } = { devices: () => null, self: () => null, send: async () => { throw new Error('not connected'); } };
setLine({ devices: () => own.devices(), self: () => own.self(), send: (w) => own.send({ t: 'vault', ...w }) });

// ---------- my other devices ----------
const PIECE = 200_000, INBOX_BYTES = 30_000_000, GROUPS = 4;
async function sum(s: State): Promise<string> {
  const t = [s.head.k, ...Object.values(s.recs).map((r) => `${r.id}${r.e}`).sort()].join();
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(t)));
}
/** What to send now, in pieces, and what to call when all of it went out. Null: nothing. */
export const outgoing = (all: boolean): Promise<{ pieces: VaultWire[]; done: () => Promise<void> } | null> => turn(async () => {
  const s = await readState();
  if (!s || (!all && !s.owedAll && !s.owedHead && !s.owedLabel && !s.owed?.length)) return null;
  const whole = all || !!s.owedAll, sent = (whole ? Object.values(s.recs) : (s.owed ?? []).map((id) => s.recs[id]).filter(Boolean));
  const pieces: VaultWire[] = [];
  let recs: Rec[] = [], size = 0;
  const cut = () => { pieces.push({ t: 'vault', head: s.head, recs, ...(s.joined?.length ? { joined: s.joined } : {}), ...(s.label ? { label: s.label } : {}) }); recs = []; size = 0; };
  for (const r of sent) { const n = r.a.length + r.b.length + 200; if (recs.length && size + n > PIECE) cut(); recs.push(r); size += n; }
  cut();
  const edits = new Map(sent.map((r) => [r.id, r.e])), k = s.head.k, named = s.label?.at;
  return {
    pieces,
    done: () => turn(async () => {
      const now = await readState();
      if (!now) return;
      now.owed = (now.owed ?? []).filter((id) => now.recs[id] && now.recs[id].e !== edits.get(id));
      if (now.label?.at === named) delete now.owedLabel;
      if (now.head.k === k) { delete now.owedHead; if (whole) now.owedAll = false; }
      await writeState(now);
    }),
  };
});
/** The question to my other devices whether they have something else than this one. */
export const question = (): Promise<VaultWire> => turn(async () => { const s = await readState(); return { t: 'vault', ask: s ? await sum(s) : '' }; });
/** The head of an earlier kind than `mine`, without what opens it. */
export const bare = (mine: Head, h: Head): Head => (h.v < mine.v ? { ...h, pw: '', rc: { salt: '', box: '' } } : h);
/** A message from another device of mine. True: it asks, and what is here differs from what it has. */
export const receive = (device: string, w: VaultWire, at = Date.now()): Promise<boolean> => (hear(device, w, at) ? Promise.resolve(false) : turn(async () => {
  if (typeof w.ask === 'string') { const s = await readState(); return !!s && (await sum(s)) !== w.ask; }
  const head = cleanHead(w.head);
  if (!head || !Array.isArray(w.recs) || w.recs.length > ENTRIES_MAX) return false;
  const box = await readInbox(), mine = (box[device] ??= {}), g = (mine[head.k] ??= { head, recs: {}, at: 0 });
  const s = await readState();
  // An app that was not updated yet sends what the password alone would open: its entries are taken, that part is not kept.
  g.head = s && s.head.id === head.id ? bare(s.head, head) : head; g.at = Date.now();
  if (s?.moved && head.v === 2 && head.id === s.head.id && !s.moved.includes(device)) { s.moved.push(device); await writeState(s); }
  // The name is no secret and opens nothing: the newer one is taken from a device of mine as it comes.
  const l = cleanLabel(w.label);
  if (l) { if (!g.label || l.at > g.label.at) g.label = l; if (s && s.head.id === head.id && l.at > (s.label?.at ?? 0)) { s.label = l; delete s.owedLabel; await writeState(s); } }
  for (const x of w.recs) { const r = cleanRec(x); if (r && (g.recs[r.id]?.v ?? 0) <= r.v) g.recs[r.id] = r; }
  // Vaults that this device joined into the one it sends now: their earlier copies from it are of no use.
  if (Array.isArray(w.joined)) for (const k of w.joined) if (k !== head.k) delete mine[k];
  const old = Object.entries(mine).sort((x, y) => y[1].at - x[1].at).slice(GROUPS);
  for (const [k] of old) delete mine[k];
  if (Object.keys(g.recs).length > ENTRIES_MAX * 2 || JSON.stringify(mine).length > INBOX_BYTES) { console.warn('the vault of another device is too large'); return false; }
  await writeInbox(box);
  arrived.forEach((f) => f());
  return false;
}));
