// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { AhoySession } from '../lib/ahoySession';
import { BomberSession } from '../lib/bomberSession';
import { RaceSession } from '../lib/raceSession';
import { useEngine } from './App';
import { COLOURS, NAMES, TRACKS, clock } from '../lib/games/buggies';
import * as mine from '../lib/games/bomber';
import { BEACH, MAZE, RACE_OPEN_MS, SEA, liveGame, type LiveGame, type RaceTrack } from '../lib/games/race';
import { COLOURS as SIDES } from '../lib/games/volley';
import { VolleySession } from '../lib/volleySession';
import { Ahoy } from './Ahoy';
import { Avatar } from './Avatar';
import { Bomber } from './Bomber';
import { Buggies } from './Buggies';
import { G, GameHead, Lbl } from './GameKit';
import { I, Icon } from './icons';
import { Volley } from './Volley';

const trackName = (id: RaceTrack) => TRACKS.find((t) => t.id === id)?.name ?? '';
/** What the cards and the picker say about each of these games. */
const SAY: Record<LiveGame, { word: string; name: (t: RaceTrack) => string; title: (t: RaceTrack) => string; what: string; how: string }> = {
  buggies: { word: 'race', name: (t) => `Rally · ${trackName(t)}`, title: (t) => `Rally · ${trackName(t)}`, what: 'Toy cars, three laps, up to four people at the same time.', how: 'Up to four people race at the same time, each on their own device; you start the race when they are at the line.' },
  ahoy: { word: 'battle', name: () => 'Pirates · battle at sea', title: () => 'Pirates with friends', what: 'Four little ships, four harbours, up to four people at the same time.', how: 'Up to four people sail at the same time, each on their own device; you start the battle when they are in the harbour.' },
  bomber: { word: 'match', name: () => 'Bomber · last one standing', title: () => 'Bomber with friends', what: 'A maze, crates and bombs, up to four people at the same time.', how: 'Up to four people play at the same time, each on their own device; you start the match when they are here.' },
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
  const fresh = Date.now() - m.at < RACE_OPEN_MS;
  // The Join button goes away by itself when the card is too old.
  useEffect(() => { if (r.res || !fresh) return; const t = setTimeout(() => tick((n) => n + 1), Math.max(1000, m.at + RACE_OPEN_MS - Date.now() + 500)); return () => clearTimeout(t); }, [m.id, !!r.res, fresh]);
  const group = !!c && c.kind !== 'direct', g = liveGame(r.track), beach = g === 'volley', { word, name, what } = SAY[g], [tones, names] = g === 'bomber' ? [mine.COLOURS, mine.NAMES] : [beach ? SIDES : COLOURS, NAMES];
  return (
    <div className="card2 duel race" data-race={r.res ? 'done' : fresh ? 'open' : 'closed'} data-racegame={g}>
      <span className={`cardicon gmark g-${g}`}><Icon d={I[g]} size={24} stroke={1.9} /></span>
      <div className="duelbody">
        <b>{name(r.track)}</b>
        {!r.res && <div className="muted small">{m.mine ? (group ? `You invite this group to a ${word}.` : `You invite to a ${word}.`) : `${engine.nameOf(m.from)} invites you to a ${word}.`} {what}</div>}
        {r.res && <ol className="racerows">{r.res.map((row, n) => <li key={row.c} className={row.u === me ? 'me' : ''}><i style={{ background: tones[row.c] }} /><span>{n + 1}. {row.u ? (row.u === me ? 'You' : engine.nameOf(row.u)) : `${names[row.c]} (computer)`}</span><span className="muted">{beach ? row.t : row.t ? clock(row.t / 100) : ''}</span></li>)}</ol>}
        {!r.res && fresh && c && !c.left && <button name="racejoin" className={`duelgo g-${g}`} onClick={() => setOpen(true)}><Lbl d={G.play}>Join</Lbl></button>}
        {!r.res && !fresh && <div className="small muted">This {word} is closed.</div>}
      </div>
      {open && createPortal(<RacePlay msgId={m.id} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

/** The game window of a race, from its card. */
export function RacePlay({ msgId, onClose }: { msgId: string; onClose: () => void }) {
  const [m, setM] = useState<Message | null>(null);
  useEffect(() => { let live = true; getMessage<Message>(msgId).then((x) => { if (!live) return; if (x?.race) setM(x); else onClose(); }).catch(() => onClose()); return () => { live = false; }; }, [msgId]);
  if (!m?.race) return null;
  const race = m.race;
  if (race.track === SEA) return <Ahoy onClose={onClose} battle={{ open: (onChange) => new AhoySession(m.conv, m.id, race, onChange) }} />;
  if (race.track === MAZE) return <Bomber onClose={onClose} match={{ open: (onChange) => new BomberSession(m.conv, m.id, race, onChange) }} />;
  if (race.track === BEACH) return <Volley onClose={onClose} match={{ open: (onChange) => new VolleySession(m.conv, m.id, race, onChange) }} />;
  const track = race.track;
  return <Buggies onClose={onClose} race={{ track, open: (onChange) => new RaceSession(m.conv, m.id, { ...race, track }, onChange) }} />;
}

/** Which chat the race goes to. */
export function RacePicker({ track, title, photo, onPick, onOutside, onClose }: { track: RaceTrack; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined; onPick: (c: Conversation) => void; onOutside?: () => void; onClose: () => void }) {
  useEngine();
  const [q, setQ] = useState('');
  const g = liveGame(track), { title: head, how } = SAY[g];
  const chats = [...engine.conversations.values()]
    .filter((c) => !c.saved && !c.hidden && !c.left && !c.request && !c.isChannel && c.userIds.length >= 2 && title(c).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.lastAt - a.lastAt);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal gamedialog g-${g}`} onClick={(e) => e.stopPropagation()} data-racestart={track}>
        <GameHead game={g} fame={false} title={head(track)} onClose={onClose} />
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
          {!chats.length && <p className="small muted">No chat with a person or a group yet. Start a chat first, then come back.</p>}
          {onOutside && <button className="secondary" name="raceinvite" onClick={onOutside}>Invite someone who is not on CapeTown yet</button>}
        </div>
      </div>
    </div>
  );
}
