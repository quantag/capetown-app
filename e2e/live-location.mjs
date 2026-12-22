// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Live location: the position in the chat follows the sender, only the sender can move or end it, Stop ends it.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
// Contrast of the text of an element against its own background (WCAG ratio).
const contrast = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel); if (!el) return 0;
  const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = (c) => { const [r, g, bl] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  let bg = el; while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bg).backgroundColor)) bg = bg.parentElement;
  const a = lum(getComputedStyle(el).color), c = lum(getComputedStyle(bg ?? document.body).backgroundColor);
  return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
}, sel);
try {
  const A = await mk(`ta${s}@x.com`), B = await mk(`tb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `tb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `tb${s}`);
  await A.fill('.composer textarea', 'hello there'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hi, nice to see you'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg:not(.mine) .bubble');

  await A.context().grantPermissions(['geolocation']); await A.context().setGeolocation({ latitude: 10.5, longitude: 20.25, accuracy: 12 });
  const card = (p) => p.evaluate(() => { const c = [...document.querySelectorAll('.card2.place[data-live]')].pop(); return c ? { live: c.dataset.live, text: c.textContent } : null; });
  await A.click('button[title="Attach"]'); await A.click('.composer button:has-text("Location")');
  await A.waitForSelector('button[name=live-0]');
  check('the choice says it works only while the app is open', /only while CapeTown stays open/.test(await A.textContent('.modal.confirm')));
  await A.click('button[name=live-0]');
  await A.waitForSelector('.card2.place[data-live=on]'); await B.waitForSelector('.card2.place[data-live=on]');
  check('the other side sees the first position', (await card(B)).text.includes('10.50000, 20.25000'));
  check('the sender sees a bar with Stop', !!(await A.$('[data-livebar] button[name=livestopbar]')));
  check('the other side has no Stop', !(await B.$('button[name=livestop]')));
  check('a bar with Stop above the chat list and a mark on the chat', !!(await A.$('[data-liveside] button[name=livestopall]')) && !!(await A.$('.convlist [data-livemark]')));
  const id = await A.evaluate(() => [...window.capetown.liveShares.keys()][0]);
  const convB = await B.evaluate(() => [...window.capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.saved && !c.hidden).id);
  // Somebody else cannot move or end it.
  await B.evaluate(([c, id]) => window.capetown.sendWire(c, { t: 'loc', target: id, lat: 1, lon: 1, at: Date.now() + 1000 }), [convB, id]);
  await B.evaluate(([c, id]) => window.capetown.sendWire(c, { t: 'loc', target: id, at: Date.now(), stop: true }), [convB, id]);
  await A.waitForTimeout(1500);
  check('a position from someone else is ignored', (await card(A)).text.includes('10.50000, 20.25000') && (await card(A)).live === 'on');
  // Moving: the next position replaces the first one.
  await A.context().setGeolocation({ latitude: 10.6, longitude: 20.35, accuracy: 9 });
  await B.waitForFunction(() => [...document.querySelectorAll('.card2.place[data-live]')].pop()?.textContent.includes('10.60000, 20.35000'), null, { timeout: 30000 });
  check('the position follows the sender', true);
  check('still one message, no trail', (await B.$$('.card2.place')).length === 1);
  check('a new position counts as nothing unread', await B.evaluate(() => [...window.capetown.conversations.values()].every((c) => !c.unread)));
  check('chat list says Live location', /Live location/.test(await B.textContent('.convlist li:not(.savedrow)')));
  await A.click('button[name=livestopbar]');
  await B.waitForSelector('.card2.place[data-live=ended]');
  check('Stop ends it for the other side', /Live location ended/.test((await card(B)).text));
  check('nothing is shared after Stop', await A.evaluate(() => window.capetown.liveShares.size === 0) && !(await A.$('[data-livebar]')));
  await A.context().setGeolocation({ latitude: 11, longitude: 21, accuracy: 9 }); await A.waitForTimeout(3000);
  check('no position goes out after Stop', (await card(B)).text.includes('10.60000, 20.35000'));
  // Deleting the card ends the sharing: nothing more goes out.
  await A.click('button[title="Attach"]'); await A.click('.composer button:has-text("Location")');
  await A.click('button[name=live-2]');
  await B.waitForFunction(() => document.querySelectorAll('.card2.place[data-live=on]').length === 1);
  const id2 = await A.evaluate(() => [...window.capetown.liveShares.keys()][0]);
  await A.evaluate((id) => window.capetown.deleteMessageFor(id, false), id2);
  await B.waitForFunction(() => document.querySelectorAll('.card2.place[data-live=on]').length === 0, null, { timeout: 15000 });
  check('deleting the card on my side ends it for the others', true);
  check('and nothing is shared any more', await A.evaluate(() => window.capetown.liveShares.size === 0) && !(await A.$('[data-liveside]')));
  // A share that was running when the app closed is ended at the next start.
  await A.click('button[title="Attach"]'); await A.click('.composer button:has-text("Location")'); await A.click('button[name=live-1]');
  await B.waitForFunction(() => document.querySelectorAll('.card2.place[data-live=on]').length === 1);
  await A.reload(); await A.waitForSelector('.sidebar');
  await B.waitForFunction(() => document.querySelectorAll('.card2.place[data-live=on]').length === 0, null, { timeout: 30000 });
  check('closing the app ends the sharing', true);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/live-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
