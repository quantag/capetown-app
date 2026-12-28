// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { EVENTS_MAX, atWall, cleanEvent, dayStart, deviceZone, occDay, occurrences, wallOf, zoneKnown, type CalEvent, type Repeat, type Wall } from './dates';

/**
 * Calendar files: iCalendar (RFC 5545, .ics), the open format that Google Calendar, Outlook, Apple's Calendar and
 * Thunderbird all read and write. Reading and writing happen on this device; the file goes nowhere.
 *
 * A file comes from somebody else (an invitation in a letter, a file in a chat), so nothing in it is taken on trust:
 * it is only ever turned into the fields of an event, which cleanEvent() checks again, and nothing in it is run or
 * fetched. What this calendar cannot show (a rhythm such as "every hour", people invited, attached files) is left
 * out, and the person is told how many events that touched.
 */
export type NewEvent = Omit<CalEvent, 'v'>;
export interface IcsFound {
  /** The events of the file, each with the id it will always get from its name in the file. */
  events: NewEvent[];
  /** Events the file calls off. */
  cancelled: string[];
  /** Single days of a series that the file changes or calls off, where the series itself is not in the file. */
  days: { id: string; at: number; date?: string }[];
  /** Events with a rhythm this calendar does not know: only their first day was taken. */
  rough: number;
  /** Entries that could not be read, or were more than the calendar holds. */
  lost: number;
  /** The file's own name for the calendar, if it has one. */
  name?: string;
}
export const ICS_MAX = 5_000_000;
/** Whether a file is a calendar file, by its name or kind. */
export const isIcs = (name: string, type = ''): boolean => /\.(ics|ical|ifb|icalendar)$/i.test(name) || /^text\/calendar\b/i.test(type);

// ---------- lines ----------
interface Line { name: string; params: Record<string, string>; value: string }
interface Part { kind: string; lines: Line[]; parts: Part[] }

function line(raw: string): Line | null {
  // NAME;PARAM=value;PARAM="quoted: value":value
  let i = 0, quoted = false;
  for (; i < raw.length; i++) { const c = raw[i]; if (c === '"') quoted = !quoted; else if (c === ':' && !quoted) break; }
  if (i >= raw.length) return null;
  const head = raw.slice(0, i), value = raw.slice(i + 1), bits: string[] = [];
  let from = 0; quoted = false;
  for (let k = 0; k <= head.length; k++) { const c = head[k]; if (c === '"') quoted = !quoted; else if ((c === ';' && !quoted) || k === head.length) { bits.push(head.slice(from, k)); from = k + 1; } }
  const name = bits[0].replace(/^.*\./, '').toUpperCase(), params: Record<string, string> = {};
  if (!/^[A-Z0-9-]+$/.test(name)) return null;
  for (const b of bits.slice(1)) { const eq = b.indexOf('='); if (eq > 0) params[b.slice(0, eq).toUpperCase()] = b.slice(eq + 1).replace(/^"|"$/g, ''); }
  return { name, params, value };
}
function tree(text: string): Part {
  const root: Part = { kind: '', lines: [], parts: [] }, open = [root];
  // A line that begins with a space goes on from the one before.
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  for (const raw of lines) {
    const l = raw && line(raw);
    if (!l) continue;
    const top = open[open.length - 1];
    if (l.name === 'BEGIN') { if (open.length > 6) throw new Error('This is not a calendar file.'); const p: Part = { kind: l.value.trim().toUpperCase(), lines: [], parts: [] }; top.parts.push(p); open.push(p); }
    else if (l.name === 'END') { if (open.length > 1) open.pop(); }
    else top.lines.push(l);
  }
  return root;
}
const first = (p: Part, name: string) => p.lines.find((l) => l.name === name);
const all = (p: Part, name: string) => p.lines.filter((l) => l.name === name);
const plain = (s: string | undefined): string => (s ?? '').replace(/\\([\\;,nN])/g, (_m, c: string) => (c === 'n' || c === 'N' ? '\n' : c)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');

// ---------- moments ----------
interface Stamp { w: Wall; date: boolean; utc: boolean }
function stamp(v: string): Stamp | null {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/i.exec(v.trim());
  if (!m) return null;
  const w = { y: +m[1], m: +m[2] - 1, d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0) };
  if (w.y < 1600 || w.y > 2200 || w.m > 11 || w.d < 1 || w.d > 31 || w.h > 23 || w.mi > 59) return null;
  return { w, date: !m[4], utc: !!m[7] };
}
const keyOf = (w: Wall) => `${String(w.y).padStart(4, '0')}-${String(w.m + 1).padStart(2, '0')}-${String(w.d).padStart(2, '0')}`;
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
/** +0130 as minutes. */
const offset = (v: string | undefined): number | null => { const m = /^([+-])(\d\d)(\d\d)(\d\d)?$/.exec((v ?? '').trim()); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : null; };
/** The nth such day of the week in a month (-1: the last), as a day of the month. */
function nthDay(y: number, m: number, wd: number, nth: number): number {
  const one = new Date(Date.UTC(y, m, 1)).getUTCDay(), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), o = (wd - one + 7) % 7;
  return nth > 0 ? 1 + o + 7 * (nth - 1) : 1 + o + 7 * Math.floor((last - 1 - o) / 7) + 7 * (nth + 1);
}

