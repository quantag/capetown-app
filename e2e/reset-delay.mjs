// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Identity reset ("I lost my other devices") waits while the account still has a device: that device is warned
// and can cancel it, which signs the asking browser out. Left alone, the reset can be completed after the wait.
// The server runs with a short RESET_DELAY_SECONDS for this (see run-all.sh).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function open(email) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in');
  return p;
}
async function askReset(p) {
  await p.click('button:has-text("I lost my other devices")', { timeout: 20000 });
  await p.click('button:has-text("Start a new identity")');
  await p.waitForSelector('h2:has-text("New identity requested")', { timeout: 15000 });
}
const email = `rs${Date.now()}@x.com`;
let ok = false;
const A = await open(email);
let A2;
try {
  await A.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await A.$('.welcome')) await A.click('.welcome button:has-text("Continue")');
  await A.waitForSelector('.sidebar');
  A2 = await open(email);
  await askReset(A2);
  console.log('new browser must wait, button disabled:', await A2.isDisabled('button:has-text("Start a new identity")'));
  await A.waitForSelector('.resetwarn', { timeout: 15000 });
  console.log('existing device is warned');
  await A.click('.resetwarn button:has-text("Cancel the reset")');
  await A.waitForSelector('.resetwarn', { state: 'detached', timeout: 10000 });
  await A2.reload();
  await A2.waitForSelector('input[type=email]', { timeout: 20000 });
  console.log('canceled: the asking browser is signed out, the device still works:', !!(await A.$('.sidebar')));

  await A2.fill('input[type=email]', email); await A2.click('text=Sign in');
  await askReset(A2);
  await A.waitForSelector('.resetwarn', { timeout: 15000 });
  await A.click('.resetwarn button:has-text("Decide later")');
  await A2.waitForSelector('button:has-text("Start a new identity"):not([disabled])', { timeout: 90000 });
  console.log('after the wait the reset can be completed');
  await A2.click('button:has-text("Start a new identity")');
  await A2.waitForSelector('.sidebar, .welcome', { timeout: 30000 });
  await A.waitForSelector('input[type=email]', { timeout: 30000 });
  console.log('new identity started, old device signed out');
  ok = true;
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/reset-a.png' }).catch(() => {}); await A2?.screenshot({ path: '/tmp/e2e/reset-a2.png' }).catch(() => {});
}
console.log('errors', errors);
await b.close();
process.exit(ok ? 0 : 1);
