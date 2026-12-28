// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { addDays, addMonths, dayKey, dayStart, REPEATS, type Repeat } from '../calendar/dates';

/**
 * What a task and a list of tasks are, which of them a view shows, and what happens when one is ticked. No storage
 * here (./store.ts) and nothing of the chats.
 *
 * A day (due, My Day) is kept as 2026-12-31 and so stays that date in every time zone; a reminder is a moment.
 */
export type { Repeat };
export interface Step { id: string; t: string; done?: true }
export interface Task {
  id: string;
  /** The newest version wins on all my devices. */
  v: number;
  /** The id of its list; empty for the list "Tasks", which is always there. */
  list: string;
  title: string;
  /** When it was written down. */
  at: number;
  /** When it was ticked. */
  done?: number;
  star?: true;
  /** The day for which it stands in My Day. The next day it is no longer there. */
  myDay?: string;
  due?: string;
  remind?: number;
  /** Ticked, it comes back with the next due day. */
  repeat?: Repeat;
  note?: string;
  steps?: Step[];
  /** Given to the people of a chat: the chat, and the card there (engine.giveTask). A tick there is a tick here. */
  given?: { conv: string; m: string };
  /** Made from a letter that was starred in Mail: the mailbox, the folder, the letter's number there, and who wrote it. */
  mail?: { box: string; folder: string; id: string; from?: string };
  /** Deleted. The rest of it is not kept. */
  gone?: true;
}
export interface TaskList { id: string; v: number; l: true; name: string; at: number; gone?: true }
export type Entry = Task | TaskList;
export const isList = (e: Entry): e is TaskList => (e as TaskList).l === true;

export const TITLE_MAX = 200, NAME_MAX = 60, NOTE_MAX = 4000, STEPS_MAX = 40, ENTRIES_MAX = 5000, LISTS_MAX = 100;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const text = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, max) : '');
const line = (x: unknown, max: number) => text(x, max).replace(/\s+/g, ' ');
const moment = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 8e12;
const day = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(dayStart(x));

/** A task or a list as it may be kept, or null. It can come from another device, so nothing in it is taken on trust. */
export function cleanEntry(x: unknown, now = Date.now()): Entry | null {
  const e = x as (Partial<Task> & Partial<TaskList>) | null;
  if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !ID.test(e.id)) return null;
  // A version from far in the future (a device with a wrong clock) is not taken: nothing later could beat it.
  if (typeof e.v !== 'number' || !Number.isSafeInteger(e.v) || e.v <= 0 || e.v > now + 86_400_000) return null;
  if (e.gone === true) return { id: e.id, v: e.v, list: '', title: '', at: 0, gone: true };
  const at = moment(e.at) ? e.at : e.v;
  if (e.l === true) { const name = line(e.name, NAME_MAX); return name ? { id: e.id, v: e.v, l: true, name, at } : null; }
  const title = line(e.title, TITLE_MAX);
  if (!title) return null;
  const out: Task = { id: e.id, v: e.v, list: typeof e.list === 'string' && ID.test(e.list) ? e.list : '', title, at };
  if (moment(e.done)) out.done = e.done;
  if (e.star === true) out.star = true;
  if (day(e.myDay)) out.myDay = e.myDay;
  if (day(e.due)) out.due = e.due;
  if (moment(e.remind)) out.remind = e.remind;
  if (REPEATS.includes(e.repeat as Repeat) && out.due) out.repeat = e.repeat;
  const note = text(e.note, NOTE_MAX);
  if (note) out.note = note;
  if (Array.isArray(e.steps)) {
    const seen = new Set<string>(), steps: Step[] = [];
    for (const s of e.steps.slice(0, STEPS_MAX)) {
      const t = line(s?.t, TITLE_MAX);
      if (!s || typeof s.id !== 'string' || !ID.test(s.id) || seen.has(s.id) || !t) continue;
      seen.add(s.id); steps.push(s.done === true ? { id: s.id, t, done: true } : { id: s.id, t });
    }
    if (steps.length) out.steps = steps;
  }
  const g = e.given, m = e.mail;
  if (g && typeof g === 'object' && typeof g.conv === 'string' && /^[\w-]{1,80}$/.test(g.conv) && typeof g.m === 'string' && ID.test(g.m)) out.given = { conv: g.conv, m: g.m };
  if (m && typeof m === 'object' && typeof m.box === 'string' && ID.test(m.box) && typeof m.folder === 'string' && m.folder.length > 0 && m.folder.length <= 300 && typeof m.id === 'string' && /^[\x21-\x7e]{1,80}$/.test(m.id)) {
    const from = line(m.from, 200);
    out.mail = { box: m.box, folder: m.folder, id: m.id, ...(from ? { from } : {}) };
  }
  return out;
}

