// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { openShareHere } from '../lib/shareLink';
import { openProfileHere } from '../lib/profileLink';
import { PublicMark } from './Channels';
import { clock, dateTime } from '../lib/time';
import { DuelCard } from './Duel';
import { RaceCard } from './Race';
import { GameCard } from './GameBoard';
import { LaterForm, LaterList, SchedCard, ScheduleForm } from './Schedule';
import { TodoCard } from './TodoCard';
import { ChatBgLayer } from './ChatBackground';
import { STICKERS, Sticker, isSticker } from './Stickers';
import { AnimatedEmoji } from './AnimatedEmoji';
import { splitEmoji } from '../lib/animEmoji';
import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from './Modal';
import { EmojiPicker } from './EmojiPicker';
import { RecordButton } from './Recorder';
import { RoundNote, VoiceNote } from './MediaNotes';
import { albumSpans, chatRows } from '../lib/album';
import { PhotoView } from './PhotoView';
import { VideoView } from './VideoView';
import { OnceBubble, OnceViewer } from './Once';
import { SendFiles, filesFrom, onlyLocalLinks } from './SendFiles';
import { APPLE, isOnlyEmoji } from '../lib/emoji';
import { type CallMode, engine, LIVE_SPANS, STICKER_FILE_MAX, timerLabel, type Card, type Conversation, type Message, type Place } from '../lib/engine';
import { PeoplePicker } from './PeoplePicker';
import { downloadAndDecrypt, encryptAndUpload } from '../lib/attachments';
import { fmtBytes, fmtDay } from '../lib/bigFile';
import { cancelGet, cancelSend, getBig, getJob, retrySend, saveReady, sendJobs, useBigJobs } from '../lib/bigJobs';
import { callsSupported } from '../lib/callLoad';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { convAvatar, convTitle, fmtTime } from './Main';
import { ConversationInfo, Verify } from './ConversationInfo';
import { I, Icon } from './icons';
import { go, openReport, openProfile, openForward, FORWARD_DRAG } from './profileBus';

// A calendar file in a chat: its window, and the code that reads such files, are fetched when one is opened.
const CalendarFile = lazy(() => import('./CalendarFile'));
const ContactFile = lazy(() => import('./ContactFile'));
const PdfFile = lazy(() => import('./PdfFile'));
import { type Anchor, anchorOf, applyAnchor, leftAt, setLeftAt } from '../lib/scrollpos';
import { OfficialMark } from './Official';

/** On touch devices, tapping or scrolling the message list closes the on-screen keyboard. */
function hideKeyboard() {
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) el.blur();
}

/** The most messages that can be selected at a time. */
const SELECT_MAX = 100;
const copyable = (m: Message) => !!m.text && !m.once;

const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥'];

/** The first of the last `n` messages from others: where the unread ones begin. Calls and notes are not counted as unread. */
function firstUnread(msgs: Message[], n: number): string | null {
  let first: string | null = null;
  for (let i = msgs.length - 1; i >= 0 && n > 0; i--) if (!msgs[i].mine && msgs[i].type !== 'system' && msgs[i].type !== 'call') { first = msgs[i].id; n--; }
  return first;
}
/** The view starts a little above the first unread message, so that the line over it is seen. */
const NEW_OFF = -48;
/**
 * How many rows of a chat are drawn. A chat is redrawn at every change anywhere in the app, and with all its rows that
 * took longer with every message: some hundred milliseconds at 300, seconds at a few thousand. So only the newest rows
 * stand in the page, older ones come as one scrolls up to them (ROWS_MORE at a time, ROWS_NEAR px before the top), and
 * a message that is asked for (a search hit, a pin, the place the chat was left at, the first unread one) brings the
 * rows from itself on, with ROWS_LEAD rows above it. Back at the newest message the list is short again.
 */
const ROWS = 120, ROWS_MORE = 120, ROWS_LEAD = 30, ROWS_NEAR = 1500;

