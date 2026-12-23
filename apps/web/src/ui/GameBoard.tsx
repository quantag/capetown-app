// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { engine, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { END_TEXT, firstColour, gameName, lastMover, replay, toMove, type Game, type GameKind } from '../lib/games';
import { chessMoves, chessParse, chessText, inCheck, type ChessMove } from '../lib/games/chess';
import { checkersMoves, checkersParse, checkersText } from '../lib/games/checkers';
import { reversiCount, reversiMoves, reversiParse, reversiText, type Reversi } from '../lib/games/reversi';
import { useEngine } from './App';
import { GameHead } from './GameKit';
import { I, Icon } from './icons';

/**
 * Chess pieces are our own drawings (plain shapes on a 40 by 40 grid), the same on every device, filled in our two
 * colours; checkers and reversi pieces are CSS discs.
 */
const BASE = <path d="M9.500 35.500h21v-3.200a1.500 1.500 0 0 0-1.500-1.500h-18a1.500 1.500 0 0 0-1.500 1.500z" />;
const SHAPE: Record<string, React.ReactNode> = {
  p: <><path d="M14 30.800c.3-6.300 3-8.800 4-12.300h4c1 3.500 3.700 6 4 12.300z" /><circle cx="20" cy="13" r="5.300" />{BASE}</>,
  r: <><path d="M11.500 7h4v3.200h2.800V7h3.400v3.200h2.800V7h4v7.500l-3 2.800v9.200l2.500 4.300h-16l2.500-4.300v-9.200l-3-2.800z" />{BASE}</>,
  b: <><path d="M20 7c4.300 3.900 6.300 7.400 6.300 10.300 0 2.600-1.500 4.400-2.800 5.400l2 8.100h-11l2-8.100c-1.300-1-2.800-2.800-2.800-5.400C13.700 14.400 15.700 10.900 20 7z" /><circle cx="20" cy="5.200" r="2.100" /><path d="M22 11.500l-3.600 5.400" fill="none" />{BASE}</>,
  n: <><path d="M12.500 30.800c-.2-7.200 1.800-10.400 5.700-13.300l-4.900 1.200-2.100-3 6.600-6.900 1.300-4 2.700 3.400c5.300 2 8 6.900 8 13.600v9z" /><circle cx="18.300" cy="11.800" r="1" />{BASE}</>,
  q: <><path d="M9 11.500l4.200 13.300-.9 6h15.400l-.9-6L31 11.500l-5.300 6.600L24 8.500l-4 8.700-4-8.700-1.700 9.600z" /><circle cx="9" cy="10.300" r="2" /><circle cx="15.800" cy="7.300" r="2" /><circle cx="24.200" cy="7.300" r="2" /><circle cx="31" cy="10.300" r="2" />{BASE}</>,
  k: <><path d="M20 3.500v7.200M17 6.500h6" fill="none" /><path d="M12.700 30.800c-3.300-5.600-5-10.300-1.700-13.500 3-2.900 7.100-1.200 9 2 1.900-3.200 6-4.900 9-2 3.300 3.200 1.600 7.900-1.700 13.500z" />{BASE}</>,
};
/** One chess piece: `p` is its letter (k q r b n p), `white` its colour. */
function Piece({ p, white }: { p: string; white: boolean }) {
  return <svg className={`pc ${white ? 'w' : 'b'}`} viewBox="0 0 40 40" aria-hidden="true">{SHAPE[p]}</svg>;
}
const PIECE_NAME: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
export const GAME_ICON: Record<GameKind, keyof typeof I> = { chess: 'chess', checkers: 'checkers', reversi: 'reversi' };
/** What the two colours are called in a game: Reversi has dark and light discs, and dark moves first. */
export const colourName = (k: GameKind, c: 'w' | 'b') => (k === 'reversi' ? (c === 'b' ? 'dark' : 'light') : c === 'w' ? 'white' : 'black');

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
  return (
    <div className="card2 game" data-game={g.kind} data-moves={g.moves.length} data-over={g.over ? g.over.why : undefined}>
      <span className={`cardicon gmark g-${g.kind}`}><Icon d={I[GAME_ICON[g.kind]]} size={24} stroke={1.9} /></span>
      <div>
        <b>{gameName(g.kind)}</b>
        <div className="muted small" data-gamestatus>{c ? gameStatus(g, c.userIds) : ''}</div>
        <button name="gameopen" className="link" onClick={() => setOpen(true)}>{g.over ? 'Show the board' : 'Open the board'}</button>
      </div>
      {open && createPortal(<GameBoard msgId={m.id} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

export function GameBoard({ msgId, onClose }: { msgId: string; onClose: () => void }) {
  const version = useEngine();
  const [m, setM] = useState<Message | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [promo, setPromo] = useState<ChessMove[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  useEffect(() => { getMessage<Message>(msgId).then((x) => setM(x ?? null)).catch(() => setM(null)); }, [msgId, version]);
  useEffect(() => { engine.gameNudge(msgId).catch(() => {}); }, [msgId]);
  const g = m?.game;
  const pos = useMemo(() => (g ? replay(g.kind, g.moves) : null), [g?.kind, g?.moves.length]);
  useEffect(() => { setSel([]); setPromo(null); }, [g?.moves.length]);
  const c = m ? engine.conversations.get(m.conv) : undefined;
  if (!m || !g || !pos || !c) return null;
  const me = engine.me!.id, black = c.userIds.find((u) => u !== g.white) ?? '', other = c.userIds.find((u) => u !== me) ?? '';
  const first = firstColour(g.kind);
  const myColour: 'w' | 'b' = g.white === me ? first : first === 'w' ? 'b' : 'w';
  const myTurn = !g.over && toMove(g, black) === me;
  const send = (text: string) => { setSel([]); setPromo(null); setErr(null); engine.gameMove(msgId, text).catch((e) => setErr(e.message)); };
  const act = (a: 'resign' | 'offer' | 'accept' | 'decline') => { setErr(null); engine.gameAct(msgId, a).catch((e) => setErr(e.message)); };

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
  const count = pos.kind === 'reversi' ? reversiCount(pos.s) : null;
  // Reversi: who has no move is skipped. Said in words, or the same person moving twice looks like a fault.
  const skipped = pos.kind === 'reversi' && !g.over && g.moves.length > 0 && lastMover(g, black) === toMove(g, black);
  const cells = Array.from({ length: 64 }, (_, d) => (flip ? 63 - d : d));
  const mustTake = pos.kind === 'checkers' && myTurn && checkersMoves(pos.s).some((x) => Math.abs((x[1] >> 3) - (x[0] >> 3)) > 1 || x.length > 2 || pos.s.b.some((p, i) => p && i !== x[0] && between(x[0], x[1]).includes(i)));
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal ${g.kind}`} onClick={(e) => e.stopPropagation()} data-gameboard={g.kind} data-turn={g.over ? 'over' : myTurn ? 'mine' : 'theirs'}>
        <GameHead game={g.kind} title={`${gameName(g.kind)} with ${engine.nameOf(other)}`} about={<>You play in your chat with {engine.nameOf(other)}: every move is an end-to-end encrypted message, checked against the rules on both devices. The server sees no board and no move.</>} onClose={onClose} />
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
          <div className="garea"><div className={`board ${g.kind}`} role="grid" aria-label={`${gameName(g.kind)} board`}>
            {cells.map((sq) => {
              const p = pos.s.b[sq], dark = (((sq >> 3) + (sq & 7)) & 1) === 1;
              const cls = `sq ${dark ? 'dark' : 'light'}${sel.includes(sq) ? ' sel' : ''}${targets.has(sq) ? ' target' : ''}${last.includes(sq) ? ' last' : ''}${sq === check ? ' check' : ''}${myTurn && starts.has(sq) ? ' can' : ''}`;
              const label = pos.kind === 'reversi' ? `${'abcdefgh'[sq & 7]}${8 - (sq >> 3)}${p ? `, ${colourName('reversi', p as 'w' | 'b')} disc` : targets.has(sq) ? ', you can play here' : ''}` : `${'abcdefgh'[sq & 7]}${8 - (sq >> 3)}${p ? `, ${p === p.toUpperCase() === (pos.kind === 'chess') || (pos.kind === 'checkers' && p.toLowerCase() === 'w') ? 'white' : 'black'} ${pos.kind === 'chess' ? PIECE_NAME[p.toLowerCase()] : p === p.toUpperCase() ? 'king' : 'man'}` : ''}`;
              return (
                <button key={sq} type="button" className={cls} data-sq={sq} data-p={p || undefined} aria-label={label} onClick={() => press(sq)}>
                  {p && pos.kind === 'chess' && <Piece p={p.toLowerCase()} white={p === p.toUpperCase()} />}
                  {p && pos.kind === 'checkers' && <span className={`disc ${p.toLowerCase()}${p === p.toUpperCase() ? ' king' : ''}`} />}
                  {p && pos.kind === 'reversi' && <span key={`${p}${turned.has(sq) ? g.moves.length : ''}`} className={`disc ${p}${turned.has(sq) ? ' turned' : ''}`} />}
                </button>
              );
            })}
          </div></div>
          {promo && (
            <div className="promo" data-promo>
              <span className="muted small">Promote the pawn to</span>
              {promo.map((x) => <button key={x.promo} name={`promo-${x.promo}`} className="secondary" onClick={() => send(chessText(x))}><Piece p={x.promo!} white={myColour === 'w'} /> {PIECE_NAME[x.promo!]}</button>)}
            </div>
          )}
          {err && <p className="error small">{err}</p>}
          {!g.over && (
            <div className="gameacts">
              {g.offer && g.offer !== me ? (
                <><button name="drawaccept" onClick={() => act('accept')}>Accept the draw</button><button name="drawdecline" className="secondary" onClick={() => act('decline')}>Decline</button></>
              ) : !g.offer && g.moves.length > 1 ? <button name="drawoffer" className="secondary" onClick={() => act('offer')}>Offer a draw</button> : null}
              {ask ? <><button name="resignyes" className="danger" onClick={() => { setAsk(false); act('resign'); }}>Yes, give up</button><button className="secondary" onClick={() => setAsk(false)}>No</button></>
                : <button name="resign" className="link danger" onClick={() => setAsk(true)}>Give up</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
/** Squares strictly between two squares of one diagonal. */
function between(a: number, b: number): number[] {
  const dr = Math.sign((b >> 3) - (a >> 3)), dc = Math.sign((b & 7) - (a & 7)), out: number[] = [];
  for (let q = a + dr * 8 + dc; q !== b && q >= 0 && q < 64; q += dr * 8 + dc) out.push(q);
  return out;
}
