// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { EVENTS_MAX, cleanEvent, newer, type CalEvent } from './dates';

/**
 * The person's own events, encrypted on this device like the messages. They travel to their other devices over the
 * hidden own-devices group and to nobody else; the server learns only when to wake a device for a reminder.
 *
 * Each event has a version, and the newest wins. A deleted one leaves its id behind, so that a device that was away
 * does not bring it back. What changed here and has not gone out yet is `owed`.
 */
export type CalendarWire = { t: 'calendar'; list?: CalEvent[]; /** A device that opens its calendar says what it has; who has something else sends all. */ ask?: string };
interface Kept { events: CalEvent[]; owed: string[] }
const KEY = 'calendar', PIECE = 100_000, GONE_MS = 400 * 86_400_000;

let events = new Map<string, CalEvent>(), owed = new Set<string>(), loaded: Promise<void> | null = null, line: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();
export const onCalendar = (l: () => void): (() => void) => { listeners.add(l); return () => listeners.delete(l); };
/** Whose calendar this is: goes up when an account leaves this device. `running`: whose the step now under way is. */
let owner = 0, running = 0, shut = false;
const same = () => { if (shut || running !== owner) throw new Error('This account is no longer on this device.'); };
const turn = <T>(f: () => Promise<T>): Promise<T> => {
  const who = owner, step = () => { running = who; same(); return f(); }, p = line.then(step, step);
  line = p.catch(() => {});
  return p;
};
/**
 * The account leaves this device, and the page may stay open for the next one: nothing of the events may stay in memory,
 * and no step that was waiting may write them again. `erase` empties the storage meanwhile.
 */
export async function forgetCalendar(erase: () => Promise<void>): Promise<void> {
  owner++; shut = true;
  try { await line; await erase(); } finally { events = new Map(); owed = new Set(); loaded = null; shut = false; }
}

async function read(): Promise<void> {
  // Another window of the app may have written meanwhile: what is kept and what is here are joined.
  const k = await secureGet<Kept>(KEY);
  same();
  for (const x of Array.isArray(k?.events) ? k.events : []) take(x);
  for (const id of Array.isArray(k?.owed) ? k.owed : []) if (events.has(id)) owed.add(id);
}
function take(x: unknown): boolean {
  const e = cleanEvent(x), had = e && events.get(e.id);
  if (!e || (had && newer(had, e) === had)) return false;
  if (!had && !e.gone && live().length >= EVENTS_MAX) return false;
  events.set(e.id, e);
  return true;
}
async function write(): Promise<void> {
  same();
  for (const e of events.values()) if (e.gone && e.v < Date.now() - GONE_MS) { events.delete(e.id); owed.delete(e.id); }
  await secureSet(KEY, { events: [...events.values()], owed: [...owed] } satisfies Kept);
}
const live = () => [...events.values()].filter((e) => !e.gone);

export const loadCalendar = (): Promise<void> => (loaded ??= turn(read).catch((e) => { loaded = null; throw e; }));
/** The events as they are now; empty until loadCalendar() is through. */
export const calendarEvents = live;

/** Keeps new or changed events, all of them or none: a calendar file brings many at once. */
export async function putEvents(list: Omit<CalEvent, 'v'>[]): Promise<void> {
  if (!list.length) return;
  await loadCalendar();
  await turn(async () => {
    await read();
    const before = new Map<string, CalEvent | undefined>(), now = Date.now();
    const back = () => { for (const [id, had] of before) { if (had) events.set(id, had); else events.delete(id); owed.delete(id); } };
    try {
      for (const e of list) {
        const had = events.get(e.id), clean = cleanEvent({ ...e, v: Math.max(now, (had?.v ?? 0) + 1) });
        if (!clean) throw new Error('This event cannot be saved.');
        if ((!had || had.gone) && !clean.gone && live().length >= EVENTS_MAX) throw new Error(`The calendar holds up to ${EVENTS_MAX} events.`);
        if (!before.has(e.id)) before.set(e.id, had);
        events.set(e.id, clean); owed.add(e.id);
      }
    } catch (er) { back(); throw er; }
    try { await write(); } catch (er) { same(); back(); throw er; }
  });
  for (const l of listeners) l();
}
/** Keeps a new or changed event. */
export const putEvent = (e: Omit<CalEvent, 'v'>): Promise<void> => putEvents([e]);
export const dropEvent = (id: string) => putEvent({ id, title: '', start: 0, end: 0, gone: true });

/** What this calendar holds, in a few letters: equal on two devices that hold the same. */
function mark(): string {
  let h = 0x811c9dc5;
  for (const s of [...events.values()].map((e) => `${e.id}:${e.v}`).sort()) for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return `${events.size}.${h.toString(36)}`;
}
export const calendarQuestion = async (): Promise<CalendarWire> => { await loadCalendar(); return { t: 'calendar', ask: mark() }; };

/** Something from another device of mine. `changed`: there is something new here; `answer`: that device lacks something. */
export async function receiveCalendar(w: CalendarWire): Promise<{ changed: boolean; answer: boolean }> {
  await loadCalendar();
  const r = await turn(async () => {
    await read();
    let changed = false;
    for (const x of Array.isArray(w.list) ? w.list : []) changed = take(x) || changed;
    if (changed) await write();
    return { changed, answer: typeof w.ask === 'string' && events.size > 0 && w.ask !== mark() };
  });
  if (r.changed) for (const l of listeners) l();
  return r;
}

/** What to send my other devices now, in pieces, and what to call once all of it went out. Null: nothing. */
export async function outgoingCalendar(all: boolean): Promise<{ pieces: CalendarWire[]; done: () => Promise<void> } | null> {
  await loadCalendar();
  return turn(async () => {
    await read();
    const list = [...events.values()].filter((e) => all || owed.has(e.id));
    if (!list.length) return null;
    const pieces: CalendarWire[] = [];
    let part: CalEvent[] = [], size = 0;
    for (const e of list) { const n = JSON.stringify(e).length; if (part.length && size + n > PIECE) { pieces.push({ t: 'calendar', list: part }); part = []; size = 0; } part.push(e); size += n; }
    pieces.push({ t: 'calendar', list: part });
    const sent = new Map(list.map((e) => [e.id, e.v]));
    // An event changed again while this was on its way is still owed.
    return { pieces, done: () => turn(async () => { await read(); for (const [id, v] of sent) if (events.get(id)?.v === v) owed.delete(id); await write(); }) };
  });
}
