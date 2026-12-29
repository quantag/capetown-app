// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import example from '../assets/photoedit-example.jpg';
import { pickFiles, saveFile } from '../lib/files/device';
import { needAccount } from '../lib/guest';
import { COLOURS, PENS, drawItems, labelAt, type Item, type Label, type Stroke } from '../lib/photoDraw';
import { FULL, MIN_CROP, UPRIGHT, cropTo, mirror, sizeOf, soundRect, turnLeft, turnRight, turned, type Rect } from '../lib/photoedit/geom';
import { FILTERS, NEUTRAL, filterOf, improved, isNeutral, render, type Filter, type Kept, type Look, type Pixels } from '../lib/photoedit/ops';
import { KINDS, OPEN_BYTES, basePixels, makePicture, openPhoto, outSize, previewSide, toFile, type Doc, type Kind, type Photo, type Size } from '../lib/photoedit/picture';
import { Full } from './Full';
import { useDisk } from './useDisk';
import { I, Icon } from './icons';
import './photoedit.css';
import { holdTouch } from './holdTouch';

const View3d = lazy(() => import('./PhotoEdit3d'));

/** In the messenger: the window that sends a finished file to a chat (ui/SendToChat.tsx). */
export interface SendProps { file: File; onClose: () => void; onSent: (chat: string) => void }
/**
 * For a place that opens the editor on a photo of its own (a photo in a chat, a file of another tool): the photo to
 * start with, and where the finished file goes back to. With it the editor has no start page: leaving closes it.
 */
export interface Given { file: Blob; name: string; /** The words on the button that hands the result back, such as "Put it back in the chat". */ label: string; take: (file: File) => void | Promise<void> }

const D = {
  redo: <path d="M15 7l5 5-5 5M20 12H10a5 5 0 000 10h2" />,
  compare: <><rect x="3.500" y="4.500" width="17" height="15" rx="2" /><path d="M12 3v18" /><path d="M7 15l3-3.500L12 14" /></>,
  left: <><path d="M4 9a8 8 0 1 1 1.500 7" /><path d="M4 4v5h5" /></>,
  right: <><path d="M20 9a8 8 0 1 0-1.500 7" /><path d="M20 4v5h-5" /></>,
  mirror: <><path d="M12 3v18" /><path d="M9 7 4 17h5zM15 7l5 10h-5z" /></>,
  cube: <><path d="M12 3 4 7.500v9L12 21l8-4.500v-9z" /><path d="M4 7.500 12 12l8-4.500M12 12v9" /></>,
  crop: <path d="M7 3v14h14M3 7h14v14" />,
  sliders: <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4" />,
  pen: <path d="M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4" />,
  filters: <><circle cx="9" cy="9" r="5.500" /><circle cx="15" cy="15" r="5.500" /></>,
};
const isPicture = (name: string, type: string) => type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif|tiff?)$/i.test(name);
type Tab = 'improve' | 'adjust' | 'filters' | 'crop' | 'draw';
const TABS: [Tab, string, ReactNode][] = [['improve', 'Improve', I.wand], ['adjust', 'Adjust', D.sliders], ['filters', 'Filters', D.filters], ['crop', 'Crop', D.crop], ['draw', 'Draw', D.pen]];
const SLIDERS: [keyof Look, string, boolean][] = [['exposure', 'Exposure', true], ['contrast', 'Contrast', true], ['highlights', 'Highlights', true], ['shadows', 'Shadows', true], ['saturation', 'Colour', true], ['warmth', 'Warmth', true], ['tint', 'Tint', true], ['vignette', 'Dark corners', true], ['fade', 'Faded', false], ['grain', 'Grain', false]];
const RATIOS: [string, string, number | null | 'own'][] = [['free', 'Free', null], ['own', 'Original', 'own'], ['1-1', '1:1', 1], ['4-3', '4:3', 4 / 3], ['3-2', '3:2', 3 / 2], ['16-9', '16:9', 16 / 9], ['3-4', '3:4', 3 / 4], ['2-3', '2:3', 2 / 3], ['9-16', '9:16', 9 / 16]];
const SIZES: [string, string, Size][] = [['full', 'Full size', {}], ['2560', 'Large', { side: 2560 }], ['1600', 'Medium', { side: 1600 }], ['1024', 'Small', { side: 1024 }], ['x2', 'Twice as large', { enlarge: true }]];
const FRESH: Doc = { geom: UPRIGHT, look: NEUTRAL, filter: 'none', strength: 1, items: [] };
const copyOf = (d: Doc): Doc => ({ ...d, geom: { ...d.geom, crop: { ...d.geom.crop } }, look: { ...d.look }, items: d.items.map((i) => (i.k === 'stroke' ? { ...i, pts: [...i.pts] } : { ...i })) });
const same = (a: Doc, b: Doc) => JSON.stringify(a) === JSON.stringify(b);

