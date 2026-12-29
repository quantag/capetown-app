// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { wonWith } from '../lib/coins';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fameWin } from '../lib/fame';
import { countPlayLater } from '../lib/plays';
import { createPortal } from 'react-dom';
import { engine, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { END_TEXT, firstColour, gameName, lastMover, replay, thought, toMove, type Game, type GameKind } from '../lib/games';
import { chessMoves, chessParse, chessText, inCheck, type ChessMove } from '../lib/games/chess';
import { checkersMoves, checkersParse, checkersText } from '../lib/games/checkers';
import { reversiCount, reversiMoves, reversiParse, reversiText, type Reversi } from '../lib/games/reversi';
import { moveSheet, saveText } from '../lib/games/sheet';
import { useEngine } from './App';
import { SalvoNet } from './SalvoNet';
import { OnBoard, PIECE_NAME, PromoPick, Taken, between, colourName, useBoardSound, useMoveAnim, useTaken } from './boardParts';
import { G, GameHead, Lbl } from './GameKit';
import { RulesFirst } from './Rules';
import { BoardTalk } from './BoardTalk';
import { I, Icon } from './icons';

export { colourName };

export const GAME_ICON: Record<GameKind, keyof typeof I> = { chess: 'chess', checkers: 'checkers', reversi: 'reversi', salvo: 'salvo' };

/** What the game is waiting for, in words, for the person looking at it. */
export function gameStatus(g: Game, convUserIds: string[]): string {
  const me = engine.me!.id, black = convUserIds.find((u) => u !== g.white) ?? '';
  const other = convUserIds.find((u) => u !== me) ?? '';
  if (g.over) {
    if (g.over.why === 'count') {
      // Reversi counted out: the discs of the winner first, or mine first in a draw.
      const [dark, light] = reversiCount(replay('reversi', g.moves).s as Reversi);
      if (!g.over.winner) return `Draw, ${dark} to ${light}`;
      const hi = Math.max(dark, light), lo = Math.min(dark, light);
      return g.over.winner === me ? `You won, ${hi} to ${lo}` : `${engine.nameOf(g.over.winner)} won, ${hi} to ${lo}`;
    }
    // Not a result: the game was closed, and nobody won or lost it.
    if (g.over.why === 'double') return 'Closed: you both started a game at the same moment, and the other one counts';
    if (g.over.why === 'left') return g.moves.length ? 'Called off: no move for a long time' : 'Called off before the first move';
    const how = END_TEXT[g.over.why];
    if (!g.over.winner) return `Draw: ${how.replace(/, a draw$/, '').replace(/^a draw /, '')}`;
    return g.over.winner === me ? `You won by ${how}` : `${engine.nameOf(g.over.winner)} won by ${how}`;
  }
  if (g.offer) return g.offer === me ? 'You offered a draw' : `${engine.nameOf(g.offer)} offers a draw`;
  return toMove(g, black) === me ? 'Your move' : `Waiting for ${engine.nameOf(other)}`;
}

/** The card of a game inside the chat. */
export function GameCard({ m }: { m: Message }) {
  const [open, setOpen] = useState(false);
  const c = engine.conversations.get(m.conv);
  const g = m.game!;
  // A game I won counts in the game's hall of fame, if I am in it (lib/fame.ts).
  const won = !!g.over?.winner && g.over.winner === engine.me?.id;
  useEffect(() => { if (won) { fameWin(g.kind, m.id, g.moves.length); void wonWith(g.kind, m.id, g.moves.length, g.touched ?? 0); } }, [won, g.kind, m.id, g.moves.length]);
  return (
    <div className="card2 game" data-game={g.kind} data-moves={g.moves.length} data-over={g.over ? g.over.why : undefined}>
      <span className={`cardicon gmark g-${g.kind}`}><Icon d={I[GAME_ICON[g.kind]]} size={24} stroke={1.9} /></span>
      <div>
        <b>{gameName(g.kind)}</b>
        <div className="muted small" data-gamestatus>{c ? gameStatus(g, c.userIds) : ''}</div>
        <button name="gameopen" className="link" onClick={() => setOpen(true)}>{g.kind === 'salvo' ? (g.over ? 'Show the battle' : 'Open the battle') : g.over ? 'Show the board' : 'Open the board'}</button>
      </div>
      {open && createPortal(<GameBoard msgId={m.id} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

/** The window of a game in a chat: the board, or for Salvo the battle. */
export function GameBoard({ msgId, onClose }: { msgId: string; onClose: () => void }) {
  const [kind, setKind] = useState<GameKind | null>(() => engine.games.find((x) => x.id === msgId)?.kind ?? null);
  useEffect(() => { if (!kind) getMessage<Message>(msgId).then((x) => setKind(x?.game?.kind ?? null)).catch(() => {}); }, [msgId]);
  if (!kind) return null;
  return kind === 'salvo' ? <SalvoNet msgId={msgId} onClose={onClose} /> : <RulesFirst game={kind}>{() => <Board msgId={msgId} onClose={onClose} />}</RulesFirst>;
}
function Board({ msgId, onClose }: { msgId: string; onClose: () => void }) {
  const version = useEngine();
  const [m, setM] = useState<Message | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [promo, setPromo] = useState<ChessMove[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [askDrop, setAskDrop] = useState(false);
  useEffect(() => { getMessage<Message>(msgId).then((x) => setM(x ?? null)).catch(() => setM(null)); }, [msgId, version]);
  useEffect(() => { engine.gameNudge(msgId).catch(() => {}); }, [msgId]);
  // The board is part of the app itself, but the styles of the games are not (ui/gameWindows.tsx): a phone held sideways needs them.
  useEffect(() => { void import('./games.css').catch(() => {}); }, []);
  const g = m?.game;
  const pos = useMemo(() => (g ? replay(g.kind, g.moves) : null), [g?.kind, g?.moves.length]);
  useEffect(() => { setSel([]); setPromo(null); }, [g?.moves.length]);
  useBoardSound(g, engine.me?.id);
  const boardRef = useRef<HTMLDivElement>(null);
  const ghosts = useMoveAnim(boardRef, g);
  const taken = useTaken(g, pos);
  const c = m ? engine.conversations.get(m.conv) : undefined;
  if (!m || !g || !pos || !c) return null;
  const me = engine.me!.id, black = c.userIds.find((u) => u !== g.white) ?? '', other = c.userIds.find((u) => u !== me) ?? '';
  const first = firstColour(g.kind);
  const myColour: 'w' | 'b' = g.white === me ? first : first === 'w' ? 'b' : 'w';
  const myTurn = !g.over && toMove(g, black) === me;
  const send = (text: string) => { setSel([]); setPromo(null); setErr(null); engine.gameMove(msgId, text).then(() => { if (!g.moves.length) countPlayLater(g.kind); }).catch((e) => setErr(e.message)); };
  const act = (a: 'resign' | 'offer' | 'accept' | 'decline' | 'drop') => { setErr(null); engine.gameAct(msgId, a).catch((e) => setErr(e.message)); };

  // Which squares can be pressed next, and what the last move was.
  let targets = new Set<number>(), starts = new Set<number>(), turned = new Set<number>(), last: number[] = [], check = -1;
  const lastText = g.moves[g.moves.length - 1];
  if (pos.kind === 'chess') {
    const all = myTurn ? chessMoves(pos.s) : [];
    starts = new Set(all.map((x) => x.from));
    if (sel.length) targets = new Set(all.filter((x) => x.from === sel[0]).map((x) => x.to));
    const lm = lastText ? chessParse(lastText) : null;
    if (lm) last = [lm.from, lm.to];
    if (!g.over || g.over.why === 'mate') { if (inCheck(pos.s)) check = pos.s.b.indexOf(pos.s.turn === 'w' ? 'K' : 'k'); }
  } else if (pos.kind === 'reversi') {
    // One press puts a disc down: every square that can be played is marked.
    targets = starts = new Set(myTurn ? reversiMoves(pos.s) : []);
    const sq = lastText ? reversiParse(lastText) : null;
    if (sq !== null) {
      last = [sq];
      const before = replay(g.kind, g.moves.slice(0, -1)).s.b;
      turned = new Set(pos.s.b.map((p, i) => (before[i] && before[i] !== p ? i : -1)).filter((i) => i >= 0));
    }
  } else {
    const all = myTurn ? checkersMoves(pos.s) : [];
    starts = new Set(all.map((x) => x[0]));
    const fit = all.filter((x) => sel.every((v, i) => x[i] === v));
    if (sel.length) targets = new Set(fit.map((x) => x[sel.length]).filter((v) => v !== undefined));
    last = lastText ? checkersParse(lastText) ?? [] : [];
  }
  const press = (sq: number) => {
    if (!myTurn) return;
    if (pos.kind === 'chess') {
      if (sel.length && targets.has(sq)) {
        const ms = chessMoves(pos.s).filter((x) => x.from === sel[0] && x.to === sq);
        if (ms.length > 1) return setPromo(ms);
        return send(chessText(ms[0]));
      }
      return setSel(starts.has(sq) && sel[0] !== sq ? [sq] : []);
    }
    if (pos.kind === 'reversi') { if (targets.has(sq)) send(reversiText(sq)); return; }
    if (sel.length && targets.has(sq)) {
      const path = [...sel, sq];
      const full = checkersMoves(pos.s).find((x) => x.length === path.length && x.every((v, i) => v === path[i]));
      return full ? send(checkersText(full)) : setSel(path);
    }
    setSel(starts.has(sq) && sel[0] !== sq ? [sq] : []);
  };
  const flip = myColour === 'b' && pos.kind !== 'reversi';
  const canDrop = engine.canDropGame(m);
  // Chess: how long each side has thought. The clock of the side to move runs.
  const th = pos.kind === 'chess' ? thought(g) : null;
  const clockOf = (col: 'w' | 'b') => (th ? { ms: th[col], since: !g.over && pos.s.turn === col ? g.last ?? g.t ?? m.at : undefined } : undefined);
  const count = pos.kind === 'reversi' ? reversiCount(pos.s) : null;
  // Reversi: who has no move is skipped. Said in words, or the same person moving twice looks like a fault.
  const skipped = pos.kind === 'reversi' && !g.over && g.moves.length > 0 && lastMover(g, black) === toMove(g, black);
  const cells = Array.from({ length: 64 }, (_, d) => (flip ? 63 - d : d));
  const mustTake = pos.kind === 'checkers' && myTurn && checkersMoves(pos.s).some((x) => Math.abs((x[1] >> 3) - (x[0] >> 3)) > 1 || x.length > 2 || pos.s.b.some((p, i) => p && i !== x[0] && between(x[0], x[1]).includes(i)));
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal gside ${g.kind}`} onClick={(e) => e.stopPropagation()} data-gameboard={g.kind} data-turn={g.over ? 'over' : myTurn ? 'mine' : 'theirs'}>
        <GameHead game={g.kind} counted={false} title={`${gameName(g.kind)} with ${engine.nameOf(other)}`} about={<>You play in your chat with {engine.nameOf(other)}: every move is an end-to-end encrypted message, checked against the rules on both devices. The server sees no board and no move. While you are both at the board you can write and talk to each other right here; that chat is not kept.</>} onClose={onClose} />
        <div className="body">
          <div className="gamestatus" data-gamestatus>
            <span className={`pcdot ${myColour}`} /> You play {colourName(g.kind, myColour)}. <b>{gameStatus(g, c.userIds)}</b>
            {!g.over && check >= 0 && <span> · Check</span>}
            {mustTake && <span> · You must capture</span>}
            <span className="gmove">Move {pos.kind === 'reversi' ? Math.min(g.moves.length + 1, 60) : Math.floor(g.moves.length / 2) + 1}</span>
            {skipped && <span data-skipped> · {myTurn ? `${engine.nameOf(other)} has no move, you go again` : 'You have no move'}</span>}
          </div>
          {count && (
            <div className="revcount" data-count={`${count[0]}-${count[1]}`}>
              {(['b', 'w'] as const).map((col) => <span key={col}><span className={`pcdot ${col}`} /> {col === myColour ? 'You' : engine.nameOf(other)} <b>{count[col === 'b' ? 0 : 1]}</b></span>)}
            </div>
          )}
          {pos.kind !== 'reversi' && <Taken kind={g.kind} by={myColour === 'w' ? 'b' : 'w'} who={`${engine.nameOf(other)} took`} pieces={taken[myColour === 'w' ? 'b' : 'w']} plus={myColour === 'w' ? -taken.lead : taken.lead} clock={clockOf(myColour === 'w' ? 'b' : 'w')} />}
          <div className="garea">
            <div ref={boardRef} className={`board ${g.kind}`} role="grid" aria-label={`${gameName(g.kind)} board`}>
            {cells.map((sq) => {
              const p = pos.s.b[sq], dark = (((sq >> 3) + (sq & 7)) & 1) === 1;
              const cls = `sq ${dark ? 'dark' : 'light'}${sel.includes(sq) ? ' sel' : ''}${targets.has(sq) ? ' target' : ''}${last.includes(sq) ? ' last' : ''}${sq === check ? ' check' : ''}${myTurn && starts.has(sq) ? ' can' : ''}`;
              const label = pos.kind === 'reversi' ? `${'abcdefgh'[sq & 7]}${8 - (sq >> 3)}${p ? `, ${colourName('reversi', p as 'w' | 'b')} disc` : targets.has(sq) ? ', you can play here' : ''}` : `${'abcdefgh'[sq & 7]}${8 - (sq >> 3)}${p ? `, ${p === p.toUpperCase() === (pos.kind === 'chess') || (pos.kind === 'checkers' && p.toLowerCase() === 'w') ? 'white' : 'black'} ${pos.kind === 'chess' ? PIECE_NAME[p.toLowerCase()] : p === p.toUpperCase() ? 'king' : 'man'}` : ''}`;
              return (
                <button key={sq} type="button" className={cls} data-sq={sq} data-p={p || undefined} aria-label={label} onClick={() => press(sq)}>
                  {ghosts.has(sq) && <span key={`gone${ghosts.get(sq)!.tick}`} className="ghost" aria-hidden="true" style={{ animationDelay: `${ghosts.get(sq)!.delay}ms` }}><OnBoard kind={pos.kind} p={ghosts.get(sq)!.p} /></span>}
                  {p && pos.kind !== 'reversi' && <OnBoard kind={pos.kind} p={p} />}
                  {p && pos.kind === 'reversi' && <span key={`${p}${turned.has(sq) ? g.moves.length : ''}`} className={`disc ${p}${turned.has(sq) ? ' turned' : ''}`} />}
                </button>
              );
            })}
          </div>
            {promo && <PromoPick moves={promo} white={myColour === 'w'} onPick={(x) => send(chessText(x))} onCancel={() => { setPromo(null); setSel([]); }} />}
          </div>
          {pos.kind !== 'reversi' && <Taken kind={g.kind} by={myColour} who="You took" pieces={taken[myColour]} plus={myColour === 'w' ? taken.lead : -taken.lead} clock={clockOf(myColour)} />}
          {err && <p className="error small">{err}</p>}
          {!g.over && (
            <div className="gameacts">
              {g.offer && g.offer !== me ? (
                <><button name="drawaccept" onClick={() => act('accept')}>Accept the draw</button><button name="drawdecline" className="secondary" onClick={() => act('decline')}>Decline</button></>
              ) : !g.offer && g.moves.length > 1 ? <button name="drawoffer" className="secondary" onClick={() => act('offer')}>Offer a draw</button> : null}
              {askDrop ? <><button name="dropyes" onClick={() => { setAskDrop(false); act('drop'); }}>Yes, call it off</button><button className="secondary" onClick={() => setAskDrop(false)}>No</button></>
                : ask ? <><button name="resignyes" className="danger" onClick={() => { setAsk(false); act('resign'); }}>Yes, give up</button><button className="secondary" onClick={() => setAsk(false)}>No</button></>
                : <>{canDrop && <button name="gamedrop" className="secondary" onClick={() => setAskDrop(true)}>Call off the game</button>}{g.moves.length > 0 && <button name="resign" className="link danger" onClick={() => setAsk(true)}>Give up</button>}</>}
            </div>
          )}
          {g.over && pos.kind !== 'reversi' && g.moves.length > 0 && (
            <div className="gameacts">
              <button name="gamesheet" className="secondary" onClick={() => {
                // On paper "You" says nothing: everybody is written by name.
                const called = (u: string) => (u === me ? engine.me!.name || 'Me' : engine.nameOf(u));
                const names = { w: called(g.white), b: called(black) };
                const how = g.over!.winner ? `${called(g.over!.winner)} won by ${END_TEXT[g.over!.why]}` : gameStatus(g, c.userIds);
                const code = g.kind !== 'chess' ? '' : g.over!.winner ? (g.over!.winner === g.white ? ' (1-0)' : ' (0-1)') : g.over!.why === 'double' || g.over!.why === 'left' ? '' : ' (1/2-1/2)';
                const day = new Date(m.at);
                saveText(`${g.kind}-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.txt`, moveSheet(g, { title: gameName(g.kind), white: names.w, black: names.b, result: how + code, date: day }));
              }}><Lbl d={G.save}>Download the moves</Lbl></button>
            </div>
          )}
          <BoardTalk c={c} msgId={msgId} over={!!g.over} where="at the board" />
          {!g.over && canDrop && (
            <p className="small muted gnote" data-dropnote>{g.moves.length ? `${engine.nameOf(other)} has not moved for three days. You can call the game off: nobody wins, and you can start a new one.` : 'Nobody has moved yet. You can call the game off, and nobody wins or loses.'}</p>
          )}
        </div>
      </div>
    </div>
  );
}
