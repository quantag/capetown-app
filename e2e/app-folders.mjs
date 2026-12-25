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
const tabApps = '.tabbar button:has-text("Apps")';

try {
  const A = await mk(`af${s}@x.com`, { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 });
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]');
  check('Apps shows the two folders and no game', (await folders(A)) === 'folder-games,folder-tools' && !(await A.$('button[name=app-chess]')) && (await head(A)) === 'Apps');
  await shot(A, 'folders-desktop');
  await A.click('button[name=folder-games]');
  check('Games holds all the games', (await A.$$('.apps .gamegrid button[name^=app-]')).length === 32 && (await head(A)) === 'Games');
  await shot(A, 'folders-games-desktop');
  await A.click('button[name=folderback]');
  check('the arrow leads back to the folders', (await folders(A)) === 'folder-games,folder-tools' && (await head(A)) === 'Apps');
  await A.click('button[name=folder-tools]');
  check('Tools holds no game', (await head(A)) === 'Tools' && !!(await A.$('.toolspage')) && !(await A.$('.toolspage button[name^=app-]')));
  await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]');
  check('from the folders the arrow leads to the chats', await A.isVisible('button[title="Menu"]'));

  const P = await mk(`ap${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await P.click(tabApps);
  check('on a phone the two folders stand side by side', await P.$$eval('.appfolder', (els) => { const [a, c] = els.map((e) => e.getBoundingClientRect()); return els.length === 2 && a.top === c.top && a.left >= 0 && c.right <= innerWidth && a.right < c.left; }));
  await shot(P, 'folders-phone');
  await P.click('button[name=folder-games]');
  check('a phone has the arrow too', await P.isVisible('button[name=folderback]'));
  await shot(P, 'folders-games-phone');
  await P.click('button[name=app-mines]'); await P.waitForSelector('.mines .mfc'); await P.click('.mines button[aria-label="Close"]');
  check('closing a game leaves the folder open', (await head(P)) === 'Games');
  await P.click(tabApps);
  check('pressing Apps again shows the folders', (await folders(P)) === 'folder-games,folder-tools');
  // From the bottom of the long list of games: the folders must come in a scrolling box of their own, at its top.
  // An iPhone kept the old box's position and showed an empty page; Chromium corrects it itself, hence the look at the box.
  for (const back of [tabApps, 'button[name=folderback]']) {
    await P.click('button[name=folder-games]');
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
