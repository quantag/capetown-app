// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';

/**
 * What Git keeps: with which account the person signs in at which git server, and the name and address that stand in
 * their commits. It is in the same encrypted store as GateCape's own keys and goes to the person's other devices,
 * end-to-end encrypted (lib/tools/sync.ts). The repositories are not here: each is a folder on the Disk (repo.ts).
 *
 * No token and no key is kept here, on no device and in no form: a token is an entry of the Vault that names its own
 * place (vaultSite), and is sent only there (keptFor); an SSH key is one of the SSH client's, whose private half is in
 * the Vault. So nothing that is changed in this list can send a token to another server.
 */
export interface Account { id: string; kind: 'token' | 'ssh'; host: string; /** Https at another port than 443. */ port?: number; /** For a token: who it belongs to. */ user: string; /** The token's entry in the Vault. */ vault?: string; /** The key, in the SSH client's list. */ keyId?: string; v?: number }
/** How the person's commits are signed with a name. One for all devices. */
export interface Me { id: string; name: string; email: string; v?: number }
/** A certificate browsers would not take, which the person has looked at and accepted for one server: the SHA-256 of it, in hex. */
export interface Cert { id: string; /** host:port */ place: string; print: string; v?: number }
export interface Book { accounts: Account[]; me: Me[]; certs: Cert[]; gone?: Record<string, number>; goneMe?: Record<string, number>; goneCerts?: Record<string, number> }

const NAME = 'git', ME = '00000000-0000-4000-8000-000000676974';
export const ACCOUNTS_MAX = 50, CERTS_MAX = 200;
export const loadBook = async (): Promise<Book> => ({ accounts: [], me: [], certs: [], ...(await secureGet<Partial<Book>>(NAME)) });
const pub = (a: Account) => ({ kind: a.kind, host: a.host, user: a.user, ...(a.port ? { port: a.port } : {}), ...(a.vault ? { vault: a.vault } : {}), ...(a.keyId ? { keyId: a.keyId } : {}) });
const pubMe = (m: Me) => ({ name: m.name, email: m.email });
const pubCert = (c: Cert) => ({ place: c.place, print: c.print });

let last: Promise<unknown> = Promise.resolve();
function alter(f: (b: Book) => boolean | void): Promise<Book> {
  let told = false;
  const run = async () => { const b = await loadBook(); told = f(b) === true; await secureSet(NAME, b); return b; };
  const next = last.then(() => (globalThis.navigator?.locks ? navigator.locks.request('gatecape-git', run) as Promise<Book> : run()));
  last = next.catch(() => {});
  return next.then((b) => { if (told) touched(); return b; });
}
/** Changes what is kept, one change after the other, also between two windows of the app. */
export const change = (f: (b: Book) => void): Promise<Book> => alter((b) => {
  const was = structuredClone({ accounts: b.accounts, me: b.me, certs: b.certs });
  f(b);
  const a = stamp(was.accounts, b.accounts, (b.gone ??= {}), pub), m = stamp(was.me, b.me, (b.goneMe ??= {}), pubMe), c = stamp(was.certs, b.certs, (b.goneCerts ??= {}), pubCert);
  return a || m || c;
});
/** A name or address of a commit may not hold what git divides them with. */
export const plainName = (t: string) => t.replace(/[<>\x00-\x1f\x7f]/g, '').trim().slice(0, 100);
export const setMe = (name: string, email: string) => change((b) => { b.me = [{ id: ME, name: plainName(name), email: plainName(email) }]; });
export const meOf = (b: Book): Me | undefined => b.me.find((m) => m.id === ME && !!m.name && !!m.email);

/** The certificate that was accepted for a server, or undefined. */
export const certOf = (b: Book, place: string): string | undefined => b.certs.find((c) => c.place === place)?.print;
export const keepCert = (place: string, print: string) => change((b) => {
  const rest = b.certs.filter((c) => c.place !== place);
  if (rest.length >= CERTS_MAX) throw new Error('Certificates of too many servers are kept here. Forget some under Accounts.');
  b.certs = [...rest, { id: crypto.randomUUID(), place, print }];
});
export const forgetCert = (place: string) => change((b) => { b.certs = b.certs.filter((c) => c.place !== place); });

