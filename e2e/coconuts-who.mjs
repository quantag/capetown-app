// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The second character of Coconuts: offered only when the date of birth on my own profile says 18 or more, kept with
// the game, and gone at once with the date. Nobody else sees a sign of it. Same rules, same numbers.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
p.setDefaultTimeout(20000);
p.on('pageerror', (e) => errors.push(e.message));
const shot = (name) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${name}.png` }) : null);
const asked = []; p.on('request', (r) => { if (/coconuts\/beer/.test(r.url()) && !/import/.test(r.url())) asked.push(r.url()); });
const open = async () => {
  if (!(await p.$('.apps'))) { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]'); await p.click('button[name=sub-all]'); await p.waitForSelector('.apps'); }
  await p.click('.apps .g-coconuts'); await p.waitForSelector('.coconuts canvas');
  const rules = await p.waitForSelector('button[name=rules-ok]', { timeout: 1500 }).catch(() => null); if (rules) await rules.click();
};
const close = async () => { await p.click('.coconuts button[aria-label="Close"]'); await p.waitForSelector('.coconuts', { state: 'detached' }); };
const birth = (v) => p.evaluate((x) => capetown.setBirth(x, 'me'), v);
const offered = async () => !!(await p.$('.coconuts .cnwho')), her = async () => !!(await p.$('.coconuts canvas[data-who=beer]'));
const day = (years, more) => { const d = new Date(); d.setFullYear(d.getFullYear() - years); d.setDate(d.getDate() + more); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const set = (s) => p.evaluate((s) => { Object.assign(window.__coconuts.current, { halt: 0, next: 50 }, s); }, s);

try {
  await p.goto(URL); await p.fill('input[type=email]', `cw${Date.now()}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  await open();
  check('no date of birth: no choice', !(await offered()));
  await close(); await birth(day(18, 1)); await open();
  check('18 tomorrow: no choice', !(await offered()));
  await close(); await birth('--05-14'); await open();
  check('a date without a year: no choice', !(await offered()));
  check('and her pictures were never asked for', asked.length === 0);
  await close(); await birth(day(18, 0)); await open();
  check('18 today: the choice is there, the monkey is chosen', (await offered()) && !(await her()));
  await p.click('.coconuts button[name=cn-who-beer]'); await p.waitForTimeout(900); await shot('who');
  check('the other character is chosen, the game still waits', (await her()) && /Beer Catch/.test(await p.textContent('.coconuts')) && (await p.getAttribute('.coconuts', 'data-coconuts')) === 'paused');
  check('the choice fits on the field', await p.evaluate(() => { const a = document.querySelector('.cnwho').getBoundingClientRect(), f = document.querySelector('.coconuts canvas').getBoundingClientRect(); return a.left >= f.left && a.right <= f.right && a.bottom <= f.bottom && a.top > document.querySelector('.coconuts .ghint').getBoundingClientRect().bottom; }));
  await p.click('.coconuts button[name=cn-pause]'); await set({ at: 0, score: 6, laid: 9, nuts: [{ c: 0, p: 0.95, off: 0 }, { c: 2, p: 0.4, off: 0 }, { c: 3, p: 0.2, off: 0 }] });
  await p.waitForFunction(() => document.querySelector('.coconuts [data-score]').textContent === '7');
  check('while a game runs the choice is away, a catch counts the same', !(await offered())); await shot('catch');
  await set({ at: 0, nuts: [{ c: 1, p: 0.95, off: 0 }, { c: 2, p: 0.6, off: 0 }] }); await p.waitForSelector('.coconuts[data-left="4"]'); await p.waitForTimeout(600); await shot('cry');
  check('a miss costs a heart, and the window says NOOO!!', /NOOO!!/.test(await p.textContent('.coconuts [data-cnnote]')));
  await set({ next: 0.9, nuts: [] }); await p.click('.coconuts button[name=cn-pause]'); await p.waitForTimeout(300); await close(); await open();
  const again = [await her(), await p.textContent('.coconuts [data-score]')];
  check(`the choice and the game are kept (${again.join()})`, again.join() === 'true,7');
  await p.click('.coconuts button[name=cn-pause]'); await set({ score: 55, laid: 70, lost: 5, at: 0, nuts: [{ c: 2, p: 0.95, off: 0 }] });
  await p.waitForSelector('.coconuts[data-coconuts=dance]'); await p.waitForTimeout(2700); await shot('dance');
  await p.waitForSelector('.coconuts[data-coconuts=over]', { timeout: 15000 });
  check('after her dance the bottles are counted', /55 bottles caught/.test(await p.textContent('.coconuts .gover'))); await shot('over');
  await close(); await birth(null); await open();
  check('with the date gone she is gone too, though the choice was kept', !(await offered()) && !(await her()) && !/Beer|bottle/.test(await p.textContent('.coconuts')));
  await close(); await birth('1990-05-14'); await open();
  check('and with the date she is back', await her());
  await p.click('.coconuts button[name=cn-who-monkey]'); await p.waitForTimeout(300); await close(); await open();
  check('back to the monkey, also kept', (await offered()) && !(await her()));
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'coconuts-who OK' : 'coconuts-who FAILED');
process.exit(ok ? 0 : 1);
