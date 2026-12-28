// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// VR chat: two people of a chat meet in its room, see where the other stands, hear each other, and one shows a
// figure in three dimensions. Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { helper } from './fixtures/kinect-helper.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/vr/';
try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no such folder on this machine */ }
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (name, opts = {}) => {
  const ctx = await b.newContext({ viewport: opts.size ?? { width: 1100, height: 800 }, permissions: ['microphone', 'camera'] });
  // The room is not painted all the time: a machine without a graphics card would be busy with nothing else. A picture is painted when one is taken.
  await ctx.addInitScript(() => { try { localStorage.setItem('capetown.vr.still', '1'); } catch { /* no storage yet */ } });
  if (opts.init) await ctx.addInitScript(opts.init);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return p;
};
const tool = async (p) => {
  await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-vr]');
  // Tools may open on its groups first.
  await p.waitForSelector('button[name=sub-vr], button[name=tool-vr]');
  if (await p.$('button[name=sub-vr]')) await p.click('button[name=sub-vr]');
  await p.click('button[name=tool-vr]'); await p.waitForSelector('.vrchat[data-vr=start]');
};
const vr = (p, key, v, timeout = 25000) => p.waitForFunction(([k, x]) => document.querySelector('.vrchat')?.dataset[k] === x, [key, String(v)], { timeout }).then(() => true, () => false);
const shot = async (p, name) => { await p.evaluate(() => window.__vr?.world.frame(0)).catch(() => {}); await p.screenshot({ path: `${SHOTS}${name}.png` }).catch(() => {}); };
const other = (p) => p.evaluate(() => window.__vr.meeting().people()[0]?.id);
// Turns the person, by dragging as a person does, until somebody is straight ahead.
const face = async (p, id) => {
  const off = () => p.evaluate((i) => { const w = window.__vr.world, e = w.ears(), t = w.whereIs(i); const dx = t[0] - e.at[0], dz = t[2] - e.at[2]; return Math.atan2(e.ahead[0] * dz - e.ahead[2] * dx, e.ahead[0] * dx + e.ahead[2] * dz); }, id);
  const box = await p.locator('.vrroom > canvas').boundingBox(), y = box.y + 120;
  for (let i = 0; i < 4; i++) { const a = await off(); if (Math.abs(a) < 0.05) break; const x0 = box.x + box.width / 2, d = Math.max(-400, Math.min(400, a / 0.0045)); await p.mouse.move(x0, y); await p.mouse.down(); await p.mouse.move(x0 + d, y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(150); }
  return Math.abs(await off()) < 0.1;
};
const where = (p, id) => p.evaluate((i) => window.__vr.world.whereIs(i), id);
try {
  var A = await mk('vra'), B = await mk('vrb');
  const unit = await A.evaluate(async () => {
    const r = await import('/src/lib/vr/pose.ts');
    const p = { at: [1.5, 1.6, -2], turn: [0, 0.6, 0, 0.8], vr: true, left: { at: [1.2, 1.1, -2.2], turn: [0, 0, 0, 1] }, right: { at: [1.8, 1.2, -2.3], turn: [0.5, 0.5, 0.5, 0.5] } };
    const back = r.unpackPose(r.packPose(p)), near = (a, c) => a.every((x, i) => Math.abs(x - c[i]) < 0.001);
    const bare = r.unpackPose(r.packPose({ at: [0, 1.6, 3], turn: [0, 0, 0, 1], vr: false }));
    const bad = (q) => r.unpackPose(r.packPose(q)) === null;
    const word = (x) => r.unpackWord(new TextEncoder().encode(JSON.stringify(x)));
    return {
      round: !!back && near(back.at, p.at) && near(back.turn, p.turn) && back.vr && near(back.left.at, p.left.at) && near(back.right.turn, p.right.turn),
      bare: !!bare && !bare.vr && !bare.left && !bare.right,
      outside: bad({ at: [40, 1.6, 0], turn: [0, 0, 0, 1], vr: false }) && bad({ at: [0, 9, 0], turn: [0, 0, 0, 1], vr: false }) && bad({ at: [0, -1, 0], turn: [0, 0, 0, 1], vr: false }),
      nan: bad({ at: [NaN, 1.6, 0], turn: [0, 0, 0, 1], vr: false }) && bad({ at: [0, 1.6, 0], turn: [0, 0, 0, 0], vr: false }),
      hand: bad({ at: [0, 1.6, 0], turn: [0, 0, 0, 1], vr: true, left: { at: [5, 1.6, 0], turn: [0, 0, 0, 1] } }),
      size: r.unpackPose(new Uint8Array(5)) === null && r.unpackPose(new Uint8Array(200)) === null && r.unpackPose(new Uint8Array(21).fill(255)) === null,
      floor: Math.hypot(...r.onFloor([40, 1.6, 30]).filter((_, i) => i !== 1)) <= r.FLOOR + 0.001 && r.onFloor([0, 9, 0])[1] === r.EYES_MAX,
      word: word({ k: 'figure', on: true, wide: 70, high: 60, near: 0.5, far: 4.5 })?.on === true && word({ k: 'figure', on: false })?.on === false,
      badWord: [{ k: 'figure', on: true }, { k: 'figure', on: true, wide: 500, high: 60, near: 0.5, far: 4.5 }, { k: 'figure', on: true, wide: 70, high: 60, near: 3, far: 1 }, { k: 'figure', on: 1 }, { k: 'x' }, null, 5].every((x) => word(x) === null) && r.unpackWord(new Uint8Array(500).fill(32)) === null,
      grey: r.greyOf(0.5, { near: 0.5, far: 4.5 }) === r.GREY_NEAR && r.greyOf(4.5, { near: 0.5, far: 4.5 }) === r.GREY_FAR && r.greyOf(9, { near: 0.5, far: 4.5 }) === 0 && r.greyOf(0, { near: 0.5, far: 4.5 }) === 0,
    };
  });
  check('a place with head and hands comes back as it was sent', unit.round);
  check('a place without hands is read', unit.bare);
  check('a place outside the room is refused', unit.outside);
  check('numbers that are none, and a turn that is none, are refused', unit.nan);
  check('a hand metres from its head is refused', unit.hand);
  check('packets of a wrong size are refused', unit.size);
  check('a place is kept on the floor', unit.floor);
  check('the word about a figure is read', unit.word);
  check('any other word is refused', unit.badWord);
  check('distances become shades of grey, nothing becomes black', unit.grey);

  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `vrb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead'); await A.fill('.composer textarea', 'see you in the room'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');

  await tool(A);
  check('the chat is offered as a room', await A.$(`.vrchats li[data-chat*="vrb${s}"]`) !== null);
  // The room's program comes late: 3D view cannot be pressed before there is a room to show.
  let letIn; const held = new Promise((r) => { letIn = r; });
  await A.route(/\/lib\/vr\/world\.ts/, async (r) => { await held; await r.continue(); });
  await A.click('button[name=vr-alone]');
  await A.waitForSelector('button[name=vr-pair]');
  const early = await A.isDisabled('button[name=vr-pair]'); letIn();
  check('3D view waits until the room is drawn', early && await A.waitForSelector('button[name=vr-pair]:not([disabled])', { timeout: 15000 }).then(() => true, () => false));
  check('alone: the room opens with nobody to meet', await vr(A, 'vr', 'alone'));
  await A.waitForFunction(() => window.__vr?.world.asFigure('figure'), null, { timeout: 15000 }).catch(() => {});
  await A.waitForFunction(() => !!window.__vr?.world.whereIs('walker'), null, { timeout: 8000 }).catch(() => {});
  check('alone: an example figure stands in the room, and a visitor walks', await A.evaluate(() => window.__vr.world.asFigure('figure') && !!window.__vr.world.whereIs('walker')));
  check('alone: no microphone and no figure of mine', await A.$('button[name=vr-mic]') === null && await A.$('button[name=vr-figure]') === null);
  await A.waitForTimeout(600); await shot(A, 'alone');
  await A.click('button[name=vr-leave]'); await A.waitForSelector('.vrchat[data-vr=start]');

  await A.click(`.vrchats li[data-chat*="vrb${s}"]`);
  check('A is in the room', await vr(A, 'vr', 'room'));
  check('A is alone there and is told so', await vr(A, 'people', 0) && (await A.textContent('.vrnote')).includes('Nobody else'));
  check('A\'s microphone is on', await vr(A, 'mic', 'on'));
  await tool(B); await B.click(`.vrchats li[data-chat*="vra${s}"]`);
  check('B is in the room', await vr(B, 'vr', 'room'));
  check('each sees one other person', await vr(A, 'people', 1) && await vr(B, 'people', 1));
  const a = await other(B), bId = await other(A);
  await B.waitForFunction((i) => !!window.__vr?.world.whereIs(i), a, { timeout: 10000 }).catch(() => {});
  const at0 = await where(B, a), mine = await A.evaluate(() => window.__vr.world.mine().at);
  check('B sees A where A stands', !!at0 && Math.hypot(at0[0] - mine[0], at0[2] - mine[2]) < 0.2);
  await A.click('.vrroom canvas'); await A.keyboard.down('w'); await A.waitForTimeout(700); await A.keyboard.up('w'); await A.waitForTimeout(600);
  const at1 = await where(B, a), mine1 = await A.evaluate(() => window.__vr.world.mine().at);
  check('A walks, and B sees A move', Math.hypot(mine1[0] - mine[0], mine1[2] - mine[2]) > 0.5 && Math.hypot(at1[0] - mine1[0], at1[2] - mine1[2]) < 0.3);
  await A.keyboard.down('w'); await A.waitForTimeout(2600); await A.keyboard.up('w');
  check('walking on, A is stopped by the table and stays on the floor', await A.evaluate(() => { const p = window.__vr.world.mine().at, r = Math.hypot(p[0], p[2]); return r >= 1.29 && r <= 7.51; }));

  // The line is sealed: what is not sealed for this room is dropped.
  const before = await B.evaluate(() => window.__vr.meeting().link.stats.refused);
  await A.evaluate(async () => { const l = window.__vr.meeting().link; await l.raw(new Uint8Array(80).fill(7)); await l.raw(l.stats.last); });
  await B.waitForFunction((n) => window.__vr.meeting().link.stats.refused >= n + 2, before, { timeout: 8000 }).catch(() => {});
  check('a packet that is not sealed, and one sent twice, are dropped', await B.evaluate((n) => window.__vr.meeting().link.stats.refused >= n + 2, before));
  check('the call of the room is encrypted end to end', await A.evaluate(() => window.__vr.meeting().room.isE2EEEnabled) && await B.evaluate(() => window.__vr.meeting().room.isE2EEEnabled));
  check('B hears A (a voice arrived)', await B.waitForFunction(() => [...window.__vr.meeting().room.remoteParticipants.values()].some((p) => [...p.audioTrackPublications.values()].some((t) => t.isSubscribed)), null, { timeout: 15000 }).then(() => true, () => false));

  await B.click('button[name=vr-mic]');
  check('B mutes', await vr(B, 'mic', 'off'));
  await B.click('button[name=vr-mic]');
  check('B speaks again', await vr(B, 'mic', 'on'));

  // B shows a figure in three dimensions: its picture travels as a video of the room's call.
  await B.click('button[name=vr-figure]'); await B.click('.vrpanel input[value=example]');
  check('B shows the example figure', await vr(B, 'figure', 'example'));
  check('B sees what is sent', await B.$('.vrpreview canvas') !== null);
  check('A sees B as a figure in three dimensions', await A.waitForFunction((i) => window.__vr?.world.asFigure(i), bId, { timeout: 40000 }).then(() => true, () => false));
  check('A has no headset and is told that 3D view shows B with depth', await A.waitForFunction((n) => { const t = document.querySelector('[data-say]')?.textContent ?? ''; return t.includes('3D view') && t.includes(n); }, `vrb${s}`, { timeout: 8000 }).then(() => true, () => false));
  check('dragging turns A towards B', await face(A, bId));
  await A.waitForTimeout(1500); await shot(A, 'figure'); await shot(B, 'panel');
  await B.click('.vrpanel input[value=camera]');
  check('B shows the camera cut-out instead', await vr(B, 'figure', 'camera', 40000));
  check('A still sees a figure', await A.waitForFunction((i) => window.__vr?.world.asFigure(i), bId, { timeout: 40000 }).then(() => true, () => false));
  // A Kinect, through the program on the same computer (played by e2e/fixtures/kinect-helper.mjs; VR_HELPER=running: the real one is up).
  await B.click('.vrpanel input[value=kinect]');
  check('no Kinect program: said in words, and the small figure stays', await B.waitForFunction(() => document.querySelector('[data-say]')?.textContent.includes('GateCape Kinect does not answer'), null, { timeout: 12000 }).then(() => true, () => false) === (process.env.VR_HELPER !== 'running') && (process.env.VR_HELPER === 'running' || await vr(B, 'figure', 'none')));
  check('the program can be downloaded from there', (await B.getAttribute('[data-kinect-get]', 'href')).endsWith('GateCape-Kinect.zip'));
  const kinect = process.env.VR_HELPER === 'running' ? null : await helper([URL]);
  if (kinect) await B.click('.vrpanel label.vropt:first-of-type input').then(() => B.click('.vrpanel input[value=kinect]'));
  check('B shows the Kinect figure', await vr(B, 'figure', 'kinect', 40000));
  check('A sees it, standing on the floor at its true height', await A.waitForFunction((i) => { const w = window.__vr?.world; return !!w && w.asFigure(i) && w.floorOf(i) > 1 && w.floorOf(i) < 1.2; }, bId, { timeout: 20000 }).then(() => true, () => false));
  const sent = await B.evaluate(() => { const c = document.querySelector('.vrpreview canvas'), x = c.getContext('2d'), px = (u, v) => [...x.getImageData(Math.round(u * c.width), Math.round(v * c.height), 1, 1).data]; return { body: px(0.25, 0.5), depth: px(0.75, 0.5), cornerColour: px(0.02, 0.05), cornerDepth: px(0.52, 0.05) }; });
  check('what is sent: the person in colours and greys, and nothing around them', sent.body[2] > 80 && sent.depth[0] > 100 && sent.depth[0] === sent.depth[1] && sent.cornerColour.slice(0, 3).every((v) => v < 12) && sent.cornerDepth.slice(0, 3).every((v) => v < 12));
  await face(B, a); await face(A, bId); await A.waitForTimeout(1500); await shot(A, 'kinect');
  if (kinect) { check('the program was asked once by the messenger', kinect.seen.served === 1); await kinect.close(); }
  await B.click('.vrpanel label.vropt:first-of-type input');
  check('B takes the figure back', await vr(B, 'figure', 'none'));
  check('A sees the small figure again', await A.waitForFunction((i) => !window.__vr?.world.asFigure(i), bId, { timeout: 15000 }).then(() => true, () => false));

  await A.click('button[name=vr-people]');
  check('the list names the other person', (await A.textContent('.vrpanel[data-panel=people]')).includes(`vrb${s}`));
  await A.click('button[name=vr-invite]');
  check('the chat is told once', await A.waitForFunction(() => document.querySelector('[data-say]')?.textContent.includes('was told'), null, { timeout: 8000 }).then(() => true, () => false) && await A.$eval('button[name=vr-invite]', (e) => e.disabled));
  check('no headset here: the room says so', await A.$('[data-noxr]') !== null && await A.$('button[name=vr-enter]') === null);

  // Two pictures side by side: one for each eye, and they change places for crossed eyes.
  await A.click('button[name=vr-pair]');
  check('3D view: the window shows two pictures', await A.waitForSelector('.vrchat[data-pair=apart] button[name=vr-pair-off]').then(() => true, () => false) && await A.$('[data-pair-hint]') !== null);
  await A.waitForTimeout(300);
  const eyes = await A.evaluate(() => {
    const w = window.__vr.world, c = document.querySelector('.vrroom > canvas'), k = c.width / c.clientWidth, W = 240, H = 300;
    const take = (way) => { w.pair(way, W); w.frame(0); const o = document.createElement('canvas'); o.width = c.clientWidth; o.height = c.clientHeight; const x = o.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, c.width / k, c.height / k); const l = Math.round(o.width / 2) - W, t = Math.round((o.height - H) / 2); return { left: x.getImageData(l, t, W, H).data, right: x.getImageData(l + W, t, W, H).data, out: [...x.getImageData(l - 20, t + 100, 1, 1).data].slice(0, 3), dots: [0, 1].map((i) => x.getImageData(l + W * (i + 0.5), t - 12, 1, 1).data[0]) }; };
    const off = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]); return s / (a.length / 4); };
    const a = take('apart'), x = take('cross'); w.pair('apart', W);
    return { differ: off(a.left, a.right), swapped: off(a.left, x.right) + off(a.right, x.left), out: a.out, dots: a.dots };
  });
  check('each eye has a picture of its own, and for crossed eyes they change places', eyes.differ > 1 && eyes.swapped < eyes.differ / 2);
  check('around them it is dark, and a dot stands over each', eyes.out.every((v) => v < 8) && eyes.dots.every((v) => v > 200));
  console.log('   ', JSON.stringify(eyes));
  await shot(A, 'pair');
  await A.click('button[name=vr-pair-cross]'); await vr(A, 'pair', 'cross');
  check('crossed eyes are remembered', await A.evaluate(() => localStorage.getItem('capetown.vr.pair')) === 'cross');
  await A.click('button[name=vr-pair-apart]');
  check('relaxed eyes again', await vr(A, 'pair', 'apart') && await A.evaluate(() => localStorage.getItem('capetown.vr.pair')) === null);
  await A.click('button[name=vr-pair-off]');
  check('back to one picture, still in the room', await vr(A, 'pair', 'none') && await vr(A, 'people', 1) && await A.isVisible('.vrchat > header'));

  await B.click('button[name=vr-leave]');
  check('B left: A is alone again', await vr(A, 'people', 0));
  check('B is back at the start', await B.$('.vrchat[data-vr=start]') !== null);
  await A.click('.vrchat header button[aria-label=Close]');
  check('closing the window leaves the room', await A.$('.vrchat') === null);
  await B.click('.vrchat header button[aria-label=Close]');
  check('the invitation is an ordinary message in the chat', await B.waitForFunction(() => [...document.querySelectorAll('.bubble')].some((x) => x.textContent.includes('VR room') && x.textContent.includes('/apps/tools/vr/')), null, { timeout: 10000 }).then(() => true, () => false));

  // A device with a headset: the button is there (the headset itself is played by a stand-in that offers the view).
  var C = await mk('vrc', { init: () => { Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async (m) => m === 'immersive-vr', requestSession: async () => { throw new Error('no headset in this test'); }, addEventListener() {}, removeEventListener() {} }, configurable: true }); } });
  await tool(C); await C.click('button[name=vr-alone]'); await vr(C, 'vr', 'alone');
  check('with a headset: "Enter VR" is offered', await C.waitForSelector('button[name=vr-enter]', { timeout: 10000 }).then(() => true, () => false) && await C.$('button[name=vr-enter-ar]') === null && await C.$('button[name=vr-pair]') === null);
  await C.click('button[name=vr-enter]');
  check('a headset that does not start is said in words', await C.waitForFunction(() => document.querySelector('[data-say]')?.textContent.includes('did not start'), null, { timeout: 8000 }).then(() => true, () => false));
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
await b.close();
if (!ok) { console.log('FAIL'); process.exit(1); }
console.log('PASS');
