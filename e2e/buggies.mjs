// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Buggies, the toy car race: the count and the start, driving with the keys (also on a Russian layout) and with
// the buttons on a phone, the fence of tyres, shoving, laps, the end of a race with its places and score, what
// is kept on the device, and the computer's cars finishing every track.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/buggies/#play`); await p.waitForSelector('.buggies canvas');
  return p;
};
const phase = (p) => p.getAttribute('.buggies', 'data-buggies');
const waitPhase = (p, st, timeout = 15000) => p.waitForFunction((x) => document.querySelector('.buggies')?.dataset.buggies === x, st, { timeout });
const me = (p) => p.evaluate(() => { const g = window.__buggies.current, c = g.cars[g.me]; return { x: c.x, y: c.y, h: c.h, prog: c.prog, lat: c.lat, speed: Math.hypot(c.vx, c.vy), t: g.t, wrong: g.wrong }; });
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
const pilot = (p, on) => p.evaluate((on) => { window.__buggiesPilot = on; }, on);
// Put the player's car on the middle of the road at a point of the track, standing, looking along it; `u` is the way driven so far.
const put = (p, u, lat = 0) => p.evaluate(async ({ u, lat }) => {
  const m = await import('/src/lib/games/buggies.ts'), g = window.__buggies.current, tr = m.track(g.track), c = g.cars[g.me], j = ((u % tr.n) + tr.n) % tr.n;
  c.x = tr.x[j] - tr.ty[j] * lat; c.y = tr.y[j] + tr.tx[j] * lat; c.h = Math.atan2(tr.ty[j], tr.tx[j]); c.vx = c.vy = 0; c.idx = j; c.u = u; c.prog = u; c.lat = lat;
}, { u, lat });
// The other cars far away from the player, so that a step is not disturbed.
const others = (p, u) => p.evaluate(async (u) => {
  const m = await import('/src/lib/games/buggies.ts'), g = window.__buggies.current, tr = m.track(g.track);
  g.cars.forEach((c, i) => { if (i === g.me) return; const uu = u + i * 6, j = ((uu % tr.n) + tr.n) % tr.n; c.x = tr.x[j]; c.y = tr.y[j]; c.h = Math.atan2(tr.ty[j], tr.tx[j]); c.vx = c.vy = 0; c.idx = j; c.u = uu; c.prog = uu; });
}, u);

