// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Games on a phone held sideways: the field takes the height of the screen, and the name, the numbers and the buttons
// stand beside it, all on the screen and none over the field or over each other. On a small phone, on a larger one,
// and on one whose camera takes a strip at each side. Needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const GAMES = ['chess', 'checkers', 'reversi', 'doubles', 'mines', 'bricks', 'sudoku', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'solitaire', 'python', 'crates', 'salvo', 'rooftops', 'cellars', 'rotors', 'pit'];
// These have a picture wider than the middle of a small screen: there it is the width that is used up.
const WIDE = ['salvo', 'rooftops', 'cellars', 'rotors', 'solitaire'];
const SIZES = [['small phone', 667, 331, 0], ['phone', 844, 340, 0], ['phone with a camera strip', 844, 369, 47]];
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };

const look = (strip) => {
  const m = document.querySelector('.gamemodal'), seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const box = (e) => { const r = e.getBoundingClientRect(); return { n: e.getAttribute('name') || e.getAttribute('aria-label') || e.className || e.tagName, l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const over = (x, y) => Math.min(x.r, y.r) - Math.max(x.l, y.l) > 1 && Math.min(x.b, y.b) - Math.max(x.t, y.t) > 1;
  const field = box(m.querySelector('.gfield, .garea > .board, .dblboard, .mfboard, .sdkboard, .fvboard, .solarea'));
  const inField = (e) => e.closest('.garea, .solroom');
  const parts = [...m.querySelectorAll('button, a, .gstat, .glives, .gstatus, .gtitle, .gamestatus, .taken, .revcount, .clstick')].filter((e) => seen(e) && !inField(e) && getComputedStyle(e).visibility !== 'hidden');
  const wrong = [];
  for (const e of parts) {
    const x = box(e);
    if (x.l < strip - 1 || x.r > innerWidth - strip + 1 || x.t < -1 || x.b > innerHeight + 1) wrong.push(`${x.n} leaves the screen`);
    if (over(x, field)) wrong.push(`${x.n} lies over the field`);
    for (const f of parts) if (f !== e && !e.contains(f) && !f.contains(e) && over(x, box(f))) wrong.push(`${x.n} lies over ${box(f).n}`);
    if (e.tagName === 'BUTTON' && [...e.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1 && getComputedStyle(s).overflow === 'hidden')) wrong.push(`${x.n} is cut`);
  }
  return { high: (field.b - field.t) / innerHeight, wide: (field.r - field.l) / innerWidth, inside: field.t >= 0 && field.b <= innerHeight + 1, wrong };
};

async function one([name, width, height, strip], id) {
  const ctx = await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${id}: ${e.message}`));
  if (strip) await (await ctx.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: strip, right: strip, bottom: 21 } });
  await p.goto(`${URL}/games/${id}/#play`);
  await p.waitForSelector(`.gamemodal.${id} .gameacts`, { timeout: 60000 });
  await p.waitForFunction(() => document.querySelector('.gside > .body') && getComputedStyle(document.querySelector('.gside > .body')).display === 'grid');
  await p.waitForTimeout(400);
  const said = [];
  const r = await p.evaluate(look, strip);
  if (!r.inside || !(r.high > (strip ? 0.85 : 0.92) || (WIDE.includes(id) && r.high > 0.65 && r.wide > 0.44))) said.push(`the field has ${Math.round(r.high * 100)}% of the height, ${Math.round(r.wide * 100)}% of the width`);
  said.push(...r.wrong);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${id}-${width}-${strip}.png` });
  await ctx.close();
  if (said.length) console.log(`  ${id}, ${name}: ${[...new Set(said)].join('; ')}`);
  return !said.length;
}

try {
  for (const size of SIZES) {
    const left = [...GAMES], good = [];
    await Promise.all(Array.from({ length: 4 }, async () => { while (left.length) good.push(await one(size, left.shift())); }));
    check(`${size[0]} (${size[1]}x${size[2]}): ${GAMES.length} games with everything beside the field`, good.length === GAMES.length && good.every(Boolean));
  }

  // Bricks, turned round in the middle of a game: the same game goes on, in both directions.
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${URL}/games/bricks/#play`);
  const field = p.locator('.bricks .gfield canvas');
  await field.tap();
  await p.waitForSelector('.bricks[data-bricks=play]');
  await p.click('[name=brk-pause]');
  await p.setViewportSize({ width: 844, height: 340 });
  await p.waitForTimeout(300);
  const side = await p.evaluate(look, 0);
  check('Bricks turned to the side: paused, the field as high as the screen', side.high > 0.92 && !side.wrong.length && (await p.getAttribute('.bricks', 'data-bricks')) === 'paused');
  await p.click('[name=brk-pause]');
  await p.waitForSelector('.bricks[data-bricks=play]');
  check('Bricks goes on with a press on the button at the side', true);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  const up = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return r('.brktop').bottom <= r('.gfield').top && r('.gfield').bottom <= r('.gameacts').top; });
  check('upright again: the numbers over the field, the buttons under it', up);
  await ctx.close();
} catch (e) { ok = false; console.log('FAILED', e); }
check('no page errors', !errors.length); for (const e of errors) console.log(e);
await b.close();
process.exit(ok ? 0 : 1);
