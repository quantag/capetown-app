// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Install button: easy to find on the home page and in the messenger, tells the two Windows ways apart (from
// the browser, which keeps the chats of that browser, and the separate program, which starts empty), asks the
// browser when it is ready to install, and is gone inside the installed app and after installing.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const s = Date.now();
const check = (what, ok) => { if (!ok) throw new Error(what); console.log('ok  ', what); };
const offer = (p) => p.evaluate(() => {
  const e = new Event('beforeinstallprompt', { cancelable: true });
  e.prompt = async () => { window.__prompted = (window.__prompted ?? 0) + 1; };
  e.userChoice = Promise.resolve({ outcome: 'accepted' });
  window.dispatchEvent(e);
});
const page = async (opts, init) => {
  const c = await b.newContext(opts);
  if (init) await c.addInitScript(init);
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
};
const signIn = async (p, who) => {
  await p.fill('input[type=email]', `${who}${s}@x.com`); await p.click('text=Sign in');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
};
try {
  // A computer. The test browser calls itself Linux, which shares the Windows steps and the Windows window.
  const p = await page({ viewport: { width: 1280, height: 800 } });
  await p.goto(URL);
  await p.waitForSelector('.lhero .card.login');
  check('home page: Install button in the header', (await p.textContent('.lhead nav button[name=install]')) === 'Install app' && await p.isVisible('.lhead nav button[name=install]'));
  check('home page: Install button under the headline names the device', (await p.textContent('.lhero button[name=install]')) === 'Install on this computer');
  await p.click('.lhero button[name=install]');
  await p.waitForSelector('.instdlg .instway.first');
  const first = await p.textContent('.instdlg .instway.first'), second = await p.textContent('.instdlg .instway.second');
  check('way 1 is the browser, marked as recommended, and says it keeps what the browser has', /Way 1 · From your browser/.test(first) && /Recommended/.test(first) && /keeps the account, chats and keys/.test(first));
  check('way 2 is the program, and says it starts empty and is not signed', /Way 2 · Windows program/.test(second) && /shares nothing with your browser/.test(second) && /log in there once more/.test(second) && /not signed yet/.test(second));
  check('way 2 links to the release file', (await p.getAttribute('.instdlg .instway.second a.instget', 'href')) === 'https://github.com/quantag/capetown-app/releases/download/windows/CapeTown-Windows.zip');
  check('with no offer from the browser, way 1 shows the steps of this browser only', (await p.locator('.instdlg .instway.first li').count()) === 3 && /in Chrome/.test(first) && !/in Edge/.test(first) && !(await p.$('.instdlg button[name=installnow]')));
  await offer(p);
  await p.waitForSelector('.instdlg button[name=installnow]');
  check('with an offer, way 1 is one button and the steps are gone', (await p.locator('.instdlg .instway.first li').count()) === 0);
  await p.screenshot({ path: '/tmp/e2e/install-window-desktop.png' });
  await p.click('.instdlg button[name=installnow]');
  await p.waitForSelector('.instdlg .instok');
  check('the browser was asked once', (await p.evaluate(() => window.__prompted)) === 1);
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await p.click('.instdlg button[aria-label="Close"]');
  await p.waitForSelector('.lhead nav button[name=install]', { state: 'detached' });
  check('after installing, the buttons are gone from the page', !(await p.$('button[name=install]')) && (await p.locator('.lhead nav :text("Install")').count()) === 0);
  check('the Install section says so, and keeps the steps for other devices', /already installed on this device/.test(await p.textContent('.linst .linstok')) && (await p.locator('.linst .lway li').count()) >= 3);
  await p.reload(); await p.waitForSelector('.lhero .card.login');
  check('and stay away in this browser after a reload', !(await p.$('button[name=install]')));
  await offer(p);
  await p.waitForSelector('.lhead nav button[name=install]');
  check('a new offer from the browser (the app was removed) brings them back', true);
  await p.context().close();

  // Firefox has no install on a computer: no steps that cannot work, the program is still offered.
  const f = await page({ viewport: { width: 1280, height: 800 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0' });
  await f.goto(URL); await f.waitForSelector('.lhero .card.login');
  await f.click('.lhead nav button[name=install]');
  const ff = await f.textContent('.instdlg .instway.first');
  check('Firefox: way 1 says to open the site in Chrome or Edge', /cannot install a site as an app/.test(ff) && (await f.locator('.instdlg .instway.first li').count()) === 0 && await f.isVisible('.instdlg a.instget'));
  await f.context().close();

  // Edge gets Edge's steps.
  const e = await page({ viewport: { width: 1280, height: 800 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36 Edg/143.0' });
  await e.goto(URL); await e.waitForSelector('.lhero .card.login');
  await e.click('.lhead nav button[name=install]');
  check('Edge: way 1 shows the steps for Edge', /in Edge/.test(await e.textContent('.instdlg .instway.first')));
  await e.context().close();

  // The messenger: a strip above the chat list and a row in the menu.
  const m = await page({ viewport: { width: 1280, height: 800 } });
  await m.goto(URL); await m.waitForSelector('.lhero .card.login');
  await signIn(m, 'inst');
  check('messenger: Install strip above the chat list', (await m.textContent('.installbar button[name=installbar]')).trim() === 'Install on this computer');
  await m.screenshot({ path: '/tmp/e2e/install-messenger.png' });
  await m.click('.installbar button[name=installbar]');
  await m.waitForSelector('.instdlg .instway.second');
  await m.click('.instdlg button.instmore');
  await m.waitForSelector('.settings .help');
  check('"Steps for other devices" opens Help, which names both Windows ways too', /Way 1 · From your browser/.test(await m.textContent('.settings .help')) && await m.isVisible('.settings .help a.helpget'));
  await m.click('.settings button[aria-label="Back"]'); await m.click('button[aria-label="Back to chats"]');
  await m.click('.installbar button[name=installhide]');
  await m.waitForSelector('.installbar', { state: 'detached' });
  await m.reload(); await m.waitForSelector('.sidebar');
  check('hidden once, the strip stays hidden', !(await m.$('.installbar')));
  await m.click('button[title="Menu"]');
  await m.click('.menu button[name=menuinstall]');
  await m.waitForSelector('.instdlg .instway.first');
  check('the menu keeps an Install row', true);
  await m.click('.instdlg button[aria-label="Close"]');
  await m.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await m.click('button[title="Menu"]');
  await m.waitForSelector('.menu button[name=night]');
  check('after installing, the menu row is gone', !(await m.$('.menu button[name=menuinstall]')));
  await m.context().close();

  // Inside the app itself (here: the Windows program's window) nothing offers an install.
  const w = await page({ viewport: { width: 1280, height: 800 } }, () => { window.chrome = { ...(window.chrome ?? {}), webview: {} }; });
  await w.goto(`${URL}/app`); await w.waitForSelector('.card.login');
  await signIn(w, 'instapp');
  check('inside the app: no strip', !(await w.$('.installbar')));
  await w.click('button[title="Menu"]');
  await w.waitForSelector('.menu button[name=night]');
  check('inside the app: no menu row', !(await w.$('.menu button[name=menuinstall]')));
  await w.context().close();

  // The app installed from this browser leaves a note in the storage it shares with the browser's tabs. This also
  // covers an app that was installed before the button existed.
  const alone = () => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q)); };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const appWin = await ctx.newPage();
  await appWin.addInitScript(alone);
  appWin.on('pageerror', (e) => errors.push(e.message));
  await appWin.goto(URL); await appWin.waitForSelector('.card.login');
  check('the installed app leaves its note', (await appWin.evaluate(() => localStorage.getItem('capetown.installed'))) === '1');
  await signIn(appWin, 'insthad');
  const t = await ctx.newPage();
  t.on('pageerror', (e) => errors.push(e.message));
  await t.goto(URL); await t.waitForSelector('.lhero .card.login');
  check('a tab of the same browser offers no install on the home page', !(await t.$('button[name=install]')) && (await t.locator('.lhead nav :text("Install")').count()) === 0 && await t.isVisible('.lhead button:has-text("Open chats")'));
  await t.click('.lhead button:has-text("Open chats")'); await t.waitForSelector('.sidebar');
  check('nor in the messenger: no strip', !(await t.$('.installbar')));
  await t.click('button[title="Menu"]'); await t.waitForSelector('.menu button[name=night]');
  check('nor in the menu', !(await t.$('.menu button[name=menuinstall]')));
  await t.click('.menuback');
  await offer(t);
  await t.waitForSelector('.installbar');
  check('once the browser offers the install again (the app was removed), the button is back', true);
  await t.goto(URL); await t.waitForSelector('.lhero .card.login'); await offer(t);
  await t.waitForSelector('.lhead nav button[name=install]');
  const bright = await t.$$eval('.lhead nav button', (l) => l.filter((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)' && e.offsetParent).map((e) => e.textContent));
  check(`signed in, only "Open chats" stands out in the header (${bright})`, bright.length === 1 && bright[0] === 'Open chats');
  await ctx.close();

  // A phone: one way only, so a ready browser is asked straight from the button.
  const a = await page({ ...devices['Pixel 7'] });
  await a.goto(URL); await a.waitForSelector('.lhero .card.login');
  check('phone: the button names the device and the header keeps its button', (await a.textContent('.lhero button[name=install]')) === 'Install on this device' && await a.isVisible('.lhead nav button[name=install]'));
  const wide = await a.evaluate(() => { const l = document.querySelector('.landing'); return l.scrollWidth - l.clientWidth; });
  check('phone: the page is not wider than the screen', wide <= 1);
  await a.click('.lhero button[name=install]');
  await a.waitForSelector('.instdlg .instway.first li');
  check('phone, no offer: the steps for Android, and no Windows program', /Add to Home screen/.test(await a.textContent('.instdlg')) && !(await a.$('.instdlg .instway.second')));
  await a.screenshot({ path: '/tmp/e2e/install-window-phone.png' });
  await a.click('.instdlg button[aria-label="Close"]');
  await offer(a);
  await a.click('.lhero button[name=install]');
  await a.waitForFunction(() => window.__prompted === 1);
  check('phone, with an offer: the button asks the browser at once', !(await a.$('.instdlg')));
  await a.context().close();

  console.log('errors:', errors);
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
}
await b.close();
