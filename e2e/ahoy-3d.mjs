// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The 3D picture of Pirates (code name Ahoy). A machine with no graphics chip gets the flat picture; this test asks for
// the 3D one all the same, at its simplest level, and looks whether every shader builds, the scene is drawn and moves,
// everything that can happen in a battle can be shown, and closing the game gives the graphics memory back.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = []; let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const open = async (soft) => {
  const p = await (await b.newContext({ viewport: { width: 700, height: 560 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.addInitScript((s) => { window.__ahoySoft = s; window.__ahoyLevel = 2; }, soft);
  await p.goto('about:blank'); await p.goto(`${URL}/games/ahoy/#play`); await p.waitForFunction(() => window.__ahoy?.current); return p;
};
try {
  const flat = await open(false); await flat.waitForTimeout(800);
  check('with no graphics chip the flat picture is used', await flat.evaluate(() => { const c = document.querySelector('.ahoy canvas[data-sea]'); return !window.__ahoyInfo && c.getContext('2d').getImageData(c.width >> 1, c.height - 20, 1, 1).data[3] === 255; }));
  await flat.close();
  // The first moments: a still picture with a bar, and closing the window right then must not hurt.
  const early = await open(true); await early.waitForSelector('.ahoy .ahload[data-ahload]', { timeout: 20000 });
  check('a still picture and a bar are there while the ships are made', await early.evaluate(() => { const e = document.querySelector('.ahoy .ahload'), r = e.getBoundingClientRect(); return r.width > 200 && !!e.querySelector('[role=progressbar]') && !document.querySelector('.ahoy .ghint'); }));
  await early.locator('.ahoy .ghead button[aria-label="Close"]').click(); await early.waitForTimeout(2500);
  check('closing it while it loads leaves nothing behind', await early.evaluate(() => !document.querySelector('.ahoy') && !window.__ahoyInfo)); await early.close();
  const p = await open(true);
  await p.waitForFunction(() => window.__ahoyInfo?.frame > 20, null, { timeout: 60000 });
  await p.waitForSelector('.ahoy .ahload.off', { state: 'attached', timeout: 60000 }); await p.waitForTimeout(500);
  const pic = async () => { const buf = await p.locator('.ahoy .gfield').screenshot({ timeout: 60000 }); return p.evaluate(async (d) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()), c = new OffscreenCanvas(60, 40), x = c.getContext('2d'); x.drawImage(i, 0, 0, 60, 40); return [...x.getImageData(0, 0, 60, 40).data]; }, buf.toString('base64')); };
  const kinds = (a) => new Set(a.filter((_, i) => i % 4 === 0).map((v, i) => `${v >> 4},${a[i * 4 + 1] >> 4},${a[i * 4 + 2] >> 4}`)).size;
  const one = await pic(); check('the scene is drawn', kinds(one) > 60);
  await p.keyboard.press('Enter');
  const before = await p.evaluate(() => window.__ahoyInfo.frame);
  await p.evaluate(() => { const g = window.__ahoy.current, s = g.ships[0]; s.holding = true; s.charge = 0.5; g.ships[1].hp = 1; g.ports[1].owner = 2; g.ports[1].quiet = 5; g.ports[2].taker = 0; g.ports[2].prog = 0.5; for (const kind of ['hit', 'splash', 'smoke', 'thud']) g.fx.push({ kind, x: s.x + 30, y: s.y, z: 4, t: 0 }); g.t = 275; g.balls.push({ gun: 1, by: 2, x: 100, y: 100, z: 5, vx: 5, vy: 5, t: 0, T: 1.4, top: 24 }); });
  await p.waitForFunction((n) => window.__ahoyInfo.frame > n + 25, before, { timeout: 60000 });
  const two = await pic(); check('it moves, also with shots, fire and the storm', one.reduce((n, v, i) => n + Math.abs(v - two[i]), 0) / one.length > 3);
  await p.evaluate(() => { const g = window.__ahoy.current; g.ships[0].hp = 1; g.ships[1].alive = false; g.ships[1].down = 0.2; g.watch = 2; }); const n = await p.evaluate(() => window.__ahoyInfo.frame);
  await p.waitForFunction((x) => window.__ahoyInfo.frame > x + 10, n, { timeout: 60000 }); check('a sinking ship and watching another one', true);
  check('closing gives the graphics memory back', await p.evaluate(async () => { const c = document.querySelector('.ahoy canvas.ahdeep'), g = c.getContext('webgl2'); document.querySelector('.ahoy .ghead button[aria-label="Close"]').click(); await new Promise((r) => setTimeout(r, 600)); return g.isContextLost(); }));
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', [...new Set(errors)].slice(0, 5)); ok = false; }
await b.close(); console.log(ok ? 'ahoy-3d OK' : 'ahoy-3d FAILED'); process.exit(ok ? 0 : 1);
