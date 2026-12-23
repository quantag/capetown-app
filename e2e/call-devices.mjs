// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// One account on two devices: an incoming call rings on both and stops on the other once one answers or declines;
// a running call can be moved to the other device and taken back, and the other person sees one tile throughout.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
async function page() {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1000, height: 700 } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${URL}/app`); return p;
}
async function user(email) {
  const p = await page();
  await p.fill('input[type=email]', email); await p.click('text=Sign in');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar', { timeout: 15000 }); return p;
}
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const A = await user(`da${s}@x.com`), B = await user(`db${s}@x.com`);
const gone = (p, sel, ms = 15000) => p.waitForSelector(sel, { state: 'detached', timeout: ms }).then(() => true, () => false);
// What B sees of the other side while the call moves: never nobody, never two.
const watch = (p) => p.evaluate(() => { window.__seen = []; window.__w = setInterval(() => { const n = document.querySelectorAll('.callscreen .avatars .big:not(.ringing), .callscreen .tile.full').length; const two = !!document.querySelector('.callscreen .twodevices'); window.__seen.push(two ? 2 : n); }, 150); });
const watched = (p) => p.evaluate(() => { clearInterval(window.__w); return [...new Set(window.__seen)]; });
try {
  // A and B know each other; A links a second device.
  await B.click('button[title="New chat"]'); await B.fill('.modal input[name=who]', `da${s}@x.com`); await B.click('.modal button:has-text("Start")');
  await B.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `da${s}`);
  await B.fill('.composer textarea', 'hello'); await B.keyboard.press('Enter');
  await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  const A2 = await page();
  await A2.fill('input[type=email]', `da${s}@x.com`); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  await A2.waitForSelector(`.convlist li:has-text("db${s}")`, { timeout: 40000 });

  // Declined on one device: the other stops ringing.
  await B.click('button[title="Voice call"]'); await B.waitForSelector('.callscreen', { timeout: 20000 });
  await A.waitForSelector('.incoming:not(.elsewhere)', { timeout: 20000 }); await A2.waitForSelector('.incoming:not(.elsewhere)', { timeout: 20000 });
  check('an incoming call rings on both devices', true);
  await A.click('.incoming button:has-text("Decline")');
  check('declined on one device, the other stops ringing', await gone(A2, '.incoming:not(.elsewhere)'));
  check('and says where it was declined', (await A2.textContent('.toast').catch(() => '')).includes('Declined on another device'));
  await B.click('.panel button[title="End"]'); await gone(B, '.callscreen');

  // Answered on one device: the other stops ringing and offers to move the call.
  await B.click('button[title="Voice call"]'); await B.waitForSelector('.callscreen', { timeout: 20000 });
  await A.waitForSelector('.incoming:not(.elsewhere)', { timeout: 20000 }); await A2.waitForSelector('.incoming:not(.elsewhere)', { timeout: 20000 });
  await A.click('.incoming button:has-text("Answer")'); await A.waitForSelector('.callscreen', { timeout: 20000 });
  check('answered on one device, the other stops ringing', await gone(A2, '.incoming:not(.elsewhere)'));
  await A2.waitForSelector('.incoming.elsewhere button[name=movehere]', { timeout: 15000 });
  check('the other device says where the call is', /On a call on /.test(await A2.textContent('.incoming.elsewhere')));
  check('it did not join by itself', !(await A2.$('.callscreen')));
  await B.waitForSelector('.callscreen .avatars .big:not(.ringing)', { timeout: 20000 });
  await A.waitForSelector('.sas.ok b', { timeout: 20000 }); await B.waitForSelector('.sas.ok b', { timeout: 20000 });
  const code1 = await B.textContent('.sas.ok b');
  const timer1 = await B.textContent('.callscreen .title span');

  // Move here.
  await watch(B);
    await A2.click('.incoming.elsewhere button[name=movehere]');
  await A2.waitForSelector('.callscreen', { timeout: 30000 });
  check('the old device leaves the call', await gone(A, '.callscreen', 20000));
  await A.waitForSelector('.incoming.elsewhere button[name=takeback]', { timeout: 10000 });
  check('and says where the call went, with Take back', /Call moved to /.test(await A.textContent('.incoming.elsewhere')));
  check('a line in the chat on the old device', await A.waitForSelector('.system:has-text("Call moved to")', { timeout: 10000 }).then(() => true, () => false));
  check('the new device has its microphone on, the camera off', await A2.evaluate(() => !!document.querySelector('.panel button[title="Mute"]')) && !(await A2.$('.callscreen.vid')));
  await A2.waitForTimeout(17000);
  let seen = await watched(B); console.log('  B saw', JSON.stringify(seen));
  check('the other person saw one person throughout (never nobody, never two)', seen.length === 1 && seen[0] === 1);
  check('their call went on', !!(await B.$('.callscreen')) && (await B.textContent('.callscreen .title span')) !== timer1);
  await B.waitForFunction((c) => { const b = document.querySelector('.sas.ok b'); return b && b.textContent !== c; }, code1, { timeout: 30000 });
  const code2 = await B.textContent('.sas.ok b');
  await A2.waitForFunction((c) => document.querySelector('.sas.ok b')?.textContent === c, code2, { timeout: 30000 });
  check('the code was made anew and is the same on both sides', code2 !== code1);
  check('no second device is left in the call', !(await B.$('.twodevices')) && !(await A2.$('.twodevices')));

  // Take back on the first device.
  await A.click('.incoming.elsewhere button[name=takeback]');
  await A.waitForSelector('.callscreen', { timeout: 30000 });
  check('Take back moves the call back', await gone(A2, '.callscreen', 20000));

  // Push from the device in the call: the other one asks first.
  await A.click('button[title="More"]'); await A.click('.sheet button[name=moveaway]');
  await A.click('.movepick .convlist li');
  await A2.waitForSelector('.incoming.elsewhere:has-text("Move the call here?")', { timeout: 20000 });
  check('the chosen device asks and does nothing by itself', !(await A2.$('.callscreen')) && !!(await A.$('.callscreen')));
  await A2.click('.incoming.elsewhere button:has-text("Not now")');
  await A.waitForSelector('.toast:has-text("declined")', { timeout: 15000 });
  check('Not now leaves the call where it is', !!(await A.$('.callscreen')));

  // A second device that joins for a few seconds and leaves again does not stay unseen: it is written down, and
  // when it comes again it is shown from the first moment, to the other person and to the account itself.
  const join = async () => { await A2.click(`.convlist li:has-text("db${s}")`); await A2.click('.chathead button[title="Voice call"], .callbar button:has-text("Join")'); await A2.waitForSelector('.callscreen', { timeout: 30000 }); };
  await join();
  await A2.waitForTimeout(4000);
  check('a device that just joined is not announced in its first seconds', !(await B.$('.callscreen .twodevices')));
  await A2.click('.panel button[title="End"]');
  await B.waitForSelector('.callscreen .twodevices.was', { timeout: 15000 });
  check('it left again without a handover: the call says it was there', /was in this call on 2 devices/.test(await B.textContent('.callscreen .twodevices.was')));
  await A2.waitForSelector('.callscreen', { state: 'detached' });
  await join();
  await B.waitForSelector('.callscreen .twodevices:not(.was)', { timeout: 6000 });
  check('joining again, it is shown at once', /on 2 devices/.test(await B.textContent('.callscreen .twodevices:not(.was)')));
  check('and to the account itself', /You are in this call on 2 devices/.test(await A.textContent('.callscreen .twodevices:not(.was)').catch(() => '')));
  await A2.click('.panel button[title="End"]');
  await B.waitForSelector('.callscreen .twodevices:not(.was)', { state: 'detached', timeout: 15000 });
  check('the call stays with the first device', !!(await A.$('.callscreen')) && !!(await B.$('.callscreen')));
  await B.click('.panel button[title="End"]');
  check('the call ends for the device that has it', await gone(A, '.callscreen', 15000));
  console.log(ok && !errors.length ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n').slice(0, 12).join(' / ').slice(0, 900));
  await A.screenshot({ path: '/tmp/e2e/calldev-a.png' }); await B.screenshot({ path: '/tmp/e2e/calldev-b.png' });
}
console.log('errors:', errors.slice(0, 10));
await browser.close();
