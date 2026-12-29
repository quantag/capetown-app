// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { ApiError, NetworkError } from '../lib/api';
import { isLocked, onLock } from '../lib/applock';
import { onDiskChanged } from '../lib/disk/changed';
import { sizeText } from '../lib/disk/disk';
import { aside, closeDisk, during, onDiskClosed, touchDisk } from '../lib/disk/files';
import { onToolsArrived } from '../lib/tools/changed';
import { openDiskPlace } from '../lib/fm/disk';
import { dropped, hasLocal, openLocal } from '../lib/fm/local';
import { findName, keepLook, kindOf, readLook, sorted, type Look, type SortBy } from '../lib/fm/look';
import type { Entry, Place } from '../lib/fm/place';
import type { Editing } from '../lib/fm/save';
import { chatRisks, chatRuns, Stopped, bring, carry, count, still, target, type Hand, type Same, type Sum } from '../lib/fm/work';
import { isGuest, needAccount } from '../lib/guest';
import { PC, hasPc } from '../lib/pc/files';
import { RUNS } from '../lib/files/risky';
import { keepFile } from '../lib/keepFile';
import { H24, clock } from '../lib/time';
import { VaultClosed } from '../lib/vault/apps';
import type { Asks } from '../lib/code/server';
import type { Answer } from '../lib/ssh/client';
import { Box, OVER, take as swallow } from './FmBox';
import { Editor, Viewer } from './FmFile';
import { Places, type ServerRow } from './FmPlaces';
import type { Asked } from './FmServer';
import { ToolBox } from './ToolBox';
import type { Opened } from '../lib/projects/start';
import './fm.css';

/**
 * FM, a tool in Apps: a file manager with two panels side by side, worked with the keyboard: F5 copies from the panel
 * one is in to the other one, F6 moves, F3 shows, F4 edits. Typing a name leads to it. Every key has a button too,
 * because browsers and small keyboards keep some keys for themselves, and a phone has none; there one panel is seen at
 * a time. Each panel looks at a place of its own: the Disk, a server over SFTP, or a folder of this computer
 * (lib/fm/place.ts), or the person's PC (lib/pc/files.ts), which FM takes for one more server. The places are chosen in the menu of ./FmPlaces.tsx; a server is added in ./FmServer.tsx.
 *
 * The Disk's key is asked for and held as in the other apps (lib/disk/files.ts). When it is let go, everything of the
 * Disk goes from the window; only a text that is not saved yet stays, and its Save asks the Vault again. A server's line
 * ends after ten minutes with nothing asked of it. When GateCape locks, every place goes from the window, and the lines
 * are closed as soon as the file on its way is finished.
 */
const ServerForm = lazy(() => import('./FmServer').then((m) => ({ default: m.ServerForm }))), ServerAsk = lazy(() => import('./FmServer').then((m) => ({ default: m.ServerAsk })));
const DISK = 'disk', HERE = 'here', IDLE_MS = 10 * 60_000;
const UP = '..';
interface Side { /** Its place: 'disk', 'here' or the id of a server. */ at: string; dir: string; list: Entry[]; cur: string; marks: Set<string> }
const EMPTY: Side = { at: DISK, dir: '', list: [], cur: UP, marks: new Set() };
type Ask =
  | { kind: 'carry'; move: boolean; list: Entry[]; first: string }
  | { kind: 'places'; n: number } | { kind: 'folder' } | { kind: 'text' } | { kind: 'go'; n: number } | { kind: 'sort' } | { kind: 'help' }
  | { kind: 'delete'; list: Entry[]; inside: Sum }
  | { kind: 'same'; name: string }
  /** Files of chats that can run a program are about to leave the Disk. `go`: the person says yes. */
  | { kind: 'risky'; list: Entry[]; go: () => void };
