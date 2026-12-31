// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useState, type CSSProperties } from 'react';
import { appOpened } from '../lib/appUse';
import { engine } from '../lib/engine';
import { useEngine } from './App';
import { I, Icon } from './icons';
import { Starred } from './Star';
import { TOOLS as ALL, type Tool } from './toolList';
import { ADMIN_FOLDER, ADMIN_TOOLS, nameFound, toolGroups } from '../lib/appGroups';

/** Tools that do something more in the messenger than on the public pages (the editors send a file to a chat), or whose real window works only there (the Vault, whose example the public pages show, `Try` in toolList.tsx; DB). Every other tool has one window for both places and asks for the sign-in itself where it needs the account (lib/guest.ts). */
const IN_CHATS: Record<string, NonNullable<Tool['View']> | undefined> = { projects: lazy(() => import('./ProjectsInChats')), synth: lazy(() => import('./SynthInChats')), code: lazy(() => import('./CodeInChats')), docs: lazy(() => import('./PaperInChats')), slides: lazy(() => import('./SlidesInChats')), boomedit: lazy(() => import('./BoomEditInChats')), pdf: lazy(() => import('./PdfInChats')), photo: lazy(() => import('./PhotoEditInChats')), videoedit: lazy(() => import('./VideoEditInChats')), stickers: lazy(() => import('./StickersInChats')), vault: lazy(() => import('./Vault')), db: lazy(() => import('./Db')), git: lazy(() => import('./Git')), vr: lazy(() => import('./VrChatInChats')) };

/**
 * People (id admin): the accounts, and who uses which app. The servers are the app Server's. Its card is here and not in toolList.tsx, because it
 * is shown to the admin only (the server refuses everybody else anyway) and has no page on the public site.
 */
/** Server: the nodes and services right now, with a few buttons for them. For the admin only, like the one above. */
const SERVER: Tool = { id: 'server', name: 'Server', hint: 'How the servers are, and restarting or taking out a node', View: lazy(() => import('./Server')), icon: <><rect x="3.5" y="4" width="17" height="7" rx="2" /><rect x="3.5" y="13" width="17" height="7" rx="2" /><path d="M7 7.500h.500M7 16.500h.500" /><path d="M14 7.500h3M14 16.500h3" /></>, colour: '#2f7d5b' };
/** Analytics, for the admin only like the one above: how people find GateCape, what they do and where they leave. */
const ANALYTICS: Tool = { id: 'analytics', name: 'Analytics', hint: 'Visitors, people and apps: who comes, who uses what and when', View: lazy(() => import('./Analytics')), icon: <path d="M4 20h16M7 16v-5M12 16V5M17 16V9" />, colour: '#3f6fb5' };
/** PC: a small Linux machine on this server. For now for the admin only (apps/server/src/pc.ts), so it stands here and has no public page yet. */
const PC: Tool = { id: 'pc', name: 'PC', hint: 'A Linux computer of your own on the server, with a terminal', View: lazy(() => import('./Pc')), icon: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M7 8l2.500 2L7 12M12 12h3.500M9 20h6M12 16v4" /></>, colour: '#2d4a7a' };
/** Tools that show nothing of the person's own (Weather and Astro do: the towns they live in or go to): the browser may translate them. Every other one stays as it is (App.tsx). */
const OPEN_WORDS = ['cars', 'math', 'tuner'];
/** Moderation: reports, suspended accounts, the team and the staff log. The page of Settings, also here among the admin's tools. */
const MODERATION: Tool = { id: 'moderation', name: 'Moderation', hint: 'Reports, suspended accounts, the team and the staff log', View: lazy(() => import('./ModerationApp')), icon: I.shield, colour: '#c2410c' };
/** What only the admin has, in the order of the folder Admin (lib/appGroups.ts, ADMIN_TOOLS). PC is not among them: it is a tool of Development that is still closed to others. */
export const adminTools = (): Tool[] => (engine.role === 'admin' ? [...(engine.config.serverApp ? [SERVER] : []), ...(engine.config.analytics ? [ANALYTICS] : []), MODERATION] : []);

/** The tools this person has: everybody's, and for the admin those above. */
export const toolsHere = (): Tool[] => (engine.role === 'admin' ? [...adminTools(), ...(engine.config.pc ? [PC] : []), ...ALL] : ALL);

/** One folder of tools of the Apps tab (lib/appGroups.ts): the tools of that kind. What only the admin has is in a folder of its own, "Admin", which nobody else has. With `find` it shows the tools of all folders whose name holds that; with `only` those named there, in that order (Favorites). */
export function Tools({ group, find, only }: { group?: string; find?: string; only?: string[] }) {
  useEngine();
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => (open && !ADMIN_TOOLS.includes(open) ? appOpened('t', open) : undefined), [open]);
  const TOOLS = toolsHere();
  const tool = TOOLS.find((t) => t.id === open);
  const View = tool && (IN_CHATS[tool.id] ?? tool.View);
  const ids = group === ADMIN_FOLDER.id ? adminTools().map((t) => t.id) : toolGroups(TOOLS.map((t) => t.id)).find((g) => g.id === group)?.ids ?? [];
  const shown = only ? only.flatMap((id) => TOOLS.find((t) => t.id === id) ?? []) : TOOLS.filter((t) => (find !== undefined ? nameFound(t.name, find) : ids.includes(t.id)));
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
          return <Starred key={t.id} kind="t" id={t.id} name={t.name}>{t.href
            ? <a className="gamecard" translate="yes" style={style} data-tool={t.id} href={t.href} target="_blank" rel="noopener noreferrer">{inside}<span className="gout" aria-hidden="true"><Icon d={<path d="M8 16 16.500 7.500M9.500 7.500h7v7" />} size={18} stroke={2} /></span></a>
            : <button className="gamecard" translate="yes" style={style} name={`tool-${t.id}`} onClick={() => setOpen(t.id)}>{inside}</button>}</Starred>;
        })}</div>
        : find === undefined && !only && <p className="muted" data-notools>No tools here yet.</p>}
      {View && <div style={{ display: 'contents' }} translate={OPEN_WORDS.includes(tool!.id) ? 'yes' : 'no'}><Suspense fallback={null}><View onClose={() => setOpen(null)} /></Suspense></div>}
    </div>
  );
}
