// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { engine, type Conversation, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { RaceSession } from '../lib/raceSession';
import { useEngine } from './App';
import { COLOURS, NAMES, TRACKS, clock, type TrackId } from '../lib/games/buggies';
import { RACE_OPEN_MS } from '../lib/games/race';
import { Avatar } from './Avatar';
import { Buggies } from './Buggies';
import { G, GameHead, Lbl } from './GameKit';
import { I, Icon } from './icons';

const trackName = (id: TrackId) => TRACKS.find((t) => t.id === id)?.name ?? '';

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
  const group = !!c && c.kind !== 'direct';
  return (
    <div className="card2 duel race" data-race={r.res ? 'done' : fresh ? 'open' : 'closed'}>
      <span className="cardicon gmark g-buggies"><Icon d={I.buggies} size={24} stroke={1.9} /></span>
      <div className="duelbody">
        <b>Buggies race · {trackName(r.track)}</b>
        {!r.res && <div className="muted small">{m.mine ? (group ? 'You invite this group to a race.' : 'You invite to a race.') : `${engine.nameOf(m.from)} invites you to a race.`} Toy cars, three laps, up to four people at the same time.</div>}
        {r.res && <ol className="racerows">{r.res.map((row, n) => <li key={row.c} className={row.u === me ? 'me' : ''}><i style={{ background: COLOURS[row.c] }} /><span>{n + 1}. {row.u ? (row.u === me ? 'You' : engine.nameOf(row.u)) : `${NAMES[row.c]} (computer)`}</span><span className="muted">{row.t ? clock(row.t / 100) : ''}</span></li>)}</ol>}
        {!r.res && fresh && c && !c.left && <button name="racejoin" className="duelgo g-buggies" onClick={() => setOpen(true)}><Lbl d={G.play}>Join</Lbl></button>}
        {!r.res && !fresh && <div className="small muted">This race is closed.</div>}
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
  return <Buggies onClose={onClose} race={{ track: race.track, open: (onChange) => new RaceSession(m.conv, m.id, race, onChange) }} />;
}

/** Which chat the race goes to. */
export function RacePicker({ track, title, photo, onPick, onOutside, onClose }: { track: TrackId; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined; onPick: (c: Conversation) => void; onOutside?: () => void; onClose: () => void }) {
  useEngine();
  const [q, setQ] = useState('');
  const chats = [...engine.conversations.values()]
    .filter((c) => !c.saved && !c.hidden && !c.left && !c.request && !c.isChannel && c.userIds.length >= 2 && title(c).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.lastAt - a.lastAt);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal gamedialog g-buggies" onClick={(e) => e.stopPropagation()} data-racestart={track}>
        <GameHead game="buggies" fame={false} title={`Buggies race · ${trackName(track)}`} onClose={onClose} />
        <div className="body">
          <p className="small muted">The chat gets a card with a Join button. Up to four people race at the same time, each on their own device; you start the race when they are at the line. Choose the chat:</p>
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
