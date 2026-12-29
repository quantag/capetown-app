// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as Key, type PointerEvent as Ptr, type ReactNode } from 'react';
import { keyOf } from '../lib/games/keys';
import { dateTime } from '../lib/time';
import { Day, ERROR_TEXT, Err, FUNCTIONS, MAX_COLS, MAX_ROWS, cellName, colName, reads, tidy, type Val } from '../lib/sheet/formula';
import {
  COL_W, FILLS, MAX_W, MIN_W, NAME_MAX, ROWS, TEXT_MAX, asText, blank, clear, deleteSheet, editable, fill, fromCsv, listSheets, loadSheet, putClip, putText, restructure, saveSheet, show, style,
  sumOver, toCsv, typeInto, used, values, type Block, type Cell, type Clip, type Format, type Sheet as Doc, type SheetInfo,
} from '../lib/sheet/sheet';
import { takeKept, type Work } from '../lib/handOver';
import { Full } from './Full';
import { SaveWork } from './KeepWork';
import { byEnding, useDisk, type DiskDoor } from './useDisk';
import { I, Icon } from './icons';
import { onToolsArrived } from '../lib/tools/changed';
import { onDocArrived } from '../lib/tools/docs';
import './sheet.css';

/**
 * The spreadsheet, a tool in Apps: a list of the person's sheets, and the sheet itself with cells, formulas, a few
 * looks, and CSV files in and out. What a sheet is and does lives in lib/sheet; this file is only the window.
 *
 * On a computer one types straight into a cell, with the keys people know from spreadsheets. On a touch screen a
 * tap selects, a second tap (or a tap on the line above) types in the line above the grid, which the keyboard never
 * covers. In a formula, a press on another cell writes that cell into it. Sheets are kept on the person's devices.
 *
 * `guest`: on the public page, with no account. There a sheet in the browser is only a draft, and Save leads into the
 * messenger with it (KeepWork.tsx) or makes a file.
 */
export default function Sheet({ guest = false, onClose }: { guest?: boolean; onClose: () => void }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  useEffect(() => { const id = takeKept(); if (id) loadSheet(id).then((d) => { if (d) setDoc(d); }).catch(() => {}); }, []);
  // The open sheet was changed or deleted on another device of the person: what is shown is what is kept.
  const open = useRef<string | null>(null); open.current = doc?.id ?? null;
  const [turn, setTurn] = useState(0), disk = useDisk(guest);
  useEffect(() => onDocArrived((k, id, gone) => {
    if (k !== 'sheet' || id !== open.current) return;
    if (gone) return setDoc(null);
    loadSheet(id).then((d) => { if (d && open.current === id) { setDoc(d); setTurn((n) => n + 1); } }).catch(() => {});
  }), []);
  return <>{doc
    ? <Editor key={`${doc.id} ${turn}`} disk={disk} start={doc} guest={guest} onBack={() => setDoc(null)} onClose={onClose} />
    : <Shelf disk={disk} guest={guest} onOpen={setDoc} onClose={onClose} />}{disk.window}</>;
}

const S = {
  sheet: <><rect x="3.500" y="4.500" width="17" height="15" rx="2" /><path d="M3.500 9.500h17M3.500 14.500h17M9.500 4.500v15" /></>,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  bold: <path d="M7 5h6a3.500 3.500 0 0 1 0 7H7zM7 12h7a3.500 3.500 0 0 1 0 7H7z" />,
  l: <path d="M4 6h16M4 11h9M4 16h13" />, c: <path d="M4 6h16M7.500 11h9M5.500 16h13" />, r: <path d="M4 6h16M11 11h9M7 16h13" />,
  sum: <path d="M17 7V5H6.500l6 7-6 7H17v-2" />,
  fill: <><path d="M5 12l7-7 7 7-6 6a1.500 1.500 0 0 1-2 0z" /><path d="M5.500 12h13M10 3l2 2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
};

