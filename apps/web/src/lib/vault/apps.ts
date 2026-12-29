// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import type { Draft, Entry, Item } from './vault';
import { vaultHere } from './store';

/**
 * The Vault for other tools of GateCape (the SSH client). The Vault itself is loaded only when it is used. If it is
 * locked, or its secrets are, its own small window opens over the tool, says what for, and asks for the fingerprint or
 * face check or the master password. Read just before use, and keep nothing.
 */
export class VaultClosed extends Error { constructor() { super('The Vault was not opened.'); } }
/** Whether there is a Vault on this device. Asks the person nothing. */
// On the public pages there is none, and none can be made: a tool goes on as if there were, and the first thing it
// wants kept or read asks for the sign-in (using, below).
export const vaultExists = (): Promise<boolean> => (isGuest() ? Promise.resolve(true) : vaultHere());
/**
 * After the person picked an entry (vaultChoose) the tool uses it at once and then keeps it for its place (vaultKeep):
 * for that one step the Vault stays open a short while, so that the person is not asked twice in a row. Only the
 * keeping may go on with it; any other call closes the Vault first and asks as always.
 */
const LEASE_MS = 30_000;
let lease: ReturnType<typeof setTimeout> | null = null, shut: (() => void) | null = null;
/**
 * Ends that short while and locks the Vault. Called by everything else that would find the Vault open: the Vault's own
 * window, a question of another device for this one's secret, the page going out of sight; and by a tool as soon as it
 * knows that no keeping follows (the server refused the password, the window was closed).
 */
export function endLease(): void {
  if (!lease) return;
  clearTimeout(lease); lease = null;
  shut?.(); shut = null;
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) endLease(); });
async function using<T>(why: string, f: (v: typeof import('./vault')) => Promise<T>, how: '' | 'stay' | 'goes on' = ''): Promise<T> {
  if (isGuest()) throw needAccount('Passwords, keys and tokens are kept in your Vault, and the Vault comes with a free GateCape account.');
  const [{ askVault }, v] = await Promise.all([import('../../ui/VaultAsk'), import('./vault')]);
  // Opened only for this: closed again right after, because no window of the Vault is there to watch over it.
  const ours = lease !== null;
  if (ours) { if (how === 'goes on') { clearTimeout(lease!); lease = null; shut = null; } else endLease(); }
  const before = v.isOpen() && !ours;
  let done = false;
  try {
    if (!v.secretsOpen() && !(await askVault(why))) throw new VaultClosed();
    const r = await f(v);
    done = true;
    return r;
  } finally {
    if (!before) {
      if (how === 'stay' && done && v.isOpen() && !document.hidden) { shut = () => v.lock(); lease = setTimeout(endLease, LEASE_MS); } else v.lock();
    }
  }
}
/**
 * An entry with its secrets. Null: it is not in the Vault (deleted). `place`: for an entry that does not name what it
 * was kept for yet, the tool that kept it says the place (or nothing), and it is written into the entry, with all
 * else as it was. If that cannot be written, the entry is given as it is.
 */
export const vaultRead = (id: string, why: string, place?: Place): Promise<Entry | null> => using(why, (v) => take(v, id, place));
type Place = (e: Entry) => string | undefined;
async function take(v: typeof import('./vault'), id: string, place?: Place): Promise<Entry | null> {
  const x = await v.reveal(id);
  if (!x || x.gone) return null;
  const site = !x.site && place ? place(x) : undefined;
  if (!site) return x;
  try { await v.save({ id, kind: x.kind, name: x.name, user: x.user, site, public: x.public, print: x.print, secret: x.secret, note: x.note, pass: x.pass }); return { ...x, site }; } catch (e) { console.warn('the place was not written into the entry', e); return x; }
}
/**
 * One press that needs several entries one after the other (a VPN and the server behind it; an SSH server and the
 * database behind it): the person is asked once. `needs` are in the order in which they are wanted. The first `read`
 * takes its entry and those that come after it, and shuts the Vault as any reading does; the later ones are given from
 * there. They are held in memory for this one connection: until `end`, which the caller calls when it stands or has
 * failed, a minute at most, and never while the page is out of sight. After that, and for an entry that is not
 * among `needs`, `read` asks as vaultRead does. Whether an entry may be sent to a place is for the caller to check, as always.
 */
export interface Need { id?: string; place?: Place }
export interface OneOpening { read: typeof vaultRead; end: () => void }
const HOLD_MS = 60_000;
export function vaultTogether(needs: Need[], why: string): OneOpening {
  const held = new Map<string, Entry | null>(), all = needs.filter((n): n is Need & { id: string } => !!n.id);
  let t: ReturnType<typeof setTimeout> | undefined, over = false;
  const drop = () => { clearTimeout(t); held.clear(); document.removeEventListener('visibilitychange', hidden); };
  const hidden = () => { if (document.hidden) drop(); };
  return {
    async read(id, whyOne, place) {
      if (held.has(id)) return held.get(id)!;
      const at = all.findIndex((n) => n.id === id), rest = at < 0 || over ? [] : all.slice(at + 1).filter((n) => n.id !== id);
      if (!rest.length) return vaultRead(id, whyOne, place);
      const got = await using(why, async (v) => { const l: [string, Entry | null][] = [[id, await take(v, id, place)]]; for (const n of rest) l.push([n.id, await take(v, n.id, n.place)]); return l; });
      if (!over && !document.hidden) { drop(); for (const [k, e] of got) held.set(k, e); t = setTimeout(drop, HOLD_MS); document.addEventListener('visibilitychange', hidden); }
      return got[0][1];
    },
    end() { over = true; drop(); },
  };
}
/** Adds an entry, or changes the one with its id. Gives the id. */
export const vaultSave = (d: Draft, why: string): Promise<string> => using(why, (v) => v.save(d));
/**
 * Keeps secrets of a tool, all behind one opening. Something that the Vault holds already (the same key, or the same
 * password for the same user and place) is not kept twice: its entry is named again. Gives the ids, in order.
 */
