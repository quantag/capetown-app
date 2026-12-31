// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { useEngine } from './App';
import { Apps } from './Apps';
import type { GameId } from './GameKit';
import { I, Icon } from './icons';
import { Tools, adminTools, toolsHere } from './Tools';
import { TOOLS, type Tool } from './toolList';
import { ADMIN_FOLDER, FAVORITES_FOLDER, GAME_GROUP, nameFound, toolGroups } from '../lib/appGroups';
import { useFavorites } from '../lib/favorites';

/** A folder of the Apps tab: 'games', or a folder of tools (lib/appGroups.ts: 'productivity', 'development' ... 'tools'). */
export type AppFolder = string;

/** The four games whose signs are on the front of the Games folder. */
const FRONT: GameId[] = ['chess', 'ahoy', 'python', 'solitaire'];

/** The Apps tab: Favorites while an app has a star, the folder Games, and a folder for each kind of tool. Which one is open is kept by Main, whose header shows its name and the way back. */
export function AppFolders({ folder, sub, onSub, onFolder, onCity, link, title, photo, find }: { /** What is typed into the search in the header: shows every app whose name holds it, whichever folder is open. */ find?: string; folder: AppFolder | null; /** Opens the city of apps (ui/City.tsx). */ onCity: () => void; /** The subfolder of Games open (lib/appGroups.ts), none while Games shows its subfolders. */ sub: string | null; onSub: (s: string | null) => void; /** The game or tool to open at once, from the address /apps/... (lib/place.ts). */ link?: string; onFolder: (f: AppFolder) => void; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined }) {
  const running = useRunningGames();
  // Of the apps with a star, those that are here: an app of the admin, or one this version does not know yet, is left out.
  const mine = toolsHere(), stars = useFavorites();
  const starred = stars.flatMap((s): { game?: GameId; tool?: Tool }[] => {
    const id = s.slice(2);
    if (s.startsWith('g:')) return Object.hasOwn(GAME_GROUP, id) && Object.hasOwn(I, id) ? [{ game: id as GameId }] : [];
    const t = mine.find((x) => x.id === id);
    return t ? [{ tool: t }] : [];
  }).sort((a, b) => Number(!a.game) - Number(!b.game)); // Games first, as inside the folder.
  // An address opens an app the way a press on its card does, so a new game or tool needs nothing here. One that is
  // a site of its own is a link, not a button: then only its folder opens. An address that names nothing we have
  // leaves Games open on its subfolders, not on an empty one.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!link) return;
    const card = box.current?.querySelector<HTMLButtonElement>(`button[name="${folder === 'games' ? 'app' : 'tool'}-${link}"]`);
    if (card) card.click(); else if (!box.current?.querySelector(`[data-tool="${link}"]`)) onSub(null);
  }, [link]);
  const city = (
    <button className="cityway" translate="yes" name="city-enter" onClick={onCity}>
      <span className="citywaygate" aria-hidden="true"><Icon d={<path d="M4 21V10a8 8 0 0 1 16 0v11M4 21h16M9 21v-8h6v8" />} size={26} stroke={1.9} /></span>
      <span><span className="rowtitle">GateCape Village</span><span className="small muted">Walk to every app in 3D, and meet who is there</span></span>
      <span className="citywaygo">Enter</span>
    </button>
  );
  // The windows of the apps open over the results, so closing one leads back to them.
  if (find !== undefined) return (
    <div className="appsfound" data-appsfound>
      {nameFound('GateCape Village', find) && city}
      <Apps title={title} photo={photo} sub={null} onSub={onSub} find={find} />
      <Tools find={find} />
      <p className="muted appsnone">No app with this name.</p>
    </div>
  );
  // The folder stays open when the last star is taken off, also on another device: an app opened from it is not closed.
  if (folder === FAVORITES_FOLDER) return (
    <div className="appsfound" data-favorites>
      <Apps title={title} photo={photo} sub={null} onSub={onSub} only={starred.flatMap((x) => x.game ?? [])} />
      <Tools only={starred.flatMap((x) => x.tool?.id ?? [])} />
      <p className="muted appsnone">Nothing here now. Press the star on any app to put it here.</p>
    </div>
  );
  if (folder) return <div ref={box}>{folder === 'games' ? <Apps title={title} photo={photo} sub={sub} onSub={onSub} /> : <Tools group={folder} />}</div>;
  const card = (id: AppFolder, name: string, hint: string, signs: ReactNode[]) => (
    <button key={id} className="appfolder" translate="yes" name={`folder-${id}`} onClick={() => onFolder(id)}>
      <span className="folderfront" aria-hidden="true">{signs}</span>
      <span className="rowtitle">{name}</span>
      <span className="small muted">{hint}</span>
    </button>
  );
  const gameSign = (g: GameId) => <span key={`g-${g}`} className={`gmark g-${g}`}><Icon d={I[g]} size={24} stroke={1.9} /></span>;
  const toolSign = (t: Tool) => <span key={`t-${t.id}`} className="gmark" style={{ '--game': t.colour } as CSSProperties}><Icon d={t.icon} size={24} stroke={1.9} /></span>;
  const tool = (id: string) => TOOLS.find((t) => t.id === id)!;
  const admin = adminTools(); // Empty for everybody but the admin: then there is no such folder.
  return (<>
    {city}
    <div className="pagebody appfolders">
      {starred.length > 0 && card(FAVORITES_FOLDER, 'Favorites', `${starred.length} ${starred.length === 1 ? 'app' : 'apps'}`, starred.slice(0, 4).map((x) => (x.game ? gameSign(x.game) : toolSign(x.tool!))))}
      {card('games', 'Games', running ? `${running} ${running === 1 ? 'game' : 'games'} going on` : 'Play alone or with your chats',
        FRONT.map(gameSign))}
      {toolGroups(TOOLS.map((t) => t.id)).map((g) => card(g.id, g.name, g.ids.slice(0, 3).map((id) => tool(id).name).join(', ') + (g.ids.length > 3 ? ' and more' : ''),
        g.ids.slice(0, 4).map(tool).map(toolSign)))}
      {admin.length > 0 && card(ADMIN_FOLDER.id, ADMIN_FOLDER.name, admin.slice(0, 3).map((t) => t.name).join(', ') + (admin.length > 3 ? ' and more' : ''), admin.slice(0, 4).map(toolSign))}
    </div>
  </>);
}

/** How many games with other people are not finished, so that the folder does not hide them. */
function useRunningGames(): number {
  const version = useEngine();
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all(engine.games.map((g) => getMessage<Message>(g.id).catch(() => undefined)))
      .then((ms) => { if (live) setN(ms.filter((m) => m?.game && !m.game.over && engine.conversations.has(m.conv)).length); });
    return () => { live = false; };
  }, [version]);
  return n;
}