/** A time zone as the file itself describes it, for names the device does not know. */
interface Rule { from: number; to: number; begins: number; yearly?: { m: number; wd: number; nth: number; h: number; mi: number } }
function ownZone(p: Part): Rule[] {
  const out: Rule[] = [];
  for (const o of p.parts) {
    const s = stamp(first(o, 'DTSTART')?.value ?? ''), to = offset(first(o, 'TZOFFSETTO')?.value), from = offset(first(o, 'TZOFFSETFROM')?.value);
    if (!s || to === null) continue;
    const r: Rule = { from: from ?? to, to, begins: Date.UTC(s.w.y, s.w.m, s.w.d, s.w.h, s.w.mi) };
    const rule = rules(first(o, 'RRULE')?.value), by = /^([+-]?\d)?([A-Z]{2})$/.exec(rule.BYDAY ?? '');
    if (rule.FREQ === 'YEARLY' && by && DAYS.includes(by[2])) r.yearly = { m: rule.BYMONTH ? +rule.BYMONTH - 1 : s.w.m, wd: DAYS.indexOf(by[2]), nth: +(by[1] ?? 1) || 1, h: s.w.h, mi: s.w.mi };
    out.push(r);
  }
  return out;
}
/** Minutes ahead of UTC on that clock, by the file's own description. */
function ownOffset(zone: Rule[], w: Wall): number | null {
  if (!zone.length) return null;
  const t = Date.UTC(w.y, w.m, w.d, w.h, w.mi);
  let best: Rule | null = null, at = -Infinity;
  for (const r of zone) {
    let began = r.begins;
    if (r.yearly && t > r.begins) for (const y of [w.y - 1, w.y]) { const x = Date.UTC(y, r.yearly.m, nthDay(y, r.yearly.m, r.yearly.wd, r.yearly.nth), r.yearly.h, r.yearly.mi); if (x <= t && x > began) began = x; }
    if (began <= t && began > at) { best = r; at = began; }
  }
  return best ? best.to : [...zone].sort((a, b) => a.begins - b.begins)[0].from;
}

