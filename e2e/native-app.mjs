// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The page inside the iPhone app (apps/ios). The app tells the page it is there (window.capetownApp) and answers
// Google's sign-in (calls, notices and sharing: native-calls.mjs) through window.webkit.messageHandlers.capetown. This test plays the app's part
// in a browser: the page must open on the sign-in form, show its own Google button instead of Google's, ask the
// app with the server's iOS client ID, and send the token it gets back to the server. In a plain browser, and in
// an app that has no such channel, nothing changes.
// Needs the API started with GOOGLE_IOS_CLIENT_ID (e2e/run-all.sh sets it).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const b = await chromium.launch();
const errors = [];
const s = Date.now();
const check = (what, ok) => { if (!ok) throw new Error(what); };
try {
  const config = await (await fetch(`${API}/config`)).json();
  const ios = config.googleIosClientId;
  check(`the server does not name its iOS client: ${JSON.stringify(ios)}`, /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(ios ?? ''));

  // A plain browser: the visitors' home page with Google's own button, and no button of ours.
  {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p.goto(URL);
    await p.waitForSelector('.landing .card.login .gbtn');
    check('a browser shows the app\'s Google button', (await p.locator('.gnative').count()) === 0);
    await p.context().close();
  }

  // An older build of the app: it says it is the app but cannot be asked for anything. Google's button stays.
  {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } });
    await c.addInitScript(() => { Object.defineProperty(window, 'capetownApp', { value: Object.freeze({ platform: 'ios', version: '1.0.0' }) }); });
    const p = await c.newPage();
    await p.goto(URL);
    await p.waitForSelector('.card.login .gbtn');
    check('the app without a channel shows the home page', (await p.locator('.landing').count()) === 0);
    check('the app without a channel shows our Google button', (await p.locator('.gnative').count()) === 0);
    await c.close();
  }

  // The app as it is now.
  {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } });
    await c.addInitScript(() => {
      Object.defineProperty(window, 'capetownApp', { value: Object.freeze({ platform: 'ios', version: '1.1.0' }) });
      window.__asked = [];
      window.__answer = () => ({ cancelled: true });
      window.webkit = { messageHandlers: { capetown: { postMessage: async (m) => { if (m.t === 'hello') return { platform: 'ios', version: '1.1.0', can: ['google'] }; window.__asked.push(m); return window.__answer(); } } } };
    });
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    const google = [], sent = [];
    p.on('request', (r) => {
      if (/accounts\.google\.com/.test(r.url())) google.push(r.url());
      if (r.method() === 'POST' && /\/auth\/google$/.test(r.url())) sent.push(r.postDataJSON());
    });
    await p.goto(URL);
    await p.waitForSelector('.card.login .gnative');
    check('the app opens on the home page', (await p.locator('.landing').count()) === 0);
    check('Google\'s own button is there too', (await p.locator('.gbtn').count()) === 0);
    check(`the button reads: ${await p.textContent('.gnative')}`, (await p.textContent('.gnative')).trim() === 'Continue with Google');
    const box = await p.locator('.gnative').boundingBox();
    check(`the button is ${box.height}px high`, box.height >= 44);

    // The person closes the sheet: nothing is sent and nothing is said.
    await p.click('.gnative');
    await p.waitForFunction(() => window.__asked.length === 1);
    const asked = await p.evaluate(() => window.__asked[0]);
    check(`asked the app for ${JSON.stringify(asked)}`, asked.t === 'google' && asked.clientId === ios && Object.keys(asked).length === 2);
    await p.waitForFunction(() => !document.querySelector('.gnative').disabled);
    check('a closed sheet shows an error', (await p.locator('.card.login .error').count()) === 0);
    check('a closed sheet sent something to the server', sent.length === 0);

    // The app could not finish: its words are shown.
    await p.evaluate(() => { window.__answer = () => { throw new Error('Google did not complete the sign-in. Check the connection and try again.'); }; });
    await p.click('.gnative');
    await p.waitForSelector('.card.login .error');
    check(`error text: ${await p.textContent('.card.login .error')}`, /Check the connection/.test(await p.textContent('.card.login .error')));
    check('a failed sheet sent something to the server', sent.length === 0);

    // A token comes back: it goes to the server as it is. This one is not Google's, so the server refuses it.
    await p.evaluate(() => { window.__answer = () => ({ credential: 'not.a.token' }); });
    await p.click('.gnative');
    await p.waitForFunction(() => window.__asked.length === 3);
    for (let i = 0; i < 50 && sent.length === 0; i++) await p.waitForTimeout(100);
    check(`sent to the server: ${JSON.stringify(sent)}`, sent.length === 1 && sent[0].credential === 'not.a.token');
    await p.waitForSelector('.card.login .error');
    check('a refused token signed somebody in', (await p.locator('.card.login').count()) === 1);
    check(`Google's own code was loaded: ${google}`, google.length === 0);
    await p.screenshot({ path: '/tmp/e2e/native-app-sign-in.png' });
    await c.close();
  }
  if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
  console.log(`PASS native-app (${((Date.now() - s) / 1000).toFixed(1)}s)`);
} catch (e) {
  console.error('FAIL native-app:', e.message);
  process.exitCode = 1;
} finally {
  await b.close();
}
