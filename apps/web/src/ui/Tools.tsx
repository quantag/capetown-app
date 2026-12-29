// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useState, type CSSProperties } from 'react';
import { appOpened } from '../lib/appUse';
import { engine } from '../lib/engine';
import { useEngine } from './App';
import { I, Icon } from './icons';
import { TOOLS as ALL, type Tool } from './toolList';
import { nameFound, toolGroups } from '../lib/appGroups';

/** Tools that do something more in the messenger than on the public pages (the editors send a file to a chat), or whose real window works only there (the Vault, whose example the public pages show, `Try` in toolList.tsx; DB). Every other tool has one window for both places and asks for the sign-in itself where it needs the account (lib/guest.ts). */
const IN_CHATS: Record<string, NonNullable<Tool['View']> | undefined> = { synth: lazy(() => import('./SynthInChats')), code: lazy(() => import('./CodeInChats')), docs: lazy(() => import('./PaperInChats')), pdf: lazy(() => import('./PdfInChats')), photo: lazy(() => import('./PhotoEditInChats')), vault: lazy(() => import('./Vault')), db: lazy(() => import('./Db')), git: lazy(() => import('./Git')), vr: lazy(() => import('./VrChatInChats')) };

/**
 * The Admin app: the servers, the accounts, and who uses which app. Its card is here and not in toolList.tsx, because it
 * is shown to the admin only (the server refuses everybody else anyway) and has no page on the public site.
 */
const ADMIN: Tool = { id: 'admin', name: 'Admin', hint: 'Servers, people and apps: who uses what and when', View: lazy(() => import('./Admin')), icon: I.server, colour: '#0f6e8c' };
/** Analytics, for the admin only like the one above: how people find GateCape, what they do and where they leave. */
const ANALYTICS: Tool = { id: 'analytics', name: 'Analytics', hint: 'Where visitors come from, what they do and where they leave', View: lazy(() => import('./Analytics')), icon: <path d="M4 20h16M7 16v-5M12 16V5M17 16V9" />, colour: '#3f6fb5' };
/** PC: a small Linux machine on this server. For now for the admin only (apps/server/src/pc.ts), so it stands here and has no public page yet. */
const PC: Tool = { id: 'pc', name: 'PC', hint: 'A Linux computer of your own on the server, with a terminal', View: lazy(() => import('./Pc')), icon: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M7 8l2.500 2L7 12M12 12h3.500M9 20h6M12 16v4" /></>, colour: '#2d4a7a' };
/** Tools that show nothing of the person's own (Weather and Astro do: the towns they live in or go to): the browser may translate them. Every other one stays as it is (App.tsx). */
const OPEN_WORDS = ['cars', 'math', 'tuner'];
const FOR_ADMIN = ['admin', 'analytics'];

/** One folder of tools of the Apps tab (lib/appGroups.ts): the tools of that kind. Admin and Analytics are in the last one, "Tools". With `find` it shows the tools of all folders whose name holds that. */
export function Tools({ group, find }: { group?: string; find?: string }) {
  useEngine();
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => (open && !FOR_ADMIN.includes(open) ? appOpened('t', open) : undefined), [open]);
  const TOOLS = engine.role === 'admin' ? [...(engine.config.adminApp ? [ADMIN] : []), ...(engine.config.analytics ? [ANALYTICS] : []), ...(engine.config.pc ? [PC] : []), ...ALL] : ALL;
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
            ? <a key={t.id} className="gamecard" translate="yes" style={style} data-tool={t.id} href={t.href} target="_blank" rel="noopener noreferrer">{inside}<span className="gout" aria-hidden="true"><Icon d={<path d="M8 16 16.500 7.500M9.500 7.500h7v7" />} size={18} stroke={2} /></span></a>
            : <button key={t.id} className="gamecard" translate="yes" style={style} name={`tool-${t.id}`} onClick={() => setOpen(t.id)}>{inside}</button>;
        })}</div>
        : find === undefined && <p className="muted" data-notools>No tools here yet.</p>}
      {View && <div style={{ display: 'contents' }} translate={OPEN_WORDS.includes(tool!.id) ? 'yes' : 'no'}><Suspense fallback={null}><View onClose={() => setOpen(null)} /></Suspense></div>}
    </div>
  );
}
