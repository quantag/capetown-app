// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Sudoku, the number puzzle for one player. The puzzle maker (one solution, every time), the rules,
// keys on a computer, taps on a phone, notes, Undo, hints, the clock and best time, what is kept on the device,
// playing with no connection, and the digits in every skin.
import { createRequire } from 'node:module';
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
// A solver of our own, so that the app's answers are checked against something it did not work out itself:
// plain trial of every digit, counting solutions up to two.
const peersOk = (c, i, v) => { const r = Math.floor(i / 9), k = i % 9; for (let j = 0; j < 9; j++) { if (c[r * 9 + j] === v || c[j * 9 + k] === v) return false; const q = (Math.floor(r / 3) * 3 + Math.floor(j / 3)) * 9 + Math.floor(k / 3) * 3 + (j % 3); if (c[q] === v) return false; } return true; };
const solveAll = (given) => {
  const c = [...given]; let count = 0, first = null;
  const go = () => {
    let at = -1, few = 10;
    for (let i = 0; i < 81; i++) { if (c[i]) continue; let n = 0; for (let v = 1; v <= 9; v++) if (peersOk(c, i, v)) n++; if (n < few) { few = n; at = i; } }
    if (at < 0) { count++; first ??= [...c]; return; }
    for (let v = 1; v <= 9 && count < 2; v++) if (peersOk(c, at, v)) { c[at] = v; go(); c[at] = 0; }
  };
  go(); return { count, first };
};
// A finished board is right when every row, column and box holds 1 to 9.
const rightBoard = (c) => { for (let u = 0; u < 9; u++) { const r = new Set(), k = new Set(), q = new Set(); for (let j = 0; j < 9; j++) { r.add(c[u * 9 + j]); k.add(c[j * 9 + u]); q.add(c[(Math.floor(u / 3) * 3 + Math.floor(j / 3)) * 9 + (u % 3) * 3 + (j % 3)]); } for (const set of [r, k, q]) if (set.size !== 9 || set.has(0)) return false; } return true; };
const cells = (p) => p.evaluate(() => { const c = Array(81).fill(0); for (const el of document.querySelectorAll('.sdkcell')) c[Number(el.dataset.i)] = Number(el.dataset.v); return c; });
const givens = (p) => p.evaluate(() => { const c = Array(81).fill(0); for (const el of document.querySelectorAll('.sdkcell.given')) c[Number(el.dataset.i)] = Number(el.dataset.v); return c; });
const notesAt = (p, i) => p.evaluate((i) => Number(document.querySelector(`.sdkcell[data-i="${i}"]`).dataset.notes ?? 0), i);
const cls = (p, i) => p.evaluate((i) => document.querySelector(`.sdkcell[data-i="${i}"]`).className, i);
const text = (p, sel) => p.evaluate((q) => document.querySelector(q)?.textContent ?? '', sel);
const secs = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
const keep = (p, kept) => p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('sudoku', k); }, kept);
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('sudoku'));
const same = (a, c) => a.length === c.length && a.every((v, i) => v === c[i]);
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-sudoku]'); await p.waitForSelector('.sudoku .sdkcell');
};
const close = async (p) => { await p.click('.sudoku button[aria-label="Close"]'); await p.waitForSelector('.sudoku', { state: 'detached' }); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-sudoku]'); await p.waitForSelector('.sudoku .sdkcell'); };
// Contrast (WCAG ratio) of what is written in a cell against the cell.
const contrast = (p, sel) => p.evaluate((q) => {
  const el = document.querySelector(q); if (!el) return 0;
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (col) => { c.clearRect(0, 0, 1, 1); c.fillStyle = col; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (col) => { const [r, g, bl] = rgb(col).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const a = lum(getComputedStyle(el).color), d = lum(getComputedStyle(el.closest('.sdkcell')).backgroundColor);
  return (Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05);
}, sel);
// A well-known kind of test board: 30 digits, one solution.
const KNOWN = '530070000600195000098000060800060003400803001700020006060000280000419005000080079'.split('').map(Number);
try {
  const A = await mk(`sa${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The puzzle maker and the rules.
  const lib = await A.evaluate(async (KNOWN) => {
    const d = await import('/src/lib/games/sudoku.ts');
    const t0 = performance.now();
    const made = [];
    for (const level of d.LEVELS) for (let k = 0; k < 6; k++) { const p = d.newPuzzle(level); made.push({ level, given: p.given, solution: p.solution, plain: d.plainSolvable(p.given), fresh: p.cells.join() === p.given.join() && p.notes.every((n) => !n) && p.seconds === 0 }); }
    const ms = (performance.now() - t0) / made.length;
    const sol = d.solve(KNOWN, 2);
    const two = [...KNOWN]; two[0] = 0; two[1] = 0; two[4] = 0; two[9] = 0; two[12] = 0; two[13] = 0; two[19] = 0; two[20] = 0; // fewer digits: maybe more solutions
    const clash = [...KNOWN]; clash[2] = 5;
    const p0 = d.puzzleFrom('easy', { g: KNOWN });
    const free = KNOWN.findIndex((v) => !v), givenAt = KNOWN.findIndex((v) => v);
    const noted = d.toggleNote(d.toggleNote(p0, 2, 4), 2, 1);       // cell 2 (row 1): notes 1 and 4
    const put = d.setCell(noted, 3, 4);                              // a 4 in the same row wipes that note
    const h = d.hint(d.setCell(p0, free, p0.solution[free] % 9 + 1), free);
    let full = p0; for (let i = 0; i < 81; i++) full = d.setCell(full, i, p0.solution[i]);
    return {
      made, ms, known: sol.count, knownFirst: sol.first, empty: d.solve(Array(81).fill(0), 2).count, clash: d.solve(clash, 2).count, twoCount: d.solve(two, 2).count, two,
      plainKnown: d.plainSolvable(KNOWN),
      conf: d.conflicts(clash).map((x, i) => (x ? i : -1)).filter((i) => i >= 0).join(),
      givenFixed: d.setCell(p0, givenAt, 9) === p0 && d.toggleNote(p0, givenAt, 3) === p0,
      notes: noted.notes[2], notesAfter: put.notes[2], putV: put.cells[3], noteOnFull: d.toggleNote(put, 3, 5) === put,
      hintV: h.puzzle.cells[free] === p0.solution[free] && h.puzzle.hints === 1 && h.at === free, hintNone: d.hint(full) === undefined,
      solved: d.solved(full) && !d.solved(p0), lockedWhenSolved: d.setCell(full, free, 0) === full,
      times: [0, 7, 247, 3600, 3729].map(d.gameTime).join(' '),
      bad: [d.puzzleFrom('easy', undefined), d.puzzleFrom('easy', { g: 'x' }), d.puzzleFrom('easy', { g: [1, 2, 3] }), d.puzzleFrom('easy', { g: Array(81).fill(0) }), d.puzzleFrom('easy', { g: clash }), d.puzzleFrom('easy', { g: KNOWN.map((v, i) => (i === 0 ? 10 : v)) }), d.puzzleFrom('easy', { g: KNOWN.map((v, i) => (i < 60 ? 0 : v)) })].every((x) => x === undefined),
      mend: (() => { const c = [...KNOWN]; c[givenAt] = (KNOWN[givenAt] % 9) + 1; const p = d.puzzleFrom('easy', { g: KNOWN, c, n: Array(81).fill(999), t: -4, h: 'x' }); return p.cells.join() === KNOWN.join() && p.notes.every((n) => !n) && p.seconds === 0 && p.hints === 0; })(),
      win: (() => { const st = { level: 'easy', puzzles: {}, best: { easy: 100, medium: 0, hard: 0 }, won: { easy: 2, medium: 0, hard: 0 } }; const a = d.withWin(st, { ...full, seconds: 90 }), c = d.withWin(st, { ...full, seconds: 50, hints: 1 }), e = d.withWin(st, { ...full, seconds: 300 }); return [a.best.easy, a.won.easy, c.best.easy, c.won.easy, e.best.easy].join(); })(),
    };
  }, KNOWN);
  const mine = solveAll(KNOWN);
  check('solver: the test board has one solution, the same one our own solver finds', lib.known === 1 && mine.count === 1 && same(lib.knownFirst, mine.first) && rightBoard(lib.knownFirst));
  check('solver: an empty board has more than one solution; a board with a digit twice has none', lib.empty === 2 && lib.clash === 0);
  check('solver: agrees with our own solver on a board with digits taken away', lib.twoCount === Math.min(2, solveAll(lib.two).count));
  let allOne = true, allRight = true, allIn = true, sizes = { easy: [], medium: [], hard: [] };
  for (const m of lib.made) {
    const r = solveAll(m.given);
    if (r.count !== 1 || !same(r.first, m.solution)) allOne = false;
    if (!rightBoard(m.solution)) allRight = false;
    if (!m.given.every((v, i) => !v || v === m.solution[i]) || !m.fresh) allIn = false;
    sizes[m.level].push(m.given.filter(Boolean).length);
  }
  check(`maker: ${lib.made.length} new puzzles, each has exactly one solution (checked by our own solver)`, allOne && allRight && allIn);
  check(`maker: given digits per level (easy ${sizes.easy}, medium ${sizes.medium}, hard ${sizes.hard})`, sizes.easy.every((n) => n >= 38 && n <= 44) && sizes.medium.every((n) => n >= 30 && n <= 36) && sizes.hard.every((n) => n >= 22 && n <= 30) && Math.max(...sizes.hard) < Math.min(...sizes.easy));
  check('maker: Easy and Medium can be solved with the plain steps alone', lib.made.filter((m) => m.level !== 'hard').every((m) => m.plain) && lib.plainKnown);
  check(`maker: a puzzle is made quickly (${lib.ms.toFixed(0)} ms each)`, lib.ms < 400);
  check('rules: a digit twice in a row is marked on both cells', lib.conf === '0,2');
  check('rules: a given digit cannot be changed or noted on', lib.givenFixed);
  check('rules: notes are kept per cell, and a digit put in wipes that note in its row', lib.notes === 0b1001 && lib.notesAfter === 0b0001 && lib.putV === 4 && lib.noteOnFull);
  check('rules: a hint puts the right digit over a wrong one and is counted; none on a solved board', lib.hintV && lib.hintNone);
  check('rules: solved is said only for the full right board, which then stays as it is', lib.solved && lib.lockedWhenSolved);
  check('times are written as minutes and seconds', lib.times === '00:00 00:07 04:07 1:00:00 1:02:09');
  check('stored data that is no real puzzle is dropped; odd digits, notes and counts are mended', lib.bad && lib.mend);
  check('a win is counted; only a faster time without hints becomes the best time', lib.win === '90,3,100,3,100');

  // On a computer: the row in Apps, a new Easy puzzle.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Sudoku next to the other games', !!(await A.$('.apps button[name=app-sudoku]')) && !!(await A.$('.apps button[name=app-doubles]')) && !!(await A.$('.apps button[name=app-chess]')));
  await A.click('.apps button[name=app-sudoku]'); await A.waitForSelector('.sudoku .sdkcell');
  const g = await givens(A), sol = solveAll(g);
  check('a new puzzle: Easy, 81 cells, one solution', (await A.getAttribute('.sudoku', 'data-sudoku')) === 'easy' && (await cells(A)).length === 81 && (await A.$$('.sdkcell')).length === 81 && sol.count === 1 && same(await cells(A), g));
  check('cells are laid out row by row on the screen', await A.evaluate(() => { const at = (i) => document.querySelector(`.sdkcell[data-i="${i}"]`).getBoundingClientRect(); return at(0).x < at(1).x && at(8).x > at(7).x && Math.abs(at(0).y - at(8).y) < 1 && at(9).y > at(0).y && Math.abs(at(9).x - at(0).x) < 1 && at(80).x > at(72).x && at(80).y > at(8).y; }));
  const free = g.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  // An empty cell with a given digit in its row: that digit there is a clash.
  const e1 = free.find((i) => g.slice(Math.floor(i / 9) * 9, Math.floor(i / 9) * 9 + 9).some(Boolean));
  const rowGiven = Math.floor(e1 / 9) * 9 + g.slice(Math.floor(e1 / 9) * 9, Math.floor(e1 / 9) * 9 + 9).findIndex(Boolean);
  await A.click(`.sdkcell[data-i="${e1}"]`);
  check('a click selects the cell and tints its row, column and box', (await cls(A, e1)).includes('sel') && (await cls(A, rowGiven)).includes('near'));
  await A.keyboard.press(String(g[rowGiven]));
  check('a digit that stands twice in the row is marked on both cells, and said in words', (await cls(A, e1)).includes('bad') && (await cls(A, rowGiven)).includes('bad') && (await text(A, '[data-sdkstatus]')).includes('twice'));
  await A.click('.sudoku button[name=sdk-undo]');
  check('Undo takes the digit back', (await cells(A))[e1] === 0 && !(await cls(A, rowGiven)).includes('bad') && (await A.isDisabled('.sudoku button[name=sdk-undo]')));
  await A.click(`.sdkcell[data-i="${rowGiven}"]`); await A.keyboard.press(String((g[rowGiven] % 9) + 1)); await A.keyboard.press('Backspace');
  check('a given digit stays, whatever is typed', same(await cells(A), g));

  // Notes.
  await A.click(`.sdkcell[data-i="${e1}"]`);
  await A.keyboard.press('n'); await A.keyboard.press('2'); await A.keyboard.press('7');
  check('notes: N turns them on, digits become small notes', (await A.getAttribute('.sudoku button[name=sdk-notes]', 'aria-pressed')) === 'true' && (await notesAt(A, e1)) === ((1 << 1) | (1 << 6)) && (await cells(A))[e1] === 0);
  await A.keyboard.press('2');
  check('notes: the same digit again wipes the note', (await notesAt(A, e1)) === 1 << 6);
  await A.click('.sudoku button[name=sdk-notes]');
  // A second empty cell in the same row gets a 7: the note 7 next to it goes.
  const e2 = free.find((i) => i !== e1 && Math.floor(i / 9) === Math.floor(e1 / 9));
  if (e2 !== undefined) {
    await A.click(`.sdkcell[data-i="${e2}"]`); await A.click('.sudoku button[name=sdk-7]');
    check('a digit from the pad goes into the cell and wipes that note in its row', (await cells(A))[e2] === 7 && (await notesAt(A, e1)) === 0);
    await A.click('.sudoku button[name=sdk-erase]');
    check('Erase empties the cell', (await cells(A))[e2] === 0);
    await A.keyboard.press('Control+z'); await A.keyboard.press('Control+z');
    check('Undo (also Ctrl+Z) goes back step by step, notes too', (await cells(A))[e2] === 0 && (await notesAt(A, e1)) === 1 << 6);
  }
  await A.click(`.sdkcell[data-i="${e1}"]`); await A.click('.sudoku button[name=sdk-erase]');
  check('Erase wipes the notes of an empty cell', (await notesAt(A, e1)) === 0);

  // Arrow keys.
  await A.click('.sdkcell[data-i="0"]');
  await A.keyboard.press('ArrowLeft'); await A.keyboard.press('ArrowUp');
  const corner = (await cls(A, 0)).includes('sel');
  await A.keyboard.press('ArrowRight'); await A.keyboard.press('ArrowDown');
  check('arrow keys move the chosen cell and stop at the edge', corner && (await cls(A, 10)).includes('sel') && (await A.evaluate(() => document.activeElement?.getAttribute('data-i'))) === '10');

  // The clock, and what is kept: closing the window, and a restart of the app.
  await A.click(`.sdkcell[data-i="${free[0]}"]`); await A.keyboard.press(String(sol.first[free[0]]));
  await A.click(`.sdkcell[data-i="${free[1]}"]`); await A.keyboard.press('n'); await A.keyboard.press('5'); await A.keyboard.press('n');
  await A.waitForFunction(() => document.querySelector('.sudoku [data-time]').textContent >= '00:03', null, { timeout: 15000 });
  const mid = await cells(A), t1 = secs(await text(A, '.sudoku [data-time]'));
  check('the clock runs', t1 >= 3 && t1 < 120);
  await reopen(A);
  check('the puzzle, the notes and the time are still there after closing the window', same(await cells(A), mid) && (await notesAt(A, free[1])) === 1 << 4 && secs(await text(A, '.sudoku [data-time]')) >= t1);
  await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
  check('and after a restart of the app', same(await cells(A), mid) && same(await givens(A), g) && (await notesAt(A, free[1])) === 1 << 4 && secs(await text(A, '.sudoku [data-time]')) >= t1);
  await shot(A, 'sudoku-desktop');

  // Levels are puzzles of their own.
  await A.click('.sudoku button[name=level-hard]'); await A.waitForFunction(() => document.querySelector('.sudoku').dataset.sudoku === 'hard');
  const gh = await givens(A);
  check('Hard: its own puzzle, fewer digits, one solution', gh.filter(Boolean).length < g.filter(Boolean).length && solveAll(gh).count === 1 && (await text(A, '.sudoku [data-time]')) <= '00:02');
  await A.click('.sudoku button[name=level-easy]'); await A.waitForFunction(() => document.querySelector('.sudoku').dataset.sudoku === 'easy');
  check('back on Easy the other puzzle waits', same(await cells(A), mid));
  await A.click('.sudoku button[name=level-hard]'); await A.waitForFunction(() => document.querySelector('.sudoku').dataset.sudoku === 'hard');
  check('and the Hard one too', same(await givens(A), gh));
  await A.click('.sudoku button[name=level-easy]'); await A.waitForFunction(() => document.querySelector('.sudoku').dataset.sudoku === 'easy');

  // New puzzle asks first while one is running.
  await A.click('.sudoku button[name=sdk-new]');
  check('New puzzle asks before a running puzzle is lost', !!(await A.$('.sudoku button[name=sdk-new-yes]')));
  await A.waitForTimeout(1300);
  check('the question stays while the clock ticks', !!(await A.$('.sudoku button[name=sdk-new-yes]')));
  await A.click('.sudoku button[name=sdk-new-no]');
  check('"Keep playing" keeps it', same(await cells(A), mid));

  // Solving it, with the keys. The last digit ends the game.
  for (const i of free.slice(1)) { await A.click(`.sdkcell[data-i="${i}"]`); await A.keyboard.press(String(sol.first[i])); if (i === free[free.length - 2]) check('one cell left: not solved yet, the pad shows what is left', (await A.getAttribute('.sudoku', 'data-done')) === '0' && (await A.getAttribute('.sudoku', 'data-left')) === '1'); }
  await A.waitForSelector('.sudoku[data-done="1"]');
  const tEnd = await text(A, '.sudoku [data-time]');
  check('solved: said with the time, the pad goes, the best time and the count are set', (await text(A, '[data-sdkstatus]')).includes(`Solved in ${tEnd}`) && !(await A.$('.sdkpad')) && (await text(A, '.sudoku [data-best]')) === tEnd && (await text(A, '.sudoku [data-won]')).endsWith(': 1') && rightBoard(await cells(A)));
  await A.waitForTimeout(1300);
  check('the clock stops on a solved puzzle', (await text(A, '.sudoku [data-time]')) === tEnd);
  await A.keyboard.press('Backspace'); await A.keyboard.press('5');
  check('a solved board no longer changes', rightBoard(await cells(A)));
  await shot(A, 'sudoku-solved');
  await reopen(A);
  check('a solved puzzle is not counted twice when the window opens again', (await text(A, '.sudoku [data-won]')).endsWith(': 1') && (await A.getAttribute('.sudoku', 'data-done')) === '1');
  await A.click('.sudoku button[name=sdk-new]'); await A.waitForSelector('.sudoku[data-done="0"]');
  const g2 = await givens(A);
  check('New puzzle after the end: another board, the best time stays', !same(g2, g) && solveAll(g2).count === 1 && (await text(A, '.sudoku [data-best]')) === tEnd);

  // Hints: the right digit, and no best time for that puzzle.
  await close(A);
  const almost = [...mine.first]; const holes = KNOWN.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0).slice(0, 2); for (const i of holes) almost[i] = 0;
  await keep(A, { level: 'medium', best: { easy: 5000, medium: 5000, hard: 0 }, won: { easy: 1, medium: 4 }, games: { medium: { g: KNOWN, c: almost, n: Array(81).fill(0), t: 20, h: 0 } } });
  await A.click('.apps button[name=app-sudoku]'); await A.waitForSelector('.sudoku .sdkcell');
  check('a stored puzzle opens on its level with its time', (await A.getAttribute('.sudoku', 'data-sudoku')) === 'medium' && same(await cells(A), almost) && secs(await text(A, '.sudoku [data-time]')) >= 20);
  check('a digit that is nine times on the board is switched off on the pad', await A.evaluate(() => { const c = Array(10).fill(0); for (const el of document.querySelectorAll('.sdkcell')) c[Number(el.dataset.v)]++; return [1, 2, 3, 4, 5, 6, 7, 8, 9].every((d) => document.querySelector(`.sudoku button[name=sdk-${d}]`).disabled === (c[d] >= 9)); }));
  await A.click(`.sdkcell[data-i="${holes[0]}"]`); await A.click('.sudoku button[name=sdk-hint]');
  check('Hint puts the right digit into the chosen cell', (await cells(A))[holes[0]] === mine.first[holes[0]]);
  await A.click(`.sdkcell[data-i="${holes[1]}"]`); await A.keyboard.press(String(mine.first[holes[1]]));
  await A.waitForSelector('.sudoku[data-done="1"]');
  check('solved with a hint: said so, counted, but not kept as the best time', (await text(A, '[data-sdkstatus]')).includes('with 1 hint.') && (await text(A, '.sudoku [data-best]')) === '1:23:20' && (await text(A, '.sudoku [data-won]')).endsWith(': 5'));
  await A.keyboard.press('Escape'); await A.waitForSelector('.sudoku', { state: 'detached' });
  check('Escape closes the game', true);

  // Stored data that was tampered with: a fresh puzzle, nothing breaks.
  await keep(A, { level: 'huge', best: { easy: 'fast', medium: -1 }, won: 7, games: { easy: { g: [3, 5, 7], c: 'x' }, medium: 'no', hard: { g: Array(81).fill(1) } } });
  await A.click('.apps button[name=app-sudoku]'); await A.waitForSelector('.sudoku .sdkcell');
  check('a broken stored game is replaced by a new puzzle', (await A.getAttribute('.sudoku', 'data-sudoku')) === 'easy' && solveAll(await givens(A)).count === 1 && (await text(A, '.sudoku [data-best]')) === '–' && !(await A.$('.sudoku [data-won]')));
  await close(A);

  // Every skin, Night Mode on and off: digits, own digits, notes and marked digits must be readable.
  const show = [...KNOWN]; const sh = KNOWN.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  show[sh[0]] = mine.first[sh[0]]; show[sh[1]] = mine.first[sh[1]]; show[sh[2]] = mine.first[sh[2]];
  const clashAt = sh.find((i) => i > 9 && KNOWN[Math.floor(i / 9) * 9 + 0]); show[clashAt] = KNOWN[Math.floor(clashAt / 9) * 9];
  const nn = Array(81).fill(0); nn[sh[5]] = 0b101010101; nn[sh[6]] = 0b111111111;
  await keep(A, { level: 'easy', best: {}, won: {}, games: { easy: { g: KNOWN, c: show, n: nn, t: 754, h: 0 } } });
  const fits = () => A.evaluate(() => [...document.querySelectorAll('.sdkcell, .sdknotes i, .sdkpad button b')].every((el) => { if (!el.textContent) return true; const r = document.createRange(); r.selectNodeContents(el); const t = r.getBoundingClientRect(), o = el.getBoundingClientRect(); return t.width <= o.width && t.height <= o.height + 3; }));
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    await A.click(`.sdkcell[data-i="${sh[0]}"]`);
    const kinds = { 'given': '.sdkcell.given:not(.near):not(.same):not(.bad)', 'given in the tinted row': '.sdkcell.given.near', 'same digit': '.sdkcell.same', 'own digit, chosen': '.sdkcell.sel', 'own digit': `.sdkcell[data-i="${sh[2]}"]`, 'marked digit': '.sdkcell.bad', 'note': '.sdknotes i' };
    let low = 99, lowAt = ''; for (const [name, q] of Object.entries(kinds)) { const c = await contrast(A, q); if (c < low) { low = c; lowAt = name; } }
    check(`${skin} ${light ? 'light' : 'dark'}: everything on the board is readable (lowest ${low.toFixed(1)}: ${lowAt})`, low >= 4.5);
    check(`${skin} ${light ? 'light' : 'dark'}: digits and notes fit their cells`, await fits());
    check(`${skin} ${light ? 'light' : 'dark'}: own digits differ in colour from given ones`, await A.evaluate((i) => getComputedStyle(document.querySelector(`.sdkcell[data-i="${i}"]`)).color !== getComputedStyle(document.querySelector('.sdkcell.given')).color, sh[2]));
    await shot(A, `sudoku-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: everything fits, taps work.
  for (const [w, h] of [[390, 780], [360, 640]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
    await P.goto(URL); await P.fill('input[type=email]', `sp${w}${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
    await P.waitForSelector('.tabbar');
    await openGame(P, true);
    const fit = await P.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const bd = r('.sdkboard'), pad = r('.sdkpad'), acts = r('.sdkacts'), one = r('.sdkpad button'), cell = r('.sdkcell'); const body = document.querySelector('.sudoku .body'); return { bx: bd.x, bw: bd.width, bh: bd.height, padEnd: pad.bottom, actsEnd: acts.bottom, one: one.width, oneH: one.height, cell: cell.width, wide: body.scrollWidth - body.clientWidth, vh: innerHeight, vw: innerWidth }; });
    check(`phone ${w}×${h}: the board is square and inside the screen, nothing is wider than the window`, fit.bx >= 0 && fit.bx + fit.bw <= fit.vw && Math.abs(fit.bw - fit.bh) < 1 && fit.bw >= 250 && fit.wide <= 0);
    check(`phone ${w}×${h}: board, digits and buttons are on screen together (ends at ${Math.round(fit.actsEnd)} of ${fit.vh})`, fit.actsEnd <= fit.vh);
    check(`phone ${w}×${h}: cells and digit buttons are big enough for a finger (${fit.cell.toFixed(0)} and ${fit.one.toFixed(0)}×${fit.oneH.toFixed(0)} px)`, fit.cell >= 28 && fit.one >= 29 && fit.oneH >= 40);
    const pg = await givens(P), ps = solveAll(pg), pf = pg.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    await P.tap(`.sdkcell[data-i="${pf[0]}"]`); await P.tap(`.sudoku button[name=sdk-${ps.first[pf[0]]}]`);
    check(`phone ${w}×${h}: tap a cell, tap a digit`, (await cells(P))[pf[0]] === ps.first[pf[0]]);
    await P.tap(`.sudoku button[name=sdk-${ps.first[pf[0]]}]`);
    check(`phone ${w}×${h}: the same digit again takes it out`, (await cells(P))[pf[0]] === 0);
    await P.tap('.sudoku button[name=sdk-notes]'); await P.tap('.sudoku button[name=sdk-3]'); await P.tap('.sudoku button[name=sdk-notes]');
    check(`phone ${w}×${h}: notes by tap`, (await notesAt(P, pf[0])) === 1 << 2);
    if (w === 390) {
      await P.tap(`.sdkcell[data-i="${pf[1]}"]`); await P.tap(`.sudoku button[name=sdk-${ps.first[pf[1]]}]`);
      await shot(P, 'sudoku-phone');
      // No connection: the game goes on, and is kept.
      await ctx.setOffline(true);
      await P.tap(`.sdkcell[data-i="${pf[2]}"]`); await P.tap(`.sudoku button[name=sdk-${ps.first[pf[2]]}]`);
      check('with no connection a digit goes in as before', (await cells(P))[pf[2]] === ps.first[pf[2]]);
      await P.tap('.sudoku button[name=level-medium]'); await P.waitForFunction(() => document.querySelector('.sudoku').dataset.sudoku === 'medium');
      check('with no connection a new puzzle is made on the device', solveAll(await givens(P)).count === 1);
      await P.tap('.sudoku button[name=level-easy]'); await P.waitForFunction(() => document.querySelector('.sudoku').dataset.sudoku === 'easy');
      const now = await cells(P);
      await P.waitForTimeout(200);
      const k = await kept(P);
      check('with no connection the puzzle is still saved on the device, and no solution is stored with it', same(k.games.easy.c, now) && same(k.games.easy.g, pg) && !JSON.stringify(k).includes(ps.first.join(',')));
      await ctx.setOffline(false);
    }
    await ctx.close();
  }
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/sudoku-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
