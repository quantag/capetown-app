// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type DragEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pickFiles, saveFile } from '../lib/files/device';
import { needAccount } from '../lib/guest';
import { FONT, baseline, boxOf, pictureOf, textPicture } from '../lib/pdf/draw';
import {
  COLOURS, CROSS, FILE_MAX, NAME_MAX, PAGES_MAX, SRCS_MAX, TEXT_MAX, TICK, cleanName, inkOf, inkPath, intoPage, isPdf, moveInPage, onPage, shown, turned, upright,
  type Ink, type Mark, type Page, type Sign, type Work, type WorkInfo,
} from '../lib/pdf/model';
import { deleteWork, dropSign, keepSign, listSigns, listWorks, loadWork, saveWork } from '../lib/pdf/store';
import { Locked, drawPage, openPdf, type Opened } from '../lib/pdf/view';
import { dateTime } from '../lib/time';
import { Full } from './Full';
import { useDisk, type DiskDoor } from './useDisk';
import { I, Icon } from './icons';
import { holdTouch } from './holdTouch';
import './pdf.css';

/** What the window that sends a PDF to a chat gets (ui/PdfInChats.tsx). `make` writes the file as it stands now. */
export interface SendProps { name: string; make: () => Promise<Uint8Array<ArrayBuffer>>; onClose: () => void; onSent: (to: string) => void }
/** A file handed to the tool from elsewhere in the app. */
export interface Given { name: string; bytes: Uint8Array }

/**
 * PDFs, a tool in Apps: opens a PDF file, shows its pages, and lets the person put things on them: a signature drawn
 * with a finger, typed words, the date, ticks, a drawing, a picture. Pages can be turned, moved, deleted, and pages of
 * another PDF added. The file is read, shown and written on the device (lib/pdf); this file is only the window.
 *
 * `guest`: on the public page, with no account. There nothing is kept, and saving asks for the sign-in.
 * `Send`: in the messenger, the window that sends the PDF to a chat.
 */
export default function Pdf({ guest = false, onClose, Send, given }: { guest?: boolean; onClose: () => void; Send?: ComponentType<SendProps>; given?: Given }) {
  const [open, setOpen] = useState<Session | null>(null), disk = useDisk(guest);
  const [lock, setLock] = useState<{ again: boolean; name: string; give: (p: string | null) => void } | null>(null);
  const ask = useCallback((name: string) => (again: boolean) => new Promise<string | null>((give) => setLock({ again, name, give: (p) => { setLock(null); give(p); } })), []);
  const shut = useCallback((s: Session | null) => { for (const d of s?.docs ?? []) void d.doc.loadingTask.destroy().catch(() => {}); }, []);
  const last = useRef<Session | null>(null); last.current = open;
  // A file that was handed in is opened once, not again each time the list comes back.
  const handed = useRef(given);
  useEffect(() => () => shut(last.current), [shut]);
  return (
    <>
      {open
        ? <Editor key={open.work.id} disk={disk} start={open} guest={guest} Send={Send} ask={ask} onBack={() => { shut(open); setOpen(null); }} onClose={onClose} />
        : <Shelf disk={disk} guest={guest} given={handed.current} onTook={() => { handed.current = undefined; }} ask={ask} onOpen={setOpen} onClose={onClose} />}
      {lock && <Password again={lock.again} name={lock.name} give={lock.give} />}
      {disk.window}
    </>
  );
}

