// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { LIVE_FRESH, LIVE_MAX_MEMBERS, duelName, keepRun, liveText, loadRun, optName, ranking, resultText, type Duel, type DuelGameId, type DuelRun } from '../lib/games/duel';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Blocks } from './Blocks';
import { Coconuts } from './Coconuts';
import { HomeGuard } from './HomeGuard';
import { Hanoi } from './Hanoi';
import { Pit } from './Pit';
import { Bricks } from './Bricks';
import { Claim } from './Claim';
import { Doubles } from './Doubles';
import { Fives } from './Fives';
import { G, GameHead, Lbl } from './GameKit';
import { I, Icon } from './icons';
import { Maze } from './Maze';
import { Mines } from './Mines';
import { Python } from './Python';
import { Rooftops } from './Rooftops';
import { Cellars } from './Cellars';
import { Crates } from './Crates';
import { Salvo } from './Salvo';
import { SkyGuard } from './SkyGuard';
import { Solitaire } from './Solitaire';
import { Sudoku } from './Sudoku';

const ICON: Record<DuelGameId, React.ReactNode> = { doubles: I.doubles, mines: I.mines, bricks: I.bricks, sudoku: I.sudoku, maze: I.maze, blocks: I.blocks, claim: I.claim, skyguard: I.skyguard, fives: I.fives, solitaire: I.solitaire, python: I.python, rooftops: I.rooftops, cellars: I.cellars, crates: I.crates, salvo: I.salvo, pit: I.pit, coconuts: I.coconuts, hanoi: I.hanoi, homeguard: I.homeguard };
/** The card lists this many results; my own is always among them. */
const SHOWN = 8;

/** Where I stand in a challenge, in a few words. */
export function duelStatus(d: Duel): string {
  const me = engine.me!.id, rows = ranking(d), mine = rows.find((r) => r.user === me);
  if (!mine) return rows.length ? `${rows.length === 1 ? '1 person has' : `${rows.length} people have`} played. Your turn` : 'Nobody has played yet';
  return `You: ${resultText(d.game, mine.r)}, place ${mine.place} of ${rows.length}`;
}

/** Who is playing this challenge right now (not me, and only while their last sign is fresh), furthest first. */
function useLive(id: string, d: Duel): { user: string; v: number }[] {
  useEngine();
  const [, tick] = useState(0);
  const of = engine.duelLive.get(id);
  const now = Date.now();
  const rows = Object.entries(of ?? {}).filter(([u, l]) => !d.scores[u] && now - l.at < LIVE_FRESH).map(([user, l]) => ({ user, v: l.v })).sort((a, b) => b.v - a.v);
  // A player who stops sending drops off the list by time alone, so the list looks again while anyone is on it.
  useEffect(() => { if (!rows.length) return; const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t); }, [rows.length > 0]);
  return rows;
}

/** The people playing right now, with how far they are. */
function LiveRows({ id, d }: { id: string; d: Duel }) {
  const rows = useLive(id, d);
  if (!rows.length) return null;
  return (
    <ul className="duelrank duellive" data-duellive aria-label="Playing now">
      {rows.slice(0, SHOWN).map((r) => (
        <li key={r.user} data-live={r.v}><span className="place"><i className="livedot" /></span><span className="who">{engine.nameOf(r.user)} is playing</span><span className="res">{liveText(d.game, r.v)}</span></li>
      ))}
    </ul>
  );
}

/** A strip over a running challenge game: the best result so far and who else is playing right now. */
function LiveBar({ id }: { id: string }) {
  const version = useEngine();
  const [m, setM] = useState<Message | null>(null);
  useEffect(() => { getMessage<Message>(id).then((x) => setM(x ?? null)).catch(() => {}); }, [id, version]);
  const d = m?.duel;
  const rows = useLive(id, d ?? { game: 'doubles', opt: '', seed: '', scores: {} });
  if (!d) return null;
  const top = ranking(d)[0];
  const c = engine.conversations.get(m!.conv);
  // Said once, where it matters: others are playing and see nothing of me, because of my own setting.
  const hidden = rows.length > 0 && !!c && !engine.duelLiveAllowed(c) && c.userIds.length <= LIVE_MAX_MEMBERS;
  if (!rows.length && !top) return null;
  return (
    <div className="duelbar" data-duelbar role="status">
      {top && <span>Best so far: <b>{top.user === engine.me!.id ? 'You' : engine.nameOf(top.user)} {resultText(d.game, top.r)}</b></span>}
      {rows.slice(0, 3).map((r) => <span key={r.user} data-live={r.v}><i className="livedot" />{engine.nameOf(r.user)} <b>{liveText(d.game, r.v)}</b></span>)}
      {hidden && <span className="muted" data-livehidden>They do not see you play: your online status is hidden</span>}
    </div>
  );
}

