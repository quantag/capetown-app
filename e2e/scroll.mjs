// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The round "newest messages" button: shown when scrolled up, counts what arrived, jumps to the end.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`wa${s}@x.com`), B = await user(`wb${s}@x.com`);
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `wa${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `wa${s}`); await say(B, 'hello');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  for (let i = 0; i < 30; i++) await say(A, `line number ${i}.`);
  await B.waitForSelector('.bubble:has-text("line number 29.")', { timeout: 20000 });
  check('no button at the bottom', (await B.$('.toend')) === null);
  await B.evaluate(() => { document.querySelector('.messages').scrollTop = 0; });
  await B.waitForSelector('.toend');
  await say(A, 'new one'); await say(A, 'new two');
  await B.waitForSelector('.toend .badge:has-text("2")', { timeout: 15000 });
  check('stays in place and counts 2 new', await B.evaluate(() => document.querySelector('.messages').scrollTop < 50));
  await B.screenshot({ path: '/tmp/e2e/toend.png' });
  await B.click('.toend');
  await B.waitForSelector('.toend', { state: 'detached', timeout: 5000 });
  await B.waitForTimeout(900);
  check('jumped to the newest', await B.evaluate(() => { const el = document.querySelector('.messages'); return el.scrollHeight - el.scrollTop - el.clientHeight < 10; }));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await B.screenshot({ path: '/tmp/e2e/toend.png' }); }
console.log('errors', errors);
await b.close();
