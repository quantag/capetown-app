// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { idOf, named, present } from './addresses';
import { INFO_URL, NEW_APP_URL, PAST_APP_URL, PAST_INFO_URL, SITE_URL } from './site';

/**
 * Where in the site this window is: the home page or the messenger.
 *
 * The site's own address is the home page, for everyone, signed in or not. The messenger lives at /app. Both are
 * the same site, so the keys, accounts and chats stored on the device are the same in both places.
 *
 * Some windows are always the messenger, whatever their address says: the installed app (its start address is the
 * site's root and must stay so, or the browser would take it for another app), the iOS and Windows programs,
 * the hidden frames of other accounts, the sign-in of the official account, something shared from another app,
 * and an invite link opened on a device that already has an account, and an address of a game or a tool
 * (/apps/..., see appLink) or of a profile (/profiles/..., lib/profileLink.ts). At gatecape.app every window is the messenger.
 */
export const APP_PATH = '/app';

/** At gatecape.app, and at getcapetown.app before it, everything is the messenger; its home page is the information site. */
export const appSite = () => location.origin === NEW_APP_URL || pastApp();
/** The messenger's address until the move to gatecape.app. Chats belong to an address, so people's may still be there. */
export const pastApp = () => location.origin === PAST_APP_URL;
/**
 * False: a browser with an account at getcapetown.app keeps its messenger, with a notice over the chats; one that has
 * none is sent to gatecape.app. Set to true only when everybody has seen their old messages at the new address.
 */
export const PAST_APP_CLOSED = false;

/** The first address, capetown-app.site. */
export const oldSite = () => location.origin === SITE_URL || location.origin === SITE_URL.replace('://', '://www.');
/**
 * False: whoever has nothing of their own in the browser is sent on, from the home page to the information site. A browser
 * that has an account there keeps its messenger, with a notice over the chats, and its home page says that GateCape has
 * moved (ui/Moved.tsx) and leads to those chats.
 * True (since 2026-12-26, the person's word): every browser is sent there. Nothing stored at the old address is touched:
 * /app#stay opens it, and so do the installed app and our programs, with the notice over the chats.
 */
export const OLD_SITE_CLOSED = true;
/** The address as it was opened: an invitation is read and removed from it before the page knows whether to leave. */
const arrived = typeof location === 'undefined' ? { path: '', search: '', hash: '' } : { path: location.pathname, search: location.search, hash: location.hash };
/** This address is closed for browsers that have an account in it as well. */
export const closedHere = () => (OLD_SITE_CLOSED && oldSite()) || (PAST_APP_CLOSED && pastApp());
/** /app#stay keeps this tab at an old address: for a passkey that the browser cannot use at the new one, and to look something up. */
const staying = (() => {
  try {
    if (location.hash === '#stay') sessionStorage.setItem('capetown.stay', '1');
    return sessionStorage.getItem('capetown.stay') === '1';
  } catch { return false; }
})();

