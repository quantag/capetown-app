// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Where in the site this window is: the home page or the messenger.
 *
 * The site's own address is the home page, for everyone, signed in or not. The messenger lives at /app. Both are
 * the same site, so the keys, accounts and chats stored on the device are the same in both places.
 *
 * Some windows are always the messenger, whatever their address says: the installed app (its start address is the
 * site's root and must stay so, or the browser would take it for another app), the iOS and Windows programs,
 * the hidden frames of other accounts, the sign-in of the official account, something shared from another app,
 * and an invite link opened on a device that already has an account.
 */
export const APP_PATH = '/app';

type Win = Window & { capetownApp?: unknown; chrome?: { webview?: unknown } };

/** A window that is the app itself: installed from the browser, or one of our programs around the site. */
export const wrapped = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  || !!(window as Win).capetownApp || !!(window as Win).chrome?.webview;

const framed = () => { try { return window.top !== window; } catch { return true; } };
const known = () => { try { return (localStorage.getItem('capetown.accounts') || '[]') !== '[]'; } catch { return false; } };

function read(): boolean {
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
  else if (!home && !wrapped() && !framed() && !location.pathname.startsWith(APP_PATH)) history.replaceState(null, '', APP_PATH + location.search + location.hash);
  window.addEventListener('popstate', () => { home = read(); emit(); });
  window.addEventListener('hashchange', () => { if (location.hash === '#about') goHome(); });
}

export const atHome = () => home;
export function onPlace(l: () => void): () => void { listeners.add(l); return () => listeners.delete(l); }

/** From the messenger to the home page. The messenger keeps running underneath. */
export function goHome() {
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
