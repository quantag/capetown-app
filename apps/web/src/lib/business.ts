// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from './api';
import { API_URL } from './apiUrl';
import type { MyBusiness } from './engine';

/**
 * Business accounts (the server's business.ts): a page of its own with its own @username, run by several people.
 * Whoever makes one is its owner and invites others with a role. The page is public by its nature and nothing of
 * it is encrypted. Its chats (the company group, one chat per customer) are ordinary encrypted groups that the
 * engine keeps in step with the list of people (engine.syncBusiness).
 *
 * For other apps (Market, Termin): `mine()` lists the businesses this account may act for (state 'member'),
 * `engine.businessChat(id)` opens the customer's chat with one, `shownOf(id)` gives its public page.
 */
export type Role = 'owner' | 'admin' | 'staff';
export const ROLE_NAME: Record<Role, string> = { owner: 'Owner', admin: 'Admin', staff: 'Staff' };
export const ROLE_CAN: Record<Role, string> = {
  owner: 'Everything: roles, handing over, deleting.',
  admin: 'Changes the page, invites staff and takes staff out.',
  staff: 'Answers customers and is in the company group.',
};
export const CATEGORIES: [string, string][] = [
  ['shop', 'Shop'], ['food', 'Food and drink'], ['beauty', 'Beauty'], ['health', 'Health'], ['fitness', 'Sport and fitness'],
  ['education', 'Education'], ['repair', 'Repair and service'], ['home', 'Home and garden'], ['cars', 'Cars and transport'],
  ['travel', 'Travel and stays'], ['events', 'Events'], ['art', 'Art and craft'], ['it', 'IT and software'], ['finance', 'Finance'],
  ['legal', 'Legal'], ['realestate', 'Real estate'], ['media', 'Media'], ['nonprofit', 'Non-profit'], ['other', 'Other'],
];
export const categoryName = (id: string) => CATEGORIES.find((c) => c[0] === id)?.[1] ?? '';
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];
export const DAY_NAME: Record<Day, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
/** Opening hours: for each day spans in minutes of the day, in the business's own time zone. */
export type Hours = Record<Day, [number, number][]>;
export interface Shown {
  business: true; id: string; username: string; name: string; category: string; logo: string;
  about: string; address: string; phone: string; email: string; website: string; hours: Hours | null; tz: string; cover?: number;
}
export interface Member { userId: string; role: Role; state: 'invited' | 'member' }
export interface Business extends Shown { role: Role; state: 'invited' | 'member'; members: Member[]; team?: string; removed?: boolean }
export const NAME_LEN = 60, ABOUT_LEN = 300, ADDRESS_LEN = 160;

export const mine = () => api<MyBusiness[]>('GET', '/businesses/mine');
export const create = (username: string, name: string, category: string) => api<MyBusiness>('POST', '/businesses', { username, name, category });
export const load = (id: string) => api<Business>('GET', `/businesses/${id}`);
export const shownOf = (id: string) => api<Shown>('GET', `/businesses/${id}/shown`);
export const byName = (username: string) => api<Shown & { role?: Role; state?: 'invited' | 'member'; /** How many people read a customer's chat with it. */ people?: number }>('GET', `/businesses/by/${encodeURIComponent(username)}`);
export type PageInput = Pick<Shown, 'name' | 'category' | 'about' | 'address' | 'phone' | 'email' | 'website' | 'hours' | 'tz'>;
export const savePage = (id: string, p: PageInput) => api<Shown>('POST', `/businesses/${id}/page`, p);
export const rename = (id: string, username: string) => api<{ username: string }>('POST', `/businesses/${id}/username`, { username });
export const saveLogo = (id: string, logo: string | null) => api('PUT', `/businesses/${id}/logo`, { logo });
export async function saveCover(id: string, jpeg: Blob): Promise<number> {
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return (await api<{ cover: number }>('PUT', `/businesses/${id}/cover`, { jpeg: btoa(bin) })).cover;
}
export const removeCover = (id: string) => api('DELETE', `/businesses/${id}/cover`);
export const invite = (id: string, userId: string, role: 'admin' | 'staff') => api('POST', `/businesses/${id}/members`, { userId, role });
export const answer = (id: string, accept: boolean) => api('POST', `/businesses/${id}/answer`, { accept });
export const setRole = (id: string, userId: string, role: Role) => api('PUT', `/businesses/${id}/members/${userId}`, { role });
export const takeOut = (id: string, userId: string) => api('DELETE', `/businesses/${id}/members/${userId}`);
export const remove = (id: string) => api('DELETE', `/businesses/${id}`);

