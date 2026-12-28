// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { COLS, type Wave } from '../lib/dj/analyse';
import type { Desk, Side } from '../lib/dj/desk';

/** The parts of the DJ desk that are drawn or turned: knobs, sliders, the moving picture of the sound, the record. */
const lim = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Steps by the keyboard: arrows, and to the ends. */
function keys(e: KeyboardEvent, value: number, min: number, max: number, set: (v: number) => void) {
  const s = (max - min) / 40, k = e.key;
  const v = k === 'ArrowUp' || k === 'ArrowRight' ? value + s : k === 'ArrowDown' || k === 'ArrowLeft' ? value - s : k === 'Home' ? min : k === 'End' ? max : k === 'PageUp' ? value + 5 * s : k === 'PageDown' ? value - 5 * s : null;
  if (v === null) return;
  e.preventDefault(); e.stopPropagation(); set(lim(v, min, max));
}
/** Two presses quickly after one another: back to where it belongs. */
const useTwice = () => { const last = useRef(0); return (t: number) => { const two = t - last.current < 320; last.current = two ? 0 : t; return two; }; };

export function Knob({ name, label, value, min = -1, rest = 0, set, big = false }: { name: string; label: string; value: number; min?: number; rest?: number; set: (v: number) => void; big?: boolean }) {
  const from = useRef<{ y: number; x: number; v: number } | null>(null), twice = useTwice();
  const u = (value - min) / (1 - min), deg = -135 + u * 270, mid = (rest - min) / (1 - min), a0 = -135 + Math.min(u, mid) * 270, a1 = -135 + Math.max(u, mid) * 270;
  const at = (d: number, r: number) => `${(20 + r * Math.sin((d * Math.PI) / 180)).toFixed(2)} ${(20 - r * Math.cos((d * Math.PI) / 180)).toFixed(2)}`;
  const arc = (a: number, b: number) => `M${at(a, 17)}A17 17 0 ${b - a > 180 ? 1 : 0} 1 ${at(b, 17)}`;
  const near = (v: number) => (Math.abs(v - rest) < (1 - min) * 0.025 && rest !== min && rest !== 1 ? rest : v);
  return (
    <div className={`djknob${big ? ' big' : ''}`} role="slider" tabIndex={0} data-name={name} aria-label={label} aria-valuemin={Math.round(min * 100)} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} title={`${label}. Drag up or down; press twice for the middle.`}
      onKeyDown={(e) => keys(e, value, min, 1, set)}
      onPointerDown={(e) => { if (twice(e.timeStamp)) { set(rest); return; } e.currentTarget.setPointerCapture(e.pointerId); from.current = { y: e.clientY, x: e.clientX, v: value }; }}
      onPointerMove={(e) => { const f = from.current; if (f) set(near(lim(f.v + ((f.y - e.clientY + (e.clientX - f.x) * 0.5) / 130) * (1 - min), min, 1))); }}
      onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}
      onWheel={(e) => set(near(lim(value - Math.sign(e.deltaY) * (1 - min) * 0.03, min, 1)))}>
      <svg viewBox="0 0 40 40" aria-hidden="true"><path className="djtrack" d={arc(-135, 135)} />{a1 - a0 > 1 && <path className="djarc" d={arc(a0, a1)} />}<circle cx="20" cy="20" r="12.500" /><path className="djpoint" d={`M${at(deg, 5)}L${at(deg, 11.500)}`} /></svg>
      <span>{label}</span>
    </div>
  );
}

