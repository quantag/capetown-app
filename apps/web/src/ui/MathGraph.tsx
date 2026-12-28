// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { compile } from '../lib/math/expr';
import type { Graph } from '../lib/math/run';
import { decimalText } from '../lib/math/show';
import { Icon } from './icons';

/** The colours of the curves: the same in every skin, told apart on light and on dark. */
export const CURVES = ['#2f86d6', '#e0526a', '#2f9e6b', '#e39a1b', '#8b62d9', '#12a3a6', '#c9589a', '#8a94a3'];
interface View { x0: number; x1: number; y0: number; y1: number }

/** Steps of 1, 2 or 5 times a power of ten, some six to ten of them across. */
function ticks(lo: number, hi: number, want: number): { at: number[]; step: number } {
  const raw = (hi - lo) / want, mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag, step = (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
  const at: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) at.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { at, step };
}
const label = (v: number, step: number) => decimalText(Number(v.toPrecision(12)), Math.max(3, Math.ceil(Math.log10(Math.max(1, Math.abs(v) / step))) + 2)).replace('-', '−');

/** The heights to show at first: where most of the curves are, without the few points that shoot away. */
function fit(fs: ((x: number) => number)[], x0: number, x1: number): [number, number] {
  const ys: number[] = [];
  for (const f of fs) for (let i = 0; i <= 400; i++) { const y = f(x0 + ((x1 - x0) * i) / 400); if (Number.isFinite(y)) ys.push(y); }
  if (!ys.length) return [-10, 10];
  ys.sort((a, b) => a - b);
  let lo = ys[Math.floor(ys.length * 0.03)], hi = ys[Math.ceil(ys.length * 0.97) - 1];
  // Nothing shoots away: all of it is shown.
  if (ys[ys.length - 1] - ys[0] <= 4 * (hi - lo) + 1e-12) { lo = ys[0]; hi = ys[ys.length - 1]; }
  if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { const pad = Math.max(1, Math.abs(hi) * 0.5); return [lo - pad, hi + pad]; }
  const pad = (hi - lo) * 0.12;
  return [lo - pad, hi + pad];
}

/**
 * A graph of functions of one unknown. Drag to move, pinch or turn the wheel to come closer, and point at a curve to
 * read a place on it. Everything is drawn on this device from the functions themselves; no picture comes from anywhere.
 */
