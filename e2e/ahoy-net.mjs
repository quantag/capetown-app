// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A battle of Ahoy between people: what a card and the packets may hold, the card in a group, Join, the start, the
// ships of other devices that sail here as they sail there, a shot and a hit across the devices, a harbour taken,
// the chat of the game, somebody who comes too late, a device that falls silent and comes back, somebody who leaves,
// and the end with its result on the card.
// Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/ahoy';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now(), GR = 'Pirate Club';
const mk = async (name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 820 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const net = (p, st, timeout = 20000) => p.waitForFunction((x) => document.querySelector('.ahoy')?.dataset.net === x, st, { timeout }).then(() => true, () => false);
const wait = (p, f, arg, timeout = 15000) => p.waitForFunction(f, arg, { timeout }).then(() => true, () => false);
const see = (p) => p.evaluate(() => { const S = window.__ahoyBattle, g = S.game; return { me: g.me, keeper: !!g.keeper, t: g.t, phase: g.phase, winner: g.winner, slots: S.slots.map((x) => (x ? x.split(':')[0] : '')), ships: g.ships.map((q) => ({ kind: q.kind, x: q.x, y: q.y, hp: q.hp, alive: q.alive, sunk: q.sunk })), owners: g.ports.map((q) => q.owner).join(''), balls: g.balls.length }; });
/** This device's computer ships and its own stay where they are and do nothing. */
const still = (p) => p.evaluate(() => { const g = window.__ahoyBattle.game; g.ships.forEach((q) => { q.skill = 0; q.v = 0; }); window.__hold = setInterval(() => g.ships.forEach((q, i) => { if (q.kind === 'bot') { q.x = q.px ??= q.x; q.y = q.py ??= q.y; q.v = 0; q.reload = 9; q.holding = false; } }), 5); });

try {
  const [A, B, C] = await Promise.all([mk('ann'), mk('bea'), mk('cal')]);
  const u = await A.evaluate(async () => {
    const n = await import('/src/lib/games/ahoyNet.ts'), r = await import('/src/lib/games/race.ts'), m = await import('/src/lib/games/ahoy.ts');
    const g = m.newGame(), st = [n.shipState(g.ships[0], 0), n.shipState(g.ships[2], 2)], back = n.unpackBattle(n.packBattle(st, { t: 12.5, ports: g.ports }));
    const bad = (ch) => n.unpackBattle(n.packBattle([{ ...st[0], ...ch }])) === undefined;
    const world = (t, ch) => n.unpackBattle(n.packBattle([st[0]], { t, ports: g.ports.map((p, i) => (i ? p : { ...p, ...ch })) })) === undefined;
    const word = (x) => n.unpackWord(new TextEncoder().encode(JSON.stringify(x)));
    return {
      card: r.raceFrom({ id: 'ab'.repeat(8), track: 'ahoy' })?.track === 'ahoy' && r.raceFrom({ id: 'ab'.repeat(8), track: 'sea' }) === undefined,
      state: back?.ships.length === 2 && back.ships[1].i === 2 && Math.abs(back.ships[0].x - g.ships[0].x) < 1e-3 && back.ships[0].alive && back.ships[0].spare && back.ships[0].hp === 3 && back.world.t === 12.5 && back.world.ports.map((p) => p.owner).join('') === '0123',
      size: n.packBattle(g.ships.map(n.shipState), g).length <= r.MAX_PACKET,
      bad: bad({ x: 1e9 }) && bad({ v: NaN }) && bad({ charge: 3 }) && bad({ i: 6 }) && bad({ h: 99 }) && bad({ hp: 0 }) && bad({ alive: false }) && bad({ back: 400 }) && world(1e6, {}) && world(5, { owner: 9 }) && world(5, { prog: 2 }) && n.unpackBattle(new Uint8Array(7)) === undefined && n.unpackBattle(n.packBattle([st[0], st[0]])) === undefined,
      word: !!word({ k: 'gun', n: 1, x: -240, y: 240 }) && !!word({ k: 'shot', by: 1, x: 5, y: 5, h: 1, c: 0.5 }) && !!word({ k: 'sunk', i: 1, by: -1 }) && !!word({ k: 'end', winner: 3, t: 100 }) && [{ k: 'gun', n: 1, x: 0, y: 0 }, { k: 'gun', n: 4, x: -240, y: 240 }, { k: 'shot', by: 4, x: 5, y: 5, h: 1, c: 0.5 }, { k: 'shot', by: 1, x: 5, y: 5, h: 1, c: 2 }, { k: 'sunk', i: 1, by: 1 }, { k: 'sunk', i: '1', by: 0 }, { k: 'end', winner: -1, t: 1 }, { k: 'end', winner: 0, t: 1e9 }, { k: 'x' }, null, 'x'].every((x) => word(x) === undefined),
    };
  });
  check('a card may be a battle, and nothing unknown', u.card);
  check('a packet of ships and harbours comes back as it was written, and is small enough', u.state && u.size);
  check('a packet with anything out of range is refused', u.bad);
  check('so is a word', u.word);

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['bea', 'cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }

  // From the game to the chat, and the card.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]')); await A.waitForSelector('.apps');
  await A.click('.apps button[name=app-ahoy]'); await A.waitForSelector('.ahoy canvas[data-sea]'); await A.click('.ahoy button[name=ah-battle]'); await A.waitForSelector('[data-racestart=ahoy]');
  await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  check('the starter waits in the harbour and may start', (await net(A, 'lobby')) && !!(await A.waitForSelector('.ahoy button[name=ah-start]', { timeout: 10000 }).catch(() => null)));
  await B.waitForSelector('.card2.race[data-racegame=ahoy][data-race=open] button[name=racejoin]', { timeout: 15000 });
  check('the card names the game', /Pirates · battle at sea/.test(await B.textContent('.card2.race')) && /invites you to a battle/.test(await B.textContent('.card2.race')) && /Pirate battle/.test(await C.textContent(`.convlist li:has-text("${GR}")`)));
  await B.click('.card2.race button[name=racejoin]');
  const list = (p) => p.$$eval('.ahoy [data-lobby] .bgrows li', (els) => els.map((e) => e.textContent).join());
  check('both see who is here, and only the first one starts', (await net(B, 'lobby')) && (await wait(A, () => document.querySelectorAll('.ahoy [data-lobby] .bgrows li')[1]?.textContent !== 'Computer')) && (await list(A)) === `You,bea${s},Computer,Computer` && (await list(B)) === `ann${s},You,Computer,Computer` && !(await B.$('.ahoy button[name=ah-start]')));
  await shot(A, 'net-lobby'); await A.click('.ahoy button[name=ah-start]');
  check('the battle starts on both devices', (await net(A, 'battle')) && (await net(B, 'battle')));
  await A.waitForTimeout(300); const a0 = await see(A), b0 = await see(B);
  check('one device keeps the battle, and every ship is worked out on one device only', a0.keeper !== b0.keeper && a0.me !== b0.me && a0.slots.join() === b0.slots.join() && a0.ships.every((q, i) => (q.kind === 'net') !== (b0.ships[i].kind === 'net')) && a0.ships[a0.me].kind === 'me' && b0.ships[b0.me].kind === 'me');

  // The same sea on both.
  await A.keyboard.down('KeyW'); await A.keyboard.down('KeyD'); await A.waitForTimeout(1500); await A.keyboard.up('KeyD'); await A.keyboard.up('KeyW');
  const [a1, b1] = await Promise.all([see(A), see(B)]);
  check('the ships are in the same places on both devices', a1.ships.every((q, i) => Math.hypot(q.x - b1.ships[i].x, q.y - b1.ships[i].y) < 22) && Math.hypot(a1.ships[a1.me].x - a0.ships[a1.me].x, a1.ships[a1.me].y - a0.ships[a1.me].y) > 20 && Math.abs(a1.t - b1.t) < 0.8);
  check('the name of the other pirate is over their ship', await B.evaluate(() => window.__ahoyBattle.names().filter(Boolean).length === 1));
  await Promise.all([still(A), still(B)]);

  // A shot from A at B: A sees the ball leave, B is hit and says so.
  const hold = (p, x, y) => p.evaluate(([x, y]) => { clearInterval(window.__stay); if (x === null) return; window.__stay = setInterval(() => { const g = window.__ahoyBattle.game, q = g.ships[g.me]; q.x = x; q.y = y; q.h = Math.PI / 2; q.v = 0; q.safe = 0; }, 5); }, [x, y]);
  await hold(B, 0, 200); await hold(A, 0, 90); await A.waitForTimeout(600);
  const hitOnce = async () => { await A.keyboard.down('Space'); await A.waitForFunction(() => { const g = window.__ahoyBattle.game; return g.ships[g.me].charge > 0.19; }); await A.keyboard.up('Space'); await B.waitForTimeout(1300); return (await see(B)).ships[b0.me].hp; };
  let hp = 3; for (let n = 0; n < 5 && hp === 3; n++) hp = await hitOnce();
  await shot(B, 'net-battle'); await hold(A, null); await hold(B, null);
  check(`a ball fired on one device hits the ship on the other (hull ${hp})`, hp < 3 && (await wait(A, ([i, h]) => window.__ahoyBattle.game.ships[i].hp <= h, [b0.me, hp])));
  // B goes down by A's ball: both count it, and B is back later.
  await B.evaluate((by) => { const g = window.__ahoyBattle.game, q = g.ships[g.me]; q.hp = 1; q.safe = 0; g.balls.push({ by, x: q.x, y: q.y, z: 4, vx: 0, vy: 0, t: 0.1, T: 0.5, top: 0 }); }, a0.me);
  check('a sunk ship is counted for the one who fired, on both devices', (await wait(A, ([i, m]) => { const g = window.__ahoyBattle.game; return !g.ships[i].alive && g.ships[m].sunk === 1; }, [b0.me, a0.me])) && (await see(B)).ships[a0.me].sunk === 1 && /You sank bea/.test(await A.textContent('.ahoy [data-ahnote]').catch(() => '')));
  check('and comes back on both', (await wait(B, (i) => window.__ahoyBattle.game.ships[i].alive, b0.me)) && (await wait(A, (i) => window.__ahoyBattle.game.ships[i].alive, b0.me)));

  // A harbour of the computer, taken by the one who does not keep the battle.
  const K = a0.keeper ? A : B, O = a0.keeper ? B : A, om = a0.keeper ? b0.me : a0.me, bot = a0.slots.indexOf('');
  await K.evaluate((i) => { const g = window.__ahoyBattle.game; g.ships[i].px = 0; g.ships[i].py = -200; }, bot);
  await O.evaluate((i) => { const g = window.__ahoyBattle.game, q = g.ports[i]; window.__stay = setInterval(() => { const m = g.ships[g.me]; m.x = q.hx; m.y = q.hy; m.v = 0; m.safe = 0; }, 5); }, bot);
  check('a harbour is taken on both devices', (await wait(K, ([p, w]) => window.__ahoyBattle.game.ports[p].owner === w, [bot, om])) && (await wait(O, ([p, w]) => window.__ahoyBattle.game.ports[p].owner === w, [bot, om])) && (await wait(O, () => document.querySelector('.ahoy').dataset.ports === '2')));
  check('the cannon of that harbour fired at the stranger, on both devices', (await K.evaluate((i) => window.__ahoyBattle.game.ports[i].fired < 8, bot)) && (await O.evaluate((i) => window.__ahoyBattle.game.ports[i].fired < 8, bot)));
  await O.evaluate(() => clearInterval(window.__stay));

  // The chat of the game, and somebody who comes too late.
  await A.click('.ahoy button[name=talk-toggle]'); await A.fill('.ahoy input[name=talk-text]', 'ahoy there'); await A.press('.ahoy input[name=talk-text]', 'Enter');
  check('the game has its chat', await wait(B, () => /ahoy there/.test(document.querySelector('.ahoy .gtalk')?.textContent ?? '')));
  await C.click('.card2.race button[name=racejoin]');
  check('who comes after the start is told so', (await net(C, 'late')) && /already started/.test(await C.textContent('.ahoy [data-lobby]'))); await C.click('.ahoy button[name=ah-leave]');

  // The keeper falls silent, as an app in the background does: the other one goes on; back again it takes over the sea as it is now.
  await K.evaluate(() => { const S = window.__ahoyBattle; S.tick = () => {}; });
  check('when the keeper falls silent the other device keeps the battle', await wait(O, () => window.__ahoyBattle.game.keeper === true));
  await O.evaluate((i) => { const g = window.__ahoyBattle.game; g.ports[i].owner = g.me; g.t = 100; }, (bot + 1) % 4); await O.waitForTimeout(500);
  await K.evaluate(() => { delete window.__ahoyBattle.tick; });
  check('back again it takes the battle as it stands, and keeps it', (await wait(K, () => window.__ahoyBattle.game.keeper === true && window.__ahoyBattle.game.t > 99)) && (await wait(O, () => window.__ahoyBattle.game.keeper === false && window.__ahoyBattle.game.ships[window.__ahoyBattle.game.me].kind === 'me')) && (await see(K)).owners === (await see(O)).owners);

  // The end: all harbours to B, wherever the battle is kept.
  await K.evaluate((w) => { window.__ahoyBattle.game.ports.forEach((q) => { q.owner = w; }); }, b0.me);
  check('all four harbours end the battle on both devices', (await wait(A, () => document.querySelector('.ahoy').dataset.ahoy === 'over')) && (await wait(B, () => document.querySelector('.ahoy').dataset.ahoy === 'over')) && /sea is yours/.test(await B.textContent('.ahoy .gover')) && new RegExp(`bea${s} rules the sea`).test(await A.textContent('.ahoy .gover')));
  await shot(A, 'net-result');
  await C.waitForSelector('.card2.race[data-race=done]', { timeout: 15000 });
  const rows = await C.$$eval('.card2.race .racerows li', (els) => els.map((e) => e.textContent));
  check(`the card in the chat has the result (${rows.join(' | ')})`, rows.length === 4 && rows[0].startsWith(`1. bea${s}`) && !(await C.$('.card2.race button[name=racejoin]')));
  for (const p of [A, B]) await p.click('.ahoy button[name=ah-leave]');

  // A second battle: the keeper leaves, the other goes on with the computer at the empty helm.
  const id = await A.evaluate(async (g) => { const e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.title === g); return e.startRace(c.id, 'ahoy'); }, GR);
  void id; await open(A, GR).catch(() => {});
  for (const p of [A, B]) { await p.waitForSelector('.card2.race[data-race=open] button[name=racejoin]', { timeout: 15000 }); }
  await A.click('.card2.race[data-race=open] button[name=racejoin]'); await net(A, 'lobby'); await B.click('.card2.race[data-race=open] button[name=racejoin]'); await net(B, 'lobby');
  await wait(A, () => document.querySelectorAll('.ahoy [data-lobby] .bgrows li')[1]?.textContent !== 'Computer'); await A.click('.ahoy button[name=ah-start]'); await net(B, 'battle'); await B.waitForTimeout(500);
  await A.click('.ahoy .ghead button[aria-label="Close"]');
  check('somebody leaves: the computer takes the helm, and the battle goes on', await wait(B, () => { const g = window.__ahoyBattle.game; return g.keeper && g.ships.filter((q) => q.kind === 'bot').length === 3 && g.phase === 'play'; }));
  await B.click('.ahoy .ghead button[aria-label="Close"]');

  // An invitation link for somebody with no account: it leads them into the harbour of a battle with the inviter.
  if (!(await A.$('.apps'))) { await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]')); await A.waitForSelector('.apps'); }
  await A.click('.apps button[name=app-ahoy]'); await A.click('.ahoy button[name=ah-battle]'); await A.click('[data-racestart=ahoy] button[name=raceinvite]');
  await A.waitForSelector('[data-gameinvitelink=ahoy]'); await A.waitForSelector('.invitelink span');
  const link = await A.textContent('.invitelink span');
  check('the invitation link names the game, the code stands after #', /\?i=[0-9a-f-]{36}&g=ahoy#k=[A-Za-z0-9_-]{24}$/.test(link) && /card of the battle/.test(await A.textContent('[data-gameinvitelink=ahoy]')));
  await A.click('.modal:has([data-gameinvitelink]) button[aria-label="Close"]');
  const D = await (await b.newContext({ viewport: { width: 1000, height: 820 } })).newPage(); D.on('pageerror', (e) => errors.push(e.message));
  await D.goto(link.replace(/^https?:\/\/[^/]+/, URL)); await D.waitForSelector('.linvite.game[data-invited=ahoy]');
  check('signed out, the home page says there is a battle', /invited to a battle at sea, Pirates/.test(await D.textContent('.linvite.game')));
  await D.fill('input[type=email]', `dan${s}@x.com`); await D.click('.devlogin button:has-text("Sign in")'); await D.waitForSelector('.welcome'); await D.click('.welcome button:has-text("Continue")');
  await D.waitForSelector('[data-gameinvite=ahoy]'); check('after sign-in the newcomer is asked; nothing has started', /battle at sea/.test(await D.textContent('[data-gameinvite=ahoy]')) && !(await D.$('.ahoy')));
  await D.click('button[name=invite-play]'); check('Play takes the newcomer into the harbour', (await net(D, 'lobby', 30000)) && !!(await D.waitForSelector('.ahoy button[name=ah-start]', { timeout: 10000 }).catch(() => null)));
  const bad = errors.filter((e) => !/gis is not defined/.test(e)); check('no errors on the pages', bad.length === 0); if (bad.length) console.log(bad.slice(0, 5));
} catch (e) { console.log(e); ok = false; }
await b.close();
console.log(ok ? 'ahoy-net OK' : 'ahoy-net FAILED');
process.exit(ok ? 0 : 1);
