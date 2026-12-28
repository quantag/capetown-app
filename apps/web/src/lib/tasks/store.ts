// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dbName } from '../accounts';
import { secureGet, secureSet } from '../storage';
import { cleanEntry, ENTRIES_MAX, isList, newer, SORT_NAME, tick, type Entry, type Sort, type Task, type TaskList } from './tasks';

/**
 * The person's tasks and lists, encrypted on this device like the messages. They travel to their other devices over
 * the hidden own-devices group and to nobody else; the server learns only when to wake a device for a reminder.
 *
 * Each task and list has a version, and the newest wins. A deleted one leaves its id behind, so that a device that was
 * away does not bring it back. What changed here and has not gone out yet is `owed`.
 *
 * The messenger does not load this file with its first download. Everybody reaches it through engine.tasksStore(),
 * which also lets the engine forget the tasks when the account leaves this device.
 */
export type TasksWire = { t: 'tasks'; list?: Entry[]; /** How the person likes to see their tasks. */ prefs?: Prefs; /** A device that opens its tasks says what it has; who has something else sends all. */ ask?: string };
/** The settings of the tool, the same on all devices like the tasks: the order, and Grid or List (a phone shows List anyway). */
export interface Prefs { v: number; sort?: Sort; mode?: 'grid' | 'list' }
interface Kept { entries: Entry[]; owed: string[]; prefs?: Prefs; prefsOwed?: boolean }
function cleanPrefs(x: unknown, now = Date.now()): Prefs | null {
  const p = x as Partial<Prefs> | null;
  if (!p || typeof p !== 'object' || typeof p.v !== 'number' || !Number.isSafeInteger(p.v) || p.v <= 0 || p.v > now + 86_400_000) return null;
  return { v: p.v, ...(typeof p.sort === 'string' && Object.hasOwn(SORT_NAME, p.sort) ? { sort: p.sort } : {}), ...(p.mode === 'grid' || p.mode === 'list' ? { mode: p.mode } : {}) };
}
const KEY = 'tasks', PIECE = 100_000, GONE_MS = 400 * 86_400_000;
/** Says, without reading the storage, that there are tasks here: the engine then looks for their reminders. */
const FLAG = () => `${dbName()}.tasks`;

let prefs: Prefs | null = null, prefsOwed = false;
let entries = new Map<string, Entry>(), owed = new Set<string>(), loaded: Promise<void> | null = null, line: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();
export const onTasks = (l: () => void): (() => void) => { listeners.add(l); return () => listeners.delete(l); };
/** Whose tasks these are: goes up when an account leaves this device. `running`: whose the step now under way is. */
let owner = 0, running = 0, shut = false;
const same = () => { if (shut || running !== owner) throw new Error('This account is no longer on this device.'); };
const turn = <T>(f: () => Promise<T>): Promise<T> => {
  const who = owner, step = () => { running = who; same(); return f(); }, p = line.then(step, step);
  line = p.catch(() => {});
  return p;
};
/**
 * The account leaves this device, and the page may stay open for the next one: nothing of the tasks may stay in memory,
 * and no step that was waiting may write them again. `erase` empties the storage meanwhile.
 */
export async function forgetTasks(erase: () => Promise<void>): Promise<void> {
  owner++; shut = true;
  try { await line; await erase(); } finally { entries = new Map(); owed = new Set(); prefs = null; prefsOwed = false; loaded = null; shut = false; try { localStorage.removeItem(FLAG()); } catch { /* private mode */ } }
}

