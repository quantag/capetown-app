// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Playing together on an island of Builder: what the packets may hold, the card in a group, letting somebody in,
// the same island on every device, building together, what a guest may not do, chests, somebody put out who floods
// the room, taking back what one guest did, the island as it was before, and a chat of two.
// Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/builder/together';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = []; let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now(), GR = 'Island Club';
const mk = async (name, how = { viewport: { width: 820, height: 600 } }) => { const p = await (await b.newContext(how)).newPage(); p.on('pageerror', (e) => { if (e.message !== 'gis is not defined') errors.push(`${name}: ${e.message}`); }); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar, .convlist'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
/** The mouse is held by the picture while one plays, so buttons are pressed directly. */
const tap = async (p, sel) => { await p.waitForSelector(sel, { timeout: 15000 }); await p.$eval(sel, (el) => el.click()); };
const wait = (p, f, arg, timeout = 20000) => p.waitForFunction(f, arg, { timeout, polling: 100 }).then(() => true, () => false);
const net = (p, st, timeout = 40000) => wait(p, (x) => document.querySelector('[data-builder]')?.dataset.net === x, st, timeout);
const now = async (p) => p.waitForTimeout(700);
/** A sum over all cubes, to compare two devices. */
const sum = (p) => p.evaluate(() => { let h = 7; for (const k of window.__builder.current.world.cells) h = (Math.imul(h, 31) + k) | 0; return h; });
const same = async (p, q) => { for (let n = 0; n < 40; n++) { if ((await sum(p)) === (await sum(q))) return true; await p.waitForTimeout(250); } return false; };
/** The owner's word of a guest. */
const guest = (p, n = 1) => p.evaluate((n) => { const q = [...window.__builderSes.guests.values()].find((x) => x.n === n)?.q; return q && { x: q.me.x, y: q.me.y, z: q.me.z, hp: q.hp, bag: q.bag.map((v) => (v ? [v.k, v.n] : 0)) }; }, n);
/** Something the guest's device asks, past its own window. */
const wish = (p, a) => p.evaluate((a) => { const S = window.__builderSes, g = window.__builder.current, m = g.me; S.ask(a.at === 1 ? { ...a, at: [m.x, m.y, m.z, m.yaw, m.pitch, g.slot] } : a); }, a);
const calm = (p) => p.evaluate(() => { clearInterval(window.__calm); window.__calm = setInterval(() => { const g = window.__builder.current; if (!g) return; g.time = 0.2; g.spawnIn = 99; g.food = 16; for (const q of g.folk) q.food = 16; g.mobs = g.mobs.filter((m) => m.kind !== 'grumble'); }, 200); });

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
/** A chat of two, on phones: no question at the door, and what one blocks is out. */
async function duo() {
  const D = await mk('dan', PHONE), E = await mk('eve', { ...PHONE, viewport: { width: 844, height: 390 } });
  await D.click('button[title="New chat"]'); await D.fill('.modal input[name=who]', `eve${s}@x.com`); await D.click('.modal button:has-text("Start")'); await D.waitForSelector('.composer textarea');
  await D.fill('.composer textarea', 'hello there'); await D.waitForTimeout(100); await D.keyboard.press('Enter');
  await E.click('.convlist li:has-text("Message request")'); await E.click('.request button:has-text("Accept")'); await E.waitForSelector('.composer textarea');
  await E.fill('.composer textarea', 'hi'); await E.waitForTimeout(100); await E.keyboard.press('Enter'); await D.waitForSelector('.msg:not(.mine) .bubble');
  await D.click('.chathead button[title*="Back"], .chathead button[aria-label*="Back"]'); await D.click('button[title="Menu"]'); await D.click('.menu button[name=menuapps]'); await D.click('button[name=folder-games]'); await D.click('button[name=sub-all]'); await D.click('.apps button[name=app-builder]'); await D.waitForSelector('[data-builder=menu]', { timeout: 30000 });
  await tap(D, 'button[name=bu-free]'); await D.waitForSelector('[data-builder=play]', { timeout: 60000 }); await calm(D); await D.waitForTimeout(500); await shot(D, 'phone-play');
  await tap(D, 'button[name=bu-friends]'); await D.waitForSelector('[data-racestart=isle]'); await shot(D, 'phone-pick'); await D.click(`[data-racestart] .picklist li:has-text("eve")`); await net(D, 'open'); await D.waitForSelector('[data-bucrowd]'); await shot(D, 'phone-crowd'); await tap(D, 'button[name=bu-crowd-close]');
  const go = '.card2.race[data-racegame=builder] button[name=racejoin]'; // The owner looks away: whoever comes now waits, and gets nothing of the island.
  await D.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); const l = window.__builderSes.link, f = l.send; window.__sent = []; l.send = (k, d, to) => { window.__sent.push(k === 1 && d[0] === 123 ? JSON.parse(new TextDecoder().decode(d)).k : 'bytes'); f(k, d, to); }; });
  await E.click(go); const waits = await wait(E, () => !!document.querySelector('[data-buask=waiting]')); await E.evaluate(async () => { const n = await import('/src/lib/games/builderNet.ts'), l = window.__builderSes.link; for (const a of [{ k: 'want', p: 0 }, { k: 'from', n: 0 }, { k: 'ready' }]) l.send(1, n.pack(a)); }); await D.waitForTimeout(4000);
  const sent = await D.evaluate(() => [...new Set(window.__sent)]); check('the owner is away: whoever comes waits, and nothing of the island is sent', waits && sent.every((k) => k === 'still' || k === 'wait') && sent.includes('wait') && (await E.evaluate(() => window.__builderSes.phase === 'waiting' && !window.__builderSes.terms)));
  await D.evaluate(() => { delete document.visibilityState; }); check('two on phones: in with no question, once the owner is back', await net(E, 'play', 60000)); check('free building: the guest may fly and has every cube', await wait(E, () => window.__builder.current.mode === 'free' && !!document.querySelector('button[name=bu-fly]')));
  check('the same island on both phones', await same(D, E)); await tap(E, 'button[name=bu-crowd]'); await E.waitForSelector('[data-bucrowd]'); await shot(E, 'phone-guest-crowd'); await tap(E, 'button[name=bu-crowd-close]');
  await E.evaluate(() => { const m = window.__builder.current.me; m.yaw = 0; m.pitch = -0.2; }); await D.evaluate(async () => { const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current, q = g.folk[0].me; g.me.x = q.x; g.me.z = q.z - 3; for (let a = -2; a < 3; a++) for (let b = -2; b < 2; b++) { m.setCell(g.world, Math.floor(q.x) + a, Math.floor(q.y) - 1, Math.floor(q.z) - 3 + b, 9); for (let c = 0; c < 3; c++) m.setCell(g.world, Math.floor(q.x) + a, Math.floor(q.y) + c, Math.floor(q.z) - 3 + b, 0); } g.me.y = q.y; g.me.yaw = Math.PI; });
  await now(E); await now(E); await shot(E, 'phone-sideways'); await shot(D, 'phone-owner');
  for (const [p, n] of [[D, 'upright'], [E, 'sideways']]) check(`phone ${n}: nothing lies over the count of people`, await p.evaluate(() => { const a = document.querySelector('.bucrew').getBoundingClientRect(); return [...document.querySelectorAll('.butop > *, .gnote, .buleft, .bubar2, .gstatus, .gamehead button, .bubagbtn')].every((e) => { const r = e.getBoundingClientRect(), z = getComputedStyle(e); if (!r.width || z.visibility === 'hidden' || z.opacity === '0') return true; const hit = r.left < a.right - 1 && a.left < r.right - 1 && r.top < a.bottom - 1 && a.top < r.bottom - 1; if (hit) window.__hit = [e.className, r.left, r.top, r.right, r.bottom]; return !hit; }) && a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight; }));
  await tap(D, 'button[name=bu-friends]').catch(() => tap(D, 'button[name=bu-crowd]')); await D.waitForSelector('[data-bucrowd]'); await tap(D, 'button[name=bu-block]'); await shot(D, 'phone-block'); await tap(D, 'button[name=bu-sure]');
  check('somebody who is blocked is out, and their bag with them', (await wait(E, () => !!document.querySelector('[data-buover]'))) && (await D.evaluate(() => window.__builder.current.folk.length === 0 && window.__builder.current.kin.length === 0))); await shot(E, 'phone-out');
}