interface Session { work: Work; files: Uint8Array[]; docs: Opened[]; note?: string }
type Ask = (name: string) => (again: boolean) => Promise<string | null>;
const id = () => crypto.randomUUID();
const pagesOf = (o: Opened, src: number): Page[] => o.sizes.map((s, n) => ({ id: id(), src, n, turn: 0 as const, w: s.w, h: s.h }));
const megabytes = (n: number) => (n < 100_000 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1_000_000).toFixed(1)} MB`);
const said = (e: any, or: string) => (e instanceof Error && e.message ? e.message : or);

/** Reads a file somebody chose into a session of its own. */
async function begin(name: string, bytes: Uint8Array, ask: Ask): Promise<Session> {
  if (bytes.length > FILE_MAX) throw new Error(`"${name}" is too large: PDFs up to ${FILE_MAX / 1_000_000} MB can be opened.`);
  if (!isPdf(bytes)) throw new Error(`"${name}" is not a PDF file.`);
  const o = await openPdf(bytes, ask(name));
  const work: Work = { id: id(), name: cleanName(name), at: Date.now(), pages: pagesOf(o, 0), marks: [], srcs: 1 };
  let note: string | undefined;
  try { await saveWork(work, [bytes]); } catch (e) { note = said(e, 'This PDF could not be kept on this device.'); }
  return { work, files: [bytes], docs: [o], ...(note ? { note } : {}) };
}

const P = {
  pdf: <><path d="M6.500 3.500h7.500l4 4v12.500a.500.500 0 0 1-.500.500h-11a.500.500 0 0 1-.500-.500v-16a.500.500 0 0 1 .500-.500z" /><path d="M14 3.500v4h4M8.500 16.500c2-1 3.500-4 3.500-6 0-1.200-1.500-1.200-1.500 0 0 2.500 2.500 5 5 5.500" /></>,
  sign: <><path d="M3.500 17.500c2.500-6 4.500-9.500 6-9.500 1.800 0-1.500 8 .500 8 1.500 0 2.500-4 4-4 1.200 0 .500 3 2 3 1 0 2-.800 4-2.500" /><path d="M3.500 20.500h17" /></>,
  text: <path d="M5 6.500V5h14v1.500M12 5v14M9.500 19h5" />,
  date: <><rect x="3.500" y="5" width="17" height="15.500" rx="2.500" /><path d="M3.500 10h17M8 3v4M16 3v4" /></>,
  tick: <path d="m5 12.500 4.500 4.500L19 7" />,
  cross: <path d="M6 6l12 12M18 6 6 18" />,
  draw: <><path d="M4 20l1-4.500L15.500 5a2.100 2.100 0 0 1 3 3L8 18.500z" /><path d="m14 6.500 3 3" /></>,
  image: <><rect x="3.500" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.500" /><path d="M4 17l5-4.500 3.500 3 3-2.500 5 4" /></>,
  pages: <><rect x="7.500" y="3.500" width="12" height="15" rx="1.500" /><path d="M4.500 7v12.500a1 1 0 0 0 1 1H15" /></>,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />,
  turn: <><path d="M19.500 12a7.500 7.500 0 1 1-2.500-5.600" /><path d="M17.500 3v4h-4" /></>,
  left: <path d="M14.500 6 8.500 12l6 6" />, right: <path d="m9.500 6 6 6-6 6" />,
  copy: <><rect x="8.500" y="8.500" width="11" height="11" rx="2" /><path d="M15.500 8.500v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></>,
};
const isPdfName = (name: string, type: string) => type === 'application/pdf' || /\.pdf$/i.test(name);
const WHAT = 'Open a PDF to read it, sign it with a finger, write on it, and put its pages in order.';

// ---------- the list ----------
function Shelf({ disk, guest, given, onTook, ask, onOpen, onClose }: { disk: DiskDoor; guest: boolean; given?: Given; onTook: () => void; ask: Ask; onOpen: (s: Session) => void; onClose: () => void }) {
  const [list, setList] = useState<WorkInfo[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [gone, setGone] = useState<WorkInfo | null>(null);
  const [over, setOver] = useState(false);
  const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const load = useCallback(() => listWorks().then((l) => live.current && setList(l)).catch((e) => { setList([]); setErr(e.message); }), []);
  useEffect(() => { void load(); }, [load]);
  const run = async (what: string, f: () => Promise<Session | null>) => {
    setErr(null); setBusy(what);
    try { const s = await f(); if (s && live.current) onOpen(s); } catch (e) { if (live.current && !(e instanceof Locked)) setErr(said(e, 'This file could not be opened.')); } finally { if (live.current) setBusy(null); }
  };
  const read = (name: string, bytes: Uint8Array) => run('Opening…', () => begin(name, bytes, ask));
  useEffect(() => { if (given) { onTook(); void read(given.name, given.bytes); } }, []);
  const pick = async () => {
    const t = await pickFiles({ accept: '.pdf,application/pdf', maxBytes: FILE_MAX }).catch(() => null);
    if (!t) return;
    if (t.refused.length) return setErr(`"${t.refused[0]}" is too large: PDFs up to ${FILE_MAX / 1_000_000} MB can be opened.`);
    if (t.files[0]) await read(t.files[0].name, t.files[0].bytes);
  };
  const fromDisk = async () => { setErr(null); const f = (await disk.open({ fits: isPdfName, maxBytes: FILE_MAX })).files[0]; if (f) await read(f.name, f.bytes); };
  const kept = (w: WorkInfo) => run('Opening…', async () => {
    const k = await loadWork(w.id);
    if (!k) throw new Error('This PDF is no longer on this device.');
    const docs: Opened[] = [];
    try { for (const b of k.files) docs.push(await openPdf(b, ask(k.work.name))); } catch (e) { for (const d of docs) void d.doc.loadingTask.destroy().catch(() => {}); throw e; }
    return { work: k.work, files: k.files, docs };
  });
  const example = () => run('Making the example…', async () => { const m = await import('../lib/pdf/example'); return begin(m.EXAMPLE_NAME, await m.examplePdf(), ask); });
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files].find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name)); if (!f) return setErr('Drop a PDF file here.'); if (f.size > FILE_MAX) return setErr(`"${f.name}" is too large: PDFs up to ${FILE_MAX / 1_000_000} MB can be opened.`); void f.arrayBuffer().then((b) => read(f.name, new Uint8Array(b))); };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal pfshelf${over ? ' over' : ''}`} data-pdf="list" onClick={(e) => e.stopPropagation()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <header><b>PDFs</b><Full app="pdf" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="pfnew">
            <button name="pdf-open" disabled={!!busy} onClick={() => void pick()}><Icon d={P.plus} size={18} /> {busy ?? 'Open a PDF'}</button>
            {disk.on && <button className="secondary" name="pdf-disk" disabled={!!busy} onClick={() => void fromDisk()}>Open from the Disk</button>}
            {guest && <button className="secondary" name="pdf-example" disabled={!!busy} onClick={() => void example()}>Try with an example</button>}
          </div>
          {err && <p className="error small" role="alert">{err}</p>}
          {list?.map((w) => (
            <div key={w.id} className="pfrow" data-pdfrow={w.name}>
              <button className="rowbtn" name="pdf-item" disabled={!!busy} onClick={() => void kept(w)}>
                <span className="pficon" aria-hidden="true"><Icon d={P.pdf} size={22} /></span>
                <span className="grow"><span className="rowtitle" translate="no">{w.name}</span><span className="small muted">{w.pages === 1 ? '1 page' : `${w.pages} pages`} · {megabytes(w.bytes)} · {dateTime(w.at)}</span></span>
              </button>
              <button className="round flat" aria-label={`Delete ${w.name}`} title="Delete" onClick={() => setGone(w)}><Icon d={I.trash} size={20} /></button>
            </div>
          ))}
          <p className="small muted">{WHAT} {guest
            ? 'The file is read in this browser and goes to no server. Nothing is kept here: when you close the page, it is gone. Saving the result works with a free account.'
            : 'The file is read and changed on this device and goes to no server. The PDFs you open are kept here, encrypted, on this device, so that you can go on with them; a signature you keep is the same on all your devices.'}</p>
        </div>
      </div>
      {gone && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Delete "{gone.name}"?</b>
            <p className="small muted">It is taken off this list with what you put on it. A file you saved or sent stays where it is.</p>
            <button className="danger" name="pdf-delete" onClick={() => { deleteWork(gone.id).then(load).catch((e) => setErr(e.message)); setGone(null); }}>Delete</button>
            <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Password({ again, name, give }: { again: boolean; name: string; give: (p: string | null) => void }) {
  const [p, setP] = useState('');
  return (
    <div className="backdrop top pfover" onClick={(e) => { e.stopPropagation(); give(null); }}>
      <form className="modal confirm pfform" data-pdf="password" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (p) give(p); }}>
        <b>"{name}" is locked</b>
        <p className="small muted">{again ? 'That was not the password. Try again.' : 'Its author locked it with a password. It is used to open the file here and is kept nowhere.'}</p>
        <input name="pdf-password" type="password" aria-label="Password of the file" autoFocus autoComplete="off" value={p} onChange={(e) => setP(e.target.value)} />
        <button name="pdf-password-ok" disabled={!p}>Open</button>
        <button type="button" className="secondary" onClick={() => give(null)}>Cancel</button>
      </form>
    </div>
  );
}

