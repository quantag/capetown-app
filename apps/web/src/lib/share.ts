// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { nativeApp, nativeShared, startNative } from './nativeApp';

/**
 * "Share to CapeTown": the service worker keeps what another app shared in a local cache (see public/sw.js).
 * The app takes it from there once and empties the cache. Nothing of it goes to the server or into the address;
 * it leaves the device only as an end-to-end encrypted message after the person picked a chat and pressed Send.
 */
export interface Shared { text: string; files: File[] }
const CACHE = 'capetown-share';
const MAX_AGE = 10 * 60_000;

export async function takeShared(): Promise<Shared | null> {
  // Inside the iPhone app what was shared waits in the app, not in a cache of the service worker.
  if (nativeApp()) { await startNative(); return nativeShared().catch(() => null); }
  if (!('caches' in globalThis) || !(await caches.has(CACHE))) return null;
  try {
    const cache = await caches.open(CACHE);
    const metaRes = await cache.match('/share/meta');
    if (!metaRes) return null;
    const meta = (await metaRes.json()) as { at: number; title: string; text: string; url: string; files: { name: string; type: string }[] };
    if (Date.now() - meta.at > MAX_AGE) return null;
    const files: File[] = [];
    for (const [i, f] of (meta.files ?? []).entries()) {
      const r = await cache.match(`/share/file/${i}`);
      if (r) files.push(new File([await r.blob()], f.name, { type: f.type }));
    }
    // Apps often repeat the link inside the text; say each part once.
    const parts: string[] = [];
    for (const p of [meta.title, meta.text, meta.url].map((x) => (x ?? '').trim()).filter(Boolean)) if (!parts.some((q) => q.includes(p))) parts.push(p);
    const text = parts.join('\n').slice(0, 4000);
    return text || files.length ? { text, files } : null;
  } catch { return null; } finally {
    await caches.delete(CACHE).catch(() => {});
    if (new URLSearchParams(location.search).has('share')) history.replaceState(null, '', location.pathname + location.hash);
  }
}
/** Drops anything shared that was never picked up (sign-out, erase). */
export const dropShared = () => ('caches' in globalThis ? caches.delete(CACHE).catch(() => false) : Promise.resolve(false));
