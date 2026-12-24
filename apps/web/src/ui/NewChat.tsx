// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { CHANNEL_ABOUT_MAX, engine } from '../lib/engine';
import { pastedPicture, pasteKeys, squarePhoto } from '../lib/photo';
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
  // A channel is private unless its owner says otherwise; the owner can switch later, both ways.
  const [isPublic, setIsPublic] = useState(false);
  const [about, setAbout] = useState('');
  const canPublic = channel && !!engine.config.publicChannels;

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
  // A copied picture pasted into this window (Ctrl+V) becomes the picture of the new group or channel.
  useEffect(() => {
    if (!group) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = pastedPicture(e);
      if (!f) return;
      e.preventDefault();
      setIconError(null);
      squarePhoto(f).then(setIcon, (er) => setIconError(er.message));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [group]);
  const keys = pasteKeys();

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      if (channel && !title.trim()) throw new Error('Give the channel a name.');
      const id = channel ? await engine.createChannel(title.trim(), people) : await engine.createConversation('group', people, title.trim() || undefined);
      // The chat exists by now; if the picture cannot be sent, it can be set again from the chat's window.
      if (icon) await engine.setIcon(id, icon).catch(console.warn);
      // The channel exists by now; if it cannot be listed, it stays private and can be made public from its window.
      if (channel && isPublic) await engine.setChannelPublic(id, true, about).catch((e) => alert(`The channel was created, but it could not be made public: ${e.message}`));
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
      {channel && <p className="muted small">A channel is for announcements: only you and the admins you appoint can post. Subscribers read and react, and don't see each other. End-to-end encrypted, up to about 500 people.</p>}
      {canPublic && (
        <div className="chantype" role="radiogroup" aria-label="Channel type">
          <label className="checkrow"><input type="radio" name="chantype" value="private" checked={!isPublic} onChange={() => setIsPublic(false)} /> <span><b>Private</b><span className="muted small"> People join by invitation only. Nobody else can find the channel or read it.</span></span></label>
          <label className="checkrow"><input type="radio" name="chantype" value="public" checked={isPublic} onChange={() => setIsPublic(true)} /> <span><b>Public</b><span className="muted small"> Anyone on CapeTown can find it in Public Channels, join and read it. Its name, picture and description are shown to everyone.</span></span></label>
          {isPublic && <textarea name="chanabout" placeholder="What is this channel about? (shown in Public Channels)" maxLength={CHANNEL_ABOUT_MAX} rows={2} value={about} onChange={(e) => setAbout(e.target.value)} />}
          <p className="muted small">You can switch between private and public at any time.</p>
        </div>
      )}
      {group && (
        <div className="row newicon">
          <label className="iconpick" role="button" title={`${icon ? 'Change picture' : 'Set picture'}${keys ? `, or paste one (${keys})` : ''}`}>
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
