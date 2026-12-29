// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { OfficialMark } from './Official';
import { StaffMark } from './StaffMark';
import { CoinCount } from './Coins';
import { profileLink } from '../lib/profileLink';
import { squarePhoto } from '../lib/photo';
import { useEffect, useState } from 'react';
import { downloadAndDecrypt } from '../lib/attachments';
import { BigFile } from './ChatView';
import { listMessages } from '../lib/storage';
import { engine, type Message } from '../lib/engine';
import { useEngine } from './App';
import { DeleteChatAsk } from './DeleteChat';
import { Avatar } from './Avatar';
import { Verify } from './ConversationInfo';
import { I, Icon, Tile } from './icons';
import { openBackground, openReport } from './profileBus';
import { Gallery } from './Gallery';
import { PageOf } from './PageForm';
import { ServicesOf } from './Services';
import { servicesOf } from '../lib/services';
import { birthWords, isBirth } from '../lib/birth';
import { TimerSetting } from './Timer';
import { fmtTime } from './Main';

/** A person's profile: photo, names, actions, contact management, safety number and shared media. */
export function Profile({ userId, onClose, onOpenChat, onCall }: {
  userId: string;
  onClose: () => void;
  onOpenChat: (convId: string) => void;
  onCall: (convId: string, video: boolean) => void;
}) {
  useEngine();
  useEffect(() => { engine.refreshPresence([userId]).catch(() => {}); }, [userId]);
  const [viewer, setViewer] = useState<string | null>(null);
  const [verify, setVerify] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [alias, setAlias] = useState('');
  const [media, setMedia] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = engine.contacts.get(userId);
  const direct = [...engine.conversations.values()].find((x) => x.kind === 'direct' && !x.left && !x.into && !x.hidden && x.userIds.includes(userId));
  const blocked = engine.blocked.has(userId);

  useEffect(() => {
    if (!engine.contacts.has(userId)) engine.directory([userId]).catch(() => {});
  }, [userId]);
  useEffect(() => {
    if (!direct) return setMedia([]);
    listMessages<Message>(direct.id).then((ms) => setMedia(ms.filter((m) => m.type === 'file' && m.file).sort((a, b) => b.at - a.at)));
  }, [direct?.id, direct?.lastAt]);

  const [copied, setCopied] = useState('');
  const copyLink = (username: string) => run(async () => {
    await navigator.clipboard.writeText(profileLink(username));
    setCopied('Link copied');
    // The link of a private profile is of no use to a stranger; better said now than found out later.
    await engine.lookupUser(`@${username}`).catch((e) => { if (e?.status === 404) setCopied('Link copied. The profile is private: it opens only for people who know them'); });
  });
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
  const chat = async () => direct?.id ?? (await engine.createConversation('direct', [userId]));

  if (verify) return <Verify userId={userId} onClose={() => setVerify(false)} />;
  const photo = engine.avatarOf(userId);
  const name = engine.nameOf(userId);
  const [askDelete, setAskDelete] = useState(false);
  const photos = media.filter((m) => m.file!.mime.startsWith('image/') && (m.file!.size < 10 * 1024 * 1024 || !!m.file!.thumb)).slice(0, 9);
  const files = media.filter((m) => !photos.includes(m)).slice(0, 20);

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal profilecard" onClick={(e) => e.stopPropagation()}>
        <div className="profiletop">
          <button className="round" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button>
        </div>
        <div className="body settings">
          <div className="hero">
            <button className="heroavatar" onClick={() => photo && setViewer(photo)} aria-label="Show photo">
              <Avatar name={name} src={photo} size={120} />
            </button>
            {renaming ? (
              <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => { await engine.updateContact(userId, { alias, saved: true }); setRenaming(false); }); }}>
                <input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder={c?.name} autoFocus maxLength={64} />
                <button>Save</button>
              </form>
            ) : (
              <h2>{name}{engine.emojiStatusOf(userId) && <span className="emojistatus" title="Status">{engine.emojiStatusOf(userId)}</span>}</h2>
            )}
            {c?.myPhoto && <div className="muted small" data-ownphoto="1">Photo set by you. Only you see it.</div>}
            {c?.alias && c.name && <div className="muted small">Name on their account: {c.name}</div>}
            <div className="muted">{c?.username && name !== `@${c.username}` ? `@${c.username}` : ''}</div>
            {c?.closed && <div className="privatemark" data-private>Profile is private</div>}
            <OfficialMark userId={userId} label />
            <StaffMark userId={userId} />
            {engine.aboutOf(userId) && <div className="about">{engine.aboutOf(userId)}</div>}
            <BirthOf userId={userId} />
            <CoinsOf userId={userId} />
            {engine.statusOf(userId) && <div className={`small ${engine.statusOf(userId) === 'online' ? 'online' : 'muted'}`}>{engine.statusOf(userId)}</div>}
            {c?.verified && !c.changedKey && <div className="small verified">Verified safety number</div>}
            {c?.changedKey && <div className="small error">Security key changed. Nothing is sent to them until the new key is accepted. {engine.canAcceptKey(userId) && <button className="link" name="acceptkey" onClick={() => engine.acceptKeyChange(userId).catch(console.error)}>Accept new key</button>}</div>}
            {!c?.changedKey && c?.keyChangedAt && Date.now() - c.keyChangedAt < 30 * 86_400_000 && <div className="small muted" data-keychanged>Security key changed on {new Date(c.keyChangedAt).toLocaleDateString()}</div>}
          </div>
          <div className="actions3">
            <button disabled={busy} onClick={() => run(async () => { onOpenChat(await chat()); })}><Icon d={I.chats} /><span>Message</span></button>
            <button disabled={busy || blocked} onClick={() => run(async () => onCall(await chat(), false))}><Icon d={I.phone} /><span>Call</span></button>
            <button disabled={busy || blocked} onClick={() => run(async () => onCall(await chat(), true))}><Icon d={I.video} /><span>Video</span></button>
          </div>
          <Gallery userId={userId} />
          <ServicesOf userId={userId} />
          <PageOf userId={userId} />
          <div className="group">
            {c?.saved ? (
              <button className="rowbtn" onClick={() => run(() => engine.updateContact(userId, { saved: false }))}><Tile d={I.user} color="#8e8e93" /><span className="grow">Remove from Contacts</span></button>
            ) : (
              <button className="rowbtn" onClick={() => run(() => engine.updateContact(userId, { saved: true }))}><Tile d={I.plus} color="#30a46c" /><span className="grow">Add to Contacts</span></button>
            )}
            <button className="rowbtn" onClick={() => { setAlias(c?.alias ?? ''); setRenaming(true); }}><Tile d={I.compose} color="#3390ec" /><span className="grow">Rename</span></button>
            {c?.username && <button className="rowbtn" name="copyprofile" onClick={() => copyLink(c.username!)}><Tile d={I.copy} color="#3390ec" /><span className="grow">{copied || 'Copy Link to Profile'}</span></button>}
            {c && (
              <label className="rowbtn" role="button">
                <Tile d={I.photo} color="#e8833a" /><span className="grow">{c.myPhoto ? 'Change Photo' : 'Set Photo'}</span>
                <input type="file" name="contactphoto" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => engine.setContactPhoto(userId, await squarePhoto(f))); }} />
              </label>
            )}
            {c?.myPhoto && <button className="rowbtn" name="resetphoto" onClick={() => run(() => engine.setContactPhoto(userId, null))}><Tile d={I.close} color="#8e8e93" /><span className="grow">Reset Photo</span></button>}
            {direct && <button className="rowbtn" name="chatbg" onClick={() => { onClose(); openBackground(direct.id); }}><Tile d={I.photo} color="#a05fc7" /><span className="grow">Chat Background</span></button>}
            {direct && !direct.left && <div className="rowbtn timerwrap"><Tile d={I.clock} color="#e8833a" /><TimerSetting conv={direct} /></div>}
            <button className="rowbtn" onClick={() => setVerify(true)}><Tile d={I.lock} color="#30a46c" /><span className="grow">Safety Number</span></button>
            {blocked ? (
              <button className="rowbtn" onClick={() => run(() => engine.unblock(userId))}><Tile d={I.block} color="#8e8e93" /><span className="grow">Unblock</span></button>
            ) : (
              <button className="rowbtn danger" onClick={() => confirm(`Block ${name}? Their calls won't ring and new chats from them are refused.`) && run(() => engine.block(userId))}><Tile d={I.block} color="#e5484d" /><span className="grow">Block</span></button>
            )}
            {engine.config.reports && <button className="rowbtn danger" name="report" onClick={() => { onClose(); openReport(userId); }}><Tile d={I.flag} color="#e5484d" /><span className="grow">Report</span></button>}
          </div>
          {photos.length > 0 && (
            <>
              <h5 className="grouptitle">Shared photos</h5>
              <div className="mediagrid">{photos.map((m) => <Thumb key={m.id} m={m} onOpen={setViewer} />)}</div>
            </>
          )}
          {files.length > 0 && (
            <>
              <h5 className="grouptitle">Shared files</h5>
              <div className="group">
                {files.map((m) => (m.file!.big ? <div key={m.id} className="rowbtn bigrow"><BigFile m={m} /></div> :
                  <button key={m.id} className="rowbtn" onClick={() => run(() => saveFile(m))}>
                    <Tile d={m.file!.mime.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(m.file!.name) ? I.video : I.attach} color="#f0a020" />
                    <span className="grow">{m.file!.name}</span>
                    <span className="muted small">{fmtTime(m.at)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {direct && (
            <div className="group">
              <button className="rowbtn danger" name="deletechat" onClick={() => setAskDelete(true)}>
                <Tile d={I.trash} color="#e5484d" /><span className="grow">Delete Chat</span>
              </button>
            </div>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </div>
      {askDelete && direct && <DeleteChatAsk conv={direct} onClose={() => setAskDelete(false)} onDone={onClose} />}
      {viewer && (
        <div className="viewer" onClick={(e) => { e.stopPropagation(); setViewer(null); }}>
          <img src={viewer} alt="" />
        </div>
      )}
    </div>
  );
}

/** Their coins as their public profile shows them. */
function CoinsOf({ userId }: { userId: string }) {
  const [n, setN] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    setN(undefined);
    if (engine.config.coins) servicesOf(userId).then((s) => { if (live) setN(s.coins); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);
  return n ? <CoinCount n={n} /> : null;
}

/** Their date of birth: as they sent it to me in our chat, or from their public page if everyone may see it. */
function BirthOf({ userId }: { userId: string }) {
  const [open, setOpen] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    setOpen(undefined);
    if (engine.config.profileBirth) servicesOf(userId).then((s) => { if (live) setOpen(s.birth); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);
  const birth = engine.birthOf(userId) ?? open;
  return isBirth(birth) ? <div className="small muted" data-birth>Date of birth: {birthWords(birth)}</div> : null;
}

function Thumb({ m, onOpen }: { m: Message; onOpen: (url: string) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u = '';
    // The official account opens nothing a stranger sent on its own.
    if (engine.me?.official && !m.mine) return;
    // A large photo stays on its small preview here; it opens in full from the chat.
    if (m.file!.size >= 10 * 1024 * 1024) { setUrl(m.file!.thumb ?? null); return; }
    downloadAndDecrypt(m.file!).then((b) => setUrl((u = URL.createObjectURL(b)))).catch(() => {});
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [m.id]);
  return <button className="thumb" onClick={() => url && onOpen(url)}>{url ? <img src={url} alt="" /> : engine.me?.official && !m.mine ? <Icon d={I.photo} /> : <span className="spinner" />}</button>;
}

async function saveFile(m: Message) {
  const b = await downloadAndDecrypt(m.file!);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = m.file!.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