try {
  const [A, B, C] = await Promise.all([mk('ann'), mk('ben'), mk('cal')]);
  const u = await A.evaluate(async () => {
    const n = await import('/src/lib/games/builderNet.ts'), r = await import('/src/lib/games/race.ts'), m = await import('/src/lib/games/builder.ts');
    const enc = (x) => new TextEncoder().encode(JSON.stringify(x)), at = [50, 20, 50, 0, 0, 0], d = [0, 0, -1];
    const st = { time: 0.3, day: 2, told: 5, folk: [{ n: 0, x: 50.5, y: 20, z: 50.25, yaw: 1, pitch: 0.5, fly: false, boat: false, out: false, hurt: true, digs: false, hold: 8 }], mobs: [{ id: 7, kind: 'sheep', x: 3, y: 20, z: 4, h: 2, walk: true, awake: false, gift: true, hurt: false, ground: true, hp: 5 }], boats: [{ id: 9, x: -20, z: 160, h: 3 }], shots: [{ x: 1, y: 2, z: 3, mine: true }] };
    const back = n.stateFrom(n.packState(st)), big = n.packState({ ...st, folk: [0, 1, 2, 3].map((q) => ({ ...st.folk[0], n: q })), mobs: Array.from({ length: 90 }, (_, i) => ({ ...st.mobs[0], id: i + 1 })), boats: Array.from({ length: 20 }, (_, i) => ({ ...st.boats[0], id: i + 1 })), shots: Array.from({ length: 30 }, () => st.shots[0]) });
    const edits = new Map([[0, 21], [5, 0], [300, 58], [m.CELLS - 1, 3]]), who = n.wholeFrom(n.wholeOf(edits)), id = 'ab'.repeat(8);
    const pose = { x: 5, y: 20, z: 6, yaw: 1, pitch: 0, h: 0, fly: false, ground: true, boat: false, slot: 3 }, bag = [[8, 5], 0, [90, 1, 40], 0, 0, 0, 0, 0], you = (ch) => n.wordFrom(enc({ k: 'you', y: { hp: 9, food: 8, safe: 0, phase: 0, boat: 0, bag, ...ch } }));
    const inn = (ch) => n.wordFrom(enc({ k: 'in', n: 1, v: 2, seed: 4, isle: [0, 0], mode: 'free', time: 0.1, day: 1, size: 10, sum: 'a'.repeat(64), told: 0, ...ch }));
    return {
      card: !!r.raceFrom({ id, track: 'isle', host: 'u-1:d-1' }) && !r.raceFrom({ id, track: 'isle' }) && !r.raceFrom({ id, track: 'isle', host: 'x y:z' }) && r.raceFrom({ id, track: 'bomber', host: 'u:d' }).host === undefined && r.raceResultFrom('isle')([], [], '') === undefined,
      state: back.folk[0].x === 50.5 && back.folk[0].hurt && back.mobs[0].kind === 'sheep' && back.boats[0].z === 160 && back.shots[0].mine && back.told === 5, small: big.length <= n.MOST && !!n.stateFrom(big),
      bad: [{ time: 2 }, { day: 0 }, { folk: [{ ...st.folk[0], n: 4 }] }, { folk: [st.folk[0], st.folk[0]] }, { folk: [{ ...st.folk[0], x: 400 }] }, { folk: [{ ...st.folk[0], hold: 63 }] }, { mobs: [{ ...st.mobs[0], y: 200 }] }].every((c) => n.stateFrom(n.packState({ ...st, ...c })) === undefined) && n.stateFrom(n.packState(st).slice(0, -1)) === undefined && n.stateFrom(new Uint8Array([2])) === undefined,
      pose: !!n.poseFrom(n.packPose(pose)) && [{ x: NaN }, { y: 500 }, { pitch: 3 }, { slot: 8 }].every((c) => n.poseFrom(n.packPose({ ...pose, ...c })) === undefined),
      whole: who.size === 4 && [...edits].every(([i, k]) => who.get(i) === k) && n.wholeFrom(new Uint8Array(2000001)) === undefined && n.wholeFrom(new Uint8Array([128])) === undefined && n.wholeFrom(new Uint8Array([0, 99])) === undefined && n.wholeFrom(new Uint8Array([255, 255, 255, 255, 1, 3])) === undefined,
      cubes: n.cubesFrom(n.packCubes(3, [256 * 7 + 3])).l[0] === 1795 && n.cubesFrom(n.packCubes(0, [m.CELLS * 256])) === undefined && n.cubesFrom(n.packCubes(0, [256 + 99])) === undefined && n.liesFrom(n.packLies([{ id: 1, k: 63, n: 1, x: 1, y: 1, z: 1 }])) === undefined && !!n.liesFrom(n.packLies([{ id: 1, k: 8, n: 1, x: 1, y: 1, z: 1 }])),
      word: !!you({}) && !!inn({}) && [{ hp: 99 }, { food: -1 }, { bag: [[63, 1]] }, { bag: [[8, 100], 0, 0, 0, 0, 0, 0, 0] }, { bag: [[90, 1], 0, 0, 0, 0, 0, 0, 0] }, { at: [1, 2], h: 0 }].every((c) => !you(c)) && [{ n: 0 }, { v: 3 }, { isle: [9, 0] }, { size: 3e6 }, { sum: 'x' }, { mode: 'x' }].every((c) => !inn(c)) && !n.wordFrom(enc({ k: 'hap', o: { f: 0, s: 99 } })) && !n.wordFrom(enc({ k: 'who', l: [{ n: 0, id: 'a:b' }, { n: 0, id: 'c:d' }], build: true, chests: false })) && !n.wordFrom(enc({ k: 'constructor' })),
      ask: !!n.askFrom(enc({ k: 'dig', at, d, i: 5 })) && [{ k: 'dig', at, d, i: -1 }, { k: 'dig', at, d: [0, 0, 0], i: 1 }, { k: 'use', at: [1, 2, 3], d, f: 1 }, { k: 'shift', a: ['x', 1], b: ['b', 1], n: 1 }, { k: 'throw', at, a: ['b', 0], n: 1e9 }, { k: 'make', r: 'gold' }, { k: 'fell', n: 99 }, { k: 'want', p: 1e9 }, { k: 'toString' }, null, 5].every((x) => !n.askFrom(enc(x))),
    };
  });
  for (const [k, v] of Object.entries(u)) check(`packets, ${k}`, v);
  if (process.argv[2] === 'packets') throw new Error('stop');
  if (process.argv[2] === 'phone') { await duo(); throw new Error('stop'); }

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['ben', 'cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }

  // The owner plays, and opens the island to the group.
  const play = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]'); await p.click('button[name=sub-all]'); await p.click('.apps button[name=app-builder]'); await p.waitForSelector('[data-builder=menu]', { timeout: 30000 }); await p.click('button[name=bu-adventure]'); await p.waitForSelector('[data-builder=play]', { timeout: 60000 }); };
  await play(A); await calm(A);
  const home = await A.evaluate(async () => {
    const m = await import('/src/lib/games/builder.ts'), g = window.__builder.current, X = Math.floor(g.me.x), Y = Math.floor(g.me.y), Z = Math.floor(g.me.z);
    // A flat yard, a chest of the owner with something in it.
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { m.setCell(g.world, X + a, Y - 1, Z + b, 9); for (let c = 0; c < 5; c++) m.setCell(g.world, X + a, Y + c, Z + b, 0); }
    m.setCell(g.world, X + 2, Y, Z, 30); g.chests.set(m.at(X + 2, Y, Z), [{ k: 69, n: 7 }, ...new Array(23).fill(null)]); g.me.x = X + 0.5; g.me.z = Z + 0.5; g.me.y = Y; return [X, Y, Z];
  });
  const [X, Y, Z] = home;
  await tap(A, 'button[name=bu-friends]'); await A.waitForSelector('[data-racestart=isle]'); await shot(A, 'pick'); const opened = await sum(A);
  await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  check('the island is open, and the window says who is here', (await net(A, 'open')) && !!(await A.waitForSelector('[data-bucrowd=open] li[data-folk=owner]', { timeout: 8000 }).catch(() => null)));
  await tap(A, 'button[name=bu-crowd-close]');
  const card = '.card2.race[data-racegame=builder]'; await B.waitForSelector(`${card} button[name=racejoin]`, { timeout: 15000 });
  check('the card tells whose island it is', /invites you to an island/.test(await B.textContent(card)) && (await A.$$(`${card} button[name=racejoin]`)).length === 0); await shot(B, 'card');
  await B.click(`${card} button[name=racejoin]`);
  check('in a group the owner is asked', !!(await A.waitForSelector('[data-buknock] button[name=bu-let-in]', { timeout: 20000 }).catch(() => null)) && (await wait(B, () => !!document.querySelector('[data-buask=waiting]'))));
  await shot(A, 'knock'); await shot(B, 'waiting'); await tap(A, 'button[name=bu-let-in]');
  check('the guest comes in', await net(B, 'play', 60000) && (await wait(B, () => window.__builderSes?.wakes > 0)));
  check('the same island on both devices, cube by cube', await same(A, B));
  await B.evaluate(() => document.querySelector('canvas')?.focus()); await now(B);
  check('each sees the other with the name', (await wait(A, () => window.__builderView.friends.length === 1)) && (await wait(B, () => window.__builderView.friends.length === 1)) && (await A.evaluate(() => window.__builderView.friends[0].name)).startsWith('ben') && (await B.evaluate(() => window.__builderView.friends[0].name)).startsWith('ann'));

  // The guest walks; the owner sees it.
  const put = (p, x, y, z, yaw = 0, pitch = 0) => p.evaluate(async ([x, y, z, yaw, pitch]) => { const m = window.__builder.current.me; for (let n = 0; n < 60; n++) { const l = Math.hypot(x - m.x, z - m.z), t = Math.min(1, 0.4 / (l || 1)); Object.assign(m, { x: m.x + (x - m.x) * t, y, z: m.z + (z - m.z) * t, yaw, pitch, vy: 0, fell: y }); if (t === 1) break; await new Promise((r) => setTimeout(r, 70)); } }, [x, y, z, yaw, pitch]);
  await put(B, X + 0.5, Y, Z + 2.5); await now(B); let q = await guest(A);
  check('where the guest walks, the owner sees', Math.hypot(q.x - X - 0.5, q.z - Z - 2.5) < 0.2);
  // Digs and builds by the window.
  await A.evaluate(() => { const g = [...window.__builderSes.guests.values()][0].q; g.bag[0] = { k: 8, n: 20 }; g.bag[1] = { k: 90, n: 1, w: 45 }; g.bag[2] = { k: 30, n: 1 }; });
  check('the bag comes from the owner\'s device', await wait(B, () => window.__builder.current.bag[0]?.k === 8));
  const cell = (p, x, y, z) => p.evaluate(([x, y, z]) => window.__builder.current.world.cells[x + z * 144 + y * 144 * 144], [x, y, z]);
  await put(B, X + 0.5, Y, Z + 3.5, 0, -0.75); await now(B); await B.evaluate(() => { const S = window.__builderSes, v = window.__builderView, c = document.querySelector('[data-builder] canvas'); S.use(v.ray(c.clientWidth / 2, c.clientHeight / 2), true); });
  const laid = await wait(A, ([X, Y, Z]) => { const w = window.__builder.current.world; for (let z = Z - 1; z <= Z + 3; z++) if (w.cells[X + z * 144 + Y * 144 * 144] === 8) { window.__laid = [X, Y, z]; return true; } return false; }, [X, Y, Z], 6000);
  check('a plank the guest puts down stands on both, and is gone from the bag', laid && (await same(A, B)) && (await wait(B, () => window.__builder.current.bag[0]?.n === 19)));
  await shot(A, 'owner-sees'); await shot(B, 'guest-sees');
  if (laid) {
    const [lx, ly, lz] = await A.evaluate(() => window.__laid); await B.evaluate(([x, y, z]) => { const g = window.__builder.current, m = g.me, dx = x + 0.5 - m.x, dy = y + 0.5 - m.y - 1.52, dz = z + 0.5 - m.z; m.yaw = Math.atan2(-dx, -dz); m.pitch = Math.atan2(dy, Math.hypot(dx, dz)); }, [lx, ly, lz]); await now(B);
    await B.click('button[name=bu-pause]', { timeout: 100 }).catch(() => {}); await B.evaluate(() => document.querySelector('[data-builder] canvas').focus());
    await B.evaluate(() => { window.__d = setInterval(() => { const S = window.__builderSes, g = window.__builder.current, v = window.__builderView, c = document.querySelector('[data-builder] canvas'), d = v.ray(c.clientWidth / 2, c.clientHeight / 2); S.dir = d; }, 50); });
    await B.evaluate(([x, y, z]) => { const S = window.__builderSes, g = window.__builder.current, m = g.me; S.ask({ k: 'dig', at: [m.x, m.y, m.z, m.yaw, m.pitch, g.slot], d: S.dir.map((v) => Math.round(v * 1e4) / 1e4), i: x + z * 144 + y * 144 * 144 }); }, [lx, ly, lz]);
    check('and the guest digs it out again', (await wait(A, ([x, y, z]) => window.__builder.current.world.cells[x + z * 144 + y * 144 * 144] === 0, [lx, ly, lz], 5000)) && (await same(A, B)));
    await B.evaluate(() => clearInterval(window.__d));
  }
  await A.evaluate(async ([X, Y, Z]) => { const m = await import('/src/lib/games/builder.ts'); m.setCell(window.__builder.current.world, X - 2, Y, Z - 3, 14); }, home);
  check('what the owner builds comes to the guest', await wait(B, ([X, Y, Z]) => window.__builder.current.world.cells[X - 2 + (Z - 3) * 144 + Y * 144 * 144] === 14, home));

  // What a guest may not do.
  const before = await sum(A), idx = (x, y, z) => x + z * 144 + y * 144 * 144;
  await put(B, X + 0.5, Y, Z + 0.5, 0, 0); await now(B);
  await wish(B, { k: 'dig', at: 1, d: [0, -1, 0], i: idx(X + 40, Y - 1, Z) }); await wish(B, { k: 'dig', at: [X + 40, Y, Z, 0, 0, 0], d: [0, -1, 0], i: idx(X + 40, Y - 1, Z) }); await now(A);
  check('a cube out of reach is not dug, also not from a place one cannot have reached', (await sum(A)) === before);
  q = await guest(A); check('and the guest stays where they are', Math.hypot(q.x - X - 0.5, q.z - Z - 0.5) < 0.5);
  await B.evaluate(([X, Z]) => { window.__builder.current.me.x = X + 60; }, [X, Z]);
  check('a leap over the island is put right', await wait(B, (X) => Math.abs(window.__builder.current.me.x - X) < 6, X, 6000));
  await wish(B, { k: 'throw', at: 1, a: ['b', 20], n: 5 }); await wish(B, { k: 'make', r: 'pick3' }); await B.evaluate(() => { window.__builder.current.bag[5] = { k: 69, n: 50 }; }); await wish(B, { k: 'shift', a: ['b', 5], b: ['b', 6], n: 50 }); await now(B); await now(B);
  check('things that are not in the bag cannot be used, and the bag is put right', !(await guest(A)).bag.some((v) => v && (v[0] === 69 || v[0] === 93)) && (await B.evaluate(() => window.__builder.current.bag[5] === null && window.__builder.current.bag[6] === null)));
  await put(B, X + 0.5, Y, Z + 0.5, 0, 0); await now(B); const calmSum = await sum(A);
  await B.evaluate(([X, Y, Z]) => { const S = window.__builderSes, g = window.__builder.current, m = g.me; for (let n = 0; n < 60; n++) { const a = n / 60 * 6.283, dx = Math.sin(a) * 0.7, dz = Math.cos(a) * 0.7; S.ask({ k: 'dig', at: [m.x, m.y, m.z, 0, 0, 1], d: [dx, -Math.sqrt(1 - 0.49), dz].map((v) => Math.round(v * 1e4) / 1e4), i: Math.floor(m.x + dx * 2.17) + Math.floor(m.z + dz * 2.17) * 144 + (Y - 1) * 144 * 144 }); } }, home); await now(A);
  const dug = await A.evaluate((s) => { const g = window.__builder.current; let n = 0; const [X, Y, Z] = s; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) if (g.world.cells[X + a + (Z + b) * 144 + (Y - 1) * 144 * 144] !== 9) n++; return n; }, home);
  check('sixty wishes at once dig one cube at most', dug <= 1 && (calmSum !== 0));
  const chest = idx(X + 2, Y, Z); await put(B, X + 0.5, Y, Z + 0.5, -Math.PI / 2, -0.6); await now(B);
  await B.evaluate(() => { window.__boxes = 0; const S = window.__builderSes, w = S.word.bind(S); S.word = (x) => { if (x.k === 'box') window.__boxes++; w(x); }; });
  const toChest = [0.9, -0.42, 0].map((v, _, l) => Math.round(v / Math.hypot(...l) * 1e4) / 1e4);
  await wish(B, { k: 'use', at: 1, d: toChest, f: 1 }); await now(B); await wish(B, { k: 'dig', at: 1, d: toChest, i: chest }); await now(B);
  check('the owner\'s chest stays shut, and nothing of it is told', (await B.evaluate(() => window.__boxes === 0 && !window.__builder.current.chests.size && /belongs to the owner/.test(document.querySelector('[data-bunote]')?.textContent ?? ''))) && (await cell(A, X + 2, Y, Z)) === 30);
  await tap(A, 'button[name=bu-friends]'); await A.waitForSelector('[data-bucrowd]'); await A.check('input[name=bu-may-open]'); await shot(A, 'crowd'); await tap(A, 'button[name=bu-crowd-close]');
  await now(B); await wish(B, { k: 'use', at: 1, d: toChest, f: 1 });
  check('with the switch on it opens', (await wait(B, () => !!document.querySelector('[data-bubag=chest]'))) && (await B.evaluate(() => [...window.__builder.current.chests.values()][0][0]?.n)) === 7); await shot(B, 'chest');
  await tap(B, 'button[name=bu-take-all]'); check('and what is taken out is in one bag only', (await wait(A, () => ![...window.__builder.current.chests.values()].some((c) => c.some((v) => v?.k === 69)))) && (await guest(A)).bag.some((v) => v && v[0] === 69 && v[1] === 7)); await tap(B, 'button[name=bu-bag-close]');
  await tap(A, 'button[name=bu-friends]'); await A.uncheck('input[name=bu-may-build]'); await tap(A, 'button[name=bu-crowd-close]'); await now(B); const shut = await sum(A);
  await wish(B, { k: 'use', at: 1, d: [0, -0.6, -0.8], f: 1 }); await now(B); check('with building switched off nothing changes', (await sum(A)) === shut);
  await tap(A, 'button[name=bu-friends]'); await A.check('input[name=bu-may-build]'); await tap(A, 'button[name=bu-crowd-close]');

  // A third one: only watching at first, then in; words of a guest are not the owner's.
  await C.click(`${card} button[name=racejoin]`); await A.waitForSelector('[data-buknock]', { timeout: 20000 }); await tap(A, 'button[name=bu-let-in]');
  check('three on one island', (await net(C, 'play', 60000)) && (await wait(C, () => window.__builderSes?.wakes > 0)) && (await same(A, C)) && (await wait(B, () => window.__builderView.friends.length === 2)));
  await C.evaluate(async () => { const n = await import('/src/lib/games/builderNet.ts'), l = window.__builderSes.link; for (let i = 0; i < 3; i++) l.send(1, n.packCubes(window.__builderSes.have, [256 * 5000 + 9])); l.send(1, n.pack({ k: 'you', y: { hp: 1, food: 0, safe: 0, phase: 1, boat: 0, bag: new Array(8).fill(null) } })); l.send(1, n.pack({ k: 'bye' })); }); await now(B);
  const twin = await A.evaluate(async ([X, Y, Z]) => { const n = await import('/src/lib/games/builderNet.ts'), S = window.__builderSes, id = `${S.link.me.split(':')[0]}:other`, said = []; const send = S.link.send.bind(S.link); S.link.send = (k, d, to) => { if (to?.[0] === id) said.push(n.wordFrom(d)); else send(k, d, to); }; const h = window.__builder.current.world.told.length, at = [X, Y, Z, 0, 0, 0]; for (const a of [{ k: 'hello' }, { k: 'ready' }, { k: 'want', p: 0 }, { k: 'dig', at, d: [0, -1, 0], i: X + Z * 144 + (Y - 1) * 144 * 144 }]) S.packet(id, 1, n.pack(a)); await new Promise((r) => setTimeout(r, 300)); delete S.link.send; S.link.send = send; return said.length === 1 && said[0].k === 'no' && window.__builder.current.world.told.length === h && !S.guests.has(id); }, home);
  check('the owner\'s second device is no guest and changes nothing', twin);
  const other = await B.evaluate(async () => { const n = await import('/src/lib/games/builderNet.ts'), S = window.__builderSes, u = S.owner.split(':')[0], w = window.__builder.current.world.cells[256 * 5000 >> 8]; S.packet(`${u}:other`, 1, n.packCubes(S.have, [256 * 5000 + 9])); S.packet(`${u}:other`, 1, n.pack({ k: 'bye' })); return S.phase === 'play' && window.__builder.current.world.cells[5000] === w; });
  check('and a guest does not take it for the owner', other);
  check('a guest who speaks as the owner is not believed', (await same(A, B)) && (await B.evaluate(() => window.__builder.current.hp > 1 && window.__builderSes.phase === 'play')));
  await tap(A, 'button[name=bu-friends]'); await A.click('[data-bucrowd] button[name=talk-toggle]'); await A.fill('[data-bucrowd] input[name=talk-text]', 'Welcome!'); await A.click('[data-bucrowd] button[name=talk-send]');
  check('the chat of the game reaches both', (await wait(B, () => window.__builderSes.room.lines.some((l) => l.text === 'Welcome!'))) && (await wait(C, () => window.__builderSes.room.lines.length === 1))); await shot(A, 'crowd-three');

  // Put out: and then the room is flooded.
  await A.click('[data-bucrowd] li[data-folk=in]:has-text("cal") button[name=bu-out]'); check('it is said what putting out means', /may still be able to watch/.test(await A.textContent('[data-busure=out]'))); await shot(A, 'put-out');
  const voice = (p, on) => wait(p, (on) => !!window.__builderSes.room.voice === on, on);
  for (const p of [A, B, C]) await p.evaluate(() => window.__builderSes.room.joinVoice()); const talked = (await voice(A, true)) && (await voice(B, true)) && (await voice(C, true)); check('all three are in the voice call', talked);
  // The put-out device stays in the room, as a changed program could, and floods it.
  await C.evaluate(() => { const r = window.__builderSes.room; window.__keep = r.voice; r.leaveVoice = async () => {}; r.checkVoice = () => true; r.close = () => {}; });
  await C.evaluate(() => { const S = window.__builderSes; S.over = () => {}; }); await tap(A, 'button[name=bu-sure]');
  await wait(A, () => window.__builder.current.folk.length === 1);
  await C.evaluate(() => { const l = window.__builderSes.link, d = new Uint8Array(400).fill(65); window.__f = setInterval(() => { for (let i = 0; i < 40; i++) l.raw(d); l.send(1, new TextEncoder().encode('{"k":"say","text":"spam"}')); }, 20); });
  await tap(A, 'button[name=bu-crowd-close]'); await A.waitForTimeout(2500); await put(B, X - 1.5, Y, Z + 1.5); const t0 = Date.now(); const seen = await wait(A, ([X, , Z]) => { const f = window.__builderView.friends[0]; return f && Math.hypot(f.x - X + 1.5, f.z - Z - 1.5) < 0.4; }, home, 8000);
  await A.evaluate(async ([X, Y, Z]) => { const m = await import('/src/lib/games/builder.ts'); m.setCell(window.__builder.current.world, X - 3, Y, Z - 3, 15); }, home); const built = await wait(B, ([X, Y, Z]) => window.__builder.current.world.cells[X - 3 + (Z - 3) * 144 + Y * 144 * 144] === 15, home, 8000);
  console.log('under the flood:', Date.now() - t0, 'ms'); check('somebody who was put out floods the room, and the others play on', seen && built && (await B.evaluate(() => !window.__builderSes.still)));
  check('putting out ends the voice call for the others', (await voice(A, false)) && (await voice(B, false)));
  if (await C.evaluate(() => window.__keep?.room?.state === 'connected')) { await B.evaluate(() => window.__builderSes.room.joinVoice()); await now(B); check('and nobody goes on the call while they are still in it', (await voice(B, false)) && (await B.evaluate(() => /put out or blocked/.test(window.__builderSes.room.voiceError)))); } else console.log('(the device put out is not on the call any more)');
  check('nothing they write is shown', !(await A.evaluate(() => window.__builderSes.room.lines.some((l) => l.text === 'spam'))) && !(await B.evaluate(() => window.__builderSes.room.lines.some((l) => l.text === 'spam'))));
  await C.evaluate(() => { clearInterval(window.__f); window.__builderSes.link.close(); }); await C.reload(); await C.waitForSelector('.convlist li'); await open(C, GR); await C.click(`${card} button[name=racejoin]`);
  check('and does not come in again', (await wait(C, () => ['gone', 'no', 'out'].includes(document.querySelector('[data-buover]')?.dataset.buover), null, 25000)) && (await A.evaluate(() => window.__builder.current.folk.length)) === 1); await shot(C, 'not-in');

  // Taking back what one did, then the whole island.
  await now(A); await put(B, X + 0.5, Y, Z + 4.5, 0, -0.75); await now(B); const clean = await A.evaluate(async () => { const S = window.__builderSes; for (const m of S.did.values()) m.clear(); return 1; }); const pre = await sum(A);
  await wish(B, { k: 'use', at: 1, d: [0, -0.7071, -0.7071], f: 1 }); await now(A); const mid = await sum(A);
  await tap(A, 'button[name=bu-friends]'); await A.click('[data-bucrowd] li:has-text("ben") button[name=bu-undo]').catch(() => {}); await tap(A, 'button[name=bu-sure]').catch(() => {}); await now(A);
  check('what one guest did is taken back, on both', clean === 1 && mid !== pre && (await sum(A)) === pre && (await same(A, B)));
  // The owner's window goes out of sight.
  await A.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); }); check('a hidden window: the island stands still, and the guest is told', await wait(B, () => !!document.querySelector('[data-bustill]'), null, 8000)); await shot(B, 'still');
  await A.evaluate(() => { delete document.visibilityState; }); check('and goes on after', await wait(B, () => !document.querySelector('[data-bustill]'), null, 8000));
  await tap(A, 'button[name=bu-stop]'); check('closed: the guest is told', await wait(B, () => document.querySelector('[data-buover]')?.dataset.buover === 'gone')); await shot(B, 'closed');
  check('the owner plays on alone', await wait(A, () => window.__builder.current.folk.length === 0 && !document.querySelector('[data-builder]').dataset.net));
  check('the bag of the guest is kept', await A.evaluate(() => window.__builder.current.kin.length === 2 || window.__builder.current.kin.length === 1));
  await tap(A, 'button[name=bu-menu]'); await A.waitForSelector('[data-bubefore]'); await tap(A, 'button[name=bu-restore]'); await shot(A, 'put-back'); await tap(A, 'button[name=bu-restore-yes]'); await A.waitForSelector('[data-builder=play]', { timeout: 60000 });
  check('the island is again as it was before the visit', (await sum(A)) === opened); const again = await A.evaluate(() => { const c = [...window.__builder.current.chests.values()].find((x) => x[0]?.k === 69); return c?.[0].n; }); check('with what lay in its chest', again === 7);
  await tap(B, 'button[name=bu-leave]');

  // A chat of two: no question.
  await duo();
  check('no page had an error', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
} catch (e) { if (e.message === 'stop') check('no page had an error', errors.length === 0); else { console.log('FAILED', e.message.slice(0, 600)); console.log(errors.slice(0, 5)); ok = false; for (const [i, c] of b.contexts().entries()) await shot(c.pages()[0], `fail-${i}`); } }
await b.close(); console.log(ok ? 'TOGETHER OK' : 'TOGETHER FAILED'); process.exit(ok ? 0 : 1);
