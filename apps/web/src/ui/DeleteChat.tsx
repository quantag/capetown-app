// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine, type Conversation } from '../lib/engine';
import { convTitle } from './Main';

/**
 * Asks before a chat is deleted or a group or a channel is left. A chat with one person can go "for me" (the other
 * person keeps everything) or "for both" (what I sent goes from their devices too; what they wrote stays theirs).
 */
export function DeleteChatAsk({ conv: c, onClose, onDone }: { conv: Conversation; onClose: () => void; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const group = c.kind === 'group', what = c.isChannel ? 'channel' : 'group', name = convTitle(c);
  const go = (both: boolean) => { setBusy(true); setError(''); engine.leave(c.id, both).then(() => { onClose(); onDone?.(); }, (e) => { setBusy(false); setError(e.message); }); };
  return (
    <div className="backdrop" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal confirm goneask" onClick={(e) => e.stopPropagation()}>
        <b>{group ? `Leave ${name}?` : `Delete the chat with ${name}?`}</b>
        {group ? (
          <>
            <p className="muted small">{engine.isChannelOwner(c) ? 'You are the owner of this channel. It stays for its subscribers, but with no owner to run it. It goes from all your devices.'
              : `You will get no more ${c.isChannel ? 'posts' : 'messages'} from this ${what}, and it goes from all your devices. Someone in the ${what} can add you again.`}</p>
            <button className="dangerbtn" name="goneyes" disabled={busy} onClick={() => go(false)}>Leave {what}</button>
          </>
        ) : (
          <>
            <button className="dangerbtn" name="goneboth" disabled={busy} onClick={() => go(true)}>Delete for me and {name}</button>
            <button className="secondary" name="goneyes" disabled={busy} onClick={() => go(false)}>Delete for me</button>
          </>
        )}
        <button className="link" onClick={onClose}>Cancel</button>
        {!group && <p className="muted small">"For me": the chat goes from all your devices, and {name} keeps their copy. Its files stay on your Disk. "For me and {name}" also asks their devices to remove the messages you sent; they go when their app is next online, and what they wrote stays with them. To talk again later, they have to write to you first.</p>}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
