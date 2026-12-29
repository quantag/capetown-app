// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The music of the games (lib/gameMusic.ts): it plays in every game, under the sounds, stops for a pause,
// the end of a game, a hidden page, a call and a closed window, and has a switch of its own that is kept.
// Runs on the public games pages, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  // Listens to what the music really sends to the speakers.
  await ctx.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    window.__loops = [];
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (this.loop) window.__loops.push({ ctx: this.context, data: this.buffer, from: this.loopStart, at: a[1] });
      return start.apply(this, a);
    };
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/plays|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const open = async (id) => { await p.goto('about:blank'); await p.goto(`${URL}/games/${id}/#play`); await p.waitForSelector('.gamemodal button[name=game-sound]'); };
  const level = () => p.evaluate(() => globalThis.__capetownMusic?.level() ?? 0);
  const plays = (ms = 20000) => p.waitForFunction(() => globalThis.__capetownMusic?.level() > 0.1, null, { timeout: ms }).then(() => true, () => false);
  const quiet = () => p.waitForFunction(() => globalThis.__capetownMusic?.playing === false && window.__loops.at(-1)?.ctx.state !== 'running', null, { timeout: 5000 }).then(() => true, () => false);

  // One game for each tune: it plays, and is a real tune, neither silence nor a wall of noise.
  for (const id of ['volley', 'buggies', 'cellars', 'ahoy', 'homeguard', 'kingdoms', 'bricks', 'python', 'rooftops', 'skyguard', 'sudoku', 'chess']) {
    await open(id);
    const says = (await p.getAttribute('.gamemodal button[name=game-music]', 'aria-label')) === 'Music on', heard = await plays();
    const t = await p.evaluate(() => { const l = window.__loops.at(-1); if (!l) return null; const d = l.data.getChannelData(0), n = Math.round(l.from * l.data.sampleRate); let q = 0, top = 0; for (const x of d) { q += x * x; top = Math.max(top, Math.abs(x)); } return { s: l.data.duration, rms: Math.sqrt(q / d.length), top, seam: Math.abs(d[n] - d[d.length - 1]) }; });
    check(`${id}: the button, the music, ${t?.s.toFixed(0)} seconds of an even loudness, no click where it begins again`, says && heard && t.s > 30 && t.rms > 0.09 && t.rms < 0.18 && t.top < 0.99 && t.seam < 0.15);
  }
  // Rally: a lone guitar while the lights count down, and the band with the start.
  await open('buggies'); await plays();
  await p.click('button[name=bg-new]'); await p.waitForSelector('[data-buggies=count]');
  await p.waitForSelector('[data-buggies=race]', { timeout: 15000 }); await p.waitForTimeout(200);
  check('Rally: the band comes in when the race starts', await p.evaluate(() => { const l = window.__loops.at(-1); return l.from > 4 && l.at === l.from; }));

  // A pause and the end of a pause.
  await open('volley'); await plays();
  await p.keyboard.press('Space'); await p.waitForSelector('[data-volley=play]');
  await p.keyboard.press('p'); await p.waitForSelector('[data-volley=paused]');
  check('a paused game is silent', await quiet());
  await p.keyboard.press('p'); await p.waitForSelector('[data-volley=play]');
  check('and the music goes on after it', await plays(5000));
  // The end of a game.
  await p.evaluate(() => { const v = document.querySelector('.gamemodal.volley'); v.dataset.volley = 'over'; });
  check('the end of a game is silent', await quiet());
  await open('volley'); await plays();

  // Another page in front of this one.
  const hide = (v) => p.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide(true); check('a hidden page is silent', await quiet());
  await hide(false); await p.keyboard.press('p');
  if ((await p.getAttribute('.gamemodal.volley', 'data-volley')) === 'paused') await p.keyboard.press('p');
  check('and the music comes back with the page', await plays(5000));

  // A call, a recording, a voice message: whatever claims the audio.
  await p.evaluate(async () => { const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/lib/audioSession.ts')); window.__release = (await import(url)).claimAudio('play-and-record'); });
  check('silent during a call', await quiet());
  await p.evaluate(() => window.__release());
  check('and back after it', await plays(5000));

  // The switch: its own, not the one of the sounds; kept over a reload and for the other games.
  await p.click('button[name=game-music]');
  check('the button turns the music off, not the sounds', (await quiet()) && (await p.getAttribute('button[name=game-music]', 'aria-label')) === 'Music off' && (await p.getAttribute('button[name=game-sound]', 'aria-label')) === 'Sound on');
  await open('buggies'); await p.waitForTimeout(1500);
  check('off is kept and holds for the other games', (await p.getAttribute('button[name=game-music]', 'aria-label')) === 'Music off' && (await p.evaluate(() => window.__loops.length)) === 0);
  await p.click('button[name=game-music]');
  check('on again', await plays());
  await p.click('button[name=game-sound]'); await p.waitForTimeout(600);
  check('the sounds can be off while the music plays', (await level()) > 0.2);

  // Closing the window ends it.
  await p.click('.gamemodal button[aria-label=Close]'); await p.waitForTimeout(500);
  check('a closed window is silent', await p.evaluate(() => !globalThis.__capetownMusic?.playing && window.__loops.every((l) => l.ctx.state === 'closed')));
  await ctx.close();
} finally {
  await b.close();
}
check('no errors on the pages', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5));
console.log(ok ? 'MUSIC OK' : 'MUSIC FAILED');
process.exit(ok ? 0 : 1);
