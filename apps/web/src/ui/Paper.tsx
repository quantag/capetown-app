// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { EditorView } from 'prosemirror-view';
import type { Command } from 'prosemirror-state';
import {
  addColumnAfter, addColumnBefore, addRowAfter, addRowBefore, clearLooks, deleteColumn, deleteRow, deleteTable, insertImage, insertTable, mergeCells, now, pageBreak, redo, redoDepth, schema, setAlign, setBlock,
  setLink, setMark, sizeImage, splitCell, stateOf, toggleHeaderRow, toggleList, toggleMark, undo, undoDepth, type Now,
} from '../lib/paper/editor';
import { PAGE_PX } from '../lib/paper/docx';
import { FILE_MAX, KINDS, OPENS, asFile, download, fileName, imageFile, openFile, print, type Kind } from '../lib/paper/files';
import { NAME_MAX, SIZES, BODY_PT, blank, linkHref, wordCount, type Align, type PNode, type Paper as Doc, type PaperInfo } from '../lib/paper/model';
import { deletePaper, listPapers, loadPaper, savePaper } from '../lib/paper/store';
import { onToolsArrived } from '../lib/tools/changed';
import { onDocArrived } from '../lib/tools/docs';
import { takeKept, type Work } from '../lib/handOver';
import { dateTime } from '../lib/time';
import { Full } from './Full';
import { SaveWork } from './KeepWork';
import { byEnding, useDisk, type DiskDoor } from './useDisk';
import { I, Icon } from './icons';
import './paper.css';

/** What the window that sends a document to a chat gets (ui/PaperInChats.tsx). */
export interface SendProps { paper: Doc; onClose: () => void; onSent: (to: string) => void }

/**
 * Documents, a tool in Apps: a list of the person's documents, and one of them on a white page with the buttons people
 * know from a word processor. What a document is, how it is edited and its files live in lib/paper; this file is only
 * the window. The editor underneath is ProseMirror. Documents open and save as Word (.docx) and OpenDocument (.odt)
 * files, both made and read on the device.
 *
 * `guest`: on the public page, with no account. There a document in the browser is only a draft, and Save leads into
 * the messenger with it (KeepWork.tsx) or makes a file. `Send`: in the messenger, the window that sends it to a chat.
 */
export default function Paper({ guest = false, onClose, Send }: { guest?: boolean; onClose: () => void; Send?: ComponentType<SendProps> }) {
  const [doc, setDoc] = useState<{ paper: Doc; note: string } | null>(null);
  const [turn, setTurn] = useState(0), disk = useDisk(guest);
  /** The open document came anew from another device, or was deleted there. */
  const came = (id: string, gone: boolean) => {
    if (gone) return setDoc(null);
    loadPaper(id).then((d) => { if (d) { setDoc({ paper: d, note: '' }); setTurn((n) => n + 1); } }).catch(() => {});
  };
  useEffect(() => { const id = takeKept(); if (id) loadPaper(id).then((d) => { if (d) setDoc({ paper: d, note: '' }); }).catch(() => {}); }, []);
  return <>{doc
    ? <Editor key={`${doc.paper.id} ${turn}`} disk={disk} start={doc.paper} onCame={came} note={doc.note} guest={guest} Send={Send} onBack={() => setDoc(null)} onClose={onClose} />
    : <Shelf disk={disk} guest={guest} onOpen={(paper, note = '') => setDoc({ paper, note })} onClose={onClose} />}{disk.window}</>;
}

