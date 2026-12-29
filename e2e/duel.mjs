// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Challenges: one person sends a game into a chat, everyone plays the same board, the card ranks the results.
// The seed really gives the same game on two devices; one try each; a game put away goes on; and what a
// device does with a result that is a second one, out of range, or from a channel subscriber.
import { createRequire } from 'node:module';
import { solve as solveCrates } from '../tools/crates/levels.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 820 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const apps = async (p) => { if (await p.$('.apps')) return; await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); await p.waitForSelector('.apps'); };
const raw = (p, title, wire) => p.evaluate(async ([t, wire]) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); await e.sendWire(c.id, wire); }, [title, wire]);
const board = (p) => p.evaluate(() => { const n = Number(document.querySelector('.doubles').dataset.doubles), c = Array(n * n).fill(0); for (const t of document.querySelectorAll('.dbltile[data-v]')) c[Number(t.dataset.p)] = Number(t.dataset.v); return c.join(); });
const score = (p) => p.evaluate(() => Number(document.querySelector('.doubles [data-score]').textContent));
const rank = (p, sel = '.card2.duel >> nth=-1') => p.$eval(sel, (el) => [...el.querySelectorAll('.duelrank li')].map((li) => `${li.dataset.place} ${li.querySelector('.who').textContent} ${li.querySelector('.res').textContent}`).join(' | ')).catch(() => '');
const scores = (p, n, sel = '.card2.duel') => p.waitForFunction(([sel, n]) => Number([...document.querySelectorAll(sel)].pop()?.dataset.scores ?? -1) === n, [sel, n], { timeout: 15000 }).then(() => true, () => false);
const KEYS = ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown'];
const GR = 'Game Night', CH = 'Game News';
try {
  // The rules of the layer itself.
  const A = await mk('ann');
  const unit = await A.evaluate(async () => {
    const d = await import('/src/lib/games/duel.ts');
    const row = (seed, n, from = 0) => { const r = d.seeded(seed, from); return Array.from({ length: n }, () => r.rnd()); };
    const a = row('00112233445566aa', 50), again = row('00112233445566aa', 50), other = row('00112233445566ab', 50);
    const later = row('00112233445566aa', 20, 30);
    const duel = (game, list) => ({ game, opt: '', seed: '0'.repeat(16), scores: Object.fromEntries(list.map(([u, v, done], i) => [u, { v, done, at: i }])) });
    return {
      same: a.join() === again.join(), differs: a.join() !== other.join(), range: a.every((x) => x >= 0 && x < 1), spread: new Set(a.map((x) => Math.floor(x * 10))).size >= 8,
      resume: later.join() === a.slice(30).join(),
      seed: /^[0-9a-f]{16}$/.test(d.newSeed()) && d.newSeed() !== d.newSeed(),
      good: !!d.duelFrom({ game: 'doubles', opt: '5', seed: 'ab'.repeat(8) }) && d.duelFrom({ game: 'bricks', seed: 'ab'.repeat(8) })?.opt === '',
      bad: [{ game: 'chess', seed: 'ab'.repeat(8) }, { game: 'doubles', opt: '9', seed: 'ab'.repeat(8) }, { game: 'doubles', opt: '4', seed: 'xyz' }, { game: 'mines', opt: 'small', seed: 'AB'.repeat(8) }, { game: 'mines', opt: 'small' }, null, 'x', { game: 'doubles', opt: '4', seed: 'ab'.repeat(8) + '0' }].every((x) => d.duelFrom(x) === undefined),
      badResult: [{ v: -1 }, { v: 1.5 }, { v: '7' }, { v: 1e12 }, {}, { v: NaN }].every((w) => d.resultFrom('doubles', w) === undefined) && d.resultFrom('mines', { v: 6000, done: true }) === undefined,
      doneOnlyForTime: d.resultFrom('doubles', { v: 5, done: true }).done === undefined && d.resultFrom('mines', { v: 5, done: true }).done === true,
      scoreRank: d.ranking(duel('doubles', [['a', 10], ['b', 300], ['c', 10], ['d', 0]])).map((r) => `${r.place}${r.user}`).join(),
      timeRank: d.ranking(duel('mines', [['a', 30], ['b', 90, true], ['c', 41, true], ['d', 55], ['e', 41, true]])).map((r) => `${r.place}${r.user}`).join(),
      text: [d.resultText('doubles', { v: 1234 }), d.resultText('mines', { v: 75, done: true }), d.resultText('mines', { v: 12 })].join('; '),
    };
  });
  check('seed: the same seed gives the same numbers, another seed other ones, all from 0 up to 1', unit.same && unit.differs && unit.range && unit.spread);
  check('seed: a game put away goes on with the same numbers', unit.resume && unit.seed);
  check('a challenge that names no real game, option or seed is none', unit.good && unit.bad);
  check('a result out of range is none; "finished" only counts where time is the result', unit.badResult && unit.doneOnlyForTime);
  check('ranking by score: higher first, equal results share a place', unit.scoreRank === '1b,2a,2c,4d');
  check('ranking by time: finished first (faster first), then who got further', unit.timeRank === '1c,1e,3b,4d,5a');
  check('results in words', unit.text === '1234; 1:15; not finished, 12 cells');

  const [B, C] = await Promise.all(['bea', 'cal'].map(mk));
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['bea', 'cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }
  // Progress while playing follows the online status setting: these two show theirs to everyone.
  for (const p of [A, B]) await p.evaluate(async () => { const e = globalThis.capetown; await e.setPrivacy({ calls: 'everyone', photo: 'contacts', groups: 'everyone', ...(e.me.privacy ?? {}), lastSeen: 'everyone' }); });

  // Doubles: A challenges the group from the game and plays first.
  await apps(A);
  check('the list holds the games that can be a challenge, Rally, Helicopter, Pirates, Bomber, Volleyball, Kingdoms, Empires, Preferans, Builder, Pizza Driver and Penguins', /challenge/i.test(await A.textContent('.apps h3.sect:nth-of-type(2)')) && (await A.$$eval('.apps h3.sect:nth-of-type(2) + .gamegrid button[name^=app-]', (els) => els.length)) === 32);
  await A.click('.apps button[name=app-doubles]'); await A.waitForSelector('.doubles .dbltile');
  // The move and the new tile must have settled before the board is read (60 ms was a race on a busy machine).
  // Left does nothing when both first tiles already stand at the left edge, and an unmoved board is not kept; right then moves for sure.
  await A.keyboard.press('ArrowLeft'); await A.waitForTimeout(450); await A.keyboard.press('ArrowRight'); await A.waitForTimeout(450);
  const ownBoard = await board(A), ownScore = await score(A);
  await A.click('.doubles button[name=dbl-duel]'); await A.waitForSelector('[data-duelstart=doubles]');
  check('the chat picker offers the group', !!(await A.$(`[data-duelstart] .picklist li:has-text("${GR}")`)));
  await shot(A, 'duel-picker');
  await A.click(`[data-duelstart] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.doubles[data-duel=play] .dbltile');
  check('the challenge is a game of its own: no Undo, no size switch, no best score', !(await A.$('.doubles button[name=dbl-undo]')) && !(await A.$('.doubles button[name=size-5]')) && !(await A.$('.doubles [data-best]')) && (await score(A)) === 0);
  const startA = await board(A);
  const trail = [];
  for (const k of KEYS) { await A.keyboard.press(k); await A.waitForTimeout(50); trail.push(await board(A)); }
  await shot(A, 'duel-doubles-play');

  // B gets the card and the very same game.
  await B.waitForSelector('.card2.duel[data-duel=doubles]', { timeout: 15000 });
  check('the others get a card with Play', /challenges you/.test(await B.textContent('.card2.duel')) && !!(await B.$('.card2.duel button[name=duelplay]')));
  // Live: A is playing, so B and C see A's score on the card before any result exists.
  const liveA = await score(A);
  const liveOn = (p) => p.waitForFunction((v) => document.querySelector('.card2.duel [data-duellive] li')?.dataset.live === String(v), liveA, { timeout: 15000 }).then(() => true, () => false);
  check('live: the card shows that A is playing, with the score so far', (await liveOn(B)) && (await liveOn(C)) && /ann\d+ is playing/.test(await C.textContent('.card2.duel [data-duellive]')) && (await C.getAttribute('.card2.duel', 'data-scores')) === '0');
  check('live: the player does not list themselves', !(await A.$('[data-duelbar] [data-live]')));
  // A number the game cannot have, and progress for a card that is none, are ignored.
  const liveId = await A.evaluate(() => globalThis.capetown.duels[0].id);
  await raw(B, GR, { t: 'prog', target: liveId, v: 1e12 });
  await raw(B, GR, { t: 'prog', target: 'no-such-card', v: 5 });
  await raw(B, GR, { t: 'prog', target: liveId, v: 7.5 });
  await C.waitForTimeout(700);
  check('live: progress out of range is ignored', (await C.$$('.card2.duel [data-duellive] li')).length === 1);
  await B.click('.card2.duel button[name=duelplay]'); await B.waitForSelector('.doubles[data-duel=play] .dbltile');
  check('same seed, same start: B has the board A started with', (await board(B)) === startA);
  check('live: inside the game a strip shows who else is playing', await B.waitForFunction((v) => document.querySelector('[data-duelbar] [data-live]')?.dataset.live === String(v), liveA, { timeout: 8000 }).then(() => true, () => false));
  await shot(B, 'duel-live'); await shot(C, 'duel-live-card');
  let same = true;
  for (let i = 0; i < 6; i++) { await B.keyboard.press(KEYS[i]); await B.waitForTimeout(50); if ((await board(B)) !== trail[i]) same = false; }
  // Put away and taken up again: the board, the score and the tiles still to come are the same.
  const midScore = await score(B);
  await B.click('.doubles button[aria-label=Close]'); await B.waitForSelector('.doubles', { state: 'detached' });
  await B.reload(); await B.waitForSelector('.sidebar'); await open(B, GR);
  await B.waitForSelector('.card2.duel button[name=duelplay]'); await B.click('.card2.duel button[name=duelplay]'); await B.waitForSelector('.doubles[data-duel=play] .dbltile');
  check('a challenge put away is still there after a restart', (await board(B)) === trail[5] && (await score(B)) === midScore);
  for (let i = 6; i < KEYS.length; i++) { await B.keyboard.press(KEYS[i]); await B.waitForTimeout(50); if ((await board(B)) !== trail[i]) same = false; }
  check('same moves, same new tiles on both devices, also after the restart', same);
  // B plays on a little, so the two results differ.
  for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) { await B.keyboard.press(k); await B.waitForTimeout(40); }
  const scoreA = await score(A), scoreB = await score(B);

  await A.click('.doubles button[name=duel-finish]'); await A.click('.doubles button[name=duel-finish-yes]');
  await A.waitForSelector('.doubles[data-duel=done]');
  check('Finish ends my try: the board takes no more moves', await (async () => { const x = await board(A); await A.keyboard.press('ArrowUp'); await A.keyboard.press('ArrowRight'); await A.waitForTimeout(80); return (await board(A)) === x; })());
  await A.click('.doubles button[name=duel-close]'); await A.waitForSelector('.doubles', { state: 'detached' });
  check('B sees the first result on the card', (await scores(B, 1)) && (await rank(B)).includes(`${scoreA}`));
  check('live: with the result in, A is no longer listed as playing; B, still playing, is', await C.waitForFunction((n) => { const li = [...document.querySelectorAll('.card2.duel [data-duellive] li')]; return li.length === 1 && li[0].textContent.includes(n); }, `bea${s}`, { timeout: 15000 }).then(() => true, () => false));
  check('live: the strip in the game shows the best result so far', /Best so far/.test(await B.textContent('[data-duelbar]').catch(() => '')));
  await B.click('.doubles button[name=duel-finish]'); await B.click('.doubles button[name=duel-finish-yes]'); await B.click('.doubles button[name=duel-close]');
  check('both results reach everyone', (await scores(A, 2)) && (await scores(B, 2)) && (await scores(C, 2)));
  const first = scoreB > scoreA ? 'bea' : 'ann';
  const rA = await rank(A), rC = await rank(C);
  check(`the card ranks them, the higher score first (${rA})`, scoreB !== scoreA && rA.startsWith('1 ') && new RegExp(`^1 ${first === 'ann' ? 'You' : `bea${s}`} ${Math.max(scoreA, scoreB)} \\| 2 `).test(rA) && rC.includes(`ann${s} ${scoreA}`) && rC.includes(`bea${s} ${scoreB}`));
  check('who has played gets no Play button; who has not still does', !(await A.$('.card2.duel button[name=duelplay]')) && !(await B.$('.card2.duel button[name=duelplay]')) && !!(await C.$('.card2.duel button[name=duelplay]')));
  await shot(A, 'duel-card');

  // One try each, results within the game's range, nothing from outside the chat's rules.
  const id = await A.evaluate(() => globalThis.capetown.duels[0].id);
  await raw(B, GR, { t: 'score', target: id, v: 99999 });
  await raw(C, GR, { t: 'score', target: id, v: 1e12 });
  await raw(C, GR, { t: 'score', target: id, v: -4 });
  await raw(C, GR, { t: 'score', target: 'no-such-card', v: 5 });
  await raw(A, GR, { t: 'text', id: crypto.randomUUID(), at: Date.now(), text: 'bad challenge', duel: { game: 'doubles', opt: '77', seed: 'zz' } });
  await C.waitForSelector('.msg .bubble:has-text("bad challenge")');
  await A.waitForTimeout(600);
  await raw(B, GR, { t: 'prog', target: id, v: 50 });
  check('a second result and results out of range change nothing', (await rank(A, '.card2.duel')) === rA && (await rank(C, '.card2.duel')) === rC && (await C.$$('.card2.duel')).length === 1 && !(await C.$('.card2.duel [data-duellive] li')));
  check('my own game of Numbers was not touched by the challenge', await (async () => { await apps(A); await A.click('.apps button[name=app-doubles]'); await A.waitForSelector('.doubles .dbltile'); const nb = await board(A), ns = await score(A); const r = nb === ownBoard && ns === ownScore; if (!r) console.log('DBG', ownBoard, ownScore, '|', nb, ns); await A.click('.doubles button[aria-label=Close]'); return r; })());
  check('Apps lists the challenge with my place', /place \d of 2/.test(await A.textContent('.apps [data-duelrow=doubles]').catch(() => '')));
  await A.click('.apps [data-duelrow=doubles]'); await A.waitForSelector('[data-dueltable=doubles] .duelrank li');
  check('its row opens the results', (await A.$$('[data-dueltable] .duelrank li')).length === 2 && !(await A.$('[data-dueltable] button[name=duelplay]')));
  await A.click('[data-dueltable] button[aria-label=Close]');

  // Mines: the same field with the same area open; a cleared field beats one that was given up.
  await A.click('.apps button[name=app-mines]'); await A.waitForSelector('.mines .mfc');
  await A.click('.mines button[name=mf-duel]'); await A.click(`[data-duelstart=mines] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.mines[data-duel=play][data-laid="1"]');
  const openCells = (p) => p.$$eval('.mines .mfc', (els) => els.map((e) => (e.dataset.s === 'open' ? e.dataset.n ?? 'x' : '.')).join(''));
  const fieldA = await openCells(A);
  check('a Mines challenge starts with an area already open', fieldA.includes('0'));
  await B.waitForSelector('.card2.duel[data-duel=mines] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=mines] button[name=duelplay]');
  await B.waitForSelector('.mines[data-duel=play][data-laid="1"]');
  check('same seed, same field: B sees the same cells open with the same numbers', (await openCells(B)) === fieldA);
  // A clears the field (the test reads where the mines are from the game put away on the device).
  const mineIds = await A.evaluate(async () => { const st = await import('/src/lib/storage.ts'); const runs = await st.secureGet('duelruns'); const r = Object.values(runs).find((x) => typeof x.data?.s === 'string'); return r.data.m; });
  for (let i = 0; i < 81; i++) { if (mineIds.includes(i)) continue; if ((await A.getAttribute(`.mines .mfc[data-i="${i}"]`, 'data-s')) === 'closed') await A.click(`.mines .mfc[data-i="${i}"]`); }
  await A.waitForSelector('.mines[data-over=won][data-duel=done]');
  await shot(A, 'duel-mines-done');
  await A.click('.mines button[name=duel-close]');
  await B.click('.mines button[name=duel-finish]'); await B.click('.mines button[name=duel-finish-yes]'); await B.waitForSelector('.mines[data-duel=done]');
  await B.click('.mines button[name=duel-close]');
  check('Mines results reach the group', (await scores(C, 2, '.card2.duel[data-duel=mines]')));
  const rM = await rank(C, '.card2.duel[data-duel=mines]');
  check(`a cleared field ranks above one given up (${rM})`, new RegExp(`^1 ann${s} \\d+:\\d\\d \\| 2 bea${s} not finished, \\d+ cells$`).test(rM));
  check('the run is forgotten once the result is sent', await A.evaluate(async () => { const st = await import('/src/lib/storage.ts'); const runs = (await st.secureGet('duelruns')) ?? {}; return Object.keys(runs).length === 0; }));

  // Bricks: starts, can be finished at once, the score lands on the card.
  await A.click('.apps button[name=app-bricks]'); await A.waitForSelector('.bricks canvas');
  await A.click('.bricks button[name=brk-duel]'); await A.click(`[data-duelstart=bricks] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.bricks[data-duel=play]');
  await A.keyboard.press(' '); await A.waitForFunction(() => document.querySelector('.bricks')?.dataset.bricks === 'play');
  await A.waitForFunction(() => Number(document.querySelector('.bricks [data-score]')?.textContent) > 0, null, { timeout: 20000 }).catch(() => {});
  await A.click('.bricks button[name=duel-finish]'); await A.click('.bricks button[name=duel-finish-yes]'); await A.waitForSelector('.bricks[data-duel=done]');
  const brScore = Number(await A.textContent('.bricks [data-score]'));
  await A.click('.bricks button[name=duel-close]');
  check('a Bricks challenge: the score at the finish lands on the card', (await scores(C, 1, '.card2.duel[data-duel=bricks]')) && (await rank(C, '.card2.duel[data-duel=bricks]')) === `1 ann${s} ${brScore}`);

  // Who hides their online status sends no progress: C (set to "nobody") plays, and nobody sees C playing.
  await C.evaluate(async () => { const e = globalThis.capetown; await e.setPrivacy({ calls: 'everyone', photo: 'contacts', groups: 'everyone', ...(e.me.privacy ?? {}), lastSeen: 'nobody' }); });
  const policy = await C.evaluate(() => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === 'Game Night'); return [e.lastSeenPolicy, e.duelLiveAllowed(c)].join(); });
  await C.click('.card2.duel[data-duel=doubles] button[name=duelplay]'); await C.waitForSelector('.doubles[data-duel=play] .dbltile');
  for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown']) { await C.keyboard.press(k); await C.waitForTimeout(50); }
  await C.waitForTimeout(7000);
  check(`live: a person who hides their online status is not shown as playing (${policy})`, policy === 'nobody,false' && !(await B.$('.card2.duel[data-duel=doubles] [data-duellive] li')) && (await B.evaluate(() => [...globalThis.capetown.duelLive.values()].every((of) => !Object.keys(of).length))));
  await C.click('.doubles button[name=duel-finish]'); await C.click('.doubles button[name=duel-finish-yes]'); await C.click('.doubles button[name=duel-close]');
  check('live: their result still arrives', await scores(B, 3, '.card2.duel[data-duel=doubles]'));
  await C.evaluate(async () => { const e = globalThis.capetown; await e.setPrivacy({ calls: 'everyone', photo: 'contacts', groups: 'everyone', ...(e.me.privacy ?? {}), lastSeen: 'everyone' }); });
  const big = await A.evaluate(async () => { const d = await import('/src/lib/games/duel.ts'); const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === 'Game Night'); return [e.duelLiveAllowed(c), e.duelLiveAllowed({ ...c, userIds: Array.from({ length: d.LIVE_MAX_MEMBERS + 1 }, (_, i) => `u${i}`) }), d.LIVE_MAX_MEMBERS].join(); });
  check(`live: no progress in chats of more than 20 people (${big})`, big === 'true,false,20');

  // Sudoku: the same puzzle for both; solved beats given up; no hints in a challenge.
  await A.click('.apps button[name=app-sudoku]'); await A.waitForSelector('.sudoku .sdkcell');
  await A.click('.sudoku button[name=sdk-duel]'); await A.click(`[data-duelstart=sudoku] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.sudoku[data-duel=play] .sdkcell');
  const given = (p) => p.$$eval('.sudoku .sdkcell', (els) => { const c = Array(81).fill(0); for (const e of els) c[Number(e.dataset.i)] = e.classList.contains('given') ? Number(e.dataset.v) : 0; return c; });
  const gA = await given(A);
  await B.waitForSelector('.card2.duel[data-duel=sudoku] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=sudoku] button[name=duelplay]');
  await B.waitForSelector('.sudoku[data-duel=play] .sdkcell');
  check('same seed, same puzzle on both devices, and no Hint button', (await given(B)).join() === gA.join() && gA.filter(Boolean).length >= 17 && !(await A.$('.sudoku button[name=sdk-hint]')));
  const sol = await A.evaluate(async (g) => (await import('/src/lib/games/sudoku.ts')).solve(g, 2).first, gA);
  for (let i = 0; i < 81; i++) { if (gA[i]) continue; await A.click(`.sudoku .sdkcell[data-i="${i}"]`); await A.keyboard.press(String(sol[i])); }
  await A.waitForSelector('.sudoku[data-done="1"][data-duel=done]');
  await A.click('.sudoku button[name=duel-close]');
  const firstFree = gA.findIndex((v) => !v);
  await B.click(`.sudoku .sdkcell[data-i="${firstFree}"]`); await B.keyboard.press(String(sol[firstFree]));
  await B.click('.sudoku button[name=duel-finish]'); await B.click('.sudoku button[name=duel-finish-yes]'); await B.waitForSelector('.sudoku[data-duel=done]');
  await B.click('.sudoku button[name=duel-close]');
  const rS = (await scores(C, 2, '.card2.duel[data-duel=sudoku]')) && (await rank(C, '.card2.duel[data-duel=sudoku]'));
  check(`Sudoku: the solved one ranks above the one given up (${rS})`, new RegExp(`^1 ann${s} \\d+:\\d\\d \\| 2 bea${s} not finished, 1 cell$`).test(rS || ''));

  // Blocks: the same pieces in the same order. Maze: starts and its score lands on the card.
  await A.click('.apps button[name=app-blocks]'); await A.waitForSelector('.blocks canvas');
  await A.click('.blocks button[name=blk-duel]'); await A.click(`[data-duelstart=blocks] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.blocks[data-duel=play]');
  const pieces = (p) => p.evaluate(() => { const g = window.__blocks.current; return [g.cur.k, ...g.next].join(); });
  const pA = await pieces(A);
  await B.waitForSelector('.card2.duel[data-duel=blocks] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=blocks] button[name=duelplay]');
  await B.waitForSelector('.blocks[data-duel=play]');
  check('Blocks: both start with the same piece and the same next ones', (await pieces(B)) === pA);
  for (const p of [A, B]) { await p.keyboard.press(' '); await p.waitForTimeout(150); await p.keyboard.press(' '); await p.waitForTimeout(250); }
  check('Blocks: after one piece each, the next pieces are the same too', (await pieces(A)) === (await pieces(B)) && (await pieces(A)) !== pA);
  for (const p of [A, B]) { await p.click('.blocks button[name=duel-finish]'); await p.click('.blocks button[name=duel-finish-yes]'); await p.waitForSelector('.blocks[data-duel=done]'); await p.click('.blocks button[name=duel-close]'); }
  check('Blocks: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=blocks]'));
  // Pit: the same pieces in the same order for both, and both results on the card.
  await A.click('.apps button[name=app-pit]'); await A.waitForSelector('.pit canvas');
  await A.click('.pit button[name=pit-duel]'); await A.click(`[data-duelstart=pit] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.pit[data-duel=play]');
  const pitPieces = (p) => p.evaluate(() => { const g = window.__pit.current; return [g.cur.k, g.next].join(); });
  const qA = await pitPieces(A);
  await B.waitForSelector('.card2.duel[data-duel=pit] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=pit] button[name=duelplay]');
  await B.waitForSelector('.pit[data-duel=play]');
  check('3D Blocks: both start with the same piece and the same next one', (await pitPieces(B)) === qA);
  for (const p of [A, B]) { await p.keyboard.press(' '); await p.waitForTimeout(150); await p.keyboard.press(' '); await p.waitForTimeout(150); await p.keyboard.press(' '); await p.waitForTimeout(250); }
  check('3D Blocks: after two pieces each, the pieces are the same too', (await pitPieces(A)) === (await pitPieces(B)) && (await A.evaluate(() => window.__pit.current.score)) > 0);
  for (const p of [A, B]) { await p.click('.pit button[name=duel-finish]'); await p.click('.pit button[name=duel-finish-yes]'); await p.waitForSelector('.pit[data-duel=done]'); await p.click('.pit button[name=duel-close]'); }
  check('3D Blocks: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=pit]'));
  // Hanoi: the discs lie scattered the same way for both; a tower that stands ranks above giving up.
  await A.click('.apps button[name=app-hanoi]'); await A.waitForSelector('.hanoi canvas'); await A.click('.hanoi button[name=hn-size-5]');
  await A.click('.hanoi button[name=hn-duel]'); await A.click(`[data-duelstart=hanoi] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.hanoi[data-duel=play][data-size="5"]');
  await B.waitForSelector('.card2.duel[data-duel=hanoi] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=hanoi] button[name=duelplay]');
  await B.waitForSelector('.hanoi[data-duel=play][data-size="5"]');
  const hnA = await A.getAttribute('.hanoi', 'data-pegs'), hnB = await B.getAttribute('.hanoi', 'data-pegs');
  check(`Hanoi: both start with the same scattered discs (${hnA}), and there are no hints`, hnA === hnB && !(await B.$('.hanoi button[name=hn-hint]')));
  for (let i = 0; i < 31 && (await B.getAttribute('.hanoi', 'data-hanoi')) === 'play'; i++) {
    const m = await B.evaluate(async () => { const h = await import('/src/lib/games/hanoi.ts'); const x = h.best(window.__hanoi.current); return [x.a + 1, x.b + 1]; });
    for (const k of m) await B.keyboard.press(String(k));
  }
  await B.waitForSelector('.hanoi[data-duel=done][data-hanoi=solved]'); await B.click('.hanoi button[name=duel-close]');
  await A.click('.hanoi button[name=duel-finish]'); await A.click('.hanoi button[name=hn-ask-yes]'); await A.waitForSelector('.hanoi[data-duel=done]'); await A.click('.hanoi button[name=duel-close]');
  check('Hanoi: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=hanoi]'));
  const rHan = await rank(C, '.card2.duel[data-duel=hanoi]');
  check(`Hanoi: the tower that stands ranks first (${rHan})`, new RegExp(`^1 bea${s} \\d+:\\d\\d \\| 2 ann${s} not finished, \\d discs?$`).test(rHan || ''));
  // Home Guard: the same things hidden in the same places and the same burglars for both, whatever they do.
  await A.click('.apps button[name=app-homeguard]'); await A.waitForSelector('.homeguard canvas');
  await A.click('.homeguard button[name=hg-duel]'); await A.click(`[data-duelstart=homeguard] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.homeguard[data-duel=play] canvas');
  await B.waitForSelector('.card2.duel[data-duel=homeguard] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=homeguard] button[name=duelplay]');
  await B.waitForSelector('.homeguard[data-duel=play] canvas');
  const house = (p) => p.evaluate(() => { const g = window.__homeguard.current; return JSON.stringify([g.boxes.map((b) => b.item ?? ''), g.burglars.map((b) => [b.kind, b.entry, b.loot])]); });
  check('Home Guard: both have the same house and the same burglars', (await house(A)) === (await house(B)));
  for (const p of [A, B]) { await p.click('.homeguard button[name=duel-finish]'); await p.click('.homeguard button[name=duel-finish-yes]'); await p.waitForSelector('.homeguard[data-duel=done]'); await p.click('.homeguard button[name=duel-close]'); }
  check('Home Guard: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=homeguard]'));
  // Trains: the same land and the same trains for both, and both results on the card.
  await A.click('.apps button[name=app-trains]'); await A.waitForSelector('.trains canvas[tabindex]'); await A.click('.trains button[name=tr-mode-hard]');
  await A.click('.trains button[name=tr-duel]'); await A.click(`[data-duelstart=trains] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.trains[data-duel=play][data-mode=hard]');
  await B.waitForSelector('.card2.duel[data-duel=trains] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=trains] button[name=duelplay]');
  await B.waitForSelector('.trains[data-duel=play][data-mode=hard]');
  const railway = (p) => p.evaluate(() => { const g = window.__trains.current; return JSON.stringify([g.seed, g.land.ground, g.due]); });
  check('Trains: the same land and trains for both', (await railway(A)) === (await railway(B)));
  for (const p of [A, B]) { await p.click('.trains button[name=duel-finish]'); await p.click('.trains button[name=duel-finish-yes]'); await p.waitForSelector('.trains[data-duel=done]'); await p.click('.trains button[name=duel-close]'); }
  check('Trains: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=trains]'));

  // Fashion: the same three themes for both, and both results on the card.
  await A.click('.apps button[name=app-fashion]'); await A.waitForSelector('.fashion [name=fs-duel]');
  await A.click('.fashion [name=fs-duel]'); await A.click(`[data-duelstart=fashion] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.fashion[data-duel=play]');
  await B.waitForSelector('.card2.duel[data-duel=fashion] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=fashion] button[name=duelplay]');
  await B.waitForSelector('.fashion[data-duel=play]');
  const wanted = (p) => p.waitForFunction(() => window.__fashion?.st.current?.show?.themes?.join()).then((h) => h.jsonValue());
  const themes = [await wanted(A), await wanted(B)];
  check(`Fashion: the same themes for both (${themes[0]})`, !!themes[0] && themes[0] === themes[1]);
  for (const p of [A, B]) {
    for (let i = 0; i < 3; i++) {
      await p.click('.fashion [name=fs-open]'); await p.waitForSelector('.fashion [name=fs-done]');
      await p.click('.fashion [name=fs-cat-dresses]'); await p.click('.fashion [name=fs-w-sundress]');
      await p.click('.fashion [name=fs-done]'); await p.click('.fashion [name=fs-next]');
    }
    await p.waitForSelector('.fashion[data-duel=done]'); await p.click('.fashion button[name=duel-close]');
  }
  check('Fashion: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=fashion]'));
  // Coconuts: the same palms in the same order for both, also when one of them misses, and both results on the card.
  await A.click('.apps button[name=app-coconuts]'); await A.waitForSelector('.coconuts canvas'); await A.click('.coconuts button[name=cn-mode-4]');
  await A.click('.coconuts button[name=cn-duel]'); await A.click(`[data-duelstart=coconuts] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.coconuts[data-duel=play][data-mode="4"]');
  await B.waitForSelector('.card2.duel[data-duel=coconuts] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=coconuts] button[name=duelplay]');
  await B.waitForSelector('.coconuts[data-duel=play][data-mode="4"]');
  const palms = (p, good) => p.evaluate(async (good) => {
    const g = window.__coconuts.current, list = []; let n = 0;
    document.querySelector('.coconuts canvas').focus(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ' }));
    while (n < 6 && g.phase === 'play') { await new Promise(requestAnimationFrame); if (g.laid > n) { n = g.laid; list.push(g.last); } if (good) { const a = g.nuts.reduce((x, y) => (!x || y.p > x.p ? y : x), null); if (a) g.at = a.c; } }
    while (good && !g.score) { await new Promise(requestAnimationFrame); const a = g.nuts[0]; if (a) g.at = a.c; }
    return list.join();
  }, good);
  const [cA, cB] = await Promise.all([palms(A, true), palms(B, false)]);
  check(`Coconuts: the palms drop in the same order for both (${cA})`, cA.split(',').length >= 3 && cA.startsWith(cB) && cB.split(',').length >= 3);
  for (const p of [A, B]) { if (await p.$('.coconuts button[name=duel-finish]') && (await p.getAttribute('.coconuts', 'data-duel')) === 'play') { await p.click('.coconuts button[name=duel-finish]'); await p.click('.coconuts button[name=duel-finish-yes]'); } await p.waitForSelector('.coconuts[data-duel=done]'); await p.click('.coconuts button[name=duel-close]'); }
  check('Coconuts: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=coconuts]'));
  await A.click('.apps button[name=app-maze]'); await A.waitForSelector('.maze canvas');
  await A.click('.maze button[name=mz-duel]'); await A.click(`[data-duelstart=maze] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.maze[data-duel=play]');
  await A.keyboard.press('ArrowLeft'); await A.waitForTimeout(1200);
  await A.click('.maze button[name=duel-finish]'); await A.click('.maze button[name=duel-finish-yes]'); await A.waitForSelector('.maze[data-duel=done]');
  const mzScore = Number(await A.textContent('.maze [data-score]'));
  await A.click('.maze button[name=duel-close]');
  check('Maze: the score at the finish lands on the card', (await scores(C, 1, '.card2.duel[data-duel=maze]')) && (await rank(C, '.card2.duel[data-duel=maze]')) === `1 ann${s} ${mzScore}`);

  // Claim and Sky Guard: each starts as a challenge and its score lands on the card.
  for (const [app, cls, btn, name] of [['claim', 'claim', 'clm-duel', 'claim'], ['skyguard', 'skyguard', 'sg-duel', 'skyguard']]) {
    await A.click(`.apps button[name=app-${app}]`); await A.waitForSelector(`.${cls} canvas`);
    await A.click(`.${cls} button[name=${btn}]`); await A.click(`[data-duelstart=${name}] .picklist li:has-text("${GR}")`);
    await A.waitForSelector(`.${cls}[data-duel=play]`);
    check(`${name}: a challenge has no New game and no best score`, !(await A.$(`.${cls} [data-best]`)) && !(await A.$(`.${cls} button[name$=-new]`)));
    await A.keyboard.press(' '); await A.keyboard.press('ArrowRight'); await A.waitForTimeout(900);
    await A.click(`.${cls} button[name=duel-finish]`); await A.click(`.${cls} button[name=duel-finish-yes]`); await A.waitForSelector(`.${cls}[data-duel=done]`);
    const sc = Number(await A.textContent(`.${cls} [data-score]`));
    await A.click(`.${cls} button[name=duel-close]`);
    check(`${name}: the score at the finish lands on the card`, (await scores(C, 1, `.card2.duel[data-duel=${name}]`)) && (await rank(C, `.card2.duel[data-duel=${name}]`)) === `1 ann${s} ${sc}`);
  }

  // Python: the same first apple for both; a challenge finished before the first move counts as 0.
  await A.click('.apps button[name=app-python]'); await A.waitForSelector('.python canvas');
  await A.click('.python button[name=py-duel]'); await A.click(`[data-duelstart=python] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.python[data-duel=play] canvas');
  const apple = (p) => p.evaluate(() => window.__python.current.food);
  const apA = await apple(A);
  await B.waitForSelector('.card2.duel[data-duel=python] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=python] button[name=duelplay]');
  await B.waitForSelector('.python[data-duel=play] canvas');
  check('Snake: both start with the same apple, and a challenge has no New game and no best score', (await apple(B)) === apA && apA >= 0 && !(await B.$('.python [data-best]')) && !(await B.$('.python button[name=py-new]')));
  for (const p of [A, B]) { await p.click('.python button[name=duel-finish]'); await p.click('.python button[name=duel-finish-yes]'); await p.waitForSelector('.python[data-duel=done]'); await p.click('.python button[name=duel-close]'); }
  check('Snake: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=python]'));

  // Rooftops: the levels are the same for everyone; the score at the finish lands on the card.
  await A.click('.apps button[name=app-rooftops]'); await A.waitForSelector('.rooftops canvas');
  await A.click('.rooftops button[name=rf-duel]'); await A.click(`[data-duelstart=rooftops] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.rooftops[data-duel=play] canvas');
  check('Runner: a challenge has no New game and no best score', !(await A.$('.rooftops [data-best]')) && !(await A.$('.rooftops button[name=rf-new]')));
  await A.evaluate(() => { window.__rooftops.current.score = 70; });
  await A.click('.rooftops button[name=duel-finish]'); await A.click('.rooftops button[name=duel-finish-yes]'); await A.waitForSelector('.rooftops[data-duel=done]');
  await A.click('.rooftops button[name=duel-close]');
  check('Runner: the score at the finish lands on the card', (await scores(C, 1, '.card2.duel[data-duel=rooftops]')) && (await rank(C, '.card2.duel[data-duel=rooftops]')) === `1 ann${s} 70`);
  // Cellars: the cellars are the same for everyone; the score at the finish lands on the card.
  await A.click('.apps button[name=app-cellars]'); await A.waitForSelector('.cellars canvas');
  await A.click('.cellars button[name=cl-duel]'); await A.click(`[data-duelstart=cellars] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.cellars[data-duel=play] canvas');
  check('Boom: a challenge has no New game and no best score', !(await A.$('.cellars [data-best]')) && !(await A.$('.cellars button[name=cl-new]')));
  await A.evaluate(() => { window.__cellars.current.score = 125; });
  await A.click('.cellars button[name=duel-finish]'); await A.click('.cellars button[name=duel-finish-yes]'); await A.waitForSelector('.cellars[data-duel=done]');
  await A.click('.cellars button[name=duel-close]');
  check('Boom: the score at the finish lands on the card', (await scores(C, 1, '.card2.duel[data-duel=cellars]')) && (await rank(C, '.card2.duel[data-duel=cellars]')) === `1 ann${s} 125`);

  // Crates: the same level for both; every crate home beats giving up.
  await A.click('.apps button[name=app-crates]'); await A.waitForSelector('.crates canvas');
  await A.click('.crates button[name=cr-duel]'); await A.click(`[data-duelstart=crates] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.crates[data-duel=play] canvas');
  const crLevel = await A.getAttribute('.crates', 'data-level');
  await B.waitForSelector('.card2.duel[data-duel=crates] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=crates] button[name=duelplay]');
  await B.waitForSelector('.crates[data-duel=play] canvas');
  check('Treasure: both get the same level, with no level to choose and no best result', (await B.getAttribute('.crates', 'data-level')) === crLevel && Number(crLevel) >= 4 && Number(crLevel) <= 12 && !(await B.$('.crates [data-best]')) && !(await B.$('.crates button[name=cr-prev]')));
  // A takes a way through the level (worked out by the tool that made the levels), B gives up.
  const crWay = solveCrates(await A.evaluate(async (lv) => (await import('/src/lib/games/crates.ts')).LEVELS[lv - 1], Number(crLevel)));
  await A.evaluate((way) => { window.__crates.todo.current = [...way].map((ch) => 'urdl'.indexOf(ch.toLowerCase()) + 1); }, crWay);
  await A.waitForSelector('.crates[data-duel=done][data-crates=solved]', { timeout: 30000 });
  await A.click('.crates button[name=duel-close]');
  await B.click('.crates button[name=duel-finish]'); await B.click('.crates button[name=cr-ask-yes]'); await B.waitForSelector('.crates[data-duel=done]');
  await B.click('.crates button[name=duel-close]');
  check('Treasure: every crate home beats giving up', (await scores(C, 2, '.card2.duel[data-duel=crates]')) && new RegExp(`^1 ann${s} 0:\\d\\d \\| 2 bea${s} not finished, 0 chests$`).test(await rank(C, '.card2.duel[data-duel=crates]')));

  // Salvo: the same hill and the same wind for both; a win beats giving up.
  await A.click('.apps button[name=app-salvo]'); await A.waitForSelector('.salvo canvas');
  await A.click('.salvo button[name=sv-duel]'); await A.click(`[data-duelstart=salvo] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.salvo[data-duel=play] canvas');
  const hill = (p) => p.evaluate(() => { const g = window.__salvo.current; return `${g.land} ${g.wind} ${g.units.map((u) => `${u.team}:${u.x}`).join()}`; });
  const hA = await hill(A);
  await B.waitForSelector('.card2.duel[data-duel=salvo] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=salvo] button[name=duelplay]');
  await B.waitForSelector('.salvo[data-duel=play] canvas');
  check('Artillery: both get the same hill, the same wind and the same places, with no opponent to choose and no best score', (await hill(B)) === hA && !(await B.$('.salvo [data-best]')) && !(await B.$('.salvo button[name=sv-new]')) && !(await B.$('.salvo button[name^=sv-mode]')));
  await A.evaluate(() => { window.__salvo.current.dealt = 120; });
  await A.click('.salvo button[name=duel-finish]'); await A.click('.salvo button[name=duel-finish-yes]'); await A.waitForSelector('.salvo[data-duel=done]');
  await A.click('.salvo button[name=duel-close]');
  // B wins: one of the others is left with little health (put so by the test) and the best shot goes at it.
  await B.evaluate(() => { const g = window.__salvo.current; let kept = false; for (const u of g.units) if (u.team === 1 && !u.dead) { if (kept) { u.dead = true; u.hp = 0; } else { kept = true; u.hp = 1; } } });
  for (let i = 0; i < 8 && (await B.getAttribute('.salvo', 'data-salvo')) !== 'over'; i++) {
    await B.waitForFunction(() => { const el = document.querySelector('.salvo'), g = window.__salvo.current; return el.dataset.mine === 'true' && !g.units[g.who].air; }, null, { timeout: 60000 });
    await B.evaluate(async () => { const m = await import('/src/lib/games/salvo.ts'), g = window.__salvo.current; g.wind = 0; const sh = m.bestShot(g); m.setWeapon(g, sh.w); m.setAim(g, sh.a, sh.p); });
    await B.click('.salvo button[name=sv-fire]');
    await B.waitForFunction(() => { const el = document.querySelector('.salvo'); return el.dataset.salvo === 'over' || (el.dataset.mine === 'true' && el.dataset.salvo === 'aim'); }, null, { timeout: 60000 });
  }
  await B.waitForSelector('.salvo[data-duel=done][data-winner="0"]');
  await B.click('.salvo button[name=duel-close]');
  check('Artillery: a win beats giving up', (await scores(C, 2, '.card2.duel[data-duel=salvo]')) && new RegExp(`^1 bea${s} [3-9]\\d\\d \\| 2 ann${s} 120$`).test(await rank(C, '.card2.duel[data-duel=salvo]')));

  // Fives: the same beads at the start for both.
  await A.click('.apps button[name=app-fives]'); await A.waitForSelector('.fives .fvcell');
  await A.click('.fives button[name=fv-duel]'); await A.click(`[data-duelstart=fives] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.fives[data-duel=play] .fvcell[data-c]');
  const beads = (p) => p.evaluate(() => [...document.querySelectorAll('.fives .fvcell')].map((c) => `${c.dataset.c ?? 0}${c.dataset.soon ?? ''}`).join());
  const bA = await beads(A);
  await B.waitForSelector('.card2.duel[data-duel=fives] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=fives] button[name=duelplay]');
  await B.waitForSelector('.fives[data-duel=play] .fvcell[data-c]');
  check('Lines: both start with the same beads and the same ones to come', (await beads(B)) === bA && !(await B.$('.fives [data-best]')));
  for (const p of [A, B]) { await p.click('.fives button[name=duel-finish]'); await p.click('.fives button[name=duel-finish-yes]'); await p.waitForSelector('.fives[data-duel=done]'); await p.click('.fives button[name=duel-close]'); }
  check('Lines: both results are on the card', await scores(C, 2, '.card2.duel[data-duel=fives]'));

  // Solitaire: the same deal for both; all cards home beats giving up; Start again keeps the clock.
  await A.click('.apps button[name=app-solitaire]'); await A.waitForSelector('.solitaire .solcard');
  await A.click('.solitaire button[name=sol-duel]'); await A.click(`[data-duelstart=solitaire] .picklist li:has-text("${GR}")`);
  await A.waitForSelector('.solitaire[data-duel=play] .solcard');
  const deck = (p) => p.evaluate(() => window.__solitaire.get().deck.join());
  const dA = await deck(A);
  await B.waitForSelector('.card2.duel[data-duel=solitaire] button[name=duelplay]', { timeout: 15000 }); await B.click('.card2.duel[data-duel=solitaire] button[name=duelplay]');
  await B.waitForSelector('.solitaire[data-duel=play] .solcard');
  check('Solitaire: same seed, same deal, and no New deal or Turn switch', (await deck(B)) === dA && dA.split(',').length === 52 && !(await B.$('.solitaire button[name=sol-new]')) && !(await B.$('.solitaire button[name=draw-3]')));
  await B.waitForFunction(() => document.querySelector('.solitaire [data-time]')?.textContent !== '0:00', null, { timeout: 5000 }).catch(() => {});
  // B gets a game one card short of the end (put there by the test) and plays the last card.
  const last = await B.evaluate(async () => {
    const m = await import('/src/lib/games/solitaire.ts'), g = window.__solitaire.get();
    const found = [0, 1, 2, 3].map((su) => g.deck.filter((c) => m.suit(c) === su).sort((a, b) => m.rank(a) - m.rank(b)));
    const king = found[3].pop();
    window.__solitaire.set({ ...g, stock: [], waste: [], found, piles: g.piles.map((_, i) => ({ down: [], up: i === 0 ? [king] : [] })), moves: 5 });
    return king;
  });
  await B.click(`.solitaire .solcard[data-c="${last}"]`);
  await B.waitForSelector('.solitaire[data-done="1"][data-duel=done]');
  await B.click('.solitaire button[name=duel-close]');
  await A.click('.solitaire button[name=duel-finish]'); await A.click('.solitaire button[name=duel-finish-yes]'); await A.waitForSelector('.solitaire[data-duel=done]');
  await A.click('.solitaire button[name=duel-close]');
  const rSol = (await scores(C, 2, '.card2.duel[data-duel=solitaire]')) && (await rank(C, '.card2.duel[data-duel=solitaire]'));
  check(`Solitaire: all cards home ranks above giving up (${rSol})`, new RegExp(`^1 bea${s} \\d+:\\d\\d \\| 2 ann${s} not finished, 0 cards$`).test(rSol || ''));

  // With one person: the chat picker lists a 1:1 chat too.
  while (await A.isVisible('button[name=folderback]')) await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]');
  await A.click('button[title="New chat"]');
  {
    await A.fill('.modal input[name=who]', `cal${s}@x.com`); await A.click('.modal button:has-text("Start")');
    await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `cal${s}`);
    await A.fill('.composer textarea', 'a game?'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
    await A.waitForSelector('.msg.mine .bubble:has-text("a game?")');
    const direct = await A.evaluate(async () => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden); const id = await e.startDuel(c.id, 'doubles', '5'); return id; });
    await A.waitForSelector('.card2.duel[data-duel=doubles]');
    check('a challenge to one person: the card names the 5×5 board', !!direct && /5×5/.test(await A.textContent('.card2.duel >> nth=-1')));
  }
  // Not into my own notes and not into a channel.
  const refused = await A.evaluate(async () => { const e = globalThis.capetown; const saved = [...e.conversations.values()].find((x) => x.saved); try { await e.startDuel(saved?.id ?? 'none', 'doubles', '4'); return false; } catch { return true; } });
  check('no challenge into Saved Messages', refused);
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Channel")');
  await A.fill('.modal input[name=newtitle]', CH); await pick(A, ['bea']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), CH, { timeout: 20000 });
  const chRefused = await A.evaluate(async (t) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === t); try { await e.startDuel(c.id, 'doubles', '4'); return false; } catch { return true; } }, CH);
  await apps(A); await A.click('.apps button[name=app-doubles]'); await A.click('.doubles button[name=dbl-duel]'); await A.waitForSelector('[data-duelstart] .picklist li');
  const listed = await A.$$eval('[data-duelstart] .picklist li', (els) => els.map((e) => e.textContent).join('|'));
  check('no challenge into a channel, and the picker does not list it', chRefused && !listed.includes(CH) && listed.includes(GR) && listed.includes(`cal${s}`));
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 4).join(' / ')); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/duel-fail-${i}.png` }).catch(() => {}); ok = false; }
console.log('errors', errors);
console.log(ok && !errors.filter((e) => !/gis is not defined/.test(e)).length ? 'ALL PASS' : 'SOME FAILED');
await b.close();
process.exit(ok ? 0 : 1);
