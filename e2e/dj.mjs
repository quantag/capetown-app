// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, folder Music: DJ. Two decks play, the beat of a file of one's own is found, Sync brings the decks together,
// cue points come back when the file is opened again, a mix goes over by itself and is recorded; a computer and a phone.
// The decks sample by sample and the search for the beat are tested without a browser in apps/web/test/dj.test.ts.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.DJ_SHOTS ?? '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const DIR = '/tmp/e2e/dj'; mkdirSync(DIR, { recursive: true });

/** A drum on every beat and a hiss between them, 126.5 beats a minute, beginning after 0.4 seconds. */
const BPM = 126.5, FIRST = 0.4, song = (secs) => {
  const R = 22050, n = R * secs, f = Buffer.alloc(44 + n * 2);
  f.write('RIFF', 0); f.writeUInt32LE(36 + n * 2, 4); f.write('WAVEfmt ', 8); f.writeUInt32LE(16, 16); f.writeUInt16LE(1, 20); f.writeUInt16LE(1, 22); f.writeUInt32LE(R, 24); f.writeUInt32LE(R * 2, 28); f.writeUInt16LE(2, 32); f.writeUInt16LE(16, 34); f.write('data', 36); f.writeUInt32LE(n * 2, 40);
  let seed = 1; const b = 60 / BPM;
  for (let i = 0; i < n; i++) { const t = i / R - FIRST; seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; if (t < 0) continue; const p = t % b, q = (t + b / 2) % b; f.writeInt16LE(Math.round(20000 * Math.sin(2 * Math.PI * (52 * p + 3 * (1 - Math.exp(-p / 0.02)))) * Math.exp(-p / 0.1) + (seed / 0x40000000 - 1) * 6000 * Math.exp(-q / 0.03)), 44 + i * 2); }
  return f;
};
writeFileSync(`${DIR}/Evening walk.wav`, song(60)); writeFileSync(`${DIR}/broken.mp3`, 'this is no music'); writeFileSync(`${DIR}/note.txt`, 'text'); writeFileSync(`${DIR}/long mix.webm`, Buffer.alloc(41_000_000));

const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${((Date.now() - s) / 1000).toFixed(0).padStart(3)} s  ${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const mk = async (email, opts) => { const c = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, ...opts }), p = await c.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
const D = (x) => `.djdeck.${x}`;
const at = (p, x) => p.$eval(`${D(x)} [data-time]`, (e) => { const m = /^(\d+):(\d+)/.exec(e.textContent); return m ? m[1] * 60 + +m[2] : -1; });
const bpm = async (p, x) => Number(await p.getAttribute(D(x), 'data-bpm'));
const state = (p, x, v) => p.waitForSelector(`${D(x)}[data-state=${v}]`, { timeout: 40_000, state: 'attached' });
const press = (p, n) => p.click(`button[name=${n}]`);
const pick = async (p, files) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), press(p, 'dj-open')]); await c.setFiles(files.map((f) => `${DIR}/${f}`)); };
const val = async (p, n) => Number(await p.getAttribute(`[data-name=${n}]`, 'aria-valuenow'));
const ready = async (p) => { await p.waitForSelector('.modal.dj[data-dj=ready]'); await state(p, 'a', 'paused'); await state(p, 'b', 'paused'); };

