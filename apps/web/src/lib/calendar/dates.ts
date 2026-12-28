// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What an event of the person's own calendar is, when it takes place, and how a day is laid out. No storage and no
 * chats here: the calls in the calendar are the scheduled calls of the chats (engine.scheduledCalls).
 *
 * Days are always counted on the device's own calendar, never by adding 24 hours: a day with a change to summer time
 * has 23. A repeated event keeps its time on the clock.
 */
export type Repeat = 'day' | 'workdays' | 'week' | 'month' | 'year';
export const REPEATS: Repeat[] = ['day', 'workdays', 'week', 'month', 'year'];
export interface CalEvent {
  id: string;
  /** The newest version of an event wins on all my devices. */
  v: number;
  title: string;
  /** Moments. For an all-day event only `day` and `days` count. */
  start: number;
  end: number;
  /** All day: the first day as 2026-12-31, so it stays on that date in every time zone, and how many days. */
  day?: string;
  days?: number;
  place?: string;
  note?: string;
  repeat?: Repeat;
  /** The last day on which it repeats. */
  until?: string;
  /** Days taken out of the series, as dates where the event takes place (`zone`). */
  skip?: string[];
  /** Every second, third ... day, week, month or year. */
  every?: number;
  /** With `week`: on these days of the week, 0 for Sunday. Without it: on the day of the week it began. */
  on?: number[];
  /** With `month`: on the first to fourth (1 to 4) or last (-1) such day of the week, as on the day it began. */
  nth?: number;
  /** A series from a calendar file keeps its time on the clock of this place (Europe/Berlin), not of the device. */
  zone?: string;
  /** Its name in the calendar file it came from, so that the file read again changes this event and makes no second. */
  uid?: string;
  colour?: number;
  /** Minutes before the start; below zero is after it (9:00 on an all-day event's own day is -540). */
  remind?: number;
  /** Deleted. The rest of it is not kept. */
  gone?: true;
}
export interface Span { start: number; end: number }