// ---------- the list ----------
function Shelf({ disk, guest, onOpen, onClose }: { disk: DiskDoor; guest: boolean; onOpen: (d: Doc) => void; onClose: () => void }) {
  const [list, setList] = useState<SheetInfo[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [gone, setGone] = useState<SheetInfo | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = () => listSheets().then(setList).catch((e) => { setList([]); setErr(e.message); });
  useEffect(() => { void load(); return onToolsArrived(() => { void load(); }); }, []);
  const make = (d: Doc) => { setErr(null); saveSheet(d).then(() => onOpen(d)).catch((e) => setErr(e.message)); };
  const free = (base: string) => { const names = new Set(list?.map((x) => x.name)); let n = 1; while (names.has(n === 1 ? base : `${base} ${n}`)) n++; return n === 1 ? base : `${base} ${n}`; };
  const open = (id: string) => loadSheet(id).then((d) => (d ? onOpen(d) : setErr('This spreadsheet could not be opened.'))).catch((e) => setErr(e.message));
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5_000_000) return setErr('This file is too large: up to 5 MB can be opened.');
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      // A workbook of another program is a packed file, not text.
      if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) return setErr('Only CSV files can be opened. In the other program, save the table as CSV first.');
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'windows-1252').decode(bytes); }
      const { sheet, left } = fromCsv(free(f.name.replace(/\.[^.]*$/, '') || 'Table'), text);
      if (left) { await saveSheet(sheet); await load(); return setErr(`"${sheet.name}" was added, but not all of it: a spreadsheet holds up to ${MAX_ROWS} rows and ${MAX_COLS} columns.`); }
      make(sheet);
    } catch (e: any) { setErr(e.message); }
  };
  const fromDisk = async () => { setErr(null); const f = (await disk.open({ fits: byEnding('.csv,.tsv,.txt'), maxBytes: 5_000_000 })).files[0]; if (f) await read(new File([f.bytes], f.name, { type: f.type })); };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal shshelf" onClick={(e) => e.stopPropagation()}>
        <header><b>Spreadsheet</b><Full app="sheet" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="shnew">
            <button name="sheet-new" onClick={() => make(blank(free('Spreadsheet')))}><Icon d={S.plus} size={18} /> New spreadsheet</button>
            <button className="secondary" name="sheet-open" onClick={() => file.current?.click()}>Open a CSV file</button>
            {disk.on && <button className="secondary" name="sheet-disk" onClick={() => void fromDisk()}>Open from the Disk</button>}
            <input ref={file} type="file" name="sheet-file" accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {err && <p className="error small" role="alert">{err}</p>}
          {list?.map((s) => (
            <div key={s.id} className="shrow" data-sheet={s.name}>
              <button className="rowbtn" name="sheet-item" onClick={() => open(s.id)}>
                <span className="shmark" aria-hidden="true"><Icon d={S.sheet} size={22} /></span>
                <span className="grow"><span className="rowtitle" translate="no">{s.name}</span><span className="small muted">Changed {dateTime(s.at)}</span></span>
              </button>
              <button className="round flat" aria-label={`Delete ${s.name}`} title="Delete" onClick={() => setGone(s)}><Icon d={I.trash} size={20} /></button>
            </div>
          ))}
          <p className="small muted">{guest ? 'Tables with sums and formulas, for yourself. Here they are drafts in this browser and go to no server. Open one and press Save to keep it in GateCape or as a file.' : 'Tables with sums and formulas, for yourself. They are kept encrypted on your devices: a sheet made here appears on your other devices, and the server cannot read it. For another program, save one as a CSV file.'}</p>
        </div>
      </div>
      {gone && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Delete "{gone.name}"?</b>
            <p className="small muted">It is deleted on your other devices too and cannot be brought back.</p>
            <button className="danger" name="sheet-delete" onClick={() => { deleteSheet(gone.id).then(load).catch((e) => setErr(e.message)); setGone(null); }}>Delete</button>
            <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- the sheet ----------
const ROW_H = 32, HEAD_H = 28, HEAD_W = 46, UNDO = 200;
interface At { c: number; r: number }
/** What is selected: from the cell it began at to the cell it reaches. The first one is the cell typed into. */
interface Sel { a: At; f: At }
interface Edit { text: string; where: 'cell' | 'bar'; /** Arrow keys leave the cell (typing began on it) instead of moving in the text. */ quick: boolean; /** The reference that a press on a cell just wrote, and where it stands in the text. */ point?: { from: number; to: number; a: At } }
type Menu = 'format' | 'fill' | 'more';
const blockOf = (s: Sel): Block => ({ c1: Math.min(s.a.c, s.f.c), c2: Math.max(s.a.c, s.f.c), r1: Math.min(s.a.r, s.f.r), r2: Math.max(s.a.r, s.f.r) });
const FORMATS: [Format | undefined, string][] = [[undefined, 'As typed'], ['num', 'Number'], ['pct', 'Percent'], ['EUR', 'Euro €'], ['USD', 'Dollar $'], ['GBP', 'Pound £']];
const FILL_NAMES = ['Yellow', 'Green', 'Blue', 'Pink', 'Orange', 'Grey'];

/** One row of cells. It is drawn again only when the sheet or the columns change, not when the selection moves. */
const Row = memo(function Row({ r, doc, get, xs }: { r: number; doc: Doc; get: (c: number, r: number) => Val; xs: number[] }) {
  const cells: ReactNode[] = [];
  for (let c = 0; c < doc.cols; c++) {
    const k = cellName(c, r), cell = doc.cells[k], v = get(c, r), text = show(v, cell), w = xs[c + 1] - xs[c];
    const kind = v instanceof Err ? 'e' : typeof v === 'number' || v instanceof Day ? 'n' : typeof v === 'boolean' ? 'c' : 't';
    // A long text runs on over the empty cells to its right, as far as they are empty.
    let room = w;
    if (kind === 't' && text.length * 6 > w && (cell?.a ?? 'l') === 'l') for (let n = c + 1; n < doc.cols && !doc.cells[cellName(n, r)]?.v; n++) room = xs[n + 1] - xs[c];
    const al = cell?.a ?? (kind === 'n' ? 'r' : kind === 't' ? 'l' : 'c');
    cells.push(
      <div key={c} role="gridcell" aria-colindex={c + 1} className={`shc${cell?.b ? ' b' : ''} a${al}${kind === 'e' ? ' e' : ''}${cell?.bg ? ` f${cell.bg}` : ''}`} style={{ width: w }} data-c={c} data-r={r} data-k={k}>
        {text && <span style={room > w ? { maxWidth: room - 12 } : undefined} className={room > w ? 'over' : undefined}>{text}</span>}
      </div>,
    );
  }
  return <div className="shr" role="row" aria-rowindex={r + 1} style={{ top: HEAD_H + r * ROW_H }}><div className="shrh" role="rowheader" data-rh={r}>{r + 1}</div>{cells}</div>;
});

function Editor({ disk, start, guest, onBack, onClose }: { disk: DiskDoor; start: Doc; guest: boolean; onBack: () => void; onClose: () => void }) {
  const [doc, setDocState] = useState(start);
  const [sel, setSelState] = useState<Sel>({ a: { c: 0, r: 0 }, f: { c: 0, r: 0 } });
  const [edit, setEditState] = useState<Edit | null>(null);
  const [menu, setMenu] = useState<{ which: Menu; x: number; y: number } | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const [toKeep, setToKeep] = useState<Work | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [steps, setSteps] = useState({ back: 0, on: 0 });
  const [done, setDone] = useState('');
  useEffect(() => disk.cancel, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Handlers read what is true now, also between two drawings of the window.
  const docR = useRef(doc), selR = useRef(sel), editR = useRef(edit), past = useRef<Doc[]>([]), next = useRef<Doc[]>([]);
  const clip = useRef<Clip | null>(null);
  const grid = useRef<HTMLDivElement>(null), bar = useRef<HTMLInputElement>(null), cellIn = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const touch = useRef(false);
  const saved = useRef(start);

  const setEdit = (e: Edit | null) => { editR.current = e; setEditState(e); };
  const setDoc = (d: Doc) => { docR.current = d; setDocState(d); };
  const setSel = (a: At, f: At = a, scroll = true) => { const s = { a, f }; selR.current = s; setSelState(s); if (scroll) reveal(f); };
  /** Every change goes through here, so that Undo can take it back. */
  const apply = (d: Doc) => {
    if (d === docR.current) return;
    past.current = [...past.current.slice(1 - UNDO), docR.current]; next.current = [];
    setDoc(d); setSteps({ back: past.current.length, on: 0 }); setErr(null);
  };
  const travel = (from: typeof past, to: typeof past) => {
    const d = from.current.pop(); if (!d) return;
    // The name and widths being looked at stay; what the cells held comes back.
    to.current.push(docR.current); setDoc({ ...d, name: docR.current.name, at: Date.now() });
    setSteps({ back: past.current.length, on: next.current.length });
    const inside = (p: At) => ({ c: Math.min(p.c, d.cols - 1), r: Math.min(p.r, d.rows - 1) }); setSel(inside(selR.current.a), inside(selR.current.f));
  };
  const undo = () => { commit(); travel(past, next); }, redo = () => { commit(); travel(next, past); };

  // ---------- keeping ----------
  const flush = useCallback(() => {
    const d = docR.current; if (d === saved.current) return;
    saved.current = d;
    saveSheet(d).catch((e) => { if (saved.current === d) saved.current = start; setErr(`Could not save: ${e.message}`); });
  }, [start]);
  useEffect(() => { const t = setTimeout(flush, 400); return () => clearTimeout(t); }, [doc, flush]);
  useEffect(() => {
    // Leaving the app with a half-typed cell: what was typed is kept too, unless it is a formula being built.
    const away = () => { if (document.hidden) { if (editR.current && editR.current.text[0] !== '=') commit(); flush(); } };
    document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', flush); flush(); };
  }, [flush]);

  // ---------- the drawing ----------
  const get = useMemo(() => values(doc), [doc.cells]);
  const xs = useMemo(() => { const x = [0]; for (let c = 0; c < doc.cols; c++) x.push(x[c] + (doc.w[c] ?? COL_W)); return x; }, [doc.w, doc.cols]);
  const xsR = useRef(xs); xsR.current = xs;
  const [seen, setSeen] = useState({ from: 0, to: 40 });
  const look = () => {
    const g = grid.current; if (!g) return;
    const from = Math.max(0, Math.floor(g.scrollTop / ROW_H / 8) * 8 - 8), to = Math.ceil((g.scrollTop + g.clientHeight) / ROW_H / 8) * 8 + 8;
    setSeen((s) => (s.from === from && s.to === to ? s : { from, to }));
  };
  useLayoutEffect(() => { look(); const o = new ResizeObserver(look); o.observe(grid.current!); return () => o.disconnect(); }, []);
  /** Scrolls so that a cell can be seen, above the keyboard of a phone. A whole row or column needs no scrolling. */
  function reveal(p: At) {
    const g = grid.current, x = xsR.current; if (!g || !(p.c + 1 < x.length)) return;
    const v = window.visualViewport, hidden = v ? Math.max(0, g.getBoundingClientRect().bottom - (v.offsetTop + v.height)) : 0;
    const top = p.r * ROW_H, h = g.clientHeight - HEAD_H - hidden, w = g.clientWidth - HEAD_W;
    if (top < g.scrollTop) g.scrollTop = top; else if (top + ROW_H > g.scrollTop + h) g.scrollTop = top + ROW_H - h;
    if (x[p.c] < g.scrollLeft) g.scrollLeft = x[p.c]; else if (x[p.c + 1] > g.scrollLeft + w) g.scrollLeft = Math.min(x[p.c], x[p.c + 1] - w);
  }
  useEffect(() => {
    // The keyboard has come up: the cell being typed into moves above it.
    const v = window.visualViewport; if (!v) return;
    const on = () => { if (editR.current) reveal(selR.current.a); };
    v.addEventListener('resize', on); return () => v.removeEventListener('resize', on);
  }, []);
  useEffect(() => { if (!matchMedia('(pointer: coarse)').matches) grid.current?.focus({ preventScroll: true }); }, []);

  // Escape closes the help first, before the window (lib/escape.ts presses the topmost backdrop).
  useEffect(() => {
    if (!about) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setAbout(false); } };
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true);
  }, [about]);

  // ---------- typing ----------
  const begin = (where: 'cell' | 'bar', text?: string) => {
    const a = selR.current.a, d = docR.current;
    setEdit({ text: text ?? editable(d.cells[cellName(a.c, a.r)]), where, quick: text !== undefined });
    setSel(a);
    if (where === 'bar') { bar.current?.focus({ preventScroll: true }); if (text !== undefined) caret.current = text.length; }
  };
  /** Ends typing and keeps what was typed. */
  function commit() {
    const e = editR.current; if (!e) return;
    const a = selR.current.a;
    setEdit(null);
    apply(typeInto(docR.current, a.c, a.r, e.text));
  }
  /** Back to the grid; on a phone this also puts the keyboard away. */
  const rest = () => grid.current?.focus({ preventScroll: true });
  const cancel = () => { setEdit(null); rest(); };
  const move = (dc: number, dr: number, more = false) => {
    const { a, f } = selR.current, d = docR.current, p = more ? f : a;
    const q = { c: Math.max(0, Math.min(d.cols - 1, p.c + dc)), r: Math.max(0, Math.min(d.rows - 1, p.r + dr)) };
    if (more) setSel(a, q); else setSel(q);
  };
  const type = (text: string, at: number | null) => { const e = editR.current; if (!e) return; if (at !== null) caret.current = at; setEdit({ text: text.slice(0, TEXT_MAX), where: e.where, quick: e.quick }); };
  const input = () => (editR.current?.where === 'cell' ? cellIn.current : bar.current);
  /** Puts text into the line being typed, at the cursor (the row of signs on a phone). */
  const insert = (s: string) => {
    if (!editR.current) begin('bar');
    const e = editR.current!, el = input(), from = el?.selectionStart ?? e.text.length, to = el?.selectionEnd ?? from;
    type(e.text.slice(0, from) + s + e.text.slice(to), from + s.length);
  };
  // The cursor goes where the last change of the text wants it.
  useLayoutEffect(() => { const el = input(), at = caret.current; if (at !== null && el) { el.setSelectionRange(at, at); caret.current = null; } });
  useEffect(() => { if (edit?.where === 'cell') { const el = cellIn.current; el?.focus({ preventScroll: true }); el?.setSelectionRange(el.value.length, el.value.length); } }, [edit?.where, !edit]);

  /** In a formula, after a sign or a bracket: a pressed cell is written into it. */
  const pointing = (): { from: number; to: number } | null => {
    const e = editR.current; if (!e || e.text[0] !== '=') return null;
    if (e.point) return e.point;
    const at = input()?.selectionStart ?? e.text.length;
    return /[=+\-*/^&<>(,;:×÷−]\s*$/.test(e.text.slice(0, at)) ? { from: at, to: at } : null;
  };
  const point = (from: number, to: number, a: At, f: At) => {
    const e = editR.current!, b = blockOf({ a, f }), s = a.c === f.c && a.r === f.r ? cellName(a.c, a.r) : `${cellName(b.c1, b.r1)}:${cellName(b.c2, b.r2)}`;
    caret.current = from + s.length;
    setEdit({ ...e, text: e.text.slice(0, from) + s + e.text.slice(to), point: { from, to: from + s.length, a } });
  };

  // ---------- pressing cells ----------
  /** What lies under a point: a cell, or the head of a column or a row. */
  const under = (el: Element | null): (At & { k: 'cell' | 'col' | 'row' }) | null => {
    const x = el?.closest<HTMLElement>('[data-r],[data-rh],[data-ch]'); if (!x || !grid.current?.contains(x)) return null;
    if (x.dataset.ch !== undefined) return { k: 'col', c: Number(x.dataset.ch), r: 0 };
    if (x.dataset.rh !== undefined) return { k: 'row', c: 0, r: Number(x.dataset.rh) };
    return { k: 'cell', c: Number(x.dataset.c), r: Number(x.dataset.r) };
  };
  const follow = (e: Ptr, f: (h: At) => void, done?: () => void) => {
    const id = e.pointerId;
    const on = (m: PointerEvent) => { if (m.pointerId !== id) return; const h = under(document.elementFromPoint(m.clientX, m.clientY)); if (h) f(h); };
    const off = (m: PointerEvent) => { if (m.pointerId !== id) return; window.removeEventListener('pointermove', on); window.removeEventListener('pointerup', off); window.removeEventListener('pointercancel', off); done?.(); };
    window.addEventListener('pointermove', on); window.addEventListener('pointerup', off); window.addEventListener('pointercancel', off);
  };
  const press = (e: { target: EventTarget; shiftKey: boolean }, ptr: Ptr | null) => {
    const h = under(e.target as Element); if (!h) return;
    const d = docR.current, p = h.k === 'cell' ? pointing() : null;
    if (p) {
      point(p.from, p.to, h, h);
      if (ptr) follow(ptr, (f) => { const now = editR.current?.point; if (now) point(now.from, now.to, h, f); });
      return;
    }
    const again = !ptr && h.k === 'cell' && !editR.current && selR.current.a.c === h.c && selR.current.a.r === h.r && selR.current.f.c === h.c && selR.current.f.r === h.r;
    commit();
    if (again) return begin('bar');
    const end = (q: At): At => (h.k === 'col' ? { c: q.c, r: d.rows - 1 } : h.k === 'row' ? { c: d.cols - 1, r: q.r } : q);
    const a = e.shiftKey ? selR.current.a : { c: h.c, r: h.r };
    setSel(a, end(h), h.k === 'cell');
    if (ptr) { follow(ptr, (f) => setSel(a, end(f), h.k === 'cell')); grid.current?.focus({ preventScroll: true }); } else rest();
  };
  const onDown = (e: Ptr) => {
    touch.current = e.pointerType !== 'mouse';
    if (touch.current || e.button !== 0 || (e.target as Element).closest('input,.shresize,.shhandle,button')) return;
    e.preventDefault();
    press(e, e);
  };
  const resize = (e: Ptr, c: number) => {
    e.stopPropagation(); e.preventDefault();
    commit();
    const from = docR.current, x0 = e.clientX, w0 = from.w[c] ?? COL_W, id = e.pointerId;
    const on = (m: PointerEvent) => { if (m.pointerId === id) setDoc({ ...docR.current, w: { ...from.w, [c]: Math.round(Math.max(MIN_W, Math.min(MAX_W, w0 + m.clientX - x0))) }, at: Date.now() }); };
    const off = (m: PointerEvent) => {
      if (m.pointerId !== id) return;
      window.removeEventListener('pointermove', on); window.removeEventListener('pointerup', off); window.removeEventListener('pointercancel', off);
      const now = docR.current; if (now !== from) { setDoc(from); apply(now); }
    };
    window.addEventListener('pointermove', on); window.addEventListener('pointerup', off); window.addEventListener('pointercancel', off);
  };
  /** As wide as the longest thing in the column. */
  const fit = (c: number) => {
    const d = docR.current, v = values(d), g = document.createElement('canvas').getContext('2d')!, f = getComputedStyle(grid.current!);
    let w = 0;
    for (let r = 0; r < d.rows; r++) { const cell = d.cells[cellName(c, r)]; if (!cell?.v) continue; g.font = `${cell.b ? 700 : 400} ${f.fontSize} ${f.fontFamily}`; w = Math.max(w, g.measureText(show(v(c, r), cell)).width); }
    apply({ ...d, w: { ...d.w, [c]: w ? Math.round(Math.max(MIN_W, Math.min(MAX_W, w + 16))) : COL_W }, at: Date.now() });
  };

  // ---------- copying ----------
  const take = (cut: boolean): string => {
    commit();
    const d = docR.current, b = trim(blockOf(selR.current)), cells: Clip['cells'] = [];
    for (let r = b.r1; r <= b.r2; r++) { const row: (Cell | undefined)[] = []; for (let c = b.c1; c <= b.c2; c++) row.push(d.cells[cellName(c, r)]); cells.push(row); }
    const text = asText(d, values(d), b);
    clip.current = { text, cells, c: b.c1, r: b.r1, sheet: d.id, ...(cut ? { cut: b } : {}) };
    return text;
  };
  /** A whole column or row is copied only as far as the sheet is used. */
  const trim = (b: Block): Block => { const d = docR.current, u = used(d); return { ...b, r2: b.r1 === 0 && b.r2 === d.rows - 1 ? Math.max(0, u.r) : b.r2, c2: b.c1 === 0 && b.c2 === d.cols - 1 ? Math.max(0, u.c) : b.c2 }; };
  const put = (text: string | null) => {
    commit();
    const k = clip.current, b = blockOf(selR.current), same = (s: string) => s.replace(/\r\n?/g, '\n').replace(/\n$/, '');
    if (k && (text === null || same(text) === same(k.text))) {
      const o = putClip(docR.current, k, b);
      // What was cut is put down once.
      if (k.cut) clip.current = null;
      apply(o.sheet); setSel({ c: o.block.c1, r: o.block.r1 }, { c: o.block.c2, r: o.block.r2 }, false);
    } else if (text) {
      const o = putText(docR.current, text, b.c1, b.r1);
      apply(o.sheet); setSel({ c: o.block.c1, r: o.block.r1 }, { c: o.block.c2, r: o.block.r2 }, false);
      if (o.left) setErr('Not everything fitted into the spreadsheet.');
    }
  };
  useEffect(() => {
    // The clipboard keys. They belong to the grid while nothing is being typed, and to nobody else in the app then.
    const on = (e: ClipboardEvent) => {
      const el = document.activeElement;
      if (editR.current || (el && el !== document.body && !grid.current?.contains(el))) return;
      e.preventDefault(); e.stopPropagation();
      if (e.type === 'paste') put(e.clipboardData?.getData('text/plain') ?? ''); else e.clipboardData?.setData('text/plain', take(e.type === 'cut'));
    };
    for (const t of ['copy', 'cut', 'paste'] as const) document.addEventListener(t, on, true);
    return () => { for (const t of ['copy', 'cut', 'paste'] as const) document.removeEventListener(t, on, true); };
  }, []);
  const menuCopy = (cut: boolean) => { const t = take(cut); navigator.clipboard?.writeText(t).catch(() => { /* it can still be pasted here */ }); };
  const menuPaste = () => { const ask = navigator.clipboard?.readText?.(); if (ask) ask.then((t) => put(t), () => put(null)); else put(null); };

  // ---------- the buttons ----------
  const b = blockOf(sel), many = b.c1 !== b.c2 || b.r1 !== b.r2;
  const here = doc.cells[cellName(sel.a.c, sel.a.r)];
  const setLook = (l: Partial<Omit<Cell, 'v'>>) => { commit(); apply(style(docR.current, blockOf(selR.current), l)); };
  const digits = (n: 1 | -1) => {
    // From what the cell shows now: "1.5" with one digit more is "1.50".
    const shown = show(get(sel.a.c, sel.a.r), here), now = here?.d ?? (/[.,](\d+)\D*$/.exec(shown)?.[1].length ?? 0);
    setLook({ d: Math.max(0, Math.min(8, now + n)) });
  };
  const sum = () => {
    commit();
    const d = docR.current, v = values(d), s = blockOf(selR.current);
    if (s.c1 === s.c2 && s.r1 === s.r2) {
      const o = sumOver(d, v, s.c1, s.r1);
      if (!o) return begin(touch.current ? 'bar' : 'cell', '=SUM(');
      apply(typeInto(d, s.c1, s.r1, `=SUM(${cellName(o.c1, o.r1)}:${cellName(o.c2, o.r2)})`));
      return;
    }
    // A block is selected: the sums of its columns go into the first free row under it.
    const t = trim(s), cols: number[] = [];
    for (let c = t.c1; c <= t.c2; c++) for (let r = t.r1; r <= t.r2; r++) if (typeof v(c, r) === 'number') { cols.push(c); break; }
    let r = t.r2 + 1;
    while (r < d.rows && cols.some((c) => d.cells[cellName(c, r)]?.v)) r++;
    if (!cols.length) return setErr('There are no numbers in the selection.');
    if (r >= d.rows) return setErr('There is no free row under the selection.');
    let n = d;
    for (const c of cols) n = typeInto(n, c, r, `=SUM(${cellName(c, t.r1)}:${cellName(c, t.r2)})`);
    apply(n); setSel({ c: cols[0], r }, { c: cols[cols.length - 1], r });
  };
  const build = (axis: 'c' | 'r', at: number, n: number) => {
    commit();
    const d = restructure(docR.current, axis, at, n);
    if (d === docR.current) return setErr(`A spreadsheet holds up to ${MAX_ROWS} rows and ${MAX_COLS} columns.`);
    // Cells that wait to be put down after Cut may stand elsewhere now.
    if (clip.current?.cut) clip.current = null;
    apply(d);
    const c = Math.min(axis === 'c' ? at : selR.current.a.c, d.cols - 1), r = Math.min(axis === 'r' ? at : selR.current.a.r, d.rows - 1);
    setSel({ c, r });
  };
  const csvName = () => `${docR.current.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Spreadsheet'}.csv`, csvBlob = () => new Blob([toCsv(docR.current)], { type: 'text/csv;charset=utf-8' });
  const toDisk = async () => { commit(); setErr(null); const at = await disk.save(csvName(), csvBlob); if (at) setDone(`Saved on the Disk: ${at}`); };
  const csv = () => {
    commit();
    const url = URL.createObjectURL(csvBlob()), a = document.createElement('a');
    a.href = url; a.download = csvName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const openMenu = (which: Menu) => (e: { currentTarget: HTMLElement }) => { commit(); const q = e.currentTarget.getBoundingClientRect(); setMenu({ which, x: Math.max(8, Math.min(q.left, innerWidth - 248)), y: q.bottom + 6 }); };
  const item = (label: string, f: () => void, off = false) => <button key={label} role="menuitem" disabled={off} onClick={() => { setMenu(null); f(); if (!editR.current) rest(); }}>{label}</button>;
  const leave = (f: () => void) => () => { commit(); flush(); f(); };

  // ---------- keys ----------
  const onKey = (e: Key) => {
    if (editR.current || e.nativeEvent.isComposing || e.target !== grid.current) return;
    const mod = e.ctrlKey || e.metaKey, k = keyOf(e), d = docR.current, { a, f } = selR.current, s = e.shiftKey, page = Math.max(1, Math.floor((grid.current!.clientHeight - HEAD_H) / ROW_H) - 1);
    const go = (dc: number, dr: number) => {
      if (!mod) return move(dc, dr, s);
      // With Ctrl: to the end of the filled cells, or over the gap to the next filled one.
      const from = s ? f : a; let { c, r } = from;
      const has = (x: number, y: number) => !!d.cells[cellName(x, y)]?.v, ok = (x: number, y: number) => x >= 0 && y >= 0 && x < d.cols && y < d.rows;
      const run = ok(c + dc, r + dr) && has(c, r) && has(c + dc, r + dr);
      while (ok(c + dc, r + dr)) { if (run && !has(c + dc, r + dr)) break; c += dc; r += dr; if (!run && has(c, r)) break; }
      if (s) setSel(a, { c, r }); else setSel({ c, r });
    };
    let done = true;
    if (e.key === 'ArrowLeft') go(-1, 0); else if (e.key === 'ArrowRight') go(1, 0); else if (e.key === 'ArrowUp') go(0, -1); else if (e.key === 'ArrowDown') go(0, 1);
    else if (e.key === 'Enter' && !mod) move(0, s ? -1 : 1);
    else if (e.key === 'Tab') move(s ? -1 : 1, 0);
    else if (e.key === 'PageDown') move(0, page, s); else if (e.key === 'PageUp') move(0, -page, s);
    else if (e.key === 'Home') { const p = { c: 0, r: mod ? 0 : f.r }; if (s) setSel(a, p); else setSel(p); }
    else if (e.key === 'End') { const u = used(d), p = { c: Math.max(0, u.c), r: mod ? Math.max(0, u.r) : f.r }; if (s) setSel(a, p); else setSel(p); }
    else if (e.key === 'F2') begin('cell');
    else if (e.key === 'Delete' || e.key === 'Backspace') apply(clear(d, blockOf(selR.current)));
    else if (mod && !e.altKey && k === 'z') (s ? redo : undo)();
    else if (mod && !e.altKey && k === 'y') redo();
    else if (mod && !e.altKey && k === 'b') setLook({ b: here?.b ? undefined : 1 });
    else if (mod && !e.altKey && k === 'a') setSel({ c: 0, r: 0 }, { c: d.cols - 1, r: d.rows - 1 }, false);
    else if (mod && !e.altKey && k === 'd') { const q = blockOf(selR.current); if (q.r1 !== q.r2) apply(fill(d, q, 'down')); }
    else if (e.key.length === 1 && (!mod || (e.ctrlKey && e.altKey))) begin('cell', e.key);
    else done = false;
    if (done) e.preventDefault();
  };
  const onEditKey = (e: Key<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const now = editR.current; if (!now) return;
    let dc = 0, dr = 0;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return cancel(); }
    if (e.key === 'Enter') dr = e.shiftKey ? -1 : 1; else if (e.key === 'Tab') dc = e.shiftKey ? -1 : 1;
    else if (now.quick && now.where === 'cell' && now.text[0] !== '=') { if (e.key === 'ArrowUp') dr = -1; else if (e.key === 'ArrowDown') dr = 1; else if (e.key === 'ArrowLeft') dc = -1; else if (e.key === 'ArrowRight') dc = 1; }
    if (!dc && !dr) return;
    e.preventDefault(); e.stopPropagation();
    commit(); move(dc, dr);
    // On a phone the keyboard stays, for the next cell.
    if (touch.current && now.where === 'bar') { begin('bar'); caret.current = editR.current!.text.length; } else rest();
  };
  const onBlur = (e: { relatedTarget: EventTarget | null }) => {
    const now = editR.current; if (!now) return;
    if (e.relatedTarget === bar.current && now.where === 'cell') return setEdit({ ...now, where: 'bar', quick: false });
    // The whole browser lost the focus, not this field.
    if (document.hasFocus()) commit();
  };

  // ---------- what is shown ----------
  const cur = get(sel.a.c, sel.a.r);
  const facts = useMemo(() => {
    if (!many) return null;
    const ns: number[] = [];
    let full = 0;
    const u = used(doc);
    for (let r = b.r1; r <= Math.min(b.r2, u.r); r++) for (let c = b.c1; c <= Math.min(b.c2, u.c); c++) { const v = get(c, r); if (v !== null) full++; if (typeof v === 'number') ns.push(v); }
    const total = ns.reduce((x, y) => x + y, 0);
    return { full, n: ns.length, sum: show(tidy(total)), mean: ns.length ? show(tidy(total / ns.length)) : '' };
  }, [doc, get, b.c1, b.c2, b.r1, b.r2]);
  const box = (q: Block): CSSProperties => ({ left: HEAD_W + xs[Math.min(q.c1, doc.cols)], top: HEAD_H + q.r1 * ROW_H, width: xs[Math.min(q.c2 + 1, doc.cols)] - xs[Math.min(q.c1, doc.cols)], height: (Math.min(q.r2, doc.rows - 1) - q.r1 + 1) * ROW_H });
  const used4 = edit?.text[0] === '=' ? reads(edit.text.slice(1).replace(/[=+\-*/^&<>(,;:×÷−\s]+$/, '')).slice(0, 12) : [];
  const to = Math.min(doc.rows, seen.to), rows: ReactNode[] = [];
  for (let r = Math.min(seen.from, doc.rows); r < to; r++) rows.push(<Row key={r} r={r} doc={doc} get={get} xs={xs} />);
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  const tool = (id: string, label: string, d: ReactNode, f: (e: any) => void, on?: boolean, off?: boolean) => <button className={`shtool${on ? ' on' : ''}`} name={`sheet-${id}`} aria-label={label} title={label} aria-pressed={on} disabled={off} onClick={f}><Icon d={d} size={20} /></button>;
  const al = here?.a, nrows = b.r2 - b.r1 + 1, ncols = b.c2 - b.c1 + 1, allRows = nrows >= doc.rows, allCols = ncols >= doc.cols;

  return (
    <div className="backdrop top shback" onClick={leave(onClose)}>
      <div className="modal sheet" data-sheetopen={doc.name} onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="round flat" name="sheet-back" aria-label="All spreadsheets" title="All spreadsheets" onClick={leave(onBack)}><Icon d={I.back} /></button>
          {name === null
            ? <button className="shname" translate="no" name="sheet-name" title="Rename" onClick={() => { commit(); setName(doc.name); }}><b>{doc.name}</b></button>
            : <form className="grow" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.firstChild as HTMLElement).blur(); }}><input name="sheet-newname" aria-label="Name" autoFocus maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setName(null); } }} onBlur={() => { const n = name.trim(); if (n && n !== doc.name) setDoc({ ...docR.current, name: n, at: Date.now() }); setName(null); }} /></form>}
          {guest && <button className="shsave" name="sheet-save" onClick={() => { commit(); flush(); setToKeep({ tool: 'sheet', doc: docR.current }); }}>Save</button>}
          <button className="round flat" name="sheet-about" aria-label="Help" title="Help" onClick={() => { commit(); setAbout(true); }}><Icon d={I.info} /></button>
          <Full app="sheet" wide />
          <button className="round flat" aria-label="Close" onClick={leave(onClose)}><Icon d={I.close} /></button>
        </header>
        <div className="shtools" role="toolbar" aria-label="Spreadsheet">
          {tool('undo', 'Undo', S.undo, undo, undefined, !steps.back)}
          {tool('redo', 'Redo', S.redo, redo, undefined, !steps.on)}
          <i />
          {tool('bold', 'Bold', S.bold, () => setLook({ b: here?.b ? undefined : 1 }), !!here?.b)}
          {tool('align', `Align: ${al === 'l' ? 'left' : al === 'c' ? 'centre' : al === 'r' ? 'right' : 'by itself'}`, S[al ?? 'l'], () => setLook({ a: al === undefined ? 'l' : al === 'l' ? 'c' : al === 'c' ? 'r' : undefined }), !!al)}
          {tool('fill', 'Colour', S.fill, openMenu('fill'), !!here?.bg)}
          <button className="shtool shfmt" name="sheet-format" aria-haspopup="menu" title="How numbers are written" onClick={openMenu('format')}>{here?.f === 'pct' ? '%' : here?.f === 'EUR' ? '€' : here?.f === 'USD' ? '$' : here?.f === 'GBP' ? '£' : '123'}<Icon d={<path d="M7 10l5 5 5-5" />} size={14} /></button>
          <i />
          {tool('sum', 'Sum', S.sum, sum)}
          {tool('more', 'More', I.more, openMenu('more'))}
        </div>
        <div className="shbar">
          <span className="shat" data-at>{many ? `${cellName(b.c1, b.r1)}:${cellName(b.c2, b.r2)}` : cellName(sel.a.c, sel.a.r)}</span>
          <input ref={bar} name="sheet-bar" aria-label={`Cell ${cellName(sel.a.c, sel.a.r)}`} placeholder="Text, number or =formula" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="next" maxLength={TEXT_MAX}
            value={edit ? edit.text : editable(here)} onFocus={() => { if (!editR.current) begin('bar'); }} onChange={(e) => type(e.target.value, null)} onSelect={() => { const p = editR.current?.point; if (p && bar.current?.selectionStart !== p.to && editR.current!.where === 'bar') setEdit({ ...editR.current!, point: undefined }); }} onKeyDown={onEditKey} onBlur={onBlur} />
          {edit?.where === 'bar' && <button className="round flat" name="sheet-done" aria-label="Done" onMouseDown={keep} onClick={() => { commit(); rest(); }}><Icon d={I.tick} /></button>}
        </div>
        {edit?.where === 'bar' && <div className="shkeys">{['=', '+', '-', '*', '/', '(', ')', ':', ';', '%', 'SUM('].map((s) => <button key={s} aria-label={`Type ${s}`} onMouseDown={keep} onClick={() => insert(s === 'SUM(' && !editR.current?.text ? '=SUM(' : s)}>{s === '*' ? '×' : s === '/' ? '÷' : s === '-' ? '−' : s === 'SUM(' ? 'SUM' : s}</button>)}</div>}
        <div className="shgrid" translate="no" ref={grid} role="grid" aria-label={doc.name} aria-rowcount={doc.rows} aria-colcount={doc.cols} tabIndex={0} onScroll={look} onKeyDown={onKey} onPointerDown={onDown}
          onMouseDown={(e) => { if (editR.current && !(e.target as Element).closest('input')) e.preventDefault(); }}
          onClick={(e) => { if (touch.current && !(e.target as Element).closest('input,button,.shresize,.shhandle')) press(e, null); }}
          onDoubleClick={(e) => { if (!touch.current && under(e.target as Element)?.k === 'cell' && !(e.target as Element).closest('input') && !editR.current) begin('cell'); }}>
          <div className="shcanvas" style={{ width: HEAD_W + xs[doc.cols], height: HEAD_H + doc.rows * ROW_H + (doc.rows < MAX_ROWS ? 52 : 0) }}>
            <div className="shhead" role="row">
              <div className="shcorner" aria-label="Select everything" onClick={() => { commit(); setSel({ c: 0, r: 0 }, { c: doc.cols - 1, r: doc.rows - 1 }, false); }} />
              {xs.slice(1).map((x, c) => <div key={c} role="columnheader" data-ch={c} className={`shch${c >= b.c1 && c <= b.c2 ? ' on' : ''}`} style={{ width: x - xs[c] }}>{colName(c)}<span className="shresize" data-resize={c} onPointerDown={(e) => { touch.current = e.pointerType !== 'mouse'; resize(e, c); }} onDoubleClick={(e) => { e.stopPropagation(); fit(c); }} /></div>)}
            </div>
            {rows}
            <div className="shmarkrows" aria-hidden="true" style={{ top: HEAD_H + b.r1 * ROW_H, height: nrows * ROW_H }} />
            {many && <div className="shsel" style={box(b)} />}
            {!edit && <div className="shcur" style={box({ c1: sel.a.c, r1: sel.a.r, c2: sel.a.c, r2: sel.a.r })} />}
            {used4.map((q, i) => q.c1 < doc.cols && q.r1 < doc.rows && <div key={i} className={`shused u${i % 4}`} style={box(q)} />)}
            {!edit && <div className="shhandle" style={{ left: HEAD_W + xs[b.c2 + 1], top: HEAD_H + (b.r2 + 1) * ROW_H }} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); touch.current = e.pointerType !== 'mouse'; const a = { c: b.c1, r: b.r1 }; follow(e, (f) => setSel(a, { c: Math.max(a.c, f.c), r: Math.max(a.r, f.r) })); }} />}
            {edit && (() => {
              const q = box({ c1: sel.a.c, r1: sel.a.r, c2: sel.a.c, r2: sel.a.r });
              return edit.where === 'cell'
                ? <input ref={cellIn} className="shedit" name="sheet-cell" aria-label={`Cell ${cellName(sel.a.c, sel.a.r)}`} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={TEXT_MAX} style={{ ...q, width: `max(${q.width}px, min(${edit.text.length + 3}ch, 60vw))` }} value={edit.text} onChange={(e) => type(e.target.value, null)} onSelect={() => { const p = editR.current?.point; if (p && cellIn.current?.selectionStart !== p.to) setEdit({ ...editR.current!, point: undefined }); }} onKeyDown={onEditKey} onBlur={onBlur} />
                : <div className="shedit" style={q}>{edit.text}</div>;
            })()}
            {doc.rows < MAX_ROWS && <button className="secondary shmore" name="sheet-rows" style={{ top: HEAD_H + doc.rows * ROW_H + 8 }} onClick={() => { commit(); apply({ ...docR.current, rows: Math.min(MAX_ROWS, docR.current.rows + ROWS), at: Date.now() }); }}>Add {ROWS} rows</button>}
          </div>
        </div>
        <div className="shfoot small" role="status">
          {err ? <span className="error">{err}</span>
            : done ? <><span data-done>{done}</span><button className="link" name="sheet-done-ok" onClick={() => setDone('')}>OK</button></>
            : cur instanceof Err && !many ? <span className="error">{ERROR_TEXT[cur.code]}</span>
            : facts?.n ? <><span>Sum <b data-sum>{facts.sum}</b></span><span>Average <b>{facts.mean}</b></span><span>Numbers <b>{facts.n}</b></span></>
            : facts?.full ? <span>Filled cells <b>{facts.full}</b></span>
            : <span className="muted">{guest ? 'Draft in this browser' : 'Kept on your devices'}</span>}
        </div>
        {toKeep && <SaveWork work={toKeep} onFile={() => { setToKeep(null); csv(); }} onClose={() => setToKeep(null)} />}
        {about && (
          <div className="shabout" onClick={() => setAbout(false)}>
            <div onClick={(e) => e.stopPropagation()}>
              <b>How it works</b>
              <p>Type text, numbers or days into the cells. What begins with = is a formula: <code>=A1+B1</code>, <code>=SUM(A1:A9)</code>, <code>=B2*15%</code>. While you write one, press a cell to put it in.</p>
              <p>Numbers are read the way your device writes them. A code such as 007 stays as it is; put <code>'</code> in front of anything that should stay text.</p>
              <p>On a phone: tap a cell to select it, tap again to type. Pull the round handle to select more. Tap a letter or a number at the edge for a whole column or row, and pull the line between two letters to make a column wider.</p>
              <p>On a computer: double-click or F2 changes a cell, Ctrl+C and Ctrl+V also copy to and from other programs, Ctrl+Z takes a step back, Ctrl+D fills down.</p>
              <p>Functions, with a comma or a semicolon between the parts: <span className="shfns">{FUNCTIONS.join(', ')}</span>.</p>
              <button name="sheet-about-ok" onClick={() => setAbout(false)}>Got it</button>
            </div>
          </div>
        )}
      </div>
      {menu && (
        <div className="backdrop clear shmenuback" onClick={(e) => { e.stopPropagation(); setMenu(null); rest(); }}>
          <div className="menu shmenu" role="menu" style={{ left: menu.x, top: menu.y, maxHeight: `calc(100dvh - ${menu.y + 10}px)` }} onClick={(e) => e.stopPropagation()}>
            {menu.which === 'format' && <>
              {FORMATS.map(([f, t]) => item(`${here?.f === f ? '✓ ' : ''}${t}`, () => setLook({ f, d: undefined })))}
              <div className="menusep" />
              {item('More decimals', () => digits(1))}
              {item('Fewer decimals', () => digits(-1))}
            </>}
            {menu.which === 'fill' && <div className="shfills">
              {Array.from({ length: FILLS }, (_, i) => <button key={i} className={`shfill f${i + 1}`} aria-label={FILL_NAMES[i]} title={FILL_NAMES[i]} onClick={() => { setMenu(null); setLook({ bg: i + 1 }); rest(); }} />)}
              <button className="shfill none" aria-label="No colour" title="No colour" onClick={() => { setMenu(null); setLook({ bg: undefined }); rest(); }} />
            </div>}
            {menu.which === 'more' && <>
              {item('Cut', () => menuCopy(true))}
              {item('Copy', () => menuCopy(false))}
              {item('Paste', menuPaste)}
              {item('Clear', () => apply(clear(docR.current, blockOf(selR.current))))}
              {many && nrows > 1 && item('Fill down from the first row', () => apply(fill(docR.current, blockOf(selR.current), 'down')))}
              {many && ncols > 1 && item('Fill right from the first column', () => apply(fill(docR.current, blockOf(selR.current), 'right')))}
              <div className="menusep" />
              {item('Insert row above', () => build('r', b.r1, 1), doc.rows >= MAX_ROWS)}
              {item('Insert row below', () => build('r', b.r2 + 1, 1), doc.rows >= MAX_ROWS || allRows)}
              {item('Insert column left', () => build('c', b.c1, 1), doc.cols >= MAX_COLS)}
              {item('Insert column right', () => build('c', b.c2 + 1, 1), doc.cols >= MAX_COLS || allCols)}
              {item(nrows > 1 && !allRows ? `Delete rows ${b.r1 + 1} to ${b.r2 + 1}` : `Delete row${allRows ? 's' : ` ${b.r1 + 1}`}`, () => build('r', b.r1, -nrows), allRows)}
              {item(ncols > 1 && !allCols ? `Delete columns ${colName(b.c1)} to ${colName(b.c2)}` : `Delete column${allCols ? 's' : ` ${colName(b.c1)}`}`, () => build('c', b.c1, -ncols), allCols)}
              <div className="menusep" />
              {item('Save as a CSV file', csv)}
              {disk.on && item('Save to the Disk (.csv)', () => void toDisk())}
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