/** One slider. It tells every move (`onLive`) and the end of a move (`onDone`), which is one step for Undo. A double click puts it back. */
function Slide({ name, label, value, both, onLive, onDone }: { name: string; label: string; value: number; both: boolean; onLive: (v: number) => void; onDone: () => void }) {
  return (
    <label className="peslide">
      <span>{label}</span><output>{Math.round(value * 100)}</output>
      <input type="range" name={name} min={both ? -100 : 0} max={100} step={1} value={Math.round(value * 100)} onChange={(e) => onLive(Number(e.target.value) / 100)} onPointerUp={() => onDone()} onKeyUp={() => onDone()} onBlur={() => onDone()} onDoubleClick={() => { onLive(0); onDone(); }} />
    </label>
  );
}

/** A small picture of the photo with a filter on it. */
function FilterTile({ thumb, photo, filter, on, onPick }: { thumb: Pixels | null; photo: Photo; filter: Filter; on: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !thumb) return;
    c.width = thumb.width; c.height = thumb.height;
    const out = render(thumb, NEUTRAL, photo.levels, filter, 1);
    c.getContext('2d')!.putImageData(new ImageData(out.data as Uint8ClampedArray<ArrayBuffer>, out.width, out.height), 0, 0);
  }, [thumb, filter, photo]);
  return <button className={`petile ${on ? 'on' : ''}`} name={`pe-filter-${filter.id}`} aria-pressed={on} onClick={onPick}><canvas ref={ref} width={8} height={8} /><span>{filter.label}</span></button>;
}

/**
 * PhotoEdit: a small photo editor. Improve a photo with one press, set light and colour by hand, lay a filter over
 * it, turn, straighten and crop it, draw and write on it, and make a 3D picture from it. Everything happens on this
 * device; the photo goes to no server. Nothing is kept by the tool itself: a photo is opened, changed and saved.
 *
 * `guest`: on the public page, with no account. Everything can be tried there; saving and 3D ask for the sign-in.
 * `Send`: in the messenger, the window that sends the result to a chat.
 * `given`: opened on a photo from elsewhere, to hand the result back there.
 */