export function Fader({ name, label, value, set, flat = false, rest, end, className = '', text }: { name: string; label: string; value: number; set: (v: number) => void; /** Left to right. */ flat?: boolean; /** Where two quick presses bring it. */ rest?: number; end?: () => void; className?: string; text?: string }) {
  const grip = useRef<{ off: number } | null>(null), box = useRef<HTMLDivElement>(null), twice = useTwice();
  const where = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(), k = flat ? 34 : 24; return flat ? (e.clientX - r.left - k / 2) / (r.width - k) : 1 - (e.clientY - r.top - k / 2) / (r.height - k); };
  const put = (v: number) => { const x = lim(v, 0, 1); set(rest !== undefined && Math.abs(x - rest) < 0.012 ? rest : x); };
  return (
    <div ref={box} className={`djfader${flat ? ' flat' : ''} ${className}`} role="slider" tabIndex={0} data-name={name} aria-label={label} aria-orientation={flat ? 'horizontal' : 'vertical'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={text} style={{ '--v': value } as CSSProperties}
      onKeyDown={(e) => keys(e, value, 0, 1, set)}
      onPointerDown={(e) => {
        if (rest !== undefined && twice(e.timeStamp)) { set(rest); return; }
        e.currentTarget.setPointerCapture(e.pointerId); const w = where(e), on = Math.abs(w - value) < 0.12;
        // Taken by its cap it does not leap; pressed elsewhere it comes to the finger.
        grip.current = { off: on ? value - w : 0 }; if (!on) put(w);
      }}
      onPointerMove={(e) => { if (grip.current) put(where(e) + grip.current.off); }}
      onPointerUp={() => { grip.current = null; end?.(); }} onPointerCancel={() => { grip.current = null; end?.(); }}>
      <i className="djslot" /><i className="djcap" />
    </div>
  );
}

