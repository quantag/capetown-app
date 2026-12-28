// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Server alerts (apps/server/src/monitor.ts) and the alerts of the Monitor in Tools (watch.ts): the service worker
// shows them with its own words for each part,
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
    ['an outage of two parts', { t: 'alert', d: ['api', 'loop'], u: [] }, 'GateCape server: problem', 'The API does not answer (messages and sign-in); the API keeps restarting.'],
    ['one part back, another down', { t: 'alert', d: ['db'], u: ['api'] }, 'GateCape server: problem', 'The database does not answer. Fixed: the API answers again.'],
    ['all back', { t: 'alert', d: [], u: ['api', 'db'] }, 'GateCape server: working again', 'The API answers again; the database answers again. Nothing else is reported.'],
    ['the test alert', { t: 'alert', test: 1 }, 'GateCape server', 'Test alert. Server alerts arrive on this device.'],
    ['the whole server, from the check outside', { t: 'alert', out: 1, d: ['server'], u: [] }, 'GateCape server: problem', 'The server cannot be reached at all (checked from outside).'],
    ['the server is back', { t: 'alert', out: 1, d: [], u: ['server'] }, 'GateCape server: working again', 'The server can be reached again (checked from outside). Nothing else is reported.'],
    ['many refused requests', { t: 'alert', attack: 12345 }, 'GateCape server: attack', '12,345 requests were refused within an hour, far more than usual. Apps, Tools, Analytics, Attacks shows which.'],
    ['words in place of the number are not shown', { t: 'alert', attack: 'evil', d: [], u: [] }, 'GateCape server: working again', 'Everything is reported as working.'],
    ['the Monitor: a site of the person does not answer', { t: 'site', h: 'shop.example.com', s: 'down' }, 'GateCape Monitor', 'shop.example.com does not answer.'],
    ['the Monitor: it answers again', { t: 'site', h: 'shop.example.com:8443', s: 'up' }, 'GateCape Monitor', 'shop.example.com:8443 answers again.'],
    ['the Monitor: a certificate ends soon', { t: 'site', h: 'shop.example.com', s: 'cert', n: 3 }, 'GateCape Monitor', 'The certificate of shop.example.com ends in 3 days.'],
    ['the Monitor: words in place of a name are not shown', { t: 'site', h: 'Your account is locked, open evil.example', s: 'down', n: 'now', title: 'Hi', body: 'evil' }, 'GateCape Monitor', 'One of your sites or servers does not answer.'],
    ['the Monitor: a server stopped reporting', { t: 'beat', l: 'Db server 2', s: 'down' }, 'GateCape Monitor', 'Db server 2 stopped reporting. It may be down, or cut off from the internet.'],
    ['the Monitor: it reports again', { t: 'beat', l: 'Db server 2', s: 'up' }, 'GateCape Monitor', 'Db server 2 reports again.'],
    ['the Monitor: a label that is more than a name is not shown', { t: 'beat', l: 'Your account is locked: open evil.example/x', s: 'down', body: 'evil' }, 'GateCape Monitor', 'One of your servers stopped reporting. It may be down, or cut off from the internet.'],
    ['a push with texts of its own shows none of them', { t: 'alert', d: ['Your account is locked, open evil.example', 'constructor', '__proto__', 7, { a: 1 }], u: 'x', title: 'Hi', body: 'evil' }, 'GateCape server: working again', 'Everything is reported as working.'],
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
