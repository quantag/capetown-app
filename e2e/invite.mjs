// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Invite: A opens Invite from Browse People (also offered when a search finds nobody), copies the personal link.
// A new user opens the link, signs in, and lands on A's profile. The link carries no email or @username.
import { createRequire } from 'node:module';
import { menu } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const s = Date.now();
const OTHERS = /telegram|whats ?app|viber|snapchat/i;
async function page() { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; }
async function signIn(p, email, url = URL) { await p.goto(url); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
const A = await page(), C = await page();
try {
  await signIn(A, `ia${s}@x.com`);
  await menu(A, 'Browse People');
  await A.fill('input[placeholder^="Search by"]', `nobody${s}`);
  await A.waitForSelector('.nobody');
  console.log('empty search says:', await A.textContent('.nobody b'));
  await A.click('.nobody button');
  const link = await A.textContent('.invitelink span');
  console.log('options:', await A.$$eval('.inviteopts a', (els) => els.map((e) => e.textContent.trim()).join(', ')));
  console.log('link has no email or name:', !link.includes('@') && !link.includes(`ia${s}`), '| email href ok:', (await A.getAttribute('.inviteopts a:has-text("Email")', 'href')).startsWith('mailto:?subject='));
  const named = (await A.textContent('.modal:has(.invitelink)')).match(OTHERS); if (named) throw new Error(`the invitation names another messenger: ${named[0]}`);
  await signIn(C, `ic${s}@x.com`, link.replace(/^https?:\/\/[^/]+/, URL));
  await C.waitForSelector('.profiletop', { timeout: 15000 });
  console.log('C lands on profile of:', (await C.textContent('.profiletop')).includes(`ia${s}`), '| url cleaned:', !C.url().includes('?i='));
  await C.screenshot({ path: '/mnt/project-files/capetown/redesign/invite-landing.png' }); await A.screenshot({ path: '/mnt/project-files/capetown/redesign/invite-options.png' });
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/inv-a.png' }); await C.screenshot({ path: '/tmp/e2e/inv-c.png' });
}
console.log('errors', errors);
await b.close();
