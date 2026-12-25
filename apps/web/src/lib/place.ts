// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { INFO_URL, NEW_APP_URL, SITE_URL } from './site';

/**
 * Where in the site this window is: the home page or the messenger.
 *
 * The site's own address is the home page, for everyone, signed in or not. The messenger lives at /app. Both are
 * the same site, so the keys, accounts and chats stored on the device are the same in both places.
 *
 * Some windows are always the messenger, whatever their address says: the installed app (its start address is the
 * site's root and must stay so, or the browser would take it for another app), the iOS and Windows programs,
 * the hidden frames of other accounts, the sign-in of the official account, something shared from another app,
 * and an invite link opened on a device that already has an account. At getcapetown.app every window is the messenger.
 */
export const APP_PATH = '/app';

/** At getcapetown.app everything is the messenger; its home page is the information site, getcapetown.com. */
export const appSite = () => location.origin === NEW_APP_URL;

/** The old address, capetown-app.site. */
export const oldSite = () => location.origin === SITE_URL || location.origin === SITE_URL.replace('://', '://www.');
/**
 * False: the old home page says that CapeTown has moved (ui/Moved.tsx), and a browser that has an account there keeps
 * its messenger, with the same notice over the chats. Who opens /app, an invitation or the games there with nothing of
 * their own in the browser is sent on.
 * True: every browser is sent there. Only when the people who use CapeTown have their chats at the new address!
 */
export const OLD_SITE_CLOSED = false;
/** The address as it was opened: an invitation is read and removed from it before the page knows whether to leave. */
const arrived = typeof location === 'undefined' ? { path: '', search: '', hash: '' } : { path: location.pathname, search: location.search, hash: location.hash };
/** /app#stay keeps this tab at the old address: for a passkey that the browser cannot use at the new one, and to look something up. */
const staying = (() => {
  try {
    if (location.hash === '#stay') sessionStorage.setItem('capetown.stay', '1');
    return sessionStorage.getItem('capetown.stay') === '1';
  } catch { return false; }
})();

type Win = Window & { capetownApp?: unknown; chrome?: { webview?: unknown } };

/** A window that is the app itself: installed from the browser, or one of our programs around the site. */
export const wrapped = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  || !!(window as Win).capetownApp || !!(window as Win).chrome?.webview;

const framed = () => { try { return window.top !== window; } catch { return true; } };
const known = () => { try { return (localStorage.getItem('capetown.accounts') || '[]') !== '[]'; } catch { return false; } };

/**
 * Leaves the old address: the home page for getcapetown.com, the messenger for getcapetown.app. Call it only when this
 * browser has no account here (or OLD_SITE_CLOSED). Never in the installed app and our programs: they know the old
 * address only, and their chats are in it. Done by the page and not by the web server, which cannot tell them apart.
 */
export function leaveOldSite(): boolean {
  if (!oldSite() || staying || wrapped() || framed() || arrived.hash === '#service') return false;
  const messenger = arrived.path.startsWith(APP_PATH) || new URLSearchParams(arrived.search).has('i');
  if (!messenger && !OLD_SITE_CLOSED) return false; // the home page there tells people first
  location.replace(messenger ? `${NEW_APP_URL}/${arrived.search}${arrived.hash}` : `${INFO_URL}/`);
  return true;
}

/** The public games pages at the old address, on to the same page of getcapetown.com. Saved games stay with their browser and address. */
export async function leaveOldGames(): Promise<boolean> {
  if (!oldSite() || staying || wrapped() || framed()) return false;
  // A browser that cannot list its databases may have saved games: it stays.
  let saved = true;
  try { saved = (await indexedDB.databases()).some((d) => d.name === 'capetown-games'); } catch { /* as above */ }
  if (saved && !OLD_SITE_CLOSED) return false;
  location.replace(INFO_URL + arrived.path + arrived.search + arrived.hash);
  return true;
}

function read(): boolean {
  if (appSite()) return false;
  if ((history.state as { home?: boolean } | null)?.home === true) return true;
  if (location.hash === '#about') return true; // the old address of the home page for a signed-in person
  if (wrapped() || framed()) return false;
  if (location.pathname === APP_PATH || location.pathname.startsWith(`${APP_PATH}/`)) return false;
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
  else if (!home && !wrapped() && !framed() && !appSite() && !location.pathname.startsWith(APP_PATH)) history.replaceState(null, '', APP_PATH + location.search + location.hash);
  window.addEventListener('popstate', () => { home = read(); emit(); });
  window.addEventListener('hashchange', () => { if (location.hash === '#about') goHome(); });
}

export const atHome = () => home;
export function onPlace(l: () => void): () => void { listeners.add(l); return () => listeners.delete(l); }

/** At the old address, where the home page is only a notice. An invitation is on its way to the new address. */
export const movedPage = () => home && oldSite() && !new URLSearchParams(arrived.search).has('i');
/** The notice over the chats: not in our Windows and iPhone programs, which know the old address only. */
export const movedBar = () => oldSite() && !(window as Win).capetownApp && !(window as Win).chrome?.webview;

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
