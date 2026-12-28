// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { HttpError, send, type Got } from '../tester/http';
import { LineError, openLine } from '../tester/line';
import { FetchError, KIND, calendarAddress, siteOf } from './fetch';

/**
 * Reading the calendars of an account at a calendar server (CalDAV, RFC 4791): finding them, and fetching the
 * events of one. Reading only: nothing here changes anything at the server.
 *
 * The name and password travel over the same line as a calendar fetched by address (./fetch.ts): encrypted from this
 * device to the server, whose certificate is checked here. They go to one site only, the one the caller names, and
 * `ask` is the single place that adds them: a request to any other site is refused there, so no step the server asks
 * for (a redirect, an address in its answer) can carry them elsewhere. When the calendars lie at another site than
 * the one typed, the person is shown that site and asked first (`mayGo`).
 *
 * What the server answers is XML from outside: capped in size before it is read, and refused when it declares a
 * document type or entities.
 */
export interface Account { user: string; password: string }
export interface DavCalendar { /** Where the calendar lies at its site, as a path. */ path: string; name: string; /** What the server says about its state; another value means something changed. */ tag?: string }
const XML_MAX = 3_000_000, STEPS = 4, FOUND_MAX = 50, ITEMS_MAX = 2000, PATH_MAX = 1000;
const AHEAD_DAYS = 400, BACK_DAYS = 31;

const basic = (a: Account): string => { let s = ''; for (const b of new TextEncoder().encode(`${a.user}:${a.password}`)) s += String.fromCharCode(b); return `Basic ${btoa(s)}`; };

/** One request with the account's name and password. `site` is the only site they go to. */
async function ask(method: 'PROPFIND' | 'REPORT', url: string, site: string, account: Account, depth: 0 | 1, body: string, stop?: AbortSignal): Promise<Got> {
  if (siteOf(calendarAddress(url)) !== site) throw new FetchError('The calendar server points to another site. The name and password are not sent there.');
  if (account.user.includes(':') || /[\r\n\0]/.test(account.user + account.password)) throw new FetchError('This name or password cannot be sent to a calendar server.');
  try {
    return await send({ method, url, headers: [['User-Agent', 'GateCape-Calendar/1'], ['Accept', 'application/xml, text/xml'], ['Accept-Encoding', 'gzip'], ['Depth', String(depth)], ['Content-Type', 'application/xml; charset=utf-8'], ['Authorization', basic(account)]], body }, (t) => openLine(t, stop, KIND));
  } catch (e) {
    if (e instanceof LineError || e instanceof HttpError) throw new FetchError(e.message);
    throw e;
  }
}
const refused = (got: Got): void => {
  if (got.status === 401) throw new FetchError('The calendar server refuses this name and password. Many services want an app password here, made in the account\u2019s security settings, not the usual one.');
  if (got.status === 403) throw new FetchError('The calendar server does not let this account in here.');
};

/** The answer as a tree. Capped, and nothing that declares a document type or entities is read. */
export function readXml(text: string): Document {
  if (text.length > XML_MAX) throw new FetchError('The calendar server\u2019s answer is larger than GateCape reads.');
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new FetchError('The calendar server\u2019s answer cannot be read.');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || doc.documentElement?.localName !== 'multistatus') throw new FetchError('The calendar server\u2019s answer cannot be read.');
  return doc;
}
const kids = (e: Element, name: string): Element[] => [...e.children].filter((c) => c.localName === name);
const deep = (e: Element | undefined, ...names: string[]): Element | undefined => { let at = e; for (const n of names) at = at && kids(at, n)[0]; return at; };
/** The properties of each answer that the server gave with "200". */
function answers(doc: Document): { href: string; prop: Element }[] {
  const out: { href: string; prop: Element }[] = [];
  for (const r of kids(doc.documentElement, 'response')) {
    const href = deep(r, 'href')?.textContent?.trim() ?? '';
    for (const ps of kids(r, 'propstat')) {
      const prop = deep(ps, 'prop');
      if (href && prop && / 2\d\d\b/.test(deep(ps, 'status')?.textContent ?? ' 200')) out.push({ href, prop });
    }
  }
  return out;
}
const PROPFIND = (props: string) => `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/"><d:prop>${props}</d:prop></d:propfind>`;

/** An address the server named, as a full one. Null: it cannot be asked. */
const toward = (href: string, from: string): string | null => { try { return calendarAddress(new URL(href, from).href); } catch { return null; } };

export interface Found { /** The site the calendars lie at: the one the name and password belong to from now on. */ site: string; calendars: DavCalendar[] }
/**
 * Finds the calendars of an account. `typed` is the server as the person wrote it (caldav.example.org, or a full
 * address). `mayGo` is asked before the name and password go to another site than the one before.
 */
