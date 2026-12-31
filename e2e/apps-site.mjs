// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Apps tab by address. On the information site, built and served here as the web server does it, /apps/ has
// the folders and a page for every game and tool (app-pages.mjs), and their former addresses lead there. At gatecape.app the
// same addresses open the game or tool in the person's own account, after the sign-in if there is none yet.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { buildInfo } from './fixtures/info-build.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const DEV = process.env.APP_URL ?? 'http://localhost:5173';
const APP = 'https://gatecape.app', INFO = 'https://gatecape.com';
const SHOTS = '/mnt/project-files/capetown/apps-site';
const root = fileURLToPath(new URL('..', import.meta.url));
let failed = false;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`); if (!ok) failed = true; };

// The information site with the headers it has on the server; most of all its Content-Security-Policy.
const dir = mkdtempSync(join(tmpdir(), 'apps-site-'));
buildInfo(dir);
const conf = readFileSync(join(root, 'deploy/apache/capetown-info.conf'), 'utf8');
const header = (name) => new RegExp(`Header always set ${name} "(.*)"`).exec(conf)[1];
const headers = { 'content-security-policy': header('Content-Security-Policy'), 'permissions-policy': header('Permissions-Policy') };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'text/xml', '.json': 'application/json' };
const server = createServer((q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  let file = join(dir, path);
  if (existsSync(file) && statSync(file).isDirectory()) { if (!path.endsWith('/')) { r.writeHead(301, { location: `${path}/` }); return r.end(); } file = join(file, 'index.html'); }
  if (!existsSync(file)) { r.writeHead(404, { 'content-type': 'text/html' }); return r.end('not found'); }
  r.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); r.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const SITE = `http://127.0.0.1:${server.address().port}`;