/** The results of a challenge, best first. */
export function DuelRank({ d, all }: { d: Duel; all?: boolean }) {
  const me = engine.me!.id, rows = ranking(d);
  if (!rows.length) return null;
  let shown = all ? rows : rows.slice(0, SHOWN);
  const mine = rows.find((r) => r.user === me);
  if (mine && !shown.includes(mine)) shown = [...shown.slice(0, SHOWN - 1), mine];
  return (
    <>
      <ol className="duelrank" data-duelrank>
        {shown.map((r) => (
          <li key={r.user} className={r.user === me ? 'me' : ''} data-place={r.place} data-me={r.user === me ? '1' : undefined}>
            <span className="place">{r.place}</span>
            <span className="who">{r.user === me ? 'You' : engine.nameOf(r.user)}</span>
            <span className="res">{resultText(d.game, r.r)}</span>
          </li>
        ))}
      </ol>
      {rows.length > shown.length && <div className="small muted">and {rows.length - shown.length} more</div>}
    </>
  );
}

/** The card of a challenge inside the chat. */
export function DuelCard({ m }: { m: Message }) {
  const [open, setOpen] = useState(false);
  const d = m.duel!, c = engine.conversations.get(m.conv);
  const me = engine.me!.id, mine = d.scores[me], opt = optName(d.game, d.opt);
  // A result that did not get out (no connection when the game ended) goes out when the card is on screen.
  useEffect(() => { if (d.unsent) engine.duelNudge(m.id).catch(() => {}); }, [m.id, d.unsent]);
  const group = !!c && c.kind !== 'direct';
  return (
    <div className="card2 duel" data-duel={d.game} data-scores={Object.keys(d.scores).length} data-mine={mine ? '1' : '0'}>
      <span className={`cardicon gmark g-${d.game}`}><Icon d={ICON[d.game]} size={24} stroke={1.9} /></span>
      <div className="duelbody">
        <b>{duelName(d.game)} challenge{opt ? ` · ${opt}` : ''}</b>
        <div className="muted small">{m.mine ? (group ? 'You challenge this group.' : 'Your challenge.') : `${engine.nameOf(m.from)} challenges you.`} The same game for everyone, one try each.</div>
        <DuelRank d={d} />
        <LiveRows id={m.id} d={d} />
        {!mine && c && !c.left && <button name="duelplay" className={`duelgo g-${d.game}`} onClick={() => setOpen(true)}><Lbl d={G.play}>Play</Lbl></button>}
        {mine && d.unsent && <div className="small muted">Your result goes out as soon as you are online.</div>}
      </div>
      {open && createPortal(<DuelPlay msgId={m.id} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

/** One of the games, played as a challenge: the card's seed in, my result out. The running game is kept apart from my own games. */
export function DuelPlay({ msgId, onClose }: { msgId: string; onClose: () => void }) {
  const [run, setRun] = useState<{ game: DuelGameId; run: DuelRun } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([getMessage<Message>(msgId), loadRun(msgId)]).then(([m, saved]) => {
      if (!live) return;
      if (!m?.duel || m.duel.scores[engine.me!.id]) return onClose();
      setRun({
        game: m.duel.game,
        run: {
          seed: m.duel.seed, opt: m.duel.opt, saved,
          save: (data) => { void keepRun(msgId, data); },
          finish: (r) => { void keepRun(msgId, undefined); engine.duelFinish(msgId, r).catch(() => {}); },
          live: (v) => engine.duelProgress(msgId, v),
        },
      });
    }).catch(() => onClose());
    const beat = setInterval(() => engine.duelProgressBeat(msgId), 15_000);
    return () => { live = false; clearInterval(beat); engine.duelProgressEnd(msgId); };
  }, [msgId]);
  if (!run) return null;
  return <>{game(run.game, run.run, onClose)}{createPortal(<LiveBar id={msgId} />, document.body)}</>;
}
function game(g: DuelGameId, r: DuelRun, onClose: () => void) {
  const run = { game: g, run: r };
  if (run.game === 'doubles') return <Doubles onClose={onClose} duel={run.run} />;
  if (run.game === 'mines') return <Mines onClose={onClose} duel={run.run} />;
  if (run.game === 'sudoku') return <Sudoku onClose={onClose} duel={run.run} />;
  if (run.game === 'maze') return <Maze onClose={onClose} duel={run.run} />;
  if (run.game === 'claim') return <Claim onClose={onClose} duel={run.run} />;
  if (run.game === 'skyguard') return <SkyGuard onClose={onClose} duel={run.run} />;
  if (run.game === 'fives') return <Fives onClose={onClose} duel={run.run} />;
  if (run.game === 'solitaire') return <Solitaire onClose={onClose} duel={run.run} />;
  if (run.game === 'python') return <Python onClose={onClose} duel={run.run} />;
  if (run.game === 'rooftops') return <Rooftops onClose={onClose} duel={run.run} />;
  if (run.game === 'cellars') return <Cellars onClose={onClose} duel={run.run} />;
  if (run.game === 'crates') return <Crates onClose={onClose} duel={run.run} />;
  if (run.game === 'salvo') return <Salvo onClose={onClose} duel={run.run} />;
  if (run.game === 'blocks') return <Blocks onClose={onClose} duel={run.run} />;
  if (run.game === 'pit') return <Pit onClose={onClose} duel={run.run} />;
  if (run.game === 'coconuts') return <Coconuts onClose={onClose} duel={run.run} />;
  if (run.game === 'homeguard') return <HomeGuard onClose={onClose} duel={run.run} />;
  if (run.game === 'hanoi') return <Hanoi onClose={onClose} duel={run.run} />;
  return <Bricks onClose={onClose} duel={run.run} />;
}

/** A finished or running challenge with all its results (from the Apps tab, where there is no chat around it). */
export function DuelTable({ msgId, title, onClose }: { msgId: string; title: (c: Conversation) => string; onClose: () => void }) {
  const version = useEngine();
  const [m, setM] = useState<Message | null>(null);
  const [play, setPlay] = useState(false);
  useEffect(() => { getMessage<Message>(msgId).then((x) => setM(x ?? null)).catch(() => setM(null)); }, [msgId, version]);
  const d = m?.duel, c = m ? engine.conversations.get(m.conv) : undefined;
  if (!m || !d || !c) return null;
  if (play) return <DuelPlay msgId={msgId} onClose={() => setPlay(false)} />;
  const opt = optName(d.game, d.opt);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal gamedialog g-${d.game}`} onClick={(e) => e.stopPropagation()} data-dueltable={d.game}>
        <GameHead game={d.game} title={`${duelName(d.game)} challenge${opt ? ` · ${opt}` : ''}`} onClose={onClose} />
        <div className="body">
          <p className="small muted">In {title(c)}. {duelStatus(d)}.</p>
          <DuelRank d={d} all />
          <LiveRows id={msgId} d={d} />
          {!d.scores[engine.me!.id] && !c.left && <div className="gameacts"><button name="duelplay" onClick={() => setPlay(true)}><Lbl d={G.play}>Play</Lbl></button></div>}
        </div>
      </div>
    </div>
  );
}

/** Choose the chat a challenge goes to: a person or a group. */
export function DuelPicker({ game, opt, title, photo, onPick, onClose }: { game: DuelGameId; opt: string; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined; onPick: (c: Conversation) => void; onClose: () => void }) {
  useEngine();
  const [q, setQ] = useState('');
  const chats = [...engine.conversations.values()]
    .filter((c) => !c.saved && !c.hidden && !c.left && !c.request && !c.isChannel && c.userIds.length >= 2 && title(c).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.lastAt - a.lastAt);
  const what = optName(game, opt);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal gamedialog g-${game}`} onClick={(e) => e.stopPropagation()} data-duelstart={game}>
        <GameHead game={game} title={`${duelName(game)} challenge${what ? ` · ${what}` : ''}`} onClose={onClose} />
        <div className="body">
          <p className="small muted">Everyone in the chat gets the same game and one try. You play first; the chat ranks the results. Choose the chat:</p>
          <input name="duelwho" placeholder="Search your chats" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="convlist picklist">
            {chats.map((c) => (
              <li key={c.id} onClick={() => onPick(c)}>
                <Avatar name={title(c)} src={photo(c)} size={40} />
                <div className="meta"><div className="row"><span className="title"><span className="name">{title(c)}</span></span></div>{c.kind !== 'direct' && <div className="small muted">Group, {c.userIds.length} people</div>}</div>
              </li>
            ))}
          </ul>
          {!chats.length && <p className="small muted">No chat with a person or a group yet. Start a chat first, then come back.</p>}
        </div>
      </div>
    </div>
  );
}
