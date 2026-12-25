// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createRequire } from 'node:module';
import { backToChats, menu, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext()).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto('http://localhost:5173'); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`va${s}@x.com`), B = await user(`vb${s}@x.com`), C = await user(`vc${s}@x.com`);
await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `vb${s}@x.com`); await A.click('.modal button:has-text("Start")');
await A.waitForSelector('.chathead'); await A.fill('.composer textarea', 'hi'); await A.keyboard.press('Enter');
await B.waitForSelector('.convlist li.swiperow', { timeout: 15000 });
await settingsPage(A, 'My Profile');
await A.setInputFiles('.settings input[type=file]:not([name=galleryfiles])', '/tmp/e2e/kb.png');
await A.click('.subhead button[aria-label="Back"]');
await A.waitForSelector('.heroavatar img.avatar', { timeout: 5000 });
await B.waitForSelector('.chatlist img.avatar, .sidebar li img.avatar, .chathead img.avatar', { timeout: 15000 });
console.log('B sees A photo in 1:1');
// new group with C: C should get A's photo after joining
console.log('src', (await B.getAttribute('.sidebar li img.avatar, .chatlist img.avatar', 'src'))?.slice(0,60)); await B.waitForTimeout(1000); await B.screenshot({ path: '/tmp/e2e/av-b.png' });
await A.keyboard.press('Escape');
console.log('errors', errors);
await b.close();
