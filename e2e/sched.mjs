// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Scheduled calls: plan from the call button's menu, a card with the time in each reader's zone, Going / Can't,
// a calendar file without links, change and cancel by the author, reminders that don't ring, Join at the time.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name} (${Date.now() - s} ms):`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, timezoneId) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, timezoneId, locale: 'en-GB', permissions: ['microphone', 'camera'], acceptDownloads: true })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
// Date and time fields for a moment `min` minutes from now, in the page's own time zone.
const fields = (p, min) => p.evaluate((min) => { const d = new Date(Date.now() + min * 60000); const z = (n) => String(n).padStart(2, '0'); return { date: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, time: `${z(d.getHours())}:${z(d.getMinutes())}`, when: new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()).getTime() }; }, min);
const whenText = (when, timeZone) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short', timeZone }).format(new Date(when));
try {
  const A = await mk(`ca${s}@x.com`, 'Europe/Berlin'), B = await mk(`cb${s}@x.com`, 'Asia/Tokyo');
  const puts = [];
  const seen = [];
  A.on('request', (r) => { if (r.url().includes('/me/wakeups')) seen.push(`${Date.now() - s} ${r.method()}`); if (r.method() === 'PUT' && r.url().endsWith('/me/wakeups')) puts.push(r.postData() ?? ''); });
  A.on('requestfailed', (r) => { if (r.url().includes('/me/wakeups')) seen.push(`${Date.now() - s} failed ${r.method()} ${r.failure()?.errorText}`); });
  A.on('response', (r) => { if (r.url().includes('/me/wakeups')) seen.push(`${Date.now() - s} ${r.status()}`); });
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `cb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `cb${s}`);
  await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');

  // Plan a call for the day after tomorrow
  await A.click('button[title="Voice call"]', { button: 'right' }); await A.click('.callmenu button[name=schedule]');
  await A.waitForSelector('.schedform');
  const far = await fields(A, 2 * 24 * 60 + 30);
  await A.fill('.schedform input[name=date]', far.date); await A.fill('.schedform input[name=time]', far.time);
  await A.click('.schedform button[name=video]'); await A.fill('.schedform input[name=topic]', 'Plans for the weekend');
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/sched-form.png' }).catch(() => {});
  await A.click('.schedform button[name=schedsave]');
  await A.waitForSelector('.msg.mine .schedcard'); await B.waitForSelector('.msg:not(.mine) .schedcard', { timeout: 15000 });
  // The app tells the server the wake-up moments a moment after a change: wait for that before going on, or a quick
  // run would change and cancel the call before anything was ever sent.
  for (let i = 0; i < 40 && !puts.length; i++) await A.waitForTimeout(250);
  const tA = await A.textContent('.schedcard .schedtime'), tB = await B.textContent('.schedcard .schedtime');
  check('the author sees the time in their zone', tA === whenText(far.when, 'Europe/Berlin'));
  check('the other person sees the same moment in their own zone', tB === whenText(far.when, 'Asia/Tokyo') && tA !== tB);
  check('the card shows type and topic', /video call/.test(await B.textContent('.schedcard')) && (await B.textContent('.schedcard .schedtopic')) === 'Plans for the weekend');
  check('no Join yet', !(await B.$('.schedcard button[name=schedjoin]')));
  check('only the author can change or cancel', !!(await A.$('.schedcard button[name=schedchange]')) && !(await B.$('.schedcard button[name=schedchange]')));

  // Going / Can't
  await B.click('.schedcard button[name=going]');
  await A.waitForFunction((n) => document.querySelector('.schedcard .schedwho')?.textContent.includes(`Going: ${n}`), `cb${s}`, { timeout: 15000 });
  check('Going reaches the author', true);
  await B.click('.schedcard button[name=cant]');
  await A.waitForFunction((n) => document.querySelector('.schedcard .schedwho')?.textContent.includes(`Can't: ${n}`), `cb${s}`, { timeout: 15000 });
  check("Can't replaces it", !/Going/.test(await A.textContent('.schedcard .schedwho')));

  // Calendar file
  const [dl] = await Promise.all([B.waitForEvent('download'), B.click('.schedcard button[name=ics]')]);
  const ics = readFileSync(await dl.path(), 'utf8');
  const z = new Date(far.when).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  check('the calendar file has the exact moment in UTC', ics.includes(`DTSTART:${z}`) && ics.includes('BEGIN:VEVENT') && ics.includes('Plans for the weekend'));
  check('the calendar file has no link and no ids of people', !/https?:|URL|ATTENDEE|ORGANIZER|@x\.com/.test(ics));

  // Calls tab: upcoming on top
  await B.click('button[title="Menu"]'); await B.click('.menu button:has-text("Calls")');
  await B.waitForSelector('.group.upcoming .callitem');
  check('Calls lists it under Upcoming', /Plans for the weekend/.test(await B.textContent('.group.upcoming')));
  await B.screenshot({ path: '/mnt/project-files/capetown/redesign/sched-upcoming.png' }).catch(() => {});
  await B.click('.group.upcoming .callitem .grow'); await B.waitForSelector('.schedcard');
  check('tapping it opens the chat at the card', true);

  // The author moves it to 9 minutes from now: answers are asked again, a reminder comes, nothing rings
  await A.click('.schedcard button[name=schedchange]'); await A.waitForSelector('.schedform input[name=date]');
  const soon = await fields(A, 9);
  await A.fill('.schedform input[name=date]', soon.date); await A.fill('.schedform input[name=time]', soon.time);
  await A.click('.schedform button[name=schedsave]');
  await B.waitForFunction((t) => document.querySelector('.schedcard .schedtime')?.textContent === t, whenText(soon.when, 'Asia/Tokyo'), { timeout: 15000 });
  check('a changed time reaches the other person', /changed/.test(await B.textContent('.schedcard .scheduntil')));
  check('a new time clears the old answers', !(await B.$('.schedcard button[name=cant].on')));
  await B.waitForSelector('.schedbar', { timeout: 30000 });
  check('a reminder 10 minutes before', /in 10 minutes/.test(await B.textContent('.schedbar')));
  check('the reminder is one soft chime, not a ring', await B.evaluate(() => { const t = globalThis.__capetownTones; return t.includes('ring-quiet') && !t.includes('ring') && !t.includes('ring-urgent'); }) && !(await B.$('.incoming')));
  await B.screenshot({ path: '/mnt/project-files/capetown/redesign/sched-card.png' }).catch(() => {});
  await B.click('.schedbar button[aria-label="Dismiss"]');

  // 4 minutes before: Join appears and starts the call in this chat
  await A.click('.schedcard button[name=schedchange]'); await A.waitForSelector('.schedform input[name=date]');
  const near = await fields(A, 4);
  await A.fill('.schedform input[name=date]', near.date); await A.fill('.schedform input[name=time]', near.time);
  await A.click('.schedform button[name=schedsave]');
  await B.waitForSelector('.schedcard button[name=schedjoin]', { timeout: 30000 });
  check('Join appears close to the time', true);
  await B.click('.schedcard button[name=schedjoin]');
  await A.waitForSelector('.incoming', { timeout: 20000 });
  check('Join starts the call for the chat', true);
  await B.click('button[title="Hang up"], button[aria-label="Hang up"], .rb button.end'); await A.waitForSelector('.incoming', { state: 'detached', timeout: 20000 });

  // Cancel
  await A.click('.schedcard button[name=schedcancel]');
  await B.waitForSelector('.schedcard.cancelled', { timeout: 15000 });
  check('a cancelled call shows as cancelled, without buttons', !(await B.$('.schedcard button')));
  await B.click('button[title="Menu"]'); await B.click('.menu button:has-text("Calls")'); await B.waitForTimeout(800);
  check('and leaves Upcoming', !(await B.$('.group.upcoming')));

  // What the server is told: moments only
  // The app tells the server a moment after a change, so wait for the last word: an empty list after the cancel.
  for (let i = 0; i < 40 && !(puts.length >= 2 && JSON.parse(puts.at(-1)).times?.length === 0); i++) await A.waitForTimeout(500);
  const bodies = puts.map((x) => JSON.parse(x));
  console.log('wake-up updates sent:', bodies.length);
  if (bodies.length < 2) console.log('wake-up diagnostics:', JSON.stringify(seen), JSON.stringify(await A.evaluate(async () => { const e = globalThis.capetown; return { ls: Object.entries(localStorage).filter(([k]) => /wake/.test(k)), sched: [...e.conversations.values()].map((c) => [c.kind, !!c.hidden, !!c.request, c.sched]), upcoming: (await e.upcomingCalls()).length, later: e.later.length, status: e.status, timer: !!e.schedTimer, wake: !!e.wakeTimer, now: Date.now() }; })));
  check('the server gets only the moments to wake this device', bodies.length >= 2 && bodies.every((x) => Object.keys(x).join() === 'times' && x.times.every((t) => Number.isInteger(t))) && !puts.some((x) => /weekend|video|conv|topic/i.test(x)));
  check('after the cancel no wake-up is left', bodies.at(-1)?.times.length === 0);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/sched-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