const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] });
const errors = [], links = {};
const at = (p) => { const u = new URL(p.url()); return u.pathname + u.search + u.hash; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
try {
  // ---------- the information site, without scripts ----------
  const plain = await (await b.newContext({ javaScriptEnabled: false })).newPage();
  for (const [path, title, canon] of [
    ['/apps/', /^Free browser games and tools/, '/apps/'], ['/games/', /^Free browser games/, '/apps/games/'], ['/games/mines/', /^Mines/, '/apps/games/mines/'], ['/games/fame/', /^Halls of fame/, '/apps/games/fame/'],
    ['/tools/', /^Free online tools/, '/apps/tools/'], ['/tools/sheet/', /^Spreadsheet/, '/apps/tools/spreadsheet/'], ['/tools/synth/', /^Pocket Synth/, '/apps/tools/pocket-synth/'], ['/games/synth/', /^Pocket Synth/, '/apps/tools/pocket-synth/'], ['/apps/tools/synth/', /^Pocket Synth/, '/apps/tools/pocket-synth/'],
    ['/apps/games/', /^Free browser games/, '/apps/games/'], ['/apps/games/mines/', /^Mines/, '/apps/games/mines/'], ['/apps/games/fame/chess/', /^Chess hall/, '/apps/games/fame/chess/'], ['/apps/tools/sheet/', /^Spreadsheet/, '/apps/tools/spreadsheet/'],
  ]) {
    const r = await plain.goto(SITE + path), c = await plain.getAttribute('link[rel=canonical]', 'href').catch(() => null);
    check(`${path} is a page of its own, named ${canon}`, r.status() === 200 && title.test(await plain.title()) && c === INFO + canon, `${r.status()} ${await plain.title()} ${c}`);
  }
  await plain.goto(`${SITE}/`);
  const hrefs = await plain.$$eval('a[href^="/"]', (l) => [...new Set(l.map((x) => new URL(x.href).pathname))]);
  check('the home page: the slogan, two ways in, and one press to a game or tool', (await plain.textContent('h1')) === 'Gate to Better' && (await plain.locator('.doors h2 a').allTextContents()).join() === 'Messenger,Apps' && (await plain.locator('header.top nav a').allTextContents()).join() === 'Messenger,Apps,Services,Help' && !/independent project|Open source messenger/.test(await plain.textContent('footer.foot')) && /© GateCape 2027$/.test((await plain.textContent('footer.foot')).trim()) && ['/messenger/', '/apps/', '/apps/games/pirates/', '/apps/tools/spreadsheet/'].every((x) => hrefs.includes(x)), hrefs.join(' '));
  check('it does not sell itself with "no sign-up"', !/sign.?up|no account|registration/i.test(await plain.textContent('body')));
  // The services (info/services.ts): one page for each part that can stand alone, and each says what works today.
  const SERVICES = ['cloud-storage', 'pki', 'own-server', 'calls', 'vault', 'sign-in', 'monitoring'];
  check('the home page and the bottom of the site lead to the services', (await plain.locator('#services .services a').evaluateAll((l) => l.map((a) => a.getAttribute('href')))).join() === SERVICES.map((x) => `/services/${x}/`).join() && ['/services/', '/services/cloud-storage/', '/services/pki/'].every((x) => hrefs.includes(x)));
  for (const [path, mark, says] of [['/services/cloud-storage/', 'Works today', /works today as the Disk inside GateCape/], ['/services/pki/', 'Planned', /Nothing of it runs yet/], ['/services/own-server/', 'Works today', /you install it yourself/], ['/services/calls/', 'Works today', /works today inside GateCape/], ['/services/vault/', 'Works today', /works today as the Vault inside GateCape/], ['/services/sign-in/', 'Works today', /works today as the way into GateCape/], ['/services/monitoring/', 'Works today', /works today as the Monitor inside GateCape/]]) {
    const r = await plain.goto(SITE + path), text = await plain.textContent('main'), ids = await plain.$$eval('.text h2[id]', (l) => l.map((x) => x.id));
    check(`${path} stands by itself and says where it stands`, r.status() === 200 && (await plain.getAttribute('link[rel=canonical]', 'href')) === INFO + path && (await plain.textContent('.now .state')) === mark && says.test(await plain.textContent('.now'))
      && ['what-it-is', 'who-it-is-for', 'how-it-is-protected', 'today-and-next', 'how-to-begin'].every((id) => ids.includes(id)) && /We name no date/.test(text)
      // No prices, no promise of a day, no form, and the wording rules of the whole site.
      && !/[$€£]|\bper month\b|sign.?up|no account|registration|certified by|\b20\d\d\b/i.test(text.replace(/FIPS 204|RFC \d+/g, '')) && (await plain.locator('main form, main input').count()) === 0, text.slice(0, 200));
  }
  await plain.goto(`${SITE}/services/`);
  check('/services/ lists every service with its mark', (await plain.locator('.services a .state').allTextContents()).join() === 'Works today,Planned,Works today,Works today,Works today,Works today,Works today' && /None of that exists yet, and we name no date/.test(await plain.textContent('main')));
  await plain.goto(`${SITE}/`);
  // GateCape as one platform (info/whole.ts): the ways between the apps, chosen with no program, and everything there is.
  check('the home page presents one platform', /^One platform to talk, work and play$/.test(await plain.textContent('.one')) && /One platform/.test(await plain.title()) && (await plain.locator('.whole h2, .every h2, .under h2').count()) === 3);
  await plain.emulateMedia({ reducedMotion: 'reduce' });
  const ways = await plain.locator('.paths label').count(), signs = [];
  for (let i = 0; i < ways; i++) {
    await plain.locator('.paths label').nth(i).click();
    const steps = await plain.locator('.steps:visible').count(), named = await plain.locator('.steps:visible li p > :first-child').allTextContents();
    const on = await plain.$$eval('.map span', (l) => l.filter((x) => getComputedStyle(x.firstElementChild).color === 'rgb(255, 255, 255)').map((x) => x.textContent));
    signs.push(steps === 1 && named.length >= 3 && (await plain.locator('.map g:visible').count()) === 1 && on.length === named.length && named.every((x) => on.includes(x)));
  }
  check('a way that is picked shows its steps and lights its apps on the map', ways === 7 && signs.every(Boolean), signs.join());
  check('every folder of Apps stands on the home page', (await plain.locator('.shelf h3').allTextContents()).join() === 'Messenger,Games,Productivity,Office,AI,Development,Life,Media,Music,Business,VR,Tools' && hrefs.includes('/apps/tools/tuner/'));
  // ---------- the languages (info/languages.ts): a menu of links with flags, and a page of its own per language ----------
  const LANGS = 'en,fr,es,de,it,uk,ar,hi,zh';
  check('the header has a menu with nine languages, each with its flag', (await plain.$$eval('.langs a', (l) => l.map((x) => x.lang).join())) === LANGS && (await plain.locator('.langs a svg').count()) === 9);
  check('and names every language for search engines', (await plain.$$eval('link[rel=alternate][hreflang]', (l) => l.map((x) => x.hreflang).join())) === `${LANGS},x-default`);
  const tongues = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
  for (const [code, says] of [['fr', 'Accueil|Messagerie'], ['es', 'Mensajer'], ['de', 'Hilfe'], ['it', 'Guida|Aiuto'], ['uk', 'Месенджер'], ['ar', 'المساعدة'], ['hi', 'सहायता'], ['zh', '帮助']]) {
    await plain.goto(`${SITE}/${code}/`);
    const own = await plain.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, canon: document.querySelector('link[rel=canonical]').href, wide: document.documentElement.scrollWidth - innerWidth, inner: [...document.querySelectorAll('a[href^="/"]')].map((x) => new URL(x.href).pathname) }));
    const text = await plain.textContent('body');
    check(`/${code}/ is the home page in that language`, own.lang === code && (own.dir === 'rtl') === (code === 'ar') && own.canon === `${INFO}/${code}/` && new RegExp(says).test(text) && !/Everything for work/.test(text) && tongues.includes(`<loc>${INFO}/${code}/</loc>`) && own.wide <= 0, JSON.stringify({ ...own, inner: 0 }));
    check(`/${code}/: its links find their pages`, own.inner.every((x) => existsSync(join(dir, x))), own.inner.filter((x) => !existsSync(join(dir, x))).join(' '));
    for (const width of [320, 390, 820]) {
      await plain.setViewportSize({ width, height: 800 });
      const bad = await plain.evaluate(() => {
        const [brand, btn, menu] = ['.top .brand', '.top .btn', '.top .langs'].map((x) => document.querySelector(x).getBoundingClientRect()), apart = (p, q) => p.right <= q.left + 1 || q.right <= p.left + 1;
        return document.documentElement.scrollWidth > innerWidth || !apart(brand, btn) || !apart(btn, menu) || menu.top > brand.bottom;
      });
      if (bad) check(`/${code}/: the header fits a screen of ${width}`, false);
    }
    await plain.setViewportSize({ width: 320, height: 800 });
    await plain.goto(`${SITE}/${code}/`); await plain.click('.what a');
    const spec = await plain.evaluate(() => ({ path: location.pathname, wide: document.documentElement.scrollWidth - innerWidth, text: document.querySelector('main').textContent }));
    check(`/${code}/: "What is it?" leads to the specification in that language`, spec.path === `/${code}/specification/` && spec.wide <= 0 && /RFC 9420/.test(spec.text) && !/Everything for work|off by default/.test(spec.text), `${spec.path} ${spec.wide}`);
    await plain.goto(`${SITE}/${code}/help/`);
    const help = await plain.evaluate(() => ({ path: location.pathname, wide: document.documentElement.scrollWidth - innerWidth, text: document.querySelector('main').textContent }));
    check(`/${code}/help/ is Help in that language`, help.path === `/${code}/help/` && help.wide <= 0 && /Settings, Devices/.test(help.text) && !/How do I|Install GateCape|Updating and removing/.test(help.text), `${help.path} ${help.wide}`);
    for (const path of ['/apps/', '/apps/games/', '/apps/tools/', '/apps/games/puzzles/', '/apps/development/']) {
      await plain.goto(`${SITE}/${code}${path}`);
      const list = await plain.evaluate(() => ({ path: location.pathname, wide: document.documentElement.scrollWidth - innerWidth, flags: document.querySelectorAll('.langs a svg').length, text: document.querySelector('.gsite')?.textContent ?? '', inner: [...document.querySelectorAll('a[href^="/"]')].map((x) => new URL(x.href).pathname) }));
      if (list.path !== `/${code}${path}` || list.wide > 0 || list.flags !== 9 || /Nothing to install|for one player|See more|{app}/.test(list.text) || !list.inner.includes(`/${code}/`) || !list.inner.every((x) => existsSync(join(dir, x)))) check(`/${code}${path} is there in that language`, false, JSON.stringify({ ...list, text: 0, inner: list.inner.filter((x) => !existsSync(join(dir, x))) }));
    }
    // The pages of the fifteen translated apps: all in the language, and only Play and Try lead to the English page.
    for (const path of ['chess', 'sudoku', 'solitaire', 'mines', 'snake'].map((x) => `/apps/games/${x}/`).concat(['calendar', 'tasks', 'mail', 'documents', 'spreadsheet', 'pdfs', 'disk', 'vault', 'translator', 'weather'].map((x) => `/apps/tools/${x}/`))) {
      await plain.goto(`${SITE}/${code}${path}`);
      const page = await plain.evaluate(() => ({ path: location.pathname, wide: document.documentElement.scrollWidth - innerWidth, text: document.querySelector('.gsite')?.textContent ?? '', open: [...document.querySelectorAll('a[href]')].map((x) => x.getAttribute('href')).filter((x) => /#(play|try)$/.test(x)) }));
      if (page.path !== `/${code}${path}` || page.wide > 0 || /Nothing to install|Screenshots|Works in|{app}|Sign in to/.test(page.text) || !page.open.length || !page.open.every((x) => x.startsWith(path))) check(`/${code}${path} is there in that language`, false, JSON.stringify({ ...page, text: 0 }));
    }
    await plain.setViewportSize({ width: 1280, height: 720 });
  }
  const german = await b.newContext({ locale: 'de-DE' }), g = await german.newPage();
  await g.goto(`${SITE}/`);
  check('a German browser is offered German once, and stays in English until then', at(g) === '/' && (await g.locator('.offer').count()) === 1);
  await g.click('.offer a'); await g.waitForURL(`${SITE}/de/`);
  await g.goto(`${SITE}/messenger/`); await g.waitForURL(`${SITE}/de/messenger/`);
  check('the choice holds for the next page', (await g.locator('.offer').count()) === 0);
  await g.click('.langs summary'); await g.click('.langs a[lang=en]'); await g.waitForURL(`${SITE}/messenger/`);
  await g.goto(`${SITE}/`);
  check('English again, and it is not asked again', at(g) === '/' && (await g.locator('.offer').count()) === 0);
  // The pages of the apps are a program of their own in English, and plain pages in the other languages.
  await g.click('.lhead [data-nav-apps], .top nav a[href="/apps/"]'); await g.waitForSelector('.gsite .langs');
  check('English stays English on the pages of the apps', at(g) === '/apps/' && (await g.locator('.offer').count()) === 0);
  await g.click('.langs summary'); await g.click('.langs a[lang=de]'); await g.waitForURL(`${SITE}/de/apps/`);
  await g.click('a.gfolder[href="/de/apps/games/"]'); await g.waitForURL(`${SITE}/de/apps/games/`);
  await g.goto(`${SITE}/apps/tools/`); await g.waitForURL(`${SITE}/de/apps/tools/`);
  await g.goto(`${SITE}/apps/games/mines/#play`); await g.waitForSelector('.backdrop');
  check('the chosen language holds on the pages of the apps, and an app itself opens in English', at(g).startsWith('/apps/games/mines/'));
  await g.goto(`${SITE}/apps/games/checkers/`); await g.click('.apcrumbs a[href="/apps/games/"]'); await g.waitForURL(`${SITE}/de/apps/games/`);
  check('from a page that is English only the way back is German', true);
  await german.close();
  await plain.goto(`${SITE}/messenger/`);
  hrefs.push(...await plain.$$eval('a[href^="/"]', (l) => l.map((x) => new URL(x.href).pathname)));
  check('the messenger has a page of its own, with the terms of the post-quantum encryption', /Most secure messenger/.test(await plain.textContent('h1')) && /optional and off by default/.test(await plain.textContent('body')) && ['/apps/tools/calendar/', '/apps/tools/mail/', '/apps/tools/vault/', '/apps/tools/ssh-client/', '/apps/tools/translator/', '/apps/games/builder/'].every((x) => hrefs.includes(x)));
  check('nothing leads to the old addresses', !hrefs.some((x) => /^\/(games|tools)\//.test(x)), hrefs.join(' '));
  for (const h of hrefs) if (!existsSync(join(dir, h))) check(`${h} exists`, false);
  const map = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
  check('the sitemap has the new addresses only', ['/apps/', '/apps/tools/', '/apps/tools/pocket-synth/', '/apps/games/pizza-driver/', '/apps/games/fame/mines/', '/apps/music/'].every((x) => map.includes(`<loc>${INFO}${x}</loc>`)) && !map.includes(`${INFO}/games/`) && !map.includes(`${INFO}/tools/`));
  // ---------- the documentation: one page, Help ----------
  await plain.goto(`${SITE}/help/`);
  const helpText = await plain.textContent('main'), ids = await plain.$$eval('[id]', (l) => l.map((x) => x.id));
  check('Help holds the whole documentation', (await plain.textContent('h1')) === 'Help' && ['install', 'windows', 'mac', 'linux', 'freebsd', 'iphone', 'android', 'questions', 'terminal', 'terminal-send-from-scripts', 'specifications', 'report'].every((x) => ids.includes(x)) && new Set(ids).size === ids.length, ids.join(' '));
  check('a tab for each of the six systems, FreeBSD apart from Linux', (await plain.locator('.tabs label').allTextContents()).join() === 'Windows,macOS,Linux,FreeBSD,iPhone and iPad,Android' && (await plain.locator('.tabs .panel').count()) === 6 && /have not tested a browser on FreeBSD/.test(await plain.textContent('.p-freebsd')));
  // ---------- "What is it?" on the home page leads to the specification ----------
  await plain.goto(`${SITE}/`); await plain.click('.what a'); await plain.waitForURL(`${SITE}/specification/`);
  const specText = await plain.textContent('main'), specIds = await plain.$$eval('[id]', (l) => l.map((x) => x.id)), specLinks = await plain.$$eval('main a[href]', (l) => l.map((x) => x.getAttribute('href')));
  check('What is it? opens the specification, with all its parts', (await plain.textContent('h1')) === 'What is GateCape?' && ['open-source', 'work', 'rest', 'technical', 'platform', 'together', 'chats', 'pq', 'files', 'calls', 'devices', 'account', 'vault', 'disk', 'lines', 'formats', 'connection', 'programs', 'server', 'open', 'limits'].every((x) => specIds.includes(x)) && new Set(specIds).size === specIds.length, specIds.join(' '));
  check('it says: work and rest, open source, not only games', /Everything for work and everything for rest/.test(specText) && /open source/.test(specText) && /not only games/.test(specText) && specLinks.some((x) => /^https:\/\/github\.com\//.test(x)));
  check('every folder of Apps and every tool stands in it', ['Messenger', 'Productivity', 'Office', 'AI', 'Development', 'Business', 'Tools', 'Games', 'Life', 'Media', 'Music', 'VR'].join() === (await plain.locator('#work ~ table:not(#technical ~ *) th').allTextContents()).join() && ['/apps/tools/tuner/', '/apps/tools/vault/', '/apps/games/chess/'].every((x) => specLinks.includes(x)));
  check('its links inside the page find their parts, those to the site their pages', specLinks.every((x) => (x.startsWith('#') ? specIds.includes(x.slice(1)) : !x.startsWith('/') || existsSync(join(dir, x.replace(/#.*/, ''))))), specLinks.join(' '));
  check('it says what is not covered, and promises nothing it cannot keep', ['for example', 'Ordinary mail', 'MultiAI', 'PC', 'Village', 'moderators', 'Privacy'].every((x) => specText.slice(specText.indexOf('What is not end-to-end encrypted')).includes(x)) && !/100\s?%|never be|GmbH|unbreakable|audit/i.test(specText));
  check('Specifications says what the platform gives, and which app uses the Disk', /One account/.test(specText) && /Documents, Spreadsheet, Slides, PDFs, PhotoEdit, VideoEdit, BoomEditor, the Sticker maker, Convert and the Code editor open files from the Disk/.test(specText) && /A letter becomes a plan/.test(specText));
  check('Specifications names the standard and keeps the terms of the post-quantum encryption', /RFC 9420/.test(specText) && /MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519/.test(specText) && /optional and off by default/.test(specText) && /perfect security/.test(specText) && !/sign in with Google\b/i.test(specText + helpText));
  const foot = await plain.$$eval('.foot a', (l) => l.map((x) => `${x.textContent}=${new URL(x.href).pathname}`));
  check('the bottom of the site has one word for all of it', foot.filter((x) => x.endsWith('=/help/')).join() === 'Help=/help/' && !(await plain.locator('.foot h2').allTextContents()).some((x) => /Platforms|Learn/.test(x)), foot.join(' '));
  // ---------- Privacy and Support, linked in the last row of every page. Privacy may still wait (PRIVACY_READY, info/legal.ts) ----------
  const hasPrivacy = existsSync(join(dir, 'privacy', 'index.html')), legal = hasPrivacy ? '/privacy/,/support/' : '/support/';
  for (const u of ['/apps/', '/games/', '/tools/']) {
    const feet = () => [...document.querySelectorAll('.lfoot a')].map((x) => new URL(x.href).pathname).filter((x) => /^\/(privacy|support)\/$/.test(x)).join();
    await plain.goto(`${SITE}${u}`);
    const written = await plain.evaluate(feet), run = await b.newPage();
    await run.goto(`${SITE}${u}`); await run.waitForSelector('.gsite:not(.gseo) .lfoot');
    const shown = await run.evaluate(feet); await run.close();
    check(`${u} has Privacy and Support at its foot too`, written === legal && shown === legal, `${written} ${shown}`);
  }
  await plain.goto(`${SITE}/help/`);
  const legalRow = () => plain.$$eval('.foot .legal a', (l) => l.map((x) => new URL(x.href).pathname).join());
  check('Help has the row with Support, and leads to it', (await legalRow()) === legal && /All the ways to reach us/.test(helpText), foot.join(' '));
  await plain.goto(`${SITE}/`);
  check('the home page has the row too', (await legalRow()) === legal);
  await plain.goto(`${SITE}/support/`);
  const support = await plain.textContent('main'), supportLinks = await plain.$$eval('main a[href^="/"]', (l) => l.map((x) => new URL(x.href)).map((u) => u.pathname + u.hash));
  check('Support tells the ways to reach us', (await plain.textContent('h1')) === 'Support' && /Contact support/.test(support) && /Discussions/.test(support) && /do not describe it in public/.test(support) && ['/help/', '/help/#questions', ...(hasPrivacy ? ['/privacy/', '/privacy/#reports-and-moderation'] : ['/specification/#server'])].every((x) => supportLinks.includes(x)), supportLinks.join(' '));
  check('nothing leads to a Privacy page that is not there', legal.split(',').every((x) => map.includes(`<loc>${INFO}${x}</loc>`)) && (hasPrivacy || ![helpText, support].some((x) => /Privacy page/.test(x)) && !map.includes('/privacy/') && !supportLinks.some((x) => x.startsWith('/privacy/'))));
  if (hasPrivacy) {
    await plain.goto(`${SITE}/privacy/`);
    const privacy = await plain.textContent('main'), privacyLinks = await plain.$$eval('main a[href^="/"]', (l) => l.map((x) => new URL(x.href)).map((u) => u.pathname + u.hash));
    check('Privacy tells what is kept, part by part, and what is switched off', (await plain.textContent('h1')) === 'Privacy' && /Last changed: \d+ \w+ \d{4}/.test(privacy) && ['Market', 'business page', 'Disk', 'Mail', 'Food', 'MET Norway', 'CelesTrak', 'Monobank', 'Google, Microsoft or ORCID', 'hall of fame', 'Hide from others', 'An administrator sees it, also when you are hidden from others', '14 days', '30 days'].every((x) => privacy.includes(x)) && /On our server it is switched off/.test(privacy) && /administrators can see, by your name, which of our apps you open, when and for how long, but never what is in them/.test(privacy) && /Settings, Privacy and Security, App Use/.test(privacy) && /sets no cookies/.test(privacy) && /If that changes, this page changes/.test(privacy) && /exact email/.test(privacy), privacy.slice(0, 200));
    check('it promises nothing it cannot keep and names nobody', !/perfect|100\s?%|never be|GmbH|@[a-z0-9-]+\.[a-z]{2,}/i.test(privacy) && privacyLinks.includes('/specification/#technical') && specIds.includes('technical'));
    check('the links of Support into Privacy find their headings', (await plain.locator('#reports-and-moderation').count()) === 1);
  }
  for (const [from, at, to = '/help/'] of [['/security/', 'technical', '/specification/'], ['/platforms/', 'install'], ['/windows/', 'windows'], ['/mac/', 'mac'], ['/iphone/', 'iphone'], ['/android/', 'android'], ['/terminal/', 'terminal'], ['/linux/', 'terminal']]) {
    const t = existsSync(join(dir, from, 'index.html')) ? readFileSync(join(dir, from, 'index.html'), 'utf8') : '';
    check(`${from} leads to its part of ${to}`, t.includes(`<link rel="canonical" href="${INFO}${to}">`) && t.includes(`content="0; url=${to}#${at}"`) && (to === '/help/' ? ids : specIds).includes(at) && !map.includes(`<loc>${INFO}${from}</loc>`), t.slice(0, 300));
  }
  check('the installer of the terminal program stays where installed programs ask', ['terminal', 'linux'].every((d) => existsSync(join(dir, d, 'install.sh')) && existsSync(join(dir, d, 'version.json'))) && map.includes(`<loc>${INFO}/help/</loc>`) && map.includes(`<loc>${INFO}/specification/</loc>`));
  {
    const q = await b.newPage();
    for (const [from, to] of [['/security/#server', '/specification/#server'], ['/help/#calls', '/specification/#calls'], ['/terminal/#send-from-scripts', '/help/#terminal-send-from-scripts'], ['/windows/', '/help/#windows']]) {
      await q.goto(SITE + from); await q.waitForURL((u) => u.pathname + u.hash === to, { timeout: 10000 }).catch(() => {});
      const u = new URL(q.url());
      check(`an old link ${from} opens ${to}`, u.pathname + u.hash === to && await q.evaluate((h) => !!document.getElementById(h), u.hash.slice(1)), q.url());
    }
    await q.goto(`${SITE}/help/#freebsd`);
    check('the address names the system whose steps are open', await q.isVisible('.p-freebsd') && !(await q.isVisible('.p-windows')));
    await q.close();
  }
  await plain.context().close();

  // ---------- the information site, used ----------
  for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
    const ctx = await b.newContext({ ...opts, deviceScaleFactor: 2, acceptDownloads: true }), p = await ctx.newPage(), asked = [];
    await ctx.route('https://api.capetown-app.site/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    p.setDefaultTimeout(15000); p.on('pageerror', (e) => { if (e.message !== 'gis is not defined') errors.push(e.message); }); // Google's script may not load on a test machine
    p.on('request', (r) => asked.push(r.url()));
    p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
    const fits = () => p.evaluate(() => document.querySelector('.gsite').scrollWidth <= innerWidth && [...document.querySelectorAll('.lhead nav a')].every((a) => { const r = a.getBoundingClientRect(); return !r.width || (r.left >= 0 && r.right <= innerWidth); }));
    await p.goto(`${SITE}/apps/`); await p.waitForSelector('[data-folder=tools]'); await p.waitForTimeout(300);
    check(`${name}: /apps/ shows Games and a folder for each kind of tool`, (await p.locator('[data-folder]').evaluateAll((els) => els.map((e) => e.dataset.folder).join())) === 'games,productivity,office,ai,development,life,media,music,business,vr,tools' && await fits()); await shot(p, `apps-${name}`);
    await p.click('[data-folder=games]'); await p.waitForSelector('a[data-game=chess]');
    check(`${name}: Games opens under its address`, at(p) === '/apps/games/' && await fits());
    check(`${name}: the menu has one way to the apps`, (await p.locator('.lhead nav > a').allTextContents()).join() === 'Apps,Messenger');
    await p.click('a[data-nav-apps]'); await p.waitForSelector('[data-folder=productivity]'); check(`${name}: Apps in the menu leads to the folders`, at(p) === '/apps/');
    await p.click('[data-folder=office]'); await p.waitForSelector('a[data-tool=sheet]'); await p.waitForTimeout(300);
    check(`${name}: a folder has a page of its own`, at(p) === '/apps/office/' && await fits());
    await p.click('.gothers a'); await p.waitForSelector('[data-group=productivity]');
    check(`${name}: Tools has its thirty-nine cards`, at(p) === '/apps/tools/' && (await p.locator('a[data-tool]').count()) === 39 && await fits() && (await p.getAttribute('a[data-tool=shareit]', 'href')) === 'https://share-it.site/'); await shot(p, `tools-${name}`);
    check(`${name}: who has an account finds the way`, (await p.getAttribute('[data-inapp]', 'href')) === `${APP}/apps/tools/`);

    await p.click('a[data-tool=sheet]'); await p.locator('[data-try=sheet]').first().click(); await p.click('button[name=sheet-new]'); await p.waitForSelector('.shgrid');
    check(`${name}: the spreadsheet opens under its address`, at(p) === '/apps/tools/spreadsheet/#try' && /^Spreadsheet/.test(await p.title()));
    if (name === 'desktop') {
      await p.click('.shc[data-k=A1]'); for (const x of ['2', '3', '=A1*A2']) { await p.keyboard.type(x); await p.keyboard.press('Enter'); }
      check('a formula is counted', (await p.textContent('.shc[data-k=A3]')) === '6');
      await p.waitForTimeout(900); await p.reload(); await p.click('button[name=sheet-item]');
      check('the table is still there after a reload', (await p.textContent('.shc[data-k=A3]')) === '6');
    }
    if (name === 'phone') { await p.click('.shc[data-k=A1]'); await p.click('.shc[data-k=A1]'); await p.keyboard.type('Milk'); await p.keyboard.press('Enter'); }
    await p.click('button[name=sheet-save]'); await p.waitForSelector('[data-savework=ready]'); await p.waitForTimeout(200); await shot(p, `save-sheet-${name}`);
    links[`sheet-${name}`] = await p.getAttribute('a[data-keep-link]', 'href');
    check(`${name}: Save leads into the messenger, with the table behind the #`, links[`sheet-${name}`].startsWith(`${APP}/apps/tools/#keep=sheet.`));
    const [csv] = await Promise.all([p.waitForEvent('download'), p.click('button[name=keep-file]')]);
    check(`${name}: or it makes a CSV file`, csv.suggestedFilename() === 'Spreadsheet.csv' && !(await p.$('.keepwork')) && await p.isVisible('.shgrid'));

    await p.goto('about:blank'); await p.goto(`${SITE}/tools/docs/#try`); await p.click('button[name=paper-new]'); await p.waitForSelector('.pppage');
    await p.click('.pppage'); await p.keyboard.type('Dear Ana'); await p.waitForTimeout(900);
    check(`${name}: Documents opens under its address, and its libraries came only now`, at(p) === '/apps/tools/documents/#try' && /^Documents/.test(await p.title()) && (await p.textContent('.pppage')) === 'Dear Ana');
    await p.click('button[name=paper-save]'); await p.waitForSelector('[data-savework=ready]');
    links[`docs-${name}`] = await p.getAttribute('a[data-keep-link]', 'href');
    check(`${name}: a document can be kept in the messenger`, links[`docs-${name}`].startsWith(`${APP}/apps/tools/#keep=docs.`));
    const [word] = await Promise.all([p.waitForEvent('download'), p.click('button[name=keep-file]')]);
    check(`${name}: or it makes a Word file`, word.suggestedFilename() === 'Document.docx' && !(await p.$('.keepwork')));

    // The code editor: a file typed with no account goes along into the messenger, or becomes a file.
    await p.goto('about:blank'); await p.goto(`${SITE}/tools/code/#try`); await p.click('button[name=code-new]'); await p.fill('input[name=code-newname]', 'hi.py'); await p.keyboard.press('Enter'); await p.waitForSelector('.cdwin[data-lang=py]');
    await p.click('.cdhost .cm-content'); await p.keyboard.type('print("hi")'); await p.waitForSelector('.cdhost .tok-string'); await p.waitForSelector('[data-kept=yes]');
    check(`${name}: the code editor opens under its address and colours code`, at(p) === '/apps/tools/code-editor/#try' && /^Code editor/.test(await p.title()) && /Draft in this browser/.test(await p.textContent('.shfoot')));
    await p.click('button[name=code-save]'); await p.waitForSelector('[data-savework=ready]');
    links[`code-${name}`] = await p.getAttribute('a[data-keep-link]', 'href');
    check(`${name}: Save leads into the messenger, with the file behind the #`, links[`code-${name}`].startsWith(`${APP}/apps/tools/#keep=code.`));
    { const [f] = await Promise.all([p.waitForEvent('download'), p.click('button[name=keep-file]')]); check(`${name}: or it makes a file`, f.suggestedFilename() === 'hi.py' && !(await p.$('.keepwork'))); }
    await p.goto('about:blank'); await p.goto(`${SITE}/games/synth/#try`); await p.waitForSelector('.pxkeys'); check(`${name}: the synthesizer is in Music among the tools, and its address among the games leads there`, at(p) === '/apps/tools/pocket-synth/#try' && (await p.locator('.apcrumbs a[href="/apps/music/"]').count()) === 1);
    await p.click('button[name=px-play]');
    check(`${name}: the synthesizer sounds`, await p.waitForFunction(() => { const w = document.querySelector('.pxmeter i')?.style.width; return w && w !== '0%'; }, null, { timeout: 8000 }).then(() => true, () => false));
    await p.click('button[name=synth-send]'); await p.waitForSelector('[data-savework=ready]'); await shot(p, `save-synth-${name}`);
    links[`synth-${name}`] = await p.getAttribute('a[data-keep-link]', 'href');
    check(`${name}: a tune can be kept in the messenger`, links[`synth-${name}`].startsWith(`${APP}/apps/tools/#keep=synth.`));
    await p.click('button[name=keep-file]'); await p.waitForSelector('.pxsaveas');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button[name=track-save]')]);
    check(`${name}: or saved as a file, with no chat in sight`, dl.suggestedFilename() === 'Demo.wav' && (await p.locator('.pxsendto, input[name=sendsearch]').count()) === 0); await shot(p, `save-${name}`);
    await p.click('.pxsaveas button:has-text("Close")');
    await p.click('button[name=px-slot-8]'); await p.click('button[name=px-mic]');
    check(`${name}: the microphone is left to the messenger`, /messenger/.test(await p.textContent('.pxnote')));
    await p.click('.pxhead button[aria-label=Close]'); await p.waitForSelector('.pxkeys', { state: 'detached' });
    check(`${name}: closing leads to its page`, at(p) === '/apps/tools/pocket-synth/' && await p.isVisible('.appage'));

    // The weather: the town is found in the page, and the server is asked about it by name of nobody.
    const told = [], T0 = Math.floor(Date.now() / 3600_000) * 3600;
    await ctx.route('https://api.capetown-app.site/weather', (r) => { if (r.request().method() === 'POST') told.push(r.request().postData()); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' }, body: JSON.stringify({ made: T0, steps: Array.from({ length: 50 }, (_, i) => ({ t: T0 + i * 3600, n: 1, c: 20 + (i % 5), s: 'fair_day', s6: 'fair_day', r: 0, w: 3 })) }) }); });
    await p.goto('about:blank'); await p.goto(`${SITE}/tools/weather/#try`); await p.waitForSelector('input[name=wx-find]');
    check(`${name}: the weather does not ask where one is`, !(await p.$('button[name=wx-here]')) && !told.length);
    await p.fill('input[name=wx-find]', 'Lisboa'); await p.click('button[name=wx-found]'); await p.waitForSelector('.weather[data-weather=ready]');
    check(`${name}: the weather of a town`, (await p.textContent('.wxnow h2')) === 'Lisbon' && told.join() === '{"lat":38.73,"lon":-9.15}', told.join()); await shot(p, `weather-${name}`);

    // Astro: the sky of a town is worked out in the page, and the server is asked for the orbits with nothing at all.
    const orbits = [], epoch = new Date().toISOString().replace('Z', '000');
    await ctx.route('https://api.capetown-app.site/sky/satellites', (r) => { if (r.request().method() === 'POST') orbits.push(r.request().postData() ?? ''); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ made: Date.now(), sats: [25544, 48274, 20580].map((id, i) => ({ name: `SAT ${id}`, id, epoch, mm: 13 + i * 0.2, ecc: 0.001, inc: 60 + i * 5, node: i * 120, peri: 90, anom: i * 100, bstar: 0.0001, dot: 0.00001, ddot: 0 })) }) }); });
    // The town of the Weather, picked a moment ago in this browser, is taken to begin with.
    await p.goto('about:blank'); await p.goto(`${SITE}/tools/astro/#try`); await p.waitForSelector('.astro[data-astro=ready] canvas[data-as-sky=ready]');
    check(`${name}: Astro begins with the town of the Weather`, (await p.textContent('button[name=as-place]')).trim() === 'Lisbon');
    await p.click('button[name=as-place]'); await p.waitForSelector('input[name=as-find]');
    check(`${name}: Astro does not ask where one is`, !(await p.$('button[name=as-here]')));
    await p.fill('input[name=as-find]', 'Porto'); await p.click('button[name=as-found]'); await p.waitForSelector('.astro[data-astro=ready] canvas[data-as-sky=ready]');
    await p.click('button[name=as-tab-sats]'); await p.waitForSelector('[data-as-sats=ready]', { timeout: 20000 });
    check(`${name}: the sky of a town, and the orbits asked for with nothing`, (await p.textContent('button[name=as-place]')).trim() === 'Porto' && orbits.length >= 1 && orbits.join('') === '', orbits.join('|'));
    await p.click('button[name=as-tab-list]'); check(`${name}: with the Moon and seven planets`, (await p.locator('button[name=as-planet]').count()) === 7 && !!(await p.textContent('[data-as-phase]'))); await shot(p, `astro-${name}`);

    // The Market: the list everybody may read is asked of the server with no account; selling asks for the sign-in,
    // and writing to a seller leads to the listing's address in the messenger.
    const mk = { id: 'k7m2p9xqa4', kind: 'sell', title: 'Road bike', body: 'As new.', price: 32000, currency: 'EUR', category: 'sport', place: 'Lisbon', state: 'open', photos: 0, photosAt: 0, at: Date.now(), seller: { name: '', username: null } }, sentWith = [];
    await ctx.route(/^https:\/\/api\.capetown-app\.site\/market/, (r) => { sentWith.push(r.request().headers().authorization ?? ''); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(/\/market\/k7/.test(r.request().url()) ? mk : { listings: [mk] }) }); });
    await p.goto('about:blank'); await p.goto(`${SITE}/tools/market/#try`); await p.waitForSelector('.mkcard[data-listing=k7m2p9xqa4]');
    check(`${name}: the Market shows the list, asked for by nobody`, /320/.test(await p.textContent('.mkcard .mkprice')) && sentWith.length > 0 && sentWith.every((x) => !x) && await fits());
    await p.click('.mkcard'); await p.waitForSelector('.mkone');
    check(`${name}: writing to a seller leads to the listing in the messenger`, (await p.getAttribute('[data-mk-message]', 'href')) === 'https://gatecape.app/market/k7m2p9xqa4' && /a GateCape user/.test(await p.textContent('.mkseller')));
    await p.click('button[name=mk-back]'); await p.click('button[name=mk-sell]'); await p.waitForSelector('[data-need-account]');
    check(`${name}: selling asks for the sign-in`, (await p.getAttribute('[data-account-link]', 'href')) === 'https://gatecape.app/apps/tools/market/' && !(await p.$('.mkform'))); await shot(p, `market-${name}`);
    await p.click('button[name=account-no]');

    // Links that people already have.
    for (const [from, to] of [['/games/mines/', '/apps/games/mines/'], ['/tools/', '/apps/tools/'], ['/games/fame/mines/?level=medium', '/apps/games/fame/mines/?level=medium']]) {
      await p.goto(SITE + from); await p.waitForFunction((x) => location.pathname + location.search === x, to).catch(() => {});
      check(`${name}: ${from} becomes ${to}`, at(p) === to, at(p));
    }
    await p.goto('about:blank'); await p.goto(`${SITE}/games/mines/#play`); await p.waitForSelector('.gamemodal.mines, .rscroll.g-mines'); check(`${name}: with #play the game is open`, at(p) === '/apps/games/mines/#play');
    // By the name alone: the letters a build adds to it can spell anything.
    const ours = (u) => /mls|engine|livekit|\.wasm/i.test(u.replace(/-[\w-]{8}\.js/, '.js'));
    check(`${name}: nothing of the messenger is loaded`, !asked.some(ours), asked.filter(ours).join(' '));
    await ctx.close();
  }

  // ---------- gatecape.app: into the account ----------
  const ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, serviceWorkers: 'block', deviceScaleFactor: 2 });
  const messenger = async (r) => {
    // The web server answers an address it has no file for with the messenger, and there are no files below /apps/.
    const url = r.request().url().replace(APP, DEV);
    try { await r.fulfill({ response: await r.fetch({ url: /^\/apps(\/|$)/.test(new URL(url).pathname) ? `${DEV}/` : url, maxRetries: 3 }) }); } catch { await r.abort().catch(() => {}); }
  };
  await ctx.route(`${APP}/**`, messenger);
  await ctx.route(`${INFO}/**`, (r) => r.fulfill({ contentType: 'text/html', body: 'info' }));
  const p = await ctx.newPage(); p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => { if (!/WebSocket/.test(e.message)) errors.push(e.message); });
  await p.goto(`${APP}/apps/games/mines/`); await p.waitForSelector('[data-opensapp]');
  check('signed out: the sign-in says what comes after it, and names the open page', /The game opens after you sign in/.test(await p.textContent('[data-opensapp]')) && (await p.getAttribute('[data-opensapp] a', 'href')) === `${INFO}/apps/games/mines/`); await shot(p, 'sign-in');
  await p.reload(); await p.waitForSelector('[data-opensapp]'); check('a reload keeps the address', at(p) === '/apps/games/mines/');
  await p.fill('input[type=email]', `appslink${Date.now()}@x.dev`); await p.click('.devlogin button:has-text("Sign in")');
  await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.gamemodal.mines');
  check('after the sign-in the game is open, in the account', at(p) === '/' && !!(await p.$('.sidebar')) && !(await p.$('.landing'))); await shot(p, 'in-account');
  await p.click('.gamemodal.mines button[aria-label="Close"]'); await p.waitForTimeout(400);
  check('closed, it stays closed in the Games folder', !(await p.$('.gamemodal')) && (await p.textContent('.tabhead h1')) === 'Puzzles');
  await p.click('button[name=folderback]').then(() => p.click('button[name=folderback]')); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); await p.waitForTimeout(300);
  check('and does not open again with the folder', !(await p.$('.gamemodal')));
  for (const [path, wait, head] of [['/apps/', '.appfolders', 'Apps'], ['/apps/games/', 'button[name=sub-board]', 'Games'], ['/apps/tools', 'button[name=folder-productivity]', 'Apps'], ['/apps/tools/sheet/', '.shshelf', 'Office'], ['/apps/tools/spreadsheet/', '.shshelf', 'Office'], ['/apps/music/', '.appfolders', 'Apps'], ['/apps/tools/synth/', '.pxkeys', 'Music'], ['/apps/games/synth/', '.pxkeys', 'Music'], ['/apps/games/nothing/', 'button[name=sub-board]', 'Games'], ['/apps/tools/shareit/', 'a[data-tool=shareit]', 'Tools']]) {
    await p.goto(APP + path); await p.waitForSelector(wait).catch(() => {});
    check(`${path} opens in the account`, !!(await p.$(wait)) && (await p.textContent('.tabhead h1')) === head && at(p) === '/', at(p));
  }
  // What was made on the information site comes along, is offered, and is kept only by the button.
  const names = (sel) => p.$$eval(sel, (l) => l.map((x) => x.dataset.sheet ?? x.dataset.tape));
  await p.goto('about:blank'); await p.goto(links['sheet-desktop']); await p.waitForSelector('[data-work=sheet]'); await shot(p, 'keep-offer');
  check('the table is offered, and its link is gone from the address', /Keep "Spreadsheet"\?/.test(await p.textContent('[data-work]')) && at(p) === '/', at(p));
  await p.click('button[name=work-no]'); await p.goto(`${APP}/apps/tools/sheet/`); await p.waitForSelector('.shshelf');
  check('"No, thanks" keeps nothing and does not ask again', (await names('[data-sheet]')).length === 0 && !(await p.$('[data-work]')));
  await p.goto('about:blank'); await p.goto(links['sheet-desktop']); await p.click('button[name=work-keep]'); await p.waitForSelector('.shgrid');
  check('kept, it opens with everything in it', (await p.textContent('.shc[data-k=A3]')) === '6' && (await p.locator('button[name=sheet-save]').count()) === 0);
  await p.click('button[name=sheet-back]'); await p.waitForSelector('[data-sheet]').catch(() => {}); check('and is in the list', (await names('[data-sheet]')).join() === 'Spreadsheet');
  await p.goto('about:blank'); await p.goto(links['docs-desktop']); await p.waitForSelector('[data-work=docs]');
  check('a document is offered too', /Keep "Document"\?/.test(await p.textContent('[data-work]')));
  await p.click('button[name=work-keep]'); await p.waitForSelector('.pppage');
  check('kept, it opens with its text, and can be sent to a chat now', (await p.textContent('.pppage')) === 'Dear Ana' && (await p.locator('button[name=paper-save]').count()) === 0);
  await p.click('.modal.paper > header button[aria-label=Close]');
  await p.goto('about:blank'); await p.goto(links['synth-desktop']); await p.click('button[name=work-keep]'); await p.waitForSelector('.pxkeys');
  check('a tune comes along too, and can be sent to a chat now', (await p.textContent('.pxname')) === 'Demo' && (await p.getAttribute('button[name=synth-send]', 'aria-label')) === 'Send');
  await p.click('button[name=synth-tapes]'); await p.waitForSelector('[data-tape]').catch(() => {}); check('it is among the tapes', (await names('[data-tape]')).join() === 'Demo');
  await p.goto('about:blank'); await p.goto(links['code-desktop']); await p.waitForSelector('[data-work=code]');
  check('a file of the code editor is offered', /Keep "hi.py"\?/.test(await p.textContent('[data-work]')));
  await p.click('button[name=work-keep]'); await p.waitForSelector('.cdwin[data-codeopen="hi.py"]');
  check('kept, it opens in the code editor with its text', (await p.textContent('.cdhost .cm-line')) === 'print("hi")' && /Kept on this device/.test(await p.textContent('.shfoot')));
  const pack = (x) => deflateRawSync(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
  for (const [what, x] of [['no table', 'sheet.' + pack('[]')], ['broken', 'sheet.AAAA'], ['another tool', 'evil.' + pack({ id: 'x', cells: {} })], ['a code file with no text', 'code.' + pack({ id: 'x', name: 'a.py' })], ['a code file that is too long', 'code.' + pack({ id: 'x', name: 'a.py', text: 'a'.repeat(2_000_001) })], ['one that opens into far too much', 'sheet.' + pack('"' + 'a'.repeat(60_000_000) + '"')]]) {
    await p.goto('about:blank'); await p.goto(`${APP}/apps/tools/#keep=${x}`); await p.waitForSelector('button[name=folder-productivity]'); await p.waitForTimeout(700);
    check(`a bad link offers nothing: ${what}`, !(await p.$('[data-work]')) && await p.evaluate(() => localStorage.getItem('capetown.keep')) === null);
  }
  // Signed out: it waits for the sign-in.
  const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', deviceScaleFactor: 2 }); await c2.route(`${APP}/**`, messenger);
  const q = await c2.newPage(); q.setDefaultTimeout(20000); q.on('pageerror', (e) => { if (!/WebSocket/.test(e.message)) errors.push(e.message); });
  await q.goto(links['sheet-phone']); await q.waitForSelector('[data-work-hint=sheet]'); await shot(q, 'keep-sign-in');
  await q.click('button[name=work-drop]'); check('signed out, it can be turned down', !(await q.$('[data-work-hint]')) && await q.evaluate(() => localStorage.getItem('capetown.keep')) === null);
  await q.goto('about:blank'); await q.goto(links['sheet-phone']); await q.waitForSelector('[data-work-hint=sheet]');
  await q.reload(); await q.waitForSelector('[data-work-hint=sheet]');
  await q.fill('input[type=email]', `appskeep${Date.now()}@x.dev`); await q.click('.devlogin button:has-text("Sign in")'); await q.click('.welcome button:has-text("Continue")');
  await q.click('button[name=work-keep]'); await q.waitForSelector('.shgrid');
  check('signed out, the table waits for the sign-in and comes along', (await q.textContent('.shc[data-k=A1]')) === 'Milk'); await c2.close();

  await p.goto(`${APP}/games/doubles/`).catch(() => {}); await p.waitForSelector('.sidebar'); await p.waitForSelector('.gamemodal.doubles');
  check('/games/doubles/ there is the game in the account too', true);
  await p.goto(`${APP}/games/fame/mines/`).catch(() => {}); await p.waitForURL(`${INFO}/**`);
  check('the public halls of fame are on the information site', p.url() === `${INFO}/apps/games/fame/mines/`, p.url());
} catch (e) { console.log(String(e?.stack ?? e).slice(0, 1200)); failed = true; }
check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 800));
await b.close(); server.close(); rmSync(dir, { recursive: true, force: true });
console.log(failed ? 'APPS-SITE FAILED' : 'APPS-SITE PASSED');
process.exit(failed ? 1 : 0);
