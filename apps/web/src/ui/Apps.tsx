// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { GAME_KINDS, firstColour, gameName, type GameKind } from '../lib/games';
import { duelName, optName, type DuelGameId } from '../lib/games/duel';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Blocks } from './Blocks';
import { Bricks } from './Bricks';
import { Claim } from './Claim';
import { Doubles } from './Doubles';
import { Fives } from './Fives';
import { DuelPicker, DuelPlay, DuelTable, duelStatus } from './Duel';
import { GAME_ICON, GameBoard, colourName, gameStatus } from './GameBoard';
import { I, Icon, Tile } from './icons';
import { Maze } from './Maze';
import { Mines } from './Mines';
import { Python } from './Python';
import { Rooftops } from './Rooftops';
import { Cellars } from './Cellars';
import { SkyGuard } from './SkyGuard';
import { Solitaire } from './Solitaire';
import { Sudoku } from './Sudoku';

/** The Apps tab: CapeTown's own built-in apps. For now the Games section: Chess, Checkers and Reversi for two, Doubles, Mines, Bricks, Sudoku, Maze, Blocks, Claim, Sky Guard, Fives, Solitaire, Python, Rooftops and Cellars for one. */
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
  // Challenges: which game asks for a chat, which card is being played, which card's results are open.
  const [duelAsk, setDuelAsk] = useState<{ game: DuelGameId; opt: string } | null>(null);
  const [duelPlay, setDuelPlay] = useState<string | null>(null);
  const [duelOpen, setDuelOpen] = useState<string | null>(null);
  const [duels, setDuels] = useState<Message[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all(engine.duels.slice(0, 12).map((g) => getMessage<Message>(g.id).catch(() => undefined))).then((ms) => { if (live) setDuels(ms.filter((x): x is Message => !!x?.duel && !!engine.conversations.get(x.conv))); });
    return () => { live = false; };
  }, [version]);
  const challenge = (c: Conversation) => {
    const a = duelAsk!;
    setDuelAsk(null); setErr(null);
    engine.startDuel(c.id, a.game, a.opt).then((id) => { setSolo(false); setMines(false); setBricks(false); setSudoku(false); setMaze(false); setBlocks(false); setClaim(false); setSky(false); setFives(false); setSolitaire(false); setPython(false); setRooftops(false); setCellars(false); setDuelPlay(id); }).catch((e) => setErr(e.message));
  };
  const [sudoku, setSudoku] = useState(false);
  const [maze, setMaze] = useState(false);
  const [blocks, setBlocks] = useState(false);
  const [claim, setClaim] = useState(false);
  const [sky, setSky] = useState(false);
  const [fives, setFives] = useState(false);
  const [solitaire, setSolitaire] = useState(false);
  const [python, setPython] = useState(false);
  const [rooftops, setRooftops] = useState(false);
  const [cellars, setCellars] = useState(false);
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
            <Tile d={I[GAME_ICON[k.id]]} color={k.id === 'chess' ? '#5b6fd6' : k.id === 'checkers' ? '#c8643c' : '#0f7d6e'} />
            <span className="grow"><span className="rowtitle">{k.name}</span><span className="small muted">{k.hint}</span></span>
          </button>
        ))}
        <button className="rowbtn" name="app-doubles" onClick={() => setSolo(true)}>
          <Tile d={I.doubles} color="#2f8f9e" />
          <span className="grow"><span className="rowtitle">Doubles</span><span className="small muted">Join equal tiles up to 2048. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-mines" onClick={() => setMines(true)}>
          <Tile d={I.mines} color="#7a5fc4" />
          <span className="grow"><span className="rowtitle">Mines</span><span className="small muted">Clear the field without touching a mine. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-bricks" onClick={() => setBricks(true)}>
          <Tile d={I.bricks} color="#c2528d" />
          <span className="grow"><span className="rowtitle">Bricks</span><span className="small muted">Break the bricks with a ball and a bar. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-sudoku" onClick={() => setSudoku(true)}>
          <Tile d={I.sudoku} color="#3f9a5c" />
          <span className="grow"><span className="rowtitle">Sudoku</span><span className="small muted">The number puzzle, three levels. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-maze" onClick={() => setMaze(true)}>
          <Tile d={I.maze} color="#c99a1e" />
          <span className="grow"><span className="rowtitle">Maze</span><span className="small muted">Pick up every dot and keep away from the chasers. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-blocks" onClick={() => setBlocks(true)}>
          <Tile d={I.blocks} color="#4f7fd0" />
          <span className="grow"><span className="rowtitle">Blocks</span><span className="small muted">Turn the falling pieces and fill the rows. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-claim" onClick={() => setClaim(true)}>
          <Tile d={I.claim} color="#4a8fd0" />
          <span className="grow"><span className="rowtitle">Claim</span><span className="small muted">Cut off the water, away from the balls. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-skyguard" onClick={() => setSky(true)}>
          <Tile d={I.skyguard} color="#56708f" />
          <span className="grow"><span className="rowtitle">Sky Guard</span><span className="small muted">Guard your tower against what comes down from the sky. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-fives" onClick={() => setFives(true)}>
          <Tile d={I.fives} color="#d0604e" />
          <span className="grow"><span className="rowtitle">Fives</span><span className="small muted">Move the beads and line up five of one colour. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-solitaire" onClick={() => setSolitaire(true)}>
          <Tile d={I.solitaire} color="#2e8b62" />
          <span className="grow"><span className="rowtitle">Solitaire</span><span className="small muted">The classic card patience, Klondike. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-python" onClick={() => setPython(true)}>
          <Tile d={I.python} color="#7d9a2e" />
          <span className="grow"><span className="rowtitle">Python</span><span className="small muted">The snake game: eat apples, grow, and do not bite your tail. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-rooftops" onClick={() => setRooftops(true)}>
          <Tile d={I.rooftops} color="#b5653a" />
          <span className="grow"><span className="rowtitle">Rooftops</span><span className="small muted">Run and jump across the roofs to the door. Alone, or as a challenge to a chat</span></span>
        </button>
        <button className="rowbtn" name="app-cellars" onClick={() => setCellars(true)}>
          <Tile d={I.cellars} color="#5f6f8a" />
          <span className="grow"><span className="rowtitle">Cellars</span><span className="small muted">A small first-person game: find the key, pop the slimes, reach the way down. Alone, or as a challenge to a chat</span></span>
        </button>
      </div>
      <p className="small muted">Chess, Checkers and Reversi you play with one person, inside your chat with them. The other games you play alone, or you challenge a chat: a friend or a whole group plays the same game and the chat ranks the results. Moves and results are end-to-end encrypted like every message; the server sees no board, no move and no score.</p>
      {err && <p className="error small">{err}</p>}
      {running.length > 0 && <><h3 className="sect">Your games</h3><div className="group">{running.map(row)}</div></>}
      {duels.length > 0 && <><h3 className="sect">Challenges</h3><div className="group">{duels.map((m) => {
        const c = engine.conversations.get(m.conv)!, d = m.duel!, what = optName(d.game, d.opt);
        return (
          <button key={m.id} className="rowbtn gamerow" data-duelrow={d.game} onClick={() => setDuelOpen(m.id)}>
            <Avatar name={title(c)} src={photo(c)} size={40} />
            <span className="grow"><span className="rowtitle">{duelName(d.game)}{what ? ` ${what}` : ''} in {title(c)}</span><span className="small muted">{duelStatus(d)}</span></span>
          </button>
        );
      })}</div></>}
      {done.length > 0 && <><h3 className="sect">Finished</h3><div className="group">{done.map(row)}</div></>}
      {start && (
        <div className="backdrop top" onClick={() => setStart(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} data-gamestart={start}>
            <header><b>New game of {gameName(start)}</b><button className="round flat" aria-label="Close" onClick={() => setStart(null)}><Icon d={I.close} /></button></header>
            <div className="body">
              <div className="seg" role="radiogroup" aria-label="Your colour">
                {([['any', 'Random'], ['me', `I play ${colourName(start, firstColour(start))}`], ['them', `I play ${colourName(start, firstColour(start) === 'w' ? 'b' : 'w')}`]] as const).map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={colour === v} name={`colour-${v}`} className={colour === v ? 'on' : ''} onClick={() => setColour(v)}>{t}</button>)}
              </div>
              <p className="small muted">{start === 'reversi' ? 'Dark' : 'White'} moves first. Choose who you play with:</p>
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
      {solo && <Doubles onClose={() => setSolo(false)} onChallenge={(opt) => setDuelAsk({ game: 'doubles', opt })} />}
      {mines && <Mines onClose={() => setMines(false)} onChallenge={(opt) => setDuelAsk({ game: 'mines', opt })} />}
      {bricks && <Bricks onClose={() => setBricks(false)} onChallenge={() => setDuelAsk({ game: 'bricks', opt: '' })} />}
      {sudoku && <Sudoku onClose={() => setSudoku(false)} onChallenge={(opt) => setDuelAsk({ game: 'sudoku', opt })} />}
      {maze && <Maze onClose={() => setMaze(false)} onChallenge={() => setDuelAsk({ game: 'maze', opt: '' })} />}
      {blocks && <Blocks onClose={() => setBlocks(false)} onChallenge={() => setDuelAsk({ game: 'blocks', opt: '' })} />}
      {claim && <Claim onClose={() => setClaim(false)} onChallenge={() => setDuelAsk({ game: 'claim', opt: '' })} />}
      {sky && <SkyGuard onClose={() => setSky(false)} onChallenge={() => setDuelAsk({ game: 'skyguard', opt: '' })} />}
      {fives && <Fives onClose={() => setFives(false)} onChallenge={() => setDuelAsk({ game: 'fives', opt: '' })} />}
      {solitaire && <Solitaire onClose={() => setSolitaire(false)} onChallenge={(opt) => setDuelAsk({ game: 'solitaire', opt })} />}
      {python && <Python onClose={() => setPython(false)} onChallenge={() => setDuelAsk({ game: 'python', opt: '' })} />}
      {rooftops && <Rooftops onClose={() => setRooftops(false)} onChallenge={() => setDuelAsk({ game: 'rooftops', opt: '' })} />}
      {cellars && <Cellars onClose={() => setCellars(false)} onChallenge={() => setDuelAsk({ game: 'cellars', opt: '' })} />}
      {duelAsk && <DuelPicker game={duelAsk.game} opt={duelAsk.opt} title={title} photo={photo} onPick={challenge} onClose={() => setDuelAsk(null)} />}
      {duelPlay && <DuelPlay msgId={duelPlay} onClose={() => setDuelPlay(null)} />}
      {duelOpen && <DuelTable msgId={duelOpen} title={title} onClose={() => setDuelOpen(null)} />}
      {board && <GameBoard msgId={board} onClose={() => setBoard(null)} />}
    </div>
  );
}
