// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine, type Message } from '../lib/engine';
import { REASONS } from '../lib/moderation';
import { Modal } from './Modal';
import { fmtTime } from './Main';

/**
 * Report a person to GateCape's moderators. The server can't read chats, so the moderators see only what is
 * sent from here: the reason, a note, and the messages the reporter ticks. The dialog says so before sending.
 */
export function ReportDialog({ userId, messageId, mediaId, lines, onClose }: { userId: string; messageId?: string; mediaId?: string; /** What the person wrote in the room of a game, which is kept nowhere else: these can be sent along instead of messages. */ lines?: { id: string; text: string; at: number }[]; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [recent, setRecent] = useState<{ id: string; text?: string; at: number }[]>(lines?.slice(-8).reverse() ?? []);
  const [picked, setPicked] = useState<string[]>(messageId ? [messageId] : []);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const name = engine.nameOf(userId);
  const blocked = engine.blocked.has(userId);

  useEffect(() => {
    if (mediaId || lines) return; // about a public photo or video: no messages belong to it
    // Their latest text messages in our 1:1 chat (and the one this was opened from), newest first.
    (async () => {
      const direct = [...engine.conversations.values()].find((c) => c.kind === 'direct' && !c.saved && !c.into && !c.hidden && c.userIds.includes(userId));
      const from = messageId ? [...engine.conversations.values()].find((c) => c.id !== direct?.id && c.userIds.includes(userId)) : undefined;
      const all: Message[] = [];
      for (const c of [direct, from]) if (c) all.push(...(await engine.messages(c.id)));
      const theirs = all.filter((m) => m.from === userId && m.type === 'text' && m.text && !m.once);
      const first = theirs.find((m) => m.id === messageId);
      setRecent([...(first ? [first] : []), ...theirs.filter((m) => m.id !== messageId).sort((a, b) => b.at - a.at)].slice(0, 8));
    })().catch(() => {});
  }, [userId, messageId]);

  const send = async () => {
    setBusy(true); setError('');
    try { await engine.report(userId, reason, note, lines ? [] : picked, mediaId, lines?.filter((l) => picked.includes(l.id)).map((l) => ({ text: l.text, at: l.at, mine: false }))); setDone(true); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  if (done) return (
    <Modal title="Report sent" onClose={onClose}>
      <p>Thank you. A moderator will look at it. {name} is not told who reported.</p>
      {!blocked && <button className="secondary" name="blocktoo" onClick={() => engine.block(userId).then(onClose).catch((e) => setError(e.message))}>Also block {name}</button>}
      <button name="reportdone" onClick={onClose}>Done</button>
      {error && <p className="error">{error}</p>}
    </Modal>
  );
  return (
    <Modal title={mediaId ? `Report this post of ${name}` : `Report ${name}`} onClose={onClose}>
      <div className="reportform">
        <b>What is wrong?</b>
        {REASONS.map((r) => (
          <label key={r.id} className="checkrow"><input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} /> <span>{r.label}</span></label>
        ))}
        <textarea name="note" placeholder="Add a note for the moderators (optional)" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        {recent.length > 0 && (
          <>
            <b>Send messages along (optional, up to 5)</b>
            <div className="reportmsgs">
              {recent.map((m) => (
                <label key={m.id} className="checkrow">
                  <input type="checkbox" name="evidence" checked={picked.includes(m.id)} disabled={!picked.includes(m.id) && picked.length >= 5}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id))} />
                  <span className="reportmsg"><span>{m.text}</span><span className="muted small">{fmtTime(m.at)}</span></span>
                </label>
              ))}
            </div>
          </>
        )}
        <p className="muted small reportnote">
          {mediaId ? 'The moderators see this public photo or video, the reason and your note.' : <>GateCape can't read your chats. The moderators see only what you send here: the reason, your note{picked.length ? `, and the ${picked.length} message${picked.length === 1 ? '' : 's'} you ticked, which ${picked.length === 1 ? 'is' : 'are'} ${name}'s own words, sent readable` : ''}.</>}
          They are not told who reported.
        </p>
        <button name="sendreport" disabled={!reason || busy} onClick={send}>{busy ? 'Sending…' : 'Send report'}</button>
        {error && <p className="error">{error}</p>}
      </div>
    </Modal>
  );
}
