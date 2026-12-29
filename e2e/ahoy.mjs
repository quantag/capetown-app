// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Ahoy, the battle of pirate ships: the rules without a picture (the fuse and how far the ball flies, three hits, a
// ship that comes back and one that is out, taking a harbour, a guarded harbour, the storm, winning), battles of the
// computer against itself, steering and firing with the keys (also on a Russian layout), with two thumbs on a phone
// held upright and on its side, the pause, the end of a battle, and what is kept on the device.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/ahoy';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/ahoy/#play`); await p.waitForFunction(() => window.__ahoy?.current);
  return p;
};
const state = (p) => p.getAttribute('.ahoy', 'data-ahoy');
const waitState = (p, st) => p.waitForFunction((x) => document.querySelector('.ahoy')?.dataset.ahoy === x, st, { timeout: 15000 });
const me = (p) => p.evaluate(() => { const g = window.__ahoy.current, s = g.ships[0]; return { x: s.x, y: s.y, h: s.h, v: s.v, turn: s.turn, charge: s.charge, holding: s.holding, balls: g.balls.filter((q) => q.by === 0).length, t: g.t, hp: s.hp }; });
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
/** The other three out of the way, so that nothing but the hands under test moves the ship. */
const calm = (p) => p.evaluate(() => { const g = window.__ahoy.current; g.ships.forEach((s, i) => { if (i) { s.kind = 'net'; s.v = 0; } }); });

