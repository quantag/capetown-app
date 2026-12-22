// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { unb64 } from '../lib/bytes';
import { engine, type Conversation } from '../lib/engine';
import { safetyNumber } from '../lib/identity';
import { squarePhoto } from '../lib/photo';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { PeoplePicker } from './PeoplePicker';
import { convTitle } from './Main';
import { openBackground, openProfile } from './profileBus';
import { TimerSetting } from './Timer';

const handle = (u?: string | null) => (u ? `@${u} · ` : '');

export function ConversationInfo({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  useEngine();
  const [verify, setVerify] = useState<string | null>(null);
  const [title, setTitle] = useState(conv.title ?? '');
  const [adding, setAdding] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const others = conv.userIds.filter((u) => u !== engine.me?.id);

  // Refresh names, photos and usernames from the directory when the info opens.
  const [, refreshed] = useState(0);
  useEffect(() => {
    const ask = engine.peersOf(conv, others);
    if (ask.length) engine.directory(ask).then(() => refreshed((x) => x + 1)).catch(() => {});
  }, [conv.id]);

  const run = (fn: () => Promise<unknown>) => fn().catch((e) => setError(e.message));
  // The picture: what goes wrong is said next to it, not at the end of a long window where nobody looks.
  const [iconBusy, setIconBusy] = useState(false);
  const [iconError, setIconError] = useState<string | null>(null);
  const pickIcon = async (f: File) => {
    setIconError(null); setIconBusy(true);
    try { await engine.setIcon(conv.id, await squarePhoto(f)); } catch (e: any) { setIconError(e?.message || 'The picture could not be set.'); } finally { setIconBusy(false); }
  };

  if (verify) return <Verify userId={verify} onClose={() => setVerify(null)} />;

  const ch = !!conv.isChannel;
  const iPost = engine.canPost(conv);
  const owner = engine.isChannelOwner(conv);
  const admins = conv.channel?.admins ?? [];
  const role = (u: string) => (!ch ? '' : u === conv.channelOwner ? 'owner' : admins.includes(u) ? 'admin' : '');
  // In a channel subscribers are shown a number, not each other. Owner and admins see the list.
  const showList = !ch || iPost;
  const noun = ch ? 'channel' : 'group';
  const icon = engine.iconOf(conv);

  return (
    <Modal title={convTitle(conv)} onClose={onClose}>
      {ch && (
        <p className="muted small channelnote">
          Channel · {conv.userIds.length} {conv.userIds.length === 1 ? 'subscriber' : 'subscribers'}. Only the owner and admins post. Posts are end-to-end encrypted.
          {!iPost && ' Other subscribers are not shown to you. Reactions are counted without names.'}
        </p>
      )}
      {conv.kind === 'group' && !conv.saved && (
        <div className="row groupicon">
          <Avatar name={convTitle(conv)} src={icon} size={72} group />
          {!conv.left && iPost && (
            <div className="iconbtns">
              <label className="link" role="button" aria-disabled={iconBusy}>
                {iconBusy ? 'Setting picture…' : icon ? 'Change picture' : 'Set picture'}
                <input type="file" name="groupicon" accept="image/*" hidden disabled={iconBusy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pickIcon(f); }} />
              </label>
              {icon && !iconBusy && <button className="link danger" name="removeicon" onClick={() => { setIconError(null); engine.setIcon(conv.id, null).catch((er) => setIconError(er.message)); }}>Remove picture</button>}
              {iconError && <span className="error small" data-iconerror role="alert">{iconError}</span>}
              <span className="muted small">{ch ? 'Subscribers see it. ' : 'Everyone in the group sees it. '}End-to-end encrypted.</span>
            </div>
          )}
        </div>
      )}
      {conv.kind === 'group' && !conv.left && iPost && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); run(() => engine.setTitle(conv.id, title.trim())); }}>
          <input name="grouptitle" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={ch ? 'Channel name' : 'Group name'} maxLength={100} />
          <button disabled={!title.trim() || title.trim() === (conv.title ?? '')}>Rename</button>
        </form>
      )}
      {conv.kind === 'group' && ch && !showList && (
        <ul className="plain members">
          {[conv.channelOwner, ...admins].filter((u): u is string => !!u && conv.userIds.includes(u)).map((u) => (
            <li key={u}>
              <span className="memberlink" onClick={() => u !== engine.me!.id && openProfile(u)}>
                <Avatar name={engine.nameOf(u)} src={engine.avatarOf(u)} size={28} />
                <span className="member">{engine.nameOf(u)}</span>
              </span>
              <span className="tag">{role(u)}</span>
            </li>
          ))}
        </ul>
      )}
      {conv.kind === 'group' && showList && (
        <>
          <b>{ch ? 'Subscribers' : 'Members'}</b>
          <ul className="plain members">
            {[engine.me!.id, ...others].map((u) => {
              const c = engine.contacts.get(u);
              return (
                <li key={u} data-user={u}>
                  <span className="memberlink" onClick={() => u !== engine.me!.id && openProfile(u)}>
                    <Avatar name={engine.nameOf(u)} src={engine.avatarOf(u)} size={28} />
                    <span className="member">{u === engine.me!.id ? 'You' : engine.nameOf(u)}{c?.username && u !== engine.me!.id && <span className="muted small"> {handle(c.username).replace(' · ', '')}</span>}</span>
                  </span>
                  {role(u) && <span className="tag">{role(u)}</span>}
                  {c?.changedKey && <span className="tag warn">key changed</span>}
                  {owner && u !== engine.me!.id && !conv.left && (
                    <button className="link" name="toggleadmin" onClick={() => run(() => engine.setChannelAdmins(conv.id, admins.includes(u) ? admins.filter((a) => a !== u) : [...admins, u]))}>{admins.includes(u) ? 'remove admin' : 'make admin'}</button>
                  )}
                  {u !== engine.me!.id && !conv.left && (!ch || (iPost && u !== conv.channelOwner)) && (
                    <button className="link danger" name="removemember" onClick={() => confirm(`Remove ${engine.nameOf(u)} from the ${noun}?`) && run(async () => { if (owner && admins.includes(u)) await engine.setChannelAdmins(conv.id, admins.filter((a) => a !== u)); await engine.removeUser(conv.id, u); })}>remove</button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {conv.kind === 'group' && !conv.left && iPost && (
        <>
          <b>{ch ? 'Add subscribers' : 'Add members'}</b>
          <PeoplePicker selected={adding} onChange={setAdding} exclude={conv.userIds} />
          {adding.length > 0 && <button name="addpeople" onClick={() => run(async () => { await engine.addUsers(conv.id, adding); setAdding([]); })}>Add {adding.length} {adding.length === 1 ? 'person' : 'people'} to the {noun}</button>}
        </>
      )}
      {!conv.left && !conv.saved && (!ch || iPost) && <TimerSetting conv={conv} />}
      <button className="secondary" name="chatbg" onClick={() => { onClose(); openBackground(conv.id); }}>Chat Background</button>
      {!conv.left && <button className="danger" onClick={() => run(async () => { await engine.leave(conv.id); onClose(); })}>{ch ? 'Leave channel' : conv.kind === 'group' ? 'Leave group' : 'Delete chat'}</button>}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

export function Verify({ userId, onClose }: { userId: string; onClose: () => void }) {
  useEngine();
  const c = engine.contacts.get(userId)!;
  const [num, setNum] = useState('');
  const [qr, setQr] = useState('');
  const key = c?.changedKey ?? c?.identityKey;
  useEffect(() => {
    if (!key || !engine.me?.identityKey) return;
    safetyNumber({ userId: engine.me.id, key: unb64(engine.me.identityKey) }, { userId, key: unb64(key) }).then((n) => {
      setNum(n);
      QRCode.toDataURL(`capetown-safety:${n.replace(/ /g, '')}`, { margin: 1, width: 220 }).then(setQr);
    });
  }, [key]);
  if (!c) return null;
  return (
    <Modal title={`Verify ${c.name}`} onClose={onClose}>
      {c.changedKey && (
        <div className="warn">
          <p>{c.name}'s security key changed. This happens when they start a new identity after losing their devices. It could also mean someone is trying to intercept your messages. Compare the new safety number in person or by a call before continuing.</p>
          {engine.canAcceptKey(userId) && <button onClick={() => engine.acceptKeyChange(userId)}>Accept new key</button>}
        </div>
      )}
      <p>Compare these numbers with {c.name}, in person or on a call. If they match, your chats are end-to-end encrypted with them and nobody is in the middle.</p>
      <div className="safety">{num || '…'}</div>
      {qr && <img src={qr} alt="safety number QR" className="qr" />}
      {!c.changedKey && (
        <label className="row">
          <input type="checkbox" checked={c.verified} onChange={(e) => engine.setVerified(userId, e.target.checked)} /> Mark as verified
        </label>
      )}
    </Modal>
  );
}
