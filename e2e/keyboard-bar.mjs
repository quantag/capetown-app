// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// On an iPhone a field lets go of the focus when the keyboard goes down, or the phone's own bar stays over it. There is
// no real keyboard here: the test sets the visible height itself.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const open = async (device) => {
  const c = await b.newContext({ ...devices[device], defaultBrowserType: undefined });
  await c.addInitScript(() => {
    const real = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height').get;
    window.kb = 0;
    Object.defineProperty(VisualViewport.prototype, 'height', { get() { return real.call(this) - window.kb; } });
    window.keyboard = (px) => { window.kb = px; window.visualViewport.dispatchEvent(new Event('resize')); };
  });
  const p = await c.newPage();
  await p.goto(URL);
  await p.waitForFunction(() => document.getElementById('root')?.childElementCount);
  await p.evaluate(() => { for (const id of ['t1', 't2']) { const t = document.createElement('textarea'); t.id = id; document.body.append(t); } });
  return p;
};
const focused = (p) => p.evaluate(() => document.activeElement.id);
const keyboard = (p, px) => p.evaluate((n) => window.keyboard(n), px);
const p = await open('iPhone 13');
await p.focus('#t1');
await p.evaluate(() => { document.getElementById('t1').value = 'half a mess'; });
await p.waitForTimeout(800);
check('a field keeps the focus before the keyboard is up', (await focused(p)) === 't1');
await keyboard(p, 330); await p.waitForTimeout(800);
check('and while it is up', (await focused(p)) === 't1');
await keyboard(p, 0); await p.waitForTimeout(100); await p.focus('#t2'); await keyboard(p, 330); await p.waitForTimeout(800);
check('a short dip between two fields changes nothing', (await focused(p)) === 't2');
await p.focus('#t1');
await keyboard(p, 0); await p.waitForTimeout(800);
check('the keyboard goes down: the field lets go', (await focused(p)) === '');
check('the text stays', (await p.inputValue('#t1')) === 'half a mess');
await p.focus('#t1'); await keyboard(p, 330); await p.waitForTimeout(800);
check('the field can be typed in again', (await focused(p)) === 't1');
const a = await open('Pixel 5');
await a.focus('#t1'); await keyboard(a, 330); await keyboard(a, 0); await a.waitForTimeout(800);
check('other phones are left alone', (await focused(a)) === 't1');
await b.close();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
