// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The look of Volleyball: a player whose own date of birth says 18 or more may choose between the pixel beach and the
// painted one, in a match against the computer; nobody else sees that there is a choice, whatever is kept on the
// device. The choice is kept, and the match itself is the same in both.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.VOLLEY_SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const shot = (p, name) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${name}.png` }) : null);
const born = (years, days = 0) => { const d = new Date(); d.setFullYear(d.getFullYear() - years); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
try {
  const asked = [];
  const enter = async (email, opts, apps) => {
    const p = await (await b.newContext({ deviceScaleFactor: SHOTS ? 2 : 1, ...opts })).newPage();
    p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); p.on('request', (r) => { if (/volleyBeach|volley\/beach/.test(r.url())) asked.push(r.url()); });
    await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
    await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
    await apps(p); await p.click('button[name=appsearchopen]'); await p.fill('input[name=appsearch]', 'volley');
    return p;
  };
  const p = await enter(`vl${Date.now()}@x.com`, { viewport: { width: 1280, height: 900 } }, async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); });
  const play = async (q = p) => { await q.click('.appsfound button[name=app-volley]'); await q.waitForSelector('.volley canvas'); await q.waitForFunction(() => window.__volley?.current); };
  const shut = async () => { await p.click('.gamemodal.volley .ghead button[aria-label=Close]'); await p.waitForSelector('.volley', { state: 'detached' }); };
  const look = () => p.getAttribute('.gamemodal.volley', 'data-look'), choice = () => p.locator('.vblooks').count();
  const kept = (v) => p.evaluate(async (v) => { const s = await import('/src/lib/storage.ts'); if (v) await s.secureSet('volley', { ...(await s.secureGet('volley')), look: v }); return (await s.secureGet('volley'))?.look; }, v);
  // Pixel art has one colour in each square; the painted beach has the brown of the post's wood right of the middle of the court.
  const painted = () => p.waitForFunction(() => { const cv = document.querySelector('.volley canvas'), d = cv.getContext('2d').getImageData(cv.width * 0.05, cv.height * 0.9, 60, 1).data, seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`); return seen.size > 35; }, null, { timeout: 8000 }).then(() => true, () => false);

  await play();
  check('no date of birth: no choice, the look as always', (await choice()) === 0 && (await look()) === 'classic');
  await shut();
  for (const [what, date] of [['a date without its year', '--05-14'], ['17 years', born(18, 2)]]) {
    await p.evaluate((d) => capetown.setBirth(d, 'me'), date); await kept('beach'); await play();
    check(`${what}: no choice, though the painted look is kept on the device`, (await choice()) === 0 && (await look()) === 'classic'); await shut();
  }
  check('nothing of the painted look was downloaded so far', asked.length === 0);

  await kept('classic'); await p.evaluate((d) => capetown.setBirth(d, 'me'), born(18)); await play();
  check('18 today: the choice is there, the look as always at first', (await choice()) === 1 && (await look()) === 'classic' && asked.length === 0);
  await p.keyboard.press('KeyD'); await p.waitForFunction(() => document.querySelector('.volley').dataset.volley === 'play');
  await p.evaluate(() => { window.__volley.current.score = [3, 2]; });
  await p.click('button[name=vb-look-beach]');
  check('Beach is painted', (await look()) === 'beach' && await painted());
  check('and the match goes on where it was', await p.evaluate(() => { const g = window.__volley.current; return g.phase === 'play' && g.score[0] + g.score[1] >= 5; }));
  check('the choice is kept', (await p.waitForFunction(async () => (await (await import('/src/lib/storage.ts')).secureGet('volley'))?.look === 'beach').then(() => true, () => false)));
  // A whole match in it, the computer on both sides: every pose is drawn.
  await p.evaluate(() => { window.__volleyPilot = 'medium'; }); await p.waitForTimeout(3500); await shot(p, 'beach-desktop');
  await p.evaluate(() => { window.__volleyPilot = undefined; const g = window.__volley.current; g.score = [10, 4]; g.t = 100; g.stage = 'rally'; g.players[1].x = 370; Object.assign(g.ball, { x: 270, y: 225, vx: 0, vy: 50 }); });
  await p.waitForSelector('.volley .gover'); await p.waitForTimeout(400); await shot(p, 'beach-over');
  await shut(); await play();
  check('the next time it opens in it', (await look()) === 'beach' && await painted());
  await p.click('button[name=vb-look-classic]'); await p.waitForTimeout(200);
  check('Classic is back at a press', (await look()) === 'classic' && !(await p.evaluate(() => { const cv = document.querySelector('.volley canvas'), d = cv.getContext('2d').getImageData(cv.width * 0.05, cv.height * 0.9, 60, 1).data, seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`); return seen.size > 35; })));
  // On a phone, held upright and on its side.
  const q = await enter(`vp${Date.now()}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, (q) => q.click('.tabbar button:has-text("Apps")'));
  await q.evaluate(() => capetown.setBirth('1990-05-14', 'me')); await play(q); await q.click('button[name=vb-look-beach]');
  for (const [name, vp] of [['upright', { width: 390, height: 844 }], ['sideways', { width: 844, height: 390 }]]) {
    await q.setViewportSize(vp); await q.waitForTimeout(400); await shot(q, `beach-${name}`);
    const box = await q.locator('.vblooks').boundingBox(), over = await q.evaluate(() => { const r = (e) => e.getBoundingClientRect(), a = r(document.querySelector('.vblooks')); return ['.vblevels:not(.vblooks)', '.vbstats', '.vbpeople', '.ghead', '.vbpad', '.vbjump'].filter((s) => { const e = document.querySelector(`.volley ${s}`) ?? document.querySelector(`.volley > ${s}`); if (!e) return false; const q = r(e); return q.width && q.left < a.right - 1 && q.right > a.left + 1 && q.top < a.bottom - 1 && q.bottom > a.top + 1; }); });
    check(`${name}: the choice is on the screen and covers nothing (${over})`, box && box.x >= 0 && box.x + box.width <= vp.width + 1 && box.y >= 0 && box.y + box.height <= vp.height && !over.length);
  }
  check('no errors on the page', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
} catch (e) { console.log(e); ok = false; }
await b.close();
console.log(ok ? 'volley-look OK' : 'volley-look FAILED');
process.exit(ok ? 0 : 1);
