// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A race between people (Buggies): the card in a group, Join, the line-up, the start, cars of other devices that
// move here as they move there, the computer's cars on one device, the end with its result on the card, somebody
// who comes too late, somebody who leaves, and what the line between the devices refuses.
// Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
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
const net = (p, st, timeout = 20000) => p.waitForFunction((x) => document.querySelector('.buggies')?.dataset.net === x, st, { timeout }).then(() => true, () => false);
const cars = (p) => p.evaluate(() => { const g = window.__buggiesRace.game; return g ? g.cars.map((c) => ({ kind: c.kind, prog: c.prog, x: c.x, y: c.y, done: c.done })) : null; });
const pilot = (p, on) => p.evaluate((on) => { window.__buggiesPilot = on; }, on);
const stats = (p) => p.evaluate(() => { const l = window.__buggiesRace.link; return { taken: l.stats.taken, refused: l.stats.refused }; });
// Put this device's car a few points before the end of the race, standing on the middle of the road.
const nearEnd = (p, before) => p.evaluate(async (before) => {
  const m = await import('/src/lib/games/buggies.ts'), g = window.__buggiesRace.game, tr = m.track(g.track), c = g.cars[g.me], u = 3 * tr.n - before, j = ((u % tr.n) + tr.n) % tr.n;
  c.x = tr.x[j]; c.y = tr.y[j]; c.h = Math.atan2(tr.ty[j], tr.tx[j]); c.vx = c.vy = 0; c.idx = j; c.u = u; c.prog = u; c.lat = 0;
}, before);
const GR = 'Race Club';
try {
  var A = await mk('ann'), B = await mk('bea'), C = await mk('cal');
  // What a card, a result and a packet may hold.
  const unit = await A.evaluate(async () => {
    const r = await import('/src/lib/games/race.ts');
    const rows = (l) => l.map(([u, c, t]) => ({ u, c, t }));
    const good = rows([['a', 2, 6100], ['', 0, 6400], ['b', 1, 0], ['', 3, 0]]), mem = ['a', 'b', 'x'];
    const st = [{ i: 1, x: 100, y: 200, h: 1, vx: 10, vy: -20, steer: 0.5, gas: 1, prog: 12.5, done: -1 }, { i: 3, x: 5, y: 6, h: -2, vx: 0, vy: 0, steer: 0, gas: -1, prog: -3, done: 61.25 }];
    const back = r.unpackState(r.packState(st));
    const bad = (ch) => r.unpackState(r.packState([{ ...st[0], ...ch }])) === undefined;
    const start = { k: 'start', slots: ['u1:d1', 'u2:d2', '', ''], grid: [2, 0, 3, 1] };
    const msg = (m) => r.unpackMsg(new TextEncoder().encode(JSON.stringify(m)));
    return {
      id: /^[0-9a-f]{16}$/.test(r.newRaceId()) && r.newRaceId() !== r.newRaceId(),
      card: !!r.raceFrom({ id: 'ab'.repeat(8), track: 'pond' }) && [{ id: 'ab'.repeat(8), track: 'moon' }, { id: 'AB'.repeat(8), track: 'pond' }, { id: 'ab', track: 'pond' }, null, 'x', { track: 'pond' }].every((x) => r.raceFrom(x) === undefined),
      rows: !!r.rowsFrom(good, mem, 'a') && !!r.rowsFrom(good, mem, 'b'),
      rowsBad: [
        r.rowsFrom(good, mem, 'x'), r.rowsFrom(good, ['a'], 'a'), r.rowsFrom(good.slice(0, 3), mem, 'a'), r.rowsFrom(rows([['a', 2, 6100], ['', 2, 6400], ['b', 1, 0], ['', 3, 0]]), mem, 'a'),
        r.rowsFrom(rows([['a', 2, 6100], ['a', 0, 6400], ['b', 1, 0], ['', 3, 0]]), mem, 'a'), r.rowsFrom(rows([['a', 2, 6400], ['', 0, 6100], ['b', 1, 0], ['', 3, 0]]), mem, 'a'),
        r.rowsFrom(rows([['a', 2, 0], ['', 0, 6100], ['b', 1, 0], ['', 3, 0]]), mem, 'a'), r.rowsFrom(rows([['a', 2, 6100.5], ['', 0, 6400], ['b', 1, 0], ['', 3, 0]]), mem, 'a'),
        r.rowsFrom(rows([['a', 4, 6100], ['', 0, 6400], ['b', 1, 0], ['', 3, 0]]), mem, 'a'), r.rowsFrom(rows([['a', 2, 1e9], ['', 0, 0], ['b', 1, 0], ['', 3, 0]]), mem, 'a'), r.rowsFrom('x', mem, 'a'), r.rowsFrom(null, mem, 'a'),
      ].every((x) => x === undefined),
      state: back?.length === 2 && back[0].i === 1 && Math.abs(back[0].prog - 12.5) < 1e-6 && back[1].done === 61.25 && back[1].gas === -1,
      stateBad: bad({ x: 1e9 }) && bad({ vx: NaN }) && bad({ steer: 2 }) && bad({ i: 7 }) && bad({ prog: 1e6 }) && bad({ done: 2 }) && bad({ h: 100 }) && r.unpackState(new Uint8Array(5)) === undefined && r.unpackState(r.packState([st[0], st[0]])) === undefined && r.unpackState(new Uint8Array([9, ...new Uint8Array(37 * 9)])) === undefined,
      start: !!msg(start),
      startBad: [{ ...start, k: 'go' }, { ...start, slots: ['a', 'a', '', ''] }, { ...start, slots: ['', '', '', ''] }, { ...start, grid: [0, 0, 1, 2] }, { ...start, grid: [0, 1, 2] }, { ...start, slots: ['a', 'b', 'c'] }, { ...start, grid: [0, 1, 2, 4] }, 'x', null].every((m) => msg(m) === undefined) && r.unpackMsg(new Uint8Array([1, 2, 3])) === undefined,
    };
  });
  check('a race id is 16 random hex digits', unit.id);
  check('a card carries an id and one of the tracks, nothing else is taken', unit.card);
  check('a whole result from one of its drivers is taken', unit.rows);
  check('a result that is not whole, or from somebody who did not drive, is refused', unit.rowsBad);
  check('a car packet comes back as it was written', unit.state);
  check('a car packet with a number out of range is refused', unit.stateBad);
  check('a start names who drives which car; a broken one is refused', unit.start && unit.startBad);

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['bea', 'cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }

  // The pass: data only for a race room, and never a media pass for one.
  const pass = await A.evaluate(async () => {
    const { api } = await import('/src/lib/api.ts'), e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.title === 'Race Club');
    const grant = (t) => JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).video;
    const data = grant((await api('POST', '/calls/token', { conversationId: c.id, callId: 'race-0011223344556677', kind: 'data' })).token);
    const call = grant((await api('POST', '/calls/token', { conversationId: c.id, callId: 'abcdefgh12' })).token);
    const no = async (body) => api('POST', '/calls/token', { conversationId: c.id, ...body }).then(() => false, () => true);
    return { data, call, refusedMedia: await no({ callId: 'race-0011223344556677' }), refusedData: await no({ callId: 'abcdefgh12', kind: 'data' }) };
  });
  check('the pass for a race allows data only: no microphone, no camera', pass.data.canPublish === false && pass.data.canPublishData === true && pass.data.roomJoin === true);
  check('a call keeps its own pass', pass.call.canPublish === true);
  check('a race room gives no media pass, and a call room no race pass', pass.refusedMedia && pass.refusedData);

  // A starts a race from the game.
  await apps(A);
  await A.click('.apps button[name=app-buggies]'); await A.waitForSelector('.buggies canvas');
  await A.click('.buggies button[name=bg-track-orchard]');
  await A.click('.buggies button[name=bg-race]'); await A.waitForSelector('[data-racestart=orchard]');
  await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  check('the starter waits at the line and may start', (await net(A, 'lobby')) && !!(await A.waitForSelector('.buggies button[name=bg-start]', { timeout: 10000 }).catch(() => null)));
  check('alone, the three other places are the computer\'s', (await A.$$eval('.buggies .bglobby .bgrows li', (els) => els.map((e) => e.textContent).join())) === 'You,Computer,Computer,Computer');
  // B sees the card and joins.
  await B.waitForSelector('.card2.race[data-race=open] button[name=racejoin]', { timeout: 15000 });
  check('the card names the game and the track', /Rally · Orchard/.test(await B.textContent('.card2.race')) && new RegExp(`ann${s}.*invites you`).test(await B.textContent('.card2.race')));
  check('the chat list names the card', /Rally/.test(await C.textContent(`.convlist li:has-text("${GR}")`)));
  await B.click('.card2.race button[name=racejoin]');
  check('the one who joined waits for the starter', (await net(B, 'lobby')) && !(await B.$('.buggies button[name=bg-start]')));
  await A.waitForFunction(() => document.querySelectorAll('.buggies .bglobby .bgrows li')[1]?.textContent !== 'Computer', null, { timeout: 15000 }).catch(() => {});
  // The name of somebody with a private profile arrives a moment after they step to the line.
  await A.waitForFunction((n) => document.querySelectorAll('.buggies .bglobby .bgrows li')[1]?.textContent === n, `bea${s}`, { timeout: 5000 }).catch(() => {});
  check('both see the two of them at the line', (await A.$$eval('.buggies .bglobby .bgrows li', (els) => els.map((e) => e.textContent).join())) === `You,bea${s},Computer,Computer` && (await B.$$eval('.buggies .bglobby .bgrows li', (els) => els.map((e) => e.textContent).join())) === `ann${s},You,Computer,Computer`);
  await shot(A, 'race-lobby');
  await A.click('.buggies button[name=bg-start]');
  check('the race starts on both devices', (await net(A, 'race')) && (await net(B, 'race')));
  const kA = (await cars(A)).map((c) => c.kind).join(), kB = (await cars(B)).map((c) => c.kind).join();
  check('each device drives its own car; the computer\'s two are on the starter\'s device', kA === 'me,net,bot,bot' && kB === 'net,me,net,net');
  check('the track is the card\'s, and the race has no best time or track switch', (await B.textContent('.buggies [data-trackname]')) === 'Orchard' && !(await B.$('.buggies .bgtracks')) && !(await B.$('.buggies [data-best]')) && !(await B.$('.buggies button[name=bg-new]')));
  await pilot(A, true); await pilot(B, true);
  await A.waitForFunction(() => window.__buggiesRace.game.phase === 'race' && window.__buggiesRace.game.t > 4, null, { timeout: 20000 });
  // Every car is seen on the other device where it is on its own (within what a car drives in a moment).
  const a1 = await cars(A), b1 = await cars(B);
  const close = (x, y) => Math.abs(x.prog - y.prog) < 9;
  check('all four cars drive', a1.every((c) => c.prog > 5) && b1.every((c) => c.prog > 5));
  check('the cars are in the same places on both devices', a1.every((c, i) => close(c, b1[i])));
  await shot(B, 'race-running');
  const na = await A.evaluate(() => window.__buggiesRace.names()), nb = await B.evaluate(() => window.__buggiesRace.names());
  check('every car carries its driver\'s name, the same on both devices, my own too, and the computer\'s cars theirs', na.length === 4 && na.every(Boolean) && na.join() === nb.join() && na[0] !== na[1] && !na.includes('You') && na[2] === 'Banana' && na[3] === 'Kiwi');

  // What the line refuses: a packet sent twice, a packet with a changed bit, and noise.
  const before = await stats(A);
  await B.evaluate(async () => { const l = window.__buggiesRace.link, p = l.stats.last.slice(); await l.raw(p); const q = p.slice(); q[q.length - 1] ^= 1; await l.raw(q); await l.raw(new Uint8Array(80).fill(7)); await l.raw(new Uint8Array(4000)); });
  await A.waitForTimeout(800);
  const after = await stats(A);
  check('packets arrive and open', after.taken > before.taken + 5);
  check('a packet sent twice, a changed one and noise are refused', after.refused >= before.refused + 4);
  check('and the race goes on', (await net(A, 'race')) && (await cars(A))[1].prog > a1[1].prog);

  // C comes when the race is running.
  await C.click('.card2.race button[name=racejoin]');
  check('who comes after the start is told so', (await net(C, 'late')) && /already started/.test(await C.textContent('.buggies .bglobby')));
  await C.click('.buggies button[name=bg-leave]');

  // The end: B crosses the line first, then A; the computer's cars get a few seconds.
  await nearEnd(B, 14);
  await B.waitForSelector('.buggies .gover:not(.bglobby)', { timeout: 20000 });
  check('the first over the line sees the win and waits for the others', (await B.textContent('.buggies .gover > b')) === 'You win!' && /still driving/.test(await B.textContent('.buggies .gover > span')));
  await nearEnd(A, 14);
  await A.waitForSelector('.buggies .gover:not(.bglobby)', { timeout: 20000 });
  check('the second sees second place', (await A.textContent('.buggies .gover > b')) === '2nd place');
  await A.waitForFunction(() => document.querySelector('.buggies').dataset.final === 'true', null, { timeout: 30000 }).catch(() => {});
  await B.waitForFunction(() => document.querySelector('.buggies').dataset.final === 'true', null, { timeout: 30000 }).catch(() => {});
  const rowsA = await A.$$eval('.buggies .gover .bgrows li', (els) => els.map((e) => e.textContent)), rowsB = await B.$$eval('.buggies .gover .bgrows li', (els) => els.map((e) => e.textContent));
  check('the final order: the two people with their times, then the computer\'s cars', rowsA.length === 4 && new RegExp(`^1\\. bea${s}\\d:\\d\\d\\.\\d\\d$`).test(rowsA[0]) && /^2\. You\d:\d\d\.\d\d$/.test(rowsA[1]) && /\(computer\)/.test(rowsA[2]) && /\(computer\)/.test(rowsA[3]));
  check('the same order on the other device', rowsB.length === 4 && /^1\. You/.test(rowsB[0]) && new RegExp(`^2\\. ann${s}`).test(rowsB[1]));
  await shot(A, 'race-result');
  // The card shows the result to everybody in the chat, also to who did not race.
  for (const p of [A, B]) { await p.click('.buggies button[name=bg-leave]'); await p.waitForSelector('.buggies', { state: 'detached' }); }
  await C.waitForSelector('.card2.race[data-race=done]', { timeout: 20000 }).catch(() => {});
  const cardC = await C.$$eval('.card2.race .racerows li', (els) => els.map((e) => e.textContent)).catch(() => []);
  check('the card shows the result in the chat', cardC.length === 4 && new RegExp(`^1\\. bea${s}\\d:\\d\\d\\.\\d\\d$`).test(cardC[0]) && new RegExp(`^2\\. ann${s}\\d:\\d\\d\\.\\d\\d$`).test(cardC[1]) && !(await C.$('.card2.race button[name=racejoin]')));
  await open(A, GR).catch(() => {});
  check('a second result for the same card is not taken', await B.evaluate(async () => {
    const e = globalThis.capetown, st = await import('/src/lib/storage.ts'), c = [...e.conversations.values()].find((x) => x.title === 'Race Club');
    const id = document.querySelector('.card2.race[data-race=done]')?.closest('[data-mid]')?.dataset.mid;
    if (!id) return 'no id';
    const was = JSON.stringify((await st.getMessage(id)).race.res);
    await e.sendWire(c.id, { t: 'raceres', target: id, rows: [{ u: e.me.id, c: 1, t: 100 }, { u: '', c: 0, t: 0 }, { u: '', c: 2, t: 0 }, { u: '', c: 3, t: 0 }] });
    await new Promise((r) => setTimeout(r, 1500));
    return JSON.stringify((await st.getMessage(id)).race.res) === was;
  }) === true);
  await C.waitForTimeout(500);
  check('and the card of the others stays as it was', (await C.$$eval('.card2.race .racerows li', (els) => els.map((e) => e.textContent).join('|'))) === cardC.join('|'));

  // Somebody leaves in the middle: the computer takes the car over on the device that is left.
  await apps(A); await A.click('.apps button[name=app-buggies]'); await A.waitForSelector('.buggies canvas');
  await A.click('.buggies button[name=bg-race]'); await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  await net(A, 'lobby');
  await B.waitForFunction(() => document.querySelectorAll('.card2.race[data-race=open] button[name=racejoin]').length === 1, null, { timeout: 15000 });
  await B.click('.card2.race[data-race=open] button[name=racejoin]'); await net(B, 'lobby');
  await A.waitForFunction(() => document.querySelectorAll('.buggies .bglobby .bgrows li')[1]?.textContent !== 'Computer', null, { timeout: 15000 });
  await A.click('.buggies button[name=bg-start]');
  await net(A, 'race'); await net(B, 'race');
  await pilot(B, true);
  await A.waitForFunction(() => window.__buggiesRace.game.phase === 'race' && window.__buggiesRace.game.t > 2, null, { timeout: 20000 });
  await B.click('.buggies button[aria-label="Close"]');
  await A.waitForFunction(() => window.__buggiesRace.game.cars[1].kind === 'bot', null, { timeout: 15000 }).catch(() => {});
  const left = (await cars(A))[1];
  await A.waitForTimeout(1500);
  check('the car of somebody who left is driven on by the computer', left.kind === 'bot' && (await cars(A))[1].prog > left.prog + 5);
  await A.click('.buggies button[aria-label="Close"]');
  // An invitation link for somebody with no account: it leads them to the starting line of a race with the inviter.
  await apps(A); await A.click('.apps button[name=app-buggies]'); await A.waitForSelector('.buggies canvas');
  await A.click('.buggies button[name=bg-race]'); await A.click('[data-racestart] button[name=raceinvite]');
  await A.waitForSelector('[data-gameinvitelink=buggies]'); await A.waitForSelector('.invitelink span');
  const link = await A.textContent('.invitelink span');
  check('the race invitation link names the game, the code stands after #', /\?i=[0-9a-f-]{36}&g=buggies#k=[A-Za-z0-9_-]{24}$/.test(link) && /race card appears/.test(await A.textContent('[data-gameinvitelink=buggies]')));
  await A.click('.modal:has([data-gameinvitelink]) button[aria-label="Close"]');
  const D = await (await b.newContext({ viewport: { width: 1000, height: 820 } })).newPage(); D.on('pageerror', (e) => errors.push(e.message));
  await D.goto(link.replace(/^https?:\/\/[^/]+/, URL));
  await D.waitForSelector('.linvite.game[data-invited=buggies]');
  check('signed out, the home page says there is a race', /invited to a toy car race, Rally/.test(await D.textContent('.linvite.game')) && !(await D.textContent('.linvite.game')).includes(`ann${s}`));
  await D.fill('input[type=email]', `dan${s}@x.com`); await D.click('.devlogin button:has-text("Sign in")'); await D.waitForSelector('.welcome'); await D.click('.welcome button:has-text("Continue")');
  await D.waitForSelector('[data-gameinvite=buggies]');
  check('after sign-in the newcomer is asked (a private inviter is not named); nothing has started', /GateCape user invites you/.test(await D.textContent('[data-gameinvite=buggies]')) && /toy car race/.test(await D.textContent('[data-gameinvite=buggies]')) && !(await D.$('.buggies')));
  await D.click('button[name=invite-play]');
  check('Play takes the newcomer to the starting line', (await net(D, 'lobby', 30000)) && !!(await D.waitForSelector('.buggies button[name=bg-start]', { timeout: 10000 }).catch(() => null)));
  while (await A.isVisible('button[name=folderback]')) await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]').catch(() => {});
  await A.waitForSelector(`.convlist li:not(.savedrow):has-text("dan${s}")`, { timeout: 30000 });
  await A.click(`.convlist li:not(.savedrow):has-text("dan${s}")`);
  await A.waitForSelector('.card2.race[data-race=open] button[name=racejoin]', { timeout: 20000 });
  check('the inviter has the race card, with no message request', !(await A.$('.request')) && !!(await A.$('.composer textarea')));
  await A.click('.card2.race[data-race=open] button[name=racejoin]');
  await net(A, 'lobby');
  await D.waitForFunction(() => document.querySelectorAll('.buggies .bglobby .bgrows li')[1]?.textContent !== 'Computer', null, { timeout: 15000 }).catch(() => {});
  await D.click('.buggies button[name=bg-start]');
  check('the newcomer and the inviter race each other', (await net(D, 'race')) && (await net(A, 'race')) && (await cars(A)).map((c) => c.kind).join() === 'net,me,net,net');
  await A.click('.buggies button[aria-label="Close"]'); await D.click('.buggies button[aria-label="Close"]');
} catch (e) { console.log('ERROR', e.message); ok = false; if (process.env.E2E_DEBUG) { await A?.screenshot({ path: '/tmp/shots/err-a.png' }).catch(() => {}); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/shots/err-${i}.png` }).catch(() => {}); } }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'race OK' : 'race FAILED');
process.exit(ok ? 0 : 1);
