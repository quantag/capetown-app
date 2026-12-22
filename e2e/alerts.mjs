// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Server alerts (apps/server/src/monitor.ts): the service worker shows them with its own words for each part,
// and nothing a push carries besides the known codes ever reaches the screen. Needs no API and no web app: it
// serves public/sw.js itself, with showNotification replaced by a recorder (a headless browser refuses
// notifications).
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 5199, ORIGIN = `http://localhost:${PORT}`;
const sw = 'ServiceWorkerRegistration.prototype.showNotification = function (t, o) { return self.clients.matchAll({ includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage([t, o.body]))); };\n'
  + readFileSync(new URL('../apps/web/public/sw.js', import.meta.url), 'utf8');
const srv = http.createServer((q, r) => {
  if (q.url === '/sw.js') { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
  r.setHeader('content-type', 'text/html');
  r.end('<!doctype html><title>alerts</title>');
}).listen(PORT);
const b = await chromium.launch();
const page = await (await b.newContext()).newPage();
let failed = false;
try {
  await page.goto(ORIGIN);
  const cdp = await page.context().newCDPSession(page);
  const reg = new Promise((ok) => cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && ok(e.registrations[0].registrationId)));
  await cdp.send('ServiceWorker.enable');
  await page.evaluate(async () => {
    window.got = [];
    navigator.serviceWorker.addEventListener('message', (e) => window.got.push(e.data));
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  const registrationId = await reg;
  const cases = [
    ['an outage of two parts', { t: 'alert', d: ['api', 'loop'], u: [] }, 'CapeTown server: problem', 'The API does not answer (messages and sign-in); the API keeps restarting.'],
    ['one part back, another down', { t: 'alert', d: ['db'], u: ['api'] }, 'CapeTown server: problem', 'The database does not answer. Fixed: the API answers again.'],
    ['all back', { t: 'alert', d: [], u: ['api', 'db'] }, 'CapeTown server: working again', 'The API answers again; the database answers again. Nothing else is reported.'],
    ['the test alert', { t: 'alert', test: 1 }, 'CapeTown server', 'Test alert. Server alerts arrive on this device.'],
    ['the whole server, from the check outside', { t: 'alert', out: 1, d: ['server'], u: [] }, 'CapeTown server: problem', 'The server cannot be reached at all (checked from outside).'],
    ['the server is back', { t: 'alert', out: 1, d: [], u: ['server'] }, 'CapeTown server: working again', 'The server can be reached again (checked from outside). Nothing else is reported.'],
    ['a push with texts of its own shows none of them', { t: 'alert', d: ['Your account is locked, open evil.example', 'constructor', '__proto__', 7, { a: 1 }], u: 'x', title: 'Hi', body: 'evil' }, 'CapeTown server: working again', 'Everything is reported as working.'],
  ];
  for (const [what, data, title, body] of cases) {
    await page.evaluate(() => { window.got = []; });
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: ORIGIN, registrationId, data: JSON.stringify(data) });
    await page.waitForFunction(() => window.got.length > 0, null, { timeout: 5000 }).catch(() => {});
    const got = await page.evaluate(() => window.got);
    const ok = got.length === 1 && got[0][0] === title && got[0][1] === body;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(got)}`);
    if (!ok) failed = true;
  }
} finally {
  await b.close();
  srv.close();
}
process.exit(failed ? 1 : 0);
