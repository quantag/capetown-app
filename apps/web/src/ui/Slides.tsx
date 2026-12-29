// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent as PE, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { EditorView } from 'prosemirror-view';
import { undoDepth, redoDepth } from 'prosemirror-history';
import type { Command } from 'prosemirror-state';
import { isLocked, onLock } from '../lib/applock';
import { linkHref } from '../lib/paper/model';
import { GRIPS, again, between, copyOf, ends, hollow, lined, lines, pull, reshaped, resized, snap, spread, stacked, type Edge, type Grip } from '../lib/slides/arrange';
import { FILE_LABEL, FILE_MAX, OPENS, asFile, fileName, openFile, pictureFile } from '../lib/slides/files';
import { ITEMS_MAX, LAYOUTS, LAYOUT_NAMES, NAME_MAX, NOTES_MAX, SLIDES_MAX, THEME_IDS, W, blank, deckFrom, hasOwn, isEmpty, newId, newSlide, para, places, plain, relay, slideName, type Align, type Box, type Deck, type DeckInfo, type Font, type Item, type Layout, type Line, type Para, type Pic, type Role, type Shape, type Slide } from '../lib/slides/model';
import { OFFERED, outline } from '../lib/slides/shapes';
import { deleteDeck, listDecks, loadDeck, saveDeck } from '../lib/slides/store';
import { aligned, css, flag, inColour, inFont, inSize, linked, listed, lookAt, lookOf, onAll, paras, redo, schema, stateOf, undo, type Flag, type Look } from '../lib/slides/text';
import { THEMES, dress, palette } from '../lib/slides/themes';
import { onToolsArrived } from '../lib/tools/changed';
import { onDocArrived } from '../lib/tools/docs';
import { takeKept, type Work } from '../lib/handOver';
import { dateTime } from '../lib/time';
import { Full } from './Full';
import { SaveWork } from './KeepWork';
import { ItemInside, SlideView, placeOf, slideVars } from './SlideView';
import { SlideShow } from './SlideShow';
import { byEnding, useDisk, type DiskDoor } from './useDisk';
import { I, Icon } from './icons';
import SLIDE_CSS from './slide.css?inline';
import './paper.css';
import './slides.css';

/** What the window that sends a presentation to a chat gets (ui/SlidesInChats.tsx). */
export interface SendProps { deck: Deck; onClose: () => void; onSent: (to: string) => void }
type Say = (deck: Deck, note?: string) => void;

/**
 * Slides, a tool in Apps: presentations, made and shown on the device. What a presentation is, its themes and its
 * files live in lib/slides; this file is the window: the list, the row of slides, and the stage where one of them is
 * worked on. How a slide looks is drawn in one place for all of them (ui/SlideView.tsx).
 *
 * `guest`: on the public page, with no account, as Documents has it (ui/Paper.tsx). `Send`: sends it to a chat.
 */
export default function Slides({ guest = false, onClose, Send }: { guest?: boolean; onClose: () => void; Send?: ComponentType<SendProps> }) {
  const [open, setOpen] = useState<{ deck: Deck; note: string } | null>(null), [turn, setTurn] = useState(0), disk = useDisk(guest);
  const came = useCallback((id: string, gone: boolean) => {
    if (gone) return setOpen(null);
    loadDeck(id).then((deck) => { if (deck) { setOpen({ deck, note: '' }); setTurn((n) => n + 1); } }).catch(() => {});
  }, []);
  useEffect(() => { const id = takeKept(); if (id) loadDeck(id).then((deck) => { if (deck) setOpen({ deck, note: '' }); }).catch(() => {}); }, []);
  return <>{open
    ? <Editor key={`${open.deck.id} ${turn}`} disk={disk} start={open.deck} note={open.note} guest={guest} Send={Send} onCame={came} onBack={() => setOpen(null)} onClose={onClose} />
    : <Shelf disk={disk} guest={guest} onOpen={(deck, note = '') => setOpen({ deck, note })} onClose={onClose} />}{disk.window}</>;
}

const P = {
  deck: <><rect x="3" y="4.500" width="18" height="12" rx="1.500" /><path d="M12 16.500v3.500M8.500 20.500h7M8 13v-2.500M12 13V8M16 13v-4" /></>,
  play: <path d="M7 4.500v15l12.500-7.500z" />,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />, redo: <path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  slide: <><rect x="3" y="5" width="18" height="13" rx="1.500" /><path d="M12 8.500v6M9 11.500h6" /></>,
  text: <path d="M5 7V5h14v2M12 5v14M9.500 19h5" />,
  shape: <><rect x="3.500" y="9.500" width="11" height="11" rx="1" /><path d="M9 6.500a6 6 0 1 1 8.500 8.500" /></>,
  image: <><rect x="3.500" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.500" /><path d="M4 17l5-4.500 3.500 3 3-2.500 5 4" /></>,
  bold: <path d="M7 5h6a3.500 3.500 0 0 1 0 7H7zM7 12h7a3.500 3.500 0 0 1 0 7H7z" />, italic: <path d="M10.500 5h6M7.500 19h6M14 5l-4 14" />, under: <path d="M7 4.500v6.500a5 5 0 0 0 10 0V4.500M6 20h12" />,
  color: <path d="M6.500 16.500 12 4.500l5.500 12M8.500 12.500h7" />,
  fill: <path d="M5 11.500 11.500 5l6.500 6.500-6.500 6.500zM11.500 5 9 2.500M5.500 11.500h12M20 15.500c1 1.500 1.500 2.300 1.500 3a1.500 1.500 0 0 1-3 0c0-.700.500-1.500 1.500-3z" />,
  line: <path d="M4.500 16.500l10-10 3 3-10 10H4.500zM12 9l3 3" />,
  left: <path d="M4 6h16M4 10.500h10M4 15h16M4 19.500h10" />, center: <path d="M4 6h16M7 10.500h10M4 15h16M7 19.500h10" />, right: <path d="M4 6h16M10 10.500h10M4 15h16M10 19.500h10" />, justify: <path d="M4 6h16M4 10.500h16M4 15h16M4 19.500h16" />,
  bullets: <><path d="M9 6.500h11M9 12h11M9 17.500h11" /><circle cx="4.750" cy="6.500" r="1" /><circle cx="4.750" cy="12" r="1" /><circle cx="4.750" cy="17.500" r="1" /></>,
  numbers: <path d="M10 6.500h10M10 12h10M10 17.500h10M4 5l1.500-.500v4.500M3.800 14.300c.300-1.300 2.700-1.300 2.700.200 0 1-2.700 2-2.700 3.500h2.900" />,
  link: <path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" />,
  layers: <path d="M12 4l8.500 4.500L12 13 3.500 8.500zM3.500 12.500 12 17l8.500-4.500M3.500 16.500 12 21l8.500-4.500" />,
  theme: <><path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.500 0 2-1 1.500-2-.700-1.500.300-2.500 1.500-2.500h2.500a3 3 0 0 0 3-3c0-5.300-3.800-9.500-8.500-9.500z" /><circle cx="8" cy="10" r="1" /><circle cx="12" cy="7.500" r="1" /><circle cx="16" cy="10" r="1" /></>,
  layout: <><rect x="3.500" y="5" width="17" height="14" rx="1.500" /><path d="M3.500 9.500h17M12 9.500V19" /></>,
  down: <path d="M7 10l5 5 5-5" />, plus: <path d="M12 5v14M5 12h14" />,
};
const WHAT = `Presentations with text, pictures and shapes. Opens and saves ${FILE_LABEL.toLowerCase().replace('file', 'files')}.`;
const SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 88, 120];
const INKS: [string, string][] = [['#ffffff', 'White'], ['#000000', 'Black'], ['#6b7280', 'Grey'], ['#c0392b', 'Red'], ['#e67e22', 'Orange'], ['#f1c40f', 'Yellow'], ['#27ae60', 'Green'], ['#16a085', 'Teal'], ['#2980b9', 'Blue'], ['#8e44ad', 'Purple'], ['#e84393', 'Pink'], ['#8d6e63', 'Brown']];
const OF_THEME: [string, string][] = [['fg', 'The text'], ['bg', 'The background'], ['soft', 'Quiet text'], ['a1', 'Theme 1'], ['a2', 'Theme 2'], ['a3', 'Theme 3'], ['a4', 'Theme 4'], ['a5', 'Theme 5'], ['a6', 'Theme 6']];
const ALIGNED: [Align | null, string, ReactNode][] = [[null, 'Left', P.left], ['center', 'Centre', P.center], ['right', 'Right', P.right], ['justify', 'Both edges', P.justify]];
const PROMPT: Record<Role, string> = { title: 'Title', sub: 'Subtitle', body: 'Text', pic: 'Picture' };
const CLIP = 'application/x-gatecape-slide', STEPS = 100;
const narrow = () => innerWidth <= 760;

