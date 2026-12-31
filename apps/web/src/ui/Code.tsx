// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { dateTime } from '../lib/time';
import { getTheme, onTheme } from '../lib/theme';
import { hasPlaces, pickFiles, readFiles, saveFile as saveToDevice, saveToPlace, writeTo, type Place, type Taken } from '../lib/files/device';
import { onDocArrived } from '../lib/tools/docs';
import { NAME_MAX, OPEN_BYTES, TEXT_MAX, blank, cleanName, deleteFile, fileText, freeName, listFiles, loadFile, readBytes, saveFile, type CodeFile, type CodeInfo, type Remote } from '../lib/code/store';
import { LANGS, type Lang } from '../lib/code/lang';
import {
  EditorView, closeSearchPanel, gotoLine, guessIndent, indentLess, indentMore, langFor, makeState, openSearchPanel, place, redo, redoDepth, searchPanelOpen, step, typeText, undo, undoDepth,
  withDark, withIndent, withLang, withWrap, type EditorState, type Indent,
} from '../lib/code/editor';
import { takeKept, type Work } from '../lib/handOver';
import { Full } from './Full';
import { SaveWork } from './KeepWork';
import { I, Icon } from './icons';
import './code.css';
import './sheet.css';

/**
 * The code editor, a tool in Apps: a list of the person's files, and the editor with several files open side by side
 * as tabs. The editor is CodeMirror (lib/code/editor.ts); what a file is and where it is kept is in lib/code/store.ts.
 *
 * Every change is kept on this device by itself, a moment after it was typed, and travels to the person's other devices (codeDocs). A file that was opened from the
 * computer with the browser's own file window (Chrome and Edge on a computer) can be written back into that very
 * file with Save; everywhere else Save makes a file to download, or on an iPhone hands it to the share sheet.
 *
 * `guest`: on the public page, with no account. There the files are drafts in the browser, and Save leads into the
 * messenger with the file (KeepWork.tsx) or makes a file.
 *
 * `servers`: in the messenger only (CodeInChats.tsx), the files of the person's servers through the SSH client. This
 * file is loaded by the public pages too, so it knows of servers only what it is handed here. A file of a server is
 * kept on the device like any other while it is worked on; it reaches the server only by a press of Save, and the
 * first Save of each file asks. The person's Disk is such a place too (`server` is 'disk'); it is their own store,
 * so Save there does not ask first.
 */
export interface ServerSide {
  /** The window that leads to a file on a server. It hands over the file as the device will keep it. */
  Picker: ComponentType<{ onPick: (f: CodeFile) => void; onClose: () => void }>;
  /** Writes a file back. 'changed': the file on the server is another one now, and nothing was written. */
  save: (remote: Remote, data: Uint8Array<ArrayBuffer>, force: boolean, say: (text: string) => void) => Promise<{ remote: Remote; how: 'renamed' | 'inplace' } | 'changed'>;
  /** The window that leads to a file on the Disk. */
  DiskPicker: ComponentType<{ onPick: (f: CodeFile) => void; onClose: () => void }>;
  /** The window that puts a file of the device into a folder of the Disk. */
  DiskSaver: ComponentType<{ name: string; text: string; onSaved: (r: Remote) => void; onClose: () => void }>;
  /** A path of a server as text to show. */
  show: (raw: string) => string;
  /** The editor is closed: the lines to the servers end. */
  close: () => void;
  /** Opened for this file, by another app (Git). */
  first?: CodeFile;
}
/** The place of a file that is not the device's: as words, and with the path. */
const placeOf = (r?: Pick<Remote, 'server'>) => (r?.server === 'disk' ? 'the Disk' : 'the server');
const whereOf = (r: Pick<Remote, 'server' | 'title' | 'path'>, s: ServerSide) => (r.server === 'disk' ? `Disk: ${r.path}` : `${r.title}: ${s.show(r.path)}`);
const C = {
  code: <path d="m8.500 7-5 5 5 5M15.500 7l5 5-5 5M13.500 4.500l-3 15" />,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  find: <><circle cx="11" cy="11" r="6.500" /><path d="m16 16 4.500 4.500" /></>,
  wrap: <path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4m0 0 2-2m-2 2 2 2M4 18h5" />,
  save: <path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14" />,
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="M7 10l5 5 5-5" />,
};
const KEYS = ['{', '}', '(', ')', '[', ']', '<', '>', '=', '"', "'", ';', ':', '/', '\\', '|', '&', '_', '-', '+', '*', '#', '$', '!', '?', '@', '%'];
const INDENTS: [Indent, string][] = [[2, '2 spaces'], [4, '4 spaces'], [8, '8 spaces'], ['tab', 'Tabs']];
const WRAP = 'capetown.code.wrap';
const size = (n: number) => (n < 1000 ? `${n} signs` : n < 1_000_000 ? `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} KB` : `${(n / 1_000_000).toFixed(1)} MB`);

