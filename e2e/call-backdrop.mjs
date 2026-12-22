// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Virtual background in a video call: the other person receives the chosen background instead of the room, the
// person in front of the camera stays (when FACE_VIDEO, a .y4m file, stands in for the camera), "No background"
// gives the room back, and the choice is still there in the next call without opening the menu.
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
// Mean colour of a part of what B receives from A (fractions of the picture).
const area = (p, x0, y0, x1, y1) => p.evaluate(({ x0, y0, x1, y1 }) => {
  const v = [...document.querySelectorAll('.callscreen .tile video')].sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 48);
  const d = x.getImageData(Math.round(x0 * 64), Math.round(y0 * 48), Math.max(1, Math.round((x1 - x0) * 64)), Math.max(1, Math.round((y1 - y0) * 48))).data;
  const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } return s.map((n) => Math.round(n / (d.length / 4)));
}, { x0, y0, x1, y1 });
// The "Plain" scene is a dark blue-grey from #3b4656 (top) to #232b36 (bottom).
const isPlain = ([r, g, b]) => r > 20 && r < 85 && g > 28 && g < 95 && b > 38 && b < 110 && b >= r;
const until = async (fn, ms = 30000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const corners = async (p) => (await Promise.all([area(p, 0, 0, 0.12, 0.15), area(p, 0.88, 0, 1, 0.15)])).every(isPlain);
const call = async (A, B) => {
  await A.click('button[title="Video call"]'); await A.waitForSelector('.callscreen', { timeout: 20000 });
  await B.waitForSelector('.incoming', { timeout: 20000 }); await B.click('.incoming button:has-text("Answer")'); await B.waitForSelector('.callscreen', { timeout: 20000 });
  await B.waitForFunction(() => [...document.querySelectorAll('.callscreen .tile video')].filter((v) => v.videoWidth > 0).length >= 2, null, { timeout: 40000 });
};
const s = Date.now();
try {
  const A = await user(`bga${s}@x.com`), B = await user(`bgb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `bgb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead'); await A.fill('.composer textarea', 'call me'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await call(A, B);
  await A.waitForTimeout(1500);
  check('before: the room is what B sees', !(await corners(B)));
  await A.click('button[title=More]'); await A.click('.sheet button[name=callmasks]');
  await A.click('.callfx button[name=bg-plain]');
  check('B receives the chosen background instead of the room', !!(await until(() => corners(B))));
  if (FACE) {
    const face = await area(B, 0.42, 0.25, 0.58, 0.5);
    console.log('  middle of the picture:', JSON.stringify(face));
    check('the person in front of the camera is still there', !isPlain(face) && face[0] > 90);
    await A.screenshot({ path: '/tmp/e2e/call-backdrop-a.png' }); await B.screenshot({ path: '/tmp/e2e/call-backdrop-b.png' });
    await A.click('.callfx button[name=bg-blur]');
    check('Blur: the room is there but soft, the person stays', !!(await until(async () => !(await corners(B)))) && (await area(B, 0.42, 0.25, 0.58, 0.5))[0] > 90);
    await A.click('.callfx button[name=bg-plain]'); await until(() => corners(B));
  } else console.log('no FACE_VIDEO given: the person in front of the background not tried');
  await A.click('.callfx button[name=bg-none]');
  check('"No background" gives the room back', !!(await until(async () => !(await corners(B)))));
  await A.click('.callfx button[name=bg-plain]'); await until(() => corners(B));
  await A.click('.panel button[title=End]'); await B.waitForSelector('.callscreen', { state: 'detached', timeout: 20000 });
  // The next call: the background is there from the start, without opening the menu.
  await A.waitForTimeout(1500);
  await call(A, B);
  check('the background is kept for the next call', !!(await until(() => corners(B), 15000)));
  await A.click('.panel button[title=End]'); await B.waitForSelector('.callscreen', { state: 'detached', timeout: 20000 });
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