export function ChatView({ looking, conv, onBack, onCall, inCall, jumpTo, onJump, shared, onSharedTaken }: { /** Whether the window is being looked at (lib/looking.ts). */ looking: boolean; shared?: { text: string; files: File[] }; onSharedTaken?: () => void; onJump?: (convId: string, msgId: string) => void; conv: Conversation; onBack: () => void; onCall: (video: boolean, existing?: string, mode?: CallMode) => void; inCall: boolean; jumpTo?: { id: string; n: number } | null }) {
  const [callMenu, setCallMenu] = useState<boolean | null>(null);
  const [schedule, setSchedule] = useState<boolean | null>(null);
  const [later, setLater] = useState<'form' | 'list' | null>(null);
  const heldCall = useRef(false);
  const holdTimer = useRef(0);
  useEngine();
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [upload, setUpload] = useState<number | null>(null);
  const [info, setInfo] = useState(false);
  const [verifyKey, setVerifyKey] = useState<string | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [editing, setEditing] = useState<Message | null>(null);
  const [attach, setAttach] = useState(false);
  const [pickContact, setPickContact] = useState(false);
  const [place, setPlace] = useState<Place | 'wait' | null>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  /** Asks the browser for the position once; nothing is sent until the person confirms. */
  const locate = () => {
    if (!navigator.geolocation) return setError('This browser cannot share a location.');
    setPlace('wait');
    navigator.geolocation.getCurrentPosition(
      (p) => setPlace({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }),
      (e) => { setPlace(null); setError(e.code === e.PERMISSION_DENIED ? 'Location access is turned off for GateCape in the browser settings.' : 'Could not find your location. Try again.'); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  };
  const [deleting, setDeleting] = useState<Message[] | null>(null);
  /** The messages ticked after Select in the message menu; null when nothing is being selected. */
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const tickMessage = (id: string) => setSelection((old) => {
    const next = new Set(old);
    if (!next.delete(id) && next.size < SELECT_MAX) next.add(id);
    return next;
  });
  /** All photos of an album at once: ticked together, or all off when every one was on. */
  const tickAlbum = (ids: string[]) => setSelection((old) => {
    const next = new Set(old);
    if (ids.every((id) => next.has(id))) ids.forEach((id) => next.delete(id));
    else for (const id of ids) if (next.size < SELECT_MAX) next.add(id);
    return next;
  });
  const [find, setFind] = useState<string | null>(null);
  const [hits, setHits] = useState<string[]>([]);
  const [hitAt, setHitAt] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [pinAt, setPinAt] = useState(0);

  /** Scrolls to a message and highlights it briefly. */
  const jump = (id: string) => {
    const el = document.querySelector(`.messages [data-mid="${id}"]`);
    // An older message whose row is not drawn: draw from it on, and go there once it stands in the page.
    if (!el) { if (rowOf.current.has(id)) setWanted({ id, n: Date.now() }); return; }
    el.scrollIntoView({ block: 'center' });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };
  /** A message that was asked for while its row was not drawn. */
  const [wanted, setWanted] = useState<{ id: string; n: number } | null>(null);
  /** The oldest row that is drawn after scrolling up; null: only the newest ones. */
  const [oldest, setOldest] = useState<string | null>(null);
  /** In which row each message stands (an album is one row). */
  const rowOf = useRef(new Map<string, number>());
  /** The first row that is drawn, when that is more than the newest ones; and which asked-for message was gone to. */
  const drawnFrom = useRef<string | null>(null);
  const wentTo = useRef(0);
  // Opened from a search result in the chat list.
  useEffect(() => {
    if (!jumpTo || !msgs.some((m) => m.id === jumpTo.id)) return;
    const t = setTimeout(() => jump(jumpTo.id), 60);
    return () => clearTimeout(t);
  }, [jumpTo?.id, jumpTo?.n, msgs.length > 0]);
  // Search inside this chat: on the device, newest match first.
  useEffect(() => {
    if (find === null) return;
    const t = setTimeout(() => {
      engine.searchMessages(find, conv.id, 500).then((r) => {
        setHits(r.map((m) => m.id));
        setHitAt(0);
        if (r[0]) jump(r[0].id);
      });
    }, 200);
    return () => clearTimeout(t);
  }, [find, conv.id]);
  const step = (d: number) => {
    if (!hits.length) return;
    const n = (hitAt + d + hits.length) % hits.length;
    setHitAt(n);
    jump(hits[n]);
  };
  // Text as view once: hold the Send button (right-click on a computer).
  const [sendMenu, setSendMenu] = useState(false);
  const sendHold = useRef(0);
  const sendHeld = useRef(false);
  const [viewOnce, setViewOnce] = useState<Message | null>(null);
  const [pending, setPending] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const LOCAL_HINT = "This app received only the file's location on your computer, not the file. Use the paperclip button to send it.";

  // Shared from another app: files go to the usual preview, text into the message field. Nothing is sent yet.
  useEffect(() => {
    if (!shared) return;
    if (shared.files.length) setPending(shared.files);
    if (shared.text) setText(shared.text);
    onSharedTaken?.();
  }, [shared]);
  // Drag files anywhere over the chat to send them (preview first).
  useEffect(() => {
    if (conv.left || conv.request) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].some((t) => t === 'Files' || t === 'text/uri-list');
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const drop = (e: DragEvent) => {
      depth = 0;
      setDragging(false);
      if (!hasFiles(e)) return;
      e.preventDefault();
      const files = filesFrom(e.dataTransfer);
      if (files.length) setPending((p) => [...p, ...files]);
      else if (onlyLocalLinks(e.dataTransfer)) setError(LOCAL_HINT);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [conv.id, conv.left, conv.request]);
  const endRef = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const [fresh, setFresh] = useState(0);
  const awayRef = useRef(false);
  const seenLen = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  /** What the view is held at: a message near its top, or 'end'. Photos that load late move the content; the view is put back. */
  const pin = useRef<Anchor | 'end'>('end');
  const placed = useRef(false);
  /** Unread messages when the chat was opened (it is marked read right after). */
  const unreadAtOpen = useRef(conv.unread);
  /** The line "New messages" stands above this one: until I write something, or newer ones come while I am away. */
  const [newFrom, setNewFrom] = useState<string | null>(null);
  const hold = () => {
    const list = listRef.current;
    if (!list || !placed.current) return;
    if (pin.current === 'end') list.scrollTop = list.scrollHeight;
    else applyAnchor(list, pin.current);
  };
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // "load" doesn't bubble, so it is caught on the way down: any photo, sticker or video that got its size.
    const on = () => hold();
    list.addEventListener('load', on, true);
    list.addEventListener('loadedmetadata', on, true);
    const ro = new ResizeObserver(on); // the window or the keyboard changed the height
    ro.observe(list);
    return () => { list.removeEventListener('load', on, true); list.removeEventListener('loadedmetadata', on, true); ro.disconnect(); };
  }, []);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [multiline, setMultiline] = useState(false);
  // Grow the field with its text up to about 7 lines, then scroll; shrink back when emptied.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const max = 7 * 22 + 20;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
    setMultiline(el.scrollHeight > 48);
  }, [text]);

  useEffect(() => {
    let alive = true;
    engine.messages(conv.id).then((m) => alive && setMsgs(m));
    return () => {
      alive = false;
    };
  }, [conv.id, engine.version]);

  useEffect(() => {
    const grew = msgs.length - seenLen.current;
    seenLen.current = msgs.length;
    if (jumpTo || find !== null) { placed.current = placed.current || msgs.length > 0; return; } // a search is steering the scroll position
    const list = listRef.current;
    if (!placed.current && list) {
      if (!msgs.length) return;
      // First show of this chat: the first unread message, else where it was left, else the newest.
      placed.current = true;
      // The rows that were drawn for that place stay until the view is back at the newest message.
      if (drawnFrom.current) setOldest(drawnFrom.current);
      let to: Anchor | undefined;
      if (unreadAtOpen.current > 0) {
        const first = firstUnread(msgs, unreadAtOpen.current);
        if (first) { to = { id: first, off: NEW_OFF }; setNewFrom(first); }
      } else to = leftAt(conv.id);
      if (to && applyAnchor(list, to)) {
        // Fewer messages below than a screen: that is simply the end.
        pin.current = anchorOf(list) ? to : 'end';
      } else pin.current = 'end';
      hold();
      return;
    }
    // Reading older messages: stay there and count what arrives, unless I just sent something myself.
    if (awayRef.current && grew > 0 && !msgs[msgs.length - 1]?.mine) return setFresh((n) => n + msgs.slice(-grew).filter((m) => !m.mine && m.type !== 'system').length);
    if (msgs[msgs.length - 1]?.mine) setNewFrom(null);
    // Arrived while nobody looks: whoever comes back starts at the first new one.
    const first = !looking && conv.unread > 0 ? firstUnread(msgs, conv.unread) : null;
    if (first && list) {
      setNewFrom(first);
      pin.current = applyAnchor(list, { id: first, off: NEW_OFF }) && anchorOf(list) ? { id: first, off: NEW_OFF } : 'end';
      return hold();
    }
    pin.current = 'end';
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [msgs.length]);
  // The line takes room of its own. The scroll event of the first placing can come before the line is there and pin the
  // message above it instead, so the view is pinned to the first new message again.
  useLayoutEffect(() => {
    if (newFrom && placed.current && pin.current !== 'end') pin.current = { id: newFrom, off: NEW_OFF };
    hold();
  }, [newFrom]);
  const toEnd = () => { endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); setFresh(0); };

  useEffect(() => {
    engine.reconcile(conv.id).catch((e) => console.warn(e));
  }, [conv.id]);

  // Online status of the people in this chat, refreshed while it is open.
  useEffect(() => {
    const ids = conv.userIds.filter((u) => u !== engine.me?.id);
    const load = () => document.visibilityState === 'visible' && engine.refreshPresence(ids).catch(() => {});
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [conv.id, conv.userIds.join(',')]);

  const blocked = engine.blockedBy(conv.id);
  const typing = engine.typing.get(conv.id);
  const showTyping = typing && typing.until > Date.now() && typing.userId !== engine.me?.id;

  const insertEmoji = (e: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + e + text.slice(end));
    requestAnimationFrame(() => {
      if (!el) return;
      el.selectionStart = el.selectionEnd = start + e.length;
      if (matchMedia('(pointer: fine)').matches) el.focus();
    });
  };
  const react = (m: Message, emoji: string) => {
    setPicker(null);
    engine.react(conv.id, m.id, emoji, !(m.reactions[emoji] ?? []).includes(engine.me!.id)).catch((e) => setError(e.message));
  };
  /** One of my own stickers, from the emoji panel. */
  const sendMine = (sticker: File) => {
    setEmojiOpen(false); setError(null);
    encryptAndUpload(sticker, undefined, engine.uploadTtl(conv.id), !!conv.saved).then((ref) => engine.sendMySticker(conv.id, ref)).catch((e) => setError(e.message));
  };
  /** A sticker from the chat becomes one of mine: drawn anew, in the pack "From chats". */
  const keepSticker = async (m: Message) => {
    try {
      const [{ stickerFrom }, { addSticker }] = await Promise.all([import('../lib/stickers/make'), import('../lib/stickers/store')]);
      const pic = await downloadAndDecrypt(m.file!);
      if (pic.size > STICKER_FILE_MAX) throw new Error('This file is too large for a sticker.');
      await addSticker(await stickerFrom(pic), 'From chats');
    } catch (e: any) { setError(e.message); }
  };
  /** An album shows the reactions of all its photos together; mine is taken back where it is, a new one goes to the first. */
  const reactRow = (m: Message, album: Message[] | undefined, emoji: string) => react(album?.find((x) => x.reactions[emoji]?.includes(engine.me!.id)) ?? m, emoji);

  const send = async (e?: React.FormEvent, asOnce = false) => {
    e?.preventDefault();
    const t = (inputRef.current?.value ?? text).trim(); // the field itself: the state can lag a keystroke behind
    if (!t && !(editing && editing.type === 'file')) return;
    setText('');
    setError(null);
    if (editing) {
      const m = editing;
      setEditing(null);
      try {
        if (t !== (m.text ?? '')) await engine.editMessage(m.id, t);
      } catch (err: any) {
        setError(err.message);
      }
      return;
    }
    try {
      await engine.sendText(conv.id, t, replyTo?.id, asOnce);
      setReplyTo(null);
    } catch (err: any) {
      setText(t);
      setError(err.message);
    }
  };

  const byId = new Map(msgs.map((m) => [m.id, m]));
  const rows = useMemo(() => {
    const all = chatRows(msgs), at = new Map<string, number>();
    all.forEach((r, i) => { at.set(r.m.id, i); r.album?.forEach((x) => at.set(x.id, i)); });
    rowOf.current = at;
    return all;
  }, [msgs]);
  // Which rows are drawn: the newest, and from every message that has to be in the page.
  let firstRow = Math.max(0, rows.length - ROWS);
  const reach = (id: string | null | undefined, lead = ROWS_LEAD) => { const i = id ? rowOf.current.get(id) : undefined; if (i !== undefined) firstRow = Math.min(firstRow, Math.max(0, i - lead)); };
  reach(oldest, 0); reach(wanted?.id); reach(newFrom); reach(flash);
  // Before the chat is placed for the first time: the first unread message, or where it was left.
  if (!placed.current) { reach(unreadAtOpen.current > 0 ? firstUnread(msgs, unreadAtOpen.current) : leftAt(conv.id)?.id); }
  const shown = firstRow ? rows.slice(firstRow) : rows;
  drawnFrom.current = firstRow < rows.length - ROWS ? shown[0]?.m.id ?? null : null;
  // Rows that came in above the view move everything down: the view goes back to the message it was held at.
  const firstShown = shown[0]?.m.id;
  useLayoutEffect(() => { hold(); }, [firstShown]);
  // The message that was asked for stands in the page now.
  useLayoutEffect(() => {
    if (!wanted || wentTo.current === wanted.n) return;
    const el = document.querySelector(`.messages [data-mid="${CSS.escape(wanted.id)}"]`);
    if (!el) return;
    wentTo.current = wanted.n; // once: rows that come in later must not pull the view back here
    el.scrollIntoView({ block: 'center' });
    const at = listRef.current && anchorOf(listRef.current);
    if (at) pin.current = at;
    setFlash(wanted.id);
    const id = wanted.id, t = setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
    return () => clearTimeout(t);
  }, [wanted?.id, wanted?.n, firstShown]);
  // A message being answered that has since disappeared or been deleted is no longer quoted.
  const replyGone = !!replyTo && msgs.length > 0 && !byId.has(replyTo.id);
  useEffect(() => { if (replyGone) setReplyTo(null); }, [replyGone]);
  // In the order of the chat; what has been deleted or has disappeared meanwhile is not counted any more.
  const selected = selection ? msgs.filter((m) => selection.has(m.id)) : [];
  const others = conv.userIds.filter((u) => u !== engine.me?.id);

  const otherContact = conv.kind === 'direct' ? engine.contacts.get(conv.userIds.find((u) => u !== engine.me?.id) ?? '') : undefined;
  const otherStatus = otherContact ? engine.statusOf(otherContact.id) : '';
  const onlineCount = conv.kind === 'group' ? conv.userIds.filter((u) => u !== engine.me?.id && engine.presence.get(u)?.online).length : 0;
  const otherEmail = otherContact && (otherContact.username ? `@${otherContact.username}` : '');
  return (
    <>
      <header className="chathead">
        <button className="icon back" onClick={onBack} aria-label="Back"><Icon d={I.back} /></button>
        <div className="who" onClick={() => {
          const other = conv.kind === 'direct' ? conv.userIds.find((u) => u !== engine.me?.id) : undefined;
          if (other) openProfile(other);
          else if (!conv.saved) setInfo(true);
        }}>
          {conv.saved ? <span className="archicon savedicon small"><Icon d={I.bookmark} size={18} /></span> : <Avatar name={convTitle(conv)} src={convAvatar(conv)} size={38} group={conv.kind === 'group'} />}
          <div>
            <div className="title">{convTitle(conv)}{engine.isPublic(conv) && <PublicMark />}{conv.kind === 'direct' && !conv.request && conv.userIds.some((u) => u !== engine.me?.id && engine.contacts.get(u)?.fresh) && <span className="newacct" data-newaccount title="This account was made here and is new, or you have not answered it yet">New account</span>}{conv.pq && <span className="pqchip" title="Post-quantum encryption is in use for this chat and its calls">PQ</span>}{(() => { const w = engine.pqWaitingNames(conv.id); return w && <span className="pqchip wait" title={`Post-quantum encryption starts here once ${w.join(', ')} ${w.length === 1 ? 'has' : 'have'} turned it on`}>PQ off</span>; })()}{conv.kind === 'direct' && others.length === 1 && <OfficialMark userId={others[0]} />}{conv.kind === 'direct' && others.length === 1 && engine.emojiStatusOf(others[0]) && <span className="emojistatus">{engine.emojiStatusOf(others[0])}</span>}</div>
            <div className="sub muted">{conv.saved ? 'Notes to yourself, on all your devices' : showTyping ? `${engine.nameOf(typing!.userId)} is typing…` : conv.isChannel ? `${engine.isPublic(conv) ? 'Public channel' : 'Channel'} · ${conv.userIds.length} ${conv.userIds.length === 1 ? 'subscriber' : 'subscribers'}` : conv.kind === 'group'
              ? `${conv.userIds.length} members${onlineCount ? `, ${onlineCount} online` : ''}`
              : otherStatus ? <span className={otherStatus === 'online' ? 'online' : ''}>{otherStatus}</span> : `${otherEmail ? otherEmail + ' · ' : ''}end-to-end encrypted${conv.pq ? ', post-quantum' : ''}`}{conv.timer && !conv.saved ? <span className="timertag" title="Disappearing messages are on"> · <Icon d={I.clock} size={12} stroke={2} /> {timerLabel(conv.timer.secs)}</span> : null}</div>
          </div>
        </div>
        <button className="icon" title="Search in this chat" aria-label="Search in this chat" onClick={() => { setFind(find === null ? '' : null); setHits([]); }}><Icon d={I.search} /></button>
        {!conv.left && !conv.saved && !conv.isChannel && callsSupported() && (
          <>
            {[false, true].map((video) => (
              <button key={String(video)} className="icon callbtn" title={video ? 'Video call' : 'Voice call'} aria-label={video ? 'Video call' : 'Voice call'}
                disabled={inCall || others.length === 0}
                onClick={() => { if (heldCall.current) { heldCall.current = false; return; } onCall(video, conv.activeCall?.callId); }}
                onContextMenu={(e) => { e.preventDefault(); if (!conv.activeCall) setCallMenu(video); }}
                onPointerDown={(e) => { if (e.pointerType === 'mouse' || conv.activeCall) return; heldCall.current = false; clearTimeout(holdTimer.current); holdTimer.current = window.setTimeout(() => { heldCall.current = true; setCallMenu(video); }, 450); }}
                onPointerUp={() => clearTimeout(holdTimer.current)} onPointerLeave={() => clearTimeout(holdTimer.current)}>
                <Icon d={video ? I.video : I.phone} />
              </button>
            ))}
            {callMenu !== null && (
              <>
                <div className="menu-backdrop" onClick={() => setCallMenu(null)} onContextMenu={(e) => { e.preventDefault(); setCallMenu(null); }} />
                <div className="menu callmenu">
                  <div className="menuhead">{callMenu ? 'Video call' : 'Voice call'}</div>
                  <button onClick={() => { setCallMenu(null); onCall(callMenu, undefined, 'urgent'); }}><span className="calldot urgent" /> Urgent<small>Rings loudly and insistently</small></button>
                  <button onClick={() => { setCallMenu(null); onCall(callMenu); }}><span className="calldot" /> Normal<small>The usual ring</small></button>
                  <button onClick={() => { setCallMenu(null); onCall(callMenu, undefined, 'quiet'); }}><span className="calldot quiet" /> Quiet<small>One soft chime, no ringing</small></button>
                  <div className="menusep" />
                  <button name="schedule" onClick={() => { setSchedule(!!callMenu); setCallMenu(null); }}><Icon d={I.clock} size={18} /> Schedule call…<small>Pick a date and time</small></button>
                  <p className="muted small">Urgent works between contacts, a few times an hour, and only if the other person allows it. Otherwise it arrives as a normal call. A phone on silent stays silent.</p>
                </div>
              </>
            )}
          </>
        )}
      </header>
      {find !== null && (
        <div className="findbar">
          <Icon d={I.search} size={18} />
          <input placeholder="Search in this chat" value={find} onChange={(e) => setFind(e.target.value)} autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') step(e.shiftKey ? -1 : 1); if (e.key === 'Escape') setFind(null); }} />
          <span className="muted small">{find.trim().length < 2 ? '' : hits.length ? `${hitAt + 1} of ${hits.length}` : 'No results'}</span>
          <button className="icon" title="Older" aria-label="Older match" disabled={hits.length < 2} onClick={() => step(1)}><span className="rot up"><Icon d={I.chevron} size={18} /></span></button>
          <button className="icon" title="Newer" aria-label="Newer match" disabled={hits.length < 2} onClick={() => step(-1)}><span className="rot down"><Icon d={I.chevron} size={18} /></span></button>
          <button className="icon" title="Close search" aria-label="Close search" onClick={() => setFind(null)}><Icon d={I.close} size={18} /></button>
        </div>
      )}
      {conv.activeCall && !inCall && (
        <div className="callbar">
          <span>📞 {engine.nameOf(conv.activeCall.from)} started a {conv.activeCall.video ? 'video' : 'voice'} call</span>
          <button onClick={() => { const ac = conv.activeCall; if (ac) onCall(ac.video, ac.callId); }}>Join</button>
        </div>
      )}
      {conv.pins && conv.pins.length > 0 && (() => {
        // The bar shows one pinned message at a time, the newest first; each tap jumps to it and moves on to the one before.
        const i = Math.min(pinAt, conv.pins.length - 1);
        const p = conv.pins[conv.pins.length - 1 - i];
        return (
          <div className="pinbar">
            <button className="pinjump" name="pinjump" onClick={() => { jump(p.id); setPinAt((i + 1) % conv.pins!.length); }}>
              <Icon d={I.pushpin} size={18} />
              <span className="pintext"><b>Pinned message{conv.pins.length > 1 ? ` ${conv.pins.length - i} of ${conv.pins.length}` : ''}</b><span>{p.text || 'Message'}</span></span>
            </button>
            {engine.canPost(conv) && !conv.left && <button className="icon" name="unpin" title="Unpin" aria-label="Unpin" onClick={() => engine.pinMessage(conv.id, p.id, false).catch((e) => setError(e.message))}><Icon d={I.close} size={18} /></button>}
          </div>
        );
      })()}
      {blocked && (
        <div className="warnbar">
          ⚠️ {engine.canAcceptKey(blocked.id) ? `You verified ${blocked.name}'s safety number, and their security key has changed. They may have started over on a new device, or someone may be intercepting. Nothing is sent here until you accept the new key.` : `${blocked.name}'s security key is not the one this app knows. Nothing is sent here. An update of the app will bring the new key if the change is genuine.`}{' '}
          {engine.canAcceptKey(blocked.id) && <><button name="acceptkey" onClick={() => engine.acceptKeyChange(blocked.id).catch((e) => setError(e.message))}>Accept new key</button>{' '}</>}
          <button className="secondary" name="reviewkey" onClick={() => setVerifyKey(blocked.id)}>Compare first</button>
        </div>
      )}
      <div className="msgwrap">
      <ChatBgLayer convId={conv.id} />
      <div className="messages" ref={listRef} onPointerDown={hideKeyboard} onTouchMove={hideKeyboard} onScroll={(e) => {
        const el = e.currentTarget;
        if (placed.current) {
          const at = anchorOf(el);
          pin.current = at ?? 'end';
          setLeftAt(conv.id, at);
        }
        const a = el.scrollHeight - el.scrollTop - el.clientHeight > 300;
        // Near the top of what is drawn: the rows before it come in. Back at the end: only the newest stay.
        if (placed.current && firstRow > 0 && el.scrollTop < ROWS_NEAR) setOldest(rows[Math.max(0, firstRow - ROWS_MORE)].m.id);
        else if (placed.current && !a && pin.current === 'end' && (oldest || wanted) && !flash) { setOldest(null); setWanted(null); }
        awayRef.current = a;
        if (a !== away) setAway(a);
        if (!a && fresh) setFresh(0);
      }}>
        {shown.map(({ m, album }) => (
          <Fragment key={m.id}>
          {newFrom && (m.id === newFrom || album?.some((x) => x.id === newFrom)) && <div className="newfrom" role="separator">New messages</div>}
          <MessageBubble m={m} album={album} conv={conv} onJoinSched={(v) => onCall(v, conv.activeCall?.callId)} reply={m.replyTo ? byId.get(m.replyTo) : undefined}
            onReply={() => { setPicker(null); setReplyTo(m); inputRef.current?.focus(); }} onMenu={() => setPicker(m.id)} onOpenOnce={() => setViewOnce(m)} flash={album ? album.some((x) => x.id === flash) : flash === m.id} onSave={() => { setPicker(null); engine.saveMessages((album ?? [m]).map((x) => x.id)).catch((e) => setError(e.message)); }} onKeepSticker={keepSticker} onJump={onJump}
            onEdit={() => { setPicker(null); setReplyTo(null); setEditing(m); setText(m.text ?? ''); inputRef.current?.focus(); }}
            onDelete={() => { setPicker(null); setDeleting(album ?? [m]); }}
            onSelect={() => { setPicker(null); setEmojiOpen(false); setSelection(new Set((album ?? [m]).map((x) => x.id))); }} ticked={selection ? (album ?? [m]).every((x) => selection.has(x.id)) : undefined} onTick={() => (album ? tickAlbum(album.map((x) => x.id)) : tickMessage(m.id))}
            tickedOnes={album && selection ? selection : undefined} onTickOne={tickMessage}
            menu={picker === m.id} onCloseMenu={() => setPicker(null)} pick={(emoji) => reactRow(m, album, emoji)} onToggle={(emoji) => reactRow(m, album, emoji)} />
          </Fragment>
        ))}
        <div ref={endRef} />
        {away && (
          <button type="button" className="toend" title="Newest messages" aria-label="Go to the newest messages" onClick={toEnd}>
            <span className="rot"><Icon d={I.chevron} size={22} /></span>
            {fresh > 0 && <span className="badge">{fresh}</span>}
          </button>
        )}
      </div>
      </div>
      {error && <div className="error inline" onClick={() => setError(null)}>{error}</div>}
      {engine.laterFor(conv.id).length > 0 && (() => {
        const l = engine.laterFor(conv.id);
        return <button type="button" className={`laterbar ${l.some((x) => x.missed) ? 'missed' : ''}`} name="laterbar" onClick={() => setLater('list')}><Icon d={I.clock} size={16} /> {l.length === 1 ? '1 scheduled message' : `${l.length} scheduled messages`}{l.some((x) => x.missed) ? ' · one was not sent' : ''}</button>;
      })()}
      {selection && (() => {
        const n = selected.length, stay = selected.filter((m) => !engine.canForward(m)).length;
        return (
          <div className="selbar" role="toolbar" aria-label="Selected messages">
            <button type="button" className="icon" name="selclose" title="Cancel" aria-label="Cancel selection" onClick={() => setSelection(null)}><Icon d={I.close} /></button>
            <span className="grow" role="status"><b>{n ? `${n} selected` : 'Select messages'}</b>{stay > 0 && <small className="muted">{stay === n ? "Can't be forwarded" : `${stay} can't be forwarded`}</small>}</span>
            <button type="button" className="icon" name="selcopy" title="Copy" aria-label="Copy" disabled={!selected.some(copyable)} onClick={() => { navigator.clipboard?.writeText(selected.filter(copyable).map((m) => m.text).join('\n')).catch(() => {}); setSelection(null); }}><Icon d={I.menuCopy} /></button>
            <button type="button" className="icon" name="selforward" title="Forward" aria-label="Forward" disabled={!n || stay > 0} onClick={() => { openForward(selected.map((m) => m.id)); setSelection(null); }}><Icon d={I.menuForward} /></button>
            <button type="button" className="icon dangertext" name="seldelete" title="Delete" aria-label="Delete" disabled={!n} onClick={() => setDeleting(selected)}><Icon d={I.menuDelete} /></button>
          </div>
        );
      })()}
      {conv.request && !conv.left ? (
        <div className="request">
          <p>
            <b>{engine.nameOf(conv.requestFrom ?? '')}</b>{' '}
            {engine.contacts.get(conv.requestFrom ?? '')?.fresh && <span className="newacct" data-newaccount>New account</span>}{' '}
            {conv.kind === 'group' ? 'added you to this group.' : 'wants to message you.'} Accept incoming {conv.kind === 'group' ? 'invitation' : 'messages'}?
          </p>
          <p className="muted small">Until you accept, they can't call you, don't see your photo, and don't know you have read anything.</p>
          <div className="row">
            <button onClick={() => engine.acceptRequest(conv.id).catch((e) => setError(e.message))}>Accept</button>
            <button className="secondary" onClick={() => engine.declineRequest(conv.id, false).then(onBack).catch((e) => setError(e.message))}>Decline</button>
            {conv.requestFrom && engine.config.reports && <button className="link danger" name="reportrequest" onClick={() => openReport(conv.requestFrom!)}>Report</button>}
            <button className="danger" onClick={() => engine.declineRequest(conv.id, true).then(onBack).catch((e) => setError(e.message))}>Block</button>
          </div>
        </div>
      ) : conv.left ? (
        <div className="composer muted">You left this conversation.</div>
      ) : engine.isOutside(conv) ? (
        <div className="composer muted" data-outside>This device is not in this chat yet. GateCape is adding it: keep the app open on another of your devices, or wait until someone in the chat is online.</div>
      ) : conv.isChannel && !engine.canPost(conv) ? (
        <>
        {engine.viewsNoticeDue(conv) && (
          <div className="viewsnotice" role="status">
            <span>The owner and admins of a channel see that you have viewed its posts, and when. Other subscribers do not. Nothing has been sent yet.</span>
            <span className="row">
              <button name="viewsoff" className="link" onClick={() => engine.answerViewsNotice(conv.id, false)}>Switch off</button>
              <button name="viewsok" onClick={() => engine.answerViewsNotice(conv.id, true)}>OK</button>
            </span>
          </div>
        )}
        <div className="composer muted channelbar">{conv.channel ? `Only the owner and admins post here. You can react to posts.${engine.isPublic(conv) ? ' This channel is public: anyone can join and read it.' : ''}` : 'Waiting for the channel details from its owner…'}</div>
        </>
      ) : (
        <>
        {engine.liveIn(conv.id) && (
          <div className="livebar" data-livebar>
            <Icon d={I.pin} size={18} /><span className="grow">You are sharing your live location in this chat until {clock(engine.liveShares.get(engine.liveIn(conv.id)!)!.until)}.</span>
            <button type="button" name="livestopbar" className="link" onClick={() => engine.stopLive(engine.liveIn(conv.id)!).catch(() => {})}>Stop</button>
          </div>
        )}
        <BigSends convId={conv.id} />
        {(() => {
          // Whether what I wrote to somebody has gone out, in plain words: for the first messages, until they answer.
          const waits = engine.waitsFor(conv);
          if (waits) return <p className="muted small sentnote" role="status" data-sentnote="waits">Not sent yet: {waits} has to open GateCape once first. Your message waits here and goes out by itself. Look in again later.</p>;
          if (conv.kind !== 'direct' || conv.saved || conv.hidden || !others.length) return null;
          const own = msgs.filter((m) => m.type !== 'system');
          if (!msgs.length && !conv.lastText) return <p className="muted small sentnote" data-sentnote="empty">Nothing sent yet. Write your message to {engine.nameOf(others[0])} here:</p>;
          if (!own.length || own.some((m) => !m.mine || m.pending || m.failed)) return null;
          return <p className="muted small sentnote" role="status" data-sentnote="sent">Sent to {engine.nameOf(others[0])}. The answer will appear here.</p>;
        })()}
        <form className="composer" onSubmit={send}>
          {editing && (
            <div className="replying">
              <span><Icon d={I.edit} size={14} /> Editing: {(editing.text ?? editing.file?.name ?? '').slice(0, 80)}</span>
              <button type="button" className="link" aria-label="Cancel editing" onClick={() => { setEditing(null); setText(''); }}>✕</button>
            </div>
          )}
          {replyTo && (
            <div className="replying">
              ↩ {engine.nameOf(replyTo.from)}: {replyTo.once ? 'View-once message' : replyTo.text ?? (replyTo.mysticker ? 'Sticker' : replyTo.file?.name)}
              <button type="button" className="link" onClick={() => setReplyTo(null)}>✕</button>
            </div>
          )}
          {emojiOpen && <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} onSticker={(name) => { setEmojiOpen(false); engine.sendSticker(conv.id, name, STICKERS[name].fallback).catch((e) => setError(e.message)); }} onMySticker={sendMine} />}
          <button type="button" className="icon" title="Attach" aria-label="Attach" disabled={upload !== null || !!blocked} onClick={() => setAttach(!attach)}><Icon d={I.attach} /></button>
          {attach && (
            <>
              <div className="backdrop clear" onClick={() => setAttach(false)} />
              <div className="menu attachmenu">
                <button type="button" onClick={() => { setAttach(false); mediaRef.current?.click(); }}><Icon d={I.photo} size={20} /> Photo or Video</button>
                <button type="button" onClick={() => { setAttach(false); fileRef.current?.click(); }}><Icon d={I.file} size={20} /> File</button>
                <button type="button" onClick={() => { setAttach(false); locate(); }}><Icon d={I.pin} size={20} /> Location</button>
                <button type="button" onClick={() => { setAttach(false); setPickContact(true); }}><Icon d={I.user} size={20} /> Contact</button>
              </div>
            </>
          )}
          <input type="file" ref={mediaRef} className="mediainput" accept="image/*,video/*" hidden multiple onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; setPending((p) => [...p, ...fs]); }} />
          <input type="file" ref={fileRef} hidden multiple onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; setPending((p) => [...p, ...fs]); }} />
          <div className="field">
          <textarea
            ref={inputRef}
            rows={1}
            className={multiline ? 'multi' : ''}
            placeholder="Message"
            value={text}
            disabled={!!blocked}
            onChange={(e) => {
              setText(e.target.value);
              if (Date.now() - lastTyping.current > 3000) {
                lastTyping.current = Date.now();
                engine.typingPing(conv.id);
              }
            }}
            onPaste={(e) => {
              const files = filesFrom(e.clipboardData);
              if (files.length) {
                e.preventDefault();
                setPending((p) => [...p, ...files]);
              } else if (onlyLocalLinks(e.clipboardData)) {
                e.preventDefault();
                setError(LOCAL_HINT);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button type="button" className={`icon emojibtn ${emojiOpen ? 'on' : ''}`} title="Emoji" aria-label="Emoji" disabled={!!blocked} onClick={() => setEmojiOpen((o) => !o)}><Icon d={I.smile} /></button>
          </div>
          {sendMenu && (
            <>
              <div className="backdrop clear" onClick={() => setSendMenu(false)} />
              <div className="menu sendmenu">
                <button type="button" name="sendonce" onClick={() => { setSendMenu(false); send(undefined, true); }}><Icon d={I.once} size={20} /> Send as view once</button>
                <button type="button" name="sendlater" onClick={() => { setSendMenu(false); setLater('form'); }}><Icon d={I.clock} size={20} /> Schedule message…</button>
              </div>
            </>
          )}
          {text.trim() || editing ? (
            <button className="send" disabled={(!text.trim() && !(editing && editing.type === 'file')) || !!blocked} aria-label={editing ? 'Save' : 'Send'}
              title={editing ? 'Save' : 'Send (hold or right-click for view once)'}
              onContextMenu={(e) => { e.preventDefault(); if (!editing) setSendMenu(true); }}
              onPointerDown={(e) => { sendHeld.current = false; if (e.pointerType === 'mouse' || editing) return; clearTimeout(sendHold.current); sendHold.current = window.setTimeout(() => { sendHeld.current = true; setSendMenu(true); }, 450); }}
              onPointerUp={() => clearTimeout(sendHold.current)} onPointerLeave={() => clearTimeout(sendHold.current)}
              onClick={(e) => { if (sendHeld.current) { e.preventDefault(); sendHeld.current = false; } }}>
              <Icon d={editing ? I.tick : I.send} size={20} />
            </button>
          )
            : <RecordButton convId={conv.id} disabled={!!blocked} onError={setError} />}
        </form>        </>
      )}
      {dragging && <div className="dropzone"><div><Icon d={I.attach} size={40} /><b>Drop files to send</b><span>End-to-end encrypted</span></div></div>}
      {place && (
        <div className="backdrop" onClick={() => setPlace(null)}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Send your location?</b>
            {place === 'wait' ? <p className="muted small">Finding your location…</p> : (
              <>
                <p className="muted small">{place.lat.toFixed(5)}, {place.lon.toFixed(5)}{place.acc ? `, accurate to about ${Math.round(place.acc)} m` : ''}. Sent once, end-to-end encrypted, not updated afterwards.</p>
                <button onClick={() => { const p = place; setPlace(null); engine.sendLocation(conv.id, p).catch((e) => setError(e.message)); }}>Send location</button>
                {!conv.saved && engine.config.quietSend && (
                  <>
                    <p className="muted small">Or share it live: the position in the chat follows you until the time is up or you press Stop. It works only while GateCape stays open on this device.</p>
                    <div className="liverow">
                      {LIVE_SPANS.map((ms, i) => <button key={ms} name={`live-${i}`} className="secondary" onClick={() => { const p = place; setPlace(null); engine.sendLiveLocation(conv.id, p, ms).catch((e) => setError(e.message)); }}>{['15 minutes', '1 hour', '8 hours'][i]}</button>)}
                    </div>
                  </>
                )}
              </>
            )}
            <button className="link" onClick={() => setPlace(null)}>Cancel</button>
          </div>
        </div>
      )}
      {pickContact && (
        <div className="backdrop" onClick={() => setPickContact(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header><b>Send a contact</b><button className="icon" aria-label="Close" onClick={() => setPickContact(false)}><Icon d={I.close} /></button></header>
            <div className="body">
              <PeoplePicker selected={[]} onChange={() => {}} exclude={[]} single onPick={(u) => { setPickContact(false); engine.sendContact(conv.id, u).catch((e) => setError(e.message)); }} />
              <p className="muted small">The card has their name and @username, never their email. If their profile is private, a message still arrives as a request they can decline.</p>
            </div>
          </div>
        </div>
      )}
      {deleting && (() => {
        const mine = deleting.every((m) => m.mine);
        const person = otherContact && !conv.saved ? otherContact.name : undefined;
        const remove = (everyone: boolean) => { const ids = deleting.map((m) => m.id); setDeleting(null); setSelection(null); engine.deleteMessagesFor(ids, everyone).catch((e) => setError(e.message)); };
        // Only the choices, with no title or explanation. A press beside it or Escape closes it.
        return (
          <div className="backdrop" onClick={() => setDeleting(null)}>
            <div className="modal confirm delmenu" role="dialog" aria-label={deleting.length > 1 ? `Delete ${deleting.length} messages` : 'Delete this message'} onClick={(e) => e.stopPropagation()}>
              {mine && <button className="delopt" name="delall" onClick={() => remove(true)}>{person ? `Delete for me and ${person}` : 'Delete for everyone'}</button>}
              <button className="delopt" name="delme" onClick={() => remove(false)}>Delete for me</button>
            </div>
          </div>
        );
      })()}
      {viewOnce && <OnceViewer m={viewOnce} onClose={() => setViewOnce(null)} />}
      {pending.length > 0 && <SendFiles convId={conv.id} files={pending} onClose={() => setPending([])} onAdd={(f) => setPending((p) => [...p, ...f])} onRemove={(f) => setPending((p) => p.filter((x) => x !== f))} />}
      {later === 'form' && <LaterForm conv={conv} text={inputRef.current?.value ?? text} onClose={() => setLater(null)} onDone={() => setText('')} />}
      {later === 'list' && <LaterList conv={conv} onClose={() => setLater(null)} />}
      {schedule !== null && <ScheduleForm conv={conv} video={schedule} onClose={() => setSchedule(null)} />}
      {info && <ConversationInfo conv={conv} onClose={() => setInfo(false)} />}
      {verifyKey && <Verify userId={verifyKey} onClose={() => setVerifyKey(null)} />}
    </>
  );
}

/** For a channel's owner and admins: who has viewed a post, newest first. */
function Views({ m, viewers, onClose }: { m: Message; viewers: string[]; onClose: () => void }) {
  const list = [...viewers].sort((a, b) => (m.readAt?.[b] ?? 0) - (m.readAt?.[a] ?? 0));
  // Someone who became an admin a moment ago has not asked the server about the subscribers yet.
  const [, learned] = useState(0);
  useEffect(() => {
    const ask = viewers.filter((u) => !engine.contacts.has(u));
    if (ask.length) engine.directory(ask).then(() => learned((x) => x + 1)).catch(() => {});
  }, [viewers.join()]);
  return (
    <Modal title={viewers.length ? `Viewed by ${viewers.length}` : 'Views'} onClose={onClose}>
      {!list.length && <p className="muted">Nobody has viewed this post yet.</p>}
      {list.length > 0 && <div className="viewlist">
        {list.map((u) => (
          <button className="row item" key={u} onClick={() => { onClose(); openProfile(u); }}>
            <Avatar name={engine.nameOf(u)} src={engine.avatarOf(u)} size={36} />
            <span className="grow">{engine.nameOf(u)}</span>
            {m.readAt?.[u] && <span className="muted small">{dateTime(m.readAt[u])}</span>}
          </button>
        ))}
      </div>}
      <p className="muted small viewsnote">
        {engine.config.staffSend
          ? 'Only the owner and admins get this list. Not counted: people who switched "Show channel owners what I have viewed" off in Settings, and apps older than 1.78. So there may be more readers than names here.'
          : 'The app shows this list only to the owner and admins. Only people who show everyone when they are online are counted, so there may be more readers than names here. An app older than 1.76 is not counted either.'}
      </p>
    </Modal>
  );
}

function MessageBubble({ onJoinSched, m: first, album, tickedOnes, onTickOne, conv, reply, onReply, onMenu, onOpenOnce, onEdit, onDelete, onSelect, ticked, onTick, onSave, onKeepSticker, onJump, flash, menu, onCloseMenu, pick, onToggle }: { onKeepSticker: (m: Message) => void; onJoinSched?: (video: boolean) => void; onSave: () => void; onJump?: (convId: string, msgId: string) => void;
  m: Message; /** Photos sent together, `m` being the first of them. */ album?: Message[]; /** While selecting: which photos of the album are ticked. */ tickedOnes?: Set<string>; onTickOne?: (id: string) => void; conv: Conversation; reply?: Message; onReply: () => void; onMenu: () => void; onOpenOnce: () => void; onEdit: () => void; onDelete: () => void; onSelect: () => void; /** Set while messages are being selected. */ ticked?: boolean; onTick: () => void; flash: boolean; menu: boolean; onCloseMenu: () => void; pick: (e: string) => void; onToggle: (e: string) => void;
}) {
  // An album is one message to the eye: read when all of it is read, on its way while any of it is, with all reactions.
  const m = album ? joinAlbum(album) : first;
  const press = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [more, setMore] = useState(false);
  useEffect(() => { if (!menu) setMore(false); }, [menu]);
  if (m.type === 'system') return <div className="system">{m.text} · {fmtTime(m.at)}</div>;
  if (m.type === 'call') {
    if (m.call!.action === 'move') return <div className="system">📞 {engine.nameOf(m.from)} added someone, the call continues in a new group · {fmtTime(m.at)}</div>;
    return <div className="system">{m.call!.action === 'invite' ? `📞 ${engine.nameOf(m.from)} started ${m.call!.mode === 'urgent' ? 'an urgent' : m.call!.mode === 'quiet' ? 'a quiet' : 'a'} ${m.call!.video ? 'video' : 'voice'} call` : '📞 Call ended'} · {fmtTime(m.at)}</div>;
  }
  const others = conv.userIds.filter((u) => u !== engine.me?.id);
  const readAll = m.mine && others.length > 0 && others.every((u) => m.readBy.includes(u));
  // A channel's owner and admins see on every post how many have viewed it, and who.
  const viewers = engine.viewsCounted(conv) && engine.canPost(conv) && !m.pending && !m.failed ? m.readBy.filter((u) => u !== engine.me?.id) : null;
  const [showViews, setShowViews] = useState(false);
  // A sticker somebody made stands by itself too. The official account loads no picture from strangers unasked, so there it stays a file.
  const own = !!m.mysticker && !!m.file && !m.once && !(engine.me?.official && !m.mine);
  const big = !m.once && !m.file && !reply && !m.story && !!m.text && (isOnlyEmoji(m.text) || (!!m.sticker && isSticker(m.sticker)));
  // With a mouse: drag the message onto a chat in the list to forward it. A message without text (photo, file,
  // sticker, voice) is dragged by itself; one with text by the small grip beside it, so its text can still be selected.
  const canDrag = engine.canForward(m);
  const startDrag = (e: React.DragEvent) => {
    e.dataTransfer.clearData();
    e.dataTransfer.setData(FORWARD_DRAG, (album ?? [m]).map((x) => x.id).join(','));
    e.dataTransfer.effectAllowed = 'copy';
    const b = (e.currentTarget as HTMLElement).closest('.bubble');
    if (b) e.dataTransfer.setDragImage(b, 20, 20);
  };
  // Long press (touch) or right click opens the reaction bar and actions. A finger never lies quite still, so a
  // few pixels do not end the press; scrolling does (the browser then cancels the pointer).
  const pressAt = useRef({ x: 0, y: 0 });
  // The finger that opened the menu is still down (or was lifted just now): what it does then is not a press on the menu.
  const held = useRef(false);
  const touchStart = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    pressAt.current = { x: e.clientX, y: e.clientY };
    held.current = true;
    const up = () => { window.removeEventListener('touchend', up, true); window.removeEventListener('touchcancel', up, true); setTimeout(() => { held.current = false; }, 80); };
    window.addEventListener('touchend', up, true);
    window.addEventListener('touchcancel', up, true);
    clearTimeout(press.current);
    press.current = setTimeout(() => { navigator.vibrate?.(10); onMenu(); }, 450);
  };
  const touchMove = (e: React.PointerEvent) => { if (Math.hypot(e.clientX - pressAt.current.x, e.clientY - pressAt.current.y) > 10) clearTimeout(press.current); };
  const touchEnd = () => clearTimeout(press.current);
  useEffect(() => touchEnd, []);
  // The menu always fits on screen: under the bubble when there is room, otherwise moved up (a tall photo at
  // the bottom of the chat), never behind the message field, and scrolling inside itself on very small windows.
  // It is drawn at the top of the page, not inside the message list: an iPhone cuts off whatever reaches out of a
  // list that scrolls, and the lower items were lost behind the message field.
  const menuRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // The phone must not select text while the menu is open. An iPhone starts its own selection a moment after the
  // menu, and where the message itself can't be selected it takes the whole page.
  useLayoutEffect(() => {
    if (!menu) return;
    const clear = () => { const sel = window.getSelection(); if (sel && !sel.isCollapsed && !(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) sel.removeAllRanges(); };
    window.getSelection()?.removeAllRanges();
    document.addEventListener('selectionchange', clear);
    return () => document.removeEventListener('selectionchange', clear);
  }, [menu]);
  useLayoutEffect(() => {
    const el = menuRef.current;
    const bubble = rowRef.current?.querySelector('.bubble');
    if (!menu || !el || !bubble) return;
    const place = () => {
      const b = bubble.getBoundingClientRect();
      const pad = 8, vv = window.visualViewport, safe = getComputedStyle(el);
      // What can really be seen: without the keyboard, the notch and the home indicator.
      const from = (vv?.offsetTop ?? 0) + pad + (parseFloat(safe.scrollMarginTop) || 0);
      const to = (vv ? vv.offsetTop + vv.height : innerHeight) - pad - (parseFloat(safe.scrollMarginBottom) || 0);
      el.style.maxHeight = `${to - from}px`;
      const h = el.offsetHeight, w = el.offsetWidth;
      const top = Math.max(from, Math.min(b.bottom + 6, to - h));
      const left = Math.max(pad, Math.min(m.mine ? b.right - w : b.left, innerWidth - w - pad));
      el.style.top = `${top}px`;
      el.style.left = `${left}px`;
      el.style.visibility = 'visible';
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => { ro.disconnect(); window.removeEventListener('resize', place); window.visualViewport?.removeEventListener('resize', place); window.visualViewport?.removeEventListener('scroll', place); };
  }, [menu, more]);
  return (
    <div ref={rowRef} className={`msg ${m.mine ? 'mine' : ''} ${menu ? 'menu-open' : ''} ${flash ? 'flash' : ''} ${ticked === undefined ? '' : ticked ? 'selecting ticked' : 'selecting'}`} data-mid={m.id}
      {...(ticked === undefined ? {} : { role: 'checkbox', 'aria-checked': ticked, tabIndex: 0, onClick: onTick, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onTick(); } } })}>
      {ticked !== undefined && <span className="tickbox" aria-hidden="true">{ticked && <Icon d={I.tick} size={16} stroke={3} />}</span>}
      <div className={`bubble ${big || (own && !reply) ? 'bigemoji' : ''} ${m.round && !m.once ? 'roundbubble' : ''} ${album ? 'albumbubble' : ''}`} data-who={m.mine ? engine.me!.name : engine.nameOf(m.from)}
        onContextMenu={(e) => { e.preventDefault(); clearTimeout(press.current); onMenu(); }}
        draggable={canDrag && !m.text && !m.loc && !m.card && matchMedia('(pointer: fine)').matches ? true : undefined} onDragStart={canDrag ? startDrag : undefined}
        onPointerDown={touchStart} onPointerUp={touchEnd} onPointerMove={touchMove} onPointerCancel={touchEnd}>
        {canDrag && <span className="draggrip" draggable title="Drag onto a chat to forward" aria-hidden="true"><Icon d={I.grip} size={16} /></span>}
        {conv.kind === 'group' && !m.mine && <div className="author" onClick={() => openProfile(m.from)}>{engine.nameOf(m.from)}</div>}
        {m.fwdFrom && !m.fwd && <div className="fwdfrom">Forwarded from {m.fwdFrom}</div>}
        {m.fwd && <div className="quote fwd" onClick={() => onJump?.(m.fwd!.conv, m.fwd!.id)}>Saved from {m.fwd.from}{engine.conversations.has(m.fwd.conv) ? ' · open original' : ''}</div>}
        {m.story && <div className="quote story-quote">{m.mine ? 'You replied to a story' : 'Replied to your story'}: {m.story}</div>}
        {reply && <div className="quote">{engine.nameOf(reply.from)}: {reply.once ? 'View-once message' : reply.text ?? (reply.mysticker ? 'Sticker' : reply.file?.name)}</div>}
        {m.once ? <OnceBubble m={m} others={others} onOpen={onOpenOnce} /> : (
          <>
            {album ? <Album list={album} ticked={tickedOnes} onTick={onTickOne} /> : m.file && (m.voice ? <VoiceNote m={m} /> : m.round ? <RoundNote m={m} /> : own ? <OwnSticker m={m} /> : m.file.big ? <BigFile m={m} /> : <FileView m={m} />)}
            {m.sched ? <SchedCard m={m} conv={conv} onJoin={(v) => onJoinSched?.(v)} /> : m.todo ? <TodoCard m={m} conv={conv} /> : m.game ? <GameCard m={m} /> : m.duel ? <DuelCard m={m} /> : m.race ? <RaceCard m={m} /> : m.loc ? <PlaceCard loc={m.loc} id={m.id} mine={m.mine} /> : m.card ? <ContactCard card={m.card} /> : m.sticker && isSticker(m.sticker) ? <Sticker name={m.sticker} /> : m.text && <div className="text">{big ? splitEmoji(m.text).map((e, i) => <AnimatedEmoji key={i} emoji={e} />) : linkify(m.text)}</div>}
          </>
        )}
        <div className="foot">
          {m.expires && <span className="vanish" title={`Disappears ${dateTime(m.expires)}`}><Icon d={I.clock} size={12} stroke={2} /></span>}{m.edited && !m.once ? 'edited ' : ''}{fmtTime(m.at)} {m.failed ? <span className="notsent">Not sent</span> : m.pending ? <span className="ticks pendingtick" title={engine.waitsFor(conv) ? 'Not sent yet' : engine.status === 'online' ? 'Sending' : 'Waiting for network'}><Icon d={I.clock} size={14} stroke={2} /></span> : m.mine && <span className={`ticks ${readAll ? 'read' : ''}`} title={readAll ? 'Read' : 'Sent'}><Icon d={readAll ? I.ticks : I.tick} size={14} stroke={2} /></span>}
          {viewers && <button className="views" title="Who viewed this post" aria-label={`Viewed by ${viewers.length}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setShowViews(true)}><Icon d={I.eye} size={14} stroke={2} /> {viewers.length}</button>}
        </div>
        <div className="actions">
          <button className="link" title="Reply" aria-label="Reply" onClick={onReply}><Icon d={I.reply} size={16} /></button>
          <button className="link" title="React" aria-label="React" onClick={onMenu}><Icon d={I.smile} size={16} /></button>
        </div>
      </div>
      {viewers && showViews && createPortal(<Views m={m} viewers={viewers} onClose={() => setShowViews(false)} />, document.body)}
      {menu && createPortal(
        <>
          <div className="menu-backdrop" onClick={() => { if (!held.current) onCloseMenu(); }} onContextMenu={(e) => { e.preventDefault(); if (!held.current) onCloseMenu(); }} />
          <div className="msgmenu" ref={menuRef} onClickCapture={(e) => { if (held.current) { e.stopPropagation(); e.preventDefault(); } }}>
            {more ? <EmojiPicker onPick={pick} /> : (
              <div className="reactbar">
                {REACTIONS.map((r) => (
                  <button key={r} className={(m.reactions[r] ?? []).includes(engine.me!.id) ? 'on' : ''} onClick={() => pick(r)}>{r}</button>
                ))}
                <button className="more" title="More emoji" aria-label="More emoji" onClick={() => setMore(true)}><Icon d={I.plus} size={18} stroke={2.4} /></button>
              </div>
            )}
            <div className="menuactions">
              <button onClick={onReply}><Icon d={I.menuReply} size={22} /> Reply</button>
              {copyable(m) && <button name="copy" onClick={() => { navigator.clipboard?.writeText(m.text!).catch(() => {}); onCloseMenu(); }}><Icon d={I.menuCopy} size={22} /> Copy</button>}
              {m.mine && !m.once && !m.voice && !m.round && !m.mysticker && !m.loc && !m.card && !m.sched && !m.todo && !m.game && !m.duel && !m.race && <button onClick={onEdit}><Icon d={I.menuEdit} size={22} /> Edit</button>}
              {!m.once && (!m.expires || conv.pins?.some((x) => x.id === m.id)) && !conv.left && engine.canPost(conv) && <button name="pin" onClick={() => { engine.pinMessage(conv.id, m.id, !conv.pins?.some((x) => x.id === m.id)).catch(console.error); onCloseMenu(); }}><Icon d={I.menuPin} size={22} /> {conv.pins?.some((x) => x.id === m.id) ? 'Unpin' : 'Pin'}</button>}
              {own && !m.expires && <button name="keepsticker" onClick={() => { onCloseMenu(); onKeepSticker(m); }}><Icon d={I.smile} size={22} /> Add to my stickers</button>}
              {engine.canForward(m) && <button name="forward" onClick={() => { onCloseMenu(); openForward((album ?? [m]).map((x) => x.id)); }}><Icon d={I.menuForward} size={22} /> Forward</button>}
              {!m.once && !m.expires && !conv.saved && <button onClick={onSave}><Icon d={I.bookmark} size={22} /> Save</button>}
              {!m.mine && !conv.saved && engine.config.reports && <button name="report" onClick={() => { onCloseMenu(); openReport(m.from, m.type === 'text' ? m.id : undefined); }}><Icon d={I.flag} size={22} /> Report</button>}
              <button className="dangertext" onClick={onDelete}><Icon d={I.menuDelete} size={22} /> Delete</button>
              <div className="menusep" />
              <button name="select" onClick={onSelect}><Icon d={I.select} size={22} /> Select</button>
            </div>
          </div>
        </>, document.body)}
      {Object.keys(m.reactions).length > 0 && (
        <div className="reactions">
          {Object.entries(m.reactions).map(([emoji, users]) => (
            <button key={emoji} className={users.includes(engine.me!.id) ? 'mine' : ''} title={conv.isChannel && !engine.canPost(conv) ? undefined : users.map((u) => engine.nameOf(u)).join(', ')} onClick={() => onToggle(emoji)}>
              <span className="e">{emoji}</span> {users.length > 1 || conv.kind === 'group' ? users.length : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A sticker somebody made with the Sticker maker. It lies in the chat as a small picture and opens nothing.
 * How large it is, its sender wrote; a larger one is shown as the file it is. */
function OwnSticker({ m }: { m: Message }) {
  const [url, setUrl] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [large, setLarge] = useState(false);
  useEffect(() => {
    let u: string | undefined, gone = false;
    downloadAndDecrypt(m.file!).then((b) => { if (gone) return; if (b.size > STICKER_FILE_MAX) setLarge(true); else setUrl((u = URL.createObjectURL(b))); }).catch((e) => { if (!gone) setErr(e.message); });
    return () => { gone = true; if (u) URL.revokeObjectURL(u); };
  }, [m.file!.id]);
  if (large) return <FileView m={{ ...m, mysticker: undefined, file: { ...m.file!, mime: 'application/octet-stream' } }} />;
  return <div className="ownsticker" data-mysticker>{url ? <img src={url} alt="Sticker" draggable={false} /> : <span className="muted small">{err ?? 'Sticker'}</span>}</div>;
}

/** What the bubble around an album shows below the pictures. */
function joinAlbum(list: Message[]): Message {
  const reactions: Message['reactions'] = {};
  for (const x of list) for (const [e, users] of Object.entries(x.reactions)) reactions[e] = [...new Set([...(reactions[e] ?? []), ...users])];
  const text = list.map((x) => x.text?.trim()).filter(Boolean).join('\n');
  return { ...list[0], reactions, text: text || undefined, readBy: list[0].readBy.filter((u) => list.every((x) => x.readBy.includes(u))), edited: list.find((x) => x.edited)?.edited };
}

/** Photos and videos that were sent together, as one grid. A press opens one; in full screen a swipe goes to the next. */
function Album({ list, ticked, onTick }: { list: Message[]; ticked?: Set<string>; onTick?: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const ready = useRef(new Set<string>());
  const spans = albumSpans(list.length);
  const step = (d: number) => {
    // Only what is loaded: a very large photo waits for its own press.
    const can = list.filter((x) => ready.current.has(x.id)), i = can.findIndex((x) => x.id === open);
    const to = can[i + d];
    if (i >= 0 && to) setOpen(to.id);
  };
  return (
    <div className="album">
      {list.map((x, i) => (
        <div key={x.id} className={`albumtile in${spans[i] ?? 3}`} data-mid={i ? x.id : undefined}
          onClick={ticked ? (e) => { e.stopPropagation(); onTick?.(x.id); } : undefined}>
          <FileView m={x} tile={{ open: open === x.id, set: (o) => setOpen(o ? x.id : null), ready: () => ready.current.add(x.id), step, place: `${i + 1} of ${list.length}` }} />
          {ticked && <span className={`tiletick ${ticked.has(x.id) ? 'on' : ''}`} aria-hidden="true">{ticked.has(x.id) && <Icon d={I.tick} size={14} stroke={3} />}</span>}
        </div>
      ))}
    </div>
  );
}

const VIDEO_EXT = /\.(mov|mp4|m4v|webm)$/i;

/** Finds the video codec in an MP4/QuickTime file by looking for its sample-entry code. */
function videoCodec(bytes: Uint8Array): 'hevc' | 'h264' | 'other' {
  const n = Math.min(bytes.length, 8 * 1024 * 1024);
  for (let i = 4; i < n - 4; i++) {
    if (bytes[i] === 0x68 && (bytes[i + 1] === 0x76 || bytes[i + 1] === 0x65)) {
      const code = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
      if (code === 'hvc1' || code === 'hev1') return 'hevc';
    }
    if (bytes[i] === 0x61 && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x63 && bytes[i + 3] === 0x31) return 'h264';
  }
  return 'other';
}

/** Large files on their way into this chat, over the line for writing. */
function BigSends({ convId }: { convId: string }) {
  useBigJobs();
  return <>{sendJobs(convId).map((j) => (
    <div key={j.id} className="livebar bigsend" data-bigsend role="status">
      <Icon d={I.file} size={18} />
      <span className="grow"><span className="bigname">{j.up.file.name}</span><span className={`small ${j.error ? 'error' : 'muted'}`}>{j.error ?? `Sending ${Math.floor(j.p * 100)}% of ${fmtBytes(j.up.file.size)}. Keep GateCape open.`}</span></span>
      {j.error && <button type="button" name="bigretry" className="link" onClick={() => retrySend(j)}>Try again</button>}
      <button type="button" name="bigcancel" className="link" onClick={() => cancelSend(j)}>Cancel</button>
    </div>
  ))}</>;
}

/** A large file that came through Share-IT: downloaded only when asked for. */
export function BigFile({ m }: { m: Message }) {
  useBigJobs();
  const f = m.file!, job = getJob(m), gone = f.big!.until < Date.now();
  const loading = !!job && !job.error && !job.ready;
  const press = () => { if (job?.ready) saveReady(m).catch(() => {}); else if (loading) cancelGet(m); else if (!gone) void getBig(m); };
  return (
    <div className="file bigfile" data-bigfile>
      <span className="fileicon"><Icon d={I.attach} size={26} /></span>
      <div>
        <div>{f.name}</div>
        <div className="muted small">{fmtBytes(f.size)}{gone ? ' · no longer available' : ` · until ${fmtDay(f.big!.until)}`}</div>
        {job?.error && <div className="small error" role="alert">{job.error}</div>}
        {(!gone || job) && <button type="button" name="bigget" className="link small" onClick={press}>{job?.ready ? 'Save' : loading ? `Cancel · ${Math.floor(job.p * 100)}%` : job?.error ? 'Try again' : 'Download'}</button>}
      </div>
    </div>
  );
}

function FileView({ m, tile }: { m: Message; tile?: { open: boolean; set: (open: boolean) => void; ready: () => void; step: (d: number) => void; place: string } }) {
  const f = m.file!;
  const [url, setUrl] = useState<string | null>(null);
  const blobRef = useRef<Blob | null>(null);
  const [alone, setAlone] = useState(false);
  const full = tile ? tile.open : alone, setFull = tile ? tile.set : setAlone;
  const [len, setLen] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [videoErr, setVideoErr] = useState<string | null>(null);
  const [codec, setCodec] = useState<string>('');
  // A calendar file (.ics), such as an invitation from another calendar.
  const isCalendar = (/\.(ics|ical)$/i.test(f.name) || f.mime.startsWith('text/calendar')) && f.size <= 5_000_000 && !f.big;
  const [calendar, setCalendar] = useState(false);
  // A contact file (.vcf), such as a card that somebody shared from their address book.
  const isContact = (/\.(vcf|vcard)$/i.test(f.name) || /^text\/(x-)?vcard/.test(f.mime)) && f.size <= 5_000_000 && !f.big;
  const [contact, setContact] = useState(false);
  // A PDF: it opens in the PDFs tool, to be read, signed and sent back.
  const isPdfFile = (/\.pdf$/i.test(f.name) || f.mime === 'application/pdf') && f.size <= 60_000_000 && !f.big;
  const [pdf, setPdf] = useState(false);
  // A picture up to 10 MB loads by itself. A larger one (up to 64 MB) shows its small preview, or a row to press
  // when it was sent without one, and loads in full only when asked: on a phone that is a lot of data and memory.
  const isImage = f.mime.startsWith('image/') && f.size < 64 * 1024 * 1024;
  const bigImage = isImage && f.size >= 10 * 1024 * 1024;
  const [wantBig, setWantBig] = useState(false);
  const isVideo = (f.mime.startsWith('video/') || VIDEO_EXT.test(f.name)) && f.size < 200 * 1024 * 1024;
  const [wantVideo, setWantVideo] = useState(isVideo && f.size < 30 * 1024 * 1024);
  // The official account gets files from anyone, so it loads none of them until asked.
  const [ask, setAsk] = useState(!!engine.me?.official && !m.mine && (isImage || isVideo));
  useEffect(() => {
    if (ask || (!(isImage && (!bigImage || wantBig)) && !(isVideo && wantVideo))) return;
    let u: string;
    downloadAndDecrypt(f)
      .then(async (b) => {
        let blob = b;
        if (isVideo) {
          const bytes = new Uint8Array(await b.arrayBuffer());
          setCodec(videoCodec(bytes));
          // QuickTime (.mov) from iPhones is the same container family as MP4; typed as MP4, Chrome plays it
          // when the codec is one it supports.
          const type = f.mime === 'video/quicktime' || /\.mov$/i.test(f.name) ? 'video/mp4' : f.mime || 'video/mp4';
          blob = new Blob([bytes], { type });
        }
        blobRef.current = b; // as it was sent
        setUrl((u = URL.createObjectURL(blob)));
      })
      .catch((e) => setErr(e.message));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [f.id, wantVideo, ask, wantBig]);
  useEffect(() => { if (isImage && url) tile?.ready(); }, [url]);
  const save = async () => {
    try {
      const b = await downloadAndDecrypt(f);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e: any) {
      setErr(e.message);
    }
  };
  if (isImage && url) {
    return (
      <>
        {/* Lifting the finger that has just opened the message menu is not a press on the photo. */}
        <img className="photo" src={url} alt={f.name} onClick={() => { if (!document.querySelector('.menu-backdrop')) setFull(true); }} />
        {full && <PhotoView url={url} blob={blobRef.current!} name={f.name} onClose={() => setFull(false)} place={tile?.place} onStep={tile?.step} />}
      </>
    );
  }
  // The preview that came inside the message, until the full picture is here (or instead of it, for a large one).
  if (isImage && !ask && f.thumb) {
    const waiting = bigImage && !wantBig;
    return (
      <div className={`photowrap ${waiting ? 'waiting' : ''}`} onClick={waiting ? () => setWantBig(true) : undefined}>
        <img className="photo preview" src={f.thumb} alt={f.name} />
        {waiting ? <button className="photoload" name="loadphoto">{fmtSize(f.size)} · tap to load</button> : err ? <span className="photoload err">{err}</span> : <span className="photoload"><span className="spinner tiny" /> Loading…</span>}
      </div>
    );
  }
  const cantPlay = () => setVideoErr(codec === 'hevc'
    ? "This video is in HEVC (H.265), which this browser can't play. Download it, or on iPhone set Settings → Camera → Formats → Most Compatible."
    : "This browser can't play this video. Download it to watch.");
  if (isVideo && url && !videoErr) {
    return (
      <div className="videowrap">
        {/* The time in the address makes an iPhone show the first picture before anything plays. */}
        <video className="photo" src={`${url}#t=0.001`} muted playsInline preload="metadata" onLoadedMetadata={(e) => setLen(e.currentTarget.duration)} onError={cantPlay} />
        <button className="videoopen" name="openvideo" aria-label={`Play ${f.name}`} onClick={() => { if (!document.querySelector('.menu-backdrop')) setFull(true); }}>
          <span className="videoplay"><Icon d={I.play} size={30} /></span>
          <span className="videoinfo">{len && Number.isFinite(len) ? `${Math.floor(len / 60)}:${String(Math.floor(len % 60)).padStart(2, '0')} · ` : ''}{fmtSize(f.size)}</span>
        </button>
        {full && <VideoView url={url} file={blobRef.current!} name={f.name} onClose={() => setFull(false)} onError={() => { setFull(false); cantPlay(); }} />}
      </div>
    );
  }
  return (
    <div className="file" onClick={ask ? () => { setAsk(false); setWantVideo(isVideo); } : isVideo && !wantVideo ? () => setWantVideo(true) : bigImage && !wantBig ? () => setWantBig(true) : save}>
      <span className="fileicon"><Icon d={isVideo ? I.video : I.attach} size={26} /></span>
      <div>
        <div>{f.name}</div>
        <div className="muted small">
          {fmtSize(f.size)}
          {isVideo && !wantVideo && ' · tap to play'}
          {isVideo && wantVideo && !url && !err && ' · decrypting…'}
          {bigImage && !ask && !wantBig && ' · tap to show the picture'}
          {bigImage && wantBig && !url && !err && ' · decrypting…'}
          {err ? ` · ${err}` : ''}
        </div>
        {videoErr && <div className="small videoerr">{videoErr} <button className="link small" onClick={(e) => { e.stopPropagation(); save(); }}>Download</button></div>}
        {isCalendar && <button className="link small" name="ics-open" onClick={(e) => { e.stopPropagation(); setCalendar(true); }}>Add to Calendar</button>}
        {isContact && <button className="link small" name="vcf-open" onClick={(e) => { e.stopPropagation(); setContact(true); }}>Add to Contacts</button>}
        {isPdfFile && <button className="link small" name="pdf-open-chat" onClick={(e) => { e.stopPropagation(); setPdf(true); }}>Open in PDFs</button>}
        {pdf && <Suspense fallback={null}><PdfFile name={f.name} file={() => downloadAndDecrypt(f)} onClose={() => setPdf(false)} /></Suspense>}
        {contact && <Suspense fallback={null}><ContactFile name={f.name} file={() => downloadAndDecrypt(f)} onClose={() => setContact(false)} onShow={(id) => { setContact(false); go({ to: 'contacts', id }); }} /></Suspense>}
        {calendar && <Suspense fallback={null}><CalendarFile name={f.name} file={() => downloadAndDecrypt(f)} onClose={() => setCalendar(false)} onShow={(at) => { setCalendar(false); go({ to: 'calendar', at }); }} /></Suspense>}
      </div>
    </div>
  );
}

function fmtSize(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
}

function linkify(t: string) {
  const parts = t.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (openShareHere(p) || openProfileHere(p)) e.preventDefault(); }}>{p}</a> : p));
}