const live = () => [...entries.values()].filter((e) => !e.gone);
async function read(): Promise<void> {
  // Another window of the app may have written meanwhile: what is kept and what is here are joined.
  const k = await secureGet<Kept>(KEY);
  same();
  for (const x of Array.isArray(k?.entries) ? k.entries : []) take(x);
  for (const id of Array.isArray(k?.owed) ? k.owed : []) if (entries.has(id)) owed.add(id);
  if (takePrefs(k?.prefs) && k?.prefsOwed) prefsOwed = true;
}
function takePrefs(x: unknown): boolean {
  const p = cleanPrefs(x);
  if (!p || (prefs && (prefs.v > p.v || (prefs.v === p.v && JSON.stringify(prefs) >= JSON.stringify(p))))) return false;
  prefs = p;
  return true;
}
function take(x: unknown): boolean {
  const e = cleanEntry(x), had = e && entries.get(e.id);
  if (!e || (had && newer(had, e) === had)) return false;
  if (!had && !e.gone && live().length >= ENTRIES_MAX) return false;
  entries.set(e.id, e);
  return true;
}
async function write(): Promise<void> {
  same();
  for (const e of entries.values()) if (e.gone && e.v < Date.now() - GONE_MS) { entries.delete(e.id); owed.delete(e.id); }
  await secureSet(KEY, { entries: [...entries.values()], owed: [...owed], ...(prefs ? { prefs, prefsOwed } : {}) } satisfies Kept);
  try { if (entries.size || prefs) localStorage.setItem(FLAG(), '1'); else localStorage.removeItem(FLAG()); } catch { /* private mode */ }
}

export const loadTasks = (): Promise<void> => (loaded ??= turn(read).catch((e) => { loaded = null; throw e; }));
/** The tasks and lists as they are now; empty until loadTasks() is through. */
export const taskEntries = live;

type Fresh = Omit<Task, 'v'> | Omit<TaskList, 'v'>;
/**
 * Keeps new or changed tasks and lists, all of them or none. Given as a function, the change is worked out from what
 * is kept at that moment: two changes made quickly after each other then both count.
 */
export async function putEntries(what: Fresh[] | ((now: (id: string) => Entry | undefined) => Fresh[])): Promise<void> {
  if (Array.isArray(what) && !what.length) return;
  await loadTasks();
  let any = false;
  await turn(async () => {
    await read();
    const list = Array.isArray(what) ? what : what((id) => { const e = entries.get(id); return e && !e.gone ? e : undefined; });
    if (!list.length) return;
    any = true;
    const before = new Map(list.map((e) => [e.id, entries.get(e.id)])), now = Date.now();
    const back = () => { for (const [id, had] of before) { if (had) entries.set(id, had); else entries.delete(id); owed.delete(id); } };
    try {
      for (const e of list) {
        const had = entries.get(e.id), clean = cleanEntry({ ...e, v: Math.max(now, (had?.v ?? 0) + 1) });
        if (!clean) throw new Error(isList(e as Entry) ? 'Give the list a name.' : 'Give the task a name.');
        if (!had && !clean.gone && live().length >= ENTRIES_MAX) throw new Error(`There is room for ${ENTRIES_MAX} tasks. Delete some that are done.`);
        entries.set(e.id, clean); owed.add(e.id);
      }
      await write();
    } catch (er) { same(); back(); throw er; }
  });
  if (any) for (const l of listeners) l();
}
/** The settings as they are now; null until one was chosen on some device. */
export const taskPrefs = (): Prefs | null => prefs;
export async function setPrefs(change: Omit<Prefs, 'v'>): Promise<void> {
  await loadTasks();
  await turn(async () => { await read(); prefs = { ...prefs, ...change, v: Math.max(Date.now(), (prefs?.v ?? 0) + 1) }; prefsOwed = true; await write(); });
  for (const l of listeners) l();
}
export const dropEntries = (ids: string[]) => putEntries(ids.map((id) => ({ id, list: '', title: '', at: 0, gone: true as const })));

