// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type ReactElement } from 'react';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { GAME_KINDS, firstColour, gameName, type GameKind } from '../lib/games';
import { duelName, optName, type DuelGameId } from '../lib/games/duel';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Invite } from './Invite';
import { InlinePage } from './Modal';
import { DuelPicker, DuelPlay, DuelTable, duelStatus } from './Duel';
import { GameBoard, colourName, gameStatus } from './GameBoard';
import { CardArt } from './cardArt';
import { ALL, gameGroups, nameFound } from '../lib/appGroups';
import { Starred } from './Star';
import { SubFolder } from './SubFolder';
import { G, GameHead, type GameId } from './GameKit';
import { Doubles, Mines, Bricks, Sudoku, Maze, Blocks, Claim, SkyGuard, Fives, Solitaire, Python, Rooftops, Cellars, Crates, Salvo, Buggies, Rotors, Pit, Coconuts, HomeGuard, Hanoi, Ahoy, Bomber, Volley, Kingdoms, Empires, Preferans, Trains, Builder, Pizza, Penguins, Fashion } from './gameWindows';
import { fameWin } from '../lib/fame';
import { Suspense, lazy } from 'react';

const FameTable = lazy(() => import('./Fame'));
import { I, Icon } from './icons';
import { go as goTo } from './profileBus';
import { RacePicker, RacePlay } from './Race';
import { liveGame, type LiveGame, type RaceTrack } from '../lib/games/race';
import { SeekPanel, SeekWindow, useSeek } from './Seek';
import { waitingCounts, type SeekGame } from '../lib/seek';

const TWO_HINT: Record<GameKind, string> = { chess: 'The classic game, all rules', checkers: 'You must capture, kings fly', reversi: 'Catch discs and turn them yours', salvo: 'Artillery in turns, each on their own device' };

