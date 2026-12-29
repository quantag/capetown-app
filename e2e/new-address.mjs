// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// gatecape.app shows the messenger at every address, with no home page, and signs in; the information site
// gatecape.com may ask the server for the games' public numbers and nothing else; the passkey rules of both.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const DEV = 'http://localhost:5173', API = 'http://localhost:8080';
const APP = 'https://gatecape.app', INFO = 'https://gatecape.com';
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };

// The browser believes it is at the real address; the files come from the web app running here.
// (A page of an https address may otherwise not call a server on this computer.)
const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] });
const ctx = await b.newContext({ viewport: { width: 1000, height: 760 }, serviceWorkers: 'block' });
await ctx.route(`${APP}/**`, async (r) => {
  try { await r.fulfill({ response: await r.fetch({ url: r.request().url().replace(APP, DEV), maxRetries: 3 }) }); } catch { await r.abort().catch(() => {}); }
});
const errors = [];
try {
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => { if (!/WebSocket/.test(e.message)) errors.push(e.message); });
  await p.goto(`${APP}/`);
  await p.waitForSelector('input[type=email]');
  check('the root is the messenger: sign-in, no home page', (await p.locator('.lhero, .lfoot').count()) === 0 && (await p.getAttribute('html', 'class') ?? '').includes('known'));
  check('the address stays short', p.url() === `${APP}/`);
  await p.fill('input[type=email]', `newaddr${Date.now()}@x.dev`);
  await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome');
  if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  check('signed in at the new address', p.url().startsWith(`${APP}/`) && !p.url().includes('/app'));
  await p.goto(`${APP}/app`);
  await p.waitForSelector('.sidebar');
  check('/app is the messenger too', true);
  await p.click('button[title="Menu"], button[aria-label="Menu"]');
  check('on a computer Install is in the menu, not over the chats', await p.locator('button[name=menuinstall]').count() === 1 && await p.locator('.installbar').count() === 0);
  await p.keyboard.press('Escape');
  check('no page errors', errors.length === 0);
  if (errors.length) console.log(errors);

  const allowed = async (origin, path, method = 'GET') => {
    const r = await fetch(API + path, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': method } });
    return r.headers.get('access-control-allow-origin') === origin;
  };
  check('the messenger may call everything', await allowed(APP, '/me') && await allowed(APP, '/fame/public') && await allowed(DEV, '/me'));
  check('the information site: tables and play counts', await allowed(INFO, '/fame/public') && await allowed(INFO, '/plays', 'POST') && await allowed(INFO, '/visit', 'POST') && await allowed(INFO, '/favorites'));
  const closed = await Promise.all(['/me', '/me/favorites', '/config', '/auth/passkey/login/options', '/fame/public/../me', '/fame', '/plays/'].map((x) => allowed(INFO, x)));
  check('the information site: nothing else', closed.every((x) => !x));
  check('strangers: nothing', !(await allowed('https://example.com', '/fame/public')) && !(await allowed('https://www.gatecape.com', '/plays')));

  // The browser compares this list with its own address; an extra entry would hand the passkeys to another site.
  const list = JSON.parse(readFileSync(new URL('../apps/web/public/.well-known/webauthn', import.meta.url), 'utf8'));
  // The old address is there for the Vault's passkey, which belongs to the new one (lib/vault/face.ts); an information site never.
  check('passkeys: only the messenger is named', JSON.stringify(list) === JSON.stringify({ origins: [APP, 'https://getcapetown.app', 'https://capetown-app.site'] }));
} catch (e) { console.log('FAIL', e.message); failed = true; }
await b.close();
process.exit(failed ? 1 : 0);
