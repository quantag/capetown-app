// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine, TIMER_CHOICES, timerLabel, type Conversation } from '../lib/engine';

/** The chat's disappearing-messages timer: a choice of times, and a plain note on what it does and does not do. */
export function TimerSetting({ conv }: { conv: Conversation }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const secs = conv.timer?.secs ?? 0;
  const choices = TIMER_CHOICES.some((c) => c.secs === secs) ? TIMER_CHOICES : [...TIMER_CHOICES, { secs, label: timerLabel(secs) }];
  return (
    <div className="timerset">
      <label className="timerrow">
        <span className="grow">Disappearing Messages</span>
        <select name="timer" value={secs} disabled={busy} onChange={(e) => { setBusy(true); setError(''); engine.setTimer(conv.id, Number(e.target.value)).catch((x) => setError(x.message)).finally(() => setBusy(false)); }}>
          {choices.map((c) => <option key={c.secs} value={c.secs}>{c.label}</option>)}
        </select>
      </label>
      <p className="muted small">
        {secs
          ? `New messages are deleted from every device in this chat ${timerLabel(secs)} after they are sent. A device that is switched off deletes them when the app is next opened.`
          : 'When on, new messages are deleted from every device in this chat after the time you choose.'}
        {' '}Anyone here can change this. It does not stop someone from copying or photographing a message before it goes.
      </p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
