// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { squarePhoto } from '../lib/photo';
import { engine, type Contact } from '../lib/engine';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { I, Icon } from './icons';
import { openProfile } from './profileBus';

/** My contact list: add by email or @username, rename, remove, block, and message or call. */
export function Contacts({ onClose, onOpen, onCall }: { onClose: () => void; onOpen: (convId: string) => void; onCall: (convId: string, video: boolean) => void }) {
  useEngine();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [alias, setAlias] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const load = () => document.visibilityState === 'visible' && engine.refreshPresence([...engine.contacts.keys()].filter((u) => engine.isContact(u))).catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const chatWith = (c: Contact) => engine.createConversation('direct', [c.id]);

  const f = filter.trim().toLowerCase();
  const list = [...engine.contacts.values()]
    .filter((c) => c.saved && c.id !== engine.me!.id)
    .filter((c) => !f || [c.alias, c.name, c.username, c.email].some((x) => x?.toLowerCase().includes(f)))
    .sort((a, b) => engine.nameOf(a.id).localeCompare(engine.nameOf(b.id)));

  return (
    <Modal title="Contacts" onClose={onClose}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => { await engine.addContact(query.trim()); setQuery(''); }); }}>
        <input name="who" placeholder="Add by email or @username" value={query} onChange={(e) => setQuery(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button disabled={busy || !query.trim()}>Add</button>
      </form>
      {list.length > 6 && <input placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      {list.length === 0 && <p className="groupnote center">No contacts yet. Add someone above, from Browse, or from a chat's info.</p>}
      {list.length > 0 && (
        <div className="group contacts">
          {list.map((c) => (
            <div key={c.id} className="contact">
              <div className="item" onClick={() => openProfile(c.id)}>
                <Avatar name={engine.nameOf(c.id)} src={engine.avatarOf(c.id)} size={42} />
                {editing === c.id ? (
                  <form className="row grow" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); run(async () => { await engine.updateContact(c.id, { alias }); setEditing(null); }); }}>
                    <input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder={c.name} autoFocus maxLength={64} />
                    <button>Save</button>
                  </form>
                ) : (
                  <span className="member grow">
                    <b>{engine.nameOf(c.id)}</b>
                    <span className={`muted small ${engine.statusOf(c.id) === 'online' ? 'online' : ''}`}>{engine.statusOf(c.id) || (c.username ? `@${c.username}` : '')}</span>
                  </span>
                )}
                <label className="round small" role="button" title={c.myPhoto ? 'Change the photo you set' : 'Set your own photo for this contact'} onClick={(e) => e.stopPropagation()}>
                  <Icon d={I.photo} size={19} />
                  <input type="file" name="contactphoto" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => engine.setContactPhoto(c.id, await squarePhoto(f))); }} />
                </label>
                {c.myPhoto && <button className="round small" name="resetphoto" title="Reset to their own photo" disabled={busy} onClick={(e) => { e.stopPropagation(); run(() => engine.setContactPhoto(c.id, null)); }}><Icon d={I.close} size={19} /></button>}
                <button className="round small" title="Message" disabled={busy} onClick={(e) => { e.stopPropagation(); run(async () => onOpen(await chatWith(c))); }}><Icon d={I.chats} size={19} /></button>
                <button className="round small" title="Call" disabled={busy} onClick={(e) => { e.stopPropagation(); run(async () => onCall(await chatWith(c), false)); }}><Icon d={I.phone} size={19} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}