const words = (e: unknown) => (e instanceof NetworkError ? 'No connection to the server.' : e instanceof ApiError ? String((e as any).data?.error ?? e.message) : e instanceof Error ? e.message : 'That did not work.');
const day = (t: number) => (t ? new Date(t).toLocaleString([], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', ...H24 }).replace(',', '') : '');
const things = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const named = (l: Entry[]) => (l.length === 1 ? `"${l[0].name}"` : things(l.length, 'thing'));
const KEYS: [string, string][] = [['Help', 'F1'], ['Upload', 'F2'], ['View', 'F3'], ['Edit', 'F4'], ['Copy', 'F5'], ['Move', 'F6'], ['Folder', 'F7'], ['Delete', 'F8'], ['Download', 'F9'], ['Quit', 'F10']];
const SORTS: [SortBy, string][] = [['name', 'Name'], ['type', 'Type'], ['size', 'Size'], ['time', 'Date']];

export default function Fm({ onClose, start }: Opened & { guest?: boolean }) {
  const [places, setPlacesNow] = useState<Record<string, Place>>({}), [opening, setOpening] = useState<string | null>(null), [saying, setSaying] = useState('');
  const [list, setList] = useState<ServerRow[]>([]), [form, setForm] = useState<{ id?: string; n: number } | null>(null), [asked, setAsked] = useState<Asked | null>(null), [reading, setReading] = useState(0);
  const [sides, setSidesNow] = useState<[Side, Side]>([EMPTY, EMPTY]), [on, setOnNow] = useState(0);
  const [look, setLookNow] = useState<Look>(readLook);
  const [find, setFind] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null), [note, setNote] = useState<string | null>(null);
  const [job, setJob] = useState<{ what: string; name: string; part: number; done: number; of: number; stopping?: boolean } | null>(null);
  const [view, setView] = useState<{ e: Entry; at: string } | null>(null), [edit, setEdit] = useState<Editing | null>(null), [dirty, setDirty] = useState(false);
  const [over, setOver] = useState<number | null>(null);
  const [time, setTime] = useState(() => clock(Date.now()));
  // What the keys and the long steps look at: always the state of now.
  const live = useRef(true), now = useRef({ places, sides, on, look }), stop = useRef(false), working = useRef(false), used = useRef(false), picker = useRef<HTMLInputElement>(null), lists = useRef<(HTMLDivElement | null)[]>([null, null]);
  /** The answer the work waits for, where it asks about a file of the same name. */
  const asking = useRef<((a: Same | null, all: boolean) => void) | null>(null);
  /** How often each place was let go, and how the editor's one stood when its save began. */
  const closings = useRef<Record<string, number>>({}), began = useRef({ closed: false, closings: 0 });
  /** The places the work is about, and whether a text is on its way: the lines of the servers wait for both before they are closed. */
  const busy = useRef<string[]>([]), saving = useRef(false), ending = useRef(false), lines = useRef<(() => void) | null>(null);
  const setPlaces = (p: Record<string, Place>) => { now.current.places = p; setPlacesNow(p); };
  const placeOf = (n: number): Place | null => now.current.places[now.current.sides[n].at] ?? null, mine = () => placeOf(now.current.on);
  const titleOf = (at: string) => now.current.places[at]?.title ?? (at === DISK ? 'Disk' : at === HERE ? 'This computer' : at === PC ? 'PC' : list.find((s) => s.id === at)?.title ?? 'Server');
  const setOn = (n: number) => { now.current.on = n; setOnNow(n); };
  const setSide = (n: number, c: Partial<Side>) => { const s = [...now.current.sides] as [Side, Side]; s[n] = { ...s[n], ...c }; now.current.sides = s; setSidesNow(s); };
  const setLook = (l: Look) => { now.current.look = l; keepLook(l); setLookNow(l); };

  /** The lines of a panel: the way up, then folders and files. */
  const rowsOf = (n: number): string[] => { const { sides: s, look: l } = now.current, p = placeOf(n); return !p ? [] : [...(p.up(s[n].dir) === null ? [] : [UP]), ...sorted(s[n].list, l).map((e) => e.id)]; };

  /** Reads a folder into a panel. `cur`: the line the cursor stands on then, by id or by name. */
  const turn = useRef([0, 0]);
  /** Where a panel is on its way to, so that a refresh in between does not lead it back. */
  const aim = useRef<({ dir: string; cur?: { id?: string; name?: string } } | null)[]>([null, null]);
  const show = async (n: number, dir: string, cur?: { id?: string; name?: string }) => {
    const p = placeOf(n), mineNow = ++turn.current[n];
    if (!p) return;
    let at = p.has(dir) ? dir : p.top, list: Entry[];
    aim.current[n] = { dir, cur };
    setReading((x) => x + 1);
    // A folder that is gone: the nearest one above it that is still there.
    try { for (;;) { try { list = await p.list(at, true); break; } catch (e) { if (p.has(at) || at === p.top) throw e; at = p.up(at) ?? p.top; } } } finally { if (turn.current[n] === mineNow) aim.current[n] = null; if (live.current) setReading((x) => x - 1); }
    if (!live.current || placeOf(n) !== p || turn.current[n] !== mineNow) return;
    const was = now.current.sides[n], stays = was.dir === at, lines = rowsOf(n), i = lines.indexOf(was.cur);
    setSide(n, { dir: at, list, marks: stays ? new Set([...was.marks].filter((id) => list.some((e) => e.id === id))) : new Set() });
    const then = rowsOf(n), want = cur?.id ?? (cur?.name !== undefined ? list.find((e) => p.same(e.name, cur.name!))?.id : undefined);
    // What the cursor stood on is gone: the line that took its place.
    setSide(n, { cur: want && then.includes(want) ? want : stays && then.includes(was.cur) ? was.cur : stays ? then[Math.min(Math.max(i, 0), then.length - 1)] ?? UP : then[0] ?? UP });
  };
  /** Shows again what the panels look at, or those of them that look at one of these places. */
  const both = async (cur?: { name?: string; id?: string }, n = now.current.on, only?: string[]) => { const one = async (k: number, c?: { name?: string; id?: string }) => { const s = now.current.sides[k], on = aim.current[k]; if (!only || only.includes(s.at)) await show(k, on?.dir ?? s.dir, on ? on.cur : c); }; await Promise.all([one(n, cur), one(1 - n)]); };

  const failed = (e: unknown) => {
    if (!live.current || e instanceof VaultClosed || e instanceof Stopped) return;
    // On the public page the question for the sign-in stands there already.
    if (isGuest()) { setAsk(null); setView(null); return; }
    setNote(words(e));
  };
  /** The questions while a server is connected. One at a time; each ends with no when GateCape locks or FM is closed. */
  const row = useRef<Promise<unknown>>(Promise.resolve()), deny = useRef<(() => void) | null>(null);
  const question = <T,>(make: (done: (x: T) => void) => Asked, no: T): Promise<T> => {
    const p = row.current.then(() => new Promise<T>((ok) => {
      if (!live.current || isLocked()) return ok(no);
      const done = (x: T) => { deny.current = null; if (live.current) setAsked(null); ok(x); };
      deny.current = () => done(no); setAsked(make(done));
    }));
    row.current = p; return p;
  };
  const asks = useRef<Asks>({
    newKey: (server, key, was) => question((done) => ({ server, now: key, was, done }), false),
    ask: (q) => question<Answer | null>((done) => ({ q, done }), null),
    note: (t) => { if (live.current) setNote(t); }, live: () => live.current, idle: IDLE_MS,
  }).current;
  /** Closes the lines to the servers, once nothing is on its way over them. */
  const settle = () => { if (ending.current && !working.current && !saving.current) { ending.current = false; lines.current?.(); } };
  const hangUp = () => { ending.current = true; settle(); };
  /** A place is let go: whatever the window shows of it goes. */
  const lose = (at: string) => {
    closings.current[at] = (closings.current[at] ?? 0) + 1;
    if (busy.current.includes(at)) { stop.current = true; asking.current?.(null, false); }
    const { [at]: gone, ...rest } = now.current.places;
    if (!gone) return;
    setPlaces(rest);
    now.current.sides.forEach((s, n) => { if (s.at === at) { turn.current[n]++; aim.current[n] = null; } });
    now.current.sides = now.current.sides.map((s) => (s.at === at ? { ...EMPTY, at, dir: s.dir } : s)) as [Side, Side]; setSidesNow(now.current.sides);
    setAsk((a) => (a?.kind === 'places' ? a : null)); setFind(null); setView((v) => (v?.at === at ? null : v));
  };
  /** Opens a place in a panel, or shows it there if it is open. */
  const enter = useCallback(async (n: number, at: string) => {
    if (isLocked()) return;
    if (ending.current) { setNote('The file on its way is just being finished. Try again in a moment.'); return; }
    const before = now.current.sides[n], had = now.current.places[at];
    setAsk(null); setFind(null);
    if (before.at !== at) { turn.current[n]++; aim.current[n] = null; const other = now.current.sides[1 - n]; setSide(n, { ...EMPTY, at, dir: had ? (other.at === at ? other.dir : had.home ?? had.top) : '' }); }
    if (had) { if (before.at !== at) await show(n, now.current.sides[n].dir).catch(failed); return; }
    setOpening(at); setSaying('');
    try {
      let p: Place | null;
      if (at === DISK) { used.current = true; p = await openDiskPlace(); }
      // The browser shows its own window for this, and only right at a press.
      else if (at === HERE) p = await openLocal();
      else {
        const m = await import('../lib/fm/server');
        lines.current = m.closeLines;
        const s = await m.openServer(at, (t) => { if (live.current) setSaying(t); }, asks);
        if (live.current && !isLocked()) { void s.line.over.then(() => { if (live.current && now.current.places[at] === s) lose(at); }); }
        p = s;
      }
      if (!live.current || isLocked()) { if (at !== DISK && at !== HERE) lines.current?.(); return; }
      if (!p) { if (now.current.sides[n].at === at) setSide(n, { ...before }); return; }
      setPlaces({ ...now.current.places, [at]: p });
      await Promise.all([0, 1].map((k) => { const s = now.current.sides[k]; return s.at === at ? show(k, isGuest() && k === 1 ? 'f2' : s.dir || p.home || p.top) : undefined; }));
    } catch (e) { failed(e); } finally { if (live.current) setOpening((o) => (o === at ? null : o)); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** The servers of the SSH client. */
  const readServers = () => { if (!isGuest()) void import('../lib/fm/server').then((m) => m.servers()).then((l) => { if (live.current) setList(l); }).catch(() => {}); };
  useEffect(() => {
    live.current = true;
    if (isGuest()) void enter(0, DISK);
    // Opened from Projects at a server: its files, by the press there.
    else if (start?.is === 'open') void enter(0, start.id);
    readServers();
    const t = setInterval(() => setTime(clock(Date.now())), 5000);
    const off = onDiskClosed(() => lose(DISK));
    const lock = onLock(() => {
      if (!isLocked()) return;
      const el = document.activeElement; if (el instanceof HTMLElement && el.closest('.modal.fm, .fmserver')) el.blur();
      deny.current?.(); setForm(null); setAsk(null);
      for (const at of Object.keys(now.current.places)) lose(at);
      hangUp();
    });
    const look = () => { if (document.hidden || working.current) return; void Promise.all(Object.values(now.current.places).map((p) => p.again())).then(() => both()).catch(() => {}); };
    const news = onDiskChanged(look), more = onToolsArrived(readServers);
    document.addEventListener('visibilitychange', look);
    return () => { live.current = false; stop.current = true; deny.current?.(); clearInterval(t); off(); lock(); news(); more(); document.removeEventListener('visibilitychange', look); if (used.current) closeDisk(); hangUp(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- where one is ----------
  const at = () => now.current.sides[now.current.on];
  const here = (): Entry | undefined => at().list.find((e) => e.id === at().cur);
  /** What a step is for: the marked ones, or the one under the cursor. */
  const chosen = (): Entry[] => { const s = at(), m = sorted(s.list.filter((e) => s.marks.has(e.id)), now.current.look), h = here(); return m.length ? m : h ? [h] : []; };
  const cursor = (n: number, id: string) => setSide(n, { cur: id });
  const mark = (n: number, ids: string[], how?: boolean) => { const m = new Set(now.current.sides[n].marks); for (const id of ids) if (id !== UP) { if (how ?? !m.has(id)) m.add(id); else m.delete(id); } setSide(n, { marks: m }); };
  const step = (by: number) => { const r = rowsOf(now.current.on), i = r.indexOf(at().cur); if (r.length) cursor(now.current.on, r[Math.max(0, Math.min(r.length - 1, i + by))]); };
  const markStep = () => { mark(now.current.on, [at().cur]); step(1); };
  const enterDir = (n: number, id: string) => {
    const p = placeOf(n), s = now.current.sides[n];
    if (!p) return;
    setFind(null);
    const up = id === UP ? p.up(s.dir) : null;
    void (id === UP ? (up === null ? Promise.resolve() : show(n, up, { id: s.dir })) : (s.list.find((e) => e.id === id)?.odd && p.real ? p.real(id) : Promise.resolve(id)).then((dir) => show(n, dir))).catch(failed);
  };
  const open = (n: number, id: string) => { const e = now.current.sides[n].list.find((x) => x.id === id); setOn(n); if (id === UP || e?.folder) enterDir(n, id); else if (e) { cursor(n, id); setView({ e, at: now.current.sides[n].at }); } };
  // The line of the cursor is always in sight.
  useEffect(() => { lists.current[on]?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [sides, on, look]);

  // ---------- work ----------
  /** One piece of work with files at a time. Afterwards both panels are read again, also when it broke off, unless it only `reads`. Work that changes something begins with a fresh list. */
  const run = async (what: string, of: number, f: (h: Hand) => Promise<void>, cur?: { name?: string } | 'reads', at = [now.current.sides[now.current.on].at]) => {
    const ps = [...new Set(at)].map((x) => now.current.places[x]);
    if (working.current || ps.some((p) => !p)) return;
    working.current = true; stop.current = false; busy.current = at; setAsk(null); setNote(null);
    setJob({ what, name: '', part: 0, done: 0, of });
    let always: Same | null = null;
    const hand: Hand = {
      stopped: () => stop.current || !live.current,
      say: (name, part, done) => { if (live.current) setJob((j) => j && { ...j, name, part, done }); },
      same: (name) => (always ? Promise.resolve(always) : aside(() => new Promise((ok) => { if (stop.current || !live.current) return ok(null); asking.current = (a, all) => { asking.current = null; if (all) always = a; setAsk(null); ok(a); }; setAsk({ kind: 'same', name }); }))),
    };
    const n = now.current.on;
    try { await during(async () => { if (cur !== 'reads') { await Promise.all(ps.map((p) => p.again())); if (hand.stopped()) throw new Stopped(); } await f(hand); }); } catch (e) { if (cur !== 'reads') cur = undefined; failed(e); }
    working.current = false; busy.current = [];
    settle();
    if (!live.current) return;
    setJob(null);
    if (cur !== 'reads') { try { await Promise.all([...new Set(at)].map((x) => now.current.places[x]?.again())); } catch (e) { failed(e); } await both(cur, n, at).catch(failed); }
  };
  const skipped = ({ left, kept }: { left: string[]; kept: string[] }) => {
    const some = (l: string[]) => `${l.slice(0, 8).join(', ')}${l.length > 8 ? ` and ${l.length - 8} more` : ''}.`;
    const say = [left.length ? `Left out, because ${left.length === 1 ? 'it is' : 'they are'} a link to a folder or no plain file: ${some(left)}` : '', kept.length ? `Copied, but not deleted where ${kept.length === 1 ? 'it was' : 'they were'}, because it changed meanwhile or both names lead to the same file: ${some(kept)}` : ''].filter(Boolean);
    if (say.length && live.current) setNote(say.join(' '));
  };
  /** Counting ends with the window and at a lock. */
  const away = () => !live.current || isLocked();
  /** The place a typed path is meant in: one from the top ("/Work/") in the other panel's, a name alone in this one's. */
  const doCarry = (move: boolean, list: Entry[], typed: string, first: string, sure?: boolean) => void (async () => {
    const { sides: s, on: n } = now.current, own = s[n], other = s[1 - n], p = placeOf(n)!, across = other.at !== own.at && !!placeOf(1 - n) && /^[/~]/.test(typed.trim()), q = across ? placeOf(1 - n)! : p;
    try {
      const to = across && typed === first ? { dir: other.dir } as { dir: string; name?: string } : await target(q, across ? q.home ?? q.top : own.dir, typed, !across && move && list.length === 1 ? list[0] : undefined);
      if (to.name !== undefined && list.length > 1) throw new Error(`There is no folder "${to.name}". Make it first.`);
      if (isGuest()) { setAsk(null); void needAccount(); return; }
      // On its way out of the Disk a file is as good as downloaded: the same question.
      const risky = across && !sure && own.at === DISK ? await chatRisks(p, list) : [];
      if (risky.length) return setAsk({ kind: 'risky', list: risky, go: () => doCarry(move, list, typed, first, true) });
      const c = move && !across ? null : await count(p, list, away);
      let left = { left: [] as string[], kept: [] as string[] };
      // Inside one place whole folders move in one step.
      await run(move ? 'Moving' : 'Copying', !c ? list.length : c.more ? 0 : c.files, async (h) => { left = await carry(p, list, q, to.dir, move, to.name, h); }, to.name && !across && to.dir === own.dir ? { name: to.name } : undefined, across ? [own.at, other.at] : [own.at]);
      skipped(left);
    } catch (e) { failed(e); }
  })();
  const doUpload = (files: File[], n = now.current.on) => {
    const p = placeOf(n), dir = now.current.sides[n].dir;
    if (!files.length || !p) return;
    if (isGuest()) { void needAccount(); return; }
    setOn(n);
    void run('Uploading', files.length, (h) => bring(files, p, dir, h), { name: files[0].name });
  };
  /** Files and folders dropped into a panel. */
  const doDrop = (items: DataTransferItemList, n: number) => {
    const p = placeOf(n), dir = now.current.sides[n].dir;
    if (!p || working.current) return;
    if (isGuest()) { void needAccount(); return; }
    const d = dropped(items);
    setOn(n);
    void (async () => { const l = await d.list; if (!l.length) return; const c = await count(d.place, l); await run('Uploading', c.files, async (h) => { await carry(d.place, l, p, dir, false, undefined, h); }, { name: l[0].name }); })().catch(failed);
  };
  /** Only what the question named: if there is something else inside by now, it is asked again. */
  const doDelete = (list: Entry[], seen: Sum) => { const p = mine()!; return run('Deleting', 0, async (h) => { const n = await count(p, list, h.stopped); if (n.files !== seen.files || n.folders !== seen.folders || (!seen.more && n.bytes !== seen.bytes)) throw new Error('This was changed meanwhile, on another device or by somebody else. Nothing was deleted. Look at it and delete it again.'); await p.remove(list, h.stopped); }); };
  const doFolder = (name: string) => { const p = mine()!, dir = at().dir; return run('Making the folder', 0, async () => { still(p, dir); await p.makeFolder(dir, name.trim()); }, { name: name.trim() }); };
  /** `sure`: the person was asked about files of chats that can run a program. */
  const doDownload = (sure?: Entry[]) => {
    const list = sure ?? chosen().filter((e) => !e.folder), p = mine();
    if (!p) return;
    if (!list.length) return setNote('Choose a file. A folder is downloaded by marking the files in it.');
    const risky = list.filter(chatRuns);
    if (!sure && risky.length) return setAsk({ kind: 'risky', list: risky, go: () => doDownload(list) });
    void run('Downloading', list.length, async (h) => { for (const [i, e] of list.entries()) { if (h.stopped()) throw new Stopped(); h.say(e.name, 0, i); const data = await p.read(e, (x) => h.say(e.name, x, i)); await aside(() => keepFile(data, e.name)); } }, 'reads');
  };
  const doEdit = (e: Entry | undefined) => {
    const p = mine(), s = at();
    if (!p) return;
    if (!e || e.folder) return setNote('Choose a text file to edit.');
    void run('Opening', 0, async () => { const { remote, bytes } = await p.open(e), { readBytes } = await import('../lib/code/store'), r = readBytes(e.name, bytes); if ('error' in r) throw new Error(r.error); if (live.current && !stop.current) { setView(null); setEdit({ name: e.name, at: s.at, dir: s.dir, text: r.file.text, crlf: !!r.file.crlf, remote, ...(s.at === DISK ? {} : { title: p.title }), ...(s.at === HERE ? { local: { place: p, was: bytes } } : {}) }); } }, 'reads');
  };
  const doText = (typed: string) => {
    const p = mine()!, name = p.clean(typed.trim()), s = at();
    if (!name) return setNote('This cannot be a name.');
    if (s.list.some((e) => p.same(e.name, name))) return setNote(`There is something called "${name}" here already.`);
    setAsk(null); setEdit({ name, at: s.at, dir: s.dir, text: '', crlf: false, leads: p.leads, ...(s.at === DISK ? {} : { title: p.title }), ...(s.at === HERE ? { local: { place: p } } : {}) });
  };
  /** The editor saved: the panels show it. If its place was closed before, the save has opened it. If it was let go while the save ran, it stays closed, and the text goes too. */
  const wrote = async (name: string, lost: boolean, f: Editing) => {
    if (lost) setNote(`Its folder is no longer there. "${name}" was saved at the top of your Disk.`);
    const p = now.current.places[f.at], n = now.current.sides[now.current.on].at === f.at ? now.current.on : 1 - now.current.on;
    if (p) return p.again().then(() => both({ name }, n, [f.at])).catch(failed);
    if (began.current.closed && began.current.closings === (closings.current[f.at] ?? 0) && !isLocked()) { if (now.current.sides[n].at === f.at) return enter(n, f.at); return; }
    setEdit(null); setDirty(false);
  };
  // A new version reloads the page, and so may the person: not over a text or a form that is not saved, nor in the middle of work.
  const held = useRef(false); held.current = (!!edit && dirty) || !!form;
  useEffect(() => {
    const on = (e: Event) => { if (held.current || working.current) e.preventDefault(); }, names = ['beforeunload', 'gatecape-reload'];
    names.forEach((n) => window.addEventListener(n, on)); return () => names.forEach((n) => window.removeEventListener(n, on));
  }, []);

  /** The menu of places, for one of the panels. */
  const menu = (n: number) => { if (working.current) return; setFind(null); setOn(n); readServers(); setAsk({ kind: 'places', n }); };
  const press = (k: number) => {
    const p = mine();
    if (k === 1) return setAsk({ kind: 'help' });
    if (k === 10) return leave();
    if (!p || working.current) return;
    setFind(null);
    const list = chosen(), s = now.current.sides, h = here();
    if (k === 2) return picker.current?.click();
    if (k === 3) return h ? (h.folder ? open(now.current.on, h.id) : setView({ e: h, at: at().at })) : undefined;
    if (k === 4) return doEdit(h);
    if (k === 7) return setAsk({ kind: 'folder' });
    if (k === 9) return doDownload();
    if (!list.length) return setNote('Choose something first: put the cursor on it, or mark several.');
    if (k === 8) return void counting(count(p, list, away)).then((inside) => setAsk({ kind: 'delete', list, inside })).catch(failed);
    const o = s[1 - now.current.on], q = o.at === at().at ? p : placeOf(1 - now.current.on), other = q ? o.dir : at().dir, to = (q ?? p).path(other);
    setAsk({ kind: 'carry', move: k === 6, list, first: (q && q !== p) || other !== at().dir ? (to === '/' ? to : `${to}/`) : list.length === 1 ? list[0].name : `${to === '/' ? '' : to}/` });
  };
  const counting = async <T,>(p: Promise<T>): Promise<T> => { setReading((x) => x + 1); try { return await p; } finally { if (live.current) setReading((x) => x - 1); } };
  const [sure, setSure] = useState(false);
  const leave = () => (working.current || dirty ? setSure(true) : onClose());
  const seek = (t: string) => { setFind(t); const r = rowsOf(now.current.on), l = r.map((id) => at().list.find((e) => e.id === id)).filter((e): e is Entry => !!e), f = findName(l, t, Math.max(0, l.findIndex((e) => e.id === at().cur))); if (f) cursor(now.current.on, f.id); };

  // ---------- keys ----------
  // Before the page's own way with Escape (lib/escape.ts), which closes the window on top.
  const busyWith = !!(ask || note || view || edit || sure || form || asked);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    // Under the lock screen nothing here acts, also not a button or a field that still has the focus.
    if (isLocked()) { const el = e.target; if (el instanceof HTMLElement && el.closest('.modal.fm, .fmserver')) { swallow(e); el.blur(); } return; }
    if (e.defaultPrevented || e.isComposing || busyWith || document.querySelector(OVER)) return;
    const t = e.target as HTMLElement | null, typing = !!t?.closest?.('input, textarea, select'), inFind = t?.getAttribute?.('name') === 'fm-find';
    if (typing && !inFind) return;
    // Something outside this window, or one of its buttons reached with the keyboard, keeps its own Enter and Space.
    if ((e.key === 'Enter' || e.key === ' ') && t?.closest?.('button, a')) return;
    const f = /^F(\d+)$/.exec(e.key) ?? (e.altKey && !e.ctrlKey && !e.metaKey ? /^Digit(\d)$/.exec(e.code) : null);
    const take = () => { e.preventDefault(); touchDisk(); };
    // The menu of places: with Alt as people know it, with Shift where the system keeps Alt for itself.
    const m = /^F([12])$/.exec(e.key);
    if (m && (e.altKey || e.shiftKey) && !e.ctrlKey && !e.metaKey) { take(); if (!e.repeat) menu(Number(m[1]) - 1); return; }
    if (f) { const k = Number(f[1]) || 10; if (k > 10 || e.ctrlKey || e.metaKey) return; take(); if (!e.repeat) { if (e.shiftKey && k === 4) { if (mine() && !working.current) setAsk({ kind: 'text' }); } else press(k); } return; }
    if (!mine()) { if (e.key === 'Enter' && !opening && t === document.body) { take(); void enter(now.current.on, at().at); } else if (e.key === 'Tab' && !e.shiftKey && t === document.body && Object.keys(now.current.places).length) { take(); setOn(1 - now.current.on); } return; }
    const n = now.current.on, el = lists.current[n], lines = Math.max(1, Number(el?.dataset.lines) || 1), brief = el?.dataset.view === 'brief';
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (e.code === 'KeyA' && !inFind) { take(); mark(n, at().list.map((x) => x.id), at().marks.size < at().list.length); }
      return;
    }
    if (e.altKey) return;
    const shift = e.shiftKey && !inFind;
    switch (e.key) {
      case 'ArrowDown': take(); return shift ? markStep() : step(1);
      case 'ArrowUp': take(); if (shift) mark(n, [at().cur]); return step(-1);
      case 'ArrowRight': if (inFind) return; take(); return step(lines);
      case 'ArrowLeft': if (inFind) return; take(); return step(-lines);
      case 'PageDown': take(); return step(lines * (brief ? 2 : 1));
      case 'PageUp': take(); return step(-lines * (brief ? 2 : 1));
      case 'Home': if (inFind) return; take(); return step(-1e9);
      case 'End': if (inFind) return; take(); return step(1e9);
      case 'Tab': if (e.shiftKey) return; take(); setFind(null); return setOn(1 - n);
      case 'Enter': take(); setFind(null); return open(n, at().cur);
      case 'Insert': take(); return markStep();
      case 'Delete': if (inFind) return; take(); return press(8);
      // Not the way out here: pressed by habit it would take the whole window away.
      case 'Escape': take(); if (find !== null) setFind(null); else setSide(n, { marks: new Set() }); return;
      case 'Backspace': if (inFind) { if (!find) { take(); setFind(null); } return; } take(); return enterDir(n, UP);
      case ' ': if (inFind) return; take(); return markStep();
      default: if (!inFind && [...e.key].length === 1) { take(); seek(e.key); }
    }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', f, true); return () => window.removeEventListener('keydown', f, true); }, []);

  // ---------- the panels ----------
  const drop = (e: DragEvent, n: number) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); setOver(null); doDrop(e.dataTransfer.items, n); };
  const s = sides[on], doing = !!job, place = places[s.at] ?? null, twins = !place && sides[0].at === sides[1].at;
  const shut = (n: number) => <Shut title={titleOf(sides[n].at)} at={sides[n].at} opening={opening === sides[n].at} saying={saying} onOpen={() => void enter(n, sides[n].at)} onOther={() => menu(n)} />;
  const button = (name: string, label: ReactNode, f: () => void, more: object = {}) => <button name={name} onMouseDown={keepFocus} onClick={f} {...more}>{label}</button>;
  const unsaved = edit && dirty ? { title: 'Close without saving?', text: `Your changes in "${edit.name}" are not saved yet.`, yes: 'Close without saving' } : job ? { title: `${job.what} is not finished`, text: 'The file on its way is finished, the others are left out.', yes: 'Stop and close' } : null;
  return (<>
    <ToolBox name="FM" back="fm-back" onClose={onClose} unsaved={unsaved} over="fmback" box="fm" full="fm" wide>
      <div className="fmwin" data-fm={place ? 'open' : 'closed'} data-job={job ? job.what : undefined} onPointerDown={touchDisk} onKeyDown={touchDisk}>
        <div className="fmmenu" role="toolbar" aria-label="Panels">
          {button('fm-mark', 'Mark', () => markStep(), { disabled: !place })}
          {button('fm-all', s.marks.size && s.marks.size === s.list.length ? 'Mark none' : 'Mark all', () => mark(on, s.list.map((x) => x.id), s.marks.size < s.list.length), { disabled: !s.list.length })}
          {button('fm-search', 'Find', () => setFind(find === null ? '' : null), { disabled: !place, 'aria-pressed': find !== null })}
          {button('fm-sort', <>Sort: {SORTS.find(([k]) => k === look.by)![1]} <i aria-hidden="true">{look.down ? '\u2193' : '\u2191'}</i></>, () => setAsk({ kind: 'sort' }))}
          {button('fm-view', look.view === 'brief' ? 'Details' : 'Columns', () => setLook({ ...look, view: look.view === 'brief' ? 'full' : 'brief' }), { className: 'fmwide' })}
          {button('fm-text', 'New text', () => setAsk({ kind: 'text' }), { disabled: !place || doing })}
          <span className="fmclock" aria-hidden="true">{time}</span>
        </div>
        <div className="fmtabs" role="tablist" aria-label="Panel">{[0, 1].map((n) => <button key={n} role="tab" name={`fm-tab-${n}`} aria-selected={on === n} onClick={() => setOn(n)}><b>{n + 1}</b> {places[sides[n].at] ? `${sides[n].at === DISK ? '' : `${titleOf(sides[n].at)}:`}${places[sides[n].at].path(sides[n].dir)}` : titleOf(sides[n].at)}</button>)}</div>
        <div className="fmpanels" data-on={on}>
          {[0, 1].map((n) => <Panel key={n} n={n} on={on === n} side={sides[n]} place={places[sides[n].at] ?? null} title={titleOf(sides[n].at)} shut={twins || places[sides[n].at] ? null : shut(n)} look={look} over={over === n} find={on === n ? find : null} keep={(el) => { lists.current[n] = el; }}
            onSeek={seek} onFindEnd={() => setFind(null)} onGo={() => menu(n)}
            onOn={() => { if (now.current.on !== n) { setFind(null); setOn(n); } }} onCursor={(id) => cursor(n, id)} onOpen={(id) => open(n, id)} onMark={(ids, how) => mark(n, ids, how)}
            onOver={(e) => { if (places[sides[n].at] && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(n); } }} onOut={() => setOver(null)} onDrop={(e) => drop(e, n)} />)}
          {twins && shut(on)}
        </div>
        <div className="fmline" role="status" data-fm-line>
          {job ? <><span className="grow">{job.what}{job.name ? ` ${job.name}` : '…'}{job.of > 1 ? ` (${Math.min(job.done + 1, job.of)} of ${job.of})` : ''}{job.part > 0 ? `, ${Math.round(job.part * 100)}%` : ''}</span><button name="fm-stop" disabled={job.stopping} onClick={() => { stop.current = true; setJob({ ...job, stopping: true }); }}>{job.stopping ? 'Stopping…' : 'Stop'}</button></>
            : <><span className="grow">{reading > 0 ? 'One moment…' : place ? `${place.title}:${place.path(s.dir)}>` : `${titleOf(s.at)}:>`}</span>{place?.free != null && <span>{sizeText(place.free)} free</span>}</>}
        </div>
        <div className="fmkeys" role="toolbar" aria-label="Keys">{KEYS.map(([label, key], i) => <button key={key} name={`fm-f${i + 1}`} title={`${label} (${key})`} disabled={(!place || doing) && i > 0 && i < 9} onMouseDown={keepFocus} onClick={() => press(i + 1)}><i>{i + 1}</i><span>{label}</span></button>)}</div>
        <input ref={picker} type="file" name="fm-files" multiple hidden onChange={(e) => { doUpload([...(e.target.files ?? [])]); e.target.value = ''; }} />

        {view && places[view.at] && <Viewer entry={view.e} read={() => during(() => places[view.at].read(view.e))} onClose={() => setView(null)} onEdit={() => doEdit(view.e)} onError={(e) => { setView(null); failed(e); }} />}
        {edit && <Editor key={edit.at + edit.dir + edit.name} file={edit} place={places[edit.at] ?? null} asks={asks} onDirty={setDirty} onSaving={(on) => { saving.current = on; if (on) began.current = { closed: !now.current.places[edit.at], closings: closings.current[edit.at] ?? 0 }; else settle(); }} onSaved={(name, lost) => void wrote(name, lost, edit)} onClose={() => { setEdit(null); setDirty(false); }} />}

        {ask?.kind === 'carry' && <Line title={ask.move ? 'Move or rename' : 'Copy'} label={`${ask.move ? 'Move or rename' : 'Copy'} ${named(ask.list)} to${sides[1 - on].at !== s.at && places[sides[1 - on].at] ? ` ${titleOf(sides[1 - on].at)}` : ''}`} first={ask.first} go={ask.move ? 'Move' : 'Copy'} onClose={() => setAsk(null)} onGo={(t) => doCarry(ask.move, ask.list, t, ask.first)}
          hint={sides[1 - on].at !== s.at && places[sides[1 - on].at] ? `A path that starts with / is on ${titleOf(sides[1 - on].at)}.${ask.list.length === 1 ? ` A name alone stays on ${titleOf(s.at)}.` : ''}` : ask.list.length === 1 ? `A folder, or a new name.${ask.move ? ' A name alone renames it.' : ''}` : 'A folder, such as /Photos/.'} />}
        {ask?.kind === 'folder' && <Line title="New folder" label="Name of the new folder" first="" go="Make it" onClose={() => setAsk(null)} onGo={(t) => void doFolder(t)} />}
        {ask?.kind === 'text' && <Line title="New text" label="Name of the new text file" first="" go="Write it" onClose={() => setAsk(null)} onGo={doText} />}
        {ask?.kind === 'places' && <Places n={ask.n} at={sides[ask.n].at} places={places} servers={list} local={hasLocal()} pc={hasPc()} onClose={() => setAsk(null)} onGo={(id) => { if (id !== DISK && isGuest()) { setAsk(null); void needAccount('Servers and folders of your computer open in GateCape with a free account.'); return; } void enter(ask.n, id); }}
          onAdd={() => { setAsk(null); if (isGuest()) void needAccount('Servers are kept in your account, their passwords and keys in your Vault. That works with a free GateCape account.'); else setForm({ n: ask.n }); }} onEdit={(id) => { setAsk(null); setForm({ id, n: ask.n }); }} onPath={place ? () => setAsk({ kind: 'go', n: ask.n }) : undefined} />}
        {ask?.kind === 'go' && place && <Line title="Go to a folder" label={`Folder on ${s.at === DISK ? 'the ' : ''}${place.title}`} first={place.path(sides[ask.n].dir)} go="Go" onClose={() => setAsk(null)} onGo={(t) => void target(place, sides[ask.n].dir, t).then((x) => { if (x.name !== undefined) throw new Error(`There is no folder "${x.name}".`); setAsk(null); return show(ask.n, x.dir); }).catch(failed)} />}
        {ask?.kind === 'sort' && <Box label="Sort" onClose={() => setAsk(null)}><b>Sort by</b><div className="fmpick">{SORTS.map(([k, label]) => <button key={k} name={`fm-by-${k}`} aria-pressed={look.by === k} autoFocus={look.by === k} onClick={() => { setLook({ ...look, by: k, down: look.by === k ? !look.down : k === 'size' || k === 'time' }); setAsk(null); }}>{label}{look.by === k ? (look.down ? ' \u2193' : ' \u2191') : ''}</button>)}</div><p>Choosing the same again turns the order round.</p></Box>}
        {ask?.kind === 'delete' && <Box label="Delete" red onClose={() => setAsk(null)}>
          <b>Delete {named(ask.list)}?</b>
          <p>{ask.inside.folders ? `With everything inside: ${ask.inside.more ? 'more than ' : ''}${things(ask.inside.files, 'file')} in ${things(ask.inside.folders, 'folder')}. ` : ''}{s.at === DISK ? '' : `From ${titleOf(s.at)}. `}This cannot be undone.</p>
          <div className="fmgo"><button name="fm-deleteyes" autoFocus onClick={() => void doDelete(ask.list, ask.inside)}>Delete</button><button name="fm-no" onClick={() => setAsk(null)}>Cancel</button></div>
        </Box>}
        {ask?.kind === 'risky' && <Box label="From a chat" red onClose={() => setAsk(null)}>
          <b>Save {named(ask.list)}?</b>
          <p>This came from a chat. {RUNS}</p>
          <div className="fmgo"><button name="fm-riskyyes" onClick={ask.go}>Save it</button><button name="fm-no" autoFocus onClick={() => setAsk(null)}>Cancel</button></div>
        </Box>}
        {ask?.kind === 'same' && <SameBox name={ask.name} more={!!job && job.of > 1} onGo={(a, all) => asking.current?.(a, all)} />}
        {ask?.kind === 'help' && <Help onClose={() => setAsk(null)} />}
        {note && <Box label="Message" red onClose={() => setNote(null)}><p role="alert" data-fm-note>{note}</p><div className="fmgo"><button name="fm-ok" autoFocus onClick={() => setNote(null)}>OK</button></div></Box>}
        {sure && unsaved && <Box label={unsaved.title} red onClose={() => setSure(false)}><b>{unsaved.title}</b><p>{unsaved.text}</p><div className="fmgo"><button name="fm-leave" onClick={onClose}>{unsaved.yes}</button><button name="fm-stay" autoFocus onClick={() => setSure(false)}>Stay here</button></div></Box>}
      </div>
    </ToolBox>
    <Suspense fallback={null}>
      {form && <ServerForm id={form.id} onClose={() => { setForm(null); readServers(); }} onSaved={(srv) => { if (now.current.places[srv.id]) { hangUp(); lose(srv.id); } readServers(); const n = form.n; if (!form.id) setTimeout(() => { if (live.current) void enter(n, srv.id); }); }} />}
      {asked && <ServerAsk asked={asked} />}
    </Suspense>
  </>);
}
/** Stands in a panel whose place is not open. */
function Shut({ title, at, opening, saying, onOpen, onOther }: { title: string; at: string; opening: boolean; saying: string; onOpen: () => void; onOther: () => void }) {
  const disk = at === DISK;
  return <Box label={disk ? 'Your Disk is locked' : title} className="fmlock">
    <b>{opening ? (disk ? 'Opening your Disk…' : saying || 'Connecting…') : disk ? 'Your Disk is locked' : at === HERE ? 'No folder of this computer is open' : `${title} is not connected`}</b>
    <p>{disk ? 'FM shows the files of your Disk. Its key is in your Vault.' : at === HERE ? 'Choose a folder of this computer. FM sees only this folder.' : 'Its password or key is in your Vault.'}</p>
    <div className="fmgo"><button name="fm-open" disabled={opening} onClick={onOpen}>{disk ? 'Open' : at === HERE ? 'Choose' : 'Connect'}</button><button name="fm-other" onClick={onOther}>Another place</button></div>
  </Box>;
}
/** A press of a button leaves the keyboard with the panels, so that Enter does not press it again. */
const keepFocus = (e: MouseEvent) => e.preventDefault();

interface PanelProps {
  n: number; on: boolean; side: Side; place: Place | null; title: string; shut: ReactNode; look: Look; over: boolean; find: string | null; keep: (el: HTMLDivElement | null) => void;
  onSeek: (t: string) => void; onFindEnd: () => void; onGo: () => void; onOn: () => void; onCursor: (id: string) => void; onOpen: (id: string) => void; onMark: (ids: string[], how?: boolean) => void;
  onOver: (e: DragEvent) => void; onOut: () => void; onDrop: (e: DragEvent) => void;
}
const ROW = { fine: 22, coarse: 40 };
function Panel({ n, on, side, place, title, shut, look, over, find, keep, onSeek, onFindEnd, onGo, onOn, onCursor, onOpen, onMark, onOver, onOut, onDrop }: PanelProps) {
  const box = useRef<HTMLDivElement | null>(null), [size, setSize] = useState({ w: 0, h: 0 }), touch = useRef<{ kind: string; t?: ReturnType<typeof setTimeout>; x: number; y: number; long?: boolean }>({ kind: 'mouse', x: 0, y: 0 });
  useEffect(() => { const el = box.current!, o = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); o.observe(el); return () => { o.disconnect(); clearTimeout(touch.current.t); }; }, []);
  // Fingers need larger lines, and a list that moves up and down; columns are for a mouse and a keyboard.
  const coarse = matchMedia('(pointer: coarse)').matches, brief = look.view === 'brief' && !coarse && size.w > 260, row = coarse ? ROW.coarse : ROW.fine, lines = Math.max(1, Math.floor(size.h / row));
  const list = sorted(side.list, look), up = !!place && place.up(side.dir) !== null, cur = list.find((e) => e.id === side.cur), marked = side.list.filter((e) => side.marks.has(e.id));
  const files = side.list.filter((e) => !e.folder), sum = (l: Entry[]) => sizeText(l.reduce((a, e) => a + e.size, 0));
  const down = (e: PointerEvent, id: string) => {
    clearTimeout(touch.current.t);
    touch.current = { kind: e.pointerType, x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'mouse') { const now = touch.current; now.t = setTimeout(() => { now.long = true; onOn(); onCursor(id); onMark([id]); }, 450); }
  };
  const click = (e: MouseEvent, id: string) => {
    const t = touch.current; clearTimeout(t.t);
    if (t.long) { t.long = false; return; }
    const folder = id === UP || !!side.list.find((x) => x.id === id)?.folder;
    if (t.kind === 'mouse') {
      if (on && e.shiftKey) { const ids = [...(up ? [UP] : []), ...list.map((x) => x.id)], a = ids.indexOf(side.cur), b = ids.indexOf(id); onMark(ids.slice(Math.min(a, b), Math.max(a, b) + 1), true); }
      else if (e.ctrlKey || e.metaKey) onMark([id]);
      onOn(); return onCursor(id);
    }
    // With a finger: a folder opens at once, a file at the second tap; once something is marked, a tap marks.
    if (side.marks.size && id !== UP) { onOn(); onCursor(id); return onMark([id]); }
    if (folder || (on && side.cur === id)) return onOpen(id);
    onOn(); onCursor(id);
  };
  const line = (id: string, name: string, e?: Entry) => <div key={id} id={`fm-${n}-${id}`} role="option" aria-selected={on && side.cur === id} className={`fmrow ${e ? kindOf(e) : 'dir'}${side.marks.has(id) ? ' marked' : ''}`} data-name={name} data-cur={side.cur === id || undefined}
    onPointerDown={(x) => down(x, id)} onPointerMove={(x) => { const t = touch.current; if (t.t && Math.hypot(x.clientX - t.x, x.clientY - t.y) > 8) clearTimeout(t.t); }} onPointerCancel={() => clearTimeout(touch.current.t)} onPointerUp={() => clearTimeout(touch.current.t)}
    onClick={(x) => click(x, id)} onDoubleClick={() => { if (touch.current.kind === 'mouse') onOpen(id); }} onContextMenu={(x) => { x.preventDefault(); if (touch.current.kind === 'mouse') { onOn(); onCursor(id); onMark([id]); } }}>
    <span className="fmname">{side.marks.has(id) && <i aria-label="marked">{'\u221a'}</i>}{name}</span>
    {!brief && <><span className="fmsize">{e ? (e.folder ? 'Folder' : sizeText(e.size)) : 'Up'}</span><span className="fmtime">{e ? day(e.time) : ''}</span></>}
  </div>;
  return (
    <section className={`fmpanel${on ? ' on' : ''}${over ? ' over' : ''}`} aria-label={`Panel ${n + 1}`} data-panel={n} data-path={place?.path(side.dir)} onPointerDown={(e) => { if (e.target === e.currentTarget || e.target === box.current) onOn(); }} onDragOver={onOver} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onOut(); }} onDrop={onDrop}>
      <button className="fmtitle" name={`fm-title-${n}`} title={`Places (Alt+F${n + 1} or Shift+F${n + 1})`} onMouseDown={keepFocus} onClick={onGo}>{place ? `${place.title}:${place.path(side.dir)}` : title} <i aria-hidden="true">{'\u25be'}</i></button>
      <div className="fmhead" aria-hidden="true">{brief ? <><span>Name</span><span>Name</span></> : <><span>Name</span><span className="fmsize">Size</span><span className="fmtime">Date</span></>}</div>
      <div ref={(el) => { box.current = el; keep(el); }} className={`fmlist ${brief ? 'brief' : 'full'}`} role="listbox" aria-multiselectable="true" aria-label={place ? place.path(side.dir) : title} data-view={brief ? 'brief' : 'full'} data-lines={lines} style={{ '--row': `${row}px`, '--lines': lines } as object}
        onWheel={brief ? (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) box.current!.scrollLeft += e.deltaMode ? e.deltaY * row : e.deltaY; } : undefined}>
        {up && line(UP, UP)}
        {list.map((e) => line(e.id, e.name, e))}
        {place && !list.length && <p className="fmnone">This folder is empty.</p>}
        {place?.cut?.(side.dir) && <p className="fmnone" data-fm-cut>There is more: only the first {list.length.toLocaleString()} are shown.</p>}
      </div>
      <div className="fmfoot"><span className="fmname">{cur ? cur.name : up ? UP : ''}</span>{cur && <span>{cur.folder ? 'Folder' : sizeText(cur.size)}</span>}{cur && <span className="fmtime">{day(cur.time)}</span>}</div>
      <div className={`fmsum${marked.length ? ' marked' : ''}`} data-fm-sum>{place && (marked.length ? `Marked: ${sum(marked)} in ${things(marked.length, 'item')}` : `${sum(files)}, files: ${files.length}, folders: ${side.list.length - files.length}`)}</div>
      {find !== null && <div className="fmbox fmfind" role="search"><span>Search</span><input name="fm-find" aria-label="Find a name in this folder" autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={200} value={find} onChange={(e) => onSeek(e.target.value)} onBlur={() => onFindEnd()} /></div>}
      {shut}
    </section>
  );
}

function Line({ title, label, first, go, hint, onGo, onClose }: { title: string; label: string; first: string; go: string; hint?: string; onGo: (t: string) => void; onClose: () => void }) {
  const [t, setT] = useState(first);
  return <Box label={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (t.trim()) onGo(t); }}>
    <b>{title}</b>
    <label>{label}<input name="fm-line" autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={2000} value={t} onChange={(e) => setT(e.target.value)} onFocus={(e) => { const d = first.lastIndexOf('.'); e.target.setSelectionRange(0, d > 0 && !first.endsWith('/') ? d : first.length); }} /></label>
    {hint && <p>{hint}</p>}
    <div className="fmgo"><button name="fm-go" disabled={!t.trim()}>{go}</button><button type="button" name="fm-no" onClick={onClose}>Cancel</button></div>
  </form></Box>;
}
function SameBox({ name, more, onGo }: { name: string; more: boolean; onGo: (a: Same | null, all: boolean) => void }) {
  const [all, setAll] = useState(false);
  return <Box label="There is one already" red onClose={() => onGo(null, false)}>
    <b>There is a &quot;{name}&quot; already.</b>
    {more && <label className="fmcheck"><input type="checkbox" name="fm-forall" checked={all} onChange={(e) => setAll(e.target.checked)} /> The same for all others</label>}
    <div className="fmgo"><button name="fm-replace" onClick={() => onGo('replace', all)}>Replace</button><button name="fm-both" autoFocus onClick={() => onGo('both', all)}>Keep both</button><button name="fm-skip" onClick={() => onGo('skip', all)}>Skip</button><button name="fm-cancel" onClick={() => onGo(null, false)}>Cancel</button></div>
  </Box>;
}
const HELP: [string, string][] = [
  ['Alt+F1, Alt+F2', 'choose the place of the left or the right panel; Shift does the same'], ['Tab', 'to the other panel'], ['Enter', 'open a folder, look at a file'], ['Backspace', 'one folder up'], ['Space or Insert', 'mark, for a step with several'], ['Shift and arrows', 'mark while moving'], ['Ctrl+A', 'mark all'], ['Letters', 'find a name in the folder'],
  ['F2', 'upload from this device'], ['F3', 'look at a file'], ['F4', 'edit a text'], ['Shift+F4', 'write a new text'], ['F5', 'copy to the other panel'], ['F6', 'move there, or rename'], ['F7', 'new folder'], ['F8 or Delete', 'delete'], ['F9', 'download to this device'], ['F10', 'close FM'],
];
const Help = ({ onClose }: { onClose: () => void }) => <Box label="Help" className="fmhelp" onClose={onClose}>
  <b>Two panels, each with a place of its own</b>
  <p>A place is your Disk, a server over SFTP or a folder of this computer. Press the title of a panel to choose it. Copy and Move take what is marked, or the line under the cursor, from the panel you are in to the other one. The buttons at the bottom do the same as the keys. If your keyboard has no F keys, press Alt with the number.</p>
  <dl>{HELP.map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl>
  <p>With a finger: a tap opens a folder, a second tap opens a file, and a long press marks. With a mouse, the right button marks. Files and folders can be dropped into a panel.</p>
  <div className="fmgo"><button name="fm-ok" autoFocus onClick={onClose}>Close</button></div>
</Box>;