/** The newer of two versions. The same choice on every device, also when both were made in the same millisecond. */
export const newer = (a: Entry, b: Entry): Entry => (a.v !== b.v ? (a.v > b.v ? a : b) : JSON.stringify(a) >= JSON.stringify(b) ? a : b);

/** The due day after `due` in the rhythm, and not before today: an old daily task is not ticked once for every day missed. */
export function nextDue(due: string, repeat: Repeat, today = dayKey(Date.now())): string {
  const start = dayStart(due);
  for (let n = 1; ; n++) {
    const t = repeat === 'month' ? addMonths(start, n) : repeat === 'year' ? addMonths(start, 12 * n) : addDays(start, repeat === 'week' ? 7 * n : n);
    if (repeat === 'workdays' && [0, 6].includes(new Date(t).getDay())) continue;
    if (dayKey(t) >= today || n > 4000) return dayKey(t);
  }
}

/**
 * Ticking a task, or taking the tick away. A repeated one stays open with its next due day (its reminder moves as many
 * days, at the same time on the clock), and a ticked copy of it is left under Completed: `copyId` is that copy's id.
 */
export function tick(t: Task, on: boolean, now = Date.now(), copyId?: string): Omit<Task, 'v'>[] {
  if (!on) { const { done: _d, ...open } = t; return [open]; }
  if (!t.repeat || !t.due || !copyId) return [{ ...t, done: now }];
  const due = nextDue(t.due, t.repeat, dayKey(now)), days = Math.round((dayStart(due) - dayStart(t.due)) / 86_400_000);
  const { repeat: _r, remind: _m, ...rest } = t;
  const again: Omit<Task, 'v'> = { ...t, due, steps: t.steps?.map((s) => ({ id: s.id, t: s.t })) };
  if (t.remind) again.remind = addDays(t.remind, days);
  // What was given in a chat or came from a letter is the one that was done, not the next one.
  delete again.myDay; delete again.given; delete again.mail;
  return [again, { ...rest, id: copyId, done: now, at: t.at }];
}

/** The lists that are always there. Any other view is the id of a list of the person's own. */
export const SMART = ['myday', 'important', 'planned', 'assigned', 'mail', 'tasks'] as const;
export type Smart = (typeof SMART)[number];
export const SMART_NAME: Record<Smart, string> = { myday: 'My Day', important: 'Important', planned: 'Planned', assigned: 'Assigned to me', mail: 'Starred mail', tasks: 'Tasks' };
export const isSmart = (v: string): v is Smart => (SMART as readonly string[]).includes(v);

/** Whether a view shows the task. A ticked one is shown where it lives, and in My Day while its day lasts. */
export function inView(t: Task, view: string, today: string): boolean {
  if (t.gone) return false;
  switch (view) {
    case 'myday': return t.myDay === today;
    case 'important': return !!t.star && !t.done;
    case 'planned': return !!t.due && !t.done;
    // What others gave me are cards in the chats, not tasks of this store (engine.givenTasks).
    case 'assigned': return false;
    case 'mail': return !!t.mail;
    case 'tasks': return t.list === '' && !t.mail;
    default: return t.list === view;
  }
}
export type Sort = 'new' | 'due' | 'star' | 'name';
export const SORT_NAME: Record<Sort, string> = { new: 'Newest first', due: 'Due date', star: 'Importance', name: 'Alphabetically' };
export function sorted(list: Task[], sort: Sort): Task[] {
  const fresh = (a: Task, b: Task) => b.at - a.at || (a.id < b.id ? -1 : 1);
  const by: Record<Sort, (a: Task, b: Task) => number> = {
    new: fresh,
    due: (a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || fresh(a, b),
    star: (a, b) => Number(!!b.star) - Number(!!a.star) || fresh(a, b),
    name: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }) || fresh(a, b),
  };
  return [...list].sort(by[sort]);
}

/** Planned tasks under headings, soonest first. */
export function planned(list: Task[], today: string): { name: string; tasks: Task[] }[] {
  const t0 = dayStart(today), tomorrow = dayKey(addDays(t0, 1)), week = dayKey(addDays(t0, 7));
  const groups: [string, (d: string) => boolean][] = [['Earlier', (d) => d < today], ['Today', (d) => d === today], ['Tomorrow', (d) => d === tomorrow], ['Next seven days', (d) => d > tomorrow && d <= week], ['Later', (d) => d > week]];
  const open = sorted(list.filter((t) => t.due), 'due');
  return groups.map(([name, fits]) => ({ name, tasks: open.filter((t) => fits(t.due!)) })).filter((g) => g.tasks.length);
}

/** A due day in words: Today, Tomorrow, Yesterday, or the date. */
export function dueText(due: string, today: string, lang?: string): string {
  const n = Math.round((dayStart(due) - dayStart(today)) / 86_400_000);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  const d = new Date(dayStart(due));
  return d.toLocaleDateString(lang ?? [], { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() === new Date(dayStart(today)).getFullYear() ? {} : { year: 'numeric' }) });
}
