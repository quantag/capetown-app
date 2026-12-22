// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine } from '../lib/engine';
import { squarePhoto } from '../lib/photo';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { PeoplePicker } from './PeoplePicker';
import { I, Icon } from './icons';

/** The pencil button: start a chat with one person, or switch to New Group and tick several contacts. */
export function NewChat({ group: startGroup, channel = false, onClose, onOpen }: { group: boolean; channel?: boolean; onClose: () => void; onOpen: (id: string) => void }) {
  const [group, setGroup] = useState(startGroup);
  const [title, setTitle] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [icon, setIcon] = useState<string | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async (userId: string) => {
    setBusy(true);
    setError(null);
    try {
      onOpen(await engine.createConversation('direct', [userId]));
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      if (channel && !title.trim()) throw new Error('Give the channel a name.');
      const id = channel ? await engine.createChannel(title.trim(), people) : await engine.createConversation('group', people, title.trim() || undefined);
      // The chat exists by now; if the picture cannot be sent, it can be set again from the chat's window.
      if (icon) await engine.setIcon(id, icon).catch(console.warn);
      onOpen(id);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={channel ? 'New channel' : group ? 'New group' : 'New chat'} onClose={onClose}>
      {!group && (
        <button className="rowbtn newgroup" onClick={() => setGroup(true)}>
          <span className="tile"><Icon d={I.group} size={20} /></span><span className="grow">New Group</span><span className="chev"><Icon d={I.chevron} size={18} /></span>
        </button>
      )}
      {channel && <p className="muted small">A channel is for announcements: only you and the admins you appoint can post. Subscribers read and react, and don't see each other. By invitation only, end-to-end encrypted, up to about 500 people.</p>}
      {group && (
        <div className="row newicon">
          <label className="iconpick" role="button" title={icon ? 'Change picture' : 'Set picture'}>
            {icon ? <Avatar name={title} src={icon} size={48} group /> : <span className="avatar empty" style={{ width: 48, height: 48 }}><Icon d={I.photo} size={22} /></span>}
            <input type="file" name="newicon" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setIconError(null); squarePhoto(f).then(setIcon, (er) => setIconError(er.message)); } }} />
          </label>
          <input name="newtitle" placeholder={channel ? 'Channel name' : 'Group name (optional)'} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
        </div>
      )}
      {group && iconError && <p className="error small" data-iconerror role="alert">{iconError}</p>}
      <PeoplePicker selected={people} onChange={setPeople} single={!group} onPick={start} />
      {group && <button name="creategroup" disabled={busy || (channel ? !title.trim() : people.length === 0)} onClick={create}>{channel ? (people.length ? `Create channel with ${people.length} ${people.length === 1 ? 'subscriber' : 'subscribers'}` : 'Create channel') : people.length ? `Create group with ${people.length} ${people.length === 1 ? 'person' : 'people'}` : 'Create group'}</button>}
      <p className="muted small">People need to have signed in to CapeTown once before you can add them.</p>
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}