export const TITLE_MAX = 120, PLACE_MAX = 300, NOTE_MAX = 2000, COLOURS = 6, EVENTS_MAX = 3000;
export const UID_MAX = 300, EVERY_MAX = 99;
const OCC_STEPS = 60_000, OCC_MAX = 5000;
const REMIND_MAX = 28 * 1440, SKIP_MAX = 400, DAYS_MAX = 366;

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (t: number | Date): string => { const d = new Date(t); return `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** Midnight at the beginning of that day on this device; NaN if there is no such day. */
export function dayStart(key: string): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(key);
  if (!m) return NaN;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return dayKey(d) === key ? d.getTime() : NaN;
}
export const midnight = (t: number): number => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
export const addDays = (t: number, n: number): number => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes()).getTime(); };
/** The same day some months on, or the last day of that month if it is shorter. */
export function addMonths(t: number, n: number): number {
  const d = new Date(t), last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last), d.getHours(), d.getMinutes()).getTime();
}
/** A moment on the clock of a place. Months count from 0, as in Date. */
export interface Wall { y: number; m: number; d: number; h: number; mi: number }
const formats = new Map<string, Intl.DateTimeFormat | null>();
function format(zone: string): Intl.DateTimeFormat | null {
  let f = formats.get(zone);
  if (f === undefined) {
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch { f = null; }
    if (formats.size > 200) formats.clear();
    formats.set(zone, f);
  }
  return f;
}
/** Whether the device knows this place's clock. */
export const zoneKnown = (zone: unknown): zone is string => typeof zone === 'string' && zone.length < 64 && /^[A-Za-z0-9_+\-/]+$/.test(zone) && !!format(zone);
export const deviceZone = (): string => { try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
/** What the clock of a place shows at a moment; with no place, the device's. */
export function wallOf(t: number, zone?: string): Wall {
  const f = zone ? format(zone) : null;
  if (!f) { const d = new Date(t); return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), h: d.getHours(), mi: d.getMinutes() }; }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(t)) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return { y: p.year, m: p.month - 1, d: p.day, h: p.hour % 24, mi: p.minute };
}
/** The moment at which the clock of a place shows this. Days and months may run over, as in Date. */
export function atWall(y: number, m: number, d: number, h: number, mi: number, zone?: string): number {
  if (!zone || !format(zone)) return new Date(y, m, d, h, mi).getTime();
  const want = Date.UTC(y, m, d, h, mi), off = (t: number) => { const w = wallOf(t, zone); return Date.UTC(w.y, w.m, w.d, w.h, w.mi) - Math.floor(t / 60_000) * 60_000; };
  let t = want - off(want);
  // Near a change of the clock the first guess used the offset of the wrong side.
  t = want - off(t);
  return t;
}
const wallKey = (w: Wall) => `${String(w.y).padStart(4, '0')}-${pad(w.m + 1)}-${pad(w.d)}`;
/** The place whose clock a series follows; undefined for the device's own. */
const zoneOf = (e: CalEvent): string | undefined => (e.zone && !e.day && e.zone !== deviceZone() && format(e.zone) ? e.zone : undefined);
/** The date of one day of an event, where it takes place: what `skip` and `until` are counted in. */
export const occDay = (e: CalEvent, start: number): string => wallKey(wallOf(start, zoneOf(e)));


/** 0 for Sunday, 1 for Monday: how weeks begin where the person lives, as far as the browser knows it. */
export function weekStart(lang = typeof navigator === 'undefined' ? 'en-GB' : navigator.language): number {
  try {
    const l = new Intl.Locale(lang) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const first = (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay;
    if (first) return first % 7;
    return ['US', 'CA', 'MX', 'BR', 'JP', 'IN', 'IL', 'ZA', 'KR', 'TW', 'HK'].includes(l.maximize().region ?? '') ? 0 : 1;
  } catch { return 1; }
}
export const weekOf = (t: number, first: number): number => addDays(midnight(t), -((new Date(t).getDay() - first + 7) % 7));

const text = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
const moment = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 8e12;

/** An event as it may be kept, or null. It can come from another device, so nothing in it is taken on trust. */
export function cleanEvent(x: unknown, now = Date.now()): CalEvent | null {
  const e = x as Partial<CalEvent> | null;
  if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !/^[0-9a-f-]{36}$/.test(e.id)) return null;
  // A version from far in the future (a device with a wrong clock) is not taken: nothing later could beat it.
  if (typeof e.v !== 'number' || !Number.isSafeInteger(e.v) || e.v <= 0 || e.v > now + 86_400_000) return null;
  if (e.gone === true) return { id: e.id, v: e.v, title: '', start: 0, end: 0, gone: true };
  let { start, end } = e as { start: unknown; end: unknown };
  const allDay = typeof e.day === 'string' && Number.isFinite(dayStart(e.day));
  const days = Number.isInteger(e.days) ? Math.min(Math.max(e.days!, 1), DAYS_MAX) : 1;
  if (allDay) { start = dayStart(e.day!); end = addDays(start as number, days); }
  if (!moment(start) || !moment(end)) return null;
  end = Math.min(Math.max(end, start), addDays(start, DAYS_MAX));
  const out: CalEvent = { id: e.id, v: e.v, title: text(e.title, TITLE_MAX).replace(/\s+/g, ' ') || 'Event', start, end: end as number };
  if (allDay) { out.day = e.day; out.days = days; }
  const place = text(e.place, PLACE_MAX), note = text(e.note, NOTE_MAX);
  if (place) out.place = place;
  if (note) out.note = note;
  if (REPEATS.includes(e.repeat as Repeat)) {
    out.repeat = e.repeat;
    if (typeof e.until === 'string' && Number.isFinite(dayStart(e.until))) out.until = e.until;
    const skip = Array.isArray(e.skip) ? [...new Set(e.skip.filter((k) => typeof k === 'string' && Number.isFinite(dayStart(k))))].slice(-SKIP_MAX) : [];
    if (skip.length) out.skip = skip;
    if (Number.isInteger(e.every) && e.every! > 1 && e.every! <= EVERY_MAX && e.repeat !== 'workdays') out.every = e.every;
    const on = e.repeat === 'week' && Array.isArray(e.on) ? [...new Set(e.on.filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].sort() : [];
    if (on.length) out.on = on;
    if (e.repeat === 'month' && Number.isInteger(e.nth) && (e.nth === -1 || (e.nth! >= 1 && e.nth! <= 4))) out.nth = e.nth;
    if (!allDay && zoneKnown(e.zone)) out.zone = e.zone;
  }
  if (typeof e.uid === 'string' && e.uid && e.uid.length <= UID_MAX && !/[\u0000-\u001f\u007f]/.test(e.uid)) out.uid = e.uid;
  if (Number.isInteger(e.colour) && e.colour! > 0 && e.colour! < COLOURS) out.colour = e.colour;
  if (Number.isInteger(e.remind) && Math.abs(e.remind!) <= REMIND_MAX) out.remind = e.remind;
  return out;
}

/** The newer of two versions. The same choice on every device, also when both were made in the same millisecond. */
export const newer = (a: CalEvent, b: CalEvent): CalEvent => (a.v !== b.v ? (a.v > b.v ? a : b) : JSON.stringify(a) >= JSON.stringify(b) ? a : b);

/** When the event takes place within [from, to), soonest first. */
export function occurrences(e: CalEvent, from: number, to: number): Span[] {
  if (e.gone) return [];
  const start = e.day ? dayStart(e.day) : e.start, span = e.day ? 0 : e.end - e.start;
  const one = (s: number): Span => ({ start: s, end: e.day ? addDays(s, e.days ?? 1) : s + span });
  // An event of no length still takes place at its moment.
  const inside = (x: Span) => x.start < to && (x.end > from || x.start >= from);
  if (!e.repeat) { const x = one(start); return inside(x) ? [x] : []; }
  const zone = zoneOf(e), w = wallOf(start, zone), every = e.every ?? 1, skip = new Set(e.skip), out: Span[] = [];
  const reach = Math.max(from - (e.day ? (e.days ?? 1) * 86_400_000 : span), start), r = wallOf(reach, zone);
  const days = Math.round((Date.UTC(r.y, r.m, r.d) - Date.UTC(w.y, w.m, w.d)) / 86_400_000), months = (r.y - w.y) * 12 + r.m - w.m;
  const day0 = new Date(Date.UTC(w.y, w.m, w.d)).getUTCDay();
  // Day by day for a series on chosen days of the week; in steps of its own for the others. Null: not on this step.
  const on = e.repeat === 'workdays' ? [1, 2, 3, 4, 5] : e.repeat === 'week' && e.on ? e.on : null;
  const at = (n: number): number | null => {
    if (on) return on.includes((day0 + n) % 7) && Math.floor((n + (day0 + 6) % 7) / 7) % every === 0 ? atWall(w.y, w.m, w.d + n, w.h, w.mi, zone) : null;
    if (e.repeat === 'month' || e.repeat === 'year') {
      const m = w.m + n * every * (e.repeat === 'year' ? 12 : 1), last = new Date(Date.UTC(w.y, m + 1, 0)).getUTCDate();
      if (e.repeat === 'year' || !e.nth) return atWall(w.y, m, Math.min(w.d, last), w.h, w.mi, zone);
      // The second Tuesday, or the last Friday.
      const first = new Date(Date.UTC(w.y, m, 1)).getUTCDay(), d = 1 + (day0 - first + 7) % 7 + 7 * (e.nth - 1);
      return atWall(w.y, m, e.nth > 0 ? d : 1 + (day0 - first + 7) % 7 + 7 * Math.floor((last - 1 - (day0 - first + 7) % 7) / 7), w.h, w.mi, zone);
    }
    return atWall(w.y, w.m, w.d + n * every * (e.repeat === 'week' ? 7 : 1), w.h, w.mi, zone);
  };
  // Begin a step early: the estimate may be off by the time of day or a short month.
  let n = on ? days : e.repeat === 'month' ? Math.floor(months / every) : e.repeat === 'year' ? Math.floor(months / 12 / every) : Math.floor(days / (e.repeat === 'week' ? 7 : 1) / every);
  // A rhythm can come from a file of somebody else: never more steps or days than a view can need.
  for (let steps = 0, n0 = (n = Math.max(0, n - 1)); steps < OCC_STEPS && out.length < OCC_MAX; steps++, n = n0 + steps) {
    const s = at(n);
    if (s === null) continue;
    const x = one(s);
    if (x.start >= to) return out;
    const key = e.until || skip.size ? occDay(e, x.start) : '';
    if (e.until && key > e.until) return out;
    if (inside(x) && !skip.has(key)) out.push(x);
  }
  return out;
}

/** When reminders for the event are due within [from, to): the moment, and the time it is about. */
export function reminders(e: CalEvent, from: number, to: number): { at: number; of: Span }[] {
  if (e.gone || e.remind === undefined) return [];
  // All-day events count their hours on the clock of the day, so 9:00 stays 9:00 when summer time begins.
  const at = (s: number) => { if (!e.day) return s - e.remind! * 60_000; const d = new Date(s); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, -e.remind!).getTime(); };
  const slack = Math.abs(e.remind) * 60_000 + 7_200_000;
  return occurrences(e, from - slack, to + slack).map((of) => ({ at: at(of.start), of })).filter((r) => r.at >= from && r.at < to);
}

/** Puts events that overlap next to each other: for each its column, and how many columns its group has. */
export function columns(list: Span[]): { col: number; of: number }[] {
  const order = list.map((_, i) => i).sort((a, b) => list[a].start - list[b].start || list[b].end - list[a].end);
  const out: { col: number; of: number }[] = list.map(() => ({ col: 0, of: 1 }));
  let group: number[] = [], ends: number[] = [];
  const close = () => { for (const i of group) out[i].of = ends.length; group = []; ends = []; };
  for (const i of order) {
    if (group.length && ends.every((t) => t <= list[i].start)) close();
    let c = ends.findIndex((t) => t <= list[i].start);
    if (c < 0) c = ends.length;
    ends[c] = list[i].end; out[i].col = c; group.push(i);
  }
  close();
  return out;
}

/** The first web address in the texts, for its button: a Zoom, Teams or Meet call, or a map. Only http and https. */
export function linkIn(...texts: (string | undefined)[]): URL | null {
  for (const t of texts) for (const m of t?.match(/\bhttps?:\/\/[^\s<>"']+/gi) ?? []) {
    try { return new URL(m.replace(/[).,;:!?\]]+$/, '')); } catch { /* not an address after all */ }
  }
  return null;
}
