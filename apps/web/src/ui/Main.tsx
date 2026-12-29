// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { byName as businessByName } from '../lib/business';
import { takeWantChat } from '../lib/page';
import { handheld, wantInstall } from '../lib/install';
import { INSTALL_BUTTON } from '../lib/guides';
import { InstallDialog, installHere, startInstall, useInstall } from './Install';
import { appSite, goHome, movedHere, takeAppLink, wrapped } from '../lib/place';
import { clock, dateTime } from '../lib/time';
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { COPY_HISTORY_DEFAULT, CopyHistoryChoice } from './CopyHistory';
import { AddedDevices, ScanDevice } from './LinkDevice';
import { SignInNotices } from './SignIns';
import { RecoveryKeyLine } from './OwnSignIn';
import { outsideBack, outsideReturn } from '../lib/outside';
import { type CallMode, type EventReminder, type TaskReminder, engine, type Conversation, type Message, type PendingDevice, type SchedReminder, unreadOf } from '../lib/engine';
import { useEngine } from './App';
import { DeleteChatAsk } from './DeleteChat';
import { Avatar } from './Avatar';
import { StoriesBar, StoryViewer } from './Stories';
import { ChatView } from './ChatView';
import { NewChat } from './NewChat';
import { Browse } from './Browse';
import { Channels } from './Channels';
import { Contacts } from './Contacts';
import { Calls } from './Calls';
import { I, Icon } from './icons';
import { AppFolders, type AppFolder } from './AppFolders';
import { canFind, folderName, gameGroupOf, toolFolderOf } from '../lib/appGroups';
import { fameStart } from '../lib/fame';
import { InlinePage, Modal } from './Modal';
import { Settings } from './Settings';
import { Profile } from './Profile';
import { go, onGo, wantMarket, onBackground, onProfile, onReport, onForward, FORWARD_DRAG, type Go, type ReportAsk } from './profileBus';
import { fmtWhen } from './Schedule';
import { ReportDialog } from './Report';
import { SharedToMe } from './ShareLinks';
import { RecordOffer } from './RecordOffer';
import { WorkOffer } from './KeepWork';
import { MAX_ACCOUNTS, accounts, addAccount, answerOn, otherAccounts, otherUnread, rememberActive, switchTo, takeAnswer, type BackgroundCall } from '../lib/accounts';
import { onProfileLink, takeProfileLink } from '../lib/profileLink';
import { INVITE_GAMES, LIVE_INVITES, takeInvite, type InviteGame } from '../lib/invite';
import { RacePlay } from './Race';
import { SeekSign } from './Seek';
import { onFound } from '../lib/seek';
import { GameBoard } from './GameBoard';
import { GameHead } from './GameKit';
import { applyUpdate, onUpdateChange, setCallCheck, updateAvailable } from '../lib/update';
import { IncomingCall } from './IncomingCall';
import { FolderDialog, FolderTabs } from './Folders';
import { takeShared, type Shared } from '../lib/share';
import { canRingPhone, nativeCall, nativeCan, onNativeEvent, takeEarlyEvents, type NativeEvent } from '../lib/nativeApp';
import { getTheme, setTheme } from '../lib/theme';
import { ChatBackgroundPicker } from './ChatBackground';
// Another device's question for the Vault: fetched after the start, like the stores of the apps (lib/ownStores.ts).
const VaultLend = lazy(() => import('./VaultLend'));
const CityInApp = lazy(() => import('./CityInApp'));
const BusinessCard = lazy(() => import('./Business').then((m) => ({ default: m.BusinessCard })));
type BizShown = Awaited<ReturnType<typeof businessByName>>;
import { isLocked, setLockBusyCheck } from '../lib/applock';
import { useLooking } from '../lib/looking';
import type { CallState } from '../lib/call';
import { callScreen, joinCall, leaveCall, preloadCalls, refreshPeople } from '../lib/callLoad';

// The call screen comes with the calls part, after the first download (lib/callLoad.ts).
const CallView = lazy(() => callScreen().then((m) => ({ default: m.CallView })));
import { playTone, stopTone } from '../lib/tones';
import { isLive, liveTrack } from '../lib/games/race';

const RING_MS = 45_000;

export { convAvatar, convTitle } from './convNames';
import { convAvatar, convTitle } from './convNames';

/** A group that so far holds only me, has no name and no messages: my device-sync group before it is marked. */
function isEmptySelfGroup(c: Conversation): boolean {
  return c.kind === 'group' && !c.title && !c.lastText && c.userIds.every((u) => u === engine.me?.id);
}

/** My own Saved Messages as a newly linked device first sees it: only my devices in it, the mark still on its way. */
function isUnmarkedSaved(c: Conversation): boolean {
  return c.kind === 'group' && !c.saved && c.title === 'Saved Messages' && c.userIds.every((u) => u === engine.me?.id);
}

type Tab = 'contacts' | 'calls' | 'chats' | 'apps' | 'settings';
const TAB_TITLES: Record<Tab, string> = { contacts: 'Contacts', calls: 'Calls', chats: 'Chats', apps: 'Apps', settings: 'Settings' };
const TAB_ICONS: Record<Tab, ReactNode> = { contacts: I.user, calls: I.phone, chats: I.chats, apps: I.apps, settings: I.settings };

