// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// What a task is, what is taken from another device, which view shows it, and what a tick does. Run: npx tsx apps/web/test/tasks.test.ts
process.env.TZ = 'Europe/Berlin';
import { cleanEntry, dueText, inView, isList, newer, nextDue, planned, sorted, tick, type Task } from '../src/lib/tasks/tasks';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const T = (s: string) => new Date(s).getTime();
const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const now = T('2027-03-10T12:00');
const task = (x: Partial<Task> & Record<string, unknown>): Task => cleanEntry({ id: id(1), v: 1, list: '', title: 'x', at: 5, ...x }, now) as Task;

is('a plain task', task({ title: '  Buy \n milk  ' }), { id: id(1), v: 1, list: '', title: 'Buy milk', at: 5 });
is('no name, no task', cleanEntry({ id: id(1), v: 1, title: '  ' }, now), null);
is('no id of ours, no task', cleanEntry({ id: 'x', v: 1, title: 'a' }, now), null);
is('a version from the future is not taken', cleanEntry({ id: id(1), v: now + 2 * 86_400_000, title: 'a' }, now), null);
is('a deleted one keeps nothing', cleanEntry({ id: id(1), v: 3, title: 'secret', note: 'n', gone: true }, now), { id: id(1), v: 3, list: '', title: '', at: 0, gone: true });
is('nonsense is left out', task({ list: 'nope', due: '2027-02-30', remind: -1, star: 'yes', done: 'x', myDay: 7, repeat: 'hourly', steps: 'a', note: 7 }), { id: id(1), v: 1, list: '', title: 'x', at: 5 });
is('a rhythm needs a due day', task({ repeat: 'week' }).repeat, undefined);
is('with one it is kept', task({ repeat: 'week', due: '2027-03-10' }).repeat, 'week');
is('steps: no doubles, no empty ones, done or not', task({ steps: [{ id: id(2), t: ' a ' }, { id: id(2), t: 'again' }, { id: id(3), t: '' }, { id: id(4), t: 'b', done: true }, null, { id: 'x', t: 'c' }] }).steps, [{ id: id(2), t: 'a' }, { id: id(4), t: 'b', done: true }]);
is('at most 40 steps', task({ steps: Array.from({ length: 60 }, (_, i) => ({ id: id(100 + i), t: 's' })) }).steps!.length, 40);
is('a list', cleanEntry({ id: id(9), v: 2, l: true, name: ' Work ', at: 7, title: 'ignored' }, now), { id: id(9), v: 2, l: true, name: 'Work', at: 7 });
is('a list is a list', isList(cleanEntry({ id: id(9), v: 2, l: true, name: 'Work' }, now)!), true);
is('the newer version wins', newer(task({ v: 2, title: 'b' }), task({ v: 3, title: 'a' })).title, 'a');
is('the same version: the same choice both ways', [newer(task({ title: 'a' }), task({ title: 'b' })).title, newer(task({ title: 'b' }), task({ title: 'a' })).title], ['b', 'b']);

is('every week', nextDue('2027-03-10', 'week', '2027-03-10'), '2027-03-17');
is('every day, not ticked for a month: the next one is today', nextDue('2027-02-01', 'day', '2027-03-10'), '2027-03-10');
is('Monday to Friday, from a Friday', nextDue('2027-03-12', 'workdays', '2027-03-12'), '2027-03-15');
is('the 31st of every month', [nextDue('2027-01-31', 'month', '2027-01-31'), nextDue('2027-01-31', 'month', '2027-03-01')], ['2027-02-28', '2027-03-31']);
is('every year from 29 February', nextDue('2028-02-29', 'year', '2028-02-29'), '2029-02-28');

