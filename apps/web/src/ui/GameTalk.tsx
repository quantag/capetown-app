// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useReducer, useRef, useState } from 'react';
import type { Participant } from 'livekit-client';
import type { GameRoom } from '../lib/gameRoom';
import { SAY_MAX } from '../lib/games/race';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';

/**
 * The strip under a game between people: a chat and a voice call for everybody who is in the game right now
 * (lib/gameRoom.ts). Folded, it is one row: Chat, who is here, and the call button. Nothing of it is kept.
 * `where` names the place in words ("at the line", "at the board").
 */
export function GameTalk({ room, where = 'in the game' }: { room: GameRoom; where?: string }) {
  const [, again] = useReducer((n: number) => n + 1, 0);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [flash, setFlash] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { room.onRing = () => sfx('join'); const off = room.listen(again); again(); return () => { off(); room.onRing = null; }; }, [room]);
  const last = room.lines[room.lines.length - 1];
  // A folded chat shows a new line for a few seconds.
  useEffect(() => { if (!last || last.mine || open) return; setFlash(last.n); const t = setTimeout(() => setFlash(0), 6000); return () => clearTimeout(t); }, [last?.n]);
  useEffect(() => { if (open) { room.read(); const el = list.current; if (el) el.scrollTop = el.scrollHeight; } }, [open, last?.n]);
  if (room.closed) return null;
  const people = room.people(), others = people.length - 1;
  const st = room.voice, talking = st ? new Set(st.room.activeSpeakers.map((p: Participant) => p.identity)) : new Set<string>();
  const remotes = st ? [...st.room.remoteParticipants.values()] : [];
  const onVoice = st ? [room.me, ...remotes.map((p) => p.identity)] : [...room.onVoice];
  const names = (ids: string[]) => [...new Set(ids.map((id) => room.nameOf(id)))].join(', ');
  const send = () => { if (room.say(text)) setText(''); };
  return (
    <div className="gtalk" translate="no" data-talk={open ? 'open' : 'folded'} data-people={people.length} data-voice={st ? (room.muted ? 'muted' : 'on') : room.voiceBusy ? 'joining' : 'off'} data-onvoice={onVoice.length} data-lines={room.lines.length}>
      <div className="gtbar">
        <button type="button" name="talk-toggle" className="gtbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon d={I.chats} size={18} stroke={2} /><span>Chat</span>{!open && room.unread > 0 && <b className="gtbadge" data-unread>{room.unread}</b>}
        </button>
        <span className="gtwho small muted" data-talkwho>{others ? `Here: ${names(people.map((p) => p.id))}` : `Nobody else is ${where} yet`}</span>
        {st ? <>
          <button type="button" name="talk-mute" className={`gtbtn round${room.muted ? ' off' : ''}`} aria-pressed={room.muted} aria-label={room.muted ? 'Turn the microphone on' : 'Mute the microphone'} title={room.muted ? 'Microphone is off' : 'Mute'} onClick={() => { void room.mute(!room.muted); }}><Icon d={room.muted ? I.micOff : I.mic} size={18} stroke={2} /></button>
          <button type="button" name="talk-hang" className="gtbtn round end" aria-label="Leave the voice call" title="Leave the call" onClick={() => { void room.leaveVoice(); }}><Icon d={I.end} size={18} stroke={2} /></button>
        </> : (
          <button type="button" name="talk-voice" className={`gtbtn call${room.onVoice.size ? ' ringing' : ''}`} disabled={room.voiceBusy} onClick={() => { void room.joinVoice(); }}>
            <Icon d={I.phone} size={18} stroke={2} /><span>{room.voiceBusy ? 'Joining…' : room.onVoice.size ? 'Join the call' : others ? 'Call everyone' : 'Start a call'}</span>
          </button>
        )}
      </div>
      {onVoice.length > 0 && (
        <div className="gtvoice small" data-talkvoice>
          <Icon d={I.phone} size={14} stroke={2} />
          {st ? onVoice.map((id) => <span key={id} className={talking.has(id) ? 'speaks' : ''}>{room.nameOf(id)}</span>) : <span>{names(onVoice)} {new Set(onVoice.map((id) => id.split(':')[0])).size > 1 ? 'are' : 'is'} on a voice call</span>}
          {st && remotes.length === 0 && <span className="muted">· waiting for the others to join</span>}
        </div>
      )}
      {room.voiceError && <p className="error small" data-talkerror>{room.voiceError}</p>}
      {!open && flash > 0 && last && last.n === flash && <button type="button" className="gtflash small" data-talkflash onClick={() => setOpen(true)}><b>{room.nameOf(last.from)}:</b> {last.text}</button>}
      {open && <>
        <div className="gtlist" ref={list} role="log" aria-label="Chat of this game">
          {room.lines.length === 0 && <p className="small muted">Write to everybody who is {where}. These messages are not kept: they are gone when the game is closed.</p>}
          {room.lines.map((l) => <p key={l.n} className={l.mine ? 'mine' : ''}><b>{room.nameOf(l.from)}</b> {l.text}</p>)}
        </div>
        <form className="gtform" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input name="talk-text" value={text} maxLength={SAY_MAX} autoComplete="off" enterKeyHint="send" placeholder={others ? 'Message to everybody here' : `Nobody else is ${where} yet`} onChange={(e) => setText(e.target.value)} />
          <button type="submit" name="talk-send" className="gtbtn round" aria-label="Send" disabled={!text.trim()}><Icon d={I.send} size={18} stroke={2} /></button>
        </form>
      </>}
      {remotes.map((p) => <Voice key={p.identity} p={p} />)}
    </div>
  );
}

/** Plays one person's voice. */
function Voice({ p }: { p: Participant }) {
  const ref = useRef<HTMLAudioElement>(null);
  const audio = [...p.trackPublications.values()].find((t) => t.kind === 'audio' && t.track);
  useEffect(() => {
    const el = ref.current;
    if (!el || !audio?.track) return;
    audio.track.attach(el);
    return () => { audio.track?.detach(el); };
  }, [audio?.track]);
  return <audio ref={ref} autoPlay />;
}
