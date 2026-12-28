// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the weather. This test plays MET Norway on :9556 (WEATHER_URL in run-all.sh). Finding a town on the
// device, the forecast, units, the town next to the person, no connection, a server that fails; and that the server is told the
// town only: no account, no position, nothing that was typed.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/weather';
const errors = [], asked = [], sent = [];
let ok = true, broken = false;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };

// ---------- MET Norway ----------
const H = 3600_000, start = Math.floor(Date.now() / H) * H;
const SKIES = ['clearsky', 'fair', 'partlycloudy', 'cloudy', 'lightrain', 'rainshowers', 'heavyrainandthunder', 'fog', 'lightsnow', 'sleetshowers'];
function forecast(lat) {
  const base = lat < 0 ? 24 : 2, series = [], day = (t) => { const h = new Date(t).getUTCHours(); return h > 6 && h < 17 ? 'day' : 'night'; };
  const named = (s, t) => ({ symbol_code: /^(clearsky|fair|partlycloudy|.*showers)$/.test(s) ? `${s}_${day(t)}` : s });
  const add = (t, one) => {
    const i = Math.floor((t - start) / (6 * H)), s = SKIES[(i + (lat < 0 ? 0 : 4)) % SKIES.length], wet = /rain|snow|sleet/.test(s), c = base + 5 * Math.sin((new Date(t).getUTCHours() - 8) / 24 * 2 * Math.PI) + i % 5;
    series.push({ time: new Date(t).toISOString().replace('.000', ''), data: {
      instant: { details: { air_temperature: +c.toFixed(1), wind_speed: 4.2 + i % 6, wind_speed_of_gust: 9, wind_from_direction: 225, relative_humidity: 71.3, air_pressure_at_sea_level: 1013.4, ...(one ? { ultraviolet_index_clear_sky: 3.2 } : {}) } },
      ...(one ? { next_1_hours: { summary: named(s, t), details: { precipitation_amount: wet ? 0.6 : 0 } } } : {}),
      next_6_hours: { summary: named(s, t), details: { precipitation_amount: wet ? 2.4 : 0, air_temperature_min: c - 2, air_temperature_max: c + 2 } },
    } });
  };
  let t = start; for (; t < start + 54 * H; t += H) add(t, true);
  for (t = Math.ceil(t / (6 * H)) * 6 * H; t < start + 230 * H; t += 6 * H) add(t, false);
  return { type: 'Feature', properties: { meta: { updated_at: new Date(start).toISOString() }, timeseries: series } };
}
const met = createServer((q, r) => {
  asked.push({ url: q.url, headers: q.headers });
  if (broken) { r.writeHead(500); return r.end(); }
  const lat = Number(new URL(q.url, 'http://x').searchParams.get('lat'));
  r.writeHead(200, { 'content-type': 'application/json', expires: new Date(Date.now() + H).toUTCString(), 'last-modified': new Date(start).toUTCString() }); r.end(JSON.stringify(forecast(lat)));
});
await new Promise((done) => met.listen(9556, done));

const b = await chromium.launch(), s = Date.now(), W = '.modal.weather';
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
const state = (p, x) => p.waitForSelector(`${W}[data-weather=${x}]`, { timeout: 15_000 });
async function open(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, serviceWorkers: 'block', ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push({ url: r.url(), body: r.postData() ?? '', headers: r.headers() }));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  if (opts.isMobile) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-life]'); await p.click('button[name=tool-weather]');
  return p;
}
const pick = async (p, typed, name) => { await p.fill('input[name=wx-find]', typed); await p.click(`button[name=wx-found]:has(.rowtitle:text-is("${name}"))`); await state(p, 'ready'); };
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.modal.weather'), body = m.querySelector('.body'); return body.scrollWidth <= body.clientWidth + 1 && m.getBoundingClientRect().right <= innerWidth + 1; });

