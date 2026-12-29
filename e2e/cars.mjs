// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Cars. The library is looked through in the page; a car is named by its photo with the real model
// (49 MB, served by the dev server), under the live site's Content-Security-Policy, and the photo is sent nowhere.
// CARS_PHOTO=<file>,<words of the expected name> adds a real photo to the run (none is kept in the repository).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.CARS_SHOTS ?? '/mnt/project-files/capetown/cars';
const CSP = /Content-Security-Policy "([^"]+)"/.exec(readFileSync(new globalThis.URL('../deploy/apache/capetown-site.conf', import.meta.url), 'utf8'))[1];
const b = await chromium.launch(), s = Date.now(), errors = [], sent = [];
let ok = true;
const pack = (x) => /\/cars\/[0-9a-f]{32}\.bin/.test(x);
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const shot = async (p, n) => { await p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {}); await p.locator('.modal.cars').screenshot({ path: `${SHOTS}/${n}-window.png` }).catch(() => {}); };
const C = '.modal.cars', see = (p, x, timeout = 120_000) => p.waitForSelector(`[data-see=${x}]`, { timeout });
async function open(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push({ url: r.url(), size: (r.postDataBuffer() ?? Buffer.alloc(0)).length })); p.on('websocket', (w) => w.on('framesent', (f) => sent.push({ url: 'ws', size: f.payload.length })));
  p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  // The worker runs under the policy its own file comes with: here the one of the live site, which must allow the program that reads a picture.
  await ctx.route(/\/lib\/cars\/worker\.ts/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, headers: { ...a.headers(), 'content-security-policy': CSP } }); });
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  if (opts.isMobile) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-life]'); await p.click('button[name=tool-cars]'); await p.waitForSelector(`${C}[data-cars=home]`);
  return p;
}
// A picture with no car in it: lines of text, drawn in the page.
const page = (p) => p.evaluate(() => new Promise((done) => {
  const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#111'; g.font = '22px serif';
  for (let i = 0; i < 14; i++) g.fillText('The quick brown fox jumps over the lazy dog and reads on.', 24, 44 + i * 30);
  c.toBlob((x) => x.arrayBuffer().then((a) => done([...new Uint8Array(a)])), 'image/png');
}));