export function Main() {
  const [storyOwner, setStoryOwner] = useState<string | null>(null);
  useEngine();
  const [open, setOpen] = useState<string | null>(null);
  const [modal, setModal] = useState<'new' | 'group' | 'channel' | 'browse' | 'channels' | null>(null);
  const [call, setCall] = useState<CallState | null>(null);
  const [, force] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [addToCall, setAddToCall] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  /** The call that last rang here, to say what became of it when another device of mine dealt with it. */
  const rang = useRef<string | null>(null);
  const [tab, setTabOnly] = useState<Tab>(() => (outsideBack('add') ? 'settings' : 'chats'));
  // A result of an outside sign-in that is not for adding a way has no use in here: out of the address it goes.
  useEffect(() => { if (!outsideBack('add')) outsideReturn('add'); }, []);
  // The folder open in the Apps tab. Pressing Apps, also while in a folder, always shows the folders.
  const [appFolder, setAppFolder] = useState<AppFolder | null>(null);
  // The subfolder open in the Games folder (lib/appGroups.ts): 'all', or a group of games.
  const [appSub, setAppSub] = useState<string | null>(null);
  // The search in the header of the Apps tab: null while it is closed. It looks through all folders, whichever is open.
  const [appSearch, setAppSearchOnly] = useState<string | null>(null);
  const setAppSearch = (q: string | null) => { setAppToOpen(undefined); setAppSearchOnly(q); };
  const appFind = tab === 'apps' && appSearch !== null && canFind(appSearch) ? appSearch : undefined;
  const setTab = (t: Tab) => { setAppSearchOnly(null); setAppFolder(null); setAppSub(null); setAppToOpen(undefined); setTabOnly(t); };
  /** Opens a game or a tool as an address does: its folder (for a game its subfolder too), and there the app itself. */
  const openApp = (kind: 'games' | 'tools', id: string) => { setAppSearchOnly(null); setTabOnly('apps'); setAppFolder(kind === 'games' ? 'games' : toolFolderOf(id)); setAppSub(kind === 'games' ? gameGroupOf(id) : null); setAppToOpen(id); };
  // Opened by an address such as /apps/games/mines/: that folder, and in it that game.
  const [appToOpen, setAppToOpen] = useState<string>();
  // The city of apps lies over everything but the windows of the apps opened from it.
  const [cityOpen, setCityOpen] = useState(false);
  useEffect(() => {
    const link = takeAppLink();
    if (!link) return;
    // The synthesizer stood among the games for a while: that address opens it where it is now.
    wantMarket(link.item);
    if (link.city) { setTabOnly('apps'); setCityOpen(true); return; }
    if (link.folder && link.id) openApp(link.id === 'synth' ? 'tools' : link.folder, link.id); else { setTabOnly('apps'); setAppFolder(link.folder === 'games' ? 'games' : null); }
  }, []);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Message[]>([]);
  const [archivedView, setArchivedView] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [folderDlg, setFolderDlg] = useState<{ conv?: string } | null>(null);
  const [acctOpen, setAcctOpen] = useState(true);
  // Something shared to GateCape from another app: first choose the chat, then the usual preview before sending.
  const [shared, setShared] = useState<Shared | null>(null);
  const [shareFor, setShareFor] = useState<{ id: string; shared: Shared } | null>(null);
  const [shareQ, setShareQ] = useState('');
  // A scheduled call is near: a notice and one soft chime, never a ring.
  const [schedNote, setSchedNote] = useState<SchedReminder | null>(null);
  useEffect(() => engine.onSchedReminder((r) => { setSchedNote(r); if (!call) playTone('ring-quiet'); }), [!!call]);
  useEffect(() => { if (!schedNote) return; const t = setTimeout(() => setSchedNote(null), 5 * 60_000); return () => clearTimeout(t); }, [schedNote]);
  // One of my own events in the calendar.
  const [eventNote, setEventNote] = useState<EventReminder | null>(null);
  useEffect(() => engine.onEventReminder((r) => { setEventNote(r); if (!call) playTone('ring-quiet'); }), [!!call]);
  // One of my tasks.
  const [taskNote, setTaskNote] = useState<TaskReminder | null>(null);
  useEffect(() => engine.onTaskReminder((r) => { setTaskNote(r); if (!call) playTone('ring-quiet'); }), [!!call]);
  useEffect(() => { takeShared().then((s) => s && setShared(s)); return onNativeEvent((e) => { if (e.e === 'shared') takeShared().then((s) => s && setShared(s)); }); }, []);
  // Halls of fame of the games: only with a server that has them.
  const fameOk = !!engine.config?.fame, fameWho = engine.me?.id ?? '';
  useEffect(() => { if (fameWho) fameStart(fameOk, fameWho); }, [fameOk, fameWho]);
  const [settingsStart, setSettingsStart] = useState<'profile' | 'help' | 'devices' | 'signins' | 'passkeys' | 'business' | undefined>(() => (outsideBack('add') ? 'signins' : undefined));
  // A business's page, opened by its address or from one of its chats; and the one to manage in Settings.
  const [bizCard, setBizCard] = useState<BizShown | null>(null);
  const [bizManage, setBizManage] = useState<string | undefined>();
  // The Install strip above the chat list, and the window it opens. Hidden once, it stays hidden on this device.
  useInstall();
  const [installDlg, setInstallDlg] = useState(false);
  const [installHidden, setInstallHidden] = useState(() => { try { return localStorage.getItem('capetown.install.hide') === '1'; } catch { return false; } });
  const [bgChat, setBgChat] = useState<string | null>(null);
  useEffect(() => onBackground(setBgChat), []);
  const [reporting, setReporting] = useState<ReportAsk | null>(null);
  useEffect(() => onReport(setReporting), []);
  // Forward: chosen in the picker or dropped on a chat row. Nothing is sent for a few seconds, so a wrong drop can be undone.
  const [forwarding, setForwarding] = useState<string[] | null>(null);
  const [fwdQ, setFwdQ] = useState('');
  const [fwdWait, setFwdWait] = useState<{ msgs: string[]; to: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  useEffect(() => onForward(setForwarding), []);
  const fwdRef = useRef<typeof fwdWait>(null);
  const forwardTo = (msgs: string[], to: string) => {
    // A second forward while the first still waits: the first one goes now.
    const w = fwdRef.current;
    if (w) { clearTimeout(w.timer); engine.forwardMessages(w.msgs, w.to).catch((e) => setCallError(e.message)); }
    const timer = setTimeout(() => { fwdRef.current = null; setFwdWait(null); engine.forwardMessages(msgs, to).catch((e) => setCallError(e.message)); }, 4000);
    fwdRef.current = { msgs, to, timer };
    setFwdWait(fwdRef.current);
  };
  const dragsMessage = (e: React.DragEvent) => [...e.dataTransfer.types].includes(FORWARD_DRAG);
  const [rowMenu, setRowMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [blockAsk, setBlockAsk] = useState<string | null>(null);
  /** The chat the person asked to delete or leave, until they confirm. */
  const [goneAsk, setGoneAsk] = useState<string | null>(null);
  const [jumpTo, setJumpTo] = useState<{ id: string; n: number } | null>(null);
  // Message search runs on this device over the local history; the query is never sent anywhere.
  useEffect(() => {
    if (search.trim().length < 2) return setFound([]);
    let live = true;
    const t = setTimeout(() => engine.searchMessages(search).then((r) => live && setFound(r)), 200);
    return () => { live = false; clearTimeout(t); };
  }, [search, engine.version]);
  const [profile, setProfile] = useState<string | null>(null);
  useEffect(() => onProfile(setProfile), []);
  // The address of a profile (/profiles/<username>), opened in the browser or pressed in a chat.
  const [noProfile, setNoProfile] = useState<{ name: string; error?: string } | null>(null);
  const openByName = async (name: string, chat = false) => {
    setNoProfile(null);
    const same = (u?: string | null) => !!u && u.toLowerCase() === name.toLowerCase();
    if (name === '') return setModal('browse');
    if (same(engine.me?.username)) { setProfile(null); setSettingsStart('profile'); return setTab('settings'); }
    try {
      const found = await engine.lookupUser(`@${name}`).catch((e) => { if (e?.status === 404 || e?.status === 400) return null; throw e; });
      // Not a public profile. It can still be somebody I know; ask again whether the name is still theirs.
      // The name may be a business's: its page, or with "Message" pressed there, my chat with it.
      if (!found && engine.config.businesses) {
        const b = await businessByName(name).catch((e) => { if (e?.status === 404 || e?.status === 400) return null; throw e; });
        if (b) {
          if (chat && b.state !== 'member') { const conv = await engine.businessChat(b.id); setProfile(null); setTab('chats'); return setOpen(conv); }
          return setBizCard(b);
        }
      }
      const id = found?.id ?? [...engine.contacts.values()].find((c) => same(c.username))?.id;
      const d = id ? (await engine.directory([id])).get(id) : undefined;
      if (!d || !same(d.user.username)) return setNoProfile({ name });
      // "Message" on their public page, pressed before the sign-in: straight into the chat with them.
      if (chat && id !== engine.me?.id) { const conv = await engine.createConversation('direct', [id!]); setProfile(null); setTab('chats'); setOpen(conv); } else setProfile(id!);
    } catch (e: any) { setNoProfile({ name, error: e.message }); }
  };
  useEffect(() => { const name = takeProfileLink(); if (name !== null) void openByName(name, takeWantChat(name)); return onProfileLink((n) => openByName(n)); }, []);
  // Arrived through someone's invite link: open their profile so the two can start a chat. A link that invites to
  // a game asks first; opening a link alone never contacts anybody. An id the server does not know shows nothing.
  const [gameAsk, setGameAsk] = useState<{ from: string; game: InviteGame; code?: string; busy?: boolean; error?: string } | null>(null);
  const [invBoard, setInvBoard] = useState<string | null>(null);
  const [invRace, setInvRace] = useState<string | null>(null);
  useEffect(() => {
    const inv = takeInvite();
    if (!inv || inv.from === engine.me?.id) return;
    engine.directory([inv.from]).then((d) => { if (!d.has(inv.from)) return; if (inv.game) setGameAsk({ from: inv.from, game: inv.game, code: inv.code }); else setProfile(inv.from); }).catch(() => {});
  }, []);
  // A player was found in a game's waiting room: the chat with them opens, and the game in it.
  useEffect(() => onFound((f) => {
    setGameAsk(null); setTab('chats'); setOpen(f.conv);
    if (f.race) { setInvBoard(null); setInvRace(f.msgId); } else { setInvRace(null); setInvBoard(f.msgId); }
  }), []);
  /** "Play" on a game invitation: a chat with the inviter, and the game in it (or the one the two already play). */
  const playInvited = async () => {
    const a = gameAsk!;
    setGameAsk({ ...a, busy: true, error: undefined });
    try {
      const convId = await engine.createConversation('direct', [a.from]);
      // A race: the newcomer's device sends the race card and waits at the line; the inviter joins from the card.
      if (isLive(a.game)) { const rid = await engine.startRace(convId, liveTrack(a.game), a.code); setGameAsk(null); setTab('chats'); setOpen(convId); setInvRace(rid); return; }
      const running = await engine.runningGame(convId);
      const id = running?.id ?? await engine.startGame(convId, a.game, crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 'me' : 'them', a.code);
      setGameAsk(null); setTab('chats'); setOpen(convId); setInvBoard(id);
    } catch (e: any) { setGameAsk({ ...a, busy: false, error: e.message }); }
  };
  const [newVersion, setNewVersion] = useState(updateAvailable());
  useEffect(() => onUpdateChange(() => setNewVersion(updateAvailable())), []);
  useEffect(() => setCallCheck(() => !!call), [call]);
  useEffect(() => { setLockBusyCheck(() => !!call); }, [call]);

  // The other accounts of this device run in hidden frames while the app is open: their unread counts arrive
  // through the accounts list, and a call ringing there is announced here.
  const others = otherAccounts().map((a) => a.slot).join(',');
  const [framesOn, setFramesOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setFramesOn(true), 2500); return () => clearTimeout(t); }, []);
  const [otherCall, setOtherCall] = useState<BackgroundCall | null>(null);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === 'capetown.accounts') force((x) => x + 1); };
    const onMessage = (e: MessageEvent) => {
      const d = e.data;
      if (e.origin !== location.origin || d?.t !== 'capetown-bg' || !otherAccounts().some((a) => a.slot === d.slot)) return;
      const frame = document.querySelector<HTMLIFrameElement>(`iframe.bgaccount[data-slot="${d.slot}"]`);
      if (!frame || e.source !== frame.contentWindow) return;
      setOtherCall((cur) => (d.call ? { ...d.call, slot: d.slot } : cur?.slot === d.slot ? null : cur));
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('message', onMessage);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('message', onMessage); };
  }, []);
  // A call of this account that was answered from another account's window.
  useEffect(() => {
    const a = takeAnswer();
    if (a && engine.conversations.has(a.convId)) { setOpen(a.convId); startCall(a.convId, a.video, a.callId); }
  }, []);
  const otherRinging = !call && otherCall && !dismissed.has(otherCall.callId) ? otherCall : null;

  // A phone keeps the app connected for a while after it was put away, so a call can start ringing with nobody
  // looking. Whoever then opens the app gets the full ring, as long as the call is not older than two minutes.
  const rungAgain = useRef(new Map<string, number>());
  useEffect(() => {
    const on = () => {
      if (document.visibilityState !== 'visible') return;
      for (const { activeCall: a } of engine.conversations.values()) if (a && Date.now() - a.at < 120_000) rungAgain.current.set(a.callId, Date.now());
      force((x) => x + 1);
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // The phone's call screen knows a call by an id of its own (engine.phoneCallId); so do `answering`, `pushed`,
  // `declined` and every event from the app.
  const isPhone = (callId: string | undefined, phoneId: string) => !!callId && engine.phoneCallId(callId) === phoneId;
  /** Declined there before this page had read who calls. */
  const declined = useRef(new Set<string>());
  /** The iPhone app: answered on the phone's call screen, perhaps before this page knew of the call at all. */
  const answering = useRef<{ id: string; at: number } | null>(null);
  /** The call this device is joining right now. */
  const joining = useRef<string | null>(null);
  /**
   * Calls a push made the phone ring for. The push knows only the call's id, so the phone rings before this page has
   * read the message. If nothing should ring after all (answered or declined on another device, over already, a person
   * who is blocked or may not call me), the phone is told to stop.
   */
  const pushed = useRef(new Map<string, number>());
  const settlePushed = () => {
    for (const [id, at] of pushed.current) {
      const known = [...engine.conversations.values()].some((c) => !c.left && isPhone(c.activeCall?.callId, id)) || otherCallNow.current?.phoneId === id;
      const elsewhere = [...engine.callsElsewhere.keys()].some((x) => isPhone(x, id));
      if (isPhone(callNow.current?.callId, id) || Date.now() - at > 90_000) pushed.current.delete(id);
      else if (elsewhere || (!known && Date.now() - at > 6000 && engine.status === 'online') || (!known && Date.now() - at > 19_000)) { pushed.current.delete(id); if (answering.current?.id === id) answering.current = null; nativeCall('over', id); }
    }
  };
  const otherCallNow = useRef(otherCall); otherCallNow.current = otherCall;
  useEffect(() => { if (pushed.current.size) settlePushed(); });
  const endCallRef = useRef<() => Promise<void>>(async () => {});
  const callNow = useRef(call); callNow.current = call;
  useEffect(() => {
    const on = (e: NativeEvent) => {
      if (e.e === 'wake') { const id = e.callId; pushed.current.set(id, Date.now()); setTimeout(() => settlePushed(), 6500); setTimeout(() => settlePushed(), 20_000); }
      else if (e.e === 'answer') { answering.current = { id: e.callId, at: Date.now() }; force((x) => x + 1); }
      else if (e.e === 'end') {
        if (answering.current?.id === e.callId) answering.current = null;
        if (isPhone(callNow.current?.callId, e.callId)) { void endCallRef.current(); return; }
        declined.current.add(e.callId);
        force((x) => x + 1);
      } else if (e.e === 'mute' && callNow.current && isPhone(callNow.current.callId, e.callId)) callNow.current.room.localParticipant.setMicrophoneEnabled(!e.on).then(() => force((x) => x + 1)).catch(() => {});
    };
    const stop = onNativeEvent(on);
    for (const e of takeEarlyEvents()) on(e);
    return stop;
  }, []);
  useEffect(() => {
    if (!declined.current.size) return;
    for (const c of engine.conversations.values()) {
      const a = c.activeCall;
      if (!a || !declined.current.delete(engine.phoneCallId(a.callId))) continue;
      setDismissed((d) => new Set(d).add(a.callId));
      engine.sendCallState(c.id, a.callId, 'declined', a.video);
    }
    if (otherCall?.phoneId && declined.current.delete(otherCall.phoneId)) setDismissed((d) => new Set(d).add(otherCall.callId));
  });
  // The answered call is joined as soon as this page has heard of it and App Lock is open.
  useEffect(() => {
    const w = answering.current;
    if (!w || call || isLocked()) return;
    if (Date.now() - w.at > 90_000) { answering.current = null; nativeCall('over', w.id); return; }
    const c = [...engine.conversations.values()].find((x) => !x.left && isPhone(x.activeCall?.callId, w.id));
    if (c) { joining.current = w.id; answering.current = null; setOpen(c.id); startCall(c.id, c.activeCall!.video, c.activeCall!.callId).finally(() => { joining.current = null; }); }
    else if (otherCall?.phoneId === w.id) { answering.current = null; answerOn(otherCall); }
  });
  useEffect(() => { const t = setInterval(() => { if (answering.current) force((x) => x + 1); }, 500); return () => clearInterval(t); }, []);

  // Incoming call: someone else's recent invite that we haven't joined or declined.
  const incoming = call
    ? null
    : [...engine.conversations.values()].find(
        (c) => !c.left && c.activeCall && c.activeCall.from !== engine.me?.id && Date.now() - Math.max(c.activeCall.at, rungAgain.current.get(c.activeCall.callId) ?? 0) < RING_MS && !dismissed.has(c.activeCall.callId) && !engine.callsElsewhere.has(c.activeCall.callId),
      ) ?? null;
  if (incoming?.activeCall) rang.current = incoming.activeCall.callId;
  // The calls part is fetched in the background a moment after the start, and at once when somebody rings.
  const ringing = !!incoming;
  useEffect(() => { preloadCalls(ringing); }, [ringing]);
  // The iPhone app: the phone's own call screen rings, also over the lock screen, and answers. A quiet call stays the
  // strip in the app, as everywhere. While App Lock is closed the call screen names nobody.
  const ringingNow = incoming?.activeCall ? { callId: incoming.activeCall.callId, phoneId: engine.phoneCallId(incoming.activeCall.callId), video: incoming.activeCall.video, mode: incoming.activeCall.mode, name: engine.nameOf(incoming.activeCall.from) }
    : otherRinging ? { callId: otherRinging.callId, phoneId: otherRinging.phoneId ?? '', video: otherRinging.video, mode: otherRinging.mode, name: otherRinging.from } : null;
  const phoneRings = nativeCan('calls') && !!ringingNow && ringingNow.mode !== 'quiet' && canRingPhone(ringingNow.callId);
  const phoneRing = phoneRings ? ringingNow!.phoneId : null;
  const inCall = call ? engine.phoneCallId(call.callId) : null;
  useEffect(() => {
    if (!phoneRing) return;
    nativeCall('ring', phoneRing, { name: isLocked() ? '' : ringingNow!.name, video: ringingNow!.video });
    // It stops ringing: answered here (the call then says so itself), declined, answered elsewhere, or too long.
    return () => { if (answering.current?.id !== phoneRing && joining.current !== phoneRing) nativeCall('over', phoneRing); };
  }, [phoneRing]);
  useEffect(() => {
    if (!inCall) return;
    nativeCall('joined', inCall);
    return () => nativeCall('over', inCall);
  }, [inCall]);
  const micOn = !!call?.room.localParticipant.isMicrophoneEnabled;
  useEffect(() => { if (inCall) nativeCall('mute', inCall, { on: !micOn }); }, [inCall, micOn]);
  useEffect(() => { engine.callBusy = !!inCall || !!ringingNow; }, [inCall, ringingNow?.callId]);
  const waitingForAnswer = !!call && call.room.remoteParticipants.size === 0 && Date.now() - (call as any).startedAt < RING_MS && (call as any).outgoing;

  useEffect(() => {
    const mode = incoming ? incoming.activeCall?.mode : otherRinging?.mode;
    // In the iPhone app the phone itself rings (below).
    if ((incoming || otherRinging) && !phoneRings) playTone(mode === 'urgent' ? 'ring-urgent' : mode === 'quiet' ? 'ring-quiet' : 'ring');
    else if (waitingForAnswer) playTone('ringback');
    else stopTone();
  }, [incoming?.activeCall?.callId, otherRinging?.callId, waitingForAnswer]);
  useEffect(() => () => stopTone(), []);
  // Re-check timeouts once a second while ringing.
  useEffect(() => {
    if (!incoming && !waitingForAnswer) return;
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [!!incoming, waitingForAnswer]);

  const looking = useLooking();
  useEffect(() => {
    // Joined into another chat with the same person: that one is on the screen from now on.
    const home = open && engine.homeOf(open);
    if (home && home !== open) return setOpen(home);
    engine.setOpenConversation(open);
    if (open && looking) engine.markRead(open);
  }, [open, engine.version, looking]);

  const convs = [...engine.conversations.values()].filter((c) => !c.hidden && !c.into && !isEmptySelfGroup(c) && !engine.isSpareSaved(c) && (!c.left || c.id === open)).sort((a, b) => b.lastAt - a.lastAt);
  const q = search.trim().toLowerCase();
  const archived = convs.filter((c) => c.archived);
  const inArchive = archivedView && archived.length > 0;
  // Search looks through archived chats too; otherwise the list shows one side or the other.
  // A folder that was deleted (here or on another device) falls back to All.
  const inFolder = !q && !inArchive ? engine.folders.find((f) => f.id === folder) : undefined;
  const shown = q ? convs.filter((c) => convTitle(c).toLowerCase().includes(q) || (c.lastText ?? '').toLowerCase().includes(q)) : convs.filter((c) => !!c.archived === inArchive && (!inFolder || inFolder.chats.includes(c.id)));
  const unreadTotal = convs.reduce((n, c) => n + (c.archived ? 0 : unreadOf(c)), 0);
  const archivedUnread = archived.reduce((n, c) => n + unreadOf(c), 0);
  // The number on the app's icon (taskbar, home screen). It is computed and kept on this device only.
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    // With several accounts the icon shows the total; the other accounts' counts are as they last saw them.
    const all = unreadTotal + otherUnread();
    (all ? nav.setAppBadge?.(all) : nav.clearAppBadge?.())?.catch(() => {});
    if ('caches' in window) caches.open('capetown-badge').then((c) => c.put('/n', new Response(String(all)))).catch(() => {});
    document.title = document.title.replace(/^\(\d+\) /, '');
    if (unreadTotal) document.title = `(${unreadTotal}) ${document.title}`;
  }, [unreadTotal]);
  // "Message" on a shared contact card.
  useEffect(() => {
    const h = (e: Event) => { setTab('chats'); setOpen((e as CustomEvent<string>).detail); };
    window.addEventListener('capetown-open-chat', h);
    return () => window.removeEventListener('capetown-open-chat', h);
  }, []);
  // Keep this account's entry for the account switcher up to date.
  const myPhoto = engine.me ? engine.avatarOf(engine.me.id) : undefined;
  useEffect(() => {
    if (engine.me) rememberActive({ id: engine.me.id, name: engine.me.name, username: engine.me.username ?? undefined, avatar: myPhoto?.startsWith('data:') ? myPhoto : undefined, unread: unreadTotal });
  }, [engine.me?.id, engine.me?.name, engine.me?.username, myPhoto, unreadTotal]);
  // One quiet line while the connection is down, and only after it has lasted a few seconds.
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (engine.status === 'online') return setWaiting(false);
    const t = setTimeout(() => setWaiting(true), 3000);
    return () => clearTimeout(t);
  }, [engine.status === 'online']);
  const otherOf = (c: Conversation) => (c.kind === 'direct' ? c.userIds.find((u) => u !== engine.me?.id) : undefined);
  const rowActions = (c: Conversation) => {
    const other = otherOf(c);
    return [
      ...(other && !engine.blocked.has(other) ? [{ label: 'Block', icon: I.block, cls: 'block', run: () => setBlockAsk(other) }] : []),
      // A chat with one person is deleted, a group or a channel is left. Saved Messages and a request that waits for an
      // answer have no such button (a request has Accept and Decline in the chat).
      ...(!c.saved && !c.request && !c.left ? [{ label: c.kind === 'group' ? 'Leave' : 'Delete', icon: c.kind === 'group' ? I.logout : I.trash, cls: 'delete', run: () => setGoneAsk(c.id) }] : []),
      { label: c.archived ? 'Unarchive' : 'Archive', icon: I.archive, cls: 'archive', run: () => { engine.setArchived(c.id, !c.archived); } },
    ];
  };

  // Asked for from inside a window that has no way to the chats of its own: the calendar, its reminder, the Calls tab.
  const goRef = useRef<(g: Go) => void>(() => {});
  goRef.current = (g) => {
    if (g.to === 'message') { setTab('chats'); setOpen(g.conv); if (g.id) setJumpTo({ id: g.id, n: Date.now() }); if (g.text) setShareFor({ id: g.conv, shared: { text: g.text, files: [] } }); }
    else if (g.to === 'call') { setTab('chats'); setOpen(g.conv); startCall(g.conv, g.video, engine.conversations.get(g.conv)?.activeCall?.callId); }
    // The tool is opened as an address opens it; it must have been cleared before to be opened again.
    else { const tool = g.to; setAppToOpen(undefined); setTab('apps'); setTimeout(() => openApp('tools', tool)); }
  };
  useEffect(() => onGo((g) => goRef.current(g)), []);
  const startCall = async (convId: string, video: boolean, existing?: string, mode?: CallMode) => {
    if (call) return;
    setCallError(null);
    try {
      const callId = existing ?? (await engine.callInvite(convId, video, undefined, mode));
      setDismissed((d) => new Set(d).add(callId));
      const st = await joinCall(convId, callId, video, () => force((x) => x + 1));
      Object.assign(st, { startedAt: Date.now(), outgoing: !existing });
      setCall(st);
    } catch (e: any) {
      if (existing) nativeCall('over', engine.phoneCallId(existing));
      setCallError(e.message);
    }
  };
  /** Leaves the current call and joins another one (used when a call moves to a group). */
  const switchCall = async (to: string, toCallId: string, video: boolean) => {
    const old = call;
    setDismissed((d) => new Set(d).add(toCallId));
    if (old) await leaveCall(old).catch(() => {});
    setCall(null);
    try {
      const st = await joinCall(to, toCallId, video, () => force((x) => x + 1));
      Object.assign(st, { startedAt: Date.now(), outgoing: false });
      setCall(st);
      setOpen(to);
    } catch (e: any) {
      setCallError(e.message);
    }
  };

  // ---- Calls across my own devices ----
  // While this device is in a call it tells my other devices so, every 20 s; they stop ringing and offer "Move here".
  useEffect(() => {
    if (!call || call.handover) return;
    const { convId, callId, video } = call;
    engine.sendCallState(convId, callId, 'active', video);
    const t = setInterval(() => engine.sendCallState(convId, callId, 'active', video), 20_000);
    return () => { clearInterval(t); engine.sendCallState(convId, callId, 'ended', video); };
  }, [call?.callId, call?.handover]);
  // It was ringing here and was answered or declined on another device.
  useEffect(() => {
    const was = rang.current, how = was ? engine.callsElsewhere.get(was) : undefined;
    if (was && how && !call) { setCallError(how === 'answered' ? 'Answered on another device' : 'Declined on another device'); rang.current = null; }
  }, [engine.version]);
  const [moving, setMoving] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ conv: string; callId: string; video: boolean; name: string } | null>(null);
  const [askFrom, setAskFrom] = useState<{ conv: string; callId: string; name: string } | null>(null);
  const [movePick, setMovePick] = useState<{ id: string; name: string }[] | null>(null);
  const released = useRef<string | null>(null);
  const onReleased = useRef<(() => void) | null>(null);
  const elsewhere = !call && !moving ? engine.callElsewhere() : undefined;
  useEffect(() => {
    if (!elsewhere) return;
    const t = setInterval(() => force((x) => x + 1), 5000);
    return () => clearInterval(t);
  }, [!!elsewhere]);
  /**
   * Takes a running call over from another device of mine. This device joins listening only; once it hears the
   * others it asks the old device to let go, and only then switches its microphone on. The camera stays off until
   * pressed here. If it fails before that, the call stays where it was.
   */
  const takeCall = async (x: { conv: string; callId: string }) => {
    if (call || moving) return;
    setMoving('Moving the call here…'); setMoved(null); setAskFrom(null);
    let st: CallState | undefined;
    try {
      st = await joinCall(x.conv, x.callId, false, () => force((n) => n + 1), { listenOnly: true });
      const room = st.room, mine = engine.me!.id;
      const hears = () => [...room.remoteParticipants.values()].some((p) => p.identity.split(':')[0] !== mine && [...p.trackPublications.values()].some((t) => t.kind === 'audio' && t.track));
      // At least a moment in the room, so that the others' apps know this device before the old one goes:
      // otherwise they would see the person leave and come back.
      await new Promise((r) => setTimeout(r, 1500));
      for (let i = 0; i < 100 && !hears(); i++) await new Promise((r) => setTimeout(r, 100));
      if (!hears()) throw new Error('The call could not be moved here. It stays where it was.');
      const ownOther = () => [...room.remoteParticipants.values()].some((p) => p.identity.split(':')[0] === mine);
      const letGo = () => new Promise<boolean>((res) => { onReleased.current = () => res(true); setTimeout(() => res(false), 3000); });
      let wait = letGo();
      await engine.sendCallMove(x.conv, x.callId, 'take');
      let free = await wait;
      await room.localParticipant.setMicrophoneEnabled(true);
      Object.assign(st, { startedAt: Date.now(), outgoing: false });
      setDismissed((d) => new Set(d).add(x.callId));
      const taken = st;
      setCall(taken); setOpen(x.conv);
      // The old device did not answer: it may still have a live microphone, so keep asking while it is in the call.
      (async () => {
        for (let i = 0; i < 10 && !free && ownOther() && room.state !== 'disconnected'; i++) { wait = letGo(); await engine.sendCallMove(x.conv, x.callId, 'take').catch(() => {}); free = await wait; }
        taken.handover = false; refreshPeople(taken); force((n) => n + 1);
      })();
    } catch (e: any) {
      if (st) await leaveCall(st).catch(() => {});
      setCallError(e.message);
    } finally {
      setMoving(null);
    }
  };
  useEffect(() => {
    const on = (m: { conv: string; callId: string; step: 'ask' | 'take' | 'released' | 'refused'; device: string; name: string }) => {
      if (m.step === 'released') return onReleased.current?.();
      if (m.step === 'refused') return setCallError(`Not moved: declined on ${m.name}.`);
      if (m.step === 'ask') { if (!call && !moving && engine.conversations.has(m.conv)) setAskFrom({ conv: m.conv, callId: m.callId, name: m.name }); return; }
      // "take": honoured only by the device that is in that call. Microphone and camera off first, then leave, then say so.
      if (call && call.callId === m.callId && call.convId === m.conv && !call.handover) {
        const st = call;
        st.handover = true;
        (async () => {
          await st.room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
          await st.room.localParticipant.setCameraEnabled(false).catch(() => {});
          setCall(null);
          await leaveCall(st).catch(() => {});
          released.current = m.callId;
          await engine.sendCallMove(m.conv, m.callId, 'released').catch(() => {});
          setMoved({ conv: m.conv, callId: m.callId, video: st.video, name: m.name });
          engine.noteLocally(m.conv, `Call moved to ${m.name}`).catch(() => {});
        })();
      } else if (released.current === m.callId) engine.sendCallMove(m.conv, m.callId, 'released').catch(() => {});
    };
    engine.callMoveStepListeners.add(on);
    return () => { engine.callMoveStepListeners.delete(on); };
  }, [call, moving]);
  useEffect(() => { if (!moved) return; const t = setTimeout(() => setMoved(null), 30_000); return () => clearTimeout(t); }, [moved]);
  useEffect(() => { if (!askFrom) return; const t = setTimeout(() => setAskFrom(null), 40_000); return () => clearTimeout(t); }, [askFrom]);

  // Close the on-screen keyboard when a call screen opens.
  useEffect(() => {
    if (call) (document.activeElement as HTMLElement | null)?.blur?.();
  }, [call?.callId]);

  useEffect(() => {
    const onMove = (m: { from: string; callId: string; to: string; toCallId: string; video: boolean }) => {
      if (call && call.convId === m.from && call.callId === m.callId) switchCall(m.to, m.toCallId, call.video);
    };
    engine.callMoveListeners.add(onMove);
    return () => {
      engine.callMoveListeners.delete(onMove);
    };
  }, [call]);

  const endCall = async () => {
    if (!call) return;
    const st = call;
    // Counted before leaving: after it the list is empty whoever is still there, and the call would be marked as
    // ended for everyone while it goes on.
    const othersThere = st.room.remoteParticipants.size;
    setCall(null);
    await leaveCall(st);
    // Last one out marks the call as ended for everyone.
    if (othersThere === 0) await engine.callEnd(st.convId, st.callId, st.video);
  };

  endCallRef.current = endCall;

  return (
    <div className={`layout ${open ? 'has-open' : ''}`}>
      <aside className="sidebar">
        <SideResizer />
        {tab === 'chats' ? (
          <header className="sidehead">
            <div className="menuwrap">
              <button className="round flat" title="Menu" aria-label="Menu" onClick={() => setMenu(!menu)}><Icon d={I.menu} />{otherUnread() > 0 && <span className="menudot" title="New messages on another account" />}</button>
              {menu && (
                <>
                  <div className="menuback" onClick={() => setMenu(false)} />
                  <div className="menu" onClick={() => setMenu(false)}>
                    <div className="menuhead" onClick={(e) => e.stopPropagation()}>
                      <Avatar name={engine.me!.name} src={engine.avatarOf(engine.me!.id)} size={48} />
                      <div className="grow"><div className="mename"><b title={engine.me!.name}>{engine.me!.name}</b>{engine.profile.status && <span className="emojistatus">{engine.profile.status}</span>}</div><div className="muted small meline">{engine.me!.username ? `@${engine.me!.username}` : engine.me!.email}</div></div>
                      <button className={`acctarrow ${acctOpen ? 'open' : ''}`} aria-label="Accounts" aria-expanded={acctOpen} onClick={(e) => { e.stopPropagation(); setAcctOpen((v) => !v); }}><Icon d={I.chevron} size={18} /></button>
                    </div>
                    {/* Folded away by the arrow: a line still says that the other accounts are there. */}
                    {!acctOpen && otherAccounts().length > 0 && (
                      <button className="acct more" name="showaccounts" onClick={(e) => { e.stopPropagation(); setAcctOpen(true); }}>
                        <span className="grow muted">{otherAccounts().length === 1 ? `1 more account: ${otherAccounts()[0].name}` : `${otherAccounts().length} more accounts`}</span>
                        {otherUnread() > 0 && <span className="badge">{otherUnread()}</span>}
                      </button>
                    )}
                    {acctOpen && otherAccounts().map((a) => (
                      <button key={a.slot} className="acct" onClick={() => switchTo(a.slot)}>
                        <Avatar name={a.name} src={a.avatar} size={28} />
                        <span className="grow">{a.name}</span>
                        {a.unread > 0 && <span className="badge">{a.unread}</span>}
                      </button>
                    ))}
                    {acctOpen && accounts().length < MAX_ACCOUNTS && <button className="acct add" onClick={() => addAccount()}><Icon d={I.plus} /> Add Account</button>}
                    {acctOpen && <div className="menusep" />}
                    <button onClick={() => { setSettingsStart('profile'); setTab('settings'); }}><Icon d={I.profile} /> My Profile</button>
                    <div className="menusep" />
                    <button onClick={() => setModal('group')}><Icon d={I.group} /> New Group</button>
                    {engine.config.channels && <button onClick={() => setModal('channel')}><Icon d={I.megaphone} /> New Channel</button>}
                    {engine.config.channels && engine.config.publicChannels && <button name="menuchannels" onClick={() => setModal('channels')}><Icon d={I.globe} /> Public Channels</button>}
                    <button onClick={() => setTab('contacts')}><Icon d={I.contacts} /> Contacts</button>
                    <button onClick={() => setTab('calls')}><Icon d={I.phone} /> Calls</button>
                    <button name="menuapps" onClick={() => setTab('apps')}><Icon d={I.apps} /> Apps</button>
                    <button onClick={() => { setSettingsStart(undefined); setTab('settings'); }}><Icon d={I.settings} /> Settings</button>
                    {wantInstall() && <button name="menuinstall" onClick={() => startInstall(() => setInstallDlg(true))}><Icon d={I.install} /> {INSTALL_BUTTON}</button>}
                    <button className="nightrow" role="switch" aria-checked={getTheme() === 'dark'} name="night" onClick={(e) => { e.stopPropagation(); setTheme(getTheme() === 'dark' ? 'light' : 'dark'); force((x) => x + 1); }}>
                      <Icon d={I.moon} /> <span className="grow">Night Mode</span><span className={`switch ${getTheme() === 'dark' ? 'on' : ''}`} />
                    </button>
                  </div>
                </>
              )}
            </div>
            <label className="search">
              <Icon d={I.search} size={18} />
              <input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <button className="round flat" title="New chat" aria-label="New chat" onClick={() => setModal('new')}><Icon d={I.compose} /></button>
          </header>
        ) : tab === 'apps' && appSearch !== null ? (
          <header className="sidehead tabhead">
            <label className="search">
              <Icon d={I.search} size={18} />
              <input name="appsearch" placeholder="Search apps" aria-label="Search apps by name" autoFocus autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setAppSearch(null); else if (e.key === 'Enter') e.currentTarget.blur(); }} />
            </label>
            <button className="round flat" name="appsearchclose" title="Close search" aria-label="Close search" onClick={() => setAppSearch(null)}><Icon d={I.close} /></button>
          </header>
        ) : (
          <header className="sidehead tabhead">
            {tab === 'apps' && appFolder
              ? <button className="round flat" name="folderback" onClick={() => { setAppToOpen(undefined); if (appSub) setAppSub(null); else setAppFolder(null); }} aria-label={appSub ? 'Back to Games' : 'Back to Apps'}><Icon d={I.back} /></button>
              : <button className="round flat desktop-only" onClick={() => setTab('chats')} aria-label="Back to chats"><Icon d={I.back} /></button>}
            <h1>{tab === 'apps' && appFolder ? folderName(appFolder, appSub) : TAB_TITLES[tab]}</h1>
            {tab === 'contacts' && <button className="round flat" title="Browse people" onClick={() => setModal('browse')}><Icon d={I.search} /></button>}
            {tab === 'apps' && <button className="round flat" name="appsearchopen" title="Search apps" aria-label="Search apps" onClick={() => setAppSearch('')}><Icon d={I.search} /></button>}
          </header>
        )}
        {waiting && <div className="netline" role="status"><span className="spinner tiny" /> Waiting for network…</div>}
        {engine.syncNote && <div className="syncnote">{engine.syncNote}</div>}
        {schedNote && engine.conversations.get(schedNote.conv) && (
          <div className="syncnote schedbar" role="status">
            <button className="grow" name="schednote" onClick={() => { setTab('chats'); setOpen(schedNote.conv); setJumpTo({ id: schedNote.id, n: Date.now() }); setSchedNote(null); }}>
              <Icon d={I.clock} size={18} /> Scheduled call with {convTitle(engine.conversations.get(schedNote.conv)!)} {schedNote.kind === 'now' ? 'starts now' : 'in 10 minutes'}
            </button>
            <button aria-label="Dismiss" onClick={() => setSchedNote(null)}><Icon d={I.close} size={16} /></button>
          </div>
        )}
        {eventNote && (
          <div className="syncnote schedbar eventbar" role="status">
            <button className="grow" name="eventnote" onClick={() => { setEventNote(null); go({ to: 'calendar', at: eventNote.start }); }}>
              <Icon d={I.clock} size={18} /> <span>{eventNote.title}, {eventNote.allDay ? new Date(eventNote.start).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) : fmtWhen(eventNote.start)}</span>
            </button>
            <button aria-label="Dismiss" onClick={() => setEventNote(null)}><Icon d={I.close} size={16} /></button>
          </div>
        )}
        {taskNote && (
          <div className="syncnote schedbar eventbar" role="status">
            <button className="grow" name="tasknote" onClick={() => { setTaskNote(null); go({ to: 'tasks', id: taskNote.id }); }}>
              <Icon d={I.clock} size={18} /> <span>{taskNote.title}</span>
            </button>
            <button aria-label="Dismiss" onClick={() => setTaskNote(null)}><Icon d={I.close} size={16} /></button>
          </div>
        )}
        {newVersion && !call && <button className="syncnote updatebar" onClick={applyUpdate}>A new version of GateCape is available. Tap to update.</button>}
            {engine.liveShares.size > 0 && (
              <div className="livebar side" data-liveside>
                <Icon d={I.pin} size={18} />
                <span className="grow">Sharing your live location{engine.liveShares.size > 1 ? ` in ${engine.liveShares.size} chats` : (() => { const c = engine.conversations.get([...engine.liveShares.values()][0].conv); return c ? ` with ${convTitle(c)}` : ''; })()} until {clock(Math.max(...[...engine.liveShares.values()].map((v) => v.until)))}</span>
                <button name="livestopall" className="link" onClick={() => engine.stopAllLive().catch(() => {})}>Stop</button>
              </div>
            )}
        {!call && <AddedDevices onDevices={() => { setSettingsStart('devices'); setTab('settings'); }} />}
        {!call && <RecoveryKeyLine />}
        {!call && <SignInNotices onOpen={(page) => { setSettingsStart(page); setTab('settings'); }} />}
        {/* Not on a computer at the new address: whoever comes from the old one has GateCape installed already and would wonder which to remove. It stays in the menu. */}
        {tab === 'chats' && wantInstall() && !movedHere() && !(appSite() && !handheld()) && !installHidden && !call && (
          <div className="installbar" role="note">
            <button className="grow" name="installbar" onClick={() => startInstall(() => setInstallDlg(true))}><Icon d={I.install} size={18} /> {installHere()}</button>
            <button aria-label="Hide" name="installhide" title="Hide. The button stays in the menu." onClick={() => { try { localStorage.setItem('capetown.install.hide', '1'); } catch { /* private window */ } setInstallHidden(true); }}><Icon d={I.close} size={16} /></button>
          </div>
        )}
        {/* A scrolling box of its own for every page. With one box for all, an iPhone kept the position of the long Games
            list when the short page with the folders took its place, and the folders stood out of sight. */}
        <div className="sidescroll" key={`${tab}/${appFolder ?? ''}/${appSub ?? ''}${appFind !== undefined ? '/find' : ''}`}>
          {tab === 'chats' && !search && !inArchive && <StoriesBar onView={setStoryOwner} />}
          {tab === 'chats' && !search && !inArchive && <FolderTabs active={inFolder?.id ?? null} onPick={setFolder} onManage={() => setFolderDlg({})} allUnread={convs.filter((c) => !c.archived).reduce((n, c) => n + unreadOf(c), 0)} />}
          {tab === 'chats' && (
            <ul className="convlist">
              {shown.length === 0 && found.length === 0 && <li className="empty muted">{search ? 'Nothing found.' : 'No chats yet. Start one with the pencil button.'}</li>}
              {!q && inArchive && (
                <li className="archback" onClick={() => setArchivedView(false)}>
                  <span className="archicon"><Icon d={I.back} size={22} /></span>
                  <div className="meta"><span className="title">Archived</span><span className="preview">Back to all chats</span></div>
                </li>
              )}
              {!q && !inArchive && !inFolder && archived.length > 0 && (
                <li className="archrow" onClick={() => setArchivedView(true)}>
                  <span className="archicon"><Icon d={I.archive} size={22} /></span>
                  <div className="meta">
                    <div className="row"><span className="title">Archived</span></div>
                    <div className="row"><span className="preview">{archived.map((c) => convTitle(c)).join(', ')}</span>{archivedUnread > 0 && <span className="badge" title="Unread messages in archived chats">{archivedUnread}</span>}</div>
                  </div>
                </li>
              )}
              {shown.map((c) => (
                <SwipeRow key={c.id} className={`${c.id === open ? 'active' : ''} ${dropOn === c.id ? 'droptarget' : ''}`}
                  drop={c.id !== open && engine.canForwardTo(c) ? {
                    over: (e) => { if (!dragsMessage(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (dropOn !== c.id) setDropOn(c.id); },
                    leave: () => setDropOn((d) => (d === c.id ? null : d)),
                    drop: (e) => { if (!dragsMessage(e)) return; e.preventDefault(); setDropOn(null); const id = e.dataTransfer.getData(FORWARD_DRAG); if (id) forwardTo(id.split(','), c.id); },
                  } : undefined}
                  onClick={() => setOpen(c.id)} actions={rowActions(c)}
                  onMenu={(x, y) => setRowMenu({ id: c.id, x, y })}>
                  {c.saved ? <span className="archicon savedicon"><Icon d={I.bookmark} size={24} /></span> : <Avatar name={convTitle(c)} src={convAvatar(c)} size={54} group={c.kind === 'group'} />}
                  <div className="meta">
                    <div className="row">
                      <span className="title">{c.kind === 'group' && !c.saved && <span className="grpicon"><Icon d={c.isChannel ? I.megaphone : I.group} size={15} stroke={2.2} /></span>}<span className="name">{convTitle(c)}</span></span>
                      <span className="time">
                        {c.lastMine && !c.request && (() => {
                          const others = c.userIds.filter((u) => u !== engine.me?.id);
                          const read = others.length > 0 && others.every((u) => c.lastReadBy?.includes(u));
                          return <span className={`ticks ${read ? 'read' : ''}`} title={read ? 'Read' : 'Sent'}><Icon d={read ? I.ticks : I.tick} size={16} stroke={2} /></span>;
                        })()}
                        {fmtTime(c.lastAt)}
                      </span>
                    </div>
                    <div className="row">
                      <span className="preview">{c.request ? (engine.contacts.get(c.requestFrom ?? '')?.fresh ? 'Message request, new account' : 'Message request') : c.activeCall ? 'Call in progress' : c.lastText ?? ''}</span>
                      {engine.liveIn(c.id) && <span className="livemark" title="You are sharing your live location here" data-livemark><Icon d={I.pin} size={15} /></span>}
                      {c.unread > 0 ? <span className="badge">{c.unread}</span> : c.news && <span className="badge news" title="Something new" />}
                    </div>
                  </div>
                </SwipeRow>
              ))}
              {/* Saved Messages is always in the list. Until its first use there is no chat yet: this row makes it. With no
                  notes it has no date, so it stands below the chats that have one, as any chat would. */}
              {/* On a device linked a moment ago the chat can be there before its mark is: no second row beside it. */}
              {!q && !inArchive && !inFolder && !engine.savedChat() && !convs.some(isUnmarkedSaved) && (
                <li className={`savedrow ${dropOn === 'saved' ? 'droptarget' : ''}`}
                  onDragOver={(e) => { if (!dragsMessage(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (dropOn !== 'saved') setDropOn('saved'); }}
                  onDragLeave={() => setDropOn((d) => (d === 'saved' ? null : d))}
                  onDrop={(e) => { if (!dragsMessage(e)) return; e.preventDefault(); setDropOn(null); const id = e.dataTransfer.getData(FORWARD_DRAG); if (id) engine.openSaved().then((to) => forwardTo(id.split(','), to)).catch((x) => setCallError(x.message)); }}
                  onClick={() => engine.openSaved().then((id) => setOpen(id)).catch((e) => setCallError(e.message))}>
                  <span className="archicon savedicon"><Icon d={I.bookmark} size={24} /></span>
                  <div className="meta">
                    <div className="row"><span className="title"><span className="name">Saved Messages</span></span></div>
                    <div className="row"><span className="preview">Notes to yourself, on all your devices</span></div>
                  </div>
                </li>
              )}
              {q && found.length > 0 && <li className="foundhead muted">Messages</li>}
              {q && found.map((m) => {
                const c = engine.conversations.get(m.conv);
                if (!c) return null;
                return (
                  <li key={m.id} className="foundmsg" onClick={() => { setOpen(m.conv); setJumpTo({ id: m.id, n: Date.now() }); }}>
                    <Avatar name={convTitle(c)} src={convAvatar(c)} size={54} group={c.kind === 'group'} />
                    <div className="meta">
                      <div className="row">
                        <span className="title"><span className="name">{convTitle(c)}</span></span>
                        <span className="time">{fmtTime(m.at)}</span>
                      </div>
                      <div className="row">
                        <span className="preview">{m.mine ? 'You: ' : c.kind === 'group' ? `${engine.nameOf(m.from)}: ` : ''}<Marked text={m.text ?? m.file?.name ?? ''} q={q} /></span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <InlinePage.Provider value={true}>
            {tab === 'contacts' && <Contacts onClose={() => setTab('chats')} onOpen={(id) => { setTab('chats'); setOpen(id); }} onCall={(id, video) => { setOpen(id); startCall(id, video); }} />}
            {tab === 'apps' && <AppFolders find={appFind} onCity={() => setCityOpen(true)} folder={appFolder} sub={appSub} onSub={(s) => { setAppSearch(null); setAppSub(s); }} link={appToOpen} onFolder={(f) => { setAppSearch(null); setAppSub(null); setAppFolder(f); }} title={convTitle} photo={convAvatar} />}
            {tab === 'calls' && <Calls onCall={(id, video) => { setOpen(id); startCall(id, video, engine.conversations.get(id)?.activeCall?.callId); }} onOpen={(id, msg) => { setTab('chats'); setOpen(id); setJumpTo({ id: msg, n: Date.now() }); }} />}
            {tab === 'settings' && <Settings key={`${settingsStart ?? 'home'}${bizManage ?? ''}`} start={settingsStart} business={bizManage} onTab={setTab} onOpenChat={(id) => { setTab('chats'); setOpen(id); }} />}
          </InlinePage.Provider>
        </div>
        <nav className="tabbar">
          {(['contacts', 'calls', 'chats', 'apps', 'settings'] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              <Icon d={TAB_ICONS[t]} size={26} />
              <span>{TAB_TITLES[t]}</span>
              {t === 'chats' && unreadTotal > 0 && <span className="badge">{unreadTotal}</span>}
            </button>
          ))}
        </nav>
      </aside>
      <main className="chat">
        {open && engine.conversations.get(open) ? (
          <ChatView
            key={open}
            looking={looking}
            conv={engine.conversations.get(open)!}
            onBack={() => setOpen(null)}
            onCall={(video, existing, mode) => startCall(open, video, existing, mode)}
            inCall={!!call}
            jumpTo={jumpTo}
            shared={shareFor?.id === open ? shareFor.shared : undefined}
            onSharedTaken={() => setShareFor(null)}
            onJump={(convId, id) => { if (engine.conversations.has(convId)) { setOpen(convId); setJumpTo({ id, n: Date.now() }); } }}
          />
        ) : (
          <div className="center muted emptypane"><span>Select a chat. Everything here is end-to-end encrypted.</span>{!wrapped() && <button className="link" name="gohome" onClick={goHome}>About GateCape</button>}</div>
        )}
      </main>
      {installDlg && <InstallDialog onClose={() => setInstallDlg(false)} onHelp={() => { setSettingsStart('help'); setTab('settings'); }} />}
      {folderDlg && <FolderDialog conv={folderDlg.conv ? engine.conversations.get(folderDlg.conv) : undefined} title={folderDlg.conv && engine.conversations.get(folderDlg.conv) ? convTitle(engine.conversations.get(folderDlg.conv)!) : undefined} onClose={() => setFolderDlg(null)} />}
      {rowMenu && engine.conversations.get(rowMenu.id) && (
        <div className="backdrop clear" onClick={() => setRowMenu(null)} onContextMenu={(e) => { e.preventDefault(); setRowMenu(null); }}>
          <div className="menu rowmenu" style={{ left: Math.min(rowMenu.x, innerWidth - 220), top: Math.min(rowMenu.y, innerHeight - 262) }}>
            <button onClick={() => setBgChat(rowMenu.id)}><Icon d={I.photo} size={20} /> Background</button>
            <button name="addtofolder" onClick={() => setFolderDlg({ conv: rowMenu.id })}><Icon d={I.folder} size={20} /> Add to Folder</button>
            {rowActions(engine.conversations.get(rowMenu.id)!).reverse().map((a) => (
              <button key={a.label} name={`row-${a.cls}`} className={a.cls === 'block' || a.cls === 'delete' ? 'dangertext' : ''} onClick={a.run}><Icon d={a.icon} size={20} /> {a.label}</button>
            ))}
          </div>
        </div>
      )}
      {shared && (
        <div className="backdrop" onClick={() => setShared(null)}>
          <div className="modal sharepick" onClick={(e) => e.stopPropagation()}>
            <header><b>Share to…</b><button className="round flat" aria-label="Close" onClick={() => setShared(null)}><Icon d={I.close} /></button></header>
            <div className="sharewhat muted small">
              {shared.files.length > 0 && <span>{shared.files.length === 1 ? shared.files[0].name : `${shared.files.length} files`}</span>}
              {shared.text && <span className="sharetext">{shared.text.slice(0, 140)}</span>}
            </div>
            <label className="search"><Icon d={I.search} size={18} /><input name="sharesearch" placeholder="Search chats" autoFocus value={shareQ} onChange={(e) => setShareQ(e.target.value)} /></label>
            <ul className="convlist body">
              {convs.filter((c) => !c.left && !c.request && convTitle(c).toLowerCase().includes(shareQ.trim().toLowerCase())).map((c) => (
                <li key={c.id} onClick={() => { setShareFor({ id: c.id, shared }); setShared(null); setShareQ(''); setTab('chats'); setOpen(c.id); }}>
                  {c.saved ? <span className="archicon savedicon"><Icon d={I.bookmark} size={22} /></span> : <Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} />}
                  <div className="meta"><span className="title">{convTitle(c)}</span></div>
                </li>
              ))}
              {convs.length === 0 && <li className="empty muted">No chats yet. Start one first, then share again.</li>}
            </ul>
            <p className="groupnote">Nothing is sent until you press Send in the chat. It goes end-to-end encrypted, like every message.</p>
          </div>
        </div>
      )}
      {reporting && <ReportDialog userId={reporting.userId} messageId={reporting.messageId} mediaId={reporting.mediaId} onClose={() => setReporting(null)} />}
      {bgChat && engine.conversations.get(bgChat) && (
        <div className="backdrop" onClick={() => setBgChat(null)}>
          <div className="modal bgmodal" onClick={(e) => e.stopPropagation()}>
            <header><b>Chat Background</b><button className="round flat" aria-label="Close" onClick={() => setBgChat(null)}><Icon d={I.close} /></button></header>
            <ChatBackgroundPicker scope={bgChat} />
          </div>
        </div>
      )}
      {blockAsk && (
        <div className="backdrop" onClick={() => setBlockAsk(null)}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Block {engine.nameOf(blockAsk)}?</b>
            <p className="muted small">They won't be able to message or call you. You can unblock them in Settings.</p>
            <button className="dangerbtn" onClick={() => { const u = blockAsk; setBlockAsk(null); engine.block(u).catch(console.error); }}>Block</button>
            <button className="link" onClick={() => setBlockAsk(null)}>Cancel</button>
          </div>
        </div>
      )}
      {goneAsk && engine.conversations.get(goneAsk) && !engine.conversations.get(goneAsk)!.left && <DeleteChatAsk conv={engine.conversations.get(goneAsk)!} onClose={() => setGoneAsk(null)} onDone={() => setOpen((o) => (o === goneAsk ? null : o))} />}
      {storyOwner && <StoryViewer owner={storyOwner} onClose={() => setStoryOwner(null)} onOpenChat={(id) => { setTab('chats'); setOpen(id); }} />}
      {forwarding && (
        <div className="backdrop" onClick={() => setForwarding(null)}>
          <div className="modal sharepick forwardpick" onClick={(e) => e.stopPropagation()}>
            <header><b>{forwarding.length > 1 ? `Forward ${forwarding.length} messages to…` : 'Forward to…'}</b><button className="round flat" aria-label="Close" onClick={() => setForwarding(null)}><Icon d={I.close} /></button></header>
            <label className="search"><Icon d={I.search} size={18} /><input name="forwardsearch" placeholder="Search chats" autoFocus value={fwdQ} onChange={(e) => setFwdQ(e.target.value)} /></label>
            <ul className="convlist body">
              {convs.filter((c) => engine.canForwardTo(c) && convTitle(c).toLowerCase().includes(fwdQ.trim().toLowerCase())).map((c) => (
                <li key={c.id} onClick={() => { forwardTo(forwarding, c.id); setForwarding(null); setFwdQ(''); }}>
                  {c.saved ? <span className="archicon savedicon"><Icon d={I.bookmark} size={22} /></span> : <Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} />}
                  <div className="meta"><span className="title">{convTitle(c)}</span></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {fwdWait && (
        <div className="toast undo" role="status">
          <span>Forwarding {fwdWait.msgs.length > 1 ? `${fwdWait.msgs.length} messages ` : ''}to {engine.conversations.get(fwdWait.to) ? convTitle(engine.conversations.get(fwdWait.to)!) : 'chat'}…</span>
          <button name="undoforward" onClick={() => { clearTimeout(fwdWait.timer); fwdRef.current = null; setFwdWait(null); }}>Undo</button>
        </div>
      )}
      {elsewhere && !incoming && !askFrom && !moved && (
        <div className="incoming elsewhere">
          <div className="who"><b>On a call on {elsewhere.name}</b><span className="muted small">{convTitle(engine.conversations.get(elsewhere.conv)!)}</span></div>
          <button className="accept" name="movehere" onClick={() => takeCall(elsewhere)}>Move here</button>
        </div>
      )}
      {askFrom && !call && (
        <div className="incoming elsewhere">
          <div className="who"><b>Move the call here?</b><span className="muted small">From {askFrom.name}. The microphone switches on here, the camera stays off.</span></div>
          <button className="danger" onClick={() => { engine.sendCallMove(askFrom.conv, askFrom.callId, 'refused').catch(() => {}); setAskFrom(null); }}>Not now</button>
          <button className="accept" name="movehere" onClick={() => takeCall(askFrom)}>Move here</button>
        </div>
      )}
      {moved && !call && (
        <div className="incoming elsewhere">
          <div className="who"><b>Call moved to {moved.name}</b><span className="muted small">If that was not you, take it back and check your devices in Settings.</span></div>
          <button className="accept" name="takeback" onClick={() => takeCall(moved)}>Take back</button>
        </div>
      )}
      {moving && <div className="toast" role="status">{moving}</div>}
      {call && movePick && (
        <div className="backdrop" style={{ zIndex: 60 }} onClick={() => setMovePick(null)}>
          <div className="modal movepick" onClick={(e) => e.stopPropagation()}>
            <header><b>Move the call to…</b><button className="round flat" aria-label="Close" onClick={() => setMovePick(null)}><Icon d={I.close} /></button></header>
            <p className="small muted">GateCape must be open on that device. It asks there before the call moves.</p>
            <ul className="convlist body">
              {movePick.map((d) => (
                <li key={d.id} onClick={() => { engine.sendCallMove(call.convId, call.callId, 'ask', d.id).then(() => setCallError(`Asked ${d.name}. Confirm it there.`)).catch((e) => setCallError(e.message)); setMovePick(null); }}>
                  <div className="meta"><span className="title">{d.name}</span></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {callError && <div className="toast" onClick={() => setCallError(null)}>{callError}</div>}
      {engine.pendingDevices[0] && !call && !scan && !engine.qrLinking && <ApproveDevice key={engine.pendingDevices[0].id} d={engine.pendingDevices[0]} onScan={() => setScan(true)} />}
      {!call && <Suspense fallback={null}><VaultLend /></Suspense>}
      {scan && !call && <ScanDevice onClose={() => setScan(false)} />}
      {engine.resetPending && !engine.pendingDevices[0] && !call && <ResetWarning />}
      {engine.linkUsedAt > 0 && !engine.pendingDevices[0] && !call && (
        <div className="backdrop top">
          <div className="modal approve linkused">
            <header><b>Sign-in code used</b></header>
            <div className="body">
              <p>A sign-in code was used just now on another device.</p>
              <p className="muted small">That device will ask for approval here. If it isn't you, deny it: it gets no access to your chats.</p>
              <div className="row"><button onClick={() => { engine.linkUsedAt = 0; engine.checkPendingDevices().catch(() => {}); }}>OK</button></div>
            </div>
          </div>
        </div>
      )}
      {incoming && !phoneRings && (
        <IncomingCall
          key={incoming.activeCall!.callId}
          name={engine.nameOf(incoming.activeCall!.from)}
          photo={engine.avatarOf(incoming.activeCall!.from)}
          video={incoming.activeCall!.video}
          mode={incoming.activeCall!.mode}
          group={incoming.kind === 'group' ? convTitle(incoming) : undefined}
          onDecline={() => { const ac = incoming.activeCall; if (!ac) return; setDismissed((d) => new Set(d).add(ac.callId)); engine.sendCallState(incoming.id, ac.callId, 'declined', ac.video); }}
          onAnswer={() => { const ac = incoming.activeCall; if (!ac) return; setOpen(incoming.id); startCall(incoming.id, ac.video, ac.callId); }}
        />
      )}
      {otherRinging && !incoming && !phoneRings && (
        <IncomingCall
          key={otherRinging.callId}
          name={otherRinging.from}
          video={otherRinging.video}
          mode={otherRinging.mode}
          group={otherRinging.group}
          account={accounts().find((a) => a.slot === otherRinging.slot)?.name ?? 'your other account'}
          onDecline={() => setDismissed((d) => new Set(d).add(otherRinging.callId))}
          onAnswer={() => answerOn(otherRinging)}
        />
      )}
      {framesOn && others && others.split(',').map((slot) => (
        <iframe key={slot} className="bgaccount" data-slot={slot} src={`/#bg=${slot}`} title="" aria-hidden="true" tabIndex={-1} style={{ display: 'none' }} />
      ))}
      {call && (
        <Suspense fallback={null}><CallView
          state={call}
          onLeave={endCall}
          title={convTitle(engine.conversations.get(call.convId)!)}
          group={engine.conversations.get(call.convId)?.kind === 'group'}
          onAdd={() => setAddToCall(true)}
          onMoveAway={() => engine.otherDevices().then((l) => (l.length ? setMovePick(l) : setCallError('No other device of yours is signed in.'))).catch((e) => setCallError(e.message))}
        /></Suspense>
      )}
      {call && addToCall && <AddToCall call={call} onClose={() => setAddToCall(false)} onMoved={(to, id) => switchCall(to, id, call.video)} />}
      {(modal === 'new' || modal === 'group' || modal === 'channel') && <NewChat key={modal} group={modal !== 'new'} channel={modal === 'channel'} onClose={() => setModal(null)} onOpen={(id) => { setModal(null); setOpen(id); }} />}
      {gameAsk && (
        <div className="backdrop top">
          <div className={`modal gamemodal gamedialog g-${gameAsk.game}`} data-gameinvite={gameAsk.game}>
            <GameHead dialog game={gameAsk.game} title="Invitation" fame={false} onClose={() => setGameAsk(null)} />
            <div className="body gameinvite">
              <Avatar name={engine.nameOf(gameAsk.from)} src={engine.avatarOf(gameAsk.from)} size={72} />
              <p><b>{engine.nameOf(gameAsk.from)}</b> invites you to {LIVE_INVITES[gameAsk.game]?.a ?? `a game of ${INVITE_GAMES[gameAsk.game]}`}.</p>
              <p className="small muted">{gameAsk.game === 'buggies' ? 'Play opens a chat with them, puts the race in it and takes you to the starting line. They join from the chat; until then you can start against the computer.' : gameAsk.game === 'ahoy' ? 'Play opens a chat with them, puts the battle in it and takes you to the harbour. They join from the chat; until then you can start against the computer.' : gameAsk.game === 'bomber' ? 'Play opens a chat with them, puts the match in it and takes you to the maze. They join from the chat; until then you can start against the computer.' : gameAsk.game === 'volley' ? 'Play opens a chat with them, puts the match in it and takes you to the beach. They join from the chat, and then you start.' : 'Play opens a chat with them and puts the board in it. If they are not here right now, the game waits for them: they get it as soon as they open GateCape.'}</p>
              {gameAsk.error && <p className="error small">{gameAsk.error}</p>}
              <div className="gameacts">
                <button name="invite-play" disabled={gameAsk.busy} onClick={playInvited}>{gameAsk.busy ? 'Starting…' : 'Play'}</button>
                <button className="secondary" name="invite-later" disabled={gameAsk.busy} onClick={() => setGameAsk(null)}>Not now</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {noProfile && (
        <Modal title="Profile" onClose={() => setNoProfile(null)}>
          <p style={{ margin: 0 }} data-noprofile>{noProfile.error ?? (noProfile.name === '?' ? 'There is no profile at this address.' : `There is no profile @${noProfile.name}. Check the name, or find the person by their exact email in Contacts.`)}</p>
          {noProfile.error && <button onClick={() => openByName(noProfile.name)}>Try again</button>}
        </Modal>
      )}
      <SeekSign />
      {cityOpen && <Suspense fallback={null}><CityInApp onLeave={() => setCityOpen(false)} onOpen={(app) => { setAppToOpen(undefined); setTimeout(() => openApp(app.kind === 'game' ? 'games' : 'tools', app.id)); }} /></Suspense>}
      <SharedToMe /><RecordOffer /><WorkOffer onKept={(tool) => openApp('tools', tool)} />
      {invBoard && <GameBoard msgId={invBoard} onClose={() => setInvBoard(null)} />}
      {invRace && <RacePlay msgId={invRace} onClose={() => setInvRace(null)} />}
      {profile && (
        <Profile userId={profile} onClose={() => setProfile(null)}
          onOpenChat={(id) => { setProfile(null); setTab('chats'); setOpen(id); }}
          onCall={(id, video) => { setProfile(null); setOpen(id); startCall(id, video); }} />
      )}
      {bizCard && <Suspense fallback={null}><BusinessCard b={bizCard} onClose={() => setBizCard(null)}
        onOpenChat={(id) => { setBizCard(null); setTab('chats'); setOpen(id); }}
        onManage={(id) => { setBizCard(null); setBizManage(id); setSettingsStart('business'); setTab('settings'); }} /></Suspense>}
      {modal === 'channels' && <Channels onClose={() => setModal(null)} onNew={() => setModal('channel')} onOpen={(id) => { setModal(null); setTab('chats'); setOpen(id); }} />}
      {modal === 'browse' && <Browse onClose={() => setModal(null)} onOpen={(id) => { setModal(null); setOpen(id); }} />}
    </div>
  );
}

export function fmtTime(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return clock(d);
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/**
 * Adds someone during a call. In a group they are added to the group and the call is re-announced.
 * In a 1:1 call a new group with all three is created and the call moves there.
 */
function AddToCall({ call, onClose, onMoved }: { call: CallState; onClose: () => void; onMoved: (to: string, callId: string) => void }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const conv = engine.conversations.get(call.convId)!;
  return (
    <div className="backdrop top" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const u = await engine.lookupUser(email.trim());
          if (conv.userIds.includes(u.id)) throw new Error('They are already in this chat.');
          if (conv.kind === 'group') {
            await engine.addUsers(conv.id, [u.id]);
            await engine.callReinvite(conv.id, call.callId, call.video);
          } else {
            const moved = await engine.moveCallToGroup(conv.id, call.callId, call.video, u.id);
            onMoved(moved.groupId, moved.callId);
          }
          onClose();
        } catch (err: any) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}>
        <header><b>Add to call</b><button type="button" className="icon" onClick={onClose}>✕</button></header>
        <div className="body">
          <input type="text" name="who" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" placeholder="Email or @username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          {conv.kind === 'direct' && <p className="muted small">The call continues in a new group with all three of you, with new encryption keys.</p>}
          <button disabled={busy}>{busy ? 'Adding…' : 'Add'}</button>
          {error && <p className="error">{error}</p>}
        </div>
      </form>
    </div>
  );
}

/** Shown on a device that holds the identity key when a new device of mine asks to be approved. */
/** Shown on every signed-in device while an identity reset of the account is waiting for its time. */
function ResetWarning() {
  const r = engine.resetPending!;
  const [busy, setBusy] = useState(false);
  const [later, setLater] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (later) return null;
  return (
    <div className="backdrop top">
      <div className="modal approve resetwarn">
        <header><b>Account reset requested</b></header>
        <div className="body">
          <p>Someone signed in with your Google account on a new browser and asked to <b>start a new identity</b>.</p>
          <p className="muted small">On {dateTime(r.effectiveAt)} this would sign out this device and all your others. If that was you and you still have this device, cancel it and link the new browser instead. If it wasn't you, cancel it and change your Google password.</p>
          <div className="row">
            <button type="button" className="secondary" disabled={busy} onClick={() => setLater(true)}>Decide later</button>
            <button type="button" className="danger" disabled={busy} onClick={() => { setBusy(true); engine.cancelReset().catch((e) => { setError(e.message); setBusy(false); }); }}>Cancel the reset</button>
          </div>
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  );
}

function ApproveDevice({ d, onScan }: { d: PendingDevice; onScan: () => void }) {
  const [code, setCode] = useState('');
  const [copyHistory, setCopyHistory] = useState(COPY_HISTORY_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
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
  return (
    <div className="backdrop top">
      <form className="modal approve" onSubmit={(e) => { e.preventDefault(); run(() => engine.approveDevice(d.id, d.signatureKey, code.trim(), copyHistory)); }}>
        <header><b>New sign-in</b></header>
        <div className="body">
          {d.viaCode && <p className="viacode"><b>A sign-in code was used just now.</b> This device came in with a code made on one of your devices. You will confirm with your passkey.</p>}
          <p><b>{d.name || 'A new device'}</b> wants to sign in to your account.</p>
          <p className="muted small">If this is you, enter the code shown on that device. If it isn't you, deny it: it will get no access to your chats.</p>
          <input placeholder="Code shown on the new device" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" autoCorrect="off" spellCheck={false} autoFocus />
          {!d.viaCode && <button type="button" className="link" name="scaninstead" onClick={onScan}>Scan its QR code instead</button>}
          <CopyHistoryChoice device={d.name} value={copyHistory} onChange={setCopyHistory} />
          <div className="row">
            <button type="button" className="danger" disabled={busy} onClick={() => run(() => engine.denyDevice(d.id))}>Deny</button>
            <button disabled={busy || !code.trim()}>Approve</button>
          </div>
          {error && <p className="error">{error}</p>}
        </div>
      </form>
    </div>
  );
}

const SIDE_KEY = 'capetown.sidebar';
const SIDE_DEFAULT = 340;
const clampSide = (w: number) => Math.round(Math.max(260, Math.min(w, 620, window.innerWidth * 0.6)));
const applySide = (w: number) => document.documentElement.style.setProperty('--side', `${w}px`);
{
  const saved = Number(localStorage.getItem(SIDE_KEY));
  if (saved) applySide(clampSide(saved));
}

/** Drag the border between the chat list and the chat to resize the list; double-click resets it. */
function SideResizer() {
  const drag = (e: React.PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    let w = SIDE_DEFAULT;
    const move = (ev: PointerEvent) => { w = clampSide(ev.clientX); applySide(w); };
    const up = () => {
      el.classList.remove('dragging');
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      localStorage.setItem(SIDE_KEY, String(w));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const reset = () => { applySide(SIDE_DEFAULT); localStorage.removeItem(SIDE_KEY); };
  return <div className="sideresizer" role="separator" aria-orientation="vertical" title="Drag to resize. Double-click to reset." onPointerDown={drag} onDoubleClick={reset} />;
}

/** A one-line excerpt around the first match, with the match highlighted. */
function Marked({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return <>{text.slice(0, 120)}</>;
  const from = Math.max(0, i - 24);
  return <>{from > 0 ? '…' : ''}{text.slice(from, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length, i + q.length + 90)}</>;
}

/** A chat row: swipe left on a touch screen to reveal its actions, right-click on a computer for the same menu. */
function SwipeRow({ className, onClick, onMenu, actions, children, drop }: {
  drop?: { over: (e: React.DragEvent) => void; leave: () => void; drop: (e: React.DragEvent) => void };
  className: string; onClick: () => void; onMenu: (x: number, y: number) => void;
  actions: { label: string; icon: ReactNode; cls: string; run: () => void }[]; children: ReactNode;
}) {
  const W = actions.length * 76;
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const cur = useRef(0);
  const start = useRef<{ x: number; y: number; from: number; horiz: boolean | null } | null>(null);
  // Holding a row on a touch screen opens the same menu as a right-click.
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  return (
    <li className={`swiperow ${className} ${dx ? 'swiped' : ''}`}
      onDragOver={drop?.over} onDragLeave={drop && ((e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) drop.leave(); })} onDrop={drop?.drop}
      onContextMenu={(e) => { e.preventDefault(); onMenu(e.clientX, e.clientY); }}
      onClick={() => { if (held.current) { held.current = false; return; } dx ? setDx(0) : onClick(); }}
      onTouchStart={(e) => {
        const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY, from: dx, horiz: null };
        held.current = false; clearTimeout(hold.current);
        const { clientX, clientY } = t;
        hold.current = setTimeout(() => { if (start.current && start.current.horiz === null) { held.current = true; onMenu(clientX, clientY); } }, 550);
      }}
      onTouchMove={(e) => {
        const s = start.current; if (!s) return;
        const t = e.touches[0]; const mx = t.clientX - s.x, my = t.clientY - s.y;
        if (s.horiz === null && Math.abs(mx) + Math.abs(my) > 8) s.horiz = Math.abs(mx) > Math.abs(my);
        if (s.horiz !== null) clearTimeout(hold.current);
        if (!s.horiz) return;
        setDrag(true);
        cur.current = Math.max(-W, Math.min(0, s.from + mx));
        setDx(cur.current);
      }}
      onTouchEnd={(e) => { clearTimeout(hold.current); if (held.current) { e.preventDefault(); setTimeout(() => { held.current = false; }, 400); } if (start.current?.horiz) setDx(cur.current < -W / 2 ? -W : 0); setDrag(false); start.current = null; }}>
      <div className="swipebody" style={{ transform: `translateX(${dx}px)`, transition: drag ? 'none' : 'transform .18s' }}>{children}</div>
      <div className="swipeacts" style={{ width: W }} aria-hidden={dx === 0}>
        {actions.map((a) => (
          <button key={a.label} className={a.cls} tabIndex={dx ? 0 : -1} onClick={(e) => { e.stopPropagation(); setDx(0); a.run(); }}><Icon d={a.icon} size={22} />{a.label}</button>
        ))}
      </div>
    </li>
  );
}
