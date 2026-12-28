// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState } from 'react';
import { FILTERS, MASKS, MASKS_DOWNLOAD_MB, applyFilter, drawMask, facesReady, findFaces, sampleFace, type Face, type Filter, type Mask } from '../lib/masks';
import { COLOURS, PENS, STICKER_EMOJI, drawItems, labelAt, type Item, type Label, type Stroke } from '../lib/photoDraw';
import { I, Icon } from './icons';
import { holdTouch } from './holdTouch';

const MAX_SIDE = 2048;

/** A small picture of a mask on a made-up face, for the strip of choices. */
export function MaskTile({ mask, on, onPick }: { mask: Mask | null; on: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, x = c.getContext('2d')!, s = c.width;
    x.clearRect(0, 0, s, s);
    x.fillStyle = '#f1c7a3'; x.beginPath(); x.ellipse(s / 2, s * 0.56, s * 0.3, s * 0.38, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#3b2a20'; for (const ex of [0.36, 0.64]) { x.beginPath(); x.arc(s * ex, s * 0.47, s * 0.028, 0, Math.PI * 2); x.fill(); }
    x.strokeStyle = '#3b2a20'; x.lineWidth = s * 0.02; x.beginPath(); x.arc(s / 2, s * 0.7, s * 0.09, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
    if (mask) drawMask(x, mask, sampleFace(s));
  }, [mask]);
  return (
    <button className={`fxtile ${on ? 'on' : ''}`} name={`mask-${mask?.id ?? 'none'}`} onClick={onPick}>
      <canvas ref={ref} width={96} height={96} />
      <span>{mask?.label ?? 'No mask'}</span>
    </button>
  );
}

/**
 * Filters and masks for one photo before it is sent. All of it happens on this device; the result replaces the
 * photo in the list of files to send.
 */
export function PhotoEffects({ file, onDone, onClose }: { file: File; onDone: (f: File) => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [src, setSrc] = useState<ImageBitmap | null>(null);
  const [filter, setFilter] = useState<Filter>(FILTERS[0]);
  const [mask, setMask] = useState<Mask | null>(null);
  const [faces, setFaces] = useState<Face[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState<Mask | null>(null);
  const [busy, setBusy] = useState(false);
  // Drawing, text and emoji lie over the photo; the photo with its filter and mask is kept ready underneath.
  const base = useRef<HTMLCanvasElement | null>(null);
  const [tab, setTab] = useState<'look' | 'draw' | 'text' | 'emoji'>('look');
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState<Label | null>(null);
  const [colour, setColour] = useState(COLOURS[2]);
  const [pen, setPen] = useState(PENS[1]);
  const [text, setText] = useState('');
  const [baseV, setBaseV] = useState(0);
  const drag = useRef<{ by: number; stroke?: Stroke; label?: Label; dx: number; dy: number } | null>(null);
  // A finger on the picture draws or moves something and scrolls nothing.
  const onCanvas = useCallback((el: HTMLCanvasElement | null) => { canvas.current = el; const off = holdTouch(el); return () => { off?.(); canvas.current = null; }; }, []);

  useEffect(() => {
    let live = true;
    createImageBitmap(file).then((b) => (live ? setSrc(b) : b.close())).catch(() => setNote('Could not read this image.'));
    return () => { live = false; };
  }, [file]);
  // Redraw: photo, then filter, then masks (masks keep their own colours).
  useEffect(() => {
    if (!src) return;
    const c = base.current ??= document.createElement('canvas');
    const k = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(src, 0, 0, c.width, c.height);
    applyFilter(x, filter);
    if (mask && faces) for (const f of faces) drawMask(x, mask, f);
    setBaseV((v) => v + 1);
  }, [src, filter, mask, faces]);
  const paint = (withSelection = true) => {
    const c = canvas.current, b = base.current;
    if (!c || !b || !b.width) return;
    if (c.width !== b.width || c.height !== b.height) { c.width = b.width; c.height = b.height; }
    const x = c.getContext('2d')!;
    x.drawImage(b, 0, 0);
    drawItems(x, items, withSelection ? sel : null);
    c.dataset.ready = '1';
  };
  useEffect(() => { paint(); }, [baseV, items, sel]);

  // A finger or the mouse on the picture: draws a line on the Draw tab, otherwise picks up and moves a text or emoji.
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => { const c = canvas.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height, W: c.width }; };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!src || drag.current) return; // a second finger draws nothing
    const p = at(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tab === 'draw') {
      const stroke: Stroke = { k: 'stroke', color: colour, w: pen, pts: [p.x / p.W, p.y / p.W] };
      drag.current = { by: e.pointerId, stroke, dx: 0, dy: 0 }; setSel(null); setItems((l) => [...l, stroke]);
      return;
    }
    const hit = labelAt(canvas.current!.getContext('2d')!, items, p.x, p.y);
    setSel(hit);
    drag.current = hit ? { by: e.pointerId, label: hit, dx: hit.x - p.x / p.W, dy: hit.y - p.y / p.W } : null;
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (d?.by !== e.pointerId) return;
    const p = at(e);
    if (d.stroke) d.stroke.pts.push(p.x / p.W, p.y / p.W);
    else if (d.label) { d.label.x = p.x / p.W + d.dx; d.label.y = p.y / p.W + d.dy; }
    paint();
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.by === e.pointerId) { drag.current = null; setItems((l) => [...l]); } };
  const addLabel = (t: string, size: number, color: string) => {
    const c = canvas.current;
    if (!c || !t.trim()) return;
    const l: Label = { k: 'label', text: t.trim().slice(0, 60), x: 0.5, y: (c.height / c.width) * (0.35 + 0.08 * (items.filter((i) => i.k === 'label').length % 5)), size, color };
    setItems((list) => [...list, l]); setSel(l);
  };
  const undo = () => { setItems((l) => l.slice(0, -1)); setSel(null); };

  const pickMask = async (m: Mask | null) => {
    setNote(null);
    if (!m) return setMask(null);
    // On a phone the one-time download is announced first.
    if (!facesReady() && !faces && matchMedia('(pointer: coarse)').matches && ask !== m) return setAsk(m);
    setAsk(null); setMask(m);
    if (faces || !src) return;
    setBusy(true);
    try {
      // Faces are looked for in the unfiltered photo, at working size.
      const k = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
      const plain = document.createElement('canvas'); plain.width = Math.round(src.width * k); plain.height = Math.round(src.height * k);
      plain.getContext('2d')!.drawImage(src, 0, 0, plain.width, plain.height);
      const found = await findFaces(plain, (mb) => setNote(`Getting masks ready… ${mb.toFixed(0)} of ${MASKS_DOWNLOAD_MB} MB`));
      setFaces(found);
      setNote(found.length ? null : 'No face found in this photo. Filters still work.');
    } catch (e: any) {
      console.warn('masks', e); setMask(null); setNote(e?.message || 'Masks are not available on this device.');
    } finally { setBusy(false); }
  };
  const done = () => {
    const c = canvas.current;
    if (!c || (filter.id === 'none' && !(mask && faces?.length) && !items.length)) return onClose();
    paint(false); // the frame around a picked text is not part of the photo
    c.toBlob((b) => { if (b) onDone(new File([b], (file.name || 'photo').replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' })); else onClose(); }, 'image/jpeg', 0.9);
  };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal photofx" onClick={(e) => e.stopPropagation()}>
        <header><b>Edit photo</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="fxstage"><canvas ref={onCanvas} className={tab === 'draw' ? 'drawing' : ''} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} /></div>
        <div className="fxtabs" role="tablist">
          {([['look', 'Filters & masks'], ['draw', 'Draw'], ['text', 'Text'], ['emoji', 'Emoji']] as const).map(([id, label]) => <button key={id} role="tab" name={`fxtab-${id}`} aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { setTab(id); if (id === 'draw') setSel(null); }}>{label}</button>)}
          <button className="round flat" name="fxundo" title="Undo" aria-label="Undo" disabled={!items.length} onClick={undo}><Icon d={I.undo} /></button>
        </div>
        {note && <p className="small muted fxnote" role="status">{note}</p>}
        {ask && (
          <p className="small fxnote">Masks need a one-time download of about {MASKS_DOWNLOAD_MB} MB. Faces are found on this device only. <button className="secondary" name="getmasks" onClick={() => pickMask(ask)}>Download</button></p>
        )}
        {tab === 'look' && <>
        <div className="fxstrip" aria-label="Filters">
          {FILTERS.map((f) => <button key={f.id} name={`filter-${f.id}`} className={`fxchip ${filter.id === f.id ? 'on' : ''}`} onClick={() => setFilter(f)}>{f.label}</button>)}
        </div>
        <div className="fxstrip" aria-label="Masks">
          <MaskTile mask={null} on={!mask} onPick={() => pickMask(null)} />
          {MASKS.map((m) => <MaskTile key={m.id} mask={m} on={mask?.id === m.id} onPick={() => pickMask(m)} />)}
        </div>
        </>}
        {(tab === 'draw' || tab === 'text') && (
          <div className="fxstrip fxtools" aria-label="Colours">
            {COLOURS.map((c) => <button key={c} name={`colour-${c.slice(1)}`} className={`swatch ${colour === c ? 'on' : ''}`} style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => { setColour(c); if (tab === 'text' && sel) { sel.color = c; setItems((l) => [...l]); } }} />)}
            {tab === 'draw' && PENS.map((w, n) => <button key={w} name={`pen-${n}`} className={`pensize ${pen === w ? 'on' : ''}`} aria-label={['Thin', 'Medium', 'Thick'][n] + ' line'} onClick={() => setPen(w)}><i style={{ width: 6 + n * 6, height: 6 + n * 6 }} /></button>)}
          </div>
        )}
        {tab === 'text' && (
          <form className="fxtext" onSubmit={(e) => { e.preventDefault(); addLabel(text, 0.07, colour); setText(''); }}>
            <input name="fxtext" value={text} maxLength={60} placeholder="Write something…" onChange={(e) => setText(e.target.value)} />
            <button name="fxaddtext" disabled={!text.trim()}>Add</button>
          </form>
        )}
        {tab === 'emoji' && (
          <div className="fxemoji" aria-label="Emoji">
            {STICKER_EMOJI.map((e) => <button key={e} type="button" onClick={() => addLabel(e, 0.16, '#ffffff')}>{e}</button>)}
          </div>
        )}
        {sel && tab !== 'draw' && (
          <div className="fxsel">
            <span className="small muted">Drag it on the photo.</span>
            <input type="range" name="fxsize" aria-label="Size" min={0.03} max={0.5} step={0.005} value={sel.size} onChange={(e) => { sel.size = Number(e.target.value); setItems((l) => [...l]); }} />
            <button className="secondary" name="fxremove" onClick={() => { setItems((l) => l.filter((i) => i !== sel)); setSel(null); }}>Remove</button>
          </div>
        )}
        <div className="row end"><button className="secondary" onClick={onClose}>Cancel</button><button name="fxdone" disabled={busy || !src} onClick={done}>Done</button></div>
      </div>
    </div>
  );
}