// ---------- one page ----------
interface Drawing { colour: string; pen: number; lines: number[][] }
interface PageProps {
  page: Page; doc: PDFDocumentProxy; s: number; root: HTMLElement | null; marks?: Mark[]; live?: Mark | null; sel?: string | null; drawing?: Drawing | null;
  api?: { down: (e: RPointerEvent, m: Mark, kind: 'move' | 'size') => void; move: (e: RPointerEvent) => void; up: (e: RPointerEvent) => void; act: (what: 'edit' | 'delete' | 'copy' | 'colour', m: Mark, colour?: string) => void; line: (page: Page, phase: 0 | 1 | 2, x: number, y: number, pointer: number) => void };
}
/** A page of the file on a canvas, drawn when it comes near the visible part and let go when it is far away. */
const Sheet = memo(function Sheet({ page, doc, s, root, marks, live, sel, drawing, api }: PageProps) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), once = useRef(false);
  const [near, setNear] = useState(false), [state, setState] = useState<'wait' | 'ok' | 'bad'>('wait');
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root, rootMargin: '900px 0px' });
    io.observe(box.current); return () => io.disconnect();
  }, [root]);
  const width = page.w * s;
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    if (!near) { c.width = c.height = 0; once.current = false; setState('wait'); return; }
    let job: ReturnType<typeof drawPage> | undefined;
    // A page that is shown already is drawn anew only when the size has come to rest (pinching, the zoom buttons).
    const t = setTimeout(() => { job = drawPage(doc, page.n, c, width); job.done.then((ok) => { if (ok) { once.current = true; setState('ok'); } }, () => setState('bad')); }, once.current ? 240 : 0);
    return () => { clearTimeout(t); job?.stop(); };
  }, [near, width, doc, page.n]);
  const sh = shown(page);
  const at = (e: RPointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return intoPage(page, (e.clientX - (r.left + r.width / 2)) / s, (e.clientY - (r.top + r.height / 2)) / s); };
  return (
    <div ref={box} className="pfpage" data-page={page.id} data-drawn={state} style={{ width: sh.w * s, height: sh.h * s }}>
      <div className="pfsheet" style={{ width, height: page.h * s, transform: `translate(-50%, -50%) rotate(${page.turn}deg)` }}>
        <canvas ref={canvas} />
        {state === 'bad' && <span className="pfbad small">This page could not be drawn.</span>}
        {api && marks?.map((m0) => {
          const m = live && live.id === m0.id ? live : m0, on = sel === m.id, b = m.kind === 'text' ? boxOf(m) : m;
          return (
            <div key={m.id} className={`pfmark${on ? ' on' : ''}`} data-mark={m.kind} data-on={on || undefined} style={{ left: (m.x - b.w / 2) * s, top: (m.y - b.h / 2) * s, width: b.w * s, height: b.h * s, transform: `rotate(${m.rot}deg)` }}
              onPointerDown={(e) => api.down(e, m, 'move')} onPointerMove={api.move} onPointerUp={api.up} onPointerCancel={api.up} onDoubleClick={() => m.kind === 'text' && api.act('edit', m)}>
              {m.kind === 'ink' && <svg viewBox={`0 0 ${m.ink.w} ${m.ink.h}`} preserveAspectRatio="none"><path d={inkPath(m.ink)} fill="none" stroke={m.colour} strokeWidth={m.ink.pen} strokeLinecap="round" strokeLinejoin="round" /></svg>}
              {m.kind === 'image' && <img src={m.src} alt="" draggable={false} />}
              {m.kind === 'text' && <svg viewBox={`0 0 ${b.w} ${b.h}`} preserveAspectRatio="none" style={{ overflow: 'visible' }}>{m.text.split('\n').map((l, i) => <text key={i} x={0} y={baseline(i) * m.size} fontSize={m.size} fontFamily={FONT} fill={m.colour} style={{ whiteSpace: 'pre' }}>{l}</text>)}</svg>}
              {on && <>
                <i className="pfgrip" data-grip onPointerDown={(e) => api.down(e, m, 'size')} onPointerMove={api.move} onPointerUp={api.up} onPointerCancel={api.up} />
                <span className="pfbar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                  {m.kind === 'text' && <button name="pdf-mark-edit" aria-label="Change the words" title="Change the words" onClick={() => api.act('edit', m)}><Icon d={I.edit} size={18} /></button>}
                  {m.kind !== 'image' && COLOURS.map(([c, label]) => <button key={c} className={`pfdot${m.colour === c ? ' on' : ''}`} name={`pdf-mark-${label.toLowerCase()}`} aria-label={label} title={label} style={{ '--c': c } as CSSProperties} onClick={() => api.act('colour', m, c)} />)}
                  <button name="pdf-mark-copy" aria-label="One more of this" title="One more of this" onClick={() => api.act('copy', m)}><Icon d={P.copy} size={18} /></button>
                  <button name="pdf-mark-delete" aria-label="Take it off" title="Take it off" onClick={() => api.act('delete', m)}><Icon d={I.trash} size={18} /></button>
                </span>
              </>}
            </div>
          );
        })}
        {api && drawing && (
          <svg className="pfdraw" data-draw viewBox={`0 0 ${page.w} ${page.h}`}
            onPointerDown={(e) => { if (e.button || !e.isPrimary) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); api.line(page, 0, p.x, p.y, e.pointerId); }}
            onPointerMove={(e) => { for (const q of (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent])) { const r = e.currentTarget.getBoundingClientRect(), p = intoPage(page, (q.clientX - (r.left + r.width / 2)) / s, (q.clientY - (r.top + r.height / 2)) / s); api.line(page, 1, p.x, p.y, e.pointerId); } }}
            onPointerUp={(e) => api.line(page, 2, 0, 0, e.pointerId)} onPointerCancel={(e) => api.line(page, 2, 0, 0, e.pointerId)}>
            {drawing.lines.length > 0 && <path d={inkPath({ w: 1, h: 1, pen: 1, lines: drawing.lines })} fill="none" stroke={drawing.colour} strokeWidth={drawing.pen} strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
        )}
      </div>
    </div>
  );
});

