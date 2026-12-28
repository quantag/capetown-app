// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Crates, the crate-pushing puzzle for one player. The rules, that every level can be finished, the
// keys on a computer, swipes and taps on a phone (which must not scroll the page), taking steps back, the levels
// that are open, and what is kept on the device.
import { createRequire } from 'node:module';
import { solve } from '../tools/crates/levels.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const attr = (p, name) => p.getAttribute('.crates', `data-${name}`);
const waitAttr = (p, name, v) => p.waitForFunction(([n, v]) => document.querySelector('.crates')?.dataset[n] === String(v), [name, v]);
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('crates', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('crates'));
// The running level, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__crates.game.current; return { lv: g.lv, me: g.me, crates: [...g.crates], steps: g.steps, pushes: g.pushes }; });
const KEY = { u: 'ArrowUp', r: 'ArrowRight', d: 'ArrowDown', l: 'ArrowLeft' };
// Types a row of steps and waits until each one is taken.
const type = async (p, steps) => { for (const ch of steps) { const n = Number(await attr(p, 'steps')); await p.keyboard.press(KEY[ch.toLowerCase()]); await waitAttr(p, 'steps', n + 1); } };
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-crates]'); await p.waitForSelector('.crates canvas');
};
// Closing saves the level; the wait lets that write land before a test writes its own.
const close = async (p) => { await p.click('.crates button[aria-label="Close"]'); await p.waitForSelector('.crates', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-crates]'); await p.waitForSelector('.crates canvas'); };
try {
  const A = await mk(`cr${s}@x.com`, { viewport: { width: 1000, height: 760 } });
  const levels = await A.evaluate(async () => (await import('/src/lib/games/crates.ts')).LEVELS);
  // A way through every level, worked out here by the tool that made the levels.
  const ways = levels.map((rows) => solve(rows) ?? '');

  // The rules, run in the page.
  const rules = await A.evaluate(async (ways) => {
    const m = await import('/src/lib/games/crates.ts');
    const D = (ch) => 'urdl'.indexOf(ch.toLowerCase()) + 1;
    const out = {};
    out.count = m.LEVELS.length;
    // Every level: as many crates as spots, one worker, a wall all around, and the way through ends with every crate on a spot.
    out.sound = m.LEVELS.every((rows, lv) => {
      const r = m.room(lv), text = rows.join('');
      const closed = rows[0].split('').every((c) => c === '#') && rows[rows.length - 1].split('').every((c) => c === '#') && rows.every((row) => row.length === r.w && row[0] === '#' && row[r.w - 1] === '#');
      return closed && r.crates.length === r.spots && r.crates.length >= 1 && (text.match(/[@+]/g) ?? []).length === 1 && !m.solved(m.newGame(lv));
    });
    out.unsolved = [];
    m.LEVELS.forEach((_, lv) => {
      const g = m.newGame(lv);
      let good = ways[lv].length > 0;
      for (const ch of ways[lv]) if (m.step(g, D(ch)) !== (ch < 'a' ? 2 : 1)) good = false;
      if (!good || !m.solved(g) || g.steps !== ways[lv]) out.unsolved.push(lv + 1);
    });
    out.harder = m.room(0).crates.length === 1 && m.room(m.LEVELS.length - 1).crates.length >= 4;
    // Level 1 by hand: '######', '### ##', '# @ ##', '# $  #', '#   .#', '######'
    const g = m.newGame(0), r = m.room(0), at = (x, y) => y * r.w + x;
    out.start = g.me === at(2, 2) && g.crates.join() === String(at(2, 3)) && g.steps === '' && m.home(g) === 0;
    out.wall = m.step(g, 1) === 0 && g.me === at(2, 2) && g.steps === '';
    const h = m.newGame(0);
    // Down: the crate moves from 2,3 to 2,4; down again: it stands against the wall and does not move.
    out.push = m.step(h, 3) === 2 && h.me === at(2, 3) && h.crates[0] === at(2, 4) && h.pushes === 1 && h.steps === 'D';
    out.shut = m.step(h, 3) === 0 && h.me === at(2, 3) && h.crates[0] === at(2, 4) && h.steps === 'D';
    out.cornerNot = m.cornered(h) === -1;
    // Round the crate and push it left into the corner 1,4: it is stuck there.
    for (const ch of 'rdL') m.step(h, D(ch));
    out.corner = h.crates[0] === at(1, 4) && m.cornered(h) === 0 && !m.solved(h);
    // Steps back, one by one, to the very start.
    let n = 0; while (m.undo(h)) n++;
    out.undo = n === 4 && h.me === at(2, 2) && h.crates[0] === at(2, 3) && h.pushes === 0 && h.steps === '' && !m.undo(h);
    // Two crates in a row cannot be pushed (level 5: '#######', '#.  ###', '#. $###', '#  $@##', '#     #', '#######').
    const r4 = m.room(4);
    out.two = (() => { const x = m.newGame(4); x.crates = [3 * r4.w + 3, 3 * r4.w + 2]; x.me = 3 * r4.w + 4; return m.step(x, 4) === 0 && x.me === 3 * r4.w + 4; })();
    // A solved level takes no more steps.
    const done = m.newGame(0); for (const ch of ways[0]) m.step(done, D(ch));
    out.over = m.solved(done) && m.step(done, 1) === 0 && m.step(done, 4) === 0 && done.steps === ways[0];
    // The way to a place goes round the crates; a place behind a wall has none.
    const w = m.newGame(0);
    out.way = m.wayTo(w, at(2, 4)).length === 4 && m.wayTo(w, at(2, 3)) === undefined && m.wayTo(w, at(0, 0)) === undefined && m.wayTo(w, w.me).length === 0 && m.nextTo(w, at(2, 3)) === 3 && m.nextTo(w, at(2, 4)) === 0;
    // Stored data is read like anything from outside.
    const good = m.gameFrom({ lv: 0, steps: 'D' });
    out.from = !!good && good.crates[0] === at(2, 4) && good.pushes === 1;
    out.bad = [{ lv: 0, steps: 'd' }, { lv: 0, steps: 'DD' }, { lv: 0, steps: 'uu' }, { lv: 99, steps: '' }, { lv: -1, steps: '' }, { lv: 0.5, steps: '' }, { lv: 0, steps: 'x' }, { lv: 0, steps: 5 }, { lv: 0, steps: 'u'.repeat(6000) }, null, 'x', {}].every((k) => m.gameFrom(k) === undefined);
    // Which levels are open: three past the first one that is not done.
    const best = (done) => m.LEVELS.map((_, i) => (done.includes(i) ? 9 : 0));
    out.open = [m.reachable({ best: best([]) }), m.reachable({ best: best([0]) }), m.reachable({ best: best([0, 2]) }), m.reachable({ best: m.LEVELS.map(() => 9) })].join();
    // A challenge takes its level from its part of the set, and the same number gives the same level.
    out.duel = m.BANDS.every((band) => [0, 0.2, 0.5, 0.999].every((x) => { const lv = m.duelLevel(band.id, () => x); return lv >= band.from && lv <= band.to && lv === m.duelLevel(band.id, () => x); })) && m.duelLevel('nonsense', () => 0) === m.BANDS[0].from;
    return out;
  }, ways);
  check('thirty levels of our own, each closed by a wall, with a crate for every spot', rules.count === 30 && rules.sound);
  check(`every level can be finished (${rules.unsolved.join() || 'all'})`, rules.unsolved.length === 0);
  check('the levels grow: one crate at the start, four at the end', rules.harder);
  check('rules: the start of level 1', rules.start);
  check('rules: a wall stops the worker', rules.wall);
  check('rules: a crate is pushed, and not through a wall', rules.push && rules.shut);
  check('rules: two crates in a row cannot be pushed', rules.two);
  check('rules: a crate in a corner is told, one against a wall is not', rules.corner && rules.cornerNot);
  check('rules: every step can be taken back', rules.undo);
  check('rules: a solved level takes no more steps', rules.over);
  check('rules: the way to a place goes round crates and walls', rules.way);
  check('stored data: steps are played again by the rules, broken ones are dropped', rules.from && rules.bad);
  check(`which levels are open (${rules.open})`, rules.open === '2,3,3,29');
  check('a challenge takes its level from its part of the set', rules.duel);

  // On a computer: the keys.
  await openGame(A);
  check('a first visit opens level 1 with nothing done', (await attr(A, 'crates')) === 'play' && (await attr(A, 'level')) === '1' && (await attr(A, 'steps')) === '0' && (await A.textContent('.crates [data-best]')) === '–' && (await A.isDisabled('.crates button[name=cr-undo]')) && (await A.isDisabled('.crates button[name=cr-prev]')));
  check('the row of buttons', (await A.$$eval('.crates .gameacts button', (els) => els.map((e) => e.textContent).join())) === 'Step back,Start again,Challenge');
  await shot(A, 'crates-desktop');
  await type(A, 'D');
  check('an arrow key pushes the crate', (await game(A)).steps === 'D' && (await attr(A, 'steps')) === '1' && !(await A.isDisabled('.crates button[name=cr-undo]')));
  await A.keyboard.press('ArrowDown'); await A.waitForTimeout(250);
  check('a step into a crate that cannot move is no step', (await attr(A, 'steps')) === '1');
  await A.keyboard.press('z'); await waitAttr(A, 'steps', 0);
  check('Z takes the step back', (await game(A)).steps === '' && (await game(A)).pushes === 0);
  await type(A, 'D'); await A.click('.crates button[name=cr-undo]'); await waitAttr(A, 'steps', 0);
  check('"Step back" does the same', (await game(A)).crates.join() === String((await game(A)).me + 6));
  // Into the corner: the game says so; "Start again" asks first.
  await type(A, 'DrdL');
  check('a crate in a corner is told', /stuck in a corner/.test(await A.textContent('[data-crstatus]')));
  await shot(A, 'crates-stuck');
  await A.click('.crates button[name=cr-restart]');
  check('"Start again" asks first', /Start this level again/.test(await A.textContent('.crates .gameacts')));
  await A.click('.crates button[name=cr-ask-no]');
  check('"Keep playing" keeps the steps', (await attr(A, 'steps')) === '4');
  await A.keyboard.press('r'); await A.click('.crates button[name=cr-ask-yes]'); await waitAttr(A, 'steps', 0);
  check('the level starts again', (await game(A)).steps === '');

  // What is kept: a level left in the middle is there again, also after the page is loaded anew.
  await type(A, ways[0].slice(0, 3));
  await reopen(A);
  check('a level left in the middle is taken up', (await game(A)).steps === ways[0].slice(0, 3) && (await attr(A, 'steps')) === '3');
  await close(A); await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
  check('also after the page is loaded anew', (await game(A)).steps === ways[0].slice(0, 3));
  await type(A, ways[0].slice(3));
  await waitAttr(A, 'crates', 'solved');
  check('the level is done: the end is shown with the steps, and it is the best', /Level done!/.test(await A.textContent('.crover')) && (await A.textContent('.crover')).includes(`${ways[0].length} steps`) && /Your best!/.test(await A.textContent('.crover')) && (await A.textContent('.crates [data-best]')) === String(ways[0].length));
  await shot(A, 'crates-done');
  await A.keyboard.press('ArrowUp'); await A.waitForTimeout(200);
  check('a finished level takes no more steps', (await attr(A, 'steps')) === String(ways[0].length) && (await A.isDisabled('.crates button[name=cr-undo]')));
  await A.click('.crates button[name=cr-next]'); await waitAttr(A, 'level', 2);
  check('"Next level" opens level 2', (await attr(A, 'crates')) === 'play' && (await attr(A, 'steps')) === '0');
  await A.waitForTimeout(300);
  const k1 = await kept(A);
  check('kept on the device: the level, and the best result of level 1', k1.level === 1 && k1.best['0'] === ways[0].length && Object.keys(k1.best).length === 1 && k1.game === undefined);

  // The levels that are open: three past the first that is not done.
  await A.click('.crates button[name=cr-next-level]'); await waitAttr(A, 'level', 3);
  await A.click('.crates button[name=cr-next-level]'); await waitAttr(A, 'level', 4);
  check('level 4 is the last one open when only level 1 is done', await A.isDisabled('.crates button[name=cr-next-level]'));
  await A.click('.crates button[name=cr-prev]'); await waitAttr(A, 'level', 3);
  await type(A, ways[2].slice(0, ways[2].search(/[A-Z]/) + 1));
  await A.click('.crates button[name=cr-prev]');
  check('leaving a level with pushes in it asks first', /Go to level 2/.test(await A.textContent('.crates .gameacts')));
  await A.click('.crates button[name=cr-ask-yes]'); await waitAttr(A, 'level', 2);

  // A worse result does not replace the best; a better one does.
  await close(A);
  await keep(A, { level: 0, best: { 0: 5, 1: 400 }, game: { lv: 0, steps: 'D' } });
  await A.click('.apps button[name=app-crates]'); await A.waitForSelector('.crates canvas');
  check('stored: the level, its steps and the best are taken up', (await attr(A, 'level')) === '1' && (await game(A)).steps === 'D' && (await A.textContent('.crates [data-best]')) === '5');
  await A.keyboard.press('z'); await waitAttr(A, 'steps', 0);
  await type(A, ways[0]); await waitAttr(A, 'crates', 'solved');
  check('a worse result does not replace the best', (await A.textContent('.crates [data-best]')) === '5' && !/Your best/.test(await A.textContent('.crover')));
  await A.click('.crates button[name=cr-next]'); await waitAttr(A, 'level', 3);
  check('after the end comes the next level that is not done', (await attr(A, 'level')) === '3');
  await A.click('.crates button[name=cr-prev]'); await waitAttr(A, 'level', 2);
  await type(A, ways[1]); await waitAttr(A, 'crates', 'solved');
  check('a better result replaces it', (await A.textContent('.crates [data-best]')) === String(ways[1].length) && /Your best/.test(await A.textContent('.crover')));
  // Broken stored data: a new start.
  await close(A);
  await keep(A, { level: 77, best: { 0: -4, 3: 'x', 99: 5 }, game: { lv: 0, steps: 'DDDD' } });
  await A.click('.apps button[name=app-crates]'); await A.waitForSelector('.crates canvas');
  check('broken stored data is replaced by a new start', (await attr(A, 'level')) === '1' && (await attr(A, 'steps')) === '0' && (await A.textContent('.crates [data-best]')) === '–');
  // All done: the last level leads back to the first.
  await close(A);
  await keep(A, { level: 29, best: Object.fromEntries(levels.map((_, i) => [i, i === 29 ? 0 : 50])) });
  await A.click('.apps button[name=app-crates]'); await A.waitForSelector('.crates canvas');
  check('with the others done, level 30 is open', (await attr(A, 'level')) === '30');
  await A.evaluate((way) => { window.__crates.todo.current = [...way].map((ch) => 'urdl'.indexOf(ch.toLowerCase()) + 1); }, ways[29]);
  await A.waitForSelector('.crates[data-crates=solved]', { timeout: 40000 });
  check('a row of waiting steps is taken to the end, and the last level says that all are done', /Every level is done!/.test(await A.textContent('.crover')) && /Back to level 1/.test(await A.textContent('.crover')));
  await close(A);

  // On a phone: swipes and taps, and the page does not move.
  const P = await mk(`crp${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await openGame(P, true);
  const box = await P.evaluate(() => { const r = document.querySelector('.crfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const fits = await P.evaluate(() => { const m = document.querySelector('.gamemodal.crates').getBoundingClientRect(), f = document.querySelector('.crfield').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth + 1 && m.bottom <= innerHeight + 1 && f.left >= 0 && f.right <= innerWidth && f.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
  check('phone: the window and the room fit the screen', fits && box.w > 300);
  await shot(P, 'crates-phone');
  const cellAt = (x, y) => ({ x: box.x + (x + 0.5) * box.w / 6, y: box.y + (y + 0.5) * box.h / 6 });
  const swipe = async (fx, fy, tx, ty) => {
    const cdp = await P.context().newCDPSession(P);
    const pt = (x, y) => [{ x, y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(fx, fy) });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(fx + (tx - fx) * i / 6, fy + (ty - fy) * i / 6) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
  const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  await swipe(mid.x, mid.y, mid.x, mid.y + 50); await waitAttr(P, 'steps', 1);
  check('phone: a swipe down pushes the crate', (await game(P)).steps === 'D');
  await swipe(mid.x, mid.y, mid.x - 50, mid.y); await waitAttr(P, 'steps', 2);
  check('phone: a swipe left walks', (await game(P)).steps === 'Dl' && (await P.evaluate(() => scrollY)) === 0);
  // A tap on a free place walks there the shortest way; a tap on the crate next to the worker pushes it.
  const up = cellAt(3, 1); await P.touchscreen.tap(up.x, up.y);
  await P.waitForFunction(() => window.__crates.game.current.me === 1 * 6 + 3 && !window.__crates.todo.current.length);
  check('phone: a tap sends the worker to that place', (await game(P)).steps.length === 6 && (await game(P)).pushes === 1);
  await P.click('.crates button[name=cr-restart]'); await P.click('.crates button[name=cr-ask-yes]'); await waitAttr(P, 'steps', 0);
  const crate = cellAt(2, 3); await P.touchscreen.tap(crate.x, crate.y); await waitAttr(P, 'steps', 1);
  check('phone: a tap on the crate next to the worker pushes it', (await game(P)).steps === 'D');
  const wall = cellAt(0, 0); await P.touchscreen.tap(wall.x, wall.y); await P.waitForTimeout(250);
  check('phone: a tap on a wall does nothing', (await game(P)).steps === 'D');
  // "How to play".
  await P.click('.crates button[name=game-about]');
  check('"How to play" tells the rule', /only be pushed, never pulled/.test(await P.textContent('.gabout')));
  await P.click('.crates button[name=game-about-ok]');
  // The light look.
  await P.evaluate(() => document.documentElement.classList.add('light')); await P.waitForTimeout(300);
  await shot(P, 'crates-phone-light');
  await P.evaluate(() => document.documentElement.classList.remove('light'));

  check('no page errors', errors.length === 0);
  if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED:', e.message); ok = false; } finally { await b.close(); }
console.log(ok ? 'CRATES OK' : 'CRATES FAILED');
process.exit(ok ? 0 : 1);
