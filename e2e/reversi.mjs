// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Reversi between two people. The rules themselves, a game in which one player is skipped, a whole
// game to its counted end, and what a device does with a move that is against the rules or out of turn.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, viewport = { width: 1000, height: 760 }) => { const p = await (await b.newContext({ viewport })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
try {
  const A = await mk(`ra${s}@x.com`), B = await mk(`rb${s}@x.com`, { width: 390, height: 780 });
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `rb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `rb${s}`);
  await A.fill('.composer textarea', 'hello there'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hi, a game?'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg:not(.mine) .bubble');

  // The rules, checked against the known numbers of possible games and two worked games.
  const SKIP = [20, 21, 22, 14, 34, 23, 7, 5]; // after these light moves again: dark has no move
  const SWEEP = [29, 19, 26, 37, 12, 21, 30, 20, 44]; // dark takes every disc in nine moves
  const rules = await A.evaluate(async ([SKIP, SWEEP]) => {
    const rv = await import('/src/lib/games/reversi.ts'), g = await import('/src/lib/games/index.ts');
    const perft = (s, d) => d === 0 ? 1 : rv.reversiMoves(s).reduce((n, m) => n + perft(rv.reversiApply(s, m), d - 1), 0);
    const play = (ms) => ms.reduce((s, m) => rv.reversiApply(s, m), rv.reversiStart());
    const game = (moves) => ({ kind: 'reversi', white: 'D', moves: moves.map(String) });
    const start = rv.reversiStart(), skip = play(SKIP), sweep = play(SWEEP);
    return {
      perft: [1, 2, 3, 4, 5].map((d) => perft(start, d)).join(),
      first: rv.reversiMoves(start).join(), turns: rv.reversiTurns(start.b, 20, 'b').join(),
      none: rv.reversiLegal(start, 0) || rv.reversiLegal(start, 27) || rv.reversiLegal(start, 18) || rv.reversiLegal(start, 64),
      skipTurn: skip.turn, skipOver: rv.reversiEnd(skip), skipNext: g.toMove(game(SKIP), 'L'), skipLast: g.lastMover(game(SKIP), 'L'), skipDarkMove: g.legalNext(game(SKIP), '6'),
      order: [0, 1, 2].map((n) => g.toMove(game(SKIP.slice(0, n)), 'L')).join(''),
      sweep: rv.reversiCount(sweep).join('-'), sweepOver: rv.reversiEnd(sweep), sweepEnd: JSON.stringify(g.endAfter(game(SWEEP), 'L')), notYet: g.endAfter(game(SWEEP.slice(0, 8)), 'L') === undefined,
      parse: [rv.reversiParse('19'), rv.reversiParse('64'), rv.reversiParse('1-2'), rv.reversiParse(19), rv.reversiParse('007')].join(),
    };
  }, [SKIP, SWEEP]);
  check('numbers of possible games match the known ones', rules.perft === '4,12,56,244,1396');
  check('dark starts with four moves, and a move turns what it catches', rules.first === '20,29,34,43' && rules.turns === '28');
  check('a square that turns nothing, a taken one or one off the board is no move', rules.none === false);
  check('who has no move is skipped: light goes again, the game is not over', rules.skipTurn === 'w' && !rules.skipOver && rules.skipNext === 'L' && rules.skipLast === 'L' && !rules.skipDarkMove && rules.order === 'DLD');
  check('the game ends when neither can move, more discs win', rules.sweep === '13-0' && rules.sweepOver && rules.sweepEnd === '{"why":"count","winner":"D"}' && rules.notYet);
  check('only a square number is read as a move', rules.parse === '19,,,,');

  const moves = (p) => p.evaluate(() => Number([...document.querySelectorAll('.card2.game')].pop()?.dataset.moves ?? -1));
  const waitMoves = (p, n) => p.waitForFunction((n) => Number([...document.querySelectorAll('.card2.game')].pop()?.dataset.moves ?? -1) === n, n, { timeout: 20000 });
  const status = (p) => p.textContent('.gamemodal [data-gamestatus]');
  const count = (p) => p.getAttribute('.gamemodal .revcount', 'data-count');
  // Plays a line of moves, the players in the given order, each on their own board.
  const play = async (line, who, from = 0) => {
    for (let i = 0; i < line.length; i++) {
      const p = who[i], q = p === A ? B : A;
      await p.waitForSelector(`.gamemodal[data-turn=mine] .sq.target[data-sq="${line[i]}"]`);
      await p.click(`.gamemodal .sq[data-sq="${line[i]}"]`);
      await waitMoves(q, from + i + 1);
    }
  };
  const start = async () => {
    await A.click('button[name=app-reversi]'); await A.waitForSelector('[data-gamestart=reversi]');
    const words = await A.textContent('[data-gamestart=reversi]');
    await A.click('button[name=colour-me]'); await A.click(`.picklist li:has-text("rb${s}")`);
    await A.waitForSelector('.gamemodal[data-gameboard=reversi][data-turn=mine]');
    return words;
  };
  // ---- A game in which dark is skipped ----
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  const words = await start();
  check('the start window speaks of dark and light, dark first', /I play dark/.test(words) && /I play light/.test(words) && /Dark moves first/.test(words) && !/white|black/i.test(words));
  check('dark sees the four squares it can play', (await A.$$eval('.gamemodal .sq.target', (e) => e.map((x) => x.dataset.sq).join())) === '20,29,34,43' && (await count(A)) === '2-2');
  await B.waitForSelector('.card2.game[data-game=reversi]');
  check('the other person gets a card and waits', /Waiting for/.test(await B.textContent('.card2.game [data-gamestatus]')));
  await B.click('.card2.game button[name=gameopen]'); await B.waitForSelector('.gamemodal[data-gameboard=reversi][data-turn=theirs]');
  check('light is told its colour and sees nothing to press yet', /You play light/.test(await status(B)) && !(await B.$('.gamemodal .sq.target')));
  await B.click('.gamemodal .sq[data-sq="20"]'); await B.waitForTimeout(300);
  const gid = await A.evaluate(() => window.capetown.games[0].id);
  const conv = (p) => p.evaluate(() => [...window.capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.saved && !c.hidden).id);
  const cA = await conv(A), cB = await conv(B);
  // Out of turn, against the rules, wrong number, not a square: all ignored by the other device.
  await B.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 0, mv: '20' }), [cB, gid]);
  await A.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 0, mv: '0' }), [cA, gid]);
  await A.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 2, mv: '20' }), [cA, gid]);
  await A.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 0, mv: 'e6' }), [cA, gid]);
  await A.waitForTimeout(1500);
  check('a move out of turn, against the rules or out of order is ignored', (await moves(A)) === 0 && (await moves(B)) === 0);
  await play(SKIP.slice(0, 1), [A]);
  check('the caught disc is turned on both boards', (await count(A)) === '4-1' && (await count(B)) === '4-1' && (await B.getAttribute('.gamemodal .sq[data-sq="28"]', 'data-p')) === 'b');
  await shot(A, 'reversi-desktop');
  await play(SKIP.slice(1, 7), [B, A, B, A, B, A], 1);
  await A.waitForSelector('.gamemodal[data-turn=theirs]');
  await play(SKIP.slice(7), [B], 7);
  await B.waitForSelector('.gamemodal[data-turn=mine] [data-skipped]');
  await A.waitForSelector('.gamemodal[data-turn=theirs] [data-skipped]');
  check('dark has no move: light goes again, and both are told so', /has no move, you go again/.test(await status(B)) && /You have no move/.test(await status(A)) && (await count(A)) === '8-4' && !(await A.$('.gamemodal .sq.target')));
  check('the card in the chat says whose move it is', /Your move/.test(await B.textContent('.card2.game >> nth=-1 >> [data-gamestatus]')));
  await shot(B, 'reversi-phone');
  check('the board fits a phone', await B.evaluate(() => { const r = document.querySelector('.gamemodal .board').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && Math.abs(r.width - r.height) < 2; }));
  // The skipped player cannot move in the other's place.
  await A.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 8, mv: '6' }), [cA, gid]); await A.waitForTimeout(800);
  check('the skipped player cannot move', (await moves(B)) === 8);
  const again = Number(await B.getAttribute('.gamemodal .sq.target', 'data-sq'));
  await play([again], [B], 8);
  check('light moved twice in a row', (await moves(A)) === 9);
  await B.click('button[name=resign]'); await B.click('button[name=resignyes]');
  await A.waitForSelector('.gamemodal[data-turn=over]');
  check('giving up ends the game', /You won by resignation/.test(await status(A)));
  await A.click('.gamemodal button[aria-label="Close"]'); await B.click('.gamemodal button[aria-label="Close"]');

  // ---- A whole game, to the count ----
  await start();
  await B.waitForFunction(() => document.querySelectorAll('.card2.game[data-game=reversi]').length === 2);
  await B.click('.card2.game >> nth=-1 >> button[name=gameopen]'); await B.waitForSelector('.gamemodal[data-gameboard=reversi]');
  await play(SWEEP.slice(0, 5), [A, B, A, B, A]);
  await shot(A, 'reversi-play');
  await play(SWEEP.slice(5), [B, A, B, A], 5);
  await A.waitForSelector('.gamemodal[data-turn=over]'); await B.waitForSelector('.gamemodal[data-turn=over]');
  check('the count ends the game for both', /You won, 13 to 0/.test(await status(A)) && /won, 13 to 0/.test(await status(B)) && !/You won/.test(await status(B)));
  check('the card shows the result', (await B.getAttribute('.card2.game >> nth=-1', 'data-over')) === 'count' && /won, 13 to 0/.test(await A.textContent('.card2.game >> nth=-1 >> [data-gamestatus]')));
  await shot(A, 'reversi-over');
  const g2 = await A.evaluate(() => window.capetown.games[0].id);
  await B.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 9, mv: '0' }), [cB, g2]); await B.waitForTimeout(800);
  check('no move after the end', (await moves(A)) === 9);
  await A.click('.gamemodal button[aria-label="Close"]');
  check('the Apps tab lists Reversi with the other games and the finished game', !!(await A.$('.apps [data-gamerow=reversi]')) && !!(await A.$('.apps button[name=app-chess]')) && !!(await A.$('.apps button[name=app-checkers]')));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/reversi-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
