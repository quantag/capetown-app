// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { useEngine } from './App';
import { COLOURS, NAMES, TRACKS, clock, type TrackId } from '../lib/games/buggies';
import * as mine from '../lib/games/bomberPeople';
import { isTable, liveGame, openMs, poolOf, type CardGame, type Race, type RaceTrack } from '../lib/games/race';
import { COLOURS as SIDES } from '../lib/games/volley';
import { Avatar } from './Avatar';
import { G, GameHead, Lbl } from './GameKit';
import { later } from './gameWindows';
import { I, Icon } from './icons';

const trackName = (id: RaceTrack) => TRACKS.find((t) => t.id === id)?.name ?? '';
/** What the cards and the picker say about each of these games. */
const SAY: Record<CardGame, { word: string; name: (t: RaceTrack) => string; title: (t: RaceTrack) => string; what: string; how: string }> = {
  buggies: { word: 'race', name: (t) => `Rally · ${trackName(t)}`, title: (t) => `Rally · ${trackName(t)}`, what: 'Toy cars, three laps, up to four people at the same time.', how: 'Up to four people race at the same time, each on their own device; you start the race when they are at the line.' },
  ahoy: { word: 'battle', name: () => 'Pirates · battle at sea', title: () => 'Pirates with friends', what: 'Four little ships, four harbours, up to four people at the same time.', how: 'Up to four people sail at the same time, each on their own device; you start the battle when they are in the harbour.' },
  bomber: { word: 'match', name: () => 'Bomber · last one standing', title: () => 'Bomber with friends', what: 'A maze, crates and bombs, up to four people at the same time.', how: 'Up to four people play at the same time, each on their own device; you start the match when they are here.' },
  preferans: { word: 'match', name: (t) => `Preferans · pools up to ${isTable(t) ? poolOf(t) : 10}`, title: () => 'Preferans with friends', what: 'The card game for three, each on their own device.', how: 'It takes exactly three people, each on their own device: in a group the first three who join. The match starts when all three are here.' },
  builder: { word: 'game', name: () => 'Builder · an island of cubes', title: () => 'Play together on your island', what: 'Dig and build together, up to four people at the same time.', how: 'Up to three people come to your island, each on their own device, and it stays yours. They see your island and everything you built on it, and could keep a copy.' },
  volley: { word: 'match', name: () => 'Volleyball · on the beach', title: () => 'Volleyball for two', what: 'One against one, up to eleven points.', how: 'You play one against one, each on your own device; in a group the first one who joins is your rival. You start the match when they are there.' },
};

/**
 * The card of a race between people, in a chat: Join while the race is open, the result when it is over. The
 * card itself tells nobody anything; only Join connects this device to the race.
 */
