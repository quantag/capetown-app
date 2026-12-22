// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// CapeTown service worker: content-free push wake-ups and app shell caching.
const SHELL = 'capetown-shell-v3';
const BADGE = 'capetown-badge';
const SHARE = 'capetown-share';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== BADGE && k !== SHARE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === self.location.origin && url.pathname === '/share-target') return e.respondWith(takeShare(e.request));
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Network first so new builds are picked up; fall back to the cached shell offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && (url.pathname === '/' || url.pathname.startsWith('/assets/'))) {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/'))),
  );
});

// "Share to CapeTown" from another app (the installed app is in the system share menu on Android, Windows and
// ChromeOS). What was shared is taken here, on the device: it is not sent anywhere and is not put in the address.
// It waits in a local cache only until the app picks it up, which empties the cache.
async function takeShare(request) {
  try {
    const form = await request.formData();
    await caches.delete(SHARE);
    const cache = await caches.open(SHARE);
    const files = form.getAll('files').filter((f) => f && typeof f !== 'string' && f.size > 0).slice(0, 10);
    const meta = { at: Date.now(), title: String(form.get('title') ?? ''), text: String(form.get('text') ?? ''), url: String(form.get('url') ?? ''), files: files.map((f) => ({ name: f.name || 'file', type: f.type || 'application/octet-stream' })) };
    for (const [i, f] of files.entries()) await cache.put(`/share/file/${i}`, new Response(f));
    await cache.put('/share/meta', new Response(JSON.stringify(meta)));
  } catch {}
  return Response.redirect('/?share=1', 303);
}

// The push payload never contains message content. Show a generic notice unless the app is focused.
// iOS revokes the subscription if a push shows no notification, so there it is always shown.
const IOS = /iPhone|iPad|iPod/.test(self.navigator.userAgent) || (/Macintosh/.test(self.navigator.userAgent) && self.navigator.maxTouchPoints > 1);
self.addEventListener('push', (e) => {
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      // With the app closed nothing can be decrypted here, so the icon's number goes up by one per wake-up.
      // The app writes the exact count (kept on this device only) whenever it runs.
      let kind = 'activity';
      try { kind = e.data?.json()?.t ?? 'activity'; } catch {}
      if (kind !== 'reminder' && !clients.length && self.navigator.setAppBadge) {
        try {
          const cache = await caches.open(BADGE);
          const n = Number(await (await cache.match('/n'))?.text() ?? 0) + 1;
          await cache.put('/n', new Response(String(n)));
          await self.navigator.setAppBadge(n);
        } catch {}
      }
      // Asked for in Settings: shown even while the app is open, so the person sees and hears what a notification is like.
      if (kind === 'test') return self.registration.showNotification('CapeTown', { body: 'Test notification. Notifications work on this device.', tag: 'capetown-test', renotify: true, icon: '/icon-192.png' });
      if (!IOS && clients.some((c) => c.focused)) return;
      // A reminder the device asked for itself (a scheduled call or message). The server knows only the moment,
      // so the text names nothing.
      if (kind === 'reminder') return self.registration.showNotification('CapeTown', { body: 'Something you scheduled is due. Open CapeTown.', tag: 'capetown-reminder', renotify: true, icon: '/icon-192.png' });
      // One notice, replaced by the next. "renotify" makes each one sound and pop up again: without it a second
      // message while the first notice was still in the list arrived silently.
      return self.registration.showNotification('CapeTown', { body: 'New activity', tag: 'capetown', renotify: true, icon: '/icon-192.png' });
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const c = clients[0];
      return c ? c.focus() : self.clients.openWindow('/');
    }),
  );
});
