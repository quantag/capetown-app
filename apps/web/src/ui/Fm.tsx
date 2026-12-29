// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { ApiError, NetworkError } from '../lib/api';
import { isLocked, onLock } from '../lib/applock';
import { onDiskChanged } from '../lib/disk/changed';
import { sizeText } from '../lib/disk/disk';
import { aside, closeDisk, during, onDiskClosed, touchDisk } from '../lib/disk/files';
import { openDiskPlace } from '../lib/fm/disk';
import { findName, keepLook, kindOf, readLook, sorted, type Look, type SortBy } from '../lib/fm/look';
import type { Entry, Place } from '../lib/fm/place';
import { Stopped, bring, carry, count, still, target, type Hand, type Same } from '../lib/fm/work';
import { isGuest, needAccount } from '../lib/guest';
import { keepFile } from '../lib/keepFile';
import { H24, clock } from '../lib/time';
import { VaultClosed } from '../lib/vault/apps';
import { Box, take as swallow } from './FmBox';
import { Editor, Viewer, type Editing } from './FmFile';
import { ToolBox } from './ToolBox';
import './fm.css';

/**
 * FM, a tool in Apps: a file manager with two panels side by side, worked with the keyboard: F5 copies from the panel
 * one is in to the other one, F6 moves, F3 shows, F4 edits. Typing a name leads to it. Every key has a button too,
 * because browsers and small keyboards keep some keys for themselves, and a phone has none; there one panel is seen at
 * a time. Both panels look at the person's Disk; a panel knows its place only through lib/fm/place.ts, so that a
 * server can become one later.
 *
 * The Disk's key is asked for and held as in the other apps (lib/disk/files.ts). When it is let go, everything of the
 * Disk goes from the window; only a text that is not saved yet stays, and its Save asks the Vault again.
 */
const UP = '..';
interface Side { dir: string; list: Entry[]; cur: string; marks: Set<string> }
const EMPTY: Side = { dir: '', list: [], cur: UP, marks: new Set() };
type Ask =
  | { kind: 'carry'; move: boolean; list: Entry[]; first: string }
  | { kind: 'folder' } | { kind: 'text' } | { kind: 'go'; n: number } | { kind: 'sort' } | { kind: 'help' }
  | { kind: 'delete'; list: Entry[]; inside: { files: number; folders: number; bytes: number } }
  | { kind: 'same'; name: string };
