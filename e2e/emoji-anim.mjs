// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Animated emoji and CapeTown's own sticker: a message of one emoji plays its animation (from our own site),
// the switch turns it off, the sticker reaches the other side, and plain text stays plain.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const outside = [];
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => { const u = r.url(); if (/emoji|lottie/i.test(u) && !u.startsWith('http://localhost')) outside.push(u); }); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); };
try {
  const A = await mk(`ea${s}@x.com`), B = await mk(`eb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `eb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `eb${s}`);
  await say(A, 'hello there 😀');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  const anims = []; B.on('request', (r) => { if (r.url().includes('/emoji-anim/')) anims.push(r.url().split('/').pop()); });
  await B.waitForTimeout(800);
  check('text with an emoji in it loads no animation', anims.length === 0 && !(await B.$('.animemoji')));
  await say(A, '😂');
  await B.waitForSelector('.animemoji.ready svg', { timeout: 20000 });
  check('a single emoji is animated on the other side', anims.includes('index.json') && anims.includes('1f602.json'));
  await A.waitForSelector('.animemoji.ready svg', { timeout: 20000 });
  await A.screenshot({ path: '/tmp/e2e/emoji-anim.png' });
  await say(A, '🧿'); await B.waitForSelector('.bubble.bigemoji >> text=🧿');
  await B.waitForTimeout(800);
  check('emoji without an animation stays a plain emoji', (await B.$$('.animemoji.ready')).length === 1);
  check('nothing about emoji is fetched from other sites', outside.length === 0);
  // The sticker.
  await A.click('button[aria-label="Emoji"]'); await A.click('.stickertile');
  await B.waitForSelector('.bubble .sticker.headdesk', { timeout: 20000 });
  check('our sticker arrives', true);
  check('older app versions would show a text instead', await B.evaluate(async () => (await window.capetown.messages([...window.capetown.conversations.keys()].find((k) => !window.capetown.conversations.get(k).hidden))).some((m) => m.sticker === 'headdesk' && m.text === '*bangs head on the desk*')));
  check('made-up sticker names are shown as text', await B.evaluate(async () => { const src = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/ui\/Stickers\.tsx/.test(n)); const m = await import(src); return !m.isSticker('toString') && !m.isSticker('nope') && m.isSticker('headdesk'); }));
  await A.waitForSelector('.bubble .sticker.headdesk'); await A.waitForTimeout(700);
  await A.screenshot({ path: '/tmp/e2e/sticker.png' });
  // Switch off.
  await B.evaluate(() => localStorage.setItem('capetown.animemoji', 'off')); await B.reload(); await B.waitForSelector('.sidebar');
  await B.click(`.convlist li:has-text("ea${s}")`); await B.waitForSelector('.bubble.bigemoji'); await B.waitForTimeout(1200);
  check('switched off: plain emoji, no player', !(await B.$('.animemoji.ready')));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/emoji-anim-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
