// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The button beside the X of a tool's window: the window fills the whole browser window and goes back. Every tool has
// it, each keeps its own choice, also after a reload, and on a phone there is none. That the choice reaches the
// person's other devices is in settings-transfer.mjs.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.FULL_SHOTS;
const b = await chromium.launch(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
// PC is for whoever has a machine, VR has the button once a room is open, Pocket Synth is a drawn device of a fixed size, Share-IT is a link.
const TOOLS = ['calendar', 'contacts', 'tasks', 'mail', 'weather', 'cars', 'food', 'astro', 'sheet', 'math', 'docs', 'slides', 'pdf', 'multiai', 'code', 'boomedit', 'ebook', 'photo', 'videoedit', 'stickers', 'convert', 'tuner', 'dj', 'translate', 'money', 'disk', 'fm', 'market', 'vault', 'vpn', 'monitor', 'projects', 'ssh', 'db', 'git', 'tester'];
const W = 1600, H = 900;
const BUTTON = '.backdrop > .modal button[name=tool-full]';

try {
  const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
  p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', `full${Date.now()}\x40x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  const open = async (t) => { await p.goto(`${URL}/apps/tools/${t}/`); await p.waitForSelector(BUTTON); };
  const box = () => p.$eval(BUTTON, (x) => { const r = x.closest('.modal').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); });
  // Mail asks for the first mailbox in a window over its own; the button below it is pressed all the same.
  const press = () => p.$eval(BUTTON, (x) => x.click());
  const all = `0,0,${W},${H}`, kept = () => p.evaluate(() => localStorage.getItem('capetown.full'));
  for (const t of TOOLS) {
    try {
      await open(t);
      const small = await box();
      await press(); const big = await box();
      const inside = await p.$eval(BUTTON, (x) => { const m = x.closest('.modal'); return m.scrollWidth <= m.clientWidth + 1 && m.scrollHeight <= m.clientHeight + 1; });
      if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/${t}.png` }); }
      check(`${t}: fills the window, nothing sticks out, and goes back`, small !== all && big === all && inside && (await kept()) === t, `${small} / ${big} / ${inside} / ${await kept()}`);
      await press(); const back = await box();
      if (back !== small || (await kept()) !== null) check(`${t}: is as before`, false, `${small} / ${back} / ${await kept()}`);
    } catch (e) { check(`${t}: opens with the button`, false, e.message.split('\n')[0]); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${t}-fault.png` }); }
  }
  await open('mail'); await press(); check('the button says what it does next', (await p.getAttribute(BUTTON, 'aria-label')) === 'Make the window smaller' && (await p.getAttribute(BUTTON, 'aria-pressed')) === 'true');
  await open('mail'); check('Mail opens as it was left', (await box()) === all);
  await open('weather'); check('another tool keeps its own choice', (await box()) !== all);
  await press(); check('both are kept', (await kept()) === 'mail weather', await kept());
  await p.setViewportSize({ width: 390, height: 844 });
  check('on a phone there is no button', !(await p.isVisible(BUTTON)));
} catch (e) { errors.push(e.message); }
check('no errors in the page', errors.length === 0, errors.join(' | '));
await b.close();
process.exit(ok ? 0 : 1);
