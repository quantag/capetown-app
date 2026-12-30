// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * A letter under two fingers: spread them and it grows, bring them together and it shrinks, as a page does in a
 * browser. Only the letter changes its size, the rest of Mail stays as it is.
 *
 * A letter in HTML lies in a frame that may run nothing (ui/Mail.tsx). The frame keeps the size of its page, and is
 * drawn larger or smaller as a whole, inside a box that can be moved sideways. A letter wider than the screen can so
 * be made small enough to be seen whole.
 *
 * Fingers on the frame are heard by listeners that this window puts on the frame's page. Not every browser lets such
 * a listener run on a page that may run nothing; where a trial shows that they are not heard, a clear pane lies over
 * the letter and takes the fingers itself. A press on it is looked up in the letter, so links ask as always; only
 * marking text with a finger does not work under the pane.
 */
export const ZOOM_MAX = 4;
interface Point { x: number; y: number }

/** Listens for two fingers on `on`. `point`: where a finger is in this window; `get`, `set`: the size now and the new one, with the place between the fingers. */
export function pinch(on: EventTarget, o: { point: (t: Touch) => Point; get: () => number; min: () => number; set: (s: number, at: Point) => void }): () => void {
  let from: { far: number; s: number } | null = null;
  const two = (e: TouchEvent) => { const a = o.point(e.touches[0]), b = o.point(e.touches[1]); return { far: Math.hypot(a.x - b.x, a.y - b.y), at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; };
  const start = (e: Event) => { const t = e as TouchEvent; from = t.touches.length === 2 ? { far: Math.max(1, two(t).far), s: o.get() } : null; };
  const move = (e: Event) => {
    const t = e as TouchEvent;
    if (!from || t.touches.length !== 2) return;
    // The browser's own zoom of the whole page stays out of it.
    if (t.cancelable) t.preventDefault();
    const { far, at } = two(t), s = Math.min(ZOOM_MAX, Math.max(o.min(), (from.s * far) / from.far));
    if (Math.abs(s - o.get()) > 0.004) o.set(s, at);
  };
  const end = (e: Event) => { if ((e as TouchEvent).touches.length < 2) from = null; };
  const all: [string, (e: Event) => void][] = [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', end]];
  for (const [n, f] of all) on.addEventListener(n, f, { passive: false });
  return () => { for (const [n, f] of all) on.removeEventListener(n, f); };
}

/** The tests try the pane over the letter in a browser that would not need it. Only a development build looks. */
const forced = (): boolean => { try { return import.meta.env.DEV && !!localStorage.getItem('mail-test-cover'); } catch { return false; } };
/** Whether a listener of this window is heard on the frame's page. */
function heard(d: Document): boolean {
  let yes = false;
  const f = () => { yes = true; };
  try { d.addEventListener('gatecape-heard', f); d.dispatchEvent(new Event('gatecape-heard')); d.removeEventListener('gatecape-heard', f); } catch { return false; }
  return yes;
}
/** What scrolls the letter up and down. */
const scroller = (e: Element) => e.closest('.mlread');

/** The frame of a letter in HTML, which two fingers make larger and smaller. `page` is the whole page of the frame, already cleaned. */
export function LetterFrame({ page, frame, onLink }: { page: string; frame: RefObject<HTMLIFrameElement | null>; onLink: (href: string) => void }) {
  const wrap = useRef<HTMLDivElement>(null), sized = useRef<HTMLDivElement>(null), cover = useRef<HTMLDivElement>(null);
  /** The page's own size, the room it is shown in, and how large it is drawn. */
  const [size, setSize] = useState<{ w: number; h: number; room: number } | null>(null), [s, setS] = useState(1), [covered, setCovered] = useState(false);
  const now = useRef({ s: 1, size }); now.current = { s, size };
  const link = useRef(onLink); link.current = onLink;
  const least = () => { const z = now.current.size; return z ? Math.min(1, z.room / z.w) : 1; };
  const measure = () => {
    const f = frame.current, d = f?.contentDocument, w = wrap.current;
    if (!f || !d || !w) return;
    const room = Math.max(120, w.clientWidth);
    // As wide as the room first: a letter that asks for more than that says so.
    f.style.width = `${room}px`;
    const wide = Math.min(Math.max(room, d.documentElement.scrollWidth), room * 6);
    f.style.width = `${wide}px`;
    setSize({ w: wide, h: Math.max(120, d.documentElement.scrollHeight), room });
  };
  /** Draws the letter in a new size, and keeps under the fingers what was under them. */
  const zoom = (next: number, at: Point) => {
    const box = sized.current, f = frame.current, w = wrap.current, z = now.current.size;
    if (!box || !f || !w || !z) return;
    const r = box.getBoundingClientRect(), k = next / now.current.s, x = at.x - r.left, y = at.y - r.top;
    box.style.width = `${z.w * next}px`; box.style.height = `${z.h * next}px`; f.style.transform = `scale(${next})`;
    w.scrollLeft += x * (k - 1);
    const up = scroller(w); if (up) up.scrollTop += y * (k - 1);
    now.current.s = next; setS(next);
  };
  const loaded = () => {
    const f = frame.current, d = f?.contentDocument;
    if (!f || !d) return;
    setS(1); now.current.s = 1;
    measure();
    // The frame may open nothing by itself: a press on a link comes here, and the window asks.
    d.addEventListener('click', (e) => { e.preventDefault(); const a = (e.target as Element | null)?.closest?.('a[href]'); if (a) link.current(a.getAttribute('href')!); });
    const hears = heard(d) && !forced();
    setCovered(!hears);
    if (!hears) return;
    d.documentElement.style.touchAction = 'pan-x pan-y';
    // A finger in the frame is counted in the frame's own measure, from its corner.
    pinch(d, { get: () => now.current.s, min: least, set: zoom, point: (t) => { const r = f.getBoundingClientRect(); return { x: r.left + t.clientX * now.current.s, y: r.top + t.clientY * now.current.s }; } });
  };
  useEffect(() => {
    const c = cover.current;
    return c ? pinch(c, { get: () => now.current.s, min: least, set: zoom, point: (t) => ({ x: t.clientX, y: t.clientY }) }) : undefined;
  }, [covered]);
  // A phone that is turned gives the letter another room.
  useEffect(() => {
    const w = wrap.current;
    if (!w || typeof ResizeObserver === 'undefined') return;
    let was = w.clientWidth;
    const o = new ResizeObserver(() => { if (Math.abs(w.clientWidth - was) > 1) { was = w.clientWidth; setS(1); now.current.s = 1; measure(); } });
    o.observe(w);
    return () => o.disconnect();
  }, []);
  /** A press on the pane, looked up in the letter beneath it. */
  const pressed = (e: React.MouseEvent) => {
    const f = frame.current, d = f?.contentDocument;
    if (!f || !d) return;
    const r = f.getBoundingClientRect(), a = d.elementFromPoint((e.clientX - r.left) / now.current.s, (e.clientY - r.top) / now.current.s)?.closest('a[href]');
    if (a) onLink(a.getAttribute('href')!);
  };
  return (
    <div className="mlzoomer" ref={wrap} data-zoom={s.toFixed(2)}>
      <div className="mlsized" ref={sized} style={size ? { width: size.w * s, height: size.h * s } : undefined}>
        {/* It may run nothing: no allow-scripts. allow-same-origin only lets this window measure it and catch the presses on links. */}
        <iframe ref={frame} className="mlframe" name="mail-frame" title="The letter" sandbox="allow-same-origin" referrerPolicy="no-referrer" srcDoc={page} onLoad={loaded}
          style={size ? { width: size.w, height: size.h, transform: `scale(${s})` } : undefined} />
        {covered && <div className="mlcover" ref={cover} onClick={pressed} />}
      </div>
    </div>
  );
}

const TEXT_MIN = 0.7;
/** A letter of plain text grows and shrinks by the size of its letters, so its lines still fit the screen. */
export function useTextZoom(): { ref: RefObject<HTMLPreElement | null>; size: number } {
  const ref = useRef<HTMLPreElement>(null), [s, setS] = useState(1), now = useRef(1); now.current = s;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return pinch(el, { get: () => now.current, min: () => TEXT_MIN, point: (t) => ({ x: t.clientX, y: t.clientY }), set: (next, at) => {
      const y = at.y - el.getBoundingClientRect().top, k = next / now.current;
      el.style.fontSize = `${15 * next}px`;
      const up = scroller(el); if (up) up.scrollTop += y * (k - 1);
      now.current = next; setS(next);
    } });
  }, []);
  return { ref, size: 15 * s };
}
