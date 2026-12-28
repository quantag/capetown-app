// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the translator. It loads real language packs (about 50 MB, fetched by the dev server and kept for the
// next run) and translates in the page, under the live site's Content-Security-Policy; through English too, with no
// connection, by voice (a played microphone and voices), and nothing of the text is sent anywhere.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = '/mnt/project-files/capetown/translate';
const CSP = /Content-Security-Policy "([^"]+)"/.exec(readFileSync(new globalThis.URL('../deploy/apache/capetown-site.conf', import.meta.url), 'utf8'))[1];
const b = await chromium.launch(), s = Date.now(), errors = [], sent = [];
let ok = true;
const pack = (x) => /\/translate\/[0-9a-f]{32}\.bin/.test(x);
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
const T = '.modal.translate', out = (p) => p.textContent('[data-out]');
const state = (p, x, timeout = 120_000) => p.waitForSelector(`${T}[data-translate=${x}]`, { timeout });
const says = (p, re, timeout = 60_000) => p.waitForFunction((x) => !document.querySelector('[data-out].wait') && new RegExp(x, 'i').test(document.querySelector('[data-out]')?.textContent ?? ''), re, { timeout }).then(() => true, () => false);
async function open(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'], ...opts }), p = await ctx.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`)); p.on('websocket', (w) => w.on('framesent', (f) => sent.push(String(f.payload))));
  p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  // The worker runs under the policy its own file comes with: here the one of the live site.
  await ctx.route('**/assets/translator-*/translator-worker.js', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, headers: { ...a.headers(), 'content-security-policy': CSP } }); });
  await p.addInitScript(() => {
    const R = (window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.__rec = this; } stop() { this.onend?.(); } });
    window.__say = (t, end = true) => { const r = window.__rec; r.onresult({ results: [[{ transcript: t }]] }); if (end) r.onend(); }; window.__R = R;
    window.__read = [];
    const voices = [{ lang: 'de-DE', name: 'far', localService: false }, { lang: 'de-DE', name: 'near', localService: true }, { lang: 'en-US', name: 'near', localService: true }, { lang: 'uk-UA', name: 'far', localService: false }];
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => voices, addEventListener() {}, removeEventListener() {}, cancel() {}, speak(u) { window.__read.push(`${u.voice.name} ${u.lang} ${u.text}`); setTimeout(() => u.onend?.(), 30); } } });
  });
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  if (opts.isMobile) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-tools]'); await p.click('button[name=tool-translate]'); await p.waitForSelector('.trlangs');
  return p;
}
const pick = async (p, from, to) => { await p.selectOption('select[name=tr-from]', from); await p.selectOption('select[name=tr-to]', to); };