try {
  // The rules without a page: on every track the computer's four cars finish three laps, nobody leaves the fence,
  // and a race is neither over at once nor endless.
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  const sim = await p.evaluate(async () => {
    const m = await import('/src/lib/games/buggies.ts');
    let seed = 3; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const res = [];
    for (const t of m.TRACKS) {
      const g = m.newGame(t.id, rnd, ['bot', 'bot', 'bot', 'bot'], [0, 1, 2, 3], 'hard'); g.me = -1;
      let out = 0, n = 0;
      for (; n < 60 * 400 && !g.cars.every((c) => c.done !== undefined); n++) { m.step(g, { steer: 0, gas: 0 }, rnd, {}); for (const c of g.cars) if (Math.abs(c.lat) > m.EDGE - m.R + 0.01) out++; }
      res.push({ id: t.id, done: g.cars.map((c) => c.done), out, n: m.track(t.id).n });
    }
    return res;
  });
  check('three tracks', sim.length === 3 && sim.map((s) => s.id).join() === 'meadow,orchard,pond');
  check('the computer finishes three laps on every track, in 40 to 130 seconds', sim.every((s) => s.done.every((d) => d > 40 && d < 130)));
  check('no car ever stands outside the fence', sim.every((s) => s.out === 0));
  const texts = await p.evaluate(async () => { const m = await import('/src/lib/games/buggies.ts'); return [m.clock(67.426), m.clock(5.08, 1), m.scoreOf(60, 1), m.scoreOf(60, 4), m.scoreOf(500, 2), m.scoreOf(1, 1) <= m.SCORE_MAX]; });
  check('times and scores in words', texts.join('|') === '1:07.42|0:05.0|1800|1400|200|true');

  // The window: the count, then the start.
  check('the window opens with the count, lap 1 of 3, last place', (await phase(p)) === 'count' && (await p.textContent('.buggies [data-lap]')) === '1/3' && (await p.textContent('.buggies [data-place]')) === '4/4');
  check('three tracks to choose from, Meadow first', (await p.$$eval('.buggies .bgtracks button', (els) => els.map((e) => `${e.textContent}${e.classList.contains('on') ? '*' : ''}`).join())) === 'Meadow*,Orchard,Pond');
  const still = await me(p);
  await p.keyboard.down('ArrowUp'); await p.waitForTimeout(400);
  check('nobody moves before the start', Math.abs((await me(p)).prog - still.prog) < 0.01);
  await waitPhase(p, 'race');
  const snd = await heard(p);
  check('the count beeps and the start sounds', snd.filter((s) => s === 'dot').length >= 2 && snd.includes('start'));
  await others(p, 200);
  await p.waitForTimeout(1500);
  const a = await me(p);
  check('the up arrow is the gas', a.prog > still.prog + 3 && a.speed > 100);
  await p.keyboard.up('ArrowUp');
  // Left and right turn the car as the car sees them: right is clockwise on the screen.
  await put(p, 20); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(500);
  const h0 = (await me(p)).h; await p.keyboard.down('ArrowRight'); await p.waitForTimeout(350); await p.keyboard.up('ArrowRight');
  const h1 = (await me(p)).h; await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(700); await p.keyboard.up('ArrowLeft');
  const h2 = (await me(p)).h; await p.keyboard.up('ArrowUp');
  const turn = (x, y) => Math.atan2(Math.sin(y - x), Math.cos(y - x));
  check('right turns right and left turns left', turn(h0, h1) > 0.2 && turn(h1, h2) < -0.4);
  // The letters work on a Russian layout too: the key where W is.
  await put(p, 20); await p.waitForTimeout(100);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ц', code: 'KeyW', bubbles: true })));
  await p.waitForTimeout(700);
  check('W on a Russian layout is the gas', (await me(p)).speed > 60);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ц', code: 'KeyW', bubbles: true })));
  // Down brakes, then backs up.
  await p.keyboard.down('ArrowDown'); await p.waitForTimeout(1500);
  const back = await p.evaluate(() => { const g = window.__buggies.current, c = g.cars[g.me]; return c.vx * Math.cos(c.h) + c.vy * Math.sin(c.h); });
  await p.keyboard.up('ArrowDown');
  check('down brakes and backs up', back < -20);

  // The fence: full gas straight on through a bend ends at the tyres, not in the grass.
  await put(p, 40); await p.keyboard.down('ArrowUp');
  let worst = 0;
  for (let i = 0; i < 30; i++) { await p.waitForTimeout(100); worst = Math.max(worst, Math.abs((await me(p)).lat)); }
  await p.keyboard.up('ArrowUp');
  const lim = await p.evaluate(async () => { const m = await import('/src/lib/games/buggies.ts'); return m.EDGE - m.R; });
  check('the fence of tyres keeps the car in', worst > 40 && worst <= lim + 0.01);
  check('hitting the tyres is heard', (await heard(p)).includes('wall'));

  // Shoving: a car that is hit from behind is pushed on, and it is heard.
  const n0 = (await heard(p)).length;
  await put(p, 60);
  const pushed = await p.evaluate(async () => {
    const m = await import('/src/lib/games/buggies.ts'), g = window.__buggies.current, tr = m.track(g.track), c = g.cars[g.me], o = g.cars[(g.me + 1) % 4], j = 63;
    o.kind = 'net'; o.x = tr.x[j]; o.y = tr.y[j]; o.vx = o.vy = 0; o.idx = j; o.u = j; o.prog = j;
    // A car of another device is not moved here (its own device does that), a car of the computer is.
    c.vx = tr.tx[60] * 200; c.vy = tr.ty[60] * 200;
    await new Promise((r) => setTimeout(r, 400));
    const held = Math.hypot(o.x - tr.x[j], o.y - tr.y[j]) < 0.5, bounced = c.vx * tr.tx[60] + c.vy * tr.ty[60] < 120;
    o.kind = 'bot'; c.x = tr.x[60]; c.y = tr.y[60]; c.vx = tr.tx[60] * 200; c.vy = tr.ty[60] * 200; o.x = tr.x[j]; o.y = tr.y[j]; o.vx = o.vy = 0;
    await new Promise((r) => setTimeout(r, 120));
    return { held, bounced, moved: o.vx * tr.tx[j] + o.vy * tr.ty[j] };
  });
  check('a car that is hit is pushed on, and the one that hit loses speed', pushed.moved > 60 && pushed.bounced);
  check('a car of another device is left where its device says', pushed.held);
  check('a bump is heard', (await heard(p)).slice(n0).includes('bounce'));

  // The levels: Easy first, where the computer's cars run into each other and spin; on Hard they do not; my car never spins.
  check('three levels, Easy chosen', (await p.getAttribute('.buggies', 'data-level')) === 'easy' && (await p.$$('.buggies .bglevels button')).length === 3);
  const crash = (level) => p.evaluate(async (level) => {
    const m = await import('/src/lib/games/buggies.ts'), g = m.newGame('meadow', () => 0.5, undefined, undefined, level), tr = m.track('meadow'); g.phase = 'race';
    const at = (c, j, v) => { c.x = tr.x[j]; c.y = tr.y[j]; c.h = Math.atan2(tr.ty[j], tr.tx[j]); c.vx = tr.tx[j] * v; c.vy = tr.ty[j] * v; c.idx = j; c.u = c.prog = j; };
    at(g.cars[0], 60, 200); at(g.cars[1], 63, 0); at(g.cars[2], 90, 200); at(g.cars[3], 93, 0);
    const spun = [0, 0, 0, 0]; for (let i = 0; i < 30; i++) { m.step(g, { steer: 0, gas: 1 }, () => 0.5, {}); g.cars.forEach((c, i) => { if (c.spin > 0) spun[i] = 1; }); }
    return spun.join('');
  }, level);
  check('on Easy a hard knock sends the computer\'s cars spinning, never mine', (await crash('easy')) === '0111');
  check('on Hard nobody spins', (await crash('hard')) === '0000');
  // A slow hand (late, never brakes) wins on Easy on every track, and does not win on Hard.
  const slow = await p.evaluate(async () => {
    const m = await import('/src/lib/games/buggies.ts'); let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const wins = { easy: 0, medium: 0, hard: 0 };
    for (const level of Object.keys(wins)) for (const t of m.TRACKS) for (let r = 0; r < 4; r++) {
      const g = m.newGame(t.id, rnd, undefined, undefined, level), tr = m.track(t.id), c = g.cars[0], seen = []; let off = 0;
      for (let n = 0; g.phase !== 'over' && n < 24000; n++) { seen.push([c.x, c.y, c.idx]); const [x, y, i] = seen[Math.max(0, n - 28)], j = (i + 10) % tr.n; if (n % 20 === 0) off = (rnd() + rnd() - 1) * 0.8; m.step(g, { steer: m.toward(c, Math.atan2(tr.y[j] - y, tr.x[j] - x) + off), gas: 1 }, rnd, {}); }
      if (m.order(g)[0] === 0) wins[level]++;
    }
    return wins;
  });
  console.log(JSON.stringify(slow));
  check('a slow hand wins on Easy and not on Hard', slow.easy >= 10 && slow.hard <= 2 && slow.medium <= slow.easy);

  // The wrong way.
  await others(p, 300); await put(p, 30);
  await p.evaluate(() => { const g = window.__buggies.current, c = g.cars[g.me]; c.h += Math.PI; });
  await p.keyboard.down('ArrowUp');
  await p.waitForSelector('.buggies [data-bgnote]:has-text("Wrong way!")', { timeout: 6000 }).catch(() => {});
  check('driving against the track says so', (await p.textContent('.buggies [data-bgnote]').catch(() => '')) === 'Wrong way!');
  await p.keyboard.up('ArrowUp');
  check('and that way counts no laps', (await me(p)).prog < 30);

  // Laps, with the computer's driving on the player's car so that the test has a steady hand.
  const N = sim[0].n;
  await put(p, N - 12); await pilot(p, true);
  await p.waitForFunction(() => document.querySelector('.buggies').dataset.lap === '2', null, { timeout: 15000 });
  check('crossing the line starts lap 2 and says so', (await p.textContent('.buggies [data-lap]')) === '2/3' && /Lap 2/.test(await p.textContent('.buggies [data-bgnote]').catch(() => '')));
  await put(p, 2 * N - 12);
  await p.waitForSelector('.buggies [data-bgnote]:has-text("Last lap!")', { timeout: 15000 });
  check('the last lap is announced', (await p.textContent('.buggies [data-lap]')) === '3/3');
  await shot(p, 'buggies-desktop');
  // The end: the player crosses the line first.
  const n1 = (await heard(p)).length;
  await put(p, 3 * N - 12);
  await waitPhase(p, 'over');
  const end = await p.evaluate(() => ({ title: document.querySelector('.buggies .gover > b').textContent, line: document.querySelector('.buggies .gover > span').textContent, rows: [...document.querySelectorAll('.buggies .bgrows li')].map((li) => li.textContent), mine: document.querySelector('.buggies .bgrows li.me')?.textContent ?? '', place: document.querySelector('.buggies').dataset.place }));
  check('first over the line wins', end.title === 'You win!' && end.place === '1' && /^\d:\d\d\.\d\d · Score \d+$/.test(end.line));
  check('the end lists the four cars, the player first with a time', end.rows.length === 4 && /^1\. You\d:\d\d\.\d\d$/.test(end.mine) && end.rows.slice(1).every((r) => /^[234]\. (Blueberry|Banana|Kiwi)$/.test(r)));
  check('winning is heard', (await heard(p)).slice(n1).includes('win'));
  const kept = await p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('buggies'));
  check('the best time is kept on the device', kept?.track === 'meadow' && kept.level === 'easy' && Number.isInteger(kept?.best?.meadow) && kept.best.meadow > 0 && (await p.textContent('.buggies [data-best]')) !== '–');
  await shot(p, 'buggies-over');
  await pilot(p, false);
  await p.click('.buggies button[name=bg-again]');
  check('Race again starts a new count', (await phase(p)) === 'count' && (await p.textContent('.buggies [data-lap]')) === '1/3');

  // A slower race does not replace the best time; finishing last says so.
  await waitPhase(p, 'race');
  await p.evaluate(async () => { const m = await import('/src/lib/games/buggies.ts'), g = window.__buggies.current, tr = m.track(g.track); g.t = 900; g.cars.forEach((c, i) => { if (i !== g.me) c.done = 100 + i; }); });
  await put(p, 3 * N - 10); await pilot(p, true);
  await waitPhase(p, 'over');
  const kept2 = await p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('buggies'));
  check('last place is called so, and a slower race keeps the old best', (await p.textContent('.buggies .gover > b')) === '4th place' && kept2.best.meadow === kept.best.meadow && (await heard(p)).slice(-6).includes('over'));
  await pilot(p, false);

  // Another track, kept for the next visit.
  await p.click('.buggies button[name=bg-track-pond]');
  check('choosing a track starts a race there', (await p.getAttribute('.buggies', 'data-track')) === 'pond' && (await phase(p)) === 'count' && (await p.textContent('.buggies [data-best]')) === '–');
  await p.waitForTimeout(300);
  await p.reload(); await p.waitForSelector('.buggies canvas');
  check('the track is remembered', (await p.getAttribute('.buggies', 'data-track')) === 'pond');
  await p.click('.buggies button[name=bg-track-meadow]');
  check('and the best time of the first track too', (await p.textContent('.buggies [data-best]')) !== '–');

  // The picture: road, grass and cars, in the dark and in the light look.
  const colours = (pg) => pg.evaluate(() => { const cv = document.querySelector('.buggies canvas'), c = cv.getContext('2d'), d = c.getImageData(0, 0, cv.width, cv.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(`${d[i] >> 5},${d[i + 1] >> 5},${d[i + 2] >> 5}`); return { n: seen.size, corner: [...c.getImageData(cv.width - 3, cv.height - 3, 1, 1).data].slice(0, 3).join() }; });
  const dark = await colours(p);
  await p.evaluate(() => document.documentElement.classList.add('light')); await p.waitForTimeout(200);
  const light = await colours(p);
  check('the field is drawn in many colours, and the grass is lighter in the light look', dark.n > 12 && light.n > 12 && dark.corner !== light.corner);
  check('desktop: the keys are explained and the touch buttons are away', (await p.isVisible('.buggies .bgkeys')) && !(await p.isVisible('.buggies .bgpads')));

  // A phone: a thumb stick and two buttons, which drive the car and do not scroll the page.
  const ph = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  check('phone: the stick and the two buttons are there, big enough for thumbs', (await ph.$$eval('.buggies .bgpad', (els) => els.filter((e) => e.offsetWidth >= 72 && e.offsetHeight >= 80).length)) === 2 && (await ph.$eval('.buggies .bgstick', (e) => e.offsetWidth >= 110 && e.offsetHeight >= 110)));
  check('phone: the stick is at the left edge and Gas at the right', await ph.evaluate(() => { const a = document.querySelector('.buggies .bgstick').getBoundingClientRect(), b = document.querySelector('.buggies button[name=bg-g]').getBoundingClientRect(); return a.left < 40 && b.right > innerWidth - 40; }));
  const fits = await ph.evaluate(() => { const r = document.querySelector('.buggies .bgpads').getBoundingClientRect(), f = document.querySelector('.buggies .gfield').getBoundingClientRect(); return r.bottom <= innerHeight && f.width > 300 && f.height > 300 && document.documentElement.scrollWidth <= innerWidth; });
  check('phone: the field and the buttons fit the screen', fits);
  await waitPhase(ph, 'race');
  const s0 = await me(ph);
  const hold = async (name, ms) => { const r = await ph.evaluate((n) => { const q = document.querySelector(`.buggies button[name=${n}]`).getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }, name); await ph.mouse.move(r.x, r.y); await ph.mouse.down(); await ph.waitForTimeout(ms); await ph.mouse.up(); };
  await hold('bg-g', 900);
  const s1 = await me(ph);
  check('phone: holding Gas drives', s1.prog > s0.prog + 1);
  await ph.waitForTimeout(150);
  check('phone: letting go lets the car roll out', (await me(ph)).speed < s1.speed + 1);
  await ph.evaluate(() => { window.__h = window.__buggies.current.cars[window.__buggies.current.me].h; });
  // The stick: pushed to a side of where the car looks, it turns the car that way and drives it with no finger on Gas.
  const stick = (type) => ph.evaluate((t) => {
    const el = document.querySelector('.buggies .bgstick'), r = el.getBoundingClientRect(), c = window.__buggies.current.cars[window.__buggies.current.me], a = window.__h + 1.2;
    el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 21, pointerType: 'touch', clientX: r.x + r.width / 2 + Math.cos(a) * 40, clientY: r.y + r.height / 2 + Math.sin(a) * 0.62 * 40 }));
    return { turn: Math.atan2(Math.sin(c.h - window.__h), Math.cos(c.h - window.__h)), prog: c.prog, knob: getComputedStyle(el.firstElementChild).transform };
  }, type);
  const k0 = await stick('pointerdown');
  await ph.waitForTimeout(900);
  const held = await ph.$eval('.buggies .bgstick i', (e) => getComputedStyle(e).transform);
  const k1 = await stick('pointerup');
  check('phone: the stick turns the car to where it points and drives it', k1.turn > 0.5 && k1.turn < 1.5 && k1.prog > k0.prog + 0.5);
  check('phone: the knob follows the thumb and springs back', held !== 'none' && (await ph.$eval('.buggies .bgstick i', (e) => getComputedStyle(e).transform)) === 'none');
  check('phone: the field takes the gestures for itself', (await ph.evaluate(() => getComputedStyle(document.querySelector('.buggies .bgarea')).touchAction)) === 'none' && (await ph.evaluate(() => getComputedStyle(document.querySelector('.buggies .bgpad')).touchAction)) === 'none');
  // Two cars of the computer crash next to mine: they spin, with stars over them.
  await ph.evaluate(async () => { const m = await import('/src/lib/games/buggies.ts'), g = window.__buggies.current, tr = m.track(g.track), at = (c, j, v, lat) => { c.x = tr.x[j] - tr.ty[j] * lat; c.y = tr.y[j] + tr.tx[j] * lat; c.h = Math.atan2(tr.ty[j], tr.tx[j]); c.vx = tr.tx[j] * v; c.vy = tr.ty[j] * v; c.idx = j; c.u = c.prog = j; c.calm = c.spin = c.slip = 0; }; at(g.cars[0], 40, 0, 20); at(g.cars[1], 44, 220, -18); at(g.cars[2], 47, 0, -14); });
  await ph.waitForTimeout(350);
  check('phone: cars of the computer that crash spin', await ph.evaluate(() => window.__buggies.current.cars.filter((c) => c.spin > 0).length >= 2));
  await shot(ph, 'buggies-crash');
  await pilot(ph, true); await ph.waitForTimeout(2500);
  await shot(ph, 'buggies-phone');
  // Held sideways: the road over the whole width, the stick and the buttons on it at the two edges, nothing outside.
  await ph.setViewportSize({ width: 740, height: 340 }); await ph.waitForTimeout(700);
  const side = await ph.evaluate(() => { const q = (x) => document.querySelector(`.buggies ${x}`).getBoundingClientRect(), f = q('canvas'), s = q('.bgstick'), g = q('button[name=bg-g]'), h = q('.ghead'), n = q('.bgstats');
    const at = (r) => document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { road: f.width > 700 && f.height > 270 && f.bottom <= innerHeight + 1, stick: s.left < 40 && s.bottom <= innerHeight && !!at(s).closest('.bgstick'), gas: g.right > innerWidth - 40 && g.bottom <= innerHeight && !!at(g).closest('.bgpad'), line: n.right <= h.left + 1 && n.height > 10, scroll: document.documentElement.scrollWidth <= innerWidth }; });
  console.log(JSON.stringify(side));
  check('phone held sideways: the road fills the screen, stick and buttons under the thumbs', Object.values(side).every(Boolean));
  await shot(ph, 'buggies-sideways');
  await ph.evaluate(async () => { const m = await import('/src/lib/games/buggies.ts'), g = window.__buggies.current, tr = m.track(g.track), c = g.cars[g.me]; c.u = c.prog = 3 * tr.n - 1; c.idx = tr.n - 1; c.x = tr.x[tr.n - 1]; c.y = tr.y[tr.n - 1]; c.h = Math.atan2(tr.ty[tr.n - 1], tr.tx[tr.n - 1]); });
  await waitPhase(ph, 'over'); await ph.waitForTimeout(300);
  const strip = await ph.evaluate(() => { const q = (x) => document.querySelector(`.buggies ${x}`).getBoundingClientRect(), t = q('.bgtracks'), l = q('.bglevels'), h = q('.ghead'), a = q('.gameacts'); return t.right <= l.left && l.right <= h.left + 1 && a.bottom <= innerHeight && a.left >= 0; });
  check('phone held sideways: tracks, levels and buttons after a race stand apart', strip);
  await shot(ph, 'buggies-sideways-over');
  await ph.click('.buggies button[name=bg-again]'); await waitPhase(ph, 'race');
  await ph.setViewportSize({ width: 390, height: 844 }); await ph.waitForTimeout(400);
  check('the "How to play" words name the game for what it is', await ph.evaluate(() => { document.querySelector('.buggies .ghead button[aria-label="How to play"]')?.click(); return new Promise((r) => setTimeout(() => r(/radio-controlled/.test(document.querySelector('.buggies .gabout')?.textContent ?? '')), 200)); }));
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'buggies OK' : 'buggies FAILED');
process.exit(ok ? 0 : 1);