export function RaceCard({ m }: { m: Message }) {
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  const r = m.race!, c = engine.conversations.get(m.conv), me = engine.me!.id;
  const fresh = Date.now() - m.at < openMs(r.track);
  // The Join button goes away by itself when the card is too old.
  useEffect(() => { if (r.res || !fresh) return; const t = setTimeout(() => tick((n) => n + 1), Math.max(1000, m.at + openMs(r.track) - Date.now() + 500)); return () => clearTimeout(t); }, [m.id, !!r.res, fresh]);
  const group = !!c && c.kind !== 'direct', g = liveGame(r.track), beach = g === 'volley', { word, name, what } = SAY[g], [tones, names] = g === 'bomber' ? [mine.COLOURS, mine.NAMES] : [beach ? SIDES : COLOURS, NAMES];
  return (
    <div className="card2 duel race" data-race={r.res ? 'done' : fresh ? 'open' : 'closed'} data-racegame={g}>
      <span className={`cardicon gmark g-${g}`}><Icon d={I[g]} size={24} stroke={1.9} /></span>
      <div className="duelbody">
        <b>{name(r.track)}</b>
        {!r.res && <div className="muted small">{m.mine ? (g === 'builder' ? `Your island is open while you play. ${group ? 'You let each person in, and everybody in the chat can watch.' : ''}` : group ? `You invite this group to a ${word}.` : `You invite to a ${word}.`) : g === 'builder' ? `${engine.nameOf(m.from)} invites you to an island of their own.` : `${engine.nameOf(m.from)} invites you to a ${word}.`} {what}</div>}
        {r.res && <ol className="racerows">{r.res.map((row, n) => <li key={row.c} className={row.u === me ? 'me' : ''}><i style={{ background: tones[row.c] }} /><span>{n + 1}. {row.u ? (row.u === me ? 'You' : engine.nameOf(row.u)) : `${names[row.c]} (computer)`}</span><span className="muted">{g === 'preferans' ? `${row.x ? 'left · ' : ''}${row.t > 0 ? '+' : row.t < 0 ? '−' : ''}${Math.abs(row.t)}` : beach ? row.t : row.t ? clock(row.t / 100) : ''}</span></li>)}</ol>}
        {!r.res && fresh && c && !c.left && !(g === 'builder' && m.mine) && <button name="racejoin" className={`duelgo g-${g}`} onClick={() => setOpen(true)}><Lbl d={G.play}>{r.seats?.[engine.myIdentity] ? 'Back to the table' : 'Join'}</Lbl></button>}
        {!r.res && !fresh && <div className="small muted">This {word} is closed.</div>}
      </div>
      {open && createPortal(<RacePlay msgId={m.id} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

/** Each of these games with its connection between the players; both are downloaded when the game is opened (see gameWindows.tsx). */
type NetProps = { m: Message; race: Race; onClose: () => void };
const NET: Record<CardGame, ComponentType<NetProps>> = {
  ahoy: later<NetProps>('ahoy', () => Promise.all([import('./Ahoy'), import('../lib/ahoySession')]).then(([{ Ahoy }, { AhoySession }]) => ({ m, race, onClose }) => <Ahoy onClose={onClose} battle={{ open: (onChange) => new AhoySession(m.conv, m.id, race, onChange) }} />)),
  bomber: later<NetProps>('bomber', () => Promise.all([import('./Bomber'), import('../lib/bomberSession')]).then(([{ Bomber }, { BomberSession }]) => ({ m, race, onClose }) => <Bomber onClose={onClose} match={{ open: (onChange) => new BomberSession(m.conv, m.id, race, onChange) }} />)),
  preferans: later<NetProps>('preferans', () => Promise.all([import('./Preferans'), import('../lib/preferansSession')]).then(([{ Preferans }, { PreferansSession }]) => ({ m, race, onClose }) => <Preferans onClose={onClose} match={{ open: (onChange) => new PreferansSession(m.conv, m.id, race, onChange) }} />)),
  builder: later<NetProps>('builder', () => Promise.all([import('./Builder'), import('./BuilderTogether')]).then(([{ Builder }, kit]) => ({ m, onClose }) => <Builder onClose={onClose} visit={{ kit, open: (onChange, onTerms) => kit.visitIsle(m, onChange, onTerms) }} />)),
  volley: later<NetProps>('volley', () => Promise.all([import('./Volley'), import('../lib/volleySession')]).then(([{ Volley }, { VolleySession }]) => ({ m, race, onClose }) => <Volley grown={engine.isAged(18)} onClose={onClose} match={{ open: (onChange) => new VolleySession(m.conv, m.id, race, onChange) }} />)),
  buggies: later<NetProps>('buggies', () => Promise.all([import('./Buggies'), import('../lib/raceSession')]).then(([{ Buggies }, { RaceSession }]) => ({ m, race, onClose }) => {
    const track = race.track as TrackId;
    return <Buggies onClose={onClose} race={{ track, open: (onChange) => new RaceSession(m.conv, m.id, { ...race, track }, onChange) }} />;
  })),
};

/** The game window of a race, from its card. */
export function RacePlay({ msgId, onClose }: { msgId: string; onClose: () => void }) {
  const [m, setM] = useState<Message | null>(null);
  useEffect(() => { let live = true; getMessage<Message>(msgId).then((x) => { if (!live) return; if (x?.race) setM(x); else onClose(); }).catch(() => onClose()); return () => { live = false; }; }, [msgId]);
  if (!m?.race) return null;
  const race = m.race;
  const Net = NET[liveGame(race.track)];
  return <Net m={m} race={race} onClose={onClose} />;
}

/** Which chat the race goes to. */
export function RacePicker({ track, title, photo, onPick, onOutside, onClose }: { track: RaceTrack; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined; onPick: (c: Conversation) => void; onOutside?: () => void; onClose: () => void }) {
  useEngine();
  const [q, setQ] = useState('');
  const g = liveGame(track), { title: head, how } = SAY[g];
  const chats = [...engine.conversations.values()]
    .filter((c) => !c.saved && !c.hidden && !c.left && !c.into && !c.request && !c.isChannel && c.userIds.length >= (g === 'preferans' ? 3 : 2) && title(c).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.lastAt - a.lastAt);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal gamedialog g-${g}`} onClick={(e) => e.stopPropagation()} data-racestart={track}>
        <GameHead dialog game={g} fame={false} title={head(track)} onClose={onClose} />
        <div className="body">
          <p className="small muted">The chat gets a card with a Join button. {how} Choose the chat:</p>
          <input name="racewho" placeholder="Search your chats" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="convlist picklist">
            {chats.map((c) => (
              <li key={c.id} onClick={() => onPick(c)}>
                <Avatar name={title(c)} src={photo(c)} size={40} />
                <div className="meta"><div className="row"><span className="title"><span className="name">{title(c)}</span></span></div>{c.kind !== 'direct' && <div className="small muted">Group, {c.userIds.length} people</div>}</div>
              </li>
            ))}
          </ul>
          {!chats.length && <p className="small muted">{g === 'preferans' ? 'No group of three or more yet. Make a group with your friends first, then come back.' : 'No chat with a person or a group yet. Start a chat first, then come back.'}</p>}
          {onOutside && <button className="secondary" name="raceinvite" onClick={onOutside}>Invite someone who is not on GateCape yet</button>}
        </div>
      </div>
    </div>
  );
}