try {
  const A = await open({ viewport: { width: 1200, height: 820 } }, `tr${s}@x.com`);
  await pick(A, 'en', 'de'); await pick(A, 'en', 'uk'); await state(A, 'missing');
  check('it says what has to be loaded, and loads nothing by itself', /English to Ukrainian.*25 MB/.test(await A.textContent('.trget')) && !sent.some(pack));
  await shot(A, 'download');
  await A.fill('textarea[name=tr-text]', 'Hello, how are you? We will meet tomorrow at the station.\n\nThe keys never leave your device.');
  await A.click('button[name=tr-load]'); await state(A, 'ready');
  check('English to Ukrainian', await says(A, 'завтра.*вокзалі[^]*ключі'), await out(A));
  check('the lines stay lines', (await out(A)).split('\n').length === 3);
  await shot(A, 'desktop');
  await A.click('button[name=tr-copy]'); check('Copy gives the translation', (await A.evaluate(() => navigator.clipboard.readText())) === await out(A));
  check('no voice on the device, no reading aloud', !(await A.$('button[name=tr-say-out]')) && await A.isVisible('button[name=tr-say-in]'));

  // German to Ukrainian: only the half that is missing is loaded.
  await A.selectOption('select[name=tr-from]', 'de'); await state(A, 'missing');
  check('through English only one more is needed', /25 MB/.test(await A.textContent('.trget')));
  await A.context().setOffline(true); await A.click('button[name=tr-load]'); await A.waitForSelector('.error');
  check('with no connection it says so', /No connection|broke/.test(await A.textContent('.error'))); await A.context().setOffline(false);
  await A.click('button[name=tr-load]'); await state(A, 'ready');
  await A.fill('textarea[name=tr-text]', 'Guten Tag, ich möchte einen Termin für nächste Woche vereinbaren.');
  check('German to Ukrainian', await says(A, 'тиждень'), await out(A));
  // Typing on: the last text wins.
  await A.fill('textarea[name=tr-text]', ''); await A.type('textarea[name=tr-text]', 'Der Hund schläft unter dem Tisch.', { delay: 40 });
  check('what stands there last is translated', await says(A, 'собака.*(стол|стіл)'), await out(A));

  // Without a connection, also after opening it anew.
  await A.click(`${T} header button[aria-label=Close]`); await A.click('button[name=tool-translate]'); await state(A, 'ready');
  check('the languages are remembered, the text is not', (await A.inputValue('select[name=tr-from]')) === 'de' && (await A.inputValue('select[name=tr-to]')) === 'uk' && (await A.inputValue('textarea[name=tr-text]')) === '');
  const packsAsked = sent.filter(pack).length;
  await A.fill('textarea[name=tr-text]', 'Ich habe Hunger.'); check('translated again', await says(A, 'голод|їсти'), await out(A));
  await A.context().setOffline(true); await A.fill('textarea[name=tr-text]', 'Wo ist der Bahnhof?');
  check('and with no connection', await says(A, 'вокзал|станція'), await out(A)); await A.context().setOffline(false);
  check('nothing was loaded a second time', packsAsked === sent.filter(pack).length);

  // Swapping: the translation becomes the text; that direction has packs of its own.
  await A.click('button[name=tr-swap]'); await state(A, 'missing');
  check('swapped', (await A.inputValue('select[name=tr-from]')) === 'uk' && /вокзал|станція/i.test(await A.inputValue('textarea[name=tr-text]')));
  await A.route('**/translate/*.bin', (r) => r.fulfill({ contentType: 'application/octet-stream', body: 'something else' }));
  await A.click('button[name=tr-load]'); await A.waitForSelector('.error'); check('a file that is not the right one is refused', /not arrive whole/.test(await A.textContent('.error')));
  await A.unroute('**/translate/*.bin'); await A.route('**/translate/*.bin', (r) => r.fulfill({ contentType: 'text/html', body: '<title>GateCape</title>' }));
  await A.click('button[name=tr-load]'); await A.waitForFunction(() => /right now/.test(document.querySelector('.error')?.textContent ?? '')); check('a file that is gone is said', true); await A.unroute('**/translate/*.bin');

  // By voice: asked first, since the browser may send the sound away.
  await pick(A, 'de', 'uk'); await A.click('button[name=tr-clear]').catch(() => {});
  await A.click('button[name=tr-mic]'); await A.waitForSelector('button[name=tr-mic-yes]');
  check('before the first word it says who may get the sound', /Google or Apple/.test(await A.textContent('.modal.confirm')) && !(await A.evaluate(() => window.__rec))); await shot(A, 'speak');
  await A.click('button[name=tr-mic-yes]'); await A.waitForSelector('button[name=tr-mic][aria-pressed=true]');
  await A.evaluate(() => window.__say('Guten Morgen', false)); await A.evaluate(() => window.__say('Guten Morgen, wie geht es dir?'));
  check('what was said is translated', await says(A, 'ранок|ранку|ранкo'), await out(A)); check('it listens in the right language', (await A.evaluate(() => window.__rec.lang)) === 'de-DE');
  await A.click('button[name=tr-say-in]'); await A.waitForFunction(() => window.__read.length === 1);
  check('reading aloud uses only a voice of the device', (await A.evaluate(() => window.__read[0])).startsWith('near de-DE Guten Morgen'));

  // What is on the device can be deleted.
  await A.click('button[name=tr-shelf]'); check('the languages on the device are listed', (await A.$$eval('[data-pack]', (l) => l.map((x) => x.dataset.pack).sort().join())) === 'de-en,en-uk'); await A.locator('.trshelf').scrollIntoViewIfNeeded(); await shot(A, 'languages');
  await A.click('[data-pack=de-en] button'); await state(A, 'missing'); check('and deleted', (await A.locator('[data-pack]').count()) === 1);
  await A.click('input[name=tr-mic-ok]'); await A.click('button[name=tr-mic]'); check('the consent for speech can be taken back', await A.waitForSelector('button[name=tr-mic-yes]').then(() => true, () => false));
  check('no text went anywhere', !sent.some((x) => /Bahnhof|station|Termin|Guten|schläft|вокзал/i.test(decodeURIComponent(x.replace(/%(?![0-9a-f]{2})/gi, '')))));
  await A.context().close();

  // A phone, with the translation read aloud after speaking, and stopping a download.
  const P = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, `tp${s}@x.com`);
  await pick(P, 'en', 'uk'); await pick(P, 'de', 'en'); await state(P, 'missing');
  await P.route('**/translate/*.bin', async (r) => { await new Promise((k) => setTimeout(k, 1500)); await r.continue().catch(() => {}); });
  await P.tap('button[name=tr-load]'); await state(P, 'loading'); await P.tap('button[name=tr-stop]'); await state(P, 'missing'); check('a download can be stopped', !(await P.$('.error'))); await P.unroute('**/translate/*.bin');
  await P.tap('button[name=tr-load]'); await state(P, 'ready');
  await P.check('input[name=tr-aloud]'); await P.tap('button[name=tr-mic]'); await P.tap('button[name=tr-mic-yes]'); await P.waitForSelector('button[name=tr-mic][aria-pressed=true]');
  await P.evaluate(() => window.__say('Wo finde ich die nächste Apotheke?'));
  check('German to English', await says(P, 'pharmacy'), await out(P));
  check('and read aloud', await P.waitForFunction(() => window.__read.some((x) => /^near en-US .*pharmacy/i.test(x)), null, { timeout: 5000 }).then(() => true, () => false));
  check('it fits a phone', await P.$eval(T, (m) => m.getBoundingClientRect().width === innerWidth && m.scrollWidth <= innerWidth && [...m.querySelectorAll('button, select')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })));
  await shot(P, 'phone');
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok ? 0 : 1);
