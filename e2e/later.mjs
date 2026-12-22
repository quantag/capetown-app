// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Scheduled messages: hold Send, choose a time; the message waits on the device and goes out at that time.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const fields = (p, min) => p.evaluate((min) => { const d = new Date(Date.now() + min * 60000); const z = (n) => String(n).padStart(2, '0'); return { date: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, time: `${z(d.getHours())}:${z(d.getMinutes())}` }; }, min);
const schedule = async (p, text, min) => {
  await p.fill('.composer textarea', text); await p.waitForTimeout(100);
  await p.click('button[aria-label="Send"]', { button: 'right' }); await p.click('.sendmenu button[name=sendlater]');
  await p.waitForSelector('.laterform'); const f = await fields(p, min);
  await p.fill('.laterform input[name=date]', f.date); await p.fill('.laterform input[name=time]', f.time);
  await p.click('.laterform button[name=latersave]'); await p.waitForSelector('.laterform', { state: 'detached' });
};
// Moves a waiting message's time (what waiting would do), straight in the device's own list.
const setWhen = (p, text, ms) => p.evaluate(async ({ text, ms }) => { const e = globalThis.capetown; const x = e.later.find((l) => l.text === text); x.when = Date.now() + ms; await e.saveLater(); }, { text, ms });
try {
  const A = await mk(`la${s}@x.com`), B = await mk(`lb${s}@x.com`);
  const puts = [];
  A.on('request', (r) => { if (r.method() !== 'GET') puts.push(`${r.url()} ${r.postData() ?? ''}`); });
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `lb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `lb${s}`);
  await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  await schedule(A, 'Happy birthday, see you at eight', 90);
  check('the field is cleared and the chat shows one scheduled message', (await A.inputValue('.composer textarea')) === '' && /1 scheduled message/.test(await A.textContent('.laterbar')));
  check('it is not in the chat yet, on either side', !(await A.$('.msg .bubble:has-text("Happy birthday")')) && !(await B.$('.msg .bubble:has-text("Happy birthday")')));
  await A.click('.laterbar'); await A.waitForSelector('.laterlist .lateritem');
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/scheduled-messages.png' }).catch(() => {});
  await A.click('.lateritem button[name=laterchange]'); await A.fill('.laterform textarea[name=latertext]', 'Happy birthday, see you at nine'); await A.click('.laterform button[name=latersave]');
  await A.waitForSelector('.lateritem:has-text("see you at nine")');
  check('the text can be changed while it waits', true);
  await A.click('.laterlist button[aria-label="Close"]');
  await A.waitForTimeout(2500);
  check('nothing of it reached the server, only the moment to wake this device', !puts.some((x) => /birthday|nine|eight/.test(x)) && puts.some((x) => /\/me\/wakeups \{"times":\[\d+\]\}/.test(x)));

  // Its time comes
  await setWhen(A, 'Happy birthday, see you at nine', 2000);
  await B.waitForSelector('.msg .bubble:has-text("see you at nine")', { timeout: 40000 });
  check('at its time the message is sent like any other', !!(await A.$('.msg.mine .bubble:has-text("see you at nine")')) && !(await A.$('.laterbar')));
  check('it went out once', (await B.$$('.msg .bubble:has-text("see you at nine")')).length === 1);

  // Send Now and Delete
  await schedule(A, 'Second one', 120); await schedule(A, 'Third one', 180);
  check('several can wait', /2 scheduled messages/.test(await A.textContent('.laterbar')));
  await A.click('.laterbar'); await A.click('.lateritem:has-text("Second one") button[name=laternow]');
  await B.waitForSelector('.msg .bubble:has-text("Second one")', { timeout: 15000 });
  check('Send Now sends it at once', true);
  await A.click('.lateritem:has-text("Third one") button[name=laterdelete]');
  await A.waitForSelector('.laterbar', { state: 'detached' });
  check('Delete drops it unsent', !(await B.$('.msg .bubble:has-text("Third one")')));

  // The app was closed for too long: it is not sent by itself
  await schedule(A, 'Very late one', 60); await setWhen(A, 'Very late one', -13 * 3600 * 1000);
  await A.waitForSelector('.laterbar.missed', { timeout: 40000 });
  check('long overdue: kept, marked, not sent', !(await B.$('.msg .bubble:has-text("Very late one")')));
  // A little late (the app was closed at the time): sent when the app is opened
  await schedule(A, 'A bit late', 60); await setWhen(A, 'A bit late', -10 * 60 * 1000);
  await A.reload(); await A.waitForSelector('.sidebar');
  await B.waitForSelector('.msg .bubble:has-text("A bit late")', { timeout: 40000 });
  check('a little late: sent when the app is opened again', true);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/later-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