/** The Games folder of the Apps tab (the folders are in AppFolders.tsx, the other apps in Tools.tsx): Chess, Checkers and Reversi for two, Doubles, Mines, Bricks, Sudoku, Maze, Blocks, Pit, Claim, Sky Guard, Fives, Solitaire, Python, Rooftops, Cellars, Crates, Salvo, Buggies, Rotors, Ahoy, Coconuts, Bomber and Hanoi for one. */
export function Apps({ title, photo, sub, onSub, find, only }: { /** Shows only these games, in this order (Favorites). */ only?: string[]; /** Shows only the games of all subfolders whose name holds this (the search of Apps). */ find?: string; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined; /** The subfolder open (lib/appGroups.ts): none shows the subfolders, 'all' every game as the folder did before. */ sub: string | null; onSub: (s: string) => void }) {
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
    engine.startDuel(c.id, a.game, a.opt).then((id) => { setSolo(false); setMines(false); setBricks(false); setSudoku(false); setMaze(false); setBlocks(false); setClaim(false); setSky(false); setFives(false); setSolitaire(false); setPython(false); setRooftops(false); setCellars(false); setCrates(false); setSalvo(false); setPit(false); setCoconuts(false); setHomeGuard(false); setHanoi(false); setTrains(false); setFashion(false); setDuelPlay(id); }).catch((e) => setErr(e.message));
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
  const [crates, setCrates] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [buggies, setBuggies] = useState(false);
  // A race between people: which track asks for a chat, and which card is being raced.
  const [raceAsk, setRaceAsk] = useState<RaceTrack | null>(null);
  const [racePlay, setRacePlay] = useState<string | null>(null);
  const raceIn = (c: Conversation) => { const t = raceAsk!; setRaceAsk(null); setErr(null); engine.startRace(c.id, t).then((id) => { setBuggies(false); setAhoy(false); setBomber(false); setVolley(false); setPreferans(false); setRacePlay(id); }).catch((e) => setErr(e.message)); };
  const [rotors, setRotors] = useState(false);
  const [pit, setPit] = useState(false);
  const [coconuts, setCoconuts] = useState(false);
  const [homeGuard, setHomeGuard] = useState(false);
  const [hanoi, setHanoi] = useState(false);
  const [ahoy, setAhoy] = useState(false);
  const [bomber, setBomber] = useState(false);
  const [volley, setVolley] = useState(false);
  const [kingdoms, setKingdoms] = useState(false);
  const [empires, setEmpires] = useState(false);
  const [preferans, setPreferans] = useState(false);
  const [trains, setTrains] = useState(false);
  const [builder, setBuilder] = useState(false);
  const [pizza, setPizza] = useState(false);
  const [penguins, setPenguins] = useState(false);
  const [fashion, setFashion] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all(engine.games.map((g) => getMessage<Message>(g.id).catch(() => undefined))).then((ms) => { if (live) setGames(ms.filter((x): x is Message => !!x?.game && !!engine.conversations.get(x.conv))); });
    return () => { live = false; };
  }, [version]);
  // Games for two that I won count in their halls of fame (also the ones finished before I joined).
  useEffect(() => { for (const m of games) { const g = m.game!; if (g.over?.winner && g.over.winner === engine.me?.id) fameWin(g.kind, m.id, g.moves.length); } }, [games]);
  // Finding a player: which game's waiting room is open in a window of its own, and how many wait in each game.
  const [seekIn, setSeekIn] = useState<{ game: SeekGame; opt?: string } | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const seekOn = !!engine.config.seek, seekPhase = useSeek().phase;
  useEffect(() => {
    if (!seekOn) return;
    let live = true;
    const read = () => { if (!document.hidden) waitingCounts().then((c) => { if (live) setCounts(c); }).catch(() => {}); };
    read();
    const t = setInterval(read, 15_000);
    return () => { live = false; clearInterval(t); };
  }, [seekOn, seekPhase]);
  const [hall, setHall] = useState(false);
  /** The game somebody outside GateCape is being invited to (the link window). */
  const [outside, setOutside] = useState<Exclude<GameKind, 'salvo'> | LiveGame | null>(null);
  const people = [...engine.conversations.values()]
    .filter((c) => c.kind === 'direct' && !c.saved && !c.hidden && !c.left && !c.into && !c.request && c.userIds.length === 2 && title(c).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.lastAt - a.lastAt);
  // One game at a time with one person: who I already play with opens that game.
  const runningWith = (c: Conversation) => games.find((m) => m.conv === c.id && !m.game!.over);
  const go = (c: Conversation) => {
    const k = start!, open = runningWith(c);
    if (open) { setStart(null); setErr(null); setBoard(open.id); return; }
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
  // One game in the list: a card in the game's own colour with its mark.
  const card = (id: GameId, name: string, hint: string, open: () => void) => (
    <Starred key={id} kind="g" id={id} name={name}><button translate="yes" className={`gamecard g-${id}`} name={`app-${id}`} onClick={open}>
      <span className="gmark" aria-hidden="true"><Icon d={I[id]} size={26} stroke={1.9} /></span>
      <CardArt game={id} />
      <span className="rowtitle">{name}</span>
      <span className="small">{hint}</span>
      {counts[id] > 0 && <span className="gwaiting" data-waiting={counts[id]}><span className="seekdot" />{counts[id] === 1 ? '1 person is' : `${counts[id]} people are`} looking for a player</span>}
    </button></Starred>
  );
  const SOLO: [GameId, string, string, () => void][] = [
    ['doubles', 'Numbers', 'Join equal tiles up to 2048', () => setSolo(true)],
    ['mines', 'Mines', 'Clear the field, touch no mine', () => setMines(true)],
    ['bricks', 'Bricks', 'A ball, a bar and a wall of bricks', () => setBricks(true)],
    ['sudoku', 'Sudoku', 'The number puzzle, three levels', () => setSudoku(true)],
    ['maze', 'Maze', 'Pick up every dot, dodge the chasers', () => setMaze(true)],
    ['blocks', 'Blocks', 'Turn the falling pieces, fill the rows', () => setBlocks(true)],
    ['pit', '3D Blocks', 'Falling pieces in 3D, seen from above', () => setPit(true)],
    ['coconuts', 'Coconuts', 'Catch what the palms drop, in time', () => setCoconuts(true)],
    ['homeguard', 'Home Guard', 'Set your traps before the burglars get in', () => setHomeGuard(true)],
    ['hanoi', 'Hanoi', 'Move the tower, disc by disc', () => setHanoi(true)],
    ['claim', 'Honix', 'Cut off the water, away from the balls', () => setClaim(true)],
    ['skyguard', 'Paratrooper', 'Stop the jumpers before they land', () => setSky(true)],
    ['fives', 'Lines', 'Line up five balls of one colour', () => setFives(true)],
    ['solitaire', 'Solitaire', 'The classic card patience', () => setSolitaire(true)],
    ['python', 'Snake', 'Eat, grow and mind your tail', () => setPython(true)],
    ['rooftops', 'Runner', 'Run and jump across the roofs', () => setRooftops(true)],
    ['cellars', 'Boom', 'First-person shooter: monsters, keys, a way out', () => setCellars(true)],
    ['penguins', 'Penguins', 'Give the penguins jobs and bring them home', () => setPenguins(true)],
    ['fashion', 'Fashion', 'Dress for a theme before the clock runs out', () => setFashion(true)],
    ['crates', 'Treasure', 'A pirate, chests of gold, and where to push them', () => setCrates(true)],
    ['salvo', 'Artillery', 'A battle in turns: two teams, one hill', () => setSalvo(true)],
    ['buggies', 'Rally', 'Toy cars: race the computer or friends', () => setBuggies(true)],
    ['rotors', 'Helicopter', 'Fly in 3D: five islands to free', () => setRotors(true)],
    ['ahoy', 'Pirates', 'Pirate ships in 3D: take all four harbours', () => setAhoy(true)],
    ['bomber', 'Bomber', 'Lay a bomb and run: the last one standing wins', () => setBomber(true)],
    ['volley', 'Volleyball', 'Beach volleyball: beat the computer or a friend', () => setVolley(true)],
    ['empires', 'Empires', 'Gather, build and conquer in real time, in 3D', () => setEmpires(true)],
    ['kingdoms', 'Kingdoms', 'Castles, armies and a hero: win the land in turns', () => setKingdoms(true)],
    ['preferans', 'Preferans', 'The card game for three, with the Sochi score', () => setPreferans(true)],
    ['trains', 'Trains', 'Lay the track, throw the switches, last long', () => setTrains(true)],
    ['builder', 'Builder', 'Your own island of cubes: dig, collect, build', () => setBuilder(true)],
    ['pizza', 'Pizza Driver', 'For children: drive and learn the road signs', () => setPizza(true)],
  ];
  const two = GAME_KINDS.map((k) => card(k.id, k.name, TWO_HINT[k.id], () => { setStart(k.id); setColour('any'); setQ(''); }));
  const solos = SOLO.map(([id, name, hint, open]) => card(id, name, hint, open));
  // The subfolders: every card by its id, and the groups that hold something.
  const cards = new Map<string, ReactElement>([...GAME_KINDS.map((k, i): [string, ReactElement] => [k.id, two[i]]), ...SOLO.map((x, i): [string, ReactElement] => [x[0], solos[i]])]);
  const groups = gameGroups([...cards.keys()]);
  const sign = (id: string) => <span key={id} className={`gmark g-${id}`}><Icon d={I[id as GameId]} size={24} stroke={1.9} /></span>;
  const count = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`;
  const waiting = (ids: string[]) => ids.reduce((n, id) => n + (counts[id] ?? 0), 0);
  const names: [string, string][] = [...GAME_KINDS.map((k): [string, string] => [k.id, k.name]), ...SOLO.map(([id, name]): [string, string] => [id, name])];
  const hits = only ? only.filter((id) => cards.has(id)) : find === undefined ? [] : names.filter(([, name]) => nameFound(name, find)).map(([id]) => id);
  // The search and Favorites show cards alone, without what else is on the page of Games.
  const cardsOnly = find !== undefined || !!only;
  const inSub = sub && sub !== ALL ? groups.find((g) => g.id === sub) : undefined;
  return (
    <div className="pagebody apps">
      {hits.length > 0 && <div className="gamegrid">{hits.map((id) => cards.get(id))}</div>}
      {!cardsOnly && <>
      {engine.config.fame && (
        <button className="rowbtn famerowbtn" name="app-fame" onClick={() => setHall(true)}>
          <span className="gmark" aria-hidden="true"><Icon d={G.cup} size={22} stroke={2} /></span>
          <span className="grow"><span className="rowtitle">Halls of fame</span><span className="small muted">The best results of every game, across GateCape</span></span>
        </button>
      )}
      {!sub && <div className="appfolders subfolders">
        {groups.map((g) => <SubFolder key={g.id} id={g.id} name={g.name} hint={waiting(g.ids) ? `${count(g.ids.length)}, ${waiting(g.ids)} looking for a player` : count(g.ids.length)} signs={g.ids.map(sign)} onOpen={() => onSub(g.id)} />)}
        <SubFolder id={ALL} name="All games" hint={count(cards.size)} signs={groups.slice(0, 4).map((g) => sign(g.ids[0]))} onOpen={() => onSub(ALL)} />
      </div>}
      {inSub && <div className="gamegrid">{inSub.ids.map((id) => cards.get(id))}</div>}
      {sub === ALL && <>
        <h3 className="sect">Games for two</h3>
        <div className="gamegrid">{two}</div>
        <h3 className="sect">Alone, or as a challenge</h3>
        <div className="gamegrid">{solos}</div>
      </>}
      <p className="small muted">Chess, Checkers and Reversi you play with one person, inside your chat with them. The other games you play alone, or you challenge a chat: a friend or a whole group plays the same game and the chat ranks the results. Moves and results are end-to-end encrypted like every message; the server sees no board, no move and no score{engine.config.fame ? ', unless you join the halls of fame: then it keeps your results under the name you chose, and the tables are public' : ''}.</p>
      </>}
      {err && <p className="error small">{err}</p>}
      {!cardsOnly && <>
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
      </>}
      {start && (
        <div className="backdrop top" onClick={() => setStart(null)}>
          <div className={`modal gamemodal gamedialog g-${start}`} onClick={(e) => e.stopPropagation()} data-gamestart={start}>
            <GameHead dialog game={start} title={`New game of ${gameName(start)}`} onClose={() => setStart(null)} />
            <div className="body">
              {seekOn && <><SeekPanel game={start} /><b className="seekhead">Or play with somebody you know</b></>}
              <div className="seg" role="radiogroup" aria-label="Your colour">
                {([['any', 'Random'], ['me', `I play ${colourName(start, firstColour(start))}`], ['them', `I play ${colourName(start, firstColour(start) === 'w' ? 'b' : 'w')}`]] as const).map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={colour === v} name={`colour-${v}`} className={colour === v ? 'on' : ''} onClick={() => setColour(v)}>{t}</button>)}
              </div>
              <p className="small muted">{start === 'salvo' ? 'Blue' : start === 'reversi' ? 'Dark' : 'White'} moves first. One game at a time with each person. Choose who you play with:</p>
              <input name="gamewho" placeholder="Search your chats" value={q} onChange={(e) => setQ(e.target.value)} />
              <ul className="convlist picklist">
                {people.map((c) => (
                  <li key={c.id} onClick={() => go(c)}>
                    <Avatar name={title(c)} src={photo(c)} size={40} />
                    <div className="meta"><div className="row"><span className="title"><span className="name">{title(c)}</span></span></div>{runningWith(c) && <div className="small muted" data-running={runningWith(c)!.game!.kind}>Your game of {gameName(runningWith(c)!.game!.kind)} is not finished: opens it</div>}</div>
                  </li>
                ))}
              </ul>
              {!people.length && <p className="small muted">No chat with one person yet. Start a chat first, or invite somebody with a link.</p>}
              {start !== 'salvo' && <button className="secondary" name="gameinvite" onClick={() => { setOutside(start); setStart(null); }}>Invite someone who is not on GateCape yet</button>}
            </div>
          </div>
        </div>
      )}
      {outside && <InlinePage.Provider value={false}><Invite game={outside} onClose={() => setOutside(null)} /></InlinePage.Provider>}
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
      {cellars && <Cellars onEditor={() => { setCellars(false); goTo({ to: 'boomedit' }); }} onClose={() => setCellars(false)} onChallenge={() => setDuelAsk({ game: 'cellars', opt: '' })} />}
      {crates && <Crates onClose={() => setCrates(false)} onChallenge={(opt) => setDuelAsk({ game: 'crates', opt })} />}
      {salvo && <Salvo onClose={() => setSalvo(false)} onChallenge={(opt) => setDuelAsk({ game: 'salvo', opt })} onFriend={() => { setSalvo(false); setStart('salvo'); setColour('any'); setQ(''); }} />}
      {buggies && <Buggies onClose={() => setBuggies(false)} onRace={(t) => setRaceAsk(t)} onSeek={seekOn ? (t) => setSeekIn({ game: 'buggies', opt: t }) : undefined} />}
      {ahoy && <Ahoy onClose={() => setAhoy(false)} onBattle={() => setRaceAsk('ahoy')} onSeek={seekOn ? () => setSeekIn({ game: 'ahoy' }) : undefined} />}
      {empires && <Empires onClose={() => setEmpires(false)} />}
      {kingdoms && <Kingdoms onClose={() => setKingdoms(false)} />}
      {preferans && <Preferans onClose={() => setPreferans(false)} onMatch={(size) => setRaceAsk(`preferans-${size}` as RaceTrack)} />}
      {trains && <Trains onClose={() => setTrains(false)} onChallenge={(opt) => setDuelAsk({ game: 'trains', opt })} />}
      {builder && <Builder onClose={() => setBuilder(false)} friends={{ load: () => import('./BuilderTogether'), title, photo }} />}
      {pizza && <Pizza onClose={() => setPizza(false)} />}
      {penguins && <Penguins onClose={() => setPenguins(false)} />}
      {fashion && <Fashion onClose={() => setFashion(false)} onChallenge={(opt) => setDuelAsk({ game: 'fashion', opt })} />}
      {bomber && <Bomber onClose={() => setBomber(false)} onMatch={() => setRaceAsk('bomber')} onSeek={seekOn ? () => setSeekIn({ game: 'bomber' }) : undefined} />}
      {volley && <Volley grown={engine.isAged(18)} onClose={() => setVolley(false)} onMatch={() => setRaceAsk('volley')} onSeek={seekOn ? () => setSeekIn({ game: 'volley' }) : undefined} />}
      {seekIn && <SeekWindow game={seekIn.game} opt={seekIn.opt} onClose={() => setSeekIn(null)} />}
      {raceAsk && <RacePicker track={raceAsk} title={title} photo={photo} onPick={raceIn} onOutside={liveGame(raceAsk) === 'preferans' ? undefined : () => { const g = liveGame(raceAsk) as LiveGame; setRaceAsk(null); setBuggies(false); setAhoy(false); setBomber(false); setVolley(false); setOutside(g); }} onClose={() => setRaceAsk(null)} />}
      {racePlay && <RacePlay msgId={racePlay} onClose={() => setRacePlay(null)} />}
      {rotors && <Rotors onClose={() => setRotors(false)} />}
      {pit && <Pit onClose={() => setPit(false)} onChallenge={() => setDuelAsk({ game: 'pit', opt: '' })} />}
      {coconuts && <Coconuts grown={engine.isAged(18)} onClose={() => setCoconuts(false)} onChallenge={(opt) => setDuelAsk({ game: 'coconuts', opt })} />}
      {homeGuard && <HomeGuard onClose={() => setHomeGuard(false)} onChallenge={() => setDuelAsk({ game: 'homeguard', opt: '' })} />}
      {hanoi && <Hanoi onClose={() => setHanoi(false)} onChallenge={(opt) => setDuelAsk({ game: 'hanoi', opt })} />}
      {duelAsk && <DuelPicker game={duelAsk.game} opt={duelAsk.opt} title={title} photo={photo} onPick={challenge} onClose={() => setDuelAsk(null)} />}
      {duelPlay && <DuelPlay msgId={duelPlay} onClose={() => setDuelPlay(null)} />}
      {duelOpen && <DuelTable msgId={duelOpen} title={title} onClose={() => setDuelOpen(null)} />}
      {hall && <Suspense fallback={null}><FameTable game="chess" onClose={() => setHall(false)} /></Suspense>}
      {board && <GameBoard msgId={board} onClose={() => setBoard(null)} />}
    </div>
  );
}
