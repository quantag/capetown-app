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
// The short address of a profile, gatecape.com/@<username>, goes to the same place.
const short = /^\/@([A-Za-z][A-Za-z0-9_]{2,31})\/?$/.exec(location.pathname);
if (short && location.hostname.replace(/^www\./, '') === 'gatecape.com') location.replace('https://gatecape.app/@' + short[1]);

// Enter: by way of the messenger, which alone knows whether somebody is signed in in this browser. With an account the
// village opens there, with one's own figure; without one it leads straight back to /city/ here (public/boot.js).
const enter = document.querySelector('.enter a');
if (enter && location.hostname.replace(/^www\./, '') === 'gatecape.com') enter.addEventListener('click', (e) => {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); location.href = 'https://gatecape.app/apps/city/#enter';
});

// The pages work without this. It opens the install steps on the visitor's own kind of device, or the system that the
// address names (/help/#freebsd): the tabs' labels carry those names.
const ua = navigator.userAgent;
const os = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(ua) ? 'android' : /Macintosh/.test(ua) ? 'mac' : /FreeBSD/.test(ua) ? 'freebsd' : /Linux|X11/.test(ua) ? 'linux' : 'windows';
const named = () => { const l = /^#[a-z]+$/.test(location.hash) && document.querySelector(`.tabs label${location.hash}`); return l && document.getElementById(l.htmlFor); };
// The technical description was a part of /help/ until it got its own page: a link to a part that is not here any more goes on.
// The footer's link knows whether that page speaks the visitor's language already.
if (/\/help\/$/.test(location.pathname) && /^#[a-z]{2,20}$/.test(location.hash) && !document.getElementById(location.hash.slice(1)))
  location.replace(`${document.querySelector('footer a[href$="/specification/"]')?.pathname ?? '/specification/'}${location.hash}`);
const tab = named() || document.getElementById(`os-${os}`);
if (tab) tab.checked = true;
addEventListener('hashchange', () => { const t = named(); if (t) t.checked = true; });

// The language. The menu is plain links; this remembers the one that was chosen, in this browser only, and goes on in it
// from an English page. Somebody who has not chosen yet is asked once, in the language of the browser.
const menu = document.querySelector('.langs');
let leads = false; // on to the chosen language, whose page counts the visit
if (menu) {
  const keep = (v) => { try { if (v) localStorage.setItem('gc-lang', v); return localStorage.getItem('gc-lang'); } catch { return null; } };
  const links = [...menu.querySelectorAll('a')], now = document.documentElement.lang, chosen = keep();
  const to = (l) => l.pathname + location.search + location.hash;
  for (const l of links) l.addEventListener('click', (e) => {
    keep(l.dataset.lang);
    if (l.dataset.offer && !(e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) { e.preventDefault(); location.href = to(l); }
  });
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) menu.open = false; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.firstElementChild.focus(); } });
  const mine = now === 'en' && links.find((l) => l.dataset.offer && l.dataset.lang === (chosen || (navigator.languages || [navigator.language]).map((x) => x.slice(0, 2).toLowerCase()).find((x) => links.some((y) => y.dataset.lang === x))));
  if (mine && chosen) { leads = true; location.replace(to(mine)); }
  else if (mine) {
    const bar = document.createElement('div'), row = document.createElement('div'), a = mine.cloneNode(true), no = document.createElement('button');
    bar.className = 'offer'; bar.lang = mine.lang; bar.dir = mine.lang === 'ar' ? 'rtl' : 'ltr'; row.className = 'w'; no.type = 'button'; no.textContent = mine.dataset.close;
    a.lastChild.textContent = mine.dataset.offer; a.addEventListener('click', () => keep(mine.dataset.lang));
    no.addEventListener('click', () => { keep('en'); bar.remove(); });
    row.append(a, no); bar.append(row); document.querySelector('header.top').after(bar);
  }
}

// The visit: that this page was opened, from which site or link, and for how long. No cookie, nothing kept in the
// browser, nothing from a browser that asks not to be tracked. The same as src/lib/visit.ts, which says more.
const api = '%API%' || (/^(localhost|127\.)/.test(location.hostname) ? `http://${location.hostname}:8080` : '');
if (api && !navigator.globalPrivacyControl && navigator.doNotTrack !== '1' && !profile && !listing && !leads) {
  const say = (o) => fetch(`${api}/visit`, { method: 'POST', body: JSON.stringify(o), keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => {});
  const q = new URLSearchParams(location.search), cut = (t) => (t ? t.slice(0, 80) : undefined);
  let host = '', zone;
  try { host = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* not an address */ }
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* no zone */ }
  const page = () => say({ k: 'page', n: location.pathname.replace(/^\/(fr|es|de|it|uk|ar|hi|zh)(?=\/)/, ''), r: host === location.hostname ? undefined : cut(host), s: cut(q.get('utm_source')) ?? (q.has('gclid') || q.has('gbraid') ? 'google-ads' : undefined), c: cut(q.get('utm_campaign')), z: zone });
  let away = 0;
  page();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { away = Date.now(); say({ k: 'stay' }); } else if (away && Date.now() - away > 30 * 60_000) page();
  });
}
