// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Calendar files: what is read from the files of other calendars, what is written, and that a file read twice makes
// no second event. Run: npx tsx apps/web/test/ics.test.ts
process.env.TZ = 'Europe/Berlin';
import { cleanEvent, dayKey, occurrences, reminders, type CalEvent } from '../src/lib/calendar/dates';
import { callOf, isIcs, planIcs, readIcs, writeIcs, type NewEvent } from '../src/lib/calendar/ics';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const T = (s: string) => new Date(s).getTime();
const at = (t: number) => { const d = new Date(t); return `${dayKey(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const keep = (e: NewEvent): CalEvent => cleanEvent({ ...e, v: 5 })!;
const when = (e: NewEvent, a: string, b: string) => occurrences(keep(e), T(a), T(b)).map((o) => at(o.start));
const cal = (...lines: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR', ''].join('\r\n');
const ev = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];
const one = async (...lines: string[]) => (await readIcs(cal(...ev(...lines)))).events[0];

(async () => {
  is('a calendar file by its name or kind', [isIcs('invite.ics'), isIcs('x.ICS'), isIcs('x', 'text/calendar; method=REQUEST'), isIcs('a.txt', 'text/plain')], [true, true, true, false]);
  let threw = ''; try { await readIcs('hello'); } catch (e) { threw = (e as Error).message; }
  is('another file is refused', threw, 'This is not a calendar file.');

  // The plainest event, in UTC, with a folded line and escaped signs.
  let e = await one('UID:a1', 'DTSTART:20270310T090000Z', 'DTEND:20270310T100000Z', 'SUMMARY:Dentist\\, at last', 'LOCATION:Main street 5', 'DESCRIPTION:Bring the card.\\nAnd', '  the papers; all', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', 'END:VALARM');
  is('time in UTC', [at(e.start), at(e.end)], ['2027-03-10 10:00', '2027-03-10 11:00']);
  is('texts', [e.title, e.place, e.note], ['Dentist, at last', 'Main street 5', 'Bring the card.\nAnd the papers; all']);
  is('reminder', e.remind, 15);
  is('keeps its name', e.uid, 'a1');
  is('an id of the calendar\'s own kind', /^[0-9a-f-]{36}$/.test(e.id), true);
  is('the same name gives the same id', (await one('UID:a1', 'DTSTART:20270101T090000Z')).id, e.id);

  // A place's clock: New York at 9:00, every week, seen from Berlin. The clocks change on different days.
  e = await one('UID:ny', 'DTSTART;TZID=America/New_York:20270308T090000', 'DTEND;TZID=America/New_York:20270308T093000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Call');
  is('a series keeps the clock of its place', when(e, '2027-03-01T00:00', '2027-04-06T00:00'), ['2027-03-08 15:00', '2027-03-15 14:00', '2027-03-22 14:00', '2027-03-29 15:00', '2027-04-05 15:00']);
  is('and its place', e.zone, 'America/New_York');
  e = await one('UID:w', 'DTSTART;TZID=W. Europe Standard Time:20270705T140000', 'DURATION:PT45M');
  is('the names Windows gives time zones', [at(e.start), at(e.end)], ['2027-07-05 14:00', '2027-07-05 14:45']);
  // A name nobody knows, described in the file itself: an hour behind Berlin in winter, the same in summer.
  const own = ['BEGIN:VTIMEZONE', 'TZID:My Zone', 'BEGIN:STANDARD', 'DTSTART:16011028T030000', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0000', 'END:STANDARD', 'BEGIN:DAYLIGHT', 'DTSTART:16010325T020000', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3', 'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0200', 'END:DAYLIGHT', 'END:VTIMEZONE'];
  let f = await readIcs(cal(...own, ...ev('UID:z1', 'DTSTART;TZID=My Zone:20270115T120000'), ...ev('UID:z2', 'DTSTART;TZID=My Zone:20270715T120000'), ...ev('UID:z3', 'DTSTART;TZID=My Zone:20270328T120000')));
  is('a time zone described in the file', f.events.map((x) => at(x.start)), ['2027-01-15 13:00', '2027-07-15 12:00', '2027-03-28 12:00']);
  e = await one('UID:fl', 'DTSTART:20270310T090000');
  is('no place: the clock of the device', at(e.start), '2027-03-10 09:00');

  // All day.
  e = await one('UID:d', 'DTSTART;VALUE=DATE:20271224', 'DTEND;VALUE=DATE:20271227', 'SUMMARY:Holidays', 'BEGIN:VALARM', 'TRIGGER:-PT15H', 'ACTION:DISPLAY', 'END:VALARM');
  is('all day, the end not counted', [e.day, e.days], ['2027-12-24', 3]);
  is('its reminder the day before at 9:00', reminders(keep(e), T('2027-12-20T00:00'), T('2027-12-25T00:00')).map((r) => at(r.at)), ['2027-12-23 09:00']);
  e = await one('UID:d1', 'DTSTART;VALUE=DATE:20271224');
  is('one day with no end', e.days, 1);

  // Rhythms.
  const rule = async (start: string, r: string) => { const x = await one('UID:r', `DTSTART:${start}`, `RRULE:${r}`); return x.repeat ? [x.repeat, x.every ?? 1, x.on ?? null, x.nth ?? null, x.until ?? null] : null; };
  is('every day', await rule('20270301T090000', 'FREQ=DAILY'), ['day', 1, null, null, null]);
  is('every third day', await rule('20270301T090000', 'FREQ=DAILY;INTERVAL=3'), ['day', 3, null, null, null]);
  is('Monday to Friday', await rule('20270301T090000', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'), ['workdays', 1, null, null, null]);
  is('every week on its own day', await rule('20270301T090000', 'FREQ=WEEKLY;BYDAY=MO'), ['week', 1, null, null, null]);
  is('Tuesdays and Thursdays, every second week', await rule('20270302T090000', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH'), ['week', 2, [2, 4], null, null]);
  is('the second Tuesday', await rule('20270309T090000', 'FREQ=MONTHLY;BYDAY=2TU'), ['month', 1, null, 2, null]);
  is('the last Friday, said the other way', await rule('20270326T090000', 'FREQ=MONTHLY;BYDAY=FR;BYSETPOS=-1'), ['month', 1, null, -1, null]);
  is('every year', await rule('20270309T090000', 'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=9'), ['year', 1, null, null, null]);
  is('until a moment', await rule('20270301T090000', 'FREQ=DAILY;UNTIL=20270305T080000Z'), ['day', 1, null, null, '2027-03-05']);
  is('five times', await rule('20270301T090000', 'FREQ=WEEKLY;COUNT=5'), ['week', 1, null, null, '2027-03-29']);
  is('ten times on two days a week', await rule('20270302T090000', 'FREQ=WEEKLY;BYDAY=TU,TH;COUNT=10'), ['week', 1, [2, 4], null, '2027-04-01']);
  is('once is no series', await rule('20270301T090000', 'FREQ=DAILY;COUNT=1'), null);
  f = await readIcs(cal(...ev('UID:h', 'DTSTART:20270301T090000', 'RRULE:FREQ=HOURLY'), ...ev('UID:h2', 'DTSTART:20270301T090000', 'RRULE:FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=1')));
  is('a rhythm the calendar does not know: the first day only, and said so', [f.events.length, f.events.some((x) => x.repeat), f.rough], [2, false, 2]);

  e = await one('UID:tt', 'DTSTART:20270302T090000', 'DTEND:20270302T100000', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH');
  is('every second week on two days', when(e, '2027-03-01T00:00', '2027-04-01T00:00'), ['2027-03-02 09:00', '2027-03-04 09:00', '2027-03-16 09:00', '2027-03-18 09:00', '2027-03-30 09:00']);
  e = await one('UID:2tu', 'DTSTART:20270309T090000', 'RRULE:FREQ=MONTHLY;BYDAY=2TU');
  is('the second Tuesday of each month', when(e, '2027-03-01T00:00', '2027-07-01T00:00'), ['2027-03-09 09:00', '2027-04-13 09:00', '2027-05-11 09:00', '2027-06-08 09:00']);
  is('seen from a later month alone', when(e, '2028-02-01T00:00', '2028-03-01T00:00'), ['2028-02-08 09:00']);
  e = await one('UID:lfr', 'DTSTART:20270326T090000', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR');
  is('the last Friday of each month', when(e, '2027-03-01T00:00', '2027-07-01T00:00'), ['2027-03-26 09:00', '2027-04-30 09:00', '2027-05-28 09:00', '2027-06-25 09:00']);

  // Days taken out, a day moved, a day called off.
  const series = ev('UID:s', 'DTSTART;TZID=Europe/Berlin:20270301T090000', 'DTEND;TZID=Europe/Berlin:20270301T100000', 'RRULE:FREQ=WEEKLY', 'EXDATE;TZID=Europe/Berlin:20270308T090000', 'SUMMARY:Team');
  const moved = ev('UID:s', 'RECURRENCE-ID;TZID=Europe/Berlin:20270315T090000', 'DTSTART;TZID=Europe/Berlin:20270316T110000', 'DTEND;TZID=Europe/Berlin:20270316T120000', 'SUMMARY:Team, moved');
  const off = ev('UID:s', 'RECURRENCE-ID;TZID=Europe/Berlin:20270322T090000', 'DTSTART;TZID=Europe/Berlin:20270322T090000', 'STATUS:CANCELLED');
  f = await readIcs(cal(...series, ...moved, ...off));
  const main = f.events.find((x) => x.repeat)!, other = f.events.find((x) => !x.repeat)!;
  is('a day taken out, one moved, one called off', when(main, '2027-03-01T00:00', '2027-04-06T00:00'), ['2027-03-01 09:00', '2027-03-29 09:00', '2027-04-05 09:00']);
  is('the moved day is an event of its own', [f.events.length, other.title, at(other.start)], [2, 'Team, moved', '2027-03-16 11:00']);

  // The same file again: nothing new. A changed file: the event changes. A file that calls it off: it goes.
  const have = f.events.map(keep);
  let plan = planIcs(f, []);
  is('first time: all new', [plan.add.length, plan.change.length, plan.same, plan.drop.length], [2, 0, 0, 0]);
  plan = planIcs(await readIcs(cal(...series, ...moved, ...off)), have);
  is('the same file again: nothing', [plan.add.length, plan.change.length, plan.same, plan.drop.length], [0, 0, 2, 0]);
  plan = planIcs(await readIcs(cal(...series.map((l) => (l.startsWith('SUMMARY') ? 'SUMMARY:Team, new room' : l)), ...moved, ...off)), have.map((x) => ({ ...x, colour: 3 })));
  is('a changed file changes the event, and the colour stays', [plan.add.length, plan.change.map((x) => [x.title, x.colour]), plan.same], [0, [['Team, new room', 3]], 1]);
  plan = planIcs(await readIcs(cal('METHOD:CANCEL', ...series)), have);
  is('called off', [plan.drop, plan.add.length], [[main.id], 0]);
  // An invitation for one changed day, the series known from before.
  f = await readIcs(cal(...ev('UID:s', 'RECURRENCE-ID;TZID=Europe/Berlin:20270405T090000', 'DTSTART;TZID=Europe/Berlin:20270405T150000', 'SUMMARY:Team, later')));
  plan = planIcs(f, have);
  is('one day changed by a later file', [plan.add.map((x) => x.title), plan.change.map((x) => x.skip?.includes('2027-04-05'))], [['Team, later'], [true]]);

  // Writing, and reading our own file back.
  const mine: CalEvent[] = [
    keep({ id: '11111111-1111-4111-8111-111111111111', title: 'Lunch; with, Ann', start: T('2027-03-10T12:00'), end: T('2027-03-10T13:00'), place: 'Café Zürich', note: 'Line one\nLine two', remind: 10 }),
    keep({ id: '22222222-2222-4222-8222-222222222222', title: 'Birthday', start: 0, end: 0, day: '2027-05-31', days: 1, repeat: 'year', remind: -540 }),
    keep({ id: '33333333-3333-4333-8333-333333333333', title: 'Rent', start: T('2027-01-31T08:00'), end: T('2027-01-31T08:10'), repeat: 'month', until: '2027-12-31', skip: ['2027-02-28'] }),
    keep({ id: '44444444-4444-4444-8444-444444444444', title: 'Sport', start: T('2027-03-02T18:00'), end: T('2027-03-02T19:00'), repeat: 'week', on: [2, 4], every: 2 }),
    keep({ id: (await one('UID:ny@example', 'DTSTART:20270101T000000Z')).id, title: 'From a file', start: T('2027-03-08T15:00'), end: T('2027-03-08T15:30'), repeat: 'week', zone: 'America/New_York', uid: 'ny@example' }),
  ];
  const file = writeIcs(mine, { now: T('2027-03-01T00:00'), calls: [{ id: 'm-123456789', when: T('2027-03-11T10:00'), mins: 30, title: 'Call with Ann' }] });
  is('lines of the allowed length', file.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), true);
  is('a place\'s clock is described once', [(file.match(/BEGIN:VTIMEZONE/g) ?? []).length, file.includes('TZID:Europe/Berlin'), file.includes('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU'), file.includes('RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU')], [2, true, true, true]);
  is('the 31st means the last day for others too', file.includes('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20271231T225959Z'), true);
  is('the name from the file is kept', file.includes('UID:ny@example'), true);
  f = await readIcs(file, true);
  const back = f.events.filter((x) => !callOf(x.uid));
  is('a call is known as a call', f.events.filter((x) => callOf(x.uid)).map((x) => [callOf(x.uid), x.title]), [['m-123456789', 'Call with Ann']]);
  plan = planIcs({ ...f, events: back }, mine, true);
  is('our own file read back changes nothing', [plan.add.length, plan.change.map((x) => x.title), plan.same], [0, [], 5]);
  is('and gives the same days', back.map((x) => when(x, '2027-03-01T00:00', '2027-04-01T00:00').length).sort(), mine.map((x) => when(x, '2027-03-01T00:00', '2027-04-01T00:00').length).sort());

  // The same file out of a chat or a letter: it is somebody else's, and reaches no event made here.
  const theirs = await readIcs(file), far = theirs.events.filter((x) => !callOf(x.uid));
  plan = planIcs({ ...theirs, events: far }, mine);
  is('a file from somebody else cannot name an event made here', [far.some((x) => mine.some((m) => m.id === x.id && !m.uid)), plan.change.length, plan.drop.length], [false, 0, 0]);
  const forged = await readIcs(cal('METHOD:CANCEL', ...ev('UID:11111111-1111-4111-8111-111111111111@gatecape', 'DTSTART:20270310T110000Z')));
  is('nor call one off', planIcs(forged, mine).drop, []);
  // Even with its id, an event made here is left alone by a file that is not the person's own.
  plan = planIcs({ events: [{ id: mine[0].id, title: 'Changed by a stranger', start: mine[0].start, end: mine[0].end }], cancelled: [mine[1].id], days: [], rough: 0, lost: 0 }, mine);
  is('an event made here is left as it is', [plan.change.length, plan.drop.length, plan.kept], [0, 0, 2]);
  is('a rhythm from outside is never followed without end', occurrences(keep({ id: mine[0].id, title: 'x', start: T('2000-01-01T00:00'), end: T('2000-01-01T00:01'), repeat: 'day' }), T('2000-01-01T00:00'), T('2200-01-01T00:00')).length, 5000);

  // Nothing in a file is trusted.
  e = await one('UID:x', 'DTSTART:20270310T090000Z', `SUMMARY:${'a'.repeat(500)}`, 'DESCRIPTION:<script>alert(1)</script> javascript:alert(1)', 'URL:javascript:alert(1)', 'RRULE:FREQ=DAILY;INTERVAL=0');
  is('long names are cut, a bad rhythm is none, no address but http', [keep(e).title.length, e.repeat ?? null, e.place], [120, null, '']);
  f = await readIcs(cal(...ev('DTSTART:garbage'), ...ev('UID:ok', 'DTSTART:20270310T090000Z'), 'BEGIN:VTODO', 'UID:t', 'END:VTODO'));
  is('an entry that cannot be read is counted, the rest is taken', [f.events.length, f.lost], [1, 1]);
  e = await one('UID:meet', 'DTSTART:20270310T090000Z', 'X-GOOGLE-CONFERENCE:https://meet.example/abc-defg');
  is('the link of a video meeting', e.place, 'https://meet.example/abc-defg');

  console.log(failed ? `${failed} FAILED` : 'PASS');
  process.exit(failed ? 1 : 0);
})();
