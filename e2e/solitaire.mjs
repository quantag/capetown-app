// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Solitaire, the card patience for one player (Klondike). The deal, the rules, taps and drags with the
// mouse and with a finger, the stock in both modes, Undo, Finish, winning and best results, what is kept on the
// device, playing with no connection, and the look in every skin.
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
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('solitaire'));
const keep = (p, k) => p.evaluate(async (k) => { await (await import('/src/lib/storage.ts')).secureSet('solitaire', k); }, k);
const attr = (p, name) => p.getAttribute('.solitaire', name);
const up = (p, i) => p.getAttribute(`.solpile[data-pile="${i}"]`, 'data-up');
const text = (p, sel) => p.evaluate((q) => document.querySelector(q)?.textContent ?? '', sel);
// A game put on the table by hand: the named cards go where the test wants them, every other card into the stock.
// Cards are numbers: suit * 13 + rank, suits spades, hearts, diamonds, clubs; rank 0 is the ace.
const C = (rank, suit) => 'SHDC'.indexOf(suit) * 13 + ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].indexOf(rank);
const table = ({ draw = 1, piles = [], waste = [], found = [0, 0, 0, 0], stock }) => {
  const ps = Array.from({ length: 7 }, (_, i) => ({ down: piles[i]?.down ?? [], up: piles[i]?.up ?? [] }));
  const f = found.map((n, su) => Array.from({ length: n }, (_, r) => su * 13 + r));
  const used = new Set([...waste, ...f.flat(), ...ps.flatMap((p) => [...p.down, ...p.up])]);
  return { draw, deck: Array.from({ length: 52 }, (_, i) => i), stock: stock ?? Array.from({ length: 52 }, (_, i) => i).filter((c) => !used.has(c)), waste, found: f, piles: ps, moves: 1, seconds: 5 };
};
const setGame = async (p, g) => { await p.evaluate((g) => window.__solitaire.set(g), g); await p.waitForTimeout(60); };
const middle = async (p, sel) => { const r = await p.locator(sel).boundingBox(); return [r.x + r.width / 2, r.y + Math.min(r.height / 2, 20)]; };
const dragMouse = async (p, fromSel, toSel) => {
  const [x, y] = await middle(p, fromSel), [u, v] = await middle(p, toSel);
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + u) / 2, (y + v) / 2, { steps: 4 }); await p.mouse.move(u, v + 30, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(60);
};
const openGame = async (p, phone) => {
  if (phone) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); }
  await p.click('.apps button[name=app-solitaire]'); await p.waitForSelector('.solitaire .solcard');
};
const close = async (p) => { await p.click('.solitaire button[aria-label="Close"]'); await p.waitForSelector('.solitaire', { state: 'detached' }); await p.waitForTimeout(200); };
const reopen = async (p) => { await close(p); await p.click('.apps button[name=app-solitaire]'); await p.waitForSelector('.solitaire .solcard'); };
// Three kings on the table and one in the stock, everything else on the foundations: four moves from winning.
const nearWin = (draw = 1) => table({ draw, found: [12, 12, 12, 12], piles: [{ up: [C('K', 'S')] }, { up: [C('K', 'H')] }, { up: [C('K', 'D')] }], stock: [C('K', 'C')] });
try {
  const A = await mk(`so${s}@x.com`, { viewport: { width: 1000, height: 760 } });

  // The rules, asked directly.
  const lib = await A.evaluate(async () => {
    const d = await import('/src/lib/games/solitaire.ts');
    const a = d.newGame(d.seeded(7), 1), a2 = d.newGame(d.seeded(7), 1), c = d.newGame(d.seeded(8), 3);
    const all = (g) => [...g.stock, ...g.waste, ...g.found.flat(), ...g.piles.flatMap((p) => [...p.down, ...p.up])];
    const whole = (g) => all(g).length === 52 && new Set(all(g)).size === 52;
    // Play a deal with simple-minded moves and check after every move that no card is lost or doubled.
    let g = c, intact = true, steps = 0;
    for (; steps < 400 && !d.won(g); steps++) {
      let n = g;
      for (const from of ['w', 't0', 't1', 't2', 't3', 't4', 't5', 't6']) { const p = from === 'w' ? 1 : g.piles[Number(from[1])].up.length; if (!p) continue; const to = d.bestTarget(g, from, p) ?? (p > 1 ? d.bestTarget(g, from, 1) : undefined); if (to) { n = d.move(g, from, to, d.bestTarget(g, from, p) ? p : 1); break; } }
      if (n === g) n = d.drawCards(g);
      if (n === g) break;
      g = n; if (!whole(g)) intact = false;
    }
    let three = d.drawCards(c);
    const firstThree = three.waste.length;
    for (let k = 0; k < 7; k++) three = d.drawCards(three);
    const turned = d.drawCards(three);
    const kept = d.gameKept(g);
    const twice = JSON.parse(JSON.stringify(kept)); twice.s = [...twice.s]; if (twice.w.length) twice.s.push(twice.w[0]); else twice.p[0].u.push(twice.p[1].u[0] ?? 0);
    const disorder = JSON.parse(JSON.stringify(d.gameKept(a))); disorder.p[6].u.push(disorder.s.pop());
    const top = a.piles[0].up[0];
    return {
      same: a.deck.join() === a2.deck.join() && c.deck.join() !== a.deck.join(),
      dealt: a.piles.every((p, i) => p.down.length === i && p.up.length === 1) && a.stock.length === 24 && whole(a),
      intact, steps,
      firstThree, emptied: three.stock.length === 0 && three.waste.length === 24, turned: turned.stock.length === 24 && turned.waste.length === 0 && turned.stock.join() === c.stock.join(),
      noFoundation: d.rank(top) === 0 || d.move(a, 't0', 'f') === a,
      wrongCount: d.move(a, 't0', 't1', 2) === a && d.move(a, 'w', 't1') === a && d.move(a, 't9', 't1') === a,
      roundTrip: JSON.stringify(d.gameFrom(JSON.parse(JSON.stringify(kept)))) === JSON.stringify(g),
      refusesDouble: d.gameFrom(twice) === undefined, refusesDisorder: d.rank(disorder.p[6].u[1]) === d.rank(disorder.p[6].u[0]) - 1 && d.red(disorder.p[6].u[1]) !== d.red(disorder.p[6].u[0]) ? true : d.gameFrom(disorder) === undefined,
      refusesJunk: d.gameFrom({ dr: 2 }) === undefined && d.gameFrom(undefined) === undefined && d.gameFrom({ dr: 1, d: 'x' }) === undefined,
    };
  });
  check('the same seed gives the same deal, another seed another one', lib.same);
  check('a deal: columns of 1 to 7 cards with one face up each, 24 in the stock, 52 cards in all', lib.dealt);
  check(`${lib.steps} moves of a played deal never lose or double a card`, lib.intact && lib.steps > 20);
  check('turn 3 puts three cards on the waste', lib.firstThree === 3);
  check('the stock runs out after eight turns, then the waste is turned over in the same order', lib.emptied && lib.turned);
  check('a card that is not next in its suit does not go to the foundation', lib.noFoundation);
  check('moves that the rules do not know are refused', lib.wrongCount);
  check('a stored game is read back as it was', lib.roundTrip);
  check('stored data with a doubled card, a broken run or junk is dropped', lib.refusesDouble && lib.refusesDisorder && lib.refusesJunk);

  // On a computer.
  await openGame(A);
  check('the row in Apps opens Solitaire', (await text(A, '.solitaire header b')) === 'Solitaire');
  check('28 cards on the table: 7 face up, 21 face down', (await A.locator('.solpile .solcard:not(.back)').count()) === 7 && (await A.locator('.solpile .solcard.back').count()) === 21);
  check('24 cards in the stock', (await A.getAttribute('button[name=sol-stock]', 'data-stock')) === '24');
  await shot(A, 'solitaire-desktop');
  // The deck: every card is a drawing of its own, the face-down ones share one picture of the back.
  const deck = await A.evaluate(() => ({ faces: [...document.querySelectorAll('.solpile .solcard:not(.back)')].every((c) => c.querySelector('svg.solart text') && c.querySelectorAll('svg.solart path, svg.solart circle').length > 0), backs: [...document.querySelectorAll('.solcard.back')].every((c) => c.querySelector('svg.solart use')), art: !!document.querySelector('#solback') }));
  check('every card shows its drawing, and the backs their picture', deck.faces && deck.backs && deck.art);
  // Jack, queen and king carry a court picture, which is a file of its own and must really load.
  await setGame(A, table({ piles: [{ up: [C('K', 'S')] }, { up: [C('Q', 'H')] }, { up: [C('J', 'C')] }, { up: [C('K', 'D')] }] }));
  const courts = await A.evaluate(async () => { const urls = [...document.querySelectorAll('.solpile .solcard image')].map((i) => i.getAttribute('href')); const ok = await Promise.all(urls.map((u) => new Promise((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth > 0); im.onerror = () => res(false); im.src = u; }))); return { n: urls.length, different: new Set(urls).size, ok: ok.every(Boolean) }; });
  check('the four court cards on the table show four different pictures that load', courts.n === 4 && courts.different === 4 && courts.ok);
  await A.click('button[name=sol-new]'); if (await A.locator('button[name=sol-yes]').count()) await A.click('button[name=sol-yes]');
  const small = await A.evaluate(() => ({ w: document.querySelector('.solitaire').getBoundingClientRect().width, card: document.querySelector('.solcard').getBoundingClientRect().width }));
  await A.click('.solitaire button[name=game-full]');
  await A.waitForFunction(() => document.querySelector('.solitaire').getBoundingClientRect().width >= innerWidth - 1);
  await A.waitForTimeout(200);
  const big = await A.evaluate(() => { const m = document.querySelector('.solitaire').getBoundingClientRect(), t = document.querySelector('.solboard').getBoundingClientRect(); return { w: m.width, h: m.height, card: document.querySelector('.solcard').getBoundingClientRect().width, inside: t.bottom <= m.bottom && t.top >= m.top, pressed: document.querySelector('button[name=game-full]').getAttribute('aria-pressed') }; });
  check(`full screen: the window fills the screen and the cards grow (${small.card.toFixed(0)} to ${big.card.toFixed(0)} px)`, big.w >= 999 && big.h >= 759 && big.card > small.card * 1.04 && big.inside && big.pressed === 'true');
  await shot(A, 'solitaire-full');
  await A.click('.solitaire button[name=game-full]');
  await A.waitForFunction((w) => Math.abs(document.querySelector('.solitaire').getBoundingClientRect().width - w) < 2, small.w);
  check('the same button makes the window small again', (await A.getAttribute('button[name=game-full]', 'aria-pressed')) === 'false');
  await A.click('button[name=sol-stock]');
  check('a click on the stock turns one card', (await A.getAttribute('.solwaste', 'data-waste')) === '1' && (await attr(A, 'data-moves')) === '1');
  await A.keyboard.press('d');
  check('the D key turns a card too', (await A.getAttribute('.solwaste', 'data-waste')) === '2');
  await A.keyboard.press('Control+z');
  check('Ctrl+Z takes it back', (await A.getAttribute('.solwaste', 'data-waste')) === '1');
  await A.click('button[name=draw-3]');
  check('changing the mode in a running game asks first', (await A.locator('button[name=sol-yes]').count()) === 1);
  await A.click('button[name=sol-no]');
  check('"Keep playing" keeps the game', (await attr(A, 'data-solitaire')) === '1' && (await A.getAttribute('.solwaste', 'data-waste')) === '1');

  // Taps and drags, on a table laid out by hand.
  await setGame(A, table({ waste: [C('A', 'S')], piles: [{ down: [C('2', 'S')], up: [C('7', 'C')] }, { down: [C('9', 'D')], up: [C('6', 'H')] }, { up: [C('6', 'S')] }, { up: [C('8', 'H')] }, {}, { up: [C('K', 'D'), C('Q', 'C')] }] }));
  await dragMouse(A, `.solcard[data-c="${C('6', 'H')}"]`, '.solpile[data-pile="0"]');
  check('dragging the red six onto the black seven moves it', (await up(A, 0)) === `${C('7', 'C')} ${C('6', 'H')}`);
  check('the card under it is turned face up', (await up(A, 1)) === `${C('9', 'D')}` && (await A.getAttribute('.solpile[data-pile="1"]', 'data-down')) === '0');
  await dragMouse(A, `.solcard[data-c="${C('6', 'S')}"]`, '.solpile[data-pile="0"]');
  check('a drag against the rules leaves the card where it was', (await up(A, 2)) === `${C('6', 'S')}` && (await up(A, 0)) === `${C('7', 'C')} ${C('6', 'H')}`);
  await dragMouse(A, `.solcard[data-c="${C('7', 'C')}"]`, '.solpile[data-pile="3"]');
  check('dragging a card takes the cards on it along', (await up(A, 3)) === `${C('8', 'H')} ${C('7', 'C')} ${C('6', 'H')}` && (await up(A, 0)) === `${C('2', 'S')}`);
  await dragMouse(A, `.solcard[data-c="${C('6', 'S')}"]`, '.solpile[data-pile="4"]');
  check('only a king may start an empty column', (await up(A, 4)) === '');
  await dragMouse(A, `.solcard[data-c="${C('K', 'D')}"]`, '.solpile[data-pile="4"]');
  check('a king with its cards moves to the empty column', (await up(A, 4)) === `${C('K', 'D')} ${C('Q', 'C')}`);
  await dragMouse(A, `.solcard[data-c="${C('A', 'S')}"]`, '.solfound[data-drop="f0"]');
  check('dragging the ace to its foundation works', (await A.getAttribute('.solfound[data-drop="f0"]', 'data-found')) === '1');
  await A.click(`.solcard[data-c="${C('2', 'S')}"]`);
  check('a tap sends the two after its ace', (await A.getAttribute('.solfound[data-drop="f0"]', 'data-found')) === '2' && (await attr(A, 'data-home')) === '2');
  await dragMouse(A, `.solcard[data-c="${C('2', 'S')}"]`, '.solpile[data-pile="0"]');
  check('a card does not leave the foundation for a place it may not go to', (await attr(A, 'data-home')) === '2');
  await A.click(`.solcard[data-c="${C('6', 'S')}"]`);
  check('a tap on a card with nowhere to go changes nothing', (await up(A, 2)) === `${C('6', 'S')}`);
  const before = Number(await attr(A, 'data-moves'));
  await A.click('button[name=sol-undo]');
  check('Undo puts the two back and still counts as a move', (await attr(A, 'data-home')) === '1' && (await up(A, 0)) === `${C('2', 'S')}` && Number(await attr(A, 'data-moves')) === before + 1);
  await A.locator(`.solcard[data-c="${C('2', 'S')}"]`).focus(); await A.keyboard.press('Enter');
  check('Enter on a card plays it', (await attr(A, 'data-home')) === '2');
  await shot(A, 'solitaire-play');

  // Stuck, Finish and winning.
  await setGame(A, table({ found: [0, 0, 0, 0], stock: [], waste: [], piles: [{ up: [C('5', 'S')] }, { up: [C('5', 'C')] }] }));
  check('a table with nothing to do says so', (await attr(A, 'data-stuck')) === '1' && (await text(A, '[data-solstatus]')).includes('No useful move'));
  await setGame(A, nearWin());
  check('with every card face up, Finish is offered', (await A.locator('button[name=sol-finish]').count()) === 1 && (await attr(A, 'data-home')) === '48');
  await A.click(`.solcard[data-c="${C('K', 'S')}"]`);
  check('a king goes home by a tap', (await attr(A, 'data-home')) === '49');
  await A.click('button[name=sol-finish]');
  await A.waitForSelector('.solitaire[data-done="1"]');
  check('Finish plays out the rest, the stock too', (await attr(A, 'data-home')) === '52');
  check('the win is told and counted', (await text(A, '[data-solstatus]')).startsWith('Solved in') && (await text(A, '.gamemodal [data-won]')).startsWith('Solved: 1'));
  await A.waitForTimeout(300);
  const k1 = await kept(A);
  check('the win and the best results are kept on the device', k1.won[1] === 1 && k1.best[1].m > 0 && k1.best[1].t >= 5);
  check('a won game shows no Undo, and the cards cannot be played', (await A.locator('button[name=sol-undo]').count()) === 0 && (await A.locator('.solcard.can').count()) === 0);
  await shot(A, 'solitaire-over');
  await A.click('button[name=sol-new]');
  check('New deal after a win deals at once', (await attr(A, 'data-done')) === '0' && (await attr(A, 'data-home')) === '0' && (await A.getAttribute('button[name=sol-stock]', 'data-stock')) === '24');

  // Turn 3, Start again, and what is kept.
  await A.click('button[name=draw-3]');
  check('with no move made, the mode changes at once', (await attr(A, 'data-solitaire')) === '3');
  const first = await A.evaluate(() => JSON.stringify(window.__solitaire.get().piles));
  await A.click('button[name=sol-stock]');
  check('turn 3: three cards lie fanned on the waste, only the top one can be played', (await A.locator('.solwaste .solcard').count()) === 3 && (await A.locator('.solwaste .solcard.can').count()) === 1);
  await A.click('button[name=sol-stock]');
  await reopen(A);
  check('closing and opening keeps the game', (await A.getAttribute('.solwaste', 'data-waste')) === '6' && (await attr(A, 'data-solitaire')) === '3' && (await A.evaluate(() => JSON.stringify(window.__solitaire.get().piles))) === first);
  await A.click('button[name=sol-again]'); await A.click('button[name=sol-yes]');
  check('Start again lays out the same deal', (await A.evaluate(() => JSON.stringify(window.__solitaire.get().piles))) === first && (await A.getAttribute('.solwaste', 'data-waste')) === '0' && (await attr(A, 'data-moves')) === '0');
  await A.click('button[name=sol-stock]');
  await A.waitForTimeout(2300);
  check('the clock runs once the game has begun', (await text(A, '[data-time]')) !== '00:00');
  await close(A);
  const k2 = await kept(A);
  const bad = JSON.parse(JSON.stringify(k2)); bad.game.w = [...bad.game.w, bad.game.w[0]]; bad.won = { 1: 'many', 3: -4 }; bad.best = { 1: { t: 'x', m: 1.5 } };
  await keep(A, bad);
  await A.click('.apps button[name=app-solitaire]'); await A.waitForSelector('.solitaire .solcard');
  check('a broken stored game is dropped for a new deal, broken numbers count as nothing', (await attr(A, 'data-moves')) === '0' && (await A.getAttribute('button[name=sol-stock]', 'data-stock')) === '24' && (await A.locator('.gamemodal [data-won]').count()) === 0 && (await text(A, '[data-best]')) === '–');

  // Every skin, Night Mode on and off: the cards keep their light faces, and nothing spills out of the table.
  await setGame(A, table({ draw: 3, found: [3, 1, 0, 2], waste: [C('9', 'H'), C('J', 'S'), C('4', 'D')], piles: [{ up: [C('K', 'S'), C('Q', 'H'), C('J', 'C'), C('10', 'D'), C('9', 'S'), C('8', 'D'), C('7', 'S'), C('6', 'D'), C('5', 'C'), C('4', 'H'), C('3', 'C'), C('2', 'D')] }, { down: [C('5', 'S')], up: [C('10', 'H')] }, { down: [C('6', 'S'), C('7', 'D')], up: [C('Q', 'S'), C('J', 'D')] }, {}, { down: [C('8', 'C'), C('8', 'S'), C('9', 'C'), C('K', 'C')], up: [C('5', 'H')] }, { down: [C('2', 'H'), C('3', 'H'), C('6', 'H'), C('7', 'H'), C('8', 'H')], up: [C('K', 'D'), C('Q', 'C')] }, { down: [C('3', 'D'), C('5', 'D'), C('9', 'D'), C('Q', 'D'), C('K', 'H'), C('J', 'H')], up: [C('10', 'S')] }] }));
  const inside = () => A.evaluate(() => { const t = document.querySelector('.solboard').getBoundingClientRect(); return [...document.querySelectorAll('.solboard .solcard')].every((c) => { const r = c.getBoundingClientRect(); return r.left >= t.left && r.right <= t.right + 0.5 && r.top >= t.top && r.bottom <= t.bottom + 0.5; }); });
  const lum = (col) => { const [r, g, bl] = col.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  for (const light of [false, true]) for (const skin of ['classic', 'meadow', 'modern']) {
    await A.evaluate(([l, k]) => { l ? localStorage.setItem('capetown.theme', 'light') : localStorage.removeItem('capetown.theme'); k === 'classic' ? localStorage.removeItem('capetown.skin') : localStorage.setItem('capetown.skin', k); }, [light, skin]);
    await A.reload(); await A.waitForSelector('.sidebar'); await openGame(A);
    await setGame(A, await A.evaluate(async () => { const d = await import('/src/lib/games/solitaire.ts'); return d.gameFrom((await (await import('/src/lib/storage.ts')).secureGet('solitaire')).game); }));
    const cols = await A.evaluate(() => { const q = (s) => getComputedStyle(document.querySelector(s)); return { face: q('.solcard.red').backgroundColor, red: q('.solcard.red').color, black: q('.solcard.black').color, back: q('.solpile .solcard.back').backgroundColor, felt: q('.solboard').backgroundColor }; });
    const ratio = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
    check(`${skin} ${light ? 'light' : 'dark'}: red and black read on the card (${ratio(cols.red, cols.face).toFixed(1)}, ${ratio(cols.black, cols.face).toFixed(1)}), and differ`, ratio(cols.red, cols.face) >= 4.5 && ratio(cols.black, cols.face) >= 4.5 && cols.red !== cols.black);
    check(`${skin} ${light ? 'light' : 'dark'}: a long column and the fanned waste stay inside the table`, await inside());
    await shot(A, `solitaire-${skin}-${light ? 'light' : 'dark'}`);
  }
  await A.evaluate(() => { localStorage.removeItem('capetown.theme'); localStorage.removeItem('capetown.skin'); });

  // On phones: taps, a drag with a finger, no connection.
  for (const [w, h] of [[390, 844], [360, 640]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
    await P.goto(URL); await P.fill('input[type=email]', `sp${w}${s}@x.com`); await P.click('.devlogin button:has-text("Sign in")'); await P.waitForSelector('.welcome'); await P.click('.welcome button:has-text("Continue")'); await P.waitForSelector('.sidebar');
    await openGame(P, true);
    const fit = await P.evaluate(() => { const m = document.querySelector('.solitaire').getBoundingClientRect(), t = document.querySelector('.solboard').getBoundingClientRect(), c = document.querySelector('.solcard').getBoundingClientRect(); return { inside: m.left >= 0 && m.right <= innerWidth && t.left >= m.left && t.right <= m.right, card: c.width, wide: document.documentElement.scrollWidth <= innerWidth }; });
    check(`${w}×${h}: the table fits the screen, a card is ${fit.card.toFixed(0)} px wide`, fit.inside && fit.wide && fit.card >= 34);
    if (w === 390) await shot(P, 'solitaire-phone');
    check(`${w}×${h}: no full screen button, the game is the whole screen already`, !(await P.locator('button[name=game-full]').isVisible()));
    await ctx.setOffline(true);
    await P.tap('button[name=sol-stock]');
    check(`${w}×${h}: a tap on the stock turns a card, with no connection`, (await P.getAttribute('.solwaste', 'data-waste')) === '1');
    await setGame(P, table({ waste: [C('A', 'H')], piles: [{ up: [C('7', 'C')] }, { up: [C('6', 'H')] }] }));
    await P.tap(`.solcard[data-c="${C('A', 'H')}"]`);
    check(`${w}×${h}: a tap sends the ace home`, (await P.getAttribute('.solitaire', 'data-home')) === '1');
    const cdp = await ctx.newCDPSession(P);
    const [x, y] = await middle(P, `.solcard[data-c="${C('6', 'H')}"]`), [u, v] = await middle(P, '.solpile[data-pile="0"]');
    const top0 = await P.evaluate(() => document.querySelector('.modal.solitaire .body').scrollTop);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + ((u - x) * k) / 6, y: y + ((v + 30 - y) * k) / 6 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await P.waitForTimeout(80);
    check(`${w}×${h}: a finger drags the six onto the seven, and the page does not scroll under it`, (await P.getAttribute('.solpile[data-pile="0"]', 'data-up')) === `${C('7', 'C')} ${C('6', 'H')}` && (await P.evaluate(() => document.querySelector('.modal.solitaire .body').scrollTop)) === top0);
    await setGame(P, nearWin(3));
    check(`${w}×${h}: turn 3 with cards in the stock offers no Finish yet`, (await P.locator('button[name=sol-finish]').count()) === 0);
    await P.tap('button[name=sol-stock]');
    for (const su of 'SHDC') await P.tap(`.solcard[data-c="${C('K', su)}"]`);
    await P.waitForSelector('.solitaire[data-done="1"]');
    check(`${w}×${h}: the game is won by taps, with no connection`, (await text(P, '.gamemodal [data-won]')).startsWith('Solved: 1'));
    await ctx.setOffline(false);
    await ctx.close();
  }
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); ok = false; }
console.log('errors', errors);
await b.close();
if (errors.length) ok = false;
console.log(ok ? 'PASS' : 'FAIL (see checks)');
process.exit(ok ? 0 : 1);
