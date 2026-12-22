// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A view-once message that has not been opened yet is not copied to a newly approved device.
// B receives one from A and leaves it unopened, then links a second device with "copy old messages" on.
// The second device gets the ordinary message of the same chat, and only an empty shell of the view-once one.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const s = Date.now();
async function user(email) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  p.on('pageerror', (e) => errors.push(email + ': ' + e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return p;
}
try {
  const A = await user(`oa${s}@x.com`), B = await user(`ob${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ob${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea');
  await A.fill('.composer textarea', 'plain hello 1234'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await B.waitForSelector('.msg:has-text("plain hello 1234")');
  await A.fill('.composer textarea', 'secret 4711');
  await A.click('.composer button[aria-label="Send"]', { button: 'right' }); await A.click('button[name=sendonce]');
  await B.waitForSelector('.once.open', { timeout: 15000 });
  console.log('B has the view-once message, unopened: true');

  const B2 = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  B2.on('pageerror', (e) => errors.push('B2: ' + e.message));
  await B2.goto(URL); await B2.fill('input[type=email]', `ob${s}@x.com`); await B2.click('.devlogin button:has-text("Sign in")');
  await B2.click('text=Link to my other device');
  const code = (await B2.textContent('.linkcode', { timeout: 15000 })).trim();
  await B.waitForSelector('.modal.approve', { timeout: 15000 });
  await B.fill('.modal.approve input', code);
  console.log('copy old messages is ticked:', await B.isChecked('.modal.approve input[name=copyHistory]'));
  await B.click('.modal.approve button:has-text("Approve")');
  await B2.waitForSelector('.sidebar', { timeout: 30000 });
  await B2.waitForSelector('.convlist li:not(.savedrow)', { timeout: 30000 }); // The history arrives a moment after the chat list, and the list is redrawn then: open the chat until it shows.
  for (let i = 0; i < 30 && !(await B2.$('.msg:has-text("plain hello 1234")')); i++) { await B2.click('.convlist li:not(.savedrow)'); await B2.waitForTimeout(1000); }
  await B2.waitForSelector('.msg:has-text("plain hello 1234")', { timeout: 5000 });
  console.log('new device got the ordinary message: true');
  await B2.waitForSelector('.once', { timeout: 10000 });
  const html = await B2.content();
  const stored = await B2.evaluate(async () => {
    // Everything the new device keeps, as text: the secret must not be in any database of this origin.
    let all = '';
    for (const d of await indexedDB.databases()) {
      const db = await new Promise((r, j) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
      for (const name of db.objectStoreNames) {
        const rows = await new Promise((r) => { const q = db.transaction(name).objectStore(name).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => r([]); });
        all += JSON.stringify(rows, (k, v) => (v instanceof Uint8Array || v instanceof ArrayBuffer ? undefined : v));
      }
      db.close();
    }
    return all;
  });
  const shell = !(await B2.$('.once.open'));
  console.log('view-once content not on the new device:', !html.includes('4711') && !stored.includes('4711'), '| shown as not openable there:', shell);
  // The first device still has it and can open it once.
  await B.click('.once.open'); await B.waitForSelector('.oncetext');
  console.log('first device still opens it:', (await B.textContent('.oncetext')).includes('4711'));
  console.log(!html.includes('4711') && !stored.includes('4711') && shell ? 'PASS' : 'FAIL view-once content reached the new device');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
}
console.log('errors', errors);
await b.close();
