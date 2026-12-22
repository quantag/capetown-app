// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Delete My Account: A (with a chat and a story) deletes the account. B loses A's story, the server has no
// trace of A, and signing in again with the same login starts a new account (welcome step).
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const sql = (q) => execSync(`sudo -u postgres psql -d capetown -tAc "${q}"`).toString().trim();
async function page() { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); return p; }
async function signIn(p, email) { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); const w = !!(await p.$('.welcome')); if (w) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return w; }
const s = Date.now();
const ea = `da${s}@x.com`;
const A = await page(), B = await page();
await signIn(A, ea); await signIn(B, `db${s}@x.com`);
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', ea); await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.chathead'); await B.fill('.composer textarea', 'hi'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  await A.setInputFiles('.storybar input[type=file]', '/tmp/e2e/story.jpg'); await A.click('.storyview button:has-text("Share")');
  await A.waitForSelector('.storyview', { state: 'detached', timeout: 20000 });
  await B.waitForSelector('.storybar .story-ring.unseen', { timeout: 15000 });
  const id = sql(`SELECT id FROM users WHERE email='${ea}'`);
  console.log('A has user row:', !!id);
  await settingsPage(A, 'Delete My Account');
  console.log('button disabled before typing:', await A.isDisabled('.dangerbtn'));
  await A.fill('.settings input', 'DELETE');
  await A.click('.dangerbtn');
  await A.waitForSelector('input[type=email]', { timeout: 20000 });
  console.log('A back at sign-in: true');
  console.log('server rows left:', sql(`SELECT (SELECT count(*) FROM users WHERE id='${id}') + (SELECT count(*) FROM devices WHERE user_id='${id}') + (SELECT count(*) FROM conversation_devices WHERE user_id='${id}')`));
  await B.waitForFunction(() => document.querySelectorAll('.storybar .story-item').length === 1, null, { timeout: 15000 });
  console.log('story gone for B: true');
  console.log('new account on sign-in again (welcome shown):', await signIn(A, ea));
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/del-a.png' }); await B.screenshot({ path: '/tmp/e2e/del-b.png' });
}
console.log('errors', errors);
await b.close();
