// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { vaultExists, vaultReadAll, vaultRemoveIf, vaultSave } from '../vault/apps';
import { davEvents, findCalendars, type Account, type Found } from './dav';
import type { CalEvent } from './dates';
import { calendarAddress, fetchCalendar, siteOf } from './fetch';
import { readIcs } from './ics';
import { SUBS_MAX, cleanSub, dropSub, keepError, keepGot, keepSame, putSub, subGot, subs, type Got, type Sub } from './subs';

/**
 * Following a calendar by its address: the first fetch, and the later ones. A calendar with a secret address is
 * fetched only when the person asks for it, because its address has to be read from the Vault, which asks them; the
 * address is then held by the calendar's window for as long as it is open, and nowhere else.
 */
const WHY = 'to fetch your calendars that need a secret address or a password';
const ACCOUNT_NOTE = 'The name and password of a calendar account you follow in the Calendar.';
/** A secret address, or the name and password of an account. Held by the calendar's window while it is open. */
export type Secret = string | Account;

interface Came { /** Undefined: nothing changed. */ events?: Omit<CalEvent, 'v'>[]; mark?: string; lost?: number }
async function fetchInto(id: string, get: (mark?: string) => Promise<Came>, stop?: AbortSignal): Promise<Got> {
  const had = await subGot(id);
  try {
    const f = await get(had?.events.length ? had.mark : undefined);
    if (!f.events) { await keepSame(id, Date.now()); return (await subGot(id))!; }
    return await keepGot(id, { at: Date.now(), mark: f.mark, events: f.events, lost: f.lost });
  } catch (e) {
    // Refused for asking too fast is no failure of the calendar: nothing is noted, so it is not tried again with all the others.
    if (!stop?.aborted && !/^Too many requests/.test((e as Error).message ?? '')) await keepError(id, (e as Error).message || 'The calendar could not be fetched.').catch(() => {});
    throw e;
  }
}
/** By address. Read as a file of somebody else: it can name no event of the person's own, and its events live apart anyway. */
const byAddress = (address: string, secret: boolean, stop?: AbortSignal) => async (mark?: string): Promise<Came> => {
  const f = await fetchCalendar(address, { secret, mark, stop });
  if (f.text === undefined) return {};
  const found = await readIcs(f.text, false);
  return { events: found.events, lost: found.lost, mark: f.mark };
};
/** From an account at a calendar server: every entry is a small file of its own, read the same way. */
const byAccount = (sub: Sub, account: Account, stop?: AbortSignal, fresh?: string) => async (mark?: string): Promise<Came> => {
  const f = await davEvents(sub.site!, sub.dav!, account, mark, stop, fresh);
  if (!f.texts) return {};
  const events = new Map<string, Omit<CalEvent, 'v'>>(); let lost = f.lost;
  for (const t of f.texts) { try { const found = await readIcs(t, false); lost += found.lost; for (const e of found.events) events.set(e.id, e); } catch { lost++; } }
  return { events: [...events.values()], lost, mark: f.tag };
};

/** Begins to follow a calendar. The address is fetched first: what is no calendar is never kept. Gives its name and how many events came. */
export async function follow(o: { address: string; name: string; colour: number; secret: boolean }): Promise<{ sub: Sub; got: Got; address: string }> {
  const address = calendarAddress(o.address), id = crypto.randomUUID(), site = siteOf(address);
  if (o.secret && !(await vaultExists())) throw new Error('A secret address is kept in the Vault, and there is no Vault yet. Make one in Apps, Tools, Vault, then subscribe again.');
  const f = await fetchCalendar(address, { secret: o.secret });
  const found = await readIcs(f.text ?? '', false), name = (o.name.trim() || found.name || new URL(address).hostname).slice(0, 60);
  let sub: Sub;
  // Checked before the Vault is asked: what could not be kept must leave no entry behind.
  if (!cleanSub(id, o.secret ? { name, colour: o.colour, vault: id, site } : { name, colour: o.colour, address })) throw new Error('This calendar cannot be kept.');
  if (o.secret) {
    const vault = await vaultSave({ kind: 'password', name: `Calendar: ${name}`, site, secret: address, note: 'The secret address of a calendar you follow in the Calendar.' }, 'to keep the secret address of this calendar');
    sub = { id, name, colour: o.colour, vault, site };
  } else sub = { id, name, colour: o.colour, address };
  await putSub(sub);
  return { sub, got: await keepGot(id, { at: Date.now(), mark: f.mark, events: found.events, lost: found.lost }), address };
}

