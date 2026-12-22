// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The message menu must fit on screen, also under a tall photo that is the last message, and on a small window.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`ma${s}@x.com`), B = await user(`mb${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const fits = (p) => p.evaluate(() => { const r = document.querySelector('.msgmenu').getBoundingClientRect(); const c = document.querySelector('.composer')?.getBoundingClientRect(); const last = [...document.querySelectorAll('.msgmenu button')].pop().getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && last.bottom <= innerHeight && document.elementFromPoint(last.left + 20, last.top + 10)?.closest('.msgmenu') !== null; });
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `ma${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `ma${s}`);
  await B.fill('.composer textarea', 'hello'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  // Short text as the newest message: incoming on A, outgoing on B.
  await A.click('.msg:not(.mine) .bubble', { button: 'right' }); await A.waitForSelector('.msgmenu button:has-text("Reply")');
  check('incoming text, last message: menu visible', await fits(A));
  await A.click('.reactbar button >> nth=0'); await A.waitForSelector('.msg .reactions, .msg .reaction', { timeout: 5000 }).catch(() => {});
  check('reaction can be picked', await A.evaluate(() => !document.querySelector('.msgmenu')));
  await B.click('.msg.mine .bubble', { button: 'right' }); await B.waitForSelector('.msgmenu button:has-text("Edit")');
  check('outgoing text, last message: menu visible', await fits(B));
  await B.click('.msgmenu button:has-text("Reply")');
  check('Reply works from the menu', await B.evaluate(() => !document.querySelector('.msgmenu')));
  const png = await A.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#285'; g.fillRect(0, 0, 400, 1200); const blob = await new Promise((r) => c.toBlob(r, 'image/png')); return [...new Uint8Array(await blob.arrayBuffer())]; });
  await A.setInputFiles('.composer input[type=file]:not(.mediainput)', { name: 'tall.png', mimeType: 'image/png', buffer: Buffer.from(png) });
  await A.waitForSelector('.sendfiles'); await A.click('.sendfiles button:has-text("Send")');
  await A.waitForSelector('.msg.mine img', { timeout: 20000 }); await A.waitForTimeout(500);
  await A.click('.msg.mine .bubble img', { button: 'right' });
  await A.waitForSelector('.msgmenu button:has-text("Delete")');
  check('menu fully visible under a tall photo', await fits(A));
  await A.screenshot({ path: '/tmp/e2e/menu-fit.png' });
  await A.click('.reactbar .more'); await A.waitForSelector('.msgmenu .emojigrid'); await A.waitForTimeout(200);
  check('emoji picker from "+" fully visible', await A.evaluate(() => { const r = document.querySelector('.msgmenu').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await A.keyboard.press('Escape'); await A.mouse.click(600, 30);
  // The other side, on a small window.
  await B.setViewportSize({ width: 420, height: 380 });
  await B.waitForSelector('.msg img', { timeout: 20000 });
  await B.click('.msg .bubble img', { button: 'right' });
  await B.waitForSelector('.msgmenu button:has-text("Delete")');
  check('fits on a small window', await fits(B));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await A.screenshot({ path: '/tmp/e2e/menu-fit.png' }); }
console.log('errors', errors);
await b.close();
