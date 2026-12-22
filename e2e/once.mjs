// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// View-once: text and photo. The recipient opens each one time; then it is erased there, the sender sees
// "Opened", and the photo's encrypted file is deleted from the server.
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ATT = new globalThis.URL('../apps/server/data/attachments', import.meta.url).pathname;
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const onceFiles = () => readdirSync(ATT).filter((f) => f.endsWith('.meta')).filter((f) => { const m = JSON.parse(readFileSync(`${ATT}/${f}`, 'utf8')); return m.exp && m.exp - Date.now() > 13 * 86400e3; }).length;
const s = Date.now();
const A = await user(`oa${s}@x.com`), B = await user(`ob${s}@x.com`);
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `oa${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.chathead'); await B.fill('.composer textarea', 'hi'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  // Text.
  check_menu: {
    await A.click('button[aria-label="Attach"]');
    console.log('no view once in the paperclip menu:', !(await A.textContent('.attachmenu')).includes('View once'));
    await A.mouse.click(600, 300);
  }
  await A.fill('.composer textarea', 'the code is 4711');
  await A.click('.composer button[aria-label="Send"]', { button: 'right' }); await A.click('button[name=sendonce]');
  await A.waitForSelector('.once:has-text("Not opened yet")');
  console.log('A keeps no copy:', !(await A.content()).includes('4711'), '| no view-once button left in the row:', !(await A.$('.composer button[aria-label="View once"]')));
  await B.waitForSelector('.once.open', { timeout: 15000 });
  console.log('B before opening, text hidden:', !(await B.content()).includes('4711'), '| preview:', await B.textContent('.convlist li .preview'));
  await B.click('.once.open');
  await B.waitForSelector('.oncetext');
  console.log('B reads:', await B.textContent('.oncetext'));
  await B.click('.onceview .closebtn');
  await B.waitForSelector('.once.done');
  await A.waitForSelector('.once:has-text("Opened")', { timeout: 15000 });
  await B.reload(); await B.waitForSelector('.sidebar'); await B.click('.convlist li:not(.savedrow)'); await B.waitForSelector('.once.done');
  console.log('after reload gone on B:', !(await B.content()).includes('4711'), '| A sees Opened: true');
  // Photo through paste with the View once box.
  const before = onceFiles();
  await A.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 120; c.height = 90; const g = c.getContext('2d'); g.fillStyle = '#c63'; g.fillRect(0, 0, 120, 90);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'secret.png', { type: 'image/png' }));
    document.querySelector('.composer textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await A.check('.sendfiles .oncetoggle input');
  await A.click('.sendfiles button:has-text("Send")');
  await A.waitForSelector('.sendfiles', { state: 'detached', timeout: 20000 });
  console.log('server holds the once file:', onceFiles() === before + 1);
  await B.waitForSelector('.once.open:has-text("photo")', { timeout: 15000 });
  await B.click('.once.open');
  await B.waitForSelector('.onceview img');
  console.log('B sees the photo: true');
  await B.click('.onceview .closebtn');
  await A.waitForFunction(() => document.querySelectorAll('.msg.mine .once').length === 2 && [...document.querySelectorAll('.msg.mine .once span')].every((x) => x.textContent === 'Opened'), null, { timeout: 15000 });
  await A.waitForTimeout(1000);
  console.log('file deleted from server after opening:', onceFiles() === before);
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/once-a.png' }); await B.screenshot({ path: '/tmp/e2e/once-b.png' });
}
console.log('errors', errors);
await b.close();