/** One open file. `state` is the editor's state of it; for the file in front the view holds a newer one. */
interface Open { file: CodeFile; state: EditorState; lang: Lang; indent: Indent; /** Changed since it was kept on this device. */ dirty: boolean; /** Changed since it was written into the file on the computer. */ ahead: boolean }
// The files of the computer behind the open files. They live as long as the page: the browser does not let them be stored encrypted.
const handles = new Map<string, Place>();
type Menu = { which: 'more' | 'lang' | 'indent'; x: number; y: number };

export default function Code({ guest = false, servers, onClose }: { guest?: boolean; servers?: ServerSide; onClose: () => void }) {
  const [list, setList] = useState<CodeInfo[] | null>(null);
  const [tabs, setTabs] = useState<{ id: string; name: string }[]>([]);
  const [cur, setCur] = useState<string | null>(null);
  const [shelf, setShelf] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [gone, setGone] = useState<CodeInfo | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const [toKeep, setToKeep] = useState<Work | null>(null);
  const [wrap, setWrap] = useState(() => { try { return localStorage.getItem(WRAP) !== '0'; } catch { return true; } });
  const [at, setAt] = useState({ line: 1, col: 1, picked: 0, back: false, on: false, kept: true, ahead: false });
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<false | 'server' | 'disk'>(false);
  /** A question before a file of a server is written: the first Save of this file, or the file there has changed. */
  const [ask, setAsk] = useState<'first' | 'changed' | 'other' | null>(null);
  const [saying, setSaying] = useState<string | null>(null);
  const [toDisk, setToDisk] = useState<{ id: string; name: string; text: string; crlf?: true } | null>(null);
  // The files of servers that the person agreed to change, while the editor is open.
  const agreed = useRef(new Set<string>());
  const open = useRef(new Map<string, Open>());
  const view = useRef<EditorView | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const curR = useRef(cur); curR.current = cur;
  const wrapR = useRef(wrap); wrapR.current = wrap;
  const timer = useRef(0);

  const load = useCallback(() => listFiles().then(setList).catch((e) => { setList([]); setErr(e.message); }), []);
  // A file that another device of mine wrote or deleted: the list shows it.
  useEffect(() => onDocArrived((k) => { if (k === 'code') void load(); }), [load]);
  useEffect(() => { void load(); }, [load]);

  // ---------- keeping ----------
  /** Writes what changed into the store of this device. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const v = view.current, id = curR.current;
    if (v && id) { const o = open.current.get(id); if (o) o.state = v.state; }
    for (const o of open.current.values()) {
      if (!o.dirty) continue;
      if (o.state.doc.length > TEXT_MAX) { setErr(`"${o.file.name}" has grown too long to be kept: a file holds up to 2 million signs.`); continue; }
      o.dirty = false;
      o.file = { ...o.file, text: o.state.doc.toString(), at: Date.now() };
      if (o.file.remote) { const { ahead: _, ...r } = o.file.remote; o.file.remote = o.ahead ? { ...r, ahead: true } : r; }
      try { await saveFile(o.file); } catch (e: any) { o.dirty = true; setErr(`Could not keep "${o.file.name}": ${e.message}`); }
    }
    const o = id ? open.current.get(id) : undefined;
    if (o) setAt((a) => (a.kept === !o.dirty ? a : { ...a, kept: !o.dirty }));
  }, []);
  const facts = useCallback((v: EditorView) => {
    const p = place(v.state), o = curR.current ? open.current.get(curR.current) : undefined;
    const n = { ...p, back: undoDepth(v.state) > 0, on: redoDepth(v.state) > 0, kept: !o?.dirty, ahead: !!o?.ahead };
    setAt((a) => (a.line === n.line && a.col === n.col && a.picked === n.picked && a.back === n.back && a.on === n.on && a.kept === n.kept && a.ahead === n.ahead ? a : n));
  }, []);
  const hooksFor = (id: string) => ({
    onChange: () => { const o = open.current.get(id); if (!o) return; o.dirty = true; o.ahead = true; clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 700); },
    onMove: facts,
    onSave: () => void saveR.current(),
  });
  // What is typed in the last moment before the page goes must not be lost.
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', on); window.addEventListener('pagehide', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('pagehide', on); void flush(); };
  }, [flush]);

  // ---------- opening ----------
  const show = (f: CodeFile, front = true) => {
    if (!open.current.has(f.id)) {
      const lang = langFor(f.name, f.lang), indent = guessIndent(f.text, lang);
      open.current.set(f.id, { file: f, lang, indent, dirty: false, ahead: !!f.remote?.ahead, state: makeState(f.text, indent, { wrap: wrapR.current, dark: getTheme() === 'dark' }, hooksFor(f.id)) });
      setTabs((t) => (t.some((x) => x.id === f.id) ? t : [...t, { id: f.id, name: f.name }]));
      colour(f.id);
    }
    if (front) { void flush(); setCur(f.id); setShelf(false); setErr(null); }
  };
  /** Downloads the colours of a file's language and puts them on. */
  const colour = (id: string) => {
    const o = open.current.get(id);
    if (!o) return;
    const lang = o.lang;
    lang.load().then((ext) => {
      const now = open.current.get(id);
      if (!now || now.lang !== lang) return;
      if (curR.current === id && view.current) now.state = withLang(view.current, ext); else now.state = withLang(now.state, ext);
    }).catch(() => setErr(`The colours for ${lang.name} could not be downloaded. The file can be changed all the same.`));
  };
  const pick = (id: string) => {
    const o = open.current.get(id);
    if (o) return show(o.file);
    loadFile(id).then((f) => (f ? show(f) : setErr('This file could not be opened.'))).catch((e) => setErr(e.message));
  };
  const names = () => [...(list ?? []).map((x) => x.name), ...tabs.map((t) => t.name)];
  const fresh = () => {
    const f = blank(freeName('untitled.txt', names()));
    saveFile(f).then(() => { show(f); setName(f.name); void load(); }).catch((e) => setErr(e.message));
  };
  /** Files from the device, each with its place on the computer where the browser gives one. */
  const take = async (got: Promise<Taken>) => {
    setBusy(true); setErr(null);
    const bad: string[] = [];
    let last: CodeFile | undefined;
    try {
      const { files, refused } = await got;
      for (const n of refused) bad.push(`"${n}" is too large: files up to 4 MB can be opened.`);
      for (const g of files.slice(0, 20)) {
        try {
          const r = readBytes(g.name, g.bytes);
          if ('error' in r) { bad.push(r.error); continue; }
          await saveFile(r.file);
          if (g.place) handles.set(r.file.id, g.place);
          show(r.file, false); last = r.file;
        } catch (e: any) { bad.push(`"${g.name}": ${e.message}`); }
      }
      if (files.length > 20) bad.push('Only the first 20 files were opened.');
    } catch (e: any) { bad.push(`Could not open: ${e.message}`); }
    if (last) show(last);
    setErr(bad.length ? bad.join(' ') : null);
    setBusy(false); void load();
  };
  // With no account a file is a draft that Save takes into GateCape, so its place on the computer is not asked for.
  const browse = () => void take(pickFiles({ multiple: true, places: !guest, maxBytes: OPEN_BYTES }));
  useEffect(() => { const id = takeKept(); if (id) pick(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => servers?.close(), [servers]);
  useEffect(() => { if (servers?.first) void fromServer(servers.first); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** A file came from a server. One that is here already with changes of its own is not thrown away for it. */
  const fromServer = async (f: CodeFile) => {
    setPicking(false);
    const same = (r?: Pick<Remote, 'server' | 'path'>) => !!r && r.server === f.remote?.server && r.path === f.remote?.path;
    try {
      const had = [...open.current.values()].find((x) => same(x.file.remote))?.file ?? await (async () => { const i = (await listFiles()).find((x) => same(x.remote)); return i ? loadFile(i.id) : undefined; })();
      if (had) {
        await flush();
        const now = open.current.get(had.id);
        if (now?.ahead || (!now && had.remote?.ahead)) { show(now?.file ?? had); return setErr(`This file is here already, with changes that are not on ${placeOf(f.remote)} yet. This is your copy. To get the one of ${placeOf(f.remote)}, delete yours in the list first.`); }
        if (now && view.current && curR.current === had.id) { setCur(null); }
        open.current.delete(had.id);
        f = { ...f, id: had.id };
      }
      await saveFile(f); show(f); void load();
    } catch (e: any) { setErr(e.message); }
  };

  // ---------- the editor on the page ----------
  useEffect(() => {
    if (shelf || !cur || !host.current) return;
    const o = open.current.get(cur);
    if (!o) return;
    const v = new EditorView({ state: o.state, parent: host.current });
    view.current = v; facts(v);
    // A new file is being named: the name keeps the keyboard.
    if (!matchMedia('(pointer: coarse)').matches && (document.activeElement as HTMLElement | null)?.getAttribute('name') !== 'code-newname') v.focus();
    return () => { const now = open.current.get(cur); if (now) now.state = v.state; v.destroy(); if (view.current === v) view.current = null; };
  }, [shelf, cur, facts]);
  // Night Mode can change while the editor is open.
  useEffect(() => onTheme(() => { const dark = getTheme() === 'dark'; for (const [id, o] of open.current) o.state = withDark(id === curR.current && view.current ? view.current : o.state, dark); }), []);
  // Escape closes the help or a menu first; inside the text it belongs to the editor.
  useEffect(() => {
    if (!about) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setAbout(false); } };
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true);
  }, [about]);

  const o = cur ? open.current.get(cur) : undefined;
  const rest = () => { if (!matchMedia('(pointer: coarse)').matches) view.current?.focus(); };
  const act = (f: (v: EditorView) => unknown) => () => { const v = view.current; if (v) { f(v); v.focus(); } };
  const closeTab = (id: string) => {
    void flush().then(() => {
      open.current.delete(id); handles.delete(id);
      const left = tabs.filter((t) => t.id !== id);
      setTabs(left);
      if (cur === id) { const i = tabs.findIndex((t) => t.id === id), next = left[Math.min(i, left.length - 1)]; setCur(next?.id ?? null); if (!next) { setShelf(true); void load(); } }
    });
  };
  /** The language of a file changed: its colours, and its indenting where the text itself does not show one. */
  const relang = (x: Open) => {
    const lang = langFor(x.file.name, x.file.lang);
    if (lang === x.lang) return;
    x.lang = lang; colour(x.file.id);
    const front = x.file.id === cur && view.current ? view.current : null, i = guessIndent((front?.state ?? x.state).doc.toString(), lang);
    if (i !== x.indent) { x.indent = i; x.state = withIndent(front ?? x.state, i); }
  };
  const rename = (to: string) => {
    const n = cleanName(to);
    setName(null);
    if (!o || !n || n === o.file.name) return rest();
    // Another name is another file, on the computer and on a server: the old one is no longer written to.
    const { remote: _, ...local } = o.file;
    o.file = { ...local, name: n, at: Date.now() }; o.dirty = true;
    handles.delete(o.file.id);
    setTabs((t) => t.map((x) => (x.id === o.file.id ? { ...x, name: n } : x)));
    relang(o); void flush(); rest();
  };
  const setLang = (l: Lang | null) => {
    if (!o) return;
    const { lang: _, ...plain } = o.file;
    o.file = l ? { ...o.file, lang: l.id } : plain; o.dirty = true;
    relang(o); void flush();
  };
  const setIndent = (i: Indent) => { if (o && view.current) { o.indent = i; withIndent(view.current, i); setAt((a) => ({ ...a })); } };
  const toggleWrap = () => {
    const on = !wrap; setWrap(on);
    try { localStorage.setItem(WRAP, on ? '1' : '0'); } catch { /* it holds until the window closes */ }
    for (const [id, x] of open.current) x.state = withWrap(id === cur && view.current ? view.current : x.state, on);
    rest();
  };

  // ---------- saving as a file ----------
  const blobOf = (x: Open) => new Blob([fileText({ text: (x.file.id === cur && view.current ? view.current.state : x.state).doc.toString(), crlf: x.file.crlf })], { type: 'text/plain;charset=utf-8' });
  const download = () => { if (o) void flush().then(() => saveToDevice(o.file.name, blobOf(o))).catch((e) => setErr(e.message)); };
  const write = async (x: Open, h: Place) => {
    await writeTo(h, blobOf(x));
    x.ahead = false; setAt((a) => ({ ...a, ahead: false })); setErr(null);
  };
  /** Save: into the file on the computer it came from, where there is one; with no account, the choice; else a file. */
  const save = async () => {
    if (!o) return;
    await flush();
    if (o.file.remote && servers) return onServer(false);
    const h = handles.get(o.file.id);
    if (h) return write(o, h).catch((e) => setErr(e?.name === 'NotAllowedError' ? `The browser was not allowed to change "${h.name}". Press Save again and allow it, or use Save as a file.` : `Could not write "${h.name}": ${e.message}`));
    if (guest) return setToKeep({ tool: 'code', doc: { ...o.file } });
    download();
  };
  /** Writes a file of a server back to it. The first time for each file, it asks. */
  const onServer = async (force: boolean) => {
    const remote = o?.file.remote;
    if (!o || !remote || !servers || saying) return;
    // A text that another device of mine sent is not this person's typing here: asked about once, before anything else.
    if (remote.other) return setAsk('other');
    if (remote.server !== 'disk' && !agreed.current.has(o.file.id)) return setAsk('first');
    setSaying(remote.server === 'disk' ? 'Saving…' : 'Connecting…'); setErr(null);
    try {
      const data = new TextEncoder().encode(fileText({ text: o.file.text, crlf: o.file.crlf }));
      const before = o.state.doc.length === o.file.text.length ? o.file.text : null;
      const r = await servers.save(remote, data, force, setSaying);
      if (r === 'changed') return setAsk('changed');
      // What was typed while it was on its way is still ahead of the server.
      const now = (o.file.id === curR.current && view.current ? view.current.state : o.state).doc.toString();
      o.ahead = before === null || now !== before; o.dirty = true; o.file = { ...o.file, remote: r.remote };
      await flush(); setAt((a) => ({ ...a, ahead: o.ahead }));
    } catch (e: any) { setErr(`Not saved on ${placeOf(remote)}. ${e.message}`); } finally { setSaying(null); }
  };
  /** A file of the device goes onto the Disk and is the Disk's file from then on. */
  const onDisk = async () => {
    if (!o || !servers || saying || o.file.remote) return;
    setErr(null); await flush(); setToDisk({ id: o.file.id, name: o.file.name, text: o.file.text, crlf: o.file.crlf });
  };
  const wasPut = async (id: string, text: string, remote: Remote) => {
    setToDisk(null);
    const o = open.current.get(id);
    if (!o) return;
    try {
      const now = (id === curR.current && view.current ? view.current.state : o.state).doc.toString();
      const name = remote.path.split('/').pop() || o.file.name;
      o.ahead = now !== text; o.dirty = true; o.file = { ...o.file, name, remote }; handles.delete(o.file.id);
      setTabs((t) => t.map((x) => (x.id === o.file.id ? { ...x, name } : x)));
      await flush(); setAt((a) => ({ ...a, ahead: o.ahead })); void load();
    } catch (e: any) { setErr(e.message); }
  };
  const saveR = useRef(save); saveR.current = save;
  /** Chrome and Edge on a computer: choose where the file goes; later Save writes there. */
  const saveTo = async () => {
    if (!o) return;
    await flush();
    try {
      const h = await saveToPlace(o.file.name, blobOf(o));
      if (!h) return;
      handles.set(o.file.id, h); o.ahead = false; setErr(null);
      const n = cleanName(h.name);
      if (n && n !== o.file.name) { o.file = { ...o.file, name: n }; o.dirty = true; setTabs((t) => t.map((x) => (x.id === o.file.id ? { ...x, name: n } : x))); relang(o); }
      setAt((a) => ({ ...a, ahead: false })); void flush();
    } catch (e: any) { setErr(`Could not save: ${e.message}`); }
  };

  const leave = (f: () => void) => () => { void flush(); f(); };
  const openMenu = (which: Menu['which']) => (e: { currentTarget: HTMLElement }) => { const q = e.currentTarget.getBoundingClientRect(); setMenu({ which, x: Math.max(8, Math.min(q.left, innerWidth - 248)), y: q.bottom + 6 }); };
  const item = (label: string, f: () => void, off = false) => <button key={label} role="menuitem" disabled={off} onClick={() => { setMenu(null); f(); }}>{label}</button>;
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  const tool = (id: string, label: string, d: ReactNode, f: (e: any) => void, on?: boolean, off?: boolean) => <button className={`shtool${on ? ' on' : ''}`} name={`code-${id}`} aria-label={label} title={label} aria-pressed={on} disabled={off} onMouseDown={keep} onClick={f}><Icon d={d} size={20} /></button>;
  const drop = (e: React.DragEvent) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); void take(readFiles([...e.dataTransfer.files].map((file) => ({ file })), OPEN_BYTES)); };

  // ---------- the list ----------
  if (shelf || !o) {
    return (
      <div className="backdrop top" onClick={leave(onClose)} onDragOver={keep} onDrop={drop}>
        <div className="modal shshelf cdshelf" onClick={(e) => e.stopPropagation()}>
          <header>
            {tabs.length > 0 && cur && <button className="round flat" name="code-toeditor" aria-label="Back to the open files" title="Back to the open files" onClick={() => setShelf(false)}><Icon d={I.back} /></button>}
            <b className="grow">Code editor</b><Full app="code" /><button className="round flat" aria-label="Close" onClick={leave(onClose)}><Icon d={I.close} /></button>
          </header>
          <div className="body">
            <div className="shnew">
              <button name="code-new" onClick={fresh}><Icon d={C.plus} size={18} /> New file</button>
              <button className="secondary" name="code-open" disabled={busy} onClick={browse}>Open files</button>
              {servers && <button className="secondary" name="code-disk" onClick={() => { setErr(null); setPicking('disk'); }}>Open from the Disk</button>}
              {servers && <button className="secondary" name="code-server" onClick={() => { setErr(null); setPicking('server'); }}>Open from a server</button>}
            </div>
            {err && <p className="error small" role="alert">{err}</p>}
            {list?.map((s) => (
              <div key={s.id} className="shrow" data-code={s.name}>
                <button className="rowbtn" name="code-item" onClick={() => pick(s.id)}>
                  <span className="shmark cdmark" aria-hidden="true"><Icon d={C.code} size={22} /></span>
                  <span className="grow"><span className="rowtitle" translate="no">{s.name}</span><span className="small muted">{s.remote && servers ? <span className="cdwhere">{whereOf(s.remote, servers)}<br /></span> : null}{size(s.size)}, changed {dateTime(s.at)}{open.current.has(s.id) ? ', open' : ''}</span></span>
                </button>
                <button className="round flat" aria-label={`Delete ${s.name}`} title="Delete" onClick={() => setGone(s)}><Icon d={I.trash} size={20} /></button>
              </div>
            ))}
            <p className="small muted">{guest
              ? 'An editor for code and other text files, with colours for some thirty languages. Here the files are drafts in this browser and go to no server. Open one and press Save to keep it in GateCape or as a file.'
              : 'An editor for code and other text files, with colours for some thirty languages. The files are kept encrypted on this device and travel to your other devices end-to-end encrypted: the server cannot read them.'}</p>
          </div>
        </div>
        {picking === 'server' && servers && <servers.Picker onPick={(f) => void fromServer(f)} onClose={() => setPicking(false)} />}
        {picking === 'disk' && servers && <servers.DiskPicker onPick={(f) => void fromServer(f)} onClose={() => setPicking(false)} />}
        {gone && (
          <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
            <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
              <b>Delete "{gone.name}"?</b>
              <p className="small muted">It is deleted from the code editor on this device and cannot be brought back. {gone.remote ? `The file on ${placeOf(gone.remote)} is not touched.` : `A file of the same name on your ${matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer'} is not touched.`}</p>
              <button className="danger" name="code-delete" onClick={() => { const id = gone.id; setGone(null); open.current.delete(id); handles.delete(id); setTabs((t) => t.filter((x) => x.id !== id)); if (cur === id) setCur(null); deleteFile(id).then(load).catch((e) => setErr(e.message)); }}>Delete</button>
              <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- the editor ----------
  const remote = servers ? o.file.remote : undefined, handle = remote ? undefined : handles.get(o.file.id), canPick = !guest && hasPlaces();
  const where = remote && servers ? whereOf(remote, servers) : '', spot = remote ? placeOf(remote) : '';
  return (
    <div className="backdrop top shback" onClick={leave(onClose)} onDragOver={keep} onDrop={drop}>
      <div className="modal sheet cdwin" data-codeopen={o.file.name} data-lang={o.lang.id} onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="round flat" name="code-back" aria-label="All files" title="All files" onClick={leave(() => { setShelf(true); void flush().then(load); })}><Icon d={I.back} /></button>
          {name === null
            ? <button className="shname" translate="no" name="code-name" title="Rename" onClick={() => setName(o.file.name)}><b>{o.file.name}</b></button>
            : <form className="grow" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.firstChild as HTMLElement).blur(); }}><input name="code-newname" aria-label="Name of the file" autoFocus maxLength={NAME_MAX} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => { const dot = e.target.value.lastIndexOf('.'); e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setName(null); rest(); } }} onBlur={() => rename(name)} /></form>}
          <button className="shsave" name="code-save" title={remote ? `Save on ${remote.server === 'disk' ? 'the Disk' : remote.title}` : handle ? `Save into ${handle.name}` : 'Save'} disabled={!!saying} onClick={() => void save()}>Save</button>
          <button className="round flat" name="code-about" aria-label="Help" title="Help" onClick={() => setAbout(true)}><Icon d={I.info} /></button>
          <Full app="code" wide />
          <button className="round flat" aria-label="Close" onClick={leave(onClose)}><Icon d={I.close} /></button>
        </header>
        <div className="cdtabs" role="tablist" aria-label="Open files">
          {tabs.map((t) => (
            <span key={t.id} className={`cdtab${t.id === cur ? ' on' : ''}`} data-tab={t.name}>
              <button role="tab" aria-selected={t.id === cur} name="code-tab" onClick={() => { if (t.id !== cur) { setName(null); pick(t.id); } }}>{t.name}</button>
              <button className="cdx" aria-label={`Close ${t.name}`} title="Close (the file stays in the list)" onClick={() => closeTab(t.id)}><Icon d={I.close} size={14} stroke={2.2} /></button>
            </span>
          ))}
          <button className="cdadd" name="code-newtab" aria-label="New file" title="New file" onClick={fresh}><Icon d={C.plus} size={18} /></button>
        </div>
        <div className="shtools" role="toolbar" aria-label="Code editor">
          {tool('undo', 'Undo', C.undo, act(undo), undefined, !at.back)}
          {tool('redo', 'Redo', C.redo, act(redo), undefined, !at.on)}
          <i />
          {tool('find', 'Find and replace', C.find, act((v) => (searchPanelOpen(v.state) ? closeSearchPanel(v) : openSearchPanel(v))))}
          {tool('wrap', wrap ? 'Long lines are folded' : 'Long lines run on', C.wrap, toggleWrap, wrap)}
          <i />
          <button className="shtool shfmt" name="code-lang" aria-haspopup="menu" title="Language" onClick={openMenu('lang')}>{o.lang.name}<Icon d={C.down} size={14} /></button>
          <button className="shtool shfmt" name="code-indent" aria-haspopup="menu" title="How lines are indented" onClick={openMenu('indent')}>{INDENTS.find(([i]) => i === o.indent)?.[1]}<Icon d={C.down} size={14} /></button>
          <i />
          {tool('more', 'More', I.more, openMenu('more'))}
        </div>
        <div className="cdhost" translate="no" ref={host} />
        <div className="cdkeys" role="toolbar" aria-label="Signs">
          <button aria-label="Indent" onMouseDown={keep} onClick={act(indentMore)}>⇥</button>
          <button aria-label="Indent less" onMouseDown={keep} onClick={act(indentLess)}>⇤</button>
          <button aria-label="Left" onMouseDown={keep} onClick={act((v) => step(v, -1))}>←</button>
          <button aria-label="Right" onMouseDown={keep} onClick={act((v) => step(v, 1))}>→</button>
          {KEYS.map((k) => <button key={k} aria-label={`Type ${k}`} onMouseDown={keep} onClick={act((v) => typeText(v, k))}>{k}</button>)}
        </div>
        <div className="shfoot small" role="status">
          {err ? <span className="error" role="alert">{err} <button className="link" onClick={() => setErr(null)}>OK</button></span> : <>
            <span data-at>Line {at.line}, column {at.col}{at.picked ? ` (${at.picked} selected)` : ''}</span>
            {remote && <span className="cdwhere" data-where>{where}</span>}
            <span className="muted" data-kept={at.kept ? 'yes' : 'no'} data-server={remote ? (saying ? 'busy' : at.ahead ? (remote.other ? 'other' : 'ahead') : 'saved') : undefined}>{remote ? saying ?? (at.ahead ? (remote.other ? `Changed on another of your devices, not yet on ${spot}` : `Changed here, not yet on ${spot}`) : `As on ${spot}`) : handle ? (at.ahead ? `Changed since it was saved into ${handle.name}` : `Saved in ${handle.name} on this computer`) : !at.kept ? 'Keeping…' : guest ? 'Draft in this browser' : 'Kept on this device'}</span>
          </>}
        </div>
        {picking === 'server' && servers && <servers.Picker onPick={(f) => void fromServer(f)} onClose={() => setPicking(false)} />}
        {picking === 'disk' && servers && <servers.DiskPicker onPick={(f) => void fromServer(f)} onClose={() => setPicking(false)} />}
        {toDisk && servers && <servers.DiskSaver name={toDisk.name} text={fileText({ text: toDisk.text, crlf: toDisk.crlf })} onSaved={(r) => void wasPut(toDisk.id, toDisk.text, r)} onClose={() => setToDisk(null)} />}
        {ask && remote && (
          <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setAsk(null); rest(); }}>
            <div className="modal confirm cdask" role="dialog" data-ask={ask} onClick={(e) => e.stopPropagation()}>
              <b>{ask === 'first' ? 'Change this file on the server?' : ask === 'other' ? 'This text was changed on another of your devices' : `The file on ${spot} has changed`}</b>
              <p className="cdwhere">{where}</p>
              <p className="small muted">{ask === 'first'
                ? 'Save writes your text into this file on the server. You are asked once for each file.'
                : ask === 'other' ? `The text you see came from another of your devices and was not typed here. Look it through: Save writes it into this file on ${spot}.`
                : remote.server === 'disk' ? 'Since you opened it, this file was changed or deleted on the Disk, from another device of yours. Nothing was saved. Writing over it loses that change.' : 'Since you opened it, somebody or a program has written this file on the server. Nothing was saved. Writing over it loses what they wrote.'}</p>
              <button className={ask === 'changed' ? 'danger' : undefined} name="code-server-yes" onClick={() => { const force = ask === 'changed'; if (ask === 'other' && o.file.remote) { const { other: _, ...r } = o.file.remote; o.file = { ...o.file, remote: r }; o.dirty = true; } agreed.current.add(o.file.id); setAsk(null); rest(); void flush().then(() => onServer(force)); }}>{ask === 'changed' ? 'Write over it' : ask === 'other' ? `Save it on ${spot}` : 'Save on the server'}</button>
              <button className="secondary" name="code-server-no" onClick={() => { setAsk(null); rest(); }}>Cancel</button>
            </div>
          </div>
        )}
        {toKeep && <SaveWork work={toKeep} onFile={() => { setToKeep(null); download(); }} onClose={() => setToKeep(null)} />}
        {about && (
          <div className="shabout" onClick={() => setAbout(false)}>
            <div onClick={(e) => e.stopPropagation()}>
              <b>How it works</b>
              <p>Open files from your device, or start a new one. The ending of a file's name chooses the colours: <code>.py</code>, <code>.js</code>, <code>.html</code>, <code>.json</code>, <code>.sh</code>, <code>.yml</code> and some thirty more. Press the name to change it.</p>
              <p>{guest ? 'What you type stays in this browser as a draft.' : 'What you type is kept on this device by itself, encrypted, and reaches your other devices end-to-end encrypted.'} Several files can be open side by side; closing a tab keeps the file in the list.</p>
              <p><b>Save</b> {guest ? 'keeps the file in GateCape, or makes a file to download.' : 'makes a file to download; on an iPhone it opens the share sheet, where "Save to Files" is.'}{!guest && ' In Chrome and Edge on a computer, a file you opened is written back into the very same file.'}</p>
              <p>On a computer: Ctrl+F finds and replaces, Ctrl+Z takes a step back, Ctrl+S saves, Tab indents, Ctrl+/ makes a line a comment, Alt with the arrows moves a line. On a phone, the row above the keyboard has the signs that are hard to reach.</p>
              {servers && <p>"Open from the Disk" and "Open from a server" bring a file from your Disk or from a server of your SSH client. Such a file is changed there only when you press <b>Save</b>; "Save to the Disk" in the menu puts a file of this device onto your Disk.</p>}
              <p>{servers ? 'Where a file lies on a server stays on the device that opened it: on your other devices it is a file of the editor, and a text changed there is written to the server only after you were asked.' : guest ? 'The files stay in this browser.' : 'The files are on your own devices only.'} They do not run here: this is an editor, not a place that starts programs.</p>
              <button name="code-about-ok" onClick={() => setAbout(false)}>Got it</button>
            </div>
          </div>
        )}
      </div>
      {menu && (
        <div className="backdrop clear shmenuback" onClick={(e) => { e.stopPropagation(); setMenu(null); rest(); }}>
          <div className="menu shmenu cdmenu" role="menu" style={{ left: menu.x, top: menu.y, maxHeight: `calc(100dvh - ${menu.y + 10}px)` }} onClick={(e) => e.stopPropagation()}>
            {menu.which === 'lang' && <>
              {item(`${o.file.lang ? '' : '✓ '}By the file's name`, () => { setLang(null); rest(); })}
              <div className="menusep" />
              {LANGS.map((l) => item(`${o.file.lang === l.id ? '✓ ' : ''}${l.name}`, () => { setLang(l); rest(); }))}
            </>}
            {menu.which === 'indent' && INDENTS.map(([i, t]) => item(`${o.indent === i ? '✓ ' : ''}${t}`, () => { setIndent(i); rest(); }))}
            {menu.which === 'more' && <>
              {remote && item(`Save on ${spot}`, () => void save())}
              {!remote && servers && item('Save to the Disk…', () => void onDisk())}
              {handle && item(`Save into ${handle.name}`, () => void save())}
              {item('Save as a file', download)}
              {canPick && item('Save into a folder of this computer…', () => void saveTo())}
              <div className="menusep" />
              {item('Open files', browse)}
              {servers && item('Open from the Disk', () => setPicking('disk'))}
              {servers && item('Open from a server', () => setPicking('server'))}
              {item('Go to a line', () => { const v = view.current; if (v) { gotoLine(v); } })}
              {item('Rename', () => setName(o.file.name))}
              {item('Close this file', () => closeTab(o.file.id))}
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