const P = {
  doc: <><path d="M6.500 3.500h7.500l4 4v12.500a.500.500 0 0 1-.500.500h-11a.500.500 0 0 1-.500-.500v-16a.500.500 0 0 1 .500-.500z" /><path d="M14 3.500v4h4M9 12h6M9 15.500h6" /></>,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  bold: <path d="M7 5h6a3.500 3.500 0 0 1 0 7H7zM7 12h7a3.500 3.500 0 0 1 0 7H7z" />,
  italic: <path d="M10.500 5h6M7.500 19h6M14 5l-4 14" />,
  under: <path d="M7 4.500v6.500a5 5 0 0 0 10 0V4.500M6 20h12" />,
  color: <path d="M6.500 16.500 12 4.500l5.500 12M8.500 12.500h7" />,
  marker: <path d="M14.500 4.500l5 5-8.500 8.500H6v-5zM12.500 6.500l5 5" />,
  left: <path d="M4 6h16M4 10.500h10M4 15h16M4 19.500h10" />, center: <path d="M4 6h16M7 10.500h10M4 15h16M7 19.500h10" />, right: <path d="M4 6h16M10 10.500h10M4 15h16M10 19.500h10" />, justify: <path d="M4 6h16M4 10.500h16M4 15h16M4 19.500h16" />,
  bullets: <><path d="M9 6.500h11M9 12h11M9 17.500h11" /><circle cx="4.750" cy="6.500" r="1" /><circle cx="4.750" cy="12" r="1" /><circle cx="4.750" cy="17.500" r="1" /></>,
  numbers: <path d="M10 6.500h10M10 12h10M10 17.500h10M4 5l1.500-.500v4.500M3.800 14.300c.300-1.300 2.700-1.300 2.700.200 0 1-2.700 2-2.700 3.500h2.900" />,
  link: <path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" />,
  image: <><rect x="3.500" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.500" /><path d="M4 17l5-4.500 3.500 3 3-2.500 5 4" /></>,
  table: <><rect x="3.500" y="5" width="17" height="14" rx="2" /><path d="M3.500 10h17M3.500 14.500h17M9.500 5v14M15 5v14" /></>,
  down: <path d="M7 10l5 5 5-5" />,
  plus: <path d="M12 5v14M5 12h14" />,
};
const BLOCKS: [Now['block'], string, 0 | 1 | 2 | 3][] = [['paragraph', 'Text', 0], ['h1', 'Heading 1', 1], ['h2', 'Heading 2', 2], ['h3', 'Heading 3', 3]];
const INKS: [string, string][] = [['#c0392b', 'Red'], ['#d35400', 'Orange'], ['#b7950b', 'Ochre'], ['#1e8449', 'Green'], ['#117a8b', 'Teal'], ['#1f5fbf', 'Blue'], ['#7d3c98', 'Purple'], ['#6b7280', 'Grey']];
const BACKS: [string, string][] = [['#fff2a8', 'Yellow'], ['#c9f2c7', 'Green'], ['#c6e6ff', 'Blue'], ['#ffd1e3', 'Pink'], ['#ffd9b3', 'Orange'], ['#e5e7eb', 'Grey']];
const ALIGNED: [Align | null, string, ReactNode][] = [[null, 'Left', P.left], ['center', 'Centre', P.center], ['right', 'Right', P.right], ['justify', 'Both edges', P.justify]];
const WHAT = 'Texts with headings, lists, tables and pictures. Opens and saves Word (.docx) and OpenDocument (.odt) files.';

