// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { keepFile } from '../lib/keepFile';
import { I, Icon } from './icons';

const MAX_ZOOM = 6;

/** A photo from a chat, full screen: pinch, double tap or wheel to zoom, pull down or press beside it to close. In an album, a swipe or an arrow key goes on. */
export function PhotoView({ url, blob, name, onClose, place, onStep }: { url: string; blob: Blob; name: string; onClose: () => void; place?: string; onStep?: (d: number) => void }) {
  const back = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null);
  const at = useRef({ s: 1, x: 0, y: 0 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ x: 0, y: 0, moved: false, pinched: false });
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const [error, setError] = useState<string | null>(null);

  const draw = () => { const { s, x, y } = at.current; if (img.current) img.current.style.transform = `translate(${x}px, ${y}px) scale(${s})`; };
  /** Keeps the photo over the screen: it can be moved only as far as it is larger than the screen. */
  const settle = () => {
    const v = at.current, w = Math.max(0, (img.current!.offsetWidth * v.s - stage.current!.clientWidth) / 2), h = Math.max(0, (img.current!.offsetHeight * v.s - stage.current!.clientHeight) / 2);
    v.x = Math.max(-w, Math.min(w, v.x));
    v.y = Math.max(-h, Math.min(h, v.y));
    draw();
  };
  /** Zooms so that the point under the fingers (or the mouse) stays where it is. */
  const zoom = (to: number, cx: number, cy: number) => {
    const v = at.current, r = stage.current!.getBoundingClientRect(), s = Math.max(1, Math.min(MAX_ZOOM, to)), k = s / v.s;
    const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2;
    v.x = px - (px - v.x) * k;
    v.y = py - (py - v.y) * k;
    v.s = s;
    settle();
  };

  useEffect(() => {
    back.current!.focus({ preventScroll: true });
    // React's own wheel handler can't stop the page from zooming as well (a trackpad pinch arrives as a wheel).
    const el = stage.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(at.current.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX, e.clientY); };
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('resize', settle);
    return () => { el.removeEventListener('wheel', wheel); window.removeEventListener('resize', settle); };
  }, []);

  const down = (e: React.PointerEvent) => {
    if (!fingers.current.size) gesture.current = { x: e.clientX, y: e.clientY, moved: false, pinched: false };
    else gesture.current.pinched = true;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current, v = at.current;
    if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10) g.moved = true;
    if (other) {
      const d0 = Math.hypot(was.x - other.x, was.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      v.x += (e.clientX - was.x) / 2;
      v.y += (e.clientY - was.y) / 2;
      zoom(v.s * (d0 ? d1 / d0 : 1), (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
    } else if (v.s > 1) {
      v.x += e.clientX - was.x;
      v.y += e.clientY - was.y;
      settle();
    } else if (!g.pinched && g.moved) {
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (onStep && Math.abs(dx) > Math.abs(dy)) { v.x = dx; v.y = 0; } else { v.x = 0; v.y = Math.max(0, dy); }
      draw();
    }
  };
  const up = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return;
    const g = gesture.current;
    if (e.type === 'pointerup' && !g.pinched && at.current.s === 1 && at.current.y > 90) return onClose();
    if (e.type === 'pointerup' && onStep && !g.pinched && at.current.s === 1 && Math.abs(at.current.x) > 60) { const d = at.current.x < 0 ? 1 : -1; settle(); return onStep(d); }
    settle();
    if (e.type !== 'pointerup' || g.moved || g.pinched || e.target !== img.current) return;
    const l = lastTap.current;
    if (e.timeStamp - l.t < 320 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 30) {
      lastTap.current = { t: 0, x: 0, y: 0 };
      zoom(at.current.s > 1 ? 1 : 2.5, e.clientX, e.clientY);
    } else lastTap.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  };

  const save = () => { setError(null); keepFile(blob, name).catch(() => setError('The photo could not be saved.')); };

  // React hands events from here on to the message the photo belongs to, where a held finger opens its menu.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div ref={back} className="backdrop photoview" role="dialog" aria-modal="true" aria-label="Photo" tabIndex={-1}
      onKeyDown={(e) => { if (onStep && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); onStep(e.key === 'ArrowRight' ? 1 : -1); } }}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onPointerCancel={stop} onContextMenu={stop}
      onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onTouchCancel={stop}>
      <div ref={stage} className="pvstage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
        onClick={(e) => { if (e.target === e.currentTarget && !gesture.current.moved && !gesture.current.pinched) onClose(); }}>
        <img ref={img} src={url} alt={name} draggable={false} />
      </div>
      <div className="pvbar">
        <button className="round" name="closephoto" onClick={onClose} aria-label="Close" title="Close"><Icon d={I.close} /></button>
        {place && <span className="pvplace">{place}</span>}
        <button className="round" name="savephoto" onClick={save} aria-label="Save photo" title="Save photo"><Icon d={I.download} /></button>
      </div>
      {onStep && <><button className="round pvstep prev" name="prevphoto" aria-label="Previous photo" onClick={() => onStep(-1)}><Icon d={I.back} /></button><button className="round pvstep next" name="nextphoto" aria-label="Next photo" onClick={() => onStep(1)}><span className="flip"><Icon d={I.back} /></span></button></>}
      {error && <p className="pverror" role="alert">{error}</p>}
    </div>, document.body);
}
