// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Hanoi, the tower puzzle: the rules, the best next move from any position, the scattered start of a challenge, what
// is read back from the store, taps and drags, the keys (also on a Russian layout), hints, a game for each size, and
// how it fits on a phone. Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/hanoi';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/hanoi/#play`); await p.waitForSelector('.hanoi canvas');
  return p;
};
const attr = (p, a) => p.getAttribute('.hanoi', `data-${a}`);
const pegs = (p) => attr(p, 'pegs');
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
const text = (p, sel) => p.textContent(`.hanoi ${sel}`);
// The moves that solve a tower of n discs, as pairs of keys.
const way = (n, a = 1, c = 3) => (n ? way(n - 1, a, 6 - a - c) + a + c + way(n - 1, 6 - a - c, c) : '');
const fits = (p) => p.evaluate(() => { const a = document.querySelector('.hanoi .gameacts').getBoundingClientRect(), m = document.querySelector('.hanoi .body'); return a.bottom <= innerHeight && m.scrollWidth <= m.clientWidth && document.querySelector('.hanoi canvas').clientHeight >= 150; });

try {
  const p = await mk({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/hanoi.ts'), d = await import('/src/lib/games/duel.ts');
    // From every start the best moves lead home in exactly the number they promise.
    let count = true, starts = 0;
    for (let i = 0; i < 3 ** 5; i++) {
      const g = m.newGame(5, i.toString(3).padStart(5, '0')); let left = m.best(g)?.left ?? 0; starts++;
      while (!m.solved(g)) { const b = m.best(g); if (!b || b.left !== left || !m.move(g, b.a, b.b)) { count = false; break; } left--; }
      if (left !== 0) count = false;
    }
    // No start of 4 discs can be solved in fewer moves (tried all ways, breadth first).
    const dist = new Map([['2222', 0]]); for (const s of dist.keys()) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const i = s.indexOf(String(a)), j = s.indexOf(String(b)); if (a !== b && i >= 0 && (j < 0 || i < j)) { const t = s.slice(0, i) + b + s.slice(i + 1); if (!dist.has(t)) dist.set(t, dist.get(s) + 1); } }
    let shortest = dist.size === 81; for (const [s, n] of dist) if ((m.best(m.newGame(4, s))?.left ?? 0) !== n) shortest = false;
    const g = m.newGame(4), small = m.move(g, 0, 2), no = !m.move(g, 0, 2) && !m.move(g, 1, 0) && !m.move(g, 2, 2), back = m.undo(g) && g.pegs[0].join('') === '4321' && !m.undo(g);
    const k = m.newGame(5); m.move(k, 0, 1); m.move(k, 0, 2); k.secs = 12; k.hints = 1;
    const kept = m.keptFrom(k), bad = [{ ...kept, n: 3 }, { ...kept, from: '0000' }, { ...kept, from: '00003' }, { ...kept, moves: '11' }, { ...kept, moves: 'x' }, { ...kept, secs: -1 }, { ...kept, secs: 6000 }, { ...kept, hints: 1.5 }, undefined, {}];
    const seeds = Array.from({ length: 60 }, (_, i) => i.toString(16).padStart(16, '0')), st = (s, n = 6) => m.scattered(n, d.seeded(s).rnd);
    const all = seeds.map((s) => st(s));
    return { count, starts, shortest, small, no, back, least: [4, 5, 8].map((n) => m.least(n) === m.best(m.newGame(n)).left).every(Boolean), kept: JSON.stringify(m.keptFrom(m.gameFrom(JSON.parse(JSON.stringify(kept))))) === JSON.stringify(kept), bad: bad.every((x) => !m.gameFrom(x)), seeds: st(seeds[3]) === st(seeds[3]) && new Set(all).size > 45 && all.every((x) => /^[012]{5}[01]$/.test(x)) };
  });
  check(`the best next move leads home from all ${r.starts} starts, in the number of moves it says`, r.count && r.least);
  check('and nothing shorter exists', r.shortest);
  check('one disc at a time, never onto a smaller one, and any move can be taken back', r.small && r.no && r.back);
  check('a kept game is taken back, a made-up one is not', r.kept && r.bad);
  check('a challenge scatters the discs by its seed, never solved already', r.seeds);

  // Clicks and drags.
  const box = await p.evaluate(() => { const q = document.querySelector('.hanoi canvas').getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; });
  const at = (peg) => [box.x + box.w * (0.19 + 0.31 * (peg - 1)), box.y + box.h * 0.6];
  check('it starts with four discs on the left', (await pegs(p)) === '4321||' && (await text(p, '[data-time]')) === '0:00');
  await p.waitForTimeout(1200);
  check('the clock waits for the first disc', (await text(p, '[data-time]')) === '0:00');
  await p.mouse.click(...at(1));
  check('a click takes the top disc', (await attr(p, 'sel')) === '0' && (await heard(p)).includes('pick'));
  await p.mouse.click(...at(3));
  check('a click on another peg puts it there', (await pegs(p)) === '432||1' && (await attr(p, 'moves')) === '1' && (await attr(p, 'sel')) === '-1');
  await p.mouse.click(...at(1)); await p.mouse.click(...at(3));
  check('never onto a smaller one: it says so and keeps the disc in the hand', (await pegs(p)) === '432||1' && /smaller/.test(await text(p, '[data-hnstatus]')) && (await attr(p, 'sel')) === '0' && (await heard(p)).includes('nope'));
  await p.mouse.click(...at(1));
  const drag = async (a, c) => { await p.mouse.move(...at(a)); await p.mouse.down(); const [x0, y0] = at(a), [x1, y1] = at(c); for (let i = 1; i <= 6; i++) await p.mouse.move(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6 - 40 * Math.sin(i / 6 * Math.PI)); await p.mouse.up(); };
  await drag(1, 2);
  check('a disc can be dragged', (await pegs(p)) === '43|2|1');
  await drag(1, 3);
  check('a drag onto a smaller one goes back', (await pegs(p)) === '43|2|1' && (await attr(p, 'sel')) === '-1');

  // The keys.
  await p.keyboard.press('z'); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'я', code: 'KeyZ', bubbles: true })));
  check('Z takes back, on a Russian layout too', (await pegs(p)) === '4321||' && (await attr(p, 'moves')) === '0');
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown');
  check('arrows: take, go over, put down', (await pegs(p)) === '432|1|');
  await p.keyboard.press('z');
  for (const k of way(4)) await p.keyboard.press(k);
  await p.waitForSelector('.hanoi[data-hanoi=solved]');
  check('the keys 1, 2, 3 solve it in 15 moves', (await pegs(p)) === '||4321' && /15 moves, the fewest possible.*best time/.test(await text(p, '.gover')) && (await heard(p)).includes('win') && (await text(p, '[data-best]')) !== '–');
  await p.waitForTimeout(600); await shot(p, 'solved');
  await p.click('.hanoi button[name=hn-next]');
  check('the next size opens', (await attr(p, 'size')) === '5' && (await pegs(p)) === '54321||' && (await text(p, '[data-best]')) === '–');

  // Hints play for you, and then the game counts for nothing.
  await p.click('.hanoi button[name=hn-hint]');
  check('a hint makes the best move', (await pegs(p)) === '5432||1' && /30 more/.test(await text(p, '[data-hnstatus]')));
  // Each size keeps its own game; everything is still there after a reload.
  await p.click('.hanoi button[name=hn-size-7]'); await p.keyboard.press('1'); await p.keyboard.press('2'); await p.click('.hanoi button[name=hn-size-5]');
  check('every size has a game of its own', (await pegs(p)) === '5432||1');
  await p.waitForTimeout(250); await p.reload(); await p.waitForSelector('.hanoi[data-size="5"]');
  check('the games are kept on the device', (await pegs(p)) === '5432||1');
  await p.click('.hanoi button[name=hn-size-7]');
  check('the other one too', (await pegs(p)) === '765432|1|');
  await p.click('.hanoi button[name=hn-restart]'); await p.click('.hanoi button[name=hn-ask-yes]');
  check('Start again asks first, then sets the tower up', (await pegs(p)) === '7654321||' && (await text(p, '[data-time]')) === '0:00');
  await p.click('.hanoi button[name=hn-size-5]');
  for (let i = 0; i < 30; i++) await p.keyboard.press('h');
  await p.waitForSelector('.hanoi[data-hanoi=solved]');
  check('a tower built with hints is no best time', (await text(p, '[data-best]')) === '–' && /With hints/.test(await text(p, '.gover')));
  await p.click('.hanoi button[name=hn-again]');
  for (const k of '1312321311') await p.keyboard.press(k);
  await p.keyboard.press('1'); await p.waitForTimeout(700); await shot(p, 'hanoi-desktop');
  await p.setViewportSize({ width: 1600, height: 900 }); await p.click('.hanoi button[name=game-full]'); await p.waitForTimeout(700); await shot(p, 'hanoi-full');

  // A phone.
  const ph = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const f = await ph.evaluate(() => { const q = document.querySelector('.hanoi canvas').getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; });
  for (const peg of [1, 3, 1, 2, 3, 2]) await ph.touchscreen.tap(f.x + f.w * (0.19 + 0.31 * (peg - 1)), f.y + f.h * 0.7);
  check('phone: taps move the discs', (await pegs(ph)) === '43|21|');
  await ph.tap('.hanoi button[name=hn-size-8]'); await ph.waitForTimeout(400);
  check('phone: eight discs, everything fits', await fits(ph)); await shot(ph, 'hanoi-phone');
  const speed = await ph.evaluate(async () => { const ts = []; let l = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); const n = performance.now(); ts.push(n - l); l = n; } ts.sort((x, y) => x - y); return ts[20]; });
  check(`phone: the picture keeps up (a frame takes ${speed.toFixed(1)} ms)`, speed < 40);
  await ph.setViewportSize({ width: 320, height: 568 }); await ph.waitForTimeout(200);
  check('a small phone: everything fits', await fits(ph)); await shot(ph, 'hanoi-small');
  await ph.setViewportSize({ width: 844, height: 390 }); await ph.waitForTimeout(400);
  check('phone held sideways: the table fills the height', (await fits(ph)) && await ph.evaluate(() => document.querySelector('.hanoi canvas').clientHeight > 280)); await shot(ph, 'hanoi-sideways');
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'hanoi OK' : 'hanoi FAILED');
process.exit(ok ? 0 : 1);
