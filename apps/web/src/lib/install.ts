// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Installing GateCape as an app. Chrome, Edge and other Chromium browsers tell the page when they are ready to
 * install it; we keep that offer, and a press on Install takes it at once. Safari and Firefox let nobody but the
 * person start it, from the browser's own button, so there we point at that button.
 */
import { visit } from './visit';
import { nativeApp } from './nativeApp';
import { wrapped } from './place';

export type Platform = 'ios' | 'android' | 'windows' | 'mac';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Called once at start-up, before the browser makes its offer. */
export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Without this, Chrome on Android shows its own bar at a moment we don't choose.
    e.preventDefault();
    offer = e as InstallEvent;
    // The browser offers the install only while the app is not installed, so an older note of ours is stale.
    setHere(false);
    emit();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    visit('install');
    setHere(true);
    emit();
  });
  // The app installed from Chrome or Edge shares its storage with that browser. So the app's own window leaves
  // the note each time it runs, and a tab of the same browser reads it: this also covers an app that was
  // installed before the note existed. On an iPhone the app has storage of its own, and Safari sees no note.
  const alone = matchMedia('(display-mode: standalone)');
  const mark = () => { if (alone.matches && !nativeApp()) setHere(true); };
  mark();
  alone.addEventListener?.('change', mark);
  // A tab that is already open learns it when the app's window writes the note.
  window.addEventListener('storage', (e) => { if (e.key === HERE) { here = e.newValue === '1'; emit(); } });
  // Chrome and Edge can say that the app is already installed from this browser. Not every version answers.
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav.getInstalledRelatedApps?.().then((apps) => { if (apps.length > 0 && !offer) { setHere(true); emit(); } }).catch(() => {});
}

// "GateCape is installed from this browser": remembered so a browser tab stops offering the install.
const HERE = 'capetown.installed';
let here = (() => { try { return localStorage.getItem(HERE) === '1'; } catch { return false; } })();
function setHere(on: boolean) {
  here = on;
  try { if (on) localStorage.setItem(HERE, '1'); else localStorage.removeItem(HERE); } catch { /* private window */ }
}

export function onInstallChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** True when the browser can install the app right now from a button of ours. */
export const canInstall = () => offer !== null;

/** Must be called from a tap. Resolves true when the person accepted. */
export async function install(): Promise<boolean> {
  const o = offer;
  if (!o) return false;
  await o.prompt();
  const { outcome } = await o.userChoice;
  // An offer can be used once.
  offer = null;
  emit();
  return outcome === 'accepted';
}

/** True inside the installed app (opened from the Home Screen, Dock, Start menu or taskbar) and inside our iPhone and Windows programs. */
export const isInstalled = () => !!nativeApp() || wrapped();

/** True when an Install button makes sense here: not inside the app, and not in a browser the app was installed from. */
export const wantInstall = () => !isInstalled() && (!here || offer !== null);

/** The browser, as far as the install steps differ. Edge and Opera also call themselves Chrome. */
export type Browser = 'chrome' | 'edge' | 'firefox' | 'safari' | 'other';
export function browser(): Browser {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return 'edge';
  if (/Firefox\/|FxiOS/.test(ua)) return 'firefox';
  if (/OPR\/|SamsungBrowser/.test(ua)) return 'other';
  if (/Chrome\/|CriOS/.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

/** A phone or tablet, for the words on the button. */
export const handheld = () => { const p = platform(); return p === 'ios' || p === 'android'; };

/** The platform whose steps Help opens on. iPadOS reports itself as a Mac, with touch. */
export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  return 'windows';
}