// ---------- the list ----------
function Shelf({ disk, guest, onOpen, onClose }: { disk: DiskDoor; guest: boolean; onOpen: (d: Doc, note?: string) => void; onClose: () => void }) {
  const [list, setList] = useState<PaperInfo[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<PaperInfo | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = () => listPapers().then(setList).catch((e) => { setList([]); setErr(e.message); });
  useEffect(() => { void load(); return onToolsArrived(() => { void load(); }); }, []);
  /** A name no other document has, asked of what is kept now and not of what the list showed a moment ago. */
  const free = async (base: string) => { const names = new Set((await listPapers()).map((x) => x.name)), b = base.slice(0, NAME_MAX - 5); let n = 1; while (names.has(n === 1 ? base : `${b} ${n}`)) n++; return n === 1 ? base : `${b} ${n}`; };
  const make = async (name: string, doc?: PNode, note?: string) => { setErr(null); try { const d = { ...blank(await free(name)), ...(doc ? { doc } : {}) }; await savePaper(d); onOpen(d, note); } catch (e: any) { setErr(e?.message ?? 'That did not work.'); } };
  const open = (id: string) => loadPaper(id).then((d) => (d ? onOpen(d) : setErr('This document could not be opened.'))).catch((e) => setErr(e.message));
  const read = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setBusy(true);
    try { const o = await openFile(f); await make(o.name, o.doc, o.note); } catch (e: any) { setErr(e?.message ?? 'This file could not be opened.'); } finally { setBusy(false); }
  };
  const fromDisk = async () => { setErr(null); const f = (await disk.open({ fits: byEnding(OPENS), maxBytes: FILE_MAX })).files[0]; if (f) await read(new File([f.bytes], f.name, { type: f.type })); };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal ppshelf" onClick={(e) => e.stopPropagation()}>
        <header><b>Documents</b><Full app="docs" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="ppnew">
            <button name="paper-new" onClick={() => void make('Document')}><Icon d={P.plus} size={18} /> New document</button>
            <button className="secondary" name="paper-open" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Opening…' : 'Open a file'}</button>
            {disk.on && <button className="secondary" name="paper-disk" disabled={busy} onClick={() => void fromDisk()}>Open from the Disk</button>}
            <input ref={file} type="file" name="paper-file" accept={OPENS} hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {err && <p className="error small" role="alert">{err}</p>}
          {list?.map((s) => (
            <div key={s.id} className="pprow" data-paper={s.name}>
              <button className="rowbtn" name="paper-item" onClick={() => open(s.id)}>
                <span className="ppmark" aria-hidden="true"><Icon d={P.doc} size={22} /></span>
                <span className="grow"><span className="rowtitle" translate="no">{s.name}</span><span className="small muted">Changed {dateTime(s.at)}</span></span>
              </button>
              <button className="round flat" aria-label={`Delete ${s.name}`} title="Delete" onClick={() => setGone(s)}><Icon d={I.trash} size={20} /></button>
            </div>
          ))}
          <p className="small muted">{WHAT} {guest ? 'Here they are drafts in this browser and go to no server. Open one and press Save to keep it in GateCape or as a file.' : 'They are kept encrypted on your devices: a document made here appears on your other devices, and the server cannot read it. Files are made and read on the device.'}</p>
        </div>
      </div>
      {gone && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Delete "{gone.name}"?</b>
            <p className="small muted">{guest ? 'It cannot be brought back.' : 'It is deleted on your other devices too and cannot be brought back.'}</p>
            <button className="danger" name="paper-delete" onClick={() => { deletePaper(gone.id).then(load).catch((e) => setErr(e.message)); setGone(null); }}>Delete</button>
            <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- the document ----------
type Menu = 'block' | 'size' | 'color' | 'back' | 'align' | 'table' | 'image' | 'more';

function Editor({ disk, start, note, guest, Send, onBack, onClose, onCame }: { disk: DiskDoor; start: Doc; note: string; guest: boolean; Send?: ComponentType<SendProps>; onBack: () => void; onClose: () => void; onCame: (id: string, gone: boolean) => void }) {
  const [paper, setPaperState] = useState(start);
  const [, setTick] = useState(0);
  const [menu, setMenu] = useState<{ which: Menu; x: number; y: number } | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [link, setLinkBox] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const [toKeep, setToKeep] = useState<Work | null>(null);
  const [sending, setSending] = useState<Doc | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [said, setSaid] = useState(note), [done, setDone] = useState('');
  const [words, setWords] = useState(() => wordCount(start.doc));
  const host = useRef<HTMLDivElement>(null), view = useRef<EditorView | null>(null), picture = useRef<HTMLInputElement>(null);
  const paperR = useRef(start), dirty = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const setPaper = (p: Doc) => { paperR.current = p; setPaperState(p); };
  useEffect(() => disk.cancel, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- keeping ----------
  /** The document as it stands now. */
  const current = useCallback((): Doc => { const v = view.current; return v ? { ...paperR.current, doc: v.state.doc.toJSON() as PNode } : paperR.current; }, []);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const p = { ...current(), at: Date.now() };
    paperR.current = p;
    setWords(wordCount(p.doc));
    savePaper(p).catch((e) => { dirty.current = true; setErr(`Could not save: ${e.message}`); });
  }, [current]);
  const changed = useCallback(() => { dirty.current = true; clearTimeout(timer.current); timer.current = setTimeout(flush, 700); }, [flush]);
  // The same document comes from another device while it is open here. What was typed here in the last moment and is
  // not kept yet must not be written over what came, and must not be lost: it is kept beside it as another copy.
  useEffect(() => onDocArrived((k, id, gone) => {
    if (k !== 'paper' || id !== paperR.current.id) return;
    clearTimeout(timer.current);
    if (dirty.current) {
      dirty.current = false;
      const p = current();
      void savePaper({ ...p, id: crypto.randomUUID(), name: `${p.name.slice(0, NAME_MAX - 13)} (other copy)`, at: Date.now() }).catch(() => {});
    }
    onCame(id, gone);
  }), [current, onCame]);

  const putPicture = useCallback(async (f: File) => {
    const v = view.current; if (!v) return;
    try { const im = await imageFile(f); insertImage(im)(v.state, v.dispatch); setErr(null); } catch (e: any) { setErr(e?.message ?? 'This picture could not be put in.'); }
  }, []);

  useEffect(() => {
    const pictures = (list: FileList | undefined | null) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
    const v = new EditorView(host.current!, {
      state: stateOf(start.doc),
      attributes: { class: 'pppage', translate: 'no', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document', spellcheck: 'true' },
      dispatchTransaction(tr) { v.updateState(v.state.apply(tr)); if (tr.docChanged) { changed(); setErr(null); } setTick((n) => n + 1); },
      handlePaste(_v, e) { const fs = pictures(e.clipboardData?.files); if (!fs.length || e.clipboardData?.getData('text/html')) return false; for (const f of fs.slice(0, 5)) void putPicture(f); return true; },
      handleDrop(_v, e) { const fs = pictures(e.dataTransfer?.files); if (!fs.length) return false; e.preventDefault(); for (const f of fs.slice(0, 5)) void putPicture(f); return true; },
      // A link in the text is followed from the link window, not by a press that was meant to put the cursor there.
      handleClickOn(_v, _pos, _node, _np, e) { if ((e.target as Element).closest?.('a')) e.preventDefault(); return false; },
    });
    view.current = v;
    if (import.meta.env.DEV) (window as any).__paper = v;
    if (!matchMedia('(pointer: coarse)').matches) v.focus();
    // The editor takes Escape for itself. Here it belongs to the app, which closes the menu or window on top with it
    // (lib/escape.ts): the key is stopped before the editor and handed on as if pressed beside it.
    const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.isComposing) return; e.stopPropagation(); e.preventDefault(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); };
    const box = host.current!; box.addEventListener('keydown', esc, true);
    const away = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', flush); box.removeEventListener('keydown', esc, true); flush(); v.destroy(); view.current = null; };
  }, []);

  // Escape closes what is on top first, before the window (lib/escape.ts presses the topmost backdrop).
  useEffect(() => {
    if (!about) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setAbout(false); } };
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true);
  }, [about]);

  // ---------- the buttons ----------
  const v = view.current, st = v?.state, n: Now | null = st ? now(st) : null;
  const run = (c: Command, focus = true) => { const w = view.current; if (!w) return false; const ok = c(w.state, w.dispatch); if (focus) w.focus(); return ok; };
  const can = (c: Command) => !!st && c(st);
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  const tool = (id: string, label: string, d: ReactNode, f: (e: any) => void, on?: boolean, off?: boolean) => <button className={`pptool${on ? ' on' : ''}`} name={`paper-${id}`} aria-label={label} title={label} aria-pressed={on} disabled={off} onMouseDown={keep} onClick={f}><Icon d={d} size={20} /></button>;
  const openMenu = (which: Menu) => (e: { currentTarget: HTMLElement }) => { const q = e.currentTarget.getBoundingClientRect(); setMenu({ which, x: Math.max(8, Math.min(q.left, innerWidth - 268)), y: q.bottom + 6 }); };
  const item = (label: ReactNode, f: () => void, off = false, id?: string) => <button key={id ?? String(label)} role="menuitem" name={id ? `paper-${id}` : undefined} disabled={off} onClick={() => { setMenu(null); f(); }}>{label}</button>;
  const cmd = (label: string, c: Command, id?: string) => item(label, () => run(c), !can(c), id);
  const ticked = (on: boolean, label: string) => `${on ? '✓ ' : ''}${label}`;
  const leave = (f: () => void) => () => { flush(); f(); };
  const save = (kind: Kind) => { try { flush(); download(asFile(current(), kind)); setErr(null); } catch (e: any) { setErr(e?.message ?? 'The file could not be made.'); } };
  const toDisk = async (kind: Kind) => { flush(); setErr(null); const at = await disk.save(fileName(paperR.current, KINDS[kind].ext), () => asFile(current(), kind)); if (at) setDone(`Saved on the Disk: ${at}`); };
  const applyLink = (href: string | null) => { setLinkBox(null); run(setLink(href)); };
  const typed = link === null ? null : linkHref(/^[a-z][a-z0-9+.-]*:/i.test(link.trim()) ? link : link.trim() ? `https://${link.trim()}` : '');
  const block = BLOCKS.find((b) => b[0] === n?.block) ?? BLOCKS[0], al = ALIGNED.find((a) => a[0] === (n?.align ?? null)) ?? ALIGNED[0];

  return (
    <div className="backdrop top ppback" onClick={leave(onClose)}>
      <div className="modal paper" data-paperopen={paper.name} onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="round flat" name="paper-back" aria-label="All documents" title="All documents" onClick={leave(onBack)}><Icon d={I.back} /></button>
          {name === null
            ? <button className="ppname" translate="no" name="paper-name" title="Rename" onClick={() => setName(paper.name)}><b>{paper.name}</b></button>
            : <form className="grow" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.firstChild as HTMLElement).blur(); }}><input name="paper-newname" aria-label="Name" autoFocus maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setName(null); } }} onBlur={() => { const t = name.replace(/\s+/g, ' ').trim(); if (t && t !== paper.name) { setPaper({ ...paperR.current, name: t }); dirty.current = true; flush(); } setName(null); }} /></form>}
          {guest && <button className="ppsave" name="paper-save" onClick={() => { flush(); setToKeep({ tool: 'docs', doc: current() }); }}>Save</button>}
          <button className="round flat" name="paper-about" aria-label="Help" title="Help" onClick={() => setAbout(true)}><Icon d={I.info} /></button>
          <Full app="docs" wide />
          <button className="round flat" aria-label="Close" onClick={leave(onClose)}><Icon d={I.close} /></button>
        </header>
        <div className="pptools" role="toolbar" aria-label="Document">
          {tool('undo', 'Undo', P.undo, () => run(undo), undefined, !st || !undoDepth(st))}
          {tool('redo', 'Redo', P.redo, () => run(redo), undefined, !st || !redoDepth(st))}
          <i />
          <button className="pptool ppwide" name="paper-block" aria-haspopup="menu" title="Text or heading" onMouseDown={keep} onClick={openMenu('block')}>{block[1]}<Icon d={P.down} size={14} /></button>
          <button className="pptool" name="paper-size" aria-haspopup="menu" title="Size of the letters" onMouseDown={keep} onClick={openMenu('size')}>{n?.pt ?? (n?.block === 'paragraph' || !n ? BODY_PT : '·')}<Icon d={P.down} size={14} /></button>
          <i />
          {tool('bold', 'Bold', P.bold, () => run(toggleMark(schema.marks.strong)), n?.marks.strong)}
          {tool('italic', 'Italic', P.italic, () => run(toggleMark(schema.marks.em)), n?.marks.em)}
          {tool('underline', 'Underlined', P.under, () => run(toggleMark(schema.marks.underline)), n?.marks.underline)}
          <button className="pptool ppink" name="paper-color" aria-label="Colour of the letters" title="Colour of the letters" aria-haspopup="menu" onMouseDown={keep} onClick={openMenu('color')}><Icon d={P.color} size={20} /><u style={{ background: n?.color ?? 'currentColor' }} /></button>
          <button className="pptool ppink" name="paper-back-colour" aria-label="Marker" title="Marker" aria-haspopup="menu" onMouseDown={keep} onClick={openMenu('back')}><Icon d={P.marker} size={20} /><u style={{ background: n?.back ?? 'transparent' }} /></button>
          <i />
          <button className="pptool" name="paper-align" aria-label={`Aligned: ${al[1]}`} title="Alignment" aria-haspopup="menu" onMouseDown={keep} onClick={openMenu('align')}><Icon d={al[2]} size={20} /></button>
          {tool('bullets', 'List with dots', P.bullets, () => run(toggleList(schema.nodes.bullet_list)), n?.list === 'bullet')}
          {tool('numbers', 'List with numbers', P.numbers, () => run(toggleList(schema.nodes.ordered_list)), n?.list === 'ordered')}
          <i />
          {tool('link', 'Link', P.link, () => setLinkBox(n?.href ?? ''), !!n?.href)}
          {tool('image', n?.image ? 'Size of the picture' : 'Picture', P.image, (e) => (n?.image ? openMenu('image')(e) : picture.current?.click()), !!n?.image)}
          {tool('table', 'Table', P.table, openMenu('table'), n?.table)}
          {tool('more', 'More', I.more, openMenu('more'))}
          <input ref={picture} type="file" name="paper-picture" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void putPicture(f).then(() => view.current?.focus()); }} />
        </div>
        <div className="ppscroll" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); view.current?.focus(); } }}><div ref={host} className="pphost" /></div>
        <div className="ppfoot small" role="status">
          {err ? <span className="error">{err}</span>
            : said ? <><span className="ppsaid" data-lost>{said} Fonts, spacing and the page layout are made simple.</span><button className="link" name="paper-said-ok" onClick={() => setSaid('')}>OK</button></>
            : done ? <><span className="ppsaid" data-done>{done}</span><button className="link" name="paper-done-ok" onClick={() => setDone('')}>OK</button></>
            : <><span data-words>{words === 1 ? '1 word' : `${words} words`}</span><span className="muted">{guest ? 'Draft in this browser' : 'Kept on your devices'}</span></>}
        </div>
        {toKeep && <SaveWork work={toKeep} onFile={() => { setToKeep(null); save('docx'); }} onClose={() => setToKeep(null)} />}
        {sending && Send && <Send paper={sending} onClose={() => setSending(null)} onSent={(to) => { setSending(null); setErr(null); setSaid(`Sent to ${to}.`); }} />}
        {about && (
          <div className="ppabout" onClick={() => setAbout(false)}>
            <div onClick={(e) => e.stopPropagation()}>
              <b>How it works</b>
              <p>Write on the page. The buttons above give the selected words a look, turn a line into a heading or a list, and put in links, pictures and tables. In a table, the Table button adds and removes rows and columns and joins cells.</p>
              <p>On a computer: Ctrl+B, Ctrl+I and Ctrl+U for bold, italic and underlined, Ctrl+Z takes a step back, Tab moves to the next cell or pushes a list item in, Ctrl+Enter begins a new page.</p>
              <p>Under More you save the document as a Word file (.docx) or an OpenDocument file (.odt), the format of OpenOffice and LibreOffice, and print it or make a PDF. Files are made on your device.{!guest && ' You can save it to your Disk as well: all your devices and the other apps open it from there.'}</p>
              <p>A file from another program opens with its text, headings, lists, tables, pictures and links. Headers and footers, footnotes, comments, text boxes and charts are left out, and you are told when a file had them. Fonts become one of three kinds, and spacing and the page layout are not kept. The page here is one long sheet: where pages end shows only in print.</p>
              <button name="paper-about-ok" onClick={() => setAbout(false)}>Got it</button>
            </div>
          </div>
        )}
      </div>
      {link !== null && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setLinkBox(null); view.current?.focus(); }}>
          <form className="modal confirm pplink" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (typed) applyLink(typed); }}>
            <b>Link</b>
            <input name="paper-href" aria-label="Address" placeholder="https://" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="url" maxLength={2000} value={link} onChange={(e) => setLinkBox(e.target.value)} />
            {!n?.range && !n?.href && <p className="small muted">Nothing is selected, so the address itself is written.</p>}
            {link.trim() && !typed && <p className="small error">A link begins with https://, http:// or mailto:</p>}
            <button name="paper-href-ok" disabled={!typed}>{n?.href ? 'Change' : 'Add the link'}</button>
            {n?.href && <a className="gbtn secondary" href={n.href} target="_blank" rel="noopener noreferrer nofollow" data-paper-follow>Open {n.href.length > 40 ? `${n.href.slice(0, 38)}…` : n.href}</a>}
            {n?.href && <button type="button" className="secondary" name="paper-href-none" onClick={() => applyLink(null)}>Remove the link</button>}
            <button type="button" className="link" onClick={() => { setLinkBox(null); view.current?.focus(); }}>Cancel</button>
          </form>
        </div>
      )}
      {menu && (
        <div className="backdrop clear ppmenuback" onClick={(e) => { e.stopPropagation(); setMenu(null); view.current?.focus(); }}>
          <div className="menu ppmenu" role="menu" style={{ left: menu.x, top: menu.y, maxHeight: `calc(100dvh - ${menu.y + 10}px)` }} onClick={(e) => e.stopPropagation()}>
            {menu.which === 'block' && BLOCKS.map(([k, label, level]) => item(<span className={`ppb-${k}`}>{ticked(n?.block === k, label)}</span>, () => run(setBlock(level)), false, `block-${k}`))}
            {menu.which === 'size' && <div className="ppsizes">{SIZES.map((pt) => <button key={pt} name={`paper-size-${pt}`} className={(n?.pt ?? BODY_PT) === pt ? 'on' : ''} onClick={() => { setMenu(null); run(setMark(schema.marks.size, pt === BODY_PT ? null : { pt })); }}>{pt}</button>)}</div>}
            {(menu.which === 'color' || menu.which === 'back') && <div className="ppinks">
              {(menu.which === 'color' ? INKS : BACKS).map(([c, label]) => <button key={c} className="ppdot" name={`paper-${menu.which}-${c.slice(1)}`} aria-label={label} title={label} style={{ background: c }} onClick={() => { setMenu(null); run(setMark(schema.marks[menu.which === 'color' ? 'color' : 'back'], { c })); }} />)}
              <button className="ppdot none" name={`paper-${menu.which}-none`} aria-label={menu.which === 'color' ? 'Black' : 'No marker'} title={menu.which === 'color' ? 'Black' : 'No marker'} onClick={() => { setMenu(null); run(setMark(schema.marks[menu.which === 'color' ? 'color' : 'back'], null)); }} />
            </div>}
            {menu.which === 'align' && ALIGNED.map(([a, label, d]) => item(<><Icon d={d} size={20} />{ticked((n?.align ?? null) === a, label)}</>, () => run(setAlign(a)), false, `align-${a ?? 'left'}`))}
            {menu.which === 'image' && n?.image && <>
              {[[0.25, 'Small'], [0.5, 'Half the page'], [0.75, 'Wide'], [1, 'The whole width']].map(([k, label]) => item(label as string, () => run(sizeImage(PAGE_PX * (k as number))), false, `image-${k}`))}
              <div className="menusep" />
              {item('Another picture…', () => picture.current?.click())}
            </>}
            {menu.which === 'table' && (n?.table ? <>
              {cmd('Row above', addRowBefore, 'row-above')}{cmd('Row below', addRowAfter, 'row-below')}{cmd('Column left', addColumnBefore, 'col-left')}{cmd('Column right', addColumnAfter, 'col-right')}
              <div className="menusep" />
              {cmd('Join the selected cells', mergeCells, 'merge')}{cmd('Part the cell again', splitCell, 'split')}{cmd('Heading row on or off', toggleHeaderRow, 'head')}
              <div className="menusep" />
              {cmd('Delete the row', deleteRow, 'row-delete')}{cmd('Delete the column', deleteColumn, 'col-delete')}{cmd('Delete the table', deleteTable, 'table-delete')}
            </> : <>
              <span className="small muted pphint">How many rows and columns?</span>
              <div className="ppgrid">{Array.from({ length: 30 }, (_, i) => { const r = Math.floor(i / 6) + 1, c = i % 6 + 1; return <button key={i} name={`paper-table-${r}x${c}`} aria-label={`${r} rows, ${c} columns`} title={`${r} × ${c}`} data-r={r} data-c={c} onClick={() => { setMenu(null); if (!run(insertTable(r, c))) setErr('A table cannot be put here.'); }} />; })}</div>
            </>)}
            {menu.which === 'more' && <>
              {item(ticked(!!n?.marks.strike, 'Struck through'), () => run(toggleMark(schema.marks.strike)), false, 'strike')}
              {item(ticked(!!n?.marks.sup, 'Raised (x²)'), () => run(toggleMark(schema.marks.sup)), false, 'sup')}
              {item(ticked(!!n?.marks.sub, 'Lowered (H₂O)'), () => run(toggleMark(schema.marks.sub)), false, 'sub')}
              <div className="menusep" />
              {item(ticked(!n?.font, 'Plain letters'), () => run(setMark(schema.marks.font, null)), false, 'font-sans')}
              {item(<span className="ppserif">{ticked(n?.font === 'serif', 'Letters with serifs')}</span>, () => run(setMark(schema.marks.font, { f: 'serif' })), false, 'font-serif')}
              {item(<span className="ppmono">{ticked(n?.font === 'mono', 'Typewriter letters')}</span>, () => run(setMark(schema.marks.font, { f: 'mono' })), false, 'font-mono')}
              {item('Take the looks away', () => run(clearLooks), false, 'clear')}
              <div className="menusep" />
              {item('New page from here', () => { if (!run(pageBreak)) setErr('A new page can begin between paragraphs, not inside a list or a table.'); }, false, 'break')}
              <div className="menusep" />
              {Send && item('Send to a chat…', () => { flush(); setSending(current()); }, false, 'send')}
              {item(`Save as a ${KINDS.docx.label}`, () => save('docx'), false, 'docx')}
              {item(`Save as an ${KINDS.odt.label}`, () => save('odt'), false, 'odt')}
              {disk.on && item('Save to the Disk (.docx)', () => void toDisk('docx'), false, 'todisk')}
              {disk.on && item('Save to the Disk (.odt)', () => void toDisk('odt'), false, 'todisk-odt')}
              {item('Print, or make a PDF', () => { const w = view.current; if (w) print(w.dom, paperR.current.name); }, false, 'print')}
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
