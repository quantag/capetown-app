// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';
import type { Place } from './line';

/**
 * What Mail keeps: the mailboxes (addresses and servers), and for POP3 which letters were opened. It is in the same
 * encrypted store as GateCape's own keys, and never on GateCape's server. The list of mailboxes goes to the person's
 * other devices, end-to-end encrypted as the Vault does (lib/tools/sync.ts); a password never goes that way, only the
 * id of its entry in the Vault.
 * A password is kept only when the person chose that, and then as an entry of the Vault, of which only the id is here.
 * One that was kept before that, encrypted once more behind this device's fingerprint or face check (safe.ts), still
 * opens, until the person moves it to the Vault. Letters are not kept: they stay on the mail server and are read from there.
 */
export interface Account {
  id: string;
  /** The name others see as the sender. */
  name: string;
  address: string;
  user: string;
  kind: 'imap' | 'pop3';
  in: Place;
  out: Place;
  /** The password: sealed (safe.ts), or the id of its entry in the Vault. Never both; neither: asked each time. */
  sealed?: string;
  vault?: string;
  /** It signs in at its provider, not with a password (oauth.ts). Nothing of that sign-in is kept. */
  oauth?: 'microsoft';
  /** Its version, for the other devices. */
  v?: number;
  /** The entry of the Vault was named by another device, not kept here: it counts only if it names this very place itself. */
  came?: true;
}
/** The passkey, and the key it opens (safe.ts). */
export interface Safe { cred: string; salt: string; box: string }
export interface Book { accounts: Account[]; safe?: Safe; /** POP3 has no marks on the server: the letters opened here, per mailbox. */ opened: Record<string, string[]>; /** Removed mailboxes: id and version, so that another device does not bring them back. */ gone?: Record<string, number> }

const NAME = 'mail';
const empty = (): Book => ({ accounts: [], opened: {} });
export const loadBook = async (): Promise<Book> => ({ ...empty(), ...(await secureGet<Partial<Book>>(NAME)) });

// ---------- what the other devices get ----------
export const ACCOUNTS_MAX = 50;
const place = (p: Place) => ({ host: p.host, port: p.port, security: p.security });
const pub = (a: Account) => ({ name: a.name, address: a.address, user: a.user, kind: a.kind, in: place(a.in), out: place(a.out), ...(a.vault ? { vault: a.vault } : {}), ...(a.oauth ? { oauth: a.oauth } : {}) });
const isPlace = (p: any): p is Place => !!p && text(p.host, 300, 1) && /^[a-z0-9_.:-]+$/i.test(p.host) && Number.isInteger(p.port) && p.port >= 1 && p.port <= 65535 && (p.security === 'tls' || p.security === 'starttls');
const where = (a: Pick<Account, 'user' | 'in' | 'out'>) => JSON.stringify([a.user, place(a.in), place(a.out)]);

let last: Promise<unknown> = Promise.resolve();
function alter(f: (b: Book) => boolean | void): Promise<Book> {
  let told = false;
  const run = async () => { const b = await loadBook(); told = f(b) === true; await secureSet(NAME, b); return b; };
  const next = last.then(() => (navigator.locks ? navigator.locks.request('gatecape-mail', run) as Promise<Book> : run()));
  last = next.catch(() => {});
  return next.then((b) => { if (told) touched(); return b; });
}
/** Changes what is kept. One change after the other, also between two windows of the app, so that none is lost. What the other devices should know gets its version here. */
export const change = (f: (b: Book) => void): Promise<Book> => alter((b) => {
  const was = structuredClone(b.accounts);
  f(b);
  return stamp(was, b.accounts, (b.gone ??= {}), pub);
});
/** The mailboxes as the other devices get them. No password, and nothing that a device sealed for itself. */
export const mailItems = async (): Promise<ToolItem[]> => { const b = await loadBook(); return itemsOf('mail.account', b.accounts, b.gone ?? {}, pub); };
/**
 * Takes what another device of mine says. The newest version of a mailbox wins. A password that this device sealed
 * for itself stays as long as the user and both servers are the same. An entry of the Vault that another device names
 * is marked as such (`came`). True: something changed.
 */
export async function takeMail(items: ToolItem[]): Promise<boolean> {
  let changed = false;
  await alter((b) => {
    const r = merge(b.accounts, (b.gone ??= {}), items.filter((i) => i.k === 'mail.account'), ACCOUNTS_MAX, (id, d: any, had) => {
      if (!d || !text(d.name, 80) || !text(d.address, 320, 3) || !text(d.user, 320, 1) || (d.kind !== 'imap' && d.kind !== 'pop3') || !isPlace(d.in) || !isPlace(d.out) || (d.vault !== undefined && !isId(d.vault)) || (d.oauth !== undefined && d.oauth !== 'microsoft')) return null;
      const next: Account = { id, name: d.name, address: d.address, user: d.user, kind: d.kind, in: place(d.in), out: place(d.out), ...(d.oauth ? { oauth: d.oauth } : {}) };
      const same = !!had && where(had) === where(next);
      if (d.vault) { next.vault = d.vault; if (!(same && had!.vault === d.vault && !had!.came)) next.came = true; }
      else if (same && had!.sealed) next.sealed = had!.sealed;
      return next;
    });
    b.accounts = r.list;
    for (const id of Object.keys(b.opened)) if (!b.accounts.some((a) => a.id === id)) delete b.opened[id];
    changed = r.changed;
  });
  if (changed) arrived();
  return changed;
}

/** What a password's entry in the Vault says it is for: the user and both servers that get the password. The Vault's own encryption covers it. */
export const vaultSite = (a: Pick<Account, 'user' | 'in' | 'out'>) => `mail://${encodeURIComponent(a.user)}@${encodeURIComponent(a.in.host)}:${a.in.port}/${encodeURIComponent(a.out.host)}:${a.out.port}`;
/** The entry of the Vault for a mailbox's password. */
export const entryFor = (a: Account, secret: string) => ({ kind: 'password' as const, name: `Mail ${a.address}`, user: a.user, site: vaultSite(a), note: `Mailbox at ${a.in.host}`, secret });
/** An entry from before entries named their place, known by user and note. Only the device that kept it may read it so (never a mailbox that `came`), and it writes the place into the entry then. */
export const keptBefore = (e: { user: string; site: string; note: string }, a: Account) => !e.site && !a.came && e.user === a.user && e.note === `Mailbox at ${a.in.host}`;
/** Whether an entry of the Vault was kept for this mailbox. */
export const keptFor = (e: { user: string; site: string; note: string }, a: Account) => (e.site ? e.site === vaultSite(a) : keptBefore(e, a));
export const newId = () => crypto.randomUUID();
