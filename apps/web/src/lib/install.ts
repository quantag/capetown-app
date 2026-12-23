// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Installing CapeTown as an app. Chrome, Edge and other Chromium browsers tell the page when they are ready to
 * install it; we keep that offer so Help can show a one-tap Install button. Safari and Firefox have no such
 * offer, there the person follows the written steps.
 */
import { nativeApp } from './nativeApp';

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
    emit();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    emit();
  });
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

/** True inside the installed app (opened from the Home Screen, Dock, Start menu or taskbar). */
export const isInstalled = () => !!nativeApp() || matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

/** The platform whose steps Help opens on. iPadOS reports itself as a Mac, with touch. */
export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  return 'windows';
}
