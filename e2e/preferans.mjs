// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Preferans: the auction, whists, misère and all-pass, what is written on the sheet, the solver against a plain
// search, that the computer players do not look at hidden cards, what is read back from the store, a deal played on a
// computer and on a phone, and how it fits. Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/preferans';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/preferans/#play`); await p.waitForSelector('.preferans [name=prf-size-10]');
  return p;
};
const attr = (p, a) => p.getAttribute('.preferans', `data-${a}`);
const until = (p, f, arg) => p.waitForFunction(f, arg, { timeout: 25000 });
const mine = (p) => until(p, () => document.querySelector('.preferans').dataset.mine === 'true' || document.querySelector('.preferans').dataset.preferans === 'done');
// Everything stays inside the window, and the cards of the player's hand can be told apart.
const fits = (p) => p.evaluate(() => {
  const t = document.querySelector('.prftable').getBoundingClientRect(), a = document.querySelector('.preferans .gameacts').getBoundingClientRect(), hand = [...document.querySelectorAll('.prfmine .prfcard')].map((c) => c.getBoundingClientRect());
  const box = document.querySelector('.prfbox')?.getBoundingClientRect(), inside = (r) => r.left >= t.left - 1 && r.right <= t.right + 1 && r.top >= t.top - 1 && r.bottom <= t.bottom + 1;
  return (!box || hand.every((q) => box.bottom <= q.top + 3)) && a.bottom <= innerHeight + 1 && t.right <= innerWidth && hand.every(inside) && (!box || inside(box)) && hand.every((r, i) => !i || r.left - hand[i - 1].left >= 18);
});

