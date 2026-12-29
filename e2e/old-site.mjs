// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The old address (lib/place.ts) is closed: every browser is sent on, the home page and the games to gatecape.com, the
// messenger and an invitation to getcapetown.app, where the chats of who came this way are. From there a browser with no
// account goes on to gatecape.app; one with an account keeps its chats, with the steps over them. Nothing stored there is touched: /app#stay opens it, and the installed
// app and the Windows program stay.
import { settingsPage } from './ui.mjs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const DEV = 'http://localhost:5173';
const OLD = 'https://capetown-app.site', PAST = 'https://getcapetown.app', NEW = 'https://gatecape.app', INFO = 'https://gatecape.com';
let failed = false;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`); if (!ok) failed = true; };
const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] });
async function visitor(init) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 }, serviceWorkers: 'block' });
  for (const o of [OLD, PAST]) await ctx.route(`${o}/**`, async (r) => {
    try { await r.fulfill({ response: await r.fetch({ url: r.request().url().replace(o, DEV), maxRetries: 3 }) }); } catch { await r.abort().catch(() => {}); }
  });
  // The new addresses only have to be reached here.
  for (const o of [NEW, INFO]) await ctx.route(`${o}/**`, (r) => r.fulfill({ contentType: 'text/html', body: '<title>arrived</title>' }));
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage(); p.setDefaultTimeout(30000);
  return p;
}
// Over two redirects waitForURL gives up at the first page that leaves before it has loaded.
const arrive = async (p) => { for (let i = 0; i < 100 && ![NEW, INFO].includes(p.url().split('/').slice(0, 3).join('/')); i++) await p.waitForTimeout(200); };
const lands = async (from, to) => {
  const p = await visitor(); await p.goto((from.startsWith('http') ? '' : OLD) + from).catch(() => {});
  await arrive(p);
  check(`${from} goes to ${to}`, p.url() === to, p.url()); await p.context().close();
};
try {
  const id = '3f2b8c1e-6a4d-4e0b-9c57-1d2e3f4a5b6c', code = 'A'.repeat(32);
  await lands('/', `${INFO}/`);
  await lands('/app', `${NEW}/`);
  await lands(`/?i=${id}&g=chess#k=${code}`, `${NEW}/?i=${id}&g=chess#k=${code}`);
  await lands('/games/chess/', `${INFO}/apps/games/chess/`);
  await lands('/apps/games/chess/', `${NEW}/apps/games/chess/`);
  await lands(`${PAST}/`, `${NEW}/`);
  await lands(`${PAST}/profiles/nobody1`, `${NEW}/profiles/nobody1`);
  await lands(`${PAST}/?i=${id}#k=${code}`, `${NEW}/?i=${id}#k=${code}`);
  await lands(`${PAST}/games/fame/chess/`, `${INFO}/apps/games/fame/chess/`);

  const p = await visitor();
  await p.goto(`${OLD}/app#stay`); await p.fill('input[type=email]', `old${Date.now()}@x.dev`);
  await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome');
  if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  check('#stay keeps the tab at the old address', p.url().startsWith(OLD));
  const next = async (path, to) => {
    const t = await p.context().newPage(); t.setDefaultTimeout(30000); await t.goto(OLD + path).catch(() => {}); // a new tab, without #stay
    await arrive(t);
    check(`with an account too, ${path} goes to ${to}`, t.url() === to, t.url()); await t.close();
  };
  await next('/app', `${NEW}/`); // over getcapetown.app, where this browser has no account
  await next('/', `${INFO}/`);
  await next('/games/chess/', `${INFO}/apps/games/chess/`);
  const q = await p.context().newPage(); q.setDefaultTimeout(30000);
  await q.goto(`${OLD}/app#stay`); await q.waitForSelector('.sidebar');
  check('nothing was deleted: #stay opens the account that is still there', q.url().startsWith(`${OLD}/app`), q.url());
  check('nothing stands over the chats', !(await q.$('.installbar')));
  await settingsPage(q, 'GateCape is now at'); await q.waitForSelector('.movedsteps');
  check('Settings has the way to the new address', /Also copy my old messages/.test(await q.textContent('.movedsteps')));
  // The installed app: a window of its own, with the chats in it.
  const a = await p.context().newPage(); a.setDefaultTimeout(30000);
  await a.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (x) => (/standalone/.test(x) ? { matches: true, media: x, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(x)); });
  await a.goto(`${OLD}/`); await a.waitForSelector('.sidebar'); await a.waitForTimeout(500);
  check('the installed app stays, with its chats', a.url().startsWith(OLD), a.url());

  // getcapetown.app with an account: the chats stay, with the steps.
  const g = await visitor();
  await g.goto(`${PAST}/`); await arrive(g);
  await g.goto(`${PAST}/#stay`); await g.fill('input[type=email]', `past${Date.now()}@x.dev`);
  await g.click('.devlogin button:has-text("Sign in")'); await g.waitForSelector('.sidebar, .welcome');
  if (await g.$('.welcome')) await g.click('.welcome button:has-text("Continue")');
  await g.waitForSelector('.sidebar');
  const h = await g.context().newPage(); h.setDefaultTimeout(30000); await h.goto(`${PAST}/`);
  await h.waitForSelector('.sidebar'); await h.waitForTimeout(500);
  check('with an account getcapetown.app keeps the chats', h.url() === `${PAST}/` && !(await h.$('.installbar')), h.url());
  await settingsPage(h, 'GateCape is now at'); await h.waitForSelector('.movedsteps');
  check('without a Vault no word about it', !(await h.$('[data-movedvault]')) && (await h.getAttribute('.movedsteps a', 'href')) === `${NEW}/`);
  await h.close();

  const w = await visitor(() => { window.capetownApp = { platform: 'windows', version: '1.1.1' }; });
  await w.goto(`${OLD}/app`); await w.waitForSelector('input[type=email]'); await w.waitForTimeout(500);
  check('the Windows program stays, signed out too', w.url() === `${OLD}/app`, w.url());
} catch (e) { console.log(String(e?.stack ?? e).slice(0, 1200)); failed = true; }
await b.close();
console.log(failed ? 'OLD-SITE FAILED' : 'OLD-SITE PASSED');
process.exit(failed ? 1 : 0);
