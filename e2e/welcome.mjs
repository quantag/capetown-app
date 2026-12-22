// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// New account: the welcome step asks Private/Public (+ @username). Not shown again after reload.
import { createRequire } from 'node:module';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const p = await (await b.newContext()).newPage();
const s = Date.now();
try {
  await p.goto(URL); await p.fill('input[type=email]', `wa${s}@x.com`); await p.click('text=Sign in');
  await p.waitForSelector('.welcome');
  console.log('welcome shown, preselected:', await p.textContent('.choice button.on b'));
  await p.click('.choice button:has-text("Public")');
  console.log('continue disabled without username:', await p.isDisabled('.welcome button:has-text("Continue")'));
  await p.fill('.welcome input', `Wel${s % 1000000}`);
  await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  await settingsPage(p, 'Privacy');
  console.log('profile now:', await p.$eval('select[name=profile]', (e) => e.value));
  await p.reload();
  await p.waitForSelector('.sidebar, .welcome');
  console.log('welcome again after reload:', !!(await p.$('.welcome')));
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await p.screenshot({ path: '/tmp/e2e/welcome-fail.png' });
}
await b.close();
