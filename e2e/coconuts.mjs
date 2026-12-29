// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Coconuts, the catching game: the rules (what a miss costs, the crab, hearts that come back, the resting palm, the
// pace), a simple player of its own, the keys on a computer (also on a Russian layout), taps and buttons on a phone,
// pause, the two numbers of palms with a game each, what is kept on the device, the sounds and the picture.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/coconuts';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/coconuts/#play`); await p.waitForSelector('.coconuts canvas');
  return p;
};
const attr = (p, a) => p.getAttribute('.coconuts', `data-${a}`);
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
const num = (p, what) => p.evaluate((w) => Number(document.querySelector(`.coconuts [data-${w}]`).textContent), what);
// The running game, as the page holds it (only in development). `next` far away: no new coconut disturbs the scene.
const set = (p, s) => p.evaluate((s) => { Object.assign(window.__coconuts.current, { halt: 0, next: 50 }, s); }, s);
const at = (p) => p.evaluate(() => window.__coconuts.current.at);

try {
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/coconuts.ts');
    const lcg = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
    const quiet = (o) => Object.assign(m.newGame('4'), { next: 50 }, o);
    const go = (g, sec, rnd = lcg(1)) => { const w = m.nothing(), all = { caught: 0, miss: [], gift: false, over: false }; for (let t = 0; t < sec && g.phase === 'play'; t += m.STEP) { const w = m.nothing(); m.step(g, m.STEP, rnd, w); all.caught += w.caught; if (w.miss) all.miss.push(w.miss); all.gift ||= w.gift; all.over ||= w.over; } return all; };
    const near = (c) => [{ c, p: 0.99, off: 0 }];
    const hit = quiet({ at: 2, nuts: near(2) }), h = go(hit, 0.3);
    const miss = quiet({ at: 0, nuts: near(2) }), ms = go(miss, 0.3);
    const crab = quiet({ at: 0, nuts: near(3), crab: 5 }), cr = go(crab, 0.3);
    // A moment too late is still in time.
    const late = quiet({ at: 0, nuts: near(2) }); while (late.nuts[0].p < 1) m.step(late, m.STEP, lcg(1), m.nothing()); go(late, m.GRACE * 0.6); late.at = 2; const la = go(late, 0.1);
    // After a miss everything stands still for a moment.
    const halt = quiet({ at: 0, nuts: [...near(2), { c: 1, p: 0.3, off: 0 }] }); go(halt, 0.3); const p1 = halt.nuts[0].p; go(halt, m.HALT * 0.5); const still = halt.nuts[0].p === p1; go(halt, m.HALT); const goes = halt.nuts[0].p > p1;
    const last = quiet({ at: 0, lost: 4, nuts: near(2) }), l = go(last, 0.3);
    const gift = quiet({ at: 2, score: 199, lost: 5, nuts: near(2) }), gi = go(gift, 0.3);
    // A player that always goes to the coconut furthest down never misses; the pace rises on the way.
    const bot = (mode, seed, n) => { const g = m.newGame(mode), rnd = lcg(seed), seen = [], rests = new Set(); let crabs = 0, was = 0, most = 0, bad = false, closest = 9, lastAt = 0, t = 0;
      while (g.score < n && g.phase === 'play' && t < 4000) { const a = g.nuts.reduce((x, y) => (!x || y.p + y.off > x.p + x.off ? y : x), null); if (a) g.at = a.c; const w = m.nothing(); m.step(g, m.STEP, rnd, w); t += m.STEP; if (w.caught) { closest = Math.min(closest, t - lastAt); lastAt = t; } if (w.started) { seen.push(g.last); if (g.last === rests.now) bad = true; rests.add(m.restOf(g)); most = Math.max(most, g.row); } if (g.crab && !was) crabs++; was = g.crab; if (w.miss) bad = true; }
      return { score: g.score, lost: g.lost, seen, rests: [...rests].sort().join(), crabs, most, bad, closest, t }; };
    const three = bot('3', 5, 700), four = bot('4', 6, 700);
    // The same seed: the same palms, whatever the player does.
    const row = (seed, play) => { const g = m.newGame('4'), rnd = lcg(seed), out = []; while (out.length < 7 && g.phase === 'play') { if (play && g.nuts.length) g.at = g.nuts[0].c; const w = m.nothing(); m.step(g, m.STEP, rnd, w); if (w.started) out.push(g.last); } return out.join(); };
    const k = m.keptOf(Object.assign(m.newGame('4'), { score: 12, laid: 15, lost: 3, at: 2, nuts: [{ c: 1, p: 0.4, off: 0 }], last: 1, row: 1 }));
    const bad = [{ ...k, mode: '5' }, { ...k, score: -1 }, { ...k, lost: 6 }, { ...k, at: 4 }, { ...k, nuts: [[4, 0.2]] }, { ...k, nuts: [[1, 2]] }, { ...k, laid: 3 }, { ...k, next: 9 }, undefined, {}];
    return {
      hit: h.caught === 1 && hit.score === 1 && hit.lost === 0, miss: ms.miss.length === 1 && ms.miss[0].c === 2 && miss.lost === 2, crab: cr.miss[0]?.crab && crab.lost === 1,
      late: la.caught === 1, still, goes, over: l.over && last.phase === 'over', gift: gi.gift && gift.lost === 0 && gift.score === 200, gifts: [100, 200, 300, 500, 700, 1000].filter(m.giftAt).join(),
      three, four, same: row(9, true).startsWith(row(9, false).slice(0, 5)), other: row(9, true) !== row(10, true),
      pace: [0, 99, 100, 300, 900].map((s) => m.rollTime('3', s).toFixed(2)), harder: m.rollTime('4', 50) < m.rollTime('3', 50),
      takes: JSON.stringify(m.keptOf(m.gameFrom(JSON.parse(JSON.stringify(k))))) === JSON.stringify(k), bad: bad.every((x) => !m.gameFrom(x)),
    };
  });
  check('a coconut caught is a point', r.hit);
  check('a miss costs a heart, half a heart while the crab is out', r.miss && r.crab);
  check('a moment too late is still in time', r.late);
  check('after a miss everything stands still for a moment', r.still && r.goes);
  check('the last heart ends the game', r.over);
  check(`hearts come back at 200, 500 and every 500 (${r.gifts})`, r.gift && r.gifts === '200,500,1000');
  check(`three palms: a player in time never misses, one palm rests in turn, the crab comes (${r.three.crabs} times)`, r.three.score === 700 && !r.three.bad && r.three.rests === '0,1,2,3' && r.three.crabs > 2 && r.three.most <= 3);
  check(`four palms: never closer than ${r.four.closest.toFixed(2)} s, all four drop`, r.four.score === 700 && !r.four.bad && r.four.closest > 0.27 && new Set(r.four.seen).size === 4 && r.four.rests === '-1' && r.four.most <= 3);
  check('the same seed gives the same palms, another seed others', r.same && r.other);
  check(`it gets faster, and eases a little at a new hundred (${r.pace.join()})`, Number(r.pace[1]) < Number(r.pace[0]) && Number(r.pace[2]) > Number(r.pace[1]) && Number(r.pace[3]) < Number(r.pace[2]) && Number(r.pace[4]) < Number(r.pace[3]) && r.harder);
  check('a kept game is taken back, a made-up one is not', r.takes && r.bad);

  // The window and the keys.
  check('with no account there is no choice of character', !(await p.$('.coconuts .cnwho')));
  check('a new game waits for a start', (await attr(p, 'coconuts')) === 'paused' && /Tap to start/.test(await p.textContent('.coconuts .ghint')));
  await p.keyboard.press('Space');
  check('Space starts it', (await attr(p, 'coconuts')) === 'play' && (await heard(p)).includes('start'));
  await set(p, { nuts: [] });
  const seq = []; for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'a', 'w', 'd', 's', 'q', 'e', 'z', 'c']) { await p.keyboard.press(k); seq.push(await at(p)); }
  check(`arrows, W A S D and the corner keys move the basket (${seq.join('')})`, seq.join('') === '102310230213');
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'й', code: 'KeyQ', bubbles: true })));
  check('the keys work on a Russian layout', (await at(p)) === 0);
  let n = (await heard(p)).length;
  await set(p, { at: 3, nuts: [{ c: 3, p: 0.95, off: 0 }] });
  await p.waitForFunction(() => document.querySelector('.coconuts [data-score]').textContent === '1');
  check('a catch counts and is heard', (await heard(p)).slice(n).includes('pick') && (await num(p, 'best')) === 1);
  await set(p, { at: 3, crab: 5, nuts: [{ c: 0, p: 0.95, off: 0 }] });
  await p.waitForSelector('.coconuts[data-left="5"]');
  check('the crab costs half a heart, and the window says so', (await p.$$('.coconuts .glives i.on')).length === 2 && (await p.$$('.coconuts .glives i.half')).length === 1 && /crab took it/i.test(await p.textContent('.coconuts [data-cnnote]')));
  await set(p, { at: 3, crab: 0, nuts: [{ c: 0, p: 0.95, off: 0 }] });
  await p.waitForSelector('.coconuts[data-left="3"]');
  check('a miss is heard', (await heard(p)).includes('hurt'));
  // Pause.
  await set(p, { nuts: [{ c: 1, p: 0.2, off: 0 }] }); await p.keyboard.press('p');
  const p1 = await p.evaluate(() => window.__coconuts.current.nuts[0].p); await p.waitForTimeout(300);
  check('P pauses', (await attr(p, 'coconuts')) === 'paused' && (await p.evaluate(() => window.__coconuts.current.nuts[0].p)) === p1);
  // A game for each number of palms.
  await set(p, { score: 41, laid: 60, next: 0.5 }); await p.click('.coconuts button[name=cn-mode-4]');
  check('four palms are a game of their own', (await attr(p, 'mode')) === '4' && (await num(p, 'score')) === 0 && (await attr(p, 'coconuts')) === 'paused');
  await p.click('.coconuts button[name=cn-mode-3]');
  check('the other game waited', (await num(p, 'score')) === 41 && (await attr(p, 'left')) === '3');
  await p.click('.coconuts button[aria-label="Close"]'); await p.waitForTimeout(250);
  await p.goto('about:blank'); await p.goto(`${URL}/games/coconuts/#play`); await p.waitForFunction(() => document.querySelector('.coconuts [data-score]')?.textContent === '41');
  const back = await p.evaluate(() => { const g = window.__coconuts.current; return { lost: g.lost, nuts: g.nuts.length, p: g.nuts[0]?.p }; });
  check('the game and the best score are kept on the device', back.lost === 3 && back.nuts === 1 && Math.abs(back.p - p1) < 0.05 && (await num(p, 'best')) === 41 && (await attr(p, 'coconuts')) === 'paused');
  // The end.
  await p.keyboard.press('Space'); await set(p, { lost: 5, at: 0, nuts: [{ c: 2, p: 0.95, off: 0 }] });
  await p.waitForSelector('.coconuts[data-coconuts=over]');
  check('the last heart ends the game, with its number', /41 coconuts caught, your best/.test(await p.textContent('.coconuts .gover')) && (await heard(p)).includes('over'));
  await p.click('.coconuts button[name=cn-again]');
  check('New game starts from nothing', (await attr(p, 'coconuts')) === 'play' && (await num(p, 'score')) === 0 && (await attr(p, 'left')) === '6');

  // Fifty or more: a dance with its own tune, then the number. It can be skipped, but not by the last taps of the game.
  const last = (score) => set(p, { score, laid: score + 9, lost: 5, at: 0, nuts: [{ c: 2, p: 0.95, off: 0 }] });
  await set(p, { score: 49, laid: 60, lost: 1, at: 0, nuts: [{ c: 0, p: 0.95, off: 0 }] }); await p.waitForSelector('.coconuts[data-encore=near]');
  await p.waitForTimeout(4000); await last(50); await p.waitForSelector('.coconuts[data-coconuts=dance]');
  const began = Date.now();
  check('50 caught: the monkey dances first', /50 caught: time to dance/.test(await p.textContent('.coconuts [data-cnnote]')) && !(await p.$('.coconuts .gover')));
  check('the dance has a tune of its own', await p.evaluate(() => window.__capetownMusic.encore && window.__capetownMusic.playing));
  await p.waitForTimeout(2600); await shot(p, 'coconuts-dance');
  await p.waitForSelector('.coconuts[data-coconuts=over]', { timeout: 15000 });
  check(`then the number is shown (after ${((Date.now() - began) / 1000).toFixed(1)} s)`, Date.now() - began > 7000 && /50 coconuts caught/.test(await p.textContent('.coconuts .gover')));
  await p.click('.coconuts button[name=cn-again]'); await last(80); await p.waitForSelector('.coconuts[data-coconuts=dance]');
  await p.click('.coconuts canvas'); await p.waitForTimeout(100); const kept = await attr(p, 'coconuts'); await p.waitForTimeout(1300); await p.click('.coconuts canvas'); await p.waitForTimeout(150);
  check('a tap skips the dance after a moment', kept === 'dance' && (await attr(p, 'coconuts')) === 'over');
  await p.click('.coconuts button[name=cn-again]'); await last(49); await p.waitForSelector('.coconuts[data-coconuts=over]');
  check('49 caught: no dance', /49 coconuts caught/.test(await p.textContent('.coconuts .gover')));
  await p.click('.coconuts button[name=cn-again]'); await p.waitForTimeout(200);
  check('the usual tune is back in a new game', await p.evaluate(() => !window.__capetownMusic.encore));

  // The picture: a coconut stands out on its way at every time of day, and the scene changes with the hundreds.
  const looks = await p.evaluate(async () => {
    const v = await import('/src/ui/coconutsView.ts'), m = await import('/src/lib/games/coconuts.ts');
    await v.artReady();
    const lum = (d) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(d[0]) + 0.7152 * f(d[1]) + 0.0722 * f(d[2]); };
    const out = [];
    for (let i = 0; i < v.LOOKS_N; i++) {
      const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600; const c = cv.getContext('2d', { willReadFrequently: true });
      const view = new v.CoconutsView(), g = Object.assign(m.newGame('4'), { score: i * 100, laid: 900, at: 0 }), [x, y] = v.nutAt(v.plan(300), 2, 0.55);
      const mean = () => { const d = c.getImageData(x * 2 - 4, y * 2 - 4, 8, 8).data; let s = 0; for (let j = 0; j < d.length; j += 4) s += lum(d.slice(j, j + 3)); return s / (d.length / 4); };
      view.tick(0.01, g); view.draw(c, g); const a = mean(), sky = [...c.getImageData(400, 6, 1, 1).data].join(); g.nuts = [{ c: 2, p: 0.55, off: 0 }]; view.draw(c, g); const e = mean();
      out.push({ k: (Math.max(a, e) + 0.05) / (Math.min(a, e) + 0.05), sky });
    }
    return out;
  });
  check(`the coconut shows at every time of day (${looks.map((l) => l.k.toFixed(1)).join()})`, looks.every((l) => l.k >= 1.6) && new Set(looks.map((l) => l.sky)).size === looks.length);
  await set(p, { score: 57, laid: 70, at: 0, lost: 1, crab: 9, nuts: [{ c: 0, p: 0.9, off: 0 }, { c: 3, p: 0.5, off: 0 }, { c: 2, p: 0.1, off: 0 }] }); await p.waitForTimeout(500); await shot(p, 'coconuts-desktop');

  // A phone: taps on the corners and the four buttons, by touch.
  const ph = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const f = await ph.evaluate(() => { const r = document.querySelector('.coconuts canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const taps = []; for (const [x, y] of [[0.15, 0.4], [0.15, 0.85], [0.85, 0.4], [0.85, 0.85]]) { await ph.touchscreen.tap(f.x + f.w * x, f.y + f.h * y); await set(ph, { nuts: [] }); taps.push(await at(ph)); }
  check(`phone: a tap on a corner puts the basket there (${taps.join('')}), the first one starts the game`, taps.join('') === '0123' && (await attr(ph, 'coconuts')) === 'play');
  const pads = []; for (const k of ['lu', 'ld', 'ru', 'rd']) { await ph.tap(`.coconuts button[name=cn-${k}]`); pads.push(await at(ph)); }
  check(`phone: the four buttons too (${pads.join('')})`, pads.join('') === '0123');
  check('phone: everything fits on the screen', await ph.evaluate(() => { const a = document.querySelector('.coconuts .gameacts').getBoundingClientRect(), m = document.querySelector('.coconuts .body'); return a.bottom <= innerHeight && m.scrollHeight <= m.clientHeight + 1 && m.scrollWidth <= m.clientWidth; }));
  await set(ph, { score: 263, laid: 300, at: 1, lost: 2, nuts: [{ c: 1, p: 0.8, off: 0 }, { c: 2, p: 0.55, off: 0 }, { c: 3, p: 0.2, off: 0 }] }); await ph.waitForTimeout(350);
  const speed = await ph.evaluate(async () => { const ts = []; let l = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); const n = performance.now(); ts.push(n - l); l = n; } ts.sort((x, y) => x - y); return ts[20]; });
  check(`phone: the picture keeps up (a frame takes ${speed.toFixed(1)} ms)`, speed < 40);
  await ph.setViewportSize({ width: 320, height: 568 }); await ph.waitForTimeout(200);
  check('a small phone: everything fits', await ph.evaluate(() => { const a = document.querySelector('.coconuts .gameacts').getBoundingClientRect(), m = document.querySelector('.coconuts .body'); return a.bottom <= innerHeight && m.scrollWidth <= m.clientWidth && document.querySelector('.coconuts canvas').clientHeight >= 150; }));
  await ph.setViewportSize({ width: 844, height: 390 }); await ph.waitForTimeout(300);
  check('phone held sideways: the beach fills the height, and its corners are the buttons', await ph.evaluate(() => { const c = document.querySelector('.coconuts canvas'); return c.clientHeight > 280 && !document.querySelector('.coconuts .cnpad').offsetHeight && document.querySelector('.coconuts .gameacts').getBoundingClientRect().bottom <= innerHeight; }));
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'coconuts OK' : 'coconuts FAILED');
process.exit(ok ? 0 : 1);
