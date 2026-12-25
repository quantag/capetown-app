// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { downloadAndDecrypt } from '../lib/attachments';
import { engine, type Message } from '../lib/engine';
import { I, Icon } from './icons';
import { VideoPlayer } from './VideoView';

const LABEL = { message: 'message', photo: 'photo', video: 'video', file: 'file' } as const;

/** What a view-once message looks like in the chat: never its content. */
export function OnceBubble({ m, others, onOpen }: { m: Message; others: string[]; onOpen: () => void }) {
  const kind = LABEL[m.onceKind ?? 'message'];
  if (m.mine) {
    const n = m.openedBy?.length ?? 0;
    const status = n === 0 ? 'Not opened yet' : others.length <= 1 || n >= others.length ? 'Opened' : `Opened by ${n} of ${others.length}`;
    return <div className="once"><Icon d={I.once} size={22} /><div><b>View-once {kind}</b><span>{status}</span></div></div>;
  }
  if (m.opened || (!m.text && !m.file)) return <div className="once done"><Icon d={I.once} size={22} /><div><b>View-once {kind}</b><span>Opened</span></div></div>;
  return (
    <button className="once open" onClick={onOpen}>
      <Icon d={I.once} size={22} /><div><b>View-once {kind}</b><span>Tap to open</span></div>
    </button>
  );
}

/** Shows a view-once message one time. Its content is erased from this device as soon as it is on screen. */
export function OnceViewer({ m, onClose }: { m: Message; onClose: () => void }) {
  const [snap] = useState(() => ({ text: m.text, file: m.file, from: m.from }));
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    (async () => {
      if (snap.file) {
        const blob = await downloadAndDecrypt(snap.file, false); // fetch first: the sender deletes the file once it is opened
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }
      await engine.markOnceOpened(m.id);
    })().catch(() => setError('This message is no longer available.'));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);
  const f = snap.file;
  return (
    <div className="onceview" role="dialog" aria-label="View-once message">
      <div className="top">
        <Icon d={I.once} size={22} />
        <div className="grow"><b>{engine.nameOf(snap.from)}</b><span>Disappears when you close it</span></div>
        <button className="round flat" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button>
      </div>
      <div className="content" onContextMenu={(e) => e.preventDefault()}>
        {error ? <p className="muted">{error}</p> : f && !url ? <span className="spinner" /> : null}
        {f && url && (f.mime.startsWith('image/') ? <img src={url} alt="" draggable={false} />
          : f.mime.startsWith('video/') ? <VideoPlayer url={url} onError={() => setError("This device can't play this video.")} />
          : <a className="filelink" href={url} download={f.name}>⬇ {f.name}</a>)}
        {snap.text && <div className="oncetext">{snap.text}</div>}
      </div>
      <button className="closebtn" onClick={onClose}>Close</button>
    </div>
  );
}
