// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dateTime } from '../lib/time';
import { Help } from './Help';
import { COPY_HISTORY_DEFAULT, CopyHistoryChoice } from './CopyHistory';
import { SOURCE_URL } from './Landing';
import { COPYRIGHT } from '../lib/site';
import { goHome, movedHere } from '../lib/place';
import { MovedSteps } from './Moved';
import { messageSound, messageSoundOn, setMessageSound } from '../lib/messageSound';
import { SKINS, getSkin, getTheme, setSkin, setTheme } from '../lib/theme';
import { animWanted, setAnimWanted } from '../lib/animEmoji';
import { EmojiPicker } from './EmojiPicker';
import { AppLock } from './AppLock';
import { lockConfig } from '../lib/applock';
import { useEffect, useRef, useState, type ReactNode, Suspense, lazy } from 'react';
import { nativeApp } from '../lib/nativeApp';
import { PageForm, Vis } from './PageForm';
import { MyCoins } from './Coins';
import { profileLink } from '../lib/profileLink';
import { api, type Privacy as PrivacyT, type Who } from '../lib/api';
import { ABOUT_MAX, URGENT_PER_HOUR, engine } from '../lib/engine';
import { fileClear, fileStats } from '../lib/storage';

const fmtBytes = (n: number) => (n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
import { INFO_URL } from '../lib/site';
import { I, Icon, Tile } from './icons';
import { BUILD, RELEASES, VERSION } from '../lib/update';
import { Passkeys } from './Passkeys';
import { SignIns } from './SignIns';
import { ServicesForm } from './Services';
import { DayPick } from './DayPick';
import { isBirth, type BirthFor } from '../lib/birth';
import { myPage } from '../lib/page';
import { Moderation } from './Moderation';
import { ScreenTime } from './ScreenTime';
import { modMe } from '../lib/moderation';
import type { DiskRoom } from '../lib/disk/room';
import { go } from './profileBus';
import { DevicePicker } from './DevicePicker';
import { StaffMark } from './StaffMark';
import { Avatar } from './Avatar';
import { squarePhoto } from '../lib/photo';
import { Gallery } from './Gallery';
import { ScanDevice } from './LinkDevice';


/** Businesses are fetched when their page is opened. */
const Businesses = lazy(() => import('./Business'));
const AppUse = lazy(() => import('./AppUse'));
const FigureEditor = lazy(() => import('./FigureEditor'));

interface Device { id: string; name: string; approved: boolean; approvedBy?: string | null; linkCode: string | null; signatureKey: string; lastSeen: string }

export type SettingsTab = 'calls' | 'contacts';

/** The Settings tab: profile header, grouped rows, and sub-pages. */
export function Settings({ onTab, start, onOpenChat, business }: { onTab?: (t: SettingsTab) => void; start?: 'profile' | 'help' | 'devices' | 'signins' | 'passkeys' | 'business'; onOpenChat?: (convId: string) => void; /** With start 'business': the one to open. */ business?: string }) {
  const [page, setPage] = useState<'home' | 'profile' | 'devices' | 'notifications' | 'privacy' | 'blocked' | 'whatsnew' | 'stories' | 'delete' | 'storage' | 'passkeys' | 'signins' | 'applock' | 'moderation' | 'backend' | 'screentime' | 'appuse' | 'help' | 'business'>(start ?? 'home');
  const [movedSteps, setMovedSteps] = useState(false);
  const [store, setStore] = useState<{ count: number; bytes: number } | null>(null);
  const [, setAnimTick] = useState(0);
  const [skinOpen, setSkinOpen] = useState(false);
  const [figure, setFigure] = useState(false);
  useEffect(() => { fileStats().then(setStore).catch(() => {}); }, [page]);
  // Staff, or someone invited to be a moderator, get a Moderation row. An older server has no such address.
  const [staffRow, setStaffRow] = useState(engine.role !== 'user');
  useEffect(() => { if (engine.config.reports) modMe().then((m) => setStaffRow(m.role !== 'user' || m.invited || m.needsPasskey)).catch(() => {}); }, []);
  const [blockQ, setBlockQ] = useState('');
  const [devices, setDevices] = useState<Device[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [copy, setCopy] = useState<Record<string, boolean>>({});
  const [scan, setScan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nick, setNick] = useState(engine.me!.username ?? '');
  const [nickMsg, setNickMsg] = useState<string | null>(null);
  const [push, setPush] = useState(engine.pushAllowed());
  const [pushNote, setPushNote] = useState('');

  // A sub-page opens at its top, not at the scroll position of the page before it.
  useEffect(() => {
    document.querySelector('.sidescroll')?.scrollTo(0, 0);
  }, [page]);
  const load = () => api<Device[]>('GET', '/devices').then((d) => { setDevices(d); setError(null); }).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    // Only when a device asks to be linked or is approved, never on every engine update.
  }, [engine.pendingDevices.map((d) => d.id).join(), engine.session?.approved]);

  const approve = async (d: Device) => {
    setError(null);
    try {
      await engine.approveDevice(d.id, d.signatureKey, (codes[d.id] ?? '').trim(), copy[d.id] ?? COPY_HISTORY_DEFAULT);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  };
  const remove = async (d: Device) => {
    if (!confirm(`Sign out "${d.name}"? It will be removed from all chats.`)) return;
    await api('DELETE', `/devices/${d.id}`).catch((e) => setError(e.message));
    // Devices it let in stay approved; offer to remove them too.
    const letIn = devices.filter((x) => x.approvedBy === d.id && x.id !== engine.session!.deviceId);
    if (letIn.length && confirm(`"${d.name}" approved ${letIn.map((x) => `"${x.name}"`).join(', ')}. Sign ${letIn.length > 1 ? 'them' : 'it'} out too?`)) {
      for (const x of letIn) await api('DELETE', `/devices/${x.id}`).catch((e) => setError(e.message));
    }
    await load();
    engine.reconcileAll().catch(() => {});
    if (await import('../lib/vault/store').then((m) => m.vaultHere()).catch(() => false)) alert('Was that device lost, or not yours? Then open the Vault, its settings, Change the master password, and tick "I have lost a device". What it could open there is worth nothing afterwards.');
  };

  const photoInput = useRef<HTMLInputElement>(null);
  const pickPhoto = async (f?: File) => {
    if (!f) return;
    try {
      await engine.setAvatar(await squarePhoto(f));
    } catch (err: any) {
      setError(err.message);
    }
  };
  const me = engine.me!;
  const sub = (title: string, body: ReactNode) => (
    <div className="settings">
      <div className="subhead">
        <button className="round" onClick={() => setPage('home')} aria-label="Back"><Icon d={I.back} /></button>
        <b>{title}</b>
        <span className="round-spacer" />
      </div>
      {body}
      {error && <p className="error">{error}</p>}
    </div>
  );

  if (page === 'profile') return sub('My Profile', (
    <>
      <div className={me.public ? 'group pad profilekind public' : 'group pad profilekind'} data-profilekind={me.public ? 'public' : 'private'}>
        <b>{me.public ? 'Your profile is public' : 'Your profile is private'}</b>
        <span className="muted small">{me.public ? 'Each part below says whether it is Public. Change the profile itself in Privacy and Security.' : 'Nothing here is public. People who find you by @username or exact email see "Profile is private" and can write to you.'}</span>
      </div>
      {/* The first thing here: the address to give to people. */}
      <h5 className="grouptitle" data-mylinktitle>Your link</h5>
      {me.username
        ? <><MyLink link={profileLink(me.username)} /><p className="groupnote">{!me.public ? 'Share it with anyone. While your profile is private it shows your @username, "Profile is private" and a Message button, and nothing else.' : engine.config.publicProfiles ? 'Share it with anyone: your page opens at this address, also without an account. Under Public page below you choose what is on it.' : 'Your profile opens at this address for anyone who is signed in to GateCape.'}</p></>
        : <p className="groupnote" data-nolink>Choose a @username below, and you get a short link to share, like {profileLink('yourname').replace(/^https?:\/\//, '')}.</p>}
      <Gallery userId={me.id} />
      <div className="group pad">
        <div className="field"><span className="muted small">{me.own ? 'Name' : 'Name (from your sign-in)'} {me.public && engine.config.profilePage ? null : <Vis kind={me.public ? 'public' : 'known'} />}</span><b>{me.name}</b>{me.own && <button className="link" name="changename" onClick={() => { const n = prompt('Your name', me.name)?.trim(); if (n && n !== me.name) { setError(null); engine.setName(n).catch((e) => setError(e.message)); } }}>Change</button>}</div>
        {me.email && <div className="field"><span className="muted small">Email <Vis kind="me" /></span><span>{me.email}</span></div>}
      </div>
      <h5 className="grouptitle">Username {me.username && <Vis kind="public" />}</h5>
      <form className="group pad row" onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        setNickMsg(null);
        try {
          await engine.setUsername(nick.trim().replace(/^@/, '') || null);
          setNickMsg('Saved.');
        } catch (err: any) {
          setError(err.message);
        }
      }}>
        <input placeholder="@username" value={nick} onChange={(e) => setNick(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={33} />
        <button disabled={nick.trim().replace(/^@/, '') === (me.username ?? '')}>Save</button>
      </form>
      <p className="groupnote">{nickMsg ?? '3 to 32 letters, digits or _. People find you by your @username. With a private profile they see the @username and "Profile is private", nothing else, until you answer them.'}</p>
      {me.username && me.public && engine.config.profilePage && <><h5 className="grouptitle">Public page <Vis kind="public" /></h5><PageForm onError={setError} /></>}
      <h5 className="grouptitle">About and status <Vis kind="chats" /></h5>
      <AboutForm onError={setError} />
      <p className="groupnote">A short line about you and one emoji next to your name. They go to the people who may see your photo, end-to-end encrypted.</p>
      <BirthForm key={me.public && me.username ? 'public' : 'private'} onError={setError} />
      {engine.config.services && (
        <>
          <h5 className="grouptitle">Services {me.public && me.username && <Vis kind="public" />}</h5>
          <ServicesForm onError={setError} />
        </>
      )}
      <h5 className="grouptitle">Profile picture <Vis kind={engine.privacy.photo !== 'everyone' ? 'chats' : me.public ? 'public' : 'known'} /></h5>
      <div className="group">
        <button className="rowbtn" onClick={() => photoInput.current?.click()}><Tile d={I.camera} color="#3390ec" /><span>Change Profile Photo</span></button>
        {engine.profile.avatar && <button className="rowbtn danger" onClick={() => engine.setAvatar(null).catch((e) => setError(e.message))}><Tile d={I.close} color="#e5484d" /><span>Remove Photo</span></button>}
        {engine.canUseGooglePhoto && <button className="rowbtn" onClick={() => engine.useGooglePhoto().catch((e) => setError(e.message))}><Tile d={I.camera} color="#3390ec" /><span>Use My Sign-in Photo</span></button>}
      </div>
      <p className="groupnote">Your photo goes to the people you chat with, end-to-end encrypted. Who sees it is set in Privacy and Security.</p>
      {engine.config.disk && <DiskRow />}
      <h5 className="grouptitle">3D person <Vis kind={me.public && me.username ? 'public' : 'me'} /></h5>
      <div className="group">
        <button className="rowbtn" name="figure-edit" onClick={() => setFigure(true)}><Tile d={I.user} color="#ff9d4a" /><span>Edit my 3D person</span></button>
      </div>
      <p className="groupnote">How you look in GateCape Village, the 3D village of apps. With a public profile others there see this figure and your photo beside your @username; otherwise they see a figure with no name.</p>
      {figure && <Suspense fallback={null}><FigureEditor shownToOthers={!!me.public && !!me.username} onClose={() => setFigure(false)} onSaved={async (look) => { const { publishLook } = await import('../lib/figure/shown'); await publishLook(look); }} /></Suspense>}
      <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
    </>
  ));

  if (page === 'devices') return sub('Devices', (
    <>
      {engine.session!.approved && (
        <>
          <div className="group"><button className="rowbtn" name="scandevice" onClick={() => setScan(true)}><Tile d={I.camera} color="#3390ec" /><span>Scan QR code</span></button></div>
          <p className="groupnote">Adds a phone, tablet or computer to this account. The new device shows the code.</p>
        </>
      )}
      {scan && <ScanDevice onClose={() => { setScan(false); load(); }} />}
      <div className="group">
        {devices.map((d) => (
          <div key={d.id} className="item">
            <Tile d={I.devices} color={d.approved ? '#f0a020' : '#8e8e93'} />
            <div className="grow">
              <div>{d.name} {d.id === engine.session!.deviceId && <span className="tag">this device</span>} {!d.approved && <span className="tag warn">waiting for approval</span>}</div>
              <div className="muted small">last seen {dateTime(d.lastSeen)}</div>
              {d.approved && d.approvedBy && <div className="muted small">approved by {devices.find((x) => x.id === d.approvedBy)?.name ?? 'a device that was removed since'}</div>}
              {!d.approved && engine.session!.approved && d.id !== engine.session!.deviceId && (
                <>
                  <div className="row">
                    <input placeholder="code shown on it" inputMode="numeric" autoCorrect="off" autoComplete="off" spellCheck={false} value={codes[d.id] ?? ''} onChange={(e) => setCodes({ ...codes, [d.id]: e.target.value })} size={8} />
                    <button onClick={() => approve(d)}>Approve</button>
                  </div>
                  <CopyHistoryChoice device={d.name} value={copy[d.id] ?? COPY_HISTORY_DEFAULT} onChange={(v) => setCopy({ ...copy, [d.id]: v })} />
                </>
              )}
            </div>
            {d.id !== engine.session!.deviceId && <button className="link danger" onClick={() => remove(d)}>Sign out</button>}
          </div>
        ))}
      </div>
      <p className="groupnote">New devices are approved from any device that is already approved, by scanning the QR code the new one shows or typing its number. Your chat list and contacts move to it end-to-end encrypted, and your old messages too if you leave that ticked.</p>
      {engine.me?.official && engine.session!.approved && <LinkCode />}
    </>
  ));

  if (page === 'notifications') return sub('Notifications and Sounds', (
    <>
      <h5 className="grouptitle">Notifications</h5>
      <div className="group pad">
        {push ? (
          <>
            <p className="small">Enabled. Notifications never include message text.</p>
            {engine.config.pushTest && <button className="secondary" name="testpush" onClick={() => { setPushNote('Sending…'); engine.testPush().then(setPushNote).catch((e) => setPushNote(e.message)); }}>Send test notification</button>}
            {pushNote && <p className="small" data-pushnote="1">{pushNote}</p>}
            {!nativeApp() && <p className="small muted">Notifications arrive while GateCape is closed only if the browser is allowed to run in the background. On Windows the sound is the system's notification sound.</p>}
          </>
        ) : engine.pushBlocker() === 'ios-install' ? (
          <p className="small">On iPhone and iPad, notifications work only in the installed app (iOS 16.4 or newer). In Safari or Chrome tap <b>Share</b> → <b>Add to Home Screen</b>, then open GateCape from the Home Screen icon, sign in there and enable notifications here.</p>
        ) : engine.pushBlocker() ? (
          <p className="small muted">{engine.pushBlocker() === 'not-configured' ? 'Notifications are not set up on this server.' : nativeApp() ? 'Update the GateCape app to get notifications.' : "This browser doesn't support notifications."}</p>
        ) : (
          <button onClick={() => engine.enablePush().then(setPush).catch((e) => setError(e.message))}>Enable notifications</button>
        )}
      </div>
      <h5 className="grouptitle">New messages while the app is open</h5>
      <div className="group">
        <button className="rowbtn" name="messagesound" role="switch" aria-checked={messageSoundOn()} onClick={() => { setMessageSound(!messageSoundOn()); setAnimTick((x) => x + 1); if (messageSoundOn()) messageSound(getSkin(), true); }}>
          <Tile d={I.bell} color="#7c5ac8" /><span className="grow">Message Sound</span><span className={`switch ${messageSoundOn() ? 'on' : ''}`} />
        </button>
      </div>
      <p className="groupnote">Every skin has a sound of its own. Classic has none.</p>
      <h5 className="grouptitle">Calls: microphone, camera, speaker</h5>
      <div className="group pad"><DevicePicker /></div>
    </>
  ));

  if (page === 'privacy') return sub('Privacy and Security', (
    <>
      <Privacy onError={setError} />
      <div className="group">
        <Row icon={<Tile d={I.block} color="#e5484d" />} label="Blocked Users" value={engine.blocked.size || 'None'} onClick={() => setPage('blocked')} />
        {engine.config.signIns && !me.official && <Row icon={<Tile d={I.lock} color="#3478f6" />} label="Sign-in Methods" onClick={() => setPage('signins')} />}
        {engine.config.passkeys && <Row icon={<Tile d={I.lock} color="#3d8a5f" />} label="Passkeys" onClick={() => setPage('passkeys')} />}
        <Row icon={<Tile d={I.lock} color="#5b6cff" />} label="App Lock" value={lockConfig() ? 'On' : 'Off'} onClick={() => setPage('applock')} />
        <Row icon={<Tile d={I.eye} color="#a695e7" />} label="Hide My Stories From" value={engine.storyHidden.size || 'Nobody'} onClick={() => setPage('stories')} />
        {engine.config.appUse && !me.official && <Row icon={<Tile d={I.eye} color="#0f6e8c" />} label="App Use" onClick={() => setPage('appuse')} />}
      </div>
      <p className="groupnote"><a data-privacypage href={`${INFO_URL}/privacy/`} target="_blank" rel="noopener noreferrer">What GateCape keeps about you</a></p>
    </>
  ));

  if (page === 'signins') return sub('Sign-in Methods', <SignIns />);
  if (page === 'passkeys') return sub('Passkeys', <Passkeys />);
  if (page === 'moderation') return sub('Moderation', <Moderation />);
  if (page === 'business') return sub('Businesses', <Suspense fallback={<p className="groupnote">Loading…</p>}><Businesses start={business} onOpenChat={(id) => onOpenChat?.(id)} /></Suspense>);
  if (page === 'appuse') return sub('App Use', <Suspense fallback={<p className="groupnote">Loading…</p>}><AppUse /></Suspense>);
  if (page === 'screentime') return sub('Screen Time', <ScreenTime />);
  if (page === 'applock') return sub('App Lock', <AppLock />);

  if (page === 'stories') {
    const people = [...new Set([...engine.storyAudience(), ...engine.storyHidden])].filter((u) => !engine.blocked.has(u))
      .sort((a, b) => engine.nameOf(a).localeCompare(engine.nameOf(b)));
    return (
      <div className="settings">
        <div className="subhead">
          <button className="round" onClick={() => setPage('privacy')} aria-label="Back"><Icon d={I.back} /></button>
          <b>Hide My Stories From</b>
          <span className="round-spacer" />
        </div>
        <p className="groupnote" style={{ margin: '0 14px 10px' }}>Your stories go to your contacts, end-to-end encrypted. People you tick here don't get them. Blocked users never do.</p>
        <div className="group">
          {people.length === 0 && <p className="muted pad">No contacts yet.</p>}
          {people.map((u) => (
            <label className="rowbtn" key={u}>
              <Avatar name={engine.nameOf(u)} src={engine.avatarOf(u)} size={32} />
              <span className="grow">{engine.nameOf(u)}</span>
              <input type="checkbox" className="tick" checked={engine.storyHidden.has(u)} onChange={(e) => engine.setStoryHidden(u, e.target.checked)} />
            </label>
          ))}
        </div>
      </div>
    );
  }


  if (page === 'delete') return sub('Delete My Account', <DeleteAccount />);

  if (page === 'help') return sub('Help', <Help />);

  if (page === 'whatsnew') return sub("What's New", (
    <>
      {RELEASES.map((r) => (
        <div key={r.version}>
          <p className="groupnote center" style={{ margin: "14px 14px 6px", textAlign: "left" }}>GateCape v{r.version}{r.date && ` · ${r.date}`}</p>
          <div className="group releasenotes">
            <ul>{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          </div>
        </div>
      ))}
      <p className="groupnote center">Emoji: Noto Color Emoji by Google (SIL Open Font License). Animated emoji: Noto Emoji Animation by Google, licensed under CC BY 4.0, unchanged.</p>
      <p className="groupnote center">Build {BUILD}</p>
    </>
  ));
  if (page === 'storage') return (
    <div className="settings">
      <div className="subhead">
        <button className="round" aria-label="Back" onClick={() => setPage('home')}><Icon d={I.back} /></button>
        <b>Storage</b>
        <span className="round-spacer" />
      </div>
      <div className="pagebody">
        <p><b>{store ? `${fmtBytes(store.bytes)} in ${store.count} ${store.count === 1 ? 'file' : 'files'}` : '…'}</b></p>
        <p className="muted small">Photos, voice messages and files you open are kept on this device, encrypted, so they still open after the server removes them (30 days after sending). Up to 500 MB is kept, files up to 50 MB each, and the ones opened longest ago go first. View-once messages, stories and deleted messages are never kept.</p>
        <button className="secondary" disabled={!store?.count} onClick={() => fileClear().then(fileStats).then(setStore)}>Clear local copies</button>
        <p className="muted small">Clearing frees space on this device. Files the server still has will download again when opened.</p>
      </div>
    </div>
  );
  if (page === 'blocked') return (
    <div className="settings">
      <div className="subhead">
        <button className="round" onClick={() => setPage('privacy')} aria-label="Back"><Icon d={I.back} /></button>
        <b>Blocked Users</b>
        <span className="round-spacer" />
      </div>
      <form className="group pad row" onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          const u = await engine.lookupUser(blockQ.trim());
          if (u.id === me.id) throw new Error("That's you.");
          await engine.block(u.id);
          setBlockQ('');
        } catch (err: any) {
          setError(err.message);
        }
      }}>
        <input placeholder="Block by email or @username" value={blockQ} onChange={(e) => setBlockQ(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button disabled={!blockQ.trim()}>Block</button>
      </form>
      {engine.blocked.size > 0 ? (
        <div className="group">
          {[...engine.blocked].map((u) => (
            <div key={u} className="item">
              <Avatar name={engine.nameOf(u)} src={engine.avatarOf(u)} size={38} />
              <span className="member grow">
                <b>{engine.nameOf(u)}</b>
                <span className="muted small">{engine.contacts.get(u)?.username ? `@${engine.contacts.get(u)!.username}` : ""}</span>
              </span>
              <button className="link" onClick={() => engine.unblock(u)}>Unblock</button>
            </div>
          ))}
        </div>
      ) : (
        <p className="groupnote center">Nobody is blocked.</p>
      )}
      <p className="groupnote">Blocked people can't call you, and new chats from them are refused. Your block list syncs to your other devices, end-to-end encrypted.</p>
      {error && <p className="error">{error}</p>}
    </div>
  );

  return (
    <div className="settings">
      <div className="hero">
        <button className="heroavatar" onClick={() => photoInput.current?.click()} aria-label="Change profile photo">
          <Avatar name={me.name} src={engine.avatarOf(me.id)} size={104} />
        </button>
        <h2>{me.name}</h2>
        <div className="muted">{[me.username && `@${me.username}`, me.email].filter(Boolean).join(' · ')}</div>
        <StaffMark userId={me.id} />
        <MyCoins />
      </div>
      <div className="group">
        <button className="rowbtn accent" onClick={() => photoInput.current?.click()}><span className="plainicon"><Icon d={I.camera} /></span><span>Change Profile Photo</span></button>
      </div>

      {movedHere() && (
        <div className="group">
          <Row icon={<Tile d={I.share} color="#3390ec" />} label="GateCape is now at gatecape.app" onClick={() => setMovedSteps(true)} />
        </div>
      )}
      {movedSteps && <MovedSteps onClose={() => setMovedSteps(false)} />}
      <div className="group">
        <Row icon={<Tile d={I.user} color="#e5484d" />} label="My Profile" onClick={() => setPage('profile')} />
      </div>
      <div className="group">
        <Row icon={<Tile d={I.phoneFill} color="#30a46c" />} label="Recent Calls" onClick={() => onTab?.('calls')} />
        <Row icon={<Tile d={I.devices} color="#f0a020" />} label="Devices" value={devices.length || undefined} onClick={() => setPage('devices')} />
        <Row icon={<Tile d={I.group} color="#3390ec" />} label="Contacts" onClick={() => onTab?.('contacts')} />
      </div>
      <div className="group">
        <Row icon={<Tile d={I.bell} color="#e5484d" />} label="Notifications and Sounds" onClick={() => setPage('notifications')} />
        <Row icon={<Tile d={I.smile} color="#f0a020" />} label="Animated Emoji" value={animWanted() ? 'On' : 'Off'} onClick={() => { setAnimWanted(!animWanted()); setAnimTick((x) => x + 1); }} />
        <Row icon={<Tile d={I.moon} color="#4a5a8c" />} label="Night Mode" value={getTheme() === 'dark' ? 'On' : 'Off'} onClick={() => { setTheme(getTheme() === 'dark' ? 'light' : 'dark'); setAnimTick((x) => x + 1); }} />
        <Row icon={<Tile d={I.wand} color="#7c5ac8" />} label="Skin" value={SKINS.find((k) => k.id === getSkin())!.name} onClick={() => setSkinOpen(true)} />
        {skinOpen && (
          <div className="backdrop top" onClick={() => setSkinOpen(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <header><b>Skin</b><button className="round flat" aria-label="Close" onClick={() => setSkinOpen(false)}><Icon d={I.close} /></button></header>
              <div className="body">
                <div className="skinpick">
                  {SKINS.map((k) => { const c = getTheme() === 'light' ? k.light : k.dark; return (
                    <button key={k.id} name={`skin-${k.id}`} className={getSkin() === k.id ? 'on' : ''} onClick={() => { setSkin(k.id); setAnimTick((n) => n + 1); if (messageSoundOn()) messageSound(k.id, true); }}>
                      <span className="skinprev" style={{ background: c[0] }}><i style={{ background: c[1], borderRadius: c[4] }} /><i className="me" style={{ background: c[2], borderRadius: c[4] }} /><b style={{ background: c[3] }} /></span>
                      <span>{k.name}</span><span className="small muted">{k.hint}</span>
                    </button>
                  ); })}
                </div>
                <p className="small muted">The look of the whole app, with a sound of its own for new messages. Works with Night Mode on and off. The same on all your devices.</p>
              </div>
            </div>
          </div>
        )}
        <Row icon={<Tile d={I.file} color="#3d8a5f" />} label="Storage" value={store ? fmtBytes(store.bytes) : ''} onClick={() => setPage('storage')} />
        <Row icon={<Tile d={I.lock} color="#8e8e93" />} label="Privacy and Security" value={me.public ? 'Public' : 'Private'} onClick={() => setPage('privacy')} />
        {engine.config.businesses && !me.official && <Row icon={<Tile d={I.group} color="#c2410c" />} label="Businesses" value={engine.myBusinesses.some((b) => b.state === 'invited') ? 'Invitation' : engine.myBusinesses.length || undefined} onClick={() => setPage('business')} />}
        {engine.config.screenTime && <Row icon={<Tile d={I.clock} color="#5b6cff" />} label="Screen Time" onClick={() => setPage('screentime')} />}
        {staffRow && <Row icon={<Tile d={I.shield} color="#c2410c" />} label="Moderation" onClick={() => setPage('moderation')} />}
      </div>
      <div className="group">
        <Row icon={<Tile d={I.info} color="#3390ec" />} label="Help" onClick={() => setPage('help')} />
        <Row icon={<Tile d={I.chats} color="#0f6e8c" />} label="GateCape home page" onClick={goHome} />
      </div>
      <div className="group">
        <button className="rowbtn danger" onClick={async () => {
          const unsent = await engine.historyUnsent().catch(() => false);
          // The Vault has no copy on the server: on the last device that has it, signing out is the end of it.
          const vault = !unsent && await import('../lib/vault/store').then((m) => m.vaultHere()).catch(() => false);
          if (vault && !confirm(engine.otherDeviceCount() ? 'Your Vault with passwords is deleted from this device too. Make sure that it opens on another device of yours, or save a backup first (Apps, Tools, Vault, Settings). Go on?' : 'Your Vault with passwords is only on this device. Signing out deletes it for good. Save a backup first (Apps, Tools, Vault, Settings). Go on without a backup?')) return;
          if (confirm(unsent ? 'Your chats have not been sent to your new device yet. If you sign out now, they may be lost for good. Sign out anyway?' : 'Sign out of this device? Its keys and history are deleted.')) engine.logout();
        }}>
          <Tile d={I.logout} color="#e5484d" /><span>Sign Out of This Device</span>
        </button>
        <button className="rowbtn danger" onClick={() => setPage('delete')}>
          <Tile d={I.trash} color="#e5484d" /><span>Delete My Account</span>
        </button>
      </div>
      <button className="groupnote center versionline" onClick={() => setPage('whatsnew')}>
        GateCape v{VERSION} <span className="build">({BUILD.split('-')[0]})</span> · What's new<br />End-to-end encrypted with MLS
      </button>
      <p className="groupnote center copyline">{COPYRIGHT}</p>
      {SOURCE_URL !== '' && <a className="groupnote center sourceline" href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Open source, Apache 2.0 · Source code</a>}
      <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function Row({ icon, label, value, onClick }: { icon: ReactNode; label: string; value?: ReactNode; onClick: () => void }) {
  return (
    <button className="rowbtn" onClick={onClick}>
      {icon}
      <span className="grow">{label}</span>
      {value !== undefined && <span className="muted">{value}</span>}
      <span className="chev"><Icon d={I.chevron} size={18} /></span>
    </button>
  );
}

const WHO: { value: Who; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'contacts', label: 'My contacts' },
  { value: 'nobody', label: 'Nobody' },
];

/** The address of my own public profile, to copy or to share. */
function MyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="invitelink mylink">
      <span>{link.replace(/^https?:\/\//, '')}</span>
      <button type="button" name="copymylink" onClick={() => navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>{copied ? 'Copied' : 'Copy link'}</button>
      {typeof navigator.share === 'function' && <button type="button" className="round flat" aria-label="Share" onClick={() => navigator.share({ url: link }).catch(() => {})}><Icon d={I.shareOut} /></button>}
    </div>
  );
}

/** Privacy choices. They are enforced by my own devices: the server can't read calls, photos or messages. */
function Privacy({ onError }: { onError: (e: string) => void }) {
  const p = engine.privacy;
  const set = (patch: Partial<PrivacyT>) => engine.setPrivacy({ ...p, ...patch }).catch((e) => onError(e.message));
  return (
    <section className="privacy group pad">
      <label>
        Profile
        <select name="profile" value={engine.me!.public ? 'public' : 'private'} disabled={!engine.me!.username && !engine.me!.public}
          onChange={(e) => engine.setPublic(e.target.value === 'public').catch((err) => onError(err.message))}>
          <option value="private">Private</option>
          <option value="public">Public</option>
        </select>
      </label>
      <div className="muted small">
        {engine.me!.public
          ? `Public: ${engine.config.publicProfiles ? 'anyone can open your profile by its link, also without an account, and it is' : 'It is'} listed in Browse with your name, @username and ${engine.profile.avatar ? (p.photo === 'everyone' ? 'your photo (shown without end-to-end encryption)' : 'initials instead of a photo') : 'Google photo'}, never your email. Anyone can message you directly.`
          : "Private: you are not in Browse. Whoever knows your @username or exact email sees the @username and \"Profile is private\" and can write to you; their first message arrives as a request you can accept or decline. Your name and photo show to them once you answer."}
        {!engine.me!.username && ' Set a username to be able to go public.'}
      </div>
      <label className="checkrow">
        Post-quantum encryption
        <input type="checkbox" className="tick" name="pq" checked={engine.pqOn} disabled={!engine.pqOffered} onChange={(e) => engine.setPq(e.target.checked).catch((err) => onError(err.message))} />
      </label>
      <div className="muted small pqnote">
        {!engine.pqOffered
          ? 'Not available on this server yet. It protects chats and calls against being recorded now and decrypted later with a quantum computer.'
          : <>Adds ML-KEM-768 to today's X25519 key exchange, so chats and calls recorded now stay private even from future quantum computers. A chat and its calls use it once everyone in the chat has turned this on; the chat then shows <b>PQ</b> next to its name. A chat that has switched keeps it, even if someone turns this off later, and anyone added to it afterwards joins it post-quantum whatever their own setting. A chat that still waits for someone shows <b>PQ off</b>; point at it to see for whom. Your choice applies to all your devices.{engine.pqOn && ` In use in ${engine.pqChats.pq} of ${engine.pqChats.all} chats.`}</>}
      </div>
      <label className="checkrow">
        Allow urgent calls
        <input type="checkbox" className="tick" name="urgent" checked={engine.allowUrgent} onChange={(e) => engine.setAllowUrgent(e.target.checked)} />
      </label>
      <div className="muted small">A contact can mark a call as urgent, so it rings more insistently, up to {URGENT_PER_HOUR} times an hour per person. Turned off, such calls ring like any other. This choice is kept on this device.</div>
      <label>
        Last seen and online
        <select name="lastSeen" value={engine.lastSeenPolicy} onChange={(e) => set({ lastSeen: e.target.value as Who })}>
          {WHO.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </label>
      <div className="muted small">{engine.lastSeenPolicy === 'nobody' ? "Nobody sees when you're online. You see only \"last seen recently\" for others." : "Only people you share a chat with can see it, never anyone you blocked."}</div>
      <label className="checkrow">
        Show channel owners what I have viewed
        <input type="checkbox" className="tick" name="shareviews" checked={engine.shareViews} onChange={(e) => engine.setShareViews(e.target.checked)} />
      </label>
      <div className="muted small">When you open a channel, its owner and admins see that you have viewed its posts, and when. Other subscribers do not. The server passes this on and so can tell that you opened the channel; it does that only for those who run it. Turned off, nothing is sent. This choice is kept on this device.</div>
      <label>
        Who can call me
        <select name="calls" value={p.calls} onChange={(e) => set({ calls: e.target.value as Who })}>
          {WHO.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </label>
      <label>
        Who can see my photo
        <select name="photo" value={p.photo} onChange={(e) => set({ photo: e.target.value as Who })}>
          {WHO.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </label>
      <label>
        Who can add me to groups
        <select name="groups" value={p.groups} onChange={(e) => set({ groups: e.target.value as 'everyone' | 'contacts' })}>
          {WHO.slice(0, 2).map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </label>
      <div className="muted small">"My contacts" means the people in your Contacts list. Group invitations from others arrive as requests.</div>
    </section>
  );
}

function DeleteAccount() {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await engine.deleteAccount();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <>
      <div className="group pad deletenote">
        <p><b>This permanently deletes your GateCape account.</b></p>
        <ul>
          <li>Your profile, email, @username, photo, contacts list, devices and stories are removed from the server, with every file you uploaded.</li>
          <li>All your devices are signed out and their keys and chat history are erased.</li>
          <li>You leave all your chats and groups.</li>
          <li>Messages you already sent stay on the other people's devices.</li>
          <li>Signing in again with the same Google account starts a new, empty account.</li>
        </ul>
      </div>
      <div className="group pad">
        <p className="muted small" style={{ marginTop: 0 }}>Type DELETE to confirm.</p>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DELETE" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
        <button className="dangerbtn" disabled={typed.trim() !== 'DELETE' || busy} onClick={go}>{busy ? 'Deleting…' : 'Delete My Account'}</button>
        {error && <p className="error">{error}</p>}
      </div>
    </>
  );
}

/** In My Profile, for me alone: how large my Disk is and how much of it is used. The server knows both, so the Vault is not asked. */
function DiskRow() {
  const [room, setRoom] = useState<DiskRoom | null>(null);
  const [says, setSays] = useState('');
  useEffect(() => {
    let live = true, off = () => {};
    // Fetched with this row, not with the messenger.
    void import('../lib/disk/room').then(({ diskRoom, sizeText, onDiskChanged }) => {
      if (!live) return;
      const look = () => void diskRoom().then((r) => { if (live) { setRoom(r); setSays(`${sizeText(r.used)} of ${sizeText(r.limit)} used`); } }, () => {});
      look();
      off = onDiskChanged(look);
    }, () => {});
    return () => { live = false; off(); };
  }, []);
  const part = room ? Math.min(100, (room.used / room.limit) * 100) : 0;
  return (
    <>
      <h5 className="grouptitle">Disk <Vis kind="me" /></h5>
      <div className="group">
        <button className="rowbtn diskroom" name="profile-disk" data-used={room?.used} data-limit={room?.limit} onClick={() => go({ to: 'disk' })}>
          <Tile d={I.folder} color="#3a78c2" />
          <span><span>{room ? says : 'Your Disk'}</span>{room && <i className="diskbar" role="img" aria-label={says}><i style={{ width: `${part}%` }} /></i>}</span>
        </button>
      </div>
      <p className="groupnote">{room && !room.made ? 'You have not made your Disk yet. Press to make it: then your files, and the files of your chats, are kept there.' : 'Your files and the files of your chats. Press to open it.'}</p>
    </>
  );
}

/** "About" line and emoji status in My Profile. */
function AboutForm({ onError }: { onError: (e: string | null) => void }) {
  const [about, setAbout] = useState(engine.profile.about ?? '');
  const [status, setStatus] = useState(engine.profile.status ?? '');
  const [pick, setPick] = useState(false);
  const [saved, setSaved] = useState(false);
  const changed = about.trim() !== (engine.profile.about ?? '') || status !== (engine.profile.status ?? '');
  return (
    <form className="group pad aboutform" onSubmit={async (e) => {
      e.preventDefault();
      onError(null);
      try { await engine.setAbout(about, status || null); setAbout(engine.profile.about ?? ''); setSaved(true); } catch (err: any) { onError(err.message); }
    }}>
      <div className="row">
        <button type="button" className="statusbtn" name="status" title="Emoji status" aria-label="Choose an emoji status" onClick={() => setPick(!pick)}>{status || '🙂'}</button>
        <input name="about" placeholder="About (optional)" value={about} maxLength={ABOUT_MAX} onChange={(e) => { setAbout(e.target.value); setSaved(false); }} />
      </div>
      {pick && <EmojiPicker onPick={(em) => { setStatus(em); setPick(false); setSaved(false); }} onClose={() => setPick(false)} />}
      <div className="row between">
        <span className="muted small">{status ? <button type="button" className="link" onClick={() => { setStatus(''); setSaved(false); }}>Remove status</button> : 'No status'} · {about.length}/{ABOUT_MAX}</span>
        <button disabled={!changed}>{saved && !changed ? 'Saved' : 'Save'}</button>
      </div>
    </form>
  );
}

/** Date of birth in My Profile: optional, with or without the year, and seen by nobody else until I say so. */
function BirthForm({ onError }: { onError: (e: string | null) => void }) {
  const mine = engine.profile.birth ?? '', open = !!engine.config.profileBirth && !!engine.me!.public && !!engine.me!.username;
  // Whether everyone sees it is known to the server alone: the page is erased there when the profile goes private.
  const [onPage, setOnPage] = useState<boolean | null>(open ? null : false);
  useEffect(() => { if (open) myPage().then((p) => setOnPage(!!p.birth)).catch((e) => onError(e.message)); }, [open]);
  const kept: BirthFor = onPage ? 'everyone' : engine.profile.birthShown ? 'chats' : 'me';
  const [draft, setDraft] = useState<{ day?: string; begun?: boolean; who?: BirthFor }>({});
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState(false);
  const day = draft.day ?? mine, who = draft.who ?? kept, changed = day !== mine || !!draft.begun || (!!day && who !== kept);
  const wrong = !!draft.begun || (!!day && !isBirth(day));
  const save = async (birth: string | null, w: BirthFor) => {
    onError(null); setBusy(true);
    try { await engine.setBirth(birth, w); setOnPage(!!birth && w === 'everyone'); setDraft({}); setSaved(true); } catch (err: any) { onError(err.message); } finally { setBusy(false); }
  };
  return (
    <>
      <h5 className="grouptitle">Date of birth <Vis kind={!mine || kept === 'me' ? 'me' : kept === 'chats' ? 'chats' : 'public'} /></h5>
      <form className="group pad birthform" onSubmit={(e) => { e.preventDefault(); save(day || null, who); }}>
        {/* Drawn anew when the date comes from another device or is removed. */}
        <DayPick key={mine} name="birth" value={mine} onChange={(d, begun) => { setDraft({ ...draft, day: d, begun }); setSaved(false); }} />
        <label><span className="muted small">Who sees it</span>
          <select name="birthfor" value={who} disabled={onPage === null} onChange={(e) => { setDraft({ ...draft, who: e.target.value as BirthFor }); setSaved(false); }}>
            <option value="me">Only me</option>
            <option value="chats">People I chat with</option>
            {open && <option value="everyone">Everyone, on my public page</option>}
          </select></label>
        <div className="row">
          {mine ? <button type="button" className="link" name="birthremove" disabled={busy || onPage === null} onClick={() => save(null, 'me')}>Remove</button> : <span className="muted small">Optional</span>}
          <button name="birthsave" disabled={!changed || wrong || busy || onPage === null}>{busy ? 'Saving…' : saved && !changed ? 'Saved' : 'Save'}</button>
        </div>
        {!!day && !draft.begun && wrong && <p className="error small">This day is not in the calendar, or not a date of birth.</p>}
      </form>
      <p className="groupnote">{who === 'everyone' ? '' : 'You can leave out the year. '}{who === 'everyone' ? 'Everyone can read it at your address, also without an account, and it is not encrypted there. Better leave out the year here.' : who === 'chats' ? 'It goes to the people you have a chat of two with, end-to-end encrypted, not to groups.' : 'Nobody else sees it. It is kept on your devices, end-to-end encrypted between them.'}</p>
    </>
  );
}

/**
 * The official account on one more device, without moving a passkey there: this device confirms with its passkey
 * and shows a short code. Entered on the other device, it lets that device ask for approval here.
 */
function LinkCode() {
  const [code, setCode] = useState<{ code: string; until: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => { if (Date.now() >= code.until) setCode(null); else tick((n) => n + 1); }, 1000);
    return () => clearInterval(t);
  }, [code]);
  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await engine.newLinkCode();
      setCode({ code: r.code, until: Date.now() + r.minutes * 60_000 });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Used on another device: it is worth nothing now, so it leaves the screen.
  const used = engine.linkUsedAt;
  useEffect(() => { if (used) setCode(null); }, [used]);
  const left = code ? Math.max(0, Math.ceil((code.until - Date.now()) / 1000)) : 0;
  return (
    <div className="group linkcodebox">
      <div className="item">
        <div className="grow">
          <div>Add a device with a code</div>
          <div className="muted small">For this account on a phone or another computer. On that device open GateCape, choose <b>Have a code?</b> on the first screen and enter the code. Then approve it here.</div>
          {code && <>
            <div className="linkcode">{code.code}</div>
            <div className="muted small">Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} more. Tell it to nobody.</div>
          </>}
          <div className="row"><button disabled={busy} onClick={make}>{code ? 'New code' : 'Get a code'}</button></div>
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  );
}
