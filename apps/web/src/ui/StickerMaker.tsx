// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent } from 'react';
import example from '../assets/photoedit-example.jpg';
import exampleMask from '../assets/sticker-example-mask.png';
import { isLocked } from '../lib/applock';
import { pickFiles, saveFile } from '../lib/files/device';
import { needAccount } from '../lib/guest';
import { STICKER_EMOJI } from '../lib/photoDraw';
import { OPEN_BYTES, openPhoto } from '../lib/photoedit/picture';
import type { CutOut } from '../lib/stickers/cut';
import { COLOURS, FONTS, OUTLINES, SIDE, TEXT_MAX, WORK_SIDE, canvasOf, cutPicture, drawSticker, extent, fitted, isEmpty, partAt, stickerFile, type Doc, type Part, type Words } from '../lib/stickers/make';
import { brush, boxOf, copyMask, fullMask, shapeMask, type Mask, type Shape, type ShapeKind } from '../lib/stickers/mask';
import { FIRST_PACK, PACK_MAX, addSticker, deleteSticker, fileOf, listStickers, loadSticker, moveSticker, onStickers, packsOf, type StickerInfo } from '../lib/stickers/store';
import type { SendProps } from './SendToChat';
import { StickerPic } from './StickerPic';
import { holdTouch } from './holdTouch';
import { Full } from './Full';
import { I, Icon } from './icons';
import { useDisk } from './useDisk';
import './photoedit.css';
import './stickers.css';

const isPicture = (name: string, type: string) => type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(name);
const SHAPES: [ShapeKind, string][] = [['circle', 'Circle'], ['square', 'Square'], ['heart', 'Heart'], ['star', 'Star']];
const FRESH: Doc = { parts: [], outline: { width: OUTLINES[2][1], color: '#ffffff' } };
const same = (a: Doc, b: Doc) => JSON.stringify(a) === JSON.stringify(b);
const between = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
type Step = 'home' | 'cut' | 'dress';
type Way = 'subject' | 'whole' | ShapeKind;

/**
 * The Sticker maker: a photo is cut out of its background on this device, gets words, emoji and an outline, and becomes
 * a sticker. The person's stickers are kept in packs on all their devices and stand in the emoji panel of every chat.
 *
 * `guest`: on the public page, with no account. Everything can be tried with the example, and one's own photo with the
 * shapes and the brush; the cut-out of one's own photo, saving and sending ask for the sign-in.
 * `cutOut`: in the messenger, what cuts a photo out by itself. It is handed in, so that the public pages carry none of it.
 * `Send`: in the messenger, the window that sends a sticker to a chat.
 */
