// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Pizza Driver, the road signs game for children: the thirty trips, who goes first, every kind of mistake, a careful
// driver who has to manage every trip without one, the window with keys and touch, stars, and phones.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/pizza/#play`); await p.waitForSelector('.pizza .pzcard');
  return p;
};
const state = (p, a = 'pizza') => p.getAttribute('.pizza', `data-${a}`);

try {
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/pizza.ts');
    const towns = [], bad = [];
    for (let i = 0; i < m.TRIPS.length; i++) for (const tall of [false, true]) {
      const t = m.townOf(i, tall); towns.push(t);
      const same = JSON.stringify(t) === JSON.stringify(m.townOf(i, tall));
      // Every crossing where three or four roads meet: lights for all, one road with priority and signs for the others, or none for all.
      const signs = t.control.every((c, n) => { if (m.degree(t, n) < 3) return !t.round[n]; if (t.round[n]) return c.every((x) => x === 'round'); const k = [0, 1, 2, 3].filter((d) => t.exits[n][(d + 2) % 4] >= 0).map((d) => c[d]); const major = k.filter((x) => x === 'major' || x === 'next').length, minor = k.filter((x) => x === 'stop' || x === 'yield').length; return k.every((x) => x === 'light') || k.every((x) => x === 'none') || (major === 2 && minor === k.length - 2); });
      // The diamond holds for the whole road, so it never stands in a town that has crossings without a sign.
      const all = t.control.flat(), clean = !(all.includes('major') && t.control.some((c, n) => m.degree(t, n) > 2 && c.every((x) => x === 'none')));
      const ends = [...Array(t.roads.length * 2).keys()].every((l) => !m.open(t, l) || m.legalOf(t, l).length > 0);
      // No two signs stand in front of each other in the slanting picture, and a closed road is closed from both ends.
      const seen = !!m.signPlaces(t), shut = t.roads.every((x, k) => !x.closed || (!m.open(t, k * 2) && !m.open(t, k * 2 + 1)));
      if (!same || !signs || !clean || !ends || !seen || !shut) bad.push([i, tall, same, signs, clean, ends, seen, shut]);
    }
    // Who goes first, on a crossing with four roads. North 0, east 1, south 2, west 3 is the way a car is heading.
    const T4 = (c) => ({ control: [c], round: [false], lights: [c[0] === 'light'] }), none = T4(['none', 'none', 'none', 'none']), give = T4(['yield', 'major', 'yield', 'major']), lit = T4(['light', 'light', 'light', 'light']);
    const first = {
      right: m.before(none, 0, 3, 3, 0, 0) === 'right', left: m.before(none, 0, 1, 1, 0, 0) === undefined,
      yields: m.before(give, 0, 1, 1, 0, 0) === 'yield' && m.before(give, 0, 3, 3, 0, 0) === 'yield', major: m.before(give, 0, 0, 0, 1, 1) === undefined && m.before(give, 0, 0, 0, 3, 3) === undefined,
      turn: m.before(none, 0, 2, 2, 0, 3) === 'left' && m.before(give, 0, 3, 3, 1, 0) === 'left' && m.before(lit, 0, 2, 2, 0, 3) === 'left', straight: m.before(none, 0, 2, 3, 0, 0) === undefined,
    };
    const meets = [m.meet(0, 0, 3, 3), m.meet(0, 3, 2, 2), !m.meet(0, 0, 2, 2), !m.meet(0, 1, 2, 2), !m.meet(0, 1, 1, 1) === false];
    // Lights: the two directions are never open together, and red comes back after amber.
    let both = 0; for (let t = 0; t < 40; t += 0.1) { const a = m.lightOf({ time: t }, 1, 0).is, c = m.lightOf({ time: t }, 1, 1).is, go = (x) => x === 'green' || x === 'amber'; if (go(a) && go(c)) both++; }
    // A driver who looks a moment ahead in a copy of the town and lets go whenever a mistake would follow.
    const drive = (trip, tall) => {
      const g = m.newGame(trip, tall), t = g.town; let time = 0, touch = 0;
      while (g.phase === 'play' && time < 500) {
        const c = g.me, w = m.routeOf(g); let want = c.box ? m.laneDir(t, c.next) : m.laneDir(t, w[1] ?? w[0]);
        g.slow = t.roads[c.lane >> 1].slow || (c.box && t.roads[c.next >> 1].slow) || (w.length > 1 && t.roads[w[1] >> 1].slow && c.s > 2);
        const copy = { ...g, me: { ...c }, cars: g.cars.map((x) => ({ ...x })), walkers: g.walkers.map((x) => ({ ...x })), train: g.train && { ...g.train }, mistakes: [], rnd: () => 0.5 };
        for (let i = 0; i < 18; i++) { const h = {}; m.step(copy, 0.04, want, h); if (h.mistake) { want = -1; break; } }
        m.step(g, 0.04, want, {}); time += 0.04;
        const all = [g.me, ...g.cars]; for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) { const x = m.carAt(t, all[i], 0.65), y = m.carAt(t, all[j], 0.65); if (Math.hypot(x.x - y.x, x.y - y.y) < 0.6) touch++; }
      }
      return g.phase === 'over' && !g.mistakes.length && !touch ? '' : `${trip + 1}${tall ? ' tall' : ''}: ${g.phase} ${g.mistakes} ${touch}`;
    };
    // Somebody who presses anything: every kind of mistake is noticed, and nothing gets stuck or touches.
    const kinds = new Set(); let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let still = 0, most = 0, run = 0;
    for (let i = 0; i < 30; i++) { const g = m.newGame(i, false); let want = 1, left = 0; still = 0; for (let k = 0; k < 6000; k++) { if ((left -= 0.03) < 0) { want = rnd() < 0.1 ? -1 : Math.floor(rnd() * 4); left = 0.5 + rnd() * 3; g.slow = rnd() < 0.2; } const h = {}; m.step(g, 0.03, want, h); if (h.mistake) { kinds.add(h.mistake); left = 0; } if (h.delivered) { g.phase = 'play'; g.home = 0; g.town.homes = [g.town.houses.findIndex((x, y) => y !== g.town.homes[0] && x.road !== m.goalOf(g).road)]; } if (g.train?.state === 2) { const x = (g.town.rail + 0.5) * m.L, a = Math.min(g.train.y, g.train.y - g.train.way * m.TRAIN), z = a + m.TRAIN; for (const c of [g.me, ...g.cars]) { const q = m.carAt(g.town, c, 0.65); if (Math.abs(q.x - x) < 1 && q.y > a - 0.3 && q.y < z + 0.3) run++; } } still = g.me.v < 0.05 ? still + 0.03 : 0; most = Math.max(most, still); } }
    window.__drive = drive;
    return { towns: towns.length, bad, first, meets, both, run, kinds: [...kinds].sort().join(), most };
  });
  const drives = await p.evaluate(() => { const bad = []; for (let i = 0; i < 30; i++) for (const tall of [false, true]) { const x = window.__drive(i, tall); if (x) bad.push(x); } return bad; });
  check('sixty towns, always the same, every crossing signed as on the road', r.towns === 60 && !r.bad.length); if (r.bad.length) console.log(JSON.stringify(r.bad));
  check('who goes first', Object.values(r.first).every(Boolean)); if (!Object.values(r.first).every(Boolean)) console.log(r.first);
  check('which ways over a crossing meet', r.meets.every(Boolean)); if (!r.meets.every(Boolean)) console.log(r.meets);
  check('lights never open both ways', r.both === 0);
  check('every trip can be driven without a mistake', !drives.length); if (drives.length) console.log(drives);
  check('no train ever meets a car', r.run === 0);
  check('all kinds of mistakes are noticed', ['amber', 'closed', 'entry', 'only', 'rail', 'red', 'round', 'siren', 'speed', 'stop', 'yield', 'zebra'].every((k) => r.kinds.includes(k))); console.log('  seen:', r.kinds, 'longest stand', Math.round(r.most), 's');

  // The window: the first trip has the stop sign in it. The town waits until the child drives.
  check('a card with the new signs comes first', (await state(p)) === 'intro' && (await p.locator('.pznews > div').count()) === 2);
  await p.keyboard.press('Enter'); check('Enter starts', (await state(p)) === 'play');
  await p.waitForTimeout(300); check('the town waits for the first arrow', await p.evaluate(() => window.__pizza.current.time === 0));
  const KEY = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
  // Drives by the shown way with real keys; `careful`: stands still at the line of a stop sign.
  const ride = async (careful) => {
    let down = -1; const until = Date.now() + 60000;
    const hold = async (d) => { if (d === down) return; if (down >= 0) await p.keyboard.up(KEY[down]); down = d; if (d >= 0) await p.keyboard.down(KEY[d]); };
    while (Date.now() < until && (await state(p)) === 'play') {
      const x = await p.evaluate(async (careful) => { const m = await import('/src/lib/games/pizza.ts'), g = window.__pizza.current, c = g.me, w = m.routeOf(g), d = m.laneDir(g.town, c.box ? c.next : w[1] ?? w[0]); const k = g.town.control[m.laneTo(g.town, c.lane)][m.laneDir(g.town, c.lane)]; const near = !c.box && m.LINE - c.s; return careful && k === 'stop' && near < 1.0 && !c.stood ? -1 : d; }, careful);
      await hold(x); await p.waitForTimeout(25);
    }
    await hold(-1);
  };
  await p.evaluate(() => { window.__pizza.current.cars.length = 0; });
  await ride(false);
  check('driving over the stop line stops the car and shows the sign', (await state(p)) === 'oops' && (await p.getAttribute('[data-oops]', 'data-oops')) === 'stop' && (await state(p, 'stars')) === '2');
  const at = await p.evaluate(() => window.__pizza.current.me.s); await p.waitForTimeout(300);
  check('the town stands behind the card', at === (await p.evaluate(() => window.__pizza.current.me.s)));
  await p.click('button[name=pz-ok]'); await p.waitForTimeout(500); await ride(true);
  check('after that the pizza arrives, two stars', (await state(p)) === 'over' && (await p.getAttribute('.pzstars.big', 'aria-label')) === '2 of 3 stars');
  await p.click('button[name=pz-again]'); await p.click('button[name=pz-go]'); await p.evaluate(() => { window.__pizza.current.cars.length = 0; }); await ride(true);
  check('without a mistake three stars', (await state(p)) === 'over' && (await p.getAttribute('.pzstars.big', 'aria-label')) === '3 of 3 stars');
  const heard = await p.evaluate(() => globalThis.__capetownSfx); check('sounds', ['start', 'nope', 'win'].every((s) => heard.includes(s)));
  await p.click('button[name=pz-next]'); check('the next trip', (await state(p, 'trip')) === '2');
  await p.click('button[name=pz-trips]'); check('three more trips are open', (await p.locator('.pzgrid button:enabled').count()) === 4 && (await p.locator('.pzgrid button').count()) === 30); await p.click('button[name=pz-back]'); check('back to the card', (await state(p)) === 'intro');
  await p.click('button[name=pz-go]'); await p.keyboard.press(' '); check('Space takes the turtle', (await state(p, 'slow')) === 'true');
  // A Russian layout: the key where W is.
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ц', code: 'KeyW' }))); check('W on a Russian layout', await p.locator('[data-arrow=pz-up].on').count() === 1); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ц', code: 'KeyW' })));
  await p.reload(); await p.waitForSelector('.pizza .pzcard'); await p.click('button[name=pz-trips]');
  check('trip and stars are kept', (await state(p, 'trip')) === '2' && (await p.getAttribute('button[name=pz-trip-1] .pzstars', 'aria-label')) === '3 of 3 stars');

  // The last trip: a town larger than the window is shown in part, the car always in the picture; no words from trip 16 on.
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    const q = await mk({ viewport: { width, height } });
    const out = await q.evaluate(async () => { const m = await import('/src/lib/games/pizza.ts'); window.__pizza.current = m.newGame(29, innerWidth < innerHeight); document.querySelector('[name=pz-go]').click(); await new Promise((r) => setTimeout(r, 400)); const c = document.querySelector('.pizza canvas[tabindex]'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let red = 0, grass = 0; for (let i = 0; i < d.length; i += 4) { if ([[229, 55, 63], [197, 47, 54]].some((k) => k.every((v, j) => Math.abs(v - d[i + j]) < 7))) red++; if (d[i] === 147 && d[i + 1] === 207 && d[i + 2] === 99) grass++; } return { red, grass: grass / (d.length / 4), words: document.querySelector('.pzsign b')?.textContent ?? '' }; });
    check(`the last trip at ${width}: the car is in the picture`, out.red > 25 && out.grass > 0.1 && !out.words); if (!(out.red > 25)) console.log(out); await q.context().close();
  }

  // Phones: everything fits, a finger on the pad drives and may slide, letting go stops.
  for (const [name, width, height] of [['phone', 390, 844], ['small phone', 320, 568], ['on its side', 844, 390]]) {
    const q = await mk({ viewport: { width, height }, hasTouch: true, isMobile: true });
    const fits = () => q.evaluate(() => { const m = document.querySelector('.pizza'), o = m.getBoundingClientRect(); return [...m.querySelectorAll('.pztop > *, .garea, .pzsign, .pzgear, .pzpad, .pzcard > button')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= o.left - 0.5 && r.right <= o.right + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5); }) && m.querySelector('.body').scrollHeight <= m.querySelector('.body').clientHeight + 1; });
    check(`${name}: the card fits`, await fits()); await q.click('button[name=pz-go]'); check(`${name}: all fits`, await fits());
    await q.evaluate(async () => { const m = await import('/src/lib/games/pizza.ts'); window.__first = window.__pizza.current; window.__pizza.current = m.newGame(29, window.__first.tall); }); await q.waitForTimeout(150); check(`${name}: the last trip fits`, await fits()); await q.evaluate(() => { window.__pizza.current = window.__first; }); await q.waitForTimeout(100);
    const f = await q.evaluate(() => { const r = document.querySelector('.pizza .gfield').getBoundingClientRect(); return [r.width, r.height]; }); check(`${name}: the town is large enough`, Math.min(...f) >= 200); console.log('  field', f.map(Math.round).join(' x '));
    check(`${name}: the town stands the right way`, (await q.evaluate(() => window.__pizza.current.tall)) === height > width);
    const box = await q.locator('.pzpad').boundingBox(), d = await q.evaluate(async () => { const m = await import('/src/lib/games/pizza.ts'), g = window.__pizza.current; return m.laneDir(g.town, g.me.lane); });
    const to = [[0.5, 0.25], [0.83, 0.75], [0.5, 0.75], [0.17, 0.75]].map(([x, y]) => ({ x: box.x + box.width * x, y: box.y + box.height * y, id: 1 }));
    const cdp = await q.context().newCDPSession(q), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await send('touchStart', [to[(d + 1) % 4]]); await send('touchMove', [to[d]]); await q.waitForTimeout(450);
    const v = await q.evaluate(() => window.__pizza.current.me.v), on = await q.locator('.pzpad span.on').getAttribute('data-arrow'); await send('touchEnd', []); await q.waitForTimeout(700);
    check(`${name}: hold to drive, let go to stop`, v > 0.8 && on === ['pz-up', 'pz-right', 'pz-down', 'pz-left'][d] && (await q.evaluate(() => window.__pizza.current.me.v)) < 0.1);
    await q.context().close();
  }
} catch (e) { console.log('FAILED', e); ok = false; }
if (errors.length) { console.log('page errors:', errors); ok = false; }
await b.close();
console.log(ok ? 'ALL OK' : 'SOME CHECKS FAILED');
process.exit(ok ? 0 : 1);
