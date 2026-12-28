// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useState, type CSSProperties } from 'react';
import { appOpened } from '../lib/appUse';
import { engine } from '../lib/engine';
import { useEngine } from './App';
import { I, Icon } from './icons';
import { TOOLS as ALL, type Tool } from './toolList';
import { nameFound, toolGroups } from '../lib/appGroups';

/** Tools that do something more in the messenger than on the public pages (the editors send a file to a chat), or whose real window works only there (the Vault, whose example the public pages show, `Try` in toolList.tsx; DB). Every other tool has one window for both places and asks for the sign-in itself where it needs the account (lib/guest.ts). */
const IN_CHATS: Record<string, NonNullable<Tool['View']> | undefined> = { synth: lazy(() => import('./SynthInChats')), code: lazy(() => import('./CodeInChats')), docs: lazy(() => import('./PaperInChats')), pdf: lazy(() => import('./PdfInChats')), photo: lazy(() => import('./PhotoEditInChats')), vault: lazy(() => import('./Vault')), db: lazy(() => import('./Db')), vr: lazy(() => import('./VrChatInChats')) };

/**
 * The Admin app: the servers, the accounts, and who uses which app. Its card is here and not in toolList.tsx, because it
 * is shown to the admin only (the server refuses everybody else anyway) and has no page on the public site.
 */
const ADMIN: Tool = { id: 'admin', name: 'Admin', hint: 'Servers, people and apps: who uses what and when', View: lazy(() => import('./Admin')), icon: I.server, colour: '#0f6e8c' };

/** One folder of tools of the Apps tab (lib/appGroups.ts): the tools of that kind. The Admin app is in the last one, "Tools". With `find` it shows the tools of all folders whose name holds that. */
export function Tools({ group, find }: { group?: string; find?: string }) {
  useEngine();
  const [open, setOpenId] = useState<string | null>(null);
  const setOpen = (id: string | null) => { if (id && id !== 'admin') appOpened('t', id); setOpenId(id); };
  const TOOLS = engine.config.adminApp && engine.role === 'admin' ? [ADMIN, ...ALL] : ALL;
  const tool = TOOLS.find((t) => t.id === open);
  const View = tool && (IN_CHATS[tool.id] ?? tool.View);
  const ids = toolGroups(TOOLS.map((t) => t.id)).find((g) => g.id === group)?.ids ?? [];
  const shown = TOOLS.filter((t) => (find !== undefined ? nameFound(t.name, find) : ids.includes(t.id)));
  return (
    <div className="pagebody apps toolspage" data-toolfolder={group}>
      {shown.length > 0
        ? <div className="gamegrid">{shown.map((t) => {
          const inside = <>
            <span className="gmark" aria-hidden="true"><Icon d={t.icon} size={26} stroke={1.9} /></span>
            <span className="rowtitle">{t.name}</span>
            <span className="small">{t.hint}</span>
          </>;
          const style = { '--game': t.colour } as CSSProperties;
          return t.href
            ? <a key={t.id} className="gamecard" style={style} data-tool={t.id} href={t.href} target="_blank" rel="noopener noreferrer">{inside}<span className="gout" aria-hidden="true"><Icon d={<path d="M8 16 16.500 7.500M9.500 7.500h7v7" />} size={18} stroke={2} /></span></a>
            : <button key={t.id} className="gamecard" style={style} name={`tool-${t.id}`} onClick={() => setOpen(t.id)}>{inside}</button>;
        })}</div>
        : find === undefined && <p className="muted" data-notools>No tools here yet.</p>}
      {View && <Suspense fallback={null}><View onClose={() => setOpen(null)} /></Suspense>}
    </div>
  );
}
