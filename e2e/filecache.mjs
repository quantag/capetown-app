// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A photo that was opened stays available from the device after the server removed it; without a copy the
// bubble says it is no longer available; deleting the message removes the copy.
import { createRequire } from 'node:module';
import { readdirSync, unlinkSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const ATT = new globalThis.URL('../apps/server/data/attachments', import.meta.url).pathname;
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`fa${s}@x.com`), B = await user(`fb${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const png = (p) => p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 80; c.height = 60; c.getContext('2d').fillRect(0, 0, 80, 60); const blob = await new Promise((r) => c.toBlob(r, 'image/png')); return [...new Uint8Array(await blob.arrayBuffer())]; });
const stats = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('capetown'); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').count(); q.onsuccess = () => res(q.result); }; }));
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `fa${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `fa${s}`);
  await B.fill('.composer textarea', 'hello'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  const before = new Set(readdirSync(ATT));
  await A.setInputFiles('.composer input[type=file]:not(.mediainput)', { name: 'harbour.png', mimeType: 'image/png', buffer: Buffer.from(await png(A)) });
  await A.waitForSelector('.sendfiles'); await A.fill('.sendfiles input', 'first photo'); await A.click('.sendfiles button:has-text("Send")');
  await B.waitForSelector('.msg:has-text("first photo") img', { timeout: 20000 });   // B opened it: copy kept
  await B.waitForFunction(() => true); await B.waitForTimeout(500);
  check('B keeps one local copy', (await stats(B)) === 1);
  // The server's cleanup removes the file.
  for (const f of readdirSync(ATT)) if (!before.has(f)) unlinkSync(`${ATT}/${f}`);
  await B.reload(); await B.waitForSelector('.sidebar'); await B.click('.convlist li.swiperow');
  await B.waitForSelector('.msg:has-text("first photo") img', { timeout: 15000 });
  check('photo still shows after the server removed it', true);
  // A third party that never opened it: clear B's copy and reload.
  await B.click('button[title="Menu"]'); await B.click('.menu button:has-text("Settings")'); await B.click('.settings .rowbtn:has-text("Storage")');
  check('Settings shows the used space', /in 1 file/.test(await B.textContent('.pagebody')));
  await B.click('.pagebody button:has-text("Clear local copies")');
  await B.waitForFunction(() => /in 0 files/.test(document.querySelector('.pagebody').textContent));
  await B.reload(); await B.waitForSelector('.sidebar'); await B.click('.convlist li.swiperow');
  await B.waitForSelector('.msg:has-text("No longer available")', { timeout: 15000 });
  check('without a copy: "No longer available"', true);
  await B.screenshot({ path: '/tmp/e2e/filecache.png' });
  // Deleting a message removes its copy.
  await A.setInputFiles('.composer input[type=file]:not(.mediainput)', { name: 'pier.png', mimeType: 'image/png', buffer: Buffer.from(await png(A)) });
  await A.waitForSelector('.sendfiles'); await A.fill('.sendfiles input', 'second photo'); await A.click('.sendfiles button:has-text("Send")');
  await B.waitForSelector('.msg:has-text("second photo") img', { timeout: 20000 }); await B.waitForTimeout(500);
  check('copy kept again', (await stats(B)) === 1);
  await A.click('.msg .bubble:has-text("second photo")', { button: 'right' }); await A.click('.msgmenu button:has-text("Delete")'); await A.click('.modal.confirm button:has-text("Delete for everyone")');
  await B.waitForFunction(() => ![...document.querySelectorAll('.bubble')].some((e) => e.textContent.includes('second photo')), null, { timeout: 15000 });
  await B.waitForTimeout(300);
  check('copy removed with the deleted message', (await stats(B)) === 0);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await B.screenshot({ path: '/tmp/e2e/filecache.png' }); }
console.log('errors', errors);
await b.close();