/** The names Windows and Outlook use for time zones, by the names the rest of the world uses. */
const WINDOWS: Record<string, string> = {
  'Dateline Standard Time': 'Etc/GMT+12', 'UTC-11': 'Etc/GMT+11', 'Hawaiian Standard Time': 'Pacific/Honolulu', 'Alaskan Standard Time': 'America/Anchorage',
  'Pacific Standard Time': 'America/Los_Angeles', 'US Mountain Standard Time': 'America/Phoenix', 'Mountain Standard Time': 'America/Denver', 'Central Standard Time': 'America/Chicago',
  'Central America Standard Time': 'America/Guatemala', 'Canada Central Standard Time': 'America/Regina', 'Central Standard Time (Mexico)': 'America/Mexico_City',
  'Eastern Standard Time': 'America/New_York', 'US Eastern Standard Time': 'America/Indiana/Indianapolis', 'SA Pacific Standard Time': 'America/Bogota', 'Venezuela Standard Time': 'America/Caracas',
  'Atlantic Standard Time': 'America/Halifax', 'SA Western Standard Time': 'America/La_Paz', 'Pacific SA Standard Time': 'America/Santiago', 'Newfoundland Standard Time': 'America/St_Johns',
  'E. South America Standard Time': 'America/Sao_Paulo', 'Argentina Standard Time': 'America/Argentina/Buenos_Aires', 'SA Eastern Standard Time': 'America/Cayenne', 'Montevideo Standard Time': 'America/Montevideo',
  'UTC-02': 'Etc/GMT+2', 'Azores Standard Time': 'Atlantic/Azores', 'Cape Verde Standard Time': 'Atlantic/Cape_Verde', UTC: 'Etc/UTC', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'Morocco Standard Time': 'Africa/Casablanca', 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Romance Standard Time': 'Europe/Paris',
  'Central European Standard Time': 'Europe/Warsaw', 'W. Central Africa Standard Time': 'Africa/Lagos', 'GTB Standard Time': 'Europe/Bucharest', 'Middle East Standard Time': 'Asia/Beirut',
  'Egypt Standard Time': 'Africa/Cairo', 'South Africa Standard Time': 'Africa/Johannesburg', 'FLE Standard Time': 'Europe/Kiev', 'Israel Standard Time': 'Asia/Jerusalem', 'E. Europe Standard Time': 'Europe/Chisinau',
  'Jordan Standard Time': 'Asia/Amman', 'Turkey Standard Time': 'Europe/Istanbul', 'Arabic Standard Time': 'Asia/Baghdad', 'Arab Standard Time': 'Asia/Riyadh', 'Belarus Standard Time': 'Europe/Minsk',
  'E. Africa Standard Time': 'Africa/Nairobi', 'Iran Standard Time': 'Asia/Tehran', 'Arabian Standard Time': 'Asia/Dubai', 'Azerbaijan Standard Time': 'Asia/Baku', 'Georgian Standard Time': 'Asia/Tbilisi',
  'Caucasus Standard Time': 'Asia/Yerevan', 'Afghanistan Standard Time': 'Asia/Kabul', 'West Asia Standard Time': 'Asia/Tashkent', 'Pakistan Standard Time': 'Asia/Karachi', 'India Standard Time': 'Asia/Kolkata',
  'Sri Lanka Standard Time': 'Asia/Colombo', 'Nepal Standard Time': 'Asia/Kathmandu', 'Central Asia Standard Time': 'Asia/Bishkek', 'Bangladesh Standard Time': 'Asia/Dhaka', 'Myanmar Standard Time': 'Asia/Yangon',
  'SE Asia Standard Time': 'Asia/Bangkok', 'China Standard Time': 'Asia/Shanghai', 'Singapore Standard Time': 'Asia/Singapore', 'W. Australia Standard Time': 'Australia/Perth', 'Taipei Standard Time': 'Asia/Taipei',
  'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul', 'Cen. Australia Standard Time': 'Australia/Adelaide', 'AUS Central Standard Time': 'Australia/Darwin',
  'E. Australia Standard Time': 'Australia/Brisbane', 'AUS Eastern Standard Time': 'Australia/Sydney', 'West Pacific Standard Time': 'Pacific/Port_Moresby', 'Tasmania Standard Time': 'Australia/Hobart',
  'New Zealand Standard Time': 'Pacific/Auckland', 'Fiji Standard Time': 'Pacific/Fiji', 'Tonga Standard Time': 'Pacific/Tongatapu', 'Samoa Standard Time': 'Pacific/Apia',
};
/** The place a file's name for a time zone means, if the device knows it. */
function placeOf(tzid: string): string | undefined {
  if (zoneKnown(tzid)) return tzid;
  if (zoneKnown(WINDOWS[tzid])) return WINDOWS[tzid];
  // Some programs put their own words in front: /freeassociation.sourceforge.net/Europe/Berlin
  const m = /([A-Z][A-Za-z_]+\/[A-Za-z_+-]+(?:\/[A-Za-z_]+)?)$/.exec(tzid);
  return m && zoneKnown(m[1]) ? m[1] : undefined;
}

// ---------- rules ----------
function rules(v: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of (v ?? '').split(';')) { const eq = b.indexOf('='); if (eq > 0) out[b.slice(0, eq).trim().toUpperCase()] = b.slice(eq + 1).trim().toUpperCase(); }
  return out;
}
/** Minutes of a length such as -PT15M or P1DT2H; null if it is none. */
function length(v: string | undefined): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec((v ?? '').trim());
  if (!m || !/\d/.test(m[0])) return null;
  return (m[1] === '-' ? -1 : 1) * (+(m[2] ?? 0) * 10080 + +(m[3] ?? 0) * 1440 + +(m[4] ?? 0) * 60 + +(m[5] ?? 0) + Math.round(+(m[6] ?? 0) / 60));
}

const OWN = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})@gatecape$/;
async function idFor(name: string, mine: boolean): Promise<string> {
  // An event that this calendar wrote into a file comes back as itself, but only from a file the person opened in
  // the calendar. In a file from a chat or a letter such a name is a name like any other: it can reach no event.
  const own = mine ? OWN.exec(name) : null;
  if (own) return own[1];
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`calendar file\n${name}`)))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Reads a calendar file. Throws if it is none. `mine`: the person opened it in the calendar themselves, so it may be
 * their own calendar coming back; a file out of a chat or a letter is never that.
 */
