// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Boom (code id "cellars"), the first-person shooter for one player, on its public page, which is the same window as
// in the account: keys and the mouse on a computer, the stick and the buttons on a phone (two thumbs at once, and
// the page must not scroll), weapons, doors, pause, what is kept on the device, the end of a level and of a game.
// The rules themselves and all six levels, walked by a test player, are in apps/web/test/cellars.test.ts.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const open = async (p) => { await p.goto('about:blank'); await p.goto(`${URL}/games/cellars/#play`); await p.waitForSelector('.cellars canvas'); await p.waitForFunction(() => window.__cellars?.current); };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const inState = (p, st) => p.waitForFunction((x) => document.querySelector('.cellars')?.dataset.cellars === x, st);
const until = (p, f, arg) => p.waitForFunction(f, arg, { timeout: 20000 });
const game = (p) => p.evaluate(() => { const g = window.__cellars.current; return { phase: g.phase, x: g.x, y: g.y, a: g.a, cool: g.cool, move: g.move, turn: g.turn, fire: g.fire, want: g.want, score: g.score, level: g.level, ammo: [...g.ammo] }; });
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('cellars'));
const num = (p, sel) => p.evaluate((s) => Number(document.querySelector(`.cellars [${s}]`).textContent), sel);
// Puts the player somewhere in a level with nothing alive in it.
const stand = (p, level, x, y, a) => p.evaluate(async ([level, x, y, a]) => {
  const m = await import('/src/lib/games/cellars.ts'), g = window.__cellars.current;
  if (g.level !== level) m.startLevel(g, level);
  g.x = x; g.y = y; g.a = a; g.z = g.view = m.floorAt(g, x, y); g.monsters = []; g.shots = [];
}, [level, x, y, a]);
const foe = (p, kind, x, y, hp) => p.evaluate(([kind, x, y, hp]) => { window.__cellars.current.monsters = [{ kind, x, y, z: 0, hp, state: 1, t: 0, wait: 99, fired: false, hurt: 0, walked: 0 }]; }, [kind, x, y, hp]);
try {
  const A = await (await b.newContext({ viewport: { width: 1100, height: 860 } })).newPage(); A.on('pageerror', (e) => errors.push(e.message));
  // A browser without a screen has no mouse to take in: it answers every move with one back to the middle, and tells of
  // buttons that are let go while they are down. So the page is told that the mouse is taken, and the moves are the real ones.
  await A.addInitScript(() => {
    let taken = null; const tell = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 20);
    Object.defineProperty(Document.prototype, 'pointerLockElement', { get: () => taken });
    Element.prototype.requestPointerLock = async function () { taken = this; tell(); };
    Document.prototype.exitPointerLock = () => { if (taken) { taken = null; tell(); } };
  });
  await open(A);
  check('the window says Boom', (await A.textContent('.cellars')).includes('Boom') && !(await A.textContent('.cellars')).includes('Dungeon'));
  check('a new game waits at level 1 with three lives and full health', (await A.getAttribute('.cellars', 'data-cellars')) === 'ready' && (await A.getAttribute('.cellars', 'data-level')) === '1' && (await A.getAttribute('.cellars', 'data-lives')) === '3' && (await num(A, 'data-health')) === 100 && (await A.textContent('.cellars .mzhint')).includes('Pithead'));
  await shot(A, 'boom-desktop');
  await stand(A, 1, 2.5, 4.5, 0);
  await A.keyboard.down('w'); await inState(A, 'play'); await until(A, () => window.__cellars.current.x > 3.3); await A.keyboard.up('w');
  await A.keyboard.down('ArrowDown'); await until(A, () => window.__cellars.current.x < 3); await A.keyboard.up('ArrowDown');
  await A.keyboard.down('d'); await until(A, () => window.__cellars.current.y > 5.2); await A.keyboard.up('d');
  await A.keyboard.down('a'); await until(A, () => window.__cellars.current.y < 4.9); await A.keyboard.up('a');
  check('W and the down arrow walk, A and D step sideways', true);
  await A.keyboard.down('ArrowRight'); await until(A, () => window.__cellars.current.a > 0.5); await A.keyboard.up('ArrowRight');
  await A.keyboard.down('ArrowLeft'); await until(A, () => window.__cellars.current.a < 0.2); await A.keyboard.up('ArrowLeft');
  check('the left and right arrows turn', true);
  const s1 = await game(A); await A.waitForTimeout(150); const s2 = await game(A);
  check('letting go stops everything', s1.x === s2.x && s1.y === s2.y && s1.a === s2.a && s2.move === 0 && s2.turn === 0);
  await A.keyboard.down(' '); await until(A, () => window.__cellars.current.cool > 0); await A.keyboard.up(' ');
  check('Space shoots and takes a bullet', (await game(A)).ammo[0] < 50);

  // The mouse: a click takes it in where the browser allows it; either way moving turns and the buttons shoot.
  const cv = await A.evaluate(() => { const r = document.querySelector('.clfield canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  check('on a computer the picture is wide', cv.w >= 560 && Math.abs(cv.w / cv.h - 1.6) < 0.02);
  await A.evaluate(() => { window.__menus = []; window.addEventListener('contextmenu', (e) => window.__menus.push(e.defaultPrevented)); });
  for (const button of ['left', 'right']) {
    // Once the mouse is taken in, every move turns: look ahead again after it has been brought to its place.
    await A.mouse.move(cv.x + 200, cv.y + 150); await A.waitForTimeout(60); await stand(A, 1, 2.5, 4.5, 0); await until(A, () => window.__cellars.current.cool === 0);
    const had = (await game(A)).ammo[0]; await A.mouse.down({ button }); await until(A, (n) => window.__cellars.current.ammo[0] < n, had);
    await A.mouse.move(cv.x + 340, cv.y + 150, { steps: 6 }); await until(A, () => window.__cellars.current.a > 0.25);
    await A.mouse.up({ button }); await until(A, () => !window.__cellars.current.fire);
    check(`the ${button} button shoots while it is down, and the mouse turns`, true);
  }
  check('no browser menu opens', await A.evaluate(() => window.__menus.every(Boolean)));
  // Giving the mouse back pauses the game, a moment later.
  if (await A.evaluate(() => { const taken = !!document.pointerLockElement; document.exitPointerLock(); return taken; })) { await inState(A, 'paused'); check('giving the mouse back pauses', true); await A.keyboard.press('w'); await inState(A, 'play'); }

  // Weapons: only what you own, by number and by wheel.
  await A.keyboard.press('3'); check('a weapon you do not own is not taken', (await game(A)).want === 1);
  await A.evaluate(() => { const g = window.__cellars.current; g.has = 31; g.ammo = [200, 50, 20]; });
  await A.keyboard.press('3'); check('3 takes the shotgun', (await game(A)).want === 2);
  await A.mouse.move(cv.x + 200, cv.y + 150); await A.mouse.wheel(0, 120); await until(A, () => window.__cellars.current.want === 3);
  check('the wheel takes the next one', true);
  // A monster in front of the barrel.
  await A.keyboard.press('3'); await stand(A, 1, 2.5, 4.5, 0); await foe(A, 0, 4.6, 4.5, 10);
  const before = (await game(A)).score;
  await until(A, () => window.__cellars.current.weapon === 2 && window.__cellars.current.cool === 0);
  await A.keyboard.down(' '); await until(A, () => window.__cellars.current.monsters[0].state === 5); await A.keyboard.up(' ');
  await until(A, (n) => Number(document.querySelector('.cellars [data-score]').textContent) === n, before + 100);
  check('shooting a husk brings 100 points on screen, and the best score follows', (await num(A, 'data-best')) === before + 100);
  await shot(A, 'boom-shot');

  // Pause: the P key, the button, and leaving the window.
  await A.keyboard.press('p'); await inState(A, 'paused'); await A.keyboard.press('w'); await inState(A, 'play');
  await A.click('.cellars button[name=cl-pause]'); await inState(A, 'paused');
  const p0 = await game(A); await A.waitForTimeout(200); const p1 = await game(A);
  check('P and the button pause, and nothing moves', p0.x === p1.x && p0.cool === p1.cool && (await A.textContent('.cellars .mzhint')).includes('Paused'));
  await A.click('.cellars button[name=cl-pause]'); await inState(A, 'play'); await until(A, () => window.__cellars.current.cool === 0);
  await A.keyboard.down('w'); await A.evaluate(() => window.dispatchEvent(new Event('blur'))); await inState(A, 'paused'); await A.keyboard.up('w');
  check('leaving the window pauses and lets every key go', (await game(A)).move === 0);
  await A.mouse.click(cv.x + 200, cv.y + 150); await inState(A, 'play');
  check('a click goes on after a pause, without a shot', (await game(A)).cool === 0);

  // A key door, and the way out.
  await stand(A, 1, 12.5, 17.5, Math.PI);
  await A.keyboard.down('w'); await until(A, () => document.querySelector('.cellars [data-clnote]')?.textContent.includes('Find the red key')); await A.keyboard.up('w');
  check('a key door says which key it wants', true);
  await A.evaluate(() => { window.__cellars.current.keys.red = true; });
  await A.keyboard.down('w'); await until(A, () => window.__cellars.current.x < 9.3); await A.keyboard.up('w');
  check('with the key it opens', true);
  await stand(A, 1, 1.9, 16.5, Math.PI);
  await A.keyboard.down('w'); await until(A, () => document.querySelector('.cellars')?.dataset.level === '2'); await A.keyboard.up('w');
  check('the last switch opens level 2', /Pithead done: \+\d+/.test(await A.textContent('.cellars')) && (await A.textContent('.cellars')).includes('Winding house'));
  const after = await num(A, 'data-score');
  await A.evaluate(() => document.exitPointerLock()); await A.waitForTimeout(300);
  await open(A);
  const k1 = await kept(A);
  check('the level, the score and the weapons are kept', k1.game?.level === 2 && k1.game.score === after && k1.game.has === 31 && (await A.getAttribute('.cellars', 'data-level')) === '2' && (await num(A, 'data-score')) === after);

  // A lost life, the question before a new game, and the last life.
  const die = async () => { await A.keyboard.press('w'); await inState(A, 'play'); await A.evaluate(() => { const g = window.__cellars.current; g.health = 1; g.armour = 0; g.monsters = [{ kind: 1, x: g.x + 0.6, y: g.y, z: g.z, hp: 40, state: 2, t: 0.05, wait: 0, fired: false, hurt: 0, walked: 0 }]; }); };
  await die(); await until(A, () => document.querySelector('.cellars')?.dataset.lives === '2');
  check('a lost life shows, health is full again and the level waits', (await A.getAttribute('.cellars', 'data-cellars')) === 'ready' && (await A.locator('.cellars .mzlives i.on').count()) === 2 && (await num(A, 'data-health')) === 100 && (await num(A, 'data-score')) === after);
  await A.click('.cellars button[name=cl-new]'); check('New game asks before it throws a game away', !!(await A.$('.cellars button[name=cl-new-yes]')));
  await A.click('.cellars button[name=cl-new-no]');
  await A.evaluate(() => { window.__cellars.current.lives = 1; }); await die(); await inState(A, 'over');
  check('no life left: Game over with the score', (await A.textContent('.cellars .mzover')).includes('Game over'));
  await A.waitForTimeout(250); const k2 = await kept(A);
  check('a game that is over is not kept, the best score is', k2.game === undefined && k2.best >= after);
  await A.click('.cellars button[name=cl-again]'); await inState(A, 'ready');
  check('New game starts at level 1 with nothing', (await num(A, 'data-score')) === 0 && (await A.getAttribute('.cellars', 'data-level')) === '1');
  await stand(A, 6, 30.5, 28.9, Math.PI / 2);
  await A.keyboard.down('w'); await inState(A, 'over'); await A.keyboard.up('w');
  check('the last way out: "You made it!"', (await A.textContent('.cellars .mzover')).includes('You made it!') && (await A.getAttribute('.cellars', 'data-won')) === '');
  // The picture is painted, not one flat colour.
  await A.click('.cellars button[name=cl-again]'); await A.waitForTimeout(200);
  const tones = await A.evaluate(() => { const c = document.querySelector('.clfield canvas'), d = c.getContext('2d').getImageData(0, c.height * 0.2, c.width, c.height * 0.5).data, s = new Set(); for (let i = 0; i < d.length; i += 64) s.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3); return s.size; });
  check(`the picture has many tones (${tones})`, tones > 60);

  // On a phone: a stick, a button to shoot and one to change the weapon, for two thumbs.
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const P = await ctx.newPage(); P.on('pageerror', (e) => errors.push(e.message));
  await open(P); await P.waitForTimeout(300);
  const box = (sel) => P.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }, sel);
  const fld = await box('.clfield'), st = await box('.cellars [data-clstick]'), bf = await box('.cellars button[name=cl-fire]'), bn = await box('.cellars button[name=cl-next]'), acts = await box('.cellars .gameacts');
  check('the picture takes the width of the phone and all of it is on screen', fld.w > 310 && fld.x >= 0 && fld.x + fld.w <= 390 && fld.y + fld.h < 780 && fld.h > 220);
  check('the stick and the buttons are big enough for thumbs and on screen', st.w >= 100 && bf.w >= 80 && bn.w >= 48 && [st, bf, bn].every((r) => r.y + r.h <= 780 && r.x >= 0 && r.x + r.w <= 390) && st.cx < 130 && bf.cx > 260 && bn.x + bn.w <= bf.x && acts.y + acts.h <= 780);
  await shot(P, 'boom-phone');
  const cdp = await ctx.newCDPSession(P);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const scrolled = () => P.evaluate(() => [window.scrollY, document.querySelector('.cellars .body').scrollTop].join()), sy0 = await scrolled();
  await stand(P, 1, 2.5, 4.5, 0);
  await touch('touchStart', [[st.cx, st.cy, 1]]); await touch('touchMove', [[st.cx, st.cy - 40, 1]]); await inState(P, 'play');
  await until(P, () => window.__cellars.current.x > 3.2);
  check('the stick pushed up walks forward, and only forward', Math.abs((await game(P)).a) < 1e-9 && Math.abs((await game(P)).y - 4.5) < 1e-9);
  await touch('touchStart', [[st.cx, st.cy - 40, 1], [bf.cx, bf.cy, 2]]); await until(P, () => { const g = window.__cellars.current; return g.cool > 0 && g.move > 0.5; });
  // For a lifted finger the list names the finger that goes.
  await touch('touchEnd', [[bf.cx, bf.cy, 2]]); await until(P, () => !window.__cellars.current.fire && window.__cellars.current.move > 0.5);
  check('one thumb walks while the other shoots, and goes on when that one is lifted', true);
  await stand(P, 1, 2.5, 4.5, 0);
  await touch('touchMove', [[st.cx + 40, st.cy, 1]]); await until(P, () => window.__cellars.current.a > 0.4);
  await touch('touchMove', [[st.cx - 40, st.cy, 1]]); await until(P, () => window.__cellars.current.a < 0.1); await touch('touchEnd', []);
  await until(P, () => { const g = window.__cellars.current; return g.move === 0 && g.turn === 0 && !g.fire; });
  check('the stick turns both ways, and nothing stays held after it', (await P.evaluate(() => document.querySelector('.clstick i').style.transform)) === '');
  await P.evaluate(() => { const g = window.__cellars.current; g.has = 7; g.ammo = [200, 50, 0]; }); await P.tap('.cellars button[name=cl-next]');
  check('the small button changes the weapon', (await game(P)).want === 2);
  await P.tap('.cellars button[name=cl-next]'); await P.tap('.cellars button[name=cl-next]');
  // A drag over the picture turns; a short tap on it is one shot, and no tap is lost between two steps.
  await stand(P, 1, 2.5, 4.5, 0); await until(P, () => window.__cellars.current.weapon === 1 && window.__cellars.current.cool === 0);
  await touch('touchStart', [[fld.x + 100, fld.cy, 1]]); await touch('touchMove', [[fld.x + 160, fld.cy - 30, 1]]); await touch('touchMove', [[fld.x + 220, fld.cy - 60, 1]]);
  await until(P, () => window.__cellars.current.a > 0.5); await touch('touchEnd', []);
  check('a finger dragged over the picture turns and does not shoot', (await game(P)).cool === 0);
  let lost = 0; const a0 = (await game(P)).ammo[0];
  for (let i = 0; i < 25; i++) { await until(P, () => window.__cellars.current.cool === 0 && !window.__cellars.current.fire); await touch('touchStart', [[fld.cx, fld.cy, 1]]); await touch('touchEnd', []); await P.waitForFunction((n) => window.__cellars.current.ammo[0] < n, a0 - i + lost, { timeout: 5000 }).catch(() => { lost++; }); }
  check('twenty-five short taps are twenty-five shots', lost === 0 && a0 - (await game(P)).ammo[0] === 25);
  await touch('touchStart', [[st.cx, st.cy, 1]]); await touch('touchMove', [[st.cx, st.cy - 90, 1]]); await touch('touchEnd', []);
  await touch('touchStart', [[bf.cx, bf.cy, 1]]); await touch('touchMove', [[bf.cx, bf.cy - 80, 1]]); await touch('touchEnd', []);
  check('fingers on the picture, the stick and the button do not scroll the page', (await scrolled()) === sy0);
  await ctx.setOffline(true); await stand(P, 1, 2.5, 4.5, 0);
  await touch('touchStart', [[st.cx, st.cy, 1]]); await touch('touchMove', [[st.cx, st.cy - 40, 1]]); await until(P, () => window.__cellars.current.x > 3.2); await touch('touchEnd', []);
  check('with no connection the game plays on', true);
} catch (e) { console.log('FAIL', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors); ok = false; }
await b.close();
console.log(ok ? 'CELLARS OK' : 'CELLARS FAILED');
process.exit(ok ? 0 : 1);
