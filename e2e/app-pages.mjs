// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The page of every game and tool on the information site (lib/appPages, ui/AppPage.tsx) and their addresses
// (lib/addresses.ts): each says in full what the app is, with pictures and a specification, also without scripts, opens
// the app only at the press of Play or Try, and the addresses of before lead to those of today. A new game or tool
// that has no words, no pictures or a wrong name in its address is named here. Needs no server of ours.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfo } from './fixtures/info-build.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url)), INFO = 'https://gatecape.com';
let failed = false;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`); if (!ok) failed = true; };

const dir = mkdtempSync(join(tmpdir(), 'app-pages-'));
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
const b = await chromium.launch();
const errors = [];
const watch = (p) => { p.route('https://api.capetown-app.site/**', (r) => r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })); p.on('pageerror', (e) => errors.push(`${p.url()} ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource|api\.capetown-app\.site/.test(m.text())) errors.push(`${p.url()} ${m.text()}`); }); return p; };
const at = (p) => { const u = new URL(p.url()); return u.pathname + u.search + u.hash; };
// The name of an app as its address has it. The one that differs is the person's own word.
const slug = (name) => ({ 'VR chat': 'vrchat' }[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
try {
  // ---------- every page as the build wrote it, which is what a search engine reads ----------
  const urls = [...readFileSync(join(dir, 'sitemap.xml'), 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(INFO, ''));
  const read = await (await b.newContext({ javaScriptEnabled: false })).newPage();
  const apps = [], titles = new Map();
  for (const kind of ['games', 'tools']) {
    await read.goto(`${SITE}/apps/${kind}/`);
    apps.push(...(await read.$$eval('.lgame[href^="/"]', (l) => l.map((a) => ({ path: a.getAttribute('href'), name: a.querySelector('h3').textContent })))).map((a) => ({ ...a, kind })));
  }
  check(`the lists name all the games and tools (${apps.length})`, apps.filter((a) => a.kind === 'games').length > 30 && apps.filter((a) => a.kind === 'tools').length > 25);
  check('an app has the name people see in its address', apps.every((a) => a.path === `/apps/${a.kind}/${slug(a.name)}/`), apps.filter((a) => a.path !== `/apps/${a.kind}/${slug(a.name)}/`).map((a) => `${a.name} ${a.path}`).join());
  const lacks = [];
  for (const a of apps) {
    const page = await read.request.get(SITE + a.path), html = await page.text();
    await read.setContent(html.replace(/<(script|link)[^>]*(src|stylesheet)[^>]*>/g, ''), { waitUntil: 'domcontentloaded' });
    const has = await read.evaluate(() => {
      const n = (s) => document.querySelectorAll(s).length, ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((x) => JSON.parse(x.textContent));
      return { h1: n('h1'), about: n('#about p'), points: n('.appoints li'), steps: n('.apsteps li'), spec: n('.apspec tr'), faq: n('#questions h3'), shots: [...document.querySelectorAll('.apshots img')].map((i) => ({ src: i.getAttribute('src'), sized: i.hasAttribute('width'), alt: i.alt })), go: document.querySelector('[data-try]')?.getAttribute('href'), words: document.querySelector('.appage')?.textContent.split(/\s+/).length ?? 0, ld: ld.map((x) => x['@type']), crumbs: ld.find((x) => x['@type'] === 'BreadcrumbList')?.itemListElement.map((x) => x.item), title: document.title, canon: document.querySelector('link[rel=canonical]')?.href, near: [...document.querySelectorAll('.apnear a, .apcrumbs a')].map((x) => x.getAttribute('href')) };
    });
    const no = [];
    // The person's rule: nothing sells itself with "no sign-up" or "no account".
    const sells = await read.evaluate(() => /sign.?up|(no|without an?) account|registration|account[^.]{0,3}not needed/i.exec(document.body.textContent.replace(/<[^>]*>/g, ' '))?.[0]);
    if (sells) no.push(`sells itself with "${sells}"`);
    if (page.status() !== 200 || has.canon !== INFO + a.path || !urls.includes(a.path)) no.push(`address (${has.canon})`);
    if (has.h1 !== 1 || has.about < 2 || has.points < 3 || has.steps < 3 || has.spec < 6 || has.faq < 2 || has.words < 250) no.push(`words (${JSON.stringify({ ...has, shots: 0, crumbs: 0, near: 0, ld: 0 })})`);
    if (!has.shots.length || has.shots.some((s) => !s.sized || !s.alt || !existsSync(join(dir, s.src)))) no.push(`pictures (${JSON.stringify(has.shots)})`);
    if (has.go !== `${a.path}${a.kind === 'games' ? '#play' : '#try'}`) no.push(`button (${has.go})`);
    if (!has.ld.includes('FAQPage') || !(has.crumbs?.length >= 3) || ![a.kind === 'games' ? 'VideoGame' : 'WebApplication'].every((t) => has.ld.includes(t))) no.push(`structured data (${has.ld})`);
    for (const p of [...has.near, ...(has.crumbs ?? []).map((x) => x.replace(INFO, ''))]) if (!existsSync(join(dir, p, 'index.html')) || !urls.includes(p)) no.push(`a link to ${p}`);
    if (titles.has(has.title)) no.push(`the title of ${titles.get(has.title)}`);
    titles.set(has.title, a.path);
    if (no.length) lacks.push(`${a.path}: ${no.join('; ')}`);
  }
  check('every app has a page with its description, steps, specification, questions and pictures, readable without scripts', !lacks.length, `\n${lacks.join('\n')}`);
  check('the list for search engines holds only addresses of today that exist', urls.every((u) => existsSync(join(dir, u, 'index.html')) && !/^\/(games|tools)\//.test(u)) && new Set(urls).size === urls.length);
  const folders = urls.filter((u) => /^\/apps\/(?!games\/|tools\/)[a-z]+\/$/.test(u) || /^\/apps\/games\/[a-z-]+\/$/.test(u) && !apps.some((a) => a.path === u) && u !== '/apps/games/fame/');
  let whole = folders.length >= 12;
  for (const f of folders) { await read.goto(SITE + f); whole &&= (await read.locator('h1').count()) === 1 && (await read.locator('.lgame').count()) > 0 && !titles.has(await read.title()) && (await read.getAttribute('link[rel=canonical]', 'href')) === INFO + f; titles.set(await read.title(), f); }
  check(`every folder is a page of its own (${folders.length})`, whole, folders.join());

  // ---------- the addresses of before ----------
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { window.__rules = true; }); // a build of the tests tells no rules to a browser of the tests otherwise (ui/Rules.tsx)
  const p = watch(await ctx.newPage());
  for (const [old, now] of [
    ['/tools/#vr', '/apps/vr/'], ['/tools/vr/', '/apps/tools/vrchat/'], ['/apps/tools/vr/', '/apps/tools/vrchat/'], ['/tools/', '/apps/tools/'], ['/games/', '/apps/games/'], ['/games/#puzzle', '/apps/games/puzzles/'],
    ['/games/python/', '/apps/games/snake/'], ['/games/fame/pit/', '/apps/games/fame/3d-blocks/'], ['/games/synth/', '/apps/tools/pocket-synth/'], ['/tools/sheet/?from=a#x', '/apps/tools/spreadsheet/?from=a#x'], ['/apps/tools/#music', '/apps/music/'],
  ]) {
    await p.goto('about:blank'); await p.goto(SITE + old); await p.waitForSelector('.gsite:not(.gseo) h1');
    check(`${old} is ${now} now`, at(p) === now && (await p.getAttribute('link[rel=canonical]', 'href')).startsWith(INFO + '/apps/'), at(p));
  }

  // ---------- in a browser: the page first, the app at the press of the button ----------
  // A game shows its rules on a scroll the first time.
  await p.goto(`${SITE}/apps/`);
  await p.click('[data-folder=vr]'); await p.waitForSelector('[data-folder-page=vr]');
  check('a folder opens at an address of its own', at(p) === '/apps/vr/' && (await p.title()).startsWith('Virtual reality'), at(p));
  await p.click('[data-tool=vr]'); await p.waitForSelector('[data-app-page=vr]');
  check('a card leads to the page of the app, with nothing open over it', at(p) === '/apps/tools/vrchat/' && !(await p.locator('.backdrop, .trybar').count()), at(p));
  await p.goBack(); await p.waitForSelector('[data-folder-page=vr]'); await p.goBack(); await p.waitForSelector('[data-folder=vr]');
  check('back leads through the folder to Apps', at(p) === '/apps/');
  for (const [path, button, window] of [['/apps/games/mines/', '#play', '.rscroll'], ['/apps/tools/spreadsheet/', '#try', '.shshelf']]) {
    await p.goto(SITE + path); await p.waitForSelector('.gsite:not(.gseo) .appage');
    await p.waitForTimeout(700);
    check(`${path} opens nothing by itself`, !(await p.locator('.backdrop').count()));
    await p.locator('[data-try]').first().click(); await p.waitForSelector(window);
    check('the button opens the app over the page', at(p) === path + button);
    if (button === '#play') { await p.locator('.rscroll button').last().click(); await p.waitForSelector('.gamemodal'); }
    await p.locator('.backdrop [aria-label=Close]').first().click(); await p.waitForFunction(() => !document.querySelector('.backdrop'));
    check('closing leads back to the page', at(p) === path && (await p.locator('.appage').count()) === 1, at(p));
  }
  await p.goto(`${SITE}/apps/games/mines/#play`); await p.waitForSelector('.gamemodal, .rscroll');
  check('a link with #play opens the game at once', true);
  await p.goto(`${SITE}/apps/games/snake/`); await p.waitForSelector('.gsite:not(.gseo) .apshots');
  await p.locator('.apshots a').first().click(); await p.waitForSelector('.apzoom img');
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.apzoom'));
  check('a picture opens large and closes with Escape', at(p) === '/apps/games/snake/');

  // ---------- on a phone nothing goes sideways ----------
  const phone = watch(await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage()), wide = [];
  for (const path of ['/apps/', '/apps/music/', ...apps.map((a) => a.path)]) {
    await phone.goto(SITE + path); await phone.waitForSelector('.gsite:not(.gseo) h1');
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) wide.push(`${path} ${over}`);
  }
  check('no page is wider than a phone', !wide.length, wide.join());
  check('no errors in the pages', !errors.length, `\n${[...new Set(errors)].slice(0, 10).join('\n')}`);
} catch (e) { console.error(e); failed = true; } finally { await b.close(); server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
