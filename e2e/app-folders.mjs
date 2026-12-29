// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: the folders Games and Tools, on a computer and on a phone. Opening them, the way back, and what is inside.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const head = (p) => p.textContent('.tabhead h1');
const folders = (p) => p.$$eval('.appfolders button', (els) => els.map((e) => e.name).join());
const GAME_SUBS = 'sub-board,sub-puzzle,sub-arcade,sub-action,sub-create,sub-all', ROOT = 'folder-games,folder-productivity,folder-office,folder-ai,folder-development,folder-life,folder-media,folder-music,folder-business,folder-vr,folder-tools';
const names = (p) => p.$$eval('.apps .gamegrid [name^=app-], .apps .gamegrid [name^=tool-], .apps .gamegrid [data-tool]', (els) => els.map((e) => (e.name || `tool-${e.dataset.tool}`).replace(/^(app|tool)-/, '')).join());
const tabApps = '.tabbar button:has-text("Apps")';

try {
  const A = await mk(`af${s}@x.com`, { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 });
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]');
  check('Apps shows the folders and no game or tool', (await folders(A)) === ROOT && !(await A.$('.gamecard')) && !(await A.$('button[name=app-chess]')) && (await head(A)) === 'Apps');
  await shot(A, 'folders-desktop');
  await A.click('button[name=folder-games]');
  check('Games shows its subfolders and no game', (await folders(A)) === GAME_SUBS && !(await A.$('button[name^=app-]:not([name=app-fame])')) && (await head(A)) === 'Games', await folders(A));
  check('a subfolder says how many games it holds', (await A.textContent('button[name=sub-board] .small')) === '5 games' && (await A.textContent('button[name=sub-all] .small')) === '35 games');
  await shot(A, 'subfolders-games-desktop');
  await A.click('button[name=sub-board]');
  check('a subfolder holds its games only', (await names(A)) === 'chess,checkers,reversi,solitaire,preferans' && (await head(A)) === 'Board and cards', await names(A));
  await shot(A, 'subfolder-board-desktop');
  await A.click('button[name=app-solitaire]'); await A.waitForSelector('.gamemodal.solitaire'); await A.click('.solitaire button[aria-label="Close"]');
  check('closing a game leaves the subfolder open', (await head(A)) === 'Board and cards');
  await A.click('button[name=folderback]');
  check('the arrow leads back to the subfolders', (await folders(A)) === GAME_SUBS && (await head(A)) === 'Games');
  let seen = [];
  for (const sub of GAME_SUBS.split(',').slice(0, -1)) { await A.click(`button[name=${sub}]`); seen.push(...(await names(A)).split(',')); await A.click('button[name=folderback]'); }
  await A.click('button[name=sub-all]');
  check('All games holds all the games', (await A.$$('.apps .gamegrid button[name^=app-]')).length === 35 && (await head(A)) === 'All games');
  check('every game is in one subfolder', seen.length === 35 && (await names(A)).split(',').sort().join() === seen.sort().join(), seen.length);
  await shot(A, 'folders-games-desktop');
  await A.click('button[name=folderback]'); await A.click('button[name=folderback]');
  check('the arrow leads back to the folders', (await folders(A)) === ROOT && (await head(A)) === 'Apps');
  // Every kind of tool is a folder of its own beside Games, and every tool is in one of them.
  seen = [];
  for (const f of ROOT.split(',').slice(1)) { await A.click(`button[name=${f}]`); seen.push(...(await names(A)).split(',')); await A.click('button[name=folderback]'); }
  check('every tool is in one folder', seen.length === 38 && new Set(seen).size === 38, seen.join());
  await A.click('button[name=folder-development]');
  check('a folder holds its tools only', (await names(A)) === 'projects,code,vpn,monitor,ssh,db,git,tester,boomedit' && (await head(A)) === 'Development' && !(await A.$('.appfolder')), await names(A));
  await shot(A, 'folder-development-desktop');
  await A.click('button[name=folderback]'); await A.click('button[name=folder-tools]');
  check('Tools holds what fits nowhere else, and no game', (await head(A)) === 'Tools' && (await names(A)) === 'math,translate,vault,shareit' && !(await A.$('.toolspage button[name^=app-]')), await names(A));
  // Share-IT is a site of its own: a new window with no way back to this one, and the messenger stays where it was.
  await A.context().route('https://share-it.site/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Share-IT</title>' }));
  await shot(A, 'folders-tools-desktop');
  const [site] = await Promise.all([A.waitForEvent('popup'), A.click('a[data-tool=shareit]')]);
  await site.waitForLoadState();
  check('Share-IT opens in a window of its own', site.url() === 'https://share-it.site/' && await site.evaluate(() => window.opener === null && document.referrer === '') && (await head(A)) === 'Tools');
  await site.close();
  await A.click('button[name=appsearchopen]'); await A.fill('input[name=appsearch]', 'ma'); await A.waitForSelector('.appsfound .gamecard'); await shot(A, 'search-desktop'); await A.click('button[name=appsearchclose]');
  await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]');
  check('from the folders the arrow leads to the chats', await A.isVisible('button[title="Menu"]'));

  const P = await mk(`ap${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await P.click(tabApps);
  await P.click('button[name=folder-games]');
  check('on a phone the subfolders stand two in a row and fit', await P.$$eval('.appfolder', (els) => { const r = els.map((e) => e.getBoundingClientRect()); return els.length === 6 && r[0].top === r[1].top && r[2].top > r[0].bottom && r.every((x) => x.left >= 0 && x.right <= innerWidth); }));
  await shot(P, 'subfolders-games-phone');
  await P.click(tabApps);
  check('on a phone the folders stand two in a row', await P.$$eval('.appfolder', (els) => { const [a, c] = els.map((e) => e.getBoundingClientRect()); return els.length === 11 && a.top === c.top && a.left >= 0 && c.right <= innerWidth && a.right < c.left; }));
  await shot(P, 'folders-phone');
  await P.click('button[name=folder-productivity]'); await P.waitForSelector('button[name=tool-calendar]');
  check('the tools fit on a phone', await P.$$eval('.toolspage .gamecard', (els) => els.length >= 3 && els.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.scrollHeight <= e.clientHeight + 1; })));
  await shot(P, 'folders-tools-phone');
  await P.click('button[name=folderback]');
  await P.click('button[name=folder-games]'); await P.click('button[name=sub-all]');
  check('a phone has the arrow too', await P.isVisible('button[name=folderback]'));
  await shot(P, 'folders-games-phone');
  await P.click('button[name=app-mines]'); await P.waitForSelector('.mines .mfc'); await P.click('.mines button[aria-label="Close"]');
  check('closing a game leaves the folder open', (await head(P)) === 'All games');
  await P.click(tabApps);
  check('pressing Apps again shows the folders', (await folders(P)) === ROOT);
  // The search looks through all folders by name; an app opens over the results.
  const found = (p) => p.$$eval('.appsfound .gamecard', (els) => els.map((e) => e.name || `tool-${e.dataset.tool}`).join());
  await P.click('button[name=appsearchopen]');
  check('the search opens ready to type, over the folders', await P.$eval('input[name=appsearch]', (e) => document.activeElement === e) && (await folders(P)) === ROOT);
  await P.fill('input[name=appsearch]', 'CAL'); await P.waitForSelector('.appsfound');
  check('a tool is found by a part of its name', (await found(P)) === 'tool-calendar', await found(P));
  await P.fill('input[name=appsearch]', 'ma');
  check('games and tools are found together', (await found(P)).includes('app-maze') && (await found(P)).includes('tool-mail'), await found(P));
  check('the results stand two in a row and fit', await P.$$eval('.appsfound .gamecard', (els) => { const r = els.map((e) => e.getBoundingClientRect()); return r[0].top === r[1].top && r.every((x) => x.left >= 0 && x.right <= innerWidth); }));
  await shot(P, 'search-phone');
  await P.fill('input[name=appsearch]', 'mines'); await P.click('.appsfound button[name=app-mines]'); await P.waitForSelector('.mines .mfc'); await P.click('.mines button[aria-label="Close"]');
  check('closing a game leads back to the results', (await found(P)) === 'app-mines' && (await P.inputValue('input[name=appsearch]')) === 'mines');
  await P.fill('input[name=appsearch]', 'share it'); check('spaces and dashes do not matter', (await found(P)) === 'tool-shareit');
  await P.fill('input[name=appsearch]', 'village'); check('the village is found', await P.isVisible('.appsfound button[name=city-enter]') && !(await P.isVisible('.appsnone')));
  await P.fill('input[name=appsearch]', 'zzzz'); check('no match says so', (await found(P)) === '' && await P.isVisible('.appsnone'));
  await P.click('button[name=appsearchclose]');
  check('closing the search shows the folders', (await folders(P)) === ROOT && (await head(P)) === 'Apps');
  await P.click('button[name=folder-games]'); await P.click('button[name=appsearchopen]'); await P.fill('input[name=appsearch]', 'weather');
  check('a search inside a folder looks everywhere', (await found(P)) === 'tool-weather');
  await P.press('input[name=appsearch]', 'Escape');
  check('Escape leads back to the folder', (await head(P)) === 'Games' && (await folders(P)) === GAME_SUBS);
  await P.click('button[name=appsearchopen]'); await P.fill('input[name=appsearch]', 'chess'); await P.click(tabApps);
  check('pressing Apps ends the search', (await folders(P)) === ROOT && !(await P.$('input[name=appsearch]')));
  // From the bottom of the long list of games: the folders must come in a scrolling box of their own, at its top.
  // An iPhone kept the old box's position and showed an empty page; Chromium corrects it itself, hence the look at the box.
  for (const back of [tabApps, 'button[name=folderback]']) {
    await P.click('button[name=folder-games]'); await P.click('button[name=sub-all]');
    await P.click('button[name=app-kingdoms]'); await P.waitForSelector('.gamemodal.kingdoms'); await P.click('.kingdoms button[aria-label="Close"]');
    const far = await P.$eval('.sidescroll', (el) => { el.dataset.old = '1'; return el.scrollTop; });
    await P.click(back);
    check(`the folders are in sight after a game low in the list (${back === tabApps ? 'Apps' : 'arrow'})`, far > 500 && await P.$eval('.sidescroll', (el) => !el.dataset.old && el.scrollTop === 0) && await P.$eval('.appfolder', (el) => { const r = el.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }));
  }
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok ? 0 : 1);