export async function findCalendars(typed: string, account: Account, mayGo: (host: string) => Promise<boolean>, stop?: AbortSignal): Promise<Found> {
  const first = calendarAddress(typed);
  let site = siteOf(first);
  const move = async (next: string): Promise<void> => {
    if (siteOf(next) === site) return;
    if (!(await mayGo(new URL(next).host))) throw new FetchError('Not connected: the calendars lie at another site, and the name and password were not sent there.');
    site = siteOf(next);
  };
  /** One question, following where the server sends it. Gives the answer and the address that gave it. */
  const propfind = async (url: string, depth: 0 | 1, props: string, soft = false): Promise<{ doc: Document; url: string } | null> => {
    for (let step = 0; ; step++) {
      const got = await ask('PROPFIND', url, site, account, depth, PROPFIND(props), stop);
      if ([301, 302, 303, 307, 308].includes(got.status)) {
        const to = got.headers.find(([k]) => k === 'location')?.[1], next = to ? toward(to, url) : null;
        if (!next || step >= STEPS) throw new FetchError('The calendar server sends the request in circles.');
        await move(next); url = next;
        continue;
      }
      refused(got);
      if (got.status !== 207) { if (soft) return null; throw new FetchError(got.status === 404 || got.status === 405 ? 'There is no calendar server at this address.' : `The calendar server answered with an error (${got.status}).`); }
      if (got.cut) throw new FetchError('The calendar server\u2019s answer is larger than GateCape reads.');
      return { doc: readXml(got.text), url };
    }
  };
  const WHO = '<d:current-user-principal/>';
  // The usual way in first (RFC 6764), then the address as written.
  const bare = new URL(first).pathname === '/';
  const start = (bare ? await propfind(`${site}/.well-known/caldav`, 0, WHO, true) : null) ?? await propfind(first, 0, WHO);
  const who = deep(answers(start!.doc).map((a) => deep(a.prop, 'current-user-principal', 'href')).find(Boolean));
  const person = who?.textContent ? toward(who.textContent.trim(), start!.url) : null;
  if (!person) throw new FetchError('The calendar server does not say whose calendars these are. Check the address.');
  await move(person);
  const homeOf = await propfind(person, 0, '<c:calendar-home-set/>');
  const h = answers(homeOf!.doc).map((a) => deep(a.prop, 'calendar-home-set', 'href')).find(Boolean)?.textContent?.trim();
  const home = h ? toward(h, homeOf!.url) : null;
  if (!home) throw new FetchError('This account has no calendars at this server.');
  await move(home);
  const all = await propfind(home, 1, '<d:resourcetype/><d:displayname/><cs:getctag/><c:supported-calendar-component-set/>');
  const calendars: DavCalendar[] = [];
  for (const a of answers(all!.doc)) {
    const kind = deep(a.prop, 'resourcetype'), set = deep(a.prop, 'supported-calendar-component-set');
    if (!kind || !kids(kind, 'calendar').length) continue;
    if (set && !kids(set, 'comp').some((c) => c.getAttribute('name')?.toUpperCase() === 'VEVENT')) continue;
    const at = toward(a.href, all!.url);
    if (!at || siteOf(at) !== site) continue;
    const path = new URL(at).pathname;
    if (path.length > PATH_MAX || calendars.some((c) => c.path === path) || calendars.length >= FOUND_MAX) continue;
    const tag = deep(a.prop, 'getctag')?.textContent?.trim();
    calendars.push({ path, name: (deep(a.prop, 'displayname')?.textContent?.trim() || decodeURIComponent(path.replace(/\/$/, '').split('/').pop() || 'Calendar')).slice(0, 60), ...(tag && tag.length <= 200 ? { tag } : {}) });
  }
  if (!calendars.length) throw new FetchError('This account has no calendars with events at this server.');
  return { site, calendars };
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '') + 'T000000Z';
/**
 * The events of one calendar, as the texts of its entries (each an iCalendar file of its own). Undefined when the
 * server says that nothing changed since `tag`. Every request is a line of its own through GateCape's server, which
 * counts them, so no more are made than needed: one when nothing changed, two otherwise. Events from a month back to about a year ahead are asked for.
 */
export async function davEvents(site: string, path: string, account: Account, tag?: string, stop?: AbortSignal, /** The state the server has just told (when the calendars were found): it is not asked again. */ fresh?: string): Promise<{ texts?: string[]; tag?: string; lost: number }> {
  if (!path.startsWith('/') || path.length > PATH_MAX) throw new FetchError('This calendar cannot be asked.');
  const url = `${site}${path}`;
  let mark = fresh;
  if (!mark) {
    const state = await ask('PROPFIND', url, site, account, 0, PROPFIND('<cs:getctag/>'), stop);
    refused(state);
    if (state.status === 404 || state.status === 410) throw new FetchError('This calendar is no longer at the server.');
    // A server that sends the request elsewhere is not followed here: the calendar was found at this address.
    if (state.status !== 207) throw new FetchError(`The calendar server answered with an error (${state.status}).`);
    const now = answers(readXml(state.text)).map((a) => deep(a.prop, 'getctag')?.textContent?.trim()).find(Boolean);
    mark = now && now.length <= 200 ? now : undefined;
  }
  if (tag && mark === tag) return { tag, lost: 0 };
  const t = Date.now();
  const got = await ask('REPORT', url, site, account, 1, `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${day(t - BACK_DAYS * 86_400_000)}" end="${day(t + AHEAD_DAYS * 86_400_000)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`, stop);
  refused(got);
  if (got.status !== 207) throw new FetchError(`The calendar server answered with an error (${got.status}).`);
  if (got.cut) throw new FetchError('This calendar has more in it than GateCape reads at once.');
  const texts: string[] = []; let lost = 0;
  for (const a of answers(readXml(got.text))) {
    const data = deep(a.prop, 'calendar-data')?.textContent ?? '';
    if (!/BEGIN:VCALENDAR/i.test(data.slice(0, 2000))) continue;
    if (texts.length >= ITEMS_MAX) { lost++; continue; }
    texts.push(data);
  }
  return { texts, ...(mark ? { tag: mark } : {}), lost };
}
