// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';
import { OvpnError, parseOvpn, partsOf, PRIVATE, type Parsed, type Private, type Remote, type Secrets } from './ovpn';

/**
 * What the VPN tool keeps: the OpenVPN profiles of the person. It is in the same encrypted store as GateCape's own
 * keys, and never on GateCape's server. The list goes to the person's other devices, end-to-end encrypted as the Vault
 * does (lib/tools/sync.ts).
 *
 * A profile is kept here WITHOUT its private parts (the client's key, the server's shared keys, a user name and
 * password): those are one entry of the Vault, and here is only its id. With no Vault on the device, a profile that has
 * private parts is not taken at all; nothing private is ever kept by this store, on no device and in no form.
 */
export interface Profile {
  id: string;
  name: string;
  /** The profile without its private parts (ovpn.ts). The servers are read from it, never kept beside it. */
  text: string;
  /** Which private parts the Vault's entry has: for showing, without opening the Vault. */
  parts: string[];
  /** The id of the Vault's entry with the private parts. None: the profile has no private parts. */
  vault?: string;
  /** Its version, for the other devices. */
  v?: number;
}
export interface Book { profiles: Profile[]; /** Removed profiles: id and version, so that another device does not bring them back. */ gone?: Record<string, number> }

const NAME = 'vpn';
export const PROFILES_MAX = 50, NAME_MAX = 60, TEXT_MAX = 120_000;
export const loadBook = async (): Promise<Book> => ({ profiles: [], ...(await secureGet<Partial<Book>>(NAME)) });
const pub = (p: Profile) => ({ name: p.name, text: p.text, parts: p.parts, ...(p.vault ? { vault: p.vault } : {}) });

let last: Promise<unknown> = Promise.resolve();
function alter(f: (b: Book) => boolean | void): Promise<Book> {
  let told = false;
  const run = async () => { const b = await loadBook(); told = f(b) === true; await secureSet(NAME, b); return b; };
  const next = last.then(() => (globalThis.navigator?.locks ? navigator.locks.request('gatecape-vpn', run) as Promise<Book> : run()));
  last = next.catch(() => {});
  return next.then((b) => { if (told) touched(); return b; });
}
/** Changes what is kept. One change after the other, also between two windows of the app. What the other devices should know gets its version here. */
export const change = (f: (b: Book) => void): Promise<Book> => alter((b) => {
  const was = structuredClone(b.profiles);
  f(b);
  return stamp(was, b.profiles, (b.gone ??= {}), pub);
});

/** The servers of a profile, in the order of the file. */
export const remotesOf = (p: Pick<Profile, 'text'>): Remote[] => { try { return parseOvpn(p.text).remotes; } catch { return []; } };
/**
 * A text is fit to be kept here only if reading it again finds nothing private and nothing to take out. So nothing
 * private can come to rest in this store, whether it comes from a file or from another device.
 */
export function clean(t: unknown): Parsed | null {
  if (typeof t !== 'string' || t.length > TEXT_MAX) return null;
  try { const p = parseOvpn(t); return partsOf(p.secrets).length || p.dropped.length || p.missing.some((m) => (PRIVATE as readonly string[]).includes(m.option)) ? null : p; } catch (e) { if (e instanceof OvpnError) return null; throw e; }
}

// ---------- the private parts, in the Vault ----------
/** What a Vault entry says it is for: this profile. */
export const vaultSite = (id: string) => `openvpn://${encodeURIComponent(id)}`;
const places = (r: Remote[]) => r.map((x) => `${x.host}:${x.port}/${x.proto}`).sort();
/**
 * The entry of the Vault for a profile's private parts. Its secret names the servers that the parts were given for,
 * inside the Vault's own encryption, so that nothing can point them at another server later.
 */
export function vaultEntry(p: Pick<Profile, 'id' | 'name'>, remotes: Remote[], s: Secrets) {
  const parts: Secrets = {};
  for (const k of partsOf(s)) parts[k] = s[k];
  return { kind: 'key' as const, name: `VPN ${p.name}`, user: s.user ?? '', site: vaultSite(p.id), note: `OpenVPN profile for ${remotes.map((r) => r.host).filter((h, i, a) => a.indexOf(h) === i).slice(0, 5).join(', ')}`, secret: JSON.stringify({ openvpn: 1, for: places(remotes), parts }) };
}
/**
 * The private parts out of an entry of the Vault. Null: the entry is not this profile's, or the profile now names a
 * server that the parts were not given for (changed here or by another device). Then nothing is handed out.
 */
export function openEntry(p: Pick<Profile, 'id' | 'text'>, e: { site: string; secret: string }): Secrets | null {
  if (e.site !== vaultSite(p.id)) return null;
  let x: any;
  try { x = JSON.parse(e.secret); } catch { return null; }
  if (!x || x.openvpn !== 1 || !Array.isArray(x.for) || !x.parts || typeof x.parts !== 'object') return null;
  const allowed = new Set<string>(x.for.filter((a: unknown) => typeof a === 'string')), now = places(remotesOf(p));
  if (!now.length || !now.every((a) => allowed.has(a))) return null;
  const out: Secrets = {};
  for (const k of [...PRIVATE, 'user', 'password'] as (Private | 'user' | 'password')[]) if (typeof x.parts[k] === 'string' && x.parts[k]) out[k] = x.parts[k];
  return out;
}

// ---------- what the other devices get ----------
const isParts = (x: unknown): x is string[] => Array.isArray(x) && x.length <= 8 && x.every((k) => typeof k === 'string' && ([...PRIVATE, 'user', 'password'] as string[]).includes(k));
/** Everything of the list that the other devices get. Nothing private: the texts have none, by `clean`. */
export async function vpnItems(): Promise<ToolItem[]> {
  const b = await loadBook();
  return itemsOf('vpn.profile', b.profiles.filter((p) => clean(p.text)), b.gone ?? {}, pub);
}
/** Takes what another device of mine says. The newest version of a profile wins. A text with anything private in it is not taken. True: something changed. */
export async function takeVpn(items: ToolItem[]): Promise<boolean> {
  let changed = false;
  await alter((b) => {
    const r = merge(b.profiles, (b.gone ??= {}), items.filter((i) => i.k === 'vpn.profile'), PROFILES_MAX, (id, d: any) => {
      if (!d || !text(d.name, NAME_MAX, 1) || !isParts(d.parts) || (d.vault !== undefined && !isId(d.vault)) || !clean(d.text)) return null;
      // Private parts without an entry, or an entry without parts, is not a profile that this tool makes.
      if (!!d.vault !== d.parts.length > 0) return null;
      return { id, name: d.name, text: d.text, parts: [...d.parts], ...(d.vault ? { vault: d.vault as string } : {}) };
    });
    b.profiles = r.list; changed = r.changed;
  });
  if (changed) arrived();
  return changed;
}
export const title = (p: Pick<Profile, 'name'>) => p.name;
/** A name for a new profile: the file's own, or the file's name without its ending, or the first server; never one that is taken. */
export function nameFor(b: Book, parsed: Parsed, file?: string): string {
  const base = (parsed.name || file?.replace(/\.(ovpn|conf|txt)$/i, '').replace(/[\x00-\x1f\x7f]/g, ' ').trim() || parsed.remotes[0].host).slice(0, NAME_MAX - 5);
  let name = base;
  for (let n = 2; b.profiles.some((p) => p.name === name); n++) name = `${base} ${n}`;
  return name;
}
