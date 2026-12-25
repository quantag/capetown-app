// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Usernames: B sets @nick in Settings, A starts a chat by @nick (case-insensitive), a duplicate is refused.
import { createRequire } from 'node:module';
import { backToChats, menu, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext()).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const nick = `Nick${s % 1000000}`;
const A = await user(`ua${s}@x.com`), B = await user(`ub${s}@x.com`);
try {
  await settingsPage(B, 'My Profile');
  await B.fill('input[placeholder="@username"]', '@' + nick);
  await B.click('form:has(input[placeholder="@username"]) button');
  await B.waitForSelector('text=Saved.');
  await settingsPage(A, 'My Profile');
  await A.fill('input[placeholder="@username"]', nick.toLowerCase());
  await A.click('form:has(input[placeholder="@username"]) button');
  await A.waitForSelector('.settings .error');
  console.log('duplicate refused:', await A.textContent('.settings .error'));
  await B.setInputFiles('.settings input[type=file]:not([name=galleryfiles])', '/tmp/e2e/kb.png');
  await B.click('.subhead button[aria-label="Back"]');
  await B.waitForSelector('.heroavatar img.avatar');
  await B.click('.settings .rowbtn:has-text("Privacy")');
  await B.selectOption('select[name=profile]', 'public');
  await B.waitForFunction(() => document.querySelector('select[name=profile]')?.value === 'public');
  await A.click('.subhead button[aria-label="Back"]');
  await backToChats(A);
  await A.click('button[title="New chat"]');
  await A.fill('.modal input[name=who]', '@' + nick.toUpperCase());
  await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead');
  await A.waitForTimeout(1000);
  console.log('header:', await A.textContent('.chathead'));
  await menu(A, 'Browse People');
  await A.fill('.modal input', nick.slice(0, 6).toLowerCase());
  await A.waitForSelector(`.browse li:has-text("@${nick}")`, { timeout: 5000 });
  console.log('browse shows:', await A.textContent('.browse'));
  console.log('browse photo is the custom one:', (await A.getAttribute('.browse li img', 'src'))?.startsWith('data:image/jpeg'));
  console.log('email hidden in browse:', !(await A.textContent('.browse')).includes('@x.com'));
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/user-a.png' }); await B.screenshot({ path: '/tmp/e2e/user-b.png' });
}
console.log('errors', errors);
await b.close();