/** An address that names something in the Apps tab: /apps/, /apps/games/, /apps/games/mines/, /apps/tools/sheet/, also by the name gatecape.com uses, /apps/tools/spreadsheet/. */
const APPS = /^\/apps(?:\/(games|tools)(?:\/([a-z0-9-]+)(?:\/.*)?)?)?\/?$/;
/** The Market's own address: /market/ is its list, /market/<id> one listing. It opens the tool like /apps/tools/market/. */
const MARKET = /^\/market(?:\/([a-z2-9]{10}))?\/?$/;
/** The city of apps (ui/City.tsx): /city/, and /apps/city/ as a public page that led here names it. */
const CITY = /^\/(?:apps\/)?city\/?$/;
export interface AppLink { folder: 'games' | 'tools' | null; id?: string; /** Open the city of apps. */ city?: true; /** What to open inside it: a listing of the Market. */ item?: string }
/** The Market's address in this window: the listing's id, '' for the list, null for any other address. */
export function marketLink(): string | null { const m = MARKET.exec(location.pathname); return m ? m[1] ?? '' : null; }
/** An address of a profile, which the messenger opens too (lib/profileLink.ts). */
const inProfiles = (path: string) => /^\/profiles(\/|$)/.test(path);
const appLinkOf = (path: string): AppLink | null => { if (CITY.test(path)) return { folder: null, city: true }; const k = MARKET.exec(path); if (k) return { folder: 'tools', id: 'market', ...(k[1] ? { item: k[1] } : {}) }; const m = APPS.exec(path); if (m) return { folder: (m[1] as 'games' | 'tools' | undefined) ?? null, id: m[2] && idOf(m[1] === 'games' ? 'game' : 'tool', m[2]) }; /* A folder by its address on the information site, /apps/music/: the first screen of Apps. */ return path.startsWith('/apps/') && named(path) ? { folder: null } : null; };
/**
 * The game or tool this window was opened for. The address keeps it through the sign-in and its reloads, until the
 * messenger is there and takes it; then the address is the messenger's own again, so a reload does not open it twice.
 */
export const appLink = (): AppLink | null => appLinkOf(location.pathname);
export function takeAppLink(): AppLink | null {
  const link = appLink();
  if (link) history.replaceState(null, '', (appSite() ? '/' : APP_PATH) + location.search + location.hash);
  return link;
}

type Win = Window & { capetownApp?: unknown; chrome?: { webview?: unknown } };

/** A window that is the app itself: installed from the browser, or one of our programs around the site. */
export const wrapped = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  || !!(window as Win).capetownApp || !!(window as Win).chrome?.webview;

const framed = () => { try { return window.top !== window; } catch { return true; } };
const known = () => { try { return (localStorage.getItem('capetown.accounts') || '[]') !== '[]'; } catch { return false; } };

/**
 * Leaves an old address: the home page for the information site, the messenger for gatecape.app. Call it only when this
 * browser has no account here (or closedHere()). Never in the installed app and our programs: they know their own
 * address only, and their chats are in it. Done by the page and not by the web server, which cannot tell them apart.
 *
 * From capetown-app.site the messenger leads to getcapetown.app as long as that is open: a browser that used to come
 * this way has its chats there. One that has none is sent on from there.
 */
export function leaveOldSite(): boolean {
  if ((!oldSite() && !pastApp()) || staying || wrapped() || framed() || arrived.hash === '#service') return false;
  const messenger = pastApp() || arrived.path.startsWith(APP_PATH) || inProfiles(arrived.path) || new URLSearchParams(arrived.search).has('i');
  const next = pastApp() || PAST_APP_CLOSED ? NEW_APP_URL : PAST_APP_URL;
  // A page of the information site that somebody kept the old address of (/help/, /de/privacy/) is the same page there.
  const page = /^\/(?:[a-z]{2}\/)?[a-z-]+\/$/.test(arrived.path) ? arrived.path + arrived.hash : '/';
  location.replace(messenger ? `${next}${appLinkOf(arrived.path) || inProfiles(arrived.path) ? arrived.path : '/'}${arrived.search}${arrived.hash}` : `${INFO_URL}${page}`);
  return true;
}

/**
 * The public games and tools at gatecape.app, which is only the messenger: the same thing in the person's own
 * account. The halls of fame for everybody are on the information site, and so is every one of these pages for a
 * browser that has no account here: a link somebody kept or was sent must lead to the game, not to a sign-in.
 */
export function leaveForApps(): boolean {
  if (!appSite()) return false;
  const n = named(arrived.path, arrived.hash), open = n && (n.fame || !(known() || wrapped() || framed()));
  location.replace((open ? INFO_URL + present(n) : `/apps${arrived.path}`) + arrived.search + (open && (n.folder || arrived.hash === '#enter') ? '' : arrived.hash));
  return true;
}

