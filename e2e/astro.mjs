// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Astro. This test plays CelesTrak on :9558 (SKY_URL in run-all.sh). The town, the map of the sky with
// its time, what a tap tells, the list of Sun, Moon and planets, the passes of satellites, a phone; and that the
// server is asked for the orbits by nobody: no account, no place, nothing that was typed.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/astro';
const errors = [], asked = [], sent = [];
let ok = true, broken = false;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };

// ---------- CelesTrak ----------
// Orbits measured just now. The three that Astro names fly higher than the real ones, so that the Sun shines on them
// for hours after it has set for the ground: then there are passes to see in any week of the year.
const HEAD = 'OBJECT_NAME,OBJECT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,EPHEMERIS_TYPE,CLASSIFICATION_TYPE,NORAD_CAT_ID,ELEMENT_SET_NO,REV_AT_EPOCH,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT';
const epoch = new Date().toISOString().replace('Z', '000');
const row = (name, id, mm, inc, node, anom) => `${name},2000-001A,${epoch},${mm},0.001,${inc},${node},90,${anom},0,U,${id},999,100,0.0001,0.00001,0`;
const csv = [HEAD, row('ISS (ZARYA)', 25544, 13.1, 65, 40, 10), row('CSS (TIANHE)', 48274, 13.4, 60, 160, 200), row('HST', 20580, 12.9, 70, 280, 100),
  ...Array.from({ length: 40 }, (_, i) => row(`COSMOS ${1000 + i}`, 30000 + i, 13.5 + (i % 5) * 0.3, 55 + (i % 7) * 6, i * 9, i * 37 % 360)), 'not,a,row'].join('\r\n');
const ct = createServer((q, r) => {
  asked.push({ url: q.url, headers: q.headers });
  if (broken) { r.writeHead(503); return r.end('busy'); }
  r.writeHead(200, { 'content-type': 'text/csv' }); r.end(csv);
});
await new Promise((done) => ct.listen(9558, done));
const reset = () => fetch('http://localhost:8080/dev/reset-limits', { method: 'POST' });

const b = await chromium.launch(), s = Date.now(), W = '.modal.astro';
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
const state = (p, x) => p.waitForSelector(`${W}[data-astro=${x}]`, { timeout: 15_000 });
async function signIn(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, serviceWorkers: 'block', ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push({ url: r.url(), body: r.postData() ?? '', headers: r.headers() }));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return p;
}
async function openTool(p, mobile) {
  if (mobile) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-life]'); await p.click('button[name=tool-astro]');
}
const pick = async (p, typed, name) => { await p.fill('input[name=as-find]', typed); await p.click(`button[name=as-found]:has(.rowtitle:text-is("${name}"))`); await state(p, 'ready'); await p.waitForSelector('canvas[data-as-sky=ready]'); };
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.modal.astro'), body = m.querySelector('.body'); return body.scrollWidth <= body.clientWidth + 1 && m.getBoundingClientRect().right <= innerWidth + 1; });
const slide = (p, v) => p.$eval('input[name=as-slide]', (e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, String(v)); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const light = (p) => p.getAttribute('canvas[data-as-sky]', 'data-light');
const tab = (p, id) => p.click(`button[name=as-tab-${id}]`);
// How many different colours the map holds, coarsely: an empty picture has one.
const colours = (p) => p.$eval('canvas[data-as-sky]', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, set = new Set(); for (let i = 0; i < d.length; i += 4 * 7) if (d[i + 3]) set.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4); return set.size; });
const TIME = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}, \d\d:\d\d$/, CLOCK = /^(\d\d:\d\d( [A-Z][a-z]{2})?|\u2013)$/;

