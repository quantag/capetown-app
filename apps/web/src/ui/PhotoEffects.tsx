// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { FILTERS, MASKS, MASKS_DOWNLOAD_MB, applyFilter, drawMask, facesReady, findFaces, sampleFace, type Face, type Filter, type Mask } from '../lib/masks';
import { I, Icon } from './icons';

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

  useEffect(() => {
    let live = true;
    createImageBitmap(file).then((b) => (live ? setSrc(b) : b.close())).catch(() => setNote('Could not read this image.'));
    return () => { live = false; };
  }, [file]);
  // Redraw: photo, then filter, then masks (masks keep their own colours).
  useEffect(() => {
    const c = canvas.current;
    if (!c || !src) return;
    const k = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(src, 0, 0, c.width, c.height);
    applyFilter(x, filter);
    if (mask && faces) for (const f of faces) drawMask(x, mask, f);
    c.dataset.ready = '1';
  }, [src, filter, mask, faces]);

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
    if (!c || (filter.id === 'none' && !(mask && faces?.length))) return onClose();
    c.toBlob((b) => { if (b) onDone(new File([b], (file.name || 'photo').replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' })); else onClose(); }, 'image/jpeg', 0.9);
  };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal photofx" onClick={(e) => e.stopPropagation()}>
        <header><b>Masks and filters</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="fxstage"><canvas ref={canvas} /></div>
        {note && <p className="small muted fxnote" role="status">{note}</p>}
        {ask && (
          <p className="small fxnote">Masks need a one-time download of about {MASKS_DOWNLOAD_MB} MB. Faces are found on this device only. <button className="secondary" name="getmasks" onClick={() => pickMask(ask)}>Download</button></p>
        )}
        <div className="fxstrip" aria-label="Filters">
          {FILTERS.map((f) => <button key={f.id} name={`filter-${f.id}`} className={`fxchip ${filter.id === f.id ? 'on' : ''}`} onClick={() => setFilter(f)}>{f.label}</button>)}
        </div>
        <div className="fxstrip" aria-label="Masks">
          <MaskTile mask={null} on={!mask} onPick={() => pickMask(null)} />
          {MASKS.map((m) => <MaskTile key={m.id} mask={m} on={mask?.id === m.id} onPick={() => pickMask(m)} />)}
        </div>
        <div className="row end"><button className="secondary" onClick={onClose}>Cancel</button><button name="fxdone" disabled={busy || !src} onClick={done}>Done</button></div>
      </div>
    </div>
  );
}