try {
  const A = await mk(`dja${s}\x40x.com`, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-music]');
  await press(A, 'tool-dj'); await ready(A);
  check('it opens with two tracks of ours on the decks, silent', (await A.getAttribute(D('a'), 'data-track')) === 'House' && (await A.getAttribute(D('b'), 'data-track')) === 'Disco' && (await bpm(A, 'a')) === 122 && (await bpm(A, 'b')) === 118);
  await press(A, 'dj-play-A'); await state(A, 'a', 'playing'); await A.waitForFunction(() => /^0:0[2-9]/.test(document.querySelector('.djdeck.a [data-time]').textContent));
  check('deck A plays, and is heard', await A.waitForFunction(() => { const m = /inset\(([\d.]+)%/.exec(document.querySelector('.djchan.a .djmeter i').style.clipPath); return m && Number(m[1]) < 85; }).then(() => true, () => false));
  check('nothing is put on a deck that plays', await A.isDisabled('.djrow[data-song=Techno] button[name=dj-load-A]') && !(await A.isDisabled('.djrow[data-song=Techno] button[name=dj-load-B]')));
  await press(A, 'dj-sync-B'); await press(A, 'dj-play-B'); await A.waitForFunction(() => document.querySelector('.djdeck.b').dataset.bpm === '122.00');
  check('Sync gives deck B the tempo of deck A', (await A.textContent(`${D('b')} [data-tempo]`)) === '+3.4%');
  await press(A, 'dj-pads-loops-A'); await press(A, 'dj-loop-4-A'); const t0 = await at(A, 'a'); await A.waitForTimeout(3500);
  check('a loop of four beats holds the place', (await at(A, 'a')) - t0 <= 2 && (await A.getAttribute('button[name=dj-loop-4-A]', 'aria-pressed')) === 'true');
  await press(A, 'dj-loop-4-A');
  await press(A, 'dj-pads-fx-B'); for (const f of ['echo', 'flanger']) await press(A, `dj-fx-${f}-B`);
  await press(A, 'dj-pads-cues-A'); await press(A, 'dj-cue-1-A');
  await shot(A, 'desk');
  for (const f of ['echo', 'flanger']) await press(A, `dj-fx-${f}-B`);
  await press(A, 'dj-play-B'); await state(A, 'b', 'paused');

  // A file of one's own.
  await A.locator('[data-name=dj-cross]').focus(); await A.keyboard.press('Home'); check('the crossfader goes by the keyboard', (await val(A, 'dj-cross')) === 0);
  await pick(A, ['Evening walk.wav', 'note.txt', 'broken.mp3']); await A.waitForSelector('.djsay');
  check('what is no sound is left out, and it says so', /Only sound files/.test(await A.textContent('.djsay')) && !(await A.$('.djrow[data-song=note]')));
  await A.waitForSelector(`${D('b')}[data-track="Evening walk"][data-state=paused]`);
  check(`its beat is found (${await bpm(A, 'b')} for ${BPM}, then in the time of deck A)`, await bpm(A, 'b') === 122 && /126\.5/.test(await A.textContent('.djrow[data-song="Evening walk"]')));
  await press(A, 'dj-sync-B'); await A.click('[data-name=dj-tempo-B]', { position: { x: 17, y: 60 } });
  check('a hand on the tempo slider sets it freely', (await bpm(A, 'b')) > 127);
  await A.waitForTimeout(400); await A.locator('[data-name=dj-tempo-B]').dblclick({ position: { x: 17, y: 60 } }); check('two presses bring the tempo back', (await bpm(A, 'b')) === BPM, await bpm(A, 'b'));
  // Cue points, by the fingerprint of the file.
  await press(A, 'dj-pads-cues-B');
  await A.click('canvas[data-whole="1"]', { position: { x: 200, y: 10 } }); await A.waitForTimeout(150); await press(A, 'dj-cue-3-B'); const cue = await A.textContent('button[name=dj-cue-3-B]');
  await A.click('canvas[data-whole="1"]', { position: { x: 20, y: 10 } }); await A.waitForTimeout(150); const away = await at(A, 'b'); await press(A, 'dj-cue-3-B'); await A.waitForTimeout(150);
  check('a cue pad goes back to its place', away < 6 && (await at(A, 'b')) > 20 && cue.startsWith('3'), `${away} ${cue}`);
  await press(A, 'dj-beat-B'); await press(A, 'dj-half'); check('the tempo can be corrected', (await bpm(A, 'b')) === BPM / 2); await A.click('.djsheet button[aria-label^=Back]');
  await A.click('.djrow[data-song=broken] button[name=dj-load-B]'); check('a file that cannot be played says so', /cannot play this file/.test(await A.textContent(`${D('b')} .djerror`)));
  await pick(A, ['long mix.webm']); await A.click('.djrow[data-song="long mix"] button[name=dj-load-B]'); check('a big recording that does not tell its length is refused before it is unpacked', await A.waitForFunction(() => /too big for a deck/.test(document.querySelector('.djdeck.b .djerror')?.textContent)).then(() => true, () => false));
  // The record under the hand.
  const j = await A.locator('[data-jog="1"]').boundingBox(), cx = j.x + j.width / 2, cy = j.y + j.height / 2, r = j.width * 0.4, before = await at(A, 'b');
  await A.mouse.move(cx + r, cy); await A.mouse.down(); for (let i = 1; i <= 48; i++) await A.mouse.move(cx + r * Math.cos((i * Math.PI) / 8), cy + r * Math.sin((i * Math.PI) / 8)); await A.waitForTimeout(200); await A.mouse.up();
  check('three turns of the record are more than five seconds', Math.abs((await at(A, 'b')) - before - 5.4) <= 1.1, `${before} ${await at(A, 'b')}`);
  // Settings.
  await press(A, 'dj-settings'); await press(A, 'dj-set-split'); await press(A, 'dj-range-8'); await shot(A, 'settings'); await A.click('.djsheet button[aria-label^=Back]');
  check('with the splitter cable each channel has its headphone button', await A.isVisible('button[name=dj-listen-A]')); await press(A, 'dj-listen-A');

  // A recorded mix that goes over by itself.
  await A.click('.djrow[data-song=Techno] button[name=dj-load-B]'); await A.waitForSelector(`${D('b')}[data-track=Techno][data-state=paused]`);
  await press(A, 'dj-record'); await A.waitForSelector('[data-rec-time]'); await A.keyboard.press('Space'); await state(A, 'b', 'playing');
  check('Mix starts the other deck in the same tempo', (await bpm(A, 'b')) === 122 && (await A.getAttribute('button[name=dj-mix]', 'aria-pressed')) === 'true');
  await state(A, 'a', 'paused');
  check('and goes over to it, with the low notes back where they were', (await val(A, 'dj-cross')) === 100 && (await val(A, 'dj-low-A')) === 0 && (await val(A, 'dj-low-B')) === 0 && (await A.getAttribute(D('b'), 'data-state')) === 'playing');
  await A.click('.modal.dj header button[aria-label=Close]'); check('a recording is not thrown away by closing', await A.isVisible('button[name=dj-leave]'));
  await press(A, 'dj-stay'); await A.waitForSelector('[data-mix]');
  const heard = await A.evaluate(async () => { const x = await (await fetch(document.querySelector('[data-mix] audio').src)).arrayBuffer(), c = new AudioContext(), d = await c.decodeAudioData(x), a = d.getChannelData(0); let low = 1; for (let i = 0; i + 48000 < a.length; i += 48000) { let m = 0; for (let k = i; k < i + 48000; k++) m = Math.max(m, Math.abs(a[k])); low = Math.min(low, m); } let top = 0; for (const v of a) top = Math.max(top, Math.abs(v)); return { secs: d.duration, low, top }; });
  check('the recording holds the mix, with no hole in it', heard.secs > 14 && heard.low > 0.05 && heard.top <= 1.05, JSON.stringify(heard));
  await A.fill('input[name=dj-mix-name]', 'Friday'); await shot(A, 'mix');
  const [file] = await Promise.all([A.waitForEvent('download'), press(A, 'dj-mix-save')]); check('it is saved under its name', /^Friday\.(webm|m4a)$/.test(file.suggestedFilename()), file.suggestedFilename());
  await A.click('[data-mix] button[aria-label^=Back]'); await A.click('.modal.dj header button[aria-label=Close]'); await A.waitForSelector('.modal.dj', { state: 'detached' });

  // What is kept.
  await press(A, 'tool-dj'); await ready(A);
  check('the settings are kept', await A.isVisible('button[name=dj-listen-A]') && (await A.$$('.djrow')).length === 4);
  await pick(A, ['Evening walk.wav']); await A.waitForSelector(`${D('a')}[data-track="Evening walk"][data-state=paused]`);
  check('the file is known again: its cue point and its corrected beat', (await A.textContent('button[name=dj-cue-3-A]')) === cue && (await bpm(A, 'a')) === BPM / 2);
  const items = await A.evaluate(async () => (await import('/src/lib/dj/store.ts')).djItems());
  check('they go to the other devices, and no name of a file', items.length === 3 && items.some((i) => i.k === 'dj' && i.d.split && i.d.range === 8) && !/Evening|walk|House/i.test(JSON.stringify(items)), JSON.stringify(items));
  await A.evaluate(async (l) => { const m = await import('/src/lib/dj/store.ts'), t = l.find((i) => i.k === 'dj.track' && i.d.grid); await m.takeDj([{ ...t, v: t.v + 1000, d: { ...t.d, cues: [1.5] } }, { k: 'dj', id: 'dj', v: Date.now() + 1000, d: { split: false } }]); }, items);
  check('what another device changed shows at once', await A.waitForFunction(() => /0:01/.test(document.querySelector('button[name=dj-cue-1-A]').textContent) && !document.querySelector('button[name=dj-listen-A]'), null, { timeout: 5000 }).then(() => true, () => false));
  // A call or a voice message takes the sound.
  await press(A, 'dj-play-A'); await state(A, 'a', 'playing'); await A.evaluate(async () => { const m = await import('/src/lib/audioSession.ts'); m.claimAudio('play-and-record')(); }); await state(A, 'a', 'paused');
  check('a call stops the decks', true);
  await A.click('.modal.dj header button[aria-label=Close]');

  // A phone, upright and on its side.
  const P = await mk(`djp${s}\x40x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await P.goto('about:blank'); await P.goto(`${URL}/apps/tools/dj/`); await ready(P);
  const fits = () => P.evaluate(() => { const m = document.querySelector('.modal.dj').getBoundingClientRect(), all = [...document.querySelectorAll('.dj button, .dj [role=slider], .dj canvas, .djjog')].filter((e) => e.offsetParent && !e.closest('.djrows')); return m.width <= innerWidth && all.length > 10 && all.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.width > 0; }); });
  await P.tap('button[name=dj-play-A]'); await P.tap('button[name=dj-sync-B]'); await P.tap('button[name=dj-play-B]'); await state(P, 'b', 'playing'); await P.tap('button[name=dj-cue-1-A]'); await P.waitForTimeout(2500); await shot(P, 'phone');
  for (const [w, h] of [[390, 844], [375, 667], [844, 390]]) { await P.setViewportSize({ width: w, height: h }); for (const v of ['decks', 'mixer', 'tracks']) { await P.tap(`button[name=dj-view-${v}]`); await P.waitForTimeout(80); check(`${v} fits ${w} by ${h}`, await fits()); if (h !== 667) await shot(P, `phone-${v}-${w}`); } }
  check('it plays on while one looks at the tracks', (await P.getAttribute(D('a'), 'data-state')) === 'playing');
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
