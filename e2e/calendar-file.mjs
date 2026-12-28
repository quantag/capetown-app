// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Calendar and calendar files (.ics): an invitation as another calendar writes it is opened, with a series on the
// clock of another place, a moved day and a day taken out; the same file again makes no second event, a changed one
// changes it, a cancelling one removes it; one event and the whole calendar are saved as files that read back as
// themselves; a file in a chat offers "Add to Calendar"; a file that is no calendar is refused.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/calendar-file';
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const shot = (p, n) => (process.env.SHOTS_OFF ? null : p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {}));
const page = async (opts) => { const p = await (await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'en-GB', acceptDownloads: true, deviceScaleFactor: 2, ...opts })).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const enter = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const open = async (p) => {
  if (!(await p.isVisible('.toolspage'))) { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  if (!(await p.isVisible('.toolspage'))) await p.click('button[name=folder-productivity]');
  await p.click('button[name=tool-calendar]'); await p.waitForSelector('.calendar[data-ready=true]');
};
const has = (p, title) => p.waitForSelector(`[data-item="${title}"]`, { timeout: 10000 }).then(() => true, () => false);
const count = (p, title) => p.locator(`[data-item="${title}"]`).count();
const z = (n) => String(n).padStart(2, '0');
/** A day some days from now, as 20270310. Always a Tuesday at least a week ahead, so that the days of the week are known. */
const tuesday = (() => { const d = new Date(); d.setDate(d.getDate() + 7 + ((9 - d.getDay()) % 7)); return d; })();
const day = (n) => { const d = new Date(tuesday); d.setDate(d.getDate() + n); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}`; };
const file = (name, lines) => ({ name, mimeType: 'text/calendar', buffer: Buffer.from(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Another calendar//EN', ...lines, 'END:VCALENDAR', ''].join('\r\n')) });
const ev = (...l) => ['BEGIN:VEVENT', ...l, 'END:VEVENT'];
// Every second week on Tuesday and Thursday at 10:00 in New York, one Thursday taken out, the second Tuesday moved.
const series = (title = 'Harbour board') => ev('UID:board-77', `DTSTART;TZID=Eastern Standard Time:${day(0)}T100000`, `DTEND;TZID=Eastern Standard Time:${day(0)}T110000`, 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH', `EXDATE;TZID=Eastern Standard Time:${day(2)}T100000`,
  `SUMMARY:${title}`, 'LOCATION:Pier 4\\, upstairs', 'DESCRIPTION:Bring the tide tables.\\nJoin: https://meet.example/board-77', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', 'END:VALARM');
const moved = ev('UID:board-77', `RECURRENCE-ID;TZID=Eastern Standard Time:${day(14)}T100000`, `DTSTART;TZID=Eastern Standard Time:${day(15)}T120000`, `DTEND;TZID=Eastern Standard Time:${day(15)}T130000`, 'SUMMARY:Harbour board, moved');
const whole = ev('UID:regatta-1', `DTSTART;VALUE=DATE:${day(4)}`, `DTEND;VALUE=DATE:${day(6)}`, 'SUMMARY:Regatta');
const hourly = ev('UID:hourly-1', `DTSTART:${day(1)}T080000`, 'RRULE:FREQ=HOURLY', 'SUMMARY:Check the pumps');
const pick = async (p, f) => { await p.click('button[name=cal-file]'); await p.setInputFiles('input[name=cal-pick]', f); await p.waitForSelector('.calfile[data-ready=true]'); };
const sum = (p) => p.$eval('.icssum', (e) => [e.dataset.new, e.dataset.changed, e.dataset.same, e.dataset.off].join());
try {
  const A = await page({ viewport: { width: 1280, height: 860 } }), B = await page({ viewport: { width: 1100, height: 800 } });
  await enter(A, `anna${s}@x.com`); await enter(B, `ben${s}@x.com`);

  // An invitation from another calendar.
  await open(A); await pick(A, file('invite.ics', [...series(), ...moved, ...whole, ...hourly]));
  check('the window says what the file holds', (await sum(A)) === '4,0,0,0' && (await A.locator('.icslist li[data-ics]').count()) === 4 && !!(await A.$('[data-rough]')));
  check('nothing is in the calendar before the person says so', (await count(A, 'Harbour board')) === 0);
  await shot(A, 'file-open');
  await A.click('button[name=ics-add]'); await A.waitForSelector('.icsdone'); await A.click('button[name=ics-show]'); await A.waitForSelector('.calfile', { state: 'detached' });
  await A.click('button[name=cal-list]');
  check('the events are in the calendar', (await has(A, 'Harbour board')) && (await has(A, 'Regatta')) && (await has(A, 'Harbour board, moved')) && (await has(A, 'Check the pumps')));
  // Tuesdays of weeks 0, 2 (moved away), 4, 6, 8 and Thursdays of weeks 2, 4, 6, 8 (week 0 taken out) within 60 days.
  const times = await A.$$eval('[data-item="Harbour board"] .caltime', (l) => l.map((x) => x.textContent));
  check('the series: every second week on two days, the day taken out and the moved one are not in it', times.length >= 6 && times.length <= 8 && times.every((t) => /^1[56]:00/.test(t)));
  check('the moved day at its new time, on the clock here', /1[78]:00/.test(await A.textContent('[data-item="Harbour board, moved"]')));
  check('a rhythm the calendar does not know is there once', (await count(A, 'Check the pumps')) === 1);
  await A.click('[data-item="Harbour board"] >> nth=0');
  check('the event says how it repeats and where its clock is', /Every 2 weeks on Tue, Thu, on the clock of New York/.test(await A.textContent('.calshow [data-repeat]')));
  check('its place, its reminder and the button of its link', /Pier 4, upstairs/.test(await A.textContent('.calshow')) && /30 min/.test(await A.textContent('.calshow')) && (await A.getAttribute('.calshow [data-callink]', 'href')) === 'https://meet.example/board-77');
  await shot(A, 'file-event');
  // One event as a file for another calendar.
  let [dl] = await Promise.all([A.waitForEvent('download'), A.click('.calshow button[name=ev-file]')]), text = await readFile(await dl.path(), 'utf8');
  check('one event is saved as a file, under the name the other calendar gave it', dl.suggestedFilename() === 'gatecape-event.ics' && text.includes('UID:board-77') && text.includes('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH') && text.includes('BEGIN:VTIMEZONE') && text.includes('TZID:America/New_York') && text.includes('TRIGGER:-PT30M'));
  await A.click('.calshow header button[aria-label=Close]');

  // The same file again, a changed one, one that calls the series off.
  await pick(A, file('invite.ics', [...series(), ...moved, ...whole, ...hourly]));
  check('the same file again: nothing to add', (await sum(A)) === '0,0,4,0' && !(await A.$('button[name=ics-add]')) && /already/.test(await A.textContent('.icssum')));
  await A.click('button[name=ics-close]');
  await pick(A, file('invite.ics', [...series('Harbour board, new room'), ...moved, ...whole, ...hourly]));
  check('a changed file changes one event, and names it as it is now', (await sum(A)) === '0,1,3,0' && !!(await A.$('[data-ics-change="Harbour board"]')));
  await A.click('button[name=ics-add]'); await A.waitForSelector('.icsdone'); await A.click('button[name=ics-close]');
  check('the event has its new name, and there is no second one', (await has(A, 'Harbour board, new room')) && (await count(A, 'Harbour board')) === 0 && (await count(A, 'Regatta')) >= 1);
  // The whole calendar, with an event made here.
  await A.click('button[name=cal-new]'); await A.click('button[name=cal-event]'); await A.fill('input[name=ev-title]', 'Paint the hull'); await A.selectOption('select[name=ev-repeat]', 'month'); await A.click('button[name=ev-save]'); await A.waitForSelector('.calform', { state: 'detached' });
  await A.click('button[name=cal-file]');
  [dl] = await Promise.all([A.waitForEvent('download'), A.click('button[name=cal-save]')]); const all = await readFile(await dl.path());
  text = all.toString('utf8');
  check('the whole calendar is saved as one file', dl.suggestedFilename() === 'gatecape-calendar.ics' && (text.match(/BEGIN:VEVENT/g) ?? []).length === 5 && text.includes('SUMMARY:Paint the hull') && text.includes('TZID:Europe/Berlin'));
  await pick(A, { name: 'gatecape-calendar.ics', mimeType: 'text/calendar', buffer: all });
  check('its own file read back changes nothing', (await sum(A)) === '0,0,5,0');
  await A.click('button[name=ics-close]');
  await pick(A, file('cancel.ics', ['METHOD:CANCEL', ...series()]));
  check('a file that calls the event off says so', (await sum(A)) === '0,0,0,1' && /called off/.test(await A.textContent('.icssum')) && !!(await A.$('[data-ics-off="Harbour board, new room"]')));
  await A.click('button[name=ics-add]'); await A.waitForSelector('.icsdone'); await A.click('button[name=ics-close]'); await A.waitForTimeout(300);
  check('and it is gone, the others stay', (await count(A, 'Harbour board, new room')) === 0 && (await count(A, 'Harbour board, moved')) === 1 && (await count(A, 'Regatta')) >= 1);
  await pick(A, { name: 'notes.ics', mimeType: 'text/calendar', buffer: Buffer.from('<html><script>document.title="x"</script></html>') });
  check('a file that is no calendar is refused', /not a calendar file/.test(await A.textContent('.calfile [role=alert]')) && !(await A.$('button[name=ics-add]')));
  await A.click('button[name=ics-close]'); await A.click('.modal.calendar > header button[aria-label=Close]');

  // A calendar file in a chat.
  await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]');
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `ben${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'the plan for the regatta'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")');
  await A.setInputFiles('.composer input[type=file]', file('regatta.ics', [...whole, ...ev('UID:briefing-1', `DTSTART:${day(3)}T170000Z`, `DTEND:${day(3)}T180000Z`, 'SUMMARY:Skippers briefing')]));
  await A.waitForSelector('.sendfiles'); await A.click('.sendfiles button[name=sendfiles]');
  await B.waitForSelector('.msg .file button[name=ics-open]');
  check('a calendar file in a chat offers Add to Calendar', (await B.textContent('.msg .file button[name=ics-open]')) === 'Add to Calendar');
  await B.click('.msg .file button[name=ics-open]'); await B.waitForSelector('.calfile[data-ready=true]');
  check('it shows what is in the file', (await sum(B)) === '2,0,0,0' && /Skippers briefing/.test(await B.textContent('.icslist')));
  await shot(B, 'file-chat');
  await B.click('button[name=ics-add]'); await B.waitForSelector('.icsdone'); await B.click('button[name=ics-show]');
  await B.waitForSelector('.calendar[data-ready=true]'); await B.click('button[name=cal-list]');
  check('and leads to the calendar with the events in it', (await has(B, 'Skippers briefing')) && (await has(B, 'Regatta')));
  // A file from somebody else that calls an event off removes nothing unless the person ticks it.
  await B.click('.modal.calendar > header button[aria-label=Close]'); await B.click('button[name=folderback]'); await B.click('button[aria-label="Back to chats"]');
  await A.setInputFiles('.composer input[type=file]', file('off.ics', ['METHOD:CANCEL', ...whole])); await A.waitForSelector('.sendfiles'); await A.click('.sendfiles button[name=sendfiles]');
  await B.waitForSelector('.msg .file:has-text("off.ics") button[name=ics-open]'); await B.click('.msg .file:has-text("off.ics") button[name=ics-open]'); await B.waitForSelector('.calfile[data-ready=true]');
  check('calling off is named and not ticked beforehand', (await sum(B)) === '0,0,0,0' && !!(await B.$('[data-ics-off="Regatta"]')) && !(await B.isChecked('input[name=ics-off]')) && !(await B.$('button[name=ics-add]')));
  await B.check('input[name=ics-off]');
  check('ticked, it is offered', (await sum(B)) === '0,0,0,1' && !!(await B.$('button[name=ics-add]')));
  await B.click('button[name=ics-close]');
  // On a phone's width the bar still holds File, New and Close.
  const C = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await enter(C, `cleo${s}@x.com`);
  await C.click('.tabbar button:has-text("Apps")'); await C.click('button[name=folder-productivity]'); await C.click('button[name=tool-calendar]'); await C.waitForSelector('.calendar[data-ready=true]');
  const fits = await C.evaluate(() => ['button[name=cal-file]', 'button[name=cal-new]', '.modal.calendar > header button[aria-label=Close]'].every((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.width > 30 && r.left >= 0 && r.right <= innerWidth; }));
  check('the bar fits a phone', fits); await C.click('button[name=cal-file]'); await C.waitForSelector('button[name=cal-open]'); await shot(C, 'file-phone');
  check('no errors in the pages', errors.length === 0); if (errors.length) console.log(errors.slice(0, 5));
} catch (e) { console.log('FAILED', e.message.split('\n')[0], e.stack.split('\n').find((l) => l.includes('calendar-file.mjs'))); ok = false; }
await b.close();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