/** Fetches a calendar with a public address again. */
export const refresh = (sub: Sub, stop?: AbortSignal): Promise<Got> => {
  if (!sub.address) throw new Error('This calendar has a secret address.');
  return fetchInto(sub.id, byAddress(sub.address, false, stop), stop);
};
/**
 * What these calendars need from the Vault, read behind one opening: the secret address of one, the name and
 * password of an account for another. Each is given only if its Vault entry names the calendar's own site: it goes
 * nowhere else.
 */
export async function secretsOf(list: Sub[]): Promise<Map<string, Secret>> {
  const mine = list.filter((s) => s.vault && s.site), out = new Map<string, Secret>();
  if (!mine.length) return out;
  const ids = [...new Set(mine.map((s) => s.vault!))], entries = await vaultReadAll(ids, WHY);
  for (const s of mine) {
    const e = entries[ids.indexOf(s.vault!)];
    if (!e) continue;
    // Only an entry the Calendar made itself: a list entry from another device cannot make some other tool's secret for that site go out as a calendar password.
    if (s.dav) { if (e.kind === 'password' && e.site === s.site && e.note === ACCOUNT_NOTE && e.user && e.secret) out.set(s.id, { user: e.user, password: e.secret }); }
    else if (ownEntry(s, e)) out.set(s.id, calendarAddress(e.secret));
  }
  return out;
}
export const refreshSecret = (sub: Sub, secret: Secret, stop?: AbortSignal): Promise<Got> => !!sub.dav !== (typeof secret !== 'string') ? Promise.reject(new Error('This calendar cannot be fetched.')) : fetchInto(sub.id, typeof secret === 'string' ? byAddress(secret, true, stop) : byAccount(sub, secret, stop), stop);

/** The calendars of an account at a calendar server. Nothing is kept yet; the name and password stay with the form. */
export async function connect(server: string, account: Account, mayGo: (host: string) => Promise<boolean>): Promise<Found> {
  if (!(await vaultExists())) throw new Error('The password of a calendar account is kept in the Vault, and there is no Vault yet. Make one in Apps, Tools, Vault, then connect again.');
  return findCalendars(server, account, mayGo);
}
/** Begins to follow calendars of an account. Its name and password become one Vault entry, bound to the site the calendars lie at. */
export async function followAccount(o: { site: string; account: Account; picks: { path: string; name: string; colour: number; tag?: string }[] }): Promise<{ subs: Sub[]; failed: number }> {
  const drafts = o.picks.map((p) => cleanSub(crypto.randomUUID(), { name: p.name, colour: p.colour, vault: crypto.randomUUID(), site: o.site, dav: p.path }));
  if (!drafts.length || drafts.some((d) => !d)) throw new Error('These calendars cannot be kept.');
  if ((await subs()).length + drafts.length > SUBS_MAX) throw new Error(`You can follow up to ${SUBS_MAX} calendars.`);
  const vault = await vaultSave({ kind: 'password', name: `Calendar account: ${o.account.user}`.slice(0, 80), site: o.site, user: o.account.user, secret: o.account.password, note: ACCOUNT_NOTE }, 'to keep the password of this calendar account');
  const list = drafts.map((d) => ({ ...d!, vault })); let failed = 0;
  for (const s of list) await putSub(s);
  for (const [i, s] of list.entries()) await fetchInto(s.id, byAccount(s, o.account, undefined, o.picks[i].tag)).catch(() => { failed++; });
  return { subs: list, failed };
}

/** Whether a Vault entry is this calendar's secret address: it names the calendar's site, and what it holds is an address of that site. */
const ownEntry = (sub: Sub, e: { site?: string; secret: string }): boolean => { try { return !!sub.site && e.site === sub.site && siteOf(calendarAddress(e.secret)) === sub.site; } catch { return false; } };
/**
 * Stops following. The Vault entry of a secret address goes too, if the person lets the Vault open; else it stays
 * there. The list can come from another device, so the entry is removed only when it is found to be this calendar's:
 * a list entry can never delete some other password.
 */
export async function unfollow(sub: Sub): Promise<void> {
  await dropSub(sub.id);
  if (!sub.vault) return;
  if (sub.dav) {
    // The account's entry goes with its last calendar, and only if it is the one the Calendar made.
    if ((await subs()).some((x) => x.vault === sub.vault)) return;
    await vaultRemoveIf(sub.vault, 'to remove the password of this calendar account', (e) => e.kind === 'password' && e.site === sub.site && e.note === ACCOUNT_NOTE).catch(() => {});
  } else await vaultRemoveIf(sub.vault, 'to remove the secret address of this calendar', (e) => ownEntry(sub, e)).catch(() => {});
}
