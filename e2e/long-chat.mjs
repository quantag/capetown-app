// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A long chat stays light: only its newest rows stand in the page. Older ones come while scrolling up, without the
// view jumping; a search hit or a pin far back is drawn and gone to; the place the chat was left at far back is found
// again after a reload; and back at the newest message the list is short again.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok, more = '') => { console.log(`${name}: ${!!ok}`, ok ? '' : more); if (!ok) { failed = true; console.log('FAIL ' + name); } };
const s = Date.now(), N = 400;
try {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } }), p = await ctx.newPage();
  p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${URL}/app`); await p.fill('input[type=email]', `long${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  // Saved Messages, filled without the page drawing each one: the chat is opened afterwards.
  await p.click('.convlist li.savedrow'); await p.fill('.composer textarea', 'the very first note'); await p.keyboard.press('Enter'); await p.waitForSelector('.bubble:has-text("the very first note")');
  await p.goto(`${URL}/app`); await p.waitForSelector('.sidebar');
  await p.evaluate(async (N) => { const e = window.capetown, c = [...e.conversations.values()].find((x) => x.saved && !x.hidden); for (let i = 1; i <= N; i++) await e.sendText(c.id, i === 7 ? 'a needle in the hay' : `note number ${i}`); }, N);
  await p.click('.convlist li:has-text("Saved Messages")'); await p.waitForSelector(`.bubble:has-text("note number ${N}")`);
  const drawn = () => p.locator('.messages [data-mid]').count();
  const view = () => p.evaluate(() => { const l = document.querySelector('.messages'), top = l.getBoundingClientRect().top; for (const el of l.querySelectorAll('[data-mid]')) { const r = el.getBoundingClientRect(); if (r.bottom > top + 1) return { text: el.textContent.slice(0, 40), off: Math.round(top - r.top) }; } return null; });
  const first = await drawn();
  check('a chat of 401 messages draws only its newest rows', first >= 100 && first <= 160, String(first));
  check('and stands at the newest message', await p.evaluate(() => { const l = document.querySelector('.messages'); return l.scrollHeight - l.scrollTop - l.clientHeight < 5; }));

  // Scrolling up brings older rows in, and the message under the eye stays where it is.
  // (2000 px from the top nothing is fetched yet; 600 px further up it is.)
  await p.evaluate(() => { document.querySelector('.messages').scrollTop = 2000; }); await p.waitForTimeout(400);
  const mark = await p.evaluate(() => { const l = document.querySelector('.messages'), top = l.getBoundingClientRect().top; for (const el of l.querySelectorAll('[data-mid]')) { const r = el.getBoundingClientRect(); if (r.top > top + 50) return { id: el.dataset.mid, y: Math.round(r.top - top) }; } });
  check('nothing more is drawn before the top comes near', (await drawn()) === first, String(await drawn()));
  await p.evaluate(() => { document.querySelector('.messages').scrollTop -= 600; });
  await p.waitForFunction((n) => document.querySelectorAll('.messages [data-mid]').length > n, first);
  await p.waitForTimeout(400);
  const now = await p.evaluate((id) => { const l = document.querySelector('.messages'); return Math.round(document.querySelector(`.messages [data-mid="${id}"]`).getBoundingClientRect().top - l.getBoundingClientRect().top); }, mark.id);
  check('older rows come in while scrolling up', (await drawn()) > first);
  check('the view does not jump when they come', Math.abs(now - (mark.y + 600)) <= 3, `${mark.y} + 600 -> ${now}`);
  // All the way to the first message, a screen at a time.
  for (let i = 0; i < 80 && !(await p.$('.bubble:has-text("the very first note")')); i++) { await p.evaluate(() => { document.querySelector('.messages').scrollTop = 0; }); await p.waitForTimeout(150); }
  await p.evaluate(() => { document.querySelector('.messages').scrollTop = 0; }); await p.waitForTimeout(300);
  check('the very first message is reached', await p.locator('.bubble:has-text("the very first note")').isVisible() && (await drawn()) === N + 1, String(await drawn()));

  // Back at the newest message the list is short again.
  await p.click('button.toend'); await p.waitForFunction(() => { const l = document.querySelector('.messages'); return l.scrollHeight - l.scrollTop - l.clientHeight < 5; });
  await p.waitForFunction((n) => document.querySelectorAll('.messages [data-mid]').length <= n, 160);
  check('back at the end only the newest rows stay', (await drawn()) <= 160 && await p.locator(`.bubble:has-text("note number ${N}")`).isVisible());

  // A search hit far back is drawn and gone to.
  await p.click('button[title="Search in this chat"]'); await p.fill('.findbar input', 'needle');
  await p.waitForSelector('.msg.flash:has-text("a needle in the hay")');
  check('a search hit far back is shown', await p.locator('.bubble:has-text("a needle in the hay")').isVisible());
  await p.waitForTimeout(2000);
  check('and stays in view after its highlight is gone', await p.locator('.bubble:has-text("a needle in the hay")').isVisible());
  // The chat is left there: after a reload it opens at the same place.
  const left = await view();
  await p.waitForTimeout(700);
  await p.reload(); await p.waitForSelector('.sidebar'); await p.click('.convlist li:has-text("Saved Messages")');
  await p.waitForSelector('.bubble:has-text("a needle in the hay")');
  await p.waitForTimeout(500);
  const again = await view();
  check('a chat left far back opens there again', again && left && again.text === left.text && Math.abs(again.off - left.off) <= 3 && await p.locator('.bubble:has-text("a needle in the hay")').isVisible(), JSON.stringify([left, again]));
  // Writing brings the view to the end, with the short list.
  await p.fill('.composer textarea', 'and one more'); await p.keyboard.press('Enter'); await p.waitForSelector('.bubble:has-text("and one more")');
  await p.waitForFunction(() => { const l = document.querySelector('.messages'); return l.scrollHeight - l.scrollTop - l.clientHeight < 5; });
  await p.waitForFunction((n) => document.querySelectorAll('.messages [data-mid]').length <= n, 160).catch(() => {});
  check('after writing the view is at the end with the short list', (await drawn()) <= 160 && await p.locator('.bubble:has-text("and one more")').isVisible(), String(await drawn()));
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').slice(0, 3).join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
