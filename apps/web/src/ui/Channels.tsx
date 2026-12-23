// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine, type PublicChannel } from '../lib/engine';
import { REASONS } from '../lib/moderation';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { I, Icon } from './icons';

/** The small mark shown wherever a channel is public. */
export function PublicMark() {
  return <span className="publicmark" title="Public channel: anyone in CapeTown can find it, join and read it"><Icon d={I.globe} size={12} stroke={2.2} /> Public</span>;
}

/**
 * The catalogue of public channels: find one by its name or description and join without an invitation.
 * What is listed here (name, description, picture, number of subscribers) is what each owner chose to show.
 */
export function Channels({ onClose, onOpen, onNew }: { onClose: () => void; onOpen: (id: string) => void; onNew: () => void }) {
  useEngine();
  const [q, setQ] = useState('');
  const [list, setList] = useState<PublicChannel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<PublicChannel | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  useEffect(() => {
    const load = () => engine.listPublicChannels(q).then((l) => { setList(l); setError(null); }).catch((e) => setError(e.message));
    const t = setTimeout(load, 250);
    // The list stays current while it is open: new channels, the numbers, and where I am in by now.
    const again = setInterval(load, 8000);
    return () => { clearTimeout(t); clearInterval(again); };
  }, [q]);

  // The channel I pressed Join on opens by itself as soon as a device in it has let me in.
  const inNow = opening && engine.joinedChannel(opening);
  useEffect(() => { if (inNow && opening) onOpen(opening); }, [inNow, opening]);

  const join = async (c: PublicChannel) => {
    setError(null);
    try {
      setOpening(c.id);
      if (await engine.joinChannel(c.id, c.title)) onOpen(c.id);
    } catch (e: any) { setOpening(null); setError(e.message); }
  };

  if (report) return <ReportChannelDialog channelId={report.id} title={report.title} onClose={() => setReport(null)} />;
  return (
    <Modal title="Public channels" onClose={onClose}>
      <input name="channelsearch" placeholder="Search channels by name or description" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <ul className="plain browse channels">
        {list?.map((c) => {
          const joined = c.joined || engine.joinedChannel(c.id);
          const waiting = !joined && engine.pendingJoins.has(c.id);
          return (
            <li key={c.id} data-channel={c.id}>
              <Avatar name={c.title} src={c.icon?.startsWith('data:image/jpeg;base64,') ? c.icon : undefined} size={44} group />
              <span className="member">
                <span className="chantitle">{c.title}</span>
                {c.about && <span className="muted small chanabout">{c.about}</span>}
                <span className="muted small">{c.subscribers} {c.subscribers === 1 ? 'subscriber' : 'subscribers'}{c.full && !joined ? ' · full' : ''}</span>
              </span>
              {!joined && <button className="icon" title="Report this channel" aria-label={`Report ${c.title}`} onClick={() => setReport(c)}><Icon d={I.flag} size={18} /></button>}
              {joined ? <button className="secondary" name="openchannel" onClick={() => onOpen(c.id)}>Open</button>
                : waiting ? <button className="secondary" name="canceljoin" title="Stop waiting" onClick={() => { setOpening(null); engine.cancelJoin(c.id); }}><span className="spinner tiny" /> Joining…</button>
                : <button name="joinchannel" disabled={c.full} onClick={() => join(c)}>Join</button>}
            </li>
          );
        })}
      </ul>
      {list && list.length === 0 && (
        <div className="nobody">
          <b>{q.trim() ? 'No channel found' : 'No public channels yet'}</b>
          <span className="muted small">Start one: create a channel and make it public.</span>
          <button name="newfromcatalogue" onClick={onNew}>New Channel</button>
        </div>
      )}
      {[...engine.pendingJoins.keys()].some((id) => !engine.joinedChannel(id)) && (
        <p className="muted small" data-joinnote>Joining takes a few seconds: a device of the channel's owner or of one of its admins lets you in. If none of them is online right now, you are in as soon as one is, and the channel appears among your chats.</p>
      )}
      <p className="muted small">Public channels are open to everyone on CapeTown: anyone can join and read them. Channels that are not listed here are private, by invitation only.</p>
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

/** Report a public channel to CapeTown's moderators, from the catalogue or from inside the channel. */
export function ReportChannelDialog({ channelId, title, onClose }: { channelId: string; title: string; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const send = async () => {
    setBusy(true); setError('');
    try { await engine.reportChannel(channelId, reason, note); setDone(true); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  if (done) return (
    <Modal title="Report sent" onClose={onClose}>
      <p>Thank you. A moderator will look at it. The channel's owner is not told who reported.</p>
      <button name="reportdone" onClick={onClose}>Done</button>
    </Modal>
  );
  return (
    <Modal title={`Report ${title}`} onClose={onClose}>
      <div className="reportform">
        <b>What is wrong with this channel?</b>
        {REASONS.map((r) => (
          <label key={r.id} className="checkrow"><input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} /> <span>{r.label}</span></label>
        ))}
        <textarea name="note" placeholder="Add a note for the moderators (optional)" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="muted small reportnote">
          The moderators see the reason, your note, and what the channel shows in the catalogue. A public channel is open to everyone, so a moderator can also join it and read it. They are not told who reported.
        </p>
        <button name="sendreport" disabled={!reason || busy} onClick={send}>{busy ? 'Sending…' : 'Send report'}</button>
        {error && <p className="error">{error}</p>}
      </div>
    </Modal>
  );
}
