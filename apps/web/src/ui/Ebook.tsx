// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getTheme, onTheme } from '../lib/theme';
import { needAccount } from '../lib/guest';
import { pickFiles, readFiles, type Taken } from '../lib/files/device';
import { onToolsArrived } from '../lib/tools/changed';
import { ACCEPT, FORMATS, openBook } from '../lib/ebook/open';
import { FORMAT_NAME, NotABook, OPEN_MAX, type Book, type Format } from '../lib/ebook/types';
import { prepare, wordsOf } from '../lib/ebook/clean';
import { View, type Pos } from '../lib/ebook/view';
import { PAPER, SIZES, paperOf, readLook, writeLook, type Look } from '../lib/ebook/look';
import { addBook, fileOf, removeBook, setMarks, setPlace, shelf, type Mark, type OnShelf, type Place } from '../lib/ebook/store';
import { EXAMPLE, exampleBook } from '../lib/ebook/example';
import { Full } from './Full';
import { byEnding, useDisk } from './useDisk';
import { I, Icon } from './icons';
import './ebook.css';

/**
 * eBook, a tool in Apps: a shelf of the person's books and a reader for them. It opens EPUB, FictionBook, Kindle
 * books without a lock, comics (.cbz) and plain text; what a file is and how it becomes pages is in lib/ebook.
 *
 * A book is read on the device. Its file is kept encrypted on this device and goes to no server; the shelf itself
 * (which books, where the person stopped, their bookmarks) is the same on all their devices.
 *
 * `guest`: on the public page, with no account. There a book is read for the visit: nothing is kept, and the shelf
 * and bookmarks ask for the sign-in.
 */
