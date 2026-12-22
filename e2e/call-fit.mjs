// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A voice call in a low window and on a small phone, with a long name: End and the other buttons stay on screen
// also with More open (the More sheet used to push them out of the window), the name is cut instead of running
// over the header, the incoming call banner keeps its buttons inside, and Escape closes More.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now();
const user = async (email, name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 700 }, permissions: ['camera', 'microphone'] })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); await fetch(`${API}/auth/dev`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, name }) }); await p.reload(); await p.waitForSelector('.sidebar'); return p; };
const allInside = (p, sel) => p.evaluate((sel) => { const l = [...document.querySelectorAll(sel)].filter((x) => x.getBoundingClientRect().width > 0); return l.length > 0 && l.every((x) => { const r = x.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }); }, sel);
try {
  const A = await user(`cfa${s}@x.com`, 'Bartholomew Christopherson-Featherstonehaugh the Second'), B = await user(`cfb${s}@x.com`, 'Wolfeschlegelsteinhausenbergerdorffvoralternwarengewissenhaft');
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `cfb${s}@x.com`); await A.click('.modal button:has-text("Start")'); await A.waitForSelector('.composer textarea');
  await A.fill('.composer textarea', 'hi'); await A.waitForTimeout(100); await A.keyboard.press('Enter'); await A.waitForSelector('.bubble:has-text("hi")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await A.click('button[title="Voice call"]');
  await B.waitForSelector('.incoming', { timeout: 15000 });
  for (const size of [{ width: 390, height: 700 }, { width: 320, height: 568 }]) { await B.setViewportSize(size); await B.waitForTimeout(200); check(`incoming call banner at ${size.width} wide keeps Decline and Answer inside`, await allInside(B, '.incoming, .incoming button')); }
  await B.setViewportSize({ width: 1000, height: 700 });
  await B.click('.incoming button:has-text("Answer")');
  await A.waitForSelector('.callscreen .panel button[title="End"]', { timeout: 20000 }); await A.waitForTimeout(2000);
  for (const [label, size] of [['phone held sideways', { width: 700, height: 360 }], ['small phone', { width: 320, height: 568 }], ['low window', { width: 1100, height: 520 }]]) {
    await A.setViewportSize(size); await A.waitForTimeout(300);
    check(`${label}: all call buttons on screen`, await allInside(A, '.callscreen .panel button'));
    check(`${label}: the long name stays inside the header`, await A.evaluate(() => { const t = document.querySelector('.callscreen .title b').getBoundingClientRect(), h = document.querySelector('.callscreen header').getBoundingClientRect(); const btns = [...document.querySelectorAll('.callscreen header > button, .callscreen header > .headright button')].map((x) => x.getBoundingClientRect()); return t.left >= h.left - 1 && t.right <= h.right + 1 && btns.every((r) => t.right <= r.left + 1 || t.left >= r.right - 1); }));
    await A.click('.callscreen button[title="More"]'); await A.waitForSelector('.callscreen .sheet');
    check(`${label}: with More open, End is still on screen`, await allInside(A, '.callscreen .panel button'));
    await A.screenshot({ path: `/tmp/e2e/call-fit-${size.width}.png` });
    await A.keyboard.press('Escape');
    check(`${label}: Escape closes More`, await A.waitForSelector('.callscreen .sheet', { state: 'detached', timeout: 3000 }).then(() => true, () => false));
  }
  await A.setViewportSize({ width: 1000, height: 700 });
  await A.click('.callscreen .panel button[title="End"]');
  await A.waitForSelector('.callscreen', { state: 'detached', timeout: 15000 });
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
