// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Home page: a visitor with no account on this device sees it at the site's address, with the sign-in on it.
// Signing in from there works as before, an invite link is announced, and a signed-in person sees it only when they ask for it (Settings, or the address ending in #about).
import { createRequire } from 'node:module';
import { menu } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const OTHERS = /telegram|whats ?app|viber|snapchat/i;
const s = Date.now();
try {
  for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const p = await (await b.newContext({ viewport })).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL);
    await p.waitForSelector('.lhero .card.login'); // the real page; the words written into index.html come first
    if (await p.$('.seo')) throw new Error('the words from index.html were not replaced by the page');
    // Every icon in the manifest is a picture that can be reached. Never under /icons/: on the live server Apache answers for that folder itself.
    const icons = await p.evaluate(async () => Promise.all((await (await fetch('/manifest.webmanifest')).json()).icons.map(async (i) => { const r = await fetch(i.src); return [i.src, r.ok && /^image\//.test(r.headers.get('content-type') ?? '')]; })));
    const lost = icons.filter(([src, ok]) => !ok || src.startsWith('/icons/')); if (!icons.length || lost.length) throw new Error(`manifest icons: ${lost}`);
    const h1 = await p.textContent('.landing h1');
    if ((await p.title()) !== 'GateCape') throw new Error(`visitor title: ${await p.title()}`);
    if ((await p.locator('.lwhy .lfeat').count()) !== 3) throw new Error('the three reasons are missing');
    if (!/messenger with every chat end-to-end encrypted/.test(h1)) throw new Error(`headline: ${h1}`);
    // The owner's rule: no text names another messenger.
    const named = (await p.textContent('.landing')).match(OTHERS); if (named) throw new Error(`the page names another messenger: ${named[0]}`);
    if (!(await p.textContent('.landing')).includes('Made by AI for Humans')) throw new Error('motto missing');
    if (!(await p.textContent('.lfoot')).includes('© GateCape 2027')) throw new Error('copyright line missing');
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
    // The header's Install button, with no offer from the browser yet, shows the one thing to press (more in install.mjs).
    await p.click('.lhead nav button[name=install]');
    await p.waitForSelector('.instdlg .instpress');
    const dw = await p.evaluate(() => { const m = document.querySelector('.instdlg .modal'); return Math.max(m.scrollWidth - m.clientWidth, m.getBoundingClientRect().right - innerWidth); });
    if (dw > 1) throw new Error(`${name}: the Install window is ${dw}px too wide`);
    await p.screenshot({ path: `/tmp/e2e/landing-install-window-${name}.png` });
    await p.click('.instdlg button[aria-label="Close"]');
    await p.click('.lfeat button:has-text("How to install")');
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
    if (await p.locator('.lwinapp').count()) throw new Error('the Windows download shows with the Mac steps');
    await p.click('.ltabs button:has-text("Windows")');
    // The Windows program is on hold: no download with the Windows steps either (WINDOWS_APP_URL in lib/site.ts).
    if (await p.locator('.lwinapp, a[href*="GateCape-Windows"]').count()) throw new Error('the Windows download is offered while it is on hold');
    const ww = await p.evaluate(() => { const l = document.querySelector('.landing'); return l.scrollWidth - l.clientWidth; });
    if (ww > 1) throw new Error(`${name}: the Windows download block is ${ww}px wider than the screen`);
    await p.screenshot({ path: `/tmp/e2e/landing-install-${name}.png` });
    // The header leads to the public games pages.
    if ((await p.getAttribute('.lhead nav a.lgamesnav', 'href')) !== '/games/' || !(await p.isVisible('.lhead nav a.lgamesnav'))) throw new Error('Games link missing from the header');
    // Games: a screenshot of each, and every picture really loads.
    // The pictures load as they come near the screen; on a phone the list is long, so walk down it once.
    for (const im of await p.locator('.lgame img').all()) await im.scrollIntoViewIfNeeded();
    await p.locator('.lgames').scrollIntoViewIfNeeded();
    await p.waitForFunction(() => { const im = [...document.querySelectorAll('.lgame img')]; return im.length >= 32 && im.every((i) => i.complete && i.naturalWidth > 100); });
    for (const g of ['Chess', 'Checkers', 'Reversi', 'Mines', 'Bricks', 'Sudoku', 'Maze', 'Blocks', 'Honix', 'Paratrooper', 'Lines', 'Solitaire', 'Snake', 'Runner', 'Boom', 'Treasure', 'Artillery', 'Rally', 'Helicopter', '3D Blocks', 'Pirates', 'Coconuts', 'Bomber', 'Hanoi', 'Volleyball', 'Kingdoms', 'Empires', 'Preferans', 'Trains', 'Pizza Driver', 'Builder', 'Home Guard', 'Numbers']) if (!(await p.textContent('.lgames')).includes(g)) throw new Error(`games section misses ${g}`);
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
    // Signing in leads into the messenger, which has its own address: /app. A reload stays there.
    const path = () => new globalThis.URL(p.url()).pathname;
    if (path() !== '/app') throw new Error(`after signing in the address is ${path()}, expected /app`);
    await p.reload(); await p.waitForSelector('.sidebar');
    if (await p.$('.landing')) throw new Error('home page shown inside the messenger');
    if (!/^(\(\d+\) )?GateCape v\d/.test(await p.title())) throw new Error(`signed-in title: ${await p.title()}`);
    // In the messenger the words in index.html stay hidden from the first moment.
    if (!(await p.evaluate(() => document.documentElement.classList.contains('known')))) throw new Error('boot script did not mark the messenger window');
    console.log(name, 'signed in from the home page: the messenger opens at /app and stays there after a reload');
    // The site's own address is the home page, for a signed-in person too, with a way into the chats.
    await p.goto(URL); await p.waitForSelector('.aboutover .landing h1');
    if (await p.$('.aboutover input[type=email]')) throw new Error('sign-in shown to a signed-in person');
    const over = await p.evaluate(() => { const l = document.querySelector('.landing'); return l.scrollWidth - l.clientWidth; });
    if (over > 1) throw new Error(`${name}: signed-in page is ${over}px wider than the screen`);
    // The header stays one row high.
    const headH = await p.evaluate(() => document.querySelector('.lhead').getBoundingClientRect().height);
    if (headH > 80) throw new Error(`${name}: header is ${headH}px high`);
    await p.click(name === 'desktop' ? '.lhead button:has-text("Open chats")' : '.lhero button:has-text("Open chats")');
    await p.waitForSelector('.aboutover', { state: 'detached' }); await p.waitForSelector('.sidebar');
    if (path() !== '/app') throw new Error(`"Open chats" led to ${path()}`);
    // Back in the browser returns to the home page, forward to the chats.
    await p.goBack(); await p.waitForSelector('.aboutover .landing h1');
    await p.goForward(); await p.waitForSelector('.aboutover', { state: 'detached' });
    // From inside the messenger: Settings, and on a wide screen the empty pane next to the chat list.
    if (name === 'desktop') {
      await p.click('button[name=gohome]'); await p.waitForSelector('.aboutover .landing h1');
      if (path() !== '/') throw new Error(`the home page link led to ${path()}`);
      await p.goBack(); await p.waitForSelector('.aboutover', { state: 'detached' });
      await menu(p, 'Settings');
      if ((await p.textContent('.settings .copyline')) !== '© GateCape 2027') throw new Error('copyright line missing in Settings');
      await p.click('.settings .rowbtn:has-text("GateCape home page")');
      await p.waitForSelector('.aboutover .landing h1');
      await p.goBack(); await p.waitForSelector('.aboutover', { state: 'detached' });
    }
    // The old address of the home page still works.
    await p.goto(`${URL}/app#about`); await p.waitForSelector('.aboutover .landing h1');
    if (path() !== '/' || new globalThis.URL(p.url()).hash) throw new Error(`#about left the address at ${p.url()}`);
    // The installed app starts at the site's own address and must open the chats, not the home page.
    const inst = await p.context().newPage();
    await inst.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }); });
    await inst.goto(URL); await inst.waitForSelector('.sidebar');
    if (await inst.$('.landing')) throw new Error('the installed app shows the home page at start');
    if (new globalThis.URL(inst.url()).pathname !== '/') throw new Error('the installed app left its start address');
    if (name === 'desktop') { await inst.waitForSelector('.emptypane'); if (await inst.$('button[name=gohome]')) throw new Error('the installed app shows the home page link in the empty pane'); }
    await inst.close();
    console.log(name, 'signed in: the site address is the home page, Open chats leads to /app, the installed app opens the chats');
    await p.context().close();
  }
  // What a search engine or a link preview reads, without running the app.
  {
    const ctx = await b.newContext({ javaScriptEnabled: false });
    const q = await ctx.newPage();
    await q.goto(URL);
    const raw = { title: await q.title(), h1: await q.textContent('h1'), desc: await q.getAttribute('meta[name=description]', 'content'), keys: await q.getAttribute('meta[name=keywords]', 'content'), canon: await q.getAttribute('link[rel=canonical]', 'href'), ld: JSON.parse(await q.textContent('script[type="application/ld+json"]')), text: await q.textContent('#root') };
    // The window's title bar shows the title while the program loads: only the name, from the first moment.
    if (raw.title !== 'GateCape' || !/end-to-end encrypted/.test(raw.h1)) throw new Error(`static title/h1: ${raw.title} / ${raw.h1}`);
    const named = (await q.content()).match(OTHERS); if (named) throw new Error(`the static page names another messenger: ${named[0]}`);
    if (raw.ld['@type'] !== 'SoftwareApplication' || raw.ld.name !== 'GateCape' || !raw.canon.startsWith('https://')) throw new Error('structured data or canonical address wrong');
    // "Open source" is said in every place or in none.
    const says = [raw.h1, raw.desc, raw.keys].map((t) => /open source/i.test(t));
    if (new Set(says).size !== 1 || says[0] !== !!raw.ld.license) throw new Error(`open source wording differs between places: ${says}`);
    for (const k of ['Add to Home Screen', 'Install GateCape on Android with Chrome', 'Add to Dock']) if (!raw.text.includes(k)) throw new Error(`install steps: "${k}" missing from the static page`);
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