try {
  const A = await open({ viewport: { width: 1200, height: 860 } }, `cars${s}@x.com`);
  check('the library opens with its makes, and nothing of the recogniser is loaded', (await A.locator('.crmakes button').count()) === 24 && /10,\d\d\d cars of 6\d\d makes/.test(await A.textContent(C)) && !sent.some((x) => pack(x.url)));
  await shot(A, 'home');
  await A.fill('input[name=cr-find]', 'golf mk7');
  check('a car is found by words of its name', /Volkswagen Golf Mk7/.test(await A.textContent('.crlist button[name=cr-car] .rowtitle')));
  await A.fill('input[name=cr-find]', 'skoda');
  check('letters with and without marks are the same, and a make is offered', (await A.getAttribute('.crlist button[name=cr-make]', 'data-make')) === 'Škoda');
  await A.fill('input[name=cr-find]', 'tesla model 3'); await A.click('.crlist button[name=cr-car]'); await A.waitForSelector(`${C}[data-cars=car]`);
  const text = await A.textContent(C);
  check('a car shows its facts', /Tesla Model 3/.test(await A.textContent('[data-car-name]')) && /Made since 2017/.test(text) && /sedan/.test(text) && /electric/.test(text) && /4\.\d\d m/.test(text), text.slice(0, 300));
  check('it leads to its page on Wikipedia, in a new tab', (await A.getAttribute('a.crout', 'href')) === 'https://en.wikipedia.org/wiki/Tesla_Model_3' && (await A.getAttribute('a.crout', 'rel')) === 'noopener noreferrer');
  await shot(A, 'car');
  await A.click('button[name=cr-mark]'); await A.waitForSelector('button[name=cr-mark][aria-pressed=true]');
  await A.click('button[name=cr-back]'); await A.fill('input[name=cr-find]', '');
  check('a marked car is in My cars', /Tesla Model 3/.test(await A.textContent('section[aria-label="My cars"]')));
  await A.click('button[name=cr-make][data-make=Volkswagen]'); await A.waitForSelector(`${C}[data-cars=make]`);
  check('a make lists its cars', (await A.locator('.crlist button[name=cr-car]').count()) > 150);
  await shot(A, 'make');
  await A.fill('input[name=cr-in]', 'beetle');
  check('and finds among them', /Beetle/.test(await A.textContent('.crlist button[name=cr-car] .rowtitle')));
  await A.click('button[name=cr-back]');

  // Which car is this?
  await A.click('button[name=cr-photo]'); await see(A, 'missing');
  check('it says what has to be downloaded, and loads nothing by itself', /49 MB/.test(await A.textContent('.crget')) && !sent.some((x) => pack(x.url)));
  await A.click('button[name=cr-load]'); await see(A, 'ready');
  check('the download came from our own site', sent.filter((x) => pack(x.url)).length === 2 && sent.filter((x) => pack(x.url)).every((x) => x.url.startsWith(URL)));
  const before = sent.length;
  await A.setInputFiles('input[name=cr-file]', { name: 'page.png', mimeType: 'image/png', buffer: Buffer.from(await page(A)) });
  await see(A, 'none');
  check('a page of text is no car', /No car found/.test(await A.textContent('.crsee')));
  if (process.env.CARS_PHOTO) {
    const [file, ...words] = process.env.CARS_PHOTO.split(',');
    await A.setInputFiles('input[name=cr-file]', file); await see(A, 'seen');
    const names = await A.locator('button[name=cr-guess] .rowtitle').allTextContents();
    check(`the photo is named (${names.join(' / ')})`, names.length === 5 && names.some((n) => words.every((w) => n.toLowerCase().includes(w.toLowerCase()))));
    await shot(A, 'photo');
    await A.click('button[name=cr-guess]'); await A.waitForSelector(`${C}[data-cars=car]`); await A.click('button[name=cr-back]');
  }
  // Nothing as large as a picture left the page, and nothing went anywhere but our own addresses.
  const after = sent.slice(before);
  check('the photo was sent nowhere', after.every((x) => x.size < 4000 && (x.url === 'ws' || x.url.startsWith(URL) || x.url.startsWith('http://localhost:') || x.url.startsWith('blob:') || x.url.startsWith('data:'))), JSON.stringify(after.filter((x) => x.size >= 4000).slice(0, 3)));

  // Closed and opened again: the download is still there, and the marked car too.
  await A.click(`${C} button[aria-label=Close]`); await A.click('button[name=tool-cars]'); await A.waitForSelector(`${C}[data-cars=home]`);
  const n = sent.filter((x) => pack(x.url)).length;
  await A.click('button[name=cr-photo]'); await see(A, 'ready');
  check('the download is kept', sent.filter((x) => pack(x.url)).length === n);
  await A.click('button[name=cr-forget]'); await see(A, 'missing');
  check('and can be deleted', !(await A.evaluate(() => caches.has('capetown-cars'))));

  // A phone.
  const P = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, `carsp${s}@x.com`);
  check('on a phone the window fills the screen and nothing sticks out', await P.evaluate(() => { const r = document.querySelector('.modal.cars').getBoundingClientRect(); return r.width === innerWidth && document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.modal.cars .body *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1); }));
  await shot(P, 'phone');
  await P.click('button[name=cr-make][data-make=Toyota]'); await P.click('.crlist button[name=cr-car]'); await P.waitForSelector(`${C}[data-cars=car]`);
  check('a car fits on a phone', await P.evaluate(() => [...document.querySelectorAll('.modal.cars .body *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)));
  await shot(P, 'phone-car');
  check('no errors in the pages', !errors.length, errors.join(' | '));
} catch (e) { ok = false; console.error(e); } finally { await b.close(); }
process.exit(ok ? 0 : 1);
