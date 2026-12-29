// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';

/**
 * What the SSH client keeps: the servers, the keys to sign in with, and the keys the servers have shown. It is in the
 * same encrypted store as GateCape's own keys, and never on GateCape's server. The list of servers, the names of the
 * keys and the keys the servers have shown go to the person's other devices, end-to-end encrypted as the Vault does
 * (lib/tools/sync.ts). A password or a private key never goes that way: only the id of its entry in the Vault.
 * Passwords and keys are in the Vault (lib/vault), and here is only the id of their entry. Where a device has no Vault,
 * and for what was kept before, they are encrypted once more here and open only with this device's fingerprint or
 * face check (safe.ts), until the person moves them to the Vault.
 */
export interface Server { id: string; name: string; host: string; port: number; user: string; auth: 'password' | 'key'; keyId?: string; /** The password, only when the person chose to keep it: sealed (safe.ts), or in the Vault (the id of the entry). Never both. */ sealed?: string; vault?: string; /** Reached through this VPN profile (lib/vpn/store.ts): its id. Then `host` is an address inside that VPN. */ via?: string; /** From before the check. It is not used any more, only moved or dropped. */ password?: string; /** Its version, for the other devices. */ v?: number; /** The entry of the Vault was named by another device, not kept here: it counts only if it names this very place itself. */ came?: true }
/** `text` is the key file as it came, only where the device has no check; else it is empty and `sealed` has it. `locked`: it is encrypted with a passphrase, which is never kept here. `vault`: the id of its entry in the Vault; then `text` is empty. */
export interface Key { id: string; name: string; type: string; public: string; print: string; text: string; locked: boolean; sealed?: string; vault?: string; v?: number; /** Its private half is on another device only: here is its name, and nothing to sign in with. */ away?: true }
export interface HostKey { type: string; print: string }
/** The passkey, and the key it opens (safe.ts). */
export interface Safe { cred: string; salt: string; box: string }
export interface Book { servers: Server[]; keys: Key[]; hosts: Record<string, HostKey>; safe?: Safe; /** Deleted servers, and deleted keys: id and version, so that another device does not bring them back. */ gone?: Record<string, number>; goneKeys?: Record<string, number> }

const NAME = 'ssh';
const empty = (): Book => ({ servers: [], keys: [], hosts: {} });
export const loadBook = async (): Promise<Book> => ({ ...empty(), ...(await secureGet<Partial<Book>>(NAME)) });

// ---------- what the other devices get ----------
export const SERVERS_MAX = 500, KEYS_MAX = 100, HOSTS_MAX = 1000;
const pubServer = (s: Server) => ({ name: s.name, host: s.host, port: s.port, user: s.user, auth: s.auth, ...(s.via ? { via: s.via } : {}), ...(s.auth === 'key' && s.keyId ? { keyId: s.keyId } : {}), ...(s.auth === 'password' && s.vault ? { vault: s.vault } : {}) });
const pubKey = (k: Key) => ({ name: k.name, type: k.type, public: k.public, print: k.print, locked: k.locked, ...(k.vault ? { vault: k.vault } : {}) });
const isHost = (x: unknown): x is string => text(x, 300, 1) && /^[a-z0-9_.:-]+$/i.test(x);
// (The id of a server's key is "address:port", with "@profile" behind it for a server inside a VPN; it is only ever compared.)
const isPort = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 65535;
const isHostKey = (x: any): x is HostKey => !!x && text(x.type, 60, 1) && text(x.print, 200, 1);

