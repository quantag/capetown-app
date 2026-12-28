// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { encryptAndUpload } from '../lib/attachments';
import { engine } from '../lib/engine';
import { bars } from '../lib/recorder';
import { loudness } from '../lib/synth/sound';
import { Avatar } from './Avatar';
import { convAvatar, convTitle } from './Main';
import Synth from './Synth';
import { TrackTimes, useTrack, type SendProps } from './synthTrack';
import { I, Icon } from './icons';

/** The Pocket Synth as the messenger has it: with a window that sends a track to a chat. */
export default function SynthInChats({ onClose }: { onClose: () => void }) {
  return <Synth onClose={onClose} Send={SendTrack} />;
}

function SendTrack({ song, onClose, onSent }: SendProps) {
  const track = useTrack(song), { busy, setBusy, err, alive, make, fail, save } = track;
  const [to, setTo] = useState<string | null>(null), [q, setQ] = useState('');
  const chats = [...engine.conversations.values()].filter((c) => engine.canForwardTo(c) && !engine.isSpareSaved(c) && convTitle(c).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.lastAt - a.lastAt), saved = [...engine.conversations.values()].some((c) => c.saved);
  const chosen = to ? engine.conversations.get(to) : undefined;
  const send = async () => {
    if (!chosen) return;
    try {
      const { b, file } = await make();
      const ref = await encryptAndUpload(file, (p) => alive.current && setBusy(`Sending ${Math.round(p * 100)}%`), engine.uploadTtl(chosen.id), !!chosen.saved);
      await engine.sendFile(chosen.id, ref, `🎹 ${song.name}`, false, { voice: { dur: b.duration, wave: bars(loudness(b), 48) } });
      if (alive.current) onSent(convTitle(chosen));
    } catch (e) { fail(e); }
  };
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="modal sharepick forwardpick pxsendto" onClick={(e) => e.stopPropagation()}>
        <header><b>Send "{song.name}"</b><button className="round flat" aria-label="Close" disabled={!!busy} onClick={onClose}><Icon d={I.close} /></button></header>
        <TrackTimes track={track} />
        <label className="search"><Icon d={I.search} size={18} /><input name="sendsearch" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <ul className="convlist body">{chats.map((c) => (
          <li key={c.id} className={c.id === to ? 'active' : ''} data-chat={convTitle(c)} onClick={() => !busy && setTo(c.id)}>
            {c.saved ? <span className="archicon savedicon"><Icon d={I.bookmark} size={22} /></span> : <Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} />}
            <div className="meta"><span className="title">{convTitle(c)}</span></div>{c.id === to && <Icon d={I.tick} size={22} />}
          </li>
        ))}
          {/* Saved Messages has no chat yet before its first use: this row makes it. */}
          {!saved && 'saved messages'.includes(q.trim().toLowerCase()) && <li data-chat="Saved Messages" onClick={() => { if (!busy) engine.openSaved().then(setTo).catch(fail); }}><span className="archicon savedicon"><Icon d={I.bookmark} size={22} /></span><div className="meta"><span className="title">Saved Messages</span></div></li>}
          {!chats.length && saved && <li className="muted small">No chats found.</li>}</ul>
        {err && <p className="error small" role="alert">{err}</p>}
        <div className="pxsendacts"><button name="track-send" disabled={!chosen || !!busy} onClick={send}>{busy ?? (chosen ? `Send to ${convTitle(chosen)}` : 'Choose a chat')}</button><button className="secondary" name="track-save" disabled={!!busy} onClick={save}>Save as a file</button></div>
      </div>
    </div>
  );
}