const again = tick(task({ due: '2027-03-27', repeat: 'day', remind: T('2027-03-27T09:00'), star: true, myDay: '2027-03-27', steps: [{ id: id(2), t: 'a', done: true }] }), true, T('2027-03-27T10:00'), id(7));
is('a repeated task stays open with the next day', [again[0].id, again[0].due, again[0].done, again[0].repeat, again[0].myDay], [id(1), '2027-03-28', undefined, 'day', undefined]);
is('its reminder keeps its time over the change to summer time', new Date(again[0].remind!).getHours(), 9);
is('its steps are open again', again[0].steps, [{ id: id(2), t: 'a' }]);
is('and a ticked copy is left, with no rhythm and no reminder', [again[1].id, again[1].due, again[1].done, again[1].repeat, again[1].remind, again[1].myDay], [id(7), '2027-03-27', T('2027-03-27T10:00'), undefined, undefined, '2027-03-27']);
is('a plain task is just ticked', tick(task({}), true, 99, id(7)), [{ ...task({}), done: 99 }]);
is('and opened again', tick(task({ done: 99 }), false), [task({})]);

const today = '2027-03-10', mine = task({ myDay: today, star: true, due: '2027-03-09' }), old = task({ myDay: '2027-03-09', list: id(9), done: 5, star: true, due: today });
is('My Day is for one day', [inView(mine, 'myday', today), inView(old, 'myday', today)], [true, false]);
is('Important and Planned show what is open', [inView(mine, 'important', today), inView(old, 'important', today), inView(mine, 'planned', today), inView(old, 'planned', today)], [true, false, true, false]);
is('a task is in its list, done or not', [inView(mine, 'tasks', today), inView(old, 'tasks', today), inView(old, id(9), today)], [true, false, true]);
const some = [task({ id: id(1), title: 'b', at: 1, due: '2027-03-12' }), task({ id: id(2), title: 'A', at: 2, star: true }), task({ id: id(3), title: 'c', at: 3, due: '2027-03-09' })];
is('sorted: newest, due, star, name', (['new', 'due', 'star', 'name'] as const).map((k) => sorted(some, k).map((t) => t.title).join('')), ['cAb', 'cbA', 'Acb', 'Abc']);
is('Planned under headings', planned([...some, task({ id: id(4), title: 'd', due: today }), task({ id: id(5), title: 'e', due: '2027-03-11' }), task({ id: id(6), title: 'f', due: '2027-03-17' }), task({ id: id(7), title: 'g', due: '2027-03-18' })], today).map((g) => `${g.name}:${g.tasks.map((t) => t.title).join('')}`), ['Earlier:c', 'Today:d', 'Tomorrow:e', 'Next seven days:bf', 'Later:g']);
is('a day in words', [dueText(today, today), dueText('2027-03-11', today), dueText('2027-03-09', today), dueText('2027-03-20', today, 'en-GB'), dueText('2028-01-05', today, 'en-GB')], ['Today', 'Tomorrow', 'Yesterday', 'Sat 20 Mar', 'Wed, 5 Jan 2028']);

is('given in a chat and from a letter: kept when sound', [task({ given: { conv: 'c-1', m: id(5) } }).given, task({ given: { conv: 'c 1', m: id(5) } }).given, task({ mail: { box: id(6), folder: 'INBOX', id: '41', from: ' Finance \n office ' } }).mail, task({ mail: { box: 'x', folder: 'INBOX', id: '41' } }).mail], [{ conv: 'c-1', m: id(5) }, undefined, { box: id(6), folder: 'INBOX', id: '41', from: 'Finance office' }, undefined]);
is('a task from a letter has its own view', [inView(task({ mail: { box: id(6), folder: 'INBOX', id: '41' } }), 'mail', today), inView(task({ mail: { box: id(6), folder: 'INBOX', id: '41' } }), 'tasks', today), inView(task({}), 'mail', today), inView(task({}), 'assigned', today)], [true, false, false, false]);
const lent = tick(task({ due: today, repeat: 'week', given: { conv: 'c-1', m: id(5) } }), true, now, id(7));
is('a repeated task that was given: the next one is not given yet', [lent[0].given, lent[1].given], [undefined, { conv: 'c-1', m: id(5) }]);

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
