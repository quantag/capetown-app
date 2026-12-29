// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Rotors, the helicopter game: the five islands and what stands on them, the computer's pilot flying all of them
// through, flying with the keys (also on a Russian layout) and with the stick and buttons on a phone, the gun
// and the rockets, guns that hit a helicopter standing in their sight, a lost helicopter, landing on the pad at
// the end of a level, the end of a game, and what is kept on the device.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/rotors';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/rotors/#play`); await p.waitForSelector('.rotors canvas');
  return p;
};
const phase = (p) => p.getAttribute('.rotors', 'data-rotors');
const waitPhase = (p, st, timeout = 15000) => p.waitForFunction((x) => document.querySelector('.rotors')?.dataset.rotors === x, st, { timeout });
const me = (p) => p.evaluate(() => { const g = window.__rotors.current, h = g.heli; return { x: h.x, y: h.y, z: h.z, h: h.h, speed: Math.hypot(h.vx, h.vy), armour: g.armour, rockets: g.rockets, shots: g.shots.length, fired: g.fired, lives: g.lives, level: g.level, score: g.score, left: g.left, t: g.t, landed: g.landed }; });
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
const pilot = (p, on) => p.evaluate((on) => { window.__rotorsPilot = on; }, on);
const along = (a, c) => (c.x - a.x) * Math.cos(a.h) + (c.y - a.y) * Math.sin(a.h);

