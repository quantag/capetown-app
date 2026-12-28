// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, folder Music: the Tuner. It hears a string through the microphone (the
// browser plays a sound file as its microphone here), names the note and says what to do; its choices are kept.
// How a note is found is tested without a browser in apps/web/test/tuner.test.ts.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.TUNER_SHOTS ?? '/mnt/project-files/capetown/tuner';
try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no pictures then */ }

// The microphone: the A string of a guitar, a little too low (108.5 Hz for 110), with the overtones of a string.
const HZ = 108.5, RATE = 48000, SECONDS = 4, WAV = '/tmp/e2e/tuner-a2.wav';
{
  const n = RATE * SECONDS, data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  // A whole number of periods would need another pitch: the small step where the file starts again is part of the test.
  for (let i = 0; i < n; i++) { let v = 0; [1, 0.6, 0.4, 0.25, 0.15].forEach((a, k) => { v += a * Math.sin(2 * Math.PI * HZ * (k + 1) * (i / RATE) + k); }); data.writeInt16LE(Math.round(v * 5500), 44 + i * 2); }
  mkdirSync('/tmp/e2e', { recursive: true }); writeFileSync(WAV, data);
}
const FLAT = 1200 * Math.log2(HZ / 110);

const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
// Every microphone the page was given is remembered, to see afterwards that each one was given back (its track ended).
const WATCH = () => { window.__mics = []; const md = navigator.mediaDevices, get = md?.getUserMedia?.bind(md); if (get) md.getUserMedia = async (c) => { const st = await get(c); window.__mics.push(...st.getAudioTracks()); return st; }; };
const mics = (p) => p.evaluate(() => ({ had: window.__mics.length, live: window.__mics.filter((t) => t.readyState === 'live').length }));
const hide = (p, hidden) => p.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
const mk = async (email, opts) => { const c = await b.newContext(opts); await c.addInitScript(WATCH); const p = await c.newPage(); p.setDefaultTimeout(12_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const head = (p) => p.textContent('.tabhead h1');
const T = '.modal.tuner';
const attr = (p, a) => p.getAttribute(T, a);
const heard = (p, note) => p.waitForFunction(([t, n]) => document.querySelector(t)?.dataset.note === n, [T, note], { timeout: 10_000 }).then(() => true, () => false);
const strings = (p) => p.$$eval(`${T} .tnstrings button`, (els) => els.map((e) => e.dataset.note).join(' '));
const settle = (p) => p.waitForTimeout(700);

try {
  const A = await mk(`tua${s}@x.com`, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, permissions: ['microphone'] });
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]');
  // Its folder is Music (lib/appGroups.ts); until that folder is there a tool with no folder stands in the last one, Tools.
  const folder = (await A.$('button[name=folder-music]')) ? 'music' : 'tools', title = folder === 'music' ? 'Music' : 'Tools';
  await A.click(`button[name=folder-${folder}]`);
  check('the Tuner is a card in its folder', (await head(A)) === title && (await A.textContent('button[name=tool-tuner] .rowtitle')) === 'Tuner');
  await shot(A, 'folder-desktop');

  await A.click('button[name=tool-tuner]'); await A.waitForSelector(`${T}[data-tuner=idle]`);
  check('it opens with a guitar in standard tuning, not listening', (await strings(A)) === 'E2 A2 D3 G3 B3 E4' && (await A.inputValue('select[name=tuner-instrument]')) === 'guitar' && (await A.inputValue('select[name=tuner-tuning]')) === 'standard' && (await A.textContent('[data-tuner-say]')).includes('Press Start'));
  await shot(A, 'tuner-idle');
  await A.click('button[name=tuner-listen]'); await A.waitForSelector(`${T}[data-tuner=listening]`);
  check('it hears the A string', await heard(A, 'A2'));
  await settle(A);
  const cents = Number(await attr(A, 'data-cents'));
  check(`and how far it is off (${cents} for ${FLAT.toFixed(1)})`, Math.abs(cents - FLAT) <= 2 && (await attr(A, 'data-advice')) === 'up');
  check('it says what to do', /Too low.*24 cents.*Tighten the string/.test(await A.textContent('[data-tuner-say]')) && (await A.textContent(`${T} .tnhz`)).includes('110.0 Hz'));
  check('the string that sounds is marked, by itself', (await A.$$eval(`${T} .tnstrings button.on`, (els) => els.map((e) => e.dataset.note).join())) === 'A2' && !(await A.$(`${T} .tnstrings button[aria-pressed=true]`)));
  check('the needle stands left of the middle', await A.$eval(`${T} .tnneedle`, (el) => { const m = /rotate\((-?[\d.]+)deg\)/.exec(el.style.transform); return !!m && Number(m[1]) < -20 && Number(m[1]) > -40; }));
  await shot(A, 'tuner-low');

  // One string alone: what sounds is measured against it.
  await A.click('button[name=tuner-string-3]');
  check('a pressed string is the only one listened for', await heard(A, 'D3') && (await attr(A, 'data-advice')) === 'up' && (await A.getAttribute('button[name=tuner-string-3]', 'aria-pressed')) === 'true');
  await A.click('button[name=tuner-string-1]');
  check('against the low E the same sound is too high', await heard(A, 'E2') && await A.waitForFunction((t) => document.querySelector(t).dataset.advice === 'down', T).then(() => true, () => false) && /Too high.*Loosen/.test(await A.textContent('[data-tuner-say]')));
  await A.click('button[name=tuner-string-1]');
  check('pressed again, every string is found again', await heard(A, 'A2') && !(await A.$(`${T} .tnstrings button[aria-pressed=true]`)));

  // Another tuning and another pitch for A.
  await A.selectOption('select[name=tuner-tuning]', 'fulldown');
  check('a whole step down the strings are others', (await strings(A)) === 'D2 G2 C3 F3 A3 D4');
  check('and the sound is nearer to G', await heard(A, 'G2') && (await attr(A, 'data-advice')) === 'down');
  await A.selectOption('select[name=tuner-tuning]', 'standard'); await heard(A, 'A2');
  for (let i = 0; i < 8; i++) await A.click('button[name=tuner-a4-down]');
  await A.waitForFunction((t) => document.querySelector(t).dataset.advice === 'down', T).catch(() => {}); await settle(A);
  const c432 = Number(await attr(A, 'data-cents'));
  check(`with A at 432 Hz the same string is a little too high (${c432})`, (await A.textContent('button[name=tuner-a4]')) === 'A = 432 Hz' && Math.abs(c432 - 1200 * Math.log2(HZ / 108)) <= 2);
  await A.click('button[name=tuner-a4-up]'); await A.click('button[name=tuner-a4-up]');
  check('with A at 434 Hz it is in tune, and the Tuner says so', await A.waitForFunction((t) => document.querySelector(t).dataset.advice === 'ok', T).then(() => true, () => false) && (await A.textContent('[data-tuner-say]')) === 'In tune' && await A.isVisible(`${T} .tndial.tn-ok`) && await A.isVisible(`${T} .tnstrings button.on.good[data-note=A2]`));
  await shot(A, 'tuner-in-tune');
  await A.click('button[name=tuner-a4]');
  check('a press on the number brings 440 back', (await A.textContent('button[name=tuner-a4]')) === 'A = 440 Hz');

  // Other instruments.
  await A.selectOption('select[name=tuner-instrument]', 'ukulele');
  check('a ukulele has four strings and its own tunings', (await strings(A)) === 'G4 C4 E4 A4' && (await A.$$eval('select[name=tuner-tuning] option', (els) => els.map((e) => e.value).join())) === 'standard,lowg,d,baritone');
  await A.waitForFunction((t) => document.querySelector(t).dataset.note === '', T, { timeout: 8000 }).catch(() => {});
  check('a note far below its strings is not taken for one of them', (await attr(A, 'data-note')) === '' && (await A.textContent('[data-tuner-say]')).includes('Play one string'));
  await shot(A, 'tuner-ukulele');
  await A.selectOption('select[name=tuner-instrument]', 'any');
  check('"Any note" names whatever sounds', await heard(A, 'A2') && !(await A.$(`${T} .tnstrings button[data-note]`)) && await A.isVisible('button[name=tuner-a]'));
  check('and gives no advice about a string', !(await A.textContent('[data-tuner-say]')).includes('string'));
  await A.selectOption('select[name=tuner-instrument]', 'bass');
  check('for a bass it is nearest to the G string', (await strings(A)) === 'E1 A1 D2 G2' && await heard(A, 'G2') && (await attr(A, 'data-advice')) === 'down');
  await A.selectOption('select[name=tuner-instrument]', 'guitar'); await heard(A, 'A2');

  await A.click('button[name=tuner-listen]'); await A.waitForSelector(`${T}[data-tuner=idle]`);
  check('Stop gives the microphone back and clears the dial', (await attr(A, 'data-note')) === '' && (await A.textContent('button[name=tuner-listen]')).trim() === 'Start');
  { const m = await mics(A); check('after Stop no microphone is left on', m.had >= 1 && m.live === 0); }
  // The note of a string, to tune by ear.
  await A.click('button[name=tuner-string-6]');
  check('a string plays its note when pressed', await A.evaluate(async () => (await import('/src/lib/tuner/tone.ts')).sounding()) && (await A.textContent(`${T} .tnnote`)) === 'E4');
  await A.click('button[name=tuner-sound]');
  check('the sound can be switched off', (await A.getAttribute('button[name=tuner-sound]', 'aria-pressed')) === 'false' && !(await A.evaluate(async () => (await import('/src/lib/tuner/tone.ts')).sounding())));
  await A.click('button[name=tuner-string-6]'); await A.click('button[name=tuner-string-5]');
  check('then a pressed string is silent', !(await A.evaluate(async () => (await import('/src/lib/tuner/tone.ts')).sounding())));

  // What is kept, and what the other devices get.
  await A.selectOption('select[name=tuner-instrument]', 'ukulele'); await A.selectOption('select[name=tuner-tuning]', 'lowg'); await A.click('button[name=tuner-a4-up]');
  await A.click(`${T} button[aria-label="Close"]`); await A.waitForSelector(T, { state: 'detached' });
  check('closing the window leaves the folder open', (await head(A)) === title);
  await A.click('button[name=tool-tuner]'); await A.waitForSelector(`${T}[data-tuner=idle]`);
  check('the choices are kept', (await A.inputValue('select[name=tuner-instrument]')) === 'ukulele' && (await A.inputValue('select[name=tuner-tuning]')) === 'lowg' && (await A.textContent('button[name=tuner-a4]')) === 'A = 441 Hz' && (await A.getAttribute('button[name=tuner-sound]', 'aria-pressed')) === 'false' && (await strings(A)) === 'G3 C4 E4 A4');
  const item = await A.evaluate(async () => (await (await import('/src/lib/tuner/store.ts')).tunerItems())[0]);
  check('they go to the other devices, and nothing that was heard', item?.k === 'tuner' && JSON.stringify(item.d) === JSON.stringify({ instrument: 'ukulele', tunings: { ukulele: 'lowg' }, a4: 441, sound: false }));
  // What another device chose arrives in the open window.
  await A.evaluate(async () => { await (await import('/src/lib/tuner/store.ts')).takeTuner([{ k: 'tuner', id: 'tuner', v: Date.now() + 1000, d: { instrument: 'violin', tunings: {}, a4: 442, sound: true } }]); });
  check('a choice of another device shows at once', await A.waitForFunction(() => document.querySelector('select[name=tuner-instrument]').value === 'violin', null, { timeout: 4000 }).then(() => true, () => false) && (await strings(A)) === 'G3 D4 A4 E5' && (await A.textContent('button[name=tuner-a4]')) === 'A = 442 Hz');
  await A.click(`${T} button[aria-label="Close"]`);

  // By address.
  await A.goto('about:blank'); await A.goto(`${URL}/apps/tools/tuner/`); await A.waitForSelector(T).catch(() => {});
  check('/apps/tools/tuner/ opens it in the account, in its folder', await A.isVisible(T) && (await head(A)) === title);

  // A phone.
  const P = await mk(`tup${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ['microphone'] });
  await P.click('.tabbar button:has-text("Apps")');
  await P.click(`button[name=folder-${folder}]`); await P.click('button[name=tool-tuner]'); await P.waitForSelector(`${T}[data-tuner=idle]`);
  await P.click('button[name=tuner-listen]'); check('a phone hears the string too', await heard(P, 'A2')); await settle(P);
  check('the window fits a phone', await P.$eval(T, (el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1 && [...el.querySelectorAll('button, select')].every((x) => { const q = x.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth; }); }));
  await shot(P, 'tuner-phone');
  // The microphone is given back by itself: when the tab is hidden, and when the window is closed while it listens.
  { const m = await mics(P); check('while it listens the microphone is on', m.live === 1); }
  await hide(P, true); await P.waitForSelector(`${T}[data-tuner=idle]`);
  { const m = await mics(P); check('a hidden tab gives the microphone back', m.live === 0 && (await P.textContent('button[name=tuner-listen]')).trim() === 'Start'); }
  await hide(P, false); await P.waitForTimeout(300);
  { const m = await mics(P); check('coming back does not start listening by itself', m.live === 0 && (await attr(P, 'data-tuner')) === 'idle'); }
  await P.click('button[name=tuner-listen]'); check('it listens again when asked', await heard(P, 'A2'));
  { const m = await mics(P); check('with a new microphone', m.had === 2 && m.live === 1); }
  await P.click(`${T} button[aria-label="Close"]`); await P.waitForSelector(T, { state: 'detached' });
  { const m = await mics(P); check('closing the window while it listens gives the microphone back', m.had === 2 && m.live === 0); }
  // Closed in the moment the microphone is still being opened: it must not stay on either.
  await P.click('button[name=tool-tuner]'); await P.waitForSelector(`${T}[data-tuner=idle]`);
  await P.evaluate(() => { document.querySelector('button[name=tuner-listen]').click(); document.querySelector('.modal.tuner button[aria-label="Close"]').click(); });
  await P.waitForSelector(T, { state: 'detached' }); await P.waitForTimeout(1500);
  { const m = await mics(P); check('closed while the microphone was still opening: none is left on', m.live === 0); }
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok ? 0 : 1);