/** Whether the window is laid out as on a phone; the same rule as in dj.css. */
const SMALL = '(max-width: 1159px), (max-height: 619px)';
export const useSmall = () => useSyncExternalStore((f) => { const m = matchMedia(SMALL); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(SMALL).matches);
/** Calls `f` before every picture the screen shows. */
export function useFrame(f: (t: number) => void) {
  const now = useRef(f); now.current = f;
  useEffect(() => { let n = 0; const go = (t: number) => { n = requestAnimationFrame(go); now.current(t); }; n = requestAnimationFrame(go); return () => cancelAnimationFrame(n); }, []);
}
export const HUE = ['#ffab2e', '#48bdf5'] as const;
const PALE = ['#ffd592', '#a9e0fb'] as const;
export const CUE_HUES = ['#ff5d5d', '#ff9f43', '#ffe14d', '#5fdc7a', '#46d9c8', '#5b9dff', '#b27bff', '#ff7ac8'];
/** The size of a canvas on the screen, in its own dots. */
function fit(c: HTMLCanvasElement) { const k = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return k; }

/** One piece of the picture: 512 dots of it, the low notes in the deck's colour, the middle ones paler, the high ones white. */
const PIECE = 512;
function piece(w: Wave, q: number, pps: number, H: number, k: number, side: Side): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = PIECE; c.height = H;
  const g = c.getContext('2d')!, step = k > 1 ? 3 : 2, wide = step - 1, bands: [Uint8Array, string, number, number][] = [[w.low, HUE[side], 0.75, 1], [w.mid, PALE[side], 0.85, 0.9], [w.high, '#fff', 0.9, 0.8]], n = w.low.length;
  for (const [d, hue, alpha, size] of bands) {
    g.fillStyle = hue; g.globalAlpha = alpha;
    for (let x = 0; x < PIECE; x += step) {
      const a = Math.floor(((q * PIECE + x) / pps) * COLS), b = Math.max(a + 1, Math.floor(((q * PIECE + x + step) / pps) * COLS)); let m = 0;
      for (let i = a; i < b && i < n; i++) if (d[i] > m) m = d[i];
      const r = Math.round(Math.min(1, (m * size) / 255) * (H / 2) * 0.94); if (r) g.fillRect(x, Math.round(H / 2) - r, wide, 2 * r);
    }
  }
  return c;
}
/** The sound as it comes: it runs from right to left, the needle stands in the middle. Both decks have the same scale of time as they are heard, so equal beats stand under each other. */
export function Waves({ desk, side }: { desk: Desk; side: Side }) {
  const ref = useRef<HTMLCanvasElement>(null), hold = useRef<{ x: number } | null>(null), pieces = useRef<{ wave: Wave | null; own: number; h: number; made: Map<number, HTMLCanvasElement> }>({ wave: null, own: 0, h: 0, made: new Map() });
  const scale = () => lim((ref.current?.clientWidth ?? 800) / 7, 70, 170);
  useFrame(() => {
    const c = ref.current; if (!c || !c.clientWidth) return;
    const k = fit(c), g = c.getContext('2d')!, W = c.width, H = c.height, d = desk.decks[side], mid = W / 2;
    g.fillStyle = '#0c0d11'; g.fillRect(0, 0, W, H);
    if (d.wave) {
      const now = desk.at(side), pps = (scale() * k) / Math.max(0.2, desk.rate(side)), X = (t: number) => mid + (t - now) * pps, t0 = now - mid / pps, t1 = now + mid / pps;
      if (d.loop) { g.fillStyle = 'rgba(95,220,122,.2)'; g.fillRect(X(d.loop.from), 0, (d.loop.to - d.loop.from) * pps, H); }
      // The picture is made in pieces, each once, at the track's own tempo; then they are only moved, and stretched a little by the tempo.
      const own = scale() * k, all = pieces.current;
      if (all.wave !== d.wave || all.own !== own || all.h !== H) pieces.current = { wave: d.wave, own, h: H, made: new Map() };
      const made = pieces.current.made, long = PIECE / own, last = Math.min(Math.floor(t1 / long), Math.floor(d.seconds / long));
      for (let q = Math.max(0, Math.floor(t0 / long)); q <= last; q++) {
        let pic = made.get(q); if (pic) made.delete(q); else pic = piece(d.wave, q, own, H, k, side);
        made.set(q, pic); if (made.size > 24) made.delete(made.keys().next().value!);
        g.drawImage(pic, X(q * long), 0, long * pps, H);
      }
      if (d.grid) {
        const b = 60 / d.grid.bpm, from = Math.max(Math.ceil(-d.grid.first / b), Math.ceil((t0 - d.grid.first) / b)), to = Math.min(Math.floor((t1 - d.grid.first) / b), Math.floor((d.seconds - d.grid.first) / b));
        if (to - from < 400) for (let i = from; i <= to; i++) { const one = ((i % 4) + 4) % 4 === 0, x = Math.round(X(d.grid.first + i * b)); g.fillStyle = one ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.42)'; const r = (one ? 9 : 5) * k; g.fillRect(x, 0, k, r); g.fillRect(x, H - r, k, r); }
      }
      const flag = (t: number, hue: string, s: string) => { const x = X(t); if (x < -20 * k || x > W) return; g.fillStyle = hue; g.fillRect(x, 0, 1.5 * k, H); g.fillRect(x, 0, 13 * k, 13 * k); g.fillStyle = '#111'; g.font = `700 ${10 * k}px system-ui, sans-serif`; g.fillText(s, x + 3.5 * k, 10 * k); };
      if (d.marks.cue) flag(d.marks.cue, '#e9eaf0', 'C');
      d.marks.cues.forEach((t, i) => { if (t !== null) flag(t, CUE_HUES[i], String(i + 1)); });
    }
    g.fillStyle = '#ff4545'; g.fillRect(Math.round(mid - k * 0.75), 0, Math.round(1.5 * k), H);
  });
  return <canvas ref={ref} className="djwave" data-wave={side} aria-label={`The sound of deck ${'AB'[side]}`} role="img"
    onPointerDown={(e) => { if (!desk.decks[side].track) return; e.currentTarget.setPointerCapture(e.pointerId); hold.current = { x: e.clientX }; desk.touch(side, true); }}
    onPointerMove={(e) => { const h = hold.current; if (!h) return; desk.drag(side, ((h.x - e.clientX) / scale()) * Math.max(0.2, desk.rate(side))); h.x = e.clientX; }}
    onPointerUp={() => { if (hold.current) { hold.current = null; desk.touch(side, false); } }} onPointerCancel={() => { if (hold.current) { hold.current = null; desk.touch(side, false); } }} />;
}

