// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Fives, the bead puzzle for one player. The rules, the mouse and the keys on a computer, taps on a
// phone, what is kept on the device, playing with no connection, and the beads in every skin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const N = 9;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const settled = (p) => p.waitForFunction(() => document.querySelector('.fives')?.dataset.busy === '0' && !document.querySelector('.fvbead.gone, .fvbead.fresh'));
const board = (p) => p.evaluate(() => [...document.querySelectorAll('.fvcell')].map((c) => Number(c.dataset.c ?? 0)));
const soon = (p) => p.evaluate(() => [...document.querySelectorAll('.fvcell[data-soon]')].map((c) => [Number(c.dataset.p), Number(c.dataset.soon)]));
const score = (p) => p.evaluate(() => Number(document.querySelector('.fives [data-score]').textContent));
const best = (p) => p.evaluate(() => Number(document.querySelector('.fives [data-best]').textContent));
const status = (p) => p.textContent('.fives [data-fvstatus]');
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('fives', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('fives'));
const count = (c) => c.filter(Boolean).length;
const same = (a, c) => a.length === c.length && a.every((v, i) => v === c[i]);
// Worked out here and not by the app: is there a straight run of five equal beads anywhere?
const hasLine = (c) => {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (const [dy, dx] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const v = c[y * N + x]; if (!v) continue;
    let k = 1; while (k < 5) { const yy = y + dy * k, xx = x + dx * k; if (yy < 0 || yy >= N || xx < 0 || xx >= N || c[yy * N + xx] !== v) break; k++; }
    if (k === 5) return true;
  }
  return false;
};
// Can a bead walk from one cell to another through free cells? (flood fill, written here)
const reach = (c, from) => { const seen = new Set([from]), q = [from]; while (q.length) { const p = q.pop(), x = p % N; for (const t of [p - N, p + N, x ? p - 1 : -1, x < N - 1 ? p + 1 : -1]) if (t >= 0 && t < N * N && !c[t] && !seen.has(t)) { seen.add(t); q.push(t); } } seen.delete(from); return seen; };
const cell = (p, i) => p.click(`.fvcell[data-p="${i}"]`);
const play = async (p, from, to) => { await cell(p, from); await cell(p, to); await p.waitForFunction(([f, t]) => { const q = (i) => document.querySelector(`.fvcell[data-p="${i}"]`); return document.querySelector('.fives').dataset.busy === '0' && !q(f).classList.contains('sel') && !q(f).dataset.c; }, [from, to]); await settled(p); };
const empty = () => Array(N * N).fill(0);
const put = (pairs) => { const c = empty(); for (const [p, v] of pairs) c[p] = v; return c; };
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-fives]'); await p.waitForSelector('.fives .fvbead');
};
const close = async (p) => { await p.click('.fives button[aria-label="Close"]'); await p.waitForSelector('.fives', { state: 'detached' }); await p.waitForTimeout(150); };
const start = async (p, k) => { await keep(p, k); await p.click('.apps button[name=app-fives]'); await p.waitForSelector('.fives .fvbead'); };
// A random legal move: a bead and a free cell it can reach.
const anyMove = (c, avoid = new Set()) => { for (let from = 0; from < N * N; from++) { if (!c[from]) continue; const to = [...reach(c, from)].find((t) => !avoid.has(t)); if (to !== undefined) return [from, to]; } return null; };
try {
  const A = await mk(`fa${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules.
  const rules = await A.evaluate(async () => {
    const f = await import('/src/lib/games/fives.ts');
    const N = f.N, put = (pairs) => { const c = Array(N * N).fill(0); for (const [p, v] of pairs) c[p] = v; return c; };
    const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const row = put([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 2]]);
    const four = put([[0, 1], [1, 1], [2, 1], [3, 1], [5, 1]]);
    const diag = put([[0, 3], [10, 3], [20, 3], [30, 3], [40, 3], [50, 3]]);
    const anti = put([[8, 4], [16, 4], [24, 4], [32, 4], [40, 4]]);
    const wrap = put([[7, 1], [8, 1], [9, 1], [10, 1], [11, 1]]);
    const cross = put([[36, 5], [37, 5], [38, 5], [39, 5], [40, 5], [4, 5], [13, 5], [22, 5], [31, 5]]);
    const wall = put([[0, 1], [1, 2], [9, 3]]);
    const round = put([[0, 1], [1, 2], [10, 2]]);
    const g0 = f.gameFrom({ c: put([[0, 1], [1, 1], [2, 1], [3, 1], [22, 1], [60, 2]]), n: [[80, 2], [79, 3], [78, 4]], score: 0, moves: 0 });
    const cleared = f.move(g0, 22, 4, seeded(1));
    const quiet = f.move(g0, 60, 61, seeded(1));
    const onSoon = f.move(g0, 60, 80, seeded(1));
    const g2 = f.gameFrom({ c: put([[72, 2], [73, 2], [74, 2], [75, 2], [0, 1]]), n: [[76, 2], [10, 3], [11, 4]], score: 7, moves: 3 });
    const late = f.move(g2, 0, 1, seeded(1));
    const one = f.move(f.gameFrom({ c: put([[0, 1], [1, 1], [2, 1], [3, 1], [13, 1]]), n: [[80, 2], [79, 3], [78, 4]], score: 0, moves: 0 }), 13, 4, seeded(5));
    // A whole game by chance, twice from the same seed: it must be the same game, and keep its rules all the way.
    const run = (seed) => {
      const rnd = seeded(seed), pickr = seeded(seed + 99);
      let g = f.newGame(rnd), fine = true, moves = 0, frees = 0;
      const first = { beads: g.cells.filter(Boolean).length, next: g.next.length, colours: Math.max(...g.cells, ...g.next.map((x) => x.c)) };
      while (!g.over && moves < 4000) {
        const from = g.cells.map((v, i) => (v ? i : -1)).filter((i) => i >= 0), free = g.cells.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
        let r; for (let k = 0; k < 200 && !r; k++) r = f.move(g, from[Math.floor(pickr() * from.length)], free[Math.floor(pickr() * free.length)], rnd);
        if (!r) break;
        const was = g.cells.filter(Boolean).length, now = r.game.cells.filter(Boolean).length, out = r.cleared.length + r.cleared2.length;
        if (now !== was + r.landed.length - out || r.game.score !== g.score + f.points(r.cleared.length) + f.points(r.cleared2.length)) fine = false;
        if (r.cleared.length && now && r.landed.length) fine = false;
        if (r.cleared.length) frees++;
        if (r.game.cells.some((v, p) => v && f.linesAt(r.game.cells, p).length)) fine = false;
        if (!r.game.over && (r.game.next.length < 1 || new Set(r.game.next.map((x) => x.p)).size !== r.game.next.length || r.game.next.some((x) => r.game.cells[x.p] || x.c < 1 || x.c > f.coloursAt(r.game.score)))) fine = false;
        if (r.game.over !== r.game.cells.every(Boolean)) fine = false;
        const back = f.gameFrom(JSON.parse(JSON.stringify(f.toKept(r.game))));
        if (!r.game.over && JSON.stringify(back) !== JSON.stringify(r.game)) fine = false;
        g = r.game; moves++;
      }
      return { fine, moves, over: g.over, score: g.score, cells: g.cells.join(''), first };
    };
    const r1 = run(7), r2 = run(7), r3 = run(8);
    return {
      row: f.linesAt(row, 2).join(), four: f.linesAt(four, 2).length, diag: f.linesAt(diag, 20).join(), anti: f.linesAt(anti, 8).join(),
      wrap: f.linesAt(wrap, 9).length, cross: f.linesAt(cross, 40).length, crossSide: f.linesAt(cross, 4).join(), points: [4, 5, 6, 7, 9].map(f.points).join(),
      colours: [0, 99, 100, 399, 400, 5000].map(f.coloursAt).join(),
      shut: f.path(wall, 0, 40) === undefined, round: f.path(round, 0, 2)?.length, taken: f.path(round, 0, 1) === undefined, self: f.path(round, 0, 0) === undefined, none: f.path(round, 5, 6) === undefined,
      way: (() => { const w = f.path(round, 0, 20); return !!w && w[0] === 0 && w[w.length - 1] === 20 && w.every((p, i) => i === 0 || (!round[p] && [1, N].includes(Math.abs(p - w[i - 1])))); })(),
      cleared: cleared && { n: cleared.cleared.length, score: cleared.game.score, landed: cleared.landed.length, beads: cleared.game.cells.filter(Boolean).length, next: JSON.stringify(cleared.game.next) === JSON.stringify(g0.next), moves: cleared.game.moves },
      quiet: quiet && { landed: quiet.landed.map((x) => `${x.p}:${x.c}`).join(), beads: quiet.game.cells.filter(Boolean).length, score: quiet.game.score, next: quiet.game.next.length },
      onSoon: onSoon && { landed: onSoon.landed.map((x) => x.p), beads: onSoon.game.cells.filter(Boolean).length },
      late: late && { cleared2: late.cleared2.map((x) => x.p).join(), score: late.game.score, row: late.game.cells.slice(72, 77).join('') },
      one: one && { landed: one.landed.length, beads: one.game.cells.filter(Boolean).length, score: one.game.score },
      bad: f.move(g0, 5, 6) === undefined && f.move(g0, 0, 1) === undefined && f.move({ ...g0, over: true }, 60, 61) === undefined,
      r1, same: r1.cells === r2.cells && r1.score === r2.score && r1.moves === r2.moves, other: r1.cells !== r3.cells, r3: { fine: r3.fine, over: r3.over, moves: r3.moves },
      kept: [f.gameFrom(undefined), f.gameFrom({ c: 'x', n: [] }), f.gameFrom({ c: Array(81).fill(0), n: [[0, 1]] }), f.gameFrom({ c: put([[0, 9]]), n: [[5, 1]] }), f.gameFrom({ c: put([[0, 1]]), n: [] }), f.gameFrom({ c: put([[0, 1]]), n: [[0, 1]] }), f.gameFrom({ c: put([[0, 1]]), n: [[5, 1], [5, 2]] }), f.gameFrom({ c: put([[0, 1]]), n: [[5, 8]] }), f.gameFrom({ c: put([[0, 1]]), n: [[81, 1]] }), f.gameFrom({ c: put([[0, 1]]), n: [[1, 1], [2, 1], [3, 1], [4, 1]] }), f.gameFrom({ c: [1, 2], n: [[1, 1]] }), f.gameFrom({ c: Array(81).fill(1), n: [[1, 1]] })].every((x) => x === undefined),
      keptScore: f.gameFrom({ c: put([[0, 1]]), n: [[5, 1]], score: -4, moves: 'x' }),
    };
  });
  check('rules: five in a row are a line, the sixth bead of another colour is not part of it', rules.row === '0,1,2,3,4' && rules.four === 0);
  check('rules: slanted lines count both ways, also six long', rules.diag === '0,10,20,30,40,50' && rules.anti === '8,16,24,32,40');
  check('rules: a line does not run on over the edge into the next row', rules.wrap === 0);
  check('rules: two lines that cross are cleared together', rules.cross === 9 && rules.crossSide === '4,13,22,31,40');
  check('rules: points 10, 18, 28 for 5, 6, 7 beads, 54 for nine; nothing for four', rules.points === '0,10,18,28,54');
  check('rules: five colours first, the sixth at 100 points, the seventh at 400', rules.colours === '5,5,6,6,7,7');
  check('rules: a bead only goes where free cells lead', rules.shut && rules.taken && rules.self && rules.none && rules.way && rules.round === 7);
  check('rules: a move that makes a line clears it, gives points, and nothing lands', rules.cleared.n === 5 && rules.cleared.score === 10 && rules.cleared.landed === 0 && rules.cleared.beads === 1 && rules.cleared.next && rules.cleared.moves === 1);
  check('rules: after any other move the three shown beads land where shown', rules.quiet.landed === '80:2,79:3,78:4' && rules.quiet.beads === 9 && rules.quiet.score === 0 && rules.quiet.next === 3);
  check('rules: a bead moved onto a shown cell sends that new bead elsewhere', rules.onSoon.beads === 9 && rules.onSoon.landed.length === 3 && !rules.onSoon.landed.includes(80) && rules.onSoon.landed.includes(79));
  check('rules: a line made by a landing bead is cleared too', rules.late.cleared2 === '72,73,74,75,76' && rules.late.score === 17 && rules.late.row === '00000');
  check('rules: a board cleared to the last bead gets new beads at once', rules.one.landed === 3 && rules.one.beads === 3 && rules.one.score === 10);
  check('rules: no move from a free cell, onto a bead, or after the end', rules.bad);
  check(`rules: a new game has five beads and three to come, in five colours`, rules.r1.first.beads === 5 && rules.r1.first.next === 3 && rules.r1.first.colours <= 5);
  check(`rules: a whole game by chance keeps every rule to the full board (${rules.r1.moves} and ${rules.r3.moves} moves)`, rules.r1.fine && rules.r1.over && rules.r3.fine && rules.r3.over && rules.r1.moves > 15);
  check('rules: the same seed and the same moves give the same game, another seed another one', rules.same && rules.other);
  check('stored data that is no real game is dropped', rules.kept && rules.keptScore?.score === 0 && rules.keptScore?.moves === 0);

  // On a computer: the row in Apps, the mouse.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Lines next to the other games', !!(await A.$('.apps button[name=app-fives]')) && !!(await A.$('.apps button[name=app-doubles]')));
  await A.click('.apps button[name=app-fives]'); await A.waitForSelector('.fives .fvbead');
  let c = await board(A), sn = await soon(A);
  check('a new game: 9 by 9, five beads, three shown to come, score 0', c.length === 81 && count(c) === 5 && sn.length === 3 && sn.every(([p]) => !c[p]) && (await score(A)) === 0);
  check('the Next box shows the same three colours', (await A.locator('.fvnextrow .fvbead:not(.none)').count()) === 3 && (await A.getAttribute('.fvnext', 'aria-label')).split(',').length === 3);
  let good = true, made = 0;
  for (let i = 0; i < 12 && (await A.getAttribute('.fives', 'data-fives')) === 'play'; i++) {
    const before = await board(A), coming = await soon(A), sc = await score(A);
    const mv = anyMove(before, new Set(coming.map(([p]) => p))); if (!mv) break;
    await play(A, mv[0], mv[1]);
    const after = await board(A); made++;
    if (hasLine(after)) good = false;
    if ((await score(A)) === sc) {
      // Nothing was cleared: the bead moved, and the three shown beads are where they were shown.
      if (after[mv[1]] !== before[mv[0]] || after[mv[0]] || count(after) !== count(before) + 3 || !coming.every(([p, v]) => after[p] === v)) good = false;
    }
    const nx = await soon(A); if (nx.length !== 3 || nx.some(([p]) => after[p])) good = false;
  }
  check(`mouse: ${made} moves, each bead goes where it is sent and the shown beads land`, good && made === 12);
  await shot(A, 'fives-desktop');
  const sel0 = (await board(A)).findIndex(Boolean);
  await cell(A, sel0);
  check('a chosen bead is marked, and the game says what to do next', (await A.$(`.fvcell.sel[data-p="${sel0}"]`)) && (await status(A)).includes('free cell'));
  await shot(A, 'fives-play');
  const anim = (p) => p.evaluate(() => { const el = document.querySelector('.fvcell.sel .fvball'); return el ? getComputedStyle(el).animationName : ''; });
  check('the chosen ball bounces on the spot, and its shadow follows', (await anim(A)) === 'fvjump' && (await A.evaluate(() => getComputedStyle(document.querySelector('.fvcell.sel .fvbead'), '::after').animationName)) === 'fvshade');
  const jump = await A.evaluate(async () => { const el = document.querySelector('.fvcell.sel .fvball'), cellBox = el.closest('.fvcell').getBoundingClientRect(); let top = 1e9, low = -1e9; for (let i = 0; i < 40; i++) { const r = el.getBoundingClientRect(); top = Math.min(top, r.top); low = Math.max(low, r.top); await new Promise((f) => setTimeout(f, 20)); } return { rise: low - top, inside: top >= cellBox.top - 1, cell: cellBox.height }; });
  check(`the bounce is a real jump (${jump.rise.toFixed(1)} px in a ${jump.cell.toFixed(0)} px cell) and stays inside its cell`, jump.rise >= jump.cell * 0.1 && jump.inside);
  await cell(A, sel0);
  check('a second click lets the bead go', !(await A.$('.fvcell.sel')));
  // Signs: off at first, the button puts a sign on every ball and that choice is kept.
  check('balls carry no sign at first', (await A.locator('.fvball svg').count()) === 0 && (await A.getAttribute('.fives button[name=fv-signs]', 'aria-pressed')) === 'false');
  await A.click('.fives button[name=fv-signs]');
  check('Signs puts a sign on every ball, also in the Next box', (await A.locator('.fvcell[data-c] .fvball svg').count()) === count(await board(A)) && (await A.locator('.fvnextrow .fvball svg').count()) === 3 && (await A.getAttribute('.fives button[name=fv-signs]', 'aria-pressed')) === 'true');
  await close(A); await A.click('.apps button[name=app-fives]'); await A.waitForSelector('.fives .fvbead');
  check('the choice of signs is kept', (await A.locator('.fvcell[data-c] .fvball svg').count()) > 0);
  await A.click('.fives button[name=fv-signs]');
  check('Signs again takes them away', (await A.locator('.fvball svg').count()) === 0);
  const other = (await board(A)).findIndex((v, i) => v && i !== sel0);
  await cell(A, sel0); await cell(A, other);
  check('a click on another bead chooses that one instead', !!(await A.$(`.fvcell.sel[data-p="${other}"]`)) && (await A.locator('.fvcell.sel').count()) === 1);
  await cell(A, other);

  // Kept on the device: closing the window, and a restart of the app.
  const keptBoard = await board(A), keptSoon = JSON.stringify(await soon(A)), keptScore = await score(A);
  await close(A); await A.click('.apps button[name=app-fives]'); await A.waitForSelector('.fives .fvbead');
  check('the game is still there after closing the window', same(await board(A), keptBoard) && JSON.stringify(await soon(A)) === keptSoon && (await score(A)) === keptScore);
  await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
  check('the game and the beads to come are still there after a restart', same(await board(A), keptBoard) && JSON.stringify(await soon(A)) === keptSoon && (await score(A)) === keptScore);

  // New game asks first while a game runs.
  await A.click('.fives button[name=fv-new]');
  check('New game asks before a running game is lost', !!(await A.$('.fives button[name=fv-new-yes]')));
  await A.click('.fives button[name=fv-new-no]');
  check('"Keep playing" keeps it', same(await board(A), keptBoard));
  await A.click('.fives button[name=fv-new]'); await A.click('.fives button[name=fv-new-yes]');
  check('"Start over" starts a new game', count(await board(A)) === 5 && (await score(A)) === 0);
  await A.click('.fives button[name=fv-new]');
  check('a game without a move is replaced without asking', !(await A.$('.fives button[name=fv-new-yes]')) && count(await board(A)) === 5);

  // A line, the points and the best score.
  await close(A);
  await start(A, { best: 4, game: { c: put([[0, 1], [1, 1], [2, 1], [3, 1], [22, 1], [60, 2], [9, 3], [10, 3], [18, 4]]), n: [[80, 2], [79, 3], [78, 4]], score: 0, moves: 0 } });
  check('the stored best score is shown', (await best(A)) === 4);
  await play(A, 22, 4);
  c = await board(A);
  check('five in a row leave the board: 10 points, nothing lands, the best score follows', count(c) === 4 && !c.slice(0, 5).some(Boolean) && (await score(A)) === 10 && (await best(A)) === 10 && JSON.stringify(await soon(A)) === '[[78,4],[79,3],[80,2]]');
  // A bead that is shut in.
  await close(A);
  await start(A, { best: 10, game: { c: put([[0, 1], [1, 2], [9, 3], [40, 4]]), n: [[80, 2], [79, 3], [78, 4]], score: 0, moves: 0 } });
  await cell(A, 0); await cell(A, 44);
  check('no free way: the game says so and nothing moves', (await status(A)).includes('No free way') && (await board(A))[0] === 1 && count(await board(A)) === 4 && !!(await A.$('.fvcell.sel[data-p="0"]')) && !!(await A.$('.fvcell.nope[data-p="44"]')));
  await cell(A, 40); await cell(A, 44); await settled(A);
  // A click on a free cell with nothing chosen does nothing.
  const idle = await board(A); await cell(A, 50);
  check('a click on a free cell with no bead chosen does nothing', same(await board(A), idle));

  // Keys: arrows walk, Enter takes and puts down.
  await close(A);
  await start(A, { best: 10, game: { c: put([[40, 1], [0, 2]]), n: [[80, 2], [79, 3], [78, 4]], score: 0, moves: 0 } });
  await A.keyboard.press('ArrowRight');
  check('keys: the first arrow shows the mark in the middle of the board', !!(await A.$('.fvcell.cur[data-p="40"]')));
  await A.keyboard.press('Enter'); await A.keyboard.press('ArrowRight'); await A.keyboard.press('d'); await A.keyboard.press('ArrowDown'); await A.keyboard.press('s'); await A.keyboard.press('ArrowLeft'); await A.keyboard.press('w');
  check('keys: arrows and W A S D walk over the board', !!(await A.$('.fvcell.cur[data-p="50"]')) && !!(await A.$('.fvcell.sel[data-p="40"]')));
  await A.keyboard.press(' '); await A.waitForFunction(() => document.querySelector('.fvcell[data-p="50"]').dataset.c === '1'); await settled(A);
  c = await board(A);
  check('keys: Enter takes a bead, Space puts it down, and three beads land', c[50] === 1 && !c[40] && c[80] === 2 && c[79] === 3 && c[78] === 4);
  for (let i = 0; i < 12; i++) await A.keyboard.press('ArrowRight');
  check('keys: the mark stops at the edge', !!(await A.$('.fvcell.cur[data-p="53"]')));

  // The end: the board is full.
  await close(A);
  const full = Array.from({ length: 81 }, (_, p) => ((p % N) + 2 * Math.floor(p / N)) % 5 + 1); full[79] = 0; full[80] = 0;
  await start(A, { best: 10, game: { c: full, n: [[79, 6], [80, 7]], score: 320, moves: 90 } });
  await cell(A, 78); await cell(A, 79); await A.waitForSelector('.fvover');
  check('a full board ends the game, with the score', (await A.textContent('.fvover')).includes('The board is full') && (await A.textContent('.fvover')).includes('320') && (await A.getAttribute('.fives', 'data-fives')) === 'over' && count(await board(A)) === 81 && (await best(A)) === 320);
  await shot(A, 'fives-over');
  await close(A); await A.click('.apps button[name=app-fives]'); await A.waitForSelector('.fives .fvbead');
  check('a finished game is not kept: next time a new one waits, the best score stays', count(await board(A)) === 5 && (await score(A)) === 0 && (await best(A)) === 320);
  await close(A);
  await start(A, { best: 10, game: { c: full, n: [[79, 6], [80, 7]], score: 320, moves: 90 } });
  await cell(A, 78); await cell(A, 79); await A.waitForSelector('.fvover');
  await A.click('.fvover button[name=fv-again]');
  check('New game after the end', count(await board(A)) === 5 && !(await A.$('.fvover')) && (await score(A)) === 0);
  await A.keyboard.press('Escape'); await A.waitForSelector('.fives', { state: 'detached' });
  check('Escape closes the game', true);
  await A.waitForTimeout(150);

  // Stored data that was tampered with: the game starts fresh, nothing breaks.
  await start(A, { best: 'many', game: { c: [3, 5, 99], n: 'no', score: 'x' } });
  check('a broken stored game is replaced by a new one', count(await board(A)) === 5 && (await best(A)) === 0 && (await score(A)) === 0);

  // Every bead in every skin, Night Mode on and off: seven colours that differ, each clear on the board, each sign clear on its bead.
  await close(A);
  const seven = put([[10, 1], [12, 2], [14, 3], [16, 4], [28, 5], [30, 6], [32, 7], [34, 1], [46, 2], [48, 3], [50, 4], [52, 5], [64, 6], [66, 7], [20, 1], [21, 1], [22, 1], [38, 5], [39, 5]]);
  await keep(A, { best: 1260, game: { c: seven, n: [[40, 6], [58, 7], [4, 3]], score: 430, moves: 60 } });
  const look = () => A.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const over = (...cols) => { cv.clearRect(0, 0, 1, 1); for (const col of cols) { cv.fillStyle = col; cv.fillRect(0, 0, 1, 1); } return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = (rgb) => { const [r, g, bl] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
    const ratio = (a, d) => (Math.max(lum(a), lum(d)) + 0.05) / (Math.min(lum(a), lum(d)) + 0.05);
    const ground = over(getComputedStyle(document.querySelector('.fvboard')).backgroundColor, getComputedStyle(document.querySelector('.fvcell:not([data-c]):not(.sel)')).backgroundColor);
    const under = over(getComputedStyle(document.querySelector('.fvboard')).backgroundColor), grid = ratio(ground, under);
    let onBoard = 99, sign = 99; const cols = new Set();
    for (let k = 1; k <= 7; k++) {
      // A ball is shaded: its own colour and its dark side. One of the two must stand out from the board; the sign's ink from the colour.
      const el = document.querySelector(`.fvcell[data-c="${k}"] .fvball`), st = getComputedStyle(el), bead = over(st.getPropertyValue('--fvc')), dark = over(st.getPropertyValue('--fvd'));
      if (!st.backgroundImage.includes('radial-gradient')) onBoard = 0;
      cols.add(bead.join()); onBoard = Math.min(onBoard, Math.max(ratio(bead, ground), ratio(dark, ground))); sign = Math.min(sign, ratio(bead, over(st.color)));
    }
    const r = document.querySelector('.fvboard').getBoundingClientRect(), m = document.querySelector('.fives').getBoundingClientRect();
    return { n: cols.size, onBoard, sign, grid, fits: r.width > 250 && r.right <= m.right && Math.abs(r.width - r.height) < 1 };
  });
  await A.evaluate(() => localStorage.setItem('capetown.fives.signs', '1'));
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    const l = await look();
    check(`${skin} ${light ? 'light' : 'dark'}: seven glossy ball colours, each clear on the board (lowest ${l.onBoard.toFixed(1)}) and under its sign (lowest ${l.sign.toFixed(1)})`, l.n === 7 && l.onBoard >= 3 && l.sign >= 3 && l.fits);
    check(`${skin} ${light ? 'light' : 'dark'}: the grid stands out from the board (cell against board ${l.grid.toFixed(2)})`, l.grid >= 1.15);
    await shot(A, `fives-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); localStorage.removeItem('capetown.fives.signs'); });

  // On a phone: taps.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `fp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const box = await P.evaluate(() => { const r = document.querySelector('.fvboard').getBoundingClientRect(), k = document.querySelector('.fvcell').getBoundingClientRect(), bd = document.querySelector('.fives .body'); return { x: r.x, y: r.y, w: r.width, h: r.height, cell: k.width, scroll: bd.scrollHeight - bd.clientHeight, wide: document.documentElement.scrollWidth - innerWidth }; });
  check(`phone: the board fits the screen, cells ${box.cell.toFixed(0)} px, nothing to scroll`, box.x >= 0 && box.x + box.w <= 390 && box.y + box.h <= 780 && box.w >= 310 && box.cell >= 32 && box.scroll <= 1 && box.wide <= 0);
  good = true; made = 0;
  for (let i = 0; i < 8; i++) {
    const before = await board(P), coming = await soon(P), sc = await score(P);
    const mv = anyMove(before, new Set(coming.map(([p]) => p))); if (!mv) break;
    await P.tap(`.fvcell[data-p="${mv[0]}"]`); await P.tap(`.fvcell[data-p="${mv[1]}"]`);
    await P.waitForFunction((f) => !document.querySelector(`.fvcell[data-p="${f}"]`).dataset.c && document.querySelector('.fives').dataset.busy === '0', mv[0]); await settled(P);
    const after = await board(P); made++;
    if (hasLine(after) || after[mv[0]]) good = false;
    if ((await score(P)) === sc && (count(after) !== count(before) + 3 || after[mv[1]] !== before[mv[0]])) good = false;
  }
  check(`phone: ${made} moves by taps`, good && made === 8);
  await shot(P, 'fives-phone');

  // Quick to answer: a ball is chosen when the finger comes down, and a touch while a ball is on its way counts.
  const cdp = await ctx.newCDPSession(P);
  const mid = async (i) => { const r = await P.locator(`.fvcell[data-p="${i}"]`).boundingBox(); return [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }]; };
  const q0 = await board(P), one = q0.findIndex(Boolean);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: await mid(one) });
  await P.waitForSelector(`.fvcell.sel[data-p="${one}"]`, { timeout: 2000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await P.waitForTimeout(400);
  check('phone: the finger coming down chooses the ball, and lifting it does not undo that', !!(await P.$(`.fvcell.sel[data-p="${one}"]`)));
  await P.tap(`.fvcell[data-p="${one}"]`);
  const qs = new Set((await soon(P)).map(([p]) => p)), qm = anyMove(q0, qs), stay = q0.findIndex((v, i) => v && i !== qm[0]);
  const early = await P.evaluate(([f, t, o]) => { const hit = (i) => document.querySelector(`.fvcell[data-p="${i}"]`).click(); hit(f); hit(t); const on = document.querySelector('.fives').dataset.busy; hit(o); return on; }, [qm[0], qm[1], stay]);
  await settled(P);
  const q1 = await board(P);
  check('phone: a touch while a ball is on its way is not lost', !q1[qm[0]] && (!q1[stay] || !!(await P.$(`.fvcell.sel[data-p="${stay}"]`))) && early !== undefined);
  if (await P.$('.fvcell.sel')) await P.tap('.fvcell.sel');
  check('cells are closed off for the browser, so that the bouncing ball does not make it draw the whole board again', (await P.evaluate(() => getComputedStyle(document.querySelector('.fvcell')).contain)).includes('paint'));

  // No connection: the game goes on, and is kept.
  await ctx.setOffline(true);
  const off = await board(P), offSoon = await soon(P), mvo = anyMove(off, new Set(offSoon.map(([p]) => p)));
  await P.tap(`.fvcell[data-p="${mvo[0]}"]`); await P.tap(`.fvcell[data-p="${mvo[1]}"]`);
  await P.waitForFunction((f) => !document.querySelector(`.fvcell[data-p="${f}"]`).dataset.c && document.querySelector('.fives').dataset.busy === '0', mvo[0]); await settled(P);
  const offNow = await board(P);
  check('with no connection a move works as before', !offNow[mvo[0]] && count(offNow) >= count(off));
  await P.waitForTimeout(150);
  const k = await kept(P);
  check('with no connection the game is still saved on the device', same(k.game.c, offNow) && k.game.n.length === 3);
  await ctx.setOffline(false);

  // Without animations (the system setting): a move is done at once.
  const R = await mk(`fr${s}@x.com`, { viewport: { width: 1000, height: 760 }, reducedMotion: 'reduce' });
  await R.click('button[title="Menu"]'); await R.click('.menu button[name=menuapps]'); await R.click('button[name=folder-games]').then(() => R.click('button[name=sub-all]'));
  await start(R, { best: 0, game: { c: put([[0, 1], [1, 1], [2, 1], [3, 1], [76, 1]]).map((v, i) => (i === 40 ? 2 : v)), n: [[80, 2], [79, 3], [78, 4]], score: 0, moves: 0 } });
  await cell(R, 76);
  check('with animations switched off the chosen ball does not bounce (its cell is marked)', (await R.evaluate(() => getComputedStyle(document.querySelector('.fvcell.sel .fvball')).animationName)) === 'none');
  await cell(R, 4);
  const quick = await board(R);
  check('with animations switched off a move and its line are done at once', !quick.slice(0, 5).some(Boolean) && !quick[76] && (await score(R)) === 10);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/fives-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