try {
  const p = await mk({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const r = await p.evaluate(async () => {
    const P = await import('/src/lib/games/preferans.ts'), A = await import('/src/lib/games/preferansAi.ts'), { Solver } = await import('/src/lib/games/preferansSolver.ts');
    let a = 20261225; const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const out = {};
    const base = () => ({ pool: [0, 0, 0], hill: [0, 0, 0], whist: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] });
    // A deal with chosen hands: seat 0 is the first hand, then 1, then 2 (the dealer); two cards for the talon.
    const from = (h, talon, more = {}) => { const q = h.map((x) => [...x]), deck = []; for (let k = 0; k < 5; k++) { for (const x of q) deck.push(...x.splice(0, 2)); if (!k) deck.push(...talon); } return P.gameFrom({ size: 10, base: base(), no: 1, deck, dealer: 2, acts: [], ...more }); };
    const c = (s) => s.split(' ').map((x) => 'scdh'.indexOf(x[0]) * 8 + '789TJQKA'.indexOf(x[1]));
    const some = (g) => { const it = A.think(g, A.decides(g), rnd); let v; do v = it.next(); while (!v.done); return v.value; };
    const J = (x) => JSON.stringify(x), put = (g, words) => words.split(' ').every((w) => P.act(g, w));
    const H = [c('sA sK sQ sJ sT s9 hA hK dA cA'), c('s8 hQ hJ hT h9 dK dQ dJ cK cQ'), c('s7 h8 h7 dT d9 d8 cJ cT c9 c8')], T = c('d7 c7');

    // The auction.
    let g = from(H, T);
    out.first = J(P.bids(g.deal)) === J([-1, ...Array.from({ length: 26 }, (_, i) => i)]) && P.act(g, 'b0') && J(P.bids(g.deal).slice(0, 3)) === '[-1,1,2]' && P.bids(g.deal).includes(15);
    out.hold = P.act(g, 'b1') && P.act(g, 'b-1') && g.deal.turn === 0 && P.bids(g.deal)[1] === 1 && !P.bids(g.deal).includes(15) && P.act(g, 'b1') && g.deal.turn === 1 && !P.bids(g.deal).includes(1) && P.act(g, 'b-1') && g.deal.phase === 'drop' && g.deal.declarer === 0 && g.deal.hands[0].length === 12;
    g = from(H, T); out.misere = put(g, 'b15') && P.bids(g.deal)[1] === 16 && put(g, 'b16 b-1') && J(P.bids(g.deal)) === '[-1]';
    g = from(H, T); out.names = P.bidText(0) === '6♠' && P.bidText(14) === '8NT' && P.bidText(16) === '9♠' && P.bidText(25) === '10NT' && P.levelOf(16) === 9 && P.bidOf(10, 4) === 25 && P.bidOf(8, 4) === 14;

    // What is written: the same deal with fixed results, reached by setting the tricks before the last card falls.
    const end = (words, taken, size = 10, pool = [0, 0, 0], hill = [0, 0, 0]) => {
      const x = from(H, T, { size, base: { ...base(), pool, hill } }); if (!put(x, words)) return 'words';
      if (x.deal.phase === 'play') { while (x.deal.tricks.length < 10) P.act(x, `c${P.playable(x.deal)[0]}`); while (x.deal.tricks[9].cards.length < 2) P.act(x, `c${P.playable(x.deal)[0]}`);
        // The last card decides who gets the last trick, so the numbers before it are set to end where they should.
        const d = x.deal, t = { ...d.tricks[9], cards: [...d.tricks[9].cards, { s: d.turn, c: d.hands[d.turn][0] }] }, w = P.trickWinner(t, d.contract === undefined ? 4 : P.trumpOf(d.contract));
        d.taken = [...taken]; d.taken[w]--; P.act(x, `c${d.hands[d.turn][0]}`); }
      const s = x.sheet; return J([s.pool, s.hill, s.whist.map((q) => q.join(' ')).join('|')]) + (P.totals(s).reduce((m, n) => m + n, 0) ? ' not zero' : '');
    };
    const game = (bid, rest) => `b${bid} b-1 b-1 d${T.join('.')} g${bid}${rest}`;
    const rows = {
      'seven made, one whist, his the tricks of both': [end(game(8, ' ww wp o1'), [8, 1, 1]), J([[4, 0, 0], [0, 0, 0], '0 0 0|8 0 0|0 0 0'])],
      'seven, two down: hill, tricks for the whister, a consolation for both': [end(game(8, ' ww wp o0'), [5, 4, 1]), J([[0, 0, 0], [8, 0, 0], '0 0 0|28 0 0|8 0 0'])],
      'six, both whist, one trick of four': [end(game(3, ' ww ww'), [9, 1, 0]), J([[2, 0, 0], [0, 2, 4], '0 0 0|2 0 0|0 0 0'])],
      'six, both whist, none and three': [end(game(3, ' ww ww'), [7, 0, 3]), J([[2, 0, 0], [0, 2, 0], '0 0 0|0 0 0|6 0 0'])],
      'eight, both whist, no trick: the second answers': [end(game(13, ' ww ww'), [10, 0, 0]), J([[6, 0, 0], [0, 0, 6], '0 0 0|0 0 0|0 0 0'])],
      'nobody whists': [end(game(16, ' wp wp'), []), J([[8, 0, 0], [0, 0, 0], '0 0 0|0 0 0|0 0 0'])],
      'half a whist on six': [end(game(3, ' wp wh wp'), []), J([[2, 0, 0], [0, 0, 0], '0 0 0|0 0 0|4 0 0'])],
      'half a whist on seven': [end(game(8, ' wp wh wp'), []), J([[4, 0, 0], [0, 0, 0], '0 0 0|0 0 0|4 0 0'])],
      'half a whist taken back': [end(game(8, ' wp wh ww o1'), [8, 1, 1]), J([[4, 0, 0], [0, 0, 0], '0 0 0|8 0 0|0 0 0'])],
      'misère made': [end(`b15 b-1 b-1 d${T.join('.')}`, [0, 6, 4]), J([[10, 0, 0], [0, 0, 0], '0 0 0|0 0 0|0 0 0'])],
      'misère with three tricks': [end(`b15 b-1 b-1 d${T.join('.')}`, [3, 3, 4]), J([[0, 0, 0], [30, 0, 0], '0 0 0|0 0 0|0 0 0'])],
      'all-pass': [end('b-1 b-1 b-1', [6, 4, 0]), J([[0, 0, 1], [6, 4, 0], '0 0 0|0 0 0|0 0 0'])],
      'a full pool helps the fuller of the others': [end(game(16, ' wp wp'), [], 10, [9, 3, 5]), J([[10, 3, 10], [0, 0, 0], '0 0 20|0 0 0|0 0 0']).replace('0 0 20', '0 0 50')],
    };
    // 9 + 1 of its own, 5 to the pool of five (50 whists), 2 to the pool of three (20 whists).
    rows['a full pool helps the fuller of the others'][1] = J([[10, 5, 10], [0, 0, 0], '0 20 50|0 0 0|0 0 0']);
    rows['when all pools are full the rest comes off the hill'] = [end(game(16, ' wp wp'), [], 10, [8, 10, 9], [3, 0, 0]), J([[10, 10, 10], [0, 2, 2], '0 0 10|0 0 0|0 0 0'])];
    out.rows = Object.entries(rows).filter(([, [x, y]]) => x !== y).map(([k, v]) => `${k}: ${v.join(' instead of ')}`);
    out.count = Object.keys(rows).length;
    out.total = J(P.totals({ pool: [10, 10, 10], hill: [4, 10, 1], whist: [[0, 20, 6], [8, 0, 0], [2, 12, 0]] })) === J([26, -74, 48]);
    out.halves = (() => { const x = from(H, T); put(x, game(13, ' wp')); const y = from(H, T); put(y, game(3, ' ww')); return !P.says(x.deal).includes('h') && !P.says(y.deal).includes('h'); })();

    // An all-pass: the talon leads twice, and the first hand after that.
    g = from(H, T); put(g, 'b-1 b-1 b-1');
    out.talon = P.ledSuit(g.deal) === 2 && J(P.playable(g.deal)) === J(c('dA')) && put(g, `c${c('dA')} c${c('dK')} c${c('dT')}`) && g.deal.turn === 0 && P.ledSuit(g.deal) === 1 && put(g, `c${c('cA')} c${c('cK')} c${c('cJ')}`) && g.deal.turn === 0 && P.ledSuit(g.deal) === undefined;

    // Whole deals by chance: always something to do, never a wrong sum, and a kept deal comes back the same.
    let deals = 0, sums = true, back = true, ten = true; g = P.newGame(6, rnd);
    for (; deals < 400; deals++) {
      while (g.deal.phase !== 'done') {
        const d = g.deal, w = d.phase === 'bid' ? P.bids(d).slice(0, 4).map((x) => `b${x}`) : d.phase === 'drop' ? [`d${d.hands[d.turn][3]}.${d.hands[d.turn][7]}`] : d.phase === 'game' ? P.contracts(d).slice(0, 3).map((x) => `g${x}`) : d.phase === 'whist' ? P.says(d).map((x) => `w${x}`) : d.phase === 'how' ? ['o0', 'o1'] : P.playable(d).map((x) => `c${x}`);
        if (!w.length || !P.act(g, w[Math.floor(rnd() * w.length)])) throw new Error(`stuck in ${d.phase}`);
        if (rnd() < 0.05) { const k = P.gameFrom(JSON.parse(J(P.keptFrom(g)))); if (J(k) !== J(g)) back = false; }
      }
      if (P.totals(g.sheet).reduce((x, y) => x + y, 0) !== 0 || g.sheet.pool.some((x) => x > 6)) sums = false;
      const n = g.deal.taken.reduce((x, y) => x + y, 0); if (n !== 10 && n !== 0) ten = false;
      if (g.over) g = P.newGame(6, rnd); else P.nextDeal(g, rnd);
    }
    Object.assign(out, { sums, back, ten });
    const k = P.keptFrom(from(H, T)); put(from(H, T), 'b0');
    out.bad = [undefined, {}, { ...k, size: 7 }, { ...k, dealer: 3 }, { ...k, deck: [...k.deck.slice(1), 5] }, { ...k, acts: ['b99'] }, { ...k, acts: ['b0', 'b0'] }, { ...k, acts: ['c3'] }, { ...k, acts: ['b1.5'] }, { ...k, base: { ...k.base, pool: [11, 0, 0] } }, { ...k, base: { ...k.base, whist: [[1, 0, 0], [0, 0, 0], [0, 0, 0]] } }].every((x) => !P.gameFrom(x));

    // The solver finds what trying everything finds.
    const all = (h, turn, trick, suit, trump, hero, wants) => {
      if (!h[turn].length) return 0;
      let legal = h[turn].filter((x) => suit < 0 || x >> 3 === suit); if (!legal.length) legal = h[turn].filter((x) => x >> 3 === trump); if (!legal.length) legal = h[turn];
      let best = -1;
      for (const x of legal) {
        const nh = h.map((q, i) => (i === turn ? q.filter((y) => y !== x) : q)), t = [...trick, { s: turn, c: x }], s = suit < 0 ? x >> 3 : suit; let v;
        if (t.length < 3) v = all(nh, (turn + 1) % 3, t, s, trump, hero, wants); else { const w = P.trickWinner({ suit: s, cards: t }, trump); v = (w === hero) + all(nh, w, [], -1, trump, hero, wants); }
        if (best < 0 || ((turn === hero) === wants ? v > best : v < best)) best = v;
      }
      return best;
    };
    const bit = (h) => h.reduce((x, y) => x | 1 << y, 0); let same = true;
    for (let i = 0; i < 200; i++) { const d = P.shuffled(rnd), h = [0, 1, 2].map((q) => d.slice(q * 4, q * 4 + 4)), turn = i % 3, hero = (i >> 2) % 3, wants = i % 2 === 0; if (new Solver(i % 5, hero, wants).solve(h.map(bit), turn) !== all(h, turn, [], -1, i % 5, hero, wants)) same = false; }
    out.solver = same;

    // The computer does not look: the hidden cards change places, its luck is the same, and so is its move.
    let looks = 0, asked = 0;
    for (let n = 0; n < 14; n++) {
      const x = P.newGame(10, rnd);
      for (let i = 0; i < 30 && x.deal.phase !== 'done'; i++) {
        const me = A.decides(x), d = x.deal;
        if (i % 3 === n % 3 && !P.shown(d) && ['bid', 'whist', 'play'].includes(d.phase) && !d.tricks.length) {
          const others = [0, 1, 2].filter((s) => s !== me && s !== d.declarer || d.phase === 'bid' && s !== me), seed = Math.floor(rnd() * 1e9);
          const luck = () => { let q = seed; return () => { q = (Math.imul(q, 1103515245) + 12345) >>> 0; return q / 4294967296; }; };
          const say = (y) => { const it = A.think(y, me, luck()); let v; do v = it.next(); while (!v.done); return v.value; };
          const y = structuredClone(x), z = structuredClone(x);
          // Swap cards between a hidden hand and what else is hidden: the other hand or the talon, else the discard.
          const h1 = z.deal.hands[others[0]], h2 = d.phase === 'bid' ? (n % 2 ? z.deal.talon : z.deal.hands[others[1]]) : d.declarer !== undefined && d.declarer !== me ? z.deal.hands[d.declarer] : z.deal.hands[others[1]];
          if (h1 && h2 && h1 !== h2) { for (let q = 0, left = 2; q < h2.length && left; q++) if (d.phase === 'bid' || !d.talon.includes(h2[q])) { [h1[q], h2[q]] = [h2[q], h1[q]]; left--; } asked++; if (say(y) !== say(z)) looks++; }
        }
        if (!P.act(x, some(x))) throw new Error('the computer broke the rules');
      }
    }
    Object.assign(out, { asked, looks });
    // Plain hands are played plainly.
    g = from(H, T); out.strong = !['b-1'].includes(some(g));
    g = from([c('s7 s8 s9 c7 c8 cT d7 d9 h7 h9'), c('sA sK hA hK dA dK cA cK hQ dQ'), c('sQ sJ sT cQ cJ c9 dJ dT hJ hT')], c('d8 h8')); out.low = some(g) === 'b15';
    return out;
  });
  check('the first hand speaks first and may hold a bid, the others go higher', r.first && r.hold && r.names);
  check('misère is a first word, only nine goes over it, and then it is out', r.misere);
  check(`${r.count} deals are written as Sochi has it`, !r.rows.length); for (const x of r.rows) console.log('  ', x);
  check('the final result adds up to nothing', r.total && r.sums);
  check('no half whist from eight on or after a whist', r.halves);
  check('the talon leads twice in an all-pass, then the first hand', r.talon);
  check('400 deals by chance come to an end with ten tricks', r.ten);
  check('a kept deal comes back, a made-up one does not', r.back && r.bad);
  check('the solver agrees with trying everything', r.solver);
  check(`the computer does not look at hidden cards (${r.asked} decisions)`, r.asked >= 15 && r.looks === 0);
  check('it bids on aces and calls a clean misère', r.strong && r.low);

  // On a computer: a deal of my own, from the bid to the sheet.
  const cards = (s) => s.split(' ').map((x) => 'scdh'.indexOf(x[0]) * 8 + '789TJQKA'.indexOf(x[1]));
  const deckOf = (h, talon) => { const q = h.map((x) => [...x]), deck = []; for (let k = 0; k < 5; k++) { for (const x of q) deck.push(...x.splice(0, 2)); if (!k) deck.push(...talon); } return deck; };
  const D = deckOf([cards('sA sK sQ sJ sT s9 hA hK dA c9'), cards('s8 hQ hJ hT h9 dK dQ dJ cK cQ'), cards('s7 h8 h7 dT d9 d8 cJ cT cA c8')], cards('d7 c7'));
  const set = (q, acts, more = {}) => q.evaluate(([deck, acts, more]) => window.__preferans.set({ size: 10, no: 1, deck, dealer: 2, acts, base: { pool: [0, 0, 0], hill: [0, 0, 0], whist: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] }, ...more }), [D, acts, more]);
  check('it asks how long the match should be', (await p.locator('.prfstart button').count()) === 3);
  await p.click('[name=prf-size-10]'); await p.waitForSelector('.preferans[data-size="10"]');
  await set(p, []); await p.waitForSelector('[data-ask=bid]');
  check('bids: 25 contracts, misère and pass', (await p.locator('.prfgrid button:enabled').count()) === 25 && !!(await p.$('[name=prf-misere]')) && await fits(p));
  await p.click('[name=prf-hint]'); await until(p, () => /I would/.test(document.querySelector('[data-prfstatus]').textContent));
  check('Advice says what the computer would do', /bid/.test(await p.textContent('[data-prfstatus]')));
  await p.click('[name=prf-b16]');
  await until(p, () => document.querySelector('.preferans').dataset.preferans === 'drop' && document.querySelector('.preferans').dataset.mine === 'true');
  check('the talon comes into my hand and lies open', (await p.locator('.prfmine .prfcard').count()) === 12 && (await p.locator('[data-talon=open] .prfcard').count()) === 2 && await p.isDisabled('[name=prf-drop]') && await fits(p));
  await p.click('.prfmine [data-c="16"]', { position: { x: 6, y: 30 } }); await p.click('.prfmine [data-c="8"]', { position: { x: 6, y: 30 } }); await p.click('[name=prf-drop]');
  await p.waitForSelector('[data-ask=game]');
  check('a contract below the bid cannot be named', (await p.locator('.prfgrid button:enabled').count()) === 10 && !(await p.$('[name=prf-b14]')));
  await p.click('[name=prf-b16]'); await mine(p);
  check('nine spades is played or given', ['play', 'done'].includes(await attr(p, 'preferans')) && (await attr(p, 'contract')) === '16');
  // The deal again with a whist, so that it is played out.
  await set(p, ['b16', 'b-1', 'b-1', 'd16.8', 'g16', 'ww', 'wp', 'o1']); await p.waitForTimeout(250);
  check('open cards: both defenders are seen, and only my cards can be played', (await p.locator('[data-open]').count()) === 2 && (await p.locator('[data-open] button').count()) === 0);
  await p.click('.prfmine [data-c="7"]', { position: { x: 6, y: 30 } }); await p.waitForTimeout(300); await shot(p, 'open');
  await mine(p);
  if (await attr(p, 'preferans') === 'play') {
    // Wrong suit is refused with a reason.
    await set(p, ['b-1', 'b-1', 'b-1']); await p.waitForTimeout(200); await p.click('.prfmine [data-c="7"]', { position: { x: 6, y: 30 }, force: true });
    check('a wrong card is refused and the reason is told', /follow with diamonds/.test(await p.textContent('[data-prfstatus]')) && (await p.locator('.prfmine .prfcard').count()) === 10); await shot(p, 'all-pass');
  }
  // The match survives a reload, in the middle of a deal.
  await set(p, ['b16', 'b-1', 'b-1', 'd16.8', 'g16', 'ww', 'wp', 'o1', 'c7']); await p.waitForTimeout(150);
  await mine(p); const before = await p.evaluate(() => JSON.stringify(window.__preferans.kept())); await p.waitForTimeout(300);
  await p.reload(); await p.waitForSelector('.preferans .prfmine');
  check('the match is there again after a reload', (await p.evaluate(() => JSON.stringify(window.__preferans.kept()))) === before);
  // To the end of the deal with the cards the computer would play.
  const playOut = async (q) => { for (let i = 0; i < 60; i++) { await mine(q); if (await attr(q, 'preferans') === 'done') return; await q.evaluate(async () => { const { think } = await import('/src/lib/games/preferansAi.ts'), it = think(window.__preferans.get(), 0, Math.random); let v; do v = it.next(); while (!v.done); document.querySelector(`.turn .prfcard[data-c="${v.value.slice(1)}"]`)?.click(); }); await q.waitForTimeout(80); } };
  await playOut(p); await p.waitForSelector('[data-paper=deal]');
  check('the sheet shows what the deal brought', (await p.textContent('[data-mark="0-pool"]')) === '8' && /You played 9♠/.test(await p.textContent('.prfpaper')) && (await p.locator('.prfsheet .fresh').count()) >= 2);
  await shot(p, 'sheet');
  await p.click('[name=prf-next]'); await p.waitForSelector('.preferans[data-deal="2"]');
  check('the next deal goes to the next dealer', (await p.evaluate(() => window.__preferans.get().deal.dealer)) === 0);
  // The end of a match.
  await set(p, ['b16', 'b-1', 'b-1', 'd16.8', 'g16', 'wp'], { base: { pool: [4, 9, 9], hill: [0, 6, 2], whist: [[0, 10, 0], [0, 0, 0], [0, 0, 0]] } });
  await p.evaluate(() => window.__preferans.go('wp')); await p.waitForSelector('[data-paper=over]');
  check('the match ends when all pools are full, and says who won', /You won the match/.test(await p.textContent('.prfpaper')) && (await p.evaluate(() => globalThis.__capetownSfx.includes('win'))));
  await p.click('[name=prf-again]'); await p.waitForSelector('.prfstart'); await p.click('[name=prf-size-6]'); await p.waitForSelector('.preferans[data-size="6"][data-deal="1"]');
  await p.click('[name=prf-paper]'); check('the sheet opens during a deal', !!(await p.waitForSelector('[data-paper=look]'))); await p.click('[name=prf-paper-close]');

  // Phones: a big one, a small one and one on its side.
  await Promise.all([['phone', 390, 844], ['small-phone', 360, 640], ['phone-on-its-side', 844, 390]].map(async ([name, width, height]) => {
    const q = await mk({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await q.tap('[name=prf-size-10]'); await set(q, []); await q.waitForSelector('[data-ask=bid]'); const bid = await fits(q); await shot(q, `${name}-bid`);
    await set(q, ['b16', 'b-1', 'b-1']); await q.waitForTimeout(150); const twelve = await fits(q);
    // Misha declares, the cards lie open and I play for both defenders.
    const two = await q.evaluate(() => window.__preferans.get().deal.hands[1].slice(0, 2));
    await set(q, ['b-1', 'b0', 'b-1', `d${two.join('.')}`, 'g3', 'wp']); await q.waitForSelector('[data-ask=whist]'); const whist = await fits(q);
    await q.tap('[name=prf-whist]'); await q.waitForSelector('[data-ask=how]'); await q.tap('[name=prf-open]'); await q.waitForTimeout(150);
    const open = await fits(q) && (await q.locator('.prfcards.open .prfcard').count()) === 10; await q.evaluate(() => document.querySelector('.prfmine .prfcard:not(.off)').click());
    let both = false;
    for (let i = 0; i < 40; i++) { await mine(q); if (await attr(q, 'preferans') === 'done') break; both ||= (await q.locator('.prfseat.turn button').count()) > 0; if (i === 3) await shot(q, name); await q.evaluate(() => document.querySelector('.turn .prfcard[data-c]:not(.off)')?.click()); await q.waitForTimeout(60); }
    await q.waitForSelector('[data-paper=deal]'); const paper = await q.evaluate(() => { const e = document.querySelector('.prfpaper'); return e.scrollWidth <= e.clientWidth; }); await shot(q, `${name}-sheet`);
    check(`${name}: bids, twelve cards, whist, open cards and the sheet fit (${[bid, twelve, whist, open, both, paper]})`, bid && twelve && whist && open && both && paper);
  }));
  check('no page errors', !errors.length); if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED', e); ok = false; }
await b.close();
console.log(ok ? 'PREFERANS OK' : 'PREFERANS FAILED');
process.exit(ok ? 0 : 1);
