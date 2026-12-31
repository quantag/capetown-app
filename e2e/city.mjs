// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The city of apps on the information site, built and served here as the web server does it: the Enter button on
// the home page, the town in 3D with a door for every game and tool, walking to a door, opening what is behind it
// over the city and coming back. Also what the page is without scripts, and that nothing of the city is downloaded
// before Enter is pressed. A browser driven by a test draws 3D by hand, so the city paints only now and then here.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfo } from './fixtures/info-build.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const SHOTS = '/mnt/project-files/capetown/city/';
const root = fileURLToPath(new URL('..', import.meta.url));
let failed = false;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`); if (!ok) failed = true; };
try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no design folder on this machine */ }

const dir = process.env.CITY_BUILT ?? mkdtempSync(join(tmpdir(), 'city-'));
if (!process.env.CITY_BUILT) buildInfo(dir);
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

// Where the hidden portal stands: from the plan itself, which knows nothing of colours.
const web = join(root, 'apps/web'), { runnerImport } = await import(join(web, 'node_modules/vite/dist/node/index.js'));
const load = async (file) => (await runnerImport(join(web, 'src/lib', file), { root: web, configFile: false, logLevel: 'error' })).module;
const PORTAL = (await load('city/plan.ts')).plan((await load('citySite.ts')).cityLists()).portals[0];

const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const at = (p) => new URL(p.url()).pathname;
const shot = (p, name) => p.screenshot({ path: `${SHOTS}${name}.png` }).catch(() => {});
try {
  // ---------- without scripts ----------
  const plain = await (await b.newContext({ javaScriptEnabled: false })).newPage();
  await plain.goto(`${SITE}/`);
  check('the home page has the button Enter, which leads to the city', (await plain.textContent('.enter a')) === 'Enter' && (await plain.getAttribute('.enter a', 'href')) === '/city/');
  const r = await plain.goto(`${SITE}/city/`);
  const links = await plain.$$eval('.gcitydoors a', (l) => l.map((x) => x.getAttribute('href')));
  check('the city is a page of its own, with every door as a plain link', r.status() === 200 && /^GateCape Village/.test(await plain.title()) && (await plain.getAttribute('link[rel=canonical]', 'href')) === 'https://gatecape.com/city/' && links.includes('/apps/games/chess/') && links.includes('/apps/tools/spreadsheet/') && links.length > 40, `${await plain.title()} ${links.length}`);
  check('the list for search engines names the city', readFileSync(join(dir, 'sitemap.xml'), 'utf8').includes('https://gatecape.com/city/'));
  check('it does not sell itself with "no sign-up"', !/sign.?up|no account|registration/i.test(await plain.textContent('body')));

  // ---------- the city ----------
  for (const [name, options] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', devices['iPhone 14']]]) {
    const p = await (await b.newContext(options)).newPage(), asked = [];
    p.setDefaultTimeout(60000); p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (q) => asked.push(new URL(q.url()).pathname));
    // A picture missing in the lists of games and tools under the city is those lists' matter, not the city's.
    p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); }); p.on('response', (q) => { if (q.status() >= 400 && !/\/shots\//.test(q.url())) errors.push(`${q.status()} ${q.url()}`); });
    await p.goto(`${SITE}/`); await p.waitForLoadState('networkidle');
    check(`${name}: the home page downloads no program at all, so nothing of the city`, !asked.some((u) => /\.js$/.test(u) && u !== '/info.js'), asked.filter((u) => /\.js$/.test(u)).join(' '));
    await shot(p, `${name}-home`);
    asked.length = 0; await p.goto(`${SITE}/games/`); await p.waitForSelector('a[data-game=chess]'); await p.waitForLoadState('networkidle');
    check(`${name}: the games page does not download the city either`, !asked.some((u) => /three|City/i.test(u)), asked.filter((u) => /three|City/i.test(u)).join(' '));
    await p.goto(`${SITE}/`); await p.click('.enter a');
    await p.waitForSelector('.city[data-city=ready]');
    check(`${name}: a visitor is asked whether to meet the others, and may walk alone`, await p.waitForSelector('[data-told=guest]', { timeout: 10000 }).then(() => true, () => false)); await p.click('button[name=cityalone]');
    check(`${name}: Enter opens the city, and now its program is here`, at(p) === '/city/' && asked.some((u) => /three/.test(u)) && (await p.title()).startsWith('GateCape Village'));
    await p.waitForTimeout(1200); await shot(p, `${name}-arrive`);
    check(`${name}: one arrives on the square, at no door`, (await p.getAttribute('.city', 'data-near')) === '' && !(await p.$('.cyopen')));
    check(`${name}: no VR button where there is no headset`, !(await p.$('button[name=cityvr]')));
    check(`${name}: the stick for the thumb is there on a phone only`, (await p.isVisible('.cystick')) === (name === 'phone'));

    // Places lists every door; choosing one walks there.
    await p.click('button[name=cityplaces]');
    const places = await p.$$eval('[data-places] [data-walk]', (l) => l.map((x) => x.dataset.walk));
    check(`${name}: Places lists the gate and every game and tool`, places[0] === 'messenger' && ['chess', 'mines', 'ahoy', 'sheet', 'weather', 'shareit'].every((id) => places.includes(id)) && places.length > 40, String(places.length));
    await shot(p, `${name}-places`);
    await p.click('[data-walk=mines]'); await p.waitForSelector('.city[data-near=mines]');
    check(`${name}: one walks to the door of Mines and gets its button`, (await p.textContent('.cyopen b')) === 'Mines' && (await p.getAttribute('.cyopen', 'href')) === '/apps/games/mines/');
    await p.waitForSelector('[data-scroll=mines]');
    check(`${name}: a scroll says what Mines is, and covers neither its button nor the map`, (await p.textContent('.cyscroll h2')) === 'Mines' && await p.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect(), s = box('.cyscroll');
      return s.left >= 0 && s.right <= innerWidth && ['.cyopen', '.cysmall', '.cytop .cyleave'].every((q) => { const o = box(q); return s.right <= o.left || o.right <= s.left || s.bottom <= o.top || o.bottom <= s.top; });
    }));
    await p.waitForTimeout(1500); await shot(p, `${name}-door`);

    // The door opens the game over the city, and closing it leads back to the city.
    if (name === 'desktop') await p.keyboard.press('Enter'); else await p.click('.cyopen');
    await p.waitForSelector('.backdrop.top');
    check(`${name}: the door opens Mines at its own address, over the city, which waits`, at(p) === '/apps/games/mines/' && (await p.$eval('.city', (c) => c.inert)) && (await p.title()).startsWith('Mines'));
    await p.waitForTimeout(600); await shot(p, `${name}-game`);
    await p.goBack(); await p.waitForFunction(() => !document.querySelector('.backdrop.top'));
    check(`${name}: back leads to the city, still at that door`, at(p) === '/city/' && (await p.getAttribute('.city', 'data-near')) === 'mines' && !(await p.$eval('.city', (c) => c.inert)));
    await p.waitForTimeout(900); check(`${name}: Mines was opened now, so its scroll is gone`, !(await p.$('.cyscroll')));

    // Walking by hand leaves the door.
    if (name === 'desktop') { await p.keyboard.down('KeyS'); await p.waitForSelector('.city[data-near=""]'); await p.keyboard.up('KeyS'); } else {
      const s = await p.locator('.cystick').boundingBox();
      await p.locator('.cystick').dispatchEvent('pointerdown', { pointerId: 7, clientX: s.x + s.width / 2, clientY: s.y + s.height / 2, bubbles: true });
      await p.locator('.cystick').dispatchEvent('pointermove', { pointerId: 7, clientX: s.x + s.width / 2, clientY: s.y + s.height - 4, bubbles: true });
      await p.waitForSelector('.city[data-near=""]'); await p.locator('.cystick').dispatchEvent('pointerup', { pointerId: 7, bubbles: true });
    }
    check(`${name}: walking away, the button is gone`, !(await p.$('.cyopen')));

    // The map: where one is, what is in each house, and a way there.
    await p.click('button[name=citymap]'); await p.waitForSelector('[data-map] [data-me]');
    check(`${name}: the map shows every house and oneself, and nobody else here`, (await p.locator('[data-map] [data-house]').count()) > 6 && (await p.locator('[data-map] [data-person]').count()) === 0 && !/Who is here/.test(await p.textContent('[data-map]')));
    await p.click('[data-map] [data-house=games]'); await shot(p, `${name}-map`);
    await p.click('[data-map] [data-walk=chess]'); await p.waitForSelector('.city[data-near=chess]');
    check(`${name}: a house on the map shows its doors, and one leads there`, !(await p.$('[data-map]')));
    await p.click('button[name=scrollaway]'); await p.waitForTimeout(700); check(`${name}: a scroll can be put away, and the door stays`, !(await p.$('.cyscroll')) && await p.isVisible('.cyopen'));

    // The portal, and the other planet behind it, which is fetched only now.
    check(`${name}: nothing of the other planet is downloaded in the village`, !asked.some((u) => /planet/i.test(u)));
    await p.click('button[name=cityplaces]'); await p.click('[data-walk=info]'); await p.waitForSelector('[data-scroll=info]'); await shot(p, `${name}-info`);
    check(`${name}: at the info point one reads what this world is, and gets on from there`, /Not only games/.test(await p.textContent('[data-scroll=info]')) && await p.isVisible('[data-scroll=info] a[href$="/privacy/"]') && /\/specification\/$/.test(await p.getAttribute('.cyopen', 'href')));
    await p.click('button[name=scrollaway]'); check(`${name}: its scroll can be put away`, !(await p.$('[data-scroll=info]')));
    // The portal is hidden: neither Places nor the map leads there. The plan tells the test where it is.
    await p.click('button[name=cityplaces]'); check(`${name}: Places says that there are portals, and not where`, /two portals are hidden/.test(await p.textContent('[data-places]')) && !(await p.$('[data-walk=portal]'))); await p.click('button[name=cityplaces]');
    await p.click('button[name=citymap]'); await p.waitForSelector('[data-map] [data-me]'); check(`${name}: the map says nothing of a portal`, !/portal/i.test(await p.innerHTML('[data-map]')));
    const spot = await p.evaluate(([x, z]) => { const s = document.querySelector('[data-map] svg'), q = new DOMPoint(x, z).matrixTransform(s.getScreenCTM()); s.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: q.x, clientY: q.y })); return [q.x, q.y]; }, [PORTAL.sx, PORTAL.sz]);
    // The way may lead through the ring itself, and then one is there already.
    await p.waitForSelector('.city[data-near=portal], .city[data-where=planet]', { timeout: 90000 }).catch(() => check(`${name}: walking to the portal`, false, spot.join())); await shot(p, `${name}-portal`);
    if (!(await p.$('.city[data-where=planet]'))) await p.click('.cyopen', { timeout: 5000 }).catch(() => {}); await p.waitForSelector('.city[data-where=planet]', { timeout: 60000 }); await p.waitForTimeout(2500); await shot(p, `${name}-planet`);
    check(`${name}: the portal leads to the other planet, which says how to get back`, asked.some((u) => /planet/i.test(u)) && at(p) === '/city/' && /portal behind you leads back/.test(await p.textContent('.cyhelp')) && !(await p.$('button[name=citymap]')) && await p.isVisible('button[name=citysound]'));
    await p.click('button[name=cityback]'); await p.waitForSelector('.city[data-where=village]');
    check(`${name}: and a button leads back to the village from anywhere`, await p.isVisible('button[name=citymap]'));

    // A tool, and the gate.
    await p.click('button[name=cityplaces]'); await p.click('[data-walk=sheet]'); await p.waitForSelector('.city[data-near=sheet]');
    await p.click('.cyopen'); await p.waitForSelector('button[name=sheet-new]');
    check(`${name}: a tool opens the same way`, at(p) === '/apps/tools/spreadsheet/');
    await p.goBack(); await p.waitForSelector('.city[data-near=sheet]:not([inert])');
    await p.click('button[name=cityplaces]'); await p.click('[data-walk=shareit]'); await p.waitForSelector('.city[data-near=shareit]');
    check(`${name}: a site of its own is a link that opens beside the city`, (await p.getAttribute('.cyopen', 'target')) === '_blank' && /^https:\/\/share-it\.site/.test(await p.getAttribute('.cyopen', 'href')) && (await p.textContent('.cyopen')).startsWith('Visit'));
    await p.click('button[name=cityplaces]'); await p.click('[data-walk=messenger]'); await p.waitForSelector('.city[data-near=messenger]');
    await p.waitForTimeout(1200); await shot(p, `${name}-gate`);
    await Promise.all([p.waitForURL(`${SITE}/messenger/`), p.click('.cyopen')]);
    check(`${name}: the gate leads to the messenger's page`, at(p) === '/messenger/');
    await p.goto(`${SITE}/city/`); await p.waitForSelector('.city[data-city=ready]'); await p.click('.cyleave'); await p.waitForURL(`${SITE}/`);
    check(`${name}: the cross leaves the city for the home page`, at(p) === '/');
    // Detail: how much this device draws. The choice builds the picture anew where one stands, and stays in this browser.
    if (name === 'desktop') {
      const p = await (await b.newContext({ viewport: { width: 1100, height: 720 } })).newPage(); await p.goto(`${SITE}/city/`); await p.waitForSelector('.city[data-city=ready]', { timeout: 60000 });
      await p.click('button[name=cityplaces]'); await p.click('[data-walk=mines]'); await p.waitForSelector('.city[data-near=mines]');
      const state = () => p.evaluate(() => { const c = document.querySelector('.city'); return `${c.dataset.detail} ${c.dataset.drawn} ${c.dataset.near}`; });
      const pick = async (d) => { await p.click('button[name=cityplaces]'); await p.click(`button[name=citydetail][value=${d}]`); await p.waitForSelector(`.city[data-city=ready][data-detail=${d}]`, { timeout: 60000 }); await p.waitForSelector('.city[data-near=mines]', { timeout: 10000 }).catch(() => {}); return state(); };
      check('desktop: Detail begins with Auto', (await state()).startsWith('auto '));
      check('desktop: High draws the full picture, and one still stands at the door', await pick('high') === 'high full mines', await state());
      await shot(p, 'desktop-detail-high');
      check('desktop: Low draws the lighter picture', await pick('low') === 'low light mines', await state()); const coarse = await p.evaluate(() => document.querySelector('.city canvas').width);
      await shot(p, 'desktop-detail-low');
      check('desktop: Medium draws the lighter picture with more pixels than Low', await pick('medium') === 'medium light mines' && await p.evaluate(() => document.querySelector('.city canvas').width) > coarse * 1.5, await state());
      await p.reload(); await p.waitForSelector('.city[data-city=ready]', { timeout: 60000 });
      check('desktop: the choice is still there after a reload, in this browser only', (await state()).startsWith('medium light') && await p.evaluate(() => localStorage.getItem('capetown.city.detail')) === 'medium');
      await p.click('button[name=cityplaces]'); check('desktop: the chosen level is marked', await p.getAttribute('button[name=citydetail][value=medium]', 'aria-pressed') === 'true');
      await p.click('button[name=citydetail][value=auto]'); await p.waitForSelector('.city[data-city=ready][data-detail=auto]', { timeout: 60000 });
      check('desktop: Auto forgets the choice', await p.evaluate(() => localStorage.getItem('capetown.city.detail')) === null);
      await p.context().close();
    }
    await p.context().close();
  }

  // ---------- Enter for somebody who has an account ----------
  // The two sites are played here: gatecape.com is what was built, gatecape.app answers as the real one does: /city/ is a written page without boot.js that sends on to /apps/city/ (leaveForApps in lib/place.ts), any other address runs boot.js.
  for (const has of [false, true]) {
    const c = await b.newContext({ bypassCSP: true, viewport: { width: 900, height: 700 } }), p = await c.newPage(), boot = readFileSync(join(root, 'apps/web/public/boot.js'), 'utf8');
    await c.route('https://gatecape.com/**', async (r) => { const u = new URL(r.request().url()), got = await fetch(SITE + u.pathname); return r.fulfill({ status: got.status, contentType: got.headers.get('content-type'), body: Buffer.from(await got.arrayBuffer()) }); });
    await c.route('https://gatecape.app/**', (r) => (r.request().url().endsWith('/boot.js') ? r.fulfill({ contentType: 'text/javascript', body: boot }) : r.fulfill({ contentType: 'text/html', body: new URL(r.request().url()).pathname === '/city/' ? '<!doctype html><title>village</title><script>location.replace("/apps" + location.pathname + location.search + location.hash)</script>' : '<!doctype html><title>app</title><script src="/boot.js"></script><p id="there">app</p>' })));
    await p.goto('https://gatecape.app/x'); await p.evaluate((on) => on && localStorage.setItem('capetown.accounts', '[{"slot":0}]'), has);
    await p.goto('https://gatecape.com/'); await p.click('.enter a'); const to = has ? 'https://gatecape.app/apps/city/' : 'https://gatecape.com/city/';
    check(has ? 'Enter leads somebody with an account to their own village' : 'and anybody else to the public one', await p.waitForURL(to, { timeout: 20000 }).then(() => true, () => false), p.url());
    // The address older pages of gatecape.com still send to.
    await p.goto('https://gatecape.app/city/#enter'); check(`${has ? 'with' : 'without'} an account the older address leads to the same place`, await p.waitForURL(to, { timeout: 20000 }).then(() => true, () => false), p.url());
    await c.close();
  }

  // ---------- a headset's browser ----------
  // No headset here: the browser only says that it has one, and writes down how it was asked to start.
  const head = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  head.on('pageerror', (e) => errors.push(e.message));
  await head.addInitScript(() => { window.__xr = []; Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async (m) => m === 'immersive-vr', requestSession: async (mode) => { window.__xr.push({ mode, pressed: navigator.userActivation?.isActive === true }); throw new Error('no headset in this test'); }, addEventListener() {}, removeEventListener() {} }, configurable: true }); });
  await head.goto(`${SITE}/`); await head.click('.enter a'); await head.waitForSelector('.city[data-city=ready]');
  check('in a headset the village offers one large button, Enter VR', await head.isVisible('button[name=cityvr]') && (await head.locator('button[name=cityvr]').boundingBox()).height >= 90);
  check('nothing starts the headset before a press', (await head.evaluate(() => window.__xr.length)) === 0);
  await head.click('button[name=cityvr]');
  check('the press asks the headset for the village all around', await head.waitForFunction(() => window.__xr.length === 1 && window.__xr[0].mode === 'immersive-vr' && window.__xr[0].pressed, null, { timeout: 5000 }).then(() => true, () => false));
  check('a headset that does not start says so, and the village on the page goes on', await head.waitForSelector('.cyvr p:has-text("did not start")', { timeout: 5000 }).then(() => true, () => false) && (await head.getAttribute('.city', 'data-city')) === 'ready');
  await shot(head, 'headset-button');
  await head.close();
  // ---------- where a visitor walks ----------
  // Told to a server that takes it, and to no other. The server is played here: the page's policy names the real one.
  for (const has of [false, true]) {
    const page = await (await b.newContext({ bypassCSP: true, viewport: { width: 900, height: 700 } })).newPage(), said = []; let asks = 0;
    await page.route(/\/city\/open$/, (r) => { asks++; return has ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"ghosts":true}' }) : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }); });
    await page.route(/\/city\/ghost$/, (r) => { said.push({ body: r.request().postData() ?? '', h: r.request().headers() }); return r.fulfill({ status: 200, body: '{"ok":true}' }); });
    await page.goto(`${SITE}/city/`); await page.waitForSelector('.city[data-city=ready]'); await page.click('button[name=cityalone]');
    await page.waitForTimeout(3000);
    if (!has) { check('a server that does not know visitors is asked once and told nothing', asks === 1 && said.length === 0, `${asks} ${said.length}`); await page.context().close(); continue; }
    check('one that does is told an id of this visit and six bytes, and nothing of who it is', asks === 1 && said.length >= 1 && said.every((x) => /^[A-Za-z0-9_-]{16}\.[A-Za-z0-9+/]{8}$/.test(x.body) && !x.h.authorization && !x.h.cookie), JSON.stringify(said[0]));
    const still = said.length; await page.waitForTimeout(4500);
    check('who stands is told of seldom', said.length <= still + 1, `${still} ${said.length}`);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); }); await page.waitForTimeout(300);
    const hid = said.length; await page.waitForTimeout(11000);
    check('nothing is told while the page is hidden', said.length === hid, `${hid} ${said.length}`);
    await page.evaluate(() => { delete document.hidden; });
    await page.click('button[name=cityplaces]'); await page.click('[data-walk=chess]'); await page.waitForSelector('.city[data-near=chess]', { timeout: 60000 }); await page.click('.cyopen'); await page.waitForSelector('.city[inert]');
    await page.waitForTimeout(500); const open = said.length; await page.waitForTimeout(11000);
    check('nor while a game is open over the village', said.length === open && open > hid, `${hid} ${open} ${said.length}`);
    await page.context().close();
  }
  // ---------- a file that does not arrive ----------
  const torn = await (await b.newContext()).newPage(), tornErrors = []; torn.on('pageerror', (e) => tornErrors.push(e.message));
  await torn.route(/people[^/]*\.bin/, (r) => r.abort());
  await torn.goto(`${SITE}/city/`);
  check('a part that does not arrive ends in every door as a plain link, not in waiting', await torn.waitForSelector('.cyplain a', { timeout: 30000 }).then(() => true, () => false) && tornErrors.length === 0, tornErrors.join(' '));
  await torn.context().close();
  // ---------- a browser with no 3D ----------
  const none = await (await b.newContext()).newPage();
  await none.addInitScript(() => { HTMLCanvasElement.prototype.getContext = ((was) => function (kind, ...more) { return /webgl/.test(kind) ? null : was.call(this, kind, ...more); })(HTMLCanvasElement.prototype.getContext); });
  await none.goto(`${SITE}/city/`); await none.waitForSelector('.city[data-city=failed]');
  check('where 3D cannot be drawn, every door is a plain link', (await none.locator('.cyplain a').count()) > 40 && (await none.getAttribute('.cyplain a >> nth=0', 'href')) === '/apps/games/chess/');
  await none.click('.cyplain a >> nth=0'); await none.waitForSelector('.gamemodal, .backdrop');
  check('and such a link opens the game', at(none) === '/apps/games/chess/');
  check('no errors in the pages', errors.length === 0, errors.slice(0, 4).join(' | '));
} catch (e) {
  check('the test ran to its end', false, `${e.message}\n${errors.join('\n')}`);
} finally {
  await b.close(); server.close();
  if (!process.env.CITY_BUILT) rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
