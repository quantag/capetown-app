// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { HttpError, send, target, type Got } from '../tester/http';
import { LineError, openLine, type LineKind } from '../tester/line';

/**
 * Fetches a calendar of another service by its address. A page cannot ask another site itself, so the bytes pass
 * through GateCape's server, by the line the Tester uses, as a kind of its own (apps/server/src/tester.ts, CALENDAR):
 * the encryption runs from this device to the calendar's site and the site's certificate is checked here, so
 * GateCape's server sees neither the address behind the host name nor the calendar. Only https, only port 443.
 *
 * An address can be a secret (a private link). So a step to another address that the site asks for (a redirect) is
 * taken only to the same site when the address is secret, and nothing but the address itself is ever sent: no cookie,
 * no word of where the request comes from.
 */
export const KIND: LineKind = {
  path: '/calendar-line',
  why: {
    admins: 'On this GateCape server calendars of other services are open only to its administrators, and this account is not one of them.',
    day: 'This account has fetched as many calendars as GateCape passes on in a day. Tomorrow it works again.',
    places: 'This account has asked as many different calendar services today as GateCape passes on in a day.',
    crowded: 'Too many requests go to this calendar service through GateCape right now. Please try again in a minute.',
    address: 'This is not an address of a calendar.',
    port: 'GateCape fetches calendars only from https addresses with the usual port.',
    private: 'GateCape does not connect to this address. Only calendars that can be reached from the internet work here.',
    unreachable: 'The calendar\u2019s site does not answer.',
    quiet: 'The calendar\u2019s site sent nothing for half a minute, so the line was closed.',
    long: 'Fetching the calendar took longer than a minute, so the line was closed.',
    large: 'This calendar is larger than GateCape passes on.',
    off: 'This GateCape server fetches no calendars of other services.',
  },
};
export class FetchError extends Error {}
/** The tests play a calendar's site on this machine at a port of its own. Only a development build looks. */
const testing = (): boolean => { try { return import.meta.env.DEV && !!localStorage.getItem('mail-test-root'); } catch { return false; } };
const STEPS = 3;

/** The address as it is asked: webcal means https. Throws with words for one that cannot be a calendar's. */
export function calendarAddress(typed: string): string {
  const s = typed.trim().replace(/^webcals?:\/\//i, 'https://');
  if (!s) throw new FetchError('Type or paste the address of the calendar.');
  if (/^http:\/\//i.test(s)) throw new FetchError('Only https addresses work: over plain http anybody on the way could read or change the calendar.');
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); } catch { throw new FetchError('This is not an address.'); }
  if (u.protocol !== 'https:' || !u.hostname.includes('.') || (/^[\d.]+$|^\[/.test(u.hostname) && !testing())) throw new FetchError('This is not an address of a calendar.');
  if (u.username || u.password) throw new FetchError('An address with a name and password in it cannot be used here.');
  if (u.port && u.port !== '443' && !testing()) throw new FetchError('GateCape fetches calendars only from https addresses with the usual port.');
  u.hash = '';
  return u.href;
}
export const siteOf = (address: string): string => `https://${new URL(address).host}`;
/** Whether an address looks like a private link: a long run of letters and digits that nobody would type. */
export const looksSecret = (address: string): boolean => { try { const u = new URL(address); return !/\/public\//i.test(u.pathname) && /[A-Za-z0-9_-]{24,}|private|token=|key=/i.test(u.pathname + u.search); } catch { return false; } };

export interface Fetched { /** The file; undefined when it is as it was (`mark` still fits). */ text?: string; mark?: string }
/** Fetches the calendar. `mark` is what the site said about the last file, so that an unchanged one is not sent again. */
export async function fetchCalendar(address: string, o: { secret: boolean; mark?: string; stop?: AbortSignal } = { secret: false }): Promise<Fetched> {
  let url = calendarAddress(address);
  const site = siteOf(url);
  for (let step = 0; ; step++) {
    let got: Got;
    try {
      got = await send({ method: 'GET', url, headers: [['User-Agent', 'GateCape-Calendar/1'], ['Accept', 'text/calendar, text/plain;q=0.8, */*;q=0.5'], ['Accept-Encoding', 'gzip'], ...(o.mark ? [['If-None-Match', o.mark] as [string, string]] : [])], body: '' }, (t) => openLine(t, o.stop, KIND));
    } catch (e) {
      if (e instanceof LineError || e instanceof HttpError) throw new FetchError(e.message);
      throw e;
    }
    const head = (n: string) => got.headers.find(([k]) => k === n)?.[1];
    if (got.status === 304) return { mark: o.mark };
    if ([301, 302, 303, 307, 308].includes(got.status)) {
      const to = head('location');
      if (!to || step >= STEPS) throw new FetchError('The calendar\u2019s site sends the request in circles.');
      let next: string;
      try { next = calendarAddress(new URL(to, url).href); } catch { throw new FetchError('The calendar\u2019s site points to an address that cannot be asked.'); }
      // A secret address is followed only within its own site: the site it was kept for.
      if (o.secret && siteOf(next) !== site) throw new FetchError(`The calendar\u2019s site points to another site (${new URL(next).host}). A secret address is not followed there. If that is right, subscribe with the new address.`);
      url = next;
      continue;
    }
    if (got.status === 401 || got.status === 403) throw new FetchError('The calendar\u2019s site refuses this address. A private calendar needs its secret address, or a sign-in that cannot be done here.');
    if (got.status === 404 || got.status === 410) throw new FetchError('There is no calendar at this address (any more).');
    if (got.status < 200 || got.status >= 300) throw new FetchError(`The calendar\u2019s site answered with an error (${got.status}).`);
    if (got.cut) throw new FetchError('This calendar is too large. A calendar can have up to 4 MB.');
    if (got.binary || !/BEGIN:VCALENDAR/i.test(got.text.slice(0, 4000))) throw new FetchError('What is at this address is not a calendar.');
    const mark = head('etag');
    return { text: got.text, ...(mark && mark.length <= 200 ? { mark } : {}) };
  }
}
