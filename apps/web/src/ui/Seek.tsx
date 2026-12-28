// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { TRACKS } from '../lib/games/buggies';
import { clearNote, look, onSeek, pick, seekName, seekState, stop, waiting, type SeekGame, type Waiting } from '../lib/seek';
import { Avatar } from './Avatar';
import { GameHead, Lbl } from './GameKit';
import { I, Icon } from './icons';

const LIST_MS = 4000;
export function useSeek() {
  const [s, set] = useState(seekState);
  useEffect(() => onSeek(() => set(seekState())), []);
  return s;
}
const ago = (s: number) => (s < 60 ? 'just came' : s < 3600 ? `waiting for ${Math.floor(s / 60)} min` : 'waiting for over an hour');
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

/** The waiting room of a game: the button that puts me in it, and who is in it now. */
export function SeekPanel({ game, opt = '' }: { game: SeekGame; opt?: string }) {
  const s = useSeek();
  const [list, setList] = useState<Waiting[] | null>(null);
  const [lost, setLost] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => () => clearNote(), []);
  useEffect(() => {
    let live = true;
    const read = () => { if (!document.hidden) waiting(game).then((l) => { if (live) { setList(l); setLost(false); } }).catch(() => { if (live) setLost(true); }); };
    read();
    const t = setInterval(read, LIST_MS);
    document.addEventListener('visibilitychange', read);
    return () => { live = false; clearInterval(t); document.removeEventListener('visibilitychange', read); };
  }, [game, s.phase]);
  const here = s.phase === 'looking' && s.game === game, busy = s.phase === 'joining' || s.phase === 'starting';
  useEffect(() => { if (!here) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [here]);
  const n = list?.length ?? 0;
  return (
    <section className="seek" data-seek={busy ? s.phase : here ? 'looking' : 'idle'} data-seekgame={game}>
      {busy ? (
        <div className="seekme on" role="status"><span className="seekdot" /><span className="grow"><b>{s.phase === 'joining' ? `Starting with ${s.name}…` : 'Somebody wants to play. Starting…'}</b></span></div>
      ) : here ? (
        <div className="seekme on" role="status">
          <span className="seekdot" />
          <span className="grow"><b>Looking for a player… {clock(Date.now() - s.since!)}</b><span className="small muted">You can close this and go on in the app. The game opens when somebody picks you.</span></span>
          <button name="seek-stop" className="secondary" onClick={() => stop()}>Stop</button>
        </div>
      ) : (
        <button name="seek-start" className="seekgo" onClick={() => { void look(game, opt); }}><Lbl d={I.group}>Look for a player</Lbl></button>
      )}
      {s.note && <p className="small" role="status" data-seeknote>{s.note}</p>}
      <b className="seekhead">{n ? 'Waiting for a player now' : here ? 'Nobody else is waiting right now' : 'Nobody is waiting right now'}</b>
      {n > 0 && (
        <ul className="seeklist">
          {list!.map((w) => (
            <li key={w.id} data-seat={w.id}>
              <Avatar name={w.name} src={w.picture || undefined} size={38} />
              <span className="grow"><span className="rowtitle">{w.name}</span><span className="small muted">{game === 'buggies' ? `${TRACKS.find((t) => t.id === w.opt)?.name ?? ''} · ` : ''}{ago(w.waited)}</span></span>
              <button name="seek-pick" disabled={busy} aria-label={`Play with ${w.name}`} onClick={() => { void pick(w, game); }}>Play</button>
            </li>
          ))}
        </ul>
      )}
      {lost && <p className="small muted">The list could not be read. Trying again.</p>}
      <p className="small muted" data-seekprivacy>While you look, everyone on GateCape who opens this game sees your name and that you are here, also people you blocked (they cannot play with you). The game opens in a chat with the person who picks you, or whom you pick: you can write to each other there, but neither becomes the other's contact.</p>
    </section>
  );
}

/** The waiting room in a window of its own, for the games that have no "New game" dialog. */
export function SeekWindow({ game, opt, onClose }: { game: SeekGame; opt?: string; onClose: () => void }) {
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal gamemodal gamedialog g-${game}`} onClick={(e) => e.stopPropagation()} data-seekwindow={game}>
        <GameHead dialog game={game} fame={false} title="Find a player" onClose={onClose} />
        <div className="body">
          <SeekPanel game={game} opt={opt} />
          {(game === 'buggies' || game === 'ahoy' || game === 'bomber') && <p className="small muted">You {game === 'ahoy' ? 'sail' : game === 'bomber' ? 'play' : 'race'} against the person you find; the computer {game === 'ahoy' ? 'sails the two other ships' : game === 'bomber' ? 'plays the two other miners' : 'drives the two other cars'}.</p>}
          {game === 'volley' && <p className="small muted">You play one against one with the person you find.</p>}
        </div>
      </div>
    </div>
  );
}

/** A small sign over the app while I look for a player and do something else. */
export function SeekSign() {
  const s = useSeek();
  if (s.phase === 'idle') return null;
  return (
    <div className="seeksign" role="status" data-seeksign={s.phase}>
      <span className="seekdot" />
      <span>{s.phase === 'looking' ? <>Looking for a player: <b>{seekName(s.game!)}</b></> : <>Starting <b>{seekName(s.game!)}</b>…</>}</span>
      {s.phase === 'looking' && <button name="seek-sign-stop" aria-label="Stop looking" onClick={() => stop()}><Icon d={I.close} size={16} /></button>}
    </div>
  );
}
