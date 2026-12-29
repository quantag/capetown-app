// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useRef, useState } from 'react';
import { isFull, onFull, setFull } from '../lib/fullWindow';
import { Icon } from './icons';

const OUT = <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />, IN = <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />;

/**
 * The button beside the X of a tool's window: the window fills the whole browser window, and goes back. It stands in
 * the header of the window that it is for, and marks that window (`data-full`, styles.css). Each tool keeps its own
 * choice (lib/fullWindow.ts). On a phone a tool is the whole screen anyway, so there is no button there.
 * `wide`: the tool makes use of the whole width. The others keep their content in a column in the middle.
 */
export function Full({ app, wide }: { app: string; wide?: boolean }) {
  const me = useRef<HTMLButtonElement>(null);
  const [full, set] = useState(() => isFull(app));
  useLayoutEffect(() => onFull(() => set(isFull(app))), [app]);
  useLayoutEffect(() => {
    const m = me.current?.closest('.modal');
    if (!m || !full) return;
    m.setAttribute('data-full', wide ? 'wide' : 'column');
    // What measures itself by the window (pictures, the terminal, pages) looks again.
    window.dispatchEvent(new Event('resize'));
    return () => { m.removeAttribute('data-full'); window.dispatchEvent(new Event('resize')); };
  }, [full, wide]);
  const say = full ? 'Make the window smaller' : 'Fill the whole window';
  return <button ref={me} type="button" className="round flat fullbtn" name="tool-full" aria-label={say} title={say} aria-pressed={full} onClick={() => setFull(app, !full)}><Icon d={full ? IN : OUT} /></button>;
}