// ---------- the open file ----------
interface Snap { pages: Page[]; marks: Mark[] }
type Box = 'sign' | 'pages' | 'save' | 'about' | null;
const PENS: [number, string][] = [[1.2, 'Fine'], [2.2, 'Medium'], [4, 'Bold']];
const SIZES = [9, 10, 11, 12, 14, 18, 24, 36];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function Editor({ disk, start, guest, Send, ask, onBack, onClose }: { disk: DiskDoor; start: Session; guest: boolean; Send?: ComponentType<SendProps>; ask: Ask; onBack: () => void; onClose: () => void }) {
  const [snap, setSnapState] = useState<Snap>({ pages: start.work.pages, marks: start.work.marks });
  const [name, setNameState] = useState(start.work.name), [naming, setNaming] = useState<string | null>(null);
  const [docs, setDocs] = useState(start.docs), files = useRef(start.files);
  const [sel, setSel] = useState<string | null>(null), [live, setLive] = useState<Mark | null>(null);
  const [box, setBox] = useState<Box>(null), [typing, setTyping] = useState<{ mark?: Extract<Mark, { kind: 'text' }> } | null>(null);
  const [draw, setDraw] = useState<{ colour: string; pen: number } | null>(null), [, setTick] = useState(0);
  const [z, setZ] = useState(1), [fit, setFit] = useState(0), [at, setAt] = useState(0);
  const [err, setErr] = useState<string | null>(null), [note, setNote] = useState(start.note ?? ''), [busy, setBusy] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const hist = useRef<{ list: Snap[]; at: number }>({ list: [{ pages: start.work.pages, marks: start.work.marks }], at: 0 });
  const snapR = useRef(snap), nameR = useRef(name), dirty = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The pointer that draws a line at this moment, and since when.
  const inkBy = useRef<{ pointer: number; page: string; since: number } | null>(null);
  const lines = useRef(new Map<string, number[][]>()), style = useRef({ colour: COLOURS[0][0], size: 12 });
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const s = fit * z;

  // ---------- keeping ----------
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    saveWork({ id: start.work.id, name: nameR.current, at: Date.now(), pages: snapR.current.pages, marks: snapR.current.marks, srcs: files.current.length }).catch((e) => { if (alive.current) setErr(said(e, 'Could not keep the changes.')); });
  }, [start.work.id]);
  const changed = useCallback(() => { dirty.current = true; clearTimeout(timer.current); timer.current = setTimeout(flush, 600); }, [flush]);
  const commit = useCallback((next: Snap) => {
    const h = hist.current;
    h.list = [...h.list.slice(Math.max(0, h.at - 98), h.at + 1), next]; h.at = h.list.length - 1;
    snapR.current = next; setSnapState(next); setErr(null); changed();
  }, [changed]);
  const step = (by: number) => { const h = hist.current, to = h.at + by; if (to < 0 || to >= h.list.length) return; h.at = to; snapR.current = h.list[to]; setSnapState(h.list[to]); setSel(null); changed(); };
  useEffect(() => {
    const away = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', flush); flush(); };
  }, [flush]);

  // ---------- the size of the pages ----------
  const widest = useMemo(() => Math.max(...snap.pages.map((p) => shown(p).w), 1), [snap.pages]);
  useLayoutEffect(() => {
    if (!root) return;
    const size = () => { const room = root.clientWidth - (root.clientWidth > 700 ? 48 : 12); if (room > 50) setFit(Math.min(1.45, room / widest)); };
    size(); const ro = new ResizeObserver(size); ro.observe(root); return () => ro.disconnect();
  }, [root, widest]);
  const drag = useRef<{ id: number; kind: 'move' | 'size'; x: number; y: number; m: Mark; page: Page; cx: number; cy: number; d: number; now: Mark | null } | null>(null);
  const anchor = useRef<{ fx: number; fy: number; px: number; py: number } | null>(null);
  const zoom = useCallback((nz: number, cx?: number, cy?: number) => {
    if (!root) return;
    const r = root.getBoundingClientRect(), px = (cx ?? r.left + r.width / 2) - r.left, py = (cy ?? r.top + r.height / 2) - r.top;
    anchor.current = { fx: (root.scrollLeft + px) / root.scrollWidth, fy: (root.scrollTop + py) / root.scrollHeight, px, py };
    setZ(clamp(nz, 0.4, 5));
  }, [root]);
  useLayoutEffect(() => { const a = anchor.current; if (!a || !root) return; anchor.current = null; root.scrollLeft = a.fx * root.scrollWidth - a.px; root.scrollTop = a.fy * root.scrollHeight - a.py; }, [z, root]);
  const zR = useRef(z); zR.current = z;
  const drawR = useRef(!!draw); drawR.current = !!draw;
  useEffect(() => {
    if (!root) return;
    // Ctrl and the wheel, and two fingers: the pages grow and shrink, not the whole app.
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(zR.current * Math.exp(-e.deltaY / 300), e.clientX, e.clientY); };
    let pinch: { d: number; z: number; x: number; y: number } | null = null;
    const far = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const mid = (e: TouchEvent) => { const r = root.getBoundingClientRect(); return { x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top }; };
    const begun = (e: TouchEvent) => {
      // While drawing no finger scrolls: not on a page, not beside it. The style touch-action alone does not hold the iPhone back.
      if (drawR.current && e.cancelable) e.preventDefault();
      pinch = e.touches.length === 2 ? { d: Math.max(1, far(e)), z: zR.current, ...mid(e) } : null;
      // The second finger of a pinch comes a moment after the first, which has begun a line by then: that line was not meant.
      const by = inkBy.current;
      if (pinch && by) { if (Date.now() - by.since < 400) lines.current.get(by.page)?.pop(); inkBy.current = null; setTick((n) => n + 1); }
    };
    const moved = (e: TouchEvent) => {
      if ((drawR.current || drag.current) && e.cancelable) e.preventDefault();
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      // What lay between the fingers stays between them: they move the pages as well as size them. The place is taken from
      // the pages as they are shown now, so a step that is not shown yet is kept and only its goal moves on.
      const m = mid(e), a = anchor.current ?? { fx: (root.scrollLeft + pinch.x) / root.scrollWidth, fy: (root.scrollTop + pinch.y) / root.scrollHeight, px: 0, py: 0 }, nz = clamp(pinch.z * far(e) / pinch.d, 0.4, 5);
      pinch.x = m.x; pinch.y = m.y;
      if (nz === zR.current) { anchor.current = null; root.scrollLeft = a.fx * root.scrollWidth - m.x; root.scrollTop = a.fy * root.scrollHeight - m.y; } else { anchor.current = { ...a, px: m.x, py: m.y }; setZ(nz); }
    };
    const ended = () => { pinch = null; };
    root.addEventListener('wheel', wheel, { passive: false }); root.addEventListener('touchstart', begun, { passive: false }); root.addEventListener('touchmove', moved, { passive: false }); root.addEventListener('touchend', ended); root.addEventListener('touchcancel', ended);
    return () => { root.removeEventListener('wheel', wheel); root.removeEventListener('touchstart', begun); root.removeEventListener('touchmove', moved); root.removeEventListener('touchend', ended); root.removeEventListener('touchcancel', ended); };
  }, [root, zoom]);

  /** The page of which the most is seen, top to bottom, and the middle of what is seen of it. A new thing lands there. */
  const spot = useCallback((): { page: Page; x: number; y: number; n: number } | null => {
    if (!root) return null;
    const r = root.getBoundingClientRect(), pages = snapR.current.pages;
    let best: { n: number; q: DOMRect; seen: number } | null = null;
    const els = root.querySelectorAll<HTMLElement>('[data-page]');
    for (let n = 0; n < els.length; n++) {
      const q = els[n].getBoundingClientRect();
      if (q.top > r.bottom) break;
      const seen = Math.max(0, Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top));
      if (!best || seen > best.seen) best = { n, q, seen };
    }
    if (!best || !pages[best.n]) return null;
    const { q, n } = best, page = pages[n], k = q.width / shown(page).w, edge = Math.min(40 * k, q.width / 4, q.height / 4);
    const cx = (Math.max(q.left, r.left) + Math.min(q.right, r.right)) / 2, cy = (Math.max(q.top, r.top) + Math.min(q.bottom, r.bottom)) / 2;
    const p = intoPage(page, (clamp(cx, q.left + edge, q.right - edge) - (q.left + q.width / 2)) / k, (clamp(cy, q.top + edge, q.bottom - edge) - (q.top + q.height / 2)) / k);
    return { page, n, ...p };
  }, [root]);
  useEffect(() => {
    if (!root) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const see = () => { t ??= setTimeout(() => { t = undefined; const p = spot(); if (p) setAt(p.n); }, 120); };
    root.addEventListener('scroll', see, { passive: true }); see();
    return () => { root.removeEventListener('scroll', see); clearTimeout(t); };
  }, [root, spot, snap.pages.length, s]);

  // ---------- marks ----------
  const put = (make: (page: Page, x: number, y: number) => Mark | null) => {
    const p = spot(); if (!p) return;
    const m = make(p.page, p.x, p.y); if (!m) return;
    commit({ pages: snapR.current.pages, marks: [...snapR.current.marks, m] }); setSel(m.id); setNote('');
  };
  const inkMark = (ink: Ink, colour: string, wide: number) => put((page, x, y) => ({ id: id(), page: page.id, kind: 'ink', x, y, rot: upright(page.turn), w: wide, h: wide * ink.h / ink.w, ink, colour }));
  const signWith = (ink: Ink, colour: string) => { const p = spot(); if (p) inkMark(ink, colour, Math.min(shown(p.page).w * 0.36, 190, 70 * ink.w / ink.h)); };
  const textMark = (text: string, size: number, colour: string) => put((page, x, y) => ({ id: id(), page: page.id, kind: 'text', x, y, rot: upright(page.turn), text, size, colour }));
  const picture = async () => {
    const t = await pickFiles({ accept: 'image/png,image/jpeg,image/webp,image/gif', maxBytes: 30_000_000 }).catch(() => null), f = t?.files[0];
    if (t?.refused.length) return setErr('This picture is too large.');
    if (!f) return;
    try { const im = await pictureOf(new Blob([f.bytes], { type: f.type || (/\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : /\.gif$/i.test(f.name) ? 'image/gif' : 'image/jpeg') })); put((page, x, y) => { const w = Math.min(shown(page).w * 0.4, 240); return { id: id(), page: page.id, kind: 'image', x, y, rot: upright(page.turn), w, h: w * im.h / im.w, src: im.src }; }); }
    catch (e) { setErr(said(e, 'This picture could not be put in.')); }
  };
  const sR = useRef(s); sR.current = s;
  const api = useMemo<NonNullable<PageProps['api']>>(() => ({
    down(e, m, kind) {
      if (e.button) return;
      e.stopPropagation();
      const page = snapR.current.pages.find((p) => p.id === m.page); if (!page) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setSel(m.id);
      const el = (kind === 'size' ? e.currentTarget.parentElement! : e.currentTarget).getBoundingClientRect(), cx = el.left + el.width / 2, cy = el.top + el.height / 2;
      drag.current = { id: e.pointerId, kind, x: e.clientX, y: e.clientY, m, page, cx, cy, d: Math.max(4, Math.hypot(e.clientX - cx, e.clientY - cy)), now: null };
    },
    move(e) {
      const d = drag.current; if (!d || d.id !== e.pointerId) return;
      e.stopPropagation();
      let now: Mark;
      if (d.kind === 'move') {
        if (!d.now && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return;
        const by = moveInPage(d.page.turn, (e.clientX - d.x) / sR.current, (e.clientY - d.y) / sR.current);
        now = { ...d.m, ...onPage(d.page, d.m.x + by.x, d.m.y + by.y) };
      } else {
        const k = Math.hypot(e.clientX - d.cx, e.clientY - d.cy) / d.d, m = d.m;
        if (m.kind === 'text') now = { ...m, size: Math.round(clamp(m.size * k, 4, 200) * 10) / 10 };
        else { const q = clamp(k, 6 / Math.min(m.w, m.h), 3000 / Math.max(m.w, m.h)); now = { ...m, w: m.w * q, h: m.h * q }; }
      }
      d.now = now; setLive(now);
    },
    up(e) {
      const d = drag.current; if (!d || d.id !== e.pointerId) return;
      e.stopPropagation();
      drag.current = null; setLive(null);
      if (d.now) { const now = d.now; if (now.kind === 'text') style.current.size = now.size; commit({ pages: snapR.current.pages, marks: snapR.current.marks.map((x) => (x.id === now.id ? now : x)) }); }
    },
    act(what, m, colour) {
      const { pages, marks } = snapR.current;
      if (what === 'edit' && m.kind === 'text') return setTyping({ mark: m });
      if (what === 'delete') { setSel(null); return commit({ pages, marks: marks.filter((x) => x.id !== m.id) }); }
      if (what === 'colour' && colour && m.kind !== 'image') { style.current.colour = colour; return commit({ pages, marks: marks.map((x) => (x.id === m.id ? { ...m, colour } : x)) }); }
      if (what === 'copy') { const page = pages.find((p) => p.id === m.page); if (!page) return; const c = { ...m, id: id(), ...onPage(page, m.x + 14, m.y + 14) }; commit({ pages, marks: [...marks, c] }); setSel(c.id); }
    },
    // One pointer draws at a time; whatever else touches the page meanwhile draws nothing.
    line(page, phase, x, y, pointer) {
      const all = lines.current, mine = all.get(page.id) ?? [];
      if (phase === 0) { if (inkBy.current) return; inkBy.current = { pointer, page: page.id, since: Date.now() }; mine.push([x, y]); all.set(page.id, mine); }
      else if (inkBy.current?.pointer !== pointer) return;
      else if (phase === 1) mine[mine.length - 1]?.push(x, y); else inkBy.current = null;
      setTick((n) => n + 1);
    },
  }), [commit]);
  const drawDone = (keep: boolean) => {
    const d = draw; setDraw(null); inkBy.current = null;
    const made: Mark[] = [];
    if (keep && d) for (const [page, ls] of lines.current) { const k = inkOf(ls, d.pen); if (k) made.push({ id: id(), page, kind: 'ink', x: k.x + k.ink.w / 2, y: k.y + k.ink.h / 2, rot: 0, w: k.ink.w, h: k.ink.h, ink: k.ink, colour: d.colour }); }
    lines.current = new Map();
    if (made.length) { commit({ pages: snapR.current.pages, marks: [...snapR.current.marks, ...made] }); setSel(made.length === 1 ? made[0].id : null); }
  };
  const drawBack = () => { const all = [...lines.current.entries()].filter(([, l]) => l.length); const lastOne = all[all.length - 1]; if (lastOne) { lastOne[1].pop(); setTick((n) => n + 1); } };
  const drawnAny = [...lines.current.values()].some((l) => l.length);

  // ---------- pages ----------
  const setPages = (pages: Page[]) => { const ids = new Set(pages.map((p) => p.id)); commit({ pages, marks: snapR.current.marks.filter((m) => ids.has(m.page)) }); };
  const addFile = async () => {
    const t = await pickFiles({ accept: '.pdf,application/pdf', maxBytes: FILE_MAX }).catch(() => null), f = t?.files[0];
    if (t?.refused.length) return setErr(`"${t.refused[0]}" is too large: PDFs up to ${FILE_MAX / 1_000_000} MB can be added.`);
    if (!f) return;
    if (files.current.length >= SRCS_MAX) return setErr(`Pages of up to ${SRCS_MAX} files can be put together.`);
    if (!isPdf(f.bytes)) return setErr(`"${f.name}" is not a PDF file.`);
    setBusy('Adding the pages…'); setErr(null);
    try {
      const o = await openPdf(f.bytes, ask(f.name));
      if (snapR.current.pages.length + o.sizes.length > PAGES_MAX) { void o.doc.loadingTask.destroy(); throw new Error(`A PDF here can have up to ${PAGES_MAX} pages.`); }
      const n = files.current.length;
      files.current = [...files.current, f.bytes]; setDocs((d) => [...d, o]);
      await saveWork({ id: start.work.id, name: nameR.current, at: Date.now(), pages: snapR.current.pages, marks: snapR.current.marks, srcs: n + 1 }, files.current, n).catch((e) => setNote(said(e, 'The added pages could not be kept on this device.')));
      setPages([...snapR.current.pages, ...pagesOf(o, n)]);
    } catch (e) { if (!(e instanceof Locked)) setErr(said(e, 'This file could not be added.')); } finally { if (alive.current) setBusy(null); }
  };
  const go = (pageId: string) => { setBox(null); requestAnimationFrame(() => root?.querySelector(`[data-page="${pageId}"]`)?.scrollIntoView({ block: 'start' })); };

  // ---------- the file ----------
  const make = useCallback(async () => {
    flush();
    const { writePdf } = await import('../lib/pdf/write');
    return writePdf(files.current.map((bytes, i) => ({ bytes, ...(docs[i]?.password !== undefined ? { password: docs[i].password } : {}) })), snapR.current.pages, snapR.current.marks, textPicture);
  }, [docs, flush]);
  const save = () => {
    setSel(null);
    if (guest) { needAccount('Saving a PDF works with a free GateCape account. Sign in and open the file there: it is signed again in a moment.'); return; }
    setBox('save');
  };
  const asFile = async () => {
    setBox(null); setBusy('Writing the file…'); setErr(null);
    try { await saveFile(nameR.current, await make(), 'application/pdf'); if (alive.current) setNote('Saved as a file.'); } catch (e) { if (alive.current) setErr(said(e, 'The file could not be written.')); } finally { if (alive.current) setBusy(null); }
  };

  const onDisk = async () => { setBox(null); setErr(null); const at = await disk.save(nameR.current, async () => new Blob([await make()], { type: 'application/pdf' })); if (at && alive.current) setNote(`Saved on the Disk: ${at}`); };

  // ---------- keys ----------
  const top = !box && !typing && naming === null && !sending && !disk.window;
  useEffect(() => {
    if (!top) return;
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.key === 'Escape' && draw) { stop(); drawDone(false); } else if (e.key === 'Escape' && sel) { stop(); setSel(null); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { stop(); const m = snapR.current.marks.find((x) => x.id === sel); if (m) api.act('delete', m); }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyZ') { stop(); step(e.shiftKey ? 1 : -1); } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyY') { stop(); step(1); }
    };
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true);
  });

  const byPage = useMemo(() => { const m = new Map<string, Mark[]>(); for (const x of snap.marks) { const l = m.get(x.page); if (l) l.push(x); else m.set(x.page, [x]); } return m; }, [snap.marks]);
  const h = hist.current, leave = (f: () => void) => () => { if (draw) drawDone(true); flush(); f(); };
  const tool = (key: string, label: string, d: ReactNode, f: () => void, off = false, on = false) => <button className={`pftool${on ? ' on' : ''}`} name={`pdf-${key}`} aria-label={label} title={label} aria-pressed={on || undefined} disabled={off || !!busy} onClick={f}><Icon d={d} size={21} /><span>{label}</span></button>;
  const today = () => new Date().toLocaleDateString();

  return (
    <div className="backdrop top pfback" onClick={leave(onClose)}>
      <div className="modal pdfwin" data-pdf="open" data-pdfname={name} data-pages={snap.pages.length} data-marks={snap.marks.length} onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="round flat" name="pdf-back" aria-label="All PDFs" title="All PDFs" onClick={leave(onBack)}><Icon d={I.back} /></button>
          {naming === null
            ? <button className="pfname" name="pdf-name" title="Rename" onClick={() => setNaming(name.replace(/\.pdf$/i, ''))}><b>{name}</b></button>
            : <form className="grow" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.firstChild as HTMLElement).blur(); }}><input name="pdf-newname" aria-label="Name" autoFocus maxLength={NAME_MAX - 4} value={naming} onChange={(e) => setNaming(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNaming(null); } }} onBlur={() => { const t = cleanName(naming); if (naming.trim() && t !== name) { nameR.current = t; setNameState(t); dirty.current = true; flush(); } setNaming(null); }} /></form>}
          <button className="pfsave" name="pdf-save" disabled={!!busy} onClick={save}>Save</button>
          <button className="round flat" name="pdf-about" aria-label="Help" title="Help" onClick={() => setBox('about')}><Icon d={I.info} /></button>
          <Full app="pdf" wide />
          <button className="round flat" aria-label="Close" onClick={leave(onClose)}><Icon d={I.close} /></button>
        </header>
        {draw
          ? <div className="pftools pfdrawbar" role="toolbar" aria-label="Drawing">
            <span className="pfdots">{COLOURS.map(([c, label]) => <button key={c} className={`pfdot${draw.colour === c ? ' on' : ''}`} name={`pdf-pen-${label.toLowerCase()}`} aria-label={label} title={label} style={{ '--c': c } as CSSProperties} onClick={() => { style.current.colour = c; setDraw({ ...draw, colour: c }); }} />)}</span>
            <span className="seg">{PENS.map(([w, label]) => <button key={w} type="button" name={`pdf-pen-${label.toLowerCase()}`} className={draw.pen === w ? 'on' : ''} onClick={() => setDraw({ ...draw, pen: w })}>{label}</button>)}</span>
            <span className="grow" />
            <button className="pftool" name="pdf-draw-back" aria-label="Take back the last line" title="Take back the last line" disabled={!drawnAny} onClick={drawBack}><Icon d={P.undo} size={21} /></button>
            <button className="secondary pfdone" name="pdf-draw-cancel" onClick={() => drawDone(false)}>Cancel</button>
            <button className="pfdone" name="pdf-draw-done" onClick={() => drawDone(true)}>Done</button>
          </div>
          : <div className="pftools" role="toolbar" aria-label="PDF">
            {tool('sign', 'Sign', P.sign, () => { setSel(null); setBox('sign'); })}
            {tool('text', 'Text', P.text, () => { setSel(null); setTyping({}); })}
            {tool('date', 'Date', P.date, () => textMark(today(), style.current.size, style.current.colour))}
            {tool('tick', 'Tick', P.tick, () => inkMark(TICK, style.current.colour, 15))}
            {tool('cross', 'Cross', P.cross, () => inkMark(CROSS, style.current.colour, 13))}
            {tool('draw', 'Draw', P.draw, () => { setSel(null); lines.current = new Map(); setDraw({ colour: style.current.colour, pen: PENS[1][0] }); })}
            {tool('picture', 'Picture', P.image, () => void picture())}
            <i />
            {tool('pages', 'Pages', P.pages, () => { setSel(null); setBox('pages'); })}
            <i />
            {tool('undo', 'Undo', P.undo, () => step(-1), h.at === 0)}
            {tool('redo', 'Redo', P.redo, () => step(1), h.at >= h.list.length - 1)}
          </div>}
        <div ref={setRoot} translate="no" className={`pfscroll${draw ? ' drawing' : ''}`} data-scale={s ? Math.round(s * 1000) / 1000 : undefined} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('.pfmark')) setSel(null); }}>
          <div className="pfpages">
            {fit > 0 && snap.pages.map((p) => docs[p.src] && <Sheet key={p.id} page={p} doc={docs[p.src].doc} s={s} root={root} marks={byPage.get(p.id)} live={live && live.page === p.id ? live : null} sel={sel} api={api} drawing={draw ? { ...draw, lines: lines.current.get(p.id) ?? NONE } : null} />)}
          </div>
        </div>
        <div className="pffoot small" role="status">
          {err ? <span className="error grow" data-pdferr>{err}</span> : busy ? <span className="grow">{busy}</span> : note ? <><span className="grow" data-pdfnote>{note}</span><button className="link" name="pdf-note-ok" onClick={() => setNote('')}>OK</button></>
            : draw ? <span className="grow">Draw on the page with a finger, a pen or the mouse.</span>
            : <button className="pfat" name="pdf-at" title="All pages" data-at onClick={() => { setSel(null); setBox('pages'); }}>Page {Math.min(at, snap.pages.length - 1) + 1} of {snap.pages.length}{guest ? ' · kept nowhere' : ''}</button>}
          <span className="pfzoom">
            <button name="pdf-smaller" aria-label="Smaller" title="Smaller" disabled={z <= 0.41} onClick={() => zoom(z / 1.25)}><Icon d={P.minus} size={18} /></button>
            <button name="pdf-fit" title="Fit the width" data-zoom onClick={() => zoom(1)}>{Math.round(z * 100)}%</button>
            <button name="pdf-larger" aria-label="Larger" title="Larger" disabled={z >= 4.99} onClick={() => zoom(z * 1.25)}><Icon d={P.plus} size={18} /></button>
          </span>
        </div>
        {box === 'about' && (
          <div className="pfabout" onClick={() => setBox(null)}>
            <div onClick={(e) => e.stopPropagation()}>
              <b>How it works</b>
              <p><b>Sign</b> opens a field to write your signature with a finger, a pen or the mouse. It lands in the middle of the page you are looking at: drag it to its line, and pull the round corner to make it larger or smaller. A signature you keep is offered the next time, on all your devices.</p>
              <p><b>Text</b>, <b>Date</b>, <b>Tick</b> and <b>Cross</b> fill in a form the same way. <b>Draw</b> lets you write or mark anywhere on the pages until you press Done. <b>Picture</b> puts in a photo or a stamp. Press a thing you put on to move it, change its colour, make one more of it or take it off.</p>
              <p><b>Pages</b> turns pages, moves them, deletes them and adds the pages of another PDF.</p>
              <p><b>Save</b> writes a new PDF with everything on it{Send ? ', as a file on your device, onto your Disk or straight into a chat' : ''}. The file you opened is not changed. Typed words are put in as a sharp picture of them, so every alphabet comes out right; they cannot be selected as text in the saved file. A form keeps its fields; a digital signature the file already had no longer counts once the file is changed.</p>
              <p>Everything happens on your device: the file goes to no server.</p>
              <button name="pdf-about-ok" onClick={() => setBox(null)}>Got it</button>
            </div>
          </div>
        )}
      </div>
      {box === 'sign' && <SignPad guest={guest} onUse={(ink, colour) => { setBox(null); signWith(ink, colour); }} onClose={() => setBox(null)} />}
      {typing && <TextBox mark={typing.mark} start={style.current} onClose={() => setTyping(null)} onDone={(text, size, colour) => {
        const m = typing.mark; setTyping(null); style.current = { size, colour };
        if (!m) return textMark(text, size, colour);
        commit({ pages: snapR.current.pages, marks: snapR.current.marks.map((x) => (x.id === m.id ? { ...m, text, size, colour } : x)) });
      }} />}
      {box === 'pages' && <PagesBox pages={snap.pages} docs={docs} at={at} busy={busy} err={err} onChange={setPages} onAdd={() => void addFile()} onGo={go} onClose={() => setBox(null)} />}
      {box === 'save' && (
        <div className="backdrop top pfover" onClick={(e) => { e.stopPropagation(); setBox(null); }}>
          <div className="modal confirm" data-pdf="save" onClick={(e) => e.stopPropagation()}>
            <b>Save "{name}"</b>
            <p className="small muted">A new PDF is written on this device, with everything you put on it.</p>
            <button name="pdf-save-file" onClick={() => void asFile()}>Save as a file</button>
            <button className="secondary" name="pdf-save-disk" onClick={() => void onDisk()}>Save to the Disk</button>
            {Send && <button className="secondary" name="pdf-save-send" onClick={() => { setBox(null); setSending(true); }}>Send to a chat</button>}
            <button className="link" onClick={() => setBox(null)}>Cancel</button>
          </div>
        </div>
      )}
      {sending && Send && <Send name={name} make={make} onClose={() => setSending(false)} onSent={(to) => { setSending(false); setErr(null); setNote(`Sent to ${to}.`); }} />}
    </div>
  );
}
const NONE: number[][] = [];

