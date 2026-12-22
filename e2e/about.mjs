// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// About line and emoji status: set in My Profile, reach a contact end-to-end encrypted, follow the photo's privacy rule.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
try {
  const A = await mk(`ua${s}@x.com`), B = await mk(`ub${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ub${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `ub${s}`);
  await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  check('checks: one emoji only', await A.evaluate(async () => { const src = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/lib\/engine\.ts/.test(n)); const m = await import(src); return m.isOneEmoji('🌊') && m.isOneEmoji('👨‍👩‍👧') && m.isOneEmoji('🇿🇦') && !m.isOneEmoji('hi') && !m.isOneEmoji('🌊🌊') && !m.isOneEmoji('🌊 a') && !m.isOneEmoji(''); }));
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("Settings")'); await A.click('.settings .rowbtn:has-text("My Profile")');
  await A.waitForSelector('input[name=about]');
  await A.fill('input[name=about]', 'Sailing, coffee and   long walks'); await A.click('button[name=status]'); await A.click('.aboutform .emojipicker button >> nth=12');
  const status = await A.textContent('button[name=status]');
  await A.click('.aboutform button:has-text("Save")'); await A.waitForSelector('.aboutform button:has-text("Saved")');
  await A.screenshot({ path: '/tmp/e2e/about-settings.png' });
  await B.waitForFunction((st) => document.querySelector('.chathead .emojistatus')?.textContent === st, status, { timeout: 20000 });
  check('contact sees the emoji status next to the name', true);
  await B.click('.chathead .title'); await B.waitForSelector('.profilecard .about', { timeout: 10000 });
  check('contact sees the about line (tidied)', (await B.textContent('.profilecard .about')) === 'Sailing, coffee and long walks');
  await B.screenshot({ path: '/tmp/e2e/about-profile.png' });
  await B.click('.profiletop button[aria-label="Close"]');
  // Photo privacy set to Nobody withdraws them too.
  await A.evaluate(() => window.capetown.setPrivacy({ ...window.capetown.privacy, photo: 'nobody' }));
  await B.waitForFunction(() => !document.querySelector('.chathead .emojistatus'), null, { timeout: 20000 });
  check('with photo visible to nobody, status and about are withdrawn', await B.evaluate(() => { const c = [...window.capetown.contacts.values()].find((x) => x.name.startsWith('ua')); return !c.about && !c.status; }));
  await A.reload(); await A.waitForSelector('.sidebar'); await A.click('button[title="Menu"]');
  check('my own status shows in the menu after reload', (await A.textContent('.menu .emojistatus')) === status);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/about-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