/** A business's page for somebody with no account, out of what /profiles/<username> answered. null: that is no business. */
export function shownFrom(b: any): Shown | null {
  if (!b || b.business !== true || typeof b.id !== 'string' || typeof b.username !== 'string') return null;
  const text = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
  const site = text(b.website, 120);
  return {
    business: true, id: b.id, username: b.username, name: text(b.name, NAME_LEN), category: text(b.category, 20),
    logo: typeof b.logo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.logo) ? b.logo : '',
    about: text(b.about, ABOUT_LEN), address: text(b.address, ADDRESS_LEN), phone: /^[+0-9 ()./-]*$/.test(text(b.phone, 26)) ? text(b.phone, 26) : '',
    email: /^[^\s@<>"']+@[^\s@<>"']+$/.test(text(b.email, 100)) ? text(b.email, 100) : '', website: /^https:\/\/[a-z0-9.-]+(\/[^\s<>"'`\\]*)?$/.test(site) ? site : '',
    hours: cleanHours(b.hours), tz: text(b.tz, 64), ...(typeof b.cover === 'number' ? { cover: b.cover } : {}),
  };
}
export function cleanHours(h: any): Hours | null {
  if (!h || typeof h !== 'object') return null;
  const out = {} as Hours;
  for (const d of DAYS) out[d] = (Array.isArray(h[d]) ? h[d] : []).filter((s: any) => Array.isArray(s) && Number.isInteger(s[0]) && Number.isInteger(s[1]) && s[0] >= 0 && s[0] < s[1] && s[1] <= 1440).slice(0, 3);
  return out;
}

export const clock = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** "09:30" as minutes of the day; null when it is no time. "24:00" and "00:00" as an end mean midnight. */
export function minutes(t: string, end = false): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  if (Number(m[2]) > 59 || v > 1440) return null;
  return end && v === 0 ? 1440 : v === 1440 && !end ? null : v;
}
/** The day of the week and the minute of the day it is now in a time zone ('' or an unknown one: this device's). */
export function nowIn(tz: string, at = new Date()): { day: Day; min: number } {
  const read = (zone?: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(zone ? { timeZone: zone } : {}) }).formatToParts(at);
  let parts: Intl.DateTimeFormatPart[];
  try { parts = read(tz || undefined); } catch { parts = read(); }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = (get('weekday').toLowerCase().slice(0, 3) as Day);
  return { day: DAYS.includes(day) ? day : 'mon', min: Number(get('hour')) * 60 + Number(get('minute')) };
}
/** Whether a business is open now, and the line that says so. null: it gave no hours. */
export function openNow(hours: Hours | null, tz: string, at = new Date()): { open: boolean; text: string } | null {
  if (!hours || !DAYS.some((d) => hours[d].length)) return null;
  const { day, min } = nowIn(tz, at);
  const i = DAYS.indexOf(day);
  const span = hours[day].find(([a, b]) => a <= min && min < b);
  if (span) {
    // Open through midnight into the next day's first span.
    const next = hours[DAYS[(i + 1) % 7]!];
    const until = span[1] === 1440 && next[0]?.[0] === 0 ? next[0][1] : span[1];
    return { open: true, text: `Open now, until ${clock(until)}` };
  }
  const later = hours[day].find(([a]) => a > min);
  if (later) return { open: false, text: `Closed now, opens at ${clock(later[0])}` };
  for (let k = 1; k <= 7; k++) {
    const d = DAYS[(i + k) % 7]!;
    if (hours[d].length) return { open: false, text: `Closed now, opens ${k === 1 ? 'tomorrow' : `on ${DAY_NAME[d]}`} at ${clock(hours[d][0]![0])}` };
  }
  return null;
}
/** Days that have the same hours next to each other, as one line: "Monday to Friday 09:00–18:00". */
export function hoursLines(hours: Hours): { days: string; spans: string }[] {
  const text = (d: Day) => (hours[d].length ? hours[d].map(([a, b]) => `${clock(a)}–${clock(b)}`).join(', ') : 'Closed');
  const out: { from: Day; to: Day; spans: string }[] = [];
  for (const d of DAYS) {
    const last = out[out.length - 1];
    if (last && last.spans === text(d)) last.to = d; else out.push({ from: d, to: d, spans: text(d) });
  }
  return out.map((o) => ({ days: o.from === o.to ? DAY_NAME[o.from] : `${DAY_NAME[o.from]} to ${DAY_NAME[o.to]}`, spans: o.spans }));
}
/** A business's own cover as an address the page may show ('' when it cannot be had). Fetched, not linked. */
export async function coverOf(username: string, at: number): Promise<string> {
  const r = await fetch(`${API_URL}/profiles/${encodeURIComponent(username)}/cover?v=${at}`, { credentials: 'omit' }).catch(() => null);
  if (!r?.ok || !/^image\/jpeg/.test(r.headers.get('content-type') ?? '')) return '';
  return URL.createObjectURL(await r.blob());
}

/** Reports a business to the moderators. They see its page, the reason and the note; the business is not told who. */
export const report = (id: string, reason: string, note: string): Promise<void> =>
  api('POST', '/reports', { business: id, reason, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}) }).then(() => {});