// ---------- the signature ----------
function SignPad({ guest, onUse, onClose }: { guest: boolean; onUse: (ink: Ink, colour: string) => void; onClose: () => void }) {
  const [signs, setSigns] = useState<Sign[]>([]);
  const [colour, setColour] = useState(COLOURS[0][0]), [keep, setKeep] = useState(true), [, setTick] = useState(0), [err, setErr] = useState<string | null>(null);
  const lines = useRef<number[][]>([]), on = useRef<number | null>(null), pad = useRef<SVGSVGElement>(null);
  useEffect(() => holdTouch(pad.current), []);
  useEffect(() => { let live = true; listSigns().then((l) => live && setSigns(l)).catch(() => {}); return () => { live = false; }; }, []);
  // The field is 600 by 240 units whatever its size on the screen.
  const at = (e: { clientX: number; clientY: number }) => { const r = pad.current!.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 6000) / 10, Math.round((e.clientY - r.top) / r.height * 2400) / 10]; };
  const use = async () => {
    const k = inkOf(lines.current, 4.4); if (!k) return;
    if (keep) { try { await keepSign({ id: id(), ink: k.ink, colour }); } catch (e) { return setErr(said(e, 'The signature could not be kept.')); } }
    onUse(k.ink, colour);
  };
  const any = lines.current.length > 0;
  return (
    <div className="backdrop top pfover" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal pfsign" data-pdf="sign" onClick={(e) => e.stopPropagation()}>
        <header><b>Your signature</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {signs.length > 0 && <div className="pfkept">{signs.map((g) => (
            <span key={g.id} className="pfkeptone">
              <button name="pdf-sign-kept" aria-label="Use this signature" title="Use this signature" onClick={() => onUse(g.ink, g.colour)}><svg viewBox={`0 0 ${g.ink.w} ${g.ink.h}`}><path d={inkPath(g.ink)} fill="none" stroke={g.colour} strokeWidth={g.ink.pen} strokeLinecap="round" strokeLinejoin="round" /></svg></button>
              <button className="round flat" name="pdf-sign-drop" aria-label="Forget this signature" title="Forget this signature" onClick={() => { dropSign(g.id).then(listSigns).then(setSigns).catch((e) => setErr(said(e, 'That did not work.'))); }}><Icon d={I.close} size={16} /></button>
            </span>
          ))}</div>}
          <svg ref={pad} className="pfpad" data-pad viewBox="0 0 600 240" role="img" aria-label="Write your signature here"
            onPointerDown={(e) => { if (e.button || on.current !== null) return; e.currentTarget.setPointerCapture(e.pointerId); on.current = e.pointerId; lines.current.push(at(e)); setTick((n) => n + 1); }}
            onPointerMove={(e) => { if (on.current !== e.pointerId) return; const l = lines.current[lines.current.length - 1]; for (const q of (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent])) l.push(...at(q)); setTick((n) => n + 1); }}
            onPointerUp={(e) => { if (on.current === e.pointerId) on.current = null; }} onPointerCancel={(e) => { if (on.current === e.pointerId) on.current = null; }}>
            <path d="M40 190h520" stroke="#b9c0c8" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" />
            {any ? <path d={inkPath({ w: 1, h: 1, pen: 1, lines: lines.current })} fill="none" stroke={colour} strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" /> : <text x="300" y="120" textAnchor="middle" fill="#9aa3ad" fontSize="20">Write here with a finger, a pen or the mouse</text>}
          </svg>
          <div className="pfsignrow">
            <span className="pfdots">{COLOURS.slice(0, 2).map(([c, label]) => <button key={c} className={`pfdot${colour === c ? ' on' : ''}`} name={`pdf-sign-${label.toLowerCase()}`} aria-label={label} title={label} style={{ '--c': c } as CSSProperties} onClick={() => setColour(c)} />)}</span>
            <button className="link" name="pdf-sign-clear" disabled={!any} onClick={() => { lines.current = []; setTick((n) => n + 1); }}>Clear</button>
          </div>
          <label className="pfcheck"><input type="checkbox" name="pdf-sign-keep" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> <span>{guest ? 'Keep it while this page is open' : 'Keep it for the next time, on all my devices'}</span></label>
          {err && <p className="error small" role="alert">{err}</p>}
          <button name="pdf-sign-use" disabled={!any} onClick={() => void use()}>Put it on the page</button>
        </div>
      </div>
    </div>
  );
}

