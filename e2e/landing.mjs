// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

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
    await p.waitForSelector('.lhero .card.login'); // the real page; the words written into index.html come first
    if (await p.$('.seo')) throw new Error('the words from index.html were not replaced by the page');
    const h1 = await p.textContent('.landing h1');
    if (!/^CapeTown: .*alternative to Telegram and WhatsApp$/.test(await p.title())) throw new Error(`visitor title: ${await p.title()}`);
    if ((await p.locator('.lwhy .lfeat').count()) !== 3) throw new Error('alternatives section missing');
    if (!/alternative to Telegram and WhatsApp/.test(h1)) throw new Error(`headline: ${h1}`);
    if (!(await p.textContent('.landing')).includes('Made by AI for Humans')) throw new Error('motto missing');
    if (!(await p.textContent('.lfoot')).includes('© 2026 Quantag IT Solutions GmbH')) throw new Error('copyright line missing');
    // Open source: said in the headline, with links to the code that all point at the same public address. While the
    // switch in lib/site.ts is off (the public copy is not confirmed yet), the page must not make the claim at all.
    const links = await p.$$eval('.landing a[href*="github.com"]:not(.lbug):not(.lwinapp a)', (l) => l.map((e) => e.href));
    if (links.length) {
      if (!/open source/i.test(h1)) throw new Error(`headline does not say open source: ${h1}`);
      const bug = await p.getAttribute('.lbug', 'href');
      if (bug && bug.startsWith('http') && bug !== `${links[0]}/discussions`) throw new Error(`bug link: ${bug}`);
      if (links.length < 2 || new Set(links).size !== 1) throw new Error(`source links: ${links}`);
    } else if (/open source/i.test(await p.textContent('.landing'))) throw new Error('the page says open source without a link to the code');
    const feats = await p.locator('.lfeat').count(), secs = await p.locator('.lsecitem').count();
    if (feats < 6 || secs < 5) throw new Error(`features ${feats}, security ${secs}`);
    // How to install is on the page itself: reached from the header, opens on the visitor's own platform, and
    // every platform has its steps.
    await p.click('.lhead nav button:has-text("Install")');
    await p.waitForFunction(() => { const r = document.querySelector('.linst').getBoundingClientRect(); return r.top < innerHeight / 2 && r.bottom > 0; });
    // This test browser calls itself Linux, which shares the Windows steps.
    if ((await p.textContent('.ltabs button.on')) !== 'Windows') throw new Error(`install steps opened on ${await p.textContent('.ltabs button.on')}`);
    for (const t of ['iPhone', 'Android', 'Windows', 'Mac']) {
      await p.click(`.ltabs button:has-text("${t}")`);
      const n = await p.locator('.lway li').count();
      if (n < 4) throw new Error(`install steps for ${t}: only ${n}`);
      const w = await p.evaluate(() => { const l = document.querySelector('.landing'); return l.scrollWidth - l.clientWidth; });
      if (w > 1) throw new Error(`${name}/${t}: install steps are ${w}px wider than the screen`);
    }
    if (!(await p.textContent('.linst')).includes('Add to Dock')) throw new Error('Mac steps miss Add to Dock');
    // The Windows program is offered with the Windows steps only, as a plain link to the release file.
    if (await p.locator('.lwinapp').count()) throw new Error('the Windows download shows with the Mac steps');
    await p.click('.ltabs button:has-text("Windows")');
    const dl = await p.getAttribute('.lwinapp a.lbtn', 'href');
    if (dl !== 'https://github.com/quantag/capetown-app/releases/download/windows/CapeTown-Windows.zip') throw new Error(`Windows download link: ${dl}`);
    const ww = await p.evaluate(() => { const l = document.querySelector('.landing'); return l.scrollWidth - l.clientWidth; });
    if (ww > 1) throw new Error(`${name}: the Windows download block is ${ww}px wider than the screen`);
    await p.screenshot({ path: `/tmp/e2e/landing-install-${name}.png` });
    // The header leads to the public games pages.
    if ((await p.getAttribute('.lhead nav a.lgamesnav', 'href')) !== '/games/' || !(await p.isVisible('.lhead nav a.lgamesnav'))) throw new Error('Games link missing from the header');
    // Games: a screenshot of each, and every picture really loads.
    // The pictures load as they come near the screen; on a phone the list is long, so walk down it once.
    for (const im of await p.locator('.lgame img').all()) await im.scrollIntoViewIfNeeded();
    await p.locator('.lgames').scrollIntoViewIfNeeded();
    await p.waitForFunction(() => { const im = [...document.querySelectorAll('.lgame img')]; return im.length >= 17 && im.every((i) => i.complete && i.naturalWidth > 100); });
    for (const g of ['Chess', 'Checkers', 'Reversi', 'Mines', 'Bricks', 'Sudoku', 'Maze', 'Blocks', 'Claim', 'Sky Guard', 'Fives', 'Solitaire', 'Python', 'Rooftops', 'Cellars', 'Crates', 'Doubles']) if (!(await p.textContent('.lgames')).includes(g)) throw new Error(`games section misses ${g}`);
    await p.screenshot({ path: `/tmp/e2e/landing-games-${name}.png` });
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
    if (!/^(\(\d+\) )?CapeTown v\d/.test(await p.title())) throw new Error(`signed-in title: ${await p.title()}`);
    // With an account on the device, the words in index.html stay hidden from the first moment.
    if (!(await p.evaluate(() => document.documentElement.classList.contains('known')))) throw new Error('boot script did not mark a known device');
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
  // What a search engine or a link preview reads, without running the app.
  {
    const ctx = await b.newContext({ javaScriptEnabled: false });
    const q = await ctx.newPage();
    await q.goto(URL);
    const raw = { title: await q.title(), h1: await q.textContent('h1'), desc: await q.getAttribute('meta[name=description]', 'content'), keys: await q.getAttribute('meta[name=keywords]', 'content'), canon: await q.getAttribute('link[rel=canonical]', 'href'), ld: JSON.parse(await q.textContent('script[type="application/ld+json"]')), text: await q.textContent('#root') };
    if (!/alternative to Telegram and WhatsApp/.test(raw.title) || !/alternative to Telegram and WhatsApp/.test(raw.h1)) throw new Error(`static title/h1: ${raw.title} / ${raw.h1}`);
    for (const k of ['Telegram alternative', 'WhatsApp alternative']) if (!raw.desc.includes(k) || !raw.keys.includes(k) || !raw.text.includes(k)) throw new Error(`"${k}" missing from the static page`);
    if (raw.ld['@type'] !== 'SoftwareApplication' || raw.ld.name !== 'CapeTown' || !raw.canon.startsWith('https://')) throw new Error('structured data or canonical address wrong');
    // "Open source" is said in every place or in none.
    const says = [raw.title, raw.h1, raw.desc, raw.keys].map((t) => /open source/i.test(t));
    if (new Set(says).size !== 1 || says[0] !== !!raw.ld.license) throw new Error(`open source wording differs between places: ${says}`);
    for (const k of ['Add to Home Screen', 'Install CapeTown on Android with Chrome', 'Add to Dock']) if (!raw.text.includes(k)) throw new Error(`install steps: "${k}" missing from the static page`);
    if ((await q.locator('.lgame img').count()) < 3) throw new Error('game screenshots missing from the static page');
    for (const k of ['PQC enabled messenger', 'post-quantum encryption']) if (!raw.keys.includes(k)) throw new Error(`"${k}" missing from the keywords`);
    // Post-quantum encryption is a switch each person turns on: the page must say so wherever it says "enabled".
    if (!/PQC enabled/.test(raw.desc) || !/optional/.test(raw.desc) || !/PQC enabled messenger/.test(raw.text) || !/off by default/.test(raw.text) || !/everyone in the chat has turned it on/.test(raw.text)) throw new Error('post-quantum wording: must say enabled, optional, and when a chat uses it');
    if (/sign in/i.test(raw.text)) throw new Error('static text contains "sign in" (tests click that text)');
    const robots = await (await ctx.request.get(`${URL}/robots.txt`)).text(), map = await (await ctx.request.get(`${URL}/sitemap.xml`)).text();
    if (!/Sitemap: https:\/\/\S+\/sitemap\.xml/.test(robots) || !map.includes('<urlset')) throw new Error('robots.txt or sitemap.xml wrong');
    console.log('without scripts:', raw.title, '|', raw.keys.split(',').length, 'keywords | structured data, robots.txt, sitemap.xml');
    await ctx.close();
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
