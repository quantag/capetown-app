// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The owner chooses at every approval whether old messages are copied to the new device, in both places a device
// can be approved from. Here: Settings, Devices, with the choice unticked. The new device gets the chat list but no
// earlier message text and no preview of it.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const s = Date.now();
async function user(email) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  p.on('pageerror', (e) => errors.push(email + ': ' + e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return p;
}
const everythingStored = (p) => p.evaluate(async () => {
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
try {
  const A = await user(`ha${s}@x.com`), B = await user(`hb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `hb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea');
  await A.fill('.composer textarea', 'earlier words 8421'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await B.waitForSelector('.msg:has-text("earlier words 8421")');

  // B opens Settings, Devices before the new device asks, and approves it from there.
  await B.click('button[title="Menu"]'); await B.click('.menu button:has-text("Settings")'); await B.click('.settings >> text=Devices'); await B.waitForSelector('.item:has-text("this device")');
  const B2 = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  B2.on('pageerror', (e) => errors.push('B2: ' + e.message));
  await B2.goto(URL); await B2.fill('input[type=email]', `hb${s}@x.com`); await B2.click('.devlogin button:has-text("Sign in")');
  await B2.click('text=Link to my other device');
  const code = (await B2.textContent('.linkcode', { timeout: 15000 })).trim();
  await B.waitForSelector('.settings .item:has-text("waiting for approval") input[name=copyHistory]', { timeout: 15000 });
  check('Settings shows the choice for the waiting device', true);
  check('Settings says what is copied either way', /chat list, contacts and profile either way/.test(await B.textContent('.settings .item:has-text("waiting for approval")')));
  const prompt = await B.$('.modal.approve input[name=copyHistory]');
  check('the sign-in prompt shows the same choice', !!prompt && /chat list, contacts and profile either way/.test(await B.textContent('.modal.approve')));
  // The prompt lies over the page; the row in Settings is used all the same, as someone with a keyboard would.
  const row = '.settings .item:has-text("waiting for approval")';
  await B.$eval(`${row} input[name=copyHistory]`, (el) => { if (el.checked) el.click(); });
  check('the choice is unticked', !(await B.isChecked(`${row} input[name=copyHistory]`)));
  await B.$eval(`${row} input[placeholder="code shown on it"]`, (el) => el.focus());
  await B.keyboard.type(code);
  await B.$eval(`${row} button:has-text("Approve")`, (el) => el.click()).catch(async () => { await B.$$eval(`${row} button`, (bs) => bs.find((x) => x.textContent === 'Approve').click()); });

  await B2.waitForSelector('.sidebar', { timeout: 30000 });
  await B2.waitForSelector('.convlist li:not(.savedrow)', { timeout: 30000 });
  check('the new device got the chat list', true);
  await B2.waitForTimeout(6000); // time for a history bundle to arrive and be stored, if one were sent
  await B2.click('.convlist li:not(.savedrow)');
  await B2.waitForTimeout(1500);
  const html = await B2.content(), stored = await everythingStored(B2);
  check('no earlier message on the new device', !(await B2.$('.msg:has-text("earlier words 8421")')));
  check('no earlier text or preview anywhere on the new device', !html.includes('8421') && !stored.includes('8421'));

  // A message sent after the approval reaches both devices.
  await A.fill('.composer textarea', 'later words 9933'); await A.keyboard.press('Enter');
  await B2.waitForSelector('.msg:has-text("later words 9933")', { timeout: 20000 });
  check('a new message reaches the new device', true);
  check('page errors: none', errors.length === 0);
  if (errors.length) console.log(errors.join('\n'));
} catch (e) {
  console.log('FAIL', e.message);
  failed = true;
} finally {
  await b.close();
}
process.exit(failed ? 1 : 0);
