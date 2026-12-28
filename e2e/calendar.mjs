// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the Calendar. A scheduled call comes into the calendar of everyone in the chat by itself, moves and is
// cancelled there; calls planned from the calendar; own events with repeats, reminders and a link; a second device; a phone.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/calendar';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), s = Date.now(), errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
const page = async (opts) => { const p = await (await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'en-GB', permissions: ['microphone', 'camera'], deviceScaleFactor: 2, ...opts })).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); return p; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const enter = async (p, email) => { await signIn(p, email); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const open = async (p, phone) => {
  if (await p.isVisible('.toolspage')) { /* there already */ } else if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  if (!(await p.isVisible('.toolspage'))) await p.click('button[name=folder-productivity]'); await p.click('button[name=tool-calendar]'); await p.waitForSelector('.calendar[data-ready=true]');
};
const shut = (p) => p.click('.modal.calendar > header button[aria-label=Close]');
const field = (days, h = 0, m = 0) => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); d.setDate(d.getDate() + days); const z = (n) => String(n).padStart(2, '0'); return { date: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, time: `${z(h)}:${z(m)}` }; };
const soon = (p, min) => p.evaluate((min) => { const d = new Date(Date.now() + min * 60000), z = (n) => String(n).padStart(2, '0'); return { date: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, time: `${z(d.getHours())}:${z(d.getMinutes())}` }; }, min);
const has = (p, title) => p.waitForSelector(`[data-item="${title}"]`, { timeout: 15000 }).then(() => true, () => false);
const count = (p, title) => p.locator(`[data-item="${title}"]`).count();
const plan = async (p, at, topic, mins = '45') => { await p.fill('.schedform input[name=date]', at.date); await p.fill('.schedform input[name=time]', at.time); await p.selectOption('.schedform select[name=mins]', mins); await p.fill('.schedform input[name=topic]', topic); await p.click('.schedform button[name=schedsave]'); await p.waitForSelector('.schedform', { state: 'detached' }); };
const event = async (p, f) => {
  await p.click('button[name=cal-new]'); await p.click('button[name=cal-event]'); await p.fill('input[name=ev-title]', f.title);
  if (f.allDay) await p.check('input[name=ev-allday]');
  await p.fill('input[name=ev-d1]', f.at.date); if (!f.allDay) { await p.fill('input[name=ev-t1]', f.at.time); if (f.to) await p.fill('input[name=ev-t2]', f.to); }
  if (f.last) await p.fill('input[name=ev-d2]', f.last);
  if (f.repeat) await p.selectOption('select[name=ev-repeat]', f.repeat);
  if (f.remind !== undefined) await p.selectOption('select[name=ev-remind]', String(f.remind));
  if (f.place) await p.fill('input[name=ev-place]', f.place);
  if (f.colour) await p.click(`.calcolours button[title=${f.colour}]`);
  await p.click('button[name=ev-save]'); await p.waitForSelector('.calform', { state: 'detached' });
};
try {
  const A = await page({ viewport: { width: 1280, height: 860 } }), B = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const wakes = []; A.on('request', (r) => { if (r.method() === 'PUT' && r.url().endsWith('/me/wakeups')) wakes.push(r.postData() ?? ''); });
  await enter(A, `anna${s}@x.com`); await enter(B, `ben${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ben${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:has-text("Message request")');

  // A stranger's call stays out of the calendar until the person lets them in.
  await A.click('button[title="Voice call"]', { button: 'right' }); await A.click('.callmenu button[name=schedule]'); await A.waitForSelector('.schedform');
  await A.click('.schedform button[name=video]'); await plan(A, field(1, 14, 30), 'Release plan');
  await A.waitForSelector('.msg.mine .schedcard'); await B.waitForTimeout(1500);
  check('the card says how long', (await A.textContent('.schedcard .schedmins')) === '45 min');
  await open(B, true); await B.click('button[name=cal-list]'); await B.waitForTimeout(500);
  check('nothing from a message request', (await count(B, 'Release plan')) === 0); await shut(B);
  await B.click('.tabbar button:has-text("Chats")'); await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.schedcard'); await B.click('.chathead button[aria-label*="Back"], .chathead .back');

  // It is in both calendars by itself.
  await open(A); check('a scheduled call is in the calendar of who made it', await has(A, 'Release plan'));
  await open(B, true); await B.click('button[name=cal-list]'); check('and of the other person', await has(B, 'Release plan'));
  check('with its time and length', /14:30.*15:15/s.test(await B.textContent('[data-item="Release plan"]')));
  await B.click('[data-item="Release plan"]'); await B.click('.calshow button[name=going]');
  await A.click('[data-item="Release plan"]');
  check('Going from the calendar reaches the author, whose window is open', await A.waitForFunction(() => /Going:/.test(document.querySelector('.calshow .schedwho')?.textContent ?? ''), null, { timeout: 15000 }).then(() => true, () => false));
  await shot(A, 'call-desktop'); await shot(B, 'call-phone');
  await B.click('.calshow header button');

  // Moved, then planned from the calendar.
  await A.click('.calshow button[name=schedchange]'); await plan(A, field(2, 10, 0), 'Release plan', '60');
  check('a moved call moves in the other calendar', await B.waitForFunction(() => /10:00.*11:00/s.test(document.querySelector('[data-item="Release plan"]')?.textContent ?? ''), null, { timeout: 15000 }).then(() => true, () => false));
  await A.click('.calshow header button');
  await A.click('button[name=cal-new]'); await A.click('button[name=cal-call]'); await A.waitForSelector('.calpick li[data-chat]'); await A.fill('input[name=calsearch]', 'ben'); await A.click('.calpick li[data-chat]');
  await A.waitForSelector('.schedform'); check('a call from the calendar begins as video', (await A.getAttribute('.schedform button[name=video]', 'aria-checked')) === 'true');
  await plan(A, field(1, 11, 0), 'Design review', '30');
  check('a call planned in the calendar is there', await has(A, 'Design review')); check('and in the other one', await has(B, 'Design review'));

  // Own events.
  await event(A, { title: 'Team standup', at: field(0, 9, 15), to: '09:30', repeat: 'workdays', colour: 'Green' });
  await event(A, { title: 'Zoom with Lisbon', at: field(1, 11, 15), to: '12:00', place: 'https://us02web.zoom.us/j/123456?pwd=abc', colour: 'Orange' });
  await event(A, { title: 'Trade fair', at: field(3), last: field(5).date, allDay: true, colour: 'Purple' });
  await A.click('button[name=cal-month]');
  await A.click('button[name=cal-on]'); check('the weekday event is in the next month too', (await count(A, 'Team standup')) >= 20); await A.click('button[name=cal-back]');
  await A.waitForTimeout(300); await shot(A, 'month-desktop');
  await A.click(`.calcell[data-day="${field(1).date}"] .calnum`); await A.waitForSelector('.calendar[data-view=day]');
  const boxes = await A.$$eval('.calblock[data-item="Design review"], .calblock[data-item="Zoom with Lisbon"]', (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; }));
  check('two at the same time stand next to each other', boxes.length === 2 && (boxes[0][1] <= boxes[1][0] || boxes[1][1] <= boxes[0][0]) && boxes[0][2] < boxes[1][3] && boxes[1][2] < boxes[0][3]);
  await A.click('button[name=cal-week]'); await A.waitForSelector('.calendar[data-view=week]'); await A.waitForTimeout(300); await shot(A, 'week-desktop');
  await A.click('button[name=cal-day]'); await A.click('.calblock[data-item="Zoom with Lisbon"]');
  check('a link opens in a window of its own', await A.$eval('[data-callink]', (e) => e.href === 'https://us02web.zoom.us/j/123456?pwd=abc' && e.target === '_blank' && /noopener/.test(e.rel) && e.textContent === 'Open us02web.zoom.us')); await shot(A, 'event-desktop');
  await A.click('.calshow header button');
  await A.click('.calcol', { position: { x: 40, y: 20 * 48 + 30 } });
  check('a press on the hours starts there', /20:30/.test(await A.textContent('.calwhat header'))); await shot(A, 'new-desktop'); await A.keyboard.press('Escape');
  check('Escape closes only the small window', !(await A.$('.calwhat')) && !!(await A.$('.modal.calendar')));

  // One day out of a series, then a wrong entry.
  await A.click('button[name=cal-list]'); await A.click('button[name=cal-today]').catch(() => {}); await A.waitForSelector('[data-item="Team standup"]'); const before = await count(A, 'Team standup');
  await A.click('[data-item="Team standup"]'); await A.click('button[name=ev-delete]'); await A.click('button[name=ev-skip]'); await A.waitForSelector('.calshow', { state: 'detached' });
  check('one day of a series is deleted', await A.waitForFunction((n) => document.querySelectorAll('[data-item="Team standup"]').length === n, before - 1, { timeout: 5000 }).then(() => true, () => false));
  await A.click('button[name=cal-new]'); await A.click('button[name=cal-event]'); await A.fill('input[name=ev-title]', 'Wrong'); await A.fill('input[name=ev-t2]', '25:00'); await A.click('button[name=ev-save]');
  check('a time that does not exist is refused', /22:31/.test(await A.textContent('.calform .error'))); await A.click('.calform header button');

  // The other person sees calls only. The server gets moments only.
  await B.click('button[name=cal-list]'); check('own events stay with their owner', (await count(B, 'Team standup')) === 0 && (await count(B, 'Zoom with Lisbon')) === 0);
  const near = await soon(A, 8); await event(A, { title: 'Water the plants', at: near, remind: 10 });
  await A.waitForSelector('.eventbar', { timeout: 30000 }); check('a reminder names the event', /Water the plants/.test(await A.textContent('.eventbar')));
  await A.waitForTimeout(2500); check('the server is told moments and nothing else', wakes.length > 0 && wakes.every((w) => { const o = JSON.parse(w); return Object.keys(o).join() === 'times' && o.times.length <= 40 && o.times.every(Number.isInteger); }) && JSON.parse(wakes.at(-1)).times.length > 5);
  await shut(A); await A.click('.eventbar button[name=eventnote]'); await A.waitForSelector('.modal.calendar'); check('the reminder leads to the calendar', await has(A, 'Water the plants')); await shut(A);

  // Another device of the same person.
  const A2 = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await signIn(A2, `anna${s}@x.com`); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 40000 }); await A2.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  await open(A2, true); check('a new device gets the events', await A2.waitForFunction(() => globalThis.capetown && document.querySelectorAll('.caldots i').length > 5, null, { timeout: 40000 }).then(() => true, () => false));
  await A2.click(`.calcell[data-day="${field(3).date}"]`); check('a tap on a day lists it below', await has(A2, 'Trade fair')); await shot(A2, 'month-phone');
  await A2.click('.calunder [data-item="Trade fair"]'); await A2.click('button[name=ev-edit]'); await shot(A2, 'form-phone'); await A2.fill('input[name=ev-title]', 'Trade fair Berlin'); await A2.click('button[name=ev-save]');
  await open(A); await A.click('button[name=cal-list]'); check('a change comes to the first device', await has(A, 'Trade fair Berlin'));
  await A.click('[data-item="Trade fair Berlin"]'); await A.click('button[name=ev-delete]'); await A.click('button[name=ev-drop]');
  check('a deleted event goes from the other one', await A2.waitForFunction(() => !document.querySelector('[data-item="Trade fair Berlin"]'), null, { timeout: 15000 }).then(() => true, () => false));
  await A2.click('button[name=cal-day]'); await A2.click(`button[name=cal-back]`); await A2.waitForTimeout(300); await shot(A2, 'day-phone'); await A2.click('button[name=cal-list]'); await A2.click('button[name=cal-today]').catch(() => {}); await A2.waitForTimeout(300); await shot(A2, 'list-phone');
  check('nothing runs over the edge of a phone', await A2.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.calendar button')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= 0 && r.right <= innerWidth + 1); })));

  // Join from the calendar, then cancel.
  await A.click('button[name=cal-new]'); await A.click('button[name=cal-call]'); await A.click('.calpick li[data-chat]'); await plan(A, await soon(A, 3), 'Right now', '15');
  check('the call that begins now comes over', await has(B, 'Right now')); await B.click('[data-item="Right now"]'); await B.click('.calshow button[name=schedjoin]');
  await A.waitForSelector('.incoming', { timeout: 20000 }); check('Join in the calendar starts the call', await B.waitForSelector('.callscreen').then(() => true, () => false) && !(await B.$('.modal.calendar')));
  await B.click('button[title="Hang up"], button[aria-label="Hang up"], .rb button.end, .panel button[title=End]'); await A.waitForSelector('.incoming', { state: 'detached' });
  await A.click('[data-item="Design review"]'); await A.click('.calshow button[name=schedcancel]'); await A.waitForSelector('.calshow .schedcard.cancelled'); await A.click('.calshow button[name=cal-chat]');
  check('Open the chat leads to the card', await A.waitForSelector('.messages .schedcard').then(() => true, () => false) && !(await A.$('.modal.calendar')));
  await B.click('.chathead button[aria-label*="Back"], .chathead .back'); await open(B, true); await B.click('button[name=cal-list]'); check('a cancelled call is struck out', await B.waitForSelector('.calrow.off[data-item="Design review"]').then(() => true, () => false));
  await shut(B); await B.click('button[name=folderback]'); await B.click('.tabbar button:has-text("Chats")'); await B.waitForTimeout(200);
  await A.reload(); await A.waitForSelector('.sidebar'); await open(A); check('everything is there after a reload', await has(A, 'Zoom with Lisbon'));

  // The second device is removed, and somebody else signs in there. The page loads itself anew, so nothing
  // of the account before stays in memory.
  await A2.evaluate(() => { window.__samePage = true; const e = globalThis.capetown; return e.scheduleMessage([...e.conversations.values()].find((c) => !c.hidden && !c.saved).id, 'Later from Anna', Date.now() + 86_400_000); });
  await A.evaluate((id) => globalThis.capetown.denyDevice(id), await A2.evaluate(() => globalThis.capetown.session.deviceId));
  await A2.waitForFunction(() => !window.__samePage && globalThis.capetown && !globalThis.capetown.session, null, { timeout: 15000 });
  check('nothing about reminders is left behind', await A2.evaluate(() => !Object.keys(localStorage).some((k) => /schedfired|wakeups/.test(k))));
  if (!(await A2.isVisible('input[type=email]'))) await A2.click('a:has-text("Sign in"), button:has-text("Sign in")');
  await A2.fill('input[type=email]', `eve${s}@x.com`); await A2.click('.devlogin button:has-text("Sign in")'); await A2.click('.welcome button:has-text("Continue")'); await A2.waitForSelector('.tabbar button:has-text("Apps")');
  await open(A2, true); await A2.click('button[name=cal-list]'); await A2.waitForTimeout(500);
  check('the next person on that device finds an empty calendar', (await A2.locator('.calendar [data-item]').count()) === 0);
  check('and no scheduled message of the one before', await A2.evaluate(() => globalThis.capetown.later.length === 0));
  await event(A2, { title: 'Eve only', at: field(1, 10, 0) }); check('and has their own', await has(A2, 'Eve only') && (await A2.locator('.calendar [data-item]').count()) === 1);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 6).join(' | ')); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/calendar-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