const tasksNow = () => [...entries.values()].filter((e): e is Task => !e.gone && !isList(e));
/** The card of a task that I gave in a chat was ticked there, or opened again: my own task follows. */
export async function followGiven(m: string, done: boolean, at: number): Promise<void> {
  await putEntries(() => { const t = tasksNow().find((x) => x.given?.m === m); return t && !!t.done !== done ? tick(t, done, at, crypto.randomUUID()) : []; });
}
/**
 * A letter was starred in Mail, or its star was taken away. Starred, it becomes a task under "Starred mail", named
 * after its subject; without the star the task goes too, unless it is done already.
 */
export async function starredMail(mail: NonNullable<Task['mail']>, subject: string, on: boolean): Promise<void> {
  const ids: string[] = [];
  await putEntries(() => {
    const had = tasksNow().filter((x) => x.mail && x.mail.box === mail.box && x.mail.folder === mail.folder && x.mail.id === mail.id);
    if (on) return had.length ? [] : [{ id: crypto.randomUUID(), list: '', title: subject.trim() || '(no subject)', at: Date.now(), mail }];
    ids.push(...had.filter((x) => !x.done).map((x) => x.id));
    return ids.map((id) => ({ id, list: '', title: '', at: 0, gone: true as const }));
  });
}

/** Reminders of open tasks that are due within [from, to). The engine asks; it knows nothing else of a task. */
export function taskReminders(from: number, to: number): { id: string; title: string; at: number }[] {
  const out: { id: string; title: string; at: number }[] = [];
  for (const e of entries.values()) if (!e.gone && !isList(e) && !e.done && e.remind !== undefined && e.remind >= from && e.remind < to) out.push({ id: e.id, title: e.title, at: e.remind });
  return out;
}

/** What is kept here, in a few letters: equal on two devices that hold the same. */
function mark(): string {
  let h = 0x811c9dc5;
  for (const s of [...entries.values()].map((e) => `${e.id}:${e.v}`).sort()) for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return `${entries.size}.${h.toString(36)}.${prefs?.v ?? 0}`;
}
export const tasksQuestion = async (): Promise<TasksWire> => { await loadTasks(); return { t: 'tasks', ask: mark() }; };

/** Something from another device of mine. `changed`: there is something new here; `answer`: that device lacks something. */
export async function receiveTasks(w: TasksWire): Promise<{ changed: boolean; answer: boolean }> {
  await loadTasks();
  const r = await turn(async () => {
    await read();
    let changed = false;
    for (const x of Array.isArray(w.list) ? w.list.slice(0, ENTRIES_MAX * 2) : []) changed = take(x) || changed;
    changed = takePrefs(w.prefs) || changed;
    if (changed) await write();
    return { changed, answer: typeof w.ask === 'string' && (entries.size > 0 || !!prefs) && w.ask !== mark() };
  });
  if (r.changed) for (const l of listeners) l();
  return r;
}

/** What to send my other devices now, in pieces, and what to call once all of it went out. Null: nothing. */
export async function outgoingTasks(all: boolean): Promise<{ pieces: TasksWire[]; done: () => Promise<void> } | null> {
  await loadTasks();
  return turn(async () => {
    await read();
    const list = [...entries.values()].filter((e) => all || owed.has(e.id)), mine = prefs && (all || prefsOwed) ? prefs : null;
    if (!list.length && !mine) return null;
    const pieces: TasksWire[] = [];
    let part: Entry[] = [], size = 0;
    for (const e of list) { const n = JSON.stringify(e).length; if (part.length && size + n > PIECE) { pieces.push({ t: 'tasks', list: part }); part = []; size = 0; } part.push(e); size += n; }
    pieces.push({ t: 'tasks', list: part, ...(mine ? { prefs: mine } : {}) });
    const sent = new Map(list.map((e) => [e.id, e.v]));
    // Something changed again while this was on its way is still owed.
    return { pieces, done: () => turn(async () => { await read(); for (const [id, v] of sent) if (entries.get(id)?.v === v) owed.delete(id); if (mine && prefs?.v === mine.v) prefsOwed = false; await write(); }) };
  });
}