/** A shared place. No map picture is loaded, so no outside service learns the location until the person opens it. */
function PlaceCard({ loc, id, mine }: { loc: Place; id: string; mine: boolean }) {
  const at = `${loc.lat.toFixed(5)},${loc.lon.toFixed(5)}`;
  const href = APPLE ? `https://maps.apple.com/?ll=${at}&q=${at}` : `https://www.openstreetmap.org/?mlat=${loc.lat.toFixed(5)}&mlon=${loc.lon.toFixed(5)}#map=16/${loc.lat.toFixed(5)}/${loc.lon.toFixed(5)}`;
  const live = loc.live;
  const [, tick] = useState(0);
  const running = !!live && !live.ended && Date.now() < live.until;
  useEffect(() => { if (!running) return; const t = setInterval(() => tick((n) => n + 1), 15_000); return () => clearInterval(t); }, [running]);
  // Mine, but not shared from this device any more (the app was closed, or it runs on another device of mine).
  const here = engine.liveShares.has(id);
  return (
    <div className={`card2 place${running ? ' live' : ''}`} data-live={live ? (running ? 'on' : 'ended') : undefined}>
      <span className="cardicon"><Icon d={I.pin} size={26} /></span>
      <div>
        <b>{live ? (running ? 'Live location' : 'Live location ended') : 'Location'}</b>
        <div className="muted small">{loc.lat.toFixed(5)}, {loc.lon.toFixed(5)}{loc.acc ? ` · ±${loc.acc} m` : ''}</div>
        {live && <div className="muted small" data-liveat={live.at}>{running ? `Until ${clock(live.until)} · updated ${clock(live.at)}` : `Last position from ${clock(live.at)}`}</div>}
        <a href={href} target="_blank" rel="noreferrer noopener">Open in Maps</a>
        {running && mine && <button name="livestop" className="link danger" onClick={() => engine.stopLive(id).catch(() => {})}>{here ? 'Stop sharing' : 'Stop sharing (started on another device)'}</button>}
      </div>
    </div>
  );
}

