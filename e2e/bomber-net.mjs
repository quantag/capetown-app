// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A match of Bomber between people: what a card and the packets may hold, the card in a group, Join, the start, the
// same field on both devices, a charge that burns on both, a find taken, a miner knocked out across the devices, a
// round won and the next one, somebody who comes too late, a device that falls silent and comes back, the end with
// its result on the card, somebody who leaves, and an invitation link.
// Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/bomber';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now(), GR = 'Bomb Club';
const mk = async (name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 820 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const net = (p, st, timeout = 20000) => p.waitForFunction((x) => document.querySelector('.bomber')?.dataset.net === x, st, { timeout }).then(() => true, () => false);
const wait = (p, f, arg, timeout = 15000) => p.waitForFunction(f, arg, { timeout }).then(() => true, () => false);
const see = (p) => p.evaluate(() => { const S = window.__bomberMatch, g = S.game; return { me: g.me, keeper: g.keeper, t: g.t, seed: g.seed, round: g.round, phase: g.phase, cells: g.cells.join(''), wins: g.wins.join(''), who: g.who.map((q) => ({ kind: q.kind, x: q.x, y: q.y, alive: q.alive })) }; });
/** The computer's miners stand still, unhurt. */
const calm = (p) => p.evaluate(() => { clearInterval(window.__calm); window.__calm = setInterval(() => window.__bomberMatch?.game?.who.forEach((q) => { if (q.kind === 'bot') { q.wait = 9; q.safe = 1.5; } }), 10); });

try {
  const [A, B, C] = await Promise.all([mk('ann'), mk('bea'), mk('cal')]);
  const u = await A.evaluate(async () => {
    const n = await import('/src/lib/games/bomberNet.ts'), r = await import('/src/lib/games/race.ts'), m = await import('/src/lib/games/bomber.ts');
    const g = m.newGame(Math.random); g.phase = 'play'; g.t = 12.5; g.wins = [1, 0, 2, 0];
    const st = [n.minerState(g.who[0], 0), n.minerState(g.who[2], 2)], pack = n.packMatch(st, g), back = n.unpackMatch(pack);
    const bad = (ch) => n.unpackMatch(n.packMatch([{ ...st[0], ...ch }])) === undefined, world = (ch) => n.unpackMatch(n.packMatch([st[0]], { ...g, ...ch })) === undefined;
    const word = (x) => n.unpackWord(new TextEncoder().encode(JSON.stringify(x))), odd = Uint8Array.from(g.cells); odd[20] = 9; const hole = Uint8Array.from(g.cells); hole[0] = 0;
    return {
      card: r.raceFrom({ id: 'ab'.repeat(8), track: 'bomber' })?.track === 'bomber' && r.raceFrom({ id: 'ab'.repeat(8), track: 'bombs' }) === undefined,
      state: back?.miners.length === 2 && back.miners[1].i === 2 && back.miners[1].x === g.who[2].x && back.miners[0].alive && back.world.seed === g.seed && back.world.t === 12.5 && back.world.wins.join('') === '1020' && back.world.cells.join('') === g.cells.join(''),
      size: n.packMatch(g.who.map(n.minerState), g).length <= r.MAX_PACKET,
      bad: bad({ x: 40 }) && bad({ y: NaN }) && bad({ i: 6 }) && bad({ bombs: 0 }) && bad({ reach: 99 }) && bad({ shoes: 9 }) && bad({ safe: 5 }) && world({ cells: hole }) && world({ round: 0 }) && world({ round: 99 }) && world({ t: 1e6 }) && world({ total: -1 }) && world({ wins: [9, 0, 0, 0] }) && world({ cells: odd }) && n.unpackMatch(new Uint8Array(7)) === undefined && n.unpackMatch(new Uint8Array(2)) === undefined && n.unpackMatch(n.packMatch([st[0], st[0]])) === undefined,
      word: !!word({ k: 'bomb', n: 1, by: 1, x: 3, y: 3, r: 2, t: 4 }) && !!word({ k: 'got', n: 1, i: 0, x: 1, y: 1 }) && !!word({ k: 'out', n: 1, i: 1, by: -1 }) && !!word({ k: 'won', n: 2, w: -1, total: 80 }) && !!word({ k: 'round', n: 2, seed: 5 })
        && [{ k: 'bomb', n: 1, by: 4, x: 3, y: 3, r: 2, t: 4 }, { k: 'bomb', n: 1, by: 1, x: 0, y: 3, r: 2, t: 4 }, { k: 'bomb', n: 1, by: 1, x: 3.5, y: 3, r: 2, t: 4 }, { k: 'bomb', n: 1, by: 1, x: 3, y: 3, r: 50, t: 4 }, { k: 'got', n: 1, i: 0, x: 1, y: 99 }, { k: 'out', n: 0, i: 1, by: 0 }, { k: 'won', n: 2, w: 7, total: 1 }, { k: 'round', n: 2, seed: -1 }, { k: 'round', n: 99, seed: 1 }, { k: 'x', n: 1 }, null, 5].every((x) => word(x) === undefined),
    };
  });
  check('a card may be a match, and nothing unknown', u.card);
  check('a packet of miners and the field comes back as it was written, and is small enough', u.state && u.size);
  check('a packet with anything out of range is refused', u.bad);
  check('so is a word', u.word);

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['bea', 'cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }

  // From the game to the chat, and the card.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]')); await A.waitForSelector('.apps');
  await A.click('.apps button[name=app-bomber]'); await A.waitForSelector('.bomber canvas[data-field]'); await A.click('.bomber button[name=bm-match]'); await A.waitForSelector('[data-racestart=bomber]');
  await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  check('the starter waits and may start', (await net(A, 'lobby')) && !!(await A.waitForSelector('.bomber button[name=bm-start]', { timeout: 10000 }).catch(() => null)));
  await B.waitForSelector('.card2.race[data-racegame=bomber][data-race=open] button[name=racejoin]', { timeout: 15000 });
  check('the card names the game', /Bomber · last one standing/.test(await B.textContent('.card2.race')) && /invites you to a match/.test(await B.textContent('.card2.race')) && /Bomber/.test(await C.textContent(`.convlist li:has-text("${GR}")`)));
  await B.click('.card2.race button[name=racejoin]');
  const list = (p) => p.$$eval('.bomber [data-lobby] .bgrows li', (els) => els.map((e) => e.textContent).join());
  // The name of somebody with a private profile arrives a moment after they step in.
  await A.waitForFunction((n) => document.querySelectorAll('.bomber [data-lobby] .bgrows li')[1]?.textContent === n, `bea${s}`, { timeout: 5000 }).catch(() => {});
  check('both see who is here, and only the first one starts', (await net(B, 'lobby')) && (await wait(A, () => document.querySelectorAll('.bomber [data-lobby] .bgrows li')[1]?.textContent !== 'Computer')) && (await list(A)) === `You,bea${s},Computer,Computer` && (await list(B)) === `ann${s},You,Computer,Computer` && !(await B.$('.bomber button[name=bm-start]')));
  await shot(A, 'net-lobby'); await A.click('.bomber button[name=bm-start]');
  check('the match starts on both devices', (await net(A, 'battle')) && (await net(B, 'battle')));
  await wait(B, () => window.__bomberMatch.game.t > -3.2); await A.waitForTimeout(200); await calm(A); await calm(B);
  const a0 = await see(A), b0 = await see(B);
  check('the same field on both, one device keeps the match, every miner is worked out on one device', a0.cells === b0.cells && a0.seed === b0.seed && a0.keeper && !b0.keeper && a0.me === 0 && b0.me === 1 && a0.who.map((q) => q.kind).join() === 'me,net,bot,bot' && b0.who.map((q) => q.kind).join() === 'net,me,net,net');
  check('a countdown first', (await A.$('.bomber [data-count]')) !== null && a0.t < 0);
  await wait(A, () => window.__bomberMatch.game.t > 0.3); await wait(B, () => window.__bomberMatch.game.t > 0.3);
  await A.keyboard.down('ArrowRight'); await A.waitForTimeout(250); await A.keyboard.up('ArrowRight'); await A.waitForTimeout(400);
  const [a1, b1] = await Promise.all([see(A), see(B)]);
  check('a miner walks on the other device as it does here, and the clocks agree', a1.who[0].x > 1.4 && Math.abs(a1.who[0].x - b1.who[0].x) < 0.1 && Math.abs(a1.t - b1.t) < 0.4);
  check('the name of the other player is over their miner', await B.evaluate(() => window.__bomberMatch.names().filter(Boolean).length === 1));

  // A charge from A: B sees it, it burns on both, a crate breaks on both, and B, who stands in it, says so.
  const put = (p, x, y) => p.evaluate(([x, y]) => { const g = window.__bomberMatch.game, q = g.who[g.me]; q.x = x; q.y = y; q.safe = 0; }, [x, y]);
  const clear = (p) => p.evaluate(() => { const g = window.__bomberMatch.game; g.cells[13 + 1] = g.cells[13 + 2] = g.cells[13 + 3] = 0; g.cells[13 * 2 + 1] = 0; g.cells[13 * 3 + 1] = 2; g.hidden[13 * 3 + 1] = 4; });
  await clear(A); await clear(B); await put(A, 1, 1); await put(B, 3, 1); await A.waitForTimeout(250);
  await A.keyboard.press('Space'); check('a charge laid here lies there', await wait(B, () => window.__bomberMatch.game.bombs.some((q) => q.by === 0 && q.x === 1 && q.y === 1), null, 3000));
  await put(A, 5, 1).catch(() => {}); await A.evaluate(() => { const g = window.__bomberMatch.game; g.cells[13 + 5] = 0; });
  await wait(B, () => window.__bomberMatch.game.fire.length > 2, null, 5000); await shot(B, 'net-fire');
  check('it burns on both, and knocks out who stands in it, on both', (await wait(B, () => !window.__bomberMatch.game.who[1].alive, null, 4000)) && (await wait(A, () => !window.__bomberMatch.game.who[1].alive, null, 4000)) && (await A.evaluate(() => window.__bomberMatch.game.who[0].alive)));
  check('the crate is broken on both, with its find', (await wait(A, () => window.__bomberMatch.game.cells[13 * 3 + 1] === 4)) && (await wait(B, () => window.__bomberMatch.game.cells[13 * 3 + 1] === 4)));
  await wait(A, () => window.__bomberMatch.game.fire.length === 0); await put(A, 1, 3); check('a find taken here is gone there', await wait(B, () => window.__bomberMatch.game.cells[13 * 3 + 1] === 0));
  // Where the two differ, the keeper's field counts.
  await B.evaluate(() => { const g = window.__bomberMatch.game; g.cells[13 * 5 + 5] = g.cells[13 * 5 + 5] === 2 ? 0 : 2; }); await B.waitForTimeout(1500);
  check('a field that differs is put right', (await see(A)).cells === (await see(B)).cells);

  // The round goes to A; the next one begins on both with another field.
  await A.evaluate(() => { clearInterval(window.__calm); const g = window.__bomberMatch.game; g.who.forEach((q) => { if (q.kind === 'bot') q.alive = false; }); });
  check('the round is won on both devices', (await wait(A, () => /You won this round/.test(document.querySelector('[data-bmbanner]')?.textContent ?? ''))) && (await wait(B, (n) => (document.querySelector('[data-bmbanner]')?.textContent ?? '') === `ann${n} won this round`, s)) && (await see(B)).wins === '1000');
  check('and the next one begins on both', (await wait(A, () => window.__bomberMatch.game.round === 2)) && (await wait(B, () => window.__bomberMatch.game.round === 2)));
  await A.waitForTimeout(300); const a2 = await see(A), b2 = await see(B); check('with another field, the same on both, and everybody back', a2.cells === b2.cells && a2.seed === b2.seed && a2.seed !== a0.seed && [...a2.who, ...b2.who].every((q) => q.alive) && b2.wins === '1000');
  await calm(A); await calm(B);

  // The chat of the game, and somebody who comes too late.
  await A.click('.bomber button[name=talk-toggle]'); await A.fill('.bomber input[name=talk-text]', 'boom'); await A.press('.bomber input[name=talk-text]', 'Enter');
  check('the game has its chat', await wait(B, () => /boom/.test(document.querySelector('.bomber .gtalk')?.textContent ?? '')));
  await C.click('.card2.race button[name=racejoin]');
  check('who comes after the start is told so', (await net(C, 'late')) && /already started/.test(await C.textContent('.bomber [data-lobby]'))); await C.click('.bomber button[name=bm-leave]');

  // The keeper falls silent, as an app in the background does: the other one goes on; back again it takes the match as it is now.
  await A.evaluate(() => { const S = window.__bomberMatch; S.tick = () => {}; });
  check('when the keeper falls silent the other device keeps the match', await wait(B, () => window.__bomberMatch.game.keeper === true));
  await B.evaluate(() => { window.__bomberMatch.game.t = 40; }); await B.waitForTimeout(500);
  await A.evaluate(() => { delete window.__bomberMatch.tick; });
  check('back again it takes the match as it stands, and keeps it', (await wait(A, () => window.__bomberMatch.game.keeper === true && window.__bomberMatch.game.t > 39)) && (await wait(B, () => window.__bomberMatch.game.keeper === false && window.__bomberMatch.game.who[1].kind === 'me')));
  await A.waitForTimeout(1000); check('with the same field', (await see(A)).cells === (await see(B)).cells);

  // B wins two rounds, and with them the match.
  for (let n = 0; n < 2; n++) {
    if (n) await wait(B, () => window.__bomberMatch.game.round === 3 && window.__bomberMatch.game.t > 0.2, null, 12000);
    await A.evaluate(() => { clearInterval(window.__calm); const g = window.__bomberMatch.game; g.who[0].alive = false; g.who.forEach((q) => { if (q.kind === 'bot') q.alive = false; }); });
    if (!n) await wait(B, () => window.__bomberMatch.game.wins.join('') === '1100');
  }
  check('two rounds end the match on both devices', (await wait(A, () => document.querySelector('.bomber').dataset.bomber === 'over')) && (await wait(B, () => document.querySelector('.bomber').dataset.bomber === 'over')) && /You won the match/.test(await B.textContent('.bomber .gover')) && new RegExp(`bea${s} won the match`).test(await A.textContent('.bomber .gover')));
  await shot(A, 'net-result');
  await C.waitForSelector('.card2.race[data-race=done]', { timeout: 15000 });
  const rows = await C.$$eval('.card2.race .racerows li', (els) => els.map((e) => e.textContent));
  check(`the card in the chat has the result (${rows.join(' | ')})`, rows.length === 4 && rows[0].startsWith(`1. bea${s}`) && rows[1].startsWith(`2. ann${s}`) && /Green \(computer\)/.test(rows.join()) && !(await C.$('.card2.race button[name=racejoin]')));
  for (const p of [A, B]) await p.click('.bomber button[name=bm-leave]');

  // A second match: the keeper leaves, the other goes on with the computer in the empty place.
  await A.evaluate(async (g) => { const e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.title === g); await e.startRace(c.id, 'bomber'); }, GR);
  await open(A, GR).catch(() => {});
  for (const p of [A, B]) await p.waitForSelector('.card2.race[data-race=open] button[name=racejoin]', { timeout: 15000 });
  await A.click('.card2.race[data-race=open] button[name=racejoin]'); await net(A, 'lobby'); await B.click('.card2.race[data-race=open] button[name=racejoin]'); await net(B, 'lobby');
  await wait(A, () => document.querySelectorAll('.bomber [data-lobby] .bgrows li')[1]?.textContent !== 'Computer'); await A.click('.bomber button[name=bm-start]'); await net(B, 'battle'); await wait(B, () => window.__bomberMatch.game.t > -3);
  await A.click('.bomber .ghead button[aria-label="Close"]');
  check('somebody leaves: the computer takes over, and the match goes on', await wait(B, () => { const g = window.__bomberMatch.game; return g.keeper && g.who.filter((q) => q.kind === 'bot').length === 3 && g.phase === 'play'; }));
  await B.click('.bomber .ghead button[aria-label="Close"]');

  // An invitation link for somebody with no account: it leads them into a match with the inviter.
  if (!(await A.$('.apps'))) { await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]')); await A.waitForSelector('.apps'); }
  await A.click('.apps button[name=app-bomber]'); await A.click('.bomber button[name=bm-match]'); await A.click('[data-racestart=bomber] button[name=raceinvite]');
  await A.waitForSelector('[data-gameinvitelink=bomber]'); await A.waitForSelector('.invitelink span');
  const link = await A.textContent('.invitelink span');
  check('the invitation link names the game, the code stands after #', /\?i=[0-9a-f-]{36}&g=bomber#k=[A-Za-z0-9_-]{24}$/.test(link));
  await A.click('.modal:has([data-gameinvitelink]) button[aria-label="Close"]');
  const D = await (await b.newContext({ viewport: { width: 1000, height: 820 } })).newPage(); D.on('pageerror', (e) => errors.push(e.message));
  await D.goto(link.replace(/^https?:\/\/[^/]+/, URL)); await D.waitForSelector('.linvite.game[data-invited=bomber]');
  check('signed out, the home page says there is a game', /Bomber/.test(await D.textContent('.linvite.game')));
  await D.fill('input[type=email]', `dan${s}@x.com`); await D.click('.devlogin button:has-text("Sign in")'); await D.waitForSelector('.welcome'); await D.click('.welcome button:has-text("Continue")');
  await D.waitForSelector('[data-gameinvite=bomber]');
  await D.click('button[name=invite-play]'); check('Play takes the newcomer into the match', (await net(D, 'lobby', 30000)) && !!(await D.waitForSelector('.bomber button[name=bm-start]', { timeout: 10000 }).catch(() => null)));
  const bad = errors.filter((e) => !/gis is not defined/.test(e)); check('no errors on the pages', bad.length === 0); if (bad.length) console.log(bad.slice(0, 5));
} catch (e) { console.log(e); ok = false; }
await b.close();
console.log(ok ? 'bomber-net OK' : 'bomber-net FAILED');
process.exit(ok ? 0 : 1);
