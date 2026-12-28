// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A volleyball match between two people: what a card, a result and the packets may hold, the card in a group, Join,
// the start, one device at a time working out the ball, the same players, ball and score on both, somebody who comes
// too late, the chat of the game, a device that falls silent and comes back, the end with its result on the card,
// somebody who leaves, and the invitation link.
// Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/volley';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now(), GR = 'Beach Club';
const mk = async (name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 860 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const wait = (p, f, arg, timeout = 15000) => p.waitForFunction(f, arg, { timeout }).then(() => true, () => false);
const net = (p, st) => wait(p, (x) => document.querySelector('.volley')?.dataset.net === x, st, 20000);
const see = (p) => p.evaluate(() => { const S = window.__volleyMatch, g = S.game; return { me: g.me, keeps: g.keeps, stage: g.stage, phase: g.phase, score: g.score.join(':'), xs: g.players.map((q) => q.x), kinds: g.players.map((q) => q.kind).join(), ball: { x: g.ball.x, y: g.ball.y }, slots: S.slots.join() }; });
const pilot = (p, level) => p.evaluate((l) => { window.__volleyPilot = l; }, level);
const JOIN = '.card2.race[data-race=open] button[name=racejoin]';

try {
  const [A, B, C] = await Promise.all([mk('ann'), mk('bea'), mk('cal')]);
  const u = await A.evaluate(async () => {
    const n = await import('/src/lib/games/volleyNet.ts'), r = await import('/src/lib/games/race.ts'), m = await import('/src/lib/games/volley.ts');
    const g = m.newGame('easy', ['me', 'net']); m.begin(g); g.stage = 'rally'; g.touch = { side: 1, n: 2 }; Object.assign(g.ball, { x: 123, y: -40, vx: 200, vy: -100, a: 2, va: 3 });
    const back = n.unpackVolley(n.packVolley(g, 7)); g.keeps = false; const small = n.unpackVolley(n.packVolley(g, 7)); g.keeps = true;
    const bad = (f) => { const h = structuredClone(g); f(h); return n.unpackVolley(n.packVolley(h, 7)) === undefined; };
    const word = (x) => n.unpackVolleyWord(new TextEncoder().encode(JSON.stringify(x))), ball = { x: 1, y: 2, vx: 3, vy: 4, a: 5, va: 6 };
    const rows = (x, by = 'a') => r.matchRowsFrom(x, ['a', 'b', 'c'], by);
    return {
      card: r.raceFrom({ id: 'ab'.repeat(8), track: 'volley' })?.track === 'volley' && r.raceFrom({ id: 'ab'.repeat(8), track: 'beach' }) === undefined,
      state: back.n === 7 && back.x === 100 && back.ball.b.x === 123 && back.ball.b.y === -40 && back.ball.side === 1 && back.ball.touches === 2 && back.ball.rally && small.ball === undefined && small.x === 100,
      bad: bad((h) => { h.players[0].x = 1e9; }) && bad((h) => { h.players[0].vy = NaN; }) && bad((h) => { h.ball.vx = 1e5; }) && bad((h) => { h.ball.y = 900; }) && n.unpackVolley(new Uint8Array(19).fill(255)) === undefined && n.unpackVolley(new Uint8Array(5)) === undefined,
      word: !!word({ k: 'hit', n: 1, by: 0, touches: 1, b: ball }) && !!word({ k: 'pass', n: 1, b: ball }) && !!word({ k: 'point', n: 1, to: 1, why: 'sand', score: [0, 1] }) && !!word({ k: 'end', winner: 0 }) && !!word({ k: 'dive', dir: -1 }) && word({ k: 'dive', dir: 5 }) === undefined
        && [{ k: 'hit', n: 1, by: 2, touches: 1, b: ball }, { k: 'hit', n: 1, by: 0, touches: 9, b: ball }, { k: 'pass', n: -1, b: ball }, { k: 'pass', n: 1 }, { k: 'pass', n: 1, b: { ...ball, x: '1' } }, { k: 'point', n: 1, to: 1, why: 'sand', score: [1, 0] }, { k: 'point', n: 1, to: 1, why: 'x', score: [0, 1] }, { k: 'point', n: 1, to: 0, why: 'sand', score: [99, 1] }, { k: 'end', winner: 2 }, null, 3].every((x) => word(x) === undefined),
      rows: rows([{ u: 'a', c: 1, t: 11 }, { u: 'b', c: 0, t: 4 }])?.length === 2 && [[{ u: 'a', c: 1, t: 11 }], [{ u: 'a', c: 1, t: 11 }, { u: 'a', c: 0, t: 4 }], [{ u: 'a', c: 1, t: 11 }, { u: 'b', c: 1, t: 4 }], [{ u: 'a', c: 1, t: 99 }, { u: 'b', c: 0, t: 4 }], [{ u: 'a', c: 1, t: 11 }, { u: 'x', c: 0, t: 4 }], [{ u: 'c', c: 1, t: 11 }, { u: 'b', c: 0, t: 4 }]].every((x) => rows(x) === undefined),
    };
  });
  check('a card may be a match, and nothing unknown', u.card);
  check('a packet comes back as it was written', u.state);
  check('a packet with anything out of range is refused, and so is a word', u.bad && u.word);
  check('a result is taken only from a player, whole and in range', u.rows);

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['bea', 'cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }

  // From the game to the chat, and the card.
  const apps = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); await p.waitForSelector('.apps'); };
  await apps(A); await A.click('.apps button[name=app-volley]'); await A.waitForSelector('.volley canvas'); await A.click('.volley button[name=vb-match]'); await A.waitForSelector('[data-racestart=volley]');
  await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  check('the first one waits, and cannot start alone', (await net(A, 'lobby')) && /Waiting for the other one/.test(await A.textContent('.volley [data-lobby]')) && !(await A.$('.volley button[name=vb-start]')));
  await B.waitForSelector('.card2.race[data-racegame=volley][data-race=open] button[name=racejoin]', { timeout: 15000 });
  check('the card names the game', /Volleyball · on the beach/.test(await B.textContent('.card2.race')) && /invites you to a match/.test(await B.textContent('.card2.race')) && /Volleyball/.test(await C.textContent(`.convlist li:has-text("${GR}")`)));
  await B.click(JOIN); await net(B, 'lobby');
  await A.waitForSelector('.volley button[name=vb-start]', { timeout: 10000 }); await wait(B, () => document.querySelectorAll('.volley .vbrows i.none').length === 0);
  check('both see each other, and only the first one starts', /Both are here/.test(await B.textContent('.volley [data-lobby]')) && !(await B.$('.volley button[name=vb-start]')));
  await shot(A, 'net-lobby'); await A.click('.volley button[name=vb-start]');
  check('the match starts on both devices', (await net(A, 'match')) && (await net(B, 'match')));
  const a0 = await see(A), b0 = await see(B);
  check('each moves one player, and one device has the ball', a0.me !== b0.me && a0.slots === b0.slots && a0.kinds !== b0.kinds && a0.keeps !== b0.keeps && a0.score === '0:0');

  // Running on one device is seen on the other.
  await B.keyboard.down('KeyA'); await B.waitForTimeout(500); await B.keyboard.up('KeyA'); await B.waitForTimeout(400);
  const [a1, b1] = await Promise.all([see(A), see(B)]);
  check('a player stands in the same place on both devices', a1.xs.every((x, i) => Math.abs(x - b1.xs[i]) < 4) && Math.abs(b1.xs[b1.me] - b0.xs[b1.me]) > 40);

  // A dive is seen as one on the other device; an older app, which does not know the word, still has the player in the right place.
  const fell = (p, i) => wait(p, (i) => window.__volleyMatch.game.players[i].dive !== 0, i, 1500), up = (p, i) => wait(p, (i) => { const q = window.__volleyMatch.game.players[i]; return !q.dive && !q.air; }, i);
  await A.evaluate(() => { window.__volleyMatch.game.since = 0; }); await B.evaluate(() => { window.__volleyMatch.game.since = 0; });
  const seen1 = fell(A, b0.me); await B.keyboard.press('KeyS'); const dived = await seen1; await Promise.all([up(A, b0.me), up(B, b0.me)]); await B.waitForTimeout(300); const [a4, b4] = await Promise.all([see(A), see(B)]);
  await B.evaluate(() => { const l = window.__volleyMatch.link, send = l.send; l.send = (k, d) => { if (!new TextDecoder().decode(d).includes('"dive"')) send(k, d); }; window.__known = () => { l.send = send; }; });
  const seen2 = fell(A, b0.me); await B.keyboard.press('KeyS'); const old = await seen2; await up(B, b0.me); await B.waitForTimeout(400); const [a5, b5] = await Promise.all([see(A), see(B)]); await B.evaluate(() => window.__known());
  check('a dive arrives, and without its word the places still agree', dived && !old && [[a4, b4], [a5, b5]].every(([x, y]) => x.xs.every((v, i) => Math.abs(v - y.xs[i]) < 4)));

  // The late one.
  await C.click(JOIN); check('who comes after the start is told so', (await net(C, 'late')) || (await C.getAttribute('.volley', 'data-net')) === 'full'); await C.click('.volley button[name=vb-leave]');

  // Both played by the computer: the ball goes over the net and back, the score stays the same on both.
  const watch = (p) => p.evaluate(() => { const S = window.__volleyMatch, L = window.__log = { over: 0, both: [], jumps: 0 }; let was = S.game.keeps, last = null; window.__watch = setInterval(() => { const g = S.game; if (g.keeps !== was) { was = g.keeps; L.over++; } const x = g.ball.x + S.shift.ball.x, y = g.ball.y + S.shift.ball.y; if (last && g.stage === 'rally' && last.s === 'rally' && Math.hypot(x - last.x, y - last.y) > 70) L.jumps++; last = { x, y, s: g.stage }; }, 16); });
  // Over a line as slow as a phone's: every packet comes about a tenth of a second late.
  for (const p of [A, B]) await p.evaluate(() => { const l = window.__volleyMatch.link, send = l.send; window.__fast = () => { l.send = send; }; l.send = (k, d) => setTimeout(() => send(k, d), k ? 90 : 80 + Math.random() * 40); });
  await Promise.all([watch(A), watch(B)]); await pilot(A, 'hard'); await pilot(B, 'hard');
  let keepers = [0, 0, 0]; const seen = new Set();
  for (let i = 0; i < 40; i++) { const [x, y] = await Promise.all([see(A), see(B)]); keepers[+x.keeps + +y.keeps]++; seen.add(x.score); await A.waitForTimeout(400); if (i === 9) await shot(A, 'net-match'); }
  await pilot(A, null); await pilot(B, null); await A.waitForTimeout(1200);
  const [a2, b2] = await Promise.all([see(A), see(B)]), la = await A.evaluate(() => window.__log), lb = await B.evaluate(() => window.__log);
  check(`the ball changes hands at the net, nearly always one device has it (${la.over} and ${lb.over} times, ${keepers})`, la.over >= 4 && Math.abs(la.over - lb.over) <= 2 && keepers[1] >= 30);
  check(`the ball glides, it does not jump about (${la.jumps}, ${lb.jumps})`, la.jumps <= 3 && lb.jumps <= 3);
  check(`the score is the same on both (${a2.score})`, await wait(A, (x) => window.__volleyMatch.game.score.join(':') === x, (await see(B)).score) );
  void b2; for (const p of [A, B]) await p.evaluate(() => window.__fast());

  // The chat of the game.
  await A.click('.volley button[name=talk-toggle]'); await A.fill('.volley input[name=talk-text]', 'nice serve'); await A.press('.volley input[name=talk-text]', 'Enter');
  check('the game has its chat', await wait(B, () => /nice serve/.test(document.querySelector('.volley .gtalk')?.textContent ?? '')));

  // A device falls silent, as an app in the background does: the match waits, and goes on when it is back.
  await B.evaluate(() => { const S = window.__volleyMatch; S.ready = () => false; });
  check('when one is silent the match waits for them', (await wait(A, () => !!document.querySelector('.volley [data-vbwait]'))) && /Waiting for bea/.test(await A.textContent('.volley [data-vbwait]')));
  const t1 = await A.evaluate(() => window.__volleyMatch.game.t); await A.waitForTimeout(500); const t2 = await A.evaluate(() => window.__volleyMatch.game.t);
  await B.evaluate(() => { delete window.__volleyMatch.ready; });
  check('and goes on when they are back', t1 === t2 && (await wait(A, () => !document.querySelector('.volley [data-vbwait]'))) && (await wait(A, (t) => window.__volleyMatch.game.t > t, t2)));

  // The end: one point is missing, and both play on.
  // Between two rallies, so that no word about an older score is on its way.
  await pilot(A, 'easy'); await pilot(B, null); await wait(A, () => { const g = window.__volleyMatch.game; return g.stage === 'rest' && g.since > 0.7; }, null, 40000);
  for (const p of [A, B]) await p.evaluate((w) => { const g = window.__volleyMatch.game; g.score = w ? [3, 10] : [10, 3]; }, b0.me);
  await pilot(A, null); await B.evaluate(() => { window.__volleyPilot = 'hard'; });
  for (let i = 0; i < 40 && (await A.getAttribute('.volley', 'data-volley')) !== 'over'; i++) await A.waitForTimeout(1000);
  if ((await A.getAttribute('.volley', 'data-volley')) !== 'over') console.log(JSON.stringify([await see(A), await see(B)]));
  check('the last point ends the match on both devices', (await wait(B, () => document.querySelector('.volley').dataset.volley === 'over')) && /You win!/.test(await B.textContent('.volley .gover')) && new RegExp(`bea${s} wins`).test(await A.textContent('.volley .gover')) && (await see(A)).score === (await see(B)).score);
  await shot(A, 'net-over');
  await C.waitForSelector('.card2.race[data-race=done]', { timeout: 15000 });
  const rows = await C.$$eval('.card2.race .racerows li', (els) => els.map((e) => e.textContent));
  check(`the card in the chat has the result (${rows.join(' | ')})`, rows.length === 2 && rows[0].startsWith(`1. bea${s}`) && /11$/.test(rows[0]) && !(await C.$('.card2.race button[name=racejoin]')));
  for (const p of [A, B]) await p.click('.volley button[name=vb-leave]');

  // A second match: one leaves, the other one wins.
  await A.evaluate(async (g) => { const e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.title === g); return e.startRace(c.id, 'volley'); }, GR);
  await open(A, GR).catch(() => {});
  for (const p of [A, B]) await p.waitForSelector(JOIN, { timeout: 15000 });
  // A is over 18 and takes the painted look; it is A's own, B is offered nothing and keeps the one as always.
  await A.evaluate(() => capetown.setBirth('1990-05-14', 'me'));
  await A.click(JOIN); await net(A, 'lobby'); await A.click('.volley button[name=vb-look-beach]'); await B.click(JOIN); await net(B, 'lobby');
  check('a look of its own for each player', (await A.getAttribute('.gamemodal.volley', 'data-look')) === 'beach' && (await B.getAttribute('.gamemodal.volley', 'data-look')) === 'classic' && !(await B.$('.vblooks')));
  await A.waitForSelector('.volley button[name=vb-start]', { timeout: 10000 }); await A.click('.volley button[name=vb-start]'); await net(B, 'match'); await B.waitForTimeout(400);
  await A.click('.volley .ghead button[aria-label="Close"]');
  check('somebody leaves: the match goes to the one who stayed', (await wait(B, () => document.querySelector('.volley').dataset.volley === 'over')) && /You win!/.test(await B.textContent('.volley .gover')) && /is gone/.test(await B.textContent('.volley .gover')));
  await B.click('.volley button[name=vb-leave]');
  check('that is on the card too', await wait(C, () => document.querySelectorAll('.card2.race[data-race=done]').length === 2));

  // An invitation link for somebody with no account: it leads them to the beach.
  if (!(await A.$('.apps'))) await apps(A);
  await A.click('.apps button[name=app-volley]'); await A.click('.volley button[name=vb-match]'); await A.click('[data-racestart=volley] button[name=raceinvite]');
  await A.waitForSelector('[data-gameinvitelink=volley]'); await A.waitForSelector('.invitelink span');
  const link = await A.textContent('.invitelink span');
  check('the invitation link names the game, the code stands after #', /\?i=[0-9a-f-]{36}&g=volley#k=[A-Za-z0-9_-]{24}$/.test(link) && /card of the match/.test(await A.textContent('[data-gameinvitelink=volley]')));
  await A.click('.modal:has([data-gameinvitelink]) button[aria-label="Close"]');
  const D = await (await b.newContext({ viewport: { width: 1000, height: 820 } })).newPage(); D.on('pageerror', (e) => errors.push(e.message));
  await D.goto(link.replace(/^https?:\/\/[^/]+/, URL)); await D.waitForSelector('.linvite.game[data-invited=volley]');
  check('signed out, the home page says there is a match', /match of beach volleyball/.test(await D.textContent('.linvite.game')));
  await D.fill('input[type=email]', `dan${s}@x.com`); await D.click('.devlogin button:has-text("Sign in")'); await D.waitForSelector('.welcome'); await D.click('.welcome button:has-text("Continue")');
  await D.waitForSelector('[data-gameinvite=volley]'); check('after sign-in the newcomer is asked; nothing has started', /beach volleyball/.test(await D.textContent('[data-gameinvite=volley]')) && !(await D.$('.volley')));
  await D.click('button[name=invite-play]'); check('Play takes the newcomer to the beach', await net(D, 'lobby'));
  const bad = errors.filter((e) => !/gis is not defined/.test(e)); check('no errors on the pages', bad.length === 0); if (bad.length) console.log(bad.slice(0, 5));
} catch (e) { console.log(e); ok = false; }
await b.close();
console.log(ok ? 'volley-net OK' : 'volley-net FAILED');
process.exit(ok ? 0 : 1);
