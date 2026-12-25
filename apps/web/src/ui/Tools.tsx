// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useState, type CSSProperties, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import { Icon } from './icons';

/** One app in the Tools folder. Its window is loaded when it is opened and draws its own frame, as the games do. */
export interface Tool {
  id: string;
  name: string;
  hint: string;
  /** The inside of an SVG sign on a 24x24 grid, as in icons.tsx. */
  icon: ReactNode;
  /** The colour of its card. */
  colour: string;
  View: LazyExoticComponent<ComponentType<{ onClose: () => void }>>;
}

/** Everything in the Tools folder, in this order. A new tool is one more entry here. */
export const TOOLS: Tool[] = [
  { id: 'sheet', name: 'Spreadsheet', hint: 'Tables with sums and formulas', icon: <><rect x="3.500" y="4.500" width="17" height="15" rx="2" /><path d="M3.500 9.500h17M3.500 14.500h17M9.500 4.500v15" /></>, colour: '#2b8a57', View: lazy(() => import('./Sheet')) },
  { id: 'synth', name: 'Pocket Synth', hint: 'Keys, drums and a tape for your own tunes', icon: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><path d="M3 12h18M8 12v7M12.500 12v7M17 12v7" /><circle cx="7" cy="8.500" r="1" /><circle cx="11" cy="8.500" r="1" /><path d="M15 8.500h3" /></>, colour: '#1f4fe0', View: lazy(() => import('./Synth')) },
];

/** The Tools folder of the Apps tab: built-in apps that are not games. */
export function Tools() {
  const [open, setOpen] = useState<string | null>(null);
  const tool = TOOLS.find((t) => t.id === open);
  return (
    <div className="pagebody apps toolspage">
      {TOOLS.length > 0
        ? <div className="gamegrid">{TOOLS.map((t) => (
          <button key={t.id} className="gamecard" style={{ '--game': t.colour } as CSSProperties} name={`tool-${t.id}`} onClick={() => setOpen(t.id)}>
            <span className="gmark" aria-hidden="true"><Icon d={t.icon} size={26} stroke={1.9} /></span>
            <span className="rowtitle">{t.name}</span>
            <span className="small">{t.hint}</span>
          </button>
        ))}</div>
        : <p className="muted" data-notools>No tools here yet.</p>}
      {tool && <Suspense fallback={null}><tool.View onClose={() => setOpen(null)} /></Suspense>}
    </div>
  );
}