export default function StickerMaker({ guest = false, onClose, cutOut, Send }: { guest?: boolean; onClose: () => void; cutOut?: CutOut; Send?: ComponentType<SendProps> }) {
  const [step, setStep] = useState<Step>('home');
  const [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [mine, setMine] = useState<StickerInfo[] | null>(guest ? [] : null), [open, setOpen] = useState<StickerInfo | null>(null);
  const [toSend, setToSend] = useState<File | null>(null), [saving, setSaving] = useState<File | null>(null), [leaving, setLeaving] = useState<null | 'home' | 'close'>(null);
  const [pack, setPack] = useState(FIRST_PACK);
  const disk = useDisk(guest);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const fail = (e: any) => { if (alive.current && e?.name !== 'AbortError' && e?.name !== 'NeedAccount') setErr(e?.message ?? 'That did not work.'); };

  // ---------- the photo and what stays of it ----------
  const photo = useRef<HTMLCanvasElement | null>(null), mask = useRef<Mask | null>(null), before = useRef<{ mask: Mask; way: Way; shape: Shape }[]>([]);
  const [way, setWay] = useState<Way>('subject'), [tool, setTool] = useState<'keep' | 'erase' | 'move'>('erase'), [size, setSize] = useState(0.05), [turnNo, setTurnNo] = useState(0);
  const [shape, setShape] = useState<Shape>({ kind: 'circle', x: 0.5, y: 0.5, r: 0.46 });
  const isShape = (w: Way): w is ShapeKind => w !== 'subject' && w !== 'whole';
  const given = useRef<Mask | null>(null), found = useRef<Mask | null>(null), job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  // ---------- the sticker ----------
  const [doc, setDoc] = useState<Doc>(FRESH), [sel, setSel] = useState(-1), [words, setWords] = useState('');
  const docR = useRef(doc); docR.current = doc;
  const cut = useRef<HTMLCanvasElement | null>(null), hist = useRef<{ list: Doc[]; at: number }>({ list: [FRESH], at: 0 });
  const [, setH] = useState(0);

  useEffect(() => { if (guest) return; const read = () => listStickers().then((l) => { if (alive.current) setMine(l); }).catch(fail); void read(); return onStickers(read); }, []);

  const keep = () => { if (mask.current) before.current = [...before.current.slice(-19), { mask: copyMask(mask.current), way, shape }]; };
  const putMask = (m: Mask) => { mask.current = m; setTurnNo((n) => n + 1); };
  const subject = async () => {
    const p = photo.current;
    if (!p) return;
    if (given.current ?? found.current) { keep(); setWay('subject'); putMask(copyMask((given.current ?? found.current)!)); return; }
    if (!cutOut) { needAccount('Cutting out your own photo works in GateCape, with a free account. It is done on your device there. Here you can use a shape and the brush.'); return; }
    job.current?.abort(); const j = (job.current = new AbortController());
    setErr(null); setBusy('Cutting out…');
    try {
      const m = await cutOut(p, (t) => { if (alive.current && job.current === j) setBusy(t); }, j.signal);
      if (!alive.current || photo.current !== p || job.current !== j) return;
      keep(); found.current = m; setWay('subject'); setTool('erase'); putMask(copyMask(m));
    } catch (e) { if (job.current === j) fail(e); } finally { if (alive.current && job.current === j) { job.current = null; setBusy(null); } }
  };
  const start = async (file: Blob, name: string, own?: Mask | null) => {
    setBusy('Opening…'); setErr(null); setNote(null);
    try {
      const p = await openPhoto(file, name), k = Math.min(1, WORK_SIDE / Math.max(p.w, p.h)), [c, g] = canvasOf(p.w * k, p.h * k);
      g.drawImage(p.src, 0, 0, c.width, c.height);
      if (!alive.current) return;
      photo.current = c; before.current = []; found.current = null; given.current = own ? await fitMask(c.width, c.height) : null;
      if (!alive.current) return;
      setBusy(null); setDoc(FRESH); hist.current = { list: [FRESH], at: 0 }; setSel(-1); cut.current = null;
      if (given.current) { mask.current = copyMask(given.current); setWay('subject'); setTool('erase'); setStep('cut'); setTurnNo((n) => n + 1); return; }
      const s: Shape = { kind: 'circle', x: 0.5, y: 0.5, r: 0.46 };
      setShape(s); setStep('cut');
      // With no account the cut-out is not to be had; a circle is a good beginning.
      if (guest) { mask.current = shapeMask(c.width, c.height, s); setWay('circle'); setTool('move'); setTurnNo((n) => n + 1); } else { mask.current = fullMask(c.width, c.height); setWay('whole'); setTurnNo((n) => n + 1); void subject(); }
    } catch (e) { fail(e); } finally { if (alive.current && !job.current) setBusy(null); }
  };
  /** What stays of the example photo, worked out beforehand by the same model. */
  const fitMask = async (w: number, h: number): Promise<Mask> => {
    const img = new Image(); img.src = exampleMask; await img.decode();
    const [, g] = canvasOf(w, h); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, m = fullMask(w, h);
    for (let i = 0; i < m.a.length; i++) m.a[i] = d[i * 4];
    return m;
  };
  const browse = async () => {
    try {
      const { files, refused } = await pickFiles({ accept: 'image/*', maxBytes: OPEN_BYTES });
      if (refused.length) return setErr('This file is too large to open here.');
      if (files[0]) await start(new Blob([files[0].bytes], { type: files[0].type }), files[0].name);
    } catch (e) { fail(e); }
  };
  const fromDisk = async () => { setErr(null); const f = (await disk.open({ fits: isPicture, maxBytes: OPEN_BYTES })).files[0]; if (f) await start(new Blob([f.bytes], { type: f.type }), f.name); };
  const openExample = async () => { setBusy('Opening…'); try { await start(await (await fetch(example)).blob(), 'coffee.jpg', fullMask(1, 1)); } catch { setErr('The example could not be loaded.'); setBusy(null); } };
  const takeFile = (f: File | null | undefined) => { if (!f) return; if (f.size > OPEN_BYTES) setErr('This file is too large to open here.'); else void start(f, f.name || 'photo'); };
  const onlyWords = () => { photo.current = null; mask.current = null; cut.current = null; setErr(null); setNote(null); setDoc(FRESH); hist.current = { list: [FRESH], at: 0 }; setSel(-1); setStep('dress'); };
  useEffect(() => {
    if (step !== 'home') return;
    const on = (e: ClipboardEvent) => { if (isLocked()) return; const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); takeFile(f); } };
    window.addEventListener('paste', on); return () => window.removeEventListener('paste', on);
  }, [step]);

  const pickWay = (w: Way) => {
    const p = photo.current;
    if (!p || busy) return;
    setErr(null);
    if (w === 'subject') return void subject();
    keep(); setWay(w);
    if (isShape(w)) { const s = { ...shape, kind: w }; setShape(s); setTool('move'); putMask(shapeMask(p.width, p.height, s)); } else { setTool('erase'); putMask(fullMask(p.width, p.height)); }
  };
  const reshape = (s: Shape) => { const p = photo.current; if (!p) return; setShape(s); putMask(shapeMask(p.width, p.height, s)); };
  const back = () => { const b = before.current.pop(); if (b) { setWay(b.way); setShape(b.shape); if (!isShape(b.way)) setTool((t) => (t === 'move' ? 'erase' : t)); putMask(b.mask); } };
  const toDress = () => {
    const p = photo.current, m = mask.current;
    if (!p || !m) return;
    const c = cutPicture(p, m);
    if (!c) return setErr('Nothing is left of the photo. Choose what should stay.');
    cut.current = c; setErr(null);
    // Coming back from here to the photo keeps the words and where everything lies.
    if (!docR.current.parts.some((x) => x.k === 'photo')) { const d = { ...docR.current, parts: [fitted(), ...docR.current.parts] }; setDoc(d); hist.current = { list: [d], at: 0 }; }
    setSel(-1); setStep('dress');
  };

  // ---------- steps of the sticker ----------
  const done = (d: Doc = docR.current) => {
    const h = hist.current;
    if (d !== docR.current) { docR.current = d; setDoc(d); }
    if (same(h.list[h.at], d)) return;
    h.list = [...h.list.slice(Math.max(0, h.at - 60), h.at + 1), structuredClone(d)]; h.at = h.list.length - 1; setH((n) => n + 1);
  };
  const go = (by: number) => { const h = hist.current, to = h.at + by; if (to < 0 || to >= h.list.length) return; h.at = to; setSel(-1); setDoc(structuredClone(h.list[to])); setH((n) => n + 1); };
  const change = (i: number, part: Partial<Words>, end = false) => { const d: Doc = { ...docR.current, parts: docR.current.parts.map((p, k) => (k === i ? ({ ...p, ...part } as Part) : p)) }; docR.current = d; setDoc(d); if (end) done(d); };
  const add = (text: string, emoji: boolean) => {
    const t = text.replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ').trim().slice(0, TEXT_MAX);
    if (!t) return;
    if (doc.parts.length >= 30) return setErr('That is as much as fits on one sticker.');
    const n = doc.parts.filter((p) => p.k === 'words').length, alone = !doc.parts.length;
    const w: Words = { k: 'words', text: t, x: 0.5, y: alone ? 0.5 : emoji ? 0.2 + (n % 3) * 0.12 : 0.86 - (n % 4) * 0.17, size: emoji ? (alone ? 0.6 : 0.24) : 0.17, turn: 0, color: '#ffffff', font: 'round' };
    // Words that would reach over the edge begin smaller.
    const [wide] = extent(w, null); if (wide > 0.9) w.size = Math.max(0.05, (w.size * 0.9) / wide);
    const d = { ...doc, parts: [...doc.parts, w] };
    done(d); setSel(d.parts.length - 1); setWords('');
  };
  const drop = () => { if (sel < 0) return; done({ ...doc, parts: doc.parts.filter((_, i) => i !== sel) }); setSel(-1); };
  const layer = (up: boolean) => { const to = sel + (up ? 1 : -1); if (sel < 0 || to < 0 || to >= doc.parts.length) return; const l = [...doc.parts]; [l[sel], l[to]] = [l[to], l[sel]]; done({ ...doc, parts: l }); setSel(to); };

  // ---------- the pictures on the screen ----------
  const canvas = useRef<HTMLCanvasElement | null>(null), stage = useRef<HTMLDivElement>(null), [room, setRoom] = useState({ w: 0, h: 0 });
  const onCanvas = useCallback((el: HTMLCanvasElement | null) => { canvas.current = el; const off = holdTouch(el); return () => { off?.(); canvas.current = null; }; }, []);
  useEffect(() => { const el = stage.current; if (!el) return; const see = () => setRoom({ w: el.clientWidth, h: el.clientHeight }); see(); const ro = new ResizeObserver(see); ro.observe(el); return () => ro.disconnect(); }, [step]);
  const paint = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const count = () => { c.dataset.painted = String(Number(c.dataset.painted ?? 0) + 1); };
    if (step === 'cut') {
      const p = photo.current, m = mask.current;
      if (!p || !m) return;
      if (c.width !== p.width || c.height !== p.height) { c.width = p.width; c.height = p.height; }
      const g = c.getContext('2d')!, px = p.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, p.width, p.height), d = px.data;
      // What goes is dark and pale; what stays is as it is.
      for (let i = 0; i < m.a.length; i++) { const v = m.a[i]; if (v === 255) continue; const k = i * 4, grey = (d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11) * 0.22 + 12, t = v / 255; d[k] = d[k] * t + grey * (1 - t); d[k + 1] = d[k + 1] * t + grey * (1 - t); d[k + 2] = d[k + 2] * t + (grey + 8) * (1 - t); }
      g.putImageData(px, 0, 0); return count();
    }
    if (c.width !== SIDE) { c.width = SIDE; c.height = SIDE; }
    const g = c.getContext('2d')!, d = docR.current; g.clearRect(0, 0, SIDE, SIDE); g.drawImage(drawSticker(d, cut.current), 0, 0);
    const s = d.parts[sel];
    if (s) {
      const [w, h] = extent(s, cut.current), pad = 0.012;
      g.save(); g.translate(s.x * SIDE, s.y * SIDE); g.rotate((s.turn * Math.PI) / 180); g.setLineDash([9, 6]); g.lineWidth = 2.5;
      for (const [col, off] of [['#fff', 0], ['#2f6fed', 7.5]] as const) { g.strokeStyle = col; g.lineDashOffset = off; g.strokeRect((-w / 2 - pad) * SIDE, (-h / 2 - pad) * SIDE, (w + pad * 2) * SIDE, (h + pad * 2) * SIDE); }
      g.restore();
    }
    count();
  }, [step, sel]);
  useEffect(() => { const id = requestAnimationFrame(paint); return () => cancelAnimationFrame(id); }, [paint, turnNo, doc]);
  const cw = step === 'cut' ? photo.current?.width ?? 1 : SIDE, ch = step === 'cut' ? photo.current?.height ?? 1 : SIDE, k = Math.min((room.w - 20) / cw, (room.h - 20) / ch, step === 'dress' ? 1.25 : 2);

  // ---------- fingers on the picture ----------
  const drag = useRef<{ x: number; y: number; from?: Shape; part?: Part; i?: number } | null>(null), fingers = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef<{ i: number; d: number; a: number; part: Part } | null>(null);
  const at = (e: RPointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const two = () => { const [a, b] = [...fingers.current.values()]; return { d: Math.max(0.01, Math.hypot(a.x - b.x, a.y - b.y)), a: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI }; };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const p = at(e); e.currentTarget.setPointerCapture(e.pointerId);
    if (step === 'cut') {
      if (drag.current || !mask.current) return;
      fingers.current.set(e.pointerId, p); keep(); drag.current = { ...p, ...(tool === 'move' && isShape(way) ? { from: shape } : {}) };
      if (!drag.current.from) { brush(mask.current, p.x * cw, p.y * ch, p.x * cw, p.y * ch, size * Math.max(cw, ch), tool === 'keep'); setTurnNo((n) => n + 1); }
      return;
    }
    if (fingers.current.size >= 2) return;
    fingers.current.set(e.pointerId, p);
    if (fingers.current.size === 2 && sel >= 0 && doc.parts[sel]) { drag.current = null; pinch.current = { i: sel, ...two(), part: docR.current.parts[sel] }; return; }
    const i = partAt(docR.current, cut.current, p.x, p.y, e.pointerType === 'touch' ? 0.04 : 0.015);
    setSel(i); if (i >= 0) drag.current = { ...p, i, part: docR.current.parts[i] };
  };
  const moveOn = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!fingers.current.has(e.pointerId)) return;
    const p = at(e), d = drag.current; fingers.current.set(e.pointerId, p);
    if (step === 'cut') {
      if (!d || !mask.current) return;
      if (d.from) return reshape({ ...d.from, x: between(d.from.x + p.x - d.x, 0, 1), y: between(d.from.y + p.y - d.y, 0, 1) });
      brush(mask.current, d.x * cw, d.y * ch, p.x * cw, p.y * ch, size * Math.max(cw, ch), tool === 'keep'); d.x = p.x; d.y = p.y; setTurnNo((n) => n + 1);
      return;
    }
    const z = pinch.current;
    if (z && fingers.current.size === 2) { const t = two(); let turn = z.part.turn + t.a - z.a; turn = ((((turn + 180) % 360) + 360) % 360) - 180; change(z.i, { size: between((z.part.size * t.d) / z.d, 0.04, 2), turn: Math.round(turn) }); return; }
    if (d?.part && d.i !== undefined) change(d.i, { x: between(d.part.x + p.x - d.x, 0, 1), y: between(d.part.y + p.y - d.y, 0, 1) });
  };
  const upOn = (e: RPointerEvent<HTMLCanvasElement>) => { if (!fingers.current.delete(e.pointerId)) return; drag.current = null; pinch.current = null; if (step === 'dress') done(); };
  useEffect(() => { fingers.current.clear(); drag.current = null; pinch.current = null; }, [step]);
  useEffect(() => {
    if (step === 'home') return;
    const on = (e: KeyboardEvent) => {
      if (isLocked() || (e.target as HTMLElement)?.matches?.('input[type=text], textarea') || saving || toSend || leaving) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); if (step === 'cut') { if (!e.shiftKey && e.code === 'KeyZ' && !busy) back(); } else go(e.code === 'KeyY' || e.shiftKey ? 1 : -1); } else if (step === 'dress' && sel >= 0 && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); drop(); }
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  });

  // ---------- the finished sticker ----------
  const finish = async () => {
    setErr(null);
    if (guest) { needAccount('Keeping a sticker and sending it to a chat works in GateCape, with a free account.'); return; }
    const c = drawSticker(docR.current, cut.current);
    if (isEmpty(c)) return setErr('This sticker is still empty. Add a photo, words or an emoji.');
    try { const f = await stickerFile(c); if (alive.current) setSaving(f); } catch (e) { fail(e); }
  };
  const saved = useRef(false);
  const store = async () => {
    if (!saving || busy) return;
    setBusy('Saving…'); setErr(null);
    try { const s = await addSticker(saving, pack); if (!alive.current) return; saved.current = true; setSaving(null); setStep('home'); setNote(`Saved in "${s.pack}". It stands in the emoji panel of every chat.`); } catch (e) { fail(e); } finally { if (alive.current) setBusy(null); }
  };
  const asFile = async (f: File) => { try { await saveFile(f.name, f); } catch (e) { fail(e); } };
  const fromMine = async (then: (f: File) => void) => { if (!open) return; try { const s = await loadSticker(open.id); if (!s) throw new Error('This sticker is no longer here.'); then(fileOf(s)); } catch (e) { fail(e); } };
  const leave = (how: 'home' | 'close') => () => { if (step === 'home') onClose(); else setLeaving(how); };
  const leaveNow = () => { const how = leaving; setLeaving(null); job.current?.abort(); job.current = null; setBusy(null); setErr(null); if (how === 'close') onClose(); else setStep('home'); };
  const packs = packsOf(mine ?? []), names = [...new Set([FIRST_PACK, ...packs.map((p) => p.name)])];
  const part = doc.parts[sel], h = hist.current;

  const head = (title: string) => (
    <header className="pehead">
      {step !== 'home' && <button className="round flat" name="st-back" aria-label="Back" title="Back" onClick={() => { if (step === 'dress' && photo.current) { setErr(null); setStep('cut'); } else leave('home')(); }}><Icon d={I.back} /></button>}
      <b className="grow pename">{title}</b>
      {step === 'cut' && <button className="round flat" name="st-undo" aria-label="Undo" title="Undo" disabled={!!busy || !before.current.length} onClick={back}><Icon d={I.undo} /></button>}
      {step === 'dress' && <>
        <button className="round flat" name="st-undo" aria-label="Undo" title="Undo" disabled={h.at === 0} onClick={() => go(-1)}><Icon d={I.undo} /></button>
        <button className="round flat stredo" name="st-redo" aria-label="Redo" title="Redo" disabled={h.at >= h.list.length - 1} onClick={() => go(1)}><Icon d={I.undo} /></button>
      </>}
      {step === 'cut' && <button className="pesave" name="st-next" disabled={!!busy} onClick={toDress}>Next</button>}
      {step === 'dress' && <button className="pesave" name="st-done" disabled={!!busy} onClick={() => void finish()}>Done</button>}
      <Full app="stickers" wide />
      <button className="round flat" aria-label="Close" onClick={leave('close')}><Icon d={I.close} /></button>
    </header>
  );

  return (
    <div className={`backdrop top ${step === 'home' ? '' : 'peback'}`} onClick={leave('close')} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (step === 'home') takeFile([...e.dataTransfer.files].find((f) => f.type.startsWith('image/')) ?? e.dataTransfer.files[0]); }}>
      {step === 'home' ? (
        <div className="modal sthome" role="dialog" aria-label="Sticker maker" data-stickers="home" onClick={(e) => e.stopPropagation()}>
          {head('Sticker maker')}
          <div className="body">
            {note && <p className="stnote small" role="status">{note}</p>}
            <button className="pedrop" name="st-open" disabled={!!busy} onClick={browse}><Icon d={I.photo} size={36} stroke={1.5} /><b>{busy ?? 'Make a sticker from a photo'}</b><span className="small">from this device, or drop or paste one here</span></button>
            <div className="strow">
              <button className="secondary" name="st-words" disabled={!!busy} onClick={onlyWords}>Only words and emoji</button>
              {disk.on && <button className="secondary" name="st-disk" disabled={!!busy} onClick={() => void fromDisk()}>Photo from the Disk</button>}
              <button className="secondary" name="st-example" disabled={!!busy} onClick={openExample}>Try an example photo</button>
            </div>
            {err && <p className="error small" role="alert">{err}</p>}
            {packs.map((p) => (
              <section key={p.name} className="stpack" data-pack={p.name}>
                <h3>{p.name} <span className="muted small">{p.stickers.length}</span></h3>
                <div className="stgrid">{p.stickers.map((s) => <button key={s.id} className="sttile" name="st-mine" aria-label="Sticker" onClick={() => { setErr(null); setOpen(s); }}><StickerPic id={s.id} /></button>)}</div>
              </section>
            ))}
            <p className="small muted">{guest ? 'The sticker is made in this browser, and your photo goes to no server. Cutting out your own photo by itself, keeping stickers and sending them need a free GateCape account.' : mine?.length ? 'Your stickers are the same on all your devices. In a chat they stand at the top of the emoji panel.' : 'The photo is cut out on this device and goes to no server. Your stickers will stand here and at the top of the emoji panel of every chat, on all your devices.'}</p>
          </div>
        </div>
      ) : (
        <div className="modal pewin stwin" role="dialog" aria-label="Sticker maker" data-stickers={step} data-way={way} data-busy={busy ? '1' : ''} data-parts={doc.parts.length} onClick={(e) => e.stopPropagation()}>
          {head(step === 'cut' ? 'Cut out' : 'Sticker')}
          <div className="pemain">
            <div className="pestage" ref={stage}>
              <div className={`pefit ${step === 'dress' ? 'stclear' : ''}`} style={{ width: Math.max(1, cw * k), height: Math.max(1, ch * k) }}>
                <canvas ref={onCanvas} data-stcanvas className={step === 'cut' && tool !== 'move' ? 'drawing' : 'stmove'} onPointerDown={down} onPointerMove={moveOn} onPointerUp={upOn} onPointerCancel={upOn} />
              </div>
              {busy && <div className="pesay" role="status">{busy}</div>}
            </div>
            <div className="peside"><div className="pepanel">
              {err && <p className="error small" role="alert">{err}</p>}
              {step === 'cut' ? <>
                <div className="pechips wrap" role="group" aria-label="What stays">
                  <button className={`fxchip ${way === 'subject' ? 'on' : ''}`} name="st-way-subject" aria-pressed={way === 'subject'} disabled={!!busy} onClick={() => pickWay('subject')}>Cut out by itself</button>
                  {SHAPES.map(([id, label]) => <button key={id} className={`fxchip ${way === id ? 'on' : ''}`} name={`st-way-${id}`} aria-pressed={way === id} disabled={!!busy} onClick={() => pickWay(id)}>{label}</button>)}
                  <button className={`fxchip ${way === 'whole' ? 'on' : ''}`} name="st-way-whole" aria-pressed={way === 'whole'} disabled={!!busy} onClick={() => pickWay('whole')}>Whole photo</button>
                </div>
                <div className="peseg">
                  {isShape(way) && <button name="st-tool-move" className={tool === 'move' ? 'on' : ''} onClick={() => setTool('move')}>Move</button>}
                  <button name="st-tool-erase" className={tool === 'erase' ? 'on' : ''} onClick={() => setTool('erase')}>Take away</button>
                  <button name="st-tool-keep" className={tool === 'keep' ? 'on' : ''} onClick={() => setTool('keep')}>Bring back</button>
                </div>
                {tool === 'move' && isShape(way)
                  ? <label className="peslide"><span>Size of the shape</span><input type="range" name="st-shape-size" min={10} max={100} value={Math.round(shape.r * 100)} onPointerDown={keep} onChange={(e) => reshape({ ...shape, r: Number(e.target.value) / 100 })} /></label>
                  : <label className="peslide"><span>Size of the brush</span><input type="range" name="st-brush" min={1} max={15} step={0.5} value={size * 100} onChange={(e) => setSize(Number(e.target.value) / 100)} /></label>}
                <p className="small muted">{tool === 'move' && isShape(way) ? 'Move the shape on the photo with a finger or the mouse.' : 'The bright part becomes the sticker. Paint over the photo to take something away or to bring it back.'}</p>
              </> : <>
                <form className="stadd" onSubmit={(e) => { e.preventDefault(); add(words, false); }}>
                  <input type="text" name="st-text" placeholder="Words on the sticker" maxLength={TEXT_MAX} value={words} onChange={(e) => setWords(e.target.value)} />
                  <button name="st-add" disabled={!words.trim()}>Add</button>
                </form>
                <div className="stemoji" role="group" aria-label="Emoji">{STICKER_EMOJI.map((e) => <button key={e} type="button" onClick={() => add(e, true)}>{e}</button>)}</div>
                {part ? <div className="stpart" data-part={part.k}>
                  <label className="peslide"><span>Size</span><input type="range" name="st-size" min={4} max={part.k === 'photo' ? 200 : 100} value={Math.round(part.size * 100)} onChange={(e) => change(sel, { size: Number(e.target.value) / 100 })} onPointerUp={() => done()} onKeyUp={() => done()} onBlur={() => done()} /></label>
                  <label className="peslide"><span>Turn</span><input type="range" name="st-turn" min={-180} max={180} value={part.turn} onChange={(e) => change(sel, { turn: Number(e.target.value) })} onPointerUp={() => done()} onKeyUp={() => done()} onBlur={() => done()} onDoubleClick={() => change(sel, { turn: 0 }, true)} /></label>
                  {part.k === 'words' && <>
                    <div className="stdots" role="group" aria-label="Colour of the words">{COLOURS.map((c) => <button key={c} type="button" name={`st-colour-${c.slice(1)}`} aria-label={`Colour ${c}`} aria-pressed={part.color === c} className={part.color === c ? 'on' : ''} style={{ background: c }} onClick={() => change(sel, { color: c }, true)} />)}</div>
                    <div className="pechips wrap" role="group" aria-label="Letters">{FONTS.map((f) => <button key={f.id} type="button" name={`st-font-${f.id}`} aria-pressed={part.font === f.id} className={`fxchip ${part.font === f.id ? 'on' : ''}`} onClick={() => change(sel, { font: f.id }, true)}>{f.label}</button>)}</div>
                  </>}
                  <div className="strow">
                    <button className="secondary" name="st-up" disabled={sel >= doc.parts.length - 1} onClick={() => layer(true)}>Forward</button>
                    <button className="secondary" name="st-down" disabled={sel <= 0} onClick={() => layer(false)}>Back</button>
                    <button className="secondary" name="st-drop" onClick={drop}>Take off</button>
                  </div>
                </div> : <p className="small muted">Press something on the sticker to move, size or turn it. On a phone two fingers do it too.</p>}
                <div className="stgroup"><span className="small muted">Outline</span>
                  <div className="peseg">{OUTLINES.map(([label, w]) => <button key={label} type="button" name={`st-outline-${label.toLowerCase()}`} className={doc.outline.width === w ? 'on' : ''} onClick={() => done({ ...doc, outline: { ...doc.outline, width: w } })}>{label}</button>)}</div>
                  {doc.outline.width > 0 && <div className="stdots" role="group" aria-label="Colour of the outline">{COLOURS.map((c) => <button key={c} type="button" name={`st-rim-${c.slice(1)}`} aria-label={`Outline ${c}`} aria-pressed={doc.outline.color === c} className={doc.outline.color === c ? 'on' : ''} style={{ background: c }} onClick={() => done({ ...doc, outline: { ...doc.outline, color: c } })} />)}</div>}
                </div>
              </>}
            </div></div>
          </div>
        </div>
      )}
      {saving && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); if (!busy) setSaving(null); }}>
          <div className="modal pesavebox" role="dialog" aria-label="Your sticker" onClick={(e) => e.stopPropagation()}>
            <header><b>Your sticker</b><button className="round flat" aria-label="Close" disabled={!!busy} onClick={() => setSaving(null)}><Icon d={I.close} /></button></header>
            <div className="body">
              <StickerPic file={saving} big />
              <PackField pack={pack} names={names} onPack={setPack} />
              {err && <p className="error small" role="alert">{err}</p>}
              <button name="st-store" disabled={!!busy || !pack.trim()} onClick={() => void store()}>{busy ?? 'Save to my stickers'}</button>
              {Send && <button className="secondary" name="st-send" disabled={!!busy} onClick={() => setToSend(saving)}>Send to a chat</button>}
              <button className="secondary" name="st-file" disabled={!!busy} onClick={() => void asFile(saving)}>Save as a picture</button>
              <button className="secondary" name="st-ondisk" disabled={!!busy} onClick={() => { const f = saving; setSaving(null); void disk.save(f.name, () => f).then((p) => { if (alive.current && p) setSaving(f); }); }}>Save to the Disk</button>
            </div>
          </div>
        </div>
      )}
      {open && <Mine s={open} names={names} err={err} onClose={() => { setOpen(null); setErr(null); }} onSend={Send && (() => void fromMine(setToSend))} onFile={() => void fromMine((f) => void asFile(f))} onMove={(p) => { moveSticker(open.id, p).then(() => { if (alive.current) setOpen(null); }).catch(fail); }} onDelete={() => { deleteSticker(open.id).then(() => { if (alive.current) setOpen(null); }).catch(fail); }} />}
      {leaving && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setLeaving(null); }}>
          <div className="modal confirm" role="dialog" onClick={(e) => e.stopPropagation()}>
            <b>Leave without saving?</b><p className="small muted">This sticker is not finished yet.</p>
            <button className="danger" name="st-leave" onClick={leaveNow}>Leave</button>
            <button className="secondary" name="st-stay" onClick={() => setLeaving(null)}>Stay</button>
          </div>
        </div>
      )}
      {toSend && Send && <div onClick={(e) => e.stopPropagation()}><Send file={toSend} onClose={() => setToSend(null)} onSent={(chat) => { setToSend(null); setOpen(null); if (!saving) setNote(`Sent to ${chat}`); else { setErr(null); setNote(`Sent to ${chat}`); } }} /></div>}
      {disk.window}
    </div>
  );
}

