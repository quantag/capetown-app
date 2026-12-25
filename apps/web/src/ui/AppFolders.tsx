// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { useEngine } from './App';
import { Apps } from './Apps';
import type { GameId } from './GameKit';
import { I, Icon } from './icons';
import { TOOLS, Tools } from './Tools';

export type AppFolder = 'games' | 'tools';
export const APP_FOLDERS: Record<AppFolder, string> = { games: 'Games', tools: 'Tools' };

/** The four games whose signs are on the front of the Games folder. */
const FRONT: GameId[] = ['chess', 'ahoy', 'python', 'solitaire'];

/** The Apps tab: two folders, Games and Tools. Which one is open is kept by Main, whose header shows its name and the way back. */
export function AppFolders({ folder, onFolder, title, photo }: { folder: AppFolder | null; onFolder: (f: AppFolder) => void; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined }) {
  const running = useRunningGames();
  if (folder === 'games') return <Apps title={title} photo={photo} />;
  if (folder === 'tools') return <Tools />;
  const card = (id: AppFolder, hint: string, signs: ReactNode[]) => (
    <button key={id} className="appfolder" name={`folder-${id}`} onClick={() => onFolder(id)}>
      <span className="folderfront" aria-hidden="true">{signs}</span>
      <span className="rowtitle">{APP_FOLDERS[id]}</span>
      <span className="small muted">{hint}</span>
    </button>
  );
  return (
    <div className="pagebody appfolders">
      {card('games', running ? `${running} ${running === 1 ? 'game' : 'games'} going on` : 'Play alone or with your chats',
        FRONT.map((g) => <span key={g} className={`gmark g-${g}`}><Icon d={I[g]} size={24} stroke={1.9} /></span>))}
      {card('tools', 'Small apps for work',
        TOOLS.length > 0
          ? TOOLS.slice(0, 4).map((t) => <span key={t.id} className="gmark" style={{ '--game': t.colour } as CSSProperties}><Icon d={t.icon} size={24} stroke={1.9} /></span>)
          : [<span key="none" className="gmark plain"><Icon d={I.settings} size={24} stroke={1.9} /></span>])}
    </div>
  );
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
