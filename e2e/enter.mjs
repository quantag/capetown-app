// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Enter on the home page of gatecape.com: a browser with no account ends in the village there, one with an account
// in its own village at gatecape.app. The way leads over both sites and back, so both are BUILT here and served as
// the web server serves them, under their real addresses: a page that only stands in for one of them once let
// Enter end at the sign-in for everybody without an account.
//
//   node e2e/enter.mjs                 both sites built here
//   ENTER_LIVE=1 node e2e/enter.mjs    the same presses on the sites that are live, after a release
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { buildApp, buildInfo } from './fixtures/info-build.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const INFO = 'https://gatecape.com', APP = 'https://gatecape.app', LIVE = !!process.env.ENTER_LIVE;
let failed = false;
const check = (what, ok, note = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || !note ? '' : `: ${note}`}`); if (!ok) failed = true; };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain', '.xml': 'text/xml', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
/** What Apache answers from a built folder (deploy/apache): the file, a folder's index.html, else the messenger's index.html or the information site's 404. */
const answer = (dir, url, spa) => {
  const path = decodeURIComponent(new URL(url).pathname);
  let file = join(dir, normalize(path));
  if (existsSync(file) && statSync(file).isDirectory()) { if (!path.endsWith('/')) return { status: 301, headers: { location: `${path}/` } }; file = join(file, 'index.html'); }
  if (!existsSync(file) || !file.startsWith(dir)) { if (!spa) return { status: 404, contentType: 'text/html', body: 'not found' }; file = join(dir, 'index.html'); }
  return { status: 200, contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) };
};

const dirs = LIVE ? null : { info: mkdtempSync(join(tmpdir(), 'enter-info-')), app: mkdtempSync(join(tmpdir(), 'enter-app-')) };
if (dirs) { buildInfo(dirs.info); buildApp(dirs.app); }
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const has of [false, true]) {
    const who = has ? 'with an account' : 'with no account';
    const c = await b.newContext({ viewport: { width: 900, height: 700 }, serviceWorkers: 'block' }), p = await c.newPage();
    if (dirs) {
      await c.route(`${INFO}/**`, (r) => r.fulfill(answer(dirs.info, r.request().url(), false)));
      await c.route(`${APP}/**`, (r) => r.fulfill(answer(dirs.app, r.request().url(), true)));
      // Nothing else is needed for the way in: no server, no other site.
      await c.route((u) => u.origin !== INFO && u.origin !== APP, (r) => r.abort());
    }
    // The mark the messenger leaves in a browser where somebody signed in (lib/accounts.ts), set at a file that runs nothing.
    if (has) { await p.goto(`${APP}/robots.txt`); await p.evaluate(() => localStorage.setItem('capetown.accounts', '[{"slot":0}]')); }
    const seen = []; p.on('framenavigated', (f) => { if (f === p.mainFrame()) seen.push(f.url()); });
    await p.goto(`${INFO}/`);
    check(`${who}: the home page has Enter`, await p.locator('.enter a').count() === 1);
    await p.click('.enter a');
    if (has) {
      const ok = await p.waitForFunction(() => location.origin === 'https://gatecape.app' && !location.hash && document.documentElement.classList.contains('known') && !!document.querySelector('#root > *'), null, { timeout: 30000 }).then(() => true, () => false);
      check(`${who}: Enter ends in the messenger, which opens the village for the account`, ok && /^\/(apps\/)?city\/$/.test(new URL(p.url()).pathname), seen.join(' > '));
      await p.waitForTimeout(1500);
      check(`${who}: and stays there`, new URL(p.url()).origin === APP, p.url());
    } else {
      const ok = await p.waitForSelector('.city[data-city=ready]', { timeout: 60000 }).then(() => true, () => false);
      check(`${who}: Enter ends in the village of gatecape.com`, ok && p.url() === `${INFO}/city/`, seen.join(' > '));
      // Pages of gatecape.com from before 1.311 send to this address.
      await p.goto(`${APP}/city/#enter`).catch(() => {});
      check(`${who}: the address older pages send to leads there too`, await p.waitForURL(`${INFO}/city/`, { timeout: 30000 }).then(() => true, () => false), p.url());
    }
    // The other ways in that somebody may have kept or been sent: an address of a public game, tool or list at the
    // messenger's site. With no account it is the page of gatecape.com, never a sign-in; with one, the account's own Apps.
    for (const [from, to] of [['/games/python/', '/apps/games/snake/'], ['/games/python/#play', '/apps/games/snake/#play'], ['/tools/sheet/', '/apps/tools/spreadsheet/'], ['/games/', '/apps/games/'], ['/tools/', '/apps/tools/'], ['/city/', '/city/'], ['/games/fame/python/', '/apps/games/fame/snake/']]) {
      await p.goto('about:blank');
      await p.goto(`${APP}${from}`).catch(() => {});
      const fame = from.includes('/fame/');
      if (has && !fame) {
        const ok = await p.waitForFunction(() => location.origin === 'https://gatecape.app' && document.documentElement.classList.contains('known') && !!document.querySelector('#root > *'), null, { timeout: 30000 }).then(() => true, () => false);
        check(`${who}: gatecape.app${from} stays in the messenger`, ok, p.url());
      } else {
        const ok = await p.waitForFunction((u) => location.href === u && !!document.querySelector('h1, .city'), `${INFO}${to}`, { timeout: 30000 }).then(() => true, () => false);
        check(`${who}: gatecape.app${from} leads to gatecape.com${to}`, ok, p.url());
        if (ok && to.endsWith('#play')) check(`${who}: and the game opens there`, await p.waitForSelector('.gamemodal, [role=dialog]', { timeout: 30000 }).then(() => true, () => false), await p.evaluate(() => document.body.innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, '').slice(0, 600)));
      }
    }
    if (!has && dirs) {
      // Every link of the home page that stays on the site names a page that was written.
      await p.goto(`${INFO}/`);
      const lost = [];
      for (const href of await p.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.href.split('#')[0]))])) if (href.startsWith(`${INFO}/`) && answer(dirs.info, href, false).status === 404) lost.push(href);
      check(`${who}: every link of the home page leads to a page`, !lost.length, lost.join(' '));
    }
    await c.close();
  }
} catch (e) { console.log('FAIL', e.message); failed = true; }
await b.close();
if (dirs) for (const d of Object.values(dirs)) rmSync(d, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
