// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { onCols, putCols, readCols, type Cols } from '../lib/mailCols';

/** The narrowest a column gets, and the widest as a part of the window; the same numbers stand in mail.css. */
const MIN: Cols = [140, 200], PART: Cols = [0.3, 0.45];

/** The widths of Mail's columns, for `.mlbody`, and the two borders that are dragged. */
export function useCols() {
  const [cols, setCols] = useState(readCols), now = useRef(cols), drag = useRef<{ x: number; w: number } | null>(null);
  const put = (c: Cols) => { now.current = c; setCols(c); };
  useEffect(() => onCols(() => { if (!drag.current) put(readCols()); }), []);
  const keep = () => putCols(now.current.join(' '));
  const wide = (el: Element, n: 0 | 1) => el.parentElement!.children[n].getBoundingClientRect().width;
  const make = (el: Element, n: 0 | 1, w: number) => {
    const most = el.parentElement!.clientWidth * PART[n], c = [...now.current] as Cols;
    c[n] = Math.round(Math.max(MIN[n], Math.min(most, w))); put(c);
  };
  const usual = (n: 0 | 1) => { const c = [...now.current] as Cols; c[n] = 0; put(c); keep(); };
  const grip = (n: 0 | 1, what: string) => <div className="mlgrip" data-grip={n} role="separator" aria-orientation="vertical" aria-label={`Width of ${what}`} title="Drag to change the width, double click for the usual one" tabIndex={0} aria-valuenow={cols[n] || undefined}
    onPointerDown={(e: PointerEvent<HTMLDivElement>) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, w: wide(e.currentTarget, n) }; }}
    onPointerMove={(e) => { const d = drag.current; if (d && e.clientX !== d.x) make(e.currentTarget, n, d.w + e.clientX - d.x); }}
    onLostPointerCapture={() => { if (!drag.current) return; drag.current = null; keep(); }}
    onDoubleClick={() => usual(n)}
    onKeyDown={(e: KeyboardEvent) => { const by = e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0; if (by) { e.preventDefault(); make(e.currentTarget, n, wide(e.currentTarget, n) + by); keep(); } }} />;
  const style = { ...(cols[0] ? { '--mlside': `${cols[0]}px` } : {}), ...(cols[1] ? { '--mllist': `${cols[1]}px` } : {}) } as CSSProperties;
  return { style, grips: <>{grip(0, 'the folders')}{grip(1, 'the list of letters')}</> };
}
