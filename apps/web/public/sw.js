// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// GateCape service worker: content-free push wake-ups and app shell caching.
const SHELL = 'capetown-shell-v7';
const BADGE = 'capetown-badge';
const SHARE = 'capetown-share';
// The language packs of the translator (src/lib/translate/engine.ts): large, and the same in every version of the app.
const PACKS = 'capetown-translate';
// What the Cars tool needs to name a car in a photo (src/lib/cars/eye.ts): large too, and the same in every version.
const CARS = 'capetown-cars';
// The depth model of PhotoEdit (src/lib/photoedit/depth.ts): the same.
const DEPTH = 'capetown-depth';
// The model that names a dish on a photo in Food (src/lib/food/photo.ts): 21 MB, fetched once.
const FOOD = 'capetown-food';

self.addEventListener('install', (e) => {
  // The page itself must be there; a missing picture must never keep the service worker (and so notifications) from installing.
  e.waitUntil(caches.open(SHELL)
    .then((c) => c.addAll(['/', '/manifest.webmanifest']).then(() => Promise.allSettled(['/icon.svg', '/icon-192.png', '/appicon/badge-96.png'].map((u) => c.add(u)))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== BADGE && k !== SHARE && k !== PACKS && k !== CARS && k !== DEPTH && k !== FOOD).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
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
        // A file of an older build that is gone is answered with the home page: that must not be kept as the file.
        const page = (res.headers.get('content-type') ?? '').startsWith('text/html');
        if (res.ok && (url.pathname === '/' || (url.pathname.startsWith('/assets/') && !page))) {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/'))),
  );
});

// "Share to GateCape" from another app (the installed app is in the system share menu on Android, Windows and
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

// Server alerts for the support account (apps/server/src/monitor.ts; "server" and "watch" come from the check
// outside the server). The push names parts of the service by code only; every word shown comes from this list,
// so a push can never put a text of its own on the screen. Each part: what is wrong, and what it says when fixed.
const ALERT_PARTS = {
  api: ['the API does not answer (messages and sign-in)', 'the API answers again'],
  loop: ['the API keeps restarting', 'the API no longer restarts'],
  gate: ['the API cannot be reached from the internet', 'the API can be reached from the internet again'],
  site: ['the website does not open', 'the website opens again'],
  db: ['the database does not answer', 'the database answers again'],
  redis: ['Redis does not answer (live delivery)', 'Redis answers again'],
  calls: ['calls do not work (LiveKit)', 'calls work again'],
  disk: ['the disk is almost full', 'the disk has room again'],
  cert: ['a certificate is about to run out or is not valid', 'the certificates are fine again'],
  mirror: ['the copy of the files on the second server is not kept up', 'the copy of the files on the second server is kept up again'],
  server: ['the server cannot be reached at all (checked from outside)', 'the server can be reached again (checked from outside)'],
  watch: ['the monitor on the server is not running (checked from outside)', 'the monitor on the server runs again'],
};
function alertNotice(data) {
  const texts = (list, i) => (Array.isArray(list) ? list : []).filter((c) => typeof c === 'string' && Object.hasOwn(ALERT_PARTS, c)).map((c) => ALERT_PARTS[c][i]);
  const sentence = (list) => { const t = list.join('; '); return t.charAt(0).toUpperCase() + t.slice(1) + '.'; };
  // What the check from outside reports does not replace what the monitor on the server reported, and the other way round.
  const options = { tag: data.out ? 'capetown-server-outside' : 'capetown-server', renotify: true, requireInteraction: true, icon: '/icon-192.png', badge: '/appicon/badge-96.png' };
  if (data.test) return ['GateCape server', { ...options, tag: 'capetown-server-test', body: 'Test alert. Server alerts arrive on this device.' }];
  if (Number.isSafeInteger(data.attack) && data.attack > 0) return ['GateCape server: attack', { ...options, tag: 'capetown-server-attack', body: `${data.attack.toLocaleString('en')} requests were refused within an hour, far more than usual. Apps, Tools, Analytics, Attacks shows which.` }];
  if (Array.isArray(data.did)) {
    // Somebody restarted a node or the like from the app Server (apps/server/src/monitor.ts, actions). The words are here.
    const what = { restart: (n) => `${n} was restarted`, out: (n) => `${n} was taken out`, in: (n) => `${n} was put back`, count: (n) => `the number of nodes was changed to ${n}` };
    const one = (a) => (a && Object.hasOwn(what, a.do) && typeof a.to === 'string' && /^[a-z0-9][a-z0-9-]{0,20}$/.test(a.to) ? what[a.do](a.to) + (a.ok === true ? '' : ' (it did not work)') : null);
    const list = data.did.slice(0, 5).map(one).filter(Boolean), more = Number.isInteger(data.more) && data.more > 0 && data.more < 100 ? `, and ${data.more} more` : '';
    return ['GateCape server: done from the app', { ...options, tag: 'capetown-server-did', body: `${list.length ? sentence(list).slice(0, -1) : 'Something was changed'}${more}. If that was none of you, look at the server now.` }];
  }
  const down = texts(data.d, 0), up = texts(data.u, 1);
  if (!down.length) return ['GateCape server: working again', { ...options, body: up.length ? `${sentence(up)} Nothing else is reported.` : 'Everything is reported as working.' }];
  return ['GateCape server: problem', { ...options, body: `${sentence(down)}${up.length ? ` Fixed: ${up.join('; ')}.` : ''}` }];
}

// An alert of the Monitor (Apps, Tools; apps/server/src/watch.ts): a site or server that the person has our server
// watch stopped answering, answers again, or its certificate ends soon. The push brings the name of the site, which is
// shown only if it looks like one; every other word comes from here.
function siteNotice(data) {
  const h = typeof data.h === 'string' && /^[a-z0-9_.:[\]-]{1,260}$/i.test(data.h) ? data.h : null, name = h ?? 'One of your sites or servers';
  const n = Number.isInteger(data.n) && data.n >= 0 && data.n < 100 ? data.n : null;
  const body = data.s === 'up' ? `${name} answers again.`
    : data.s === 'cert' ? `The certificate of ${h ?? 'one of your sites'} ends ${n === null ? 'soon' : n === 0 ? 'today' : `in ${n} ${n === 1 ? 'day' : 'days'}`}.`
    : `${name} does not answer.`;
  return ['GateCape Monitor', { body, tag: `capetown-site-${h ?? ''}`, renotify: true, requireInteraction: data.s !== 'up', icon: '/icon-192.png', badge: '/appicon/badge-96.png' }];
}

// A server that reports by itself (apps/server/src/beat.ts) stopped doing so, or does again. The push brings the
// label the person gave it, shown only if it is plain: letters, digits, spaces and . - _.
function beatNotice(data) {
  const l = typeof data.l === 'string' && /^[\p{L}\p{N} ._-]{1,40}$/u.test(data.l) && data.l.trim() ? data.l.trim() : null, name = l ?? 'One of your servers';
  const body = data.s === 'up' ? `${name} reports again.` : `${name} stopped reporting. It may be down, or cut off from the internet.`;
  return ['GateCape Monitor', { body, tag: `capetown-beat-${l ?? ''}`, renotify: true, requireInteraction: data.s !== 'up', icon: '/icon-192.png', badge: '/appicon/badge-96.png' }];
}

self.addEventListener('push', (e) => {
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      // With the app closed nothing can be decrypted here, so the icon's number goes up by one per wake-up.
      // The app writes the exact count (kept on this device only) whenever it runs.
      let data = {};
      try { data = e.data?.json() ?? {}; } catch {}
      if (!data || typeof data !== 'object') data = {};
      const kind = typeof data.t === 'string' ? data.t : 'activity';
      // A server alert is shown always, also while the app is open, and stays until it is dismissed.
      if (kind === 'alert') return self.registration.showNotification(...alertNotice(data));
      // Asked for by the person, one site at a time: shown always, as a server alert is.
      if (kind === 'site') return self.registration.showNotification(...siteNotice(data));
      if (kind === 'beat') return self.registration.showNotification(...beatNotice(data));
      if (kind !== 'reminder' && !clients.length && self.navigator.setAppBadge) {
        try {
          const cache = await caches.open(BADGE);
          const n = Number(await (await cache.match('/n'))?.text() ?? 0) + 1;
          await cache.put('/n', new Response(String(n)));
          await self.navigator.setAppBadge(n);
        } catch {}
      }
      // Asked for in Settings: shown even while the app is open, so the person sees and hears what a notification is like.
      if (kind === 'test') return self.registration.showNotification('GateCape', { body: 'Test notification. Notifications work on this device.', tag: 'capetown-test', renotify: true, icon: '/icon-192.png', badge: '/appicon/badge-96.png' });
      if (!IOS && clients.some((c) => c.focused)) return;
      // A reminder the device asked for itself (a scheduled call or message). The server knows only the moment,
      // so the text names nothing.
      if (kind === 'reminder') return self.registration.showNotification('GateCape', { body: 'Something you scheduled is due. Open GateCape.', tag: 'capetown-reminder', renotify: true, icon: '/icon-192.png', badge: '/appicon/badge-96.png' });
      // One notice, replaced by the next. "renotify" makes each one sound and pop up again: without it a second
      // message while the first notice was still in the list arrived silently.
      return self.registration.showNotification('GateCape', { body: 'New activity', tag: 'capetown', renotify: true, icon: '/icon-192.png', badge: '/appicon/badge-96.png' });
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const c = clients[0];
      return c ? c.focus() : self.clients.openWindow('/app');
    }),
  );
});