try {
  await reset();
  const A = await signIn({ viewport: { width: 1200, height: 940 }, locale: 'en-US' }, `as${s}@x.com`);
  await openTool(A, false);
  await state(A, 'look');
  check('it asks for a town first, and asks no server by itself', !sent.some((r) => /\/sky\//.test(r.url)) && asked.length === 0);
  await shot(A, 'town');
  await pick(A, 'берлин', 'Berlin');
  check('the town stands in the header', (await A.textContent('button[name=as-place]')).trim() === 'Berlin');
  await A.waitForFunction(() => window.__astro?.hits.some((h) => h.key.startsWith('sat:')), null, { timeout: 15_000 }).catch(() => {});
  const mine = sent.filter((r) => /\/sky\/satellites$/.test(r.url));
  check('our server was asked for the orbits with nothing: no account, no place', mine.length === 1 && !mine[0].body && !mine[0].headers.authorization && !mine[0].headers.cookie, JSON.stringify(mine));
  check('the server asked CelesTrak once, with a name for itself', asked.length === 1 && asked[0].url === '/gp' && /^GateCape-Astro\/1\.0 \(.+\)$/.test(asked[0].headers['user-agent']), JSON.stringify(asked));
  check('what was typed and where the town lies went nowhere', !sent.some((r) => /берлин|%D0%B1%D0%B5|berlin|52\.52|13\.41/i.test(r.url + r.body)));

  // ---------- the map ----------
  check('the time is the town\u2019s, and it is now', TIME.test(await A.textContent('[data-as-time]')) && (await A.getAttribute('.asclock', 'data-live')) === 'true', await A.textContent('[data-as-time]'));
  const things = await A.evaluate(() => window.__astro.hits.map((h) => h.key));
  // It is the real hour: by day the map shows no stars, at dusk a few (the night is looked at below).
  const nowLight = await light(A), stars = things.filter((k) => k.startsWith('star:')).length;
  check('stars with names are on the map when it is dark, and none by day', nowLight === 'night' ? stars > 20 : nowLight !== 'day' || stars === 0, `${nowLight} ${stars} ${things.length}`);
  check('satellites are on the map', things.some((k) => k.startsWith('sat:')));
  check('the map is drawn', (await colours(A)) > 12, String(await colours(A)));
  await shot(A, 'sky-now');
  // Through the next 24 hours: day and night both come by.
  const seen = new Set(); let dayAt = -1, nightAt = -1;
  for (let v = 12; v <= 276; v += 12) { await slide(A, v); const l = await light(A); seen.add(l); if (l === 'day' && dayAt < 0) dayAt = v; if (l === 'night' && nightAt < 0) nightAt = v; }
  check('sliding through 24 hours shows day and night', dayAt >= 0 && nightAt >= 0 && seen.size >= 4, [...seen].join(' '));
  await slide(A, nightAt);
  check('the map says that this is not now', (await A.getAttribute('.asclock', 'data-live')) === 'false' && (await A.textContent('.asclock')).includes('Not now') && (await A.textContent('[data-as-light]')) === 'Dark', `${await A.getAttribute('.asclock', 'data-live')} ${await A.textContent('.asclock')} ${await A.textContent('[data-as-light]')}`);
  const night = await A.evaluate(() => window.__astro.hits.filter((h) => h.key.startsWith('star:')).length);
  await shot(A, 'sky-night');
  await slide(A, dayAt);
  const day = await A.evaluate(() => window.__astro.hits.map((h) => h.key));
  check('by day the stars are gone and the Sun is up', day.includes('sun') && day.filter((k) => k.startsWith('star:')).length === 0 && night > 100, `${night}`);
  // A tap on the Sun tells about it. (The first hour that counts as day can begin just before the Sun's rim is up.)
  const box = await A.locator('canvas[data-as-sky]').boundingBox(), sun = await A.evaluate(() => window.__astro.hits.find((h) => h.key === 'sun'));
  await A.mouse.click(box.x + sun.x, box.y + sun.y); await A.waitForSelector('[data-as-card=sun]');
  const card = await A.textContent('[data-as-card=sun]');
  check('a tap on the Sun tells where it stands and when it sets', /Sun/.test(card) && /\d+° (high in|under the horizon, in) the (north|south|east|west)/.test(card) && /Rises\d\d:\d\d/.test(card) && /Sets\d\d:\d\d/.test(card), card);
  await shot(A, 'sky-day');
  await A.mouse.click(box.x + 6, box.y + 6); check('a tap on nothing takes the card away', !(await A.$('[data-as-card]')));
  await A.click('button[name=as-now]'); check('Now leads back', (await A.getAttribute('.asclock', 'data-live')) === 'true');
  const t0 = await A.textContent('[data-as-time]'); await A.click('button[name=as-day-on]'); const t1 = await A.textContent('[data-as-time]');
  check('a day on is the next day at the same time', t0 !== t1 && t0.slice(-5) === t1.slice(-5), `${t0} / ${t1}`); await A.click('button[name=as-now]');
  // Closer and further.
  await A.click('button[name=as-zoom-in]'); await A.click('button[name=as-zoom-in]');
  check('closer', (await A.getAttribute('canvas[data-as-sky]', 'data-zoom')) === '2.25' && !(await A.isDisabled('button[name=as-zoom-out]')));
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await A.mouse.down(); await A.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 40, { steps: 4 }); await A.mouse.up();
  check('dragging moves the map and marks nothing', !(await A.$('[data-as-card]')));
  await A.mouse.wheel(0, 400); await A.mouse.wheel(0, 400); await A.mouse.wheel(0, 400); await A.mouse.wheel(0, 400); await A.mouse.wheel(0, 400);
  await A.waitForFunction(() => document.querySelector('canvas[data-as-sky]').dataset.zoom === '1.00');
  check('the wheel leads back to the whole sky', await A.isDisabled('button[name=as-zoom-out]'));
  // What the map shows is a choice that stays.
  const withLines = await colours(A);
  await A.click('button[name=as-show-lines]'); await A.click('button[name=as-show-sats]');
  await A.waitForFunction(() => !window.__astro.hits.some((h) => h.key.startsWith('sat:')));
  check('constellations and satellites can be switched off', (await A.getAttribute('button[name=as-show-lines]', 'aria-pressed')) === 'false' && withLines > 0);
  await A.click(`${W} header button[aria-label=Close]`); await A.click('button[name=tool-astro]'); await state(A, 'ready');
  check('the town and the choices are remembered', (await A.textContent('button[name=as-place]')).trim() === 'Berlin' && (await A.getAttribute('button[name=as-show-lines]', 'aria-pressed')) === 'false' && (await A.getAttribute('button[name=as-show-sats]', 'aria-pressed')) === 'false');
  await A.click('button[name=as-show-lines]'); await A.click('button[name=as-show-sats]');

  // ---------- Sun, Moon, planets ----------
  await tab(A, 'list');
  const sunTile = await A.$$eval('[data-as-sun] dd', (l) => l.map((x) => x.textContent)), moonTile = await A.$$eval('[data-as-moon] dd', (l) => l.map((x) => x.textContent));
  check('the Sun rises and sets, and the night has its hours', sunTile.length === 4 && sunTile.every((x) => CLOCK.test(x)) && sunTile.slice(0, 2).every((x) => x !== '\u2013'), sunTile.join(' | '));
  check('the Moon has a phase, a face and its times', /^(New moon|Waxing crescent|First quarter|Waxing gibbous|Full moon|Waning gibbous|Last quarter|Waning crescent)$/.test(await A.textContent('[data-as-phase]')) && moonTile.every((x) => CLOCK.test(x)) && /^M0 -1A1 1 0 0 1 0 1A[\d.]+ 1 0 0 [01] 0 -1Z$/.test(await A.getAttribute('[data-as-moon] .aslit', 'd')) && /\d+ % lit, \d+ days old/.test(await A.textContent('[data-as-moon]')));
  const quarters = await A.$$eval('[data-as-quarter]', (l) => l.map((x) => Number(x.dataset.asQuarter)));
  check('the next four quarters of the Moon, in their order', quarters.length === 4 && quarters.every((q, i) => q === (quarters[0] + i) % 4), quarters.join());
  const planets = await A.$$eval('button[name=as-planet]', (l) => l.map((x) => x.dataset.planet));
  check('seven planets, each with what the eye can expect', planets.join() === 'mercury,venus,mars,jupiter,saturn,uranus,neptune' && (await A.$$eval('button[name=as-planet]', (l) => l.every((x) => /Visible|Under the horizon|Up, |Low over/.test(x.textContent) && /rises .*sets /.test(x.textContent)))));
  const next = await A.$$eval('[data-as-coming] b', (l) => l.map((x) => x.textContent));
  check('what comes: the turns of the year at least', next.filter((x) => /solstice|equinox/.test(x)).length >= 3, next.join(' | '));
  check('it fits', await fits(A)); await shot(A, 'list');
  await A.click('button[name=as-planet][data-planet=jupiter]'); await A.waitForSelector('[data-as-card=jupiter]');
  check('a planet leads to the map, marked', /Jupiter\s+In [A-Z]/.test(await A.textContent('[data-as-card=jupiter]')) && /magnitude \u2212?\d/.test(await A.textContent('[data-as-card=jupiter]')) && !!(await A.textContent('[data-as-chance]')), await A.textContent('[data-as-card=jupiter]'));

  // ---------- satellites ----------
  await tab(A, 'sats'); await A.waitForSelector('[data-as-sats=ready]', { timeout: 20_000 });
  const rows = await A.$$eval('button[name=as-pass]', (l) => l.map((x) => ({ sat: x.dataset.sat, text: x.textContent })));
  check('passes of the stations in the days ahead', rows.length >= 2 && rows.every((r) => ['25544', '48274', '20580'].includes(r.sat) && /^\d\d:\d\d\d+ min(ISS|Tiangong|Hubble)(Appears|Rises) in the \w+, up to \d+° in the \w+, (fades|sets) in the \w+/.test(r.text)), JSON.stringify(rows.slice(0, 2)));
  check('and what is over the town now', /bright satellites are followed\. Orbits from/.test(await A.textContent(`${W} .body`)) && /^43 /.test((await A.textContent(`${W} .body`)).match(/\d+ bright satellites/)[0]));
  check('it fits', await fits(A)); await shot(A, 'passes');
  const first = rows[0].sat; await A.click('button[name=as-pass]'); await A.waitForSelector(`[data-as-card="sat:${first}"]`);
  const pass = await A.textContent(`[data-as-card="sat:${first}"]`);
  check('a pass leads to the map at its highest moment, in a dark sky, lit', /in sunlight/.test(pass) && /\d+° high/.test(pass) && (await A.getAttribute('.asclock', 'data-live')) === 'false' && ['night', 'astronomical', 'nautical', 'civil'].includes(await light(A)), pass);
  const alt = Number(/(\d+)° high/.exec(pass)[1]); check('20 degrees or more over the horizon', alt >= 20, String(alt));
  await shot(A, 'pass-on-map');
  await A.click(`${W} header button[aria-label=Close]`);
  // No connection: the orbits that are here stay.
  await A.route('**/sky/satellites', (r) => r.abort());
  await A.evaluate(() => { const now = Date.now; Date.now = () => now() + 7 * 3600_000; });
  await A.click('button[name=tool-astro]'); await state(A, 'ready'); await tab(A, 'sats'); await A.waitForSelector('[data-as-sats=ready]', { timeout: 20_000 });
  await A.waitForFunction(() => /No connection/.test(document.querySelector('.modal.astro .body').textContent));
  check('with no connection the last orbits stay', (await A.locator('button[name=as-pass]').count()) >= 1);
  await A.unroute('**/sky/satellites'); await A.context().close();

  // ---------- a phone; the town comes from the Weather ----------
  const P = await signIn({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, geolocation: { latitude: 52.391234, longitude: 13.064321 }, permissions: ['geolocation'] }, `at${s}@x.com`);
  // The server cannot have the orbits: said, and nothing else breaks.
  await reset(); broken = true; const n = asked.length;
  await openTool(P, true); await state(P, 'look'); const before = sent.length;
  await P.click('button[name=as-here]'); await state(P, 'ready');
  check('the town next to the person', (await P.textContent('button[name=as-place]')).trim() === 'Potsdam');
  check('the position itself was not sent', !sent.slice(before).some((r) => /52\.391|13\.064|52\.39|13\.06/.test(r.url + r.body)));
  await tab(P, 'sats'); await P.waitForSelector('[data-as-sats=none]');
  check('orbits that cannot be had are said', /cannot be loaded right now/.test(await P.textContent('.asempty')));
  await P.click('button[name=as-sats-again]'); await P.waitForSelector('.asempty .error');
  check('and CelesTrak is left alone after its refusal', asked.length === n + 1, `${asked.length - n}`);
  broken = false; await reset(); await P.click('button[name=as-sats-again]'); await P.waitForSelector('[data-as-sats=ready]', { timeout: 20_000 });
  check('Try again brings them', true);
  check('it fits on a phone', await fits(P)); await shot(P, 'phone-passes');
  await tab(P, 'sky'); await P.waitForSelector('canvas[data-as-sky=ready]');
  const size = await P.locator('canvas[data-as-sky]').boundingBox();
  check('the map fits on a phone', await fits(P) && size.width <= 390 && size.width >= 300 && Math.abs(size.width - size.height) < 1, JSON.stringify(size)); await shot(P, 'phone-sky');
  for (let v = 0; v <= 276; v += 12) { await slide(P, v); if ((await light(P)) === 'night') break; }
  await shot(P, 'phone-night');
  // A tap with the finger on a star.
  const star = await P.evaluate(() => window.__astro.hits.filter((h) => h.key.startsWith('star:')).sort((a, b) => b.r - a.r)[0]);
  await P.touchscreen.tap(size.x + star.x, size.y + star.y); await P.waitForSelector('[data-as-card^="star:"], [data-as-card]');
  check('a tap on a star names it', /A star in [A-Z]|In [A-Z]|satellite/.test(await P.textContent('[data-as-card]')), await P.textContent('[data-as-card]'));
  await tab(P, 'list'); check('the list fits on a phone', await fits(P)); await shot(P, 'phone-list');
  await P.setViewportSize({ width: 320, height: 568 }); check('and on a small one', await fits(P)); await tab(P, 'sky'); check('with its map', await fits(P)); await P.setViewportSize({ width: 390, height: 844 });
  await P.evaluate(() => document.documentElement.classList.add('light')); await shot(P, 'phone-light');
  await P.context().close();

  const W2 = await signIn({ viewport: { width: 1200, height: 940 } }, `au${s}@x.com`);
  await W2.evaluate(async () => { const { secureSet } = await import('/src/lib/storage.ts'); await secureSet('weather', { places: [{ name: 'Lviv', country: 'UA', zone: 'Europe/Kyiv', lat: 49.84, lon: 24.02 }, { name: 'Cape Town', country: 'ZA', zone: 'Africa/Johannesburg', lat: -33.93, lon: 18.42 }], at: '-33.93,18.42', temp: 'c', wind: 'kmh', got: {} }); });
  await openTool(W2, false); await state(W2, 'ready');
  check('somebody with a town in the Weather sees its sky at once', (await W2.textContent('button[name=as-place]')).trim() === 'Cape Town');
  await W2.click('button[name=as-place]'); await state(W2, 'look');
  check('the town can be changed, and the way back is there', /Now: Cape Town, South Africa/.test(await W2.textContent(`${W} .body`)) && !!(await W2.$('button[name=as-back]')));
  await pick(W2, 'Reykjav', 'Reykjavík'); check('to any other', (await W2.textContent('button[name=as-place]')).trim() === 'Reykjavík');
  await W2.context().close();

  // ---------- the server's side ----------
  const post = (init = {}) => fetch('http://localhost:8080/sky/satellites', { method: 'POST', ...init });
  const r = await post(), o = await r.json();
  check('the answer is orbits and nothing else', r.status === 200 && r.headers.get('cache-control') === 'no-store' && o.sats.length === 43 && Object.keys(o.sats[0]).join() === 'name,id,epoch,mm,ecc,inc,node,peri,anom,bstar,dot,ddot' && o.sats[0].id === 25544);
  const was = asked.length; await Promise.all([post(), post(), post()]);
  check('CelesTrak is not asked again for them', asked.length === was);
  let last = 0; for (let i = 0; i < 40 && last !== 429; i++) last = (await post()).status;
  check('there is a limit', last === 429);
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await reset().catch(() => {});
await b.close(); ct.close();
process.exit(ok && !errors.length ? 0 : 1);
