// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The old address (lib/place.ts): its home page says that CapeTown has moved, and with nothing of this person there
// the messenger, an invitation and the games are sent to their new place. Whoever has an account or saved
// games there stays, with a line over the chats, and so do the installed app and the Windows program.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const DEV = 'http://localhost:5173';
const OLD = 'https://capetown-app.site', NEW = 'https://getcapetown.app', INFO = 'https://getcapetown.com';
let failed = false;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`); if (!ok) failed = true; };
const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] });
async function visitor(init) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 }, serviceWorkers: 'block' });
  await ctx.route(`${OLD}/**`, async (r) => {
    try { await r.fulfill({ response: await r.fetch({ url: r.request().url().replace(OLD, DEV), maxRetries: 3 }) }); } catch { await r.abort().catch(() => {}); }
  });
  // The new addresses only have to be reached here.
  for (const o of [NEW, INFO]) await ctx.route(`${o}/**`, (r) => r.fulfill({ contentType: 'text/html', body: '<title>arrived</title>' }));
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage(); p.setDefaultTimeout(30000);
  return p;
}
const lands = async (from, to) => {
  const p = await visitor(); await p.goto(OLD + from).catch(() => {});
  await p.waitForURL((u) => u.origin !== OLD).catch(() => {});
  check(`${from} goes to ${to}`, p.url() === to, p.url()); await p.context().close();
};
try {
  const id = '3f2b8c1e-6a4d-4e0b-9c57-1d2e3f4a5b6c', code = 'A'.repeat(32);
  const v = await visitor();
  await v.goto(`${OLD}/`); await v.waitForSelector('.movedpage h1');
  check('the old home page says that CapeTown has moved', (await v.textContent('.movedpage h1')) === 'CapeTown has moved' && await v.getAttribute('a[data-to=app]', 'href') === `${NEW}/` && await v.getAttribute('a[data-to=info]', 'href') === `${INFO}/`);
  check('with nothing of an old account for a visitor', await v.locator('button[name=movedback], input[type=email]').count() === 0);
  check('both addresses in the text are links', (await v.locator('.movedpage p a').evaluateAll((l) => l.map((x) => x.href).join())) === `${NEW}/,${INFO}/`);
  await v.waitForTimeout(1500); check('and it stays there', v.url() === `${OLD}/`, v.url());
  await v.click('a[data-to=app]'); await v.waitForURL(`${NEW}/`); await v.context().close();
  await lands('/app', `${NEW}/`);
  await lands(`/?i=${id}&g=chess#k=${code}`, `${NEW}/?i=${id}&g=chess#k=${code}`);
  await lands('/games/chess/', `${INFO}/games/chess/`);

  const p = await visitor();
  await p.goto(`${OLD}/app#stay`); await p.fill('input[type=email]', `old${Date.now()}@x.dev`);
  await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome');
  if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  check('#stay keeps the tab at the old address', p.url().startsWith(OLD));
  const q = await p.context().newPage(); q.setDefaultTimeout(30000); // a new tab: nothing but the account keeps it there
  await q.goto(`${OLD}/app`); await q.waitForSelector('.sidebar');
  check('with an account the messenger stays', q.url() === `${OLD}/app`, q.url());
  await q.click('button[name=movedbar]'); await q.waitForSelector('.movedsteps');
  check('a line over the chats shows the steps', /Also copy my old messages/.test(await q.textContent('.movedsteps')));
  await q.goto(`${OLD}/`); await q.click('button[name=movedback]'); await q.waitForSelector('.sidebar');
  check('and the old home page leads to the chats that are still there', q.url() === `${OLD}/app` && await q.locator('.aboutover').count() === 0, q.url());
  await q.goto(`${OLD}/games/chess/`); await q.waitForURL(`${INFO}/games/chess/`);
  check('games with nothing saved go on', true);
  await q.evaluate(() => 0);
  const g = await p.context().newPage(); await g.goto(`${OLD}/app`); await g.evaluate(() => new Promise((ok) => { const r = indexedDB.open('capetown-games', 2); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('secure'); r.result.createObjectStore('messages', { keyPath: 'id' }).createIndex('conv', 'conv'); r.result.createObjectStore('files', { keyPath: 'id' }); }; r.onsuccess = () => { r.result.close(); ok(); }; }));
  await g.goto(`${OLD}/games/`); await g.waitForSelector('a.gplay'); await g.waitForTimeout(500);
  check('saved games stay with their address', g.url() === `${OLD}/games/`, g.url());

  const w = await visitor(() => { window.capetownApp = { platform: 'windows', version: '1.1.1' }; });
  await w.goto(`${OLD}/app`); await w.waitForSelector('input[type=email]'); await w.waitForTimeout(500);
  check('the Windows program stays, signed out too', w.url() === `${OLD}/app`, w.url());
} catch (e) { console.log(String(e?.stack ?? e).slice(0, 1200)); failed = true; }
await b.close();
console.log(failed ? 'OLD-SITE FAILED' : 'OLD-SITE PASSED');
process.exit(failed ? 1 : 0);
