// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Whether somebody is looking at this window. A chat left open in a window that is hidden, minimised, closed to the
// icon by the clock or behind App Lock is not being read.
import { useEffect, useRef, useState } from 'react';
import { isLocked, onLock } from './applock';

/** Whoever comes back to the window sees for this long what is new; the first click, key or scroll ends it sooner. */
const SETTLE_MS = 4000;
const INPUTS = ['pointerdown', 'keydown', 'wheel'] as const;

export const inSight = (): boolean => document.visibilityState === 'visible' && !isLocked();

/**
 * True while the open chat counts as being read. It turns false the moment the window is out of sight, and true
 * again a little after it is back, so that the unread marks can be seen at all.
 */
export function useLooking(): boolean {
  const [looking, setLooking] = useState(inSight);
  const now = useRef(looking);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { clearTimeout(timer); timer = undefined; for (const t of INPUTS) window.removeEventListener(t, settled, true); };
    const put = (v: boolean) => { now.current = v; setLooking(v); };
    const settled = () => { stop(); put(true); };
    const changed = () => {
      if (!inSight()) { stop(); put(false); return; }
      if (now.current || timer) return;
      timer = setTimeout(settled, SETTLE_MS);
      for (const t of INPUTS) window.addEventListener(t, settled, { capture: true, passive: true });
    };
    changed();
    document.addEventListener('visibilitychange', changed);
    const off = onLock(changed);
    return () => { stop(); off(); document.removeEventListener('visibilitychange', changed); };
  }, []);
  return looking;
}