let last: Promise<unknown> = Promise.resolve();
function alter(f: (b: Book) => boolean | void): Promise<Book> {
  let told = false;
  const run = async () => { const b = await loadBook(); told = f(b) === true; await secureSet(NAME, b); return b; };
  const next = last.then(() => (navigator.locks ? navigator.locks.request('capetown-ssh', run) as Promise<Book> : run()));
  last = next.catch(() => {});
  return next.then((b) => { if (told) touched(); return b; });
}
/** Changes what is kept. One change after the other, also between two windows of the app, so that none is lost. What the other devices should know gets its version here. */
export const change = (f: (b: Book) => void): Promise<Book> => alter((b) => {
  const was = structuredClone({ servers: b.servers, keys: b.keys, hosts: b.hosts });
  f(b);
  const s = stamp(was.servers, b.servers, (b.gone ??= {}), pubServer), k = stamp(was.keys, b.keys, (b.goneKeys ??= {}), pubKey);
  return s || k || Object.entries(b.hosts).some(([id, h]) => was.hosts[id]?.print !== h.print);
});
/** Everything of the list that the other devices get. No password, no private key, nothing that a device sealed for itself. */
export async function sshItems(): Promise<ToolItem[]> {
  const b = await loadBook(), used = new Set(b.servers.map(hostId));
  return [...itemsOf('ssh.server', b.servers, b.gone ?? {}, pubServer), ...itemsOf('ssh.key', b.keys, b.goneKeys ?? {}, pubKey),
    ...Object.entries(b.hosts).filter(([id]) => used.has(id)).map(([id, h]) => ({ k: 'ssh.host', id, v: 1, d: { type: h.type, print: h.print } }))];
}
/**
 * Takes what another device of mine says. The newest version of a server or a key wins. What this device keeps for
 * itself stays: a sealed password as long as user and address are the same, a sealed key always, also when another
 * device says that the key was deleted (there it was only a name, here it may be the only copy). An entry of the Vault
 * that another device names is marked as such (`came`). The key of a server is only ever added for a server that has
 * none here; one that is known here is never replaced by what another device says. True: something changed.
 */
export async function takeSsh(items: ToolItem[]): Promise<boolean> {
  let changed = false;
  await alter((b) => {
    const gone = (b.gone ??= {}), goneKeys = (b.goneKeys ??= {}), before = new Set(b.servers.map((s) => s.id));
    const own = new Set(b.keys.filter((k) => k.sealed || k.text).map((k) => k.id));
    const keys = merge(b.keys, goneKeys, items.filter((i) => i.k === 'ssh.key' && !(i.gone && own.has(i.id))), KEYS_MAX, (id, d: any, had) => {
      if (!d || !text(d.name, 100, 1) || !text(d.type, 60, 1) || typeof d.public !== 'string' || d.public.length > 20_000 || !text(d.print, 200, 1) || typeof d.locked !== 'boolean' || (d.vault !== undefined && !isId(d.vault))) return null;
      // The private half that is here stays what it is; with none here, the Vault's entry is named, or the key is away.
      const mine = had && (had.sealed || had.text) ? { text: had.text, ...(had.sealed ? { sealed: had.sealed } : {}) } : { text: '', ...(d.vault ? { vault: d.vault as string } : { away: true as const }) };
      return { id, name: d.name, type: d.type, public: d.public, print: had?.print ?? d.print, locked: d.locked, ...mine };
    });
    b.keys = keys.list;
    const servers = merge(b.servers, gone, items.filter((i) => i.k === 'ssh.server'), SERVERS_MAX, (id, d: any, had) => {
      if (!d || !text(d.name, 60) || !isHost(d.host) || !isPort(d.port) || !text(d.user, 100, 1) || (d.auth !== 'password' && d.auth !== 'key') || (d.keyId !== undefined && !isId(d.keyId)) || (d.vault !== undefined && !isId(d.vault)) || (d.via !== undefined && !isId(d.via))) return null;
      const next: Server = { id, name: d.name, host: d.host.toLowerCase(), port: d.port, user: d.user, auth: d.auth, ...(d.via ? { via: d.via as string } : {}) };
      const same = !!had && hostId(had) === hostId(next) && had.user === next.user;
      if (next.auth === 'key') { if (d.keyId) next.keyId = d.keyId; }
      else if (d.vault) { next.vault = d.vault; if (!(same && had!.vault === d.vault && !had!.came)) next.came = true; }
      else if (same) { if (had!.sealed) next.sealed = had!.sealed; if (had!.password !== undefined) next.password = had!.password; }
      return next;
    });
    b.servers = servers.list;
    const used = new Set(b.servers.map(hostId));
    let hosts = false;
    for (const i of items) {
      if (i.k !== 'ssh.host' || typeof i.id !== 'string' || !used.has(i.id) || b.hosts[i.id] || !isHostKey(i.d) || Object.keys(b.hosts).length >= HOSTS_MAX) continue;
      b.hosts[i.id] = { type: (i.d as HostKey).type, print: (i.d as HostKey).print }; hosts = true;
    }
    // The key of a server that was deleted on another device goes with it, as it does when it is deleted here.
    for (const id of before) if (!b.servers.some((s) => s.id === id)) for (const h of Object.keys(b.hosts)) if (!used.has(h)) delete b.hosts[h];
    changed = keys.changed || servers.changed || hosts;
  });
  if (changed) arrived();
  return changed;
}

