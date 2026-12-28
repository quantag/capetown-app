// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine, type Conversation, type Message } from '../lib/engine';
import { Icon } from './icons';

/**
 * A task that somebody gave the people of a chat (the Tasks tool, "Give in a chat"). Everyone in the chat can tick it
 * or take the tick away. This card belongs to the chat and is loaded with it; the Tasks tool itself is not.
 */
export function TodoCard({ m, conv }: { m: Message; conv: Conversation }) {
  const t = m.todo!, me = engine.me?.id, [error, setError] = useState<string | null>(null);
  const due = t.due ? new Date(`${t.due}T12:00:00`) : null, late = !!due && !t.done && t.due! < new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const who = (u: string) => (u === me ? 'you' : engine.nameOf(u));
  const tick = () => { setError(null); engine.tickGiven(conv.id, m.id, !t.done).catch((e) => setError((e as Error).message)); };
  return (
    <div className={`todocard${t.done ? ' done' : ''}`} data-todo={t.title}>
      <button type="button" className="todotick" name="todo-tick" role="checkbox" aria-checked={!!t.done} aria-label={t.done ? 'Mark the task as not done' : 'Mark the task as done'} disabled={!!conv.left} onClick={tick}>
        <Icon d={t.done ? <><circle cx="12" cy="12" r="8.500" fill="currentColor" /><path d="m8.300 12.300 2.600 2.600 4.900-5.300" stroke="var(--bubble-ink, #fff)" /></> : <circle cx="12" cy="12" r="8.500" />} size={26} />
      </button>
      <div className="todobody">
        <span className="small todokind">{t.done ? `Task, done by ${who(t.done.by)}` : m.mine ? 'Task from you' : `Task from ${engine.nameOf(m.from)}`}</span>
        <b>{t.title}</b>
        {due && <span className={`small${late ? ' tododue late' : ' tododue'}`}>Due {due.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</span>}
        {t.note && <span className="todonote">{t.note}</span>}
        {error && <span className="error small" role="alert">{error}</span>}
      </div>
    </div>
  );
}