export async function readIcs(text: string, mine = false): Promise<IcsFound> {
  if (text.length > ICS_MAX) throw new Error('This calendar file is too large. A file can have up to 5 MB.');
  const cal = tree(text.replace(/^\uFEFF/, '')).parts.find((p) => p.kind === 'VCALENDAR');
  if (!cal) throw new Error('This is not a calendar file.');
  const zones = new Map<string, Rule[]>();
  for (const z of cal.parts) if (z.kind === 'VTIMEZONE') { const id = first(z, 'TZID')?.value.trim(); if (id && zones.size < 200) zones.set(id, ownZone(z)); }
  const off = first(cal, 'METHOD')?.value.trim().toUpperCase() === 'CANCEL';
  const found: IcsFound = { events: [], cancelled: [], days: [], rough: 0, lost: 0 };
  const name = plain(first(cal, 'X-WR-CALNAME')?.value).trim().slice(0, 80);
  if (name) found.name = name;

  /** The moment a line means, and the place whose clock it is on. */
  const when = (l: Line | undefined): { at: number; s: Stamp; zone?: string } | null => {
    const s = l && stamp(l.value.split(',')[0]);
    if (!s) return null;
    if (s.date || s.utc) return { at: s.utc ? Date.UTC(s.w.y, s.w.m, s.w.d, s.w.h, s.w.mi) : atWall(s.w.y, s.w.m, s.w.d, 0, 0), s };
    const tzid = l!.params.TZID, zone = tzid ? placeOf(tzid) : undefined;
    if (zone) return { at: atWall(s.w.y, s.w.m, s.w.d, s.w.h, s.w.mi, zone), s, zone };
    const own = tzid ? ownOffset(zones.get(tzid) ?? [], s.w) : null;
    return { at: own === null ? atWall(s.w.y, s.w.m, s.w.d, s.w.h, s.w.mi) : Date.UTC(s.w.y, s.w.m, s.w.d, s.w.h, s.w.mi) - own * 60_000, s };
  };

  const byName = new Map<string, Part[]>();
  let n = 0;
  for (const p of cal.parts) {
    if (p.kind !== 'VEVENT') continue;
    if (++n > EVENTS_MAX * 2) { found.lost++; continue; }
    const uid = first(p, 'UID')?.value.trim() || `no name ${first(p, 'DTSTART')?.value} ${first(p, 'SUMMARY')?.value}`;
    const list = byName.get(uid);
    if (list) list.push(p); else byName.set(uid, [p]);
  }

  for (const [uid, list] of byName) {
    const id = await idFor(uid, mine), main = list.find((p) => !first(p, 'RECURRENCE-ID'));
    let series: NewEvent | null = null;
    if (main) {
      if (off || first(main, 'STATUS')?.value.trim().toUpperCase() === 'CANCELLED') { found.cancelled.push(id); continue; }
      const made = event(main, id, uid.length <= 300 && !uid.startsWith('no name ') && !(mine && OWN.test(uid)) ? uid : undefined);
      if (!made) { found.lost++; continue; }
      series = made;
    }
    for (const p of list) {
      if (p === main) continue;
      const rid = first(p, 'RECURRENCE-ID'), was = when(rid);
      if (!was) { found.lost++; continue; }
      // The day leaves the series, and comes back as an event of its own unless it is called off.
      const date = was.s.date ? keyOf(was.s.w) : undefined;
      if (series?.repeat) series.skip = [...(series.skip ?? []), date ?? occDay(series as CalEvent, was.at)];
      else if (!series) found.days.push({ id, at: was.at, ...(date ? { date } : {}) });
      if (off || first(p, 'STATUS')?.value.trim().toUpperCase() === 'CANCELLED') continue;
      const one = event(p, await idFor(`${uid}\n${date ?? new Date(was.at).toISOString()}`, false), undefined, true);
      if (one) found.events.push(one); else found.lost++;
    }
    if (series) found.events.push(series);
  }
  if (found.events.length > EVENTS_MAX) { found.lost += found.events.length - EVENTS_MAX; found.events.length = EVENTS_MAX; }
  return found;

  function event(p: Part, id: string, uid: string | undefined, single = false): NewEvent | null {
    const a = when(first(p, 'DTSTART'));
    if (!a) return null;
    const b = when(first(p, 'DTEND')), long = length(first(p, 'DURATION')?.value);
    const whole = a.s.date || (/^TRUE$/i.test(first(p, 'X-MICROSOFT-CDO-ALLDAYEVENT')?.value.trim() ?? '') && a.s.w.h === 0 && a.s.w.mi === 0);
    const e: NewEvent = { id, title: plain(first(p, 'SUMMARY')?.value), start: a.at, end: b ? b.at : long !== null && long > 0 ? a.at + long * 60_000 : a.at };
    if (whole) {
      const from = Date.UTC(a.s.w.y, a.s.w.m, a.s.w.d), to = b ? Date.UTC(b.s.w.y, b.s.w.m, b.s.w.d) : long !== null && long > 0 ? from + long * 60_000 : from;
      e.day = keyOf(a.s.w); e.days = Math.max(1, Math.round((to - from) / 86_400_000));
    }
    if (e.end < e.start) e.end = e.start;
    const place = plain(first(p, 'LOCATION')?.value).trim(), note = plain(first(p, 'DESCRIPTION')?.value).trim();
    // The link of a video meeting, so that the event gets its button.
    const link = [first(p, 'X-GOOGLE-CONFERENCE'), first(p, 'X-MICROSOFT-SKYPETEAMSMEETINGURL'), first(p, 'URL')].map((l) => l?.value.trim()).find((u) => u && /^https?:\/\/\S+$/i.test(u));
    e.place = place || (link && !note.includes(link) ? link : '');
    e.note = link && place && !note.includes(link) && !place.includes(link) ? `${note}\n${link}`.trim() : note;
    if (uid) e.uid = uid;

    const r = single ? {} : rules(first(p, 'RRULE')?.value);
    if (r.FREQ && r.COUNT !== '1') {
      const got = rhythm(r, a.s.w);
      if (!got) found.rough++;
      else {
        Object.assign(e, got);
        if (a.zone && !whole) e.zone = a.zone;
        const until = stamp(r.UNTIL ?? '');
        if (until) e.until = until.date || whole ? keyOf(until.w) : occDay(e as CalEvent, until.utc ? Date.UTC(until.w.y, until.w.m, until.w.d, until.w.h, until.w.mi) : atWall(until.w.y, until.w.m, until.w.d, until.w.h, until.w.mi, a.zone));
        const count = /^\d+$/.test(r.COUNT ?? '') ? +r.COUNT : 0;
        if (count && !until) { const last = lastOf(e, count); if (last) e.until = last; }
        // Days taken out. A series ends somewhere in the list; cleanEvent keeps the newest.
        const skip: string[] = [];
        for (const l of all(p, 'EXDATE')) for (const v of l.value.split(',')) { const x = when({ ...l, value: v }); if (x) skip.push(x.s.date || whole ? keyOf(x.s.w) : occDay(e as CalEvent, x.at)); }
        if (skip.length) e.skip = skip;
      }
    }

    // The first reminder that shows something. One that sends a letter is somebody else's business.
    for (const alarm of p.parts) {
      if (alarm.kind !== 'VALARM' || first(alarm, 'ACTION')?.value.trim().toUpperCase() === 'EMAIL') continue;
      const t = first(alarm, 'TRIGGER');
      if (!t) continue;
      const rel = length(t.value), abs = rel === null ? when(t) : null, begins = whole ? dayStart(e.day!) : e.start;
      const before = rel !== null ? (t.params.RELATED?.toUpperCase() === 'END' ? -Math.round((e.end - e.start) / 60_000) : 0) - rel : abs ? Math.round((begins - abs.at) / 60_000) : null;
      if (before !== null) { e.remind = before; break; }
    }
    return e;
  }
}