/** The pack a sticker goes into: a name typed or pressed. */
function PackField({ pack, names, onPack }: { pack: string; names: string[]; onPack: (p: string) => void }) {
  return <>
    <label className="stfield"><span className="small muted">Pack</span><input type="text" name="st-pack" maxLength={PACK_MAX} value={pack} onChange={(e) => onPack(e.target.value)} /></label>
    {names.length > 1 && <div className="pechips wrap" role="group" aria-label="Packs">{names.map((n) => <button key={n} type="button" className={`fxchip ${n === pack ? 'on' : ''}`} data-packname={n} onClick={() => onPack(n)}>{n}</button>)}</div>}
  </>;
}

/** One of the person's stickers: send it, save it, move it to another pack, delete it. */
function Mine({ s, names, err, onClose, onSend, onFile, onMove, onDelete }: { s: StickerInfo; names: string[]; err: string | null; onClose: () => void; onSend?: () => void; onFile: () => void; onMove: (pack: string) => void; onDelete: () => void }) {
  const [pack, setPack] = useState(s.pack), [sure, setSure] = useState(false);
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal pesavebox" role="dialog" aria-label="Sticker" data-mine={s.id} onClick={(e) => e.stopPropagation()}>
        <header><b>{s.pack}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <StickerPic id={s.id} big />
          {onSend && <button name="st-send" onClick={onSend}>Send to a chat</button>}
          <button className="secondary" name="st-file" onClick={onFile}>Save as a picture</button>
          <PackField pack={pack} names={names} onPack={setPack} />
          <button className="secondary" name="st-move" disabled={!pack.trim() || pack.trim() === s.pack} onClick={() => onMove(pack)}>Move to this pack</button>
          {err && <p className="error small" role="alert">{err}</p>}
          <button className="danger" name="st-delete" onClick={() => (sure ? onDelete() : setSure(true))}>{sure ? 'Delete it on all my devices' : 'Delete'}</button>
        </div>
      </div>
    </div>
  );
}
