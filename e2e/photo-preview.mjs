// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A photo carries a small preview inside the encrypted message. A photo over 10 MB used to show as a plain file
// row; now it shows the preview and loads in full on request. One sent without a preview (older app) gets a row
// to press. A view-once photo never carries a preview.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
const page = async () => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); return p; };
const first = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
// Pastes a picture made in the page: a small PNG, or an uncompressed BMP of the wanted size in megabytes.
const paste = (p, name, mb) => p.evaluate(async ([name, mb]) => {
  let file;
  if (!mb) {
    const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#2a7'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#fc3'; g.fillRect(100, 80, 200, 140);
    file = new File([await new Promise((r) => c.toBlob(r, 'image/png'))], name, { type: 'image/png' });
  } else {
    const w = 2000, h = Math.ceil((mb * 1024 * 1024) / (w * 3)), size = 54 + w * h * 3, buf = new Uint8Array(size), v = new DataView(buf.buffer);
    buf[0] = 0x42; buf[1] = 0x4d; v.setUint32(2, size, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, w * h * 3, true);
    for (let i = 54; i < size; i += 3) { buf[i] = 200; buf[i + 1] = (i >> 9) & 255; buf[i + 2] = 60; }
    file = new File([buf], name, { type: 'image/bmp' });
  }
  const dt = new DataTransfer(); dt.items.add(file);
  document.querySelector('.composer textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, [name, mb]);
const send = async (p) => { await p.click('.sendfiles button:has-text("Send")'); await p.waitForSelector('.sendfiles', { state: 'detached', timeout: 60000 }); };
const fileOf = (p, name) => p.evaluate(async (name) => { const e = window.capetown; for (const c of e.conversations.values()) for (const m of await e.messages(c.id)) if (m.file?.name === name || (m.once && name === 'once')) return { thumb: m.file?.thumb ?? null, size: m.file?.size, once: !!m.once }; return null; }, name);
try {
  const A = await page(), B = await page();
  await first(A, `ppa${s}@x.com`); await first(B, `ppb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ppb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `ppb${s}`);
  await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter'); await A.waitForSelector('.bubble:has-text("hello")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // 1. An ordinary photo: the preview travels in the message, the full picture replaces it.
  await paste(A, 'small.png'); await send(A);
  await B.waitForSelector('.bubble img.photo:not(.preview)', { timeout: 30000 });
  const small = await fileOf(B, 'small.png');
  check('ordinary photo: preview inside the message', !!small?.thumb && small.thumb.startsWith('data:image/jpeg;base64,') && small.thumb.length < 48000);
  console.log('  preview size', small?.thumb?.length);

  // A press opens the photo full screen in the app; it used to be saved as a file, which an iPhone shows as a bare file icon.
  let saved = 0; B.on('download', () => saved++);
  const open = async () => { await B.click('.bubble img.photo:not(.preview)'); await B.waitForSelector('.photoview img', { timeout: 5000 }); };
  const gone = () => B.waitForSelector('.photoview', { state: 'detached', timeout: 5000 }).then(() => true, () => false);
  const scale = () => B.evaluate(() => { const i = document.querySelector('.photoview img'); return i.getBoundingClientRect().width / i.offsetWidth; });
  await open();
  await B.waitForTimeout(400);
  check('press on a photo: full screen, nothing saved', saved === 0 && await B.evaluate(() => { const v = document.querySelector('.photoview').getBoundingClientRect(); return v.width === innerWidth && v.height === innerHeight && document.querySelector('.photoview img').naturalWidth === 400; }));
  if (process.env.SHOTS) await B.screenshot({ path: `${process.env.SHOTS}/photo-open.png` });
  await B.dblclick('.photoview img');
  check('double press zooms in', Math.abs(await scale() - 2.5) < 0.01);
  await B.dblclick('.photoview img');
  check('and out again', Math.abs(await scale() - 1) < 0.01);
  await B.mouse.wheel(0, -400);
  check('the wheel zooms', await scale() > 1.5);
  const [file] = await Promise.all([B.waitForEvent('download'), B.click('button[name=savephoto]')]);
  check('the button saves it under its name', file.suggestedFilename() === 'small.png');
  await B.keyboard.press('Escape'); check('Escape closes it', await gone());
  await open(); await B.click('button[name=closephoto]'); check('the cross closes it', await gone());
  await open(); await B.mouse.click(20, 700); check('a press beside it closes it', await gone());
  // Fingers: two to zoom, one pulling down to close, and a long hold must not open the message menu underneath.
  const cdp = await B.context().newCDPSession(B);
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await open();
  await touch('touchStart', [450, 380], [550, 380]);
  for (let d = 10; d <= 100; d += 10) await touch('touchMove', [450 - d, 380], [550 + d, 380]);
  await touch('touchEnd');
  check('two fingers zoom', await scale() > 2.5 && !!(await B.$('.photoview')));
  await B.dblclick('.photoview img');
  await touch('touchStart', [500, 380]); await B.waitForTimeout(700); await touch('touchEnd');
  check('a held finger does not open the menu', !(await B.$('.menu-backdrop')) && !!(await B.$('.photoview')));
  await touch('touchStart', [500, 300]);
  for (let y = 320; y <= 460; y += 20) await touch('touchMove', [500, y]);
  await touch('touchEnd');
  check('pulling it down closes it', await gone());
  // An iPhone: saving goes through the share sheet.
  const P = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await P.addInitScript(() => { Object.defineProperty(navigator, 'platform', { get: () => 'iPhone' }); navigator.canShare = () => true; navigator.share = async (d) => { window.shared = d.files[0].name; }; });
  P.on('pageerror', (e) => errors.push(e.message)); let pSaved = 0; P.on('download', () => pSaved++);
  await P.goto(URL); await first(P, `ppc${s}@x.com`);
  await P.click('button[title="New chat"]'); await P.fill('.modal input[name=who]', `ppa${s}@x.com`); await P.click('.modal button:has-text("Start")'); await P.waitForSelector('.composer textarea');
  await paste(P, 'phone.png'); await send(P);
  await P.tap('.bubble img.photo:not(.preview)'); await P.waitForSelector('.photoview img');
  if (process.env.SHOTS) await P.screenshot({ path: `${process.env.SHOTS}/photo-open-phone.png` });
  await P.tap('button[name=savephoto]'); await P.waitForFunction(() => window.shared === 'phone.png', null, { timeout: 5000 });
  check('iPhone: opens in the app and saves through the share sheet', pSaved === 0);
  await P.context().close();

  // 2. A photo over 10 MB: preview with a label, the full picture only on request.
  let blobs = 0; B.on('request', (r) => { if (/\/attachments\/[^/]+\/blob/.test(r.url()) && r.method() === 'GET') blobs++; });
  await paste(A, 'large.bmp', 10.5); await send(A);
  await B.waitForSelector('.bubble .photowrap.waiting img.preview', { timeout: 60000 });
  const label = await B.textContent('.bubble .photowrap.waiting .photoload');
  await B.waitForTimeout(1500);
  check('large photo: shows its preview, not a file row', /MB · tap to load/.test(label) && !(await B.$('.bubble .file')));
  check('large photo: not downloaded before it is asked for', blobs === 0);
  check('large photo: preview on the sender side too', !!(await A.$('.bubble .photowrap img.preview, .bubble img.photo')));
  await B.screenshot({ path: '/tmp/e2e/photo-preview.png' });
  await B.click('.bubble .photowrap.waiting');
  await B.waitForFunction(() => [...document.querySelectorAll('.bubble img.photo:not(.preview)')].some((i) => i.naturalWidth === 2000), null, { timeout: 60000 });
  check('large photo: full picture after a press', blobs > 0);

  // 3. A large photo that came without a preview (older app): a row to press, then the picture.
  await A.evaluate(() => { window.createImageBitmap = () => Promise.reject(new Error('off')); });
  await paste(A, 'old.bmp', 10.5); await send(A);
  await B.waitForSelector('.bubble .file:has-text("old.bmp")', { timeout: 60000 });
  check('large photo without a preview: row says how to show it', /tap to show the picture/.test(await B.textContent('.bubble .file:has-text("old.bmp")')) && (await fileOf(B, 'old.bmp'))?.thumb === null);
  await B.click('.bubble .file:has-text("old.bmp")');
  await B.waitForFunction(() => [...document.querySelectorAll('.bubble img.photo:not(.preview)')].filter((i) => i.naturalWidth === 2000).length === 2, null, { timeout: 60000 });
  check('large photo without a preview: shown after a press', true);

  // 4. View once: no preview in the message, on either side.
  await A.reload(); await A.waitForSelector('.sidebar'); await A.click(`.convlist li.swiperow:has-text("ppb${s}")`); await A.waitForSelector('.composer textarea');
  await paste(A, 'secret.png'); await A.check('.sendfiles .oncetoggle input'); await send(A);
  await B.waitForFunction(async () => { const e = window.capetown; for (const c of e.conversations.values()) for (const m of await e.messages(c.id)) if (m.once) return true; return false; }, null, { timeout: 30000 });
  const onceB = await B.evaluate(async () => { const e = window.capetown; for (const c of e.conversations.values()) for (const m of await e.messages(c.id)) if (m.once) return JSON.stringify(m); });
  check('view once: no preview travels', !/thumb|data:image/.test(onceB) && !(await B.$('.bubble .photowrap')));
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
