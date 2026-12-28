// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The past address of this site, where the pages stay for old links: on to the same page at the new one.
if (/^(www\.)?getcapetown\.com$/.test(location.hostname)) location.replace('https://gatecape.com' + location.pathname + location.search + location.hash);

// gatecape.com/profiles/<username> is the profile's address at the messenger, which shows it. Only a name that a
// username can be goes on, and only to that one address.
const profile = /^\/profiles(?:\/@?([A-Za-z][A-Za-z0-9_]{2,31}))?\/?$/.exec(location.pathname);
// A listing of the Market has its address at the messenger too.
const listing = /^\/market(?:\/([a-z2-9]{10}))?\/?$/.exec(location.pathname);
if (listing && location.hostname.replace(/^www\./, '') === 'gatecape.com') location.replace('https://gatecape.app/market/' + (listing[1] || ''));
if (profile && location.hostname.replace(/^www\./, '') === 'gatecape.com') location.replace('https://gatecape.app/profiles/' + (profile[1] || ''));

// The pages work without this. It opens the install steps on the visitor's own kind of device, or the system that the
// address names (/help/#freebsd): the tabs' labels carry those names.
const ua = navigator.userAgent;
const os = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(ua) ? 'android' : /Macintosh/.test(ua) ? 'mac' : /FreeBSD/.test(ua) ? 'freebsd' : /Linux|X11/.test(ua) ? 'linux' : 'windows';
const named = () => { const l = /^#[a-z]+$/.test(location.hash) && document.querySelector(`.tabs label${location.hash}`); return l && document.getElementById(l.htmlFor); };
const tab = named() || document.getElementById(`os-${os}`);
if (tab) tab.checked = true;
addEventListener('hashchange', () => { const t = named(); if (t) t.checked = true; });

// The visit: that this page was opened, from which site or link, and for how long. No cookie, nothing kept in the
// browser, nothing from a browser that asks not to be tracked. The same as src/lib/visit.ts, which says more.
const api = '%API%' || (/^(localhost|127\.)/.test(location.hostname) ? `http://${location.hostname}:8080` : '');
if (api && !navigator.globalPrivacyControl && navigator.doNotTrack !== '1' && !profile && !listing) {
  const say = (o) => fetch(`${api}/visit`, { method: 'POST', body: JSON.stringify(o), keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => {});
  const q = new URLSearchParams(location.search), cut = (t) => (t ? t.slice(0, 80) : undefined);
  let host = '', zone;
  try { host = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* not an address */ }
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* no zone */ }
  const page = () => say({ k: 'page', n: location.pathname, r: host === location.hostname ? undefined : cut(host), s: cut(q.get('utm_source')) ?? (q.has('gclid') || q.has('gbraid') ? 'google-ads' : undefined), c: cut(q.get('utm_campaign')), z: zone });
  let away = 0;
  page();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { away = Date.now(); say({ k: 'stay' }); } else if (away && Date.now() - away > 30 * 60_000) page();
  });
}
