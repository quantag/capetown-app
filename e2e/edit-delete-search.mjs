// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Edit and delete messages (with the author check on the receiving device), and on-device search.
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const ATT = new globalThis.URL('../apps/server/data/attachments', import.meta.url).pathname;
const files = () => { try { return readdirSync(ATT).filter((f) => !f.endsWith('.meta')).length; } catch { return 0; } };
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`ea${s}@x.com`), B = await user(`eb${s}@x.com`);
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.keyboard.press('Enter'); };
const menuOf = (p, t) => p.click(`.msg .bubble:has-text("${t}")`, { button: 'right' });
const gone = (p, t) => p.waitForFunction((t) => ![...document.querySelectorAll('.msg .bubble')].some((e) => e.textContent.includes(t)), t, { timeout: 15000 });
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `ea${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.chathead'); await say(B, 'hello from maria');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  await say(A, 'meet at the harbour at nine');
  await B.waitForSelector('.bubble:has-text("harbour at nine")', { timeout: 15000 });

  // Edit: only on my own message; the other side sees the new text and "edited".
  await menuOf(A, 'hello from maria');
  check('no Edit on someone else\'s message', (await A.$('.msgmenu button:has-text("Edit")')) === null);
  await A.keyboard.press('Escape'); await A.waitForSelector('.msgmenu', { state: 'detached' });
  await menuOf(A, 'harbour at nine');
  await A.click('.msgmenu button:has-text("Edit")');
  check('field holds the old text', (await A.inputValue('.composer textarea')) === 'meet at the harbour at nine');
  await A.fill('.composer textarea', 'meet at the lighthouse at ten'); await A.keyboard.press('Enter');
  await B.waitForSelector('.bubble:has-text("lighthouse at ten")', { timeout: 15000 });
  check('B sees "edited"', /edited/.test(await B.textContent('.msg:has(.bubble:has-text("lighthouse at ten"))')));
  check('chat list preview updated', /lighthouse/.test(await B.textContent('.convlist li.active .preview')));

  // A forged edit and delete: B tries to change and remove A's message. A's device must ignore both.
  await B.evaluate(async () => {
    // The same module instances the page runs (the dev server may add a version suffix).
    const url = (n) => performance.getEntriesByType('resource').map((r) => r.name).find((u) => u.includes(`/src/lib/${n}.ts`)) ?? `/src/lib/${n}.ts`;
    const { engine } = await import(url('engine'));
    const { listMessages } = await import(url('storage'));
    const conv = [...engine.conversations.values()].find((c) => !c.hidden);
    const m = (await listMessages(conv.id)).find((x) => x.text?.includes('lighthouse'));
    await engine.sendWire(conv.id, { t: 'edit', target: m.id, text: 'forged text', at: Date.now() + 5000 });
    await engine.sendWire(conv.id, { t: 'delete', target: m.id });
  });
  await say(B, 'marker after forgery');
  await A.waitForSelector('.bubble:has-text("marker after forgery")', { timeout: 15000 });
  check('forged edit and delete ignored', (await A.$('.bubble:has-text("lighthouse at ten")')) !== null && (await A.$('.bubble:has-text("forged text")')) === null);

  // Search across chats (sidebar) and jump to the message.
  for (let i = 0; i < 25; i++) { await say(A, `filler line ${i}`); await A.waitForSelector(`.bubble:has-text("filler line ${i}")`, { timeout: 10000 }); }
  await B.waitForSelector('.bubble:has-text("filler line 24")', { timeout: 20000 });
  await B.fill('.sidebar .search input', 'lighthouse');
  await B.waitForSelector('.convlist .foundmsg', { timeout: 5000 });
  check('search result shows the match', /lighthouse/.test(await B.textContent('.convlist .foundmsg mark')));
  await B.click('.convlist .foundmsg');
  await B.waitForSelector('.msg.flash .bubble:has-text("lighthouse at ten")', { timeout: 5000 });
  check('jumped to the message', await B.evaluate(() => { const r = document.querySelector('.msg.flash').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }));
  await B.fill('.sidebar .search input', '');
  // Search inside the chat.
  await A.click('.chathead button[title="Search in this chat"]');
  await A.fill('.findbar input', 'filler line 1');
  await A.waitForFunction(() => /1 of 11/.test(document.querySelector('.findbar')?.textContent ?? ''), null, { timeout: 5000 });
  await A.keyboard.press('Enter');
  await A.waitForFunction(() => /2 of 11/.test(document.querySelector('.findbar').textContent));
  check('in-chat search steps through matches', true);
  await A.fill('.findbar input', 'zzzz nothing');
  await A.waitForSelector('.findbar:has-text("No results")');
  await A.click('.findbar button[title="Close search"]');

  // Delete for me: stays for the other side.
  await menuOf(A, 'filler line 24'); await A.click('.msgmenu button:has-text("Delete")');
  await A.click('.modal.confirm button:has-text("Delete for me")');
  await gone(A, 'filler line 24');
  check('"for me" keeps it for the other person', (await B.$('.bubble:has-text("filler line 24")')) !== null);
  // Someone else's message: only "for me".
  await menuOf(A, 'marker after forgery'); await A.click('.msgmenu button:has-text("Delete")');
  check('no "for everyone" on someone else\'s message', (await A.$('.modal.confirm button:has-text("Delete for everyone")')) === null);
  await A.click('.modal.confirm button:has-text("Cancel")');
  // Delete for everyone, with a file: the encrypted file leaves the server too.
  const before = files();
  await A.setInputFiles('.composer input[type=file]', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('tide table') });
  await A.waitForSelector('.sendfiles'); await A.fill('.sendfiles input', 'tide caption'); await A.click('.sendfiles button:has-text("Send")');
  await B.waitForSelector('.bubble:has-text("tide caption")', { timeout: 20000 });
  check('file is on the server', files() === before + 1);
  // Caption edit.
  await menuOf(A, 'tide caption'); await A.click('.msgmenu button:has-text("Edit")');
  await A.fill('.composer textarea', 'tide table for friday'); await A.keyboard.press('Enter');
  await B.waitForSelector('.bubble:has-text("tide table for friday")', { timeout: 15000 });
  check('caption edited', true);
  await menuOf(A, 'tide table for friday'); await A.click('.msgmenu button:has-text("Delete")');
  await A.click('.modal.confirm button:has-text("Delete for everyone")');
  await gone(A, 'tide table for friday'); await gone(B, 'tide table for friday');
  await A.waitForTimeout(800);
  check('deleted for everyone, file removed from the server', files() === before);
  await B.fill('.sidebar .search input', 'tide table');
  await B.waitForSelector('.convlist li.empty', { timeout: 5000 });
  check('deleted message is not found by search', true);
  await A.screenshot({ path: '/tmp/e2e/eds-a.png' });
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/eds-a.png' }); await B.screenshot({ path: '/tmp/e2e/eds-b.png' });
}
console.log('errors', errors);
await b.close();
