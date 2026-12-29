// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Keeps an installed app current. iOS home-screen apps are restored from memory instead of reloading, so they
 * can run an old build for days. We compare the running build with /version.json when the app starts, when it
 * comes back to the foreground and every 30 minutes. A newer build is applied right away on return to the
 * foreground unless a call is running; otherwise a "new version" banner offers a reload.
 */
declare const __BUILD__: string;
export const BUILD: string = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
declare const __VERSION__: string;
declare const __RELEASES__: { version: string; date: string; notes: string[] }[];
/** Human version from CHANGELOG.md, e.g. "1.0". */
export const VERSION: string = typeof __VERSION__ === 'string' ? __VERSION__ : '0';
export const RELEASES = typeof __RELEASES__ === 'object' ? __RELEASES__ : [];

let available = false;
let inCall = () => false;
const listeners = new Set<() => void>();

export function updateAvailable(): boolean {
  return available;
}
export function onUpdateChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function setCallCheck(fn: () => boolean) {
  inCall = fn;
}
export const inCallNow = (): boolean => inCall();
export function applyUpdate() {
  location.reload();
}

async function check(resumed: boolean) {
  if (BUILD.startsWith('dev') || !import.meta.env.PROD) return;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { build } = (await res.json()) as { build: string };
    if (!build || build === BUILD) return;
    navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
    // A window with work that is not saved anywhere (ui/DbEdit.tsx) holds the reload by refusing this event.
    if (resumed && !inCall() && window.dispatchEvent(new Event('gatecape-reload', { cancelable: true }))) {
      applyUpdate();
      return;
    }
    if (!available) {
      available = true;
      listeners.forEach((l) => l());
    }
  } catch {
    /* offline */
  }
}

export function startUpdateChecks() {
  check(false);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check(true);
  });
  window.addEventListener('pageshow', (e) => {
    if ((e as PageTransitionEvent).persisted) check(true);
  });
  setInterval(() => check(false), 30 * 60_000);
}
