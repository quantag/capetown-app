// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Install button: a press starts the installation at once when the browser allows it, on every platform. Where
// no page may start it, a small window shows the one thing to press in that very browser. The button is gone inside
// the installed app and after installing.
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
  // Before the browser is ready: the icon to press, no list of steps, no download.
  await p.click('.lhead nav button[name=install]');
  await p.waitForSelector('.instdlg.instbar .instsign');
  check('no offer yet: one line and a picture, no steps, no download', /right end of the address bar/.test(await p.textContent('.instdlg .instpress')) && (await p.locator('.instdlg li').count()) === 0 && (await p.locator('.instdlg a').count()) === 0);
  await offer(p);
  await p.waitForSelector('.instdlg button[name=installnow]');
  check('the browser gets ready while the window is open: the window is one button', !(await p.$('.instdlg .instpress')));
  await p.click('.instdlg button[aria-label="Close"]');
  await p.click('.lhead nav button[name=install]');
  await p.waitForFunction(() => window.__prompted === 1);
  check('header: a press asks the browser at once, with no window of ours', !(await p.$('.instdlg')));
  await offer(p);
  await p.click('.lhero button[name=install]');
  await p.waitForFunction(() => window.__prompted === 2);
  check('"Install on this computer" does the same', !(await p.$('.instdlg')));
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await p.waitForSelector('.lhead nav button[name=install]', { state: 'detached' });
  check('after installing, the buttons are gone from the page', !(await p.$('button[name=install]')) && (await p.locator('.lhead nav :text("Install")').count()) === 0);
  check('the Install section says so, and keeps the steps for other devices', /already installed on this device/.test(await p.textContent('.linst .linstok')) && (await p.locator('.linst .lway li').count()) >= 3);
  await p.reload(); await p.waitForSelector('.lhero .card.login');
  check('and stay away in this browser after a reload', !(await p.$('button[name=install]')));
  await offer(p);
  await p.waitForSelector('.lhead nav button[name=install]');
  check('a new offer from the browser (the app was removed) brings them back', true);
  await p.context().close();

  // Browsers that let no page start it: each shows its own button.
  const shows = async (what, opts, must, bar) => {
    const f = await page({ viewport: { width: 1280, height: 800 }, ...opts });
    await f.goto(URL); await f.waitForSelector('.lhero .card.login');
    await f.click('.lhead nav button[name=install]');
    await f.waitForSelector('.instdlg .instpress');
    const words = await f.textContent('.instdlg .modal');
    check(`${what}: ${must}`, must.test(words) && !!(await f.$('.instdlg.instbar')) === bar);
    const out = await f.evaluate(() => { const r = document.querySelector('.instdlg .modal').getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight; });
    check(`${what}: the window is on the screen`, !out);
    await f.screenshot({ path: `/tmp/e2e/install-${what.replace(/\W+/g, '-')}.png` });
    await f.context().close();
  };
  const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64';
  await shows('Firefox on Windows', { userAgent: `${win}; rv:146.0) Gecko/20100101 Firefox/146.0` }, /next to the star/, true);
  await shows('Firefox on Linux', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0' }, /cannot install sites as apps/, false);
  await shows('Edge', { userAgent: `${win}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36 Edg/143.0` }, /More tools/, true);
  await shows('Safari on a Mac', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' }, /Add to Dock/, false);
  await shows('iPhone', { ...devices['iPhone 13'] }, /Add to Home Screen/, false);

  // The messenger: a strip above the chat list and a row in the menu.
  const m = await page({ viewport: { width: 1280, height: 800 } });
  await m.goto(URL); await m.waitForSelector('.lhero .card.login');
  await signIn(m, 'inst');
  check('messenger: Install strip above the chat list', (await m.textContent('.installbar button[name=installbar]')).trim() === 'Install on this computer');
  await m.screenshot({ path: '/tmp/e2e/install-messenger.png' });
  await m.click('.installbar button[name=installbar]');
  await m.waitForSelector('.instdlg .instpress');
  await m.click('.instdlg button.instmore');
  await m.waitForSelector('.settings .help');
  check('"Steps for other devices" opens Help, with the steps for Firefox too and no Windows program while it is on hold', /Windows · Firefox/.test(await m.textContent('.settings .help')) && !/Way 1|Windows program/.test(await m.textContent('.settings .help')) && !(await m.$('.settings .help a.helpget')));
  await m.click('.settings button[aria-label="Back"]'); await m.click('button[aria-label="Back to chats"]');
  await m.click('.installbar button[name=installhide]');
  await m.waitForSelector('.installbar', { state: 'detached' });
  await m.reload(); await m.waitForSelector('.sidebar');
  check('hidden once, the strip stays hidden', !(await m.$('.installbar')));
  await m.click('button[title="Menu"]');
  await m.click('.menu button[name=menuinstall]');
  await m.waitForSelector('.instdlg .instpress');
  check('the menu keeps an Install row', true);
  await m.click('.instdlg button[aria-label="Close"]');
  await offer(m);
  await m.click('button[title="Menu"]'); await m.click('.menu button[name=menuinstall]');
  await m.waitForFunction(() => window.__prompted === 1);
  check('the menu row asks the browser at once too', !(await m.$('.instdlg')));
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
  await a.waitForSelector('.instdlg .instpress');
  check('phone, no offer: what to press on Android', /Add to Home screen/.test(await a.textContent('.instdlg')));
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
