// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { isLocked, onLock } from '../lib/applock';

/** What lies over the panels, the topmost last: a box, or the window of a file. The keys go to the topmost alone, wherever the focus is, and to none while GateCape is locked. */
const stack: { current: (e: KeyboardEvent) => void }[] = [];
export function useKeys(f: (e: KeyboardEvent) => void) {
  const now = useRef(f); now.current = f;
  useEffect(() => {
    stack.push(now);
    const on = (e: KeyboardEvent) => { if (!isLocked() && stack.at(-1) === now && !e.isComposing && !document.querySelector('.vaskbox, [data-need-account], .toolask')) now.current(e); };
    window.addEventListener('keydown', on, true);
    return () => { stack.splice(stack.indexOf(now), 1); window.removeEventListener('keydown', on, true); };
  }, []);
}
/** Taken: nothing else gets this key, no box below either. */
export const take = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); };

/** A box over the panels. Escape or a press beside it closes it. Under the lock screen it waits, so that it does not take the focus from there. */
export function Box({ label, red, className = '', onClose, children }: { label: string; red?: boolean; className?: string; onClose?: () => void; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), locked = useSyncExternalStore(onLock, isLocked);
  // The keys are the box's now, also when nothing in it takes them by itself.
  useEffect(() => { if (onClose && !locked && !el.current?.contains(document.activeElement)) el.current?.focus(); }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  useKeys((e) => {
    if (!onClose) return;
    if (e.key === 'Escape' || e.key === 'F10') { take(e); onClose(); return; }
    // The keys that lead from button to button.
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0, all = [...(el.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])], i = all.indexOf(document.activeElement as HTMLElement);
    if (to && i >= 0) { e.preventDefault(); all[(i + to + all.length) % all.length].focus(); }
  });
  if (locked) return null;
  return <div className={`fmover ${className}`} onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
    <div ref={el} className={`fmbox${red ? ' red' : ''}`} role={onClose ? 'dialog' : 'group'} aria-label={label} tabIndex={-1}>{children}</div>
  </div>;
}
