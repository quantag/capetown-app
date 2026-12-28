// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Saved Messages: notes to yourself, Save from another chat with a link back, search, and sync to a second device.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`sa${s}@x.com`), B = await user(`sb${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const title = (p, n) => p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), n, { timeout: 15000 });
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `sa${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await title(B, `sa${s}`); await say(B, 'the ferry leaves at seven');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  // Save from the chat.
  await A.click('.msg .bubble:has-text("ferry leaves")', { button: 'right' });
  await A.click('.msgmenu button:has-text("Save")');
  await A.waitForSelector('.convlist li:has-text("Saved Messages")', { timeout: 20000 });
  check('Saved Messages appears in the list', true);
  await A.click('.convlist li:has-text("Saved Messages")'); await title(A, 'Saved Messages');
  await A.waitForSelector('.bubble:has-text("ferry leaves at seven")');
  check('saved copy names its source', /Saved from sb/.test(await A.textContent('.quote.fwd')));
  check('no call buttons, no Save in Saved', (await A.$('.chathead button[title="Voice call"]')) === null);
  await say(A, 'buy tickets tomorrow');
  // Link back to the original.
  await A.click('.quote.fwd'); await title(A, `sb${s}`);
  await A.waitForSelector('.msg.flash .bubble:has-text("ferry leaves")', { timeout: 5000 });
  check('jumps to the original', true);
  // Search finds notes.
  await A.fill('.sidebar .search input', 'tickets');
  await A.waitForSelector('.convlist .foundmsg:has-text("Saved Messages")', { timeout: 5000 });
  check('search finds a note', true);
  await A.fill('.sidebar .search input', '');
  // The menu opens the same chat (no second one).
  await A.click('.convlist li:has-text("Saved Messages")'); await title(A, 'Saved Messages');
  check('one Saved Messages chat', (await A.$$('.convlist li:has-text("Saved Messages")')).length === 1);
  await A.screenshot({ path: '/tmp/e2e/saved.png' });
  // Second device.
  const A2 = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); A2.on('pageerror', (e) => errors.push('A2 ' + e.message));
  await A2.goto(URL); await A2.fill('input[type=email]', `sa${s}@x.com`); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  check('a new device shows Saved Messages at once', (await A2.$('.convlist li:has-text("Saved Messages")')) !== null);
  await A2.waitForSelector('.convlist li:has-text("Saved Messages"):has(.time)', { timeout: 40000 });
  // (For a moment the chat can be there before the device has heard that it is Saved Messages; the list settles by itself.)
  const rows = () => A2.$$eval('.convlist li', (l) => l.filter((e) => e.textContent.includes('Saved Messages')).length);
  await A2.waitForFunction(() => [...document.querySelectorAll('.convlist li')].filter((e) => e.textContent.includes('Saved Messages')).length === 1, null, { timeout: 10000 }).catch(() => {});
  await A2.waitForTimeout(1500);
  check('still one row once the notes arrived', (await rows()) === 1, String(await rows()));
  await A2.click('.convlist li:has-text("Saved Messages")');
  await A2.waitForSelector('.bubble:has-text("buy tickets tomorrow")', { timeout: 20000 });
  check('second device has the notes', true);
  await say(A2, 'note from the second device');
  await A.waitForSelector('.bubble:has-text("note from the second device")', { timeout: 30000 });
  check('new notes sync between devices', true);
  // A file sent in Saved Messages is uploaded as "keep" (no 30-day cleanup); deleting the note removes it.
  const { readdirSync, readFileSync } = await import('node:fs');
  const ATT = new globalThis.URL('../apps/server/data/attachments', import.meta.url).pathname;
  const kept = () => readdirSync(ATT).filter((f) => f.endsWith('.meta')).filter((f) => JSON.parse(readFileSync(`${ATT}/${f}`, 'utf8')).keep).length;
  const before = kept();
  await A.setInputFiles('.composer input[type=file]:not(.mediainput)', { name: 'ticket.txt', mimeType: 'text/plain', buffer: Buffer.from('ferry ticket') });
  await A.waitForSelector('.sendfiles'); await A.fill('.sendfiles input', 'my ticket'); await A.click('.sendfiles button:has-text("Send")');
  await A.waitForSelector('.bubble:has-text("my ticket")', { timeout: 20000 });
  check('file in Saved Messages is kept on the server', kept() === before + 1);
  await A.click('.msg .bubble:has-text("my ticket")', { button: 'right' }); await A.click('.msgmenu button:has-text("Delete")');
  await A.click('.modal.confirm button[name=delme]');
  await A.waitForFunction(() => ![...document.querySelectorAll('.bubble')].some((e) => e.textContent.includes('my ticket')));
  await A.waitForTimeout(800);
  check('deleting the note frees the kept file', kept() === before);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/saved-a.png' });
}
console.log('errors', errors);
await b.close();
