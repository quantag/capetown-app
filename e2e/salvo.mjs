// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Salvo, the artillery battle: walking, aiming with the keys and by dragging, the three weapons, a blast that
// bites into the hill and hurts, the water, the computer's turn, winning and losing, two players at one
// device, what is kept on the device, and the field on a phone.
// Runs on the public games pages, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/redesign';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const mk = async (opts) => { const p = await (await b.newContext(opts)).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); return p; };
const open = async (p) => { await p.goto('about:blank'); await p.goto(`${URL}/games/salvo/#play`); await p.waitForSelector('.salvo canvas'); await p.waitForFunction(() => window.__salvo?.current); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const attr = (p, name) => p.getAttribute('.salvo', `data-${name}`);
const num = (p, what) => p.evaluate((w) => Number(document.querySelector(`.salvo [data-${w}]`).textContent), what);
// The running game, as the page holds it (the app offers this only when run for development and tests).
const game = (p) => p.evaluate(() => { const g = window.__salvo.current, t = g.team; return { phase: g.phase, team: t, who: g.who, turn: g.turn, x: g.units[g.who].x, y: g.units[g.who].y, walk: g.walk, angle: g.angle[t], power: g.power[t], weapon: g.weapon[t], ammo: [...g.ammo], craters: g.craters.length / 3, hp: g.units.map((u) => (u.dead ? 0 : u.hp)), wind: g.wind, land: g.land, dealt: g.dealt }; });
const mineTurn = (p, turn) => p.waitForFunction((t) => { const el = document.querySelector('.salvo'); return el?.dataset.mine === 'true' && Number(el.dataset.turn) >= t && !window.__salvo.current.units[window.__salvo.current.who].air; }, turn, { timeout: 45000 });
// Aims the best shot there is from here, with no wind, the way the computer finds it.
const aimBest = (p) => p.evaluate(async () => { const m = await import('/src/lib/games/salvo.ts'), g = window.__salvo.current; g.wind = 0; const s = m.bestShot(g); m.setWeapon(g, s.w); m.setAim(g, s.a, s.p); return s.score; });
const field = (p) => p.evaluate(() => { const r = document.querySelector('.salvo .gfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const sfx = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);

try {
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  await open(p);
  let g = await game(p);
  check('a new game: your turn, three against three, 100 each', (await attr(p, 'salvo')) === 'aim' && (await attr(p, 'mine')) === 'true' && g.team === 0 && g.turn === 1 && g.hp.length === 6 && g.hp.every((h) => h === 100) && (await num(p, 'hp0')) === 300 && (await num(p, 'hp1')) === 300 && (await attr(p, 'mode')) === 'medium');
  check('the page says how to play', /slingshot/.test(await p.textContent('.salvo [data-svstatus]')));
  // The scene is a painted night in both looks: a blue-violet sky, and the hill is not the sky.
  const colours = await p.evaluate(() => { const cv = document.querySelector('.salvo .gfield canvas'), c = cv.getContext('2d'), g = window.__salvo.current, k = cv.width / 600; const px = (x, y) => [...c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3); return { sky: px(8, 40), soil: px(300, g.top[300] + 30) }; });
  const night = ([r, , b]) => b > r + 30 && r < 90;
  check('the sky is a blue-violet night and the hill is not the sky', night(colours.sky) && colours.soil.some((v, i) => Math.abs(v - colours.sky[i]) > 30));
  await shot(p, 'salvo-desktop');

  // Walking with the keys, as far as the turn allows.
  await p.keyboard.down('ArrowRight'); await p.waitForTimeout(500); await p.keyboard.up('ArrowRight');
  let g2 = await game(p);
  check('the right arrow walks to the right and uses the turn\'s steps', g2.x > g.x + 8 && g2.walk < 110 - 8 && Math.cos(g2.angle) > 0);
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(4000); await p.keyboard.up('ArrowLeft');
  g = await game(p);
  check('the left arrow walks back, no further than the turn allows', g.x < g2.x && g2.x - g.x <= g2.walk + 0.01 && g.walk >= 0 && Math.cos(g.angle) < 0);
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(300); await p.keyboard.up('ArrowLeft');
  check('and then not a step more', Math.abs((await game(p)).x - g.x) < 0.01);
  // The barrel with the keys: up raises it towards straight up.
  const a0 = g.angle;
  await p.keyboard.down('ArrowUp'); await p.waitForTimeout(300); await p.keyboard.up('ArrowUp');
  g = await game(p);
  check('the up arrow raises the barrel', Math.abs(g.angle - Math.PI / 2) < Math.abs(a0 - Math.PI / 2) - 0.1);

  // Weapons: the row under the field and the keys 1 2 3.
  await p.click('.salvo button[name=sv-weapon-1]');
  check('the Bomb is chosen', (await game(p)).weapon === 1 && (await p.getAttribute('.salvo button[name=sv-weapon-1]', 'aria-checked')) === 'true');
  await p.locator('.salvo canvas').focus(); await p.keyboard.press('3');
  check('key 3 chooses the Crusher, which the team has twice', (await game(p)).weapon === 2 && /Crusher\s*2/.test(await p.textContent('.salvo button[name=sv-weapon-2]')));
  await p.keyboard.press('1');

  // Dragging back like a slingshot aims the other way; a short pull fires nothing.
  const f = await field(p);
  await p.mouse.move(f.x + f.w * 0.5, f.y + f.h * 0.3); await p.mouse.down(); await p.mouse.move(f.x + f.w * 0.5 - 5, f.y + f.h * 0.3 + 5, { steps: 2 }); await p.mouse.up();
  check('a short pull fires nothing', (await game(p)).phase === 'aim');
  await p.mouse.move(f.x + f.w * 0.5, f.y + f.h * 0.3); await p.mouse.down(); await p.mouse.move(f.x + f.w * 0.5 - 60, f.y + f.h * 0.3 + 60, { steps: 6 });
  g = await game(p);
  check('a pull down and to the left aims up and to the right', Math.abs(g.angle - Math.PI / 4) < 0.05 && g.power > 0.3 && g.power < 1 && g.phase === 'aim');
  await p.mouse.move(f.x + f.w * 0.5 - 150, f.y + f.h * 0.3 + 150, { steps: 6 });
  check('a long pull is full power', (await game(p)).power === 1);
  // Aim the shot that hits, with the weapon that does most, and let go of nothing: fire with the button.
  await p.mouse.move(f.x + f.w * 0.5, f.y + f.h * 0.3, { steps: 3 }); await p.mouse.up();
  check('back at the start and let go: nothing is fired', (await game(p)).phase === 'aim');
  const score = await aimBest(p);
  const before = await game(p);
  await p.click('.salvo button[name=sv-fire]');
  check('Fire sends the shot off', (await attr(p, 'salvo')) === 'fly' && (await attr(p, 'mine')) === 'false' && (await p.isDisabled('.salvo button[name=sv-fire]')));
  await p.waitForFunction(() => Number(document.querySelector('.salvo').dataset.turn) >= 2, null, { timeout: 30000 });
  g = await game(p);
  const hurt = (await num(p, 'hp1')) < 300;
  check('the blast bit into the hill and hurt the other team', score > 0 && g.craters >= 1 && hurt && g.dealt > 0 && (await num(p, 'score')) === g.dealt);
  check('then it is the computer\'s turn', g.team === 1 && g.turn === 2 && /computer/i.test((await p.textContent('.salvo [data-svnote]').catch(() => '')) + (await p.textContent('.salvo [data-svstatus]'))));
  // The computer walks, aims and fires by itself; then it is my turn again, with my next fighter.
  await mineTurn(p, 3);
  g = await game(p);
  check('the computer played its turn and mine came back, with the next of my team', g.team === 0 && g.turn === 3 && g.who !== before.who && g.craters >= 1);
  check('sounds: the shot and the blast', (await sfx(p)).includes('shoot') && (await sfx(p)).includes('boom'));
  await shot(p, 'salvo-play');

  // What is kept: leave and come back to the same battle.
  const kept = await game(p);
  await p.click('.salvo button[aria-label="Close"]'); await p.waitForSelector('.salvo', { state: 'detached' }); await p.waitForTimeout(300);
  await open(p);
  g = await game(p);
  check('the battle is still there after leaving', g.land === kept.land && g.turn === kept.turn && g.craters === kept.craters && g.hp.join() === kept.hp.join() && g.who === kept.who && Math.abs(g.wind - kept.wind) < 0.01);
  // A shot already fired is not taken back by leaving: it is played again.
  await aimBest(p);
  await p.click('.salvo button[name=sv-fire]');
  await p.goto(`${URL}/games/`); await open(p);
  g = await game(p);
  check('leaving after Fire does not take the shot back', g.turn > kept.turn || g.phase !== 'aim');
  await mineTurn(p, kept.turn + 2);

  // The water: who falls in is out.
  const nb = (await game(p)).hp.filter((h) => h > 0).length;
  await p.evaluate(() => { const g = window.__salvo.current, u = g.units.find((x) => x.team === 1 && !x.dead); u.y = 405; u.air = true; u.vy = 10; for (let y = 380; y < 440; y++) for (let x = Math.floor(u.x) - 12; x < u.x + 12; x++) g.mask[y * 600 + x] = 0; });
  await p.waitForFunction((n) => window.__salvo.current.units.filter((u) => !u.dead).length < n, nb);
  check('a fighter that falls into the water is out', (await game(p)).hp.filter((h) => h > 0).length === nb - 1);

  // Winning: one of the others is left, with little health, and the best shot goes at it.
  await p.evaluate(() => { const g = window.__salvo.current; let kept = false; for (const u of g.units) if (u.team === 1 && !u.dead) { if (kept) { u.dead = true; u.hp = 0; } else { kept = true; u.hp = 1; } } });
  let tries = 0;
  while ((await attr(p, 'salvo')) !== 'over' && tries++ < 8) {
    await mineTurn(p, 1);
    await aimBest(p);
    await p.click('.salvo button[name=sv-fire]');
    await p.waitForFunction(() => { const el = document.querySelector('.salvo'); return el.dataset.salvo === 'over' || (el.dataset.mine === 'true' && el.dataset.salvo === 'aim'); }, null, { timeout: 60000 });
  }
  const won = (await attr(p, 'winner')) === '0';
  const sc = await num(p, 'score');
  check('the last of the others is out: you win, with a score for the win', won && /You win/.test(await p.textContent('.salvo .gover')) && sc >= 300 && (await num(p, 'best')) === sc && (await sfx(p)).includes('win'));
  await shot(p, 'salvo-over');
  await p.click('.salvo button[name=sv-again]');
  g = await game(p);
  check('New game: a fresh hill', g.turn === 1 && g.hp.every((h) => h === 100) && g.craters === 0 && (await num(p, 'best')) === sc);

  // Losing: my last fighter fires straight up with next to no power and the rocket comes down on it.
  await p.evaluate(async () => { const m = await import('/src/lib/games/salvo.ts'), g = window.__salvo.current; g.wind = 0; for (let i = 0; i < g.units.length; i++) { const u = g.units[i]; if (u.team === 0) { if (i === g.who) u.hp = 1; else { u.dead = true; u.hp = 0; } } } m.setWeapon(g, 0); m.setAim(g, Math.PI / 2, 0.12); });
  await p.click('.salvo button[name=sv-fire]');
  await p.waitForFunction(() => document.querySelector('.salvo').dataset.salvo === 'over', null, { timeout: 30000 });
  check('your last one out: the computer wins, and the best score stays', (await attr(p, 'winner')) === '1' && /computer wins/i.test(await p.textContent('.salvo .gover')) && (await num(p, 'best')) === sc && (await sfx(p)).includes('over'));

  // Two players at one device: both teams are played by hand, and there is no score.
  await p.click('.salvo button[name=sv-mode-two]');
  g = await game(p);
  check('two players: Blue begins, no score', (await attr(p, 'mode')) === 'two' && g.turn === 1 && /Blue/.test(await p.textContent('.salvo .svstats')) && /Orange/.test(await p.textContent('.salvo .svstats')) && !(await p.$('.salvo [data-score]')) && !(await p.$('.salvo button[name=sv-duel]')));
  await p.evaluate(async () => { const m = await import('/src/lib/games/salvo.ts'), g = window.__salvo.current; m.setAim(g, Math.PI / 2, 1); g.wind = 1; });
  await p.locator('.salvo canvas').focus();
  // Space fires. A tap sends the shot as it is aimed, also right after a click on a button of the game.
  await p.click('.salvo button[name=sv-weapon-0]'); await p.locator('.salvo button[name=sv-weapon-0]').focus();
  await p.keyboard.down(' '); await p.waitForTimeout(60); await p.keyboard.up(' ');
  const tapped = await p.evaluate(() => { const g = window.__salvo.current; return { phase: g.phase, fired: g.fired, kept: g.kept?.fired }; });
  check('a tap on Space fires the shot as it is aimed', (await attr(p, 'salvo')) === 'fly' && (tapped.kept ?? tapped.fired)?.[1] === 1);
  await p.waitForFunction(() => { const el = document.querySelector('.salvo'); return el.dataset.turn === '2' && el.dataset.salvo === 'aim'; }, null, { timeout: 30000 });
  check('then the other player has the turn, by hand', (await attr(p, 'mine')) === 'true' && (await attr(p, 'team')) === '1');
  // Held, Space fills the power from the bottom and fires when let go.
  await p.evaluate(async () => { const m = await import('/src/lib/games/salvo.ts'), g = window.__salvo.current; m.setAim(g, Math.PI / 2, 1); g.wind = 1; });
  await p.keyboard.down(' '); await p.waitForTimeout(750); const charging = await game(p); await p.keyboard.up(' ');
  check('Space, held, fills the power from the bottom; letting go fires', charging.phase === 'aim' && charging.power > 0.2 && charging.power < 0.8 && (await attr(p, 'salvo')) === 'fly');
  await p.waitForFunction(() => { const el = document.querySelector('.salvo'); return el.dataset.turn === '3' && el.dataset.salvo === 'aim'; }, null, { timeout: 30000 });
  // Another strength in the middle of a battle asks first.
  await p.click('.salvo button[name=sv-mode-hard]');
  check('changing the opponent in a running battle asks first', !!(await p.$('.salvo button[name=sv-new-yes]')) && (await attr(p, 'mode')) === 'two');
  await p.click('.salvo button[name=sv-new-no]');
  await p.click('.salvo button[name=sv-mode-hard]'); await p.click('.salvo button[name=sv-new-yes]');
  check('Start over: a battle against the hard computer', (await attr(p, 'mode')) === 'hard' && (await game(p)).turn === 1);
  // The light look repaints the hill.
  await p.evaluate(() => document.documentElement.classList.add('light')); await p.waitForTimeout(300);
  const light = await p.evaluate(() => { const cv = document.querySelector('.salvo .gfield canvas'), c = cv.getContext('2d'); return [...c.getImageData(Math.round(8 * cv.width / 600), Math.round(40 * cv.width / 600), 1, 1).data].slice(0, 3); });
  check('the light look keeps the painted night', night(light));
  // The land comes from its number and its craters alone: painted hole by hole or all at once it is the same, so two people see one hill.
  const same = await p.evaluate(async () => {
    const m = await import('/src/ui/salvoView.ts'), r = await import('/src/lib/games/salvo.ts'), g = r.newGame('two', r.numbers(4242)), holes = [200, 300, 30, 226, 318, 22, 420, 330, 44];
    const make = (steps) => { const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:440px;opacity:0'; document.body.append(cv); const v = m.salvoView(cv); v.fit(); for (const n of steps) { const h = r.cloneGame(g); h.craters = holes.slice(0, n); h.fx = []; h.pops = []; v.draw(h, 0, null); } const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; cv.remove(); return d; };
    const a = make([0, 3, 6, 9]), b = make([9]); let far = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 24) far++; return far / a.length;
  });
  check('a hill painted hole by hole looks the same as one painted at once', same < 0.0005, String(same));
  await shot(p, 'salvo-light');

  // A phone held upright: more sky over the hill, the walk buttons under the field, and a pull does not scroll.
  const ph = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await open(ph);
  const pf = await field(ph);
  check('on a phone the field is taller than the land, the whole width', pf.w > 340 && pf.h > pf.w * 0.95 && pf.y + pf.h < 844);
  const x0 = (await game(ph)).x;
  const rb = await ph.locator('.salvo button[name=sv-right]').boundingBox();
  await ph.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await ph.mouse.down(); await ph.waitForTimeout(500); await ph.mouse.up();
  const x1 = (await game(ph)).x;
  await ph.waitForTimeout(200);
  check('holding the walk button walks, letting go stops', x1 > x0 + 8 && Math.abs((await game(ph)).x - x1) < 0.01);
  const cdp = await ph.context().newCDPSession(ph);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', pf.x + pf.w * 0.5, pf.y + pf.h * 0.3);
  for (let i = 1; i <= 6; i++) await touch('touchMove', pf.x + pf.w * 0.5 - i * 12, pf.y + pf.h * 0.3 + i * 12);
  const pg = await game(ph);
  await touch('touchEnd', 0, 0);
  check('a pull with a finger aims and fires, and the page stays where it is', Math.abs(pg.angle - Math.PI / 4) < 0.08 && pg.power > 0.4 && (await attr(ph, 'salvo')) !== 'aim' && (await ph.evaluate(() => window.scrollY)) === 0);
  await ph.waitForTimeout(700);
  await shot(ph, 'salvo-phone');

  check('no errors on the pages', errors.length === 0);
  if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED with', e); ok = false; }
await b.close();
console.log(ok ? 'SALVO OK' : 'SALVO FAILED');
process.exit(ok ? 0 : 1);