export const vaultKeep = (ds: (Draft & { /** The entry this secret was chosen from (vaultChoose). */ from?: string })[], why: string): Promise<string[]> => using(why, async (v) => {
  const ids: string[] = [];
  for (const { from, ...d } of ds) {
    let had: string | undefined;
    for (const i of v.list()) {
      if (i.kind !== d.kind || !(d.print ? i.print === d.print : !!d.site && i.site === d.site && i.user === (d.user ?? ''))) continue;
      const x = await v.reveal(i.id);
      if (x && !x.gone && x.secret === d.secret) { had = i.id; break; }
    }
    // The person chose an entry of theirs that names no place yet: it becomes the entry of this place, and stays one
    // entry. One that names another place (a website) is left as it is, and this place gets an entry of its own.
    if (!had && from && d.site) {
      const x = await v.reveal(from);
      if (x && !x.gone && x.kind === d.kind && !x.site && x.secret === d.secret) { await v.save({ id: from, kind: x.kind, name: x.name, user: x.user, site: d.site, public: x.public, print: x.print, secret: x.secret, note: x.note, pass: x.pass }); had = from; }
    }
    ids.push(had ?? await v.save(d));
  }
  return ids;
}, 'goes on');
/**
 * The person picks one of their entries of a kind, in a list that shows names, users and places and no secret
 * (ui/VaultAsk.tsx), after the Vault was opened as for any reading. `fits` puts the likely ones first. A password can
 * also be typed there as a new entry, which is then the picked one; it names no place yet, as one made in the Vault, and
 * gets the tool's place by vaultKeep. `fresh`: what the tool knows of it. Null: none picked.
 */
export const vaultChoose = (kind: Entry['kind'], why: string, fits: (i: Item) => number = () => 0, fresh: { name?: string; user?: string } = {}): Promise<Entry | null> => using(why, async (v) => {
  const list = v.list().filter((i) => i.kind === kind).map((i) => ({ id: i.id, name: i.name, user: i.user, site: i.site, fit: fits(i) })).sort((a, b) => b.fit - a.fit);
  const { askVault, pickVault } = await import('../../ui/VaultAsk');
  // Whoever looks up a password first, or reads the list for long, finds the Vault's secrets shut again: it asks once more, and what was typed stays.
  const still = async () => { if (!v.secretsOpen() && !(await askVault(why))) throw new VaultClosed(); };
  const id = await pickVault(list, kind === 'ssh' ? 'Choose a key' : 'Choose a password',
    kind === 'password' ? { name: fresh.name ?? '', user: fresh.user ?? '', make: async (d) => { await still(); return v.save({ kind, ...d }); } } : undefined);
  if (!id) return null;
  await still();
  const x = await v.reveal(id);
  return x && !x.gone ? x : null;
}, 'stay');
/** Deletes an entry (it lies in the Vault's Deleted for a while, as any other). False: it was not there. */
export const vaultRemove = (id: string, why: string): Promise<boolean> => using(why, async (v) => { const x = await v.reveal(id); if (!x || x.gone) return false; await v.remove(id); return true; });
/** Deletes an entry only if `fits` finds it to be the tool's own: an id that came from another device is data from outside, and must not be able to delete some other entry. */
export const vaultRemoveIf = (id: string, why: string, fits: (e: Entry) => boolean): Promise<boolean> => using(why, async (v) => { const x = await v.reveal(id); if (!x || x.gone || !fits(x)) return false; await v.remove(id); return true; });
/** The newest entry of a kind that names this site, with its secrets. Null: there is none. For a tool on a second device, whose secret came there with the Vault. */
export const vaultFind = (kind: Entry['kind'], site: string, why: string): Promise<Entry | null> => using(why, async (v) => { for (const i of v.list()) if (i.kind === kind && i.site === site) { const x = await v.reveal(i.id); if (x && !x.gone) return x; } return null; });
/** Several entries with their secrets, behind one opening. Null in the place of one that is not in the Vault. For a tool that needs more than one secret at a press (the Tester). */
export const vaultReadAll = (ids: string[], why: string): Promise<(Entry | null)[]> => using(why, async (v) => { const out: (Entry | null)[] = []; for (const id of ids) { const x = await v.reveal(id); out.push(x && !x.gone ? x : null); } return out; });
/**
 * Changes an entry of a tool behind one opening: `f` gets the entry as it is (null: there is none) and gives what it
 * shall be, or null for "remove it". Gives the id, or undefined when nothing is left.
 */
export const vaultEdit = (id: string | undefined, why: string, f: (old: Entry | null) => Draft | null): Promise<string | undefined> => using(why, async (v) => {
  const x = id ? await v.reveal(id) : null, old = x && !x.gone ? x : null, next = f(old);
  if (!next) { if (old) await v.remove(old.id); return undefined; }
  return v.save({ ...next, ...(old ? { id: old.id } : {}) });
});