// ---------- typed words ----------
function TextBox({ mark, start, onDone, onClose }: { mark?: Extract<Mark, { kind: 'text' }>; start: { size: number; colour: string }; onDone: (text: string, size: number, colour: string) => void; onClose: () => void }) {
  const [text, setText] = useState(mark?.text ?? ''), [size, setSize] = useState(mark?.size ?? start.size), [colour, setColour] = useState(mark?.colour ?? start.colour);
  const t = text.replace(/\r/g, '').replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '');
  return (
    <div className="backdrop top pfover" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <form className="modal confirm pfform" data-pdf="text" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (t) onDone(t, size, colour); }}>
        <b>{mark ? 'Change the words' : 'Words for the page'}</b>
        <textarea name="pdf-text" aria-label="Words" autoFocus rows={3} maxLength={TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && t) { e.preventDefault(); onDone(t, size, colour); } }} />
        <div className="pfsignrow">
          <span className="pfdots">{COLOURS.map(([c, label]) => <button type="button" key={c} className={`pfdot${colour === c ? ' on' : ''}`} name={`pdf-text-${label.toLowerCase()}`} aria-label={label} title={label} style={{ '--c': c } as CSSProperties} onClick={() => setColour(c)} />)}</span>
          <label className="pfsize small">Size <select name="pdf-text-size" value={SIZES.includes(size) ? size : ''} onChange={(e) => setSize(Number(e.target.value))}>{!SIZES.includes(size) && <option value="">{size}</option>}{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        </div>
        <button name="pdf-text-ok" disabled={!t}>{mark ? 'Change' : 'Put it on the page'}</button>
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </form>
    </div>
  );
}