/** A shared contact: name and @username from the card, photo only if this device already has it. */
function ContactCard({ card }: { card: Card }) {
  const me = card.id === engine.me?.id;
  const saved = engine.contacts.get(card.id)?.saved;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = (f: () => Promise<unknown>) => { setBusy(true); setErr(null); f().catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  return (
    <div className="card2 contact">
      <div className="cardtop" onClick={() => openProfile(card.id)}>
        <Avatar name={card.name} src={engine.avatarOf(card.id)} size={44} />
        <div><b>{card.name}</b>{card.username && <div className="muted small">@{card.username}</div>}</div>
      </div>
      {!me && (
        <div className="cardbtns">
          <button disabled={busy} onClick={() => run(async () => {
            const direct = [...engine.conversations.values()].find((c) => c.kind === 'direct' && !c.left && !c.into && !c.hidden && c.userIds.includes(card.id));
            engine.callBy(card.id, card.name);
            const id = direct?.id ?? (await engine.createConversation('direct', [card.id]));
            window.dispatchEvent(new CustomEvent('capetown-open-chat', { detail: id }));
          })}>Message</button>
          {!saved && <button disabled={busy} className="secondary" onClick={() => run(() => { engine.callBy(card.id, card.name); return engine.updateContact(card.id, { saved: true }); })}>Add to Contacts</button>}
        </div>
      )}
      {err && <div className="error small">{err}</div>}
    </div>
  );
}