try {
  // The rules without a picture: five islands, everything on dry land, and the computer's pilot flies all five through.
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  const sim = await p.evaluate(async () => {
    const m = await import('/src/lib/games/rotors.ts');
    const lands = m.LEVELS.map((L, i) => { const l = m.landOf(i + 1); return { n: l.spots.length, want: L.goals.length + L.towers + L.tanks + L.drones, wet: l.spots.filter((s) => m.ground(l, s.x, s.y) < 0.9).length, pad: m.ground(l, l.pad.x, l.pad.y) > 1, near: Math.min(...l.spots.filter((s) => s.goal).map((s) => Math.hypot(s.x - l.pad.x, s.y - l.pad.y))) }; });
    const g = m.newGame(); let n = 0, lost = 0; const secs = [];
    for (; n < 60 * 1500 && g.phase !== 'over'; n++) { if (g.phase === 'ready') m.begin(g); m.setInput(g, m.pilot(g)); const o = {}, t = g.t; m.step(g, o); if (o.lost) lost++; if (o.cleared) secs.push(Math.round(t)); }
    // The same hands give the same flight.
    const again = m.newGame(); for (let i = 0; i < 60 * 40; i++) { if (again.phase === 'ready') m.begin(again); m.setInput(again, m.pilot(again)); m.step(again, {}); }
    const once = m.newGame(); for (let i = 0; i < 60 * 40; i++) { if (once.phase === 'ready') m.begin(once); m.setInput(once, m.pilot(once)); m.step(once, {}); }
    return { lands, won: g.won, lost, secs, score: g.score, max: m.SCORE_MAX, same: again.heli.x === once.heli.x && again.score === once.score && again.t === once.t, kept: [m.gameFrom({ level: 3, score: 1200, lives: 2 })?.level, m.gameFrom({ level: 9, score: 0, lives: 3 }), m.gameFrom({ level: 2, score: -1, lives: 3 }), m.gameFrom({ level: 2, score: 5, lives: 4 }), m.gameFrom(null)] };
  });
  check('five islands, each with all of its targets and guards', sim.lands.length === 5 && sim.lands.every((l) => l.n === l.want));
  check('everything stands on dry land, the pad too, and no target stands beside the pad', sim.lands.every((l) => l.wet === 0 && l.pad && l.near > 120));
  check(`the computer's pilot flies all five islands through (${sim.secs.join(', ')} s, score ${sim.score})`, sim.won && sim.secs.length === 5 && sim.lost <= 1 && sim.score > 5000 && sim.score <= sim.max);
  check('the same hands give the same flight', sim.same);
  check('only a sound kept game is taken up', sim.kept[0] === 3 && sim.kept.slice(1).every((k) => k === undefined));

  // The window: a level waits for the first key, then the keys fly.
  check('a new game waits on the pad', (await phase(p)) === 'ready' && (await p.getAttribute('.rotors', 'data-level')) === '1' && (await p.getAttribute('.rotors', 'data-lives')) === '3' && /First flight/.test(await p.textContent('.rotors .ghint')));
  await p.keyboard.press('KeyP'); await p.waitForTimeout(100);
  check('P starts nothing by itself', (await phase(p)) === 'ready');
  const s0 = await me(p);
  await p.keyboard.down('KeyR'); await waitPhase(p, 'play'); await p.waitForTimeout(900); await p.keyboard.up('KeyR');
  const s1 = await me(p);
  check('R lifts the helicopter off the pad', s1.z > s0.z + 3 && !s1.landed && (await heard(p)).includes('start'));
  await p.keyboard.down('KeyW'); await p.waitForTimeout(900); await p.keyboard.up('KeyW');
  const s2 = await me(p);
  check('W flies forward', along(s1, s2) > 6 && s2.speed > 8);
  await p.waitForTimeout(1600);
  check('letting go lets it come to a hover', (await me(p)).speed < s2.speed * 0.35);
  await p.keyboard.down('ArrowRight'); await p.waitForTimeout(500); await p.keyboard.up('ArrowRight');
  const s3 = await me(p);
  check('the right arrow turns to the right', Math.atan2(Math.sin(s3.h - s2.h), Math.cos(s3.h - s2.h)) > 0.25);
  // A Russian layout: the key in the place of W gives another letter.
  const pos = await me(p);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ц', code: 'KeyW', bubbles: true })));
  await p.waitForTimeout(900);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ц', code: 'KeyW', bubbles: true })));
  check('the keys work on a Russian layout too', along(pos, await me(p)) > 5);
  await p.keyboard.down('KeyF'); await p.waitForTimeout(500); await p.keyboard.up('KeyF');
  check('F sinks, and the ground holds the helicopter up', (await p.evaluate(async () => { const m = await import('/src/lib/games/rotors.ts'), g = window.__rotors.current; return g.heli.z - m.ground(g.land, g.heli.x, g.heli.y); })) >= 2.19);
  const f0 = await me(p);
  await p.keyboard.down('Space'); await p.waitForTimeout(600); await p.keyboard.up('Space');
  const f1 = await me(p);
  check('Space is the gun', f1.fired >= f0.fired + 3 && (await heard(p)).includes('shoot'));
  await p.keyboard.press('Enter'); await p.waitForFunction((r) => window.__rotors.current.rockets === r - 1, f1.rockets);
  check('Enter sends one rocket', (await heard(p)).includes('pulse'));
  await p.evaluate(() => { window.__rotors.current.rockets = 0; }); await p.waitForTimeout(600);
  await p.keyboard.press('KeyX'); await p.waitForFunction(() => /No rockets/.test(document.querySelector('.rotors [data-rtnote]')?.textContent ?? ''));
  check('with none left a rocket only says so', (await me(p)).rockets === 0 && (await heard(p)).includes('nope'));
  await p.keyboard.press('KeyP'); await waitPhase(p, 'paused');
  const q0 = await me(p); await p.waitForTimeout(300);
  check('P pauses the game', (await me(p)).t === q0.t && /Paused/.test(await p.textContent('.rotors .ghint')));
  await p.keyboard.press('KeyP'); await waitPhase(p, 'play');

  // The picture: sky above, the island below, and it is not one flat colour.
  const pic = await p.evaluate(() => { const c = document.querySelector('.rotors canvas'), x = c.getContext('2d'), at = (u, v) => [...x.getImageData(Math.round(c.width * u), Math.round(c.height * v), 1, 1).data]; const seen = new Set(); for (let i = 0; i < 40; i++) for (let j = 0; j < 20; j++) { const d = at((i + 0.5) / 40, 0.5 + (j + 0.5) / 40); seen.add((d[0] >> 4) + '.' + (d[1] >> 4) + '.' + (d[2] >> 4)); } return { top: at(0.3, 0.03), kinds: seen.size, w: c.width, h: c.height }; });
  check('the picture shows sky above and a many-coloured island below', pic.top[2] > 150 && pic.top[2] > pic.top[0] + 40 && pic.kinds >= 8 && pic.w > 400);

  // A gun that sees a standing helicopter hits it; a hill in between keeps it safe.
  const hide = await p.evaluate(async () => {
    const m = await import('/src/lib/games/rotors.ts'), g = m.newGame(2); m.begin(g);
    const tw = g.foes.find((f) => f.kind === 'tower'), l = g.land;
    g.heli.x = tw.x + 90; g.heli.y = tw.y; g.heli.z = tw.z + 40;
    let hurt = 0; for (let i = 0; i < 60 * 6 && g.phase === 'play' && g.lives === 3; i++) { const o = {}; m.step(g, o); hurt += o.hurt ?? 0; }
    // And a wall of rock between the two: nothing is fired at all.
    const g2 = m.newGame(2); m.begin(g2); const t2 = g2.foes.find((f) => f.kind === 'tower');
    for (const f of g2.foes) if (f !== t2) f.dead = 0;
    g2.heli.x = t2.x + 90; g2.heli.y = t2.y; g2.heli.z = m.ground(l, g2.heli.x, g2.heli.y) + 3;
    const keep = l.h.slice(); for (let y = -30; y <= 30; y++) for (let x = 40; x <= 50; x++) l.h[(Math.round(t2.y) + y) * m.N + Math.round(t2.x) + x] = 250;
    let shells = 0; for (let i = 0; i < 60 * 6; i++) { m.step(g2, {}); shells += g2.shots.filter((s) => s.kind === 'shell').length; }
    l.h.set(keep);
    return { hurt, shells, sees: t2.sees };
  });
  check('a gun tower hits a helicopter that stands in its sight', hide.hurt >= 12);
  check('behind a hill it neither sees nor shoots', hide.shells === 0 && hide.sees === false);

  // A lost helicopter: the level starts again, with one helicopter fewer and the score it began with.
  await p.evaluate(() => { const g = window.__rotors.current; g.score = 450; g.armour = 5; g.shots.push({ x: g.heli.x + 1, y: g.heli.y, z: g.heli.z, vx: 0, vy: 0, vz: 0, life: 1, kind: 'shell', aim: -1, harm: 12 }); });
  await waitPhase(p, 'ready');
  const l1 = await me(p);
  check('a lost helicopter starts the level again with the score it began with', l1.lives === 2 && l1.score === 0 && l1.armour === 100 && l1.landed && (await p.getAttribute('.rotors', 'data-lives')) === '2');

  // The computer's pilot at the controls: it ends the first island by landing on the pad.
  await pilot(p, true); await p.keyboard.press('KeyW'); await waitPhase(p, 'play');
  await p.waitForFunction(() => window.__rotors.current.left < 2, null, { timeout: 60000 });
  await p.waitForFunction(() => /Target down/.test(document.querySelector('.rotors [data-rtnote]')?.textContent ?? ''));
  await shot(p, 'rotors-desktop');
  await p.waitForFunction(() => document.querySelector('.rotors')?.dataset.level === '2', null, { timeout: 90000 });
  const l2 = await me(p);
  check('with all targets down, landing on the pad ends the island', l2.level === 2 && l2.score > 1000 && (await phase(p)) === 'ready' && (await heard(p)).includes('level') && (await heard(p)).includes('boom'));
  await pilot(p, false);
  await p.waitForTimeout(400);
  // What is kept: the island you are on, with the score it began with.
  const kept = await p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('rotors'));
  await p.reload(); await p.waitForSelector('.rotors canvas'); await p.waitForFunction(() => window.__rotors?.current);
  const k = await me(p);
  check('the game is kept on the device', kept?.game?.level === 2 && kept.game.score === l2.score && kept.best >= l2.score && k.level === 2 && k.score === l2.score && k.lives === 2 && Number(await p.textContent('.rotors [data-best]')) >= l2.score);

  // The end of a game: the last helicopter.
  await p.keyboard.press('KeyR'); await waitPhase(p, 'play');
  await p.evaluate(() => { const g = window.__rotors.current; g.lives = 1; g.armour = 1; g.shots.push({ x: g.heli.x + 1, y: g.heli.y, z: g.heli.z, vx: 0, vy: 0, vz: 0, life: 1, kind: 'shell', aim: -1, harm: 12 }); });
  await waitPhase(p, 'over');
  check('the last helicopter lost ends the game', /Game over/.test(await p.textContent('.rotors .gover')) && (await heard(p)).includes('over'));
  await p.click('.rotors button[name=rt-again]'); await waitPhase(p, 'ready');
  const n0 = await me(p);
  check('a new game starts on the first island with three helicopters', n0.level === 1 && n0.lives === 3 && n0.score === 0);
  check('the "How to play" words name the game for what it is', await p.evaluate(() => { document.querySelector('.rotors .ghead button[aria-label="How to play"]')?.click(); return new Promise((r) => setTimeout(() => r(/helicopter/.test(document.querySelector('.rotors .gabout')?.textContent ?? '')), 200)); }));

  // A phone: the stick flies, the buttons do the rest.
  const ph = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const fits = await ph.evaluate(() => { const r = document.querySelector('.rotors .rtpad').getBoundingClientRect(), f = document.querySelector('.rotors .gfield').getBoundingClientRect(), a = document.querySelector('.rotors .gameacts').getBoundingClientRect(); return r.height > 80 && a.bottom <= innerHeight + 1 && f.width > 300 && f.height > 300 && document.documentElement.scrollWidth <= innerWidth; });
  check('phone: the field, the stick and the buttons fit the screen', fits);
  const fire = (name, type, id, at) => ph.evaluate(({ name, type, id, at }) => { const el = document.querySelector(name), r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', clientX: r.left + r.width * (at?.[0] ?? 0.5), clientY: r.top + r.height * (at?.[1] ?? 0.5) })); }, { name, type, id, at });
  await fire('.rotors button[name=rt-up]', 'pointerdown', 21); await waitPhase(ph, 'play'); await ph.waitForTimeout(700);
  const t0 = await me(ph);
  check('phone: Up lifts the helicopter', t0.z > (await ph.evaluate(() => window.__rotors.current.land.pad.z)) + 4);
  await fire('.rotors button[name=rt-up]', 'pointerup', 21);
  // Two thumbs at once: the stick pushed forward, and the gun.
  await fire('.rotors [data-rtstick]', 'pointerdown', 22, [0.5, 0.08]); await fire('.rotors button[name=rt-gun]', 'pointerdown', 23);
  await ph.waitForTimeout(900);
  const t1 = await me(ph);
  check('phone: the stick flies forward while the gun fires', along(t0, t1) > 6 && t1.fired >= t0.fired + 3);
  await fire('.rotors button[name=rt-gun]', 'pointerup', 23); await fire('.rotors [data-rtstick]', 'pointerup', 22);
  await fire('.rotors [data-rtstick]', 'pointerdown', 24, [0.95, 0.5]); await ph.waitForTimeout(500); await fire('.rotors [data-rtstick]', 'pointerup', 24);
  const t2 = await me(ph);
  check('phone: the stick to the right turns to the right', Math.atan2(Math.sin(t2.h - t1.h), Math.cos(t2.h - t1.h)) > 0.25);
  // A rocket asked for by the shortest of taps is still sent.
  for (let i = 0; i < 3; i++) { const r = (await me(ph)).rockets; await fire('.rotors button[name=rt-rocket]', 'pointerdown', 30 + i); await fire('.rotors button[name=rt-rocket]', 'pointerup', 30 + i); await ph.waitForFunction((r) => window.__rotors.current.rockets === r - 1, r, { timeout: 3000 }).catch(() => {}); }
  check('phone: every tap on Rocket sends one', (await me(ph)).rockets === t2.rockets - 3);
  check('phone: the play area takes the gestures for itself', (await ph.evaluate(() => getComputedStyle(document.querySelector('.rotors .rtarea')).touchAction)) === 'none' && (await ph.evaluate(() => getComputedStyle(document.querySelector('.rotors .rtbtn')).touchAction)) === 'none');
  await pilot(ph, true); await ph.waitForFunction(() => window.__rotors.current.lock >= 0, null, { timeout: 30000 }); await ph.waitForTimeout(700);
  await shot(ph, 'rotors-phone');
  const speed = await ph.evaluate(async () => { const ts = []; let l = performance.now(); for (let i = 0; i < 50; i++) { await new Promise(requestAnimationFrame); const n = performance.now(); ts.push(n - l); l = n; } ts.sort((a, c) => a - c); return ts[25]; });
  check(`phone: the picture keeps up (a frame takes ${speed.toFixed(1)} ms)`, speed < 40);
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'rotors OK' : 'rotors FAILED');
process.exit(ok ? 0 : 1);
