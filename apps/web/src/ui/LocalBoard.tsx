// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useRef, useState } from 'react';
import { secureGet, secureSet } from '../lib/storage';
import { END_TEXT, endAfter, firstColour, gameName, legalNext, replay, thought, type Game, type GameKind } from '../lib/games';
import { chessMoves, chessParse, chessText, inCheck, type ChessMove } from '../lib/games/chess';
import { checkersMoves, checkersParse, checkersText } from '../lib/games/checkers';
import { reversiCount, reversiMoves, reversiParse, reversiText, type Reversi } from '../lib/games/reversi';
import { moveSheet, saveText } from '../lib/games/sheet';
import { OnBoard, PIECE_NAME, PromoPick, Taken, between, colourName, useBoardSound, useMoveAnim, useTaken } from './boardParts';
import { countPlay } from '../lib/plays';
import { G, GameHead, Lbl } from './GameKit';
import { RulesFirst } from './Rules';
import './games.css';

/**
 * Chess, Checkers or Reversi for two people at one device, for the public games pages: no account, no chat, nothing
 * sent. The rules are the same ones the games in a chat use (lib/games). The two sides are called 'first' (who
 * moves first: white, or dark in Reversi) and 'second'. The game is kept on this device and goes on after a reload.
 */
const FIRST = 'first', SECOND = 'second';
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A stored game, taken only if every move in it is legal in order; anything else starts a new game. */
function gameFrom(kind: GameKind, v: unknown): Game {
  const fresh: Game = { kind, white: FIRST, moves: [], spent: [] };
  const o = v as { moves?: unknown; gaveUp?: unknown; spent?: unknown } | undefined;
  if (!o || !Array.isArray(o.moves) || o.moves.length > 700) return fresh;
  const g: Game = { ...fresh };
  for (const t of o.moves) {
    if (typeof t !== 'string' || endAfter(g, SECOND) || !legalNext(g, t)) return fresh;
    g.moves = [...g.moves, t];
  }
  // Thinking times, one per move; a game kept before they were counted has zeros.
  const sp = Array.isArray(o.spent) && o.spent.length === g.moves.length && o.spent.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0) ? (o.spent as number[]) : null;
  g.spent = sp ?? g.moves.map(() => 0);
  g.over = endAfter(g, SECOND);
  if (!g.over && (o.gaveUp === FIRST || o.gaveUp === SECOND)) g.over = { why: 'resign', winner: o.gaveUp === FIRST ? SECOND : FIRST };
  return g;
}

