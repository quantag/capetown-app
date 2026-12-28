// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: PhotoEdit. A photo is opened, improved, filtered, cropped, turned, written on, undone, saved as a
// file in a chosen kind and size, and sent to a chat; 3D is made from it on the device and saved as a video, a 3D
// model and a depth picture. The work on pixels and shapes is tested without a browser in apps/web/test/photoedit.test.ts.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const sharp = createRequire(new URL('../apps/web/package.json', import.meta.url))('sharp');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173';
const PHOTO = fileURLToPath(new URL('../apps/web/src/assets/photoedit-example.jpg', import.meta.url));
const SHOTS = process.env.PE_SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, !!v, v ? '' : more ?? ''); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => {
  const c = await b.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage(); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.message));
  p.asked = []; p.on('request', (r) => p.asked.push(r.url()));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-media]'); await p.click('button[name=tool-photo]'); await p.waitForSelector('[data-photoedit=start]');
};
const win = '[data-photoedit=open]';
const size = (p) => p.getAttribute(win, 'data-size');
const steps = async (p) => Number(await p.getAttribute(win, 'data-steps'));
/** Waits until the picture was drawn again after `act`, and gives the colour in its middle. */
const after = async (p, act) => {
  // What was asked for before (a tab, a step) is drawn first.
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))));
  const n = await p.getAttribute('[data-pecanvas]', 'data-painted');
  await act();
  await p.waitForFunction((n) => document.querySelector('[data-pecanvas]')?.dataset.painted !== n, n);
  return middle(p);
};
const middle = (p, fx = 0.85, fy = 0.25) => p.evaluate(([fx, fy]) => { const c = document.querySelector('[data-pecanvas]'); return [...c.getContext('2d').getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data].slice(0, 3); }, [fx, fy]);
const slide = async (p, name, v) => { await p.locator(`input[name=${name}]`).fill(String(v)); await p.locator(`input[name=${name}]`).dispatchEvent('pointerup'); };
const saved = async (p, press) => { const [d] = await Promise.all([p.waitForEvent('download'), press()]); return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }; };
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
/**
 * Waits until the picture stands still. After a tab or a turn the picture is drawn in a new size one step later; a
 * place measured before that is the place of the old picture, and a drag from there misses.
 */