const words = (e: unknown) => (e instanceof NetworkError ? 'No connection to the server.' : e instanceof ApiError ? String((e as any).data?.error ?? e.message) : e instanceof Error ? e.message : 'That did not work.');
const day = (t: number) => (t ? new Date(t).toLocaleString([], { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', ...H24 }).replace(',', '') : '');
const things = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const named = (l: Entry[]) => (l.length === 1 ? `"${l[0].name}"` : things(l.length, 'thing'));
const KEYS: [string, string][] = [['Help', 'F1'], ['Upload', 'F2'], ['View', 'F3'], ['Edit', 'F4'], ['Copy', 'F5'], ['Move', 'F6'], ['Folder', 'F7'], ['Delete', 'F8'], ['Download', 'F9'], ['Quit', 'F10']];
const SORTS: [SortBy, string][] = [['name', 'Name'], ['type', 'Type'], ['size', 'Size'], ['time', 'Date']];

export default function Fm({ onClose }: { onClose: () => void; guest?: boolean }) {
  const [place, setPlaceNow] = useState<Place | null>(null), [opening, setOpening] = useState(false);
  const [sides, setSidesNow] = useState<[Side, Side]>([EMPTY, EMPTY]), [on, setOnNow] = useState(0);
  const [look, setLookNow] = useState<Look>(readLook);
  const [find, setFind] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null), [note, setNote] = useState<string | null>(null);
  const [job, setJob] = useState<{ what: string; name: string; part: number; done: number; of: number; stopping?: boolean } | null>(null);
  const [view, setView] = useState<Entry | null>(null), [edit, setEdit] = useState<Editing | null>(null), [dirty, setDirty] = useState(false);
  const [over, setOver] = useState<number | null>(null);
  const [time, setTime] = useState(() => clock(Date.now()));
  // What the keys and the long steps look at: always the state of now.
  const live = useRef(true), now = useRef({ place, sides, on, look }), stop = useRef(false), working = useRef(false), used = useRef(false), picker = useRef<HTMLInputElement>(null), lists = useRef<(HTMLDivElement | null)[]>([null, null]);
  /** The answer the work waits for, where it asks about a file of the same name. */
  const asking = useRef<((a: Same | null, all: boolean) => void) | null>(null);
  /** How often the Disk was let go, and how it stood when the editor's save began. */
  const closings = useRef(0), began = useRef({ closed: false, closings: 0 });
  const setPlace = (p: Place | null) => { now.current.place = p; setPlaceNow(p); };
  const setOn = (n: number) => { now.current.on = n; setOnNow(n); };
  const setSide = (n: number, c: Partial<Side>) => { const s = [...now.current.sides] as [Side, Side]; s[n] = { ...s[n], ...c }; now.current.sides = s; setSidesNow(s); };
  const setLook = (l: Look) => { now.current.look = l; keepLook(l); setLookNow(l); };

  /** The lines of a panel: the way up, then folders and files. */
  const rowsOf = (n: number): string[] => { const { place: p, sides: s, look: l } = now.current; return !p ? [] : [...(p.up(s[n].dir) === null ? [] : [UP]), ...sorted(s[n].list, l).map((e) => e.id)]; };

  /** Reads a folder into a panel. `cur`: the line the cursor stands on then, by id or by name. */
  const show = async (n: number, dir: string, cur?: { id?: string; name?: string }) => {
    const p = now.current.place;
    if (!p) return;
    const at = p.has(dir) ? dir : p.top, list = await p.list(at);
    if (!live.current || now.current.place !== p) return;
    const was = now.current.sides[n], stays = was.dir === at, lines = rowsOf(n), i = lines.indexOf(was.cur);
    setSide(n, { dir: at, list, marks: stays ? new Set([...was.marks].filter((id) => list.some((e) => e.id === id))) : new Set() });
    const then = rowsOf(n), want = cur?.id ?? (cur?.name !== undefined ? list.find((e) => p.same(e.name, cur.name!))?.id : undefined);
    // What the cursor stood on is gone: the line that took its place.
    setSide(n, { cur: want && then.includes(want) ? want : stays && then.includes(was.cur) ? was.cur : stays ? then[Math.min(Math.max(i, 0), then.length - 1)] ?? UP : then[0] ?? UP });
  };
  const both = async (cur?: { name?: string; id?: string }, n = now.current.on) => { const s = now.current.sides; await show(n, s[n].dir, cur); await show(1 - n, s[1 - n].dir); };

  const failed = (e: unknown) => {
    if (!live.current || e instanceof VaultClosed || e instanceof Stopped) return;
    // On the public page the question for the sign-in stands there already.
    if (isGuest()) { setAsk(null); setView(null); return; }
    setNote(words(e));
  };
  const enter = useCallback(async () => {
    if (isLocked()) return;
    setOpening(true); used.current = true;
    try {
      const p = await openDiskPlace();
      if (!live.current) return;
      const s = now.current.sides;
      setPlace(p);
      await show(0, s[0].dir); await show(1, isGuest() ? 'f2' : s[1].dir);
    } catch (e) { failed(e); } finally { if (live.current) setOpening(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    live.current = true;
    if (isGuest()) void enter();
    const t = setInterval(() => setTime(clock(Date.now())), 5000);
    const off = onDiskClosed(() => { closings.current++; stop.current = true; setPlace(null); now.current.sides = [{ ...EMPTY, dir: now.current.sides[0].dir }, { ...EMPTY, dir: now.current.sides[1].dir }]; setSidesNow(now.current.sides); asking.current?.(null, false); setAsk(null); setFind(null); setView(null); });
    const lock = onLock(() => { const el = document.activeElement; if (isLocked() && el instanceof HTMLElement && el.closest('.modal.fm')) el.blur(); });
    const look = () => { const p = now.current.place; if (!p || document.hidden || working.current) return; void p.again().then(() => both()).catch(() => {}); };
    const news = onDiskChanged(look);
    document.addEventListener('visibilitychange', look);
    return () => { live.current = false; stop.current = true; clearInterval(t); off(); lock(); news(); document.removeEventListener('visibilitychange', look); if (used.current) closeDisk(); };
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
    const p = now.current.place, s = now.current.sides[n];
    if (!p) return;
    setFind(null);
    const up = id === UP ? p.up(s.dir) : null;
    void (id === UP ? (up === null ? Promise.resolve() : show(n, up, { id: s.dir })) : show(n, id)).catch(failed);
  };
  const open = (n: number, id: string) => { const e = now.current.sides[n].list.find((x) => x.id === id); setOn(n); if (id === UP || e?.folder) enterDir(n, id); else if (e) { cursor(n, id); setView(e); } };
  // The line of the cursor is always in sight.
  useEffect(() => { lists.current[on]?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [sides, on, look]);

  // ---------- work ----------
  /** One piece of work with files at a time. Afterwards both panels are read again, also when it broke off, unless it only `reads`. Work that changes something begins with a fresh list. */
  const run = async (what: string, of: number, f: (h: Hand) => Promise<void>, cur?: { name?: string } | 'reads') => {
    const p = now.current.place;
    if (working.current || !p) return;
    working.current = true; stop.current = false; setAsk(null); setNote(null);
    setJob({ what, name: '', part: 0, done: 0, of });
    let always: Same | null = null;
    const hand: Hand = {
      stopped: () => stop.current || !live.current,
      say: (name, part, done) => { if (live.current) setJob((j) => j && { ...j, name, part, done }); },
      same: (name) => (always ? Promise.resolve(always) : aside(() => new Promise((ok) => { if (stop.current || !live.current) return ok(null); asking.current = (a, all) => { asking.current = null; if (all) always = a; setAsk(null); ok(a); }; setAsk({ kind: 'same', name }); }))),
    };
    const n = now.current.on;
    try { await during(async () => { if (cur !== 'reads') { await p.again(); if (hand.stopped()) throw new Stopped(); } await f(hand); }); } catch (e) { if (cur !== 'reads') cur = undefined; failed(e); }
    working.current = false;
    if (!live.current) return;
    setJob(null);
    if (now.current.place === p && cur !== 'reads') { try { await p.again(); } catch (e) { failed(e); } await both(cur, n).catch(failed); }
  };
  const doCarry = (move: boolean, list: Entry[], typed: string) => void (async () => {
    const p = now.current.place!, from = at().dir;
    try {
      const to = await target(p, from, typed, move && list.length === 1 ? list[0] : undefined);
      if (to.name !== undefined && list.length > 1) throw new Error(`There is no folder "${to.name}". Make it first.`);
      if (isGuest()) { setAsk(null); void needAccount(); return; }
      const n = await count(p, list);
      // Inside one place whole folders move in one step.
      await run(move ? 'Moving' : 'Copying', move ? list.length : n.files, (h) => carry(p, list, p, to.dir, move, to.name, h), to.name && to.dir === from ? { name: to.name } : undefined);
    } catch (e) { failed(e); }
  })();
  const doUpload = (files: File[], n = now.current.on) => {
    if (!files.length || !now.current.place) return;
    if (isGuest()) { void needAccount(); return; }
    const p = now.current.place, dir = now.current.sides[n].dir;
    setOn(n);
    void run('Uploading', files.length, (h) => bring(files, p, dir, h), { name: files[0].name });
  };
  /** Only what the question named: if there is something else inside by now, it is asked again. */
  const doDelete = (list: Entry[], seen: { files: number; folders: number; bytes: number }) => { const p = now.current.place!; return run('Deleting', 0, async () => { const n = await count(p, list); if (n.files !== seen.files || n.folders !== seen.folders || n.bytes !== seen.bytes) throw new Error('This was changed on another device meanwhile. Nothing was deleted. Look at it and delete it again.'); await p.remove(list); }); };
  const doFolder = (name: string) => { const p = now.current.place!, dir = at().dir; return run('Making the folder', 0, async () => { still(p, dir); await p.makeFolder(dir, name); }, { name: name.trim() }); };
  const doDownload = () => {
    const list = chosen().filter((e) => !e.folder), p = now.current.place;
    if (!p) return;
    if (!list.length) return setNote('Choose a file. A folder is downloaded by marking the files in it.');
    void run('Downloading', list.length, async (h) => { for (const [i, e] of list.entries()) { if (h.stopped()) throw new Stopped(); h.say(e.name, 0, i); const data = await p.read(e); await aside(() => keepFile(data, e.name)); } }, 'reads');
  };
  const doEdit = (e: Entry | undefined) => {
    const p = now.current.place;
    if (!p) return;
    if (!e || e.folder) return setNote('Choose a text file to edit.');
    void run('Opening', 0, async () => { const { remote, bytes } = await p.open(e), { readBytes } = await import('../lib/code/store'), r = readBytes(e.name, bytes); if ('error' in r) throw new Error(r.error); if (live.current && !stop.current) { setView(null); setEdit({ name: e.name, dir: at().dir, text: r.file.text, crlf: !!r.file.crlf, remote }); } }, 'reads');
  };
  const doText = (typed: string) => {
    const p = now.current.place!, name = p.clean(typed);
    if (!name) return setNote('This cannot be a name.');
    if (at().list.some((e) => p.same(e.name, name))) return setNote(`There is something called "${name}" here already.`);
    setAsk(null); setEdit({ name, dir: at().dir, text: '', crlf: false });
  };
  /** The editor saved: the panels show it. If the Disk was closed before, the save has opened it. If it was let go while the save ran, it stays closed, and the text goes too. */
  const wrote = async (name: string, lost: boolean) => {
    if (lost) setNote(`Its folder is no longer there. "${name}" was saved at the top of your Disk.`);
    if (now.current.place) return now.current.place.again().then(() => both({ name })).catch(failed);
    if (began.current.closed && began.current.closings === closings.current && !isLocked()) return enter();
    setEdit(null); setDirty(false);
  };
  // A new version reloads the page, and so may the person: not over a text that is not saved, nor in the middle of work.
  const held = useRef(false); held.current = !!edit && dirty;
  useEffect(() => {
    const on = (e: Event) => { if (held.current || working.current) e.preventDefault(); }, names = ['beforeunload', 'gatecape-reload'];
    names.forEach((n) => window.addEventListener(n, on)); return () => names.forEach((n) => window.removeEventListener(n, on));
  }, []);

  const press = (k: number) => {
    const p = now.current.place;
    if (k === 1) return setAsk({ kind: 'help' });
    if (k === 10) return leave();
    if (!p || working.current) return;
    setFind(null);
    const list = chosen(), s = now.current.sides, h = here();
    if (k === 2) return picker.current?.click();
    if (k === 3) return h ? (h.folder ? open(now.current.on, h.id) : setView(h)) : undefined;
    if (k === 4) return doEdit(h);
    if (k === 7) return setAsk({ kind: 'folder' });
    if (k === 9) return doDownload();
    if (!list.length) return setNote('Choose something first: put the cursor on it, or mark several.');
    if (k === 8) return void count(p, list).then((inside) => setAsk({ kind: 'delete', list, inside })).catch(failed);
    const other = s[1 - now.current.on].dir, to = p.path(other);
    setAsk({ kind: 'carry', move: k === 6, list, first: other !== at().dir ? (to === '/' ? to : `${to}/`) : list.length === 1 ? list[0].name : `${to === '/' ? '' : to}/` });
  };
  const [sure, setSure] = useState(false);
  const leave = () => (working.current || dirty ? setSure(true) : onClose());
  const seek = (t: string) => { setFind(t); const r = rowsOf(now.current.on), l = r.map((id) => at().list.find((e) => e.id === id)).filter((e): e is Entry => !!e), f = findName(l, t, Math.max(0, l.findIndex((e) => e.id === at().cur))); if (f) cursor(now.current.on, f.id); };

  // ---------- keys ----------
  // Before the page's own way with Escape (lib/escape.ts), which closes the window on top.
  const busyWith = !!(ask || note || view || edit || sure);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    // Under the lock screen nothing here acts, also not a button or a field that still has the focus.
    if (isLocked()) { const el = e.target; if (el instanceof HTMLElement && el.closest('.modal.fm')) { swallow(e); el.blur(); } return; }
    if (e.defaultPrevented || e.isComposing || busyWith || document.querySelector('.vaskbox, [data-need-account], .toolask')) return;
    const t = e.target as HTMLElement | null, typing = !!t?.closest?.('input, textarea, select'), inFind = t?.getAttribute?.('name') === 'fm-find';
    if (typing && !inFind) return;
    // Something outside this window, or one of its buttons reached with the keyboard, keeps its own Enter and Space.
    if ((e.key === 'Enter' || e.key === ' ') && t?.closest?.('button, a')) return;
    const f = /^F(\d+)$/.exec(e.key) ?? (e.altKey && !e.ctrlKey && !e.metaKey ? /^Digit(\d)$/.exec(e.code) : null);
    const take = () => { e.preventDefault(); touchDisk(); };
    if (f) { const k = Number(f[1]) || 10; if (k > 10 || e.ctrlKey || e.metaKey) return; take(); if (!e.repeat) { if (e.shiftKey && k === 4) { if (now.current.place && !working.current) setAsk({ kind: 'text' }); } else press(k); } return; }
    if (!now.current.place) { if (e.key === 'Enter' && !opening && t === document.body) { take(); void enter(); } return; }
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
  const drop = (e: DragEvent, n: number) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); setOver(null); if (!working.current) doUpload([...e.dataTransfer.files], n); };
  const s = sides[on], doing = !!job;
  const button = (name: string, label: ReactNode, f: () => void, more: object = {}) => <button name={name} onMouseDown={keepFocus} onClick={f} {...more}>{label}</button>;
  const unsaved = edit && dirty ? { title: 'Close without saving?', text: `Your changes in "${edit.name}" are not saved yet.`, yes: 'Close without saving' } : job ? { title: `${job.what} is not finished`, text: 'The file on its way is finished, the others are left out.', yes: 'Stop and close' } : null;
  return (
    <ToolBox name="FM" back="fm-back" onClose={onClose} unsaved={unsaved} over="fmback" box="fm">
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
        <div className="fmtabs" role="tablist" aria-label="Panel">{[0, 1].map((n) => <button key={n} role="tab" name={`fm-tab-${n}`} aria-selected={on === n} onClick={() => setOn(n)}><b>{n + 1}</b> {place ? place.path(sides[n].dir) : place}</button>)}</div>
        <div className="fmpanels" data-on={on}>
          {[0, 1].map((n) => <Panel key={n} n={n} on={on === n} side={sides[n]} place={place} look={look} over={over === n} find={on === n ? find : null} keep={(el) => { lists.current[n] = el; }}
            onSeek={seek} onFindEnd={() => setFind(null)} onGo={() => { setOn(n); if (place) setAsk({ kind: 'go', n }); }}
            onOn={() => { if (now.current.on !== n) { setFind(null); setOn(n); } }} onCursor={(id) => cursor(n, id)} onOpen={(id) => open(n, id)} onMark={(ids, how) => mark(n, ids, how)}
            onOver={(e) => { if (place && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(n); } }} onOut={() => setOver(null)} onDrop={(e) => drop(e, n)} />)}
          {!place && <Box label="Your Disk is locked" className="fmlock">
            <b>{opening ? 'Opening your Disk…' : 'Your Disk is locked'}</b>
            <p>FM shows the files of your Disk. Its key is in your Vault.</p>
            <div className="fmgo"><button name="fm-open" disabled={opening} onClick={() => void enter()}>Open</button></div>
          </Box>}
        </div>
        <div className="fmline" role="status" data-fm-line>
          {job ? <><span className="grow">{job.what}{job.name ? ` ${job.name}` : '…'}{job.of > 1 ? ` (${Math.min(job.done + 1, job.of)} of ${job.of})` : ''}{job.part > 0 ? `, ${Math.round(job.part * 100)}%` : ''}</span><button name="fm-stop" disabled={job.stopping} onClick={() => { stop.current = true; setJob({ ...job, stopping: true }); }}>{job.stopping ? 'Stopping…' : 'Stop'}</button></>
            : <><span className="grow">{place ? `${place.title}:${place.path(s.dir)}>` : 'Disk:>'}</span>{place?.free != null && <span>{sizeText(place.free)} free</span>}</>}
        </div>
        <div className="fmkeys" role="toolbar" aria-label="Keys">{KEYS.map(([label, key], i) => <button key={key} name={`fm-f${i + 1}`} title={`${label} (${key})`} disabled={(!place || doing) && i > 0 && i < 9} onMouseDown={keepFocus} onClick={() => press(i + 1)}><i>{i + 1}</i><span>{label}</span></button>)}</div>
        <input ref={picker} type="file" name="fm-files" multiple hidden onChange={(e) => { doUpload([...(e.target.files ?? [])]); e.target.value = ''; }} />

        {view && place && <Viewer entry={view} read={() => during(() => place.read(view))} onClose={() => setView(null)} onEdit={() => doEdit(view)} onError={(e) => { setView(null); failed(e); }} />}
        {edit && <Editor key={edit.name + edit.dir} file={edit} place={place} onDirty={setDirty} onSaving={() => { began.current = { closed: !now.current.place, closings: closings.current }; }} onSaved={(name, lost) => void wrote(name, lost)} onClose={() => { setEdit(null); setDirty(false); }} />}

        {ask?.kind === 'carry' && <Line title={ask.move ? 'Move or rename' : 'Copy'} label={`${ask.move ? 'Move or rename' : 'Copy'} ${named(ask.list)} to`} first={ask.first} go={ask.move ? 'Move' : 'Copy'} onClose={() => setAsk(null)} onGo={(t) => doCarry(ask.move, ask.list, t)}
          hint={ask.list.length === 1 ? `A folder, or a new name.${ask.move ? ' A name alone renames it.' : ''}` : 'A folder, such as /Photos/.'} />}
        {ask?.kind === 'folder' && <Line title="New folder" label="Name of the new folder" first="" go="Make it" onClose={() => setAsk(null)} onGo={(t) => void doFolder(t)} />}
        {ask?.kind === 'text' && <Line title="New text" label="Name of the new text file" first="" go="Write it" onClose={() => setAsk(null)} onGo={doText} />}
        {ask?.kind === 'go' && place && <Line title="Go to a folder" label={`Folder on the ${place.title}`} first={place.path(sides[ask.n].dir)} go="Go" onClose={() => setAsk(null)} onGo={(t) => void target(place, sides[ask.n].dir, t).then((x) => { if (x.name !== undefined) throw new Error(`There is no folder "${x.name}".`); setAsk(null); return show(ask.n, x.dir); }).catch(failed)} />}
        {ask?.kind === 'sort' && <Box label="Sort" onClose={() => setAsk(null)}><b>Sort by</b><div className="fmpick">{SORTS.map(([k, label]) => <button key={k} name={`fm-by-${k}`} aria-pressed={look.by === k} autoFocus={look.by === k} onClick={() => { setLook({ ...look, by: k, down: look.by === k ? !look.down : k === 'size' || k === 'time' }); setAsk(null); }}>{label}{look.by === k ? (look.down ? ' \u2193' : ' \u2191') : ''}</button>)}</div><p>Choosing the same again turns the order round.</p></Box>}
        {ask?.kind === 'delete' && <Box label="Delete" red onClose={() => setAsk(null)}>
          <b>Delete {named(ask.list)}?</b>
          <p>{ask.inside.folders ? `With everything inside: ${things(ask.inside.files, 'file')} in ${things(ask.inside.folders, 'folder')}. ` : ''}This cannot be undone.</p>
          <div className="fmgo"><button name="fm-deleteyes" autoFocus onClick={() => void doDelete(ask.list, ask.inside)}>Delete</button><button name="fm-no" onClick={() => setAsk(null)}>Cancel</button></div>
        </Box>}
        {ask?.kind === 'same' && <SameBox name={ask.name} more={!!job && job.of > 1} onGo={(a, all) => asking.current?.(a, all)} />}
        {ask?.kind === 'help' && <Help onClose={() => setAsk(null)} />}
        {note && <Box label="Message" red onClose={() => setNote(null)}><p role="alert" data-fm-note>{note}</p><div className="fmgo"><button name="fm-ok" autoFocus onClick={() => setNote(null)}>OK</button></div></Box>}
        {sure && unsaved && <Box label={unsaved.title} red onClose={() => setSure(false)}><b>{unsaved.title}</b><p>{unsaved.text}</p><div className="fmgo"><button name="fm-leave" onClick={onClose}>{unsaved.yes}</button><button name="fm-stay" autoFocus onClick={() => setSure(false)}>Stay here</button></div></Box>}
      </div>
    </ToolBox>
  );
}
/** A press of a button leaves the keyboard with the panels, so that Enter does not press it again. */
const keepFocus = (e: MouseEvent) => e.preventDefault();

interface PanelProps {
  n: number; on: boolean; side: Side; place: Place | null; look: Look; over: boolean; find: string | null; keep: (el: HTMLDivElement | null) => void;
  onSeek: (t: string) => void; onFindEnd: () => void; onGo: () => void; onOn: () => void; onCursor: (id: string) => void; onOpen: (id: string) => void; onMark: (ids: string[], how?: boolean) => void;
  onOver: (e: DragEvent) => void; onOut: () => void; onDrop: (e: DragEvent) => void;
}
const ROW = { fine: 22, coarse: 40 };
function Panel({ n, on, side, place, look, over, find, keep, onSeek, onFindEnd, onGo, onOn, onCursor, onOpen, onMark, onOver, onOut, onDrop }: PanelProps) {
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
      <button className="fmtitle" name={`fm-title-${n}`} title="Go to a folder" onMouseDown={keepFocus} onClick={onGo}>{place ? `${place.title}:${place.path(side.dir)}` : 'Disk'}</button>
      <div className="fmhead" aria-hidden="true">{brief ? <><span>Name</span><span>Name</span></> : <><span>Name</span><span className="fmsize">Size</span><span className="fmtime">Date</span></>}</div>
      <div ref={(el) => { box.current = el; keep(el); }} className={`fmlist ${brief ? 'brief' : 'full'}`} role="listbox" aria-multiselectable="true" aria-label={place ? place.path(side.dir) : 'Disk'} data-view={brief ? 'brief' : 'full'} data-lines={lines} style={{ '--row': `${row}px`, '--lines': lines } as object}
        onWheel={brief ? (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) box.current!.scrollLeft += e.deltaMode ? e.deltaY * row : e.deltaY; } : undefined}>
        {up && line(UP, UP)}
        {list.map((e) => line(e.id, e.name, e))}
        {place && !list.length && <p className="fmnone">This folder is empty.</p>}
      </div>
      <div className="fmfoot"><span className="fmname">{cur ? cur.name : up ? UP : ''}</span>{cur && <span>{cur.folder ? 'Folder' : sizeText(cur.size)}</span>}{cur && <span className="fmtime">{day(cur.time)}</span>}</div>
      <div className={`fmsum${marked.length ? ' marked' : ''}`} data-fm-sum>{place && (marked.length ? `Marked: ${sum(marked)} in ${things(marked.length, 'item')}` : `${sum(files)}, files: ${files.length}, folders: ${side.list.length - files.length}`)}</div>
      {find !== null && <div className="fmbox fmfind" role="search"><span>Search</span><input name="fm-find" aria-label="Find a name in this folder" autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={200} value={find} onChange={(e) => onSeek(e.target.value)} onBlur={() => onFindEnd()} /></div>}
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
  ['Tab', 'to the other panel'], ['Enter', 'open a folder, look at a file'], ['Backspace', 'one folder up'], ['Space or Insert', 'mark, for a step with several'], ['Shift and arrows', 'mark while moving'], ['Ctrl+A', 'mark all'], ['Letters', 'find a name in the folder'],
  ['F2', 'upload from this device'], ['F3', 'look at a file'], ['F4', 'edit a text'], ['Shift+F4', 'write a new text'], ['F5', 'copy to the other panel'], ['F6', 'move there, or rename'], ['F7', 'new folder'], ['F8 or Delete', 'delete'], ['F9', 'download to this device'], ['F10', 'close FM'],
];
const Help = ({ onClose }: { onClose: () => void }) => <Box label="Help" className="fmhelp" onClose={onClose}>
  <b>Two panels, one Disk</b>
  <p>Copy and Move take what is marked, or the line under the cursor, from the panel you are in to the other one. The buttons at the bottom do the same as the keys. If your keyboard has no F keys, press Alt with the number.</p>
  <dl>{HELP.map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl>
  <p>With a finger: a tap opens a folder, a second tap opens a file, and a long press marks. With a mouse, the right button marks. Files can be dropped into a panel.</p>
  <div className="fmgo"><button name="fm-ok" autoFocus onClick={onClose}>Close</button></div>
</Box>;
