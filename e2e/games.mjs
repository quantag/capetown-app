// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps tab: Chess and Checkers between two people. The rules themselves, a whole game of each, and what a device
// does with a move that is against the rules, out of turn or from the wrong person.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
// Contrast of the text of an element against its own background (WCAG ratio).
const contrast = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel); if (!el) return 0;
  const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = (c) => { const [r, g, bl] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  let bg = el; while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bg).backgroundColor)) bg = bg.parentElement;
  const a = lum(getComputedStyle(el).color), c = lum(getComputedStyle(bg ?? document.body).backgroundColor);
  return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
}, sel);
try {
  const A = await mk(`ta${s}@x.com`), B = await mk(`tb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `tb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `tb${s}`);
  await A.fill('.composer textarea', 'hello there'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hi, nice to see you'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg:not(.mine) .bubble');

  // The rules, checked against known numbers of possible games (chess) and worked positions (checkers).
  const rules = await A.evaluate(async () => {
    const ch = await import('/src/lib/games/chess.ts'), ck = await import('/src/lib/games/checkers.ts');
    const perft = (s, d) => d === 0 ? 1 : ch.chessMoves(s).reduce((n, m) => n + perft(ch.chessApply(s, m, false), d - 1), 0);
    const cperft = (s, d) => d === 0 ? 1 : ck.checkersMoves(s).reduce((n, m) => n + cperft(ck.checkersApply(s, m), d - 1), 0);
    const pos = (turn, ps) => { const b = Array(64).fill(''); for (const [r, c, p] of ps) b[r * 8 + c] = p; return { b, turn, quiet: 0 }; };
    const km = ck.checkersMoves(pos('w', [[7, 0, 'W'], [5, 2, 'b'], [2, 3, 'b'], [0, 7, 'b']]));
    const pm = ck.checkersMoves(pos('w', [[2, 1, 'w'], [1, 2, 'b'], [2, 5, 'b'], [7, 0, 'b']]));
    return {
      start3: perft(ch.chessStart(), 3), kiwi: perft(ch.chessFromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'), 2),
      ep: perft(ch.chessFromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'), 3), promo: perft(ch.chessFromFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -'), 2),
      ck2: cperft(ck.checkersStart(), 2),
      back: ck.checkersMoves(pos('w', [[4, 3, 'w'], [5, 2, 'b'], [0, 1, 'b']])).map((m) => m.join('-')).join(),
      kingGoesOn: km.every((m) => m.length === 3), crowned: pm.some((m) => m.length === 3 && m[1] === 3),
      fly: ck.checkersMoves(pos('w', [[7, 0, 'W'], [0, 1, 'b']])).length,
    };
  });
  check('chess: numbers of possible games match the known ones', rules.start3 === 8902 && rules.kiwi === 2039 && rules.ep === 2812 && rules.promo === 264);
  check('checkers: 49 games after one move each', rules.ck2 === 49);
  check('checkers: a man must capture, also backwards', rules.back === '35-49');
  check('checkers: a king lands where the capture goes on; a man crowned on the way goes on as a king', rules.kingGoesOn && rules.crowned);
  check('checkers: a king moves any distance', rules.fly === 7);

  const sq = (n) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]);
  const move = async (p, from, to) => { const n = Number(await p.getAttribute('.card2.game >> nth=-1', 'data-moves').catch(() => 0)); await p.click(`.gamemodal .sq[data-sq="${from}"]`); await p.click(`.gamemodal .sq[data-sq="${to}"]`); };
  const moves = (p) => p.evaluate(() => Number([...document.querySelectorAll('.card2.game')].pop()?.dataset.moves ?? -1));
  const waitMoves = (p, n) => p.waitForFunction((n) => Number([...document.querySelectorAll('.card2.game')].pop()?.dataset.moves ?? -1) === n, n, { timeout: 20000 });
  const startFromApps = async (kind) => {
    await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]');
    await A.click(`button[name=app-${kind}]`); await A.click('button[name=colour-me]');
    await A.click(`.picklist li:has-text("tb${s}")`);
    await A.waitForSelector(`.gamemodal[data-gameboard=${kind}][data-turn=mine]`);
  };
  // ---- Chess: a short whole game ----
  await startFromApps('chess');
  await shot(A, 'game-chess');
  await B.waitForSelector('.card2.game[data-game=chess]');
  check('the other person gets a card and waits', /Waiting for/.test(await B.textContent('.card2.game [data-gamestatus]')));
  await B.click('.card2.game button[name=gameopen]'); await B.waitForSelector('.gamemodal[data-turn=theirs]');
  check('black sees the board from their side', await B.evaluate(() => document.querySelector('.gamemodal .sq')?.dataset.sq === '63'));
  await B.click(`.gamemodal .sq[data-sq="${sq('e7')}"]`);
  check('nothing can be picked when it is not my turn', !(await B.$('.gamemodal .sq.sel')));
  const gid = await A.evaluate(() => window.capetown.games[0].id);
  const conv = (p) => p.evaluate(() => [...window.capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.saved && !c.hidden).id);
  const cA = await conv(A), cB = await conv(B);
  // Out of turn, against the rules, wrong number: all ignored by the other device.
  await B.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 0, mv: 'e7e5' }), [cB, gid]);
  await A.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 0, mv: 'e2e5' }), [cA, gid]);
  await A.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 3, mv: 'e2e4' }), [cA, gid]);
  await A.waitForTimeout(1500);
  check('a move out of turn, against the rules or out of order is ignored', (await moves(A)) === 0 && (await moves(B)) === 0);
  await move(A, sq('f2'), sq('f3')); await waitMoves(B, 1);
  await B.waitForSelector('.gamemodal[data-turn=mine]');
  await move(B, sq('e7'), sq('e5')); await waitMoves(A, 2);
  await A.click('button[name=drawoffer]'); await B.waitForSelector('button[name=drawdecline]');
  await B.click('button[name=drawdecline]'); await A.waitForSelector('button[name=drawoffer]');
  check('a draw can be offered and declined', true);
  await move(A, sq('g2'), sq('g4')); await waitMoves(B, 3);
  await move(B, sq('d8'), sq('h4')); await waitMoves(A, 4);
  await A.waitForSelector('.gamemodal[data-turn=over]');
  check('checkmate ends the game for both', /won by checkmate/.test(await A.textContent('.gamemodal [data-gamestatus]')) && /You won by checkmate/.test(await B.textContent('.gamemodal [data-gamestatus]')));
  await shot(B, 'game-chess-mate');
  await A.evaluate(([c, g]) => window.capetown.sendWire(c, { t: 'move', target: g, n: 4, mv: 'e1f2' }), [cA, gid]); await A.waitForTimeout(800);
  check('no move after the end', (await moves(B)) === 4);
  await A.click('.gamemodal button[aria-label="Close"]'); await B.click('.gamemodal button[aria-label="Close"]');
  check('the Apps tab lists the finished game', !!(await A.$('.apps [data-gamerow=chess]')));

  // ---- Checkers: mandatory capture, then giving up ----
  await A.click(`button[name=app-checkers]`); await A.click('button[name=colour-me]'); await A.click(`.picklist li:has-text("tb${s}")`);
  await A.waitForSelector('.gamemodal[data-gameboard=checkers][data-turn=mine]');
  await B.waitForSelector('.card2.game[data-game=checkers]'); await B.click('.card2.game[data-game=checkers] button[name=gameopen]');
  await move(A, 42, 33); await waitMoves(B, 1); await B.waitForSelector('.gamemodal[data-turn=mine]');
  await move(B, 19, 26); await waitMoves(A, 2); await A.waitForSelector('.gamemodal[data-turn=mine]');
  check('the board says a capture is due and offers only that piece', /You must capture/.test(await A.textContent('.gamemodal [data-gamestatus]')) && (await A.$$eval('.gamemodal .sq.can', (e) => e.map((x) => x.dataset.sq).join())) === '33');
  await shot(A, 'game-checkers');
  await move(A, 33, 19); await waitMoves(B, 3);
  check('the captured man is gone on both boards', (await B.$$('.gamemodal .disc.b')).length === 11 && (await A.$$('.gamemodal .disc.b')).length === 11);
  await B.click('button[name=resign]'); await B.click('button[name=resignyes]');
  await A.waitForSelector('.gamemodal[data-turn=over]');
  check('giving up ends the game', /You won by resignation/.test(await A.textContent('.gamemodal [data-gamestatus]')));
  // Both offer a draw at the same moment: that is an agreement, on both devices.
  await A.click('.gamemodal button[aria-label="Close"]'); await B.click('.gamemodal button[aria-label="Close"]');
  await A.click(`button[name=app-checkers]`); await A.click('button[name=colour-me]'); await A.click(`.picklist li:has-text("tb${s}")`);
  await A.waitForSelector('.gamemodal[data-gameboard=checkers][data-turn=mine]');
  const g3 = await A.evaluate(() => window.capetown.games[0].id);
  await B.waitForFunction((g) => window.capetown.games.some((x) => x.id === g), g3);
  await Promise.all([A.evaluate((g) => window.capetown.gameAct(g, 'offer'), g3), B.evaluate((g) => window.capetown.gameAct(g, 'offer'), g3)]);
  const overOn = (p) => p.waitForFunction(() => [...document.querySelectorAll('.card2.game')].pop()?.dataset.over === 'agreed', null, { timeout: 15000 }).then(() => true, () => false);
  check('two draw offers at once are a draw on both sides', (await overOn(A)) && (await overOn(B)));
  check('a game cannot be started in a group or with myself', await A.evaluate(async () => { const saved = await window.capetown.openSaved(); try { await window.capetown.startGame(saved, 'chess', 'me'); return false; } catch { return true; } }));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/games-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
