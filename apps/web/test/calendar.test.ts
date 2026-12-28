// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// When events take place, how a day is laid out, and what is taken from another device. Run: npx tsx apps/web/test/calendar.test.ts
process.env.TZ = 'Europe/Berlin';
import { addDays, addMonths, cleanEvent, columns, dayKey, dayStart, linkIn, newer, occurrences, reminders, weekOf, weekStart, type CalEvent } from '../src/lib/calendar/dates';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const T = (s: string) => new Date(s).getTime();
const at = (t: number) => { const d = new Date(t); return `${dayKey(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const id = '11111111-1111-4111-8111-111111111111';
const ev = (x: Partial<CalEvent>): CalEvent => cleanEvent({ id, v: 1, title: 'x', start: 0, end: 0, ...x })!;
const when = (e: CalEvent, a: string, b: string) => occurrences(e, T(a), T(b)).map((o) => at(o.start));

const once = ev({ start: T('2027-03-10T22:00'), end: T('2027-03-11T01:00') });
is('once, seen on its first day', when(once, '2027-03-10T00:00', '2027-03-11T00:00'), ['2027-03-10 22:00']);
is('and on the day it runs into', when(once, '2027-03-11T00:00', '2027-03-12T00:00'), ['2027-03-10 22:00']);
is('not on the day after', when(once, '2027-03-12T00:00', '2027-03-13T00:00'), []);
is('no length, at midnight: only on its own day', [when(ev({ start: T('2027-03-10T00:00'), end: T('2027-03-10T00:00') }), '2027-03-09T00:00', '2027-03-10T00:00'), when(ev({ start: T('2027-03-10T00:00'), end: T('2027-03-10T00:00') }), '2027-03-10T00:00', '2027-03-11T00:00')], [[], ['2027-03-10 00:00']]);

const week = ev({ start: T('2027-03-22T09:00'), end: T('2027-03-22T10:00'), repeat: 'week' });
is('every week keeps 9:00 over the change to summer time', when(week, '2027-03-20T00:00', '2027-04-06T00:00'), ['2027-03-22 09:00', '2027-03-29 09:00', '2027-04-05 09:00']);
is('not before it began', when(week, '2027-01-01T00:00', '2027-03-22T00:00'), []);
is('and years later', when(week, '2032-03-20T00:00', '2032-03-27T00:00').length, 1);
is('a day taken out', when({ ...week, skip: ['2027-03-29'] }, '2027-03-20T00:00', '2027-04-06T00:00'), ['2027-03-22 09:00', '2027-04-05 09:00']);
is('until a day, that day included', when({ ...week, until: '2027-03-29' }, '2027-03-20T00:00', '2027-05-06T00:00'), ['2027-03-22 09:00', '2027-03-29 09:00']);
is('Monday to Friday', when(ev({ start: T('2027-03-25T09:00'), end: T('2027-03-25T09:30'), repeat: 'workdays' }), '2027-03-25T00:00', '2027-03-31T00:00'), ['2027-03-25 09:00', '2027-03-26 09:00', '2027-03-29 09:00', '2027-03-30 09:00']);
const m31 = ev({ start: T('2027-01-31T08:00'), end: T('2027-01-31T09:00'), repeat: 'month' });
is('the 31st of every month', when(m31, '2027-01-01T00:00', '2027-05-01T00:00'), ['2027-01-31 08:00', '2027-02-28 08:00', '2027-03-31 08:00', '2027-04-30 08:00']);
is('29 February every year', when(ev({ day: '2028-02-29', repeat: 'year' }), '2028-01-01T00:00', '2032-12-31T00:00').map((x) => x.slice(0, 10)), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
const trip = ev({ day: '2027-03-27', days: 3 });
is('all day over the change of time ends at midnight', occurrences(trip, T('2027-03-29T12:00'), T('2027-03-30T00:00')).map((o) => at(o.end)), ['2027-03-30 00:00']);
is('every day from inside a long one', when(ev({ start: T('2027-03-01T20:00'), end: T('2027-03-03T06:00'), repeat: 'week' }), '2027-03-10T00:00', '2027-03-10T03:00'), ['2027-03-08 20:00']);

is('a reminder before the start', reminders({ ...week, remind: 10 }, T('2027-03-29T08:00'), T('2027-03-29T09:00')).map((r) => [at(r.at), at(r.of.start)]), [['2027-03-29 08:50', '2027-03-29 09:00']]);
is('9:00 on a day with a change of time', reminders(ev({ day: '2027-03-28', remind: -540 }), T('2027-03-28T00:00'), T('2027-03-29T00:00')).map((r) => at(r.at)), ['2027-03-28 09:00']);
is('18:00 the day before', reminders(ev({ day: '2027-03-29', remind: 360 }), T('2027-03-28T00:00'), T('2027-03-29T00:00')).map((r) => at(r.at)), ['2027-03-28 18:00']);

is('columns', columns([{ start: 0, end: 10 }, { start: 5, end: 15 }, { start: 10, end: 20 }, { start: 30, end: 40 }]), [{ col: 0, of: 2 }, { col: 1, of: 2 }, { col: 0, of: 2 }, { col: 0, of: 1 }]);
is('a month on from the 31st', at(addMonths(T('2027-01-31T00:00'), 1)), '2027-02-28 00:00');
is('a day on over the change of time', at(addDays(T('2027-03-28T00:00'), 1)), '2027-03-29 00:00');
is('weeks', [at(weekOf(T('2027-03-28T15:00'), 1)), at(weekOf(T('2027-03-28T15:00'), 0)), weekStart('de-DE'), weekStart('en-US')], ['2027-03-22 00:00', '2027-03-28 00:00', 1, 0]);

is('a link in a sentence', linkIn('Room 2', 'Join: https://us02web.zoom.us/j/123?pwd=a.')?.href, 'https://us02web.zoom.us/j/123?pwd=a');
is('nothing but web addresses', linkIn('javascript:alert(1)', 'data:text/html,x', 'ftp://x.y'), null);

is('not an event', [null, 5, {}, { id: 'x', v: 1 }, { id, v: 1, start: 'a', end: 1 }, { id, v: 1, start: NaN, end: 1 }, { id, v: Date.now() * 2, start: 1, end: 2 }].map((x) => cleanEvent(x)), Array(7).fill(null));
is('fields of the wrong kind are left out', cleanEvent({ id, v: 2, title: { a: 1 }, start: 5, end: 1, repeat: 'hour', skip: 'x', colour: 99, remind: '1', place: 4, note: [], extra: 1 }), { id, v: 2, title: 'Event', start: 5, end: 5 });
is('no such day', Number.isNaN(dayStart('2027-02-30')), true);
is('a deleted event keeps nothing', cleanEvent({ id, v: 3, title: 'secret', start: 1, end: 2, gone: true }), { id, v: 3, title: '', start: 0, end: 0, gone: true });
const a = ev({ title: 'a' }), b = ev({ title: 'b' });
is('two devices choose the same version', newer(a, b).title === newer(b, a).title, true);
is('a far day of a daily event is found at once', (() => { const t = Date.now(); occurrences(ev({ start: T('1990-01-01T09:00'), end: T('1990-01-01T10:00'), repeat: 'day' }), T('2090-01-01T00:00'), T('2090-01-02T00:00')); return Date.now() - t < 50; })(), true);
console.log(failed ? `${failed} FAILED` : 'PASS');
process.exit(failed ? 1 : 0);
