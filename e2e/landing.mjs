// Home page: a visitor with no account on this device sees it at the site's address, with the sign-in on it.
// Signing in from there works as before, an invite link is announced, and a signed-in person sees it only when they ask for it (Settings, or the address ending in #about).
import { createRequire } from 'node:module';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const s = Date.now();
try {
  for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const p = await (await b.newContext({ viewport })).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL);
    await p.waitForSelector('.landing h1');
    const h1 = await p.textContent('.landing h1');
    if (!/alternative to Telegram and WhatsApp/.test(h1)) throw new Error(`headline: ${h1}`);
    if (!(await p.textContent('.landing')).includes('Made by AI for Humans')) throw new Error('motto missing');
    // Open source: said in the headline, with links to the code that all point at the same public address. While the
    // switch in Landing.tsx is off (the public copy is not confirmed yet), the page must not make the claim at all.
    const links = await p.$$eval('.landing a[href*="github.com"]:not(.lbug)', (l) => l.map((e) => e.href));
    if (links.length) {
      if (!/open source/i.test(h1)) throw new Error(`headline does not say open source: ${h1}`);
      const bug = await p.getAttribute('.lbug', 'href');
      if (bug && bug.startsWith('http') && bug !== `${links[0]}/discussions`) throw new Error(`bug link: ${bug}`);
      if (links.length < 2 || new Set(links).size !== 1) throw new Error(`source links: ${links}`);
    } else if (/open source/i.test(await p.textContent('.landing'))) throw new Error('the page says open source without a link to the code');
    const feats = await p.locator('.lfeat').count(), secs = await p.locator('.lsecitem').count();
    if (feats < 6 || secs < 5) throw new Error(`features ${feats}, security ${secs}`);
    // Nothing may be wider than the screen.
    const wide = await p.evaluate(() => { const l = document.querySelector('.landing'); return l.scrollWidth - l.clientWidth; });
    if (wide > 1) throw new Error(`${name}: page is ${wide}px wider than the screen`);
    // The page scrolls, and the last button brings the sign-in back into view.
    await p.click('.lcta button');
    await p.waitForFunction(() => document.querySelector('.landing').scrollTop < 5);
    console.log(name, 'home page:', h1, '|', feats, 'features,', secs, 'security points');
    await p.fill('input[type=email]', `la${name}${s}@x.com`); await p.click('text=Sign in');
    await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
    await p.reload(); await p.waitForSelector('.sidebar');
    if (await p.$('.landing')) throw new Error('home page shown to a signed-in person');
    console.log(name, 'signed in from the home page; not shown again after reload');
    // Signed in, the page is still reachable: from Settings and at the address ending in #about.
    await p.goto(`${URL}/#about`); await p.reload();
    await p.waitForSelector('.aboutover .landing h1');
    if (await p.$('.aboutover input[type=email]')) throw new Error('sign-in shown to a signed-in person');
    const over = await p.evaluate(() => { const l = document.querySelector('.landing'); return l.scrollWidth - l.clientWidth; });
    if (over > 1) throw new Error(`${name}: signed-in page is ${over}px wider than the screen`);
    // The header stays one row high.
    const headH = await p.evaluate(() => document.querySelector('.lhead').getBoundingClientRect().height);
    if (headH > 80) throw new Error(`${name}: header is ${headH}px high`);
    await p.click('.lhead button:has-text("Back to chats")');
    await p.waitForSelector('.aboutover', { state: 'detached' }); await p.waitForSelector('.sidebar');
    if (new globalThis.URL(p.url()).hash) throw new Error('address keeps #about after going back');
    if (name === 'desktop') {
      await settingsPage(p, 'About CapeTown');
      await p.waitForSelector('.aboutover .landing h1');
      await p.goBack(); await p.waitForSelector('.aboutover', { state: 'detached' });
    }
    console.log(name, 'signed in: opens at #about and from Settings, and goes back to the chats');
    await p.context().close();
  }
  const p = await (await b.newContext()).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${URL}/?i=3f2b8c1e-6a4d-4e0b-9c57-1d2e3f4a5b6c`);
  await p.waitForSelector('.linvite');
  console.log('invite link is announced on the home page');
  console.log('errors:', errors);
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
}
await b.close();
