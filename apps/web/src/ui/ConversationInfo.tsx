// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { DeleteChatAsk } from './DeleteChat';
import QRCode from 'qrcode';
import { unb64 } from '../lib/bytes';
import { CHANNEL_ABOUT_MAX, VIEWS_MAX_PEOPLE, engine, type Conversation } from '../lib/engine';
import { safetyNumber } from '../lib/identity';
import { pastedPicture, pasteKeys, squarePhoto } from '../lib/photo';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { PeoplePicker } from './PeoplePicker';
import { convTitle } from './Main';
import { openBackground, openProfile } from './profileBus';
import { TimerSetting } from './Timer';
import { PublicMark, ReportChannelDialog } from './Channels';

const handle = (u?: string | null) => (u ? `@${u} · ` : '');

export function ConversationInfo({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  useEngine();
  const [verify, setVerify] = useState<string | null>(null);
  const [title, setTitle] = useState(conv.title ?? '');
  const [adding, setAdding] = useState<string[]>([]);
  const [askLeave, setAskLeave] = useState(false);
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

  // A copied picture pasted anywhere in this window (Ctrl+V) becomes the picture, for those who may change it.
  const mayIcon = conv.kind === 'group' && !conv.saved && !conv.left && engine.canPost(conv);
  const pasteRef = useRef({ busy: iconBusy, pick: pickIcon });
  pasteRef.current = { busy: iconBusy, pick: pickIcon };
  useEffect(() => {
    if (!mayIcon || verify) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = pastedPicture(e);
      if (!f) return;
      e.preventDefault();
      if (!pasteRef.current.busy) pasteRef.current.pick(f);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [mayIcon, !!verify]);
  const keys = pasteKeys();

  // Private or public: the owner's choice, at any time.
  const pub = engine.isPublic(conv);
  const mine = engine.isChannelOwner(conv);
  const [about, setAbout] = useState(conv.pubAbout ?? '');
  const [typeBusy, setTypeBusy] = useState(false);
  const [typeError, setTypeError] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    if (!mine || !engine.config.publicChannels) return;
    engine.channelListing(conv.id).then((l) => { setRemoved(l.removed); if (l.public) setAbout((a) => a || l.about); }).catch(() => {});
  }, [conv.id, mine]);
  const setType = async (on: boolean) => {
    if (on === pub) return;
    const ask = on
      ? 'Make this channel public?\n\nAnyone on CapeTown will be able to find it, join without an invitation and read what is posted from now on. Its name, picture and description will be shown to everyone. Posts made until now stay with those who are here already.\n\nYou can make it private again at any time. People who joined meanwhile stay.'
      : 'Make this channel private?\n\nIt leaves the list of public channels and new people join by invitation only. Everyone who is here stays and keeps what they have read.';
    if (!confirm(ask)) return;
    setTypeBusy(true); setTypeError(null);
    try { await engine.setChannelPublic(conv.id, on, about); } catch (e: any) { setTypeError(e.message); } finally { setTypeBusy(false); }
  };
  const saveAbout = async () => {
    setTypeBusy(true); setTypeError(null);
    try { await engine.setChannelPublic(conv.id, true, about); } catch (e: any) { setTypeError(e.message); } finally { setTypeBusy(false); }
  };

  if (verify) return <Verify userId={verify} onClose={() => setVerify(null)} />;
  if (reporting) return <ReportChannelDialog channelId={conv.id} title={convTitle(conv)} onClose={() => setReporting(false)} />;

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
          {pub ? <><PublicMark /> channel</> : 'Private channel'} · {conv.userIds.length} {conv.userIds.length === 1 ? 'subscriber' : 'subscribers'}. Only the owner and admins post.
          {pub
            ? ' Anyone on CapeTown can find this channel, join it and read what is posted, so do not treat it as private. Posts travel encrypted, but the door is open to everyone.'
            : ' By invitation only. Posts are end-to-end encrypted.'}
          {!iPost && ' Other subscribers are not shown to you. Reactions are counted without names.'}
          {!iPost && <span className="viewsline">{engine.viewsHow(conv) === 'staff'
            ? ' When you open the channel, the owner and admins are told that you have viewed its posts. Nobody else in the channel is. To stop it, switch off "Show channel owners what I have viewed" in Settings.'
            : engine.viewsHow(conv) === 'group'
              ? ' When you open the channel, your app tells the channel that you have viewed its posts. The app shows that to the owner and admins only. To stop it, switch off "Show channel owners what I have viewed" in Settings.'
              : engine.viewsNoticeDue(conv) ? ' The owner and admins of a channel can see who has viewed a post. From this device nothing is sent until you have answered the line at the bottom of the channel.'
              : engine.viewsCounted(conv) && !engine.shareViews ? ' Your views of posts are not sent: you switched that off in Settings.'
                : engine.viewsOn(conv) ? ' Your views of posts are not sent, because you do not show everyone when you are online.' : ''}</span>}
          {iPost && (engine.viewsCounted(conv)
            ? engine.config.staffSend
              ? ' The eye on a post shows who has viewed it. Only the owner and admins get that; a subscriber can switch it off for themselves.'
              : ` The eye on a post shows who has viewed it. Views are counted in private channels of up to ${VIEWS_MAX_PEOPLE} people, from those who show everyone when they are online.`
            : ` Views of posts are counted only in private channels of up to ${VIEWS_MAX_PEOPLE} people that were never public.`)}
        </p>
      )}
      {ch && mine && !conv.left && engine.config.publicChannels && (
        <div className="chantype" data-chantype={pub ? 'public' : 'private'}>
          <b>Who can join</b>
          <label className="checkrow"><input type="radio" name="chantype" value="private" checked={!pub} disabled={typeBusy} onChange={() => setType(false)} /> <span><b>Private</b><span className="muted small"> By invitation only. Nobody else can find the channel or read it.</span></span></label>
          <label className="checkrow"><input type="radio" name="chantype" value="public" checked={pub} disabled={typeBusy || removed} onChange={() => setType(true)} /> <span><b>Public</b><span className="muted small"> Anyone on CapeTown can find it in Public Channels, join and read it.</span></span></label>
          {!removed && (
            <div className="row">
              <textarea name="chanabout" placeholder="What is this channel about? (shown in Public Channels)" maxLength={CHANNEL_ABOUT_MAX} rows={2} value={about} onChange={(e) => setAbout(e.target.value)} />
              {pub && <button name="saveabout" disabled={typeBusy || about.trim() === (conv.pubAbout ?? '')} onClick={saveAbout}>Save</button>}
            </div>
          )}
          {removed && <p className="error small" data-chanremoved role="alert">A moderator took this channel out of Public Channels. It goes on as a private channel and cannot be made public again.</p>}
          {typeBusy && <span className="muted small">Saving…</span>}
          {typeError && <span className="error small" data-typeerror role="alert">{typeError}</span>}
        </div>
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
              <span className="muted small">{pub ? 'Shown to everyone in Public Channels.' : `${ch ? 'Subscribers see it. ' : 'Everyone in the group sees it. '}End-to-end encrypted.`}{keys && <span data-pastehint> You can also paste a copied picture ({keys}).</span>}</span>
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
                    <button className="link danger" name="removemember" onClick={() => confirm(pub && owner ? `Remove ${engine.nameOf(u)} from the channel and keep them out?\n\nThey cannot join again until you add them yourself.` : `Remove ${engine.nameOf(u)} from the ${noun}?${pub ? '\n\nThe channel is public, so they can join again. Only the owner can keep someone out.' : ''}`) && run(async () => { if (pub && owner) return engine.keepOut(conv.id, u); if (owner && admins.includes(u)) await engine.setChannelAdmins(conv.id, admins.filter((a) => a !== u)); await engine.removeUser(conv.id, u); })}>remove</button>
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
      {pub && !iPost && engine.config.reports && <button className="secondary" name="reportchannel" onClick={() => setReporting(true)}>Report channel</button>}
      {askLeave && !conv.left && <DeleteChatAsk conv={conv} onClose={() => setAskLeave(false)} onDone={onClose} />}
      {!conv.left && <button className="danger" name="leavechat" onClick={() => setAskLeave(true)}>{ch ? 'Leave channel' : conv.kind === 'group' ? 'Leave group' : 'Delete chat'}</button>}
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
