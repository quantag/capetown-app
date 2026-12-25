// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the Pocket Synth. Keys by mouse, by touch and by the computer's keyboard, recording onto the tape and
// Undo, drums, lengths, the mixer, the microphone, sending a track to a chat, and what is kept.
// What a tape is is tested without a browser in apps/web/test/synth.test.ts.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(12_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const tool = async (p, phone) => {
  if (!(await p.isVisible('button[name=tool-synth]'))) {
    if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
    await p.click('button[name=folder-tools]');
  }
  await p.click('button[name=tool-synth]'); await p.waitForSelector('.pxkeys');
};
const notes = (p, lane) => p.locator(`[data-lane="${lane}"] .pxfield i`).count();
const loud = (p) => p.waitForFunction(() => document.querySelector('.pxmeter i').style.width !== '0%' && document.querySelector('.pxmeter i').style.width !== '', null, { timeout: 6000 }).then(() => true, () => false);
try {
  const A = await mk(`sya${s}@x.com`, { viewport: { width: 1280, height: 800 }, permissions: ['microphone'], acceptDownloads: true });
  await tool(A);
  check('it opens with a tune to play', (await A.textContent('.pxname')) === 'Demo');
  await A.click('button[name=px-play]'); check('the tune sounds', await loud(A)); await A.click('button[name=px-stop]');

  // A new tape, played and recorded with the computer's keys.
  await A.click('button[name=synth-tapes]'); await A.click('button[name=tape-new]'); await A.waitForSelector('.pxname:has-text("Tape 1")');
  await A.click('button[name=synth-send]'); check('an empty tape is not sent', (await A.textContent('.pxnote')).includes('nothing on the tape'));
  await A.keyboard.down('a'); await A.waitForTimeout(150);
  check('a key of the computer plays C', await A.isVisible('.pxkeys [data-n="48"].down') && await loud(A));
  await A.keyboard.up('a'); check('and lets go', !(await A.isVisible('.pxkeys .down')));
  await A.keyboard.press('x'); check('x goes an octave up', await A.isVisible('.pxkeys [data-n="83"]')); await A.keyboard.press('z');
  await A.click('button[name=px-rec]');
  await A.waitForTimeout(2300);
  for (const k of ['a', 'd', 'g']) { await A.keyboard.down(k); await A.waitForTimeout(260); await A.keyboard.up(k); await A.waitForTimeout(120); }
  await A.keyboard.press('Space');
  check('Space stops', (await A.getAttribute('.pxdev', 'data-playing')) === null);
  await A.click('button[name=px-tape]'); check('three notes on track 1', await notes(A, 1) === 3);
  await A.click('button[name=synth-undo]'); check('Undo takes the whole recording back', await notes(A, 1) === 0);
  await A.click('button[name=synth-redo]'); check('Redo', await notes(A, 1) === 3);
  await A.click('button[name=px-plus]'); check('twice as long, with a copy', await notes(A, 1) === 6 && await A.locator('.pxcells button').count() === 8);
  await A.click('button[name=px-slot-2]'); check('two bars', await A.locator('.pxcells button').count() === 2);

  // Drums.
  await A.click('button[name=px-drum]'); await A.click('button[name=px-slot-3]'); await A.click('button[name=px-pad-2]');
  for (const i of [4, 12]) await A.click(`[data-step="${i}"]`);
  check('steps of the snare', await A.locator('.pxstep.on').count() === 2 && await A.locator('button[name=px-pad-2] u.on').count() === 2);
  await A.click('button[name=px-plus]'); await A.waitForTimeout(50);
  await A.click('button[name=px-tape]'); await A.click('button[name=px-bar-2]'); await A.click('button[name=px-pick-3]');
  check('bar 2 plays pattern 3', (await A.textContent('button[name=px-bar-2]')) === '3');

  // A knob, by pulling and by key, and the mixer.
  await A.click('button[name=px-synth]'); await A.click('button[name=px-slot-6]');
  const tone = A.locator('[data-knob="1"] [role=slider]'), at = async () => Number(await tone.getAttribute('aria-valuenow'));
  const before = await at(), k = await tone.boundingBox();
  await A.mouse.move(k.x + 40, k.y + 40); await A.mouse.down(); await A.mouse.move(k.x + 40, k.y - 20, { steps: 5 }); await A.mouse.up();
  const after = await at(); check('a knob is turned by pulling up', after > before + 20);
  await A.click('button[name=synth-undo]'); check('one turn is one Undo', await at() === before);
  await A.click('button[name=px-shift]'); check('SHIFT gives four more', (await A.textContent('[data-knob="0"] > span')) === 'ATTACK');
  await A.click('button[name=px-mix]'); await A.click('button[name=px-mute-1]'); check('mute', await A.isVisible('[data-strip="1"].mute')); await A.click('button[name=px-mute-1]');

  // The microphone (a beeping one in the test).
  await A.click('button[name=px-synth]'); await A.click('button[name=px-track-2]'); await A.click('button[name=px-slot-8]');
  await A.click('button[name=px-mic]'); await A.waitForSelector('.pxmic.on'); await A.waitForTimeout(1600); await A.click('button[name=px-mic]');
  await A.waitForSelector('.pxmic:has-text("Record again")'); check('a sound was recorded', !(await A.isVisible('.pxnote.bad')));
  await A.waitForTimeout(700); await A.keyboard.down('k'); check('and plays on the keys', await loud(A)); await A.keyboard.up('k');

  // Sending: to Saved Messages, as sound that plays there. And as a file.
  await A.click('button[name=synth-name]'); await A.fill('input[name=synth-rename]', 'Night bus'); await A.keyboard.press('Enter');
  await A.click('button[name=synth-send]'); await A.waitForSelector('.pxsendto');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('button[name=track-save]')]);
  check('saved as a file', dl.suggestedFilename() === 'Night bus.wav');
  await A.click('.pxsendto li:has-text("Saved Messages")'); await A.click('button[name=track-send]:has-text("Send to")');
  await A.waitForSelector('.pxnote:has-text("Sent to Saved Messages")', { timeout: 20_000 });
  await A.waitForTimeout(700); await A.click('.pxhead [aria-label=Close]');
  await A.reload(); await A.waitForSelector('.sidebar');
  await A.click('.convlist li:has-text("Saved Messages")'); await A.waitForSelector('.voicenote');
  check('the track lies in the chat with its name', (await A.textContent('.messages')).includes('Night bus') && (await A.textContent('.convlist li:has-text("Saved Messages")')).includes('Night bus'));
  await A.click('.voicenote .playbtn'); check('and plays there', await A.waitForSelector('.voicenote [aria-label=Pause]').then(() => true, () => false) && !(await A.textContent('.voicenote')).includes("can't"));

  // What was made is there again after a reload; a tape can be deleted.
  await tool(A); await A.waitForSelector('.pxname:has-text("Night bus")'); await A.click('button[name=px-tape]');
  check('the tape is kept', await notes(A, 1) === 3 && (await A.textContent('button[name=px-bar-2]')) === '3');
  await A.click('button[name=synth-tapes]'); await A.click('button[name=tape-new]'); await A.waitForSelector('.pxname:has-text("Tape 1")');
  await A.click('button[name=synth-tapes]'); await A.click('[aria-label="Delete Night bus"]'); await A.click('button[name=tape-delete]');
  check('a tape is deleted', await A.waitForSelector('[data-tape="Night bus"]', { state: 'detached' }).then(() => true, () => false));

  // A phone: two fingers, and a finger that slides.
  const P = await mk(`syb${s}@x.com`, { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  await tool(P, true);
  const box = async (n) => { const r = await P.locator(`.pxkeys [data-n="${n}"]`).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height * 0.85 }; };
  const cdp = await P.context().newCDPSession(P), touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const c = { ...(await box(60)), id: 1 }, e = { ...(await box(64)), id: 2 }, g = { ...(await box(67)), id: 2 };
  await touch('touchStart', c); await touch('touchStart', c, e); await P.waitForTimeout(80);
  check('two fingers, two keys', await P.locator('.pxkeys .down').count() === 2);
  await touch('touchMove', c, g); await P.waitForTimeout(80);
  check('a sliding finger plays the next key', await P.isVisible('.pxkeys [data-n="67"].down') && !(await P.isVisible('.pxkeys [data-n="64"].down')));
  await touch('touchEnd'); await P.waitForTimeout(80); check('all let go', await P.locator('.pxkeys .down').count() === 0);
  check('nothing hangs over the edge', await P.evaluate(() => { const d = document.querySelector('.pxdev').getBoundingClientRect(); return [...document.querySelectorAll('.pxdev button, .pxkeys, .pxknob')].every((x) => { const r = x.getBoundingClientRect(); return r.right <= d.right + 1 && r.bottom <= innerHeight + 1; }); }));
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 3).join(' ')); ok = false; }
check('no errors in the page', errors.length === 0); if (errors.length) console.log(errors);
await b.close();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