/** The rhythm of a series in the calendar's own words; null if it has none for it. */
function rhythm(r: Record<string, string>, w: Wall): Pick<CalEvent, 'repeat' | 'every' | 'on' | 'nth'> | null {
  const every = r.INTERVAL === undefined ? 1 : /^\d+$/.test(r.INTERVAL) ? +r.INTERVAL : 0;
  if (every < 1 || every > 99) return null;
  for (const k of ['BYSECOND', 'BYMINUTE', 'BYHOUR', 'BYYEARDAY', 'BYWEEKNO']) if (r[k]) return null;
  const wd = new Date(Date.UTC(w.y, w.m, w.d)).getUTCDay(), more = every > 1 ? { every } : {};
  const days = r.BYDAY ? r.BYDAY.split(',').map((d) => /^([+-]?\d{1,2})?([A-Z]{2})$/.exec(d)) : [];
  if (days.some((d) => !d || !DAYS.includes(d[2]))) return null;
  const plainDays = days.every((d) => !d![1]) ? [...new Set(days.map((d) => DAYS.indexOf(d![2])))].sort() : null;
  const pos = r.BYSETPOS, monthDays = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : [];
  if (monthDays.some((d) => !Number.isInteger(d))) return null;
  const last = new Date(Date.UTC(w.y, w.m + 1, 0)).getUTCDate();
  if (r.FREQ === 'DAILY' || r.FREQ === 'WEEKLY') {
    if (pos || monthDays.length || r.BYMONTH) return null;
    if (!days.length) return { repeat: r.FREQ === 'DAILY' ? 'day' : 'week', ...more };
    if (!plainDays || (r.FREQ === 'DAILY' && every > 1)) return null;
    if (plainDays.length === 7 && every === 1) return { repeat: 'day' };
    if (plainDays.join() === '1,2,3,4,5' && every === 1) return { repeat: 'workdays' };
    if (plainDays.length === 1 && plainDays[0] === wd) return { repeat: 'week', ...more };
    // Weeks begin on Monday here. Counted from another day, every second week falls differently.
    if (every > 1 && r.WKST && r.WKST !== 'MO') return null;
    return { repeat: 'week', on: plainDays, ...more };
  }
  if (r.FREQ === 'MONTHLY') {
    if (r.BYMONTH) return null;
    if (days.length) {
      // The second Tuesday: BYDAY=2TU, or BYDAY=TU with BYSETPOS=2.
      if (days.length !== 1 || monthDays.length || DAYS.indexOf(days[0]![2]) !== wd) return null;
      const nth = days[0]![1] ? +days[0]![1] : pos ? +pos : 0;
      if (days[0]![1] && pos) return null;
      if (nth === -1 ? w.d + 7 <= last : !(nth >= 1 && nth <= 4 && Math.ceil(w.d / 7) === nth)) return null;
      return { repeat: 'month', nth, ...more };
    }
    if (!monthDays.length && !pos) return { repeat: 'month', ...more };
    // The 31st, or the last day of shorter months: the way this calendar counts months.
    const sorted = [...monthDays].sort((a, b) => a - b), top = sorted[sorted.length - 1];
    if (!pos && sorted.length === 1 && (top === w.d ? w.d <= 28 : top === -1 && w.d === 31)) return { repeat: 'month', ...more };
    if (pos === '-1' && top === w.d && sorted[0] === 28 && sorted.every((d, i) => d === 28 + i)) return { repeat: 'month', ...more };
    return null;
  }
  if (r.FREQ === 'YEARLY') {
    if (days.length || pos) return null;
    if (r.BYMONTH && r.BYMONTH !== String(w.m + 1)) return null;
    if (monthDays.length && (monthDays.length !== 1 || monthDays[0] !== w.d)) return null;
    return w.m === 1 && w.d === 29 ? null : { repeat: 'year', ...more };
  }
  return null;
}
/** The day of the last of so many times, for a series that ends after a number of them. */
function lastOf(e: NewEvent, count: number): string | undefined {
  const all0 = cleanEvent({ ...e, v: 1, skip: undefined, until: undefined });
  if (!all0) return undefined;
  const begin = all0.day ? dayStart(all0.day) : all0.start;
  let seen = 0;
  // Year by year, so that a series of a few days is not followed for a century.
  for (let y = 0; y < 120; y++) {
    const list = occurrences(all0, begin + y * 366 * 86_400_000, begin + (y + 1) * 366 * 86_400_000).filter((o) => o.start >= begin);
    if (seen + list.length >= count) return occDay(all0, list[count - seen - 1].start);
    seen += list.length;
  }
  return undefined;
}

