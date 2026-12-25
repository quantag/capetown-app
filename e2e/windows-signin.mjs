// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Signing in to the Windows program through the browser (apps/windows, lib/windowsSignIn.ts). This test plays the
// program: it says it is there, takes the window the page opens as the program does, listens on 127.0.0.1, and hands
// the answer back. The page in the browser signs in with the test login and must keep nothing for itself.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const check = (what, ok) => { if (!ok) throw new Error(what); };
const mail = `winsignin${Date.now()}@test.dev`;
let server;
try {
  const secret = randomBytes(32).toString('base64url');
  const answers = [];
  server = createServer((q, r) => {
    const m = /^\/([\w-]+)\?d=([\w-]{100,2000})$/.exec(q.url);
    if (!m || m[1] !== secret) { r.writeHead(404).end(); return; }
    answers.push(m[2]);
    r.writeHead(302, { location: `${URL}/windows-signin/#done` }).end();
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port;

  const app = await b.newContext({ viewport: { width: 1100, height: 760 } });
  await app.addInitScript(() => {
    Object.defineProperty(window, 'capetownApp', { value: Object.freeze({ platform: 'windows', version: '1.1.0' }) });
    window.chrome = { ...(window.chrome ?? {}), webview: {} };
    window.__opened = [];
    window.open = (u, _t, f) => { window.__opened.push([String(u), f]); return null; };
  });
  const p = await app.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${URL}/app`);
  await p.waitForSelector('.card.login .gnative:not([disabled])');
  check('Google\'s own button is shown in the program', (await p.locator('.gbtn').count()) === 0);
  await p.click('.gnative');
  const [address, features] = await p.evaluate(() => window.__opened[0]);
  check(`the page opened ${address}`, /\/windows-signin\/#k=[\w-]{87}$/.test(address) && features === 'noopener');

  // An answer that was not made for this page is refused, and the person can go on.
  const give = (m) => p.evaluate((d) => window.dispatchEvent(new CustomEvent('capetown-signin', { detail: d })), m);
  await give('A'.repeat(200));
  await p.waitForSelector('.card.login .error');
  check('a made-up answer signed in', (await p.locator('.card.login').count()) === 1);
  await p.click('.gnative');
  check('the error stays after another try', (await p.locator('.card.login .error').count()) === 0);
  await p.waitForSelector('button[name=signinhere]');

  // The person's browser.
  const own = await b.newContext({ viewport: { width: 1100, height: 760 } });
  const w = await own.newPage();
  w.on('pageerror', (e) => errors.push(e.message));
  await w.goto(`${URL}/windows-signin/`);
  await w.waitForSelector('text=Start in the app');
  await w.goto('about:blank');
  await w.goto(`${address}&to=${port}.${secret}`);
  await w.waitForSelector('.card.login input[type=email]');
  check('no warning about the address', /Never send its address/.test(await w.textContent('.card.login')));
  check('the key stays in the address bar', !(await w.evaluate(() => location.href)).includes('#'));
  if (process.env.SHOT) await w.screenshot({ path: process.env.SHOT });
  await w.fill('input[type=email]', mail);
  await w.click('.devlogin button');
  await w.waitForSelector('text=You are signed in');
  check(`${answers.length} answers`, answers.length === 1);
  const kept = await w.evaluate(async () => ({ local: localStorage.length, dbs: (await indexedDB.databases()).length }));
  check(`the browser kept something: ${JSON.stringify(kept)}`, kept.local === 0 && kept.dbs === 0);

  // Back in the program: signed in with that account.
  await give(answers[0]);
  await p.waitForSelector('.card.login', { state: 'detached' });
  await p.waitForSelector('.welcome');
  if (process.env.SHOT2) await p.screenshot({ path: process.env.SHOT2 });

  // The same account once it is protected by a passkey: the second step happens in the browser too.
  const virtual = async (page) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    return { cdp, authenticatorId };
  };
  const mine = await virtual(p);
  await p.click('.welcome button:has-text("Continue")');
  await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")');
  await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("Passkeys")');
  await p.fill('input[name=passkeyname]', 'Test laptop');
  await p.click('.passkeys button:has-text("Add a passkey")');
  await p.click('.modal.confirm button:has-text("Continue")');
  await p.waitForSelector('.codelist');
  const { credentials } = await mine.cdp.send('WebAuthn.getCredentials', { authenticatorId: mine.authenticatorId });
  const theirs = await virtual(w);
  await theirs.cdp.send('WebAuthn.addCredential', { authenticatorId: theirs.authenticatorId, credential: credentials[0] });

  const again = await b.newContext({ viewport: { width: 1100, height: 760 } });
  await again.addInitScript(() => { window.capetownApp = { platform: 'windows', version: '1.1.0' }; window.chrome = { webview: {} }; window.open = (u) => { window.__opened = String(u); return null; }; });
  const q = await again.newPage();
  await q.goto(`${URL}/app`);
  await q.click('.gnative:not([disabled])');
  await w.goto('about:blank');
  await w.goto(`${await q.evaluate(() => window.__opened)}&to=${port}.${secret}`);
  await w.fill('input[type=email]', mail);
  await w.click('.devlogin button');
  await w.waitForSelector('h1:has-text("One more step")');
  check('an answer before the passkey', answers.length === 1);
  await w.click('button:has-text("Continue with passkey")');
  await w.waitForSelector('text=You are signed in');
  // The first window's answer is worthless to this one: each page has its own key.
  const giveQ = (m) => q.evaluate((d) => window.dispatchEvent(new CustomEvent('capetown-signin', { detail: d })), m);
  await giveQ(answers[0]);
  await q.waitForSelector('.card.login .error');
  await giveQ(answers[1]);
  await q.waitForSelector('text=Link to my other device');

  // "Sign in here" brings back Google's own button.
  const c = await b.newContext();
  await c.addInitScript(() => { window.capetownApp = { platform: 'windows', version: '1.1.0' }; window.chrome = { webview: {} }; window.open = () => null; });
  const h = await c.newPage();
  await h.goto(`${URL}/app`);
  await h.click('.gnative:not([disabled])');
  await h.click('button[name=signinhere]');
  await h.waitForSelector('.gbtn', { state: 'attached' });
  check('both ways at once', (await h.locator('.gnative').count()) === 0);
  check(`page errors: ${errors.join('; ')}`, errors.length === 0);
  console.log('PASS windows-signin');
} catch (e) {
  console.log('FAIL', e.message, errors.join('; '));
  process.exitCode = 1;
} finally {
  server?.close();
  await b.close();
}
