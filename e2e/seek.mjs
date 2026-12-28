// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Finding somebody to play with: one person looks for a player of Chess, another opens the game, sees who waits and
// picks them, and both stand at the board, with no message request and without becoming contacts, on their other
// devices too. Also: what the list tells and does not tell, a person I blocked, two who pick the same one, two who
// pick each other, a search on two devices, Stop, an app that is closed, and a race. The race needs LiveKit.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = '/mnt/project-files/capetown/seek';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const page = async (viewport = { width: 1000, height: 800 }) => { const p = await (await b.newContext({ viewport, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${URL}/app`); return p; };
const user = async (email, viewport) => { const p = await page(viewport); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar, .tabbar'); return p; };
const second = async (first, email) => {
  const p = await page();
  await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.click('text=Link to my other device');
  const code = (await p.textContent('.linkcode', { timeout: 15000 })).trim();
  await first.waitForSelector('.modal.approve', { timeout: 15000 }); await first.fill('.modal.approve input', code); await first.click('.modal.approve button:has-text("Approve")');
  await p.waitForSelector('.sidebar', { timeout: 20000 });
  return p;
};
const sql = (q) => execSync(`sudo -u postgres psql -d capetown -tAc "${q}"`).toString().trim();
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const apps = async (p) => { if (await p.$('.apps')) return; if (await p.isVisible('.chathead .back')) await p.click('.chathead .back'); if (await p.isVisible('.tabbar button:has-text("Apps")').catch(() => false)) { await p.click('.tabbar button:has-text("Apps")'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); } await p.waitForSelector('.apps'); };
const room = async (p, game) => { await apps(p); await p.click(`button[name=app-${game}]`); await p.waitForSelector(`.seek[data-seekgame=${game}]`); };
const phase = (p, v, timeout = 15000) => p.waitForSelector(`.seek[data-seek=${v}]`, { timeout });
const close = (p) => p.click('.gamemodal button[aria-label="Close"]');
const row = (n) => `.seeklist li:has-text("${n}${s}")`;
const api = (p, method, path, body) => p.evaluate(async ([u, m, pa, bo]) => { const r = await fetch(u + pa, { method: m, headers: { authorization: `Bearer ${window.capetown.session.token}`, ...(bo ? { 'content-type': 'application/json' } : {}) }, body: bo ? JSON.stringify(bo) : undefined }); return { status: r.status, body: await r.json().catch(() => null), text: '' }; }, [API, method, path, body]);
// What a device knows of its chat with somebody.
const knows = (p, other) => p.evaluate((o) => { const e = window.capetown, c = [...e.conversations.values()].find((x) => x.kind === 'direct' && !x.saved && !x.hidden && x.userIds.includes(o)); return c ? { request: !!c.request, viaLink: !!c.viaLink, contact: e.isContact(o), saved: !!e.contacts.get(o)?.saved } : null; }, other);
const id = (p) => p.evaluate(() => window.capetown.me.id);
const until = async (f, ms = 20000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
try {
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const A = await user(`pat${s}@x.com`), B = await user(`quin${s}@x.com`, { width: 390, height: 800 }), C = await user(`ray${s}@x.com`);
  const A2 = await second(A, `pat${s}@x.com`), B2 = await second(B, `quin${s}@x.com`);
  const [a, bb, c] = [await id(A), await id(B), await id(C)];

  // ---- A looks, B sees it ----
  await room(A, 'chess');
  check('an empty room says so', /Nobody is waiting/.test(await A.textContent('.seek')));
  check('the window says who will see my name', /everyone on GateCape who opens this game sees your name/.test(await A.textContent('[data-seekprivacy]')));
  await A.click('button[name=seek-start]'); await phase(A, 'looking');
  await A.waitForTimeout(1200); await shot(A, 'looking');
  await close(A);
  check('the search goes on over the app, with a sign', /Looking for a player: Chess/.test(await A.textContent('[data-seeksign=looking]')));
  await shot(A, 'sign');
  await apps(B);
  check('the list of games says that somebody waits', !!(await B.waitForSelector('button[name=app-chess] [data-waiting="1"]', { timeout: 20000 }).catch(() => null)));
  await B.$eval('button[name=app-chess]', (e) => e.scrollIntoView({ block: 'center' })); await shot(B, 'games-phone');
  await room(B, 'chess'); await B.waitForSelector(row('pat'));
  await shot(B, 'waiting-phone');
  const told = await api(B, 'GET', '/seek?game=chess');
  check('the list holds the name and no account or device id', told.body.seats.length === 1 && Object.keys(told.body.seats[0]).sort().join() === 'id,name,opt,picture,tag,waited' && !JSON.stringify(told.body).includes(a));
  await room(C, 'checkers');
  check('another game\'s room is empty', (await api(C, 'GET', '/seek?game=checkers')).body.seats.length === 0);
  check('my own seat is not on my list', (await api(A, 'GET', '/seek?game=chess')).body.seats.length === 0);

  // ---- B picks A: a board on both, on open chats ----
  await B.click(`${row('pat')} button[name=seek-pick]`);
  const at = Date.now();
  await Promise.all([A, B].map((p) => p.waitForSelector('.gamemodal[data-gameboard=chess]', { timeout: 30000 })));
  console.log(`(the board stood on both after ${Date.now() - at} ms)`);
  await A.waitForTimeout(700); await shot(A, 'board'); await shot(B, 'board-phone');
  check('one side is to move, the other waits', (await A.getAttribute('.gamemodal[data-gameboard]', 'data-turn')) !== (await B.getAttribute('.gamemodal[data-gameboard]', 'data-turn')));
  check('the room is empty again, the sign is gone', (await api(C, 'GET', '/seek')).body.counts.chess === undefined && !(await A.$('.seeksign')) && !(await B.$('.seeksign')));
  const fine = (k) => !!k && !k.request && k.viaLink && !k.contact && !k.saved;
  check('no message request and no contact, on both', fine(await knows(A, bb)) && fine(await knows(B, a)));
  const other = [await until(async () => fine(await knows(A2, bb))), await until(async () => fine(await knows(B2, a)))];
  check('the same on their other devices', other[0] && other[1]);
  if (!other[0] || !other[1]) console.log(await knows(A2, bb), await knows(B2, a));
  const mover = (await A.$('.gamemodal[data-turn=mine]')) ? A : B, waits = mover === A ? B : A;
  await mover.click('.gamemodal .sq[data-sq="52"]'); await mover.click('.gamemodal .sq[data-sq="36"]');
  check('a move goes across', !!(await waits.waitForSelector('.gamemodal[data-turn=mine]', { timeout: 20000 }).catch(() => null)));

  // ---- the same two again: their unfinished game opens ----
  await close(A); await close(B);
  await room(B, 'chess'); await B.click('button[name=seek-start]'); await phase(B, 'looking');
  await room(A, 'chess'); await A.waitForSelector(row('quin')); await A.click(`${row('quin')} button[name=seek-pick]`);
  await Promise.all([A, B].map((p) => p.waitForSelector('.gamemodal[data-gameboard=chess]', { timeout: 30000 })));
  await A.waitForTimeout(1500);
  check('one game at a time: the unfinished one opened', (await A.evaluate(() => window.capetown.games.length)) === 1 && (await B.evaluate(() => window.capetown.games.length)) === 1);
  await close(A); await close(B);

  // ---- somebody I blocked ----
  await C.evaluate((u) => window.capetown.block(u), a);
  await room(A, 'checkers'); await A.click('button[name=seek-start]'); await phase(A, 'looking');
  await C.waitForTimeout(5000);
  check('I do not see a person I blocked', !(await C.$(row('pat'))) && (await api(C, 'GET', '/seek?game=checkers')).body.seats.length === 1);
  await A.click('button[name=seek-stop]'); await phase(A, 'idle');
  await C.click('button[name=seek-start]'); await phase(C, 'looking');
  await A.waitForSelector(row('ray')); await A.click(`${row('ray')} button[name=seek-pick]`);
  check('somebody I blocked cannot play with me: they are told it did not work', !!(await A.waitForSelector('[data-seeknote]:has-text("did not work out")', { timeout: 15000 }).catch(() => null)));
  await A.waitForTimeout(4500);
  check('the door is closed again after a refusal', (await A.evaluate(() => window.capetown.partners.size)) === 0);
  check('no chat came of it, they do not see me any more, and I still look', !(await knows(A, c)) && !(await knows(C, a)) && !(await A.$(row('ray'))) && !!(await C.$('.seek[data-seek=looking]')));

  // ---- two pick the same one: one gets the game ----
  const seat = (await api(B, 'GET', '/seek?game=checkers')).body.seats[0];
  await C.evaluate(() => { window.capetown.onSeek = () => {}; }); // C's app does not answer
  const D = await user(`sky${s}@x.com`);
  const [r1, r2] = await Promise.all([api(B, 'POST', `/seek/${seat.id}/take`), api(D, 'POST', `/seek/${seat.id}/take`)]);
  check('two pick the same person: one of them gets the seat', [r1.status, r2.status].sort().join() === '200,409');
  const loser = r1.status === 409 ? B : D, winner = r1.status === 409 ? D : B;
  check('a taken seat is off the list', (await api(loser, 'GET', '/seek?game=checkers')).body.seats.length === 0);
  await loser.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((u) => u.includes('/src/lib/seek.ts'))); await m.look('checkers'); });
  const free = await until(async () => (await api(winner, 'GET', '/seek?game=checkers')).body.seats[0], 5000);
  check('whoever has picked somebody cannot pick a second one meanwhile', !!free && (await api(winner, 'POST', `/seek/${free.id}/take`)).status === 409);
  check('nobody can pick themselves, or a seat that is not there', (await api(loser, 'POST', `/seek/${free.id}/take`)).status === 409 && (await api(loser, 'POST', '/seek/3f2b8c1e-6a4d-4e0b-9c57-1d2e3f4a5b6c/take')).status === 409);
  check('unknown games and levels are refused', (await api(A, 'POST', '/seek', { game: 'poker' })).status === 400 && (await api(A, 'POST', '/seek', { game: 'constructor' })).status === 400 && (await api(A, 'POST', '/seek', { game: 'chess', opt: 'x' })).status === 400);
  check('without signing in there is no list', (await fetch(`${API}/seek?game=chess`)).status === 401);
  await C.context().close(); await D.context().close();
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  await B.reload(); await B.waitForSelector('.sidebar, .tabbar');

  // ---- two who pick each other at the same moment, new to each other ----
  const E = await user(`tam${s}@x.com`), F = await user(`uma${s}@x.com`);
  for (const p of [E, F]) { await room(p, 'reversi'); await p.click('button[name=seek-start]'); await phase(p, 'looking'); }
  await E.waitForSelector(row('uma')); await F.waitForSelector(row('tam')); await shot(E, 'both-look');
  await Promise.all([E.click(`${row('uma')} button[name=seek-pick]`), F.click(`${row('tam')} button[name=seek-pick]`)]);
  const both = await Promise.all([E, F].map((p) => p.waitForSelector('.gamemodal[data-gameboard=reversi]', { timeout: 30000 }).then(() => true, () => false)));
  await E.waitForTimeout(1500);
  check('two who pick each other get one game', both[0] && both[1] && (await E.evaluate(() => window.capetown.games.length)) === 1 && (await F.evaluate(() => window.capetown.games.length)) === 1);
  await close(E); await close(F);

  // ---- one of the two deletes the chat, and they find each other again: a new chat, whoever waited ----
  const [ee, ff] = [await id(E), await id(F)];
  const direct = (p, o) => p.evaluate((o) => { const c = [...window.capetown.conversations.values()].find((x) => x.kind === 'direct' && !x.left && !x.saved && !x.hidden && x.userIds.includes(o)); return c?.id ?? null; }, o);
  for (const [gone, stays, g, s1] of [[F, E, ff, ee], [E, F, ee, ff]]) {
    const old = await direct(gone, s1);
    await gone.evaluate((c) => window.capetown.leave(c), old);
    const out = await until(async () => (await direct(stays, g)) === null);
    sql(`UPDATE conversations SET created_at = now() - interval '5 minutes' WHERE id='${old}'`); // a chat this young is still being set up
    await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
    // The one who still has the old chat waits, the one who deleted it picks; the second time round the same.
    await room(stays, 'reversi'); await stays.click('button[name=seek-start]'); await phase(stays, 'looking');
    const n = stays === E ? 'tam' : 'uma';
    await room(gone, 'reversi'); await gone.waitForSelector(row(n)); await gone.click(`${row(n)} button[name=seek-pick]`);
    const up = await Promise.all([stays, gone].map((p) => p.waitForSelector('.gamemodal[data-gameboard=reversi]', { timeout: 30000 }).then(() => true, () => false)));
    const now = await direct(gone, s1);
    check('after one deleted the chat they find each other again, in a new chat', out && up[0] && up[1] && !!now && now !== old && now === (await direct(stays, g)) && fine(await knows(gone, s1)));
    await close(stays); await close(gone);
  }

  // ---- the open door is for the chat of the two only ----
  const door = await E.evaluate(async ([me, ann]) => {
    const e = window.capetown, real = e.mls, run = (people, by, blocked) => {
      const c = { id: 'x', kind: 'direct', userIds: [] }; let left = false;
      const leave = e.leave; e.leave = async () => { left = true; };
      e.partners.set(ann, Date.now() + 60000); if (blocked) e.blocked.add(blocked);
      e.mls = { members: () => people.map((u) => ({ identity: `${u}:dev-${u}` })) };
      try { e.screenNewConversation(c, `dev-${by}`); } finally { e.mls = real; if (blocked) e.blocked.delete(blocked); }
      const open = !c.request && !!c.viaLink, kept = e.partners.has(ann);
      e.partners.delete(ann);
      return new Promise((r) => setTimeout(() => { e.leave = leave; r({ open, kept, left, request: !!c.request }); }, 20));
    };
    return { two: await run([me, ann], ann), third: await run([me, ann, 'eve'], 'eve'), thirdByAnn: await run([me, ann, 'eve'], ann), other: await run([me, 'eve'], 'eve'), blockedThird: await run([me, ann, 'eve'], 'eve', 'eve') };
  }, [ee, 'ann']);
  check('the person I found gets in', door.two.open && !door.two.kept);
  check('a third person cannot get in on their name', !door.third.open && door.third.request && !door.thirdByAnn.open && !door.other.open && door.other.request);
  check('somebody I blocked is thrown out as ever', !door.blockedThird.open && door.blockedThird.left);

  // ---- two devices of one person, Stop, a closed app ----
  await close(A); await A.click('button[name=app-salvo]'); await A.click('.salvo button[name=sv-friend]');
  await A.waitForSelector('.seek[data-seekgame=salvo]'); await A.click('button[name=seek-start]'); await phase(A, 'looking');
  await room(A2, 'reversi'); await A2.click('button[name=seek-start]'); await phase(A2, 'looking');
  check('one seat for one person: the newest search stands', JSON.stringify((await api(E, 'GET', '/seek')).body.counts) === '{"reversi":1}');
  check('the older device stops by itself', !!(await A.waitForSelector('[data-seeknote]:has-text("another device")', { timeout: 30000 }).catch(() => null)));
  await close(A2); await A2.click('button[name=seek-sign-stop]');
  check('Stop takes me off the list', !!(await until(async () => Object.keys((await api(E, 'GET', '/seek')).body.counts).length === 0, 5000)) && !(await A2.$('.seeksign')));
  await room(A2, 'reversi'); await A2.click('button[name=seek-start]'); await phase(A2, 'looking');
  await until(async () => (await api(E, 'GET', '/seek')).body.counts.reversi === 1, 5000);
  await A2.context().close();
  check('an app that is closed is not on the list', !!(await until(async () => Object.keys((await api(E, 'GET', '/seek')).body.counts).length === 0, 5000)));

  // ---- a race ----
  await apps(E); await E.click('button[name=app-buggies]'); await E.waitForSelector('.buggies button[name=bg-seek]'); await E.click('.buggies button[name=bg-seek]');
  await E.click('[data-seekwindow=buggies] button[name=seek-start]'); await phase(E, 'looking');
  await apps(B); await B.click('button[name=app-buggies]'); await B.click('.buggies button[name=bg-seek]');
  await B.waitForSelector(row('tam')); await B.waitForTimeout(400); await shot(B, 'race-phone');
  await B.click(`${row('tam')} button[name=seek-pick]`);
  const line = await Promise.all([E, B].map((p) => p.waitForFunction(() => document.querySelector('.buggies')?.dataset.net === 'lobby', null, { timeout: 40000 }).then(() => true, () => false)));
  check('a race: both stand at the line', line[0] && line[1]);
  await until(async () => (await E.textContent('.buggies')).includes(`quin${s}`), 15000);
  check('they see each other there', (await E.textContent('.buggies')).includes(`quin${s}`) && (await B.textContent('.buggies')).includes(`tam${s}`));
  await shot(E, 'race-line');
  check('the game chat of the race still opened no contact', fine(await knows(E, bb)));
} catch (e) { console.log('FAIL', e); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'ALL OK' : 'FAIL');
await b.close();
process.exit(ok ? 0 : 1);
