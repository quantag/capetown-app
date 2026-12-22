// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Reactions menu, emoji picker, big emoji, paste and drag-and-drop of files (with preview), and the hint for
// drops that carry only a local file:// link.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`ca${s}@x.com`), B = await user(`cb${s}@x.com`);
// Build a small PNG in the page and hand it to a synthetic paste or drop.
const fire = (p, kind, payload) => p.evaluate(async ({ kind, payload }) => {
  const dt = new DataTransfer();
  if (payload === 'png') {
    const c = document.createElement('canvas'); c.width = 80; c.height = 60;
    const g = c.getContext('2d'); g.fillStyle = '#3a8'; g.fillRect(0, 0, 80, 60);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    dt.items.add(new File([blob], '', { type: 'image/png' }));
  } else dt.setData('text/uri-list', payload);
  const ta = document.querySelector('.composer textarea');
  if (kind === 'paste') ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  else {
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
    ta.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }
}, { kind, payload });
try {
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `ca${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForSelector('.chathead'); await B.fill('.composer textarea', 'hello there'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  // Reaction from the right-click menu.
  await A.click('.msg .bubble:has-text("hello there")', { button: 'right' });
  await A.click('.reactbar button:has-text("🔥")');
  await B.waitForSelector('.reactions button:has-text("🔥")', { timeout: 15000 });
  console.log('B sees reaction: true');
  // More emoji from the menu's +.
  await A.click('.msg .bubble:has-text("hello there")', { button: 'right' });
  await A.click('.reactbar .more');
  await A.click('.msgmenu .emojigrid button >> nth=5');
  await B.waitForFunction(() => document.querySelectorAll('.reactions button').length === 2, null, { timeout: 15000 });
  console.log('B sees second reaction: true');
  // Emoji picker in the composer, big emoji.
  await A.click('.composer button[title="Emoji"]');
  await A.click('.composer .emojitabs button[title^="Smileys"]');
  await A.click('.composer .emojigrid .emojisec:not(.stickersec) button >> nth=0');
  await A.click('.composer .emojigrid .emojisec:not(.stickersec) button >> nth=1');
  console.log('field:', await A.inputValue('.composer textarea'));
  await A.click('.composer button.send');
  await B.waitForSelector('.bubble.bigemoji', { timeout: 15000 });
  console.log('B sees big emoji: true');
  // Paste a screenshot.
  await fire(A, 'paste', 'png');
  await A.waitForSelector('.sendfiles');
  console.log('paste preview:', await A.textContent('.sendfiles .head b'));
  await A.fill('.sendfiles input', 'pasted shot');
  await A.click('.sendfiles button:has-text("Send")');
  await A.waitForSelector('.sendfiles', { state: 'detached', timeout: 20000 });
  await B.waitForSelector('.bubble:has-text("pasted shot")', { timeout: 15000 });
  console.log('B got pasted image with caption: true');
  // Drop two files.
  await fire(A, 'drop', 'png'); await fire(A, 'drop', 'png');
  await A.waitForSelector('.sendfiles');
  console.log('drop preview:', await A.textContent('.sendfiles .head b'));
  await A.click('.sendfiles button[aria-label="Cancel"]');
  // A drop with only a local path.
  const before = A.url();
  await fire(A, 'drop', 'file:///tmp/example/shot.png');
  await A.waitForSelector('.error.inline');
  console.log('local-link hint:', (await A.textContent('.error.inline')).slice(0, 60), '| field empty:', (await A.inputValue('.composer textarea')) === '', '| same page:', A.url() === before);
  console.log('PASS');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/compose-a.png' }); await B.screenshot({ path: '/tmp/e2e/compose-b.png' });
}
console.log('errors', errors);
await b.close();
