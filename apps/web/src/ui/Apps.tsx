// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { GAME_KINDS, gameName, type GameKind } from '../lib/games';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Blocks } from './Blocks';
import { Bricks } from './Bricks';
import { Claim } from './Claim';
import { Doubles } from './Doubles';
import { GameBoard, gameStatus } from './GameBoard';
import { I, Icon, Tile } from './icons';
import { Maze } from './Maze';
import { Mines } from './Mines';
import { SkyGuard } from './SkyGuard';
import { Sudoku } from './Sudoku';

/** The Apps tab: CapeTown's own built-in apps. For now the Games section: Chess and Checkers for two, Doubles, Mines, Bricks, Sudoku, Maze, Blocks, Claim and Sky Guard for one. */
export function Apps({ title, photo }: { title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined }) {
  const version = useEngine();
  const [start, setStart] = useState<GameKind | null>(null);
  const [colour, setColour] = useState<'me' | 'them' | 'any'>('any');
  const [board, setBoard] = useState<string | null>(null);
  const [games, setGames] = useState<Message[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [solo, setSolo] = useState(false);
  const [mines, setMines] = useState(false);
  const [bricks, setBricks] = useState(false);
  const [sudoku, setSudoku] = useState(false);
  const [maze, setMaze] = useState(false);
  const [blocks, setBlocks] = useState(false);
  const [claim, setClaim] = useState(false);
  const [sky, setSky] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all(engine.games.map((g) => getMessage<Message>(g.id).catch(() => undefined))).then((ms) => { if (live) setGames(ms.filter((x): x is Message => !!x?.game && !!engine.conversations.get(x.conv))); });
    return () => { live = false; };
  }, [version]);
  const people = [...engine.conversations.values()]
    .filter((c) => c.kind === 'direct' && !c.saved && !c.hidden && !c.left && !c.request && c.userIds.length === 2 && title(c).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.lastAt - a.lastAt);
  const go = (c: Conversation) => {
    const k = start!;
    const white = colour === 'any' ? (crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 'me' : 'them') : colour;
    setStart(null); setErr(null);
    engine.startGame(c.id, k, white).then(setBoard).catch((e) => setErr(e.message));
  };
  const running = games.filter((m) => !m.game!.over), done = games.filter((m) => m.game!.over).slice(0, 10);
  const row = (m: Message) => {
    const c = engine.conversations.get(m.conv)!;
    return (
      <button key={m.id} className="rowbtn gamerow" data-gamerow={m.game!.kind} onClick={() => setBoard(m.id)}>
        <Avatar name={title(c)} src={photo(c)} size={40} />
        <span className="grow"><span className="rowtitle">{gameName(m.game!.kind)} with {title(c)}</span><span className="small muted">{gameStatus(m.game!, c.userIds)}</span></span>
      </button>
    );
  };
  return (
    <div className="pagebody apps">
      <h3 className="sect">Games</h3>
      <div className="group">
        {GAME_KINDS.map((k) => (
          <button key={k.id} className="rowbtn" name={`app-${k.id}`} onClick={() => { setStart(k.id); setColour('any'); setQ(''); }}>
            <Tile d={k.id === 'chess' ? I.chess : I.checkers} color={k.id === 'chess' ? '#5b6fd6' : '#c8643c'} />
            <span className="grow"><span className="rowtitle">{k.name}</span><span className="small muted">{k.hint}</span></span>
          </button>
        ))}
        <button className="rowbtn" name="app-doubles" onClick={() => setSolo(true)}>
          <Tile d={I.doubles} color="#2f8f9e" />
          <span className="grow"><span className="rowtitle">Doubles</span><span className="small muted">Join equal tiles up to 2048. For one player, works offline</span></span>
        </button>
        <button className="rowbtn" name="app-mines" onClick={() => setMines(true)}>
          <Tile d={I.mines} color="#7a5fc4" />
          <span className="grow"><span className="rowtitle">Mines</span><span className="small muted">Clear the field without touching a mine. For one player, works offline</span></span>
        </button>
        <button className="rowbtn" name="app-bricks" onClick={() => setBricks(true)}>
          <Tile d={I.bricks} color="#c2528d" />
          <span className="grow"><span className="rowtitle">Bricks</span><span className="small muted">Break the bricks with a ball and a bar. For one player, works offline</span></span>
        </button>
        <button className="rowbtn" name="app-sudoku" onClick={() => setSudoku(true)}>
          <Tile d={I.sudoku} color="#3f9a5c" />
          <span className="grow"><span className="rowtitle">Sudoku</span><span className="small muted">The number puzzle, three levels. For one player, works offline</span></span>
        </button>
        <button className="rowbtn" name="app-maze" onClick={() => setMaze(true)}>
          <Tile d={I.maze} color="#c99a1e" />
          <span className="grow"><span className="rowtitle">Maze</span><span className="small muted">Pick up every dot and keep away from the chasers. For one player, works offline</span></span>
        </button>
        <button className="rowbtn" name="app-blocks" onClick={() => setBlocks(true)}>
          <Tile d={I.blocks} color="#4f7fd0" />
          <span className="grow"><span className="rowtitle">Blocks</span><span className="small muted">Turn the falling pieces and fill the rows. For one player, works offline</span></span>
        </button>
        <button className="rowbtn" name="app-claim" onClick={() => setClaim(true)}>
          <Tile d={I.claim} color="#4a8fd0" />
          <span className="grow"><span className="rowtitle">Claim</span><span className="small muted">Cut off the water, away from the balls. For one player, works offline</span></span>
        </button>
        <button className="rowbtn" name="app-skyguard" onClick={() => setSky(true)}>
          <Tile d={I.skyguard} color="#56708f" />
          <span className="grow"><span className="rowtitle">Sky Guard</span><span className="small muted">Guard your tower against what comes down from the sky. For one player, works offline</span></span>
        </button>
      </div>
      <p className="small muted">Chess and Checkers you play with one person, inside your chat with them. Moves are end-to-end encrypted like every message; the server sees no board and no move.</p>
      {err && <p className="error small">{err}</p>}
      {running.length > 0 && <><h3 className="sect">Your games</h3><div className="group">{running.map(row)}</div></>}
      {done.length > 0 && <><h3 className="sect">Finished</h3><div className="group">{done.map(row)}</div></>}
      {start && (
        <div className="backdrop top" onClick={() => setStart(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} data-gamestart={start}>
            <header><b>New game of {gameName(start)}</b><button className="round flat" aria-label="Close" onClick={() => setStart(null)}><Icon d={I.close} /></button></header>
            <div className="body">
              <div className="seg" role="radiogroup" aria-label="Your colour">
                {([['any', 'Random'], ['me', 'I play white'], ['them', 'I play black']] as const).map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={colour === v} name={`colour-${v}`} className={colour === v ? 'on' : ''} onClick={() => setColour(v)}>{t}</button>)}
              </div>
              <p className="small muted">White moves first. Choose who you play with:</p>
              <input name="gamewho" placeholder="Search your chats" value={q} onChange={(e) => setQ(e.target.value)} />
              <ul className="convlist picklist">
                {people.map((c) => (
                  <li key={c.id} onClick={() => go(c)}>
                    <Avatar name={title(c)} src={photo(c)} size={40} />
                    <div className="meta"><div className="row"><span className="title"><span className="name">{title(c)}</span></span></div></div>
                  </li>
                ))}
              </ul>
              {!people.length && <p className="small muted">No chat with one person yet. Start a chat first, then come back.</p>}
            </div>
          </div>
        </div>
      )}
      {solo && <Doubles onClose={() => setSolo(false)} />}
      {mines && <Mines onClose={() => setMines(false)} />}
      {bricks && <Bricks onClose={() => setBricks(false)} />}
      {sudoku && <Sudoku onClose={() => setSudoku(false)} />}
      {maze && <Maze onClose={() => setMaze(false)} />}
      {blocks && <Blocks onClose={() => setBlocks(false)} />}
      {claim && <Claim onClose={() => setClaim(false)} />}
      {sky && <SkyGuard onClose={() => setSky(false)} />}
      {board && <GameBoard msgId={board} onClose={() => setBoard(null)} />}
    </div>
  );
}
