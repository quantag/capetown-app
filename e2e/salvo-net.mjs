// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Salvo between two people, each at their own device: the same hill for both, a shot made on one device is
// shown on the other and leaves the same battle there, turns in order, what a device refuses, the end, giving up.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, viewport = { width: 1000, height: 800 }) => { const p = await (await b.newContext({ viewport })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const attr = (p, name) => p.getAttribute('.salvo', `data-${name}`);
const battle = (p) => p.evaluate(() => { const g = window.__salvo.current; return { land: g.land, wind: g.wind, turn: g.turn, team: g.team, who: g.who, phase: g.phase, craters: g.craters.join(), units: g.units.map((u) => `${u.team}:${Math.round(u.x)}:${u.dead ? 0 : u.hp}`).join(' '), hp: g.units.map((u) => (u.dead ? 0 : u.hp)) }; });
// The battle at rest on this device, after `n` moves.
const rest = (p, n) => p.waitForFunction((n) => { const el = document.querySelector('.salvo'), g = window.__salvo?.current; return el && g && Number(el.dataset.moves) === n && (g.phase === 'aim' || g.phase === 'over') && g.turn === n + 1 - (g.phase === 'over' ? 1 : 0) && !g.units.some((u) => !u.dead && u.air); }, n, { timeout: 60000 });
const aimBest = (p) => p.evaluate(async () => { const m = await import('/src/lib/games/salvo.ts'), g = window.__salvo.current; const sh = m.bestShot(g); m.setWeapon(g, sh.w); m.setAim(g, sh.a, sh.p); return sh.score; });
const card = (p) => p.locator('.card2.game[data-game=salvo]').last();
const lastId = (p) => p.evaluate(() => globalThis.capetown.games.find((g) => g.kind === 'salvo').id);
const move = (p, id, text) => p.evaluate(([id, text]) => globalThis.capetown.gameMove(id, text).then(() => 'sent', (e) => `refused: ${e.message}`), [id, text]);
try {
  const A = await mk(`sa${s}@x.com`), B = await mk(`sb${s}@x.com`, { width: 390, height: 800 });
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `sb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `sb${s}`);
  await A.fill('.composer textarea', 'hello there'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await B.fill('.composer textarea', 'hi, a battle?'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await A.waitForSelector('.msg:not(.mine) .bubble');

  // The rules of a move that travels.
  const rules = await A.evaluate(async () => {
    const n = await import('/src/lib/games/salvoNet.ts'), g = await import('/src/lib/games/index.ts');
    const card = { kind: 'salvo', white: 'W', prev: '', t: 12345, moves: [] }, seed = n.netSeed(card), st = n.netStart(seed);
    const me = st.units[st.who], units = st.units.map((u) => [u[1], u[2], u[3]]);
    const text = (over) => n.netText({ a: 1, p: 0.5, w: 0, x: me[1], y: me[2], units, ...over });
    const hurt = units.map((u, i) => (i === 1 ? [u[0], u[1], 60] : u)), healed = hurt.map((u, i) => (i === 1 ? [u[0], u[1], 80] : u));
    const after = { ...card, moves: [text({ units: hurt, crater: [units[1][0], units[1][1] + 10] })] };
    const out = units.map((u, i) => (st.units[i][0] === 1 ? [u[0], u[1], 0] : u));
    // One of the other team is left; a shot next to it puts it out.
    const lone = st.units.findIndex((u) => u[0] === 1), few = { ...st, units: st.units.map((u, i) => (u[0] === 1 && i !== lone ? [u[0], u[1], u[2], 0] : u)) };
    const hit = (i, hp, crater) => n.netApply(st, { a: 1, p: 0.5, w: 0, x: me[1], y: me[2], units: units.map((u, k) => (k === i ? [u[0], u[1], hp] : u)), crater });
    const foe = st.units.findIndex((u, i) => u[0] === 1 && Math.abs(u[1] - me[1]) > 150);
    return {
      same: JSON.stringify(n.netStart(seed)) === JSON.stringify(n.netStart(n.netSeed({ ...card }))), other: n.netStart(n.netSeed({ ...card, t: 12346 })).land !== st.land,
      six: st.units.length === 6 && st.units.filter((u) => u[0] === 0).length === 3 && st.team === 0 && st.units[st.who][0] === 0,
      plain: g.legalNext(card, text({})), first: g.toMove(card, 'B'), second: g.toMove(after, 'B'),
      far: g.legalNext(card, text({ x: me[1] + 130 })), wild: g.legalNext(card, text({ a: 9 })), weak: g.legalNext(card, text({ p: 0.01 })),
      grow: g.legalNext(after, n.netText({ a: 1, p: 0.5, w: 0, x: n.netNow(seed, after.moves).units[n.netNow(seed, after.moves).who][1], y: 100, units: healed })),
      crushers: [0, 1, 2].map((k) => { let s2 = st; for (let i = 0; i < k * 2; i++) s2 = n.netApply(s2, { a: 1, p: 0.5, w: s2.team === 0 ? 2 : 0, x: s2.units[s2.who][1], y: 100, units }); return !!n.netApply(s2, { a: 1, p: 0.5, w: 2, x: s2.units[s2.who][1], y: 100, units }); }).join(),
      junk: [g.legalNext(card, 'e2e4'), g.legalNext(card, text({}) + '|1,2'), g.legalNext(card, text({}).replace(/;[^;|]*\|/, '|')), g.legalNext(card, 'x'.repeat(500))].join(),
      sweep: g.legalNext(card, text({ units: out })) || g.legalNext(card, text({ units: out, crater: [units[lone][0], units[lone][1]] })),
      near: !!hit(foe, 70, [units[foe][0] + 20, units[foe][1]]), farHit: !!hit(foe, 70, [units[foe][0] + 80, units[foe][1]]), noHole: !!hit(foe, 70), tooMuch: !!hit(foe, 40, [units[foe][0], units[foe][1]]), drowned: !!hit(foe, 0, [units[foe][0], units[foe][1]]), walkedOff: !!hit(st.who, 0),
      end: n.netApply(few, { a: 1, p: 0.5, w: 0, x: me[1], y: me[2], units: few.units.map((u, i) => [u[1], u[2], i === lone ? 0 : u[3]]), crater: [units[lone][0], units[lone][1]] })?.winner, notYet: g.endAfter(after, 'B') === undefined,
      wind: [1, 2, 3, 4, 5, 6].map((t) => n.windFor(seed, t)),
    };
  });
  check('one card gives one hill, another card another', rules.same && rules.other && rules.six);
  check('a plain turn is a move, and the two take turns', rules.plain && rules.first === 'W' && rules.second === 'B');
  check('refused: walking further than a turn allows, an aim or power no barrel has', !rules.far && !rules.wild && !rules.weak);
  check('refused: health that grows back', !rules.grow);
  check('a team has two crushers and no third', rules.crushers === 'true,true,false');
  check('refused: anything that is not a turn of this game', rules.junk === 'false,false,false,false');
  check('refused: a whole team put out by one shot from anywhere', !rules.sweep);
  check('health falls only next to the hole, and by no more than the weapon does unless the fighter is out', rules.near && !rules.farHit && !rules.noHole && !rules.tooMuch && rules.drowned);
  check('the fighter whose turn it is may walk off into the water', rules.walkedOff);
  check('a team with nobody left has lost', rules.end === 0 && rules.notYet);
  check('the wind changes from turn to turn', new Set(rules.wind).size > 2 && rules.wind.every((w) => w >= -1 && w <= 1));

  // A starts a battle from the Salvo window and plays blue, which fires first.
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]'));
  await A.click('.apps button[name=app-salvo]'); await A.waitForSelector('.salvo canvas');
  await A.click('.salvo button[name=sv-friend]');
  await A.waitForSelector('[data-gamestart=salvo]');
  check('the window to start asks for the team and the person', /blue/i.test(await A.textContent('[data-gamestart=salvo] button[name=colour-me]')) && !(await A.$('[data-gamestart=salvo] button[name=gameinvite]')));
  await A.click('[data-gamestart=salvo] button[name=colour-me]'); await A.click(`[data-gamestart=salvo] .picklist li:has-text("sb${s}")`);
  await A.waitForSelector('.salvo[data-net="0"] canvas'); await rest(A, 0);
  check('A plays blue and has the first turn, with no computer, no score and no way to start over', (await attr(A, 'mine')) === 'true' && /You/.test(await A.textContent('.salvo .svstats')) && !(await A.$('.salvo [data-score]')) && !(await A.$('.salvo button[name=sv-new]')) && !(await A.$('.salvo button[name^=sv-mode]')) && !!(await A.$('.salvo button[name=sv-resign]')));
  await card(B).waitFor({ timeout: 20000 });
  check('B gets a card in the chat', /Artillery/.test(await card(B).textContent()) && /Waiting for|move/i.test(await card(B).textContent()));
  await card(B).locator('button[name=gameopen]').click();
  await B.waitForSelector('.salvo[data-net="1"] canvas'); await rest(B, 0);
  const a0 = await battle(A), b0 = await battle(B);
  check('both devices have the same hill, the same places and the same wind', a0.land === b0.land && a0.units === b0.units && a0.wind === b0.wind && a0.who === b0.who);
  check('B waits: no turn, nothing to press', (await attr(B, 'mine')) === 'false' && (await B.isDisabled('.salvo button[name=sv-fire]')) && /Waiting for/.test(await B.textContent('.salvo [data-svstatus]')));

  // A walks, aims and fires. B's device shows the shot and ends with the same battle.
  await A.locator('.salvo canvas').focus();
  await A.keyboard.down('ArrowRight'); await A.waitForTimeout(300); await A.keyboard.up('ArrowRight');
  const sc = await aimBest(A);
  await A.click('.salvo button[name=sv-fire]');
  check('Fire sends the shot at once', (await attr(A, 'salvo')) === 'fly' || (await attr(A, 'moves')) === '1');
  await rest(A, 1); await rest(B, 1);
  const a1 = await battle(A), b1 = await battle(B);
  check('after the shot both devices hold the same battle', sc > 0 && a1.units === b1.units && a1.craters === b1.craters && a1.craters !== '' && a1.wind === b1.wind && a1.hp.some((h) => h < 100));
  check('now it is B\'s turn on both', (await attr(B, 'mine')) === 'true' && (await attr(A, 'mine')) === 'false' && a1.team === 1 && b1.team === 1 && a1.who === b1.who);
  await shot(B, 'salvo-net-phone');

  // What a device refuses: a move out of turn, and one that heals.
  const id = await lastId(A);
  const fake = await B.evaluate(async () => { const n = await import('/src/lib/games/salvoNet.ts'), g = window.__salvo.current; return { units: g.units.map((u) => [u.x, u.y, u.dead ? 0 : u.hp]), x: g.units[g.who].x, y: g.units[g.who].y }; });
  const text = (units) => `1.0000 0.5000 0 ${fake.x} ${fake.y}|${units.map((u) => u.join(',')).join(';')}|`;
  check('A cannot move when it is B\'s turn', /^refused/.test(await move(A, id, text(fake.units))));
  check('B cannot send a turn in which health grows back', /^refused/.test(await move(B, id, text(fake.units.map((u) => [u[0], u[1], 100])))) && (await attr(B, 'moves')) === '1');

  // B closes the window; the battle waits in the chat. B fires, A is away and sees the shot on coming back.
  await B.click('.salvo button[aria-label="Close"]'); await B.waitForSelector('.salvo', { state: 'detached' });
  check('B\'s card says it is B\'s move', /Your move/.test(await card(B).textContent()));
  await A.click('.salvo button[aria-label="Close"]'); await A.waitForSelector('.salvo', { state: 'detached' });
  await card(B).locator('button[name=gameopen]').click(); await B.waitForSelector('.salvo[data-net="1"] canvas'); await rest(B, 1);
  check('B comes back to the same battle', (await battle(B)).units === b1.units && (await attr(B, 'mine')) === 'true');
  await aimBest(B);
  await B.locator('.salvo canvas').focus(); await B.keyboard.down(' '); await B.waitForTimeout(60); await B.keyboard.up(' ');
  await rest(B, 2).catch(async (e) => { console.log('B stuck:', await B.textContent('.salvo [data-svstatus]'), JSON.stringify(await battle(B)), await attr(B, 'moves'), await B.evaluate(() => document.activeElement?.tagName)); throw e; });
  await A.click('.apps [data-gamerow=salvo]');
  await A.waitForSelector('.salvo[data-net="0"] canvas');
  check('A, coming back, is shown B\'s shot first', ['fly', 'settle'].includes((await battle(A)).phase));
  await rest(A, 2);
  const a2 = await battle(A), b2 = await battle(B);
  check('and then holds the same battle as B, with the turn', a2.units === b2.units && a2.craters === b2.craters && (await attr(A, 'mine')) === 'true' && a2.turn === 3);
  await shot(A, 'salvo-net');

  // The end: turn by turn A's shots put B's fighters out, one each, and B's turns change nothing (the test
  // writes these turns; real ones come from the shots).
  // A hole can take the ground from a neighbour, who may still be falling here: rounded like in netText, or a move is refused.
  const turnOf = (p, kill) => p.evaluate((kill) => { const one = (v) => Math.round(v * 10) / 10, g = window.__salvo.current, me = g.units[g.who], foe = kill ? g.units.find((u) => u.team !== me.team && !u.dead) : null; return `1.0000 0.5000 0 ${one(me.x)} ${one(me.y)}|${g.units.map((u) => [one(u.x), one(u.y), u === foe || u.dead ? 0 : u.hp].join(',')).join(';')}|${foe ? `${one(foe.x)},${one(foe.y)}` : ''}`; }, kill);
  let sentAll = true;
  for (let n = 2; n < 7; n++) {
    const p = n % 2 === 0 ? A : B;
    await rest(A, n); await rest(B, n);
    sentAll = sentAll && (await move(p, id, await turnOf(p, p === A))) === 'sent';
  }
  check('the turns go out, the last one too', sentAll);
  await A.waitForSelector('.salvo .gover'); await B.waitForSelector('.salvo .gover', { timeout: 20000 });
  check('A has won on both devices', /You win/.test(await A.textContent('.salvo .gover')) && new RegExp(`sa${s}.* wins`).test(await B.textContent('.salvo .gover')) && !(await B.$('.salvo button[name=sv-resign]')));
  await B.click('.salvo button[name=duel-close]');
  check('the cards say so', /won by knockout/.test(await card(B).textContent()) && (await card(B).getAttribute('data-over')) === 'out');
  await A.click('.salvo button[name=duel-close]');

  // A second battle, started by B this time; A gives up.
  await B.click('.chathead button[aria-label="Back"]'); await B.click('.tabbar button:has-text("Apps")'); await B.click('button[name=folder-games]').then(() => B.click('button[name=sub-all]'));
  await B.click('.apps button[name=app-salvo]'); await B.waitForSelector('.salvo canvas');
  await B.click('.salvo button[name=sv-friend]'); await B.click('[data-gamestart=salvo] button[name=colour-them]'); await B.click(`[data-gamestart=salvo] .picklist li:has-text("sa${s}")`);
  await B.waitForSelector('.salvo[data-net="1"] canvas'); await rest(B, 0);
  await A.waitForSelector('.apps [data-gamerow=salvo]:has-text("Your move")', { timeout: 20000 });
  await A.click('.apps [data-gamerow=salvo]:has-text("Your move")');
  await A.waitForSelector('.salvo[data-net="0"] canvas'); await rest(A, 0);
  check('a new battle has a new hill', (await battle(A)).land !== a0.land && (await battle(A)).land === (await battle(B)).land && (await attr(A, 'mine')) === 'true');
  // A's fighter walks off the land into the water before it fires: the turn passes, and B is told.
  await A.evaluate(() => { const g = window.__salvo.current, u = g.units[g.who]; u.y = 405; u.air = true; u.vy = 10; for (let y = 380; y < 440; y++) for (let x = Math.floor(u.x) - 12; x < u.x + 12; x++) g.mask[y * 600 + x] = 0; });
  await rest(A, 1); await rest(B, 1);
  const a3 = await battle(A), b3 = await battle(B);
  check('a fighter that walks into the water is out on both devices, and the turn passes', a3.units === b3.units && a3.hp.filter((h) => h > 0).length === 5 && (await attr(B, 'mine')) === 'true' && (await attr(A, 'mine')) === 'false');
  await B.evaluate(async () => { const m = await import('/src/lib/games/salvo.ts'), g = window.__salvo.current; m.setAim(g, Math.PI / 2, 1); });
  await B.click('.salvo button[name=sv-fire]');
  await rest(A, 2); await rest(B, 2);
  await A.click('.salvo button[name=sv-resign]');
  check('giving up asks first', !!(await A.$('.salvo button[name=sv-resign-yes]')));
  await A.click('.salvo button[name=sv-resign-yes]');
  await A.waitForSelector('.salvo .gover'); await B.waitForSelector('.salvo .gover', { timeout: 20000 });
  check('A gave up: B wins on both devices', /You gave up/.test(await A.textContent('.salvo .gover')) && /You win/.test(await B.textContent('.salvo .gover')) && /gave up/.test(await B.textContent('.salvo .gover')));

  check('no errors on the pages', errors.length === 0);
  if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED with', e); ok = false; }
await b.close();
console.log(ok ? 'SALVO NET OK' : 'SALVO NET FAILED');
process.exit(ok ? 0 : 1);