/** The information site at its past address, getcapetown.com. */
export const pastInfo = () => location.origin === PAST_INFO_URL || location.origin === PAST_INFO_URL.replace('://', '://www.');
/**
 * The open games and tools at a past address, on to the same page of gatecape.com. Saved games and tables stay with
 * their browser and address: at getcapetown.com whoever has some keeps the page, with a line that says so.
 */
export async function leaveOldGames(): Promise<boolean> {
  if ((!oldSite() && !pastInfo()) || staying || wrapped() || framed()) return false;
  // A browser that cannot list its databases may have saved games: it stays.
  let saved = true;
  try { saved = (await indexedDB.databases()).some((d) => d.name === 'capetown-games'); } catch { /* as above */ }
  if (saved && !(oldSite() && OLD_SITE_CLOSED)) return false;
  const n = named(arrived.path);
  location.replace(INFO_URL + (n ? present(n) : arrived.path) + arrived.search + arrived.hash);
  return true;
}

function read(): boolean {
  if (appSite()) return false;
  if ((history.state as { home?: boolean } | null)?.home === true) return true;
  if (location.hash === '#about') return true; // the old address of the home page for a signed-in person
  if (wrapped() || framed()) return false;
  if (location.pathname === APP_PATH || location.pathname.startsWith(`${APP_PATH}/`) || appLink() || inProfiles(location.pathname)) return false;
  const q = new URLSearchParams(location.search);
  if (/^#(bg=|service$)/.test(location.hash) || q.has('share') || (q.has('i') && known())) return false;
  return true;
}

let home = true;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Called once, before anything else reads or tidies the address. */
export function initPlace() {
  home = read();
  if (home && location.hash === '#about') history.replaceState({ home: true }, '', (wrapped() ? location.pathname : '/') + location.search);
  // A messenger window in a browser tab shows the messenger's address, so a reload stays in the messenger.
  else if (!home && !wrapped() && !framed() && !appSite() && !location.pathname.startsWith(APP_PATH) && !appLink() && !inProfiles(location.pathname)) history.replaceState(null, '', APP_PATH + location.search + location.hash);
  window.addEventListener('popstate', () => { home = read(); emit(); });
  window.addEventListener('hashchange', () => { if (location.hash === '#about') goHome(); });
}

export const atHome = () => home;
export function onPlace(l: () => void): () => void { listeners.add(l); return () => listeners.delete(l); }

/** At the old address, where the home page is only a notice. An invitation is on its way to the new address. */
export const movedPage = () => home && oldSite() && !new URLSearchParams(arrived.search).has('i');
/** The address that links for other people carry: the messenger's own, also when they are made at an old one. */
export const linkOrigin = () => (appSite() || oldSite() ? NEW_APP_URL : location.origin);

/**
 * An old address in a browser: Settings has a row there with the way to the new one. Not in our Windows and iPhone
 * programs. Nothing stands over the chats (the person's wish), so before an old address is closed, whoever still
 * uses it must be told in another way.
 */
export const movedHere = () => (oldSite() || pastApp()) && !(window as Win).capetownApp && !(window as Win).chrome?.webview;

/** From the messenger to the home page. The messenger keeps running underneath. */
export function goHome() {
  if (appSite() || oldSite()) { window.open(INFO_URL, '_blank', 'noopener'); return; }
  if (home && location.hash !== '#about') return;
  const url = wrapped() ? location.pathname : '/';
  if (location.hash === '#about') history.replaceState({ home: true }, '', url); else history.pushState({ home: true }, '', url);
  home = true; emit();
}

/** From the home page into the messenger. `replace`: right after signing in, so Back does not return to the form. */
export function openApp(replace = false) {
  if (!home) return;
  const url = wrapped() ? location.pathname : APP_PATH;
  if (replace || wrapped()) history.replaceState(null, '', url); else history.pushState(null, '', url);
  home = false; emit();
}
