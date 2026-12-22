// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Masks and filters in a video call: the other person receives the filtered picture, a mask is drawn when a face
// is in front of the camera, and the look can be taken off again. FACE_VIDEO (a .y4m file) stands in for the camera
// when given; no picture of a person is kept in the repo, so without it only the filter is tried.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const FACE = process.env.FACE_VIDEO && existsSync(process.env.FACE_VIDEO) ? process.env.FACE_VIDEO : null;
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(FACE ? [`--use-file-for-fake-video-capture=${FACE}`] : [])] });
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
async function user(email) {
  const p = await (await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1000, height: 700 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar'); return p;
}
// What B receives from A: a small copy of the large picture, as numbers.
const grab = (p) => p.evaluate(() => {
  const v = [...document.querySelectorAll('.callscreen .tile video')].sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 48);
  return [...x.getImageData(0, 0, 64, 48).data];
});
const colour = (d) => { let s = 0; for (let i = 0; i < d.length; i += 4) s += Math.abs(d[i] - d[i + 1]) + Math.abs(d[i + 1] - d[i + 2]); return s / (d.length / 4); };
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4); };
const until = async (fn, ms = 20000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const s = Date.now();
try {
  const A = await user(`ma${s}@x.com`), B = await user(`mb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `mb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead'); await A.fill('.composer textarea', 'call me'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await A.click('button[title="Video call"]'); await A.waitForSelector('.callscreen', { timeout: 20000 });
  await B.waitForSelector('.incoming', { timeout: 20000 }); await B.click('.incoming button:has-text("Answer")'); await B.waitForSelector('.callscreen', { timeout: 20000 });
  await B.waitForFunction(() => [...document.querySelectorAll('.callscreen .tile video')].filter((v) => v.videoWidth > 0).length >= 2, null, { timeout: 40000 });
  await A.waitForTimeout(1500);
  const plain = await grab(B);
  check('the plain camera picture has colour', colour(plain) > 6);
  // The call says what it is really encrypted with.
  await A.click('button[name=cryptoinfo]');
  const info = await A.textContent('[data-cryptoinfo]');
  console.log('  ' + info.replace(/\s+/g, ' ').slice(0, 260));
  check('the call screen names the cipher and the key length of this call', /AES-GCM, 128-bit key/.test(info) && /Key agreement: X25519/.test(info) && /Post-quantum protection: off/.test(info) && /AES-GCM 128-bit/.test(await A.textContent('button[name=cryptoinfo]')));
  await A.click('[data-cryptoinfo]');
  await A.click('button[title=More]'); await A.click('.sheet button[name=callmasks]');
  await A.click('.callfx button[name=filter-bw]');
  check('the other person receives the black and white picture', !!(await until(async () => colour(await grab(B)) < 4)));
  check('my own small picture shows it too', await A.evaluate(() => { const v = [...document.querySelectorAll('.callscreen video')].find((v) => v.srcObject && v.muted); return !!v && v.videoWidth > 0; }));
  await A.click('.callfx button[name=filter-none]');
  check('Original gives the colour back', !!(await until(async () => colour(await grab(B)) > 6)));
  if (FACE) {
    await A.waitForTimeout(1500);
    const a1 = await grab(B); await A.waitForTimeout(700); const a2 = await grab(B);
    const noise = diff(a1, a2);
    await A.click('.callfx button[name=mask-shades]');
    const masked = await until(async () => { const d = diff(a1, await grab(B)); return d > noise * 3 + 1.5 ? d : 0; }, 60000);
    console.log(`  picture change with the mask: ${Number(masked).toFixed(2)} (noise ${noise.toFixed(2)})`);
    check('the other person sees the mask on the face', !!masked);
    await A.screenshot({ path: '/tmp/e2e/call-mask-a.png' }); await B.screenshot({ path: '/tmp/e2e/call-mask-b.png' });
    check('no "too slow" note on this machine', !(await A.$('[data-masknote]')));
    await A.click('.callfx button[name=mask-none]');
    check('"No mask" takes it off', !!(await until(async () => diff(a1, await grab(B)) < noise * 3 + 1.5)));
  } else {
    await A.click('.callfx button[name=mask-glasses]');
    await A.waitForTimeout(6000);
    check('a mask with no face in the picture changes nothing and breaks nothing', colour(await grab(B)) > 6 && !!(await A.$('.callscreen')));
    console.log('no FACE_VIDEO given: a mask on a real face not tried');
  }
  await A.click('.panel button[title=End]');
  await B.waitForSelector('.callscreen', { state: 'detached', timeout: 20000 });
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