/** The whole track at a glance: a press goes there. */
export function Whole({ desk, side }: { desk: Desk; side: Side }) {
  const ref = useRef<HTMLCanvasElement>(null), made = useRef<{ wave: unknown; w: number; h: number; pic: HTMLCanvasElement } | null>(null);
  useFrame(() => {
    const c = ref.current; if (!c || !c.clientWidth) return;
    const k = fit(c), g = c.getContext('2d')!, W = c.width, H = c.height, d = desk.decks[side];
    g.clearRect(0, 0, W, H); if (!d.wave || !d.seconds) return;
    let m = made.current;
    if (!m || m.wave !== d.wave || m.w !== W || m.h !== H) {
      const pic = document.createElement('canvas'); pic.width = W; pic.height = H; const p = pic.getContext('2d')!, { low, mid } = d.wave, n = low.length; p.fillStyle = HUE[side];
      for (let x = 0; x < W; x += 2) { let s = 0, c2 = 0; for (let i = Math.floor((x / W) * n); i < ((x + 2) / W) * n && i < n; i++) { s += Math.max(low[i], mid[i]); c2++; } const r = Math.max(1, (s / Math.max(1, c2) / 200) * H); p.fillRect(x, H - Math.min(H, r), 1.4, r); }
      m = made.current = { wave: d.wave, w: W, h: H, pic };
    }
    const x = (desk.at(side) / d.seconds) * W;
    g.globalAlpha = 0.35; g.drawImage(m.pic, 0, 0); g.globalAlpha = 1; g.save(); g.beginPath(); g.rect(x, 0, W, H); g.clip(); g.drawImage(m.pic, 0, 0); g.restore();
    if (d.loop) { g.fillStyle = 'rgba(95,220,122,.45)'; g.fillRect((d.loop.from / d.seconds) * W, 0, Math.max(k, ((d.loop.to - d.loop.from) / d.seconds) * W), H); }
    d.marks.cues.forEach((t, i) => { if (t !== null) { g.fillStyle = CUE_HUES[i]; g.fillRect((t / d.seconds) * W, 0, 2 * k, H); } });
    g.fillStyle = '#fff'; g.fillRect(x - k, 0, 2 * k, H);
  });
  return <canvas ref={ref} className="djwhole" data-whole={side} role="img" aria-label={`All of the track on deck ${'AB'[side]}: press to go there`} onPointerDown={(e) => { const d = desk.decks[side], r = e.currentTarget.getBoundingClientRect(); desk.wake(); if (d.track) desk.seek(side, ((e.clientX - r.left) / r.width) * d.seconds, desk.set.snap); }} />;
}

/** One turn of a record at 33 1/3 turns a minute. */
const TURN_S = 1.8;
/** The record. A hand on it holds it and turns it, as on a turntable. */
export function Jog({ desk, side }: { desk: Desk; side: Side }) {
  const disc = useRef<HTMLDivElement>(null), hold = useRef<number | null>(null);
  useFrame(() => { const el = disc.current; if (el) el.style.transform = `rotate(${(((desk.at(side) / TURN_S) % 1) * 360).toFixed(2)}deg)`; });
  const angle = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  const go = () => { if (hold.current !== null) { hold.current = null; desk.touch(side, false); } };
  return (
    <div className="djjog" data-jog={side} role="img" aria-label={`The record of deck ${'AB'[side]}: hold it and turn it`}
      onPointerDown={(e) => { if (!desk.decks[side].track) return; e.currentTarget.setPointerCapture(e.pointerId); hold.current = angle(e); desk.touch(side, true); }}
      onPointerMove={(e) => { if (hold.current === null) return; const a = angle(e); let d = a - hold.current; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; hold.current = a; desk.drag(side, (d / (2 * Math.PI)) * TURN_S); }}
      onPointerUp={go} onPointerCancel={go}>
      <div ref={disc} className="djdisc"><i /><b>{'AB'[side]}</b></div>
    </div>
  );
}
/** How loud a deck is right now. */
export function Meter({ desk, side }: { desk: Desk; side: Side }) {
  const ref = useRef<HTMLElement>(null), v = useRef(0);
  useFrame(() => { v.current = Math.max(desk.level(side), v.current * 0.9); if (ref.current) ref.current.style.clipPath = `inset(${((1 - Math.min(1, v.current)) * 100).toFixed(1)}% 0 0 0)`; });
  return <div className="djmeter" aria-hidden="true"><i ref={ref} /></div>;
}