try {
  const A = await open({ viewport: { width: 1200, height: 900 }, locale: 'en-US' }, `wx${s}@x.com`);
  await state(A, 'look');
  check('it asks for a town first, and asks no server by itself', !sent.some((r) => /\/weather$/.test(r.url)) && asked.length === 0);
  await A.fill('input[name=wx-find]', 'springfield'); await A.waitForSelector('button[name=wx-found]');
  const rows = await A.$$eval('button[name=wx-found] .muted', (l) => l.map((x) => x.textContent));
  check('towns of one name are told apart', rows.length > 3 && rows.includes('Illinois, United States') && new Set(rows).size === rows.length, rows.join(' | '));
  await shot(A, 'find');
  await pick(A, 'кейптаун', 'Cape Town');
  check('found in Russian letters', (await A.textContent('.wxnow h2')) === 'Cape Town' && /South Africa/.test(await A.textContent('.wxwhere')));
  check('the server asked for the town, with a name for itself', asked.length === 1 && asked[0].url === '/forecast?lat=-33.93&lon=18.42' && /^GateCape-Weather\/1\.0 \(.+\)$/.test(asked[0].headers['user-agent']), JSON.stringify(asked));
  const mine = sent.filter((r) => /\/weather$/.test(r.url) && r.body);
  check('our server was told the town and no account', mine.length === 1 && mine[0].body === '{"lat":-33.93,"lon":18.42}' && !mine[0].headers.authorization && !mine[0].headers.cookie, JSON.stringify(mine));
  check('what was typed went nowhere', !sent.some((r) => /springfield|кейптаун|%D0%BA/i.test(r.url + r.body)));
  const hours = await A.locator('[data-hour]').count(), dayRows = await A.locator('button[name=wx-day]').count();
  check('24 hours and the days ahead', hours >= 24 && hours <= 25 && dayRows >= 9 && dayRows <= 11 && await fits(A), `${hours} ${dayRows}`);
  await shot(A, 'desktop');
  await A.locator('button[name=wx-day]').nth(1).click();
  check('a day opens its hours', (await A.locator('[data-hour]').count()) === 24 && (await A.textContent('[data-hour] time')) === '00:00');
  await A.click('button[name=wx-next]'); check('and closes again', (await A.textContent('[data-hour] time')) === 'Now');
  // A browser in US English says nothing about where somebody lives: Celsius and km/h until the person chooses otherwise.
  check('Celsius and km/h to begin with, also for US English', (await A.getAttribute('button[name=wx-temp-c]', 'aria-pressed')) === 'true' && (await A.getAttribute('button[name=wx-wind-kmh]', 'aria-pressed')) === 'true' && /\d km\/h/.test(await A.textContent('.wxtiles')));
  await A.click('button[name=wx-temp-c]'); const c = parseInt((await A.textContent('[data-temp]')).replace('\u2212', '-'));
  await A.click('button[name=wx-temp-f]'); const f = parseInt((await A.textContent('[data-temp]')).replace('\u2212', '-'));
  check('Fahrenheit', Math.abs(f - (c * 1.8 + 32)) <= 1.5, `${c} ${f}`); await A.click('button[name=wx-temp-c]');
  await A.click('button[name=wx-wind-ms]'); check('wind in m/s', /\d m\/s/.test(await A.textContent('.wxtiles')) && /from the southwest/.test(await A.textContent('.wxtiles')));

  await A.click('button[name=wx-look]'); await pick(A, 'Berlin', 'Berlin');
  check('two towns, and a press changes between them', (await A.locator('button[name=wx-town]').count()) === 2);
  await A.click('button[name=wx-town]:has-text("Cape Town")'); check('the other one comes from the device', (await A.textContent('.wxnow h2')) === 'Cape Town' && asked.length === 2);
  await A.click(`${W} header button[aria-label=Close]`);
  // No connection: the last forecast is there, and says from when it is.
  await A.route('**/weather', (r) => r.abort());
  await A.evaluate(() => { const now = Date.now; Date.now = () => now() + 3 * 3600_000; });
  await A.click('button[name=tool-weather]'); await state(A, 'ready'); await A.waitForSelector('.wxerr');
  check('with no connection the last forecast stays, with its time', /No connection.*This forecast is from \d\d:\d\d/.test(await A.textContent('.wxerr')) && (await A.textContent('.wxnow h2')) === 'Cape Town', await A.textContent('.wxerr'));
  check('towns and units are remembered', (await A.locator('button[name=wx-town]').count()) === 2 && (await A.getAttribute('button[name=wx-wind-ms]', 'aria-pressed')) === 'true');
  await A.unroute('**/weather'); await A.click('button[name=wx-again]'); await A.waitForSelector('.wxerr', { state: 'detached' }); check('Try again brings a new one', true);
  // A town that MET Norway does not answer for.
  broken = true; await A.click('button[name=wx-look]'); await A.fill('input[name=wx-find]', 'Lisbon'); await A.click('button[name=wx-found]'); await A.waitForSelector('.wxerr');
  check('a forecast that cannot be had is said', /cannot be loaded right now/.test(await A.textContent('.wxerr'))); broken = false;
  await A.click('button[name=wx-again]'); await state(A, 'ready');
  await A.click('button[name=wx-look]'); await shot(A, 'towns');
  await A.click('[data-town=Lisbon] button[aria-label^="Take out"]'); await A.click('[data-town=Berlin] button[aria-label^="Take out"]');
  check('a town can be taken out', (await A.locator('.wxmine').count()) === 1);
  await A.context().close();

  // ---------- a phone, and the town next to it ----------
  const P = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, geolocation: { latitude: 52.391234, longitude: 13.064321 }, permissions: ['geolocation'] }, `wy${s}@x.com`);
  await state(P, 'look'); const before = sent.length;
  await P.click('button[name=wx-here]'); await state(P, 'ready');
  check('the town next to the person', (await P.textContent('.wxnow h2')) === 'Potsdam', await P.textContent('.wxnow h2'));
  check('the position itself was not sent', !sent.slice(before).some((r) => /52\.391|13\.064/.test(r.url + r.body)));
  check('it fits on a phone', await fits(P)); await shot(P, 'phone');
  await P.$eval(`${W} .body`, (e) => e.scrollTo(0, 9999)); await shot(P, 'phone-down');
  await P.setViewportSize({ width: 320, height: 568 }); check('and on a small one', await fits(P)); await P.setViewportSize({ width: 390, height: 844 });
  await P.evaluate(() => document.documentElement.classList.add('light')); await P.$eval(`${W} .body`, (e) => e.scrollTo(0, 0)); await shot(P, 'phone-light');
  await P.context().close();

  // ---------- the server's side ----------
  const post = (body) => fetch('http://localhost:8080/weather', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status);
  check('only places are taken', (await Promise.all([{}, { lat: 91, lon: 0 }, { lat: '1&x=2', lon: 0 }, { lat: null, lon: 1 }].map(post))).every((x) => x === 400));
  const n = asked.length; await post({ lat: 10.001, lon: 10.001 }); await post({ lat: 10.002, lon: 9.999 });
  check('one question to MET Norway for one town', asked.length === n + 1);
  let last = 0; for (let i = 0; i < 70 && last !== 429; i++) last = await post({ lat: 10, lon: 10 });
  check('there is a limit', last === 429);
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close(); met.close();
process.exit(ok && !errors.length ? 0 : 1);
