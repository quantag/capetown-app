// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Favorites in Apps: the star on every game and tool, the folder that is there while one has a star, and the same stars
// on a person's other device.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.FAVORITES_SHOTS;
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const page = async (opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p) => { await p.goto(URL); await p.fill('input[type=email]', `fav${s}\x40x.com`); await p.click('.devlogin button:has-text("Sign in")'); };
const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 200)); } return false; };
const shot = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
const first = (p) => p.$eval('.appfolders button', (e) => e.name);
const cards = (p) => p.$$eval('.gamecard', (els) => els.map((e) => e.name || `tool-${e.dataset.tool}`).join());
const lit = (p, star) => p.$eval(`button[name=${star}]`, (e) => e.getAttribute('aria-pressed') === 'true');

try {
  const A = await page({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 });
  await signIn(A); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]');
  check('no star, no folder', (await first(A)) === 'folder-games' && !(await A.$('button[name=folder-favorites]')));
  await A.click('button[name=folder-ai]');
  check('every tool of a folder has a star', (await A.$$('.cardstar')).length === (await A.$$('.gamecard')).length);
  await A.click('button[name=star-t-cars]');
  check('the star is lit and opens nothing', await lit(A, 'star-t-cars') && !(await A.$('.modal')) && (await cards(A)).includes('tool-cars'));
  await shot(A, 'star-desktop');
  await A.click('button[name=folderback]');
  check('Favorites stands first', (await first(A)) === 'folder-favorites' && (await A.textContent('button[name=folder-favorites] .small')) === '1 app');
  await A.click('button[name=folder-games]'); await A.click('button[name=sub-all]');
  check('every game has a star', (await A.$$('.cardstar')).length === (await A.$$('.gamecard')).length);
  await A.click('button[name=star-g-chess]'); await A.click('button[name=star-g-solitaire]');
  await shot(A, 'games-desktop');
  await A.click('button[name=folderback]'); await A.click('button[name=folderback]');
  // Share-IT is a link to a site of its own; its star does not open it.
  await A.click('button[name=folder-tools]'); await A.click('button[name=star-t-shareit]');
  check('the star of a link opens no page', await lit(A, 'star-t-shareit') && A.context().pages().length === 1);
  await A.click('button[name=folderback]');
  await shot(A, 'folders-desktop');
  await A.click('button[name=folder-favorites]');
  check('Favorites holds what has a star, and nothing else', (await A.textContent('.tabhead h1')) === 'Favorites' && (await cards(A)) === 'app-chess,app-solitaire,tool-cars,tool-shareit' && !(await A.$('button[name=app-fame]')) && !(await A.isVisible('.appsnone')), await cards(A));
  await shot(A, 'favorites-desktop');
  await A.click('button[name=app-solitaire]'); await A.waitForSelector('.gamemodal.solitaire'); await A.click('.solitaire button[aria-label="Close"]');
  check('a game opens from Favorites and closes back to it', (await A.textContent('.tabhead h1')) === 'Favorites');

  const B = await page({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await signIn(B); await B.click('text=Link to my other device');
  const code = (await B.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.sidebar', { timeout: 40000 }); await B.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  await B.click('.tabbar button:has-text("Apps")');
  check('a new device gets the folder', await until(async () => (await B.textContent('button[name=folder-favorites] .small', { timeout: 500 })) === '4 apps'));
  await shot(B, 'folders-phone');
  await B.click('button[name=folder-favorites]'); await shot(B, 'favorites-phone');
  await B.click('button[name=star-g-chess]');
  check('a star taken off leaves Favorites at once', (await cards(B)) === 'app-solitaire,tool-cars,tool-shareit');
  check('and on the other device, where the folder is open', await until(async () => (await cards(A)) === 'app-solitaire,tool-cars,tool-shareit'), await cards(A));
  for (const x of ['g-solitaire', 't-cars', 't-shareit']) await A.click(`button[name=star-${x}]`);
  check('the last star taken off leaves a word in the open folder', await A.isVisible('.appsnone'));
  await A.click('button[name=folderback]');
  check('and the folder is gone', (await first(A)) === 'folder-games' && !(await A.$('button[name=folder-favorites]')));
  await B.click('button[name=folderback]');
  check('on both devices, and no star comes back', await until(async () => !(await B.$('button[name=folder-favorites]'))) && !(await A.$('button[name=folder-favorites]')));
} catch (e) { ok = false; console.log('FAIL', e.message); }
if (errors.length) { ok = false; console.log('page errors:', errors.join(' | ')); }
await b.close();
console.log(ok ? 'favorites: all pass' : 'favorites: FAILED');
process.exit(ok ? 0 : 1);