// ---------- what a file changes ----------
export interface IcsPlan { add: NewEvent[]; change: NewEvent[]; same: number; drop: string[]; /** Left alone: events made here, which a file from somebody else may not touch. */ kept: number }
/**
 * What reading the file does to the calendar as it is. Reading the same file twice changes nothing the second time.
 * A file from somebody else (`mine` false) may add events, and may change or call off only events that came from a
 * file themselves (they carry `uid`): never one the person made here.
 */
export function planIcs(found: IcsFound, have: CalEvent[], mine = false): IcsPlan {
  const held = new Map(have.map((e) => [e.id, e])), plan: IcsPlan = { add: [], change: [], same: 0, drop: [], kept: 0 };
  const face = (e: CalEvent | null) => (e ? JSON.stringify({ ...e, v: 0 }) : '');
  const may = (had: CalEvent) => mine || !!had.uid;
  const put = (e: NewEvent) => {
    const had = held.get(e.id);
    // The colour is the person's own choice; a file knows nothing of it.
    const next = { ...e, ...(had?.colour ? { colour: had.colour } : {}) };
    // An event made here follows the clock of the device; its own file read back must not tie it to a place.
    if (had && !had.zone && next.zone === deviceZone()) delete next.zone;
    const clean = cleanEvent({ ...next, v: 1 });
    if (!clean) return;
    if (!had) plan.add.push(next); else if (face(clean) === face(had)) plan.same++; else if (may(had)) plan.change.push(next); else plan.kept++;
  };
  for (const e of found.events) put(e);
  for (const id of new Set(found.cancelled)) { const had = held.get(id); if (had) { if (may(had)) plan.drop.push(id); else plan.kept++; } }
  // A day of a series that was read from an earlier file.
  const days = new Map<string, string[]>();
  for (const d of found.days) { const had = held.get(d.id); if (had?.repeat && may(had) && !found.events.some((e) => e.id === d.id)) days.set(d.id, [...(days.get(d.id) ?? []), d.date ?? occDay(had, d.at)]); }
  for (const [id, keys] of days) { const had = held.get(id)!, skip = [...new Set([...(had.skip ?? []), ...keys])]; if (skip.length !== (had.skip ?? []).length) plan.change.push({ ...had, skip }); else plan.same++; }
  return plan;
}