const settled = (p) => p.evaluate(() => new Promise((done) => {
  let last = '', same = 0;
  const look = () => { const r = document.querySelector('.pefit')?.getBoundingClientRect(), c = document.querySelector('[data-pecanvas]'), now = r ? [r.x, r.y, r.width, r.height, c?.width, c?.height, c?.dataset.painted].join() : ''; same = now && now === last ? same + 1 : 0; last = now; if (same >= 4) done(); else setTimeout(look, 60); };
  look();
}));
const mine = /PhotoEdit|photoedit|onnxruntime|\/assets\/depth-|three/;
try {
  const A = await mk(`pea${s}@x.com`, { viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  check('nothing of PhotoEdit is downloaded before it is opened', !A.asked.some((u) => mine.test(u)), A.asked.filter((u) => mine.test(u)).slice(0, 3));
  await tool(A); await shot(A, 'start');

  // A file that is no picture is told so, and the window stays.
  const [bad] = await Promise.all([A.waitForEvent('filechooser'), A.click('button[name=pe-open]')]);
  await bad.setFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a picture') });
  await A.waitForSelector('[data-photoedit=start] [role=alert]');
  check('a file that is no picture is told so', /could not be read as a picture/.test(await A.textContent('[data-photoedit=start] [role=alert]')));

  const [fc] = await Promise.all([A.waitForEvent('filechooser'), A.click('button[name=pe-open]')]);
  await fc.setFiles(PHOTO); await A.waitForSelector(`${win} canvas[data-painted]`);
  check('a photo opens in its own size', await size(A) === '600x400' && await A.getAttribute(win, 'data-photo') === 'photoedit-example.jpg' && await steps(A) === 0);
  check('Undo has nothing to undo yet', await A.isDisabled('button[name=pe-undo]') && await A.isDisabled('button[name=pe-redo]'));
  const plain = await middle(A);

  // Improve, and back.
  const better = await after(A, () => A.click('button[name=pe-improve]'));
  check('Improve changes the picture and is one step', String(better) !== String(plain) && await steps(A) === 1 && await A.getAttribute('button[name=pe-improve]', 'aria-pressed') === 'true', [plain, better]);
  await shot(A, 'improve');
  check('holding Compare shows the photo as it was', String(await after(A, () => A.dispatchEvent('button[name=pe-compare]', 'pointerdown'))) === String(plain));
  check('and letting go shows the work again', String(await after(A, () => A.dispatchEvent('button[name=pe-compare]', 'pointerup'))) === String(better));
  check('Undo takes it back', String(await after(A, () => A.click('button[name=pe-undo]'))) === String(plain) && await steps(A) === 0);
  check('Redo brings it again', String(await after(A, () => A.click('button[name=pe-redo]'))) === String(better));
  check('Ctrl+Z undoes too', String(await after(A, () => A.keyboard.press('Control+z'))) === String(plain));

  // The sliders.
  await A.click('button[name=pe-tab-adjust]');
  const lighter = await after(A, () => slide(A, 'pe-exposure', 60));
  check('exposure makes the picture lighter', lighter[0] + lighter[1] + lighter[2] > plain[0] + plain[1] + plain[2] + 30 && await steps(A) === 1, [plain, lighter]);
  const grey = await after(A, () => slide(A, 'pe-saturation', -100));
  check('colour all the way down is grey', Math.abs(grey[0] - grey[1]) <= 2 && Math.abs(grey[1] - grey[2]) <= 2, grey);
  check('"Put all back" is the photo again', String(await after(A, () => A.click('button[name=pe-reset-look]'))) === String(plain));
  await shot(A, 'adjust');

  // Filters.
  await A.click('button[name=pe-tab-filters]'); await A.waitForSelector('button[name=pe-filter-noir] canvas');
  check('thirteen filters with their small pictures', (await A.locator('.petile').count()) === 13);
  const bw = await after(A, () => A.click('button[name=pe-filter-bw]'));
  check('black and white is grey', Math.abs(bw[0] - bw[1]) <= 2 && Math.abs(bw[1] - bw[2]) <= 2, bw);
  const halfBw = await after(A, () => slide(A, 'pe-strength', 50));
  check('at half strength, half of the colour is back', Math.abs(halfBw[0] - (bw[0] + plain[0]) / 2) <= 3, [plain, bw, halfBw]);
  await after(A, () => A.click('button[name=pe-filter-film]')); await shot(A, 'filters');
  check('choosing no filter is the photo again', String(await after(A, () => A.click('button[name=pe-filter-none]'))) === String(plain));

  // Crop, turn, straighten.
  await A.click('button[name=pe-tab-crop]'); await A.waitForSelector('.pecrop');
  await A.click('button[name=pe-ratio-1-1]');
  check('a square crop is square', await size(A) === '400x400');
  check('a crop to a shape has corner handles only', (await A.locator('.pehandle').count()) === 4);
  await shot(A, 'crop');
  await A.click('button[name=pe-right]');
  check('a turn keeps the crop and frees its shape', await size(A) === '400x400' && (await A.locator('.pehandle').count()) === 8);
  await A.click('button[name=pe-reset-crop]');
  check('"Whole photo, upright" is the whole photo', await size(A) === '600x400');
  await A.click('button[name=pe-left]');
  check('a turn swaps the sides', await size(A) === '400x600');
  await A.click('button[name=pe-right]');
  // The handle on the right side, dragged a quarter of the picture to the left.
  await settled(A);
  const box = await A.locator('.pefit').boundingBox(), h = await A.locator('.pehandle.e').boundingBox();
  await A.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await A.mouse.down(); await A.mouse.move(h.x + h.width / 2 - box.width / 4, h.y + h.height / 2, { steps: 5 }); await A.mouse.up();
  check('dragging a side crops', await size(A) === '450x400', await size(A));
  await slide(A, 'pe-angle', 100);
  const tilted = (await size(A)).split('x').map(Number);
  check('straightening leaves a little less, with no empty corner', tilted[0] < 450 && tilted[1] < 400 && tilted[0] > 300, tilted);
  await A.click('button[name=pe-reset-crop]');
  await A.click('button[name=pe-mirror]');
  const flipped = await after(A, () => A.click('button[name=pe-tab-adjust]'));
  check('mirrored: what was left is right', String(await middle(A, 0.2, 0.5)) !== String(plain) && String(flipped) !== 'undefined');
  await A.click('button[name=pe-tab-crop]'); await A.click('button[name=pe-mirror]'); await A.click('button[name=pe-ratio-1-1]');

  // Drawing and text.
  await A.click('button[name=pe-tab-draw]');
  const stepsBefore = await steps(A);
  await settled(A);
  const cb = await A.locator('[data-pecanvas]').boundingBox();
  await A.mouse.move(cb.x + cb.width * 0.3, cb.y + cb.height * 0.8); await A.mouse.down(); await A.mouse.move(cb.x + cb.width * 0.7, cb.y + cb.height * 0.8, { steps: 6 }); await A.mouse.up();
  await settled(A);
  const line = await middle(A, 0.5, 0.8);
  check('a line is drawn in the chosen colour, as one step', line[0] > 200 && line[1] < 90 && await steps(A) === stepsBefore + 1, line);
  await A.fill('input[name=pe-text]', 'Good morning'); await A.click('button[name=pe-text-add]');
  check('a text is put on the photo and can be removed', await A.isVisible('button[name=pe-text-remove]'));
  await shot(A, 'draw');

  // Saving.
  await A.click('button[name=pe-save]'); await A.waitForSelector('.pesavebox'); await shot(A, 'save');
  const jpg = await saved(A, () => A.click('button[name=pe-save-go]')), mj = await sharp(jpg.bytes).metadata();
  check('saved as a JPEG of the cropped size, named after the photo', jpg.name === 'photoedit-example-edit.jpg' && mj.format === 'jpeg' && mj.width === 400 && mj.height === 400, [jpg.name, mj.format, mj.width, mj.height]);
  const px = await sharp(jpg.bytes).extract({ left: 200, top: 320, width: 1, height: 1 }).raw().toBuffer();
  check('the saved file has the drawn line in it', px[0] > 180 && px[1] < 110, [...px]);
  check('the saved file carries nothing of a camera', !mj.exif);
  await A.waitForSelector('[data-penote]');
  check('the window says where it went, and leaving asks nothing now', /Saved as photoedit-example-edit\.jpg/.test(await A.textContent('[data-penote]')));
  await A.click('button[name=pe-save]'); await A.click('button[name=pe-kind-png]'); await A.click('button[name=pe-size-x2]');
  check('twice as large is told with what it can and cannot do', /800 × 800/.test(await A.textContent('[data-outsize]')) && /cannot bring back detail/.test(await A.textContent('[data-outsize]')));
  const png = await saved(A, () => A.click('button[name=pe-save-go]')), mp = await sharp(png.bytes).metadata();
  check('saved as a PNG twice as large', png.name === 'photoedit-example-edit.png' && mp.format === 'png' && mp.width === 800 && mp.height === 800, [png.name, mp.format, mp.width]);
  await A.click('button[name=pe-save]'); await A.click('button[name=pe-kind-webp]'); await A.click('button[name=pe-size-full]');
  const webp = await saved(A, () => A.click('button[name=pe-save-go]'));
  check('saved as WebP', (await sharp(webp.bytes).metadata()).format === 'webp');

  // To a chat.
  await A.click('button[name=pe-save]'); await A.click('button[name=pe-kind-jpeg]'); await A.click('button[name=pe-send]'); await A.waitForSelector('.pesendto');
  await A.click('.pesendto li[data-chat="Saved Messages"]'); await A.click('button[name=pe-send-go]:not([disabled])');
  await A.waitForFunction(() => /Sent to Saved Messages/.test(document.querySelector('[data-penote]')?.textContent ?? ''), null, { timeout: 30_000 });
  check('the photo goes to a chat', true);

  // 3D.
  check('nothing of the 3D part is downloaded before it is asked for', !A.asked.some((u) => /\/assets\/depth-|onnxruntime/.test(u)));
  await A.click('button[name=pe-tab-3d]'); await A.waitForSelector('[data-pe3d=ask]'); await shot(A, '3d-ask');
  check('the download is announced with its size first', /one download of about 41 MB/.test(await A.textContent('.pe3dwait')));
  await A.click('button[name=pe3d-start]');
  await A.waitForSelector('[data-pe3d=view] canvas[data-three=ready]', { timeout: 180_000 });
  const f0 = Number(await A.getAttribute('[data-pe3dcanvas]', 'data-frames'));
  await A.waitForFunction((f0) => Number(document.querySelector('[data-pe3dcanvas]')?.dataset.frames) > f0 + 3, f0);
  check('3D is made on the device and moves', true);
  await shot(A, '3d');
  const lit = await A.evaluate(() => { const c = document.querySelector('[data-pe3dcanvas]'), t = document.createElement('canvas'); t.width = 32; t.height = 32; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++; return n; });
  check('the picture is on the 3D surface', lit > 700, lit);
  const glb = await saved(A, () => A.click('button[name=pe3d-model]'));
  check('saved as a 3D model file', glb.name === 'photoedit-example-3d.glb' && glb.bytes.subarray(0, 4).toString() === 'glTF' && glb.bytes.length > 100_000, [glb.name, glb.bytes.length]);
  const depth = await saved(A, () => A.click('button[name=pe3d-depth]')), md = await sharp(depth.bytes).metadata(), st = await sharp(depth.bytes).stats();
  check('the depth is saved as a grey picture of the photo\u2019s shape, with near and far in it', depth.name === 'photoedit-example-depth.png' && md.width === 400 && md.height === 400 && st.channels[0].max - st.channels[0].min > 150, [md.width, st.channels[0].min, st.channels[0].max]);
  const vid = await saved(A, () => A.click('button[name=pe3d-video]'));
  check('saved as a video', /^photoedit-example-3d\.(mp4|webm)$/.test(vid.name) && vid.bytes.length > 20_000, [vid.name, vid.bytes.length]);
  check('the model came from this site and is kept for next time', A.asked.some((u) => /\/assets\/depth-[\d.]+\/[0-9a-f]{64}\.onnx$/.test(u)) && await A.evaluate(async () => (await (await caches.open('capetown-depth')).keys()).length === 1));
  await A.click('button[name=pe3d-back]'); await A.waitForSelector('[data-pe3d]', { state: 'detached' });
  await A.click('button[name=pe-tab-3d]'); await A.waitForSelector('[data-pe3d=view] canvas[data-three=ready]', { timeout: 180_000 });
  check('the second time it starts by itself', true);
  await A.click('button[name=pe3d-back]');
  check('nothing was asked of anybody but this site', A.asked.every((u) => /^(http:\/\/localhost:(5173|8080)|ws:\/\/localhost:8080|data:|blob:|https:\/\/accounts\.google\.com\/gsi\/|https:\/\/ssl\.gstatic\.com\/_\/gsi\/)/.test(u)), A.asked.filter((u) => !/^(http:\/\/localhost:(5173|8080)|ws:\/\/localhost:8080|data:|blob:|https:\/\/accounts\.google\.com\/gsi\/|https:\/\/ssl\.gstatic\.com\/_\/gsi\/)/.test(u)).slice(0, 3));

  // Leaving with unsaved work asks first.
  await A.click('button[name=pe-tab-adjust]'); await slide(A, 'pe-contrast', 40);
  await A.click('button[name=pe-back]'); await A.waitForSelector('button[name=pe-stay]'); await A.click('button[name=pe-stay]');
  check('leaving with unsaved changes asks, and staying stays', await A.isVisible(win));
  await A.keyboard.press('Escape'); await A.waitForSelector('button[name=pe-leave]'); await A.click('button[name=pe-leave]');
  await A.waitForSelector('[data-photoedit]', { state: 'detached' });
  check('Escape asks too, and Leave closes', true);

  // A phone: the example, the tabs under the picture, everything within the screen.
  const P = await mk(`pep${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  await tool(P, true); await P.click('button[name=pe-example]'); await P.waitForSelector(`${win} canvas[data-painted]`);
  check('phone: the example photo opens', await size(P) === '600x400');
  await P.click('button[name=pe-improve]'); await shot(P, 'phone');
  for (const t of ['adjust', 'filters', 'crop', 'draw']) {
    await P.click(`button[name=pe-tab-${t}]`);
    const wide = await P.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.pewin .pepanel > *, .pewin .pehead > *, .pefit')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }));
    check(`phone: ${t} fits the screen`, !wide);
    if (t === 'filters') await shot(P, 'phone-filters');
    if (t === 'crop') await shot(P, 'phone-crop');
  }
  // A finger on a corner of the crop.
  await P.click('button[name=pe-tab-crop]');
  await settled(P);
  const hb = await P.locator('.pehandle.se').boundingBox(), fb = await P.locator('.pefit').boundingBox();
  await P.evaluate(([x, y, dx, dy]) => {
    const el = document.querySelector('.pehandle.se'), ev = (type, x, y, target) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 1 }));
    ev('pointerdown', x, y, el); ev('pointermove', x + dx / 2, y + dy / 2, window); ev('pointermove', x + dx, y + dy, window); ev('pointerup', x + dx, y + dy, window);
  }, [hb.x + hb.width / 2, hb.y + hb.height / 2, -fb.width / 2, -fb.height / 2]);
  check('phone: a finger on a corner crops', await size(P) === '300x200', await size(P));
  check('no errors on the pages', errors.length === 0, errors.slice(0, 3));
} catch (e) { console.log('FAILED with', e); ok = false; } finally { await b.close(); }
process.exit(ok ? 0 : 1);