// ---------- the list ----------
function Shelf({ disk, guest, onOpen, onClose }: { disk: DiskDoor; guest: boolean; onOpen: Say; onClose: () => void }) {
  const [list, setList] = useState<DeckInfo[] | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [gone, setGone] = useState<DeckInfo | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = () => listDecks().then(setList).catch((e) => { setList([]); setErr(e.message); });
  useEffect(() => { void load(); return onToolsArrived(() => { void load(); }); }, []);
  /** A name no other presentation has. */
  const free = async (base: string) => { const names = new Set((await listDecks()).map((x) => x.name)), b = base.slice(0, NAME_MAX - 5); let n = 1; while (names.has(n === 1 ? base : `${b} ${n}`)) n++; return n === 1 ? base : `${b} ${n}`; };
  const make = async (d: Deck, note?: string) => { setErr(null); try { const deck = { ...d, name: await free(d.name) }; await saveDeck(deck); onOpen(deck, note); } catch (e: any) { setErr(e?.message ?? 'That did not work.'); } };
  const open = (id: string) => loadDeck(id).then((d) => (d ? onOpen(d) : setErr('This presentation could not be opened.'))).catch((e) => setErr(e.message));
  const read = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setBusy(true);
    try { const o = await openFile(f); await make(o.deck, o.note); } catch (e: any) { setErr(e?.message ?? 'This file could not be opened.'); } finally { setBusy(false); }
  };
  const fromDisk = async () => { setErr(null); const f = (await disk.open({ fits: byEnding(OPENS), maxBytes: FILE_MAX })).files[0]; if (f) await read(new File([f.bytes], f.name, { type: f.type })); };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal ppshelf sdshelf" onClick={(e) => e.stopPropagation()}>
        <header><b>Slides</b><Full app="slides" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="ppnew">
            <button name="slides-new" onClick={() => void make(blank('Presentation'))}><Icon d={P.plus} size={18} /> New presentation</button>
            <button className="secondary" name="slides-open" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Opening…' : 'Open a file'}</button>
            {disk.on && <button className="secondary" name="slides-disk" disabled={busy} onClick={() => void fromDisk()}>Open from the Disk</button>}
            <input ref={file} type="file" name="slides-file" accept={OPENS} hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {err && <p className="error small" role="alert">{err}</p>}
          {list?.map((s) => (
            <div key={s.id} className="pprow" data-deck={s.name}>
              <button className="rowbtn" name="slides-item" onClick={() => open(s.id)}>
                <span className="ppmark" aria-hidden="true"><Icon d={P.deck} size={22} /></span>
                <span className="grow"><span className="rowtitle" translate="no">{s.name}</span><span className="small muted">Changed {dateTime(s.at)}</span></span>
              </button>
              <button className="round flat" aria-label={`Delete ${s.name}`} title="Delete" onClick={() => setGone(s)}><Icon d={I.trash} size={20} /></button>
            </div>
          ))}
          <p className="small muted">{WHAT} {guest ? 'Here they are drafts in this browser and go to no server. Open one and press Save to keep it in GateCape or as a file.' : 'They are kept encrypted on your devices: a presentation made here appears on your other devices, and the server cannot read it. Files are made and read on the device.'}</p>
        </div>
      </div>
      {gone && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Delete "{gone.name}"?</b>
            <p className="small muted">{guest ? 'It cannot be brought back.' : 'It is deleted on your other devices too and cannot be brought back.'}</p>
            <button className="danger" name="slides-delete" onClick={() => { deleteDeck(gone.id).then(load).catch((e) => setErr(e.message)); setGone(null); }}>Delete</button>
            <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- the text of one box, being written ----------
/** The editor in the place where the text stands. It lives as long as the box is written in; every change goes out at once. */
const TextHost = memo(function TextHost({ text, all, onView, onText, onLook, onBold }: { text: Para[]; all: boolean; onView: (v: EditorView | null) => void; onText: (t: Para[]) => void; onLook: () => void; onBold: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const v: EditorView = new EditorView(host.current!, {
      state: stateOf(text, all),
      attributes: { class: 'svw', translate: 'no', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Text on the slide', spellcheck: 'true' },
      dispatchTransaction(tr) { v.updateState(v.state.apply(tr)); if (tr.docChanged) onText(paras(v.state.doc)); onLook(); },
      // A title is bold by itself, which the editor does not know: the button does (Editor.bolder).
      handleKeyDown(_v, e) { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') { onBold(); return true; } return false; },
      handleClickOn(_v, _pos, _node, _np, e) { if ((e.target as Element).closest?.('a')) e.preventDefault(); return false; },
    });
    onView(v); v.focus();
    return () => { onView(null); v.destroy(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={host} className="sdhost" />;
}, () => true);

// ---------- the row of slides ----------
type DeckLook = Pick<Deck, 'own' | 'theme' | 'h' | 'pics' | 'backs'>;
const Thumb = memo(function Thumb({ look, slide, n, on, mark, onPress, onDots, onHold }: { look: DeckLook; slide: Slide; n: number; on: boolean; mark: '' | 'before' | 'after'; onPress: (id: string) => void; onDots: (id: string, e: HTMLElement) => void; onHold: (id: string, e: PE) => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { if (on) root.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [on]);
  return (
    <div ref={root} className={`sdthumb${on ? ' on' : ''}${slide.hidden ? ' off' : ''} ${mark}`} data-slide={n} style={{ '--ratio': look.h / W } as React.CSSProperties} onContextMenu={(e) => { e.preventDefault(); onPress(slide.id); onDots(slide.id, e.currentTarget); }}>
      <span className="num" aria-hidden="true">{n}</span>
      <button className="pic" name="slides-pick" aria-label={`Slide ${n}${slideName(slide) ? `: ${slideName(slide)}` : ''}${slide.hidden ? ', left out' : ''}`} aria-current={on || undefined} onPointerDown={(e) => onHold(slide.id, e)} onClick={() => onPress(slide.id)}><SlideView deck={look} slide={slide} /></button>
      <button className="sddots" name="slides-dots" aria-label={`Slide ${n}: more`} title="More" onClick={(e) => onDots(slide.id, e.currentTarget)}><Icon d={I.more} size={18} /></button>
    </div>
  );
});

// ---------- the presentation being worked on ----------
type Menu = 'add' | 'layout' | 'shape' | 'size' | 'color' | 'fill' | 'line' | 'bg' | 'align' | 'arrange' | 'theme' | 'slide' | 'more';
interface Step { deck: Deck; at: string }
type Drag =
  | { kind: 'move'; x: number; y: number; from: Item[]; before: Step; moved: boolean; edit: string | null; ids: string[] }
  | { kind: 'size'; x: number; y: number; grip: Grip; from: Item; before: Step; moved: boolean }
  | { kind: 'end'; which: 0 | 1; from: Line; x: number; y: number; before: Step; moved: boolean }
  | { kind: 'turn'; from: Item; x: number; y: number; before: Step; moved: boolean }
  | { kind: 'net'; x: number; y: number; had: string[]; moved: boolean };
/** Where each presentation was left: it opens there again, also when it came anew from another device. */
const left = new Map<string, string>();

function Editor({ disk, start, note, guest, Send, onBack, onClose, onCame }: { disk: DiskDoor; start: Deck; note: string; guest: boolean; Send?: ComponentType<SendProps>; onBack: () => void; onClose: () => void; onCame: (id: string, gone: boolean) => void }) {
  const [deck, setDeck] = useState(start), [cur, setCurState] = useState(() => (start.slides.find((s) => s.id === left.get(start.id)) ?? start.slides[0]).id);
  const [sel, setSelState] = useState<string[]>([]), [edit, setEdit] = useState<{ id: string; all: boolean } | null>(null);
  const [menu, setMenu] = useState<{ which: Menu; x: number; y: number } | null>(null), [ask, setAsk] = useState<{ what: 'link' | 'alt'; text: string } | null>(null);
  const [name, setName] = useState<string | null>(null), [about, setAbout] = useState(false), [toKeep, setToKeep] = useState<Work | null>(null), [sending, setSending] = useState<Deck | null>(null), [show, setShow] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null), [said, setSaid] = useState(note), [done, setDone] = useState(''), [small, setSmall] = useState(true), [notes, setNotes] = useState(() => !narrow() && innerHeight > 620);
  const [size, setSize] = useState({ w: 800, h: 450 }), [guides, setGuides] = useState<{ v: number | null; h: number | null } | null>(null), [net, setNet] = useState<{ x: number; y: number; w: number; h: number } | null>(null), [carry, setCarry] = useState<{ id: string; at: number } | null>(null), [, setTick] = useState(0);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null), row = useRef<HTMLDivElement>(null), picture = useRef<HTMLInputElement>(null);
  const deckR = useRef(start), curR = useRef(cur), selR = useRef<string[]>([]), view = useRef<EditorView | null>(null);
  const editing = useRef<{ id: string; before: Step; changed: boolean; fresh: boolean } | null>(null), drag = useRef<Drag | null>(null), swap = useRef<string | null>(null);
  const back = useRef<Step[]>([]), ahead = useRef<Step[]>([]), last = useRef({ tag: '', at: 0 }), measure = useRef(new Set<string>());
  const dirty = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => disk.cancel, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- keeping ----------
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const d = { ...deckR.current, at: Date.now() };
    deckR.current = d;
    saveDeck(d).then(setSmall).catch((e) => { dirty.current = true; setErr(`Could not save: ${e.message}`); });
  }, []);
  const live = (d: Deck) => { deckR.current = d; setDeck(d); dirty.current = true; clearTimeout(timer.current); timer.current = setTimeout(flush, 700); };
  // The same presentation comes from another device while it is open here: as in Documents, what was changed here in the last moment is kept beside it.
  useEffect(() => onDocArrived((k, id, gone) => {
    if (k !== 'deck' || id !== deckR.current.id) return;
    clearTimeout(timer.current);
    if (dirty.current) {
      dirty.current = false;
      const d = deckR.current;
      void saveDeck({ ...d, id: crypto.randomUUID(), name: `${d.name.slice(0, NAME_MAX - 13)} (other copy)`, at: Date.now() }).catch(() => {});
    }
    onCame(id, gone);
  }), [onCame]);
  useEffect(() => {
    const away = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', flush); flush(); };
  }, [flush]);

  if (import.meta.env.DEV) (window as any).__slides = () => deckR.current;

  // ---------- steps back and forward ----------
  const here = (): Step => ({ deck: deckR.current, at: curR.current });
  const push = (s: Step) => { back.current.push(s); if (back.current.length > STEPS) back.current.shift(); ahead.current = []; };
  /** A change. Changes with the same `tag` shortly after each other are one step back; while text is written, everything up to its end is. */
  const commit = (d: Deck, tag = '') => {
    if (d === deckR.current) return;
    setErr(null);
    if (editing.current) editing.current.changed = true;
    else { const t = Date.now(); if (!tag || tag !== last.current.tag || t - last.current.at > 1200) push(here()); last.current = { tag, at: t }; }
    live(d);
  };
  const setSel = (ids: string[]) => { selR.current = ids; setSelState(ids); };
  const setCur = (id: string) => { curR.current = id; left.set(start.id, id); setCurState(id); };
  const slideNow = () => deckR.current.slides.find((s) => s.id === curR.current) ?? deckR.current.slides[0];
  const withSlide = (f: (s: Slide) => Slide, id = curR.current): Deck => ({ ...deckR.current, slides: deckR.current.slides.map((s) => (s.id === id ? f(s) : s)) });
  const withItems = (f: (l: Item[]) => Item[]): Deck => withSlide((s) => ({ ...s, items: f(s.items) }));
  const patch = (ids: string[], f: (i: Item) => Item): Deck => withItems((l) => l.map((i) => (ids.includes(i.id) ? f(i) : i)));

  /** The writing ends: it becomes one step back, and a text box nothing was written in goes. */
  const endEdit = () => {
    const e = editing.current; if (!e) return;
    editing.current = null; setEdit(null);
    const i = slideNow().items.find((x) => x.id === e.id);
    if (i && i.k === 'box' && !i.role && i.shape === 'none' && hollow(i)) { live(withItems((l) => l.filter((x) => x.id !== e.id))); setSel([]); if (e.fresh && !e.changed) back.current.pop(); else if (e.changed && !e.fresh) push(e.before); }
    else if (e.changed) push(e.before);
    last.current.tag = '';
  };
  const beginEdit = (id: string, all = false, fresh = false) => {
    const i = slideNow().items.find((x) => x.id === id);
    if (editing.current?.id === id || !i || i.k !== 'box') return;
    if (i.role === 'pic' && isEmpty(i.text)) { picture.current?.click(); return; }
    endEdit();
    editing.current = { id, before: here(), changed: false, fresh }; setSel([id]); setEdit({ id, all });
  };
  const step = (from: { current: Step[] }, to: { current: Step[] }) => {
    const s = from.current.pop(); if (!s) return;
    to.current.push(here()); last.current.tag = '';
    live({ ...s.deck, name: deckR.current.name }); setCur(s.deck.slides.some((x) => x.id === s.at) ? s.at : s.deck.slides[0].id);
    const still = slideNow().items; setSel(selR.current.filter((id) => still.some((i) => i.id === id)));
  };
  const undoIt = () => { if (editing.current && view.current && undoDepth(view.current.state)) { undo(view.current.state, view.current.dispatch); return; } endEdit(); step(back, ahead); };
  const redoIt = () => { if (editing.current && view.current) { redo(view.current.state, view.current.dispatch); return; } step(ahead, back); };
  const go = (id: string) => { if (id === curR.current && !selR.current.length) return; endEdit(); setSel([]); setCur(id); };

  // ---------- text that has to fit ----------
  // A place of the layout shows text that is too long smaller; a text box of one's own grows. Only what is changed here is measured: a file keeps the sizes it came with.
  useLayoutEffect(() => {
    if (!measure.current.size) return;
    const ids = [...measure.current], next = new Map<string, Item>(); measure.current.clear();
    for (const id of ids) {
      const i = slideNow().items.find((x) => x.id === id), t = page.current?.querySelector<HTMLElement>(`[data-item="${id}"] .svt`), w = t?.querySelector<HTMLElement>('.svw');
      if (!i || i.k !== 'box' || !t || !w || i.nowrap) continue;
      const tall = () => w.offsetHeight + 9.6;
      if (i.role) {
        let f = 1; t.style.setProperty('--s-fit', '1');
        while (f > 0.4 && tall() > i.h + 2) { f = Math.round((f - 0.05) * 100) / 100; t.style.setProperty('--s-fit', String(f)); }
        t.style.setProperty('--s-fit', String(i.fit ?? 1));
        if (f !== (i.fit ?? 1)) { const { fit, ...r } = i; next.set(id, f < 1 ? { ...r, fit: f } : r); }
      } else if (i.shape === 'none' && tall() > i.h + 0.5) next.set(id, { ...i, h: Math.ceil(tall()) });
    }
    if (next.size) live(withItems((l) => l.map((i) => next.get(i.id) ?? i)));
  });

  // ---------- where the slide lies in the window ----------
  useLayoutEffect(() => { const e = stage.current!, fit = () => setSize({ w: e.clientWidth, h: e.clientHeight }), ro = new ResizeObserver(fit); ro.observe(e); fit(); return () => ro.disconnect(); }, []);
  const pad = size.w < 700 ? 10 : 28, k = Math.max(0.05, Math.min((size.w - pad * 2) / W, (size.h - pad * 2) / deck.h)), ox = (size.w - W * k) / 2, oy = (size.h - deck.h * k) / 2;
  const at = (e: { clientX: number; clientY: number }) => { const r = stage.current!.getBoundingClientRect(); return { x: (e.clientX - r.left - ox) / k, y: (e.clientY - r.top - oy) / k }; };

  // ---------- pointer ----------
  const down = (e: PE<HTMLDivElement>) => {
    if (e.button || drag.current) return;
    const t = e.target as HTMLElement, p = at(e), id = t.closest<HTMLElement>('[data-item]')?.dataset.item, grip = t.closest<HTMLElement>('[data-grip]')?.dataset.grip, items = slideNow().items;
    if (id && id === editing.current?.id) return;
    e.preventDefault(); stage.current!.focus({ preventScroll: true });
    try { stage.current!.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    if (grip) {
      const from = items.find((i) => i.id === selR.current[0]); if (!from) return;
      const d = { from, x: p.x, y: p.y, before: here(), moved: false };
      drag.current = grip === 'turn' ? { kind: 'turn', ...d } : grip === 'a' || grip === 'b' ? { kind: 'end', which: grip === 'a' ? 0 : 1, ...d, from: from as Line } : { kind: 'size', grip: grip as Grip, ...d };
      return;
    }
    const more = e.shiftKey || e.ctrlKey || e.metaKey;
    endEdit();
    if (!id) { if (!more) setSel([]); drag.current = { kind: 'net', x: p.x, y: p.y, had: more ? selR.current : [], moved: false }; return; }
    const had = selR.current, only = had.length === 1 && had[0] === id;
    if (more) { setSel(had.includes(id) ? had.filter((x) => x !== id) : [...had, id]); if (had.includes(id)) return; } else if (!had.includes(id)) setSel([id]);
    drag.current = { kind: 'move', x: p.x, y: p.y, from: items, before: here(), moved: false, edit: only && !more ? id : null, ids: selR.current };
  };
  const move = (e: PE<HTMLDivElement>) => {
    const d = drag.current; if (!d) return;
    const p = at(e), dx = p.x - d.x, dy = p.y - d.y;
    if (!d.moved) { if (Math.hypot(dx, dy) * k < (e.pointerType === 'mouse' ? 3 : 7)) return; d.moved = true; if (d.kind !== 'net') { push(d.before); last.current.tag = ''; } }
    if (d.kind === 'net') {
      const n = { x: Math.min(p.x, d.x), y: Math.min(p.y, d.y), w: Math.abs(dx), h: Math.abs(dy) }; setNet(n);
      setSel([...new Set([...d.had, ...slideNow().items.filter((i) => i.x < n.x + n.w && i.x + i.w > n.x && i.y < n.y + n.h && i.y + i.h > n.y).map((i) => i.id)])]);
      return;
    }
    const near = e.altKey ? 0 : 7 / k, h = deckR.current.h;
    if (d.kind === 'move') {
      const mine = d.from.filter((i) => d.ids.includes(i.id)), g = lines(d.from.filter((i) => !d.ids.includes(i.id)), h);
      let mx = dx, my = dy; if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) my = 0; else mx = 0; }
      const x1 = Math.min(...mine.map((i) => i.x)), x2 = Math.max(...mine.map((i) => i.x + i.w)), y1 = Math.min(...mine.map((i) => i.y)), y2 = Math.max(...mine.map((i) => i.y + i.h));
      const sx = snap([x1 + mx, (x1 + x2) / 2 + mx, x2 + mx], g.v, near), sy = snap([y1 + my, (y1 + y2) / 2 + my, y2 + my], g.h, near);
      mx += sx.by; my += sy.by; setGuides({ v: sx.line, h: sy.line });
      live(withItems(() => d.from.map((i) => (d.ids.includes(i.id) ? { ...i, x: i.x + mx, y: i.y + my } : i))));
    } else if (d.kind === 'size') {
      const keep = d.from.k === 'pic' ? !e.shiftKey : e.shiftKey, [gx, gy] = pull(d.grip), free = !d.from.rot && !(keep && gx && gy), g = lines(slideNow().items.filter((i) => i.id !== d.from.id), h);
      const sx = free && gx ? snap([(gx > 0 ? d.from.x + d.from.w : d.from.x) + dx], g.v, near) : { by: 0, line: null }, sy = free && gy ? snap([(gy > 0 ? d.from.y + d.from.h : d.from.y) + dy], g.h, near) : { by: 0, line: null };
      setGuides({ v: sx.line, h: sy.line }); measure.current.add(d.from.id);
      live(patch([d.from.id], (i) => { const n = resized(d.from, d.grip, dx + sx.by, dy + sy.by, keep); return { ...i, x: n.x, y: n.y, w: n.w, h: n.h }; }));
    } else if (d.kind === 'end') {
      const q = ends(d.from), g = lines(slideNow().items.filter((i) => i.id !== d.from.id), h); let x = q[d.which * 2] + dx, y = q[d.which * 2 + 1] + dy; const fx = q[2 - d.which * 2], fy = q[3 - d.which * 2];
      if (e.shiftKey) { const a = Math.round(Math.atan2(y - fy, x - fx) / (Math.PI / 12)) * Math.PI / 12, r = Math.hypot(x - fx, y - fy); x = fx + r * Math.cos(a); y = fy + r * Math.sin(a); }
      else { const sx = snap([x], [...g.v, fx], near), sy = snap([y], [...g.h, fy], near); x += sx.by; y += sy.by; setGuides({ v: sx.line, h: sy.line }); }
      live(patch([d.from.id], () => (d.which ? between(d.from, fx, fy, x, y) : between(d.from, x, y, fx, fy))));
    } else {
      const cx = d.from.x + d.from.w / 2, cy = d.from.y + d.from.h / 2, was = Math.atan2(d.y - cy, d.x - cx), now = Math.atan2(p.y - cy, p.x - cx); let r = (d.from.rot ?? 0) + (now - was) * 180 / Math.PI;
      const step = e.shiftKey ? 15 : 90, close = Math.round(r / step) * step; if (e.shiftKey || Math.abs(r - close) < 4) r = close;
      r = Math.round(((r % 360) + 360) % 360);
      live(patch([d.from.id], (i) => { const { rot, ...x } = i; return (r ? { ...x, rot: r } : x) as Item; }));
    }
  };
  const up = () => {
    const d = drag.current; drag.current = null; setGuides(null); setNet(null);
    if (d?.kind === 'move' && !d.moved) { if (d.edit) beginEdit(d.edit); }
    // On something small the grips lie close together: a press on one that pulls nothing is meant for the thing itself.
    else if (d?.kind === 'size' && !d.moved) beginEdit(d.from.id);
  };
  /** The browser took the pointer away, or two fingers came: what was pulled stays where it is. */
  const lose = () => { drag.current = null; setGuides(null); setNet(null); };

  // ---------- putting in ----------
  const room = (n = 1) => { if (slideNow().items.length + n <= ITEMS_MAX) return true; setErr('This slide is full.'); return false; };
  const put = (i: Item) => { endEdit(); if (!room()) return false; while (slideNow().items.some((o) => Math.abs(o.x - i.x) < 4 && Math.abs(o.y - i.y) < 4) && i.x < W - 80) i = { ...i, x: i.x + 24, y: i.y + 24 }; commit(withItems((l) => [...l, i])); setSel([i.id]); return true; };
  const addText = () => { const b: Box = { k: 'box', id: newId(), shape: 'none', x: 400, y: deckR.current.h / 2 - 24, w: 480, h: 48, text: [para()], pt: 24 }; if (put(b)) beginEdit(b.id, false, true); };
  const addShape = (shape: Shape) => { const wide = ['arrow', 'arrow2', 'pent', 'chevron', 'rect', 'round', 'para', 'trap', 'bubble'].includes(shape); put({ k: 'box', id: newId(), shape, x: wide ? 500 : 540, y: deckR.current.h / 2 - (wide ? 80 : 100), w: wide ? 280 : 200, h: wide ? 160 : 200, fill: 'a1', color: 'bg', text: [{ ...para(), attrs: { align: 'center', list: null, lvl: 0 } }], v: 'middle', pt: 20 }); };
  const addLine = (to: boolean, from = false) => put({ k: 'line', id: newId(), x: 440, y: deckR.current.h / 2, w: 400, h: 0, line: 'fg', lw: 4, ...(to ? { to: true as const } : {}), ...(from ? { from: true as const } : {}) });
  const putPicture = async (f: Blob) => {
    try {
      const im = await pictureFile(f), key = newId(), alt = f instanceof File ? f.name.replace(/\.[^.]*$/, '').slice(0, 300) : '', d = deckR.current, s = slideNow(), old = s.items.find((i) => i.id === swap.current);
      swap.current = null; endEdit(); if (!old && !room()) return;
      // A place for a picture is filled first: the one that is chosen, or any on this slide.
      const chosen = s.items.find((i) => i.id === selR.current[0]), slot = old ?? [chosen, ...s.items].find((i) => i?.k === 'box' && i.role === 'pic' && isEmpty(i.text)), r = slot ?? { x: 160, y: d.h * 0.12, w: W - 320, h: d.h * 0.76 }, z = Math.min(r.w / im.w, r.h / im.h, slot ? Infinity : 1), w = im.w * z, h = im.h * z;
      const p: Pic = { k: 'pic', id: newId(), x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h, pic: key, alt };
      commit({ ...withItems((l) => (slot ? l.map((i) => (i.id === slot.id ? p : i)) : [...l, p])), pics: { ...d.pics, [key]: im.src } }); setSel([p.id]);
    } catch (e: any) { setErr(e?.message ?? 'This picture could not be put in.'); }
  };
  const putPictures = async (l: Iterable<File>) => { for (const f of [...l].filter((x) => x.type.startsWith('image/')).slice(0, 10)) await putPicture(f); };

  // ---------- slides ----------
  const slidesRoom = () => { if (deckR.current.slides.length < SLIDES_MAX) return true; setErr(`A presentation has up to ${SLIDES_MAX} slides.`); return false; };
  const insertSlide = (s: Slide) => { endEdit(); if (!slidesRoom()) return; const l = [...deckR.current.slides]; l.splice(l.findIndex((x) => x.id === curR.current) + 1, 0, s); commit({ ...deckR.current, slides: l }); setSel([]); setCur(s.id); };
  const addSlide = (lay?: Layout) => { const now = slideNow().lay; insertSlide(newSlide(lay ?? (now === 'title' || now === 'section' || now === 'big' ? 'text' : now), deckR.current.h)); };
  const dropSlide = () => { endEdit(); const l = deckR.current.slides, n = l.findIndex((s) => s.id === curR.current); const rest = l.filter((s) => s.id !== curR.current); if (!rest.length) rest.push(newSlide('title', deckR.current.h)); commit({ ...deckR.current, slides: rest }); setSel([]); setCur(rest[Math.min(n, rest.length - 1)].id); };
  const shift = (id: string, to: number) => { const l = [...deckR.current.slides], n = l.findIndex((s) => s.id === id); if (n < 0) return; const [s] = l.splice(n, 1), a = Math.max(0, Math.min(l.length, to)); l.splice(a, 0, s); if (a !== n) commit({ ...deckR.current, slides: l }); };
  const press = useRef(go); press.current = go;
  const onPress = useCallback((id: string) => press.current(id), []);
  const openMenuAt = (which: Menu, x: number, y: number) => { const w = ['add', 'layout', 'shape', 'color', 'fill', 'line', 'bg', 'theme'].includes(which) ? 324 : 268; setMenu({ which, x: Math.max(8, Math.min(x, innerWidth - w)), y: Math.max(8, Math.min(y, innerHeight - 260)) }); };
  const onDots = useCallback((id: string, e: HTMLElement) => { press.current(id); const q = e.getBoundingClientRect(); openMenuAt('slide', q.right - 30, q.bottom + 4); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A slide is pulled to another place in the row with the mouse; a finger scrolls the row, and the slide's menu moves it.
  const hold = (id: string, e: PE) => {
    if (e.button || e.pointerType !== 'mouse') return;
    const x0 = e.clientX, y0 = e.clientY; let to = -1;
    const mv = (q: globalThis.PointerEvent) => {
      if (to < 0 && Math.hypot(q.clientX - x0, q.clientY - y0) < 6) return;
      const flat = narrow(), all = [...row.current!.querySelectorAll('[data-slide]')].map((t) => t.getBoundingClientRect());
      to = all.filter((r) => (flat ? q.clientX > r.left + r.width / 2 : q.clientY > r.top + r.height / 2)).length; setCarry({ id, at: to });
    };
    const end = (take: boolean) => () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', done); window.removeEventListener('pointercancel', stop); setCarry(null); if (take && to >= 0) { const n = deckR.current.slides.findIndex((s) => s.id === id); endEdit(); shift(id, to > n ? to - 1 : to); } }, done = end(true), stop = end(false);
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', done); window.addEventListener('pointercancel', stop);
  };
  const holdR = useRef(hold); holdR.current = hold;
  const onHold = useCallback((id: string, e: PE) => holdR.current(id, e), []);

  // ---------- what is chosen ----------
  const slide = deck.slides.find((s) => s.id === cur) ?? deck.slides[0], n = deck.slides.indexOf(slide), chosen = slide.items.filter((i) => sel.includes(i.id)), one = chosen.length === 1 ? chosen[0] : undefined, boxes = chosen.filter((i): i is Box => i.k === 'box');
  const look: Look | null = edit && view.current ? lookAt(view.current.state) : boxes.length ? lookOf(boxes[0].text) : null, first = boxes[0];
  const removeChosen = () => { endEdit(); const ids = selR.current; if (!ids.length) return; commit(withItems((l) => l.filter((i) => !ids.includes(i.id)))); setSel([]); };
  const doubled = () => { endEdit(); const l = slideNow().items.filter((i) => selR.current.includes(i.id)); if (!l.length || !room(l.length)) return; const c = again(l, 24); commit(withItems((x) => [...x, ...c])); setSel(c.map((i) => i.id)); };
  const onChosen = (f: (l: Item[], ids: string[]) => Item[]) => { const ids = selR.current; commit(withItems((l) => f(l, ids))); };

  // ---------- looks ----------
  /** Changes the text: what is selected while it is written, or all of the chosen boxes. `whole` changes what the box itself says. */
  const textRun = (c: Command, whole?: (b: Box) => Box) => {
    if (editing.current && view.current) { c(view.current.state, view.current.dispatch); view.current.focus(); return; }
    const ids = selR.current; ids.forEach((id) => measure.current.add(id));
    commit(patch(ids, (i) => (i.k !== 'box' ? i : whole ? whole(i) : { ...i, text: onAll(i.text, c) })));
  };
  const less = <T extends object, K extends keyof T>(o: T, ...keys: K[]): T => { const r = { ...o }; for (const x of keys) delete r[x]; return r; };
  const isBold = !!look?.flags.strong || !!first?.bold;
  const bolder = () => {
    const e = editing.current, v = view.current;
    if (e && v) {
      const b = slideNow().items.find((i) => i.id === e.id) as Box;
      // The box is bold as a whole: from here on its words are, one by one, so that some of them need not be.
      if (b.bold) {
        if (!v.state.doc.textContent) { commit(patch([e.id], (i) => less(i as Box, 'bold'))); v.focus(); return; }
        const sel = v.state.selection; v.dispatch(v.state.tr.addMark(0, v.state.doc.content.size, schema.marks.strong.create()));
        if (sel.empty) v.dispatch(v.state.tr.setStoredMarks(schema.marks.strong.removeFromSet(v.state.storedMarks ?? v.state.selection.$from.marks()))); else flag('strong')(v.state, v.dispatch);
        commit(patch([e.id], (i) => less(i as Box, 'bold'))); v.focus(); return;
      }
      textRun(flag('strong')); return;
    }
    const on = !isBold; textRun(flag('strong'), (b) => ({ ...less(b, 'bold'), text: onAll(b.text, flag('strong', false)), ...(on ? { bold: true as const } : {}) }));
  };
  const boldR = useRef(bolder); boldR.current = bolder;
  const setInk = (c: string | null) => textRun(inColour(c), (b) => ({ ...less(b, 'color'), text: onAll(b.text, inColour(null)), ...(c ? { color: c } : {}) }));
  const setPt = (pt: number) => { if (editing.current) measure.current.add(editing.current.id); textRun(inSize(pt), (b) => ({ ...b, pt, text: onAll(b.text, inSize(null)) })); };
  const setFont = (f: Font | null) => textRun(inFont(f), (b) => ({ ...less(b, 'font'), text: onAll(b.text, inFont(null)), ...(f ? { font: f } : {}) }));
  const mark = (f: Flag) => { const on = !look?.flags[f]; textRun(flag(f, editing.current ? undefined : on)); };
  const setFill = (c: string | null) => commit(patch(selR.current, (i) => (i.k === 'box' ? { ...less(i, 'fill', 'op'), ...(c ? { fill: c, ...(i.op ? { op: i.op } : {}), ...(i.shape === 'none' ? { shape: 'rect' as const } : {}) } : {}) } : i)), 'fill');
  const setStroke = (c: string | null) => commit(patch(selR.current, (i) => (i.k === 'line' ? (c ? { ...i, line: c } : i) : i.k === 'box' ? { ...less(i, 'line', 'lw'), ...(c ? { line: c, lw: i.lw ?? 3, ...(i.shape === 'none' ? { shape: 'rect' as const } : {}) } : {}) } : i)), 'line');
  const setWide = (lw: number) => commit(patch(selR.current, (i) => (i.k === 'line' ? { ...i, lw } : i.k === 'box' ? { ...i, lw, line: i.line ?? 'fg', ...(i.shape === 'none' ? { shape: 'rect' as const } : {}) } : i)));
  const setBack = (c: string | null) => commit(withSlide((s) => { const { bg, ...r } = s; return c ? { ...r, bg: c } : r; }), 'bg');
  const applyLink = (href: string | null) => { setAsk(null); textRun(linked(href)); };

  // ---------- keys and the clipboard ----------
  /** Another window lies over this one, or somebody types in a field: keys are not for the slide. */
  const away = (t: EventTarget | null) => { const l = document.querySelectorAll('.backdrop'); return isLocked() || !!show || about || !!menu || l[l.length - 1] !== root.current || !!(t as Element | null)?.closest?.('input, textarea, select, [contenteditable=true]'); };
  const keys = (e: KeyboardEvent) => {
    if (e.isComposing || isLocked()) return;
    if (e.key === 'Escape' && !show && !menu && !about && !ask) {
      const l = document.querySelectorAll('.backdrop'); if (l[l.length - 1] !== root.current) return;
      if ((e.target as Element).closest?.('.sdnotes')) { (e.target as HTMLElement).blur(); e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (editing.current) { endEdit(); stage.current?.focus(); } else if (selR.current.length) setSel([]); else return;
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (e.key === 'F5' && !show && !menu && !about) { const l = document.querySelectorAll('.backdrop'); if (l[l.length - 1] === root.current) { e.preventDefault(); e.stopImmediatePropagation(); present(e.shiftKey ? undefined : deckR.current.slides.find((s) => !s.hidden)?.id); } return; }
    if (away(e.target)) return;
    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), ids = selR.current, t = e.target as Element, button = !!t.closest?.('button, a'), inRow = !!row.current?.contains(t);
    const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (mod && !e.altKey) {
      if (key === 'z') { eat(); if (e.shiftKey) redoIt(); else undoIt(); } else if (key === 'y') { eat(); redoIt(); }
      else if (key === 'a') { eat(); setSel(slideNow().items.map((i) => i.id)); }
      else if (key === 'd') { eat(); if (ids.length) doubled(); else insertSlide(copyOf(slideNow())); }
      else if (key === 'm') { eat(); addSlide(); }
      else if (key === 's') { eat(); flush(); }
      else if (ids.length && key === 'b') { eat(); bolder(); } else if (ids.length && key === 'i') { eat(); mark('em'); } else if (ids.length && key === 'u') { eat(); mark('underline'); }
      return;
    }
    if (e.altKey) return;
    const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (e.key === 'Delete' || e.key === 'Backspace') { if (ids.length) { eat(); removeChosen(); } else if (inRow) { eat(); dropSlide(); } return; }
    if (arrow && ids.length) { eat(); const by = e.shiftKey ? 20 : 2; commit(patch(ids, (i) => ({ ...i, x: i.x + arrow[0] * by, y: i.y + arrow[1] * by })), 'nudge'); return; }
    if (arrow || e.key === 'PageDown' || e.key === 'PageUp') { eat(); const l = deckR.current.slides, a = l.findIndex((s) => s.id === curR.current), fwd = e.key === 'PageDown' || (arrow && arrow[0] + arrow[1] > 0); go(l[Math.max(0, Math.min(l.length - 1, a + (fwd ? 1 : -1)))].id); return; }
    if (button && !(t.closest('.sdthumb') && ids.length)) return;
    if (e.key === 'Tab' && document.activeElement === stage.current) { const l = slideNow().items; if (l.length) { eat(); const a = l.findIndex((i) => i.id === ids[ids.length - 1]); setSel([l[(a + (e.shiftKey ? l.length - 1 : 1) + (a < 0 && e.shiftKey ? 1 : 0)) % l.length].id]); } return; }
    if (ids.length !== 1) return;
    if (e.key === 'Enter' || e.key === 'F2') { eat(); flushSync(() => beginEdit(ids[0])); return; }
    // Typing on a chosen box writes in it, in place of what it says: the letter goes where the cursor is now.
    if (e.key.length === 1 && e.key !== ' ' && slideNow().items.some((i) => i.id === ids[0] && i.k === 'box' && i.role !== 'pic')) flushSync(() => beginEdit(ids[0], true));
  };
  const copied = (e: ClipboardEvent, cut: boolean) => {
    if (away(e.target) || !selR.current.length || !e.clipboardData) return;
    const items = slideNow().items.filter((i) => selR.current.includes(i.id)), pics = Object.fromEntries(items.flatMap((i) => (i.k === 'pic' ? [[i.pic, deckR.current.pics[i.pic]]] : [])));
    e.preventDefault(); e.clipboardData.setData(CLIP, JSON.stringify({ items, pics })); e.clipboardData.setData('text/plain', items.flatMap((i) => (i.k === 'box' && !isEmpty(i.text) ? [plain(i.text)] : [])).join('\n\n'));
    if (cut) removeChosen();
  };
  const pasted = (e: ClipboardEvent) => {
    if (away(e.target) || !e.clipboardData) return;
    const c = e.clipboardData, own = c.getData(CLIP), files = [...c.files].filter((f) => f.type.startsWith('image/')), text = c.getData('text/plain');
    if (own) {
      e.preventDefault();
      // The clipboard can hold anything: it goes through the same checks as a file.
      let d: Deck | null = null; try { const x = JSON.parse(own); d = deckFrom({ id: 'x', slides: [{ items: x.items }], pics: x.pics }); } catch { return; }
      if (!d?.slides[0].items.length || !room(d.slides[0].items.length)) return;
      endEdit();
      const names = new Map(Object.keys(d.pics).map((p) => [p, newId()])), pics = Object.fromEntries(Object.entries(d.pics).map(([p, src]) => [names.get(p)!, src])), there = slideNow().items, off = d.slides[0].items.some((i) => there.some((o) => Math.abs(o.x - i.x) < 2 && Math.abs(o.y - i.y) < 2)) ? 24 : 0;
      const items = again(d.slides[0].items, off).map((i) => (i.k === 'pic' ? { ...i, pic: names.get(i.pic)! } : i));
      commit({ ...withItems((l) => [...l, ...items]), pics: { ...deckR.current.pics, ...pics } }); setSel(items.map((i) => i.id));
    } else if (files.length) { e.preventDefault(); void putPictures(files); } else if (text.trim()) {
      e.preventDefault(); const t = text.replace(/\r/g, '').slice(0, 5000).split('\n').slice(0, 60), b: Box = { k: 'box', id: newId(), shape: 'none', x: 240, y: deckR.current.h / 4, w: 800, h: 48, text: t.map((x) => para(x)), pt: 24 }; measure.current.add(b.id); put(b);
    }
  };
  const keysR = useRef(keys); keysR.current = keys; const copyR = useRef(copied); copyR.current = copied; const pasteR = useRef(pasted); pasteR.current = pasted;
  useEffect(() => {
    const key = (e: KeyboardEvent) => keysR.current(e), cp = (e: ClipboardEvent) => copyR.current(e, false), ct = (e: ClipboardEvent) => copyR.current(e, true), ps = (e: ClipboardEvent) => pasteR.current(e);
    window.addEventListener('keydown', key, true); document.addEventListener('copy', cp); document.addEventListener('cut', ct); document.addEventListener('paste', ps);
    return () => { window.removeEventListener('keydown', key, true); document.removeEventListener('copy', cp); document.removeEventListener('cut', ct); document.removeEventListener('paste', ps); };
  }, []);
  useEffect(() => {
    if (!about) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setAbout(false); } };
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true);
  }, [about]);

  // GateCape locks: nothing goes on being written under the screen that asks for the passcode.
  const lockR = useRef(endEdit); lockR.current = endEdit;
  useEffect(() => onLock(() => { if (isLocked()) { lockR.current(); (document.activeElement as HTMLElement | null)?.closest?.('.sddeck') && (document.activeElement as HTMLElement).blur(); } }), []);

  // ---------- out ----------
  const withOwn = () => (hasOwn(deckR.current) ? ' Your notes and the slides you left out are in this file.' : '');
  const whole = (): Deck => { flush(); return deckR.current; };
  const leave = (f: () => void) => () => { endEdit(); flush(); f(); };
  const present = (id?: string) => { endEdit(); setSel([]); setMenu(null); flush(); setShow(id ?? curR.current); };
  const save = () => { try { endEdit(); const f = asFile(whole()), a = document.createElement('a'), url = URL.createObjectURL(f); a.href = url; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); setErr(null); if (withOwn()) setDone(`Saved.${withOwn()}`); } catch (e: any) { setErr(e?.message ?? 'The file could not be made.'); } };
  const toDisk = async () => { endEdit(); flush(); setErr(null); const p = await disk.save(fileName(deckR.current), () => asFile(whole())); if (p) setDone(`Saved on the Disk: ${p}${withOwn() && `.${withOwn()}`}`); };
  /** Every slide a page of its own, in a page inside the window: the browser's print window also makes a PDF of it. What is printed is a copy of the small slides in the row, which are whole ones. */
  const print = async () => {
    endEdit(); flush();
    document.querySelector('iframe.sdprint')?.remove();
    const d = deckR.current, frame = document.createElement('iframe'); frame.className = 'sdprint'; frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1; frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!, style = doc.createElement('style'); doc.title = d.name; doc.documentElement.setAttribute('translate', 'no');
    style.textContent = `${SLIDE_CSS}\n@page { size: ${W}px ${d.h}px; margin: 0; } html, body { margin: 0; padding: 0; background: #fff; } .sv { break-after: page; break-inside: avoid; } .sv:last-child { break-after: auto; }`;
    doc.head.appendChild(style);
    const all = [...row.current!.querySelectorAll('.sdthumb .sv')], shown = all.filter((_, i) => !d.slides[i]?.hidden);
    for (const s of shown.length ? shown : all) doc.body.appendChild(doc.importNode(s, true));
    await Promise.all([...doc.images].map((im) => im.decode().catch(() => {})));
    const w = frame.contentWindow; if (!w) return;
    w.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500)); setTimeout(() => { w.focus(); w.print(); }, 50);
  };
  useEffect(() => () => { document.querySelector('iframe.sdprint')?.remove(); }, []);

  // ---------- the window ----------
  const lookOfDeck: DeckLook = useMemo(() => ({ own: deck.own, theme: deck.theme, h: deck.h, pics: deck.pics, backs: deck.backs }), [deck.own, deck.theme, deck.h, deck.pics, deck.backs]), colours = palette(deck);
  const bare = useMemo((): Slide => ({ ...slide, items: [] }), [slide.id, slide.bg, slide.back, slide.lay]); // eslint-disable-line react-hooks/exhaustive-deps
  const setText = (t: Para[]) => { const e = editing.current; if (!e) return; e.changed = true; measure.current.add(e.id); setErr(null); live(patch([e.id], (i) => ({ ...i, text: t } as Item))); };
  const textR = useRef(setText); textR.current = setText;
  const hang = (e: { preventDefault: () => void }) => e.preventDefault();
  const tool = (id: string, label: string, d: ReactNode, f: (e: any) => void, on?: boolean, off?: boolean, menuOf?: boolean) => <button className={`pptool${on ? ' on' : ''}`} name={`slides-${id}`} aria-label={label} title={label} aria-pressed={menuOf ? undefined : on} aria-haspopup={menuOf ? 'menu' : undefined} disabled={off} onMouseDown={hang} onClick={f}><Icon d={d} size={20} /></button>;
  const openMenu = (which: Menu) => (e: { currentTarget: HTMLElement }) => { const q = e.currentTarget.getBoundingClientRect(); openMenuAt(which, q.left, q.bottom + 6); };
  const shut = (f?: () => void) => { setMenu(null); f?.(); if (editing.current) view.current?.focus(); };
  const item = (label: ReactNode, f: () => void, off = false, id?: string) => <button key={id ?? String(label)} role="menuitem" name={id ? `slides-${id}` : undefined} disabled={off} onClick={() => shut(f)}>{label}</button>;
  const ticked = (on: boolean, label: string) => `${on ? '✓ ' : ''}${label}`;
  const sep = (id: string) => <div key={id} className="menusep" />;
  const inks = (id: string, now: string | undefined | null, f: (c: string | null) => void, none?: string) => <>
    <div className="sdinks">{OF_THEME.map(([c, label]) => <button key={c} className="ppdot" name={`slides-${id}-${c}`} aria-label={label} title={label} style={{ background: (colours as unknown as Record<string, string>)[c] }} onClick={() => shut(() => f(c))} />)}</div>
    <div className="menusep" />
    <div className="sdinks">{INKS.map(([c, label]) => <button key={c} className="ppdot" name={`slides-${id}-${c.slice(1)}`} aria-label={label} title={label} style={{ background: c }} onClick={() => shut(() => f(c))} />)}
      <input type="color" name={`slides-${id}-own`} aria-label="Another colour" title="Another colour" value={now?.[0] === '#' ? now : (colours as unknown as Record<string, string>)[now ?? 'a1'] ?? '#2f62b8'} onChange={(e) => f(e.target.value)} />
      {none && <button className="ppdot none" name={`slides-${id}-none`} aria-label={none} title={none} onClick={() => shut(() => f(null))} />}</div>
  </>;
  const typed = ask?.what === 'link' ? linkHref(/^[a-z][a-z0-9+.-]*:/i.test(ask.text.trim()) ? ask.text : ask.text.trim() ? `https://${ask.text.trim()}` : '') : null;
  const al = ALIGNED.find((a) => a[0] === (look?.align ?? null)) ?? ALIGNED[0], canText = !!edit || boxes.some((b) => b.role !== 'pic'), pt = look?.pt ?? first?.pt, canFill = boxes.length > 0, strokes = boxes.length > 0 || chosen.some((i) => i.k === 'line');
  const shownCount = deck.slides.filter((s) => !s.hidden).length;

  return (
    <div ref={root} className="backdrop top ppback sdback" onClick={leave(onClose)}>
      <div className={`modal paper sddeck${edit ? ' typing' : ''}`} data-deckopen={deck.name} onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="round flat" name="slides-back" aria-label="All presentations" title="All presentations" onClick={leave(onBack)}><Icon d={I.back} /></button>
          {name === null
            ? <button className="ppname" translate="no" name="slides-name" title="Rename" onClick={() => setName(deck.name)}><b>{deck.name}</b></button>
            : <form className="grow" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.firstChild as HTMLElement).blur(); }}><input name="slides-newname" aria-label="Name" autoFocus maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setName(null); } }} onBlur={() => { const t = name.replace(/\s+/g, ' ').trim(); if (t && t !== deck.name) { live({ ...deckR.current, name: t }); flush(); } setName(null); }} /></form>}
          <button className="sdplay" name="slides-show" title="Show the presentation (F5)" aria-label="Present" onClick={() => present()}><Icon d={P.play} size={18} /><span>Present</span></button>
          {guest && <button className="ppsave" name="slides-save" onClick={() => { endEdit(); setToKeep({ tool: 'slides', doc: whole() }); }}>Save</button>}
          <button className="round flat" name="slides-about" aria-label="Help" title="Help" onClick={() => { endEdit(); setAbout(true); }}><Icon d={I.info} /></button>
          <Full app="slides" wide />
          <button className="round flat" aria-label="Close" onClick={leave(onClose)}><Icon d={I.close} /></button>
        </header>
        <div className="pptools" role="toolbar" aria-label="Slide">
          {tool('undo', 'Undo', P.undo, undoIt, undefined, !(edit && view.current && undoDepth(view.current.state)) && !back.current.length && !editing.current?.changed)}
          {tool('redo', 'Redo', P.redo, redoIt, undefined, edit ? !(view.current && redoDepth(view.current.state)) : !ahead.current.length)}
          <i />
          <button className="pptool" name="slides-add" aria-label="New slide" title="New slide" aria-haspopup="menu" onMouseDown={hang} onClick={openMenu('add')}><Icon d={P.slide} size={20} /><Icon d={P.down} size={14} /></button>
          {tool('text', 'Text', P.text, addText)}
          {tool('shape', 'Shapes and lines', P.shape, openMenu('shape'), undefined, false, true)}
          {tool('image', 'Picture', P.image, () => { endEdit(); swap.current = null; picture.current?.click(); })}
          <i />
          <button className="pptool" name="slides-size" aria-haspopup="menu" title="Size of the letters" aria-label="Size of the letters" disabled={!canText} onMouseDown={hang} onClick={openMenu('size')}>{canText && pt ? Math.round(pt * 10) / 10 : '·'}<Icon d={P.down} size={14} /></button>
          {tool('bold', 'Bold', P.bold, bolder, canText && isBold, !canText)}
          {tool('italic', 'Italic', P.italic, () => mark('em'), canText && look?.flags.em, !canText)}
          {tool('underline', 'Underlined', P.under, () => mark('underline'), canText && look?.flags.underline, !canText)}
          <button className="pptool ppink" name="slides-color" aria-label="Colour of the letters" title="Colour of the letters" aria-haspopup="menu" disabled={!canText} onMouseDown={hang} onClick={openMenu('color')}><Icon d={P.color} size={20} /><u style={{ ...slideVars(colours, 0), height: 4, background: css(look?.color ?? first?.color ?? 'fg') }} /></button>
          <button className="pptool" name="slides-align" aria-label={`Aligned: ${al[1]}`} title="Alignment" aria-haspopup="menu" disabled={!canText} onMouseDown={hang} onClick={openMenu('align')}><Icon d={al[2]} size={20} /></button>
          {tool('bullets', 'List with dots', P.bullets, () => textRun(listed(look?.list === 'bullet' ? null : 'bullet')), canText && look?.list === 'bullet', !canText)}
          {tool('numbers', 'List with numbers', P.numbers, () => textRun(listed(look?.list === 'number' ? null : 'number')), canText && look?.list === 'number', !canText)}
          {tool('link', 'Link', P.link, () => setAsk({ what: 'link', text: look?.href ?? '' }), !!look?.href, !canText || (!edit && !!first && isEmpty(first.text)))}
          <i />
          <button className="pptool ppink" name="slides-fill" aria-label="Fill" title="Fill" aria-haspopup="menu" disabled={!canFill} onMouseDown={hang} onClick={openMenu('fill')}><Icon d={P.fill} size={20} /><u style={{ ...slideVars(colours, 0), height: 4, background: first?.fill ? css(first.fill) : 'transparent' }} /></button>
          <button className="pptool ppink" name="slides-line" aria-label="Line" title="Line" aria-haspopup="menu" disabled={!strokes} onMouseDown={hang} onClick={openMenu('line')}><Icon d={P.line} size={20} /><u style={{ ...slideVars(colours, 0), height: 4, background: chosen[0] && 'line' in chosen[0] && chosen[0].line ? css(chosen[0].line) : 'transparent' }} /></button>
          {tool('arrange', 'Order and place', P.layers, openMenu('arrange'), undefined, !chosen.length, true)}
          <i />
          {tool('layout', 'Layout of the slide', P.layout, openMenu('layout'), undefined, false, true)}
          {tool('theme', 'Theme', P.theme, openMenu('theme'), undefined, false, true)}
          {tool('more', 'More', I.more, openMenu('more'), undefined, false, true)}
          <input ref={picture} type="file" name="slides-picture" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void putPicture(f); }} />
        </div>
        <div className="sdwork">
          <div ref={row} className="sdrow" role="group" aria-label="All slides">
            {deck.slides.map((s, i) => <Thumb key={s.id} look={lookOfDeck} slide={s} n={i + 1} on={s.id === slide.id} mark={!carry ? '' : carry.at === i ? 'before' : carry.at === deck.slides.length && i === carry.at - 1 ? 'after' : ''} onPress={onPress} onDots={onDots} onHold={onHold} />)}
            <button className="secondary sdaddrow" name="slides-addrow" aria-label="New slide" onClick={() => addSlide()}><Icon d={P.plus} size={18} /><span>New slide</span></button>
          </div>
          <div className="sdmain">
            <div ref={stage} className="sdstage" tabIndex={0} role="application" aria-label={`Slide ${n + 1}`} data-k={k.toFixed(4)} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={lose}
              onDoubleClick={(e) => { const id = (e.target as Element).closest<HTMLElement>('[data-item]')?.dataset.item; if (id) beginEdit(id); }}
              onContextMenu={(e) => { if ((e.target as Element).closest('.editing')) return; e.preventDefault(); lose(); const id = (e.target as Element).closest<HTMLElement>('[data-item]')?.dataset.item; if (id && !selR.current.includes(id)) setSel([id]); openMenuAt(id ? 'arrange' : 'slide', e.clientX, e.clientY); }}
              onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void putPictures(e.dataTransfer.files); } }}>
              <div ref={page} className="sdpage" style={{ width: W, height: deck.h, transform: `translate(${ox}px, ${oy}px) scale(${k})`, '--k': k } as React.CSSProperties}>
                <SlideView deck={lookOfDeck} slide={bare} hide />
                <div className="sv live" translate="no" style={slideVars(colours, deck.h)}>
                  {slide.items.map((i) => {
                    const on = edit?.id === i.id, empty = i.k === 'box' && !!i.role && !on && hollow(i);
                    return <div key={i.id} data-item={i.id} data-kind={i.k} data-role={i.k === 'box' ? i.role : undefined} className={`svi sditem${on ? ' editing' : ''}${empty ? ' empty' : ''}${empty && (i as Box).role === 'pic' ? ' sdpicplace' : ''}${i.k === 'line' ? ' thin' : ''}`} style={placeOf(i)}>
                      <ItemInside i={i} src={i.k === 'pic' ? deck.pics[i.pic] : undefined} text={on ? <TextHost key={i.id} text={(i as Box).text} all={edit.all} onView={(v) => { view.current = v; setTick((x) => x + 1); }} onText={(t) => textR.current(t)} onLook={() => setTick((x) => x + 1)} onBold={() => boldR.current()} /> : empty ? <div className="svw sdprompt"><p style={{ textAlign: (i as Box).text[0]?.attrs.align ?? undefined }}>{PROMPT[(i as Box).role!]}</p></div> : undefined} />
                      {i.k === 'line' && <svg className="sdhit" aria-hidden="true"><line x1={i.fh ? i.w : 0} y1={i.fv ? i.h : 0} x2={i.fh ? 0 : i.w} y2={i.fv ? 0 : i.h} style={{ strokeWidth: Math.max(i.lw, 22 / k) }} /></svg>}
                    </div>;
                  })}
                </div>
                <div className="sdmarks">
                  {chosen.map((i) => {
                    const lone = !!one && !edit, wide = i.w * k > 44, tall = i.h * k > 44;
                    if (i.k === 'line') { const q = ends(i); return lone ? <div key={i.id}>{(['a', 'b'] as const).map((g, m) => <span key={g} className="sdgrip round" data-grip={g} style={{ left: q[m * 2], top: q[m * 2 + 1], cursor: 'move' }} />)}</div> : <div key={i.id} className="sdsel many" style={placeOf(i)} />; }
                    return <div key={i.id} className={`sdsel${lone ? '' : ' many'}`} data-selected={i.id} style={placeOf(i)}>{lone && <>
                      {GRIPS.filter((g) => { const [gx, gy] = pull(g); return (gx && gy) || (gx ? wide && i.h * k > 26 : tall && i.w * k > 26); }).map((g) => { const [gx, gy] = pull(g); return <span key={g} className="sdgrip" data-grip={g} style={{ left: `${(gx + 1) * 50}%`, top: `${(gy + 1) * 50}%`, cursor: turnedCursor(g, i.rot ?? 0) }} />; })}
                      <span className="sdgrip round turn" data-grip="turn" title="Turn" style={{ left: '50%', top: `calc(${i.y * k < 34 && !i.rot ? '100% + ' : '0% - '}26px / var(--k))` }} />
                    </>}</div>;
                  })}
                  {guides?.v !== null && guides?.v !== undefined && <span className="sdguide v" style={{ left: guides.v }} />}{guides?.h !== null && guides?.h !== undefined && <span className="sdguide h" style={{ top: guides.h }} />}
                  {net && <span className="sdsel many" style={{ left: net.x, top: net.y, width: net.w, height: net.h }} />}
                </div>
              </div>
            </div>
            {notes && <textarea className="sdnotes" name="slides-notes" aria-label="Notes for this slide" placeholder="Notes for this slide: not shown when you present" maxLength={NOTES_MAX} value={slide.notes ?? ''} onFocus={endEdit} onChange={(e) => { const t = e.target.value; commit(withSlide((s) => { const { notes: _, ...r } = s; return t ? { ...r, notes: t } : r; }), `notes ${cur}`); }} />}
          </div>
        </div>
        <div className="ppfoot small" role="status">
          {err ? <span className="error">{err}</span>
            : said ? <><span className="ppsaid" data-lost>{said}</span><button className="link" name="slides-said-ok" onClick={() => setSaid('')}>OK</button></>
            : done ? <><span className="ppsaid" data-done>{done}</span><button className="link" name="slides-done-ok" onClick={() => setDone('')}>OK</button></>
            : <><span data-count>Slide {n + 1} of {deck.slides.length}</span><span className="muted">{guest ? 'Draft in this browser' : small ? 'Kept on your devices' : 'Large, so it is kept on this device only'}</span></>}
          <button className="link sdnotesbtn" name="slides-notes-button" aria-pressed={notes} onClick={() => setNotes(!notes)}>{notes ? 'Hide the notes' : 'Notes'}</button>
        </div>
        {toKeep && <SaveWork work={toKeep} onFile={() => { setToKeep(null); save(); }} onClose={() => setToKeep(null)} />}
        {sending && Send && <Send deck={sending} onClose={() => setSending(null)} onSent={(to) => { setSending(null); setErr(null); setDone(`Sent to ${to}.`); }} />}
        {about && (
          <div className="ppabout" onClick={() => setAbout(false)}>
            <div onClick={(e) => e.stopPropagation()}>
              <b>How it works</b>
              <p>Press a thing on the slide to choose it, and press it again to write in it. Pull it to move it, pull its corners to make it larger, and turn it with the round grip. Things catch on the middle and the edges of the slide and of each other.</p>
              <p>A new slide comes with places for a title, text or a picture; what stays empty is not shown. The row of small slides shows them all: pull one to another place, or use the three dots on it to copy it, leave it out or delete it.</p>
              <p>Present shows the slides on the whole screen. Go on with a press, a swipe, the arrows, Space or a presenter; go back with a press on the left edge. B makes the screen black, Escape ends it.</p>
              <p>On a computer: Ctrl+C and Ctrl+V copy things to other slides, Ctrl+D doubles them, Ctrl+M makes a new slide, Ctrl+Z takes a step back, Delete removes what is chosen, the arrows move it a little and with Shift a lot, F5 presents from the first slide.</p>
              <p>Under More you save a {FILE_LABEL.toLowerCase()}, which other presentation programs open, and make a PDF. Your notes and the slides you left out are in the file, but not in the PDF, and in a chat only if you say so. Files are made on your device.{!guest && ' You can save it to your Disk as well.'}</p>
              <p>A file from another program opens with its slides, text, lists, pictures, shapes, colours and notes. Animations, sound, video, charts and diagrams are left out, a table becomes separate boxes, and you are told when a file had them. Letters become one of three kinds, so lines can break in other places.</p>
              <button name="slides-about-ok" onClick={() => setAbout(false)}>Got it</button>
            </div>
          </div>
        )}
      </div>
      {show && <SlideShow deck={deck} from={show} onEnd={(id) => { setShow(null); setCur(id); stage.current?.focus(); }} />}
      {ask && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setAsk(null); view.current?.focus(); }}>
          <form className="modal confirm pplink" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (ask.what === 'alt') { const alt = ask.text.trim(); setAsk(null); commit(patch(selR.current, (i) => (i.k === 'pic' ? { ...i, alt } : i))); } else if (typed) applyLink(typed); }}>
            {ask.what === 'alt' ? <>
              <b>What the picture shows</b>
              <input name="slides-alt" aria-label="What the picture shows" autoFocus maxLength={300} value={ask.text} onChange={(e) => setAsk({ ...ask, text: e.target.value })} />
              <p className="small muted">Read aloud to people who cannot see it.</p>
              <button name="slides-alt-ok">Keep</button>
            </> : <>
              <b>Link</b>
              <input name="slides-href" aria-label="Address" placeholder="https://" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="url" maxLength={2000} value={ask.text} onChange={(e) => setAsk({ ...ask, text: e.target.value })} />
              {edit && !look?.range && !look?.href && <p className="small muted">Nothing is selected, so the address itself is written.</p>}
              {ask.text.trim() && !typed && <p className="small error">A link begins with https://, http:// or mailto:</p>}
              <button name="slides-href-ok" disabled={!typed}>{look?.href ? 'Change' : 'Add the link'}</button>
              {look?.href && <a className="gbtn secondary" href={look.href} target="_blank" rel="noopener noreferrer nofollow">Open {look.href.length > 40 ? `${look.href.slice(0, 38)}…` : look.href}</a>}
              {look?.href && <button type="button" className="secondary" name="slides-href-none" onClick={() => applyLink(null)}>Remove the link</button>}
            </>}
            <button type="button" className="link" onClick={() => { setAsk(null); view.current?.focus(); }}>Cancel</button>
          </form>
        </div>
      )}
      {menu && (
        <div className="backdrop clear ppmenuback" onClick={(e) => { e.stopPropagation(); shut(); }}>
          <div className={`menu ppmenu${['add', 'layout', 'shape', 'color', 'fill', 'line', 'bg', 'theme'].includes(menu.which) ? ' sdwide' : ''}`} role="menu" data-menu={menu.which} style={{ left: menu.x, top: menu.y, maxHeight: `calc(100dvh - ${menu.y + 10}px)` }} onClick={(e) => e.stopPropagation()}>
            {(menu.which === 'add' || menu.which === 'layout') && <div className="sdlays">{LAYOUTS.map((l) => <button key={l} role="menuitem" name={`slides-${menu.which}-${l}`} className={menu.which === 'layout' && slide.lay === l ? 'on' : ''} onClick={() => shut(() => { if (menu.which === 'add') addSlide(l); else { endEdit(); setSel([]); commit(withSlide((s) => relay(s, l, deckR.current.h))); slideNow().items.forEach((i) => measure.current.add(i.id)); } })}><LayoutPic lay={l} />{LAYOUT_NAMES[l]}</button>)}</div>}
            {menu.which === 'theme' && <div className="sdlays">{THEME_IDS.map((t) => <button key={t} role="menuitem" name={`slides-theme-${t}`} className={!deck.own && deck.theme === t ? 'on' : ''} onClick={() => shut(() => { endEdit(); slideNow().items.forEach((i) => measure.current.add(i.id)); commit(dress(deckR.current, t)); })}><ThemePic id={t} />{THEMES[t].name}</button>)}</div>}
            {menu.which === 'shape' && <>
              <div className="sdshapes">
                <button role="menuitem" name="slides-shape-line" aria-label="Line" title="Line" onClick={() => shut(() => addLine(false))}><svg><path d="M2 28 38 2" fill="none" stroke="currentColor" strokeWidth="2.500" /></svg></button>
                <button role="menuitem" name="slides-shape-lineto" aria-label="Line with an arrow" title="Line with an arrow" onClick={() => shut(() => addLine(true))}><svg><path d="M2 28 37 3M37 3 27 4M37 3 33 12" fill="none" stroke="currentColor" strokeWidth="2.500" /></svg></button>
                <button role="menuitem" name="slides-shape-lineboth" aria-label="Line with two arrows" title="Line with two arrows" onClick={() => shut(() => addLine(true, true))}><svg><path d="M3 27 37 3M37 3 27 4M37 3 33 12M3 27 13 26M3 27 7 18" fill="none" stroke="currentColor" strokeWidth="2.500" /></svg></button>
                {OFFERED.map(([s, label]) => <button key={s} role="menuitem" name={`slides-shape-${s}`} aria-label={label} title={label} onClick={() => shut(() => addShape(s))}><svg><path d={outline({ shape: s }, ['ellipse', 'star', 'heart', 'diamond', 'plus', 'triangle'].includes(s) ? 30 : 40, s === 'bubble' ? 26 : 30)} transform={['ellipse', 'star', 'heart', 'diamond', 'plus', 'triangle'].includes(s) ? 'translate(5 0)' : undefined} fill="var(--pp)" fillOpacity=".75" stroke="currentColor" strokeWidth="1.500" strokeLinejoin="round" /></svg></button>)}
              </div></>}
            {menu.which === 'size' && <div className="ppsizes">{SIZES.map((p) => <button key={p} name={`slides-size-${p}`} className={pt === p ? 'on' : ''} onClick={() => shut(() => setPt(p))}>{p}</button>)}</div>}
            {menu.which === 'color' && <>{inks('color', look?.color ?? first?.color, setInk, 'As the theme has it')}
              <div className="menusep" />
              {item(ticked(!(look?.font ?? first?.font), 'Letters of the theme'), () => setFont(null), false, 'font-none')}{item(ticked((look?.font ?? first?.font) === 'sans', 'Plain letters'), () => setFont('sans'), false, 'font-sans')}{item(<span className="ppserif">{ticked((look?.font ?? first?.font) === 'serif', 'Letters with serifs')}</span>, () => setFont('serif'), false, 'font-serif')}{item(<span className="ppmono">{ticked((look?.font ?? first?.font) === 'mono', 'Typewriter letters')}</span>, () => setFont('mono'), false, 'font-mono')}
              {item(ticked(!!look?.flags.strike, 'Struck through'), () => mark('strike'), false, 'strike')}</>}
            {menu.which === 'fill' && <>{inks('fill', first?.fill, setFill, 'No fill')}
              <span className="small muted pphint">How much shows through</span>
              <div className="sdwidths">{[[1, 'Nothing'], [0.75, '25%'], [0.5, '50%'], [0.25, '75%']].map(([o, label]) => <button key={o} name={`slides-op-${o}`} className={(first?.op ?? 1) === o ? 'on' : ''} disabled={!first?.fill} onClick={() => shut(() => commit(patch(selR.current, (i) => (i.k === 'box' ? { ...less(i, 'op'), ...(o !== 1 ? { op: o as number } : {}) } : i))))}>{label}</button>)}</div></>}
            {menu.which === 'line' && <>{inks('line', chosen[0] && 'line' in chosen[0] ? chosen[0].line : undefined, setStroke, boxes.length ? 'No line' : undefined)}
              <span className="small muted pphint">How thick</span>
              <div className="sdwidths">{[1, 2, 4, 6, 10, 16].map((w) => <button key={w} name={`slides-lw-${w}`} className={chosen[0] && 'lw' in chosen[0] && chosen[0].lw === w ? 'on' : ''} onClick={() => shut(() => setWide(w))}>{w}</button>)}</div>
              {one?.k === 'line' && <>{item(ticked(!!one.from, 'Arrow at the start'), () => commit(patch([one.id], (i) => ({ ...less(i as Line, 'from'), ...(one.from ? {} : { from: true as const }) }))), false, 'line-from')}{item(ticked(!!one.to, 'Arrow at the end'), () => commit(patch([one.id], (i) => ({ ...less(i as Line, 'to'), ...(one.to ? {} : { to: true as const }) }))), false, 'line-to')}{item(ticked(!!one.dash, 'Dashed'), () => commit(patch([one.id], (i) => ({ ...less(i as Line, 'dash'), ...(one.dash ? {} : { dash: true as const }) }))), false, 'line-dash')}</>}</>}
            {menu.which === 'bg' && inks('bg', slide.bg, setBack, 'As the theme has it')}
            {menu.which === 'align' && <>{ALIGNED.map(([a, label, d]) => item(<><Icon d={d} size={20} />{ticked((look?.align ?? null) === a, label)}</>, () => textRun(aligned(a)), false, `align-${a ?? 'left'}`))}
              <div className="menusep" />
              {([[undefined, 'At the top'], ['middle', 'In the middle'], ['bottom', 'At the bottom']] as const).map(([v, label]) => item(ticked(first?.v === v, label), () => commit(patch(selR.current, (i) => (i.k === 'box' ? { ...less(i, 'v'), ...(v ? { v } : {}) } : i))), false, `v-${v ?? 'top'}`))}</>}
            {menu.which === 'arrange' && <>
              {item('To the front', () => onChosen((l, ids) => stacked(l, ids, 'front')), false, 'front')}{item('One step forward', () => onChosen((l, ids) => stacked(l, ids, 'up')), false, 'forward')}{item('One step back', () => onChosen((l, ids) => stacked(l, ids, 'down')), false, 'backward')}{item('To the back', () => onChosen((l, ids) => stacked(l, ids, 'back')), false, 'tail')}
              {sep('s1')}
              <span className="small muted pphint">{chosen.length > 1 ? 'Line up with each other' : 'Line up on the slide'}</span>
              {([['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']] as [Edge, string][]).map(([e, label]) => item(label, () => onChosen((l, ids) => lined(l, ids, e, deckR.current.h)), false, `edge-${e}`))}
              {chosen.length > 2 && <>{item('Same room between, across', () => onChosen((l, ids) => spread(l, ids, 'x')), false, 'spread-x')}{item('Same room between, down', () => onChosen((l, ids) => spread(l, ids, 'y')), false, 'spread-y')}</>}
              {sep('s2')}
              {one?.k === 'pic' && <>{item('Another picture…', () => { swap.current = one.id; picture.current?.click(); }, false, 'swap')}{item('Say what it shows…', () => setAsk({ what: 'alt', text: one.alt }), false, 'alt-open')}</>}
              {item('Mirror left to right', () => commit(patch(selR.current, (i) => ({ ...less(i, 'fh'), ...(i.fh ? {} : { fh: true as const }) } as Item))), false, 'mirror')}
              {item('Copy beside it', doubled, false, 'double')}
              {item(<span className="dangertext">Delete</span>, removeChosen, false, 'remove')}
            </>}
            {menu.which === 'slide' && <>
              {item('New slide after it', () => addSlide(), false, 'slide-new')}{item('Copy of this slide', () => insertSlide(copyOf(slideNow())), false, 'slide-copy')}
              {item(ticked(!!slide.hidden, 'Leave out when presenting'), () => commit(withSlide((s) => { const { hidden, ...r } = s; return hidden ? r : { ...r, hidden: true }; })), false, 'slide-hide')}
              <button role="menuitem" name="slides-slide-bg" onClick={() => setMenu({ ...menu, which: 'bg', x: Math.min(menu.x, innerWidth - 324) })}>Background colour…</button>
              {sep('s1')}
              {item('One place forward', () => shift(slide.id, n - 1), n === 0, 'slide-up')}{item('One place back', () => shift(slide.id, n + 1), n === deck.slides.length - 1, 'slide-down')}
              {sep('s2')}
              {item(<span className="dangertext">Delete this slide</span>, dropSlide, false, 'slide-delete')}
            </>}
            {menu.which === 'more' && <>
              {item('Present from the first slide', () => present(deck.slides.find((s) => !s.hidden)?.id), !shownCount, 'show-first')}{item('Present from this slide', () => present(), false, 'show-here')}
              {sep('s1')}
              {Send && item('Send to a chat…', () => { endEdit(); setSending(whole()); }, false, 'send')}
              {item('Save as a presentation file (.pptx)', save, false, 'pptx')}
              {disk.on && item('Save to the Disk (.pptx)', () => void toDisk(), false, 'todisk')}
              {item('Make a PDF, or print', () => void print(), false, 'print')}
              {sep('s2')}
              {item(ticked(deck.h === 720, 'Wide slides (16:9)'), () => { endEdit(); commit(reshaped(deckR.current, 720)); }, false, 'wide')}{item(ticked(deck.h === 960, 'Classic slides (4:3)'), () => { endEdit(); commit(reshaped(deckR.current, 960)); }, false, 'classic')}
              {sep('s3')}
              <button role="menuitem" name="slides-more-bg" onClick={() => setMenu({ ...menu, which: 'bg', x: Math.min(menu.x, innerWidth - 324) })}>Background of this slide…</button>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
/** Which way the arrow of the mouse points on a grip of a turned thing. */
function turnedCursor(g: Grip, rot: number): string { const a = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 }[g] + rot; return ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'][Math.round((((a % 180) + 180) % 180) / 45) % 4]; }
const LayoutPic = ({ lay }: { lay: Layout }) => <span className="sdlay" aria-hidden="true">{places(lay, 720).map((p, i) => <i key={i} className={p.role === 'title' ? 't' : p.role === 'pic' ? 'p' : ''} style={{ left: `${p.x / 12.8}%`, width: `${p.w / 12.8}%`, top: `${(p.role === 'title' && p.v === 'bottom' ? p.y + p.h - 100 : p.role === 'title' && p.h > 300 ? p.y + p.h / 2 - 60 : p.y) / 7.2}%`, height: `${(p.role === 'title' ? 90 : p.role === 'sub' ? 50 : p.h) / 7.2}%` }} />)}</span>;
const SAMPLE = (() => { const s = newSlide('title', 720); return { ...s, items: s.items.map((i, n) => ({ ...i, text: [para(n ? 'Subtitle' : 'Title')] } as Item)) }; })();
const ThemePic = memo(function ThemePic({ id }: { id: (typeof THEME_IDS)[number] }) { return <span className="sdlook" aria-hidden="true"><SlideView deck={{ theme: id, h: 720, pics: {} }} slide={SAMPLE} /></span>; });