// ---------- the pages ----------
function PagesBox({ pages, docs, at, busy, err, onChange, onAdd, onGo, onClose }: { pages: Page[]; docs: Opened[]; at: number; busy: string | null; err: string | null; onChange: (p: Page[]) => void; onAdd: () => void; onGo: (id: string) => void; onClose: () => void }) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const first = useRef(true);
  useEffect(() => { if (root && first.current) { first.current = false; root.querySelector(`[data-thumb="${at}"]`)?.scrollIntoView({ block: 'center' }); } }, [root, at]);
  const swap = (i: number, j: number) => { const p = [...pages]; [p[i], p[j]] = [p[j], p[i]]; onChange(p); };
  return (
    <div className="backdrop top pfover" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal pfpagesbox" data-pdf="pages" onClick={(e) => e.stopPropagation()}>
        <header><b>{pages.length === 1 ? '1 page' : `${pages.length} pages`}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div ref={setRoot} className="body pfthumbs">
          {pages.map((p, i) => {
            const k = 132 / Math.max(shown(p).w, shown(p).h);
            return (
              <div key={p.id} className="pfthumb" data-thumb={i}>
                <button className="pfthumbpage" name="pdf-page-go" aria-label={`Go to page ${i + 1}`} title={`Go to page ${i + 1}`} onClick={() => onGo(p.id)}>{docs[p.src] && root && <Sheet page={p} doc={docs[p.src].doc} s={k} root={root} />}</button>
                <span className="small muted">{i + 1}</span>
                <span className="pfthumbacts">
                  <button name="pdf-page-earlier" aria-label={`Move page ${i + 1} earlier`} title="Earlier" disabled={i === 0} onClick={() => swap(i, i - 1)}><Icon d={P.left} size={18} /></button>
                  <button name="pdf-page-turn" aria-label={`Turn page ${i + 1}`} title="Turn" onClick={() => onChange(pages.map((x) => (x.id === p.id ? { ...x, turn: turned(x.turn + 90) } : x)))}><Icon d={P.turn} size={18} /></button>
                  <button name="pdf-page-delete" aria-label={`Delete page ${i + 1}`} title="Delete" disabled={pages.length === 1} onClick={() => onChange(pages.filter((x) => x.id !== p.id))}><Icon d={I.trash} size={18} /></button>
                  <button name="pdf-page-later" aria-label={`Move page ${i + 1} later`} title="Later" disabled={i === pages.length - 1} onClick={() => swap(i, i + 1)}><Icon d={P.right} size={18} /></button>
                </span>
              </div>
            );
          })}
        </div>
        {err && <p className="error small pfpageserr" role="alert">{err}</p>}
        <div className="pfpagesacts"><button className="secondary" name="pdf-page-add" disabled={!!busy} onClick={onAdd}>{busy ?? 'Add the pages of another PDF'}</button><span className="small muted">Undo takes back what you change here.</span></div>
      </div>
    </div>
  );
}
