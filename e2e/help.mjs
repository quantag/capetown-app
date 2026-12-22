// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Help: the install steps open from the home page (also by the #help address) and from Settings, start on the
// visitor's own platform, fit a phone screen, and offer a one-tap Install when the browser can do it.
import { createRequire } from 'node:module';
import { settingsPage } from './ui.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const s = Date.now();
const steps = (p) => p.locator('.help .helpsteps li').count();
const tab = (p) => p.textContent('.help .helptabs button.on');
try {
  for (const [name, opts, own] of [
    ['desktop', { viewport: { width: 1280, height: 800 } }, 'Windows'],
    ['phone', { ...devices['iPhone 13'] }, 'iPhone'],
    ['android', { ...devices['Pixel 7'] }, 'Android'],
  ]) {
    const p = await (await b.newContext(opts)).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL);
    await p.waitForSelector('.landing h1');
    if (await p.$('.help')) throw new Error('Help is open before anyone asked');
    await p.click('.linst button:has-text("More help")');
    await p.waitForSelector('.modal .help');
    if (!p.url().endsWith('#help')) throw new Error(`address: ${p.url()}`);
    if ((await tab(p)) !== own) throw new Error(`${name}: opened on ${await tab(p)}, expected ${own}`);
    for (const t of ['iPhone', 'Android', 'Windows', 'Mac']) {
      await p.click(`.helptabs button:has-text("${t}")`);
      const n = await steps(p);
      if (n < 4) throw new Error(`${t}: only ${n} steps`);
      const wide = await p.evaluate(() => { const m = document.querySelector('.modal .body'); return m.scrollWidth - m.clientWidth; });
      if (wide > 1) throw new Error(`${name}/${t}: Help is ${wide}px wider than its window`);
    }
    const ios = await p.click('.helptabs button:has-text("iPhone")').then(() => p.textContent('.help'));
    for (const must of ['Add to Home Screen', 'Notifications work only in the installed app', 'each account']) if (!ios.includes(must)) throw new Error(`iPhone steps miss "${must}"`);
    await p.screenshot({ path: `/tmp/e2e/help-${name}.png` });
    await p.click('.modal button[aria-label="Close"]');
    await p.waitForSelector('.help', { state: 'detached' });
    if (p.url().includes('#help')) throw new Error('address keeps #help after closing');
    console.log(name, 'home page: Help opens on', own, 'and closes');

    // The browser's offer to install becomes a button; taking it replaces the button with a confirmation.
    await p.click('.lfoot button:has-text("Help")');
    await p.waitForSelector('.modal .help');
    if (await p.$('.helpinstall')) throw new Error('Install button without an offer from the browser');
    await p.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = async () => { window.__prompted = true; };
      e.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(e);
    });
    await p.click('.helpinstall');
    await p.waitForSelector('.helpok');
    if (!(await p.evaluate(() => window.__prompted))) throw new Error('the browser was not asked to install');
    if (await p.$('.helpinstall')) throw new Error('Install button stays after installing');
    console.log(name, 'install offer: button shown, used once');
    await p.click('.modal button[aria-label="Close"]');

    // The link that can be sent to someone.
    await p.goto(`${URL}/#help`); await p.reload();
    await p.waitForSelector('.modal .help');
    await p.click('.modal button[aria-label="Close"]');

    if (name !== 'android') {
      await p.fill('input[type=email]', `help${name}${s}@x.com`); await p.click('text=Sign in');
      await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
      if (name === 'desktop') await settingsPage(p, 'Help');
      else { await p.click('.tabbar button:has-text("Settings")'); await p.click('.settings .rowbtn:has-text("Help")'); }
      await p.waitForSelector('.settings .help');
      if ((await tab(p)) !== own || (await steps(p)) < 4) throw new Error(`${name}: Help in Settings is wrong`);
      await p.screenshot({ path: `/tmp/e2e/help-settings-${name}.png` });
      await p.click('.settings button[aria-label="Back"]');
      await p.waitForSelector('.settings .rowbtn:has-text("Help")');
      console.log(name, 'Settings: Help opens and goes back');
    }
    await p.context().close();
  }
  console.log('errors:', errors);
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
}
await b.close();
