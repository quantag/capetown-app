// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Stories: A posts a photo story to contacts. B (contact) sees it, A sees "Seen by 1", B replies into the chat.
// C is hidden from A's stories and gets nothing. Deleting removes it for B. Needs /tmp/e2e/story.jpg.
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ATT = new globalThis.URL('../apps/server/data/attachments', import.meta.url).pathname;
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
async function chat(from, toEmail, to) {
  await from.click('button[title="New chat"]');
  await from.fill('.modal input[name=who]', toEmail);
  await from.click('.modal button:has-text("Start")');
  await from.waitForSelector('.chathead');
  await from.fill('.composer textarea', 'hi');
  await from.keyboard.press('Enter');
  await to.waitForSelector('.convlist li:has-text("Message request")', { timeout: 15000 });
  await to.click('.convlist li:has-text("Message request")');
  await to.click('.request button:has-text("Accept")');
  await to.waitForSelector('.composer textarea');
}
const s = Date.now();
const A = await user(`sa${s}@x.com`), B = await user(`sb${s}@x.com`), C = await user(`sc${s}@x.com`);
try {
  await chat(B, `sa${s}@x.com`, A);
  await chat(C, `sa${s}@x.com`, A);
  // A hides stories from C.
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("Settings")');
  await A.click('.settings .rowbtn:has-text("Privacy")');
  await A.click('.settings .rowbtn:has-text("Hide My Stories From")');
  await A.check(`.settings label:has-text("sc${s}") input`);
  await A.click('.subhead button[aria-label="Back"]'); await A.click('.subhead button[aria-label="Back"]');
  await A.click('button[aria-label="Back to chats"]');
  // Post.
  await A.setInputFiles('.storybar input[type=file]', '/tmp/e2e/story.jpg');
  await A.fill('.storyview input', 'Sunset at the bay');
  console.log('share button:', await A.textContent('.storyview button:has-text("Share")'));
  await A.click('.storyview button:has-text("Share")');
  await A.waitForSelector('.storyview', { state: 'detached', timeout: 20000 });
  const metas = readdirSync(ATT).filter((f) => f.endsWith('.meta')).map((f) => JSON.parse(readFileSync(`${ATT}/${f}`, 'utf8')));
  console.log('server has a story with ttl:', metas.some((m) => m.exp && m.exp - Date.now() > 24.5 * 3600e3 && m.exp - Date.now() < 25.5 * 3600e3));
  await B.waitForSelector('.storybar .story-ring.unseen', { timeout: 15000 });
  console.log('B sees unseen ring: true');
  await C.waitForTimeout(2000);
  console.log('C sees a story:', (await C.$$('.storybar .story-item')).length > 1);
  await B.click('.storybar .story-ring.unseen');
  await B.waitForSelector('.storyview img');
  console.log('B caption:', await B.textContent('.story-caption'));
  await A.click('.storybar .story-ring');
  await A.waitForSelector('.seenbtn:has-text("Seen by 1")', { timeout: 15000 });
  console.log('A sees: Seen by 1');
  await A.click('.seenbtn'); console.log('seen list has B:', await A.isVisible(`.seenlist :text("sb${s}")`));
  await A.click('.seenlist .sheet button[aria-label="Close"]');
  await B.fill('.storyview input', 'Beautiful!');
  await B.keyboard.press('Enter');
  await B.waitForSelector('.storyview', { state: 'detached' });
  await A.click('.storyview button[aria-label="Close"]');
  await A.click(`.convlist li:has-text("sb${s}")`);
  await A.waitForSelector('.story-quote', { timeout: 15000 });
  console.log('A got reply with quote:', await A.textContent('.story-quote'));
  await A.click('.storybar .story-ring');
  await A.click('.storyview button[aria-label="Delete story"]');
  await A.waitForSelector('.storyview', { state: 'detached' });
  await B.waitForFunction(() => document.querySelectorAll('.storybar .story-item').length === 1, null, { timeout: 15000 });
  console.log('deleted for B: true');
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  for (const [n, p] of [['a', A], ['b', B], ['c', C]]) await p.screenshot({ path: `/tmp/e2e/story-${n}.png` });
}
console.log('errors', errors);
await b.close();
