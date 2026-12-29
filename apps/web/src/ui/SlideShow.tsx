// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState } from 'react';
import { isLocked, onLock } from '../lib/applock';
import { W, type Deck, type Slide } from '../lib/slides/model';
import { SlideView } from './SlideView';
import { I, Icon } from './icons';

/**
 * A presentation shown: one slide on black, as large as the screen lets it be. On with a press, a swipe, the arrows,
 * Space or a presenter's remote (which sends Page Down); B makes it black, Escape ends it. Where a browser has no
 * full screen for a page (the iPhone) it fills the window.
 */
export function SlideShow({ deck, from, onEnd }: { deck: Deck; from: string; onEnd: (at: string) => void }) {
  const shown = deck.slides.filter((s) => !s.hidden || s.id === from), n = shown.length;
  const [at, setAt] = useState(() => Math.max(0, shown.findIndex((s) => s.id === from))), [dark, setDark] = useState(false), [size, setSize] = useState({ w: innerWidth, h: innerHeight }), [bar, setBar] = useState(true);
  const root = useRef<HTMLDivElement>(null), hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), press = useRef<{ x: number; y: number } | null>(null), last = useRef(at), full = useRef(false);
  const end = useCallback(() => onEnd(shown[Math.min(last.current, n - 1)].id), [onEnd]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (by: number) => { setDark(false); setAt((a) => Math.max(0, Math.min(n, a + by))); };
  last.current = at;
  const wake = () => { setBar(true); clearTimeout(hide.current); hide.current = setTimeout(() => setBar(false), 2500); };
  useEffect(() => {
    const e = root.current!, fit = () => setSize({ w: e.clientWidth, h: e.clientHeight }), ro = new ResizeObserver(fit); ro.observe(e); fit(); wake(); e.focus();
    let over = false, lock: { release: () => Promise<void> } | null = null;
    void e.requestFullscreen?.().then(() => { full.current = true; }).catch(() => {});
    (navigator as any).wakeLock?.request?.('screen').then((l: any) => { if (over) void l.release().catch(() => {}); else lock = l; }).catch(() => {});
    // Escape in the full screen goes to the browser first, which only leaves it: the presentation ends with it.
    const left = () => { if (!document.fullscreenElement && full.current) { full.current = false; end(); } };
    document.addEventListener('fullscreenchange', left);
    return () => { over = true; ro.disconnect(); clearTimeout(hide.current); document.removeEventListener('fullscreenchange', left); void lock?.release().catch(() => {}); full.current = false; if (document.fullscreenElement === e) void document.exitFullscreen().catch(() => {}); };
  }, [end]);
  // The show lies over everything, also over the screen that asks for the passcode: when GateCape locks, it ends.
  useEffect(() => { const look = () => { if (isLocked()) end(); }; look(); return onLock(look); }, [end]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isLocked() || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === 'Escape') end();
      else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n'].includes(k)) go(1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p'].includes(k)) go(-1);
      else if (k === 'Home') setAt(0); else if (k === 'End') setAt(n - 1);
      else if (k === 'b' || k === 'B' || k === '.') setDark((d) => !d);
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true);
  });
  const k = Math.min(size.w / W, size.h / deck.h), slide: Slide | undefined = shown[at];
  const frame = (s: Slide, cls: string) => <div key={s.id} className={cls} style={{ width: W, height: deck.h, transform: `translate(${(size.w - W * k) / 2}px, ${(size.h - deck.h * k) / 2}px) scale(${k})` }}><SlideView deck={deck} slide={s} /></div>;
  return (
    <div ref={root} className={`sdshow${bar ? '' : ' quiet'}`} role="dialog" aria-label="Presentation" tabIndex={-1} data-show={at + 1} data-of={n}
      onPointerMove={wake} onPointerDown={(e) => { press.current = { x: e.clientX, y: e.clientY }; }} onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation(); wake();
        const p = press.current; press.current = null;
        if ((e.target as Element).closest('a, button')) return;
        const dx = p ? e.clientX - p.x : 0;
        // A press on the left quarter goes back, anywhere else on. A swipe is told apart in onPointerUp.
        if (Math.abs(dx) < 30) go(e.clientX < size.w / 4 ? -1 : 1);
      }}
      onPointerUp={(e) => { const p = press.current; if (p && Math.abs(e.clientX - p.x) >= 40 && Math.abs(e.clientX - p.x) > Math.abs(e.clientY - p.y)) go(e.clientX < p.x ? 1 : -1); }}>
      {slide ? <>{at > 0 && frame(shown[at - 1], 'sdframe under')}{frame(slide, 'sdframe')}{shown[at + 1] && <div className="sdahead" aria-hidden="true"><SlideView deck={deck} slide={shown[at + 1]} /></div>}</> : <p className="sdend">The end. Press once more to close, or go back.</p>}
      {!slide && <button className="sdendall" name="show-close" aria-label="Close the presentation" onClick={end} />}
      {dark && <div className="sddark" data-dark />}
      <div className="sdbar">
        <button name="show-back" aria-label="Back" disabled={!at} onClick={() => go(-1)}><Icon d={I.back} size={22} /></button>
        <span>{Math.min(at + 1, n)} / {n}</span>
        <button name="show-on" aria-label="Next" disabled={at >= n} onClick={() => go(1)}><Icon d={<path d="M9 4l8 8-8 8" />} size={22} /></button>
        <button name="show-end" aria-label="End the presentation" onClick={end}><Icon d={I.close} size={22} /></button>
      </div>
    </div>
  );
}
