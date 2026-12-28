// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Mines, the mine-clearing game for one player. The rules, mouse and keys on a computer, tap and hold on
// a phone, what is kept on the device, playing with no connection, and the numbers in every skin.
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
// What the field shows: per cell 'c' closed, 'f' flag, 'm' a shown mine, or the number of an open cell.
const cells = (p) => p.evaluate(() => [...document.querySelectorAll('.mfc')].map((el) => (el.dataset.mine ? 'm' : el.dataset.s === 'open' ? Number(el.dataset.n) : el.dataset.s === 'flag' ? 'f' : 'c')));
const attr = (p, a) => p.getAttribute('.mines', a);
const text = (p, sel) => p.textContent(`.mines ${sel}`);
// The game writes once more when its window closes; wait for that before putting test data in its place.
const keep = async (p, kept) => { await p.waitForTimeout(250); return p.evaluate(async (k) => { const st = await import('/src/lib/storage.ts'); await st.secureSet('mines', k); }, kept); };
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('mines'));
// Where the mines of the running game are, read from what the game stored (it stores after every step).
const minesOf = async (p, lv) => { for (let i = 0; i < 50; i++) { const k = await kept(p); if (k?.games?.[lv]?.m) return k.games[lv].m; await p.waitForTimeout(40); } return null; };
const nb = (w, h, i) => { const x = i % w, y = Math.floor(i / w), out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if ((dx || dy) && nx >= 0 && ny >= 0 && nx < w && ny < h) out.push(ny * w + nx); } return out; };
// Every open cell must show the number of mines around it, worked out here and not by the app; no mine may be open.
const numbersRight = (c, w, h, m) => c.every((v, i) => typeof v !== 'number' || (!m.includes(i) && v === nb(w, h, i).filter((j) => m.includes(j)).length));
// An open cell with no mine around must have all its neighbours open.
const floodRight = (c, w, h) => c.every((v, i) => v !== 0 || nb(w, h, i).every((j) => typeof c[j] === 'number'));
const cell = (i) => `.mfc[data-i="${i}"]`;
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-mines]'); await p.waitForSelector('.mines .mfc');
};
const close = async (p) => { await p.click('.mines button[aria-label="Close"]'); await p.waitForSelector('.mines', { state: 'detached' }); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-mines]'); await p.waitForSelector('.mines .mfc'); };
const contrast = (p, sel, bgSel) => p.evaluate(([sel, bgSel]) => {
  const el = document.querySelector(sel); if (!el) return 0;
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (col) => { c.clearRect(0, 0, 1, 1); c.fillStyle = col; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (col) => { const [r, g, bl] = rgb(col).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const a = lum(getComputedStyle(el).color), d = lum(getComputedStyle(bgSel ? document.querySelector(bgSel) : el).backgroundColor);
  return (Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05);
}, [sel, bgSel]);
// A stored game on the large field that shows every number from 1 to 8: eight open cells, the first with one mine
// next to it, the second with two, and so on (36 mines), and four more mines in the last row.
const allNumbers = () => {
  const w = 16, m = [], open = [];
  for (let n = 1; n <= 8; n++) { const c = (1 + 4 * Math.floor((n - 1) / 4)) * w + 1 + 4 * ((n - 1) % 4); open.push(c); m.push(...nb(w, 16, c).slice(0, n)); }
  m.push(15 * w + 12, 15 * w + 13, 15 * w + 14, 15 * w + 15);
  const st = Array(256).fill('0'); for (const c of open) st[c] = '1';
  st[m[0]] = '2';
  return { m, s: st.join(''), secs: 75 };
};
try {
  const A = await mk(`ma${s}@x.com`, { viewport: { width: 1000, height: 800 } });

  // The rules.
  const rules = await A.evaluate(async () => {
    const d = await import('/src/lib/games/mines.ts');
    let laid = true;
    for (const l of d.LEVELS) for (const first of [0, l.w - 1, l.w * l.h - 1, Math.floor(l.w * l.h / 2) + 3]) {
      const f = d.newField(l.id), m = d.lay(f, first);
      if (m.filter(Boolean).length !== l.mines || m[first] || d.neighbours(f, first).some((j) => m[j])) laid = false;
    }
    // A 9×9 field with nine mines in the last column and one in the first row, two cells before the corner: the
    // cell between them (7) touches no empty cell, so opening the big area leaves it closed.
    const mines = Array(81).fill(false); for (let y = 0; y < 9; y++) mines[y * 9 + 8] = true; mines[6] = true;
    const base = { ...d.newField('small'), mines };
    const one = d.open(base, 36);
    const lost = d.open(one, 8);
    const flagged = d.toggleFlag(base, 8);
    // Open everything but the mines, one by one.
    let w = base; for (let i = 0; i < 81; i++) if (!mines[i]) w = d.open(w, i);
    // Around the number at cell 15 (row 1, column 6): mines are 7... flag them and open around.
    const few = Array(81).fill(false); [0, 1, 2, 40, 41, 42, 43, 44, 45, 46].forEach((i) => { few[i] = true; });
    let ch = { ...d.newField('small'), mines: few }; ch = d.open(ch, 10);
    const noFlags = d.openAround(ch, 10) === ch;
    ch = d.toggleFlag(d.toggleFlag(d.toggleFlag(ch, 0), 1), 2);
    const chord = d.openAround(ch, 10);
    let wrong = { ...d.newField('small'), mines: few }; wrong = d.open(wrong, 10); wrong = d.toggleFlag(d.toggleFlag(d.toggleFlag(wrong, 0), 1), 9);
    const boom = d.openAround(wrong, 10);
    const good = { m: [0, 1, 2, 40, 41, 42, 43, 44, 45, 46], s: '0'.repeat(81), secs: 5 };
    return {
      laid, corner: d.neighbours(base, 0).join(), mid: d.neighbours(base, 40).length,
      flood: one.st.filter((x) => x === 1).length, floodOver: one.over, n: [d.around(one, 7), d.around(one, 16), d.around(one, 0)].join(), left7: one.st[7],
      lost: lost.over === 'lost' && lost.hit === 8 && d.open(lost, 0) === lost && d.toggleFlag(lost, 0) === lost,
      flagKeeps: d.open(flagged, 8) === flagged && d.minesLeft(flagged) === 9 && d.minesLeft(d.toggleFlag(flagged, 8)) === 10,
      won: w.over === 'won' && d.minesLeft(w) === 0,
      noFlags, chord: [9, 11, 18, 19, 20].every((i) => chord.st[i] === 1) && !chord.over, boom: boom.over === 'lost' && boom.hit === 2,
      good: !!d.fieldFrom('small', good) && d.fieldFrom('small', good).secs === 5,
      bad: [
        d.fieldFrom('small', undefined), d.fieldFrom('small', { s: 'x' }), d.fieldFrom('small', { ...good, s: '0'.repeat(80) }), d.fieldFrom('small', { ...good, s: '3'.repeat(81) }),
        d.fieldFrom('small', { ...good, m: [0, 1, 2] }), d.fieldFrom('small', { ...good, m: [0, 0, 2, 40, 41, 42, 43, 44, 45, 46] }), d.fieldFrom('small', { ...good, m: [0, 1, 2, 40, 41, 42, 43, 44, 45, 81] }),
        d.fieldFrom('small', { ...good, m: 'no' }), d.fieldFrom('small', { s: '1' + '0'.repeat(80) }), d.fieldFrom('small', { ...good, s: '0'.repeat(80) + '1' }),
      ].every((x) => x === undefined),
      endsWorkedOut: d.fieldFrom('small', { ...good, s: '1' + '0'.repeat(80) }).over === 'lost' && d.fieldFrom('small', { ...good, s: [...Array(81)].map((_, i) => (good.m.includes(i) ? '0' : '1')).join('') }).over === 'won',
      badSecs: d.fieldFrom('small', { ...good, secs: -3 }).secs === 0 && d.fieldFrom('small', { ...good, secs: 1e9 }).secs === d.MAX_SECS,
    };
  });
  check('rules: the mines are laid in the right number, never on the first cell or next to it', rules.laid);
  check('rules: a corner has three neighbours, a cell in the middle eight', rules.corner === '1,9,10' && rules.mid === 8);
  check('rules: opening a cell with no mine around opens the whole area up to the numbers', rules.flood === 70 && rules.floodOver === undefined && rules.n === '3,4,0' && rules.left7 === 0);
  check('rules: opening a mine ends the game, nothing can be done after it', rules.lost);
  check('rules: a cell with a flag is not opened; the flag counts down the mines left', rules.flagKeeps);
  check('rules: all cells without a mine open = the field is cleared', rules.won);
  check('rules: a number opens the cells around it only when all its flags are set', rules.noFlags && rules.chord);
  check('rules: with a flag on the wrong cell that opens a mine', rules.boom);
  check('stored data: a real field is taken, one that is no real field is dropped', rules.good && rules.bad);
  check('stored data: how a game ended is worked out again; odd times are corrected', rules.endsWorkedOut && rules.badSecs);

  // On a computer: the row in Apps, mouse.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  check('Apps lists Mines next to Numbers', !!(await A.$('.apps button[name=app-mines]')) && !!(await A.$('.apps button[name=app-doubles]')));
  await A.click('.apps button[name=app-mines]'); await A.waitForSelector('.mines .mfc');
  let c = await cells(A);
  check('a new game: 9 by 9, all closed, 10 mines left, clock at 0:00, no best time', c.length === 81 && c.every((v) => v === 'c') && (await text(A, '[data-left]')) === '10' && (await text(A, '[data-time]')) === '0:00' && (await text(A, '[data-best]')) === '–');
  await A.click(cell(40), { button: 'right' });
  check('a right-click puts a flag, before any cell is open too', (await cells(A))[40] === 'f' && (await text(A, '[data-left]')) === '9' && (await attr(A, 'data-laid')) === '0');
  await A.click(cell(40));
  check('a click on a flag does not open the cell', (await cells(A))[40] === 'f');
  await A.click(cell(40), { button: 'right' });
  await A.click(cell(40));
  let m = await minesOf(A, 'small');
  c = await cells(A);
  check('the first click opens an area, never a mine', m && m.length === 10 && !m.includes(40) && nb(9, 9, 40).every((j) => !m.includes(j)) && c.filter((v) => typeof v === 'number').length >= 9);
  check('every number is the count of mines around it; areas are opened whole', numbersRight(c, 9, 9, m) && floodRight(c, 9, 9));
  await A.waitForFunction(() => document.querySelector('.mines [data-time]').textContent !== '0:00', null, { timeout: 4000 });
  check('the clock runs from the first opened cell', true);
  await shot(A, 'mines-desktop');

  // Keys: arrows walk, F puts a flag, Enter opens.
  const shut = c.findIndex((v, i) => v === 'c' && m.includes(i) && i % 9 > 0 && c[i - 1] === 'c' && !m.includes(i - 1));
  if (shut > 0) {
    await A.focus(cell(shut - 1)); await A.keyboard.press('ArrowRight'); await A.keyboard.press('f');
    check('keys: the arrows walk over the field and F puts a flag', (await cells(A))[shut] === 'f' && (await A.evaluate(() => Number(document.activeElement.dataset.i))) === shut);
    await A.keyboard.press('ArrowLeft'); await A.keyboard.press('Enter');
    check('keys: Enter opens the cell', typeof (await cells(A))[shut - 1] === 'number');
    await A.keyboard.press('ArrowRight'); await A.keyboard.press('f');
  }

  // Kept on the device: closing the window, and a restart of the app.
  const before = await cells(A);
  await reopen(A);
  check('the game is still there after closing the window', (await cells(A)).join() === before.join());
  await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
  check('the game is still there after a restart, and the clock did not start again', (await cells(A)).join() === before.join() && (await text(A, '[data-time]')) !== '0:00');

  // New game asks first while a game runs.
  await A.click('.mines button[name=mf-new]');
  check('New game asks before a running game is dropped', !!(await A.$('.mines button[name=mf-new-yes]')));
  await A.click('.mines button[name=mf-new-no]');
  check('"Keep playing" keeps it', (await cells(A)).join() === before.join());

  // Flags on all mines around a number, then a click on the number opens the rest around it.
  c = await cells(A);
  const num = c.findIndex((v, i) => typeof v === 'number' && v > 0 && nb(9, 9, i).some((j) => c[j] === 'c' && !m.includes(j)));
  if (num >= 0) {
    for (const j of nb(9, 9, num)) if (m.includes(j) && c[j] !== 'f') await A.click(cell(j), { button: 'right' });
    await A.click(cell(num));
    c = await cells(A);
    check('a click on a number with all its flags opens the other cells around it', nb(9, 9, num).every((j) => (m.includes(j) ? c[j] === 'f' : typeof c[j] === 'number')) && (await attr(A, 'data-over')) === '0');
  }

  // Clear the field: open every cell without a mine.
  for (let i = 0; i < 81; i++) { if (m.includes(i)) continue; if ((await A.getAttribute(cell(i), 'data-s')) === 'closed') await A.click(cell(i)); }
  c = await cells(A);
  const time = await text(A, '[data-time]');
  check('field cleared: the game says so with the time, all mines carry a flag, 0 left', (await attr(A, 'data-over')) === 'won' && (await text(A, '[data-mfstatus]')).includes(`Field cleared in ${time}`) && m.every((i) => c[i] === 'f') && (await text(A, '[data-left]')) === '0' && numbersRight(c, 9, 9, m));
  check('the first cleared field is the best time', (await text(A, '[data-best]')) === time && (await text(A, '[data-mfstatus]')).includes('best time'));
  await shot(A, 'mines-cleared');
  await A.waitForTimeout(1300);
  check('the clock stands still after the end', (await text(A, '[data-time]')) === time);
  await A.click(cell(m[0]));
  check('after the end a click changes nothing', (await cells(A)).join() === c.join());

  // Hit a mine.
  await A.click('.mines button[name=mf-new]');
  check('New game after the end starts at once and keeps the best time', (await cells(A)).every((v) => v === 'c') && (await text(A, '[data-best]')) === time && (await text(A, '[data-time]')) === '0:00');
  await A.click(cell(0));
  m = await minesOf(A, 'small');
  const safe = [...Array(81).keys()].find((i) => !m.includes(i) && i !== 0 && !nb(9, 9, 0).includes(i));
  c = await cells(A);
  if (c[safe] === 'c') await A.click(cell(safe), { button: 'right' });
  await A.click(cell(m[3]));
  c = await cells(A);
  check('a mine: the game is over, every mine is shown, the one that was opened is marked', (await attr(A, 'data-over')) === 'lost' && m.every((i) => c[i] === 'm') && (await A.getAttribute(cell(m[3]), 'class')).includes('hit') && (await text(A, '[data-mfstatus]')).includes('mine'));
  check('a flag on a cell without a mine is crossed out at the end', (await A.$$('.mfc.wrong')).length === (c[safe] === 'f' ? 1 : 0));
  check('a lost game sets no best time', (await text(A, '[data-best]')) === time);
  await shot(A, 'mines-hit');

  // The other sizes are games of their own.
  await A.click('.mines button[name=mf-medium]'); await A.waitForFunction(() => document.querySelector('.mines').dataset.mines === 'medium');
  check('medium: 12 by 12 with 24 mines, its own new game and no best time yet', (await cells(A)).length === 144 && (await text(A, '[data-left]')) === '24' && (await text(A, '[data-best]')) === '–');
  await A.click('.mines button[name=mf-large]'); await A.waitForFunction(() => document.querySelector('.mines').dataset.mines === 'large');
  check('large: 16 by 16 with 40 mines', (await cells(A)).length === 256 && (await text(A, '[data-left]')) === '40');
  await A.click(cell(120));
  m = await minesOf(A, 'large'); c = await cells(A);
  check('large: the same rules', m && m.length === 40 && numbersRight(c, 16, 16, m) && floodRight(c, 16, 16) && typeof c[120] === 'number');
  const fit = await A.evaluate(() => { const r = document.querySelector('.mfboard').getBoundingClientRect(), bd = document.querySelector('.mines .body'); return { in: r.left >= 0 && r.right <= innerWidth && r.bottom + bd.scrollTop <= innerHeight, cell: document.querySelector('.mfc').getBoundingClientRect().width, noScroll: document.querySelector('.mines [data-mfstatus]').getBoundingClientRect().bottom + bd.scrollTop <= bd.getBoundingClientRect().bottom }; });
  check(`large on a computer: the whole field and the line under it are in the window without scrolling (cells ${fit.cell.toFixed(0)} px)`, fit.in && fit.noScroll && fit.cell >= 20);
  await A.click('.mines button[name=mf-small]'); await A.waitForFunction(() => document.querySelector('.mines').dataset.mines === 'small');
  check('back on small the lost game is still shown', (await attr(A, 'data-over')) === 'lost');
  await A.keyboard.press('Escape'); await A.waitForSelector('.mines', { state: 'detached' });
  check('Escape closes the game', true);

  // A better time replaces the best one; a worse one does not.
  // One step before the end: everything open but the cell in the middle of eight mines.
  const ring = [0, 1, 2, 9, 11, 18, 19, 20, 60, 61];
  const nearly = (secs) => ({ m: ring, s: [...Array(81)].map((_, i) => (ring.includes(i) || i === 10 ? '0' : '1')).join(''), secs });
  await keep(A, { level: 'small', best: { small: 50 }, games: { small: nearly(80) } });
  await A.click('.apps button[name=app-mines]'); await A.waitForSelector('.mines .mfc');
  await A.click(cell(10));
  check('a slower game leaves the best time', (await attr(A, 'data-over')) === 'won' && (await text(A, '[data-best]')) === '0:50' && !(await text(A, '[data-mfstatus]')).includes('best'));
  await close(A);
  await keep(A, { level: 'small', best: { small: 50 }, games: { small: nearly(31) } });
  await A.click('.apps button[name=app-mines]'); await A.waitForSelector('.mines .mfc');
  await A.click(cell(10));
  const bestNow = await text(A, '[data-best]');
  check('a faster game is the new best time', (bestNow === '0:31' || bestNow === '0:32') && (await text(A, '[data-mfstatus]')).includes('best'));
  await close(A);

  // Stored data that was tampered with: the game starts fresh, nothing breaks.
  await keep(A, { level: 'huge', best: { small: 'fast', medium: -1 }, games: { small: { m: [1, 1, 1], s: 'zzz', secs: 'x' }, large: 'no' } });
  await A.click('.apps button[name=app-mines]'); await A.waitForSelector('.mines .mfc');
  check('a broken stored game is replaced by a new one', (await cells(A)).length === 81 && (await cells(A)).every((v) => v === 'c') && (await text(A, '[data-best]')) === '–' && (await text(A, '[data-time]')) === '0:00');
  await close(A);

  // Every number in every skin, Night Mode on and off: it must be readable on its cell.
  await keep(A, { level: 'large', best: { large: 754 }, games: { large: allNumbers() } });
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    const seen = new Set((await cells(A)).filter((v) => typeof v === 'number'));
    let low = 99, lowAt = 0; for (let n = 1; n <= 8; n++) { const k = await contrast(A, `.mfc[data-n="${n}"]`); if (k < low) { low = k; lowAt = n; } }
    check(`${skin} ${light ? 'light' : 'dark'}: every number from 1 to 8 is readable on its cell (lowest ${low.toFixed(1)} on ${lowAt})`, seen.size === 8 && low >= 4.5);
    const flag = await contrast(A, '.mfc[data-s="flag"]'), edge = await contrast(A, '.mfc.shut', '.mfc.open');
    const shutVsOpen = await A.evaluate(() => getComputedStyle(document.querySelector('.mfc.shut')).backgroundColor !== getComputedStyle(document.querySelector('.mfc.open')).backgroundColor);
    check(`${skin} ${light ? 'light' : 'dark'}: the flag stands out on its cell (${flag.toFixed(1)}), closed and open cells differ`, flag >= 3 && shutVsOpen && edge > 0);
    const colours = await A.evaluate(() => new Set([...document.querySelectorAll('.mfc[data-n]')].map((el) => getComputedStyle(el).color)).size);
    check(`${skin} ${light ? 'light' : 'dark'}: the eight numbers all differ in colour`, colours === 8);
    await shot(A, `mines-${skin}-${light ? 'light' : 'dark'}`);
    await close(A);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On a phone: a tap opens, a held finger puts a flag.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL); await P.fill('input[type=email]', `mp${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")');
  await P.waitForSelector('.tabbar');
  await openGame(P, true);
  const cdp = await ctx.newCDPSession(P);
  const mid = (i) => P.evaluate((i) => { const r = document.querySelector(`.mfc[data-i="${i}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, i);
  const holdOn = async (i, ms = 520, drift = 0) => {
    const at = await mid(i);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    if (drift) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x + drift, y: at.y }] });
    await P.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await P.waitForTimeout(80);
  };
  const box = await P.evaluate(() => { const r = document.querySelector('.mfboard').getBoundingClientRect(), k = document.querySelector('.mfc').getBoundingClientRect(); return { x: r.x, r: r.right, b: r.bottom, w: r.width, cell: k.width, wide: document.querySelector('.mines .body').scrollWidth <= document.querySelector('.mines .body').clientWidth }; });
  check(`phone: the field fits the screen (cells ${box.cell.toFixed(0)} px)`, box.x >= 0 && box.r <= 390 && box.b <= 780 && box.w >= 280 && box.cell >= 28 && box.wide);
  await holdOn(30);
  check('phone: a held finger puts a flag and does not open the cell', (await cells(P))[30] === 'f' && (await attr(P, 'data-laid')) === '0');
  await holdOn(30);
  check('phone: holding again takes the flag off', (await cells(P))[30] === 'c');
  await holdOn(31, 520, 40);
  check('phone: a finger that slides away puts no flag', (await cells(P))[31] === 'c');
  await P.tap(cell(40));
  let pm = await minesOf(P, 'small'), pc = await cells(P);
  check('phone: a tap opens, right after a hold too', pm && typeof pc[40] === 'number' && numbersRight(pc, 9, 9, pm));
  const pMine = pm.find((i) => pc[i] === 'c');
  await P.tap('.mines button[name=mf-mode-flag]');
  await P.tap(cell(pMine));
  check('phone: with the switch on "Flag" a tap puts a flag', (await cells(P))[pMine] === 'f' && (await attr(P, 'data-over')) === '0' && (await text(P, '[data-left]')) === '9');
  await P.tap(cell(pMine));
  check('phone: and a second tap takes it off', (await cells(P))[pMine] === 'c');
  await P.tap(cell(pMine)); await P.tap('.mines button[name=mf-mode-open]');
  await P.tap(cell(pMine));
  check('phone: back on "Open" a tap on the flag opens nothing', (await cells(P))[pMine] === 'f' && (await attr(P, 'data-over')) === '0');
  await shot(P, 'mines-phone');
  await P.tap('.mines button[name=mf-large]'); await P.waitForFunction(() => document.querySelector('.mines').dataset.mines === 'large');
  const big = await P.evaluate(() => { const r = document.querySelector('.mfboard').getBoundingClientRect(); return { in: r.x >= 0 && r.right <= innerWidth, cell: document.querySelector('.mfc').getBoundingClientRect().width }; });
  check(`phone: the large field fits the width (cells ${big.cell.toFixed(0)} px)`, big.in && big.cell >= 18);
  await P.tap(cell(8 * 16 + 8));
  check('phone: a tap hits the right cell on the large field', typeof (await cells(P))[8 * 16 + 8] === 'number');
  await shot(P, 'mines-phone-large');
  await P.tap('.mines button[name=mf-small]'); await P.waitForFunction(() => document.querySelector('.mines').dataset.mines === 'small');

  // No connection: the game goes on, and is kept.
  await ctx.setOffline(true);
  pc = await cells(P);
  const next = pc.findIndex((v, i) => v === 'c' && !pm.includes(i));
  if (next >= 0) { await P.tap(cell(next)); check('with no connection a tap opens a cell as before', typeof (await cells(P))[next] === 'number'); }
  await P.waitForTimeout(200);
  const k = await kept(P), now = await cells(P);
  check('with no connection the game is still saved on the device', [...k.games.small.s].every((ch, i) => (ch === '1') === (typeof now[i] === 'number')));
  await ctx.setOffline(false);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/mines-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