export default function PhotoEdit({ guest = false, onClose, Send, given }: { guest?: boolean; onClose: () => void; Send?: ComponentType<SendProps>; given?: Given }) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [doc, setDoc] = useState<Doc>(FRESH);
  const hist = useRef<{ list: Doc[]; at: number }>({ list: [FRESH], at: 0 });
  const [, setTurn] = useState(0);
  const [tab, setTab] = useState<Tab>('improve');
  const [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [ratio, setRatio] = useState('free');
  const [colour, setColour] = useState(COLOURS[2]), [pen, setPen] = useState(PENS[1]), [text, setText] = useState(''), [sel, setSel] = useState<Label | null>(null);
  const [saving, setSaving] = useState(false), [kind, setKind] = useState<Kind>('jpeg'), [quality, setQuality] = useState(0.9), [size, setSize] = useState('full');
  const [toSend, setToSend] = useState<File | null>(null), [leaving, setLeaving] = useState<null | 'back' | 'close'>(null), [three, setThree] = useState<HTMLCanvasElement | null>(null), [about, setAbout] = useState(false);
  const disk = useDisk(guest);
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null);
  const base = useRef<ImageData | null>(null), kept = useRef<Kept>({}), painted = useRef<{ key: string; px: ImageData } | null>(null);
  const [baseV, setBaseV] = useState(0), [thumb, setThumb] = useState<Pixels | null>(null), [room, setRoom] = useState({ w: 0, h: 0 });
  const drag = useRef<{ by: number; stroke?: Stroke; label?: Label; dx: number; dy: number } | null>(null);
  // A finger on the picture draws or moves something and scrolls nothing.
  const onCanvas = useCallback((el: HTMLCanvasElement | null) => { canvas.current = el; const off = holdTouch(el); return () => { off?.(); canvas.current = null; }; }, []);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const docR = useRef(doc); docR.current = doc;

  // ---------- steps, Undo and Redo ----------
  /** Ends a step: what the picture is now becomes a point Undo can return to. */
  const done = useCallback((d: Doc = docR.current) => {
    const h = hist.current;
    if (d !== docR.current) { docR.current = d; setDoc(d); }
    if (same(h.list[h.at], d)) return;
    h.list = [...h.list.slice(Math.max(0, h.at - 60), h.at + 1), copyOf(d)]; h.at = h.list.length - 1;
    setTurn((n) => n + 1);
  }, []);
  const go = (by: number) => {
    const h = hist.current, to = h.at + by;
    if (to < 0 || to >= h.list.length) return;
    h.at = to; setSel(null); setDoc(copyOf(h.list[to])); setTurn((n) => n + 1);
  };
  const changed = !same(hist.current.list[0], doc) || hist.current.at > 0;
  const live = (part: Partial<Doc>) => setDoc((d) => ({ ...d, ...part }));
  const look = (k: keyof Look) => (v: number) => setDoc((d) => ({ ...d, look: { ...d.look, [k]: v } }));

  // ---------- opening ----------
  const open = async (file: Blob, name: string) => {
    setBusy('Opening…'); setErr(null); setNote(null);
    try {
      const p = await openPhoto(file, name);
      if (!alive.current) return;
      hist.current = { list: [FRESH], at: 0 }; painted.current = null; kept.current = {};
      setDoc(FRESH); setSel(null); setTab('improve'); setRatio('free'); setPhoto(p);
    } catch (e: any) { if (alive.current) setErr(e?.message ?? 'This file could not be opened.'); } finally { if (alive.current) setBusy(null); }
  };
  const browse = async () => {
    try {
      const { files, refused } = await pickFiles({ accept: 'image/*', maxBytes: OPEN_BYTES });
      if (refused.length) return setErr('This file is too large to open here.');
      if (files[0]) await open(new Blob([files[0].bytes], { type: files[0].type }), files[0].name);
    } catch (e: any) { setErr(e?.message ?? 'This file could not be opened.'); }
  };
  const fromDisk = async () => { setErr(null); const f = (await disk.open({ fits: isPicture, maxBytes: OPEN_BYTES })).files[0]; if (f) await open(new Blob([f.bytes], { type: f.type }), f.name); };
  const openExample = async () => {
    setBusy('Opening…');
    try { await open(await (await fetch(example)).blob(), 'coffee.jpg'); } catch { setErr('The example could not be loaded.'); setBusy(null); }
  };
  // A photo given from elsewhere is opened at once.
  const first = useRef(given);
  useEffect(() => { if (first.current) void open(first.current.file, first.current.name); }, []);
  const handBack = async () => { const f = await file(); if (!f || !given) return; try { await given.take(f); if (alive.current) onClose(); } catch (e: any) { if (alive.current) setErr(e?.message ?? 'That did not work.'); } };
  const takeFile = (f: File | null | undefined) => { if (!f) return; if (f.size > OPEN_BYTES) setErr('This file is too large to open here.'); else void open(f, f.name || 'photo'); };
  // A picture copied elsewhere can be pasted, before a photo is open.
  useEffect(() => {
    if (photo) return;
    const on = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); takeFile(f); } };
    window.addEventListener('paste', on); return () => window.removeEventListener('paste', on);
  }, [photo]);

  // ---------- the picture on the screen ----------
  // While cropping, the whole picture is shown and the crop lies over it.
  const shown = tab === 'crop' ? { ...doc.geom, crop: FULL } : doc.geom, shownKey = JSON.stringify(shown);
  useEffect(() => {
    if (!photo) return;
    try {
      const side = previewSide(), px = basePixels(photo, shown, side, side * side);
      base.current = px; kept.current = {}; painted.current = null;
      const k = Math.min(1, 96 / Math.max(px.width, px.height)), t = document.createElement('canvas'), full = document.createElement('canvas');
      full.width = px.width; full.height = px.height; full.getContext('2d')!.putImageData(px, 0, 0);
      t.width = Math.max(1, Math.round(px.width * k)); t.height = Math.max(1, Math.round(px.height * k));
      const g = t.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, t.width, t.height);
      setThumb(g.getImageData(0, 0, t.width, t.height)); setBaseV((v) => v + 1);
    } catch (e: any) { setErr(e?.message ?? 'The picture could not be drawn.'); }
  }, [photo, shownKey]);
  const paint = useCallback(() => {
    const c = canvas.current, b = base.current, d = docR.current;
    if (!c || !b || !photo) return;
    if (c.width !== b.width || c.height !== b.height) { c.width = b.width; c.height = b.height; }
    const g = c.getContext('2d')!, key = compare ? 'plain' : JSON.stringify([d.look, d.filter, d.strength]);
    if (painted.current?.key !== key) {
      const out = compare || (isNeutral(d.look) && d.filter === 'none') ? b : render(b, d.look, photo.levels, filterOf(d.filter), d.strength, kept.current);
      painted.current = { key, px: out === b ? b : new ImageData(out.data as Uint8ClampedArray<ArrayBuffer>, out.width, out.height) };
    }
    g.putImageData(painted.current.px, 0, 0);
    if (tab !== 'crop' && !compare) drawItems(g, d.items, tab === 'draw' ? sel : null);
    c.dataset.painted = String(Number(c.dataset.painted ?? 0) + 1);
  }, [photo, compare, tab, sel]);
  useEffect(() => { const id = requestAnimationFrame(paint); return () => cancelAnimationFrame(id); }, [paint, baseV, doc.look, doc.filter, doc.strength, doc.items]);
  // The picture is as large as the room it has.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const see = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    see(); const ro = new ResizeObserver(see); ro.observe(el); return () => ro.disconnect();
  }, [photo]);
  const bw = base.current?.width ?? 1, bh = base.current?.height ?? 1, k = Math.min((room.w - 16) / bw, (room.h - 16) / bh), fitW = Math.max(1, Math.floor(bw * k)), fitH = Math.max(1, Math.floor(bh * k));

  // ---------- keys ----------
  useEffect(() => {
    if (!photo) return;
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.code !== 'KeyZ' && e.code !== 'KeyY') return;
      if ((e.target as HTMLElement)?.matches?.('input[type=text], textarea')) return;
      e.preventDefault(); go(e.code === 'KeyY' || e.shiftKey ? 1 : -1);
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, [photo]);

  // ---------- crop ----------
  const frame = photo ? sizeOf(photo.w, photo.h, { ...doc.geom, crop: FULL }) : [1, 1];
  const ratioOf = (id: string): number | null => { const r = RATIOS.find((x) => x[0] === id)?.[2] ?? null; return r === 'own' ? (photo ? ((t) => t[0] / t[1])(turned(photo.w, photo.h, doc.geom)) : null) : r; };
  const cropDrag = (edge: string) => (e: RPointerEvent<HTMLElement>) => {
    e.preventDefault(); e.stopPropagation();
    const box = e.currentTarget.closest('.pefit')!.getBoundingClientRect(), from = { ...docR.current.geom.crop }, sx = e.clientX, sy = e.clientY, r = ratioOf(ratio), kk = r ? frame[0] / (frame[1] * r) : 0;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / box.width, dy = (ev.clientY - sy) / box.height;
      let c: Rect;
      if (edge === 'move') c = { ...from, x: Math.min(1 - from.w, Math.max(0, from.x + dx)), y: Math.min(1 - from.h, Math.max(0, from.y + dy)) };
      else {
        // The side or corner across from the one that is held stays where it is.
        let l = from.x, t = from.y, rr = from.x + from.w, bb = from.y + from.h;
        if (edge.includes('w')) l = Math.min(rr - MIN_CROP, Math.max(0, l + dx)); if (edge.includes('e')) rr = Math.max(l + MIN_CROP, Math.min(1, rr + dx));
        if (edge.includes('n')) t = Math.min(bb - MIN_CROP, Math.max(0, t + dy)); if (edge.includes('s')) bb = Math.max(t + MIN_CROP, Math.min(1, bb + dy));
        let w = rr - l, h = bb - t;
        if (kk) {
          const roomH = edge.includes('n') ? from.y + from.h : 1 - from.y;
          h = w * kk; if (h > roomH) { h = roomH; w = h / kk; }
          if (edge.includes('w')) l = from.x + from.w - w; if (edge.includes('n')) t = from.y + from.h - h;
        }
        c = { x: l, y: t, w, h };
      }
      setDoc((d) => ({ ...d, geom: { ...d.geom, crop: soundRect(c) } }));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); done(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const pickRatio = (id: string) => {
    setRatio(id);
    const r = ratioOf(id);
    if (r && photo) done({ ...doc, geom: { ...doc.geom, crop: cropTo(photo.w, photo.h, doc.geom, r) } });
  };
  const reshape = (f: (g: Doc['geom']) => Doc['geom']) => { setRatio('free'); done({ ...doc, geom: f(doc.geom) }); };

  // ---------- drawing and text ----------
  // The canvas gets the size of a new picture when it is next painted; a finger can be sooner than that, so the picture is painted first.
  const at = (e: RPointerEvent<HTMLCanvasElement>) => { const c = canvas.current!; if (base.current && (c.width !== base.current.width || c.height !== base.current.height)) paint(); const r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height, W: c.width }; };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (tab !== 'draw' || drag.current) return; // a second finger draws nothing
    const p = at(e), hit = labelAt(canvas.current!.getContext('2d')!, doc.items, p.x, p.y);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (hit) { setSel(hit); drag.current = { by: e.pointerId, label: hit, dx: hit.x - p.x / p.W, dy: hit.y - p.y / p.W }; return; }
    const stroke: Stroke = { k: 'stroke', color: colour, w: pen, pts: [p.x / p.W, p.y / p.W] };
    drag.current = { by: e.pointerId, stroke, dx: 0, dy: 0 }; setSel(null); live({ items: [...doc.items, stroke] });
  };
  const moveOn = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (d?.by !== e.pointerId) return;
    const p = at(e);
    if (d.stroke) d.stroke.pts.push(p.x / p.W, p.y / p.W); else if (d.label) { d.label.x = p.x / p.W + d.dx; d.label.y = p.y / p.W + d.dy; }
    paint();
  };
  const upOn = (e: RPointerEvent<HTMLCanvasElement>) => { if (drag.current?.by === e.pointerId) { drag.current = null; done({ ...docR.current, items: [...docR.current.items] }); } };
  const addText = () => {
    const c = canvas.current, t = text.trim().slice(0, 60);
    if (!c || !t) return;
    const l: Label = { k: 'label', text: t, x: 0.5, y: (c.height / c.width) * (0.3 + 0.1 * (doc.items.filter((i) => i.k === 'label').length % 5)), size: 0.07, color: colour };
    setText(''); setSel(l); done({ ...doc, items: [...doc.items, l] });
  };
  const dropSel = () => { if (sel) { done({ ...doc, items: doc.items.filter((i) => i !== sel) }); setSel(null); } };

  // ---------- saving, sending, 3D ----------
  const sizeNow = SIZES.find((s) => s[0] === size)![2];
  const file = async (): Promise<File | null> => {
    if (!photo) return null;
    setBusy('Making the picture…'); setErr(null);
    // A moment for the words to show before the work holds the page.
    await new Promise((r) => setTimeout(r, 30));
    try { return await toFile(photo, doc, kind, quality, sizeNow); } catch (e: any) { if (alive.current) setErr(e?.message ?? 'The picture could not be made.'); return null; } finally { if (alive.current) setBusy(null); }
  };
  const askSave = () => { if (guest) { needAccount('Saving a photo works in GateCape, with a free account. Your photo stays on your device there too.'); return; } setSaving(true); };
  const save = async () => { const f = await file(); if (!f) return; try { await saveFile(f.name, f); if (alive.current) { setSaving(false); setNote(`Saved as ${f.name}`); hist.current = { list: [copyOf(doc)], at: 0 }; setTurn((n) => n + 1); } } catch (e: any) { if (alive.current) setErr(e?.message ?? 'The file could not be saved.'); } };
  const onDisk = async () => { const f = await file(); if (!f || !alive.current) return; setSaving(false); const at = await disk.save(f.name, () => f); if (at && alive.current) { setNote(`Saved on the Disk: ${at}`); hist.current = { list: [copyOf(doc)], at: 0 }; setTurn((n) => n + 1); } };
  const send = async () => { const f = await file(); if (f && alive.current) { setSaving(false); setToSend(f); } };
  const open3d = async () => {
    if (!photo) return;
    if (guest) { needAccount('Making 3D from a photo works in GateCape, with a free account. It is done on your device there.'); return; }
    setBusy('Getting the picture ready…'); setErr(null);
    await new Promise((r) => setTimeout(r, 30));
    try { setThree(makePicture(photo, doc, { side: 1536 })); } catch (e: any) { setErr(e?.message ?? 'The picture could not be made.'); } finally { setBusy(null); }
  };
  const leave = (how: 'back' | 'close') => () => { if (photo && changed) setLeaving(how); else if (how === 'back' && photo && !given) setPhoto(null); else onClose(); };
  const leaveNow = () => { const how = leaving; setLeaving(null); if (how === 'back' && !given) { setPhoto(null); setErr(null); setNote(null); } else onClose(); };

  // ---------- the start: no photo yet ----------
  if (!photo) return (
    <div className="backdrop top" onClick={onClose} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); takeFile([...e.dataTransfer.files].find((f) => f.type.startsWith('image/')) ?? e.dataTransfer.files[0]); }}>
      <div className="modal pestart" role="dialog" aria-label="PhotoEdit" data-photoedit="start" onClick={(e) => e.stopPropagation()}>
        <header><b>PhotoEdit</b><Full app="photo" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {given && !err ? <p className="muted" role="status">Opening…</p> : null}
          <button className="pedrop" name="pe-open" hidden={!!given && !err} disabled={!!busy} onClick={browse}><Icon d={I.photo} size={40} stroke={1.5} /><b>{busy ?? 'Open a photo'}</b><span className="small">from this device, or drop or paste one here</span></button>
          {disk.on && !given && <button className="secondary" name="pe-disk" disabled={!!busy} onClick={() => void fromDisk()}>Open from the Disk</button>}
          <button className="secondary" name="pe-example" disabled={!!busy} onClick={openExample}>Try it with an example photo</button>
          {err && <p className="error small" role="alert">{err}</p>}
          <p className="small muted">Improve a photo with one press, set light and colour, lay a filter over it, crop and straighten it, draw on it, and make a 3D picture from it. {guest ? 'Everything happens in this browser: your photo goes to no server. Saving the result and 3D need a free GateCape account.' : 'Everything happens on this device: your photo goes to no server, and nothing is kept here after you close the window.'}</p>
        </div>
      </div>
      {disk.window}
    </div>
  );

  // ---------- the editor ----------
  const c = doc.geom.crop, h = hist.current, out = outSize(photo, doc, sizeNow), free = ratioOf(ratio) === null;
  return (
    <div className="backdrop top peback" onClick={leave('close')}>
      <div className="modal pewin" role="dialog" aria-label="PhotoEdit" data-photoedit="open" data-photo={photo.name} data-tab={tab} data-size={`${out[0]}x${out[1]}`} data-steps={h.at} onClick={(e) => e.stopPropagation()}>
        <header className="pehead">
          <button className="round flat" name="pe-back" aria-label={given ? 'Back' : 'Another photo'} title={given ? 'Back' : 'Another photo'} onClick={leave('back')}><Icon d={I.back} /></button>
          <b className="grow pename">{photo.name}</b>
          <button className="round flat" name="pe-undo" aria-label="Undo" title="Undo" disabled={h.at === 0} onClick={() => go(-1)}><Icon d={I.undo} /></button>
          <button className="round flat" name="pe-redo" aria-label="Redo" title="Redo" disabled={h.at >= h.list.length - 1} onClick={() => go(1)}><Icon d={D.redo} /></button>
          <button className={`round flat ${compare ? 'on' : ''}`} name="pe-compare" aria-label="Hold to see the photo as it was" title="Hold to see the photo as it was" onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onPointerCancel={() => setCompare(false)} onContextMenu={(e) => e.preventDefault()}><Icon d={D.compare} /></button>
          <button className="round flat" name="pe-about" aria-label="About PhotoEdit" title="About PhotoEdit" onClick={() => setAbout(true)}><Icon d={I.info} /></button>
          <button className="pesave" name="pe-save" disabled={!!busy} onClick={askSave}>Save</button>
          <Full app="photo" wide />
          <button className="round flat" aria-label="Close" onClick={leave('close')}><Icon d={I.close} /></button>
        </header>
        <div className="pemain">
          <div className="pestage" ref={stage}>
            <div className="pefit" style={{ width: fitW, height: fitH }}>
              <canvas ref={onCanvas} className={tab === 'draw' ? 'drawing' : ''} data-pecanvas onPointerDown={down} onPointerMove={moveOn} onPointerUp={upOn} onPointerCancel={upOn} />
              {tab === 'crop' && !compare && (
                <div className="pecrop" data-crop={`${c.x.toFixed(3)} ${c.y.toFixed(3)} ${c.w.toFixed(3)} ${c.h.toFixed(3)}`} style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` }} onPointerDown={cropDrag('move')}>
                  {(free ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] : ['nw', 'ne', 'se', 'sw']).map((e) => <i key={e} className={`pehandle ${e}`} data-handle={e} onPointerDown={cropDrag(e)} />)}
                </div>
              )}
            </div>
            {(busy || compare) && <div className="pesay" role="status">{busy ?? 'As it was'}</div>}
          </div>
          <div className="peside">
            <div className="petabs" role="tablist">
              {TABS.map(([id, label, icon]) => <button key={id} role="tab" name={`pe-tab-${id}`} aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { setTab(id); setSel(null); }}><Icon d={icon} size={20} /><span>{label}</span></button>)}
              <button role="tab" name="pe-tab-3d" aria-selected={false} onClick={open3d}><Icon d={D.cube} size={20} /><span>3D</span></button>
            </div>
            <div className="pepanel">
              {tab === 'improve' && <>
                <button className="peimprove" name="pe-improve" aria-pressed={doc.look.auto > 0} onClick={() => done({ ...doc, look: doc.look.auto > 0 ? { ...doc.look, auto: 0, denoise: 0, sharpen: 0 } : improved(doc.look) })}><Icon d={I.wand} size={22} /> {doc.look.auto > 0 ? 'Improved: press to take it back' : 'Improve this photo'}</button>
                <p className="small muted">Looks at the photo and corrects its light and colour cast, takes noise down and makes it a little sharper. Set how much below.</p>
                <Slide name="pe-auto" label="Light and colour" both={false} value={doc.look.auto} onLive={look('auto')} onDone={done} />
                <Slide name="pe-denoise" label="Less noise" both={false} value={doc.look.denoise} onLive={look('denoise')} onDone={done} />
                <Slide name="pe-sharpen" label="Sharper" both={false} value={doc.look.sharpen} onLive={look('sharpen')} onDone={done} />
                <p className="small muted">A photo can be saved twice as large: choose "Twice as large" when you press Save.</p>
              </>}
              {tab === 'adjust' && <>
                {SLIDERS.map(([key, label, both]) => <Slide key={key} name={`pe-${key}`} label={label} both={both} value={doc.look[key]} onLive={look(key)} onDone={done} />)}
                <button className="secondary" name="pe-reset-look" disabled={isNeutral(doc.look)} onClick={() => done({ ...doc, look: NEUTRAL })}>Put all back</button>
              </>}
              {tab === 'filters' && <>
                <div className="petiles">{FILTERS.map((f) => <FilterTile key={f.id} thumb={thumb} photo={photo} filter={f} on={doc.filter === f.id} onPick={() => done({ ...doc, filter: f.id, strength: doc.filter === f.id ? doc.strength : 1 })} />)}</div>
                {doc.filter !== 'none' && <Slide name="pe-strength" label="Strength" both={false} value={doc.strength} onLive={(v) => live({ strength: v })} onDone={done} />}
              </>}
              {tab === 'crop' && <>
                <div className="pechips">{RATIOS.map(([id, label]) => <button key={id} className={`fxchip ${ratio === id ? 'on' : ''}`} name={`pe-ratio-${id}`} aria-pressed={ratio === id} onClick={() => pickRatio(id)}>{label}</button>)}</div>
                <div className="perow">
                  <button className="secondary" name="pe-left" title="Turn left" aria-label="Turn left" onClick={() => reshape(turnLeft)}><Icon d={D.left} size={20} /></button>
                  <button className="secondary" name="pe-right" title="Turn right" aria-label="Turn right" onClick={() => reshape(turnRight)}><Icon d={D.right} size={20} /></button>
                  <button className="secondary" name="pe-mirror" title="Mirror" aria-label="Mirror" onClick={() => reshape(mirror)}><Icon d={D.mirror} size={20} /></button>
                </div>
                <label className="peslide"><span>Straighten</span><output>{doc.geom.angle.toFixed(1)}°</output>
                  <input type="range" name="pe-angle" min={-450} max={450} step={5} value={Math.round(doc.geom.angle * 10)} onChange={(e) => setDoc((d) => ({ ...d, geom: { ...d.geom, angle: Number(e.target.value) / 10 } }))} onPointerUp={() => done()} onKeyUp={() => done()} onBlur={() => done()} onDoubleClick={() => done({ ...doc, geom: { ...doc.geom, angle: 0 } })} /></label>
                <button className="secondary" name="pe-reset-crop" disabled={same({ ...doc, geom: UPRIGHT }, doc)} onClick={() => { setRatio('free'); done({ ...doc, geom: UPRIGHT }); }}>Whole photo, upright</button>
                <p className="small muted">Result: {out[0]} × {out[1]} pixels.</p>
              </>}
              {tab === 'draw' && <>
                <div className="perow">{COLOURS.map((col) => <button key={col} className={`swatch ${colour === col ? 'on' : ''}`} name={`pe-colour-${col.slice(1)}`} aria-label={`Colour ${col}`} style={{ background: col }} onClick={() => { setColour(col); if (sel) { sel.color = col; done({ ...doc, items: [...doc.items] }); } }} />)}</div>
                <div className="perow">{PENS.map((p, i) => <button key={p} className={`pensize ${pen === p ? 'on' : ''}`} name={`pe-pen-${i}`} aria-label={['Thin pen', 'Pen', 'Thick pen'][i]} onClick={() => setPen(p)}><i style={{ width: 6 + i * 6, height: 6 + i * 6 }} /></button>)}</div>
                <form className="fxtext pefxtext" onSubmit={(e) => { e.preventDefault(); addText(); }}><input name="pe-text" placeholder="Text to put on the photo" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} /><button name="pe-text-add" disabled={!text.trim()}>Add</button></form>
                <div className="perow">
                  {sel && <button className="secondary" name="pe-text-remove" onClick={dropSel}>Remove this text</button>}
                  <button className="secondary" name="pe-draw-clear" disabled={!doc.items.length} onClick={() => { setSel(null); done({ ...doc, items: [] }); }}>Wipe all</button>
                </div>
                <p className="small muted">Draw on the photo with a finger or the mouse. A text can be moved by dragging it.</p>
              </>}
              {err && <p className="error small" role="alert">{err}</p>}
              {note && <p className="small muted" role="status" data-penote>{note}</p>}
            </div>
          </div>
        </div>
      </div>
      {saving && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); if (!busy) setSaving(false); }}>
          <div className="modal pesavebox" role="dialog" aria-label="Save the photo" onClick={(e) => e.stopPropagation()}>
            <header><b>Save the photo</b><button className="round flat" aria-label="Close" disabled={!!busy} onClick={() => setSaving(false)}><Icon d={I.close} /></button></header>
            <div className="body">
              <div className="peseg">{(Object.keys(KINDS) as Kind[]).map((id) => <button key={id} type="button" name={`pe-kind-${id}`} className={kind === id ? 'on' : ''} onClick={() => setKind(id)}>{KINDS[id].label}</button>)}</div>
              <p className="small muted">{kind === 'jpeg' ? 'JPEG: small files, right for photos.' : kind === 'png' ? 'PNG: nothing is lost, large files. Keeps see-through parts.' : 'WebP: smaller than JPEG at the same quality; not every program opens it.'}</p>
              {KINDS[kind].lossy && <label className="peslide"><span>Quality</span><output>{Math.round(quality * 100)}</output><input type="range" name="pe-quality" min={40} max={100} step={1} value={Math.round(quality * 100)} onChange={(e) => setQuality(Number(e.target.value) / 100)} /></label>}
              <div className="pechips wrap">{SIZES.map(([id, label]) => <button key={id} className={`fxchip ${size === id ? 'on' : ''}`} name={`pe-size-${id}`} aria-pressed={size === id} onClick={() => setSize(id)}>{label}</button>)}</div>
              <p className="small muted" data-outsize>{out[0]} × {out[1]} pixels.{size === 'x2' && ' Enlarging makes a photo smoother for print and large screens; it cannot bring back detail the camera did not catch.'}</p>
              {err && <p className="error small" role="alert">{err}</p>}
              {given && <button name="pe-handback" disabled={!!busy} onClick={handBack}>{busy ?? given.label}</button>}
              <button className={given ? 'secondary' : ''} name="pe-save-go" disabled={!!busy} onClick={save}>{given ? 'Save to this device' : busy ?? 'Save to this device'}</button>
              <button className="secondary" name="pe-save-disk" disabled={!!busy} onClick={() => void onDisk()}>Save to the Disk</button>
              {Send && <button className="secondary" name="pe-send" disabled={!!busy} onClick={send}>Send to a chat</button>}
            </div>
          </div>
        </div>
      )}
      {leaving && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setLeaving(null); }}>
          <div className="modal confirm" role="dialog" onClick={(e) => e.stopPropagation()}>
            <b>Leave without saving?</b>
            <p className="small muted">Your changes to this photo are not saved.</p>
            <button className="danger" name="pe-leave" onClick={leaveNow}>Leave</button>
            <button className="secondary" name="pe-stay" onClick={() => setLeaving(null)}>Stay</button>
          </div>
        </div>
      )}
      {about && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setAbout(false); }}>
          <div className="modal peabout" role="dialog" aria-label="About PhotoEdit" onClick={(e) => e.stopPropagation()}>
            <header><b>About PhotoEdit</b><button className="round flat" aria-label="Close" onClick={() => setAbout(false)}><Icon d={I.close} /></button></header>
            <div className="body">
              <p>Your photo is changed on this device and goes to no server. The photo you opened is never touched: Save makes a new file.</p>
              <p><b>Improve</b> corrects light and a colour cast, takes noise down and sharpens. <b>Adjust</b> has the sliders; a double click puts one back. <b>Filters</b> are ready-made looks. <b>Crop</b> also turns, mirrors and straightens. <b>Draw</b> puts lines and text on the photo.</p>
              <p><b>3D</b> works out how far away every part of the photo is and makes a picture you can look around in, a short video of it, and a 3D model file. This needs one download of about 40 MB and then runs on your device.</p>
              <p>Every step can be undone (Ctrl+Z). Hold the button with the divided picture to see the photo as it was.</p>
              <p className="small muted">A saved photo is drawn anew, so what the camera wrote into the file, such as the place it was taken, is left behind.</p>
            </div>
          </div>
        </div>
      )}
      {three && <div onClick={(e) => e.stopPropagation()}><Suspense fallback={null}><View3d picture={three} name={photo.name} onSend={Send ? setToSend : undefined} onClose={() => setThree(null)} /></Suspense></div>}
      {toSend && Send && <div onClick={(e) => e.stopPropagation()}><Send file={toSend} onClose={() => setToSend(null)} onSent={(chat) => { setToSend(null); setNote(`Sent to ${chat}`); }} /></div>}
      {disk.window}
    </div>
  );
}
