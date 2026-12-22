// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Drawing, text and emoji on a photo before sending, and on a photo for a Story: a line appears where the mouse
// went, Undo takes it away, text and emoji can be added, moved, resized and removed, and the sent photo carries them.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const p = await (await b.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
p.on('pageerror', (e) => errors.push(e.message));
const sum = () => p.evaluate(() => { const c = document.querySelector('.fxstage canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s = (s * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0; return s; });
// How red the picture is in a band (fractions of its size).
const red = (sel, y0, y1) => p.evaluate(async ({ sel, y0, y1 }) => { const e = document.querySelector(sel); let c = e; if (e.tagName === 'IMG') { await e.decode(); c = document.createElement('canvas'); c.width = e.naturalWidth; c.height = e.naturalHeight; c.getContext('2d').drawImage(e, 0, 0); } const x = c.getContext('2d'); const d = x.getImageData(0, Math.floor(c.height * y0), c.width, Math.max(1, Math.floor(c.height * (y1 - y0)))).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] < 110 && d[i + 2] < 110) n++; return n / (d.length / 4); }, { sel, y0, y1 });
const box = async () => p.locator('.fxstage canvas').boundingBox();
const ready = () => p.waitForFunction(() => document.querySelector('.fxstage canvas')?.dataset.ready === '1');
try {
  await p.goto(URL); await p.fill('input[type=email]', `pd${Date.now()}@x.com`); await p.click('text=Sign in');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.click('.convlist li.savedrow'); await p.waitForSelector('.composer textarea');
  // A plain grey picture made here, so the colours of the drawing can be told apart from the photo.
  const grey = { name: 'grey.png', mimeType: 'image/png', buffer: Buffer.from((await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#888'; x.fillRect(0, 0, 400, 300); return c.toDataURL('image/png'); })).split(',')[1], 'base64') };
  await p.setInputFiles('input.mediainput', grey);
  await p.waitForSelector('.sendfiles'); await p.click('.sendfiles button[name=photofx]'); await ready();
  const plain = await sum();
  // Draw a red line across the upper part.
  await p.click('.photofx button[name=fxtab-draw]'); await p.click('.photofx button[name=colour-e5333a]'); await p.click('.photofx button[name=pen-2]');
  let r = await box();
  await p.mouse.move(r.x + r.width * 0.15, r.y + r.height * 0.2); await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(r.x + r.width * (0.15 + 0.09 * i), r.y + r.height * 0.2);
  await p.mouse.up();
  check('a line appears where the mouse went', (await red('.fxstage canvas', 0.15, 0.25)) > 0.08 && (await red('.fxstage canvas', 0.6, 0.9)) < 0.01);
  await p.click('.photofx button[name=fxundo]');
  check('Undo takes the line away', (await sum()) === plain);
  await p.mouse.move(r.x + r.width * 0.15, r.y + r.height * 0.2); await p.mouse.down(); await p.mouse.move(r.x + r.width * 0.85, r.y + r.height * 0.2, { steps: 6 }); await p.mouse.up();
  const lined = await sum();
  // Text: add, it is picked; move it down, make it larger, then remove another one.
  await p.click('.photofx button[name=fxtab-text]'); await p.fill('.photofx input[name=fxtext]', 'Hi'); await p.click('.photofx button[name=fxaddtext]');
  await p.waitForSelector('.photofx .fxsel');
  const texted = await sum();
  check('text is written on the photo', texted !== lined);
  r = await box();
  await p.mouse.move(r.x + r.width * 0.5, r.y + r.height * 0.35); await p.mouse.down(); await p.mouse.move(r.x + r.width * 0.5, r.y + r.height * 0.8, { steps: 5 }); await p.mouse.up();
  check('the text can be dragged', (await sum()) !== texted);
  const moved = await sum();
  await p.fill('.photofx input[name=fxsize]', '0.2');
  check('and resized', (await sum()) !== moved);
  await p.click('.photofx button[name=fxtab-emoji]'); await p.click('.photofx .fxemoji button >> nth=0');
  const withEmoji = await sum();
  check('an emoji is put on the photo', withEmoji !== moved);
  await p.screenshot({ path: '/tmp/e2e/photo-draw-editor.png' });
  await p.click('.photofx button[name=fxremove]');
  check('Remove takes the picked one off', (await sum()) !== withEmoji);
  await p.click('.photofx button[name=fxdone]'); await p.waitForSelector('.photofx', { state: 'detached' });
  await p.click('.sendfiles button:has-text("Send")'); await p.waitForSelector('.sendfiles', { state: 'detached', timeout: 20000 });
  await p.waitForSelector('.msg img', { timeout: 20000 });
  check('the sent photo carries the drawing, without the selection frame', (await red('.msg img', 0.12, 0.28)) > 0.05);
  // The same editor for a Story photo.
  await p.setInputFiles('.storybar input[type=file]', grey);
  await p.waitForSelector('.storyview .story-media img');
  const before = await p.getAttribute('.storyview .story-media img', 'src');
  await p.click('.storyview button[name=photofx]'); await ready();
  await p.click('.photofx button[name=fxtab-draw]');
  r = await box();
  await p.mouse.move(r.x + r.width * 0.2, r.y + r.height * 0.5); await p.mouse.down(); await p.mouse.move(r.x + r.width * 0.8, r.y + r.height * 0.5, { steps: 5 }); await p.mouse.up();
  await p.click('.photofx button[name=fxdone]'); await p.waitForSelector('.photofx', { state: 'detached' });
  await p.waitForFunction((b0) => document.querySelector('.storyview .story-media img')?.getAttribute('src') !== b0, before);
  check('a Story photo can be drawn on before sharing', (await red('.storyview .story-media img', 0.42, 0.58)) > 0.05);
  await p.screenshot({ path: '/tmp/e2e/photo-draw.png' });
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); await p.screenshot({ path: '/tmp/e2e/photo-draw-fail.png' }).catch(() => {}); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
