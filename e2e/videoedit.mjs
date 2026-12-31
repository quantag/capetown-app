// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// VideoEdit: a film of two video tracks is put together, with transitions, effects, texts, credits and a ticker, and
// recorded as one video file. On the public page everything but the finished video; in an account the finished
// video, saved and sent to a chat; and a phone. Where a clip stands in time: apps/web/test/videoedit.test.ts.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.VIDEOEDIT_SHOTS;
const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures'), CLIP = join(FIX, 'videoedit-clip.webm'), TALL = join(FIX, 'videoedit-tall.webm');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const page = async (opts) => { const p = await (await b.newContext({ locale: 'en-US', acceptDownloads: true, ...opts })).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); p.asked = []; p.on('request', (r) => p.asked.push(r.url())); return p; };
const shot = (p, name) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${name}.png` }) : null);
const win = '[data-videoedit=open]';
const attr = (p, n) => p.getAttribute(win, n);
const clips = async (p) => (await attr(p, 'data-clips')).split(' ').map(Number);
const total = async (p) => Number(await attr(p, 'data-total'));
const time = async (p) => Number(await attr(p, 'data-time'));
/** Puts the playhead at a second of the film and waits until the picture of that moment is drawn. */
const seek = async (p, t) => {
  const n = await p.getAttribute('[data-vecanvas]', 'data-painted'), pps = Number(await p.getAttribute('.veline', 'data-pps')), r = await p.locator('.veruler').boundingBox(), left = await p.evaluate(() => document.querySelector('.veline').scrollLeft);
  await p.mouse.click(r.x + 34 + t * pps - left, r.y + 8);
  await p.waitForFunction((n) => document.querySelector('[data-vecanvas]')?.dataset.painted !== n, n);
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))));
};
/** The colour of the picture at a place, 0 to 1 from its left and top. */
const colour = (p, fx, fy) => p.evaluate(([fx, fy]) => { const c = document.querySelector('[data-vecanvas]'); return [...c.getContext('2d').getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data].slice(0, 3); }, [fx, fy]);
const near = (a, c, by = 40) => a.every((v, i) => Math.abs(v - c[i]) <= by);
const grey = (c) => Math.max(...c) - Math.min(...c) < 12;
const slide = async (p, name, v) => { await p.locator(`input[name=${name}]`).fill(String(v)); await p.locator(`input[name=${name}]`).dispatchEvent('pointerup'); };
const box = (p, sel) => p.locator(sel).boundingBox();
const pull = async (p, sel, dx) => { const r = await box(p, sel); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.mouse.move(r.x + r.width / 2 + dx / 2, r.y + r.height / 2, { steps: 3 }); await p.mouse.move(r.x + r.width / 2 + dx, r.y + r.height / 2, { steps: 3 }); await p.mouse.up(); };
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 200)); } return false; };

try {
  // ---------- on the public page ----------
  const G = await page({ viewport: { width: 1400, height: 860 } });
  await G.goto(`${URL_}/tools/videoedit/#try`); await G.waitForSelector('[data-videoedit=start]');
  await G.click('button[name=ve-example]'); await G.waitForSelector(`${win} canvas[data-painted]`);
  check('the example film has three clips, one over them, and three texts', (await clips(G)).join() === '3,1,0,3' && (await total(G)) === 8.4, await attr(G, 'data-clips'));
  await seek(G, 1.2);
  const sky = await colour(G, 0.1, 0.05);
  check('the first clip is seen', near(sky, [95, 183, 242], 30), sky);
  await shot(G, 'example');

  // The library of transitions.
  await G.click('button[name=ve-cut] >> nth=0'); await G.waitForSelector('button[name=ve-trans-fade] img');
  check('the library has thirty transitions with their pictures', (await G.$$('.vetiles button[name^=ve-trans-] img')).length === 30);
  check('the cut says which transition it has', (await G.getAttribute('button[name=ve-cut] >> nth=0', 'data-trans')) === 'circle');
  await G.click('button[name=ve-trans-fade]'); await slide(G, 've-trans-dur', 1);
  // Half way through a fade from the morning to the evening, the sky is between the two.
  await seek(G, 2.5);
  const mixed = await colour(G, 0.1, 0.05);
  check('during a fade both clips are seen', near(mixed, [76, 112, 174], 30), mixed);
  check('a longer transition makes the film shorter', (await total(G)) === 8.2, await total(G));
  await shot(G, 'transitions');
  await G.click('button[name=ve-trans-none]');
  check('a hard cut gives the time back', (await total(G)) === 9.2 && (await G.getAttribute('button[name=ve-cut] >> nth=0', 'data-trans')) === '');
  await G.keyboard.press('Control+z');
  check('Undo brings the transition back', (await total(G)) === 8.2);
  await G.click('button[name=ve-trans-slide-left]'); await G.click('button[name=ve-trans-all]');
  check('one transition for all cuts', (await G.$$eval('button[name=ve-cut]', (l) => l.map((x) => x.dataset.trans).join())) === 'slide-left,slide-left');

  // The library of effects.
  await G.click('.veclip.main >> nth=0'); await G.click('button[name=ve-tab-fx]'); await G.waitForSelector('button[name=ve-fx-bw] img');
  check('the library has twenty-eight effects with their pictures', (await G.$$('.vetiles button[name^=ve-fx-] img')).length === 28);
  await seek(G, 1.2); await G.click('.veclip.main >> nth=0');
  await G.click('button[name=ve-fx-bw]'); await seek(G, 1.21);
  check('black and white takes the colour away', grey(await colour(G, 0.1, 0.05)), await colour(G, 0.1, 0.05));
  await slide(G, 've-fx-power', 0); await seek(G, 1.2);
  check('with no strength the clip is as it was', near(await colour(G, 0.1, 0.05), sky, 6));
  await G.click('button[name=ve-fx-invert]'); await slide(G, 've-fx-power', 100); await seek(G, 1.21);
  check('another effect replaces it', near(await colour(G, 0.1, 0.05), sky.map((v) => 255 - v), 12), await colour(G, 0.1, 0.05));
  await shot(G, 'effects');
  await G.click('button[name=ve-fx-none]');

  // Texts: a title, credits and a ticker.
  await G.click('button[name=ve-tab-text]'); await seek(G, 0.5);
  await G.click('button[name=ve-text-credits]');
  check('credits are a text of their own in the timeline', (await clips(G))[3] === 4 && (await G.$$('.veclip.textitem.credits')).length === 1);
  await G.fill('textarea[name=ve-text]', 'Made by\nGateCape'); await G.locator('textarea[name=ve-text]').blur();
  await G.click('button[name=ve-colour-ffd400]');
  /** How many pixels of a band of the picture have the colour of a text: 'yellow' or 'pink'. */
  const ink = (p, y0, y1, which) => p.evaluate(([y0, y1, which]) => { const c = document.querySelector('[data-vecanvas]'), top = Math.floor(c.height * y0), d = c.getContext('2d').getImageData(0, top, c.width, Math.max(1, Math.floor(c.height * y1) - top)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (which === 'yellow' ? d[i] > 235 && d[i + 1] > 190 && d[i + 1] < 230 && d[i + 2] < 40 : d[i] > 235 && d[i + 1] < 70 && d[i + 2] > 120 && d[i + 2] < 170) n++; return n; }, [y0, y1, which]);
  // The credits come from under the picture: their letters are low at first and higher later.
  await seek(G, 1.5); const low = [await ink(G, 0.6, 1, 'yellow'), await ink(G, 0, 0.5, 'yellow')];
  await seek(G, 6); const high = [await ink(G, 0.6, 1, 'yellow'), await ink(G, 0, 0.5, 'yellow')];
  check('credits roll upwards', low[0] > 50 && low[1] === 0 && high[1] > 50 && high[0] === 0, `${low} ${high}`);
  await G.keyboard.press('Delete');
  check('a chosen text is removed with Delete', (await clips(G))[3] === 3);
  await G.click('.veclip.textitem.ticker'); await G.waitForSelector('input[name=ve-ticker-speed]');
  await seek(G, 4); const band = await colour(G, 0.02, 0.92);
  check('the ticker has its band across the picture', near(band, [215, 0, 21], 30), band);
  const letters = async () => G.evaluate(() => { const c = document.querySelector('[data-vecanvas]'), d = c.getContext('2d').getImageData(0, Math.floor(c.height * 0.92), c.width, 1).data; let s = ''; for (let i = 0; i < d.length; i += 16) s += d[i + 1] > 128 ? '1' : '0'; return s; });
  const l1 = await letters(); await seek(G, 4.4); const l2 = await letters();
  check('the line of the ticker runs', l1 !== l2 && l1.includes('1') && l2.includes('1'));
  await G.click('button[name=ve-text-title]'); await G.fill('textarea[name=ve-text]', 'HELLO'); await G.locator('textarea[name=ve-text]').blur(); await G.click('button[name=ve-colour-ff2d92]');
  const before = await G.getAttribute('.veclip.textitem.on', 'data-text');
  // A finger in the picture moves the text it touches.
  const fit = await box(G, '.pefit'); await seek(G, 5.6);
  const was = [await ink(G, 0.38, 0.46, 'pink'), await ink(G, 0.16, 0.24, 'pink')];
  await G.mouse.move(fit.x + fit.width * 0.5, fit.y + fit.height * 0.42); await G.mouse.down(); await G.mouse.move(fit.x + fit.width * 0.5, fit.y + fit.height * 0.3, { steps: 4 }); await G.mouse.move(fit.x + fit.width * 0.5, fit.y + fit.height * 0.2, { steps: 4 }); await G.mouse.up();
  await seek(G, 5.61);
  const is = [await ink(G, 0.38, 0.46, 'pink'), await ink(G, 0.16, 0.24, 'pink')];
  check('a text is chosen and moved in the picture', (await attr(G, 'data-sel')) === `text:${before}` && was[0] > 50 && was[1] === 0 && is[0] === 0 && is[1] > 50, `${await attr(G, 'data-sel')} ${was} ${is}`);
  await shot(G, 'text');

  // Cutting, shortening, moving.
  const [m0] = await clips(G);
  await seek(G, 1); await G.click('button[name=ve-split]');
  check('a clip is cut at the playhead', (await clips(G))[0] === m0 + 1 && (await G.getAttribute('.veclip.main >> nth=1', 'data-start')) === '1.000');
  await G.click('.veclip.main >> nth=1');
  const len0 = Number(await G.getAttribute('.veclip.main.on', 'data-len'));
  await pull(G, '.veclip.main.on .vegrip.r', -30);
  const len1 = Number(await G.getAttribute('.veclip.main.on', 'data-len'));
  check('dragging its end makes a clip shorter', Math.abs(len0 - len1 - 0.5) < 0.06, `${len0} ${len1}`);
  await pull(G, '.veclip.main.on .vegrip.l', 30);
  check('and its beginning too', Math.abs(len1 - Number(await G.getAttribute('.veclip.main.on', 'data-len')) - 0.5) < 0.06);
  const first = await G.getAttribute('.veclip.main >> nth=0', 'data-clip');
  await pull(G, '.veclip.main >> nth=0', 260);
  check('dragging a clip puts it at another place', (await G.$$eval('.veclip.main', (l, id) => l.findIndex((x) => x.dataset.clip === id), first)) > 0);
  await G.click('button[name=ve-tab-clip]'); await G.click('.veclip.over'); await slide(G, 've-scale', 100);
  await G.click('button[name=ve-remove]');
  check('the clip of track 2 can be removed', (await clips(G))[1] === 0);

  // Real video files, on both tracks.
  await G.click('button[name=ve-back]'); await G.click('button[name=ve-leave]'); await G.waitForSelector('[data-videoedit=start]');
  await G.setInputFiles('input[name=ve-files]', [CLIP, TALL]); await G.waitForSelector(`${win} canvas[data-painted]`);
  check('two videos stand in a row with their lengths', (await clips(G)).join() === '2,0,0,0' && Math.abs((await total(G)) - 7) < 0.1, `${await attr(G, 'data-clips')} ${await total(G)}`);
  check('the list names them', (await G.$$eval('.vefile', (l) => l.map((x) => `${x.dataset.file}:${x.dataset.kind}`).join())) === 'videoedit-clip.webm:video,videoedit-tall.webm:video');
  await seek(G, 1.5);
  await G.click('button[name=ve-tab-media]'); await G.click('.vefile >> nth=1 >> button[name=ve-to-over]');
  check('a video is laid over the film where the playhead stands', (await clips(G))[1] === 1 && (await G.getAttribute('.veclip.over', 'data-start')) === '1.500');
  await until(async () => !near(await colour(G, 0.7, 0.28), [0, 0, 0], 6), 8000);
  await G.click('button[name=ve-play]');
  check('the film plays', await until(async () => (await time(G)) > 2.2 && (await attr(G, 'data-playing')) === 'true', 12000), await time(G));
  await shot(G, 'videos');
  await G.keyboard.press('Space');
  const held = await time(G); await G.waitForTimeout(400);
  check('Space pauses it', (await attr(G, 'data-playing')) === 'false' && (await time(G)) === held);
  await G.click('button[name=ve-aspect-16-9]');
  check('the picture takes another shape', await G.evaluate(() => { const c = document.querySelector('[data-vecanvas]'); return c.width > c.height; }));
  await G.click('button[name=ve-export]');
  check('the finished video asks for the sign-in on the public page', await G.waitForSelector('[data-need-account]', { timeout: 5000 }).then(() => true, () => false));
  const mine = new URL(URL_).origin;
  check('no file left the page', G.asked.every((u) => u.startsWith(mine) || u.startsWith('data:') || u.startsWith('blob:') || /\/(visit|favorites|plays|config)\b/.test(u)), G.asked.filter((u) => !u.startsWith(mine) && !u.startsWith('data:') && !u.startsWith('blob:')).slice(0, 4).join(' '));

  // ---------- in an account ----------
  const A = await page({ viewport: { width: 1400, height: 860 } });
  await A.goto(URL_); await A.fill('input[type=email]', `videoedit${s}\x40x.com`); await A.click('.devlogin button:has-text("Sign in")'); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  check('nothing of VideoEdit is downloaded before it is opened', !A.asked.some((u) => /videoedit|VideoEdit/.test(u)), A.asked.filter((u) => /videoedit|VideoEdit/.test(u)).slice(0, 3).join(' '));
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-media]'); await A.click('button[name=tool-videoedit]'); await A.waitForSelector('[data-videoedit=start]');
  await A.setInputFiles('input[name=ve-files]', [CLIP, TALL]); await A.waitForSelector(`${win} canvas[data-painted]`);
  await A.click('.veclip.main >> nth=1'); await pull(A, '.veclip.main.on .vegrip.r', -60);
  await A.click('button[name=ve-cut]'); await A.click('button[name=ve-trans-circle]');
  await A.click('button[name=ve-tab-text]'); await A.click('button[name=ve-text-ticker]');
  const long = await total(A);
  await A.click('button[name=ve-export]'); await A.waitForSelector('button[name=ve-make]');
  check('the export says what it makes', /1280 × 720|720 × 1280/.test(await A.textContent('[data-outsize]')), await A.textContent('[data-outsize]'));
  await A.click('button[name=ve-make]');
  check('the film is recorded while it plays', await until(async () => (await attr(A, 'data-making')) === 'true' && (await time(A)) > 0.5, 15000));
  await A.waitForSelector('[data-made]', { timeout: 60_000 + long * 4000 });
  const bytes = Number(await A.getAttribute('[data-made]', 'data-made-bytes')), name = await A.getAttribute('[data-made]', 'data-made');
  check('a video file is made', bytes > 20_000 && /^video-\d{4}-\d\d-\d\d\.(mp4|webm)$/.test(name), `${name} ${bytes}`);
  const seen = await A.evaluate(() => new Promise((yes) => { const v = document.querySelector('.vemade video'); const say = () => yes([v.videoWidth, v.videoHeight]); if (v.readyState >= 1) say(); else { v.addEventListener('loadedmetadata', say); v.addEventListener('error', () => yes([0, 0])); } }));
  check('it has the size that was asked for', seen.join() === '720,1280', seen.join());
  await shot(A, 'made');
  const [d] = await Promise.all([A.waitForEvent('download'), A.click('button[name=ve-save]')]);
  const file = readFileSync(await d.path()), head = file.subarray(0, 12).toString('latin1');
  check('it is saved to the device as a video', d.suggestedFilename() === name && file.length === bytes && (head.startsWith('\x1a\x45\xdf\xa3') || head.slice(4, 8) === 'ftyp'), d.suggestedFilename());
  if (SHOTS) (await import('node:fs')).writeFileSync(`${SHOTS}/${name}`, file);
  // Once more, into a chat.
  await A.click('button[name=ve-export]'); await A.click('button[name=ve-make]'); await A.waitForSelector('[data-made]', { timeout: 60_000 + long * 4000 });
  await A.click('button[name=ve-send]'); await A.waitForSelector('.pesendto');
  await A.click('.pesendto li[data-chat="Saved Messages"]'); await A.click('button[name=pe-send-go]:not([disabled])');
  check('the video goes to a chat', await A.waitForFunction(() => /Sent to Saved Messages/.test(document.querySelector('[data-venote]')?.textContent ?? ''), null, { timeout: 30_000 }).then(() => true, () => false));
  await A.click(`${win} button[aria-label=Close]`);
  check('after the export, leaving asks nothing', await A.waitForSelector(win, { state: 'detached', timeout: 3000 }).then(() => true, () => false));

  // ---------- a phone ----------
  const P = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await P.goto(`${URL_}/tools/videoedit/#try`); await P.waitForSelector('[data-videoedit=start]');
  await P.click('button[name=ve-example]'); await P.waitForSelector(`${win} canvas[data-painted]`);
  const fits = () => P.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.vewin .pehead > *, .vewin .vebar > *, .vewin .vetabs > *, .vewin .pefit, .veside.open .vepanel > *')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }));
  check('phone: the editor fits the screen', !(await fits()));
  await shot(P, 'phone');
  for (const t of ['media', 'clip', 'trans', 'fx', 'text']) {
    await P.click(`button[name=ve-tab-${t}]`); await P.waitForSelector(`.veside.open .vepanel[data-panel=${t}]`);
    check(`phone: ${t} opens over the timeline and fits`, !(await fits()));
    if (t === 'fx') await shot(P, 'phone-effects');
  }
  await P.click('button[name=ve-tab-text]');
  check('phone: the same tab closes its sheet', !(await P.$('.veside.open')));
  const pic = await box(P, '.pefit');
  check('phone: the picture keeps most of the screen', pic.height > 300, pic.height);
  await P.click('button[name=ve-play]');
  check('phone: the film plays', await until(async () => (await time(P)) > 0.8, 8000));

  check('no errors in the pages', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { console.log('FAILED', e); ok = false; } finally { await b.close(); }
console.log(ok ? 'VIDEOEDIT OK' : 'VIDEOEDIT FAILED');
process.exit(ok ? 0 : 1);
