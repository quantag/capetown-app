// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { encryptAndUpload } from '../lib/attachments';
import { engine } from '../lib/engine';
import { KINDS, asFile, download, type Kind } from '../lib/paper/files';
import { Avatar } from './Avatar';
import { convAvatar, convTitle } from './Main';
import Paper, { type SendProps } from './Paper';
import { I, Icon } from './icons';

/** Documents as the messenger has it: with a window that sends a document to a chat, as a file other programs open too. */
export default function PaperInChats({ onClose }: { onClose: () => void }) {
  return <Paper onClose={onClose} Send={SendPaper} />;
}

function SendPaper({ paper, onClose, onSent }: SendProps) {
  const [to, setTo] = useState<string | null>(null), [q, setQ] = useState(''), [kind, setKind] = useState<Kind>('docx'), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const chats = [...engine.conversations.values()].filter((c) => engine.canForwardTo(c) && !engine.isSpareSaved(c) && convTitle(c).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.lastAt - a.lastAt), saved = [...engine.conversations.values()].some((c) => c.saved);
  const chosen = to ? engine.conversations.get(to) : undefined;
  const fail = (e: any) => { if (alive.current) { setErr(e?.message ?? 'That did not work.'); setBusy(null); } };
  const send = async () => {
    if (!chosen) return;
    try {
      setErr(null); setBusy('Making the file…');
      const file = asFile(paper, kind);
      const ref = await encryptAndUpload(file, (p) => alive.current && setBusy(`Sending ${Math.round(p * 100)}%`), engine.uploadTtl(chosen.id), !!chosen.saved);
      await engine.sendFile(chosen.id, ref);
      if (alive.current) onSent(convTitle(chosen));
    } catch (e) { fail(e); }
  };
  const save = () => { try { download(asFile(paper, kind)); } catch (e) { fail(e); } };
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="modal sharepick forwardpick ppsendto" onClick={(e) => e.stopPropagation()}>
        <header><b>Send "{paper.name}"</b><button className="round flat" aria-label="Close" disabled={!!busy} onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="ppsendkind"><div className="seg">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} type="button" name={`paper-kind-${k}`} className={kind === k ? 'on' : ''} disabled={!!busy} onClick={() => setKind(k)}>{KINDS[k].label}</button>)}</div></div>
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
        <div className="ppsendacts"><button name="paper-send" disabled={!chosen || !!busy} onClick={send}>{busy ?? (chosen ? `Send to ${convTitle(chosen)}` : 'Choose a chat')}</button><button className="secondary" name="paper-send-save" disabled={!!busy} onClick={save}>Save as a file</button></div>
      </div>
    </div>
  );
}
