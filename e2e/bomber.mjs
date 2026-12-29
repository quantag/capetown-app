// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Bomber, the maze with bombs: the rules without a picture (fields from a seed, walking and sliding round corners, a
// charge that is in the way once left, the cross of fire, crates and finds, chains, a shield, the roof, a round won
// and lost, the end), the computer against itself, the keys (also on a Russian layout), a phone held upright and on
// its side, the pause, a new round, the end of a game, and what is kept on the device.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/bomber';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/bomber/#play`); await p.waitForFunction(() => window.__bomber?.current);
  return p;
};
const waitState = (p, st) => p.waitForFunction((x) => document.querySelector('.bomber')?.dataset.bomber === x, st, { timeout: 15000 }).then(() => true, () => false);
const me = (p) => p.evaluate(() => { const g = window.__bomber.current, m = g.who[0]; return { x: m.x, y: m.y, alive: m.alive, bombs: g.bombs.filter((q) => q.by === 0).length, t: g.t, round: g.round, lives: g.lives, phase: g.phase }; });
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
/** The other three stand still and nothing hurts them. */
const calm = (p) => p.evaluate(() => { window.__bomber.current.who.forEach((m, i) => { if (i) m.kind = 'net'; }); });

try {
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/bomber.ts'), { seeded } = await import('/src/lib/games/duel.ts');
    const quiet = { dir: -1, bomb: false }, half = () => 0.5, res = {};
    /** An empty mine with its pillars; the others stand still. */
    const bare = () => { const g = m.newGame(half, ['me', 'net', 'net', 'net']); g.phase = 'play'; for (let n = 0; n < g.cells.length; n++) { if (g.cells[n] > m.ROCK) g.cells[n] = m.FLOOR; g.hidden[n] = 0; } return g; };
    const go = (g, secs, inp = quiet, out = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) m.step(g, inp, half, out); return out; };
    const near = (a, c) => Math.abs(a - c) < 0.02;
    // Fields: the same from the same seed, whole (every cell can be reached), corners free, finds under crates only.
    { let same = true, whole = true, free = true, under = true;
      for (let q = 1; q <= 10; q++) for (let s = 0; s < 6; s++) {
        const f = m.makeField(q, s * 77), f2 = m.makeField(q, s * 77); if (f.cells.join() !== f2.cells.join() || f.hidden.join() !== f2.hidden.join()) same = false;
        const seen = new Set([m.at(1, 1)]), todo = [m.at(1, 1)]; while (todo.length) { const c = todo.pop(); for (let d = 0; d < 4; d++) { const e = c + m.DX[d] + m.DY[d] * m.W; if (f.cells[e] !== m.ROCK && !seen.has(e)) { seen.add(e); todo.push(e); } } }
        if ([...f.cells].filter((v) => v !== m.ROCK).length !== seen.size) whole = false;
        for (const [x, y] of m.HOMES) if (f.cells[m.at(x, y)] || f.cells[m.at(x, y === 1 ? 2 : y - 1)] || f.cells[m.at(x === 1 ? 2 : x - 1, y)]) free = false;
        f.hidden.forEach((h, c) => { if (h && f.cells[c] !== m.CRATE) under = false; });
      }
      res.fields = same && whole && free && under && m.makeField(1, 1).cells.join() !== m.makeField(1, 2).cells.join(); }
    // Walking: about three and a half cells a second, up to the wall; beside a pillar it slides round the corner.
    { const g = bare(), a = g.who[0]; go(g, 1, { dir: 1, bomb: false }); const far = a.x; go(g, 9, { dir: 1, bomb: false }); const wall = a.x; a.x = 2.3; a.y = 1; go(g, 0.6, { dir: 2, bomb: false }); const slid = a.x === 3 && a.y > 1.5; a.x = 2; a.y = 1; go(g, 0.2, { dir: 2, bomb: false }); const stood = a.y === 1;
      a.x = 1; a.y = 1; g.t = 0; go(g, 1, { dir: 0, alt: 1, bomb: false }); res.walk = far > 4.3 && far < 4.7 && wall === m.W - 2 && slid && stood && a.x > 3; }
    // The fuse, the reach, the pillar that stops it, and who is hit.
    { const g = bare(), a = g.who[0]; m.step(g, { dir: -1, bomb: true }, half, {}); const lies = g.bombs.length === 1; m.step(g, { dir: -1, bomb: true }, half, {}); const one = g.bombs.length === 1;
      go(g, 0.7, { dir: 1, bomb: false }); go(g, 0.6, { dir: 3, bomb: false }); const barred = near(a.x, 2); go(g, 0.4, { dir: 1, bomb: false }); go(g, 0.4, { dir: 2, bomb: false });
      const o = {}; let fire = null; for (let i = 0; i < 90 && !fire; i++) { m.step(g, quiet, half, o); if (g.fire.length) fire = g.fire.map((f) => `${f.x},${f.y}`).sort().join(' '); }
      res.charge = lies && one && barred && fire === '1,1 1,2 1,3 2,1 3,1'; res.safe = a.alive && !o.out; }
    { const g = bare(), o = {}; m.step(g, { dir: -1, bomb: true }, half, o); go(g, 2.4, quiet, o); const hit = o.out?.[0].i === 0 && o.out[0].by === 0; go(g, 1, quiet, o); res.own = hit && o.won && g.lives === 2 && g.phase === 'won'; go(g, 2.4, quiet, o); res.again = o.next && g.phase === 'play' && g.round === 1 && g.who[0].alive && g.score === 0; }
    // Crates: the fire stops at the first one, breaks it, and its find stays; a find in the fire burns.
    { const g = bare(), o = {}; g.cells[m.at(3, 1)] = g.cells[m.at(4, 1)] = m.CRATE; g.hidden[m.at(3, 1)] = m.FAR; g.cells[m.at(1, 2)] = m.SHOES; g.who[0].reach = 5; m.step(g, { dir: -1, bomb: true }, half, o); g.who[0].x = 9; g.who[0].y = 9; go(g, 2.4, quiet, o);
      res.crate = o.broke.length === 1 && g.cells[m.at(3, 1)] === m.FAR && g.cells[m.at(4, 1)] === m.CRATE && g.cells[m.at(1, 2)] === m.FLOOR && g.score === 10;
      const a = g.who[0]; a.x = 3; a.y = 1; const had = a.reach; go(g, 0.1, quiet, o); res.find = a.reach === had + 1 && o.got[0].what === m.FAR && g.cells[m.at(3, 1)] === m.FLOOR && g.score === 40; }
    // One charge sets off the next, and the points go to whoever laid the one that hit.
    { const g = bare(), o = {}; g.bombs.push({ x: 3, y: 3, by: 0, reach: 2, left: 0.05 }, { x: 5, y: 3, by: 1, reach: 2, left: 2 }); g.who[0].x = 9; g.who[0].y = 9; g.who[1].x = 7; g.who[1].y = 3; g.who[1].kind = 'bot'; g.who[1].wait = 9; go(g, 0.1, quiet, o); res.chain = o.boom.length === 2 && g.bombs.length === 0 && o.out[0].i === 1 && o.out[0].by === 1 && g.score === 0; }
    // A shield saves once.
    { const g = bare(), o = {}; g.who[0].shield = true; m.step(g, { dir: -1, bomb: true }, half, o); go(g, 2.9, quiet, o); const a = g.who[0], once = a.alive && !a.shield && o.saved?.[0] === 0; go(g, 1.6); m.step(g, { dir: -1, bomb: true }, half, o); go(g, 2.4, quiet, o); res.shield = once && !a.alive; }
    // The roof: from the corner along the edge, over a miner too.
    { const g = bare(), o = {}; g.t = m.CLOSE_S - 0.05; go(g, 0.2, quiet, o); const first = o.fell.length === 1 && g.cells[m.at(1, 1)] === m.ROCK && !g.who[0].alive && o.out[0].by === -1; const f = bare(); f.who[0].x = m.W >> 1; f.who[0].y = m.H >> 1; f.t = m.CLOSE_S; f.net = true; go(f, 60); res.roof = first && [...f.cells].every((v) => v === m.ROCK); }
    // The last one standing: points, the next round, better opponents; no life left is the end.
    { const g = bare(), o = {}; g.t = 20; g.who.slice(1).forEach((q) => { q.alive = false; }); go(g, 1, quiet, o); const won = o.won && g.last === 0 && g.score > 700; go(g, 2.3, quiet, o); res.round = won && g.round === 2 && g.lives === 3 && m.skillFor(2, 0) > m.skillFor(1, 0);
      const e = bare(), q = {}; e.lives = 1; m.knock(e, 0, 1, q); go(e, 3.4, quiet, q); res.end = q.over === true && e.phase === 'over' && e.lives === 0; }
    // What is kept is looked at before it is used.
    res.kept = m.keptFrom({ best: 5, game: { round: 3, score: 900, lives: 2 } }).game?.round === 3 && !m.keptFrom({ best: 5, game: { round: 0, score: 1, lives: 2 } }).game && !m.keptFrom({ best: -1, game: { round: 1, score: 1, lives: 9 } }).game && m.keptFrom('x').best === 0;
    // The computer against itself: every round ends, the miners do hunt each other, and few blow themselves up.
    { let ends = 0, own = 0, byOther = 0, long = 0, inRock = 0;
      for (let n = 0; n < 12; n++) { const rnd = seeded(`sim${n}`).rnd, g = m.newGame(rnd, ['bot', 'bot', 'bot', 'bot']); g.phase = 'play'; g.net = g.keeper = true; g.who.forEach((q) => { q.skill = 0.7; });
        for (let i = 0; i < 60 * 150 && g.phase === 'play'; i++) { const o = {}; m.step(g, quiet, rnd, o); for (const x of o.out ?? []) if (x.i === x.by) own++; else if (x.by >= 0) byOther++; g.who.forEach((q) => { if (q.alive && g.cells[m.at(Math.round(q.x), Math.round(q.y))] === m.CRATE) inRock++; }); }
        if (g.phase !== 'play') ends++; long = Math.max(long, g.t); }
      res.sim = { ends, own, byOther, long: Math.round(long), inRock }; }
    return res;
  });
  check('fields come whole from their seed, with free corners and finds under crates', r.fields);
  check('walking: speed, walls, sliding round a corner, a second direction held', r.walk);
  check('a charge: one at a time, in the way once left, a cross that stops at the pillars', r.charge && r.safe);
  check('your own fire costs a life, and the round is played again', r.own && r.again);
  check('fire stops at a crate and breaks it; the find is taken, one in the fire burns', r.crate && r.find);
  check('charges set each other off', r.chain);
  check('a shield saves once', r.shield);
  check('the roof comes down along the edge and closes the whole mine', r.roof);
  check('the last one standing wins the round; with no life left the game is over', r.round && r.end);
  check('what is kept is checked', r.kept);
  check(`the computer against itself: ${JSON.stringify(r.sim)}`, r.sim.ends === 12 && r.sim.byOther > 8 && r.sim.own < 10 && r.sim.inRock === 0);

  // The window on a computer.
  check('it waits for the first press', (await p.getAttribute('.bomber', 'data-bomber')) === 'ready' && /Round 1/.test(await p.textContent('.bomber .ghint')));
  await p.waitForTimeout(200); await shot(p, 'start');
  await calm(p); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(400); const m1 = await me(p); await p.keyboard.up('ArrowRight');
  check('an arrow key starts it and walks', m1.phase === 'play' && m1.x > 1.3);
  await p.evaluate(() => { const g = window.__bomber.current; g.who[0].x = g.who[0].y = 1; });
  await p.keyboard.press('Space'); await p.waitForFunction(() => window.__bomber.current.bombs.length === 1);
  await p.evaluate(() => { const g = window.__bomber.current; g.who[0].safe = 9; });
  // S on a Russian layout.
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ы', code: 'KeyS' }))); await p.waitForTimeout(250); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ы', code: 'KeyS' })));
  check('Space lays a bomb, and the letters work on a Russian keyboard', (await me(p)).y > 1.3 && (await heard(p)).includes('place'));
  const orange = () => p.evaluate(() => { const c = document.querySelector('.bomber canvas[data-field]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) if (d[i] > 240 && d[i + 1] > 60 && d[i + 1] < 210 && d[i + 2] < 60) n++; return n; });
  const cold = await orange(); await p.waitForFunction(() => window.__bomber.current.fire.length > 2); await p.waitForTimeout(80); const hot = await orange();
  check(`the fire is seen (${cold} -> ${hot}) and heard`, hot > cold + 20 && (await heard(p)).includes('boom'));
  await p.keyboard.press('p'); check('P pauses', await waitState(p, 'paused')); const t0 = (await me(p)).t; await p.waitForTimeout(300); check('and the clock stands', (await me(p)).t === t0);
  await p.click('.bomber button[name=bm-pause]'); check('the button goes on', await waitState(p, 'play'));
  await p.evaluate(() => { const g = window.__bomber.current; g.who.forEach((m, i) => { if (i) m.alive = false; }); });
  check('a round won says so', await p.waitForSelector('[data-bmbanner]:has-text("Round 1 is yours")', { timeout: 5000 }).then(() => true, () => false));
  await p.waitForFunction(() => window.__bomber.current.round === 2, null, { timeout: 8000 }); const sc = (await p.textContent('[data-score]')) | 0;
  await p.reload(); await p.waitForFunction(() => window.__bomber?.current); const back = await me(p);
  check('a game is taken up again at its round', back.round === 2 && back.phase === 'ready' && ((await p.textContent('[data-score]')) | 0) === sc && sc > 500);
  await p.click('.bomber button[name=bm-new]'); await p.click('.bomber button[name=bm-new-no]'); const still = (await me(p)).round; await p.click('.bomber button[name=bm-new]'); await p.click('.bomber button[name=bm-new-yes]');
  check('a new game asks first', still === 2 && (await me(p)).round === 1 && ((await p.textContent('[data-best]')) | 0) === sc);
  await p.keyboard.press('ArrowRight'); await p.evaluate(() => { const g = window.__bomber.current; g.lives = 1; g.who[0].alive = false; });
  check('no life left: the end, and a new game', (await waitState(p, 'over')) && /Game over/.test(await p.textContent('.bomber .gover'))); await p.click('.bomber button[name=bm-again]'); check('which starts from the first round', (await me(p)).lives === 3);

  // Two phones: the stick and the bomb under the field, and beside it.
  for (const [name, viewport] of [['phone', { width: 390, height: 760 }], ['small phone', { width: 360, height: 560 }], ['phone on its side', { width: 844, height: 390 }]]) {
    const q = await mk({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const box = (s) => q.locator(s).boundingBox(), f = await box('.bomber canvas[data-field]'), st = await box('.bmstick > span'), bo = await box('.bmbomb > span'), acts = viewport.width < 500 ? await box('.bomber .gameacts') : f;
    const inside = [f, st, bo, acts].every((x) => x && x.x >= 0 && x.y >= 0 && x.x + x.width <= viewport.width + 1 && x.y + x.height <= viewport.height + 1), apart = (a, c) => a.x + a.width <= c.x + 1 || c.x + c.width <= a.x + 1 || a.y + a.height <= c.y + 1 || c.y + c.height <= a.y + 1;
    check(`${name}: field and controls are on the screen and apart (field ${Math.round(f.width)} wide)`, inside && apart(f, st) && apart(f, bo) && apart(st, bo) && f.width > (viewport.width > 500 ? 360 : 320));
    await calm(q);
    const cdp = await q.context().newCDPSession(q), x = st.x + st.width / 2, y = st.y + st.height / 2, touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x, y, id: 1 }]); await touch('touchMove', [{ x: x + 34, y: y + 4, id: 1 }]); await q.waitForTimeout(400); const a = await me(q);
    await touch('touchStart', [{ x: x + 34, y: y + 4, id: 1 }, { x: bo.x + bo.width / 2, y: bo.y + bo.height / 2, id: 2 }]); await q.waitForTimeout(120); const c = await me(q);
    await touch('touchEnd', []); await q.waitForTimeout(80); const e0 = await me(q); await q.waitForTimeout(150); const e1 = await me(q);
    check(`${name}: the left thumb walks, the right one lays a bomb, letting go stops`, a.x > 1.3 && a.y === 1 && c.bombs === 1 && e1.x === e0.x);
    await shot(q, name.replace(/ /g, '-')); await q.context().close();
  }
  check('no errors on the pages', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
} catch (e) { console.log(e); ok = false; }
await b.close();
console.log(ok ? 'bomber OK' : 'bomber FAILED');
process.exit(ok ? 0 : 1);