try {
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/ahoy.ts');
    const quiet = { turn: 0, sail: 0, fire: false }, half = () => 0.5;
    const lone = () => { const g = m.newGame(['me', 'net', 'net', 'net']); m.begin(g); return g; };
    const put = (s, x, y, h) => { s.x = x; s.y = y; s.h = h; s.v = 0; };
    const go = (g, secs, inp = quiet, out = {}) => { for (let i = 0; i < secs * 60; i++) m.step(g, inp, half, out); return out; };
    const res = {};
    // The fuse: a short and a long hold, and where the balls come down.
    const fly = (hold) => { const g = lone(); put(g.ships[0], -200, 120, 0); let from = 0; const o = {}; go(g, hold, { ...quiet, fire: true }); from = g.ships[0].x; m.step(g, quiet, half, o); const s = o.shot[0]; for (let i = 0; i < 200 && g.balls.length; i++) { const b = g.balls[0]; res.last = b.x; m.step(g, quiet, half, {}); } return { dist: res.last - from, c: s.c }; };
    res.short = fly(0.1); res.long = fly(1.3);
    // Three hits sink a ship; with its harbour it comes back, whole, after a while.
    { const g = lone(), s = g.ships[0], foe = g.ships[1]; const o = {}; let hits = 0;
      for (let n = 0; n < 3; n++) { put(s, 120, 120, 0); g.balls.push({ by: 1, x: s.x, y: s.y, z: 5, vx: 0, vy: 0, t: 0.4, T: 0.5, top: 0 }); const q = {}; m.step(g, quiet, half, q); if (q.hit) hits++; if (q.sunk) o.sunk = q.sunk; }
      res.sunk = hits === 3 && o.sunk?.[0].i === 0 && o.sunk[0].by === 1 && foe.sunk === 1 && !s.alive && !s.out; const q = go(g, 6.2); res.back = q.back?.[0] === 0 && s.alive && s.hp === 3 && s.safe > 0 && Math.hypot(s.x - g.ports[0].hx, s.y - g.ports[0].hy) < 20; }
    // With no harbour there is one spare ship, then the pirate is out; in the storm at once.
    { const g = lone(), s = g.ships[0]; g.ports[0].owner = 1; m.sink(g, 0, 1, {}); const a = s.out; go(g, 6.2); const b = s.alive; m.sink(g, 0, 1, {}); const o = {}; m.step(g, quiet, half, o); res.out = !a && b && s.out && g.phase === 'over' && g.winner === -1 && o.over === true; }
    { const g = lone(); g.t = m.STORM_S + 1; m.sink(g, 0, 1, {}); res.storm = g.ships[0].out; }
    // A harbour: not while its owner is in it, else after a few seconds; leaving lets it go again.
    { const g = lone(), s = g.ships[0], q = g.ports[1], f = g.ships[1]; const stay = (secs) => { const o = {}; for (let i = 0; i < secs * 60; i++) { put(s, q.hx + 20, q.hy, 0); m.step(g, quiet, half, o); } return o; };
      stay(m.TAKE_S + 1); res.guarded = q.owner === 1; put(f, 0, 200, 0); stay(1); const part = q.prog; put(s, 0, 100, 0); go(g, 1.5); const fell = q.prog; const o = stay(m.TAKE_S + 0.1); res.take = part > 0.2 && part < 0.5 && fell === 0 && q.owner === 0 && o.took?.[0].by === 0 && s.taken === 1; }
    // The cannon of a harbour: it fires at strangers in reach, not at its owner nor from afar;
    // a ball silences it.
    { const near = (i, secs, set) => { const g = lone(), q = g.ports[1]; g.ships.forEach((s) => put(s, 0, 80, 0)); g.ships[2].x = 60; g.ships[3].x = -60; set?.(g); const o = {}; let hits = 0; for (let k = 0; k < secs * 60; k++) { put(g.ships[i], q.hx, q.hy, 0); g.ships[i].hp = 3; const h = {}; m.step(g, quiet, half, h); if (h.hit) hits++; if (h.gun) (o.gun ??= []).push(...h.gun); } return { n: (o.gun ?? []).length, hits, g }; };
      const mine = (g) => { g.ports[1].owner = 0; }, a = near(0, 3.5), own = near(0, 6, mine), far = lone(), fo = {}; put(far.ships[0], 0, 100, 0); go(far, 4, quiet, fo);
      const g = lone(), q = g.ports[1], w = m.gunAt(q), o = {}; put(g.ships[0], q.hx, q.hy, Math.atan2(w.y - q.hy, w.x - q.hx)); g.balls.push({ by: 0, x: w.x - 6, y: w.y, z: 8, vx: 30, vy: 0, t: 0.4, T: 0.6, top: 4 }); m.step(g, quiet, half, o); go(g, 5, quiet, o);
      res.gun = a.n === 1 && a.hits === 1 && own.n === 0 && !fo.gun; res.quiet = o.silenced?.[0].port === 1 && !o.gun && q.quiet > 6; }
    { const g = lone(); g.ports.forEach((q) => { q.owner = 0; }); const o = {}; m.step(g, quiet, half, o); res.win = g.phase === 'over' && g.winner === 0 && m.scoreOf(g) >= 3000 && m.scoreOf(g) <= m.SCORE_MAX; }
    { const g = lone(); g.ships.slice(1).forEach((s) => { s.out = true; s.alive = false; }); m.step(g, quiet, half, {}); res.last1 = g.winner === 0; }
    // No ship sails over land or out of the sea.
    { const g = lone(), s = g.ships[0]; put(s, 200, 200, Math.PI / 4); go(g, 30, { ...quiet, sail: 1 }); res.land = Math.hypot(s.x - g.ports[0].x, s.y - g.ports[0].y) >= m.ISLE + m.HULL - 0.5; put(s, 0, 500, Math.PI / 2); go(g, 10, { ...quiet, sail: 1 }); res.edge = Math.hypot(s.x, s.y) <= m.SEA + 0.01; }
    // The computer against itself: battles come to an end, and not always the same way.
    const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const ends = [], who = new Set(); let max = 0;
    for (let k = 1; k <= 24; k++) { const g = m.newGame(), rnd = rng(k); m.begin(g); for (let n = 0; n < 60 * 600 && g.phase === 'play'; n++) m.step(g, m.pilot(g, rnd), rnd, {}); ends.push(g.phase === 'over' ? Math.round(g.t) : 0); who.add(g.winner); max = Math.max(max, m.scoreOf(g)); }
    ends.sort((a, b) => a - b);
    return { ...res, over: ends.filter(Boolean).length, mid: ends[12], who: [...who], max, kept: [m.keptFrom({ best: 900, wins: 2 }).best, m.keptFrom({ best: -1, wins: 2 }).best, m.keptFrom({ best: 1e9 }).best, m.keptFrom(null).wins] };
  });
  check('the cannon of a harbour drives strangers away, not its owner', r.gun);
  check('a ball silences the cannon for a while', r.quiet);
  check(`the longer the fuse, the further the ball (${Math.round(r.short.dist)} and ${Math.round(r.long.dist)})`, r.short.dist < 100 && r.long.dist > 270 && r.long.c === 1);
  check('three hits sink a ship, and the one who fired gets it', r.sunk);
  check('with a harbour left it comes back whole', r.back);
  check('with none there is one spare ship, then the pirate is out', r.out);
  check('in the storm a sunk ship stays down', r.storm);
  check('a harbour cannot be taken while its owner is in it', r.guarded);
  check('else it is taken after some seconds, and leaving lets it go', r.take);
  check('all four harbours win the battle', r.win);
  check('the last one afloat wins too', r.last1);
  check('land and the edge of the sea hold a ship', r.land && r.edge);
  check(`the computer's battles end (${r.over} of 24, half of them within ${r.mid} s; winners ${r.who.join(', ')})`, r.over === 24 && r.mid > 45 && r.mid < 330 && r.who.length >= 3 && r.max <= 4900);
  check('only a sound kept record is taken up', r.kept.join() === '900,0,0,0');

  // With the keys.
  check('a new battle waits', (await state(p)) === 'ready' && (await p.getAttribute('.ahoy', 'data-ports')) === '1');
  const w0 = await me(p); await p.waitForTimeout(300); check('nothing moves before the first press', (await me(p)).t === w0.t);
  await calm(p); await p.keyboard.down('KeyD'); await waitState(p, 'play'); await p.waitForTimeout(600); await p.keyboard.up('KeyD');
  const w1 = await me(p); check('D steers to the right, and the ship sails by itself', Math.atan2(Math.sin(w1.h - w0.h), Math.cos(w1.h - w0.h)) > 0.15 && w1.v > 15);
  // A Russian layout: the same physical key gives another letter.
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ф', code: 'KeyA' }))); await p.waitForTimeout(700); const w2 = await me(p);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ф', code: 'KeyA' }))); check('A steers to the left, also on a Russian layout', w2.turn < -0.7);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(1500); const fast = (await me(p)).v; await p.keyboard.up('KeyW'); await p.keyboard.down('KeyS'); await p.waitForTimeout(1700); const slow = (await me(p)).v; await p.keyboard.up('KeyS');
  check('W sets more sail, S less', fast > 45 && slow < 20);
  await p.keyboard.down('Space'); await p.waitForTimeout(500); const f1 = await me(p); await shot(p, 'aim'); await p.keyboard.up('Space'); await p.waitForFunction(() => window.__ahoy.current.balls.some((q) => q.by === 0));
  check('Space burns the fuse, letting go fires', f1.holding && f1.charge > 0.2 && !(await me(p)).holding && (await heard(p)).includes('shoot'));
  await p.keyboard.press('KeyP'); await waitState(p, 'paused'); const q0 = await me(p); await p.waitForTimeout(400);
  check('P pauses the battle', (await me(p)).t === q0.t && /Paused/.test(await p.textContent('.ahoy .ghint')));
  await p.keyboard.press('KeyP'); await waitState(p, 'play');
  const pic = await p.evaluate(() => { const c = document.querySelector('.ahoy canvas[data-sea]'), x = c.getContext('2d'), seen = new Set(); for (let i = 0; i < 40; i++) for (let j = 0; j < 25; j++) { const d = x.getImageData(Math.round(c.width * (i + 0.5) / 40), Math.round(c.height * (j + 0.5) / 25), 1, 1).data; seen.add(`${d[0] >> 4},${d[1] >> 4},${d[2] >> 4}`); } return seen.size; });
  check(`the picture shows more than water (${pic} colours)`, pic > 25);

  // Taking a harbour, being hit, and the end.
  await p.evaluate(() => { const g = window.__ahoy.current, s = g.ships[0], q = g.ports[1]; g.ships[1].x = 0; g.ships[1].y = 120; s.x = q.hx; s.y = q.hy; s.v = 0; q.taker = 0; q.prog = 0.9; });
  await p.waitForFunction(() => document.querySelector('.ahoy').dataset.ports === '2'); check('a taken harbour counts, with a word and a sound', /yours/.test(await p.textContent('.ahoy [data-ahnote]')) && (await heard(p)).includes('level'));
  await p.evaluate(() => { const g = window.__ahoy.current; g.ports.forEach((q) => { q.owner = 0; }); }); await waitState(p, 'over');
  const best = Number(await p.textContent('.ahoy [data-best]')); check('all four: the battle is won', /sea is yours/.test(await p.textContent('.ahoy .gover')) && (await p.getAttribute('.ahoy', 'data-won')) === 'true' && best >= 3000 && (await heard(p)).includes('win'));
  await p.reload(); await p.waitForFunction(() => window.__ahoy?.current && document.querySelector('.ahoy .ahload.off') && document.querySelector('.ahoy [data-best]')); check('the best score is kept on the device', Number(await p.textContent('.ahoy [data-best]')) === best);
  await p.keyboard.press('KeyW'); await waitState(p, 'play');
  await p.evaluate(() => { const g = window.__ahoy.current, s = g.ships[0]; s.spare = false; g.ports[0].owner = 2; s.safe = 0; s.hp = 1; s.x = 150; s.y = 60; g.balls.push({ by: 2, x: 150, y: 60, z: 4, vx: 0, vy: 0, t: 0.1, T: 0.5, top: 0 }); }); await waitState(p, 'over');
  check('without a harbour and a spare ship the battle is lost', /Your ships are gone/.test(await p.textContent('.ahoy .gover')) && (await p.getAttribute('.ahoy', 'data-won')) === 'false');
  await p.click('.ahoy button[name=ah-again]'); await waitState(p, 'ready'); await p.evaluate(() => { window.__ahoyPilot = true; }); await p.keyboard.press('KeyW'); await p.waitForTimeout(5000); await shot(p, 'battle');

  // Two thumbs on a phone, upright and on its side.
  for (const [name, viewport] of [['upright', { width: 390, height: 844 }], ['on its side', { width: 844, height: 390 }]]) {
    const ph = await mk({ viewport, hasTouch: true, isMobile: true });  await ph.waitForSelector('.ahoy .ahplate');
    const box = await ph.evaluate(() => { const r = (s) => { const q = document.querySelector(s).getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; }; return { f: r('.ahoy .gfield'), s: r('.ahoy .ahplate'), g: r('.ahoy .ahright span'), W: innerWidth, H: innerHeight, scroll: document.querySelector('.ahoy .body').scrollHeight - document.querySelector('.ahoy .body').clientHeight }; });
    check(`phone ${name}: the sea fills the screen, a thumb's size of control in both lower corners`, box.f.w * box.f.h > box.W * box.H * 0.62 && box.scroll <= 1 && box.s.l < 40 && box.W - box.g.r < 40 && box.s.b <= box.H && box.g.b <= box.H && box.s.w >= 110 && box.g.w >= 90);
    await calm(ph);
    // Real touches: both thumbs at once.
    const cdp = await ph.context().newCDPSession(ph), sx = box.f.l + 110, sy = box.f.b - 120, gx = box.g.l + box.g.w / 2, gy = box.g.t + box.g.h / 2;
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
    await touch('touchStart', [[sx, sy, 1]]); await waitState(ph, 'play'); await touch('touchMove', [[sx + 44, sy, 1]]); await ph.waitForTimeout(400);
    await touch('touchStart', [[sx + 44, sy, 1], [gx, gy, 2]]); await ph.waitForTimeout(450); const t1 = await me(ph);
    check(`phone ${name}: the left thumb steers while the right one holds the gun`, t1.turn > 0.7 && t1.holding && t1.charge > 0.2);
    check(`phone ${name}: the stick came to the thumb`, await ph.evaluate(([x, y]) => { const q = document.querySelector('.ahoy .ahplate').getBoundingClientRect(); return document.querySelector('.ahoy .ahplate').classList.contains('on') && Math.abs(q.left + q.width / 2 - x) < 4 && Math.abs(q.top + q.height / 2 - y) < 4; }, [sx, sy]));
    if (name === 'upright') await shot(ph, 'phone'); else await shot(ph, 'phone-side');
    await touch('touchEnd', [[gx, gy, 2]]); await ph.waitForFunction(() => !window.__ahoy.current.ships[0].holding); const t2 = await me(ph);
    check(`phone ${name}: the right thumb lets go and the ball flies, the left one still steers`, t2.balls >= 1 && t2.turn > 0.5);
    await touch('touchEnd', [[sx + 44, sy, 1]]); await ph.waitForTimeout(700); check(`phone ${name}: a thumb that lets go lets go of the rudder`, Math.abs((await me(ph)).turn) < 0.1);
    await ph.context().close();
  }
  check('the "How to play" words are there', await p.evaluate(() => { document.querySelector('.ahoy .ghead button[aria-label="How to play"]')?.click(); return new Promise((r) => setTimeout(() => r(/harbour/.test(document.querySelector('.ahoy .gabout')?.textContent ?? '')), 200)); }));
  check('no errors on the page', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
} catch (e) { console.log(e); ok = false; }
await b.close();
console.log(ok ? 'ahoy OK' : 'ahoy FAILED');
process.exit(ok ? 0 : 1);
