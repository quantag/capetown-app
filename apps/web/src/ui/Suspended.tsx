// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine } from '../lib/engine';
import { reasonLabel } from '../lib/moderation';

/** Shown instead of the app while the account is suspended. Nothing on this device is erased. */
export function Suspended() {
  const s = engine.suspended!;
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const run = (f: () => Promise<void>) => { setBusy(true); setError(''); f().catch((e) => setError(e.message)).finally(() => setBusy(false)); };
  return (
    <div className="center">
      <div className="card suspended">
        <h2>This account is suspended</h2>
        <p className="suspendedtext">
          {s.until ? `Until ${new Date(s.until).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.` : 'Until a CapeTown admin lifts it.'} Reason: {reasonLabel(s.reason).toLowerCase()}.
        </p>
        <p className="muted small">Your chats and keys on this device are kept, and messages sent to you wait. You can't send, receive or call until it ends.</p>
        {sent ? <p className="muted">Your message was sent to the admin.</p> : (
          <>
            <textarea name="appeal" rows={3} maxLength={1000} placeholder="If you think this is a mistake, write to the admin (once)" value={text} onChange={(e) => setText(e.target.value)} />
            <button name="sendappeal" disabled={busy || !text.trim()} onClick={() => run(async () => { await engine.sendAppeal(text.trim()); setSent(true); })}>Send to the admin</button>
          </>
        )}
        <button className="secondary" name="recheck" disabled={busy} onClick={() => run(() => engine.checkSuspension())}>Check again</button>
        {deleting ? (
          <button className="dangerbtn" name="reallydelete" disabled={busy} onClick={() => run(() => engine.deleteAccount())}>Yes, delete my account and everything in it</button>
        ) : <button className="link danger" name="deleteaccount" onClick={() => setDeleting(true)}>Delete my account</button>}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