const isHost = (x: unknown): x is string => text(x, 253, 1) && /^[a-z0-9.-]+$/.test(x);
export async function gitItems(): Promise<ToolItem[]> { const b = await loadBook(); return [...itemsOf('git.account', b.accounts, b.gone ?? {}, pub), ...itemsOf('git.me', b.me, b.goneMe ?? {}, pubMe), ...itemsOf('git.cert', b.certs, b.goneCerts ?? {}, pubCert)]; }
/**
 * Takes what another device of mine says: the newest version wins. Nothing that arrives connects anywhere by itself.
 * A certificate is the exception: one that is known here for a server is never replaced by what another device says. It
 * is only added where there is none, or forgotten. After it was forgotten elsewhere the person is asked anew here, unless
 * that other device of theirs has accepted another one since: then that one arrives and counts here without a question.
 */
export async function takeGit(items: ToolItem[]): Promise<boolean> {
  let changed = false;
  await alter((b) => {
    const a = merge(b.accounts, (b.gone ??= {}), items.filter((i) => i.k === 'git.account'), ACCOUNTS_MAX, (id, d: any) => {
      if (!d || (d.kind !== 'token' && d.kind !== 'ssh') || !isHost(d.host) || !text(d.user, 100) || (d.port !== undefined && !(Number.isInteger(d.port) && d.port > 0 && d.port < 65536)) || (d.vault !== undefined && !isId(d.vault)) || (d.keyId !== undefined && !isId(d.keyId))) return null;
      return { id, kind: d.kind, host: d.host, user: d.user, ...(d.port ? { port: d.port as number } : {}), ...(d.vault ? { vault: d.vault as string } : {}), ...(d.keyId ? { keyId: d.keyId as string } : {}) };
    });
    const m = merge(b.me, (b.goneMe ??= {}), items.filter((i) => i.k === 'git.me' && i.id === ME), 1, (id, d: any) => (d && text(d.name, 100) && text(d.email, 100) && !/[<>]/.test(d.name + d.email) ? { id, name: d.name, email: d.email } : null));
    // What was forgotten comes first, so that the one accepted after it finds the place free.
    const certs = items.filter((i) => i.k === 'git.cert').sort((x, y) => Number(!!y.gone) - Number(!!x.gone));
    let fresh = false;
    for (const i of certs) {
      const c = merge(b.certs, (b.goneCerts ??= {}), [i], CERTS_MAX, (id, d: any) => (d && text(d.place, 260, 3) && /^[a-z0-9.-]+:\d{1,5}$/.test(d.place) && /^[0-9a-f]{64}$/.test(d.print) && !b.certs.some((x) => x.place === d.place) ? { id, place: d.place, print: d.print } : null));
      b.certs = c.list; fresh ||= c.changed;
    }
    b.accounts = a.list; b.me = m.list;
    changed = a.changed || m.changed || fresh;
  });
  if (changed) arrived();
  return changed;
}

/** A user name and a password or token as they can go into a sign-in: any letters, but nothing that cannot be typed, and no colon in the name, which ends it. */
export const userOk = (u: string): boolean => u.length > 0 && u.length <= 100 && !/[\p{Cc}:]/u.test(u);
export const secretOk = (t: string): boolean => t.trim().length > 0 && t.length <= 1000 && !/\p{Cc}/u.test(t);
type Where = Pick<Account, 'host' | 'port' | 'user'>;
/** What a token's entry in the Vault says it is for. */
export const vaultSite = (a: Where) => `git+https://${encodeURIComponent(a.user)}@${a.host}${a.port ? `:${a.port}` : ''}`;
export const keptFor = (e: { kind?: string; user: string; site: string }, a: Where) => e.kind === 'password' && e.site === vaultSite(a) && e.user === a.user;
export const entryFor = (a: Where, secret: string) => ({ kind: 'password' as const, name: `Git ${a.user}@${a.host}`, user: a.user, site: vaultSite(a), note: 'For Git in Apps, Development', secret });
export const accountTitle = (a: Account) => (a.kind === 'ssh' ? `SSH key at ${a.host}` : `${a.user} at ${a.host}${a.port ? `:${a.port}` : ''}`);