// ---------- writing ----------
const two = (n: number) => String(n).padStart(2, '0');
const utc = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}T${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}Z`; };
const local = (w: Wall) => `${String(w.y).padStart(4, '0')}${two(w.m + 1)}${two(w.d)}T${two(w.h)}${two(w.mi)}00`;
const dateOnly = (key: string) => key.replace(/-/g, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
/** Lines of up to 75 bytes, as the format asks; a letter is never cut in two. */
function fold(l: string): string {
  const enc = new TextEncoder();
  let out = '', part = '', size = 0;
  for (const ch of l) { const n = enc.encode(ch).length; if (size + n > 73) { out += `${part}\r\n `; part = ''; size = 0; } part += ch; size += n; }
  return out + part;
}
const hhmm = (min: number) => `${min < 0 ? '-' : '+'}${two(Math.floor(Math.abs(min) / 60))}${two(Math.abs(min) % 60)}`;
/** The description of a place's clock that the format wants beside its name: when summer time begins and ends. */
function zoneLines(zone: string, year: number): string[] {
  const off = (t: number) => { const w = wallOf(t, zone); return Math.round((Date.UTC(w.y, w.m, w.d, w.h, w.mi) - Math.floor(t / 60_000) * 60_000) / 60_000); };
  const turns: { at: number; from: number; to: number }[] = [];
  let t = Date.UTC(year, 0, 1), was = off(t);
  for (let d = 1; d <= 366; d++) {
    const next = Date.UTC(year, 0, 1 + d), is = off(next);
    if (is !== was) { let a = next - 86_400_000, b = next; while (b - a > 60_000) { const m = Math.floor((a + b) / 120_000) * 60_000; if (off(m) === was) a = m; else b = m; } turns.push({ at: b, from: was, to: is }); }
    was = is; t = next;
  }
  const out = ['BEGIN:VTIMEZONE', `TZID:${zone}`];
  if (turns.length !== 2) out.push('BEGIN:STANDARD', 'DTSTART:19700101T000000', `TZOFFSETFROM:${hhmm(off(Date.UTC(year, 0, 1)))}`, `TZOFFSETTO:${hhmm(off(Date.UTC(year, 0, 1)))}`, 'END:STANDARD');
  else for (const x of turns) {
    // The clock as it stood just before the change.
    const d = new Date(x.at + x.from * 60_000), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const nth = d.getUTCDate() + 7 > last ? -1 : Math.ceil(d.getUTCDate() / 7), kind = x.to > x.from ? 'DAYLIGHT' : 'STANDARD';
    out.push(`BEGIN:${kind}`, `DTSTART:1970${two(d.getUTCMonth() + 1)}${two(nthDay(1970, d.getUTCMonth(), d.getUTCDay(), nth))}T${two(d.getUTCHours())}${two(d.getUTCMinutes())}00`, `TZOFFSETFROM:${hhmm(x.from)}`, `TZOFFSETTO:${hhmm(x.to)}`, `RRULE:FREQ=YEARLY;BYMONTH=${d.getUTCMonth() + 1};BYDAY=${nth}${DAYS[d.getUTCDay()]}`, `END:${kind}`);
  }
  out.push('END:VTIMEZONE');
  return out;
}
const FREQ: Record<Repeat, string> = { day: 'DAILY', workdays: 'WEEKLY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' };

/** A scheduled call of a chat, for the file of the whole calendar. */
export interface CallOut { id: string; when: number; mins: number; title: string; cancelled?: boolean }
/** A calendar file with these events. `name` is what other calendars call it. */
export function writeIcs(events: CalEvent[], opts: { calls?: CallOut[]; now?: number; name?: string } = {}): string {
  const now = opts.now ?? Date.now(), zones = new Set<string>(), body: string[] = [];
  for (const e of events) {
    if (e.gone) continue;
    body.push('BEGIN:VEVENT', fold(`UID:${e.uid ?? `${e.id}@gatecape`}`), `DTSTAMP:${utc(now)}`, `LAST-MODIFIED:${utc(Math.min(e.v, now))}`);
    const zone = e.repeat && !e.day ? (e.zone && zoneKnown(e.zone) ? e.zone : deviceZone()) : undefined, z = zone === deviceZone() ? undefined : zone;
    const w = wallOf(e.start, z);
    if (e.day) body.push(`DTSTART;VALUE=DATE:${dateOnly(e.day)}`, `DTEND;VALUE=DATE:${new Date(Date.UTC(+e.day.slice(0, 4), +e.day.slice(5, 7) - 1, +e.day.slice(8, 10) + (e.days ?? 1))).toISOString().slice(0, 10).replace(/-/g, '')}`);
    else if (zone) { zones.add(zone); body.push(`DTSTART;TZID=${zone}:${local(w)}`, `DTEND;TZID=${zone}:${local(wallOf(e.end, z))}`); }
    else body.push(`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end)}`);
    if (e.repeat) {
      const r = [`FREQ=${FREQ[e.repeat]}`];
      if (e.every) r.push(`INTERVAL=${e.every}`);
      if (e.repeat === 'workdays') r.push('BYDAY=MO,TU,WE,TH,FR');
      if (e.repeat === 'week' && e.on) r.push(`BYDAY=${e.on.map((d) => DAYS[d]).join(',')}`);
      const d0 = e.day ? +e.day.slice(8, 10) : w.d, wd = e.day ? new Date(dayStart(e.day)).getDay() : new Date(Date.UTC(w.y, w.m, w.d)).getUTCDay();
      if (e.repeat === 'month') {
        if (e.nth) r.push(`BYDAY=${e.nth}${DAYS[wd]}`);
        // On the 31st this calendar takes the last day of a shorter month; said so that others do the same.
        else if (d0 === 31) r.push('BYMONTHDAY=-1'); else if (d0 > 28) r.push(`BYMONTHDAY=${Array.from({ length: d0 - 27 }, (_x, i) => 28 + i).join(',')}`, 'BYSETPOS=-1');
      }
      if (e.until) r.push(`UNTIL=${e.day ? dateOnly(e.until) : utc(atWall(+e.until.slice(0, 4), +e.until.slice(5, 7) - 1, +e.until.slice(8, 10), 23, 59, z) + 59_000)}`);
      body.push(`RRULE:${r.join(';')}`);
      for (const k of e.skip ?? []) body.push(e.day ? `EXDATE;VALUE=DATE:${dateOnly(k)}` : `EXDATE;TZID=${zone}:${local({ y: +k.slice(0, 4), m: +k.slice(5, 7) - 1, d: +k.slice(8, 10), h: w.h, mi: w.mi })}`);
    }
    body.push(fold(`SUMMARY:${esc(e.title)}`));
    if (e.place) body.push(fold(`LOCATION:${esc(e.place)}`));
    if (e.note) body.push(fold(`DESCRIPTION:${esc(e.note)}`));
    if (e.remind !== undefined) body.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', `TRIGGER:${e.remind > 0 ? '-' : ''}PT${Math.abs(e.remind)}M`, 'END:VALARM');
    body.push('END:VEVENT');
  }
  for (const c of opts.calls ?? []) {
    body.push('BEGIN:VEVENT', `UID:${c.id}@capetown`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(c.when)}`, `DTEND:${utc(c.when + c.mins * 60_000)}`, fold(`SUMMARY:${esc(c.title)}`), ...(c.cancelled ? ['STATUS:CANCELLED'] : []), 'END:VEVENT');
  }
  const year = new Date(now).getUTCFullYear();
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GateCape//Calendar//EN', 'CALSCALE:GREGORIAN', ...(opts.name ? [fold(`X-WR-CALNAME:${esc(opts.name)}`)] : []), ...[...zones].flatMap((z) => zoneLines(z, year)), ...body, 'END:VCALENDAR', ''].join('\r\n');
}
/** The name of a call's event in a file: `<message>@capetown`. Such an event is the call itself, not one more event. */
export const callOf = (uid: string | undefined): string | null => /^([\w-]{8,80})@capetown$/.exec(uid ?? '')?.[1] ?? null;