export function LocalBoard({ kind, onClose }: { kind: GameKind; onClose: () => void }) {
  return <RulesFirst game={kind}>{() => <Table kind={kind} onClose={onClose} />}</RulesFirst>;
}
function Table({ kind, onClose }: { kind: GameKind; onClose: () => void }) {
  const [g, setG] = useState<Game | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [promo, setPromo] = useState<ChessMove[] | null>(null);
  const [ask, setAsk] = useState(false);
  const loaded = useRef(false);
  /** This game was counted as played (the first move can be taken back and made again). */
  const counted = useRef(false);
  // When the move that is being thought over began, as far as this visit saw it: only time with the board open counts.
  const [mark, setMark] = useState(() => Date.now());
  const key = `local-${kind}`;
  useEffect(() => {
    let live = true;
    secureGet<unknown>(key).catch(() => undefined).then((v) => { if (live) { loaded.current = true; setMark(Date.now()); setG(gameFrom(kind, v)); } });
    return () => { live = false; };
  }, [kind]);
  const keep = (n: Game) => {
    setSel([]); setPromo(null); setAsk(false); setG(n); setMark(Date.now());
    secureSet(key, { moves: n.moves, spent: n.spent, gaveUp: n.over?.why === 'resign' ? (n.over.winner === FIRST ? SECOND : FIRST) : undefined }).catch(() => {});
  };
  const pos = useMemo(() => (g ? replay(g.kind, g.moves) : null), [g?.moves.length, g?.kind]);
  useBoardSound(g);
  const boardRef = useRef<HTMLDivElement>(null);
  const ghosts = useMoveAnim(boardRef, g);
  const taken = useTaken(g, pos);
  if (!g || !pos) return null;
  const first = firstColour(kind), other = first === 'w' ? 'b' : 'w';
  const colourOf = (side: string) => (side === FIRST ? first : other);
  const turn: 'w' | 'b' = pos.s.turn;
  const side = turn === first ? FIRST : SECOND;
  const open = !g.over;
  const send = (text: string) => {
    if (!open || !legalNext(g, text)) return;
    const n: Game = { ...g, moves: [...g.moves, text], spent: [...(g.spent ?? g.moves.map(() => 0)), Math.max(0, Date.now() - mark)] };
    n.over = endAfter(n, SECOND);
    if (n.moves.length === 1 && !counted.current) { counted.current = true; countPlay(kind); }
    keep(n);
  };

  let targets = new Set<number>(), starts = new Set<number>(), turned = new Set<number>(), last: number[] = [], check = -1;
  const lastText = g.moves[g.moves.length - 1];
  if (pos.kind === 'chess') {
    const all = open ? chessMoves(pos.s) : [];
    starts = new Set(all.map((x) => x.from));
    if (sel.length) targets = new Set(all.filter((x) => x.from === sel[0]).map((x) => x.to));
    const lm = lastText ? chessParse(lastText) : null;
    if (lm) last = [lm.from, lm.to];
    if (!g.over || g.over.why === 'mate') { if (inCheck(pos.s)) check = pos.s.b.indexOf(pos.s.turn === 'w' ? 'K' : 'k'); }
  } else if (pos.kind === 'reversi') {
    targets = starts = new Set(open ? reversiMoves(pos.s) : []);
    const sq = lastText ? reversiParse(lastText) : null;
    if (sq !== null) {
      last = [sq];
      const before = replay(kind, g.moves.slice(0, -1)).s.b;
      turned = new Set(pos.s.b.map((p, i) => (before[i] && before[i] !== p ? i : -1)).filter((i) => i >= 0));
    }
  } else {
    const all = open ? checkersMoves(pos.s) : [];
    starts = new Set(all.map((x) => x[0]));
    const fit = all.filter((x) => sel.every((v, i) => x[i] === v));
    if (sel.length) targets = new Set(fit.map((x) => x[sel.length]).filter((v) => v !== undefined));
    last = lastText ? checkersParse(lastText) ?? [] : [];
  }
  const press = (sq: number) => {
    if (!open) return;
    if (pos.kind === 'chess') {
      if (sel.length && targets.has(sq)) {
        const ms = chessMoves(pos.s).filter((x) => x.from === sel[0] && x.to === sq);
        if (ms.length > 1) return setPromo(ms);
        return send(chessText(ms[0]));
      }
      setPromo(null);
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
  const count = pos.kind === 'reversi' ? reversiCount(pos.s as Reversi) : null;
  // Reversi: who has no move is skipped. Said in words, or the same colour moving twice looks like a fault.
  const skipped = pos.kind === 'reversi' && open && g.moves.length > 0 && replay(kind, g.moves.slice(0, -1)).s.turn === turn;
  const mustTake = pos.kind === 'checkers' && open && checkersMoves(pos.s).some((x) => Math.abs((x[1] >> 3) - (x[0] >> 3)) > 1 || x.length > 2 || pos.s.b.some((p, i) => p && i !== x[0] && between(x[0], x[1]).includes(i)));
  const name = (s: string) => cap(colourName(kind, colourOf(s)));
  let status: string;
  if (g.over) {
    const w = g.over.winner;
    if (g.over.why === 'count') status = w ? `${name(w)} won, ${Math.max(...count!)} to ${Math.min(...count!)}` : `Draw, ${count![0]} to ${count![1]}`;
    else if (!w) status = `Draw: ${END_TEXT[g.over.why].replace(/, a draw$/, '').replace(/^a draw /, '')}`;
    else status = `${name(w)} won by ${END_TEXT[g.over.why]}`;
  } else status = `${name(side)} to move`;
  const takeBack = () => keep({ kind, white: FIRST, moves: g.moves.slice(0, -1), spent: g.spent?.slice(0, -1) });
  const th = pos.kind === 'chess' ? thought(g) : null;
  const clockOf = (col: 'w' | 'b') => (th ? { ms: th[col], since: open && turn === col ? mark : undefined } : undefined);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal gside ${kind}`} onClick={(e) => e.stopPropagation()} data-gameboard={kind} data-turn={g.over ? 'over' : turn} data-moves={g.moves.length}>
        <GameHead game={kind} counted={false} title={gameName(kind)} about={<>Two people play at this device and take turns: {colourName(kind, first)} moves first. The game is kept on this device, so you can close the page and go on later. To play someone who is not next to you, play in a GateCape chat: every move travels as an end-to-end encrypted message.</>} onClose={onClose} />
        <div className="body">
          <div className="gamestatus" data-gamestatus>
            <span className={`pcdot ${g.over?.winner ? colourOf(g.over.winner) : turn}`} /> <b>{status}</b>
            {open && check >= 0 && <span> · Check</span>}
            {mustTake && <span> · A capture must be made</span>}
            {skipped && <span data-skipped> · {cap(colourName(kind, turn === 'w' ? 'b' : 'w'))} has no move</span>}
            <span className="gmove">Move {pos.kind === 'reversi' ? Math.min(g.moves.length + 1, 60) : Math.floor(g.moves.length / 2) + 1}</span>
          </div>
          {count && (
            <div className="revcount" data-count={`${count[0]}-${count[1]}`}>
              {(['b', 'w'] as const).map((col) => <span key={col}><span className={`pcdot ${col}`} /> {cap(colourName(kind, col))} <b>{count[col === 'b' ? 0 : 1]}</b></span>)}
            </div>
          )}
          {pos.kind !== 'reversi' && <Taken kind={kind} by="b" who="Black took" pieces={taken.b} plus={-taken.lead} clock={clockOf('b')} />}
          <div className="garea">
            <div ref={boardRef} className={`board ${kind}`} role="grid" aria-label={`${gameName(kind)} board`}>
            {Array.from({ length: 64 }, (_, sq) => {
              const p = pos.s.b[sq], dark = (((sq >> 3) + (sq & 7)) & 1) === 1;
              const cls = `sq ${dark ? 'dark' : 'light'}${sel.includes(sq) ? ' sel' : ''}${targets.has(sq) ? ' target' : ''}${last.includes(sq) ? ' last' : ''}${sq === check ? ' check' : ''}${open && starts.has(sq) ? ' can' : ''}`;
              const where = `${'abcdefgh'[sq & 7]}${8 - (sq >> 3)}`;
              const label = pos.kind === 'reversi' ? `${where}${p ? `, ${colourName('reversi', p as 'w' | 'b')} disc` : targets.has(sq) ? ', a disc can go here' : ''}`
                : pos.kind === 'chess' ? `${where}${p ? `, ${p === p.toUpperCase() ? 'white' : 'black'} ${PIECE_NAME[p.toLowerCase()]}` : ''}`
                : `${where}${p ? `, ${p.toLowerCase() === 'w' ? 'white' : 'black'} ${p === p.toUpperCase() ? 'king' : 'man'}` : ''}`;
              return (
                <button key={sq} type="button" className={cls} data-sq={sq} data-p={p || undefined} aria-label={label} onClick={() => press(sq)}>
                  {ghosts.has(sq) && <span key={`gone${ghosts.get(sq)!.tick}`} className="ghost" aria-hidden="true" style={{ animationDelay: `${ghosts.get(sq)!.delay}ms` }}><OnBoard kind={pos.kind} p={ghosts.get(sq)!.p} /></span>}
                  {p && pos.kind !== 'reversi' && <OnBoard kind={pos.kind} p={p} />}
                  {p && pos.kind === 'reversi' && <span key={`${p}${turned.has(sq) ? g.moves.length : ''}`} className={`disc ${p}${turned.has(sq) ? ' turned' : ''}`} />}
                </button>
              );
            })}
          </div>
            {promo && <PromoPick moves={promo} white={turn === 'w'} onPick={(x) => send(chessText(x))} onCancel={() => { setPromo(null); setSel([]); }} />}
          </div>
          {pos.kind !== 'reversi' && <Taken kind={kind} by="w" who="White took" pieces={taken.w} plus={taken.lead} clock={clockOf('w')} />}
          <div className="gameacts">
            {ask ? (
              <><button name="resignyes" className="danger" onClick={() => keep({ ...g, over: { why: 'resign', winner: side === FIRST ? SECOND : FIRST } })}>Yes, {colourName(kind, turn)} gives up</button><button className="secondary" onClick={() => setAsk(false)}>No</button></>
            ) : (
              <>
                <button name="lb-new" className={g.over ? undefined : 'secondary'} disabled={!g.moves.length && !g.over} onClick={() => { counted.current = false; keep({ kind, white: FIRST, moves: [], spent: [] }); }}><Lbl d={G.again}>New game</Lbl></button>
                <button name="lb-undo" className="secondary" disabled={!g.moves.length} onClick={takeBack}><Lbl d={G.undo}>Take back</Lbl></button>
                {g.over && pos.kind !== 'reversi' && g.moves.length > 0 && <button name="gamesheet" className="secondary" onClick={() => {
                  const day = new Date(), code = kind !== 'chess' ? '' : g.over!.winner ? (g.over!.winner === FIRST ? ' (1-0)' : ' (0-1)') : ' (1/2-1/2)';
                  saveText(`${kind}-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.txt`, moveSheet(g, { title: gameName(kind), white: 'White', black: 'Black', result: status + code, date: day }));
                }}><Lbl d={G.save}>Moves</Lbl></button>}
                {open && g.moves.length > 1 && <button name="resign" className="secondary" onClick={() => setAsk(true)}><Lbl d={G.flag}>Give up</Lbl></button>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
