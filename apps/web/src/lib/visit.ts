// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { counted, named } from './addresses';
import { API_URL } from './apiUrl';

/**
 * Visits: tells the server how somebody came here and what they did next, so that we learn what brings people and where
 * they leave (the server's visits.ts, the Analytics app). No cookie, nothing stored in the browser, no
 * account and no token: a step is a word like "opened a game" and the name of a page, a game or a tool.
 *
 * Nothing is sent by a browser that asks not to be tracked, by a hidden window, or by the administrator's messenger.
 * info/info.js does the same for the plain pages of the information site; change both together.
 */
type Kind = 'page' | 'open' | 'play' | 'ask' | 'login' | 'install' | 'stay';
const nav = typeof navigator === 'undefined' ? null : navigator as Navigator & { globalPrivacyControl?: boolean };
let off = !nav || nav.globalPrivacyControl === true || nav.doNotTrack === '1';
/** For the hidden windows of other accounts, and for the admin's messenger: nothing is sent from now on. */
export const noVisit = (): void => { off = true; };
/** Signed in or out in this window: every step says it. */
export const visitAccount = (on: boolean): void => { member = on; };

/** How this page was reached. Read when the program loads, before anything tidies the address. */
const came = (() => {
  if (off || typeof location === 'undefined') return {};
  const q = new URLSearchParams(location.search);
  let host = '';
  try { host = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* not an address */ }
  return {
    r: host && host !== location.hostname ? host.slice(0, 80) : undefined,
    s: (q.get('utm_source') ?? (q.has('gclid') || q.has('gbraid') ? 'google-ads' : undefined))?.slice(0, 80),
    c: q.get('utm_campaign')?.slice(0, 80),
  };
})();
let zone: string | undefined;
try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* no zone */ }

let begun = false, installed = false, member = false, lastPage = '', hiddenAt = 0;
function send(k: Kind, n?: string): void {
  if (off) return;
  // Whether an account is signed in goes with every step: one that overtakes its page must not be listed under the visit.
  const from = { ...(k === 'page' ? { ...came, z: zone, a: installed || undefined } : {}), m: member || undefined };
  // Plain text: a page that closes cannot wait for the browser's question whether it may send JSON.
  fetch(`${API_URL}/visit`, { method: 'POST', body: JSON.stringify({ k, n, ...from }), keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => { /* not noted then */ });
}

/** One step. The first of a visit is always a page: what is said before it (a window tells its opening before the page around it does) waits for it. */
const early: [Exclude<Kind, 'page' | 'stay'>, string | undefined][] = [];
export function visit(k: Exclude<Kind, 'page' | 'stay'>, n?: string): void { if (begun) send(k, n); else if (!off && early.length < 10) early.push([k, n]); }

/** A page is shown: its path on the public pages, or one of the messenger's names (messengerPage), there with whether it is the installed app and whether an account is signed in. */
export function visitPage(n: string, app = false, account = false): void {
  if (off || n === lastPage) return;
  lastPage = n; installed = app; member = account;
  if (!begun) {
    begun = true;
    // Leaving, or looking at something else: the visit has lasted until now. Back after a long while: a new one.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); send('stay'); }
      else if (hiddenAt && Date.now() - hiddenAt > 30 * 60_000) send('page', lastPage);
    });
  }
  send('page', n);
  for (const [k, name] of early.splice(0)) send(k, name);
}

/** The messenger's addresses by kind: whose profile, which listing or who invited is not said. */
const opened = typeof location === 'undefined' ? '@app' : (() => {
  const p = location.pathname;
  if (new URLSearchParams(location.search).has('i')) return '@invite';
  if (/^\/profiles\/./.test(p)) return '@profile';
  if (/^\/market\/./.test(p)) return '@listing';
  if (/^\/(apps|market|city)(\/|$)/.test(p)) { const n = /^\/apps\/(games|tools)\/./.test(p) ? named(p) : null; return n?.app ? `/apps${counted(n)}` : `/${p.split('/')[1]}/`; }
  return '@app';
})();
export const messengerPage = (): string => opened;
