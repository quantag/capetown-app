// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Video call with several people: the layout for 2 to 12 tiles (arithmetic), then a real call with four browsers:
// grid, one person large with the others in a strip, the small own window with three people, upright and sideways.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
async function user(email) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1000, height: 700 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.fill('input[type=email]', email);
  await page.click('text=Sign in'); await page.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await page.$('.welcome')) await page.click('.welcome button:has-text("Continue")');
  await page.waitForSelector('.sidebar', { timeout: 15000 });
  return page;
}
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mails = ['a', 'b', 'c', 'd'].map((x) => `gv${x}${s}@x.com`);
const [A, B, C, D] = [await user(mails[0]), await user(mails[1]), await user(mails[2]), await user(mails[3])];
const cells = (p) => p.$$eval('.callscreen .pagegrid .cell', (l) => l.map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
const settle = (p, n) => p.waitForFunction((n) => document.querySelectorAll('.callscreen .pagegrid .cell').length === n && [...document.querySelectorAll('.callscreen .pagegrid .tile video')].filter((v) => v.videoWidth > 0).length === n, n, { timeout: 40000 });
try {
  // The arithmetic, for every size.
  const table = await A.evaluate(async () => {
    const { gridFor, pageSize, arrange } = await import('/src/lib/callLayout.ts');
    const out = { bad: [], rows: {} };
    for (const portrait of [true, false]) for (let n = 1; n <= 12; n++) {
      const shown = Math.min(n, pageSize(portrait, true)), g = gridFor(shown, portrait);
      out.rows[`${portrait ? 'upright' : 'sideways'} ${n}`] = `${g.cols}x${g.rows}`;
      if (g.cols * g.rows < shown || g.cols * (g.rows - 1) >= shown || (portrait && g.cols > 2)) out.bad.push([portrait, n]);
    }
    const last = new Map();
    const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
    let order = arrange([], ids, [], last, 8, 1000);
    const before = order.slice(0, 8).join();
    order = arrange(order, ids, ['p3'], last, 8, 2000);
    out.steady = order.slice(0, 8).join() === before;
    order = arrange(order, ids, ['p10'], last, 8, 3000, ['p0']);
    out.promoted = order.indexOf('p10') < 8 && order.indexOf('p0') === 0 && order.indexOf('p3') < 8 && order.length === 12 && new Set(order).size === 12;
    order = arrange(order, ids.filter((x) => x !== 'p5'), [], last, 8, 4000);
    out.left = !order.includes('p5') && order.length === 11;
    return out;
  });
  check('every number of tiles from 1 to 12 gets a grid that fits, both ways', table.bad.length === 0);
  console.log('  upright 3..8:', [3, 4, 5, 6, 7, 8].map((n) => table.rows[`upright ${n}`]).join(' '), '| sideways 3..9:', [3, 4, 5, 6, 7, 8, 9].map((n) => table.rows[`sideways ${n}`]).join(' '));
  check('someone speaking on the first page moves nobody', table.steady);
  check('someone speaking on a later page comes to the first, in place of the quietest', table.promoted);
  check('someone leaving closes the gap', table.left);

  // A real call with four.
  const conv = await A.evaluate(async (mails) => {
    const ids = [];
    for (const m of mails) ids.push((await capetown.lookupUser(m)).id);
    return capetown.createConversation('group', ids, 'Layout crew');
  }, mails.slice(1));
  await A.click('.convlist li:has-text("Layout crew")');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Layout crew'));
  await A.click('button[title="Video call"]');
  await A.waitForSelector('.callscreen', { timeout: 20000 });
  for (const P of [B, C, D]) { await P.waitForSelector('.incoming', { timeout: 40000 }); await P.click('.incoming button:has-text("Answer")'); await P.waitForSelector('.callscreen', { timeout: 20000 }); }
  await settle(A, 4);
  let c = await cells(A);
  check('four people sideways: two by two, filling the screen', c.every(([w, h]) => Math.abs(w - 500) <= 2 && Math.abs(h - 350) <= 2));
  check('every tile carries a name', (await A.$$eval('.pagegrid .tile .name', (l) => l.map((e) => e.textContent))).length === 4);
  await A.screenshot({ path: '/tmp/e2e/group-video-4.png' });
  await A.setViewportSize({ width: 390, height: 800 }); await A.waitForTimeout(500);
  c = await cells(A);
  check('four people upright: two by two', c.every(([w, h]) => Math.abs(w - 195) <= 2 && Math.abs(h - 400) <= 2));
  await A.screenshot({ path: '/tmp/e2e/group-video-4-upright.png' });

  // Tap a tile: that person large, the others in a strip; tap again: back.
  await A.click('.pagegrid .cell >> nth=1');
  await A.waitForSelector('.many.spot .spotmain .tile.full');
  check('a tapped tile goes large, the other three wait in a strip', (await A.$$('.strip .stripitem')).length === 3);
  const main = await A.$eval('.spotmain', (e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
  check('the large picture takes most of the screen', main[0] === 390 && main[1] > 480);
  await A.screenshot({ path: '/tmp/e2e/group-video-spot.png' });
  await A.click('.spotmain');
  await A.waitForSelector('.pagegrid');
  check('a tap on the large picture goes back to the grid', (await A.$$('.pagegrid .cell')).length === 4);

  // A muted person is marked.
  await B.click('.panel button[title="Mute"]');
  await A.waitForSelector('.pagegrid .tile .mutedmark', { timeout: 15000 });
  check('a muted person is marked on their tile', (await A.$$('.pagegrid .tile .mutedmark')).length === 1);

  // One leaves: three in the call, the two others share the screen and I am in the small window.
  await D.click('.panel button[title="End"]');
  await settle(A, 2);
  await A.waitForTimeout(600);
  c = await cells(A);
  check('three people upright: the two others in halves', c.every(([w, h]) => Math.abs(w - 390) <= 2 && Math.abs(h - 400) <= 2));
  check('and I am in the small window', (await A.$$('.many .pip .tile video')).length === 1);
  await A.setViewportSize({ width: 1000, height: 700 }); await A.waitForTimeout(500);
  c = await cells(A);
  check('three people sideways: side by side', c.every(([w, h]) => Math.abs(w - 500) <= 2 && Math.abs(h - 700) <= 2));
  await A.screenshot({ path: '/tmp/e2e/group-video-3.png' });
  check('everyone is still heard and seen by the others', (await C.$$('.callscreen .tile video')).length === 3);
  console.log(ok && !errors.length ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/group-video-fail.png' });
}
console.log('errors:', errors.slice(0, 10));
await browser.close();