export function MathGraph({ graph }: { graph: Graph }) {
  const fs = useMemo(() => graph.curves.map((c) => compile(c.e, graph.x)), [graph]);
  const home = useMemo((): View => { const [y0, y1] = fit(fs, graph.lo, graph.hi); return { x0: graph.lo, x1: graph.hi, y0, y1 }; }, [fs, graph]);
  const [view, setView] = useState(home);
  const [spot, setSpot] = useState<{ i: number; x: number; y: number } | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const canvas = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null), latest = useRef(view);
  latest.current = view;
  useEffect(() => { setView(home); setSpot(null); }, [home]);
  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current!, { w, h } = box;
    if (!w || !h) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d')!, css = getComputedStyle(c);
    const ink = css.getPropertyValue('--text').trim() || '#222', faint = css.getPropertyValue('--muted').trim() || '#888';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const { x0, x1, y0, y1 } = view, X = (x: number) => ((x - x0) / (x1 - x0)) * w, Y = (y: number) => h - ((y - y0) / (y1 - y0)) * h;
    const tx = ticks(x0, x1, Math.max(3, w / 80)), ty = ticks(y0, y1, Math.max(3, h / 56));
    // The grid.
    g.lineWidth = 1; g.strokeStyle = faint; g.globalAlpha = 0.22;
    g.beginPath();
    for (const v of tx.at) { const p = Math.round(X(v)) + 0.5; g.moveTo(p, 0); g.lineTo(p, h); }
    for (const v of ty.at) { const p = Math.round(Y(v)) + 0.5; g.moveTo(0, p); g.lineTo(w, p); }
    g.stroke();
    // The axes, kept at the edge when zero is out of sight, so that the numbers always have a place.
    const ax = Math.min(Math.max(Y(0), 0), h), ay = Math.min(Math.max(X(0), 0), w);
    g.globalAlpha = 0.75; g.strokeStyle = ink; g.lineWidth = 1.2;
    g.beginPath();
    if (y0 <= 0 && y1 >= 0) { g.moveTo(0, Math.round(ax) + 0.5); g.lineTo(w, Math.round(ax) + 0.5); }
    if (x0 <= 0 && x1 >= 0) { g.moveTo(Math.round(ay) + 0.5, 0); g.lineTo(Math.round(ay) + 0.5, h); }
    g.stroke();
    g.globalAlpha = 1; g.fillStyle = faint; g.font = '12px system-ui, sans-serif';
    g.textBaseline = ax > h - 18 ? 'bottom' : 'top'; g.textAlign = 'center';
    for (const v of tx.at) if (v !== 0 || !(y0 <= 0 && y1 >= 0)) { const p = X(v); if (p > 14 && p < w - 14) g.fillText(label(v, tx.step), p, ax > h - 18 ? h - 3 : ax + 4); }
    g.textBaseline = 'middle'; g.textAlign = ay > w - 40 ? 'right' : 'left';
    for (const v of ty.at) if (v !== 0) { const p = Y(v); if (p > 10 && p < h - 10) g.fillText(label(v, ty.step), ay > w - 40 ? w - 4 : ay + 5, p); }
    // The curves: a point for every half pixel; the pen is lifted where the function has no value or jumps.
    g.lineWidth = 2.2; g.lineJoin = 'round'; g.lineCap = 'round';
    const dx = (x1 - x0) / (w * 2);
    fs.forEach((f, i) => {
      g.strokeStyle = CURVES[i % CURVES.length];
      g.beginPath();
      let down = false, py = NaN, px = NaN;
      for (let k = 0; k <= w * 2; k++) {
        const x = x0 + k * dx, y = f(x), sy = Y(y);
        if (!Number.isFinite(y)) { down = false; py = NaN; continue; }
        if (down && Math.abs(sy - py) > h) {
          // A steep climb is drawn; a jump (tan, 1/x) is not: between two points the function would have to lie between them.
          const mid = f(x - dx / 2);
          if (!Number.isFinite(mid) || mid > Math.max(y, f(px)) + 1e-9 || mid < Math.min(y, f(px)) - 1e-9 || Math.abs(sy - py) > 40 * h) down = false;
        }
        const cy = Math.max(-4 * h, Math.min(5 * h, sy));
        if (down) g.lineTo(k / 2, cy); else g.moveTo(k / 2, cy);
        down = true; py = sy; px = x;
      }
      g.stroke();
    });
    if (spot && fs[spot.i]) {
      const sx = X(spot.x), sy = Y(spot.y);
      g.fillStyle = CURVES[spot.i % CURVES.length]; g.strokeStyle = css.getPropertyValue('--panel').trim() || '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(sx, sy, 5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }, [view, box, fs, spot]);

  // Fingers and the mouse: one moves the picture, two bring it closer.
  const touch = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(false);
  const zoom = useCallback((k: number, fx = 0.5, fy = 0.5) => setView((v) => {
    const w = (v.x1 - v.x0) * k, h = (v.y1 - v.y0) * k;
    if (!(w > 1e-9 && w < 1e9 && h > 1e-9 && h < 1e12)) return v;
    const cx = v.x0 + (v.x1 - v.x0) * fx, cy = v.y1 - (v.y1 - v.y0) * fy;
    return { x0: cx - w * fx, x1: cx + w * (1 - fx), y0: cy - h * (1 - fy), y1: cy + h * fy };
  }), []);
  const place = (e: { clientX: number; clientY: number }) => { const r = canvas.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
  const read = (e: { clientX: number; clientY: number }) => {
    const p = place(e), v = latest.current, x = v.x0 + (p.x / p.w) * (v.x1 - v.x0);
    let best: { i: number; x: number; y: number } | null = null, far = 48;
    fs.forEach((f, i) => { const y = f(x); if (!Number.isFinite(y)) return; const d = Math.abs(p.h - ((y - v.y0) / (v.y1 - v.y0)) * p.h - p.y); if (d < far) { far = d; best = { i, x, y }; } });
    setSpot(best);
  };
  const down = (e: React.PointerEvent) => { (e.target as Element).setPointerCapture?.(e.pointerId); touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved.current = false; };
  const move = (e: React.PointerEvent) => {
    const was = touch.current.get(e.pointerId);
    if (!was) { if (e.pointerType === 'mouse') read(e); return; }
    const p = place(e), all = [...touch.current.values()];
    if (all.length === 1) {
      const dx = e.clientX - was.x, dy = e.clientY - was.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved.current = true;
      setView((v) => { const mx = (dx / p.w) * (v.x1 - v.x0), my = (dy / p.h) * (v.y1 - v.y0); return { x0: v.x0 - mx, x1: v.x1 - mx, y0: v.y0 + my, y1: v.y1 + my }; });
      setSpot(null);
    } else if (all.length === 2) {
      const other = [...touch.current.entries()].find(([id]) => id !== e.pointerId)![1], before = Math.hypot(was.x - other.x, was.y - other.y), after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      moved.current = true;
      if (before > 8 && after > 8) { const r = canvas.current!.getBoundingClientRect(); zoom(before / after, ((e.clientX + other.x) / 2 - r.left) / r.width, ((e.clientY + other.y) / 2 - r.top) / r.height); }
    }
    touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: React.PointerEvent) => { if (touch.current.delete(e.pointerId) && !moved.current) read(e); };
  // The wheel must not scroll the worksheet while it brings the graph closer: that needs a listener that may say no.
  useEffect(() => {
    const c = canvas.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = c.getBoundingClientRect(); zoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY / 240))), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, [zoom]);
  const num = (v: number) => decimalText(v, 5).replace('-', '−');
  const names = graph.curves.map((c) => c.label).join(', ');
  return (
    <figure className="mgraph" data-graph={box.w ? 'ready' : 'wait'} data-curves={fs.length} data-view={`${num(view.x0)} ${num(view.x1)} ${num(view.y0)} ${num(view.y1)}`}>
      <figcaption>{graph.curves.map((c, i) => <span key={i}><i style={{ background: CURVES[i % CURVES.length] }} />{c.label.replace(/\*/g, '·').replace(/-/g, '−')}</span>)}</figcaption>
      <div className="mgbox" ref={wrap}>
        <canvas ref={canvas} role="img" aria-label={`Graph of ${names}, for ${graph.x} from ${num(view.x0)} to ${num(view.x1)}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { touch.current.delete(e.pointerId); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse' && !touch.current.size) setSpot(null); }} />
        {spot && <output className="mgspot" data-spot>{graph.x} = {num(spot.x)}, y = {num(spot.y)}</output>}
        <div className="mgbtns">
          <button className="round flat" name="graph-in" aria-label="Closer" title="Closer" onClick={() => zoom(1 / 1.5)}><Icon d={<path d="M12 5v14M5 12h14" />} size={20} /></button>
          <button className="round flat" name="graph-out" aria-label="Further away" title="Further away" onClick={() => zoom(1.5)}><Icon d={<path d="M5 12h14" />} size={20} /></button>
          <button className="round flat" name="graph-home" aria-label="As at first" title="As at first" onClick={() => { setView(home); setSpot(null); }}><Icon d={<><path d="M4 11.500 12 4.500l8 7" /><path d="M6.500 10v9.500h11V10" /></>} size={20} /></button>
        </div>
      </div>
    </figure>
  );
}
