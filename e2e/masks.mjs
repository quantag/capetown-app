// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Masks and filters on a photo before sending: a filter changes the picture, a mask is drawn when a face is found,
// a photo without a face says so, nothing is fetched from another site, and the changed photo is what gets sent.
// A portrait to try the masks on is taken from FACE_PHOTO when given (no photo of a person is kept in the repo).
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const FACE = process.env.FACE_PHOTO && existsSync(process.env.FACE_PHOTO) ? process.env.FACE_PHOTO : null;
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const p = await (await b.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
p.on('pageerror', (e) => errors.push(e.message));
const outside = [];
p.on('request', (r) => { const u = new globalThis.URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && !['data:', 'blob:'].includes(u.protocol)) outside.push(r.url()); });
const sum = () => p.evaluate(() => { const c = document.querySelector('.fxstage canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 16) s = (s * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0; return s; });
try {
  await p.goto(URL); await p.fill('input[type=email]', `mk${Date.now()}@x.com`); await p.click('text=Sign in');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.click('.convlist li.savedrow'); await p.waitForSelector('.composer textarea');
  const before = outside.length;
  // A drawn picture: no face in it.
  await p.setInputFiles('input.mediainput', '/tmp/e2e/story.jpg');
  await p.waitForSelector('.sendfiles'); await p.click('.sendfiles button[name=photofx]');
  await p.waitForSelector('.photofx .fxstage canvas'); await p.waitForFunction(() => document.querySelector('.fxstage canvas').dataset.ready === '1');
  const plain = await sum();
  await p.click('.photofx button[name=filter-bw]');
  await p.waitForTimeout(200);
  const grey = await p.evaluate(() => { const c = document.querySelector('.fxstage canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 400) if (Math.abs(d[i] - d[i + 1]) > 2 || Math.abs(d[i + 1] - d[i + 2]) > 2) return false; return true; });
  check('black and white filter changes the picture', grey && (await sum()) !== plain);
  check('six masks, our own drawings', (await p.$$('.photofx .fxtile')).length === 7);
  await p.click('.photofx button[name=mask-glasses]');
  await p.waitForSelector('.photofx .fxnote:has-text("No face found")', { timeout: 60000 });
  check('a photo without a face says so', true);
  await p.click('.photofx button[name=fxdone]');
  await p.waitForSelector('.photofx', { state: 'detached' });
  const name = await p.getAttribute('.sendfiles .sfstage img', 'alt');
  check('the changed photo takes the place of the picked one', /\.jpg$/.test(name));
  await p.click('.sendfiles button:has-text("Send")');
  await p.waitForSelector('.sendfiles', { state: 'detached', timeout: 20000 });
  await p.waitForSelector('.msg img', { timeout: 20000 });
  const sentGrey = await p.evaluate(async () => { const im = document.querySelector('.msg img'); await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 400) if (Math.abs(d[i] - d[i + 1]) > 12 || Math.abs(d[i + 1] - d[i + 2]) > 12) return false; return true; });
  check('the sent photo is the filtered one', sentGrey);
  if (FACE) {
    await p.setInputFiles('input.mediainput', FACE);
    await p.waitForSelector('.sendfiles'); await p.click('.sendfiles button[name=photofx]');
    await p.waitForSelector('.photofx .fxstage canvas'); await p.waitForFunction(() => document.querySelector('.fxstage canvas').dataset.ready === '1');
    const a = await sum();
    for (const m of ['glasses', 'shades', 'cat', 'crown', 'moustache', 'clown']) {
      await p.click(`.photofx button[name=mask-${m}]`);
      await p.waitForFunction((a0) => { const c = document.querySelector('.fxstage canvas'); return !document.querySelector('.photofx .fxnote') && c.dataset.ready === '1'; }, a, { timeout: 60000 }).catch(() => {});
      await p.waitForTimeout(300);
      check(`mask ${m} is drawn on the face`, (await sum()) !== a && !(await p.$('.photofx .fxnote')));
      await p.screenshot({ path: `/tmp/e2e/mask-${m}.png` });
    }
    await p.click('.photofx button[name=mask-none]'); await p.waitForTimeout(200);
    check('"No mask" gives the photo back', (await sum()) === a);
    await p.click('.photofx button:has-text("Cancel")');
  } else console.log('no FACE_PHOTO given: masks on a real face not tried');
  check('nothing fetched from another site', outside.length === before);
  if (outside.length !== before) console.log(outside.slice(before));
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); await p.screenshot({ path: '/tmp/e2e/masks-fail.png' }).catch(() => {}); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
