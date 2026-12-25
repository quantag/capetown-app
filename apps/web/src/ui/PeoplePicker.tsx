// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine } from '../lib/engine';
import { Avatar } from './Avatar';

/** My contacts, most useful first: saved ones and people I have a chat with. */
export function myPeople(exclude: string[] = []): string[] {
  const me = engine.me!.id;
  return [...engine.contacts.values()]
    .filter((c) => c.id !== me && !exclude.includes(c.id) && !engine.blocked.has(c.id) && engine.isContact(c.id))
    .sort((a, b) => engine.nameOf(a.id).localeCompare(engine.nameOf(b.id)))
    .map((c) => c.id);
}

/**
 * Pick people from Contacts with search and checkboxes. Someone who isn't a contact yet can be added by typing
 * their email or @username. With `single`, a tap picks one person right away (new chat).
 */
export function PeoplePicker({ selected, onChange, exclude, single, action, onPick }: {
  selected: string[]; onChange: (ids: string[]) => void; exclude?: string[]; single?: boolean; /** The word on the button (single). */ action?: string; onPick?: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const f = q.trim().toLowerCase().replace(/^@/, '');
  const people = [...new Set([...selected, ...myPeople(exclude)])];
  const shown = people.filter((u) => {
    const c = engine.contacts.get(u);
    return !f || [engine.nameOf(u), c?.name, c?.username].some((x) => x?.toLowerCase().includes(f));
  });
  const toggle = (u: string) => {
    if (single) return onPick?.(u);
    onChange(selected.includes(u) ? selected.filter((x) => x !== u) : [...selected, u]);
  };
  const lookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const u = await engine.lookupUser(q.trim());
      if (u.id === engine.me!.id) throw new Error("That's you.");
      if (exclude?.includes(u.id)) throw new Error('Already in this group.');
      if (!engine.contacts.has(u.id)) await engine.directory([u.id]);
      setQ('');
      if (single) onPick?.(u.id);
      else if (!selected.includes(u.id)) onChange([...selected, u.id]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="peoplepicker">
      <form onSubmit={lookup} className="row">
        <input type="text" name="who" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Search, email or @username" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <button disabled={busy || !q.trim()}>{single ? action ?? 'Start' : 'Add'}</button>
      </form>
      {error && <p className="error">{error}</p>}
      <div className="peoplelist">
        {shown.map((u) => (
          <label key={u} className="person" onClick={single ? () => toggle(u) : undefined}>
            <Avatar name={engine.nameOf(u)} src={engine.avatarOf(u)} size={38} />
            <span className="grow">
              {engine.nameOf(u)}
              {engine.contacts.get(u)?.username && <span className="muted small"> @{engine.contacts.get(u)!.username}</span>}
            </span>
            {!single && <input type="checkbox" className="tick" checked={selected.includes(u)} onChange={() => toggle(u)} />}
          </label>
        ))}
        {shown.length === 0 && <p className="muted small">{people.length ? 'No contact matches. Press the button to look up this email or @username.' : 'No contacts yet. Type an email or @username.'}</p>}
      </div>
    </div>
  );
}
