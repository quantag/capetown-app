// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Volley, one against one on the beach: the rules without a picture (the serve, where the ball flies, the net, three
// touches, points and who serves, the end of a match), matches of the computer against itself at its three levels,
// playing with the keys (also on a Russian layout), with two thumbs on a phone held upright and on its side, the
// pause, the end of a match and what is kept on the device.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/volley';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/volley/#play`); await p.waitForFunction(() => window.__volley?.current);
  return p;
};
const waitState = (p, st) => p.waitForFunction((x) => document.querySelector('.volley')?.dataset.volley === x, st, { timeout: 15000 });
const me = (p) => p.evaluate(() => { const g = window.__volley.current, q = g.players[0]; return { x: q.x, y: q.y, air: q.air, stage: g.stage, t: g.t }; });
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);

try {
  const p = await mk({ viewport: { width: 1280, height: 900 } });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/volley.ts');
    const half = () => 0.5, quiet = { dir: 0, jump: false }, res = {};
    const lone = () => { const g = m.newGame('easy', ['me', 'net']); m.begin(g); return g; };
    const go = (g, secs, inp = quiet, till = () => false) => { const all = {}; for (let i = 0; i < secs * 60; i++) { const o = {}; m.step(g, inp, half, o); for (const k of Object.keys(o)) all[k] ??= o[k]; if (till(o)) break; } return all; };
    // The serve: the ball hangs until the server jumps into it; under it, it goes straight up; from behind, over the net.
    { const g = lone(); go(g, 2); const hang = g.stage === 'serve' && g.ball.vy === 0; const o = go(g, 1, { dir: 0, jump: true }, (x) => x.hit); res.serve = hang && o.hit?.by === 0 && g.stage === 'rally' && Math.abs(g.ball.vx) < 5 && g.ball.vy < -300 && g.touch.n === 1; }
    { const g = lone(); g.players[0].x = 80; const o = go(g, 1, { dir: 0, jump: true }, (x) => x.hit); const f = m.foresee(g.ball, 220); res.over = !!o.hit && g.ball.vx > 100 && f.x > m.MID + 30; }
    { const g = lone(); g.players[0].x = 40; const o = go(g, m.SERVE_S + 2, quiet, (x) => x.point); res.idle = o.point?.to === 1 && g.server === 1; }
    // A ball in the sand: the other side has the point and serves after a rest.
    const drop = (x, set) => { const g = lone(); g.stage = 'rally'; g.players[0].x = 40; g.players[1].x = 370; set?.(g); Object.assign(g.ball, { x, y: 200, vx: 0, vy: 10 }); return { g, o: go(g, 3, quiet, (q) => q.serve !== undefined) }; };
    { const a = drop(290), c = drop(130); res.point = a.o.point?.to === 0 && a.o.point.why === 'sand' && a.g.score.join() === '1,0' && a.g.stage === 'serve' && a.g.ball.x === 100 && c.g.score.join() === '0,1' && c.g.ball.x === 300; }
    // Four touches on one side are a point for the other; the ball over the net starts the count again.
    { const g = lone(); g.stage = 'rally'; g.touch = { side: 0, n: 3 }; Object.assign(g.ball, { x: 100, y: 180, vy: 50 }); const o = go(g, 1, quiet, (q) => q.point); res.four = o.point?.to === 1 && o.point.why === 'touches'; }
    { const g = lone(); g.stage = 'rally'; g.touch = { side: 0, n: 3 }; Object.assign(g.ball, { x: 300, y: 180, vy: 50 }); const o = go(g, 1, quiet, (q) => q.hit); res.again = o.hit?.by === 1 && g.touch.side === 1 && g.touch.n === 1; }
    // The net: a low ball comes back, a high one passes; nobody runs through it; the edges send the ball back.
    { const g = lone(); g.stage = 'rally'; g.players[0].x = 30; Object.assign(g.ball, { x: 150, y: 190, vx: 300, vy: -50 }); const o = go(g, 0.4); res.net = o.net === true && g.ball.x < m.MID && g.ball.vx < 0; }
    { const g = lone(); g.stage = 'rally'; g.players[0].x = 30; Object.assign(g.ball, { x: 150, y: 90, vx: 300, vy: -50 }); const o = go(g, 0.4); res.pass = !o.net && g.ball.x > m.MID + 40; }
    { const g = lone(); g.stage = 'rally'; Object.assign(g.ball, { x: m.MID, y: 60, vx: 0, vy: 0 }); go(g, 20, quiet, (q) => q.point); res.top = g.stage === 'rest'; }
    { const g = lone(); go(g, 3, { dir: 1, jump: false }); const right = g.players[0].x; go(g, 5, { dir: -1, jump: false }); res.half = right < m.MID - m.NET_R - 20 && right > 150 && g.players[0].x < 30; }
    { const g = lone(); g.stage = 'rally'; Object.assign(g.ball, { x: 350, y: 60, vx: 400, vy: -50 }); const o = go(g, 0.4); res.wall = o.wall === true && g.ball.x < 385 && g.ball.vx < 0; }
    res.won = [m.wonBy([11, 9]), m.wonBy([11, 10]), m.wonBy([12, 14]), m.wonBy([15, 14]), m.wonBy([9, 3])].join() === '0,-1,1,0,-1';
    // The computer against itself (nobody is helped, as the hands belong to the other side): every match ends, and the better level wins most of them.
    const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const series = (l0, l1) => { let wins = 0, over = 0, max = 0; const times = []; for (let k = 1; k <= 20; k++) { const g = m.newGame(l1, ['me', 'bot'], 1), rnd = rng(k), mine = { ...g.bot }, its = g.bot; m.begin(g); for (let n = 0; n < 60 * 1500 && g.phase === 'play'; n++) { g.bot = mine; const i = m.think(g, 0, rnd, l0); g.bot = its; m.step(g, i, rnd, {}); } if (g.phase === 'over') over++; if (g.winner === 0) wins++; max = Math.max(max, m.scoreOf(g)); times.push(Math.round(g.t)); } times.sort((a, b) => a - b); return { wins, over, max, mid: times[10] }; };
    res.series = { me: series('medium', 'easy'), hm: series('hard', 'medium'), ee: series('easy', 'easy') };
    const k = m.keptFrom({ level: 'hard', best: { hard: 900, easy: -1, medium: 1e9 }, wins: { hard: 2 } }), k0 = m.keptFrom(null);
    // Somebody who only runs after the ball, late, and jumps at random: wins on Easy, and never on Hard.
    const beginner = (level) => { let wins = 0, over = 0; for (let k = 1; k <= 12; k++) { const g = m.newGame(level), rnd = rng(k), seen = []; let lean = 0, dir = 0, hop = false; m.begin(g); for (let n = 0; n < 60 * 1500 && g.phase === 'play'; n++) {
      seen.push({ x: g.ball.x, vx: g.ball.vx, gap: g.gap }); if (seen.length > 24 * m.pace(g)) seen.shift(); const b = seen[0], me = g.players[0]; let jump = false; if (b.gap < 0.02) { lean = (rnd() - 0.5) * 50; hop = rnd() < 0.4; }
      if (n % 6 === 0) { const mine = g.stage === 'serve' && g.server === 0, aim = mine ? 90 : g.stage === 'rally' && b.x < 206 ? b.x + b.vx * 0.15 - lean : 100, d = aim - me.x; dir = Math.abs(d) < 12 ? 0 : Math.sign(d); jump = (mine && g.since > 1.2 && !dir) || (hop && g.stage === 'rally' && g.ball.y > 90 && Math.abs(g.ball.x - me.x) < 30); }
      m.step(g, { dir, jump }, rnd, {}); } wins += +(g.winner === 0); over += +(g.phase === 'over'); } return { wins, over }; };
    res.beginner = { easy: beginner('easy'), hard: beginner('hard') };
    // A dive: far and quick to the side, the ball goes up from it, and then the player lies there and can do nothing.
    { const g = lone(), out = {}; g.stage = 'rally'; g.players[0].x = 40; Object.assign(g.ball, { x: 148, y: 165, vx: 0, vy: 40 }); const h = {}; for (let i = 0; i < 24; i++) { const o = {}; m.step(g, { dir: 0, jump: false, dive: i ? 0 : 1 }, half, o); Object.assign(h, o); }
      const far = g.players[0].x, lies = g.players[0].dive === 1 && !g.players[0].air; for (let i = 0; i < 15; i++) m.step(g, { dir: -1, jump: true }, half, out); const still = g.players[0].x >= far && !out.jump; for (let i = 0; i < 25; i++) m.step(g, { dir: -1, jump: false }, half, out);
      const run = lone(); go(run, 0.4, { dir: 1, jump: false }); res.dive = !!h.dive && h.hit?.by === 0 && !out.point && far > 130 && far > 100 + 30 && lies && still && g.players[0].dive === 0 && g.players[0].x < far; }
    // Help is for the match against the computer only.
    { const g = m.newGame('easy'), two = m.newGame('easy', ['me', 'net']); for (const q of [g, two]) { m.begin(q); q.stage = 'rally'; q.touch = { side: 0, n: 2 }; Object.assign(q.ball, { x: 100, y: 150, vy: 50 }); }
      res.ring = m.ringAt(g) === 100 && m.ringAt(two) === undefined && m.pace(two) === 1 && m.pace(g) < 0.9; for (const q of [g, two]) go(q, 1, quiet, (o) => o.hit); res.help = m.foresee(g.ball, 200).x > m.MID + 10 && Math.abs(two.ball.vx) < 5; }
    res.kept = k.level === 'hard' && k.best.hard === 900 && k.best.easy === 0 && k.best.medium === 0 && k.wins.hard === 2 && k0.level === 'easy' && k0.best.easy === 0;
    return res;
  });
  check('the ball waits for the serve, and from below it goes straight up', r.serve);
  check('from behind it flies over the net', r.over);
  check('who does not serve loses the ball', r.idle);
  check('a ball in the sand is a point for the other side, which serves next', r.point);
  check('a fourth touch is a point for the other side', r.four);
  check('over the net the count starts again', r.again);
  check('the net stops a low ball and lets a high one pass', r.net && r.pass && r.top);
  check('nobody runs through the net, and the edges send the ball back', r.half && r.wall);
  check('eleven points win, with two more, fifteen at the latest', r.won);
  check(`every match of the computer ends, the better level wins (${JSON.stringify(r.series)})`, Object.values(r.series).every((x) => x.over === 20 && x.max <= 1400 && x.mid > 90 && x.mid < 480) && r.series.me.wins >= 14 && r.series.hm.wins >= 14 && r.series.ee.wins >= 4 && r.series.ee.wins <= 16);
  check(`a beginner wins on Easy, not on Hard (${JSON.stringify(r.beginner)})`, r.beginner.easy.wins >= 10 && r.beginner.easy.over === 12 && r.beginner.hard.wins <= 2);
  check('against the computer: slower, a ring, and the last touch goes over the net; between two people none of it', r.ring && r.help);
  check('a dive reaches a far ball, sends it up, and costs a moment in the sand', r.dive);
  check('what is kept is looked at before it is used', r.kept);

  // On a computer: the keys.
  check('it waits for the first key', (await p.getAttribute('.volley', 'data-volley')) === 'ready' && /Tap or press a key/.test(await p.textContent('.volley .ghint')));
  await shot(p, 'desktop-ready');
  const x0 = (await me(p)).x; await p.keyboard.down('KeyD'); await waitState(p, 'play'); await p.waitForTimeout(250); await p.keyboard.up('KeyD'); const x1 = (await me(p)).x;
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(400); await p.keyboard.up('ArrowLeft'); const x2 = (await me(p)).x;
  check('D runs right, the left arrow runs left', x1 > x0 + 15 && x2 < x1 - 25);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ц', code: 'KeyW' }))); await p.waitForTimeout(120); const up = await me(p); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ц', code: 'KeyW' })));
  check('W jumps, on a Russian layout too', up.air && up.y < 240);
  await p.waitForTimeout(700); await p.keyboard.press('KeyP'); await waitState(p, 'paused'); const a = await me(p); await p.waitForTimeout(400); const c = await me(p);
  check('P pauses the match', a.t === c.t && /Paused/.test(await p.textContent('.volley .ghint')));
  await p.keyboard.press('KeyP'); await waitState(p, 'play');
  await p.evaluate(() => { const g = window.__volley.current; g.players[0].x = 88; g.stage = 'serve'; g.server = 0; g.since = 0; Object.assign(g.ball, { x: 100, y: 122, vx: 0, vy: 0 }); }); await p.keyboard.down('Space'); await p.waitForFunction(() => window.__volley.current.stage === 'rally'); await p.keyboard.up('Space');
  await p.waitForTimeout(350); await shot(p, 'desktop');
  check('Space jumps into the ball, and it sounds', (await heard(p)).includes('jump') && (await heard(p)).includes('bounce'));

  // The dive on the keyboard: S to the side of the ball, or a side pressed twice.
  const dives = (q) => q.waitForFunction(() => window.__volley.current.players[0].dive, null, { timeout: 1500 }).then((h) => h.jsonValue(), () => 0), up1 = (q) => q.waitForFunction(() => { const x = window.__volley.current.players[0]; return !x.dive && !x.air; });
  const calm = (q) => q.evaluate(() => { const g = window.__volley.current; g.stage = 'serve'; g.server = 0; g.since = 0; g.players[0].x = 100; Object.assign(g.ball, { x: 60, y: 60, vx: 0, vy: 0 }); });
  await up1(p); await calm(p); await p.keyboard.press('KeyS'); const d1 = await dives(p); await up1(p); await calm(p); await p.keyboard.press('KeyD'); await p.keyboard.press('KeyD'); const d2 = await dives(p); await up1(p); await calm(p); await p.keyboard.press('KeyD'); await p.waitForTimeout(400); await p.keyboard.press('KeyD'); const d3 = await dives(p);
  check(`S dives to the ball, a side pressed twice quickly dives there, slowly does not (${[d1, d2, d3]})`, d1 === -1 && d2 === 1 && d3 === 0);

  // The end: the last point, the score, what is kept, and a new match.
  await p.evaluate(() => { const g = window.__volley.current; g.score = [10, 4]; g.t = 100; g.stage = 'rally'; g.players[1].x = 370; Object.assign(g.ball, { x: 270, y: 225, vx: 0, vy: 50 }); }); await waitState(p, 'over'); await p.waitForTimeout(300);
  const end = await p.textContent('.volley .gover'); await shot(p, 'over');
  check(`the match ends with the result (${end})`, /You win!/.test(end) && /11 : 4/.test(end) && /Score 1[01]\d\d · your best/.test(end) && (await heard(p)).includes('win'));
  check('best score and wins are kept', await p.evaluate(async () => { const k = await (await import('/src/lib/storage.ts')).secureGet('volley'); return k.wins.easy === 1 && k.best.easy > 1000; }));
  await p.click('.volley button[name=vb-again]'); check('Play again begins at nil', (await p.getAttribute('.volley', 'data-score')) === '0:0' && (await p.getAttribute('.volley', 'data-volley')) === 'ready');
  await p.click('.volley button[name=vb-level-hard]'); await p.waitForFunction(async () => (await (await import('/src/lib/storage.ts')).secureGet('volley'))?.level === 'hard'); await p.reload(); await p.waitForFunction(() => window.__volley?.current); check('the level is remembered', (await p.getAttribute('.volley', 'data-level')) === 'hard');
  // The picture: pixels of one size, the two in their colours, the same beach in every look.
  const pic = await p.evaluate(() => { const cv = document.querySelector('.volley canvas'), c = cv.getContext('2d'), k = cv.width / 400, at = (x, y) => [...c.getImageData(Math.floor((x + 0.5) * k), Math.floor((y + 0.5) * k), 1, 1).data].slice(0, 3); let same = true; for (let i = 0; i < 40; i++) { const x = 11 * i % 400, y = 60 + i * 5, d = c.getImageData(x * k, y * k, k, k).data; for (let j = 4; j < d.length; j += 4) if (d[j] !== d[0] || d[j + 1] !== d[1]) same = false; } return { whole: Number.isInteger(k), same, teal: at(100 - 16, 226), orange: at(300 + 12, 232), sky: at(200, 60) }; });
  check(`the picture is whole pixels, turquoise against orange (${JSON.stringify(pic)})`, pic.whole && pic.same && pic.teal[1] > pic.teal[0] + 80 && pic.orange[0] > pic.orange[2] + 100 && pic.sky[2] > 200);

  // On a phone: a pad for the left thumb, a button for the right one, both at once.
  for (const [name, vp] of [['upright', { width: 390, height: 844 }], ['sideways', { width: 844, height: 390 }]]) {
    const q = await mk({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const box = async (s) => q.locator(s).boundingBox(), pad = await box('.volley [data-vbpad]'), jump = await box('.volley button[name=vb-jump]'), field = await box('.volley .gfield');
    const inside = (o) => o && o.x >= 0 && o.y >= 0 && o.x + o.width <= vp.width + 1 && o.y + o.height <= vp.height + 1;
    check(`${name}: court, pad and button are on the screen, and the pads leave the court free`, inside(pad) && inside(jump) && inside(field) && field.width > 360 && (name === 'upright' ? pad.y > field.y + field.height : pad.x + pad.width <= field.x + 2 && jump.x >= field.x + field.width - 2));
    const fire = (s, type, id, fx) => q.evaluate(([s, type, id, fx]) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', bubbles: true, clientX: r.left + r.width * fx, clientY: r.top + r.height / 2 })); }, [s, type, id, fx]);
    const PAD = '.volley [data-vbpad]', JUMP = '.volley button[name=vb-jump]', from = (await me(q)).x;
    await fire(PAD, 'pointerdown', 11, 0.8); await waitState(q, 'play'); await q.waitForTimeout(200); await fire(JUMP, 'pointerdown', 12, 0.5); await q.waitForTimeout(120); const both = await me(q); await fire(JUMP, 'pointerup', 12, 0.5); await shot(q, `phone-${name}`); await fire(PAD, 'pointerup', 11, 0.8); await q.waitForTimeout(60);
    const rest = (await me(q)).x; await q.waitForTimeout(200); const still = (await me(q)).x;
    check(`${name}: the left thumb runs while the right one jumps, and letting go stops`, both.x > from + 15 && both.air && Math.abs(still - rest) < 1);
    await fire(PAD, 'pointerdown', 13, 0.2); await q.waitForTimeout(200); await fire(PAD, 'pointerup', 13, 0.2); check(`${name}: the other half of the pad runs back`, (await me(q)).x < still - 10);
    await calm(q); await q.waitForTimeout(300);
    const twice = (fx) => q.evaluate(([s, fx]) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); for (const id of [21, 22]) for (const type of ['pointerdown', 'pointerup']) e.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', bubbles: true, clientX: r.left + r.width * fx, clientY: r.top + 40 })); }, [PAD, fx]);
    await twice(0.9); const e1 = await dives(q); await shot(q, `dive-${name}`); await up1(q); await calm(q); await twice(0.56); const e2 = await dives(q);
    check(`${name}: a double tap on a side dives there, small steps near the middle do not (${[e1, e2]})`, e1 === 1 && e2 === 0);
    await q.context().close();
  }
  check('no errors on the pages', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
} catch (e) { console.log(e); ok = false; }
await b.close();
console.log(ok ? 'volley OK' : 'volley FAILED');
process.exit(ok ? 0 : 1);