const E = {
  plus: <path d="M12 5v14M5 12h14" />,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  mark: <path d="M7 3.500h10v17l-5-4-5 4z" />,
  look: <path d="M3.500 18 8 6l4.500 12M5 14.500h6M14.500 18l3-8 3 8M15.500 15.500h4" />,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="M9 5l7 7-7 7" />,
  book: <><path d="M5 4.500h10.500a2.500 2.500 0 0 1 2.500 2.500v12.500H7.500A2.500 2.500 0 0 1 5 17z" /><path d="M5 17a2.500 2.500 0 0 1 2.500-2.500H18M9 8.500h5" /></>,
};
const pct = (p: number) => `${Math.round(Math.max(0, Math.min(1, p)) * 100)} %`;
const size = (n: number) => (n < 1_000_000 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1_000_000).toFixed(1)} MB`);
const ENDING: Record<Format, string> = { epub: '.epub', fb2: '.fb2', mobi: '.mobi', txt: '.txt', cbz: '.cbz' };
/** A colour for a book that brings no cover, the same every time for the same title. */
const tint = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return `hsl(${h % 360} 34% 34%)`; };

/** A small picture of the cover for the shelf. Drawn again here, so that nothing of the file's own picture is kept but its look. */
async function thumb(book: Book): Promise<string | undefined> {
  if (!book.cover || !/^image\/(jpeg|png|gif|webp|bmp)$/.test(book.cover.type)) return undefined;
  try {
    const bmp = await createImageBitmap(new Blob([book.cover.bytes as Uint8Array<ArrayBuffer>], { type: book.cover.type }));
    const w = 200, h = Math.max(120, Math.min(360, Math.round((bmp.height / Math.max(1, bmp.width)) * w)));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h); bmp.close();
    const url = c.toDataURL('image/jpeg', 0.78);
    return url.length <= 60_000 ? url : c.toDataURL('image/jpeg', 0.5);
  } catch { return undefined; }
}

/** A book that is open: the shelf's card of it where there is an account, and the place and bookmarks either way. */
interface Reading { id: string; title: string; author: string; book: Book; place?: Place; marks: Mark[] }
/** With no account: the books of this visit, in memory only. */
interface Visit { id: string; title: string; author: string; format: Format; size: number; bytes: Uint8Array; cover?: string; place?: Place; example?: true }
const visit: Visit[] = [];

export default function Ebook({ guest = false, onClose }: { guest?: boolean; onClose: () => void }) {
  const [list, setList] = useState<OnShelf[] | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [gone, setGone] = useState<OnShelf | null>(null);
  const [lacking, setLacking] = useState<OnShelf | null>(null);
  const [about, setAbout] = useState(false);
  const disk = useDisk(guest);

  const load = useCallback(async () => {
    if (guest) return setList(visit.map((v) => ({ id: v.id, title: v.title, author: v.author, format: v.format, size: v.size, hash: '', added: 0, marks: [], here: true, ...(v.place ? { place: v.place } : {}), ...(v.cover ? { cover: v.cover } : {}) })));
    try { setList(await shelf()); } catch (e: any) { setList([]); setErr(e.message); }
  }, [guest]);
  useEffect(() => { void load(); }, [load]);
  // Another device of mine put a book on the shelf or read on.
  useEffect(() => (guest ? undefined : onToolsArrived(() => void load())), [guest, load]);

  const say = (e: any) => setErr(e instanceof NotABook ? e.message : `That did not work. ${e?.message ?? ''}`);
  /** Bytes become a book on the shelf, and the book opens. `want`: the card this file was asked for. */
  const take = async (name: string, bytes: Uint8Array, opts: { show: boolean; want?: OnShelf; example?: boolean } = { show: true }) => {
    setBusy(`Opening "${name}"…`); setErr(null);
    // A breath for the page to say so: unpacking a large book takes a moment.
    await new Promise((ok) => setTimeout(ok, 30));
    try {
      const book = openBook(name, bytes), title = book.title || name.replace(/\.[a-z0-9]{1,5}(\.zip)?$/i, '') || 'Book', cover = await thumb(book);
      if (guest) {
        let v = visit.find((x) => x.size === bytes.length && x.title === title);
        if (!v) { v = { id: crypto.randomUUID(), title, author: book.author, format: book.format, size: bytes.length, bytes, ...(cover ? { cover } : {}), ...(opts.example ? { example: true as const } : {}) }; visit.unshift(v); }
        await load();
        if (opts.show) setReading({ id: v.id, title, author: book.author, book, marks: [], ...(v.place ? { place: v.place } : {}) });
        return;
      }
      const card = await addBook({ title, author: book.author, format: book.format }, bytes, cover);
      await load();
      if (opts.want && card.id !== opts.want.id) setErr(`This is another file than "${opts.want.title}" from your other device, so it stands on the shelf as a book of its own.`);
      if (opts.show) setReading({ id: card.id, title: card.title, author: card.author, book, marks: card.marks, ...(card.place ? { place: card.place } : {}) });
    } catch (e) { say(e); } finally { setBusy(null); }
  };
  const many = async (got: Promise<Taken>, want?: OnShelf) => {
    try {
      const { files, refused } = await got;
      for (const [i, f] of files.slice(0, 20).entries()) await take(f.name, f.bytes, { show: files.length === 1 || (i === 0 && !!want), ...(want ? { want } : {}) });
      if (refused.length) setErr(`${refused.map((n) => `"${n}"`).join(', ')} ${refused.length > 1 ? 'are' : 'is'} too large: books up to 80 MB can be opened.`);
    } catch (e) { say(e); }
  };
  const browse = (want?: OnShelf) => void many(pickFiles({ accept: ACCEPT, multiple: !want, maxBytes: OPEN_MAX }), want);
  const fromDisk = (want?: OnShelf) => void many(disk.open({ fits: byEnding(ACCEPT), many: want ? 1 : 20, maxBytes: OPEN_MAX }), want);
  const example = async () => { setBusy('Fetching the example book…'); try { await take(EXAMPLE.name, await exampleBook(), { show: true, example: true }); } catch (e) { say(e); setBusy(null); } };
  const pick = async (b: OnShelf) => {
    if (!b.here) return setLacking(b);
    setBusy(`Opening "${b.title}"…`); setErr(null);
    await new Promise((ok) => setTimeout(ok, 30));
    try {
      const bytes = guest ? visit.find((v) => v.id === b.id)?.bytes : await fileOf(b.id);
      if (!bytes) { setLacking(b); return; }
      setReading({ id: b.id, title: b.title, author: b.author, book: openBook(`${b.title}${ENDING[b.format]}`, bytes), marks: b.marks, ...(b.place ? { place: b.place } : {}) });
    } catch (e) { say(e); } finally { setBusy(null); }
  };
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  const drop = (e: React.DragEvent) => { if (!e.dataTransfer.files.length || reading) return; e.preventDefault(); void many(readFiles([...e.dataTransfer.files].map((file) => ({ file })), OPEN_MAX)); };

  if (reading) {
    return <Reader key={reading.id} reading={reading} guest={guest} onClose={onClose}
      onPlace={(p) => { const v = visit.find((x) => x.id === reading.id); if (v) v.place = p; }}
      onShelf={() => { setReading(null); void load(); }} />;
  }
  const none = list !== null && list.length === 0;
  return (
    <div className="backdrop top" onClick={onClose} onDragOver={keep} onDrop={drop}>
      <div className="modal ebshelf" data-ebook="shelf" onClick={(e) => e.stopPropagation()}>
        <header>
          <b className="grow">eBook</b>
          <button className="round flat" name="ebook-about" aria-label="Help" title="Help" onClick={() => setAbout(true)}><Icon d={I.info} /></button>
          <Full app="ebook" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          <div className="ebnew">
            <button name="ebook-open" disabled={!!busy} onClick={() => browse()}><Icon d={E.plus} size={18} /> Open a book</button>
            {disk.on && <button className="secondary" name="ebook-disk" disabled={!!busy} onClick={() => fromDisk()}>Open from the Disk</button>}
            {(none || (guest && !visit.some((v) => v.example))) && <button className="secondary" name="ebook-example" disabled={!!busy} onClick={() => void example()}>Try the example book</button>}
          </div>
          {busy && <p className="small muted" role="status" data-ebook-busy>{busy}</p>}
          {err && <p className="error small" role="alert">{err}</p>}
          {list && list.length > 0 && <div className="ebgrid" translate="no">
            {list.map((b) => (
              <div key={b.id} className={`ebbook${b.here ? '' : ' away'}`} data-book={b.title} data-format={b.format} data-here={b.here ? 'yes' : 'no'} data-read={b.place ? Math.round(b.place.p * 100) : undefined}>
                <button className="ebcover" name="ebook-item" title={b.here ? `Read "${b.title}"` : 'The file of this book is on another device'} onClick={() => void pick(b)} style={{ '--tint': tint(b.title) } as CSSProperties}>
                  {b.cover ? <img src={b.cover} alt="" /> : <span className="ebplain"><b>{b.title}</b>{b.author && <i>{b.author}</i>}</span>}
                  {b.place && <span className="ebbar" aria-hidden="true"><i style={{ width: `${Math.round(b.place.p * 100)}%` }} /></span>}
                </button>
                <span className="ebtitle">{b.title}</span>
                <span className="small muted ebline">{b.author || FORMAT_NAME[b.format]}</span>
                <span className="small muted ebfoot">
                  <span>{!b.here ? 'Not on this device' : b.place ? (b.place.p >= 0.995 ? 'Read' : pct(b.place.p)) : 'New'}</span>
                  <button className="round flat ebdel" aria-label={`Take ${b.title} off the shelf`} title="Take off the shelf" onClick={() => (guest ? (visit.splice(visit.findIndex((v) => v.id === b.id), 1), void load()) : setGone(b))}><Icon d={I.trash} size={17} /></button>
                </span>
              </div>
            ))}
          </div>}
          {none && !busy && <p className="ebempty muted"><Icon d={E.book} size={44} stroke={1.4} /><span>Your shelf is empty. Open a book file from your device, or drop one here.</span></p>}
          <p className="small muted">{guest
            ? `A reader for ${FORMATS}. Here a book is read in this browser for this visit: it goes to no server and is not kept.`
            : `A reader for ${FORMATS}. The files are kept encrypted on this device and go to no server. The shelf, the page where you stopped and your bookmarks are the same on all your devices.`}</p>
          {guest && <button className="secondary" name="ebook-keep" onClick={() => void needAccount('A shelf that keeps your books, the page where you stopped and your bookmarks, on all your devices, comes with a free GateCape account.')}>Keep my books on a shelf</button>}
        </div>
      </div>
      {gone && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Take "{gone.title}" off the shelf?</b>
            <p className="small muted">It leaves the shelf on all your devices, with its bookmarks and the page where you stopped, and its copy inside GateCape is deleted. The file you opened it from is not touched.</p>
            <button className="danger" name="ebook-delete" onClick={() => { const id = gone.id; setGone(null); removeBook(id).then(load).catch((e) => setErr(e.message)); }}>Take it off</button>
            <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
          </div>
        </div>
      )}
      {lacking && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setLacking(null); }}>
          <div className="modal confirm" data-ebook-lacking onClick={(e) => e.stopPropagation()}>
            <b>"{lacking.title}" is not on this device</b>
            <p className="small muted">You put this book on the shelf on another device. Book files stay on the device where they were opened. Open the same file here once ({FORMAT_NAME[lacking.format]}, {size(lacking.size)}), and you read on{lacking.place ? ` at ${pct(lacking.place.p)}, where you stopped` : ' with the same bookmarks'}.</p>
            <button name="ebook-bring" onClick={() => { const b = lacking; setLacking(null); browse(b); }}>Open its file</button>
            {disk.on && <button name="ebook-bring-disk" onClick={() => { const b = lacking; setLacking(null); fromDisk(b); }}>Open it from the Disk</button>}
            <button className="secondary" onClick={() => setLacking(null)}>Cancel</button>
          </div>
        </div>
      )}
      {about && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setAbout(false); }}>
          <div className="modal confirm ebabout" onClick={(e) => e.stopPropagation()}>
            <b>How it works</b>
            <p className="small">Open a book file from your device. The reader opens EPUB, FictionBook (.fb2 and .fb2.zip), Kindle books (.mobi, .azw3), comics packed as .cbz, and plain text.</p>
            <p className="small">Books bought in a shop are often locked to that shop's own reader (DRM). Those cannot be opened here, and the reader says so. PDF and DjVu files are not opened yet.</p>
            <p className="small">Turn the page with a tap or click on the right or left side, a swipe, the arrow keys or the space bar. A tap in the middle hides the bars. The letters, the colours of the page and scrolling instead of pages are behind the <b>Aa</b> button.</p>
            <p className="small">{guest ? 'Here nothing is kept: the book is read in this browser and goes to no server.' : 'A book file is kept encrypted on this device and goes to no server, and not to your other devices. The shelf, the page where you stopped and your bookmarks do: on another device, open the same file once and you read on where you were.'}</p>
            <p className="small">What is inside a book cannot run here: a book is shown as text and pictures, and loads nothing from the internet.</p>
            <button name="ebook-about-ok" onClick={() => setAbout(false)}>Got it</button>
          </div>
        </div>
      )}
      {disk.window}
    </div>
  );
}

interface Found { s: number; o: number; length: number; before: string; hit: string; after: string }

function Reader({ reading, guest, onClose, onShelf, onPlace }: { reading: Reading; guest: boolean; onClose: () => void; onShelf: () => void; onPlace: (p: Place) => void }) {
  const { book } = reading;
  const frame = useRef<HTMLIFrameElement>(null);
  const view = useRef<View | null>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const [look, setLook] = useState<Look>(readLook);
  const [dark, setDark] = useState(() => getTheme() === 'dark');
  const [panel, setPanel] = useState<null | 'toc' | 'marks' | 'find' | 'look'>(null);
  const [bare, setBare] = useState(false);
  const [marks, setMarksNow] = useState<Mark[]>(reading.marks);
  const [trail, setTrail] = useState<Pos[]>([]);
  const [web, setWeb] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [elsewhere, setElsewhere] = useState<Place | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [seeking, setSeeking] = useState(false);
  const search = useRef(0);
  const lookR = useRef(look); lookR.current = look;
  const panelR = useRef(panel); panelR.current = panel;
  const place = useRef<Place | undefined>(reading.place);
  const told = useRef(reading.place?.at ?? 0);
  const timer = useRef(0);

  // How much of the book lies before each section.
  const before = useMemo(() => { const out = [0]; for (const s of book.sections) out.push(out[out.length - 1] + s.chars); return out; }, [book]);
  const total = Math.max(1, before[before.length - 1]);
  const share = useCallback((p: Pos) => (p.s === book.sections.length - 1 && p.page >= p.pages - 1 ? 1 : (before[p.s] + book.sections[p.s].chars * (p.page / Math.max(1, p.pages))) / total), [before, book, total]);

  /** Keeps the place: on this device at once, for the other devices when the book is left. */
  const save = useCallback(async (tell: boolean): Promise<void> => {
    clearTimeout(timer.current);
    const p = place.current;
    if (!p) return;
    onPlace(p);
    if (guest || (tell && told.current === p.at)) return;
    if (tell) told.current = p.at;
    await setPlace(reading.id, p, tell).catch(() => {});
  }, [guest, onPlace, reading.id]);

  useEffect(() => {
    if (!frame.current) return;
    const v = new View(frame.current, book, lookR.current, getTheme() === 'dark', {
      moved: (p) => {
        setPos(p);
        const now: Place = { s: p.s, o: p.o, k: p.k, p: Math.max(0, Math.min(1, share(p))), at: Date.now() };
        if (place.current && place.current.s === now.s && place.current.o === now.o && place.current.k === now.k) return;
        place.current = now;
        clearTimeout(timer.current); timer.current = window.setTimeout(() => void save(false), 900);
      },
      web: setWeb,
      jumped: (from) => setTrail((t) => [...t.slice(-20), from]),
      tap: () => (panelR.current ? setPanel(null) : setBare((b) => !b)),
      key: (e) => onKey.current(e),
      failed: setErr,
    });
    view.current = v;
    const at = reading.place;
    void v.open(at?.s ?? 0, at ? { o: at.o, k: at.k } : { o: 0 });
    return () => { v.destroy(); view.current = null; };
  }, [book]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the book, or the page going away: the place is kept and told.
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'hidden') void save(true); };
    document.addEventListener('visibilitychange', on); window.addEventListener('pagehide', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('pagehide', on); void save(true); };
  }, [save]);
  useEffect(() => onTheme(() => setDark(getTheme() === 'dark')), []);
  useEffect(() => { view.current?.setLook(look, dark); }, [look, dark]);
  // The same book is being read on another device: its place is offered, never jumped to.
  useEffect(() => (guest ? undefined : onToolsArrived(() => void shelf().then((l) => {
    const c = l.find((x) => x.id === reading.id), mine = place.current;
    if (!c) return;
    setMarksNow(c.marks);
    // The letters and the page, chosen on another device, come too.
    setLook((l) => { const n = readLook(); return JSON.stringify(n) === JSON.stringify(l) ? l : n; });
    if (c.place && c.place.at > (mine?.at ?? 0) && (c.place.s !== mine?.s || c.place.o !== mine?.o)) setElsewhere(c.place);
  }).catch(() => {}))), [guest, reading.id]);

  const go = (s: number, at: Parameters<View['open']>[1], remember = true) => {
    const v = view.current; if (!v) return;
    if (remember && pos) setTrail((t) => [...t.slice(-20), pos]);
    setElsewhere(null);
    if (s === v.pos.s && v.ready) v.go(at ?? { o: 0 }); else void v.open(s, at);
  };
  const back = () => { const p = trail[trail.length - 1]; if (!p) return; setTrail(trail.slice(0, -1)); go(p.s, { o: p.o, k: p.k }, false); };
  const changeLook = (l: Partial<Look>) => { const n = { ...look, ...l }; setLook(n); writeLook(n); };
  const resize = (step: number) => { const i = SIZES.indexOf(look.size), n = SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? 3 : i) + step))]; if (n !== look.size) changeLook({ size: n }); };

  const onKey = useRef((_e: KeyboardEvent) => {});
  onKey.current = (e: KeyboardEvent) => {
    const v = view.current;
    if (!v || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      // First what lies on top; then the window closes, as everywhere.
      if (web) setWeb(null); else if (panel) setPanel(null); else if ((e.target as Node | null)?.ownerDocument !== document) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); else return;
      e.preventDefault(); e.stopPropagation(); return;
    }
    const on = e.target as HTMLElement | null;
    if (on?.closest?.('input, textarea, select') || (e.key === ' ' && on?.closest?.('button, a'))) return;
    const turn = (f: () => void) => { e.preventDefault(); f(); };
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) turn(() => v.next());
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) turn(() => v.prev());
    else if (e.key === 'Home') turn(() => go(0, { o: 0 }));
    else if (e.key === 'End') turn(() => go(book.sections.length - 1, { end: true }));
  };
  useEffect(() => { const on = (e: KeyboardEvent) => onKey.current(e); window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true); }, []);

  // ---------- bookmarks ----------
  const marked = pos ? marks.findIndex((m) => m.s === pos.s && m.o === pos.o) : -1;
  const keepMarks = (m: Mark[]) => { setMarksNow(m); void setMarks(reading.id, m).catch((e) => setErr(e.message)); };
  const toggleMark = () => {
    if (!pos || !view.current) return;
    if (guest) return void needAccount('Bookmarks are kept on your shelf, which comes with a free GateCape account.');
    if (marked >= 0) return keepMarks(marks.filter((_, i) => i !== marked));
    keepMarks([...marks, { s: pos.s, o: pos.o, words: view.current.words() || `Page ${pos.page + 1}`, at: Date.now() }].sort((a, b) => a.s - b.s || a.o - b.o));
  };

  // ---------- search ----------
  const seek = async () => {
    const q = query.trim().toLowerCase(), mine = ++search.current;
    if (q.length < 2) return setFound(null);
    setSeeking(true); setFound([]);
    const out: Found[] = [];
    for (let s = 0; s < book.sections.length && out.length < 200; s++) {
      // Now and then a breath, so that the page stays alive in a long book.
      if (s % 4 === 3) await new Promise((ok) => setTimeout(ok, 0));
      if (mine !== search.current) return;
      let words = '';
      try { words = wordsOf(view.current?.pos.s === s ? view.current.prepared(s) : prepare(book, s)); } catch { continue; }
      const low = words.toLowerCase();
      if (low.length !== words.length) continue;
      for (let at = low.indexOf(q); at >= 0 && out.length < 200; at = low.indexOf(q, at + q.length)) out.push({ s, o: at, length: q.length, before: words.slice(Math.max(0, at - 40), at).replace(/\s+/g, ' '), hit: words.slice(at, at + q.length), after: words.slice(at + q.length, at + q.length + 60).replace(/\s+/g, ' ') });
      if (out.length && s % 4 === 0) setFound([...out]);
    }
    if (mine !== search.current) return;
    setFound(out); setSeeking(false);
  };

  const chapter = useMemo(() => {
    if (!pos) return '';
    let t = '';
    for (const i of book.toc) { if (i.s > pos.s) break; t = i.title; }
    return t;
  }, [book, pos]);
  const here = useMemo(() => { if (!pos) return -1; let at = -1; book.toc.forEach((i, n) => { if (i.s <= pos.s) at = n; }); return at; }, [book, pos]);
  const read = pos ? share(pos) : reading.place?.p ?? 0;
  const paper = paperOf(look, dark);
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
  const tab = (id: 'toc' | 'marks' | 'find', label: string) => <button role="tab" aria-selected={panel === id} className={panel === id ? 'on' : ''} name={`ebook-tab-${id}`} onClick={() => setPanel(id)}>{label}</button>;
  const pickAt = (f: () => void) => () => { f(); if (narrow) setPanel(null); };
  const seg = <T extends string | number>(name: string, value: T, options: [T, string][], set: (v: T) => void) => (
    <div className="ebseg" role="group" data-seg={name}>{options.map(([v, label]) => <button key={String(v)} className={v === value ? 'on' : ''} aria-pressed={v === value} name={`ebook-${name}-${v}`} onClick={() => set(v)}>{label}</button>)}</div>
  );

  return (
    <div className="backdrop top ebback" onClick={onClose}>
      <div className={`modal ebwin${bare ? ' bare' : ''}`} data-ebook="reader" data-book={reading.title} data-format={book.format} data-ready={pos ? 'yes' : 'no'} data-s={pos?.s} data-o={pos?.o} data-page={pos?.page} data-pages={pos?.pages} data-read={Math.round(read * 100)} data-flow={look.flow} data-theme={look.theme} data-size={look.size}
        style={{ '--paper': paper.bg, '--ink': paper.fg, '--inksoft': paper.soft } as CSSProperties} onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="round flat" name="ebook-back" aria-label="The shelf" title="The shelf" onClick={() => void save(true).then(onShelf)}><Icon d={I.back} /></button>
          <span className="grow ebhead"><b>{reading.title}</b>{chapter && chapter !== reading.title && <span className="small muted" data-chapter>{chapter}</span>}</span>
          <button className={`round flat${panel && panel !== 'look' ? ' on' : ''}`} name="ebook-contents" aria-label="Contents, bookmarks and search" title="Contents, bookmarks and search" onClick={() => setPanel(panel && panel !== 'look' ? null : 'toc')}><Icon d={E.list} /></button>
          <button className={`round flat${marked >= 0 ? ' on marked' : ''}`} name="ebook-mark" aria-pressed={marked >= 0} aria-label={marked >= 0 ? 'Remove the bookmark' : 'Put a bookmark here'} title={marked >= 0 ? 'Remove the bookmark' : 'Put a bookmark here'} onClick={toggleMark}><Icon d={E.mark} /></button>
          <button className={`round flat${panel === 'look' ? ' on' : ''}`} name="ebook-look" aria-label="Letters and page" title="Letters and page" onClick={() => setPanel(panel === 'look' ? null : 'look')}><Icon d={E.look} /></button>
          <Full app="ebook" wide />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="ebmain">
          <iframe ref={frame} className="ebframe" name="ebook-frame" title={reading.title} sandbox="allow-same-origin" referrerPolicy="no-referrer" />
          {!pos && <div className="ebwait"><span className="spinner" /></div>}
          {(trail.length > 0 || elsewhere) && <div className="ebchips">
            {trail.length > 0 && <button name="ebook-return" onClick={back}><Icon d={E.left} size={16} /> Back to where I was</button>}
            {elsewhere && <button name="ebook-elsewhere" onClick={() => go(elsewhere.s, { o: elsewhere.o, k: elsewhere.k })}>On another device you are at {pct(elsewhere.p)}. Go there</button>}
          </div>}
          {panel && panel !== 'look' && (
            <aside className="ebpanel" data-panel={panel}>
              <div className="ebtabs" role="tablist">{tab('toc', 'Contents')}{tab('marks', `Bookmarks${marks.length ? ` (${marks.length})` : ''}`)}{tab('find', 'Search')}</div>
              {panel === 'toc' && <div className="eblist">
                {book.toc.length === 0 && <p className="small muted">{book.format === 'cbz' ? `${book.sections.length} pages.` : 'This book has no table of contents.'}</p>}
                {book.toc.map((i, n) => <button key={n} className={n === here ? 'on' : ''} name="ebook-toc" data-depth={i.depth} style={{ paddingLeft: 12 + i.depth * 16 }} onClick={pickAt(() => go(i.s, i.id ? { id: i.id } : { o: 0 }))}>{i.title}</button>)}
              </div>}
              {panel === 'marks' && <div className="eblist">
                {marks.length === 0 && <p className="small muted">{guest ? 'Bookmarks are kept on a shelf of your own, with a free GateCape account.' : 'No bookmarks yet. The bookmark button above puts one on the page you are reading.'}</p>}
                {marks.map((m, n) => <span key={`${m.s}.${m.o}`} className="ebmark" data-mark={n}>
                  <button name="ebook-tomark" onClick={pickAt(() => go(m.s, { o: m.o }))}><span>{m.words}</span><span className="small muted">{pct((before[Math.min(m.s, before.length - 1)] ?? 0) / total)}</span></button>
                  <button className="round flat" aria-label="Remove this bookmark" title="Remove" onClick={() => keepMarks(marks.filter((_, i) => i !== n))}><Icon d={I.close} size={16} /></button>
                </span>)}
              </div>}
              {panel === 'find' && <div className="eblist">
                <form className="ebfind" onSubmit={(e) => { e.preventDefault(); void seek(); }}>
                  <input name="ebook-query" aria-label="Words to find in this book" placeholder="Find in this book" autoFocus={!narrow} autoComplete="off" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} />
                  <button name="ebook-find" aria-label="Search"><Icon d={I.search} size={18} /></button>
                </form>
                {found !== null && <p className="small muted" data-found={seeking ? 'busy' : found.length}>{seeking ? 'Searching…' : found.length === 0 ? 'Nothing found.' : found.length >= 200 ? 'The first 200 places:' : `${found.length} ${found.length === 1 ? 'place' : 'places'}:`}</p>}
                {found?.map((f, n) => <button key={n} name="ebook-hit" className="ebhit" onClick={pickAt(() => go(f.s, { find: f.o, length: f.length }))}><span>{f.before}<mark>{f.hit}</mark>{f.after}</span></button>)}
              </div>}
            </aside>
          )}
          {panel === 'look' && (
            <aside className="ebpanel eblook" data-panel="look">
              <div className="eblrow"><span>Letters</span><div className="ebseg"><button name="ebook-smaller" aria-label="Smaller letters" disabled={look.size <= SIZES[0]} onClick={() => resize(-1)}>A−</button><span className="ebsize" data-size>{look.size} %</span><button name="ebook-larger" aria-label="Larger letters" disabled={look.size >= SIZES[SIZES.length - 1]} onClick={() => resize(1)}>A+</button></div></div>
              <div className="eblrow"><span>Kind</span>{seg('font', look.font, [['serif', 'Serif'], ['sans', 'Sans'], ['book', 'The book\u2019s']], (font) => changeLook({ font }))}</div>
              <div className="eblrow"><span>Page</span><div className="ebseg ebpapers">{(['auto', 'light', 'sepia', 'dark'] as const).map((t) => <button key={t} name={`ebook-theme-${t}`} className={look.theme === t ? 'on' : ''} aria-pressed={look.theme === t} style={t === 'auto' ? undefined : { background: PAPER[t].bg, color: PAPER[t].fg }} onClick={() => changeLook({ theme: t })}>{t === 'auto' ? 'As the app' : t === 'light' ? 'White' : t === 'sepia' ? 'Sepia' : 'Dark'}</button>)}</div></div>
              <div className="eblrow"><span>Lines</span>{seg<0 | 1 | 2>('lines', look.lines, [[0, 'Close'], [1, 'Usual'], [2, 'Wide']], (lines) => changeLook({ lines }))}</div>
              <div className="eblrow"><span>Edges</span>{seg<0 | 1 | 2>('edges', look.edges, [[0, 'Narrow'], [1, 'Usual'], [2, 'Wide']], (edges) => changeLook({ edges }))}</div>
              <div className="eblrow"><span>Read by</span>{seg('flow', look.flow, [['pages', 'Pages'], ['scroll', 'Scrolling']], (flow) => changeLook({ flow }))}</div>
              <p className="small muted">One choice for all your books{guest ? '.' : ', on all your devices.'}</p>
            </aside>
          )}
        </div>
        <footer className="ebfoot2">
          <button className="round flat" name="ebook-prev" aria-label="Page back" title="Page back" disabled={!pos || (pos.s === 0 && pos.page === 0)} onClick={() => view.current?.prev()}><Icon d={E.left} /></button>
          <input type="range" name="ebook-seek" aria-label="Place in the book" min={0} max={1000} value={Math.round(read * 1000)} onChange={(e) => {
            const want = (Number(e.target.value) / 1000) * total;
            let s = before.findIndex((b, i) => i > 0 && b > want) - 1; if (s < 0) s = book.sections.length - 1;
            go(s, { o: Math.floor(Math.max(0, want - before[s])) }, false);
          }} />
          <span className="small ebwhere" role="status" data-where>{err ? <span className="error">{err}</span> : pos ? <>{book.format === 'cbz' ? `Page ${pos.s + 1} of ${book.sections.length}` : `${pos.page + 1} of ${pos.pages}`} <b>{pct(read)}</b></> : ''}</span>
          <button className="round flat" name="ebook-next" aria-label="Next page" title="Next page" disabled={!pos || (pos.s === book.sections.length - 1 && pos.page >= pos.pages - 1)} onClick={() => view.current?.next()}><Icon d={E.right} /></button>
        </footer>
        {web && (
          <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setWeb(null); }}>
            <div className="modal confirm" role="dialog" data-ebook-web onClick={(e) => e.stopPropagation()}>
              <b>Open this link from the book?</b>
              <p className="small eburl">{web}</p>
              <p className="small muted">It leads out of the book, to a place on the internet. It opens in your browser.</p>
              <a className="ebgo" href={web} target="_blank" rel="noopener noreferrer nofollow" data-web-go onClick={() => setWeb(null)}>Open</a>
              <button className="secondary" name="ebook-web-no" onClick={() => setWeb(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