/** What a password's entry in the Vault says it is for. Each part is encoded, so that no user name can read as part of an address. The Vault's own encryption covers it, so nobody else can point an entry at another server. */
/** Inside a VPN the profile is part of the place: the same private address behind another VPN is another server. */
export const vaultSite = (s: Pick<Server, 'user' | 'host' | 'port' | 'via'>) => `ssh://${encodeURIComponent(s.user)}@${encodeURIComponent(s.host)}:${s.port}${s.via ? `/via/${encodeURIComponent(s.via)}` : ''}`;
/** An entry from before entries named their place, known by user and note. Only the device that kept it may read it so (never a server that `came`), and it writes the place into the entry then. */
export const keptBefore = (e: { user: string; site: string; note: string }, s: Pick<Server, 'user' | 'host' | 'port' | 'came' | 'via'>) => !e.site && !s.came && !s.via && e.user === s.user && e.note === `SSH server ${s.host}:${s.port}`;
/** Whether an entry of the Vault was kept for this user on this server. */
export const keptFor = (e: { user: string; site: string; note: string }, s: Pick<Server, 'user' | 'host' | 'port' | 'came' | 'via'>) => (e.site ? e.site === vaultSite(s) : keptBefore(e, s));
/** The Vault's entry this server signs in with, for vaultTogether (lib/vault/apps.ts). */
export const vaultNeed = (s: Server, keys: Key[]) => ({ id: s.auth === 'key' ? keys.find((k) => k.id === s.keyId)?.vault : s.vault, place: (e: { kind: string; user: string; site: string; note: string }) => (e.kind === 'password' && keptBefore(e, s) ? vaultSite(s) : undefined) });

/** What a server's key is kept under. A server inside a VPN is pinned together with its profile. */
export const hostId = (s: Pick<Server, 'host' | 'port' | 'via'>) => `${s.host}:${s.port}${s.via ? `@${s.via}` : ''}`;
/** The same for reading: without the profile's id. */
export const hostName = (s: Pick<Server, 'host' | 'port'>) => `${s.host}:${s.port}`;
/** The entry of the Vault for a server's password. */
export const passwordEntry = (s: Pick<Server, 'name' | 'user' | 'host' | 'port' | 'via'>, secret: string) => ({ kind: 'password' as const, name: `SSH ${s.name || `${s.user}@${s.host}`}`, user: s.user, site: vaultSite(s), note: `SSH server ${hostName(s)}${s.via ? ', inside a VPN' : ''}`, secret });
export const title = (s: Server) => s.name || `${s.user}@${s.host}`;

/** Reads what people paste: "ssh root@server -p 2222", "root@server:2222", "[2a01::1]:22", or just a name. */
export function readAddress(text: string): { host: string; port?: number; user?: string } {
  let t = text.trim().replace(/^ssh:\/\//i, '').replace(/^ssh\s+/i, ''), port: number | undefined, user: string | undefined;
  t = t.replace(/(?:^|\s)-p\s*(\d+)/, (_m, n) => { port = Number(n); return ' '; }).trim().split(/\s+/)[0].replace(/\/+$/, '');
  const at = t.lastIndexOf('@');
  if (at >= 0) { user = t.slice(0, at) || undefined; t = t.slice(at + 1); }
  const m = /^\[([^\]]+)\](?::(\d+))?$/.exec(t) ?? (t.split(':').length === 2 ? /^([^:]*):(\d+)$/.exec(t) : null);
  if (m) { t = m[1]; if (m[2]) port = Number(m[2]); }
  return { host: t.toLowerCase(), ...(port ? { port } : {}), ...(user ? { user } : {}) };
}
