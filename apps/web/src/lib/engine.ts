// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Client engine: session, device registration, MLS groups, inbox sync and messaging.
 * The server only ever sees ciphertext; every conversation (1:1 included) is an MLS group
 * whose members are devices with credential identity "userId:deviceId".
 */
import { makeAccount, recoverWithKey } from './ownSign';
import { isAged, isBirth, type BirthFor } from './birth';
import { NET_MOVE_MAX } from './games/salvoNet';
import { DOUBLE_WINDOW, endAfter, gameName, isGameKind, lastMover, legalNext, LEFT_AFTER, MAX_MOVES, toMove, type Game, type GameKind } from './games';
import { duelFrom, duelName, duelSpec, PROG_EVERY, LIVE_MAX_MEMBERS, LIVE_MAX_SENDS, liveFrom, MAX_SCORES, newSeed, optName, resultFrom, resultText, type Duel, type DuelGameId, type DuelResult, type Live } from './games/duel';
import { BEACH, ISLE, MAZE, SEA, isRaceTrack, isTable, newRaceId, raceFrom, raceResultFrom, type Race, type RaceRow, type RaceTrack } from './games/race';
import { TRACKS, clock as raceClock } from './games/buggies';
import type { RaceLabel } from './raceLink';
import { clock } from './time';
import { setEngine } from './host';
import { validThumb } from './photo';
import { boxKey, newShareKey, sealItem, shareUrl, unboxKey } from './shareLink';
import { PRIVATE_FOR_CONTACTS, GALLERY_BATCH, GALLERY_CACHE, GALLERY_MAX, cleanCaption, cleanGallery, mergeGallery, sameGallery, validGalleryRef, type GalleryPhoto } from './gallery';
import { forgetPositions } from './scrollpos';
import { dropShared } from './share';
import { signOutLater } from './signout';
import { activeSlot, dbName, forgetActive, isBackground, ownKey } from './accounts';
import { onUseChange, pingFrame } from './screentime';
import { confirmWithPasskey, passkeyAssertion, withConfirm } from './passkeys';
import { isLocked } from './applock';
import { inSight } from './looking';
import { messageSound } from './messageSound';
import { canRingPhone, phoneCallId, nativeApp, nativeCan, nativePush, onNativeEvent, startNative } from './nativeApp';
import type { SasWire } from './sas';
import { NetworkError, api, ApiError, API_URL, getToken, setToken, holdRequests, requestsOpen, onSuspendedAnswer, onRestoredAnswer, deviceSource, type Suspension, type DirectoryUser, type InboxItem, type Privacy, type ServerConfig, type UserInfo } from './api';
import { b64, dec, enc, equal, pad, randomId, unb64, unpad, uuid } from './bytes';
import { claimHash, deviceText, linkId, linkProof, newSecret, url64, type Scanned } from './qrLink';
import { generateIdentityKey, makeChainCert, signDeviceCert, verifyDeviceChain } from './identity';
import { loadMls, MlsClient, parseIdentity, type Member, type ProcessResult } from './mls';
import { ChatMls, isSuccessorOf, OLD_GROUP_DAYS, PQ_KEY_PACKAGE_LOW, PQ_KEY_PACKAGE_TARGET, PQ_RETRY_MS, pqAvailable, pqMode, setPqChoice, successorId } from './pq';
import { validAlbum } from './album';
import { downloadAndDecrypt, forgetFile, encryptAndUpload } from './attachments';
// Types only: the stores of the apps are not in the first download, see stores() and lib/ownStores.ts.
import type { VaultWire } from './vault/store';
import type { ToolsWire } from './tools/sync';
import type { CalendarWire } from './calendar/store';
import type { TasksWire } from './tasks/store';
import { bigConfig, cleanName, dropBig, readBig, sweepBig, type BigInfo } from './bigFile';
import { kvGet, kvSet, listMessages, putMessage, getMessage, deleteMessage, fileDelete, secureGet, secureGetBytes, secureSet, secureSetBytes, wipeAll } from './storage';

const KEY_PACKAGE_TARGET = 60;
const KEY_PACKAGE_LOW = 20;
const SELF_UPDATE_MS = 7 * 24 * 3600 * 1000;
/** How long a start waits for the server's word on the session before it goes on as if offline. */
const FAST_START_LIMIT = 10_000;
const SELF_UPDATE_MESSAGES = 500;

export { SCHED_MINS, SCHED_TOPIC_MAX, schedJoinable, schedOver, schedUpcoming, type Sched } from './sched';
import { schedJoinable, schedOver, schedUpcoming, SCHED_MINS, SCHED_TOPIC_MAX, type Sched } from './sched';
/**
 * A task given to the people of a chat (the Tasks tool, "Assigned to me"). `due` is a day as 2026-12-31. Anyone in the
 * chat may tick it or take the tick away; `done` says who did and when, and the newest change wins.
 */
export interface Todo { title: string; due?: string; note?: string; done?: { by: string; at: number }; changed?: number; /** Who was already announced as having finished it (kept here only, never sent). */ told?: string[] }
export const TODO_TITLE_MAX = 200, TODO_NOTE_MAX = 2000;
/** One of my own events is near. */
export interface EventReminder { id: string; title: string; start: number; allDay: boolean }
export interface TaskReminder { id: string; title: string }
export interface SchedReminder { conv: string; id: string; when: number; video: boolean; topic?: string; kind: 'soon' | 'now' }

/** Who runs a channel: its owner and the admins the owner appointed. Signed by a device of the owner. */
export interface Charter {
  owner: string; admins: string[]; v: number; by: string; sig: string; nonce: string;
  /**
   * Public since this moment: anyone in GateCape may find the channel and join it without an invitation. Not set:
   * private, by invitation only. Part of what the owner signs, so only the owner can open or close a channel.
   */
  pub?: number;
}
/** A public channel as the catalogue lists it. Name, description and picture are what its owner gave the server for that. */
export interface PublicChannel { id: string; title: string; about: string; icon: string | null; subscribers: number; full: boolean; joined: boolean; waiting: boolean }
export const CHANNEL_ABOUT_MAX = 300;
/** How many of the latest posts someone who joins a public channel is given, and for how long back files still exist. */
const RECAP_POSTS = 30, RECAP_FILE_DAYS = 28, RECAP_MAX_BYTES = 2 * 1024 * 1024;
/** How long my request to join a channel lets its invitation skip the screen for strangers' invitations. */
/** How long the choice of somebody in a game's waiting room lets their chat in without a message request. */
const PARTNER_MS = 5 * 60_000;
const JOIN_ASK_MS = 24 * 3600_000;
/** How long a channel I joined by asking may go without its owner-signed list before it is screened like any invitation. */
const JOIN_PROOF_MS = 3 * 60_000;
/**
 * A channel's id is made from its owner and a random value, so the id itself says who the owner is and no server
 * can present somebody else as the owner: SHA-256("capetown-channel-v1:" + owner + ":" + nonce), shaped as a UUID.
 */
export async function channelIdFor(owner: string, nonce: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`capetown-channel-v1:${owner}:${nonce}`))).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x40; h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
/** The measured limit of a channel, in devices (about 500 people with two devices each). */
export const CHANNEL_MAX_DEVICES = 1000;
// A private channel signs exactly what it always did, so apps from before public channels still read its list.
const charterText = (convId: string, ch: { owner: string; admins: string[]; v: number; pub?: number }) => `${convId}:${ch.owner}:${ch.v}:${[...ch.admins].sort().join(',')}${ch.pub ? `:public:${ch.pub}` : ''}`;

export const PINS_MAX = 20;
/** A message written now and sent later, by this device. It exists only here until it is sent. */
export interface LaterMsg { id: string; conv: string; text: string; when: number; missed?: boolean; error?: string; /** Being sent since this moment. */ sending?: number }
/** A scheduled message that is more than this late (the app was closed) is not sent by itself any more. */
export const LATER_GRACE_MS = 30 * 60_000;

/** Disappearing messages: the shortest and longest time a chat's timer can be set to, in seconds. */
export const TIMER_MIN = 5;
export const TIMER_MAX = 31 * 86_400;
export const TIMER_CHOICES: { secs: number; label: string }[] = [
  { secs: 0, label: 'Off' }, { secs: 3600, label: '1 hour' }, { secs: 86_400, label: '1 day' }, { secs: 7 * 86_400, label: '7 days' }, { secs: 30 * 86_400, label: '30 days' },
];
export function timerLabel(secs: number): string {
  const c = TIMER_CHOICES.find((x) => x.secs === secs);
  if (c) return c.label.toLowerCase();
  if (secs % 86_400 === 0) return `${secs / 86_400} days`;
  if (secs % 3600 === 0) return `${secs / 3600} hours`;
  if (secs % 60 === 0) return `${secs / 60} minutes`;
  return `${secs} seconds`;
}
const SEEN_AHEAD_MAX = 24 * 3_600_000;
const validTtl = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= TIMER_MIN && x <= TIMER_MAX;

/** A business I am in or invited to, as GET /businesses/mine gives it (lib/business.ts has the rest). */
export interface MyBusiness { id: string; username: string; name: string; category: string; logo: string; role: 'owner' | 'admin' | 'staff'; state: 'invited' | 'member'; people: number; team?: string; invitedBy?: string; removed?: boolean; cover?: number }
/** The server's mark on a chat of a business, taken field by field. */
function bizMark(x: any): Conversation['biz'] {
  if (!x || typeof x.id !== 'string') return undefined;
  return { id: x.id, name: typeof x.name === 'string' ? x.name.slice(0, 60) : '', ...(typeof x.customer === 'string' ? { customer: x.customer } : {}) };
}
export interface Conversation {
  /** Disappearing messages: new messages in this chat are deleted from every device this many seconds after sending. */
  timer?: { secs: number; by: string; at: number };
  /** The earliest moment a message of this chat disappears, so the sweep doesn't have to read every chat. */
  nextExpiry?: number;
  /** Pinned messages, oldest first, with a short excerpt for the bar on top of the chat. */
  pins?: { id: string; by: string; at: number; text: string }[];
  /** A channel: only its owner and admins post. Set by the server's mark at first, then by a valid owner-signed list. */
  isChannel?: boolean;
  /** The owner, once the owner-signed list has been checked against the channel's id. */
  channelOwner?: string;
  /** The owner-signed list of who may post. Until it has arrived and checks out, nobody's posts are shown. */
  channel?: Charter;
  /** The owner's identity key when this device first saw the channel's charter: later charters must match it. */
  channelOwnerKey?: string;
  /** Owner's devices: the description given to the catalogue of public channels. */
  pubAbout?: string;
  /** When this device came into the channel, and whether it has taken the latest posts a newcomer is given. */
  joinedAt?: number;
  recapped?: boolean;
  /**
   * The channel is or was public, so strangers may be in it: only its owner and admins change who is in the
   * group (the server refuses everybody else's commits). A subscriber's device asks them for what it needs.
   */
  guarded?: boolean;
  /** I asked to join this channel, and this device (of whoever let me in) added me: kept until the owner's list shows it really is public. */
  askedJoin?: string;
  /** Upcoming scheduled calls of this chat (message ids), so reminders don't have to search the history. */
  sched?: { id: string; when: number }[];
  /**
   * The chat belongs to a business (the server's mark): its company group, or, with `customer`, that person's chat
   * with the business, which everybody of the business is in. `name`: the business's name when this device last asked.
   */
  biz?: { id: string; name: string; customer?: string };
  id: string;
  kind: 'direct' | 'group';
  title?: string;
  /**
   * The picture of a group or channel (a small JPEG data URL), set by a member, in a channel by its owner or an
   * admin. It travels only inside the encrypted group; the server never has it. null: it was removed.
   */
  icon?: string | null;
  /** When the picture was last set or removed. The newer change wins on every device. */
  iconV?: number;
  userIds: string[];
  lastAt: number;
  lastText?: string;
  unread: number;
  /** Something was announced here that is not a message (a move in a game, a result, a call at another time): a mark in the list, no number. */
  news?: boolean;
  left?: boolean;
  /** Left because a commit took this device out (not because I left): a later Welcome brings the chat back. */
  evicted?: boolean;
  /** The server says this device is not in the chat although the chat is here. It asks to be added again. */
  outside?: boolean;
  lastUpdate?: number;
  sentSinceUpdate?: number;
  /** The other person of a 1:1 chat, remembered after they left it. null: not known. */
  peer?: string | null;
  /**
   * This 1:1 chat was joined into another one with the same person (see joinTwins): it is not listed and holds no
   * messages, but its group stays, and what arrives in it is shown in that chat.
   */
  into?: string;
  /** Views sent to those who run this channel only, in MLS epoch `e` (see sendRead). */
  viewsSent?: { e: number; n: number };
  /** `group`: it runs in this older chat with the same person, joined into this one (see callGroup). */
  activeCall?: { callId: string; video: boolean; from: string; at: number; mode?: CallMode; group?: string } | null;
  /** Which presence token (or its withdrawal) this chat's members have received. */
  presenceSent?: string;
  /** Which post-quantum choice of mine this chat's members have been told. */
  pqSent?: string;
  /** Which version of my profile photo was sent to which member list, so it is re-sent when members change. */
  profileSent?: string;
  /** My private group with only my own devices, used to hand chat history to a new device. Never listed. */
  hidden?: boolean;
  /** My Saved Messages: a group that holds only my own devices. */
  saved?: boolean;
  /** Moved to the Archived list: stays there and stays quiet when new messages arrive. */
  archived?: boolean;
  /** Started by someone who isn't my contact while my profile is private (or a group invite I must accept). */
  request?: boolean;
  requestFrom?: string;
  /**
   * Opened by the code of a game invitation link of mine, or because the two of us found each other in a game's
   * waiting room (lib/seek.ts), without a message request. The chat and the game work,
   * but the person does not count as my contact for it (status, photo, calls) until I add them myself.
   */
  viaLink?: boolean;
  /**
   * I take part in this chat by my own doing (I made it, wrote in it, accepted it, moved in a game): the others get
   * my name. false: the server said I have not yet. Not set: a chat from before the server said either.
   */
  met?: boolean;
  /** The last message's sender was me, and who has read it (for ticks in the chat list). */
  lastMine?: boolean;
  lastReadBy?: string[];
  /**
   * The time of the newest message here. `lastAt` orders the chat list and can be later than this: a chat that
   * reached this device after its first message was written starts with the time it appeared here.
   */
  lastMsgAt?: number;
  /** The chat's MLS group, once it has moved to a post-quantum group (see lib/pq.ts). Unset: the group id is the chat id. */
  group?: string;
  /** The server counts a chat's commits across its groups; a new group counts from 0. Server epoch = this + MLS epoch. */
  epochBase?: number;
  /** Earlier groups of this chat, kept until `until` so that messages still on their way to them can be read. */
  oldGroups?: { id: string; until: number }[];
  /** The chat's group uses the hybrid post-quantum ciphersuite. */
  pq?: boolean;
}

/** The passkeys of an account made here open it by themselves, so they are announced like its other ways to sign in. */
export const withPasskeys = (all: { signIns: { id: string; kind: string; email: string }[]; passkeys?: { id: string; name: string; byKey?: boolean }[] }): { id: string; kind: string; email: string; byKey?: boolean }[] =>
  [...all.signIns, ...(all.passkeys ?? []).map((p) => ({ id: `pk:${p.id}`, kind: 'passkey', email: p.name, byKey: p.byKey }))];

export interface Contact {
  id: string;
  name: string;
  email: string;
  picture: string;
  username?: string | null;
  /** Their profile is private and they have not answered me yet: no name, no photo. */
  closed?: boolean;
  /** Their account was made here a few days ago, or I have not answered them yet: shown beside the name in a request. */
  fresh?: boolean;
  /** The email I typed to find them. While the profile is closed to me it is my own name for them (alias), which is never sent to anybody else; it goes when their name arrives. */
  foundBy?: string;
  /** Pinned identity key (base64), trust on first use. */
  identityKey: string;
  verified: boolean;
  /** Set when the server reports a different identity key than the pinned one. */
  changedKey?: string;
  /** When their identity key last changed (shown in the profile). */
  keyChangedAt?: number;
  /** Their "about" line and emoji status, as they shared them with me. */
  about?: string;
  status?: string;
  /** Their date of birth (lib/birth.ts), if they show it to the people they chat with. */
  birth?: string;
  /** The version of their profile that said so (Profile.v), apart from avatarV, which any device or chat of theirs moves. */
  birthV?: number;
  /** Profile photo the contact shared over MLS (data URL), and its version. null = they removed it. */
  avatar?: string | null;
  avatarV?: number;
  /** The token they gave me to ask the server for their online status (see sharePresence). */
  presenceToken?: string;
  /** They turned post-quantum encryption on or off, as their own message in one of our chats said. */
  pq?: { on: boolean; v: number };
  /** They share no status with me and asked to be shown as away for long. */
  far?: boolean;
  /** In my contact list (synced across my devices). */
  saved?: boolean;
  /** My own name for them, shown instead of their Google name. */
  alias?: string;
  /** A photo I chose for them myself (data URL). Only I see it; it stays on my devices. Wins over their own photo. */
  myPhoto?: string;
  myPhotoV?: number;
}

/** My own profile photo, kept encrypted locally and shared only inside MLS groups. */
export interface Profile {
  avatar: string | null;
  v: number;
  /** A short line about me, and one emoji as my status. Both travel with the photo, end-to-end encrypted. */
  about?: string;
  status?: string;
  /** My date of birth (lib/birth.ts). It stays on my devices unless `birthShown`: then the people I chat with get it. */
  birth?: string;
  birthShown?: boolean;
  /** About or a date was written before any photo was chosen or removed: the sign-in picture may still become the photo. */
  open?: boolean;
}
export const ABOUT_MAX = 100;
/** One emoji (it may be made of several code points), nothing else. */
export const isOneEmoji = (s: unknown): s is string => {
  if (typeof s !== 'string' || !s || s.length > 24 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s) || /[\p{L}\p{N}\s]/u.test(s.replace(/[\u{E0020}-\u{E007F}]|[0-9#*]\uFE0F?\u20E3/gu, ''))) return false;
  const seg = typeof Intl !== 'undefined' && (Intl as any).Segmenter ? [...new (Intl as any).Segmenter().segment(s)].length : 1;
  return seg === 1;
};
const cleanAbout = (a: unknown): string | undefined => (typeof a === 'string' && a.trim() ? a.replace(/\s+/g, ' ').trim().slice(0, ABOUT_MAX) : undefined);

export interface PendingDevice {
  id: string;
  name: string;
  approved: boolean;
  signatureKey: string;
  lastSeen: string;
  /** It signed in with a code made on another device of this account (official account only). */
  viaCode?: boolean;
}

export interface FileRef {
  id: string;
  name: string;
  mime: string;
  size: number;
  key: string;
  nonce: string;
  chunk: number;
  sha256: string;
  /** A small preview of a photo, made by the sender's device (lib/photo.ts photoThumb). Never on a view-once file. */
  thumb?: string;
  /** A large file that lies in parts on a Share-IT server (lib/bigFile.ts). `id` is then only a name for it. */
  big?: BigInfo;
}

export interface Place {
  lat: number; lon: number; acc?: number;
  /** Shared live: the position is replaced by later ones until `until` (or until the sender stops). `at` is when the shown position was taken. */
  live?: { until: number; at: number; ended?: boolean };
}
/** How long a live location may be shared: 15 minutes, 1 hour, 8 hours. */
export const LIVE_SPANS = [15 * 60_000, 3_600_000, 8 * 3_600_000] as const;
const LIVE_MAX = 8 * 3_600_000 + 120_000;
/** The least time between two positions sent to a chat. */
const LIVE_EVERY = 20_000;
/** Where a saved message came from. */
/** How a call asks for attention, chosen by the caller: urgent rings insistently, quiet plays one soft chime. No value: a normal call. */
export type CallMode = 'urgent' | 'quiet';
export const URGENT_PER_HOUR = 3;
/** A folder of chats: my own way of sorting the list. Kept on my devices only, synced between them encrypted. */
export interface Folder { id: string; name: string; chats: string[] }
export const FOLDERS_MAX = 20, FOLDER_NAME_MAX = 24;
/** A small picture made on this device: a JPEG, PNG or WebP data URL of at most about 150 KB. */
/**
 * A group's or channel's picture as it travels and is stored: a JPEG data URL the way lib/photo.ts squarePhoto makes
 * it (192 px, about 10 KB). Anything else that arrives is dropped: another format, other text in it, or more than this.
 */
export const ICON_MAX = 80_000;
export const validIcon = (p: unknown): p is string => typeof p === 'string' && p.length <= ICON_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p);
/** A picture's version may run this far ahead of the server's clock, so nobody can fix one in place with a far-off number. */
const ICON_AHEAD_MAX = 60_000;
/** A file reference taken from a newcomer's file in a public channel: the same fields our own app writes, checked. */
function recapFile(f: any): FileRef | undefined {
  const ok = (x: unknown, max: number): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
  if (!f || !ok(f.id, 80) || !ok(f.key, 100) || !ok(f.nonce, 40) || !ok(f.sha256, 100) || typeof f.name !== 'string' || typeof f.mime !== 'string') return undefined;
  if (typeof f.size !== 'number' || !(f.size >= 0) || typeof f.chunk !== 'number' || !(f.chunk > 0)) return undefined;
  if (f.big !== undefined) {
    // Always a plain file to download: nothing of it is fetched or shown before somebody asks for it.
    const big = readBig(f);
    return big ? { id: f.id, name: cleanName(f.name), mime: 'application/octet-stream', size: f.size, key: f.key, nonce: f.nonce, chunk: f.chunk, sha256: f.sha256, big } : undefined;
  }
  return { id: f.id, name: f.name.slice(0, 255), mime: f.mime.slice(0, 100), size: f.size, key: f.key, nonce: f.nonce, chunk: f.chunk, sha256: f.sha256, ...(validThumb(f.thumb) ? { thumb: f.thumb } : {}) };
}
/**
 * A stored message the chat can always draw. What arrives is checked in applyWire; this is for messages that an
 * older version of the app stored unchecked. Returns the same object when nothing was wrong with it.
 */
function soundMessage(m: Message): Message {
  const badText = m.text !== undefined && typeof m.text !== 'string';
  const badFile = m.file !== undefined && (typeof m.file?.name !== 'string' || typeof m.file.mime !== 'string' || typeof m.file.id !== 'string');
  if (!badText && !badFile) return m;
  const out = { ...m };
  if (badText) delete out.text;
  if (badFile) { delete out.file; out.type = 'text'; out.text ??= 'This file could not be read.'; }
  return out;
}
const validOwnPhoto = (p: unknown): p is string => typeof p === 'string' && p.length <= 200_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);
function cleanFolders(list: unknown): Folder[] {
  if (!Array.isArray(list)) return [];
  const out: Folder[] = [], ids = new Set<string>();
  for (const f of list.slice(0, FOLDERS_MAX)) {
    const name = typeof f?.name === 'string' ? f.name.replace(/\s+/g, ' ').trim().slice(0, FOLDER_NAME_MAX) : '';
    if (!name || typeof f?.id !== 'string' || !/^[\w-]{1,40}$/.test(f.id) || ids.has(f.id)) continue;
    ids.add(f.id);
    out.push({ id: f.id, name, chats: [...new Set((Array.isArray(f.chats) ? f.chats : []).filter((c: unknown) => typeof c === 'string' && c.length <= 80))].slice(0, 500) as string[] });
  }
  return out;
}
export interface Fwd { conv: string; id: string; from: string }
export interface Card { id: string; name: string; username?: string }

export interface Message {
  id: string;
  conv: string;
  at: number;
  from: string;
  fromDevice: string;
  type: 'text' | 'file' | 'call' | 'system';
  text?: string;
  file?: FileRef;
  replyTo?: string;
  call?: { action: 'invite' | 'end' | 'move'; callId: string; video: boolean; to?: string; toCallId?: string; mode?: CallMode };
  reactions: Record<string, string[]>;
  readBy: string[];
  /** In a channel, on the devices of those who run it: when each person in `readBy` viewed this post. */
  readAt?: Record<string, number>;
  mine: boolean;
  /** A reply to a story: what the story showed (its caption, or "Photo"/"Video"). */
  story?: string;
  /** Written offline and not sent yet. */
  pending?: boolean;
  /** A queued message the server refused when the connection came back. */
  failed?: boolean;
  /** In Saved Messages: the original message this is a copy of. */
  fwd?: Fwd;
  /** Forwarded from another chat: the name of who wrote it, as the forwarding person's app gave it. */
  fwdFrom?: string;
  /** A place shared once (not live). */
  loc?: Place;
  /** A shared contact. Never holds an email or a photo. */
  card?: Card;
  /** One of GateCape's own stickers, by name. */
  sticker?: string;
  /** A game of Chess, Checkers or Reversi that lives on this message (1:1 chats only). */
  game?: Game;
  /** A challenge in one of the one-player games: everyone in the chat plays the same board, the results are ranked here. */
  duel?: Duel;
  /** A race of toy cars between people (Buggies): who joins races live; the result lands here. */
  race?: Race;
  /** A call planned for later. `rsvp` holds who said Going (true) or Can't (false). */
  sched?: Sched;
  /** A task for the people of this chat. */
  todo?: Todo;
  /** When its author last edited the text. */
  edited?: number;
  /** A voice message: length in seconds and waveform bars (0..31). */
  voice?: { dur: number; wave: number[] };
  /** Photos and videos sent together share this id and are shown as one grid (lib/album.ts). */
  album?: string;
  /** A round video message: length in seconds. */
  round?: { dur: number };
  /** The file is a sticker somebody made (the Sticker maker in Apps): it is shown by itself, with no bubble. */
  mysticker?: true;
  /** View-once: the recipient can open it one time; then the content is erased on their devices. */
  /** Disappearing: the moment this device deletes it (send time plus the chat's timer). */
  expires?: number;
  once?: boolean;
  onceKind?: 'message' | 'photo' | 'video' | 'file';
  /** Recipient side: I opened it (content is gone). */
  opened?: boolean;
  /** Sender side: who opened it, and the uploaded file's id so it can be deleted from the server. */
  openedBy?: string[];
  onceFile?: string;
}

/** A photo or video story: visible to my contacts for 24 hours. The file is encrypted; its key travels over MLS. */
export interface Story {
  id: string;
  owner: string;
  at: number;
  exp: number;
  file: FileRef;
  caption?: string;
  /** Someone else's story: I opened it. */
  seen?: boolean;
  /** My story: who opened it and when. */
  seenBy?: { id: string; at: number }[];
}
export const STORY_HOURS = 24;
export const STORY_MAX_BYTES = 50 * 1024 * 1024;

/**
 * The photos on my own profile. `trash`: files that must still be deleted from the server. `sent`: what this
 * device last sent to each person (kept per person, not per chat: a chat can be deleted and begun anew); OWED
 * means they are out but could not be told yet. `rekey`: somebody dropped out, the list needs a new key.
 */
interface OwnGallery { v: number; file: FileRef | null; list: GalleryPhoto[]; gone: string[]; trash: string[]; sent: Record<string, string>; rekey?: boolean }
const OWED = 'owed';
/** Being sent, or sent without an answer: counts as sent when somebody drops out, and as not sent otherwise. */
const PERHAPS = 'perhaps';
/**
 * How sure this device is about whom I hide things from. `v`: when the list was last changed (0: never since the
 * devices began to share it). `heard`: my other devices that told their list. `sure`: nothing more to wait for.
 */
interface HiddenState { v: number; heard: string[]; sure: boolean; sentV: number }
/** The photos on a contact's profile: where their list is, and the files of it that this device has seen in the list. */
interface TheirGallery { v: number; file: FileRef | null; ids?: string[] }

/** A photo or video ready to go up: the file, its small square, and for a video how long it is. */
/** A link to one private photo or video. `forUser`: only that account can open it. */
export interface GalleryShare { id: string; at: string; forUser?: string; url: string }
export interface GalleryUpload { full: File; thumb: File; caption?: string; dur?: number }

/** Payload inside an MLS application message. Sender identity comes from the MLS credential, never from here. */
type Wire =
  | { t: 'text'; id: string; at: number; text: string; replyTo?: string; story?: string; once?: boolean; loc?: Place; card?: Card; fwd?: Fwd; fwdFrom?: string; sticker?: string; game?: { kind: GameKind; white: string; prev?: string; code?: string }; duel?: { game: DuelGameId; opt: string; seed: string }; race?: { id: string; track: string; code?: string; host?: string }; sched?: { when: number; mins?: number; video: boolean; topic?: string }; todo?: { title: string; due?: string; note?: string }; ttl?: number }
  | { t: 'sched-change'; target: string; at: number; when?: number; mins?: number; video?: boolean; topic?: string | null; cancel?: boolean }
  | { t: 'sched-rsvp'; target: string; going: boolean }
  /** A task in a chat was ticked, or the tick was taken away. */
  | { t: 'todo-done'; target: string; done: boolean; at: number }
  | { t: 'pin'; target: string; on: boolean; at: number }
  | { t: 'channel'; owner: string; admins: string[]; v: number; by: string; sig: string; nonce: string; pub?: number }
  /** In a public channel, from those who run it, for people who just joined: the name, picture and latest posts, as an encrypted file. */
  | { t: 'recap'; for: string[]; file: FileRef }
  | { t: 'file'; id: string; at: number; file: FileRef; text?: string; replyTo?: string; once?: boolean; voice?: { dur: number; wave: number[] }; round?: { dur: number }; album?: string; mysticker?: true; fwd?: Fwd; fwdFrom?: string; ttl?: number }
  | { t: 'timer'; secs: number }
  | { t: 'move'; target: string; n: number; mv?: string; act?: 'resign' | 'offer' | 'accept' | 'decline' | 'drop'; at?: number }
  /** My result in a challenge (the card is `target`). */
  | { t: 'score'; target: string; v: number; done?: boolean }
  | { t: 'raceres'; target: string; rows: RaceRow[] }
  /** This device takes a seat at a table of cards (the card is `target`): the public keys it made for that match, 64 bytes. Shown to nobody. */
  | { t: 'seat'; target: string; pk: string }
  /** How far I am in a challenge I am playing right now (the card is `target`). Shown while fresh, never stored. */
  | { t: 'prog'; target: string; v: number }
  | { t: 'loc'; target: string; lat?: number; lon?: number; acc?: number; at: number; stop?: boolean }
  | { t: 'edit'; target: string; text: string; at: number }
  | { t: 'delete'; target: string }
  | { t: 'unsend-all'; upTo: number }
  | { t: 'hide'; targets: string[] }
  | { t: 'rejoin'; convs: string[]; dead?: string[] }
  | { t: 'rejoined'; conv: string; proof: string }
  | { t: 'opened'; target: string }
  | { t: 'presence'; token: string | null; v: number; far?: boolean }
  | { t: 'reaction'; target: string; emoji: string; on: boolean }
  | { t: 'read'; upTo: number; /** In a channel, for those who run it: the viewer's own name, since a private profile gives them none. */ name?: string }
  | { t: 'meta'; title: string }
  /** The picture of a group or channel (null: removed). `v` is when it was set; the newer one wins. */
  | { t: 'icon'; icon: string | null; v: number }
  | { t: 'call'; id: string; at: number; action: 'invite' | 'end' | 'move'; callId: string; video: boolean; to?: string; toCallId?: string; mode?: CallMode }
  | { t: 'profile'; avatar: string | null; v: number; about?: string | null; status?: string | null; /** Left out where it is not for this chat to know. */ birth?: string | null; /** The version of the profile `birth` is from. */ birthV?: number; /** To my own devices only. */ birthShown?: boolean; open?: boolean }
  // Without `file`: the first word to a device that was just added, which tells it that this is the group of my own devices. The chats follow.
  | { t: 'history'; for: string; file?: FileRef }
  /** To my own devices only: whom I hide my stories and photos from. `v` 0: chosen before the devices told each other. `ask`: send me yours. */
  | { t: 'hidden'; v: number; ids: string[]; ask?: boolean }
  /** The photos on my profile: an encrypted list (lib/gallery.ts), or null when there are none for this person. The newest `v` wins. `gone` (ids of deleted photos) goes to my own devices only. */
  | { t: 'gallery'; v: number; file: FileRef | null; gone?: string[] }
  | { t: 'archive'; v: number; ids: string[] }
  | { t: 'pq'; on: boolean; v: number }
  /** To my own devices only: the photo I chose for a contact (null: removed). */
  | { t: 'contactphoto'; id: string; v: number; photo: string | null }
  /** To my own devices only: a public channel I asked to join, so that my other devices take it as mine too. */
  | { t: 'joining'; conv: string; title: string }
  /** To my own devices only: my folders of chats. */
  | { t: 'folders'; v: number; list: Folder[] }
  | { t: 'gamecodes'; v: number; list: GameCode[]; spent?: GameCode[] }
  /** To my own devices only: my Vault as it is kept, encrypted with keys this file never sees (lib/vault/store.ts). */
  | VaultWire
  /** To my own devices only: events of my calendar (lib/calendar/store.ts). */
  | CalendarWire
  /** To my own devices only: my tasks and their lists (lib/tasks/store.ts). */
  | TasksWire
  | ToolsWire
  /** To my own devices only: I am about to play with this person, whom I found in a game's waiting room (`off`: it came to nothing). */
  | { t: 'partner'; user: string; off?: boolean }
  /** To my own devices only: what this device does with a call (answered, declined, in it, left it). */
  | { t: 'callstate'; conv: string; callId: string; state: 'answered' | 'declined' | 'active' | 'ended'; video: boolean; at: number; name: string }
  /** To my own devices only: the steps of moving a running call from one of my devices to another. */
  | { t: 'callmove'; conv: string; callId: string; step: 'ask' | 'take' | 'released' | 'refused'; to?: string; at: number; name: string }
  | { t: 'saved' }
  | SasWire
  | { t: 'contacts'; v: number; list: { id: string; saved: boolean; alias?: string }[]; blocked: string[] }
  | { t: 'story'; id: string; at: number; file: FileRef; caption?: string }
  | { t: 'story-del'; id: string }
  | { t: 'story-seen'; id: string }
  | { t: 'leave' };

interface Session {
  token: string;
  user: UserInfo;
  deviceId?: string;
  approved?: boolean;
  linkCode?: string | null;
  /** This device joined with a code from another device and may save its own passkey now (official account). */
  passkeyOffer?: boolean;
  /** This device came in by a scanned QR code, and its owner has not yet looked at whose account that is. */
  joinedByQr?: boolean;
}

type Listener = () => void;

class Mutex {
  private p: Promise<unknown> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const r = this.p.then(fn, fn);
    this.p = r.catch(() => {});
    return r;
  }
}

/**
 * When an incoming call started ringing, in local time. A fresh invite rings from the moment it arrives, so a wrong
 * phone clock or a late reconnect does not hide it; an invite older than two minutes (by the server) counts as old.
 */
function ringStart(serverAt: number): number {
  return Date.now() - serverAt > 120_000 ? serverAt : Date.now();
}

export class Engine {
  config!: ServerConfig;
  /** The server's settings were read in this very start, not only kept from an earlier one: what may have ended since (the short address for links) counts only then. */
  configFresh = false;
  session: Session | null = null;
  mls: ChatMls | null = null;
  conversations = new Map<string, Conversation>();
  contacts = new Map<string, Contact>();
  typing = new Map<string, { userId: string; until: number }>();
  status: 'offline' | 'connecting' | 'online' = 'offline';
  version = 0;
  epochListeners = new Set<(convId: string) => void>();
  /** A 1:1 call was moved into a new group call (someone added a third person). */
  // ---- calls across my own devices ----
  /** Calls one of my other devices is in right now (it says so every 20 s; forgotten 45 s after the last word). */
  ownCalls = new Map<string, { conv: string; callId: string; device: string; name: string; video: boolean; seen: number }>();
  /** Calls answered or declined on another of my devices: this one stops ringing for them. */
  callsElsewhere = new Map<string, 'answered' | 'declined'>();
  callMoveStepListeners = new Set<(m: { conv: string; callId: string; step: 'ask' | 'take' | 'released' | 'refused'; device: string; name: string }) => void>();
  private ownCallSeen = new Set<string>();
  /** Call ids this device has seen an invitation for, or is in. */
  private knownCalls = new Set<string>();
  /** The call another device of mine is in, if it said so in the last 45 s. */
  callElsewhere(): { conv: string; callId: string; device: string; name: string; video: boolean } | undefined {
    for (const [id, x] of this.ownCalls) if (Date.now() - x.seen > 45_000) this.ownCalls.delete(id);
    return [...this.ownCalls.values()].find((x) => this.conversations.has(x.conv));
  }
  /** Tells my other devices what this device does with a call. Goes nowhere else. */
  async sendCallState(conv: string, callId: string, state: 'answered' | 'declined' | 'active' | 'ended', video: boolean): Promise<void> {
    this.knownCalls.add(callId);
    const self = this.ownDevicesGroup();
    if (self) await this.sendWire(self.id, { t: 'callstate', conv, callId, state, video, at: Date.now(), name: deviceName().slice(0, 60) }).catch(() => {});
  }
  async sendCallMove(conv: string, callId: string, step: 'ask' | 'take' | 'released' | 'refused', to?: string): Promise<void> {
    const self = this.ownDevicesGroup();
    if (!self) throw new Error('No other device of yours is signed in.');
    await this.sendWire(self.id, { t: 'callmove', conv, callId, step, ...(to ? { to } : {}), at: Date.now(), name: deviceName().slice(0, 60) });
  }
  /** My other approved devices, to offer as a place to move a call to. */
  async otherDevices(): Promise<{ id: string; name: string }[]> {
    const list = await api<PendingDevice[]>('GET', '/devices');
    return list.filter((d) => d.approved && d.id !== this.session?.deviceId).map((d) => ({ id: d.id, name: d.name }));
  }
  /** A line in the chat on this device only, e.g. "Call moved to …". */
  async noteLocally(conv: string, text: string): Promise<void> {
    await putMessage({ id: `note-${uuid()}`, conv, at: Date.now(), from: this.me!.id, fromDevice: this.session!.deviceId!, type: 'system', text, reactions: {}, readBy: [], mine: false } satisfies Message);
    this.emit();
  }

  callMoveListeners = new Set<(m: { from: string; callId: string; to: string; toCallId: string; video: boolean }) => void>();

  private listeners = new Set<Listener>();
  private lock = new Mutex();
  /** Serializes membership changes so concurrent reconciles don't race each other. */
  private groupOps = new Mutex();
  private ws: WebSocket | null = null;
  private wsRetry = 0;
  private resumeHooked = false;
  private cursor = 0;
  private openConv: string | null = null;
  /** The group of a chat whose record is still being created (a Welcome just arrived). */
  private groupHint = new Map<string, string>();
  /** This device has uploaded post-quantum key packages, so others may move chats it is in. Never unset. */
  private pqPublished = false;
  private pqTried = new Map<string, number>();
  /** My choice in Settings (post-quantum encryption on or off) and when it was made; the newest one wins on all my devices. */
  private pqChoice: { on: boolean; v: number } = { on: false, v: 0 };
  private sharingPq = false;
  private pqPass = false;
  /** A move this device submitted and has not finished recording (see resolvePqMove). */
  private pqMove: { conv: string; gid: string; serverEpoch: number; hash: string } | null = null;

  private chatMls(raw: MlsClient): ChatMls {
    return new ChatMls(raw, (id) => this.groupHint.get(id) ?? this.conversations.get(id)?.group ?? id);
  }

  // ---------- reactive plumbing ----------
  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }

  get me(): UserInfo | null {
    return this.session?.user ?? null;
  }
  get myIdentity(): string {
    return `${this.session!.user.id}:${this.session!.deviceId}`;
  }

  // ---------- startup and auth ----------
  async init(): Promise<void> {
    onSuspendedAnswer((x) => this.noteSuspended(x));
    onRestoredAnswer(() => { if (!this.restored) { this.restored = true; this.emit(); } });
    deviceSource(() => this.session?.deviceId ?? this.startDevice);
    // Offline start: the last known server settings are enough to open the chats.
    const cached = await kvGet<ServerConfig>('config');
    const fresh = api<ServerConfig>('GET', '/config').then(async (c) => { this.config = c; this.configFresh = true; await kvSet('config', c); return c; });
    if (cached) {
      this.config = cached;
      fresh.then(() => this.emit()).catch(() => {});
    } else await fresh;
    const s = await kvGet<Session>('session');
    if (!s) return;
    setToken(s.token);
    this.startDevice = s.deviceId ?? undefined;
    if (s.deviceId && s.approved && !s.user.needsPasskey && !(await kvGet<boolean>('slowStart'))) return this.fastStart(s);
    try {
      const me = await api('GET', '/me');
      this.session = { ...s, user: me.user, deviceId: me.device?.id ?? s.deviceId, approved: me.device?.approved ?? false, linkCode: me.device?.linkCode, passkeyOffer: !!me.passkeyOffer && s.passkeyOffer !== false };
      this.role = me.role === 'admin' || me.role === 'moderator' ? me.role : 'user';
      this.roleKnown = true;
      if (me.suspended) {
        // Suspended: nothing is loaded or connected, and nothing is erased. The screen says until when and why.
        this.noteSuspended(me.suspended);
        this.emit();
        return;
      }
      if (s.deviceId && !me.device) {
        // Device was revoked on the server.
        await this.wipe();
        return;
      }
      await kvSet('session', this.session);
      if (this.session.approved && !me.user.needsPasskey) await kvSet('slowStart', false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await this.wipe();
        return;
      }
      this.session = s; // offline: keep going with what we have
    }
    if (this.session.deviceId) await this.loadDevice();
    this.emit();
  }

  /**
   * Start of a device that was approved and in order when it last ran: the stored chats show at once and the
   * server is asked in the background. Until it has answered, nothing leaves this device: every request waits
   * (holdRequests) and the live connection is not opened. Anything other than "all as before" ends the way the
   * slow start above ends it: a wipe when the session or the device is gone, and a fresh slow start (which loads
   * nothing for a suspended account) for the rest. What waited is then dropped, never sent.
   */
  private async fastStart(s: Session): Promise<void> {
    this.session = s;
    let open!: () => void;
    let fail!: (e: Error) => void;
    const gate = new Promise<void>((a, b) => { open = a; fail = b; });
    gate.catch(() => {});
    holdRequests(gate);
    let opened = false;
    this.early = new Set();
    const letGo = () => { if (!opened) { opened = true; this.early = null; holdRequests(null); open(); } };
    const drop = () => { opened = true; holdRequests(null); fail(new ApiError(401, { error: 'This session is over.' })); };
    const loaded = await this.loadDevice(true);
    const online = async () => { if (over()) return stop(); letGo(); if (loaded) await this.afterDeviceReady(); this.emit(); };
    // A server that neither answers nor fails counts as no network after a while, like an offline start.
    const limit = setTimeout(() => online().catch(console.error), FAST_START_LIMIT);
    // Signed out or another account meanwhile: this check is over, it must never touch a session it did not start.
    const over = () => this.session?.token !== s.token;
    const stop = () => { clearTimeout(limit); if (!opened) drop(); };
    const check = async (attempt: number): Promise<void> => {
      if (over()) return stop();
      let me: any;
      try {
        me = await api('GET', '/me', undefined, { early: true });
      } catch (e) {
        if (over()) return stop();
        if (e instanceof ApiError && e.status === 401) {
          clearTimeout(limit);
          await this.wipeAndReload();
          return drop();
        }
        // No network (or the server is unwell): go on with what is stored, and ask again until it answers.
        if (!opened) { clearTimeout(limit); await online(); }
        setTimeout(() => check(attempt + 1).catch(console.error), Math.min(60_000, 5000 * 2 ** attempt));
        return;
      }
      clearTimeout(limit);
      if (over()) return stop();
      if (me.user?.id !== s.user.id || me.device?.id !== s.deviceId) {
        // Another account, or this device was removed on the server.
        await this.wipeAndReload();
        return drop();
      }
      if (me.suspended || !me.device.approved || me.user.needsPasskey) {
        await kvSet('slowStart', true);
        // What was written before this answer is taken back: it must not wait in the queue of an account that
        // may not send.
        for (const id of this.early ?? []) {
          this.outbox = this.outbox.filter((o) => o.w.id !== id);
          const m = await getMessage<Message>(id);
          if (m) await this.dropMessage(m);
        }
        await secureSet('outbox', this.outbox);
        await this.saveConversations();
        drop();
        this.ws?.close(4001);
        return location.reload();
      }
      this.session = { ...this.session!, user: me.user, approved: true, linkCode: me.device.linkCode, passkeyOffer: !!me.passkeyOffer && s.passkeyOffer !== false };
      this.role = me.role === 'admin' || me.role === 'moderator' ? me.role : 'user';
      this.roleKnown = true;
      await kvSet('session', this.session);
      if (!opened) await online();
      else this.emit();
    };
    this.emit();
    check(0).catch(console.error);
  }

  async loginDev(email: string): Promise<void> {
    await this.afterFirstStep(await api('POST', '/auth/dev', { email }));
  }

  /** With the result the page brought back from Microsoft or ORCID (lib/outside.ts). */
  async loginOutside(proof: { kind: 'microsoft' | 'orcid'; ticket: string; verifier: string }): Promise<void> {
    await this.afterFirstStep(await api('POST', `/auth/${proof.kind}/finish`, { ticket: proof.ticket, verifier: proof.verifier }));
  }

  async loginGoogle(credential: string): Promise<void> {
    await this.afterFirstStep(await api('POST', '/auth/google', { credential }));
  }

  /**
   * Proves again that the person at this device owns the open account, to remove a forgotten App Lock passcode
   * without losing data. A sign-in with Google alone is not enough: on the owner's own device that session is
   * usually still open, so whoever holds the device could do it too. It only counts when the account has
   * passkeys and the passkey step passed as well. The extra session this creates is closed again at once.
   */
  async proveOwner(how: { email: string } | { credential: string }): Promise<boolean> {
    const first: any = 'email' in how ? await api('POST', '/auth/dev', how) : await api('POST', '/auth/google', how);
    const close = (token?: string) => token && fetch(`${API_URL}/auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${token}` } }).catch(() => {});
    if (!first.needsPasskey || !first.ticket) {
      close(first.token);
      throw new Error('This account has no passkey, so the passcode cannot be removed this way.');
    }
    const r = await passkeyAssertion(first.ticket);
    close(r.token);
    return !!r.token && r.user?.id === this.session?.user.id;
  }

  /** Set when the account has passkeys: Google was accepted, and the passkey (or a recovery code) is still owed. */
  passkeyTicket: string | null = null;
  private async afterFirstStep(r: { token?: string; user?: UserInfo; needsPasskey?: boolean; ticket?: string }) {
    if (r.needsPasskey && r.ticket) {
      this.passkeyTicket = r.ticket;
      return this.emit();
    }
    await this.startSession(r.token!, r.user!);
  }
  /** Second step with the passkey, or (without a ticket) sign-in with the passkey alone. */
  async loginPasskey(before = false): Promise<void> {
    const r = await passkeyAssertion(this.passkeyTicket ?? undefined, before);
    this.passkeyTicket = null;
    await this.startSession(r.token, r.user);
  }
  /**
   * A new account with a name and a passkey (lib/ownSign.ts). `straight`: somebody pressed Message on a profile, so the
   * chat comes right after; the account starts private and the welcome step is left out (Settings has the same choices).
   */
  async loginNew(name: string, straight: boolean): Promise<void> {
    const r = await makeAccount(name);
    this.straightIn = straight;
    try { await this.startSession(r.token, r.user); } finally { this.straightIn = false; }
    // A browser may clear a site's storage when space runs short; the chats and keys of this account lie only there.
    void navigator.storage?.persist?.().catch(() => false);
  }
  private straightIn = false;
  async loginWithKey(key: string): Promise<void> {
    const r = await recoverWithKey(key);
    await this.startSession(r.token, r.user);
  }
  /** An account made here that has no recovery key yet: a line over the chats asks to make one. */
  needsRecoveryKey = false;
  recoveryKeySaved() { this.needsRecoveryKey = false; this.emit(); }
  async setName(name: string): Promise<void> {
    const r = await api<{ name: string }>('POST', '/me/name', { name });
    this.session = { ...this.session!, user: { ...this.session!.user, name: r.name } };
    await kvSet('session', this.session);
    this.emit();
  }
  /** A session made in the person's browser for the Windows program (lib/windowsSignIn.ts). */
  async loginToken(token: string): Promise<void> {
    const before = getToken();
    setToken(token);
    try {
      const { user } = await api('GET', '/me');
      await this.startSession(token, user);
    } catch (e) {
      setToken(before);
      throw e;
    }
  }
  /** The official account's one-time code from the server command (see the server's official.ts). */
  async loginServiceCode(code: string): Promise<void> {
    const r = await api('POST', '/auth/service-code', { code });
    await this.startSession(r.token, r.user);
  }
  /**
   * The official account on one more device: a short code made on a device that is already in. The session it
   * gives can only register this device, which then waits for the usual approval there.
   */
  async loginLinkCode(code: string): Promise<void> {
    const r = await api('POST', '/auth/link-code', { code });
    await this.startSession(r.token, r.user);
    if (!this.session?.deviceId) await this.registerDevice();
  }
  /** Made on an approved device of the official account, after its passkey. Works once, for a few minutes. */
  newLinkCode(): Promise<{ code: string; minutes: number }> {
    return withConfirm(() => api('POST', '/me/link-code'));
  }
  // ---------- adding a device with a QR code (lib/qrLink.ts, the server's qrlink.ts) ----------
  /** This new device was let in by a scan and waits for the other device to finish, which takes seconds. */
  qrJoining = false;
  /** On the device that scanned: the new device is approved by that, so the "New sign-in" prompt stays away. */
  qrLinking = false;

  /**
   * On a device that has not signed in. `show` gets the secret for the QR code. Ends with 'in' when it was scanned
   * and this device is registered, with 'expired' when nobody scanned it in time.
   */
  async loginQr(show: (secret: string) => void, stop: AbortSignal): Promise<'in' | 'expired'> {
    const secret = newSecret(), claim = newSecret();
    const id = await linkId(secret);
    const { seconds } = await api<{ seconds: number }>('POST', '/auth/qr', { id, claim: await claimHash(claim) });
    if (stop.aborted) return 'expired';
    show(secret);
    const until = Date.now() + seconds * 1000;
    while (!stop.aborted && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 2000));
      if (stop.aborted) break;
      let r: { waiting?: true; token?: string; user?: UserInfo };
      try {
        r = await api('POST', '/auth/qr/claim', { id, claim });
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return 'expired';
        if (e instanceof NetworkError || (e instanceof ApiError && e.status === 429)) continue;
        throw e;
      }
      if (!r.token || !r.user) continue;
      // From here on the scan counts, also if the person has just turned away from the code.
      setToken(r.token);
      this.session = { token: r.token, user: r.user, joinedByQr: true };
      this.qrJoining = true;
      await kvSet('session', this.session);
      try {
        await this.registerDevice();
        await api('POST', '/me/qr-proof', { id, mac: await linkProof(secret, r.user.id, this.session!.deviceId!, this.mls!.signaturePublicKey) });
      } catch (e) {
        // The usual screens take over: the code shown there can still be typed on the other device.
        this.qrJoining = false;
        this.emit();
        throw e;
      }
      return 'in';
    }
    return 'expired';
  }

  /** What the QR code of this device holds while it waits for approval; '' when there is nothing to show. */
  pendingQr(): string {
    const s = this.session;
    return s?.deviceId && s.linkCode && this.mls ? deviceText(s.deviceId, this.mls.signaturePublicKey, s.linkCode) : '';
  }

  /** On an approved device, after its owner scanned the new device's QR code and agreed. */
  async linkScanned(code: Scanned, copyHistory: boolean): Promise<void> {
    type Listed = PendingDevice & { linkCode: string | null };
    const find = async (id: string) => (await api<Listed[]>('GET', '/devices')).find((d) => d.id === id);
    let linked = '';
    this.qrLinking = true;
    try {
      if (code.kind === 'device') {
        const d = await find(code.id);
        if (!d) throw new Error('That device is signed in to a different account. Sign out on it, then sign in with the account you use here.');
        if (d.approved) throw new Error('That device is already in your account.');
        if (url64(unb64(d.signatureKey)) !== code.key) throw new Error('The key of that device does not match its QR code, so it was not added.');
        return await this.approveDevice(d.id, d.signatureKey, code.code, copyHistory);
      }
      const id = linked = await linkId(code.secret);
      await withConfirm(() => api('POST', '/me/qr-link', { id }));
      const until = Date.now() + 60_000;
      for (;;) {
        const p = await api<{ waiting?: true; deviceId?: string; mac?: string }>('POST', '/me/qr-link/proof', { id }).catch((e) => {
          if (e instanceof NetworkError) return { waiting: true as const, deviceId: undefined, mac: undefined };
          throw e;
        });
        if (p.deviceId && p.mac) {
          const d = await find(p.deviceId);
          if (!d || d.approved || !d.linkCode) throw new Error('The new device went away. Try again.');
          if ((await linkProof(code.secret, this.session!.user.id, d.id, unb64(d.signatureKey))) !== p.mac) {
            await this.denyDevice(d.id).catch(() => {});
            throw new Error('The key of that device does not match its QR code, so it was not added.');
          }
          return await this.approveDevice(d.id, d.signatureKey, d.linkCode, copyHistory);
        }
        if (Date.now() > until) throw new Error('The new device did not answer. Check its connection, show a new code there and scan it again.');
        await new Promise((r) => setTimeout(r, 1000));
      }
    } catch (e) {
      if (linked) api('POST', '/me/qr-link/cancel', { id: linked }).catch(() => {});
      throw e;
    } finally {
      this.qrLinking = false;
      this.emit();
    }
  }
  /** When a code from this account was used on another device; shown until the device asks for approval. */
  linkUsedAt = 0;
  dismissPasskeyOffer() {
    if (!this.session?.passkeyOffer) return;
    this.session = { ...this.session, passkeyOffer: false };
    this.emit();
  }
  /** The official account got its first passkey: the server now lets it work, so start up for real. */
  async passkeyAdded(): Promise<void> {
    const me = await api('GET', '/me');
    this.session = { ...this.session!, user: me.user };
    await kvSet('session', this.session);
    await this.afterDeviceReady();
    this.emit();
  }
  async loginRecoveryCode(code: string): Promise<void> {
    const r = await api('POST', '/auth/recovery', { ticket: this.passkeyTicket, code });
    this.passkeyTicket = null;
    await this.startSession(r.token, r.user);
  }
  cancelPasskeyStep() {
    this.passkeyTicket = null;
    this.emit();
  }

  private async startSession(token: string, user: UserInfo) {
    setToken(token);
    this.session = { token, user };
    await kvSet('session', this.session);
    // First device of a user registers right away; others wait for a choice in the UI.
    if (!user.identityKey) await this.registerDevice();
    this.emit();
  }

  /** Signing out or deleting the account here. The server then closes the connection as for a removed device, which must not cut the rest short. */
  private leaving = false;

  async logout(): Promise<void> {
    this.leaving = true;
    await this.stopAllLive().catch(() => {});
    try {
      if (this.session?.deviceId) await api('DELETE', `/devices/${this.session.deviceId}`);
      await api('POST', '/auth/logout');
    } catch (e) {
      // No connection: the server would go on pushing to this device for an account that is signed out here.
      if (this.session?.deviceId && !(e instanceof ApiError && e.status < 500 && e.status !== 429)) signOutLater(this.session.deviceId, this.session.token);
    }
    await this.wipe();
    await dropShared();
    // Start the next sign-in from a fresh page, so nothing of this account stays in memory.
    if (typeof location !== 'undefined') location.reload();
  }

  /**
   * Deletes my account. First tells every chat that I'm leaving (so members remove my devices from the groups)
   * and withdraws my stories, then the server deletes the account and its files, then this device is wiped.
   */
  async deleteAccount(): Promise<void> {
    for (const st of [...this.stories.values()].filter((x) => x.owner === this.me?.id)) await this.deleteStory(st.id).catch(() => {});
    for (const c of this.conversations.values()) {
      if (!c.left && this.mls?.hasGroup(c.id)) await this.sendWire(c.id, { t: 'leave' }).catch(() => {});
    }
    this.leaving = true;
    try { await withConfirm(() => api('DELETE', '/me', { confirm: 'DELETE' })); }
    catch (e) { this.leaving = false; throw e; }
    await this.wipe();
    if (typeof location !== 'undefined') location.reload();
  }

  /** Run before local data is wiped (sign-out, revoked device, deleted account), e.g. to leave a running call. */
  wipeListeners = new Set<() => void>();
  private async wipe() {
    for (const l of this.wipeListeners) try { l(); } catch {}
    this.ws?.close();
    this.ws = null;
    clearTimeout(this.wakeTimer);
    // The calendar empties its memory around the erasing, so that no waiting step writes events again. Stores
    // that cannot be had at all hold nothing in memory: then the storage is erased directly.
    // Asked for again here, not only looked at: a tool's window may have loaded a store by itself after the
    // engine's own fetch failed, and then the file comes from the browser's memory at once.
    const kept = await this.stores().catch(() => null);
    // The log of the device's checks (lib/vault/facelog.ts) goes too; with its file not fetched, by its key.
    if (kept) kept.faceMarksClear(); else try { for (const k of ["vault-facelog", "vault-face-begun", "vault-noface"]) localStorage.removeItem(`${dbName()}.${k}`); } catch { /* nothing to clear */ }
    // The tasks are forgotten in the same step as the calendar, before the storage is emptied, if this page ever read them.
    const tasks = this.tasksMod && await this.tasksMod.catch(() => null);
    const erase = tasks ? () => tasks.forgetTasks(wipeAll) : wipeAll;
    if (kept) await kept.forgetCalendar(erase); else await erase();
    // The mark and the view last open (it can hold the id of an own list) go too.
    try { for (const k of [`${dbName()}.tasks`, `${dbName()}.tasks.view`, ownKey('capetown.opened'), ownKey('capetown.favorites'), ownKey('capetown.favorites.told'), ownKey('capetown.figure'), ownKey('capetown.city.told'), ownKey('capetown.city.open'), ownKey('capetown.city.notalk'), `${dbName()}.coinwins`, `${dbName()}.coinbests`]) localStorage.removeItem(k); } catch { /* private mode */ }
    this.schedIds = null;
    this.todoIds = null;
    this.calendarAsked = 0;
    this.tasksAsked = 0;
    forgetPositions();
    // The server forgets the wake-ups together with the device, so the next one must send its list even if it is the same.
    try { for (const k of ['pushsent', 'wakeups', 'schedfired']) localStorage.removeItem(`${dbName()}.${k}`); } catch { /* private mode */ }
    // With several accounts: continue in one that is still signed in.
    if (forgetActive() && typeof location !== 'undefined') return location.reload();
    this.session = null;
    this.mls = null;
    this.pqPublished = false;
    this.pqChoice = { on: false, v: 0 };
    setPqChoice(false);
    this.pqMove = null;
    this.takenAway = [];
    this.conversations.clear();
    this.contacts.clear();
    setToken(null);
    this.emit();
  }

  /**
   * For an account that ends while it is open here. The page is loaded anew, so that whoever signs in next finds
   * nothing of it in memory: scheduled messages, unsent ones, folders, stories, games and what the windows hold.
   */
  private async wipeAndReload() {
    await this.wipe();
    if (typeof location !== 'undefined') location.reload();
  }

  /** True right after a new account's first sign-in, until the welcome step is done. */
  welcomePending = false;

  async finishWelcome() {
    this.welcomePending = false;
    await kvSet('welcomePending', false);
    this.emit();
  }

  /** Registers this browser as a device. The first device creates the user's identity key. */
  async registerDevice(opts: { reset?: boolean } = {}): Promise<void> {
    await loadMls();
    const s = this.session!;
    const deviceId = uuid();
    const mls = this.chatMls(new MlsClient(`${s.user.id}:${deviceId}`));
    const sigKey = mls.signaturePublicKey;
    const name = deviceName();
    let body: any = { id: deviceId, name, signatureKey: b64(sigKey) };
    if (!s.user.identityKey && !opts.reset && !s.user.official && !this.straightIn) {
      // A brand-new account: ask for profile type and username once it is set up.
      this.welcomePending = true;
      await kvSet('welcomePending', true);
    }
    if (!s.user.identityKey || opts.reset) {
      const idk = await generateIdentityKey();
      await kvSet('identity', idk);
      body = { ...body, identityKey: b64(idk.publicKey), cert: b64(await signDeviceCert(idk.privateKey, s.user.id, sigKey)) };
    }
    const r = await withConfirm(() => api('POST', opts.reset ? '/identity/reset' : '/devices', body));
    if (r.pending) {
      // The account still has devices: the reset waits, they are told and can cancel it. Nothing changed yet.
      this.resetPending = r;
      this.emit();
      return;
    }
    this.resetPending = null;
    this.session = { ...s, user: r.user, deviceId: r.device.id, approved: r.device.approved, linkCode: r.device.linkCode };
    this.mls = mls;
    await kvSet('mlsMeta', { identity: mls.identity, signaturePublicKey: b64(sigKey) });
    await kvSet('session', this.session);
    await this.saveMls();
    await this.afterDeviceReady();
    this.emit();
  }

  /** Loads what this device stores. `localOnly`: without the server part, which the caller starts later. */
  private async loadDevice(localOnly = false): Promise<boolean> {
    await loadMls();
    const meta = await kvGet<{ identity: string; signaturePublicKey: string }>('mlsMeta');
    const state = await secureGetBytes('mls');
    if (!meta || !state) return false;
    this.mls = this.chatMls(MlsClient.restore(state, meta.identity, unb64(meta.signaturePublicKey)));
    this.pqPublished = !!(await kvGet<boolean>('pqPublished'));
    this.pqChoice = (await kvGet<{ on: boolean; v: number }>('pqChoice')) ?? { on: false, v: 0 };
    setPqChoice(this.pqChoice.on);
    this.pqMove = (await kvGet<{ conv: string; gid: string; serverEpoch: number; hash: string }>('pqMove')) ?? null;
    this.cursor = (await kvGet<number>('cursor')) ?? 0;
    this.pendingJoins = new Map(((await kvGet<[string, { title: string; at: number }][]>('channelJoins')) ?? []).filter((j) => Array.isArray(j) && typeof j[0] === 'string' && typeof j[1]?.title === 'string'));
    this.outbox = (await secureGet<typeof this.outbox>('outbox')) ?? [];
    for (const c of (await secureGet<Conversation[]>('conversations')) ?? []) this.conversations.set(c.id, c);
    this.repairPreviewsOnce().catch(console.error);
    for (const c of (await secureGet<Contact[]>('contacts')) ?? []) this.contacts.set(c.id, c.id === this.session?.user.id ? c : { ...c, email: '' });
    this.welcomePending = !!(await kvGet<boolean>('welcomePending'));
    this.profile = (await secureGet<Profile>('profile')) ?? { avatar: null, v: 0 };
    this.takenAway = (await secureGet<typeof this.takenAway>('takenAway')) ?? [];
    this.blocked = new Set((await secureGet<string[]>('blocked')) ?? []);
    this.spentCodes = cleanSpentCodes(await secureGet<GameCode[]>('gamecodes-spent').catch(() => undefined));
    this.gameCodes = cleanGameCodes(await secureGet<GameCode[]>('gamecodes').catch(() => undefined), this.spentCodes);
    this.presenceTok = (await secureGet<{ token: string; v: number }>('presence')) ?? null;
    this.stories = new Map(((await secureGet<Story[]>('stories')) ?? []).map((x) => [x.id, x]));
    this.storyHidden = new Set((await secureGet<string[]>('storyHidden')) ?? []);
    this.hiddenState = { ...this.hiddenState, ...((await secureGet<HiddenState>('hiddenState').catch(() => undefined)) ?? {}) };
    this.gallery = { ...this.gallery, ...((await secureGet<OwnGallery>('gallery').catch(() => undefined)) ?? {}) };
    this.galleries = new Map((await secureGet<[string, TheirGallery][]>('galleries').catch(() => undefined)) ?? []);
    // What contacts showed before Private became the owner's alone: the keys and the copies go.
    if (!PRIVATE_FOR_CONTACTS && [...this.galleries.values()].some((g) => g.file)) {
      for (const g of this.galleries.values()) g.file = null;
      await secureSet('galleries', [...this.galleries]);
      setTimeout(async () => { for (const u of [...this.galleries.keys()]) await this.loadGallery(u).catch(() => {}); }, 0);
    }
    this.games = (await secureGet<typeof this.games>('games').catch(() => undefined)) ?? [];
    this.duels = (await secureGet<typeof this.duels>('duels').catch(() => undefined)) ?? [];
    this.pruneStories();
    await this.sweepExpired().catch(console.error); // before anything is shown
    if (!localOnly) await this.afterDeviceReady();
    return true;
  }

  /** Called when the page becomes visible again or the network comes back: reconnect now and catch up. */
  resume() {
    if (!this.session?.deviceId) return;
    if (this.ws && this.ws.readyState !== WebSocket.OPEN && this.ws.readyState !== WebSocket.CONNECTING) {
      this.ws.onclose = null;
      this.ws = null;
    }
    if (!this.ws) {
      this.wsRetry = 0;
      this.connect();
    } else if (this.session.approved) {
      this.sync().then(() => this.checkMembership()).catch(console.error);
      this.checkPendingDevices().catch(console.error);
    }
  }

  private async afterDeviceReady() {
    // The official account without a passkey: the server refuses everything else, the app shows that step.
    if (this.session?.user.needsPasskey) return;
    if (this.session?.approved) this.publishPublicAvatar().catch(() => {});
    setTimeout(() => void this.endLeftoverLive().catch(() => {}), 3000);
    if (!this.resumeHooked) {
      this.resumeHooked = true;
      void this.stores().catch(console.warn);
      const wake = () => {
        if (document.visibilityState === 'visible') this.resume();
        else if (this.asleep) this.ws?.close();
      };
      // After a call or a push that woke the app: hang up as soon as there is nothing left to do.
      if (nativeApp()) setInterval(() => { if (this.asleep) this.ws?.close(); }, 2000);
      onNativeEvent((e) => { if (e.e === 'wake' || e.e === 'answer') this.wakeByPush(); });
      document.addEventListener('visibilitychange', wake);
      window.addEventListener('pageshow', wake);
      window.addEventListener('online', wake);
      window.addEventListener('focus', wake);
    }
    this.connect();
    this.syncPush().catch(() => {});
    this.endSharesOfBlocked().catch(() => {});
    this.syncQuietChats().catch(() => {});
    if (this.session?.approved) {
      await this.resolvePqMove().catch(console.error);
      await this.topUpKeyPackages().catch(console.error);
      await this.sync().catch(console.error);
      // My own devices' group first (a device missing there cannot ask for anything), then: is this device in
      // every chat it shows?
      const selfGroup = [...this.conversations.values()].find((c) => c.hidden && !c.left && this.mls?.hasGroup(c.id));
      if (selfGroup) this.reconcile(selfGroup.id).catch(() => {});
      setTimeout(() => this.checkMembership(true).catch(console.error), 4000);
      // Chats move to post-quantum groups when they are reconciled, which otherwise happens when a chat is opened
      // or a device changes. One quiet pass after start-up, so chats nobody opens move as well.
      if (pqMode() === 'on' && this.pqPublished && !this.pqPass && [...this.conversations.values()].some((c) => !c.left && !c.pq)) {
        this.pqPass = true;
        setTimeout(() => this.reconcileAll().catch(console.error), 5000);
      }
    }
  }

  // ---------- roles and suspension ----------
  /** My role, as the server counts it right now (a role needs a passkey on the account). */
  role: 'user' | 'moderator' | 'admin' = 'user';
  /** False until the server has said the role in this window. */
  roleKnown = false;
  /** This account is suspended by a moderator: until when (null: until lifted) and why. Nothing local is erased. */
  suspended: Suspension | null = null;

  /**
   * The server was brought back from a copy that is older than this sign-in, so it does not know this device. The
   * chats here stay readable; nothing can be sent or received until the person signs in again, which starts this
   * device anew (signInAgain).
   */
  restored = false;
  private startDevice: string | undefined;
  async signInAgain(): Promise<void> {
    await this.wipeAndReload();
  }
  private suspTimer?: ReturnType<typeof setInterval>;
  private noteSuspended(x: Suspension) {
    const was = this.suspended;
    this.suspended = { until: x.until, reason: x.reason };
    // Looks again now and then: a suspension ends by itself at its date, or when an admin lifts it.
    this.suspTimer ??= setInterval(() => this.checkSuspension().catch(() => {}), 60_000);
    if (!was) this.emit();
  }
  async checkSuspension(): Promise<void> {
    const me = await api('GET', '/me');
    if (me.suspended) return this.noteSuspended(me.suspended);
    if (this.suspended && typeof location !== 'undefined') location.reload(); // over: start again normally
  }
  async sendAppeal(text: string): Promise<void> { await api('POST', '/me/appeal', { text }); }
  /**
   * Reports a person to GateCape's moderators. `messageIds` are messages from the chat with them that I choose
   * to disclose: their text is sent readable. Nothing else of the chat leaves this device. `lines` are the same out
   * of the room of a game, which keeps none of them.
   */
  async report(userId: string, reason: string, note: string, messageIds: string[], media?: string, lines: { text: string; at: number; mine: boolean }[] = []): Promise<void> {
    const evidence: { text: string; at: number; mine: boolean }[] = lines.slice(0, 5).map((l) => ({ text: l.text.slice(0, 1000), at: l.at, mine: l.mine }));
    for (const id of messageIds.slice(0, 5)) {
      const m = await getMessage<Message>(id);
      if (m && (m.from === userId || m.mine) && typeof m.text === 'string' && m.text && !m.once) evidence.push({ text: m.text.slice(0, 1000), at: m.at, mine: m.mine });
    }
    await api('POST', '/reports', { target: userId, ...(media ? { media } : {}), reason, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}), ...(evidence.length ? { evidence } : {}) });
  }

  /** Re-reads /me, e.g. after this pending device was approved elsewhere. */
  async refreshMe(): Promise<void> {
    const me = await api('GET', '/me');
    const wasApproved = this.session?.approved;
    this.session = { ...this.session!, user: me.user, approved: me.device?.approved ?? false, linkCode: me.device?.linkCode, passkeyOffer: !!me.passkeyOffer && this.session!.passkeyOffer !== false };
    await kvSet('session', this.session);
    if (!wasApproved && this.session.approved) await this.afterDeviceReady();
    this.emit();
  }

  /** Approves a pending device of mine, from any approved device. */
  /** `copyHistory` is the owner's choice at this approval (no default). False: the new device gets the chat list, contacts and profile, but no old messages and no previews. */
  async approveDevice(deviceId: string, signatureKey: string, linkCode: string, copyHistory: boolean): Promise<void> {
    const idk = await kvGet<{ privateKey: CryptoKey; publicKey: Uint8Array }>('identity');
    let cert: Uint8Array;
    if (idk) cert = await signDeviceCert(idk.privateKey, this.session!.user.id, unb64(signatureKey));
    else {
      // Any approved device can approve: it vouches with its own key, and its own certificate goes along, so
      // everyone can follow the chain back to the identity key. The identity key itself is never copied.
      const myId = this.session!.deviceId!;
      const mine = (await this.directory([this.me!.id])).get(this.me!.id)?.devices.find((d) => d.id === myId);
      if (!mine) throw new Error('This device is not approved itself, so it cannot approve another one.');
      cert = makeChainCert(myId, this.mls!.signaturePublicKey, unb64(mine.cert), this.mls!.signDeviceCert(unb64(signatureKey)));
    }
    // A device that came in with a code has no passkey yet. Confirming with this device's passkey right before
    // the approval is what lets it save one of its own.
    if (this.pendingDevices.find((d) => d.id === deviceId)?.viaCode) await confirmWithPasskey();
    if (!this.qrLinking) this.approvedHere.add(deviceId);
    await api('POST', `/devices/${deviceId}/approve`, { cert: b64(cert), linkCode });
    this.linkUsedAt = 0;
    this.pendingDevices = this.pendingDevices.filter((d) => d.id !== deviceId);
    this.checkPendingDevices().catch(() => {});
    await kvSet('historyOld', copyHistory);
    await kvSet('historyFor', deviceId);
    this.setSyncNote(copyHistory ? 'Waiting for the new device to send chat history…' : 'Waiting for the new device to send your chat list…');
    this.sendHistory().catch(console.error);
  }

  /** New devices of mine waiting for approval; only filled on a device that can approve them. */
  pendingDevices: PendingDevice[] = [];

  /**
   * An identity reset that is waiting for its time. On a new browser (`mine`): the one this sign-in asked for.
   * On a device in use: someone signed in with the account and asked to replace all devices; it can be canceled.
   */
  resetPending: { pending: true; requestedAt: string; effectiveAt: string; mine: boolean } | null = null;

  async checkPendingReset(): Promise<void> {
    const r = await api<{ pending: boolean; requestedAt: string; effectiveAt: string; mine: boolean }>('GET', '/identity/reset');
    const was = this.resetPending;
    this.resetPending = r.pending ? (r as any) : null;
    if (this.resetPending && !was && this.session?.approved) notifyLocal('', undefined, 'Someone asked to reset your GateCape account. Open GateCape to check.', 'capetown-reset');
    if (!!was !== !!this.resetPending) this.emit();
  }

  async cancelReset(): Promise<void> {
    await api('DELETE', '/identity/reset');
    this.resetPending = null;
    this.emit();
  }

  async checkPendingDevices(): Promise<void> {
    this.checkPendingReset().catch(() => {});
    if (!this.session?.approved) return;
    const list = await api<PendingDevice[]>('GET', '/devices');
    this.noteAdded(list).catch(console.error);
    this.noteSignIns().catch(() => {});
    const pending = list.filter((d) => !d.approved);
    const known = new Set(this.pendingDevices.map((d) => d.id));
    const fresh = pending.filter((d) => !known.has(d.id));
    this.pendingDevices = pending;
    // The approval screen says the same from here on, so the notice about a used code has done its job.
    if (pending.some((d) => d.viaCode)) this.linkUsedAt = 0;
    if (fresh.length) notifyLocal('', undefined, `New sign-in on "${fresh[0].name}". Open GateCape to approve it.`, 'capetown-device');
    this.emit();
  }

  /** Devices that came into the account since this one last looked; shown until the person dismisses them. */
  /** When another device of the account last added or removed a way to sign in (ui/SignIns.tsx). */
  signInsChangedAt = 0;
  /** Ways to sign in that came into the account or left it since this device last looked; shown until dismissed. */
  signInNotices: { id: string; what: 'added' | 'removed'; label: string; at: string; /** A passkey that came with the recovery key. */ byKey?: boolean }[] = [];
  private knownSignIns: Record<string, string> | null = null;
  private signInsLoad?: Promise<void>;
  /**
   * Every approved device tells its owner about each change of the ways to sign in, also one made while it was
   * closed: it compares the list with the one it knew. The first look only remembers what is there. `own`: the
   * change was made right here (ui/SignIns.tsx), so there is nothing to tell this device.
   */
  async noteSignIns(list?: { id: string; kind: string; email: string; byKey?: boolean }[], own = false): Promise<void> {
    if (!this.config?.signIns || !this.session?.approved || this.me?.official) return;
    this.signInsLoad ??= (async () => {
      this.knownSignIns = (await kvGet<Record<string, string>>('knownSignIns')) ?? null;
      this.signInNotices = (await kvGet<typeof this.signInNotices>('signInNotices')) ?? [];
    })();
    await this.signInsLoad;
    if (!list) {
      const all = await api<{ signIns: { id: string; kind: string; email: string }[]; passkeys?: { id: string; name: string; byKey?: boolean }[]; recoveryKey?: boolean }>('GET', '/me/sign-ins');
      list = withPasskeys(all);
      const needs = all.recoveryKey === false;
      if (needs !== this.needsRecoveryKey) { this.needsRecoveryKey = needs; this.emit(); }
    }
    const now: Record<string, string> = {};
    for (const w of list) now[w.id] = `${({ google: 'Google', microsoft: 'Microsoft', orcid: 'ORCID', passkey: 'Passkey' } as Record<string, string>)[w.kind] ?? w.kind} ${w.email}`.trim();
    const before = this.knownSignIns;
    this.knownSignIns = now;
    if (before && !own) {
      const at = new Date().toISOString();
      const fresh = [
        ...Object.keys(now).filter((id) => !(id in before)).map((id) => ({ id, what: 'added' as const, label: now[id]!, at, ...(list!.find((w) => w.id === id)?.byKey ? { byKey: true } : {}) })),
        ...Object.keys(before).filter((id) => !(id in now)).map((id) => ({ id, what: 'removed' as const, label: before[id]!, at })),
      ];
      if (fresh.length) {
        // A way that was added and is gone again needs no "added" notice any more.
        this.signInNotices = [...this.signInNotices.filter((n) => !fresh.some((f) => f.id === n.id)), ...fresh];
        // The notice is stored before the list counts as known, so closing the app in between loses nothing.
        await kvSet('signInNotices', this.signInNotices);
        this.emit();
      }
    }
    if (!before || Object.keys(before).length !== list.length || list.some((w) => !(w.id in before))) await kvSet('knownSignIns', now);
  }
  async dismissSignIn(id: string): Promise<void> {
    this.signInNotices = this.signInNotices.filter((n) => n.id !== id);
    this.emit();
    await kvSet('signInNotices', this.signInNotices);
  }
  addedDevices: { id: string; name: string; at: string }[] = [];
  private knownDevices: Set<string> | null = null;
  private knownLoad?: Promise<void>;
  /** Approved right here by typing its code: nothing to tell this device about it. */
  private approvedHere = new Set<string>();
  /**
   * Every device tells its owner about each new one, however it got in: an approval by scan takes a second, so the
   * "New sign-in" window may never be seen. The first look only remembers what is there.
   */
  private async noteAdded(list: (PendingDevice & { createdAt?: string })[]): Promise<void> {
    this.knownLoad ??= (async () => {
      const known = await kvGet<string[]>('knownDevices');
      this.addedDevices = (await kvGet<typeof this.addedDevices>('addedDevices')) ?? [];
      this.knownDevices = known ? new Set(known) : null;
    })();
    await this.knownLoad;
    const inNow = list.filter((d) => d.approved), ids = new Set(inNow.map((d) => d.id));
    const before = this.knownDevices;
    const fresh = before ? inNow.filter((d) => !before.has(d.id) && !this.approvedHere.has(d.id) && d.id !== this.session?.deviceId) : [];
    this.knownDevices = ids;
    const kept = this.addedDevices.filter((d) => ids.has(d.id));
    const changed = fresh.length > 0 || kept.length !== this.addedDevices.length;
    this.addedDevices = [...kept, ...fresh.map((d) => ({ id: d.id, name: d.name, at: d.createdAt ?? new Date().toISOString() }))];
    // The notice is stored before the device counts as known, so closing the app in between loses nothing.
    if (changed) { await kvSet('addedDevices', this.addedDevices); this.emit(); }
    if (!before || before.size !== ids.size || [...ids].some((i) => !before.has(i))) await kvSet('knownDevices', [...ids]);
  }
  async dismissAdded(id: string): Promise<void> {
    this.addedDevices = this.addedDevices.filter((d) => d.id !== id);
    this.emit();
    await kvSet('addedDevices', this.addedDevices);
  }
  /** The person saw whose account this device joined. */
  async confirmJoined(): Promise<void> {
    this.session = { ...this.session!, joinedByQr: false };
    await kvSet('session', this.session);
    this.emit();
  }

  async denyDevice(deviceId: string): Promise<void> {
    await api('DELETE', `/devices/${deviceId}`);
    await this.checkPendingDevices();
  }

  hasIdentityKey(): Promise<boolean> {
    return kvGet('identity').then(Boolean);
  }

  // ---------- persistence ----------
  private async saveMls() {
    await secureSetBytes('mls', this.mls!.exportState() as Uint8Array<ArrayBuffer>);
  }
  private async saveConversations() {
    await secureSet('conversations', [...this.conversations.values()]);
  }
  private async saveContacts() {
    await secureSet('contacts', [...this.contacts.values()]);
  }

  // ---------- realtime ----------
  /** In the iPhone app: until when the connection is kept although nobody looks at the app (a push has just come). */
  private awakeUntil = 0;
  /** A call is running or ringing on this device (told by the main window). */
  callBusy = false;
  /** iOS stops an app that is out of sight without a word to the server, which would go on taking it for connected
   * and push nothing. So the iPhone app hangs up by itself when it is put away, unless there is a call. */
  private get asleep(): boolean {
    return !!nativeApp() && document.visibilityState !== 'visible' && !this.callBusy && Date.now() > this.awakeUntil;
  }
  private wakeByPush() {
    // iOS gives an app out of sight about half a minute; the connection must be closed before that is over.
    this.awakeUntil = Date.now() + 20_000;
    this.resume();
  }

  private connect() {
    if (this.ws || !this.session?.deviceId || this.asleep) return;
    this.status = 'connecting';
    const ws = new WebSocket(API_URL.replace(/^http/, 'ws') + '/ws');
    this.ws = ws;
    let ping: ReturnType<typeof setInterval>;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', token: this.session!.token }));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === 'ready') {
        this.status = 'online';
        this.wsRetry = 0;
        const beat = () => { if (ws.readyState === WebSocket.OPEN) ws.send(pingFrame()); };
        beat(); // screen time starts now, not with the first regular ping
        onUseChange(beat);
        ping = setInterval(beat, 25_000);
        this.emit();
        this.checkPendingDevices().catch(console.error);
        if (this.session?.approved) this.resolvePqMove().catch(console.error);
        // Pick up anything that arrived while we were disconnected (e.g. a call invite while iOS had the tab suspended).
        if (this.session?.approved) this.sync().then(() => this.flushOutbox()).then(() => { this.sendVault().catch(console.warn); this.sendCalendar().catch(console.warn); if (this.hasTasks()) this.sendTasks().catch(console.warn); this.sendTools().then(() => this.askTools()).catch(console.warn); /* A device approved here that did not get its chats and settings yet (this app was closed too soon) gets them now. */ this.sendHistory().then(() => this.serveNewDevices()).catch(console.error); this.serveJoins().catch(console.error); this.syncBusiness().catch(console.error); this.resumeJoins(); void this.takeHistory(); void this.stores().then((s) => s.diskChats.flush()).catch(console.warn); this.checkListings().catch(console.error); this.screenUnproven().catch(console.error); this.dropUploads(); sweepBig(bigConfig(this.config)).catch(console.warn); }).catch(console.error);
      } else if (m.t === 'inbox') {
        if (this.session?.approved) this.sync().catch(console.error);
      } else if (m.t === 'business') {
        // Something about a business I am in, or am invited to, changed.
        if (this.session?.approved) setTimeout(() => this.syncBusiness().catch(console.error), Math.random() * 1500);
      } else if (m.t === 'channel-join') {
        // Someone waits to be let into a public channel this device is in.
        if (this.session?.approved) this.serveJoins().catch(console.error);
      } else if (m.t === 'disk') {
        // Another device of mine changed the Disk: an open Disk window reads its list again.
        // Said as an event of the page: nothing of the Disk is loaded before the person opens it (lib/disk/changed.ts).
        try { globalThis.dispatchEvent?.(new Event('gatecape-disk')); } catch { /* no page here (the terminal) */ }
        // Files of chats that found no room may find some now.
        void this.stores().then(async (s) => { if (await s.diskChats.waiting()) s.diskChats.roomMade(); }).catch(console.warn);
      } else if (m.t === 'link-used') {
        this.linkUsedAt = Date.now();
        notifyLocal('', undefined, 'A sign-in code for this account was used just now. Open GateCape to check.', 'capetown-device');
        this.emit();
        this.checkPendingDevices().catch(console.error);
      } else if (m.t === 'signins-changed') {
        this.signInsChangedAt = Date.now();
        notifyLocal('', undefined, m.what === 'removed' ? 'A way to sign in was removed from your account. Open GateCape, Settings to check.' : 'A new way to sign in was added to your account. Open GateCape, Settings to check.', 'capetown-device');
        this.emit();
        this.noteSignIns().catch(console.error);
      } else if (m.t === 'devices-changed') {
        this.checkPendingDevices().catch(console.error);
        this.refreshMe()
          .then(async () => {
            if (!this.session?.approved) return;
            await this.topUpKeyPackages();
            await this.reconcileAll();
            await this.sendHistory();
            await this.serveNewDevices().catch(console.warn);
            await this.checkMembership(true).catch(() => {});
          })
          .catch(console.error);
      } else if (m.t === 'seek-picked' || m.t === 'seek-no') {
        this.onSeek?.(m);
      } else if (m.t === 'typing') {
        if (this.blocked.has(m.userId)) return;
        this.typing.set(this.homeOf(m.conversationId), { userId: m.userId, until: Date.now() + 4000 });
        this.emit();
      }
    };
    ws.onclose = (ev) => {
      clearInterval(ping);
      onUseChange(null);
      this.ws = null;
      this.status = 'offline';
      this.emit();
      if (ev.code === 4003) {
        // This device was removed from another device: same as finding it revoked at start-up.
        if (this.leaving) return;
        this.wipeAndReload().catch(console.error);
        return;
      }
      if (ev.code === 4004) { this.checkSuspension().catch(() => {}); return; } // suspended: no reconnecting
      if (ev.code === 4001 || !this.session) return;
      // The server came back from a copy that does not know this sign-in: the bar says so, and one try every five
      // minutes is enough to notice if that ever changes.
      if (ev.code === 4005 && !this.restored) { this.restored = true; this.emit(); }
      const delay = this.restored ? 300_000 : Math.min(30_000, 1000 * 2 ** this.wsRetry++);
      setTimeout(() => this.connect(), delay);
    };
  }

  // ---------- key packages and directory ----------
  private async topUpKeyPackages() {
    const { count } = await api('GET', '/key-packages/count');
    if (count < KEY_PACKAGE_LOW) {
      await this.lock.run(async () => {
        const kps = this.mls!.keyPackages(KEY_PACKAGE_TARGET - count) as Uint8Array[];
        await this.saveMls(); // private keys for these key packages must survive a reload
        await api('POST', '/key-packages', { packages: kps.map((k) => b64(k)) });
      });
    }
    // Post-quantum key packages, kept apart on the server. Only a server that says it keeps them apart gets any:
    // an older one would hand them to apps that cannot use them.
    if (pqMode() === 'off' || !this.config.pq) return;
    const pq = await api<{ count: number }>('GET', '/key-packages/count?suite=pq');
    if (pq.count >= PQ_KEY_PACKAGE_LOW) return;
    await this.lock.run(async () => {
      const kps = this.mls!.keyPackages(PQ_KEY_PACKAGE_TARGET - pq.count, true);
      await this.saveMls();
      // Remembered before the upload: from now on this device has to follow a chat that moves.
      this.pqPublished = true;
      await kvSet('pqPublished', true);
      await api('POST', '/key-packages', { packages: kps.map((k) => b64(k)), suite: 'pq' });
    });
  }

  /** Fetches users' devices and checks every device cert against the pinned identity key. */
  async directory(userIds: string[]): Promise<Map<string, { user: DirectoryUser; devices: DirectoryUser['devices'] }>> {
    const users = await api<DirectoryUser[]>('POST', '/users/devices', { userIds });
    const out = new Map<string, { user: DirectoryUser; devices: DirectoryUser['devices'] }>();
    let changed = false;
    for (const u of users) {
      if (!u.identityKey) continue;
      let c = this.contacts.get(u.id);
      if (!c) {
        c = { id: u.id, name: u.name, email: u.id === this.me?.id ? u.email : '', picture: u.picture, username: u.username, identityKey: u.identityKey, verified: u.id === this.me?.id, ...(u.fresh ? { fresh: true } : {}), ...(u.private ? { closed: true } : {}) };
        this.nameClosed(u, c);
        this.contacts.set(u.id, c);
        changed = true;
      } else {
        if (this.nameClosed(u, c)) changed = true;
        if (c.name !== u.name || c.picture !== u.picture) changed = true;
        c.name = u.name;
        c.picture = u.picture;
        if (!!c.fresh !== !!u.fresh) { changed = true; if (u.fresh) c.fresh = true; else delete c.fresh; }
        if (!!c.closed !== !!u.private) { changed = true; if (u.private) c.closed = true; else delete c.closed; }
        if (c.username !== u.username) changed = true;
        c.username = u.username;
        // Other people's emails are never kept or shown (only my own).
        const email = u.id === this.me?.id ? u.email : '';
        if (c.email !== email) {
          c.email = email;
          changed = true;
        }
        if (c.identityKey !== u.identityKey && c.changedKey !== u.identityKey) {
          // A new identity key (they started over after losing their devices, or someone is in the middle).
          // Only a contact whose safety number I verified stops here until I accept the new key. For everyone
          // else the chat goes on with the new key and a line in the chat says that it changed.
          if (this.keyIsStrict(c, u.identityKey)) c.changedKey = u.identityKey;
          else this.takeNewKey(c, u.identityKey);
          changed = true;
        } else if (c.changedKey && !this.keyIsStrict(c, c.changedKey)) {
          this.takeNewKey(c, c.changedKey); // held back by an older version of the app
          changed = true;
        }
      }
      const pinned = unb64(c.changedKey ? c.identityKey : u.identityKey);
      const devices: DirectoryUser['devices'] = [];
      if (!c.changedKey) {
        for (const d of u.devices) {
          if (await verifyDeviceChain(pinned, u.id, unb64(d.signatureKey), unb64(d.cert))) devices.push(d);
        }
      }
      out.set(u.id, { user: u, devices });
    }
    if (changed) {
      await this.saveContacts();
      this.emit();
    }
    return out;
  }

  /** Finds a user by email or @username. */
  async lookupUser(query: string): Promise<{ id: string; name: string; email: string; username?: string | null }> {
    const q = encodeURIComponent(query);
    // `email` too, so an API that predates usernames still answers email lookups.
    const byEmail = query.includes('@') && !query.startsWith('@');
    const u = await api<{ id: string; name: string; email: string; username?: string | null; private?: boolean }>('GET', `/users/lookup?q=${q}${byEmail ? `&email=${q}` : ''}`);
    // A private profile gives no name until its owner answers. I typed their email myself, so that is what I call them.
    if (byEmail && u.private) this.foundBy.set(u.id, query.trim().toLowerCase());
    return u;
  }
  private foundBy = new Map<string, string>();
  /** A friend's card named somebody whose profile is closed to me: that is what I call them until their own name arrives. */
  callBy(userId: string, name: string) {
    const n = name.trim();
    if (!n || n === 'GateCape user' || n.startsWith('@')) return;
    this.foundBy.set(userId, n);
    const c = this.contacts.get(userId);
    if (c?.closed && !c.alias && !c.foundBy) { c.alias = c.foundBy = n; this.emit(); }
  }
  /** My own name for somebody whose profile is closed to me: the email I found them by, until their name arrives. */
  private nameClosed(u: DirectoryUser, c: Contact): boolean {
    const typed = this.foundBy.get(u.id);
    if (u.private && typed && !c.alias && !c.foundBy) { c.alias = c.foundBy = typed; return true; }
    if (!u.private && c.foundBy) { if (c.alias === c.foundBy) delete c.alias; delete c.foundBy; return true; }
    return false;
  }

  async setPublic(isPublic: boolean): Promise<void> {
    await api('POST', '/me/public', { public: isPublic });
    await this.refreshMe();
    await this.publishPublicAvatar();
  }

  /** Public profile + photo visible to everyone: show my own photo in Browse (unencrypted, by that choice). */
  private async publishPublicAvatar() {
    // With no profile yet, or none that says anything of a photo, this device may be a new one that knows nothing of
    // the photo chosen before it: it must not tell the server that there is none. Past this the photo is my own word,
    // also when I removed it: the server gives the sign-in picture to nobody any more.
    if (!this.profile.v || (this.profile.open && !this.profile.avatar)) return;
    const show = !!this.me?.public && this.privacy.photo === 'everyone';
    await api('POST', '/me/public-avatar', { avatar: show ? this.profile.avatar : null, custom: true }).catch(console.warn);
  }

  async setUsername(username: string | null): Promise<void> {
    await api('POST', '/me/username', { username });
    await this.refreshMe();
    this.emit();
  }

  /**
   * Keys written into the build for an account (the official support account, set by lib/official.ts). A key
   * for such an account that is not in the list is never accepted, by itself or by a press.
   */
  pinnedKeys: (userId: string) => string[] | null = () => null;
  /**
   * Whether a new identity key must wait for the person instead of being taken: always for my own account (it
   * decides which devices are mine), for a contact I verified, and for a build-pinned account with an unknown key.
   */
  private keyIsStrict(c: Contact, key: string): boolean {
    if (c.id === this.me?.id || c.verified) return true;
    const pins = this.pinnedKeys(c.id);
    return !!pins && !pins.includes(key);
  }
  /** False for a build-pinned account whose new key is not in the build: only a new build can bring that key. */
  canAcceptKey(userId: string): boolean {
    const c = this.contacts.get(userId), pins = this.pinnedKeys(userId);
    return !!c?.changedKey && (!pins || pins.includes(c.changedKey));
  }

  /** A contact I never verified has a new identity key: go on with it, and say so in every chat we share. */
  private takeNewKey(c: Contact, key: string) {
    c.identityKey = key;
    c.changedKey = undefined;
    c.verified = false;
    c.keyChangedAt = Date.now();
    for (const conv of this.conversations.values()) {
      if (conv.hidden || conv.left || conv.into || !conv.userIds.includes(c.id)) continue;
      this.noteLocally(conv.id, `${this.nameOf(c.id)}'s security key changed. If you did not expect that, compare the safety number in their profile.`).catch(console.error);
    }
  }

  /** User accepts a contact's new identity key (after a reset). Clears verification. */
  async acceptKeyChange(userId: string) {
    const c = this.contacts.get(userId);
    if (!c?.changedKey || !this.canAcceptKey(userId)) return;
    c.identityKey = c.changedKey;
    c.changedKey = undefined;
    c.verified = false;
    c.keyChangedAt = Date.now();
    await this.saveContacts();
    this.emit();
    this.reconcileAll().then(() => this.tidyTwins()).catch(console.error);
  }

  async setVerified(userId: string, verified: boolean) {
    const c = this.contacts.get(userId);
    if (!c) return;
    c.verified = verified;
    await this.saveContacts();
    this.emit();
  }

  // ---------- inbox sync ----------
  sync(): Promise<void> {
    return this.syncInbox().then(() => {
      this.adoptGooglePhoto().then(() => this.shareProfile()).catch(console.error);
      this.sharePq().catch(console.error);
    });
  }

  /**
   * False until everything that waited on the server while the app was closed has been read once. That raises no
   * notification at all, only the unread count: whoever has just opened the app sees it there.
   */
  private caughtUp = false;

  /** A notification about something that is not a message. When it is shown, or was missed, the chat gets a mark in the list. */
  private announce(c: Conversation, userId: string, body: string, group?: string) {
    if (!this.caughtUp || !inSight()) c.news = true;
    notifyLocal(this.nameOf(userId), group, body, undefined, undefined, c.id);
  }

  private syncInbox(): Promise<void> {
    return this.lock.run(async () => {
      const news: News[] = (collecting = []);
      let read = false;
      try { await this.drainInbox(); read = true; await this.joinTwins().catch((e) => console.warn('joining chats', e)); } finally { collecting = null; this.tellNews(news); if (read) this.caughtUp = true; }
    });
  }

  /** One notification for everything one look into the inbox brought, not one for each message. */
  private tellNews(news: News[]) {
    const ringing = news.filter((n) => n.call && [...this.conversations.values()].some(({ activeCall: a }) => a?.callId === n.call && Date.now() - a!.at < RING_MS));
    const rest = news.filter((n) => !n.call);
    if (this.caughtUp && rest.length === 1) notifyLocal(rest[0].from, rest[0].group, rest[0].body);
    else if (this.caughtUp && rest.length) notifyLocal('', undefined, `${rest.length} new messages`);
    if (this.caughtUp && rest.length && !isBackground && !isLocked() && document.visibilityState === 'visible') messageSound();
    // Last, so that a call is what stays on the screen. A call that ended while the app was away is only a missed one.
    for (const n of ringing) notifyLocal(n.from, n.group, n.body);
  }

  private async drainInbox() {
    for (;;) {
      const items = await api<InboxItem[]>('GET', `/inbox?after=${this.cursor}`);
      if (!items.length) break;
      for (const it of items) await this.processItem(it);
      this.cursor = items[items.length - 1].id;
      await this.saveMls();
      await this.saveConversations();
      await kvSet('cursor', this.cursor);
      await api('POST', '/inbox/ack', { upTo: this.cursor });
      this.emit();
      if (items.length < 500) break;
    }
  }

  private async processItem(it: InboxItem) {
    const mls = this.mls!;
    const payload = unb64(it.payload);
    try {
      if (it.kind === 'welcome') {
        if (mls.hasGroup(it.conversationId)) {
          if (!this.conversations.get(it.conversationId)?.outside) { await this.joinSuccessor(it, payload); return; }
        }
        const have = this.conversations.get(it.conversationId);
        if (have?.outside) {
          // Kept until one of my own devices confirms which group it added this device to.
          this.heldWelcomes.set(have.id, { payload: it.payload, epoch: it.epoch });
          await this.joinAgain(have.id);
          return;
        }
        const gid = mls.join(payload);
        if (gid !== it.conversationId && !(isSuccessorOf(gid, it.conversationId) && mls.raw.isPq(gid))) {
          // Filed under a chat it does not belong to. A chat's group is named after the chat.
          mls.raw.deleteGroup(gid);
          return;
        }
        this.groupHint.set(it.conversationId, gid);
        try {
          if (have) this.setGroup(have, gid, it.epoch);
          const conv = await this.ensureConversation(it.conversationId, !!have);
          this.setGroup(conv, gid, it.epoch);
          // A public channel I asked to join: whoever in it let me in, it is the channel I chose, not a request.
          // Asked within the last day, for exactly this channel, and used once.
          const pending = this.pendingJoins.get(it.conversationId);
          const asked = pending && Date.now() - pending.at < JOIN_ASK_MS && conv.isChannel ? pending : undefined;
          if (!have && !asked) this.screenNewConversation(conv, it.senderDevice);
          // Taken out by a commit earlier and added again now: the chat is back. A chat I left myself stays left,
          // unless I asked to join it again.
          if (conv.left && (conv.evicted || asked)) { conv.left = false; conv.evicted = undefined; }
          else if (conv.left && conv.kind === 'direct' && !conv.hidden && !conv.saved) await this.writtenAgain(conv, it.senderDevice);
          if (!have || asked) { conv.joinedAt = Date.now(); conv.recapped = false; }
          if (asked) {
            // The name from the catalogue, until the channel's own (sent by those who run it) arrives.
            if (!conv.title) conv.title = asked.title.slice(0, 100);
            conv.request = false;
            conv.askedJoin = it.senderDevice ?? '';
            setTimeout(() => this.screenUnproven().catch(() => {}), JOIN_PROOF_MS + 1000);
          }
          if (pending) {
            this.pendingJoins.delete(it.conversationId);
            await kvSet('channelJoins', [...this.pendingJoins]);
          }
          await this.saveConversations();
        } finally {
          this.groupHint.delete(it.conversationId);
        }
        this.notifyEpoch(it.conversationId);
        return;
      }
      if (!mls.hasGroup(it.conversationId)) return;
      const gid = MlsClient.groupIdOf(payload);
      if (gid !== mls.groupId(it.conversationId)) {
        // Not the chat's current group. From an earlier group of this chat it is a message whose sender had not yet
        // heard that the chat moved: still read it, but only a message (an old group never changes again), and only
        // from a device that is in the chat now: someone removed since the move is still in the old group.
        // Anything else (such as the commit that created a group this device joins through its Welcome) is dropped.
        if (!this.conversations.get(it.conversationId)?.oldGroups?.some((g) => g.id === gid) || !mls.raw.hasGroup(gid)) return;
        const old = mls.processApplicationOnly(payload);
        if (old.kind !== 'application' || !old.data || !old.sender || !old.signatureKey) return;
        const current = (mls.members(it.conversationId) as Member[]).some((m) => m.identity === old.sender && equal(m.signatureKey, old.signatureKey!));
        if (current) await this.applyWire(it.conversationId, old.sender, JSON.parse(dec.decode(unpad(old.data))), it.at);
        return;
      }
      const before = (mls.members(it.conversationId) as Member[]).map((m) => m.identity);
      const r = mls.process(payload) as ProcessResult;
      if (r.kind === 'commit' && !r.removed) {
        // Someone left the chat: they must not reach it through an earlier group either.
        const after = new Set((mls.members(it.conversationId) as Member[]).map((m) => m.identity));
        const c = this.conversations.get(it.conversationId);
        if (c?.oldGroups && before.some((i) => !after.has(i))) this.dropOldGroups(c);
      }
      if (r.kind === 'commit') {
        if (r.removed) {
          mls.deleteGroup(it.conversationId);
          const c = this.conversations.get(it.conversationId);
          if (c) this.dropOldGroups(c);
          if (c) { c.left = true; c.evicted = true; }
          const by = parseIdentity(r.sender).userId;
          if (!c?.into) await putMessage({
            id: `removed-${it.id}`, conv: it.conversationId, at: Date.parse(it.at), from: by, fromDevice: parseIdentity(r.sender).deviceId,
            type: 'system', text: by === this.me!.id ? 'This device was removed from the chat by your other device.' : `${this.nameOf(by)} removed this device from the chat.`,
            reactions: {}, readBy: [], mine: false,
          } satisfies Message);
        } else {
          const cc = await this.ensureConversation(it.conversationId, true);
          {
            const had = new Set(before), epochNow = mls.epoch(it.conversationId);
            for (const m of mls.members(it.conversationId) as Member[]) if (!had.has(m.identity)) this.lastAdded.set(`${it.conversationId}:${parseIdentity(m.identity).userId}`, epochNow);
          }
          // Someone was added to a channel: those who run it send the current list, so that a stale one passed on
          // by whoever added them does not stand.
          if (cc.isChannel && cc.channel && this.canPost(cc)) {
            const had = new Set(before), hadUsers = new Set(before.map((i) => parseIdentity(i).userId));
            const fresh = (mls.members(it.conversationId) as Member[]).filter((m) => !had.has(m.identity));
            if (fresh.length) this.relayCharterSoon(it.conversationId);
            // In a public channel people who just came in are given its name, picture and latest posts.
            this.recapSoon(it.conversationId, [...new Set(fresh.map((m) => parseIdentity(m.identity).userId))].filter((u) => !hadUsers.has(u)));
          }
        }
        this.notifyEpoch(it.conversationId);
      } else if (r.kind === 'application' && r.data) {
        await this.applyWire(it.conversationId, r.sender, JSON.parse(dec.decode(unpad(r.data))), it.at);
      }
    } catch (e) {
      // The same message a second time: it was read and stored, and the app was closed or reloaded before the server
      // heard that it had arrived. The key for it is used up, as it should be; there is nothing to do and nothing wrong.
      if (it.kind === 'application' && /SecretReuseError/.test(String(e))) console.debug('inbox item', it.id, 'was already read');
      else console.warn('could not process inbox item', it.id, it.kind, e);
    }
  }

  /**
   * This device holds a chat's group although the server says it is not in the chat (it missed the commit that
   * took it out). The old group is dead: nothing can be sent with it and nothing arrives. A Welcome for such a
   * chat is not proof of anything by itself: the server stores key packages of every device and could build a group
   * of its own under the chat's id. So the Welcome is kept aside until one of my own devices, through the group of
   * my devices (which the server cannot write into), names the group it added this device to: a hash of a secret
   * only members of that group at that moment can compute. Only then does the new group replace the old one.
   * Without that word the chat stays as it is and keeps asking. Runs inside the inbox pass (the lock is held).
   */
  private heldWelcomes = new Map<string, { payload: string; epoch: number | null }>();
  private rejoinProofs = new Map<string, string[]>();
  private async rejoinProof(convId: string, identity: string): Promise<string> {
    return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(this.mls!.exportSecret(convId, 'capetown-rejoin', enc.encode(identity), 32)))));
  }
  private async joinAgain(convId: string) {
    const mls = this.mls!;
    const c = this.conversations.get(convId), held = this.heldWelcomes.get(convId), proofs = this.rejoinProofs.get(convId);
    if (!c || !c.outside || !held || !proofs?.length) return;
    this.heldWelcomes.delete(convId);
    this.rejoinProofs.delete(convId);
    if (mls.hasGroup(c.id)) mls.raw.deleteGroup(mls.groupId(c.id));
    this.dropOldGroups(c, true);
    c.group = undefined;
    let gid = '';
    try { gid = mls.raw.join(unb64(held.payload)); } catch (e) { console.warn('could not join again', c.id, e); }
    let ok = false;
    if (gid) {
      this.groupHint.set(c.id, gid);
      try {
        const right = gid === c.id || (isSuccessorOf(gid, c.id) && mls.raw.isPq(gid));
        ok = right && proofs.includes(await this.rejoinProof(c.id, this.myIdentity));
        if (ok) { this.setGroup(c, gid, held.epoch); await this.ensureConversation(c.id, true); }
        else { console.warn('refused a new group for chat', c.id); mls.raw.deleteGroup(gid); }
      } finally { this.groupHint.delete(c.id); }
    }
    await this.saveMls();
    if (!ok) { this.outsideAsked.delete(c.id); this.outsideAsked.delete(`${c.id}|dead`); await this.saveConversations(); this.emit(); return; }
    c.outside = undefined; c.left = false; c.evicted = undefined;
    this.outsideAsked.delete(c.id); this.outsideAsked.delete(`${c.id}|dead`);
    await this.saveConversations();
    await this.noteLocally(c.id, 'This device was added to the chat again. Messages sent while it was out are not here.').catch(() => {});
    this.notifyEpoch(c.id);
    this.emit();
  }

  /** Is this a chat the device shows but cannot use yet (no group here, or the server says it is not in it)? */
  isOutside(c: Conversation | undefined): boolean {
    return !!c && !c.left && !!this.mls && (!!c.outside || !this.mls.hasGroup(c.id));
  }
  static readonly OUTSIDE_TEXT = 'This device is not in this chat yet. GateCape is adding it: open the app on another of your devices, or wait until someone in the chat is online, then try again.';
  private outsideAsked = new Map<string, number>();
  private membershipAt = 0;
  /**
   * Compares the chats shown here with the chats the server delivers to this device, and asks my other devices to
   * add this one where it is missing. Chats that only others can repair come back when one of them is online
   * (their app adds missing devices of people in the chat).
   */
  async checkMembership(force = false): Promise<void> {
    if (!this.session?.approved || !this.mls || (!force && Date.now() - this.membershipAt < 10 * 60_000)) return;
    this.membershipAt = Date.now();
    const list = await api<{ id: string }[]>('GET', '/conversations');
    const mine = new Set(list.map((x) => x.id));
    let changed = false;
    const ask: string[] = [], dead: string[] = [];
    for (const c of this.conversations.values()) {
      if (c.left) continue;
      // Only ever set here, and only where a group is at stake; joinAgain alone clears it.
      if (!mine.has(c.id) && this.mls.hasGroup(c.id) && !c.outside && !c.hidden) { c.outside = true; changed = true; }
      if (!this.isOutside(c)) { this.askedTimes.delete(c.id); continue; }
      ask.push(c.id);
      // "Dead": this device holds a group the server refuses, so a place it still has in the group is a leftover
      // to clear away first. A chat without a group here is most likely on its way (a new device is being added,
      // its Welcome has not arrived): nothing may be taken out for that, unless nothing has come after two requests.
      if (c.outside || (this.askedTimes.get(c.id) ?? 0) >= 2) dead.push(c.id);
    }
    if (changed) { await this.saveConversations(); this.emit(); }
    await this.askBackIn(ask, dead);
  }
  private askedTimes = new Map<string, number>();
  private async askBackIn(ids: string[], dead: string[]) {
    const self = this.ownDevicesGroup();
    if (!self || self.outside) return;
    // One request per chat in ten minutes; a chat that has turned out dead since may ask once more at once.
    const key = (id: string) => (dead.includes(id) ? `${id}|dead` : id);
    const due = ids.filter((id) => id !== self.id && Date.now() - (this.outsideAsked.get(key(id)) ?? 0) > 10 * 60_000);
    if (!due.length) return;
    for (const id of due) { this.outsideAsked.set(key(id), Date.now()); this.askedTimes.set(id, (this.askedTimes.get(id) ?? 0) + 1); }
    for (let i = 0; i < due.length; i += 200) {
      const part = due.slice(i, i + 200);
      await this.sendWire(self.id, { t: 'rejoin', convs: part, dead: part.filter((id) => dead.includes(id)) }, true).catch((e) => console.warn('rejoin request', e));
    }
  }
  /** The server answered "not a member" for this chat. */
  private markOutside(convId: string) {
    const c = this.conversations.get(convId);
    if (!c || c.left || c.hidden) return;
    if (!c.outside && this.mls?.hasGroup(convId)) { c.outside = true; this.saveConversations().catch(() => {}); this.emit(); }
    if (this.mls?.hasGroup(convId)) this.askBackIn([convId], [convId]).catch(() => {});
    else this.checkMembership(true).catch(() => {}); // no group here: the server's list decides whether it is on its way
  }
  private helpedAt = new Map<string, number>();
  private async helpBackIn(identity: string, convs: string[], dead: Set<string>) {
    for (const id of convs) {
      const c = this.conversations.get(id);
      if (!c || c.left || c.outside || !this.mls!.hasGroup(id)) continue;
      const k = `${identity}|${id}|${dead.has(id)}`;
      if (Date.now() - (this.helpedAt.get(k) ?? 0) < 5 * 60_000) continue;
      this.helpedAt.set(k, Date.now());
      try {
        // Still listed in the group although the server dropped it from the chat: take the dead entry out first.
        const listed = (this.mls!.members(id) as Member[]).some((m) => m.identity === identity);
        if (listed && !dead.has(id)) continue; // already added; its Welcome is on the way
        if (listed) {
          await this.groupOps.run(() => this.commit(id, () => ((this.mls!.members(id) as Member[]).some((m) => m.identity === identity)
            ? { commit: this.mls!.removeMembers(id, [identity]), removeDevices: [parseIdentity(identity).deviceId] } : null)));
        }
        // Added and named in one step, so the name is for the very group the Welcome leads to.
        const proof = await this.groupOps.run(async () => {
          await this.addUsersInner(id, []);
          return (this.mls!.members(id) as Member[]).some((m) => m.identity === identity) ? this.rejoinProof(id, identity) : null;
        });
        const self = this.ownDevicesGroup();
        if (proof && self) await this.sendWire(self.id, { t: 'rejoined', conv: id, proof }, true);
      } catch (e) { console.warn('could not add my device back to', id, e); }
    }
  }
  /** Key packages ran out or the hourly limit was hit while adding devices: try the chat again later. */
  private addRetry = new Map<string, number>();
  private retryAddLater(convId: string) {
    const n = this.addRetry.get(convId) ?? 0;
    if (n >= 4) return;
    this.addRetry.set(convId, n + 1);
    setTimeout(() => { this.reconcile(convId).then(() => { if (this.addRetry.get(convId) === n + 1) this.addRetry.delete(convId); }).catch(() => {}); }, [2, 10, 30, 61][n] * 60_000);
  }

  /** Records which group a chat uses, from a Welcome that arrived at server epoch `serverEpoch`. */
  private setGroup(c: Conversation, gid: string, serverEpoch: number | null) {
    const raw = this.mls!.raw;
    c.group = gid === c.id ? undefined : gid;
    const base = (serverEpoch ?? 0) - raw.epoch(gid);
    c.epochBase = c.group && base > 0 ? base : undefined;
    c.pq = raw.isPq(gid) || undefined;
  }

  /**
   * A Welcome for a chat this device is already in: the chat is moving to a post-quantum group (see lib/pq.ts).
   * Accepted only as an upgrade (never to a classical group, never twice) and only if it holds exactly the devices
   * of the chat's current group, with the same signature keys. Without that rule, whoever controls the server could
   * put a device of its own into an established chat this way, or a member could leave someone's device behind.
   */
  private async joinSuccessor(it: InboxItem, payload: Uint8Array) {
    const mls = this.mls!;
    const c = this.conversations.get(it.conversationId);
    // Only a device that has published post-quantum key packages can be asked to move.
    if (!c || !this.pqPublished) return;
    let gid: string;
    try {
      gid = mls.join(payload);
    } catch {
      return;
    }
    const now = mls.members(c.id) as Member[];
    const next = mls.raw.members(gid) as Member[];
    // The same devices exactly: none added, and none of anybody's devices left behind.
    const same = next.length === now.length && next.every((n) => now.some((m) => m.identity === n.identity && equal(m.signatureKey, n.signatureKey)));
    const ok = isSuccessorOf(gid, c.id) && mls.raw.isPq(gid) && !mls.isPq(c.id) && same;
    if (!ok) {
      console.warn('refused a second group for chat', c.id);
      mls.raw.deleteGroup(gid);
      return;
    }
    await this.switchGroup(c, gid, it.epoch ?? 0, Date.parse(it.at) || Date.now());
    await this.saveMoved();
  }

  /**
   * Stores a chat's new group. The chat record goes first: if the app is closed between the two writes, the chat
   * points at a group that is not stored yet, and the Welcome (not yet acknowledged) is simply read again. The other
   * order could leave a stored group that no chat points at, with its Welcome already used up.
   */
  private async saveMoved() {
    await this.saveConversations();
    await this.saveMls();
  }

  /**
   * Finishes a move that was submitted when the app was closed or lost the connection before the answer was
   * recorded. The server keeps the hash of the commit it accepted at each epoch: if the one at this move's epoch
   * is this device's own commit, the others are already in the new group and this device follows them. In every
   * other case (nothing accepted, or someone else's commit) the attempt is dropped. A server that lies about the
   * hash would have to find another commit with the same SHA-256.
   */
  private async resolvePqMove() {
    const pm = this.pqMove;
    if (!pm || !this.mls) return;
    const { hash } = await api<{ hash: string | null }>('GET', `/conversations/${pm.conv}/commits/${pm.serverEpoch}`).catch((e) => {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return { hash: null }; // no longer in the chat
      throw e;
    });
    await this.syncInbox();
    await this.lock.run(async () => {
      if (this.pqMove !== pm) return;
      const mls = this.mls!;
      const c = this.conversations.get(pm.conv);
      if (c?.group === pm.gid && mls.raw.hasGroup(pm.gid)) {
        // The chat record was stored, the group's last step was not.
        try { mls.raw.mergePending(pm.gid); } catch {}
      } else if (mls.raw.hasGroup(pm.gid)) {
        if (hash === pm.hash && c && !c.left && mls.hasGroup(c.id) && !mls.isPq(c.id)) {
          mls.raw.mergePending(pm.gid);
          await this.switchGroup(c, pm.gid, pm.serverEpoch + 1, Date.now());
        } else {
          mls.raw.deleteGroup(pm.gid);
        }
      }
      await this.saveMoved();
      this.pqMove = null;
      await kvSet('pqMove', null);
    });
    this.emit();
  }

  /** Points a chat at its new group. Its id, history, members and settings stay; the old group is kept for late messages. */
  private async switchGroup(c: Conversation, gid: string, serverEpoch: number, at: number) {
    c.oldGroups = [...(c.oldGroups ?? []), { id: this.mls!.groupId(c.id), until: Date.now() + OLD_GROUP_DAYS * 86_400_000 }];
    this.setGroup(c, gid, serverEpoch);
    c.lastUpdate = Date.now();
    c.sentSinceUpdate = 0;
    if (!c.hidden) {
      await putMessage({
        id: `pq-${c.id}`, conv: c.id, at, from: this.me!.id, fromDevice: this.session!.deviceId!, type: 'system',
        text: 'This chat now also uses post-quantum encryption: messages and calls recorded from here on stay private even from future quantum computers.',
        reactions: {}, readBy: [], mine: false,
      } satisfies Message);
    }
    await this.ensureConversation(c.id, true);
    this.notifyEpoch(c.id);
  }

  private dropOldGroups(c: Conversation, onlyExpired = false) {
    const raw = this.mls!.raw;
    const drop = (c.oldGroups ?? []).filter((g) => !onlyExpired || g.until < Date.now());
    for (const g of drop) if (raw.hasGroup(g.id)) raw.deleteGroup(g.id);
    const keep = (c.oldGroups ?? []).filter((g) => !drop.includes(g));
    c.oldGroups = keep.length ? keep : undefined;
  }

  /**
   * Moves a chat to a post-quantum group once every device in it is able. The new group is submitted through the
   * chat's commit route with the chat's current epoch, so of two members who try at once, and of a move and any
   * other membership change, the server accepts one; the other side drops its attempt and follows.
   */
  private async moveToPq(c: Conversation, dir: Map<string, { devices: DirectoryUser['devices'] }>) {
    const mls = this.mls!;
    if (pqMode() !== 'on' || !this.config.pq || !this.pqPublished || this.pqMove || c.left || c.request || c.isChannel || c.activeCall || mls.isPq(c.id)) return;
    if (!this.pqChosenBy(c.userIds)) return; // not everyone in the chat has turned it on
    if (Date.now() - (this.pqTried.get(c.id) ?? 0) < PQ_RETRY_MS) return;
    const members = mls.members(c.id) as Member[];
    const others = members.filter((m) => m.identity !== this.myIdentity);
    for (const m of others) {
      const { userId, deviceId } = parseIdentity(m.identity);
      if (this.contacts.get(userId)?.changedKey) return;
      const d = dir.get(userId)?.devices.find((x) => x.id === deviceId);
      // Every device must be certified and able. Until then the chat simply stays as it is.
      if (!d || !d.pq || !equal(unb64(d.signatureKey), m.signatureKey)) return;
    }
    this.pqTried.set(c.id, Date.now());
    const kps: Uint8Array[] = [];
    const deviceIds = others.map((m) => parseIdentity(m.identity).deviceId);
    if (others.length) {
      const claimed = await api<Record<string, string | null>>('POST', '/key-packages/claim', { deviceIds, suite: 'pq' });
      for (const m of others) {
        const kp = claimed[parseIdentity(m.identity).deviceId];
        if (!kp) return;
        const info = mls.inspectKeyPackage(unb64(kp));
        if (!info.pq || info.identity !== m.identity || !equal(info.signatureKey, m.signatureKey)) return;
        kps.push(unb64(kp));
      }
    }
    const list = (ms: Member[]) => ms.map((m) => m.identity).sort().join(',');
    const gid = successorId(c.id, uuid());
    const moved = await this.lock.run(async () => {
      // The inbox may have brought a change while the key packages were fetched.
      if (c.left || !mls.hasGroup(c.id) || mls.isPq(c.id) || list(mls.members(c.id) as Member[]) !== list(members)) return false;
      const serverEpoch = (c.epochBase ?? 0) + mls.epoch(c.id);
      mls.raw.createGroup(gid, true);
      let sent = false;
      try {
        if (kps.length) {
          const r = mls.raw.addMembers(gid, kps) as { commit: Uint8Array; welcome: Uint8Array };
          // Stored before it is sent: once the server takes it, the others are in the new group, and this device
          // must be able to follow them even if the app is closed before the answer arrives (see resolvePqMove).
          await this.saveMls();
          this.pqMove = { conv: c.id, gid, serverEpoch, hash: b64(new Uint8Array(await crypto.subtle.digest('SHA-256', r.commit as Uint8Array<ArrayBuffer>))) };
          await kvSet('pqMove', this.pqMove);
          sent = true;
          await api('POST', `/conversations/${c.id}/commit`, { epoch: serverEpoch, commit: b64(r.commit), welcome: b64(r.welcome), addDevices: deviceIds, removeDevices: [] });
          mls.raw.mergePending(gid);
        }
      } catch (e) {
        if (sent && !(e instanceof ApiError)) throw e; // no answer: it may have arrived; resolvePqMove finds out
        mls.raw.deleteGroup(gid);
        await this.saveMls();
        this.pqMove = null;
        await kvSet('pqMove', null);
        if (e instanceof ApiError && e.status === 409) return false; // the chat changed first; the next sync brings it
        throw e;
      }
      await this.switchGroup(c, gid, serverEpoch + (kps.length ? 1 : 0), Date.now());
      await this.saveMoved();
      this.pqMove = null;
      await kvSet('pqMove', null);
      return true;
    });
    if (moved) this.emit();
  }

  private notifyEpoch(convId: string) {
    for (const l of this.epochListeners) l(convId);
  }

  /** Creates or refreshes the local record of a conversation from server metadata + MLS members. */
  private async ensureConversation(id: string, refresh = false) {
    let c = this.conversations.get(id);
    if (c && !refresh) return c;
    const userIds = [...new Set((this.mls!.members(id) as Member[]).map((m) => parseIdentity(m.identity).userId))];
    if (!c) {
      const list = await api<{ id: string; kind: 'direct' | 'group'; channel?: boolean; guarded?: boolean; met?: boolean; biz?: Conversation['biz'] }[]>('GET', '/conversations');
      const meta = list.find((x) => x.id === id);
      c = { id, kind: meta?.kind ?? 'group', userIds, lastAt: Date.now(), unread: 0, lastUpdate: Date.now(), sentSinceUpdate: 0, ...(meta?.channel ? { isChannel: true } : {}), ...(meta?.channel && meta.guarded ? { guarded: true } : {}), ...(typeof meta?.met === 'boolean' ? { met: meta.met } : {}), ...(meta?.kind === 'group' && !meta.channel && meta.biz ? { biz: bizMark(meta.biz) } : {}) };
      this.conversations.set(id, c);
      await this.directory(this.peersOf(c, userIds)).catch(() => {});
    } else {
      const newUsers = this.peersOf(c, userIds).filter((u) => !this.contacts.has(u));
      c.userIds = userIds;
      if (newUsers.length) await this.directory(newUsers).catch(() => {});
    }
    return c;
  }

  private async applyWire(convId: string, senderIdentity: string, w: Wire, serverAt: string) {
    const { userId, deviceId } = parseIdentity(senderIdentity);
    const mine = userId === this.me!.id;
    const joined = this.conversations.get(convId);
    if (joined?.into) {
      // An older chat with the same person that was joined into another: what is said in it belongs there. Only a
      // goodbye is about this one chat alone, and the code of a call is about the group it runs in.
      if (!mine && userId !== joined.peer) return;
      if (w.t === 'leave' && mine) return; // its messages are not here any more
      if (w.t === 'call') { this.callGroups.set(w.callId, convId); if (this.callGroups.size > 200) this.callGroups.delete(this.callGroups.keys().next().value!); }
      if (w.t !== 'leave' && w.t !== 'sas') convId = this.homeOf(convId);
    }
    const c = this.conversations.get(convId) ?? (await this.ensureConversation(convId));
    if (senderIdentity !== this.myIdentity) this.sawServerTime(Date.parse(serverAt));
    // A channel: what a subscriber's device sends as a post, a change or a call is dropped here, on every device.
    if (c.isChannel && CHANNEL_POST_WIRES.has(w.t) && !this.canPost(c, userId)) return;
    // Someone I blocked: whatever they send in our chat ends here, unseen and unanswered. They are not told.
    if (!mine && c.kind === 'direct' && !c.hidden && this.blocked.has(userId)) return;
    if (!mine) void this.maybeOpened(userId);
    switch (w.t) {
      case 'text':
      case 'file':
      case 'call': {
        // Written by another device: a field of the wrong kind must not reach the screen, where it would stop the chat from opening.
        if (typeof w.id !== 'string' || typeof w.at !== 'number' || !Number.isFinite(w.at)) return;
        const words = w.t !== 'call' && typeof w.text === 'string' ? w.text : undefined;
        const answers = w.t !== 'call' && typeof w.replyTo === 'string' ? w.replyTo : undefined;
        const file = w.t === 'file' ? recapFile(w.file) : undefined;
        if (w.t === 'file' && !file) return;
        const callMode = w.t === 'call' ? this.callModeOf(w, userId, mine, Date.parse(serverAt)) : undefined;
        const msg: Message = {
          id: w.id, conv: convId, at: Math.min(w.at, Date.parse(serverAt) + 60_000), from: userId, fromDevice: deviceId,
          type: w.t, reactions: {}, readBy: [], mine,
          ...(w.t === 'text' ? { text: words ?? '', replyTo: answers, story: typeof w.story === 'string' ? w.story.slice(0, 200) : undefined, ...extras(w) } : {}),
          ...(w.t === 'file' ? { file, text: words, replyTo: answers, ...mediaNote(w), ...(!words && w.once !== true && stickerNote(w, file!) ? { mysticker: true as const } : {}) } : {}),
          ...(w.t === 'call' ? { call: { action: w.action, callId: w.callId, video: w.video, to: w.to, toCallId: w.toCallId, ...(callMode ? { mode: callMode } : {}) } } : {}),
        };
        if (await getMessage(msg.id)) return;
        // A game is between the two people of a 1:1 chat, and white is one of them.
        if (msg.game && (c.kind !== 'direct' || c.saved || c.hidden || c.userIds.length !== 2 || !c.userIds.includes(msg.game.white))) delete msg.game;
        if (msg.game && msg.game.prev !== undefined && Number.isFinite(w.at)) msg.game.t = w.at; else if (msg.game) delete msg.game.prev;
        // A challenge is for chats where everyone can answer: not my own notes, not a channel.
        if (msg.duel && (c.saved || c.hidden || c.isChannel)) delete msg.duel;
        // A task is given to people: not to oneself in Saved Messages, and not to the readers of a channel.
        if (msg.todo && (c.saved || c.hidden || c.isChannel)) delete msg.todo;
        if (msg.race && (c.saved || c.hidden || c.isChannel)) delete msg.race;
        // A photo's preview is kept only in the form our own app makes it, and never for a view-once file.
        if (msg.file && 'thumb' in msg.file && (w.t !== 'file' || w.once === true || !validThumb(msg.file.thumb))) { msg.file = { ...msg.file }; delete msg.file.thumb; }
        if ((w.t === 'text' || w.t === 'file') && typeof w.fwdFrom === 'string' && w.fwdFrom.trim()) msg.fwdFrom = w.fwdFrom.trim().slice(0, 80);
        if ((w.t === 'text' || w.t === 'file') && !c.saved && !c.hidden && !msg.sched && !msg.todo && !msg.game && !msg.duel && !msg.race) {
          // The sender's app took the time from the chat's timer. Without one in the message, this device applies the chat's.
          // A number outside the allowed range is pulled into it, so a huge one can't pass as "no timer".
          const ttl = typeof w.ttl === 'number' && Number.isFinite(w.ttl) && w.ttl > 0 ? Math.min(TIMER_MAX, Math.max(TIMER_MIN, Math.floor(w.ttl))) : c.timer?.secs;
          if (ttl) {
            // Counted from the sender's own time inside the encrypted message, and never from later than the server's
            // time: the server can make a message go sooner by lying about the time, but not keep it longer.
            msg.expires = Math.min(Date.parse(serverAt), w.at + 5 * 60_000) + ttl * 1000;
            if (msg.expires <= this.now()) return; // arrived after its time: never stored or shown
            c.nextExpiry = Math.min(c.nextExpiry ?? Infinity, msg.expires);
          }
        }
        if (mine && c.saved && (w.t === 'text' || w.t === 'file') && w.fwd && typeof w.fwd.conv === 'string' && typeof w.fwd.id === 'string') {
          msg.fwd = { conv: w.fwd.conv, id: w.fwd.id, from: String(w.fwd.from ?? '').slice(0, 80) };
        }
        if ((w.t === 'text' || w.t === 'file') && w.once === true) {
          msg.once = true;
          msg.onceKind = w.t === 'text' ? 'message' : w.file.mime?.startsWith('image/') ? 'photo' : w.file.mime?.startsWith('video/') ? 'video' : 'file';
          if (mine) {
            // The sender keeps no copy of the content, on any of their devices.
            msg.onceFile = w.t === 'file' ? w.file.id : undefined;
            msg.openedBy = [];
            delete msg.text;
            delete msg.file;
          }
        }
        await putMessage(msg);
        if (msg.file && this.forDisk(msg)) this.toDisk([msg.id]);
        if (msg.sched) this.indexSched(c, msg);
        if (msg.todo) this.todoIds?.add(msg.id);
        if (msg.game) { await this.listGame(msg); await this.settleDoubles(msg); }
        // The first game card of somebody who came by my game invitation link: the chat needs no request.
        // A race card counts the same way: Buggies can be the game of an invitation link too.
        if ((msg.game || msg.race) && !mine && w.t === 'text' && c.kind === 'direct' && c.request && c.requestFrom === userId && (await this.useGameCode(msg.game ? w.game?.code : w.race?.code))) {
          await this.acceptRequest(c.id, true);
          await this.noteLocally(c.id, `${this.nameOf(userId)} joined through your game invitation. The chat was opened without a message request. They are not in your contacts unless you add them.`);
        }
        if ((msg.game || msg.race) && !mine) this.onGameCard?.(msg);
        if (msg.duel) await this.listDuel(msg);
        // The first message this device learns of: the chat's time until now was only when it appeared here, which
        // is later than a message written before that (the list then showed a time and a tick no message had).
        c.lastAt = c.lastMsgAt === undefined && !c.lastText ? msg.at : Math.max(c.lastAt, msg.at);
        c.lastMsgAt = Math.max(c.lastMsgAt ?? 0, msg.at);
        c.lastText = previewOf(msg, this.nameOf(userId));
        if (w.t !== 'call') {
          c.lastMine = mine;
          c.lastReadBy = [];
        }
        if (!mine && w.t !== 'call') c.unread++;
        if (w.t === 'call') {
          if (w.action === 'invite') this.knownCalls.add(w.callId);
          if (w.action === 'invite' && !mine && !this.mayCall(c, userId)) break; // privacy: don't ring
          c.activeCall = w.action === 'invite' ? { callId: w.callId, video: w.video, from: userId, at: ringStart(Date.parse(serverAt)), ...(callMode ? { mode: callMode } : {}), ...(joined?.into && joined.id !== convId ? { group: joined.id } : {}) } : c.activeCall?.callId === w.callId ? null : c.activeCall;
          if (w.action === 'move' && !mine && w.to && w.toCallId) {
            for (const l of this.callMoveListeners) l({ from: convId, callId: w.callId, to: w.to, toCallId: w.toCallId, video: w.video });
          }
        }
        if (!mine && c.request) {
          if (w.t !== 'call') notifyLocal(this.nameOf(userId), undefined, `Message request from ${this.nameOf(userId)}${this.contacts.get(userId)?.fresh ? ' (new account)' : ''}`, undefined, undefined, c.id);
        } else if (!mine && w.t !== 'call' && !c.archived) notifyLocal(this.nameOf(userId), c.kind === 'group' ? this.groupName(c) : undefined, undefined, undefined, undefined, c.id);
        if (!mine && w.t === 'call' && w.action === 'invite' && this.mayCall(c, userId)) notifyLocal(this.nameOf(userId), c.kind === 'group' ? this.groupName(c) : undefined, `Incoming ${w.video ? 'video' : 'voice'} call from ${this.nameOf(userId)}`, 'capetown', w.callId);
        break;
      }
      case 'edit': {
        // Only the author can edit, and only the text of a normal message or a caption.
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || m.from !== userId || m.once || m.voice || m.round || m.mysticker || m.loc || m.card || m.sched || m.todo || m.game || m.duel || m.race) return;
        if (m.type !== 'text' && m.type !== 'file') return;
        const text = typeof w.text === 'string' ? w.text.slice(0, 16_000) : '';
        if (m.type === 'text' && !text.trim()) return;
        if (m.edited && w.at <= m.edited) return;
        m.text = text || undefined;
        m.edited = Math.min(typeof w.at === 'number' ? w.at : Date.now(), Date.parse(serverAt) + 60_000);
        await putMessage(m);
        const pinned = c.pins?.find((x) => x.id === m.id);
        if (pinned) pinned.text = pinText(m);
        if (m.at >= c.lastAt) c.lastText = previewOf(m, this.nameOf(m.from));
        break;
      }
      case 'delete': {
        // Only the author can delete a message for everyone.
        let m = await getMessage<Message>(w.target);
        if (!m && typeof w.target === 'string' && w.target.length <= 64) {
          await this.noteTakenAway({ conv: convId, from: userId, id: w.target });
          m = await getMessage<Message>(w.target); // the import of old messages may have brought it just before the note
        }
        if (!m || m.conv !== convId || m.from !== userId) return;
        this.offDisk([m]);
        await this.dropMessage(m);
        break;
      }
      case 'unsend-all': {
        // "Delete chat for both": the other person in a chat for two takes back everything they sent here. Only the
        // sender's own messages go, exactly as if each had been deleted for everyone; what I wrote stays mine.
        if (mine || c.kind !== 'direct' || c.hidden || typeof w.upTo !== 'number') return;
        // Noted first: an import of old messages that runs now either sees the note or has already saved its message.
        await this.noteTakenAway({ conv: convId, from: userId, upTo: w.upTo });
        const back = (await listMessages<Message>(convId)).filter((m) => m.from === userId && m.at <= (w.upTo as number));
        this.offDisk(back);
        for (const m of back) await this.dropMessage(m);
        break;
      }
      case 'rejoin': {
        // Another device of mine knows these chats but is not in them: add it, the way every new device is added.
        if (!mine || !c.hidden || !Array.isArray(w.convs) || senderIdentity === this.myIdentity) return;
        const strs = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string').slice(0, 200) : []);
        this.helpBackIn(senderIdentity, strs(w.convs), new Set(strs(w.dead))).catch(console.error);
        return;
      }
      case 'rejoined': {
        // My other device added this one to a chat again and says which group that is (see joinAgain).
        if (!mine || !c.hidden || senderIdentity === this.myIdentity || typeof w.conv !== 'string' || typeof w.proof !== 'string' || w.proof.length > 64) return;
        this.rejoinProofs.set(w.conv, [...(this.rejoinProofs.get(w.conv) ?? []), w.proof].slice(-5));
        await this.joinAgain(w.conv);
        return;
      }
      case 'hide': {
        // "Delete for me" on my other device.
        if (!mine || !c.hidden || !Array.isArray(w.targets)) return;
        for (const id of w.targets.slice(0, 500)) {
          const m = typeof id === 'string' ? await getMessage<Message>(id) : undefined;
          if (m) await this.dropMessage(m);
        }
        break;
      }
      case 'pq': {
        if (typeof w.on !== 'boolean' || typeof w.v !== 'number' || w.v > Date.now() + 300_000) break;
        if (mine) {
          // My other device changed the choice: the newest one holds here too.
          if (w.v > this.pqChoice.v) await this.applyPqChoice({ on: w.on, v: w.v });
          break;
        }
        const ct = this.contacts.get(userId);
        if (!ct || w.v <= (ct.pq?.v ?? 0)) break;
        ct.pq = { on: w.on, v: w.v };
        await this.saveContacts();
        // They turned it on: a chat with them may be able to move now.
        if (w.on && this.pqChoice.on) setTimeout(() => this.reconcileAll().catch(console.error), 0);
        break;
      }
      case 'presence': {
        const ok = w.token === null || (typeof w.token === 'string' && w.token.length >= 16 && w.token.length <= 128);
        if (!ok) break;
        if (mine) {
          // My other device made a newer token: use the same one here.
          if (c.hidden && w.token && w.v > (this.presenceTok?.v ?? 0)) {
            this.presenceTok = { token: w.token, v: w.v };
            await secureSet('presence', this.presenceTok);
          }
          break;
        }
        const ct = this.contacts.get(userId);
        if (!ct) break;
        ct.presenceToken = w.token ?? undefined;
        // Without a token and marked "far": shown as "last seen a long time ago" (set in 1:1 chats only).
        ct.far = !w.token && w.far === true && c.kind === 'direct' ? true : undefined;
        if (!w.token) this.presence.delete(userId);
        await this.saveContacts();
        break;
      }
      case 'opened': {
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.once) return;
        if (mine) {
          if (m.mine) return;
          // Opened on my other device: it is gone here too.
          m.opened = true;
          delete m.text;
          delete m.file;
        } else if (m.mine && !m.openedBy?.includes(userId)) {
          m.openedBy = [...(m.openedBy ?? []), userId];
          const everyone = c.userIds.filter((u) => u !== this.me!.id).every((u) => m.openedBy!.includes(u));
          if (everyone && m.onceFile) api('DELETE', `/attachments/${m.onceFile}`).catch(() => {});
        } else return;
        await putMessage(m);
        break;
      }
      case 'reaction': {
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId) return;
        const list = new Set(m.reactions[w.emoji] ?? []);
        w.on ? list.add(userId) : list.delete(userId);
        m.reactions[w.emoji] = [...list];
        if (!list.size) delete m.reactions[w.emoji];
        await putMessage(m);
        break;
      }
      case 'read': {
        if (typeof w.name === 'string' && c.isChannel && this.canPost(c)) this.callBy(userId, w.name);
        // In a channel only the owner's and admins' devices keep who has viewed a post (and the server hands a
        // view to nobody else, see sendRead). A subscriber's app notes nothing about the others.
        const keeps = !c.isChannel || (this.canPost(c) && this.viewsCounted(c));
        const msgs = keeps ? await listMessages<Message>(convId) : [];
        const when = Date.parse(serverAt) || Date.now();
        for (const m of msgs) {
          if (m.from !== userId && m.at <= w.upTo && !m.readBy.includes(userId)) {
            m.readBy.push(userId);
            if (c.isChannel) m.readAt = { ...(m.readAt ?? {}), [userId]: when };
            await putMessage(m);
          }
        }
        if (mine) {
          // Read on another device of mine: what this look into the inbox brought before it is no news any more.
          c.unread = 0;
          c.news = undefined;
          if (collecting) collecting.splice(0, Infinity, ...collecting.filter((n) => n.call || n.conv !== c.id));
        }
        else if (keeps && c.lastMine && w.upTo >= (c.lastMsgAt ?? c.lastAt) && !c.lastReadBy?.includes(userId)) c.lastReadBy = [...(c.lastReadBy ?? []), userId];
        break;
      }
      case 'meta':
        c.title = w.title.slice(0, 100);
        this.listingSoon(c);
        break;
      case 'icon': {
        // Anyone in a group can set it, like the name; in a channel only those who post (the guard above).
        // The picture comes from another device and is not trusted: only our own small JPEG form is kept.
        if (c.kind !== 'group' || c.saved || c.hidden) return;
        if (w.icon !== null && !validIcon(w.icon)) return;
        if (typeof w.v !== 'number' || !Number.isFinite(w.v) || w.v <= 0) return;
        const v = Math.min(w.v, Date.parse(serverAt) + ICON_AHEAD_MAX);
        // The newer change wins, so every device ends with the same picture whatever order two changes arrive in.
        // That is also where a newcomer's copy of the current picture ends for those who have it.
        // Two changes in the same millisecond: every device picks the same one of the two.
        const have = c.iconV ?? 0;
        if (!(v > have || (v === have && (w.icon ?? '') > (c.icon ?? '')))) return;
        c.icon = w.icon;
        c.iconV = v;
        this.listingSoon(c);
        break;
      }
      case 'loc': {
        // A newer position for a live location, or its end. Only from its author, only while it runs; only the
        // newest position is kept, never a trail.
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || m.from !== userId || !m.loc?.live || m.loc.live.ended) return;
        const now = Math.min(Date.parse(serverAt), Date.now());
        if (w.stop === true || now > m.loc.live.until) {
          m.loc.live.ended = true;
          if (this.liveShares.has(m.id)) this.dropLive(m.id); // stopped from another of my devices
        } else {
          if (typeof w.lat !== 'number' || typeof w.lon !== 'number' || Math.abs(w.lat) > 90 || Math.abs(w.lon) > 180) return;
          const at = Math.min(typeof w.at === 'number' && Number.isFinite(w.at) ? w.at : now, Date.parse(serverAt) + 60_000);
          if (at <= m.loc.live.at) return;
          m.loc = { lat: w.lat, lon: w.lon, acc: typeof w.acc === 'number' && w.acc >= 0 ? Math.round(w.acc) : undefined, live: { ...m.loc.live, at } };
        }
        await putMessage(m);
        this.emit();
        return;
      }
      case 'move': {
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.game) return;
        // When the move was made: the mover's clock, but never later than a minute after the server had it.
        const sAt = Date.parse(serverAt), at = typeof w.at === 'number' && Number.isFinite(w.at) ? Math.min(w.at, sAt + 60_000) : sAt;
        if (!this.applyGameStep(m, c, userId, w, at)) return;
        await putMessage(m);
        if (mine) c.news = undefined; // answered on another device of mine
        else if (!c.archived) this.announce(c, userId, m.game.over ? `${gameName(m.game.kind)}: the game is over` : w.mv ? `${gameName(m.game.kind)}: ${toMove(m.game, c.userIds.find((u) => u !== m.game!.white) ?? '') === userId ? 'you have no move, they go again' : 'your move'}` : `${gameName(m.game.kind)}: ${w.act === 'offer' ? 'a draw is offered' : 'news in your game'}`);
        this.emit();
        return;
      }
      case 'score': {
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.duel) return;
        if (!this.applyScore(m, c, userId, w, Date.parse(serverAt))) return;
        this.dropProgress(m.id, userId);
        await putMessage(m);
        // News only for those who take part: who sent the challenge, and who has played it.
        const me = this.me!.id;
        if (!mine && !c.archived && (m.from === me || m.duel.scores[me])) this.announce(c, userId, `${duelName(m.duel.game)} challenge: ${resultText(m.duel.game, m.duel.scores[userId])}`);
        this.emit();
        return;
      }
      case 'seat': {
        // Who sent it is known from the chat's encryption, down to the device; the first word of a device counts.
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.race || !isTable(m.race.track) || typeof w.pk !== 'string' || !SEAT_KEY.test(w.pk)) return;
        const seats = (m.race.seats ??= {}), who = `${userId}:${deviceId}`;
        if (seats[who] || Object.keys(seats).length >= 60) return;
        seats[who] = w.pk;
        await putMessage(m);
        this.emit();
        return;
      }
      case 'raceres': {
        // The result of a race. Taken once per card, from a member who is among its drivers, and only when whole.
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.race || m.race.res) return;
        const rows = raceResultFrom(m.race.track)(w.rows, c.userIds, userId);
        if (!rows) return;
        m.race.res = rows; m.race.by = userId;
        await putMessage(m);
        this.emit();
        return;
      }
      case 'prog': {
        // Someone is playing a challenge right now. Kept in memory only, and only from a member who has no result yet.
        if (mine || c.saved || c.hidden || c.isChannel || !c.userIds.includes(userId)) return;
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.duel || m.duel.scores[userId]) return;
        const v = liveFrom(m.duel.game, w.v);
        if (v === undefined) return;
        const at = Math.min(Date.parse(serverAt), Date.now());
        if (!Number.isFinite(at) || Date.now() - at > 60_000) return; // old news (it waited on the server while this app was closed)
        const of = this.duelLive.get(m.id) ?? {};
        if (!of[userId] && Object.keys(of).length >= MAX_SCORES) return;
        this.duelLive.set(m.id, { ...of, [userId]: { v, at } });
        this.emit();
        return;
      }
      case 'timer': {
        // Anyone in the chat can set it (in a channel only those who post: the guard above). The last one wins.
        if (c.saved || c.hidden) return;
        const secs = w.secs === 0 ? 0 : validTtl(w.secs) ? w.secs : -1;
        if (secs < 0 || (c.timer?.secs ?? 0) === secs) return; // also what a newcomer's copy of the current value hits
        const at = Date.parse(serverAt);
        c.timer = secs ? { secs, by: userId, at } : undefined;
        const who = mine ? 'You' : this.nameOf(userId);
        await putMessage({
          id: `timer-${convId}-${at}-${userId.slice(0, 8)}`, conv: convId, at, from: userId, fromDevice: deviceId, type: 'system',
          text: secs ? `${who} set messages to disappear ${timerLabel(secs)} after they are sent.` : `${who} turned off disappearing messages.`,
          reactions: {}, readBy: [], mine: false,
        } satisfies Message);
        break;
      }
      case 'story':
      case 'story-del':
      case 'story-seen':
        await this.applyStoryWire(c, userId, w, serverAt);
        break;
      case 'hidden':
        if (mine && c.hidden && deviceId !== this.session?.deviceId && typeof w.v === 'number' && Number.isFinite(w.v) && w.v >= 0 && Array.isArray(w.ids)) {
          await this.takeHidden(w.v, w.ids, deviceId);
          const own = c.id, ask = w.ask === true;
          setTimeout(() => {
            if (ask) this.sendWire(own, { t: 'hidden', v: this.hiddenState.v, ids: [...this.storyHidden] }).catch(console.warn);
            this.shareGallery().catch(console.error);
          }, 0);
        }
        break;
      case 'gallery':
        // A contact's photos come over our 1:1 chat, my own from another device of mine. Loading happens outside the sync lock.
        if (typeof w.v !== 'number' || !Number.isFinite(w.v) || (w.file !== null && !validGalleryRef(w.file))) return;
        if (mine) { if (c.hidden) setTimeout(() => this.mergeOwnGallery(w.v, w.file, w.gone).catch((e) => console.warn('gallery', e)), 0); }
        else if (c.kind === 'direct' && !c.hidden) await this.applyGallery(userId, w.v, w.file);
        break;
      case 'pin': {
        // Anyone in the chat can pin (in a channel only those who post). The message must be one this device has.
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || m.type === 'system' || m.type === 'call' || m.once || (m.expires && w.on === true)) return;
        const rest = (c.pins ?? []).filter((x) => x.id !== m.id);
        if (w.on === true) {
          const at = Math.min(typeof w.at === 'number' ? w.at : Date.now(), Date.parse(serverAt) + 60_000);
          rest.push({ id: m.id, by: userId, at, text: pinText(m) });
        }
        c.pins = rest.length ? rest.slice(-PINS_MAX) : undefined;
        break;
      }
      case 'sched-change': {
        // Only the author can move or cancel a scheduled call. The newest change wins.
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || m.from !== userId || !m.sched || m.sched.cancelled) return;
        const at = Math.min(typeof w.at === 'number' ? w.at : Date.now(), Date.parse(serverAt) + 60_000);
        if (m.sched.changed && at <= m.sched.changed) return;
        if (w.cancel === true) m.sched.cancelled = true;
        else {
          const moved = validWhen(w.when) && w.when !== m.sched.when;
          if (validWhen(w.when)) m.sched.when = w.when;
          m.sched.mins = tidyMins(w.mins) ?? m.sched.mins;
          if (typeof w.video === 'boolean') m.sched.video = w.video;
          if (w.topic !== undefined) m.sched.topic = tidyTopic(w.topic);
          // A new time asks everyone again.
          if (moved) m.sched.rsvp = {};
        }
        m.sched.changed = at;
        await putMessage(m);
        this.indexSched(c, m);
        if (!mine && !c.archived && !c.request) this.announce(c, userId, m.sched.cancelled ? `${this.nameOf(userId)} cancelled a scheduled call` : `${this.nameOf(userId)} changed a scheduled call`, c.kind === 'group' ? c.title : undefined);
        break;
      }
      case 'sched-rsvp': {
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.sched || m.sched.cancelled || !c.userIds.includes(userId)) return;
        m.sched.rsvp = { ...m.sched.rsvp, [userId]: w.going === true };
        await putMessage(m);
        break;
      }
      case 'todo-done': {
        // Anyone who is in the chat may tick its task or open it again. The newest change wins.
        const m = await getMessage<Message>(w.target);
        if (!m || m.conv !== convId || !m.todo || !c.userIds.includes(userId) || c.isChannel || typeof w.done !== 'boolean') return;
        const at = Math.min(typeof w.at === 'number' && Number.isFinite(w.at) ? w.at : Date.now(), Date.parse(serverAt) + 60_000);
        if (m.todo.changed && at <= m.todo.changed) return;
        const was = !!m.todo.done;
        if (w.done) m.todo.done = { by: userId, at }; else delete m.todo.done;
        m.todo.changed = at;
        // Its author learns that it is done, without the notice saying what it was: once for each person and task,
        // so that ticking and unticking cannot make a phone buzz again and again, and never from a blocked person.
        const tell = !mine && w.done && !was && m.from === this.me?.id && !c.archived && !c.request && !this.withBlocked(c) && !m.todo.told?.includes(userId) && (m.todo.told?.length ?? 0) < 50;
        if (tell) m.todo.told = [...(m.todo.told ?? []), userId];
        await putMessage(m);
        if (tell) this.announce(c, userId, `${this.nameOf(userId)} finished a task`, c.kind === 'group' ? c.title : undefined);
        // The author's own task that this card was made from follows it (lib/tasks/store.ts).
        if (m.from === this.me?.id && this.hasTasks()) this.tasksStore().then((t) => t.followGiven(m.id, w.done, at)).catch(console.warn);
        break;
      }
      case 'channel': {
        // Anyone may pass the list on. It counts only if the channel's id was made from this owner (so nobody,
        // the server included, can name another owner) and a certified device of that owner signed it.
        if (typeof w.owner !== 'string' || typeof w.nonce !== 'string' || w.nonce.length > 64 || typeof w.v !== 'number' || !Number.isFinite(w.v)) return;
        if (c.channel && w.v <= c.channel.v) {
          // The current list passing by: note it, so a waiting answer of ours is not needed any more.
          if (w.v === c.channel.v) this.charterSeen.set(convId, Date.now());
          // An old list is going round (a replay, or a device that was away): answer with the current one.
          else if (!mine) this.relayCharterSoon(convId);
          return;
        }
        // Not dated ahead: otherwise a stolen owner device could sign a list the owner can never replace.
        if (w.v > Date.parse(serverAt) + 5 * 60_000) return;
        if ((await channelIdFor(w.owner, w.nonce)) !== convId) return;
        const admins = Array.isArray(w.admins) ? [...new Set(w.admins.filter((a): a is string => typeof a === 'string' && /^[0-9a-f-]{36}$/i.test(a) && a !== w.owner))].slice(0, 50) : [];
        const pub = typeof w.pub === 'number' && Number.isFinite(w.pub) && w.pub > 0 && w.pub <= w.v ? w.pub : undefined;
        const ch: Charter = { owner: w.owner, admins, v: w.v, by: String(w.by), sig: String(w.sig), nonce: w.nonce, ...(pub ? { pub } : {}) };
        if (!(await this.charterValid(convId, ch))) return;
        const before = c.channel;
        c.isChannel = true;
        c.channelOwner = ch.owner;
        c.channel = ch;
        // The owner opened or closed the channel: a line in the channel says so, on every device that was in it.
        if (before && !!before.pub !== !!ch.pub) await this.notePublic(c, ch);
        if (ch.pub) {
          c.guarded = true;
          setTimeout(() => this.serveJoins().catch(() => {}), 0);
        }
        // I came in by asking to join. That skipped the screen for invitations from strangers, which is right only
        // for a channel its owner really made public: anything else is treated as the invitation it is.
        if (c.askedJoin !== undefined) {
          const by = c.askedJoin;
          delete c.askedJoin;
          if (!ch.pub) this.screenNewConversation(c, by);
        }
        // Another device of mine that has not updated its app yet signed the list without "public" although the
        // catalogue still lists the channel: say it again.
        if (before?.pub && !ch.pub && mine && deviceId !== this.session?.deviceId && ch.owner === this.me!.id) setTimeout(() => this.healPublic(convId, before.pub!).catch(() => {}), 0);
        break;
      }
      case 'callstate':
      case 'callmove': {
        // Only from another device of mine, only in the group of my own devices (its members are my approved
        // devices), only fresh, only once, and only about a call this device knows. Nothing here answers, joins or
        // switches a microphone on: that takes a press on this device.
        if (!mine || !c.hidden || deviceId === this.session?.deviceId) return;
        if (typeof w.conv !== 'string' || typeof w.callId !== 'string' || typeof w.at !== 'number') return;
        // Fresh by this device's own clock against the sender's, inside the encrypted message: the server's time is not asked.
        if (Math.abs(Date.now() - w.at) > 90_000) return;
        const once = `${deviceId}|${w.t}|${w.t === 'callstate' ? w.state : w.step}|${w.callId}|${w.at}`;
        if (this.ownCallSeen.has(once)) return;
        this.ownCallSeen.add(once);
        if (this.ownCallSeen.size > 500) this.ownCallSeen = new Set([...this.ownCallSeen].slice(-250));
        const target = this.conversations.get(w.conv);
        if (!target || target.hidden || target.left || !(this.knownCalls.has(w.callId) || target.activeCall?.callId === w.callId)) return;
        const name = String(w.name ?? '').slice(0, 60) || 'another device';
        if (w.t === 'callstate') {
          if (!['answered', 'declined', 'active', 'ended'].includes(w.state)) return;
          if (w.state === 'declined') this.callsElsewhere.set(w.callId, 'declined');
          else if (w.state !== 'ended') this.callsElsewhere.set(w.callId, 'answered');
          if (w.state === 'answered' || w.state === 'active') this.ownCalls.set(w.callId, { conv: w.conv, callId: w.callId, device: deviceId, name, video: !!w.video, seen: Date.now() });
          else if (this.ownCalls.get(w.callId)?.device === deviceId) this.ownCalls.delete(w.callId);
          this.emit();
        } else {
          if (!['ask', 'take', 'released', 'refused'].includes(w.step)) return;
          if (w.step === 'ask' && w.to !== this.session?.deviceId) return;
          for (const l of this.callMoveStepListeners) l({ conv: w.conv, callId: w.callId, step: w.step, device: deviceId, name });
        }
        return;
      }
      case 'sas':
        // Call verification code exchange: handed to the running call, never stored.
        if (`${userId}:${deviceId}` !== this.myIdentity) for (const l of this.sasListeners) l(convId, `${userId}:${deviceId}`, w);
        break;
      case 'saved':
        // Only my own devices can mark a chat as Saved Messages, and only one that holds nobody else.
        if (mine && c.userIds.every((u) => u === this.me?.id)) c.saved = true;
        break;
      case 'contactphoto': {
        // My other device set or removed my own photo for a contact.
        const ct = typeof w.id === 'string' ? this.contacts.get(w.id) : undefined;
        if (!mine || !c.hidden || !ct || typeof w.v !== 'number' || w.v > Date.now() + 86_400_000 || w.v <= (ct.myPhotoV ?? 0)) return;
        if (w.photo !== null && !validOwnPhoto(w.photo)) return;
        ct.myPhoto = w.photo ?? undefined; ct.myPhotoV = w.v;
        await this.saveContacts();
        this.emit();
        return;
      }
      case 'joining': {
        // I asked to join a public channel on another device: here it is no stranger's invitation either.
        if (!mine || !c.hidden || typeof w.conv !== 'string' || !/^[0-9a-f-]{36}$/i.test(w.conv) || deviceId === this.session?.deviceId) return;
        const there = this.conversations.get(w.conv);
        if (there && !there.left) { if (there.request && there.isChannel) there.request = false; return; }
        if (this.pendingJoins.size < 20) this.pendingJoins.set(w.conv, { title: String(w.title ?? '').slice(0, 100), at: Date.now() });
        await kvSet('channelJoins', [...this.pendingJoins]);
        return;
      }
      case 'folders': {
        // My other device changed the folders. The newest version wins as a whole.
        // A version from far in the future (a device with a wrong clock) is not taken: nothing later could beat it.
        if (!mine || !c.hidden || typeof w.v !== 'number' || w.v > Date.now() + 86_400_000 || w.v <= ((await kvGet<number>('foldersV')) ?? 0)) return;
        this.folders = this.foldersHome(cleanFolders(w.list));
        await kvSet('foldersV', w.v); await kvSet('folders', this.folders);
        this.emit();
        return;
      }
      case 'vault': {
        // From another device of mine, over the hidden group and from nowhere else. It waits until the Vault is opened.
        if (!mine || !c.hidden || deviceId === this.session?.deviceId) return;
        try { if (await (await this.stores()).vault.receive(deviceId, w, Date.parse(serverAt) || Date.now())) this.sendVault(true).catch(console.warn); } catch (e) { console.warn('the vault of my other device was not kept', e); }
        return;
      }
      case 'calendar': {
        // From another device of mine, over the hidden group and from nowhere else.
        if (!mine || !c.hidden || deviceId === this.session?.deviceId) return;
        const got = await (await this.stores()).receiveCalendar(w);
        if (got.answer) this.sendCalendar(true).catch(console.warn);
        if (got.changed) { this.syncWakeups(); this.emit(); }
        return;
      }
      case 'tasks': {
        // From another device of mine, over the hidden group and from nowhere else.
        if (!mine || !c.hidden || deviceId === this.session?.deviceId) return;
        const got = await (await this.tasksStore()).receiveTasks(w);
        if (got.answer) this.sendTasks(true).catch(console.warn);
        if (got.changed) { this.syncWakeups(); this.emit(); }
        return;
      }
      case 'tools': {
        // The settings of the tools, from another device of mine, over the hidden group and from nowhere else.
        if (!mine || !c.hidden || deviceId === this.session?.deviceId) return;
        try {
          const got = await (await this.stores()).receiveTools(w);
          // Documents that device asked for, or the ones this device asks for now.
          // Not waited for: a message cannot be sent from inside the taking of another one.
          if (got.reply.length) this.toolsSending = this.toolsSending.then(async () => { for (const p of got.reply) await this.sendWire(c.id, p); }).catch(console.warn);
          if (got.answer) this.sendTools(true, got.answer === 'all').catch(console.warn);
        } catch (e) { console.warn('the settings of the tools from my other device were not taken', e); }
        return;
      }
      case 'gamecodes': {
        // My other device made a game invitation link, or one of its codes was used. The newest list wins.
        // Spent codes are another matter: they are added up from every device, whatever the version, and a
        // spent code never comes back with a list that did not know of it yet.
        if (!mine || !c.hidden) return;
        this.spentCodes = cleanSpentCodes([...this.spentCodes, ...(Array.isArray(w.spent) ? w.spent : [])]);
        await secureSet('gamecodes-spent', this.spentCodes);
        const newer = typeof w.v === 'number' && w.v <= Date.now() + 86_400_000 && w.v > ((await kvGet<number>('gameCodesV')) ?? 0);
        this.gameCodes = cleanGameCodes(newer ? w.list : this.gameCodes, this.spentCodes);
        if (newer) await kvSet('gameCodesV', w.v);
        await secureSet('gamecodes', this.gameCodes);
        return;
      }
      case 'partner': {
        if (!mine || !c.hidden || typeof w.user !== 'string' || w.user.length > 64) return;
        if (w.off === true) { this.partners.delete(w.user); return; }
        await this.allowPartner(w.user);
        // The game starts on that device: this one stops looking.
        this.onSeek?.({ t: 'seek-elsewhere' });
        return;
      }
      case 'archive': {
        // My other device archived or unarchived chats.
        if (!mine || !c.hidden || !Array.isArray(w.ids) || w.v <= ((await kvGet<number>('archiveV')) ?? 0)) return;
        await kvSet('archiveV', w.v);
        const ids = new Set(w.ids);
        for (const x of this.conversations.values()) x.archived = ids.has(x.id) || undefined;
        break;
      }
      case 'contacts':
        if (mine && c.hidden) setTimeout(() => this.applyContactSync(w).catch(console.error), 0);
        break;
      case 'history':
        c.hidden = true;
        if (mine && typeof w.for === 'string') await this.noteServed(w.for);
        if (mine && w.for === this.session?.deviceId) {
          // Import after the inbox pass, outside the sync lock. Kept until then: the app may be closed in between.
          if (w.file) { await secureSet('historyIn', w.file); setTimeout(() => void this.takeHistory(), 0); }
          // The group of my own devices is known from here on: what the others hold of the tools is asked for, should theirs not come.
          else setTimeout(() => { this.toolsAsked = 0; this.askTools().catch(console.warn); }, 20_000);
        }
        break;
      case 'profile': {
        const ct = this.contacts.get(userId);
        const okImage = w.avatar === null || (typeof w.avatar === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(w.avatar) && w.avatar.length < 200_000);
        if (mine && c.hidden && deviceId !== this.session?.deviceId && w.v < this.profile.v) {
          // That device did not know of my newer profile, and may have told people its own: mine goes out once more.
          // Where something was sent, "again" and not nothing: what is still to be taken back there must not be taken for never sent.
          for (const x of this.conversations.values()) if (x.hidden) x.profileSent = undefined; else if (/^\d+:(1|0b)/.test(x.profileSent ?? '')) x.profileSent = 'again';
          await this.saveConversations();
          setTimeout(() => this.shareProfile().catch(console.error), 0);
          break;
        }
        if (mine && c.hidden && okImage && w.v > this.profile.v) {
          // Set on my other device: use it here too.
          // An older app version on that device doesn't know about and status: keep mine then.
          this.profile = {
            avatar: w.avatar, v: w.v,
            about: w.about === undefined ? this.profile.about : cleanAbout(w.about),
            status: w.status === undefined ? this.profile.status : isOneEmoji(w.status) ? w.status : undefined,
            ...(w.birth === undefined ? { birth: this.profile.birth, birthShown: this.profile.birthShown } : isBirth(w.birth) ? { birth: w.birth, birthShown: w.birthShown === true } : {}),
            ...(w.open === true && !w.avatar ? { open: true } : {}),
          };
          await secureSet('profile', this.profile);
          this.emit();
          setTimeout(() => this.shareProfile().catch(console.error), 0); // what this device may still have to take back or pass on
          break;
        }
        // The date of birth goes by the version of their profile, not by when this was sent: neither a clock that is
        // ahead nor an old device may bring back a date they took back. Only in the chat of two; a group says nothing
        // of it. The same version counts again, since blocking and unblocking do not make a new one.
        if (!mine && ct && c.kind === 'direct' && w.birth !== undefined && typeof w.birthV === 'number' && w.birthV >= (ct.birthV ?? 0)) {
          ct.birth = isBirth(w.birth) ? w.birth : undefined;
          ct.birthV = w.birthV;
          await this.saveContacts();
        }
        if (mine || !ct || !okImage || !(w.v > (ct.avatarV ?? 0))) break;
        ct.avatar = w.avatar;
        ct.avatarV = w.v;
        if (w.about !== undefined) ct.about = cleanAbout(w.about);
        if (w.status !== undefined) ct.status = isOneEmoji(w.status) ? w.status : undefined;
        await this.saveContacts();
        break;
      }
      case 'recap': {
        // Only from those who run the channel (the guard above), only in a public channel.
        if (!c.isChannel || !c.channel?.pub || !Array.isArray(w.for)) return;
        const whom = w.for.filter((u): u is string => typeof u === 'string').slice(0, 100);
        for (const u of whom) this.recapSeen.set(`${convId}:${u}`, Date.now());
        // For me, once, and only soon after this device came in: not a way to rewrite a channel I have been reading.
        if (mine || !whom.includes(this.me!.id) || c.recapped || !c.joinedAt || Date.now() - c.joinedAt > 7 * 86_400_000) return;
        c.recapped = true;
        const ref = w.file;
        setTimeout(() => this.importRecap(convId, ref, userId).catch((e) => console.warn('channel recap', e)), 0);
        break;
      }
      case 'leave':
        // Any remaining member removes the leaver's devices; races resolve via epoch ordering.
        // In a channel those who run it do it; a subscriber's device steps in only if nobody has after a while.
        // Where only the owner and admins change the group, a subscriber's device leaves it to them.
        if (mine && c.kind === 'direct' && !c.hidden && !c.saved) {
          // I deleted this chat on another device of mine: its messages go here too, up to that moment.
          const until = Date.parse(serverAt) || Date.now();
          for (const m of await listMessages<Message>(convId)) if (m.at <= until) { await deleteMessage(m.id); if (m.file) fileDelete(m.file.id).catch(() => {}); }
          c.lastText = ''; c.pins = undefined; c.unread = 0; c.news = undefined;
        }
        if (!mine && !(c.guarded && !this.canPost(c))) {
          // A device that was away reads this late, perhaps after the person has come back (joined a public
          // channel again, or was invited again): then the old goodbye must not take them out a second time.
          const epochThen = this.mls!.hasGroup(convId) ? this.mls!.epoch(convId) : 0;
          if (c.kind === 'direct' && !c.hidden) { this.goodbyes.add(convId); c.peer = userId; }
          setTimeout(() => {
            if ((this.lastAdded.get(`${convId}:${userId}`) ?? -1) > epochThen) { this.goodbyes.delete(convId); return; }
            this.removeUser(convId, userId).then(() => this.goodbyes.delete(convId)).catch(() => {});
          }, c.isChannel && !this.canPost(c) ? 8000 + Math.random() * 30_000 : Math.random() * 2000);
        }
        break;
    }
  }

  // ---------- history transfer to a new device ----------
  /** Short status line about a history transfer, shown in the sidebar. */
  syncNote: string | null = null;
  private sendingHistory = false;
  /** A new device was approved here and does not have the chats yet: signing out now could lose them. */
  historyUnsent(): Promise<boolean> {
    return kvGet<string>('historyFor').then(Boolean);
  }

  private setSyncNote(note: string | null, clearAfterMs?: number) {
    this.syncNote = note;
    this.emit();
    if (note && clearAfterMs) setTimeout(() => this.syncNote === note && this.setSyncNote(null), clearAfterMs);
  }

  /**
   * Sends all chats, contacts and message history to a newly approved device of mine. The bundle is encrypted with
   * a fresh AES key and uploaded like an attachment; its key travels in an MLS message in a hidden group that
   * holds only my own devices, so the server never sees it in plaintext.
   */
  /** Devices of mine that are approved and not in the group of my own devices, with the time this device first saw that. */
  private lacking = new Map<string, number>();
  private lackingTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * A device of mine that was approved a while ago and still is not in the group of my own devices has nothing: the
   * device that approved it was put away, lost or erased before it sent anything. Then this one sends: the settings
   * of the apps, the Vault, the chat list. Never old messages: whether they were wanted was chosen on the device that approved it.
   * The approving device gets two minutes first, and a device that was removed is owed nothing any more.
   */
  private async serveNewDevices(): Promise<void> {
    if (!this.session?.approved || !this.me || this.sendingHistory) return;
    const WAIT = 120_000, NEW_MS = 14 * 86_400_000, myId = this.session.deviceId;
    const list = await api<{ id: string; approved: boolean; createdAt?: string }[]>('GET', '/devices').catch(() => null);
    if (!list) return;
    const others = list.filter((d) => d.approved && d.id !== myId).length;
    if (others !== this.othersApproved) { this.othersApproved = others; this.emit(); }
    const owed = await kvGet<string>('historyFor');
    if (owed && !list.some((d) => d.id === owed && d.approved)) { await kvSet('historyFor', null); this.emit(); }
    else if (owed) return;
    // Which devices were sent to is kept by every device that saw it (`history` in the group of my own devices). Being
    // in that group says nothing: any device adds a new one to it, also one that then sends nothing.
    let served = await kvGet<string[]>('historyServed');
    // The first time: what is there now counts as done, so that an update of the app sends nothing twice.
    if (!Array.isArray(served)) { await kvSet('historyServed', list.filter((d) => d.approved).map((d) => d.id)); return; }
    const done = new Set(served), inGroup = !!this.ownDevicesGroup();
    // Only a device that has the account's things sends them: the first device of the account, or one that is in the
    // group itself. And only to a device that is newer than this one, never the other way round.
    const made = (d: { createdAt?: string }) => Date.parse(d.createdAt ?? '') || 0, mine = list.find((d) => d.id === myId);
    const first = !!mine && list.filter((d) => d.approved).every((d) => made(d) >= made(mine));
    if (!mine || !(first || inGroup)) return;
    const now = Date.now(), out = list.filter((d) => d.approved && d.id !== myId && !done.has(d.id) && made(d) > made(mine) && now - made(d) < NEW_MS);
    for (const id of [...this.lacking.keys()]) if (!out.some((d) => d.id === id)) this.lacking.delete(id);
    for (const d of out) if (!this.lacking.has(d.id)) this.lacking.set(d.id, now);
    const due = out.find((d) => now - this.lacking.get(d.id)! >= WAIT);
    if (due) {
      this.lacking.delete(due.id);
      // The choice of old messages was made for another device, at an approval here. This one was approved elsewhere,
      // and what was chosen there is not known here: no old messages.
      await kvSet('historyOld', false);
      await kvSet('historyFor', due.id);
      await this.sendHistory();
    }
    clearTimeout(this.lackingTimer);
    if (this.lacking.size) this.lackingTimer = setTimeout(() => { this.serveNewDevices().catch(console.warn); }, WAIT + 5000);
  }

  private async sendHistory(): Promise<void> {
    const target = await kvGet<string>('historyFor');
    if (!target || this.sendingHistory || !this.session?.approved) return;
    this.sendingHistory = true;
    try {
      let self = [...this.conversations.values()].find((c) => c.hidden && !c.left && this.mls!.hasGroup(c.id));
      if (!self) {
        const id = await this.createConversation('group', []);
        self = this.conversations.get(id)!;
        self.hidden = true;
        await this.saveConversations();
      } else {
        await this.addUsers(self.id, []);
      }
      const members = (this.mls!.members(self.id) as Member[]).map((m) => m.identity);
      if (!members.includes(`${this.me!.id}:${target}`)) return; // its key packages aren't up yet; retried on the next device change
      this.setSyncNote('Sending chat history to your new device…');
      // First what is small: the Vault, the calendar, the tasks and the settings of all apps. The chats can be large, and
      // a phone that is put away while they are packed must not leave the new device without the rest.
      await this.sendWire(self.id, { t: 'history', for: target });
      await this.noteServed(target);
      await this.sendVault(true).catch(console.error);
      await this.sendCalendar(true).catch(console.error);
      if (this.hasTasks()) await this.sendTasks(true).catch(console.error);
      await this.sendTools(true).catch(console.error);
      const convs = [...this.conversations.values()].filter((c) => !c.hidden && !c.left && !c.into);
      // The owner chose at approval whether old messages go along. Without a recorded yes, none do.
      const old = (await kvGet<boolean>('historyOld')) === true;
      const messages: Message[] = [];
      // A view-once message is never copied: the new device gets the empty shell, as if it had been opened.
      if (old) for (const c of convs) messages.push(...(await listMessages<Message>(c.id)).filter((m) => !m.expires || m.expires > this.now()).map(withoutOnceContent));
      const bundle = {
        v: 1,
        // A request that I have not accepted is one on the new device too (it would else be told about me, and read, as if I had).
        conversations: convs.map(({ id, kind, title, userIds, lastAt, lastText, saved, archived, timer, icon, iconV, request, requestFrom }) => ({ id, kind, title, userIds, lastAt, lastText: old ? lastText : '', saved, archived, timer, icon, iconV, ...(request ? { request, requestFrom } : {}) })),
        contacts: [...this.contacts.values()],
        profile: this.profile,
        gallery: { v: this.gallery.v, file: this.gallery.file, list: this.gallery.list, gone: this.gallery.gone },
        hiddenFrom: { v: this.hiddenState.v, ids: [...this.storyHidden], sure: this.hiddenState.sure },
        galleries: [...this.galleries].map(([id, g]) => ({ id, v: g.v, file: g.file })),
        pq: this.pqChoice,
        messages,
      };
      const file = new File([JSON.stringify(bundle)], 'history.json', { type: 'application/json' });
      const ref = await encryptAndUpload(file, (p) => this.setSyncNote(`Sending chat history to your new device… ${Math.round(p * 100)}%`));
      await this.sendWire(self.id, { t: 'history', for: target, file: ref });
      await kvSet('historyFor', null);
      await this.syncContacts().catch(console.error);
      await this.syncFolders().catch(console.error);
      await this.syncGameCodes().catch(console.error);
      this.setSyncNote(old ? `Chat history sent to your new device (${convs.length} chats, ${messages.length} messages).` : `Chat list sent to your new device (${convs.length} chats, no old messages).`, 8000);
    } finally {
      this.sendingHistory = false;
    }
  }

  private takingHistory: Promise<void> | null = null;
  /** Imports what another device of mine sent when this one was added, also when the app was closed before the end. */
  private takeHistory(): Promise<void> {
    return this.takingHistory ??= (async () => {
      const ref = await secureGet<FileRef | null>('historyIn');
      if (!ref) return;
      let blob: Blob | undefined;
      try {
        this.setSyncNote('Importing chat history from your other device…');
        blob = await downloadAndDecrypt(ref, false);
        await this.importHistory(blob);
      } catch (e) {
        console.error(e);
        this.setSyncNote(`Could not import chat history: ${(e as Error).message}`);
        if (!blob && (e instanceof NetworkError || e instanceof TypeError)) return; // no connection: again at the next one
      }
      if ((await secureGet<FileRef | null>('historyIn'))?.id !== ref.id) return; // another one came meanwhile
      await secureSet('historyIn', null);
      this.takenAway = [];
      await secureSet('takenAway', this.takenAway);
    })().finally(() => { this.takingHistory = null; });
  }

  /**
   * What people took back before this device had it: one message (id), or all of theirs in a chat up to a time. The
   * old messages from my other device were packed earlier and may still hold them. Emptied after the import.
   */
  private takenAway: { conv: string; from: string; id?: string; upTo?: number }[] = [];
  private async noteTakenAway(n: { conv: string; from: string; id?: string; upTo?: number }): Promise<void> {
    this.takenAway = [...this.takenAway, n].slice(-2000);
    await secureSet('takenAway', this.takenAway);
  }
  /** Only the author can take a message back, so the sender must fit as well. */
  private wasTakenAway(m: Message): boolean {
    return this.takenAway.some((n) => n.from === m.from && this.homeOf(n.conv) === this.homeOf(m.conv) && (n.id !== undefined ? n.id === m.id : m.at <= n.upTo!));
  }

  private async importHistory(blob: Blob): Promise<void> {
    const b = JSON.parse(await blob.text()) as {
      v: number;
      conversations: Pick<Conversation, 'id' | 'kind' | 'title' | 'userIds' | 'lastAt' | 'lastText' | 'saved' | 'archived' | 'timer' | 'icon' | 'iconV' | 'request' | 'requestFrom'>[];
      contacts: Contact[];
      profile: Profile;
      gallery?: { v: number; file: FileRef | null; list: GalleryPhoto[]; gone: string[] };
      hiddenFrom?: { v: number; ids: string[]; sure: boolean };
      galleries?: { id: string; v: number; file: FileRef | null }[];
      pq?: { on: boolean; v: number };
      messages: Message[];
    };
    if (b.v !== 1) throw new Error('unknown history format');
    for (const ct of b.contacts) {
      const have = this.contacts.get(ct.id);
      if (!have) this.contacts.set(ct.id, ct);
      else {
        have.verified ||= ct.verified && have.identityKey === ct.identityKey;
        if ((ct.pq?.v ?? 0) > (have.pq?.v ?? 0)) have.pq = ct.pq;
        if ((ct.avatarV ?? 0) > (have.avatarV ?? 0)) {
          have.avatar = ct.avatar;
          have.avatarV = ct.avatarV;
          have.about = cleanAbout(ct.about);
          have.status = isOneEmoji(ct.status) ? ct.status : undefined;
        }
        if ((ct.birthV ?? 0) > (have.birthV ?? 0)) {
          have.birth = isBirth(ct.birth) ? ct.birth : undefined;
          have.birthV = ct.birthV;
        }
        // My own photo for them: the contact may already be known here before the history arrives.
        if ((ct.myPhotoV ?? 0) > (have.myPhotoV ?? 0) && (ct.myPhoto === undefined || validOwnPhoto(ct.myPhoto))) {
          have.myPhoto = ct.myPhoto;
          have.myPhotoV = ct.myPhotoV;
        }
      }
    }
    if (b.pq && typeof b.pq.on === 'boolean' && b.pq.v > this.pqChoice.v) await this.applyPqChoice({ on: b.pq.on, v: b.pq.v });
    if (b.profile && b.profile.v > this.profile.v) {
      this.profile = b.profile;
      await secureSet('profile', this.profile);
    }
    if (b.hiddenFrom && typeof b.hiddenFrom.v === 'number' && Array.isArray(b.hiddenFrom.ids)) {
      await this.takeHidden(b.hiddenFrom.v, b.hiddenFrom.ids);
      if (b.hiddenFrom.sure === true) { this.hiddenState.sure = true; await this.saveHidden(); }
    }
    if (b.gallery) await this.importGallery(b.gallery).catch((e) => console.warn('gallery', e));
    for (const g of Array.isArray(b.galleries) ? b.galleries : []) {
      if (typeof g?.id === 'string' && typeof g.v === 'number' && (g.file === null || validGalleryRef(g.file))) await this.applyGallery(g.id, g.v, g.file);
    }
    for (const cv of b.conversations) {
      // A picture from my other device is checked like one from anybody else.
      const iconOk = cv.kind === 'group' && typeof cv.iconV === 'number' && cv.iconV > 0 && (cv.icon === null || validIcon(cv.icon));
      if (!iconOk) { delete cv.icon; delete cv.iconV; }
      const have = this.conversations.get(cv.id);
      if (have) {
        have.title ??= cv.title;
        if (iconOk && cv.iconV! > (have.iconV ?? 0)) { have.icon = cv.icon; have.iconV = cv.iconV; }
        if (cv.saved && have.userIds.every((u) => u === this.me?.id)) have.saved = true;
        if (cv.archived) have.archived = true;
        if (cv.request === true && typeof cv.requestFrom === 'string' && have.request === undefined && !have.saved && !have.hidden && !this.contacts.get(cv.requestFrom)?.saved) { have.request = true; have.requestFrom = cv.requestFrom; }
        if (cv.timer && !have.timer && !have.saved && validTtl(cv.timer.secs)) have.timer = cv.timer;
        have.lastAt = have.lastMsgAt === undefined && !have.lastText ? cv.lastAt : Math.max(have.lastAt, cv.lastAt);
        have.lastText ??= cv.lastText;
      } else {
        // The MLS Welcome for this chat may still be on its way; the record is refreshed when it arrives.
        this.conversations.set(cv.id, { ...cv, unread: 0, news: undefined, lastUpdate: Date.now(), sentSinceUpdate: 0 });
      }
    }
    let n = 0;
    const thinner = new Set<string>(); // chats that lost a message: their line in the list may still show it
    for (const m of b.messages) {
      if (await getMessage(m.id)) continue;
      m.conv = this.homeOf(m.conv); // the other device may not have joined two chats with one person yet
      if (this.wasTakenAway(m)) { thinner.add(m.conv); continue; }
      if (m.expires) {
        if (m.expires <= this.now()) continue;
        const hc = this.conversations.get(m.conv);
        if (hc) hc.nextExpiry = Math.min(hc.nextExpiry ?? Infinity, m.expires);
      }
      await putMessage({ ...withoutOnceContent(m), mine: m.from === this.me!.id });
      if (this.wasTakenAway(m)) { await deleteMessage(m.id); thinner.add(m.conv); continue; } // taken back while it was being saved
      if (m.sched && this.conversations.get(m.conv)) this.indexSched(this.conversations.get(m.conv)!, m);
      if (m.todo) this.todoIds?.add(m.id);
      if (++n % 200 === 0) this.setSyncNote(`Importing chat history… ${n} messages`);
    }
    // The list line of each chat (time, "You:", ticks) from the messages that are now here.
    for (const id of thinner) { const c = this.conversations.get(id); if (c) Object.assign(c, { lastText: '', lastMsgAt: undefined, lastMine: false, lastReadBy: [] }); }
    for (const cv of b.conversations) { const c = this.conversations.get(this.homeOf(cv.id)); if (c) await this.repairPreview(c); }
    await this.saveContacts();
    await this.saveConversations();
    this.setSyncNote(`Chat history imported: ${b.conversations.length} chats, ${n} messages.`, 8000);
  }

  /** Call history from the call messages stored in each chat, newest first. */
  async recentCalls(limit = 100): Promise<{ conv: Conversation; msg: Message }[]> {
    const out: { conv: Conversation; msg: Message }[] = [];
    for (const conv of this.conversations.values()) {
      if (conv.hidden || conv.into) continue;
      for (const msg of await listMessages<Message>(conv.id)) {
        if (msg.type === 'call' && msg.call?.action === 'invite') out.push({ conv, msg });
      }
    }
    return out.sort((a, b) => b.msg.at - a.msg.at).slice(0, limit);
  }

  // ---------- privacy ----------
  get privacy(): Privacy {
    return { calls: 'everyone', photo: 'everyone', groups: 'everyone', ...(this.me?.privacy ?? {}) };
  }

  async setPrivacy(p: Privacy): Promise<void> {
    await api('POST', '/me/privacy', p);
    await this.refreshMe();
    await this.publishPublicAvatar();
    this.shareProfile().catch(console.error); // photo visibility may have changed
  }

  /** My contacts: people I have an accepted 1:1 chat with. */
  isContact(userId: string, except?: string): boolean {
    if (this.contacts.get(userId)?.saved) return true;
    for (const c of this.conversations.values()) {
      if (c.id !== except && c.kind === 'direct' && !c.left && !c.request && !c.viaLink && !c.hidden && c.userIds.includes(userId)) return true;
    }
    return false;
  }

  /** "Allow urgent calls" is a choice of this device and never leaves it. */
  get allowUrgent(): boolean {
    return localStorage.getItem(`${dbName()}.urgent`) !== 'off';
  }
  setAllowUrgent(on: boolean) {
    on ? localStorage.removeItem(`${dbName()}.urgent`) : localStorage.setItem(`${dbName()}.urgent`, 'off');
    this.emit();
  }
  private urgentSeen = new Map<string, number[]>();
  /**
   * The type a call invite is treated as here. The caller only asks: an urgent call counts as urgent only from a
   * contact, when I allow urgent calls, and at most a few times an hour per person. Otherwise it is a normal call.
   */
  private callModeOf(w: { mode?: unknown; action: string }, userId: string, mine: boolean, at: number): CallMode | undefined {
    if (w.action !== 'invite') return undefined;
    if (w.mode === 'quiet') return 'quiet';
    if (w.mode !== 'urgent') return undefined;
    if (mine) return 'urgent';
    if (!this.allowUrgent || !this.isContact(userId)) return undefined;
    const recent = (this.urgentSeen.get(userId) ?? []).filter((t) => at - t < 3600_000 && t <= at);
    if (recent.length >= URGENT_PER_HOUR) return undefined;
    this.urgentSeen.set(userId, [...recent, at]);
    return 'urgent';
  }

  /** Whether a call from `userId` in chat `c` may ring here, per my privacy choices. */
  mayCall(c: Conversation, userId: string): boolean {
    if (c.request || this.blocked.has(userId)) return false;
    const p = this.privacy.calls;
    return p === 'everyone' || (p === 'contacts' && this.isContact(userId));
  }

  blocked = new Set<string>();

  /** Decides whether a chat someone just added me to needs my OK first, or comes from a blocked person. */
  private screenNewConversation(c: Conversation, senderDevice: string | null) {
    if (c.hidden) return;
    const members = (this.mls!.members(c.id) as Member[]).map((m) => parseIdentity(m.identity));
    const adder = members.find((m) => m.deviceId === senderDevice)?.userId;
    if (!adder) return;
    // Someone I blocked cannot pull me into anything: not a new chat, not a group, not a channel.
    if (this.blocked.has(adder)) {
      setTimeout(() => this.leave(c.id).catch(() => {}), 0);
      return;
    }
    // The chat with somebody I found in a game's waiting room: open, and they are no contact for it. Only when it
    // is really the chat of the two of us, made by one of us (by me: on another device of mine).
    const users = [...new Set(members.map((m) => m.userId))], met = users.find((u) => u !== this.me!.id);
    if (c.kind === 'direct' && users.length === 2 && met && (adder === met || adder === this.me!.id) && !this.blocked.has(met) && this.takePartner(met)) { c.viaLink = true; return; }
    if (adder === this.me!.id) return; // created by me on another device
    // A chat of a business I am in myself (its company group, a customer's chat): that is my work, not a request.
    if (c.biz && this.inBusiness(c.biz.id)) return;
    const needsOk = c.kind === 'direct' ? !this.me!.public && !this.isContact(adder, c.id) : this.privacy.groups === 'contacts' && !this.isContact(adder, c.id);
    if (needsOk) {
      c.request = true;
      c.requestFrom = adder;
    }
  }

  /**
   * `viaLink`: the request is cleared by the code of my game invitation link, not by me. That opens the chat and
   * nothing more: the person is not saved as a contact and gets nothing that only contacts get.
   */
  async acceptRequest(convId: string, viaLink = false) {
    const c = this.conversations.get(convId);
    if (!c) return;
    c.request = false;
    if (viaLink) c.viaLink = true; else delete c.viaLink;
    await this.saveConversations();
    // My own yes: from now on they see my name and photo, as if I had answered. Before anything else goes to them,
    // so that their app finds the name when it asks. An older server has no such path.
    if (!viaLink) await this.tellMet(convId);
    if (!viaLink && c.kind === 'direct' && c.requestFrom) await this.updateContact(c.requestFrom, { saved: true });
    this.emit();
    // The files that came with the request.
    this.toDisk((await listMessages<Message>(convId)).filter((m) => this.forDisk(m)).map((m) => m.id));
    if (c.kind === 'direct') this.tidyTwins();
    // The request was read on screen before it was accepted, but nothing is told to the sender while it is only a
    // request. Now it is: without this their first message stayed on one tick until the next one was read.
    if (!c.left && !(c.kind === 'direct' && c.userIds.some((u) => this.blocked.has(u)))) this.sendRead(c).catch(() => {});
    this.shareProfile().catch(console.error);
  }

  async declineRequest(convId: string, block: boolean) {
    const c = this.conversations.get(convId);
    if (!c) return;
    if (block && c.requestFrom) await this.block(c.requestFrom);
    c.request = false;
    await this.leave(convId);
  }

  async unblock(userId: string) {
    this.blocked.delete(userId);
    await secureSet('blocked', [...this.blocked]);
    this.emit();
    this.syncContacts().catch(console.error);
    this.shareProfile().catch(console.error); // photo and status come back for them
    this.syncQuietChats().catch(console.error);
  }

  async block(userId: string) {
    if (!this.contacts.has(userId)) await this.directory([userId]).catch(() => {});
    for (const [id, sh] of [...this.liveShares]) if (this.directWith(this.conversations.get(sh.conv), userId)) await this.stopLive(id);
    this.blocked.add(userId);
    await secureSet('blocked', [...this.blocked]);
    const ct = this.contacts.get(userId);
    if (ct) ct.saved = false;
    await this.saveContacts();
    this.emit();
    this.syncContacts().catch(console.error);
    this.rotatePresence().catch(console.error); // the blocked person's token stops working
    await secureSet('sharesowed', [...new Set([...((await secureGet<string[]>('sharesowed').catch(() => undefined)) ?? []), userId])]);
    this.endSharesOfBlocked().catch(console.error);
    this.shareProfile().catch(console.error); // and my photo is withdrawn from them
    this.syncQuietChats().catch(console.error);
  }

  // ---------- contact list ----------
  /** Adds someone found by email or @username to my contacts. */
  async addContact(query: string): Promise<Contact> {
    const u = await this.lookupUser(query);
    if (u.id === this.me!.id) throw new Error("That's you.");
    await this.updateContact(u.id, { saved: true });
    return this.contacts.get(u.id)!;
  }

  async updateContact(userId: string, patch: { saved?: boolean; alias?: string }) {
    if (!this.contacts.has(userId)) await this.directory([userId]);
    const ct = this.contacts.get(userId);
    if (!ct) throw new Error('This person has not finished setting up GateCape yet.');
    if (patch.saved !== undefined) ct.saved = patch.saved;
    if (patch.alias !== undefined) ct.alias = patch.alias.trim() || undefined;
    await this.saveContacts();
    this.emit();
    this.syncContacts().catch(console.error);
    if (patch.saved !== undefined) this.shareGallery().catch(console.error); // my photos are for my contacts only
  }

  // ---------- game invitation codes ----------
  /**
   * Codes of the game invitation links I made (lib/invite.ts). A code travels in the link's fragment, so no server
   * sees it, and comes back inside the first encrypted game card of whoever opened the link. A chat that starts
   * with a code I made, unused and less than a week old, skips the message request: I sent that link myself. One
   * code opens one chat. The list is kept encrypted on the device and shared only with my own devices.
   */
  gameCodes: GameCode[] = [];
  /** Codes that were used, kept for as long as a code lives, so that none is honoured twice. */
  private spentCodes: GameCode[] = [];
  private async saveGameCodes(): Promise<void> {
    const v = Math.max(Date.now(), ((await kvGet<number>('gameCodesV')) ?? 0) + 1);
    await secureSet('gamecodes', this.gameCodes); await secureSet('gamecodes-spent', this.spentCodes); await kvSet('gameCodesV', v);
    const self = this.ownDevicesGroup();
    if (self) this.sendWire(self.id, { t: 'gamecodes', v, list: this.gameCodes, spent: this.spentCodes }).catch(console.warn);
  }
  private async syncGameCodes(): Promise<void> {
    const self = this.ownDevicesGroup(), v = await kvGet<number>('gameCodesV');
    if (self && v) await this.sendWire(self.id, { t: 'gamecodes', v, list: this.gameCodes, spent: this.spentCodes });
  }
  /** A new code for one invitation link. Only a few are open at a time: the oldest gives way. */
  async newGameCode(): Promise<string> {
    const code = b64(crypto.getRandomValues(new Uint8Array(18))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    this.gameCodes = cleanGameCodes([{ code, at: Date.now() }, ...this.gameCodes], this.spentCodes);
    await this.saveGameCodes();
    return code;
  }
  /** True once for a code I made that is still open; the code is spent. */
  private async useGameCode(code: unknown): Promise<boolean> {
    if (typeof code !== 'string' || !GAME_CODE.test(code)) return false;
    const fresh = cleanGameCodes(this.gameCodes, this.spentCodes);
    if (!fresh.some((x) => x.code === code)) return false;
    this.spentCodes = cleanSpentCodes([{ code, at: Date.now() }, ...this.spentCodes]);
    this.gameCodes = fresh.filter((x) => x.code !== code);
    await this.saveGameCodes();
    return true;
  }

  // ---------- one person, one chat ----------
  /** The chat that shows what arrives in this one: itself, or the one it was joined into. */
  homeOf(convId: string): string {
    const into = this.conversations.get(convId)?.into;
    return into && this.conversations.has(into) && !this.conversations.get(into)!.left ? into : convId;
  }
  private foldersHome(list: Folder[]): Folder[] {
    return list.map((f) => ({ ...f, chats: [...new Set(f.chats.map((id) => this.homeOf(id)))] }));
  }
  private tidyTwins() {
    this.lock.run(() => this.joinTwins()).catch((e) => console.warn('joining chats', e));
  }
  /** Which usable chats with a person the last look saw, so the server is asked for their order only on a change. */
  private twinsSeen = new Map<string, string>();
  private twinsSwept = false;
  /**
   * Two chats with one person become one. The second one appears when somebody sets their account up anew on
   * another device ("I lost my other devices") or had deleted the chat, and writes from there: the server lets them
   * start a new chat, because they are in the old one with no device. Then my app lets the new device into the old
   * chat too, and both work.
   *
   * The chat that was started last among those the person is in stays, by the server's order, so every device of
   * both sides picks the same. The others keep their encryption groups: whoever has not joined them yet may still
   * write there, and nothing may be lost. They only leave the list, and their messages move over on this device.
   * Runs with the lock held, like everything that reads the inbox.
   */
  private async joinTwins(): Promise<void> {
    if (!this.session?.approved || !this.mls) return;
    const all = [...this.conversations.values()], people = new Map<string, Conversation[]>();
    if (!this.twinsSwept) {
      // The app was closed in the middle of moving messages.
      for (const c of all) if (c.into && this.homeOf(c.id) !== c.id) await this.moveMessages(c.id, c.into);
      this.twinsSwept = true;
    }
    for (const c of all) {
      if (c.kind !== 'direct' || c.hidden || c.saved || c.request) continue;
      if (c.left && !all.some((x) => x.into === c.id && !x.left)) continue;
      const others = c.userIds.filter((u) => u !== this.me!.id);
      if (others.length > 1) continue;
      if (others[0]) c.peer = others[0];
      // They left it before the app kept a note of who it was with: whoever wrote there.
      else if (c.peer === undefined) c.peer = (await listMessages<Message>(c.id)).find((m) => !m.mine && m.type !== 'system' && m.from !== this.me!.id)?.from ?? null;
      if (c.peer) people.set(c.peer, [...(people.get(c.peer) ?? []), c]);
    }
    let order: string[] | undefined;
    for (const [peer, list] of people) {
      // A new key of theirs that I have not accepted: what it writes stays apart from the chat I trust until I do.
      if (list.length < 2 || this.contacts.get(peer)?.changedKey) continue;
      const live = list.filter((c) => !c.left && !c.outside && c.userIds.length === 2 && this.onlyUs(c.id, peer));
      if (!live.length) continue;
      const seen = live.map((c) => c.id).sort().join();
      const tops = list.filter((c) => !c.into);
      if (tops.length === 1 && live.includes(tops[0]) && list.every((c) => c === tops[0] || c.into === tops[0].id) && this.twinsSeen.get(peer) === seen) continue;
      if (live.length > 1) order ??= (await api<{ id: string }[]>('GET', '/conversations')).map((x) => x.id);
      const home = live.reduce((a, b) => ((order?.indexOf(b.id) ?? 0) > (order?.indexOf(a.id) ?? 0) ? b : a));
      const from = list.filter((c) => c !== home && c.into !== home.id);
      this.twinsSeen.set(peer, seen);
      if (!from.length && !home.into) continue;
      await this.joinInto(home, from, live);
    }
  }
  private async joinInto(home: Conversation, from: Conversation[], live: Conversation[]) {
    await this.loadLater();
    // An unfinished game in a chat the person has left has nobody on the other side: it must not stand in the way of
    // a new one. First of all, because the new chat may have been made for a game that starts this very moment.
    for (const c of from) if (!live.includes(c)) for (const m of await listMessages<Message>(c.id)) if (m.game && !m.game.over) { m.game.over = { why: 'left' }; delete m.game.offer; await putMessage(m); }
    delete home.into;
    for (const c of from) {
      // An older chat that the person had left gives its messages and nothing else.
      if (live.includes(c)) {
        if (!c.viaLink) delete home.viaLink;
        if (!c.archived) delete home.archived;
      }
      home.timer ??= c.timer; // never lost, also when their old devices are out and the new one is not in yet
      if ((c.lastMsgAt ?? 0) > (home.lastMsgAt ?? 0)) Object.assign(home, { lastAt: c.lastAt, lastMsgAt: c.lastMsgAt, lastText: c.lastText, lastMine: c.lastMine, lastReadBy: c.lastReadBy });
      home.unread += c.unread;
      if (c.news) home.news = true;
      const pins = [...(c.pins ?? []), ...(home.pins ?? [])].filter((p, i, l) => l.findIndex((x) => x.id === p.id) === i).sort((a, b) => a.at - b.at).slice(-PINS_MAX);
      home.pins = pins.length ? pins : undefined;
      const sched = [...(home.sched ?? []), ...(c.sched ?? [])].sort((a, b) => a.when - b.when);
      home.sched = sched.length ? sched : undefined;
      if (c.nextExpiry) home.nextExpiry = Math.min(home.nextExpiry ?? Infinity, c.nextExpiry);
      if (c.activeCall && c.activeCall.at > (home.activeCall?.at ?? 0)) home.activeCall = { group: c.id, ...c.activeCall };
      Object.assign(c, { into: home.id, unread: 0, news: undefined, lastText: '', pins: undefined, sched: undefined, nextExpiry: undefined, activeCall: null, timer: undefined, archived: undefined });
    }
    for (const c of this.conversations.values()) if (c.into && c !== home && from.some((x) => x.id === c.into)) c.into = home.id;
    const moved = new Set(from.map((c) => c.id));
    const here = <T extends { conv: string }>(x: T): T => (moved.has(x.conv) ? { ...x, conv: home.id } : x);
    this.games = this.games.map(here); this.duels = this.duels.map(here);
    this.folders = this.foldersHome(this.folders);
    // Changed in place: one of these may be on its way out right now.
    for (const x of this.later) if (moved.has(x.conv)) x.conv = home.id;
    for (const x of this.outbox) if (moved.has(x.convId)) x.convId = home.id;
    await this.saveConversations();
    await secureSet('games', this.games); await secureSet('duels', this.duels);
    await kvSet('folders', this.folders);
    await secureSet('later', this.later); await secureSet('outbox', this.outbox);
    for (const c of from) await this.moveMessages(c.id, home.id);
    await this.repairPreview(home);
    await this.saveConversations();
    this.emit();
  }
  private async moveMessages(from: string, to: string) {
    for (const { id } of await listMessages<Message>(from)) {
      const m = await getMessage<Message>(id); // read again: it may have been changed or deleted meanwhile
      if (m) await putMessage({ ...m, conv: to });
    }
  }

  // ---------- people found in a game's waiting room (lib/seek.ts) ----------
  /** Events of the waiting rooms from the server, and game cards that arrive; lib/seek.ts listens. */
  onSeek?: (m: { t: 'seek-picked' | 'seek-no' | 'seek-elsewhere'; seat?: string; by?: string }) => void;
  onGameCard?: (m: Message) => void;
  /**
   * Whom I agreed to play with just now, by user id, and until when that holds. The chat that then appears with
   * them needs no message request, once. It is I who chose: either I picked this person, or I sat in the room for
   * anybody to pick me. In memory only; my other devices are told over the hidden own-devices group.
   */
  private partners = new Map<string, number>();
  private takePartner(userId: string): boolean {
    const until = this.partners.get(userId);
    this.partners.delete(userId);
    return !!until && until > Date.now();
  }
  private directChat(userId: string): Conversation | undefined {
    return [...this.conversations.values()].find((c) => c.kind === 'direct' && !c.hidden && !c.saved && !c.left && !c.into && c.userIds.includes(userId));
  }
  private async allowPartner(userId: string): Promise<void> {
    if (userId === this.me!.id || this.blocked.has(userId)) return;
    const c = this.directChat(userId);
    if (!c) { this.partners.set(userId, Date.now() + PARTNER_MS); return; }
    // They had written to me before and I never answered: now I want to play with them.
    if (c.request) await this.acceptRequest(c.id, true);
  }
  /** I am about to play with this person: this device and my others will let the chat in. */
  async expectPartner(userId: string): Promise<void> {
    await this.allowPartner(userId);
    const self = this.ownDevicesGroup();
    if (self) await this.sendWire(self.id, { t: 'partner', user: userId }).catch(console.warn);
  }
  /** It came to nothing: their chat is no longer let in without a message request. */
  forgetPartner(userId: string) {
    this.partners.delete(userId);
    const self = this.ownDevicesGroup();
    if (self) this.sendWire(self.id, { t: 'partner', user: userId, off: true }).catch(console.warn);
  }
  /** The unfinished game I have with this person already, if there is one (one game at a time). */
  async gameWith(userId: string): Promise<Message | undefined> {
    const c = this.directChat(userId);
    return c && this.runningGame(c.id);
  }
  /** Opens the chat with somebody who picked me in a waiting room. They become no contact of mine by this. */
  async chatWithPartner(userId: string): Promise<string> {
    if (this.blocked.has(userId)) throw new Error('You blocked this person.');
    const had = this.directChat(userId);
    if (had) return had.id;
    await this.directory([userId]);
    const id = await this.createConversation('direct', [userId], undefined, false, true);
    this.partners.delete(userId);
    return id;
  }
  /** A word outside the window that a player was found, if the app is not in sight. */
  sayPlayerFound(name: string, game: string) {
    notifyLocal('', undefined, isLocked() ? 'A player was found for your game' : `${name} plays ${game} with you: the game is open`, 'capetown-seek');
  }

  // ---------- folders ----------
  folders: Folder[] = [];
  /** Replaces my folders on this device and tells my other devices over the hidden own-devices group. Nothing goes to the server. */
  async setFolders(list: Folder[]): Promise<void> {
    this.folders = cleanFolders(list);
    this.emit(); // shown at once; saving and telling the other devices follow
    const v = Math.max(Date.now(), ((await kvGet<number>('foldersV')) ?? 0) + 1);
    await kvSet('folders', this.folders); await kvSet('foldersV', v);
    this.emit();
    const self = this.ownDevicesGroup();
    if (self) this.sendWire(self.id, { t: 'folders', v, list: this.folders }).catch(console.warn);
  }
  /** Sends the folders again as they are, for a device that was just linked. */
  private async syncFolders(): Promise<void> {
    const self = this.ownDevicesGroup(), v = await kvGet<number>('foldersV');
    if (self && v) await this.sendWire(self.id, { t: 'folders', v, list: this.folders });
  }
  newFolder(name: string, chat?: string): Promise<void> {
    if (this.folders.length >= FOLDERS_MAX) throw new Error(`You can have up to ${FOLDERS_MAX} folders.`);
    if (!name.trim()) throw new Error('Give the folder a name.');
    return this.setFolders([...this.folders, { id: uuid(), name, chats: chat ? [chat] : [] }]);
  }
  toggleInFolder(folderId: string, chat: string, on: boolean): Promise<void> {
    return this.setFolders(this.folders.map((f) => (f.id !== folderId ? f : { ...f, chats: on ? [...new Set([...f.chats, chat])] : f.chats.filter((c) => c !== chat) })));
  }

  // ---------- the stores of the apps ----------
  private storesLoading: Promise<typeof import('./ownStores')> | null = null;
  /**
   * The Vault, the calendar and the settings of the tools (lib/ownStores.ts). They are not in the first download:
   * the first call fetches them, start() makes that call in the background, and every use waits here. When they
   * arrive they are tied to this engine once: what changes in them goes to my other devices. A fetch that failed
   * (no connection at that moment) is tried again by the next use.
   */
  private stores(): Promise<typeof import('./ownStores')> {
    return (this.storesLoading ??= import('./ownStores').then((s) => {
      s.vault.changed.add(() => { this.sendVault().catch(console.warn); });
      s.onCalendar(() => { this.syncWakeups(); this.emit(); this.sendCalendar().catch(console.warn); });
      s.toolsChanged.add(() => { this.sendTools().catch(console.warn); });
      s.docsChanged.add(() => { this.sendTools().catch(console.warn); });
      s.vault.own.devices = () => {
        const self = this.ownDevicesGroup();
        return self && this.me ? new Set((this.mls!.members(self.id) as Member[]).map((m) => parseIdentity(m.identity)).filter((d) => d.userId === this.me!.id).map((d) => d.deviceId)) : null;
      };
      s.diskChats.chat.message = (id) => getMessage<Message>(id);
      s.diskChats.chat.fits = (m) => this.forDisk(m);
      s.diskChats.chat.recent = async (since) => {
        const out: Message[] = [];
        for (const c of this.conversations.values()) if (!c.hidden) out.push(...(await listMessages<Message>(c.id)).filter((m) => m.at >= since && this.forDisk(m)));
        return out.sort((a, b) => a.at - b.at).map((m) => m.id);
      };
      s.vault.own.self = () => this.session?.deviceId ?? null;
      s.vault.own.send = async (w) => { const self = this.ownDevicesGroup(); if (self) await this.sendWire(self.id, w); else throw new Error('You have no other device in your account yet.'); };
      return s;
    }).catch((e) => { this.storesLoading = null; throw e; }));
  }
  // ---------- the files of chats on the Disk (lib/disk/chats.ts) ----------
  /**
   * Whether the file of this message goes to the person's Disk by itself. Not what is meant to go away (view once,
   * disappearing messages), not what somebody unknown or blocked sends, not what is posted in public channels, and
   * not a recording made in the chat (voice, round video) or a sticker. A large file lies elsewhere. What I forward, or keep in
   * Saved Messages from another chat, is a copy of a file that came before.
   */
  private forDisk(m: Message): boolean {
    const c = this.conversations.get(this.homeOf(m.conv));
    if (!c || c.hidden || c.request || c.channel?.pub || m.type !== 'file' || !m.file || m.file.big) return false;
    if (m.once || m.expires || m.voice || m.round || m.mysticker || m.fwd || (m.mine && m.fwdFrom)) return false;
    return m.mine || !this.blocked.has(m.from);
  }
  private toDisk(ids: string[]): void {
    if (ids.length) void this.stores().then((s) => s.diskChats.note(ids)).catch((e) => console.warn('files for the Disk', e));
  }
  /** Files that were deleted for everybody leave the Disk too. */
  private offDisk(list: Message[]): void {
    const files = list.flatMap((m) => (m.type === 'file' && m.file && !m.voice && !m.round ? [{ from: m.from, id: m.file.id }] : []));
    if (files.length) void this.stores().then((s) => s.diskChats.takenBack(files)).catch((e) => console.warn('files for the Disk', e));
  }
  // ---------- the Vault ----------
  private vaultSending: Promise<void> = Promise.resolve();
  /** Sends my other devices what changed in the Vault, or (`all`) the whole of it. What did not go out stays owed. */
  sendVault(all = false): Promise<void> {
    const p = this.vaultSending.then(async () => {
      const self = this.ownDevicesGroup();
      // With no other device nothing is owed: a device that is linked later gets everything (sendHistory).
      const out = await (await this.stores()).vault.outgoing(all);
      if (!out) return;
      if (self) for (const w of out.pieces) await this.sendWire(self.id, w);
      await out.done();
    });
    this.vaultSending = p.catch(() => {});
    return p;
  }
  private vaultAsked = 0;
  /** Asks my other devices whether their Vault has something that this one has not (it answers when one of them is there). */
  async askVault(): Promise<void> {
    const self = this.ownDevicesGroup();
    if (!self || Date.now() - this.vaultAsked < 10 * 60_000) return;
    this.vaultAsked = Date.now();
    await this.stores().then(async (s) => this.sendWire(self.id, await s.vault.question())).catch(() => { this.vaultAsked = 0; });
  }
  // ---------- the calendar ----------
  private calendarSending: Promise<void> = Promise.resolve();
  /** Sends my other devices what changed among my events, or (`all`) all of them. What did not go out stays owed. */
  sendCalendar(all = false): Promise<void> {
    const p = this.calendarSending.then(async () => {
      const self = this.ownDevicesGroup(), out = await (await this.stores()).outgoingCalendar(all);
      if (!out) return;
      // With no other device nothing is owed: a device that is linked later gets everything (sendHistory).
      if (self) for (const w of out.pieces) await this.sendWire(self.id, w);
      await out.done();
    });
    this.calendarSending = p.catch(() => {});
    return p;
  }
  private calendarAsked = 0;
  /** Asks my other devices for events that this one lacks: one of them may have had a version that knew no calendar when they were sent. */
  async askCalendar(): Promise<void> {
    const self = this.ownDevicesGroup();
    if (!self || Date.now() - this.calendarAsked < 10 * 60_000) return;
    this.calendarAsked = Date.now();
    await this.stores().then(async (s) => this.sendWire(self.id, await s.calendarQuestion())).catch(() => { this.calendarAsked = 0; });
  }
  // ---------- the tasks ----------
  private tasksMod: Promise<typeof import('./tasks/store')> | null = null;
  /**
   * The store of the Tasks tool. It is not part of the app's first download: it comes when the tool or the calendar is
   * opened, when another device sends tasks, or at the start on a device that already holds some. Everybody takes it
   * from here, so that wipe() knows of it.
   */
  tasksStore(): Promise<typeof import('./tasks/store')> {
    return (this.tasksMod ??= import('./tasks/store').then((m) => { m.onTasks(() => { this.syncWakeups(); this.emit(); this.sendTasks().catch(console.warn); }); return m; }).catch((e) => { this.tasksMod = null; throw e; }));
  }
  /** There are tasks on this device (the store says so in a place that needs no reading of it). */
  private hasTasks(): boolean { try { return localStorage.getItem(`${dbName()}.tasks`) === '1'; } catch { return false; } }
  private tasksSending: Promise<void> = Promise.resolve();
  /** Sends my other devices what changed among my tasks, or (`all`) all of them. What did not go out stays owed. */
  sendTasks(all = false): Promise<void> {
    const p = this.tasksSending.then(async () => {
      const self = this.ownDevicesGroup(), out = await (await this.tasksStore()).outgoingTasks(all);
      if (!out) return;
      // With no other device nothing is owed: a device that is linked later gets everything (sendHistory).
      if (self) for (const w of out.pieces) await this.sendWire(self.id, w);
      await out.done();
    });
    this.tasksSending = p.catch(() => {});
    return p;
  }
  private tasksAsked = 0;
  /** Asks my other devices for tasks that this one lacks. */
  async askTasks(): Promise<void> {
    const self = this.ownDevicesGroup();
    if (!self || Date.now() - this.tasksAsked < 10 * 60_000) return;
    this.tasksAsked = Date.now();
    await this.sendWire(self.id, await (await this.tasksStore()).tasksQuestion()).catch(() => { this.tasksAsked = 0; });
  }
  // ---------- the settings of the tools ----------
  private toolsSending: Promise<void> = Promise.resolve();
  /** Sends my other devices the settings of the tools (lib/tools/sync.ts) when they changed here, or (`all`) in any case. `ask`: and asks what they have that this device lacks. */
  sendTools(all = false, ask = false): Promise<void> {
    const p = this.toolsSending.then(async () => {
      const self = this.ownDevicesGroup(), out = await (await this.stores()).outgoingTools(all, ask);
      if (!out) return;
      // With no other device nothing is owed: a device that is linked later gets everything (sendHistory).
      if (self) for (const w of out.pieces) await this.sendWire(self.id, w);
      await out.done();
    });
    this.toolsSending = p.catch(() => {});
    return p;
  }
  private toolsAsked = 0;
  /** Asks my other devices whether they hold other settings of the tools than this one: one of them may have changed something while this one was away, or ran a version that sent none. */
  async askTools(): Promise<void> {
    const self = this.ownDevicesGroup();
    if (!self || Date.now() - this.toolsAsked < 10 * 60_000) return;
    this.toolsAsked = Date.now();
    await this.stores().then(async (s) => this.sendWire(self.id, await s.toolsQuestion())).catch(() => { this.toolsAsked = 0; });
  }
  /** A device of mine that one of my devices began to send the account's things to. */
  private async noteServed(id: string): Promise<void> {
    const had = await kvGet<string[]>('historyServed');
    if (Array.isArray(had) && !had.includes(id)) await kvSet('historyServed', [...had, id].slice(-200));
  }
  private othersApproved = 0;
  /**
   * The account has other devices, and none of them has sent this one anything yet: what the apps show as "nothing
   * here" may only be "not here yet". An app that would start something new in that state (a Vault) says so first.
   */
  ownDevicesPending(): boolean { return this.othersApproved > 0 && !this.ownDevicesGroup(); }
  /** How many other devices of mine are in the hidden group. */
  otherDeviceCount(): number { const self = this.ownDevicesGroup(); return self ? (this.mls!.members(self.id) as Member[]).length - 1 : 0; }

  /** Archives or unarchives a chat on this device and tells my other devices over the hidden own-devices group. */
  async setArchived(convId: string, on: boolean) {
    const c = this.conversations.get(convId);
    if (!c) return;
    c.archived = on || undefined;
    await this.saveConversations();
    this.emit();
    const self = this.ownDevicesGroup();
    if (!self) return;
    const v = Date.now();
    await kvSet('archiveV', v);
    this.sendWire(self.id, { t: 'archive', v, ids: [...this.conversations.values()].filter((x) => x.archived).map((x) => x.id) }).catch(console.warn);
  }

  /** Sends my contact list and block list to my other devices through the hidden own-devices group. */
  /** The last list of contacts on its way to my other devices; photos with a new key wait for it (shareGallery). */
  private contactsSending: Promise<void> = Promise.resolve();
  private syncContacts(): Promise<void> {
    const p = this.sendContacts();
    this.contactsSending = p.catch(() => {});
    return p;
  }
  private async sendContacts() {
    const self = [...this.conversations.values()].find((c) => c.hidden && !c.left && this.mls!.hasGroup(c.id) && c.userIds.length >= 1);
    if (!self || (this.mls!.members(self.id) as Member[]).length < 2) return;
    // A stand-in name for a closed profile (foundBy) stays on the device that made it: it goes by itself when the real name arrives.
    const own = (c: Contact) => (c.alias && c.alias !== c.foundBy ? c.alias : undefined);
    const list = [...this.contacts.values()].filter((c) => c.saved || own(c)).map((c) => ({ id: c.id, saved: !!c.saved, alias: own(c) }));
    const v = Date.now();
    await kvSet('contactsV', v);
    await this.sendWire(self.id, { t: 'contacts', v, list, blocked: [...this.blocked] });
  }

  private async applyContactSync(w: Extract<Wire, { t: 'contacts' }>) {
    if (w.v <= ((await kvGet<number>('contactsV')) ?? 0)) return;
    await kvSet('contactsV', w.v);
    const listed = new Map(w.list.map((x) => [x.id, x]));
    const missing = w.list.filter((x) => !this.contacts.has(x.id)).map((x) => x.id);
    if (missing.length) await this.directory(missing).catch(() => {});
    for (const ct of this.contacts.values()) {
      const x = listed.get(ct.id);
      ct.saved = !!x?.saved;
      if (x?.alias || !ct.foundBy || ct.alias !== ct.foundBy) ct.alias = x?.alias;
    }
    this.blocked = new Set(w.blocked);
    await secureSet('blocked', [...this.blocked]);
    await this.saveContacts();
    // A message request that I accepted on my other device (that saves the person) is accepted here too.
    const yes = [...this.conversations.values()].filter((c) => c.kind === 'direct' && c.request && c.requestFrom && listed.get(c.requestFrom)?.saved && !this.blocked.has(c.requestFrom));
    if (yes.length) {
      for (const c of yes) c.request = false;
      await this.saveConversations();
      for (const c of yes) this.toDisk((await listMessages<Message>(c.id)).filter((m) => this.forDisk(m)).map((m) => m.id));
    }
    this.emit();
    this.shareProfile().catch(console.error); // a block or unblock made on my other device changes what they get from here too
    this.syncQuietChats().catch(console.error);
  }

  /** Whether my photo may go to this chat. */
  private photoAllowed(c: Conversation): boolean {
    if (c.hidden) return true;
    if (c.request) return false;
    if (c.kind === 'direct' && c.userIds.some((u) => this.blocked.has(u))) return false; // a blocked person loses my photo, About and status
    // With a private profile, a group that somebody else put me into gets nothing of mine until I take part in it,
    // unless everybody in it is a contact already. The server holds my name back by the same rule (KNOWS_SQL) and
    // says whether I took part (`met` in its list of my chats); a chat from before that rule has no answer and stays as it was.
    if (c.kind !== 'direct' && !c.isChannel && !this.me?.public && c.met === false && c.userIds.some((u) => u !== this.me!.id && !this.isContact(u))) return false;
    const p = this.privacy.photo;
    // A chat that a game invitation link opened is no contact yet (see Conversation.viaLink).
    return p === 'everyone' || (p === 'contacts' && c.kind === 'direct' && (!c.viaLink || c.userIds.some((u) => u !== this.me!.id && this.isContact(u))));
  }

  // ---------- profile photo ----------
  profile: Profile = { avatar: null, v: 0 };
  private sharingProfile = false;
  private shareProfileAgain = false;

  /**
   * Sets (or with null removes) my own photo for a contact. Only I see it; the contact is never told, the server
   * never gets it: it goes to my other devices over the hidden own-devices group and nowhere else.
   */
  async setContactPhoto(userId: string, photo: string | null): Promise<void> {
    const ct = this.contacts.get(userId);
    if (!ct) throw new Error('This person is not known on this device yet.');
    if (photo !== null && !validOwnPhoto(photo)) throw new Error('This photo cannot be used.');
    ct.myPhoto = photo ?? undefined;
    ct.myPhotoV = Math.max(Date.now(), (ct.myPhotoV ?? 0) + 1);
    await this.saveContacts();
    this.emit();
    const self = this.ownDevicesGroup();
    if (self) this.sendWire(self.id, { t: 'contactphoto', id: userId, v: ct.myPhotoV, photo }).catch(console.warn);
  }
  private ownPhotoSet = new Set<string>();
  private ownPhotoSetV = -1;
  /** True for a picture that is my own choice for a contact: shown with a dashed ring wherever it appears. */
  isOwnPhoto(src: string | undefined): boolean {
    if (!src) return false;
    if (this.ownPhotoSetV !== this.version) {
      this.ownPhotoSetV = this.version;
      this.ownPhotoSet = new Set([...this.contacts.values()].map((c) => c.myPhoto).filter(Boolean) as string[]);
    }
    return this.ownPhotoSet.has(src);
  }

  /** Photo to show for a user: the one they shared end-to-end encrypted, else their Google photo, else initials. */
  avatarOf(userId: string): string | undefined {
    if (userId === this.me?.id) return this.profile.avatar ?? ((this.photoOpen && !this.photoHeld && this.me?.picture) || undefined); // as others see me
    const c = this.contacts.get(userId);
    if (!c) return undefined;
    if (c.myPhoto) return c.myPhoto;
    if (c.avatarV) return c.avatar ?? undefined;
    return c.picture || undefined;
  }

  /**
   * Once per account: copies my Google account picture into my encrypted GateCape photo. After that the server
   * stops handing out the Google address, so other people's apps no longer load my picture from Google
   * (which would tell Google when I am being looked at). Does nothing if I chose or removed a photo myself.
   */
  private async adoptGooglePhoto() {
    if (!this.photoOpen || !this.me?.picture || !this.session?.approved || Date.now() - this.googlePhotoAt < 3_600_000) return;
    this.googlePhotoAt = Date.now();
    try {
      // The device with the identity key is the account's first, or one that started over. A linked one gets my photo
      // from the others, and they may be long gone: it takes the picture once everything it was to be given has been read.
      const first = await this.hasIdentityKey();
      if (!first && (!this.ownDevicesGroup() || (await secureGet<FileRef | null>('historyIn')))) return;
      // The server knows whether a photo was ever chosen, also by a device that is gone. One that does not say so: wait.
      const { customPhoto } = (await api<{ user: { customPhoto?: boolean } }>('GET', '/me')).user;
      if (this.me && this.me.customPhoto !== customPhoto) { this.me.customPhoto = customPhoto; this.emit(); }
      if (customPhoto === undefined || (customPhoto && !first) || this.photoHeld) return;
      const avatar = await this.googlePicture();
      if (!this.photoOpen) return;
      // The lowest version there is (or just above the About it joins): whatever I chose on any device wins over it.
      this.profile = { ...this.profile, avatar, v: this.profile.v + 1, open: undefined };
      await this.profileChanged();
    } catch (e) {
      console.warn('could not copy the Google photo', e); // tried again later
    }
  }
  private async googlePicture(): Promise<string> {
    // As a picture, not with fetch(): the site's rules (connect-src) let the page show pictures from there and
    // nothing else, so a fetch never got it and nobody was ever sent the photo.
    const img = new Image();
    img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer';
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('The picture could not be loaded. Try again later.')); img.src = this.me!.picture; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error('The picture could not be loaded. Try again later.');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    canvas.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 192, 192);
    return canvas.toDataURL('image/jpeg', 0.82);
  }
  /**
   * A profile without a photo where the sign-in has a picture. Older versions did not note whether the photo was
   * removed or never sent, so it is not sent by itself: its owner presses for it. The same after starting over.
   */
  get canUseGooglePhoto(): boolean { return !this.profile.avatar && !!this.me?.picture && (!this.photoOpen || this.photoHeld); }
  /** No photo was chosen or removed as far as this device knows. */
  private get photoOpen(): boolean { return !this.profile.v || (!!this.profile.open && !this.profile.avatar); }
  /** The server knows of a photo chosen or hidden before, this device does not: nothing is sent without a press. */
  private get photoHeld(): boolean { return this.photoOpen && !!this.me?.customPhoto && this.privacy.photo === 'everyone'; }
  async useGooglePhoto() { await this.setAvatar(await this.googlePicture()); }
  private googlePhotoAt = 0;

  /** Kept through a change of About or birth date: no photo was ever chosen or removed here. */
  private stillOpen(): true | undefined { return !this.profile.avatar && (!this.profile.v || this.profile.open) ? true : undefined; }
  /** Always above the last one, also when that came from a device of mine whose clock is ahead. */
  private nextProfileV(): number { return Math.max(Date.now(), this.profile.v + 1); }

  /** My "about" line and emoji status. They go to the same people as my photo, by the same privacy rule. */
  async setAbout(about: string, status: string | null) {
    if (status && !isOneEmoji(status)) throw new Error('The status is one emoji.');
    this.profile = { ...this.profile, about: cleanAbout(about), status: status || undefined, open: this.stillOpen(), v: this.nextProfileV() };
    await secureSet('profile', this.profile);
    this.emit();
    await this.shareProfile();
  }
  aboutOf(userId: string): string | undefined {
    return userId === this.me?.id ? this.profile.about : this.contacts.get(userId)?.about;
  }
  emojiStatusOf(userId: string): string | undefined {
    return userId === this.me?.id ? this.profile.status : this.contacts.get(userId)?.status;
  }

  /**
   * My date of birth and who sees it (lib/birth.ts); null removes it. The public page comes first: if the server
   * cannot be reached, nothing has changed and the form says so.
   */
  async setBirth(birth: string | null, who: BirthFor) {
    if (birth !== null && !isBirth(birth)) throw new Error('This is not a date of birth.');
    if (birth && who === 'everyone' && !(this.config.profileBirth && this.me?.public && this.me.username)) throw new Error('Everyone can see it only on a public profile with a @username.');
    // Always asked, also when this device believes the profile is private: it may not have heard of a change yet.
    if (this.config.profileBirth) await api('POST', '/me/birth', { birth: who === 'everyone' ? birth : null });
    this.profile = { ...this.profile, birth: birth ?? undefined, birthShown: !!birth && who !== 'me', open: this.stillOpen(), v: this.nextProfileV() };
    await secureSet('profile', this.profile);
    this.emit();
    await this.shareProfile();
  }
  /** Whether I am at least that old by my own date of birth, whoever may see it. Answered here; nothing is sent. No date, or one without its year: no. */
  isAged(years: number): boolean { return isAged(this.profile.birth, years); }
  /** Their date of birth, if they show it to me as somebody they chat with. */
  birthOf(userId: string): string | undefined {
    return userId === this.me?.id ? (this.profile.birthShown ? this.profile.birth : undefined) : this.contacts.get(userId)?.birth;
  }
  /** Whether my date of birth may go to this chat: a chat of two that I have accepted, with nobody I blocked. */
  private birthAllowed(c: Conversation): boolean {
    if (!this.profile.birthShown || !this.profile.birth || c.kind !== 'direct' || c.hidden || c.request) return false;
    const other = c.userIds.find((u) => u !== this.me!.id);
    return !!other && !this.blocked.has(other) && (!c.viaLink || this.isContact(other));
  }

  async setAvatar(avatar: string | null) {
    this.profile = { ...this.profile, avatar, v: this.nextProfileV(), open: undefined };
    await this.profileChanged();
  }
  private async profileChanged() {
    await secureSet('profile', this.profile);
    this.emit();
    await this.publishPublicAvatar();
    await this.shareProfile();
  }

  /** Sends my photo to every chat whose member list hasn't received this version yet (new chats, new members). */
  private async shareProfile() {
    this.sharePresence().catch(console.error);
    this.shareGallery().catch(console.error);
    if (!this.profile.v || !this.session?.approved) return;
    // A change made while the last one is still going out must not be left lying: it may take something back.
    if (this.sharingProfile) { this.shareProfileAgain = true; return; }
    this.sharingProfile = true;
    this.shareProfileAgain = false;
    try {
      await this.syncProfile().catch((e) => console.warn('profile not sent to my other devices', e));
      for (const c of this.conversations.values()) {
        if (c.left || c.userIds.length < 2) continue;
        // In a channel only those who post show a photo; a subscriber sends the others nothing about themselves.
        if (c.isChannel && !this.canPost(c)) continue;
        const allowed = this.photoAllowed(c);
        const birth = this.birthAllowed(c);
        // In a chat of two the other's devices count, not only the person: somebody who starts over on a new device
        // is the same person with nothing of mine. Where nothing of mine may go, a new device changes nothing.
        const to = c.kind === 'direct' && (allowed || birth) && this.mls!.hasGroup(c.id)
          ? (this.mls!.members(c.id) as Member[]).map((m) => m.identity).filter((i) => parseIdentity(i).userId !== this.me!.id) : c.userIds;
        const key = `${this.profile.v}:${allowed ? 1 : 0}${birth ? 'b' : ''}:${[...to].sort().join(',')}`;
        if (c.profileSent === key) continue;
        if (!allowed && !birth && !c.profileSent) {
          c.profileSent = key; // never sent here: nothing to withdraw
          continue;
        }
        try {
          await this.sendWire(c.id, { t: 'profile', avatar: allowed ? this.profile.avatar : null, about: allowed ? this.profile.about ?? null : null, status: allowed ? this.profile.status ?? null : null, ...(c.kind === 'direct' ? { birth: birth ? this.profile.birth! : null, birthV: this.profile.v } : {}), v: Date.now() }); // newer than anything sent before, so a withdrawal and a re-share both apply
          c.profileSent = key;
        } catch (e) {
          console.warn('profile not sent to', c.id, e);
        }
      }
      await this.saveConversations();
    } finally {
      this.sharingProfile = false;
    }
    if (this.shareProfileAgain) await this.shareProfile();
  }
  /**
   * My profile for my other devices: photo, About, status and date of birth, with its own version, so that the
   * newest counts everywhere. A device that did not know of a change would tell people the old state again.
   */
  private async syncProfile(): Promise<void> {
    const self = this.ownDevicesGroup(), p = this.profile, key = `own:${p.v}`;
    if (!self || self.profileSent === key) return;
    await this.sendWire(self.id, { t: 'profile', avatar: p.avatar, about: p.about ?? null, status: p.status ?? null, birth: p.birth ?? null, birthShown: !!p.birthShown, ...(p.open ? { open: true } : {}), v: p.v });
    self.profileSent = key;
    await this.saveConversations();
  }

  nameOf(userId: string): string {
    if (userId === this.me?.id) return 'You';
    const c = this.contacts.get(userId);
    return c?.alias || c?.name || 'Unknown';
  }

  // ---------- group operations ----------
  /** Submits a commit built by `build`; retries after syncing if another commit won the epoch. */
  private async commit(convId: string, build: () => { commit: Uint8Array; welcome?: Uint8Array; addDevices?: string[]; removeDevices?: string[] } | null) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await this.lock.run(async () => {
        const epoch = (this.conversations.get(convId)?.epochBase ?? 0) + this.mls!.epoch(convId);
        const built = build();
        if (!built) return 'noop';
        try {
          await api('POST', `/conversations/${convId}/commit`, {
            epoch, commit: b64(built.commit), welcome: built.welcome && b64(built.welcome),
            addDevices: built.addDevices ?? [], removeDevices: built.removeDevices ?? [],
          });
          this.mls!.mergePending(convId);
          const moved = this.conversations.get(convId);
          if (moved?.oldGroups && built.removeDevices?.length) this.dropOldGroups(moved);
          await this.saveMls();
          return 'ok';
        } catch (e) {
          this.mls!.clearPending(convId);
          await this.saveMls();
          if (e instanceof ApiError && e.status === 409) return 'retry';
          if (e instanceof ApiError && e.status === 403 && e.message === 'not a member') { this.markOutside(convId); throw new Error(Engine.OUTSIDE_TEXT); }
          // The server says only the owner and admins change this channel's group: remember, and stop trying.
          if (e instanceof ApiError && e.status === 403 && e.body?.code === 'posters_only') { const cv = this.conversations.get(convId); if (cv) cv.guarded = true; }
          throw e;
        }
      });
      if (res !== 'retry') {
        const c = this.conversations.get(convId);
        if (c) await this.ensureConversation(convId, true);
        this.notifyEpoch(convId);
        await this.saveConversations();
        this.emit();
        if (c?.kind === 'direct') this.tidyTwins(); // who is in it may have changed
        return;
      }
      await this.sync();
    }
    throw new Error('Could not update the group, please try again.');
  }

  /** Adds all approved devices of `userIds` that are not yet in the group. */
  addUsers(convId: string, userIds: string[]): Promise<void> {
    return this.groupOps.run(() => this.addUsersInner(convId, userIds, true));
  }

  private async addUsersInner(convId: string, userIds: string[], asked = false): Promise<void> {
    const dir = await this.directory([...new Set([...userIds, this.me!.id])]);
    for (const u of userIds) {
      const c = this.contacts.get(u);
      if (c?.changedKey) throw new Error(`${c.name}'s security key changed. Review it before adding them.`);
    }
    const present = new Set((this.mls!.members(convId) as Member[]).map((m) => m.identity));
    // A post-quantum group takes only post-quantum key packages. A device that has none yet (an app that has not
    // updated) is added by a later reconcile, once it has; it is never added with a weaker key.
    const pq = this.mls!.isPq(convId);
    const wanted: { userId: string; deviceId: string; signatureKey: string }[] = [];
    const notAble: string[] = [];
    for (const [uid, entry] of dir) {
      if (uid !== this.me!.id && !userIds.includes(uid)) continue;
      const able = entry.devices.filter((d) => !pq || d.pq);
      if (asked && uid !== this.me!.id && entry.devices.length && !able.length && !entry.devices.some((d) => present.has(`${uid}:${d.id}`))) notAble.push(uid);
      for (const d of able) if (!present.has(`${uid}:${d.id}`)) wanted.push({ userId: uid, deviceId: d.id, signatureKey: d.signatureKey });
    }
    const refuse = () => {
      if (notAble.length) throw new Error(`${notAble.map((u) => this.contacts.get(u)?.name ?? 'This person').join(', ')} must open GateCape once to update it before joining this chat.`);
    };
    if (!wanted.length) return refuse();
    const claimed = await api<Record<string, string | null>>('POST', '/key-packages/claim', { deviceIds: wanted.map((w) => w.deviceId), ...(pq ? { suite: 'pq' } : {}) });
    const kps: Uint8Array[] = [];
    const addDevices: string[] = [];
    const adding: { deviceId: string; identity: string; kp: Uint8Array }[] = []; // a device and its own key package, kept together
    const hadUsers = new Set([...present].map((i) => parseIdentity(i).userId));
    const addedUsers: string[] = [];
    for (const w of wanted) {
      const kp = claimed[w.deviceId];
      if (!kp) { this.retryAddLater(convId); continue; } // no key package now (none left, or the hourly limit): tried again later
      const info = this.mls!.inspectKeyPackage(unb64(kp));
      if (info.pq !== pq || info.identity !== `${w.userId}:${w.deviceId}` || !equal(info.signatureKey, unb64(w.signatureKey))) {
        console.warn('key package does not match certified device', JSON.stringify(w), info.identity, b64(info.signatureKey));
        continue;
      }
      kps.push(unb64(kp));
      addDevices.push(w.deviceId);
      adding.push({ deviceId: w.deviceId, identity: `${w.userId}:${w.deviceId}`, kp: unb64(kp) });
      if (!hadUsers.has(w.userId) && !addedUsers.includes(w.userId)) addedUsers.push(w.userId);
    }
    if (!kps.length) return refuse();
    if (this.conversations.get(convId)?.isChannel && present.size + kps.length > CHANNEL_MAX_DEVICES) throw new Error('This channel is full.');
    await this.commit(convId, () => {
      // Someone else (the other side, or another device of mine) may have added the same device meanwhile, also
      // between two attempts of this commit: whoever is in the group by now is left out.
      const now = new Set((this.mls!.members(convId) as Member[]).map((m) => m.identity));
      const keep = adding.filter((x) => !now.has(x.identity));
      if (!keep.length) return null;
      const r = this.mls!.addMembers(convId, keep.map((x) => x.kp)) as { commit: Uint8Array; welcome: Uint8Array };
      return { commit: r.commit, welcome: r.welcome, addDevices: keep.map((x) => x.deviceId) };
    });
    for (const w of wanted) this.lastAdded.set(`${convId}:${w.userId}`, this.mls!.epoch(convId));
    // New members don't see earlier messages, so re-send the group's title for them.
    const title = this.conversations.get(convId)?.title;
    // In a channel the newcomers first need the owner-signed list, or they would not accept the title from an admin.
    await this.relayCharter(convId);
    if (title && this.canPost(this.conversations.get(convId)!)) await this.sendWire(convId, { t: 'meta', title }).catch(() => {});
    // ...and its picture, under the version it already has: those who have it change nothing.
    // In a public channel people come and go all the time, and the picture would go to every device each time:
    // there it travels in the file for newcomers instead (see sendRecap).
    const pic = this.conversations.get(convId);
    if (pic?.icon && pic.iconV && this.canPost(pic) && !pic.channel?.pub) await this.sendWire(convId, { t: 'icon', icon: pic.icon, v: pic.iconV }).catch(() => {});
    if (pic?.channel?.pub) this.recapSoon(convId, addedUsers);
    // ...and the chat's timer, so that what they write disappears like everyone else's.
    const timer = this.conversations.get(convId)?.timer;
    if (timer && this.canPost(this.conversations.get(convId)!)) await this.sendWire(convId, { t: 'timer', secs: timer.secs }).catch(() => {});
    refuse();
  }

  removeUser(convId: string, userId: string): Promise<void> {
    return this.groupOps.run(() => this.commit(convId, () => {
      const ids = (this.mls!.members(convId) as Member[]).filter((m) => parseIdentity(m.identity).userId === userId).map((m) => m.identity);
      if (!ids.length) return null;
      return { commit: this.mls!.removeMembers(convId, ids), removeDevices: ids.map((i) => parseIdentity(i).deviceId) };
    }));
  }

  /** Brings the MLS group in line with the directory: adds new devices, removes revoked or uncertified ones. */
  reconcile(convId: string): Promise<void> {
    return this.groupOps.run(() => this.reconcileInner(convId));
  }

  private async reconcileInner(convId: string): Promise<void> {
    const c = this.conversations.get(convId);
    if (!c || c.left || !this.mls!.hasGroup(convId)) return;
    if (c.oldGroups?.some((g) => g.until < Date.now())) {
      await this.lock.run(async () => {
        this.dropOldGroups(c, true);
        await this.saveMls();
        await this.saveConversations();
      });
    }
    // Where only the owner and admins change the group (the channel is or was public), a subscriber's device makes
    // no commit at all: the server would refuse it.
    if (c.isChannel && c.guarded && !this.canPost(c)) { if (this.config.publicChannels) await this.askForOwnDevices(c).catch(() => {}); return; }
    const members = this.mls!.members(convId) as Member[];
    // In a channel a subscriber's device looks after its own user's devices only.
    const users = this.peersOf(c, [...new Set(members.map((m) => parseIdentity(m.identity).userId))]).filter((u) => !c.isChannel || this.canPost(c) || u === this.me!.id);
    const dir = await this.directory(users);
    // Remove only devices the server no longer lists for their user (signed out / revoked), or
    // whose key does not match a valid certificate. Never act on users we have no fresh entry for,
    // or whose identity key changed: that blocks the chat until reviewed, it must not evict them.
    const stale = members.filter((m) => {
      const { userId, deviceId } = parseIdentity(m.identity);
      if (m.identity === this.myIdentity) return false;
      const entry = dir.get(userId);
      if (!entry || this.contacts.get(userId)?.changedKey) return false;
      const d = entry.devices.find((x) => x.id === deviceId);
      return !d || !equal(unb64(d.signatureKey), m.signatureKey);
    });
    if (stale.length) {
      await this.commit(convId, () => {
        const ids = (this.mls!.members(convId) as Member[]).filter((m) => stale.some((s) => s.identity === m.identity)).map((m) => m.identity);
        if (!ids.length) return null;
        return { commit: this.mls!.removeMembers(convId, ids), removeDevices: ids.map((i) => parseIdentity(i).deviceId) };
      });
    }
    await this.addUsersInner(convId, users.filter((u) => u !== this.me!.id).filter((u) => !this.contacts.get(u)?.changedKey));
    await this.moveToPq(c, dir).catch((e) => console.warn('post-quantum move', convId, e));
    // Post-compromise security: rotate our leaf key periodically.
    if (Date.now() - (c.lastUpdate ?? 0) > SELF_UPDATE_MS || (c.sentSinceUpdate ?? 0) > SELF_UPDATE_MESSAGES) {
      await this.commit(convId, () => ({ commit: this.mls!.selfUpdate(convId) }));
      c.lastUpdate = Date.now();
      c.sentSinceUpdate = 0;
      await this.saveConversations();
    }
  }

  async reconcileAll(): Promise<void> {
    for (const id of this.conversations.keys()) await this.reconcile(id).catch((e) => console.warn('reconcile', id, e));
  }

  /** Starts a 1:1 chat (reusing an existing one) or a group. */
  async createConversation(kind: 'direct' | 'group', userIds: string[], title?: string, channel = false, partner = false, biz?: { id: string; name: string; team: boolean }): Promise<string> {
    if (kind === 'direct') {
      // Messaging someone first makes them my contact (not somebody met in a game's waiting room, `partner`).
      if (!partner && !this.contacts.get(userIds[0])?.saved) await this.updateContact(userIds[0], { saved: true }).catch(() => {});
      const existing = [...this.conversations.values()].find((c) => c.kind === 'direct' && !c.left && !c.into && c.userIds.includes(userIds[0]));
      if (existing) return existing.id;
    }
    const nonce = channel ? b64(crypto.getRandomValues(new Uint8Array(16))) : '';
    const created = await api<{ id: string; existing: boolean }>('POST', '/conversations', { id: channel ? await channelIdFor(this.me!.id, nonce) : uuid(), kind, peer: kind === 'direct' ? userIds[0] : undefined, ...(partner ? { met: true } : {}), ...(channel ? { channel: true } : {}), ...(biz ? { business: biz.id, team: biz.team } : {}) });
    const id = created.id;
    if (created.existing) {
      // The other side (or another device of ours) already started this chat: wait for its Welcome.
      for (let i = 0; i < 10 && !this.conversations.has(id); i++) {
        await this.sync();
        if (!this.conversations.has(id)) await new Promise((r) => setTimeout(r, 1000));
      }
      const c = this.conversations.get(id);
      if (c) {
        if (c.left) throw new Error('You deleted this chat earlier. Ask them to start a new one.');
        // They may have deleted it, or never got in: then they are brought in now. If that has to wait, what I
        // write waits too (see withPeer).
        if (kind === 'direct' && this.isLonely(c)) { c.peer ??= userIds[0]; await this.withPeer(id, true); await this.saveConversations(); }
        return this.homeOf(id);
      }
      throw new Error('This chat is still being set up on the other side. Try again in a moment.');
    }
    // Post-quantum from the start when every device that will be in the chat is able; otherwise the chat starts
    // classical and moves by itself once they are (see moveToPq).
    let pq = false;
    if (pqMode() === 'on' && this.config.pq && this.pqPublished && this.pqChosenBy(userIds)) {
      const dir = await this.directory([...new Set([...userIds, this.me!.id])]).catch(() => null);
      pq = !!dir && [...dir.values()].every((e) => e.devices.every((d) => d.id === this.session!.deviceId || d.pq));
    }
    await this.lock.run(async () => {
      this.mls!.createGroup(id, pq);
      await this.saveMls();
    });
    this.conversations.set(id, { id, kind, title, userIds: [this.me!.id], lastAt: Date.now(), unread: 0, lastUpdate: Date.now(), sentSinceUpdate: 0, ...(channel ? {} : { met: true }), ...(pq ? { pq } : {}), ...(partner ? { viaLink: true } : {}), ...(kind === 'direct' ? { peer: userIds[0] } : {}), ...(channel ? { isChannel: true, channelOwner: this.me!.id } : {}), ...(biz ? { biz: { id: biz.id, name: biz.name, ...(biz.team ? {} : { customer: this.me!.id }) } } : {}) });
    if (channel) this.conversations.get(id)!.channel = this.signCharter(id, [], nonce);
    await this.saveConversations();
    this.emit();
    await this.addUsers(id, userIds);
    if (title) await this.sendWire(id, { t: 'meta', title });
    return id;
  }

  // ---------- online status ----------
  /**
   * Who may see my status is decided here, on my devices: they get a random token inside encrypted messages, and
   * the server (which only has the token's hash) answers status requests that show it. The server never sees my
   * contact or block lists. Blocking someone or narrowing the setting makes a new token.
   */
  private presenceTok: { token: string; v: number } | null = null;
  private sharingPresence = false;
  presence = new Map<string, { online?: boolean; lastSeen?: number | null; recently?: boolean }>();

  get lastSeenPolicy(): 'everyone' | 'contacts' | 'nobody' {
    return this.me?.privacy?.lastSeen ?? (this.me?.public ? 'everyone' : 'contacts');
  }

  private presenceAllowed(c: Conversation): boolean {
    if (c.hidden) return true;
    if (c.request) return false;
    const others = c.userIds.filter((u) => u !== this.me!.id);
    if (!others.length || others.some((u) => this.blocked.has(u))) return false;
    return this.lastSeenPolicy === 'everyone' || (c.kind === 'direct' && this.isContact(others[0]));
  }

  // ---------- post-quantum encryption: the person's choice ----------
  /** This build and this server offer post-quantum encryption (see lib/pq.ts). */
  get pqOffered(): boolean {
    return pqAvailable() && !!this.config?.pq;
  }
  get pqOn(): boolean {
    return this.pqOffered && this.pqChoice.on;
  }
  /** Chats that use post-quantum encryption now, of all my chats. */
  get pqChats(): { pq: number; all: number } {
    const list = [...this.conversations.values()].filter((c) => !c.left && !c.into && !c.hidden && !c.isChannel);
    return { pq: list.filter((c) => c.pq).length, all: list.length };
  }
  /** Everyone in `userIds` (me included) has turned the option on, as far as their own messages told this device. */
  private pqChosenBy(userIds: string[]): boolean {
    return this.pqChoice.on && userIds.every((u) => u === this.me!.id || this.contacts.get(u)?.pq?.on === true);
  }
  /** What a chat still waits for before it can use post-quantum encryption; empty when it uses it. */
  /** Names of the people a chat still waits for, for the mark in its header; null when there is nothing to say. */
  pqWaitingNames(convId: string): string[] | null {
    const c = this.conversations.get(convId);
    if (!c || c.pq || c.isChannel || c.left || !this.pqOn) return null;
    const ids = this.pqWaitingFor(convId);
    return ids.length ? ids.map((u) => this.contacts.get(u)?.name ?? 'someone') : null;
  }

  pqWaitingFor(convId: string): string[] {
    const c = this.conversations.get(convId);
    if (!c || c.pq) return [];
    return c.userIds.filter((u) => (u === this.me!.id ? !this.pqChoice.on : this.contacts.get(u)?.pq?.on !== true));
  }

  /** Settings switch. The choice goes to my other devices and to the people I chat with, inside the chats. */
  async setPq(on: boolean): Promise<void> {
    if (!this.pqOffered) throw new Error('Post-quantum encryption is not available in this version yet.');
    // Never below the last one sent, so a clock that was ahead and got corrected does not mute the choice.
    await this.applyPqChoice({ on, v: Math.max(Date.now(), this.pqChoice.v + 1) });
    await this.topUpKeyPackages().catch(console.error);
    await this.sharePq();
    if (on) this.reconcileAll().catch(console.error);
  }

  private async applyPqChoice(choice: { on: boolean; v: number }) {
    this.pqChoice = choice;
    setPqChoice(choice.on);
    this.emit(); // before the write, so the switch shows the new state at once
    await kvSet('pqChoice', choice);
  }

  /** Tells every chat my choice, once per choice and member list (so new members and new devices of mine hear it). */
  private async sharePq() {
    if (this.sharingPq || !this.session?.approved || !this.mls || !this.pqOffered || !this.pqChoice.v) return;
    this.sharingPq = true;
    try {
      let changed = false;
      for (const c of this.conversations.values()) {
        if (c.left || c.request || c.isChannel || !this.mls.hasGroup(c.id)) continue;
        const devices = (this.mls.members(c.id) as Member[]).map((m) => m.identity).sort();
        if (devices.length < 2) continue;
        const key = `${this.pqChoice.v}|${devices.join(',')}`;
        if (c.pqSent === key) continue;
        try {
          await this.sendWire(c.id, { t: 'pq', on: this.pqChoice.on, v: this.pqChoice.v });
          c.pqSent = key;
          changed = true;
        } catch (e) {
          console.warn('post-quantum choice not sent to', c.id, e);
        }
      }
      if (changed) await this.saveConversations();
    } finally {
      this.sharingPq = false;
    }
  }

  private async rotatePresence() {
    this.presenceTok = null;
    await this.sharePresence();
  }

  private async sharePresence() {
    if (this.sharingPresence || !this.session?.approved || !this.mls) return;
    this.sharingPresence = true;
    try {
      const off = this.lastSeenPolicy === 'nobody';
      // A changed setting makes a new token, so people who no longer qualify can't keep using the old one.
      const before = await kvGet<string>('presencePolicy');
      if (before !== this.lastSeenPolicy) {
        if (before) this.presenceTok = null;
        await kvSet('presencePolicy', this.lastSeenPolicy);
      }
      if (!off && !this.presenceTok) {
        this.presenceTok = { token: b64(crypto.getRandomValues(new Uint8Array(24))), v: Date.now() };
        await secureSet('presence', this.presenceTok);
      }
      const token = off ? null : this.presenceTok!.token;
      const posted = token ?? 'off';
      if ((await kvGet<string>('presencePosted')) !== posted) {
        await api('POST', '/me/presence-token', { hash: token ? b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)))) : null });
        await kvSet('presencePosted', posted);
      }
      let changed = false;
      for (const c of this.conversations.values()) {
        if (c.left || c.isChannel || !this.mls.hasGroup(c.id)) continue;
        const members = c.hidden ? String((this.mls.members(c.id) as Member[]).length) : [...c.userIds].sort().join(',');
        if (c.hidden && members === '1') continue;
        const allowed = !!token && this.presenceAllowed(c);
        // A blocked person is not only left without my status: their app is told to show "a long time ago".
        const far = !allowed && c.kind === 'direct' && c.userIds.some((u) => this.blocked.has(u));
        const key = `${allowed ? token : far ? '-far' : '-'}|${members}`;
        if (c.presenceSent === key) continue;
        if (!allowed && !far && (!c.presenceSent || (c.presenceSent.startsWith('-') && !c.presenceSent.startsWith('-far')))) {
          c.presenceSent = key; // they never had a token: nothing to withdraw
          changed = true;
          continue;
        }
        try {
          await this.sendWire(c.id, { t: 'presence', token: allowed ? token : null, v: this.presenceTok?.v ?? Date.now(), ...(far ? { far: true } : {}) });
          c.presenceSent = key;
          changed = true;
        } catch (e) {
          console.warn('presence not sent to', c.id, e);
        }
      }
      if (changed) await this.saveConversations();
    } finally {
      this.sharingPresence = false;
    }
  }

  /** Asks the server for the status of people who gave me their token. */
  async refreshPresence(userIds: string[]): Promise<void> {
    const items = userIds.map((id) => ({ id, token: this.contacts.get(id)?.presenceToken })).filter((x): x is { id: string; token: string } => !!x.token && !this.blocked.has(x.id));
    if (!items.length || this.status !== 'online') return;
    const res = await api<{ id: string; online?: boolean; lastSeen?: string | null; recently?: boolean }[]>('POST', '/users/presence', { items }).catch(() => null);
    if (!res) return;
    const got = new Map(res.map((r) => [r.id, r]));
    for (const { id } of items) {
      const r = got.get(id);
      if (r) this.presence.set(id, { online: r.online, lastSeen: r.lastSeen ? Date.parse(r.lastSeen) : null, recently: r.recently });
      else this.presence.delete(id);
    }
    this.emit();
  }

  /** "online", "last seen at 22:15", "last seen recently" or '' when they don't share their status with me. */
  statusOf(userId: string): string {
    const p = this.presence.get(userId);
    if (!p) return this.contacts.get(userId)?.far ? 'last seen a long time ago' : '';
    if (p.online) return 'online';
    if (p.recently !== undefined) return p.recently ? 'last seen recently' : 'last seen a long time ago';
    if (!p.lastSeen) return '';
    const d = new Date(p.lastSeen);
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(p.lastSeen).setHours(0, 0, 0, 0)) / 86400000);
    const time = clock(d);
    if (Date.now() - p.lastSeen < 60_000) return 'last seen just now';
    if (days <= 0) return `last seen at ${time}`;
    if (days === 1) return `last seen yesterday at ${time}`;
    if (days < 7) return `last seen ${d.toLocaleDateString([], { weekday: 'long' })}`;
    return `last seen ${d.toLocaleDateString()}`;
  }

  // ---------- photos on the profile ----------
  /**
   * The Private part of my gallery: photos and videos for myself, on all my devices. Each one and its small
   * square are files encrypted on this device; a list with their keys is a third encrypted file, and the key of
   * that list travels only to my own devices.
   *
   * Version 1.125 gave that key to my contacts, in our 1:1 chats. That is off (PRIVATE_FOR_CONTACTS), and the
   * same code takes it back: whoever was given it is told "nothing", and the list gets a new key.
   */
  gallery: OwnGallery = { v: 0, file: null, list: [], gone: [], trash: [], sent: {} };
  private galleries = new Map<string, TheirGallery>();
  private galleryLock = new Mutex();
  private sharingGallery = false;
  private shareGalleryAgain = false;

  /** Who sees my photos: people I have in my contacts myself and a chat with, minus those I hide stories and photos from. */
  galleryAudience(): string[] {
    return [...this.directChats().keys()].filter((u) => this.maySeeGallery(u));
  }
  // Whom I hide stories and photos from is one list for all my devices. A device sends photos to contacts only when
  // it knows that list: otherwise a second device would send them to somebody who was hidden on the first one.
  private hiddenState: HiddenState = { v: 0, heard: [], sure: false, sentV: 0 };
  /** Photos wait here because another device of mine has not told yet whom it hides things from. */
  galleryWaits = false;
  private hiddenAsked = '';

  private async saveHidden(): Promise<void> {
    await secureSet('storyHidden', [...this.storyHidden]);
    await secureSet('hiddenState', this.hiddenState);
  }
  /** Tells my other devices the list if it changed since they were last told. */
  private async syncHidden(): Promise<void> {
    const self = this.ownDevicesGroup(), v = this.hiddenState.v;
    if (!self || !v || this.hiddenState.sentV === v) return;
    await this.sendWire(self.id, { t: 'hidden', v, ids: [...this.storyHidden] });
    this.hiddenState.sentV = v;
    await this.saveHidden();
  }
  /** A list from another device of mine. The newer choice counts; lists from before devices shared them are joined. */
  private async takeHidden(v: number, raw: unknown[], from?: string): Promise<void> {
    const ids = raw.filter((x): x is string => typeof x === 'string' && x.length <= 64).slice(0, 10_000), st = this.hiddenState;
    if (from && !st.heard.includes(from)) st.heard.push(from);
    if (v && st.v) {
      if (v > st.v) { this.storyHidden = new Set(ids); st.v = st.sentV = v; }
    } else {
      const all = new Set([...this.storyHidden, ...ids]);
      const more = st.v ? all.size > this.storyHidden.size : v ? all.size > new Set(ids).size : false;
      this.storyHidden = all;
      if (more) st.v = Math.max(Date.now(), v + 1, st.v + 1); // the others learn the joined list
      else if (v) st.v = st.sentV = v;
    }
    await this.saveHidden();
    this.emit();
  }
  /** Whether this device knows the list; if not, asks my other devices for it. */
  private async knowsHidden(): Promise<boolean> {
    const st = this.hiddenState;
    if (st.sure) return true;
    const me = this.session!.deviceId, self = this.ownDevicesGroup();
    const others = new Set((await api<{ id: string; approved: boolean }[]>('GET', '/devices')).filter((d) => d.approved).map((d) => d.id));
    if (self) for (const m of this.mls!.members(self.id) as Member[]) others.add(parseIdentity(m.identity).deviceId);
    others.delete(me!);
    if ([...others].every((d) => st.heard.includes(d))) { st.sure = true; await this.saveHidden(); return true; }
    const asked = [...others].sort().join();
    if (self && this.hiddenAsked !== asked) {
      await this.sendWire(self.id, { t: 'hidden', v: st.v, ids: [...this.storyHidden], ask: true });
      this.hiddenAsked = asked;
    }
    return false;
  }
  /** My word that the list on this device is right, when another device never answers. */
  async trustHiddenHere(): Promise<void> {
    this.hiddenState.sure = true;
    await this.saveHidden();
    await this.shareGallery();
  }

  private maySeeGallery(userId: string): boolean {
    return PRIVATE_FOR_CONTACTS && !!this.contacts.get(userId)?.saved && !this.blocked.has(userId) && !this.storyHidden.has(userId);
  }

  /** Puts photos on my profile. The first one given ends up first in the grid. */
  async addGalleryPhotos(items: GalleryUpload[], onProgress?: (p: number) => void): Promise<void> {
    if (!items.length || items.length > GALLERY_BATCH) throw new Error(`Choose up to ${GALLERY_BATCH} photos at a time.`);
    if (this.gallery.list.length + items.length > GALLERY_MAX) throw new Error(`The private part holds up to ${GALLERY_MAX} photos and videos. Delete some first.`);
    const up: string[] = [];
    try {
      const now = Date.now(), fresh: GalleryPhoto[] = [];
      for (const [i, it] of items.entries()) {
        const step = (p: number) => onProgress?.((i + p) / items.length);
        const file = await encryptAndUpload(it.full, (p) => step(p * 0.9), undefined, true);
        up.push(file.id);
        const thumb = await encryptAndUpload(it.thumb, undefined, undefined, true);
        up.push(thumb.id);
        step(1);
        fresh.push({ id: uuid(), at: now - i, file, thumb, caption: cleanCaption(it.caption), dur: it.dur });
      }
      await this.galleryLock.run(() => this.publishGallery([...fresh, ...this.gallery.list]));
    } catch (e) {
      this.gallery.trash.push(...up.filter((id) => !this.gallery.list.some((p) => p.file.id === id || p.thumb.id === id)));
      await secureSet('gallery', this.gallery);
      this.emptyGalleryTrash().catch(() => {});
      throw Engine.galleryError(e);
    }
    this.shareGallery().catch(console.error);
  }

  async setGalleryCaption(id: string, caption: string): Promise<void> {
    await this.galleryLock.run(() => this.publishGallery(this.gallery.list.map((p) => (p.id === id ? { ...p, caption: cleanCaption(caption) } : p)))).catch((e) => { throw Engine.galleryError(e); });
    this.shareGallery().catch(console.error);
  }

  async deleteGalleryPhoto(id: string): Promise<void> {
    // Links to it go first: nobody would find them any more to switch them off.
    if (this.config.galleryShares) await api('DELETE', `/me/shares?item=${id}`);
    await this.galleryLock.run(() => this.publishGallery(this.gallery.list.filter((p) => p.id !== id), [id])).catch((e) => { throw Engine.galleryError(e); });
    this.shareGallery().catch(console.error);
  }

  // Links to single private photos and videos (lib/shareLink.ts, apps/server/src/shares.ts).
  async shareGalleryPhoto(p: GalleryPhoto, forUser?: string): Promise<GalleryShare> {
    const load = async (f: FileRef) => new File([await downloadAndDecrypt(f, GALLERY_CACHE)], f.name, { type: f.mime });
    const up: string[] = [];
    try {
      const file = await encryptAndUpload(await load(p.file), undefined, undefined, true);
      up.push(file.id);
      const thumb = await encryptAndUpload(await load(p.thumb), undefined, undefined, true);
      up.push(thumb.id);
      const key = newShareKey();
      // The date and the photo's own id stay out of it.
      const sealed = await sealItem(key, { id: uuid(), at: 0, file, thumb, caption: p.caption, dur: p.dur });
      const { id } = await api<{ id: string }>('POST', '/me/shares', { item: p.id, forUser, sealed, box: await boxKey(p, key), files: up });
      return { id, at: new Date().toISOString(), forUser, url: shareUrl({ id, key }) };
    } catch (e) {
      for (const id of up) await api('DELETE', `/attachments/${id}`).catch(() => {});
      throw Engine.galleryError(e);
    }
  }
  async galleryShares(p: GalleryPhoto): Promise<GalleryShare[]> {
    const rows = await api<{ id: string; at: string; forUser: string | null; box: string }[]>('GET', `/me/shares?item=${p.id}`);
    const missing = rows.map((r) => r.forUser).filter((u): u is string => !!u && !this.contacts.has(u));
    if (missing.length) await this.directory(missing).catch(() => {});
    return Promise.all(rows.map(async (r) => ({ id: r.id, at: r.at, forUser: r.forUser ?? undefined, url: shareUrl({ id: r.id, key: await unboxKey(p, r.box) }) })));
  }
  /** Ends the links made for people I blocked. What did not reach the server is tried again at the next start. */
  private async endSharesOfBlocked(): Promise<void> {
    if (!this.config.galleryShares) return;
    for (const u of (await secureGet<string[]>('sharesowed')) ?? []) {
      if (this.blocked.has(u)) await api('DELETE', `/me/shares?forUser=${u}`);
      await secureSet('sharesowed', ((await secureGet<string[]>('sharesowed')) ?? []).filter((x) => x !== u));
    }
  }
  async stopGalleryShare(id: string): Promise<void> {
    await api('DELETE', `/me/shares?id=${id}`);
  }

  // The Public part: a list on the server (apps/server/src/gallery.ts), which is given the keys of the files.
  // So it can read them, and hands them to everybody who may open my profile.
  /** Goes up when I change my public part here, so that an open grid loads it again. */
  publicTick = 0;
  async loadPublicGallery(userId: string): Promise<{ list: GalleryPhoto[]; removed: { id: string; reason: string }[] }> {
    // The official account opens nothing on its own that a stranger put there.
    if (!this.config.publicGallery || this.blocked.has(userId) || (this.me?.official && userId !== this.me.id)) return { list: [], removed: [] };
    const all = await api<(GalleryPhoto & { removed?: string })[]>('GET', `/users/${userId}/gallery`);
    return { list: cleanGallery(all.filter((p) => !p.removed)), removed: all.filter((p) => p.removed).map((p) => ({ id: p.id, reason: p.removed! })) };
  }
  async addPublicPhotos(items: GalleryUpload[], onProgress?: (p: number) => void): Promise<void> {
    if (!items.length || items.length > GALLERY_BATCH) throw new Error(`Choose up to ${GALLERY_BATCH} photos at a time.`);
    try {
      // The last one first: the server puts the newest on top, and the first one chosen belongs there.
      for (const [i, it] of [...items].reverse().entries()) {
        const up: string[] = [];
        try {
          const file = await encryptAndUpload(it.full, (p) => onProgress?.((i + p * 0.9) / items.length), undefined, true);
          up.push(file.id);
          const thumb = await encryptAndUpload(it.thumb, undefined, undefined, true);
          up.push(thumb.id);
          await api('POST', '/me/gallery', { file, thumb, caption: cleanCaption(it.caption), dur: it.dur });
        } catch (e) {
          for (const id of up) await api('DELETE', `/attachments/${id}`).catch(() => {});
          throw e;
        }
        onProgress?.((i + 1) / items.length);
      }
    } catch (e) { throw Engine.galleryError(e); } finally { this.publicTick++; this.emit(); }
  }
  async setPublicCaption(id: string, caption: string): Promise<void> {
    await api('POST', `/me/gallery/${id}`, { caption: cleanCaption(caption) ?? '' });
    this.publicTick++; this.emit();
  }
  async deletePublicPhoto(id: string): Promise<void> {
    await api('DELETE', `/me/gallery/${id}`).catch((e) => { if (!(e instanceof ApiError && e.status === 404)) throw e; });
    this.publicTick++; this.emit();
  }
  /** From one part to the other. The files are encrypted anew, so a key that was public never opens a private file. */
  async moveGalleryPhoto(p: GalleryPhoto, to: 'public' | 'private'): Promise<void> {
    const load = async (f: FileRef) => new File([await downloadAndDecrypt(f, GALLERY_CACHE)], f.name, { type: f.mime });
    const item = { full: await load(p.file), thumb: await load(p.thumb), caption: p.caption, dur: p.dur };
    if (to === 'public') { await this.addPublicPhotos([item]); await this.deleteGalleryPhoto(p.id); }
    else { await this.addGalleryPhotos([item]); await this.deletePublicPhoto(p.id); }
  }

  private static galleryError(e: unknown): unknown {
    return e instanceof ApiError && e.body?.code === 'keep_full' ? new Error('There is no room for more: Saved Messages and the photos and videos of your profile share one storage. Delete some first.') : e;
  }

  /** Makes `list` my gallery: uploads the new encrypted list and remembers what must leave the server. Under galleryLock. */
  private async publishGallery(list: GalleryPhoto[], gone: string[] = []): Promise<void> {
    const old = this.gallery;
    const next = cleanGallery(list);
    const file = next.length
      ? await encryptAndUpload(new File([JSON.stringify({ v: 1, list: next })], 'gallery.json', { type: 'application/json' }), undefined, undefined, true)
      : null;
    await this.takeGallery({ v: Math.max(Date.now(), old.v + 1), file, list: next, gone: [...new Set([...old.gone, ...gone])].slice(-1000) });
  }

  /** Adopts a new state of my gallery; files that are in the old one only are to be deleted from the server. */
  private async takeGallery(g: Pick<OwnGallery, 'v' | 'file' | 'list' | 'gone'>): Promise<void> {
    const used = new Set([g.file?.id, ...g.list.flatMap((p) => [p.file.id, p.thumb.id])]);
    const left = [this.gallery.file?.id, ...this.gallery.list.flatMap((p) => [p.file.id, p.thumb.id])].filter((x): x is string => !!x && !used.has(x));
    this.gallery = { ...this.gallery, ...g, trash: [...new Set([...this.gallery.trash, ...left])] };
    await secureSet('gallery', this.gallery);
    for (const id of left) await forgetFile(id, GALLERY_CACHE).catch(() => {});
    this.emit();
  }

  private async emptyGalleryTrash(): Promise<void> {
    for (const id of [...this.gallery.trash]) {
      try { await api('DELETE', `/attachments/${id}`); } catch (e) { if (!(e instanceof ApiError && e.status === 404)) continue; }
      this.gallery.trash = this.gallery.trash.filter((x) => x !== id);
      await secureSet('gallery', this.gallery);
    }
  }

  /**
   * My gallery as another device of mine has it. Both may have changed it before hearing of each other, so photos
   * are joined, not replaced; if the join is not what that device has, it is published, and both end up the same.
   */
  private async mergeOwnGallery(v: number, file: FileRef | null, goneRaw: unknown): Promise<void> {
    await this.joinGallery(v, file, goneRaw, async () => (file ? this.readGallery(file) : []));
  }
  private async joinGallery(v: number, file: FileRef | null, goneRaw: unknown, read: () => Promise<GalleryPhoto[]>): Promise<void> {
    await this.galleryLock.run(async () => {
      const gone = Array.isArray(goneRaw) ? goneRaw.filter((x): x is string => typeof x === 'string').slice(-1000) : [];
      const theirs = await read();
      const mine = this.gallery, newer = v > mine.v;
      const allGone = [...new Set([...mine.gone, ...gone])].slice(-1000);
      const list = mergeGallery(newer ? theirs : mine.list, newer ? mine.list : theirs, allGone);
      if (newer && sameGallery(list, theirs)) await this.takeGallery({ v, file, list, gone: allGone });
      else if (newer || !sameGallery(list, mine.list)) {
        this.gallery.v = Math.max(mine.v, v);
        await this.publishGallery(list, gone);
        // The other device's list file is replaced too; whichever of us deletes it, the other finds it gone.
        if (file) { this.gallery.trash.push(file.id); await secureSet('gallery', this.gallery); }
      } else if (gone.some((x) => !mine.gone.includes(x))) { this.gallery.gone = allGone; await secureSet('gallery', this.gallery); }
    });
    this.shareGallery().catch(console.error);
  }

  private async importGallery(g: { v: number; file: FileRef | null; list: GalleryPhoto[]; gone: string[] }): Promise<void> {
    if (typeof g.v !== 'number' || !g.v || (g.file !== null && !validGalleryRef(g.file))) return;
    await this.joinGallery(g.v, g.file, g.gone, async () => cleanGallery(g.list));
  }

  /** Tells each contact where my photos are, and those who are no contact any more that there is nothing. */
  private async shareGallery(): Promise<void> {
    if (!this.gallery.v || !this.session?.approved) return;
    if (this.sharingGallery) { this.shareGalleryAgain = true; return; }
    this.sharingGallery = true;
    try {
      do {
        this.shareGalleryAgain = false;
        await this.syncHidden(); // before the photos: a device that has them must know whom they are not for
        // Somebody dropped out: the list gets a new key, so that the one they were given opens nothing any more.
        const out = Object.keys(this.gallery.sent).filter((u) => u !== 'self' && this.gallery.sent[u] !== OWED && !this.maySeeGallery(u));
        if (out.length) {
          // My other devices must know it before they see the new key, or they would pass it on. If the choice was
          // made here, the list is being sent already; if on another device, that one has told them.
          await this.contactsSending;
          for (const u of out) this.gallery.sent[u] = OWED;
          this.gallery.rekey = true;
          await secureSet('gallery', this.gallery);
        }
        if (this.gallery.rekey) {
          await this.galleryLock.run(async () => {
            await this.publishGallery(this.gallery.list);
            this.gallery.rekey = false;
            await secureSet('gallery', this.gallery);
          }).catch((e) => console.warn('gallery key not changed yet', e));
        }
        const { v, file, gone } = this.gallery;
        const mark = async (who: string, key: string | null) => { if (key === null) delete this.gallery.sent[who]; else this.gallery.sent[who] = key; await secureSet('gallery', this.gallery); };
        const self = this.ownDevicesGroup();
        if (self && this.gallery.sent.self !== String(v)) {
          await this.sendWire(self.id, { t: 'gallery', v, file, gone });
          await mark('self', String(v));
        }
        const chats = this.directChats();
        // Taking back needs no list of hidden people and comes first.
        for (const [u, c] of chats) {
          const had = this.gallery.sent[u];
          if (!had || (had !== OWED && file)) continue;
          // For contacts the number is the moment of sending: a person taken back into the contacts must get the
          // list again although it is older than the "nothing" they were sent.
          try { await this.sendWire(c.id, { t: 'gallery', v: Math.max(Date.now(), v), file: null }); await mark(u, null); } catch (e) { console.warn('gallery not taken back from', c.id, e); }
        }
        const knows = !file || !PRIVATE_FOR_CONTACTS || await this.knowsHidden();
        if (this.galleryWaits === knows) { this.galleryWaits = !knows; this.emit(); }
        if (!file || !knows) continue;
        for (const [u, c] of chats) {
          const key = `${v}:${c.id}:${this.contacts.get(u)?.identityKey ?? ''}`;
          if (this.gallery.sent[u] === key || !this.maySeeGallery(u)) continue;
          // Asked again right before encrypting: a block or a third person in the chat may have come meanwhile.
          const may = () => this.maySeeGallery(u) && this.onlyUs(c.id, u) && this.gallery.v === v;
          // Noted before it goes: if the answer is lost or the app closes, they may have the key all the same.
          if (!may()) continue;
          await mark(u, PERHAPS);
          try { await this.sendWire(c.id, { t: 'gallery', v: Math.max(Date.now(), v), file }, false, false, may); await mark(u, key); } catch (e) { console.warn('gallery not sent to', c.id, e); }
        }
      } while (this.shareGalleryAgain);
      await this.emptyGalleryTrash();
    } finally {
      this.sharingGallery = false;
    }
  }

  private async applyGallery(userId: string, v: number, file: FileRef | null): Promise<void> {
    const old = this.galleries.get(userId);
    if (!PRIVATE_FOR_CONTACTS) file = null; // an older app may still send it
    if (userId === this.me!.id || (old && v <= old.v)) return;
    this.galleries.set(userId, { v, file, ids: old?.ids });
    await secureSet('galleries', [...this.galleries]);
    this.emit();
    // Photos this device has opened before may have been deleted or withdrawn: their local copies go now, not
    // when the profile is next opened.
    if (old?.ids?.length) setTimeout(() => this.loadGallery(userId).catch(() => {}), 0);
  }

  /** Changes when there is something new to load for this person; undefined when they have no photos for me. */
  galleryVersion(userId: string): number | undefined {
    if (userId === this.me?.id) return this.gallery.list.length ? this.gallery.v : undefined;
    const g = this.galleries.get(userId);
    // The official account opens nothing on its own that a stranger sent.
    return PRIVATE_FOR_CONTACTS && g?.file && this.isContact(userId) && !this.blocked.has(userId) && !this.me?.official ? g.v : undefined;
  }

  /** The photos on somebody's profile, newest first. */
  async loadGallery(userId: string): Promise<GalleryPhoto[]> {
    if (userId === this.me?.id) return this.gallery.list;
    const g = this.galleries.get(userId);
    if (!g) return [];
    const list = g.file ? await this.readGallery(g.file) : [];
    const now = this.galleries.get(userId);
    if (now !== g) return list; // a newer list came meanwhile; it is loaded on its own
    const ids = [...(g.file ? [g.file.id] : []), ...list.flatMap((p) => [p.file.id, p.thumb.id])];
    const had = g.ids ?? [];
    if (had.join() !== ids.join()) {
      const keep = new Set(ids);
      for (const id of had) if (!keep.has(id)) await forgetFile(id, GALLERY_CACHE).catch(() => {});
      g.ids = ids;
      await secureSet('galleries', [...this.galleries]);
    }
    return list;
  }

  private async readGallery(ref: FileRef): Promise<GalleryPhoto[]> {
    const b = JSON.parse(await (await downloadAndDecrypt(ref, GALLERY_CACHE)).text());
    return cleanGallery(b?.v === 1 ? b.list : []);
  }

  // ---------- stories ----------
  stories = new Map<string, Story>();
  /** People who don't get my stories. */
  storyHidden = new Set<string>();
  private storyTimer?: ReturnType<typeof setInterval>;

  private async saveStories() {
    await secureSet('stories', [...this.stories.values()]);
  }

  /** Drops expired stories (their keys go with them). */
  private pruneStories() {
    let changed = false;
    for (const [id, st] of this.stories) if (st.exp <= Date.now()) { this.stories.delete(id); changed = true; }
    if (changed) { this.saveStories().catch(() => {}); this.emit(); }
    this.storyTimer ??= setInterval(() => this.pruneStories(), 60_000);
  }

  /** Stories grouped by person: mine first, then people with unseen stories, newest first. */
  storyGroups(): { owner: string; stories: Story[]; unseen: boolean }[] {
    const by = new Map<string, Story[]>();
    for (const st of this.stories.values()) {
      if (st.exp <= Date.now() || (st.owner !== this.me?.id && this.blocked.has(st.owner))) continue;
      by.set(st.owner, [...(by.get(st.owner) ?? []), st]);
    }
    const groups = [...by].map(([owner, list]) => {
      list.sort((a, b) => a.at - b.at);
      return { owner, stories: list, unseen: owner !== this.me?.id && list.some((x) => !x.seen) };
    });
    const last = (g: { stories: Story[] }) => g.stories[g.stories.length - 1].at;
    return groups.sort((a, b) => (a.owner === this.me?.id ? -1 : b.owner === this.me?.id ? 1 : Number(b.unseen) - Number(a.unseen) || last(b) - last(a)));
  }

  /** Accepted 1:1 chats, by the other person's id. */
  private directChats(): Map<string, Conversation> {
    const out = new Map<string, Conversation>();
    for (const c of this.conversations.values()) {
      if (c.kind !== 'direct' || c.left || c.into || c.request || c.hidden || !this.mls!.hasGroup(c.id)) continue;
      const peer = c.userIds.find((u) => u !== this.me!.id);
      if (peer && this.onlyUs(c.id, peer)) out.set(peer, c);
    }
    return out;
  }

  /** Whether nobody but me and this person can read the chat, by its encryption group, not by what the server calls it. */
  private onlyUs(convId: string, userId: string): boolean {
    if (!this.mls!.hasGroup(convId)) return false;
    const users = new Set((this.mls!.members(convId) as Member[]).map((m) => parseIdentity(m.identity).userId));
    return [...users].every((u) => u === userId || u === this.me!.id) && users.has(userId);
  }

  private ownDevicesGroup(): Conversation | undefined {
    return [...this.conversations.values()].find((c) => c.hidden && !c.left && this.mls!.hasGroup(c.id) && (this.mls!.members(c.id) as Member[]).length >= 2);
  }

  /** Who gets my stories: my contacts I have a chat with, minus the hidden list and blocked people. */
  storyAudience(): string[] {
    return [...this.directChats().keys()].filter((u) => this.isContact(u) && !this.blocked.has(u) && !this.storyHidden.has(u));
  }

  async postStory(file: FileRef, caption?: string): Promise<{ sent: number; failed: number }> {
    const w = { t: 'story' as const, id: uuid(), at: Date.now(), file, caption: caption?.trim().slice(0, 200) || undefined };
    const chats = this.directChats();
    let sent = 0, failed = 0;
    for (const u of this.storyAudience()) {
      try { await this.sendWire(chats.get(u)!.id, w); sent++; } catch (e) { console.warn('story not sent to', u, e); failed++; }
    }
    const self = this.ownDevicesGroup();
    if (self) await this.sendWire(self.id, w).catch(console.warn);
    this.stories.set(w.id, { id: w.id, owner: this.me!.id, at: w.at, exp: w.at + STORY_HOURS * 3600_000, file, caption: w.caption, seenBy: [] });
    await this.saveStories();
    this.emit();
    return { sent, failed };
  }

  async deleteStory(id: string) {
    const st = this.stories.get(id);
    if (!st || st.owner !== this.me!.id) return;
    this.stories.delete(id);
    await this.saveStories();
    this.emit();
    const targets = [...this.directChats().values(), this.ownDevicesGroup()].filter(Boolean) as Conversation[];
    for (const c of targets) await this.sendWire(c.id, { t: 'story-del', id }).catch(() => {});
    await api('DELETE', `/attachments/${st.file.id}`).catch(() => {});
  }

  async markStorySeen(id: string) {
    const st = this.stories.get(id);
    if (!st || st.seen || st.owner === this.me!.id) return;
    st.seen = true;
    await this.saveStories();
    this.emit();
    const c = this.directChats().get(st.owner);
    if (c) await this.sendWire(c.id, { t: 'story-seen', id }).catch(() => {});
  }

  /** Replies to someone's story as a normal message in our 1:1 chat. Returns the chat id. */
  async replyToStory(id: string, text: string): Promise<string | undefined> {
    const st = this.stories.get(id);
    const c = st && this.directChats().get(st.owner);
    if (!st || !c) return undefined;
    const label = st.caption || (st.file.mime.startsWith('video/') ? 'Video' : 'Photo');
    await this.sendStored(c.id, { t: 'text', id: uuid(), at: Date.now(), text, story: label });
    return c.id;
  }

  async setStoryHidden(userId: string, hidden: boolean) {
    hidden ? this.storyHidden.add(userId) : this.storyHidden.delete(userId);
    this.hiddenState.v = Math.max(Date.now(), this.hiddenState.v + 1);
    this.emit();
    await this.saveHidden();
    await this.syncHidden().catch(console.warn); // tried again by shareGallery
    this.shareGallery().catch(console.error);
  }

  private async applyStoryWire(c: Conversation, userId: string, w: Extract<Wire, { t: 'story' | 'story-del' | 'story-seen' }>, serverAt: string) {
    const mine = userId === this.me!.id;
    if (w.t === 'story') {
      if (this.stories.has(w.id)) return;
      // From a contact over our 1:1 chat, or my own story from my other device.
      const fromContact = !mine && c.kind === 'direct' && !c.request && !c.hidden && this.isContact(userId) && !this.blocked.has(userId);
      if (!(mine ? c.hidden : fromContact)) return;
      if (!/^(image|video)\//.test(w.file?.mime ?? '') || w.file.size > STORY_MAX_BYTES) return;
      const at = Math.min(w.at, Date.parse(serverAt) + 60_000);
      if (at + STORY_HOURS * 3600_000 <= Date.now()) return;
      this.stories.set(w.id, { id: w.id, owner: userId, at, exp: at + STORY_HOURS * 3600_000, file: w.file, caption: typeof w.caption === 'string' ? w.caption.slice(0, 200) : undefined, ...(mine ? { seenBy: [] } : {}) });
    } else if (w.t === 'story-del') {
      const st = this.stories.get(w.id);
      if (!st || st.owner !== userId) return;
      this.stories.delete(w.id);
    } else {
      const st = this.stories.get(w.id);
      if (!st) return;
      if (mine) {
        if (st.owner !== userId) st.seen = true; // I opened it on another device
      } else if (st.owner === this.me!.id && c.kind === 'direct' && !st.seenBy?.some((x) => x.id === userId)) {
        st.seenBy = [...(st.seenBy ?? []), { id: userId, at: Date.parse(serverAt) || Date.now() }];
      } else return;
    }
    await this.saveStories();
    this.emit();
  }

  /**
   * Leaves a group or a channel, or deletes a chat with one person. `both` (a chat with one person only): everything
   * I sent there is taken back from the other person's devices first; if that cannot be sent, nothing is deleted.
   * A deleted chat with one person also loses its messages on this device.
   */
  async leave(convId: string, both = false): Promise<void> {
    // Older chats with the same person that were joined into this one go first, or they would come back as a chat.
    for (const o of [...this.conversations.values()]) if (o.into === convId && !o.left) await this.leave(o.id, both && o.userIds.length === 2 && !this.isOutside(o));
    for (const [id, sh] of [...this.liveShares]) if (sh.conv === convId) await this.stopLive(id);
    const direct = this.conversations.get(convId);
    const wipe = !!direct && direct.kind === 'direct' && !direct.hidden && !direct.saved;
    const old = wipe ? await listMessages<Message>(convId) : [];
    if (both && wipe && !direct!.left) {
      try { await this.sendWire(convId, { t: 'unsend-all', upTo: Date.now() }); }
      catch (e: any) { throw new Error(`The chat was not deleted: ${e?.message ?? 'the request could not be sent'}`); }
      // My files leave the server too, as with "delete for everyone".
      this.offDisk(old.filter((m) => m.mine));
      for (const m of old) { const f = m.mine ? m.file?.id ?? m.onceFile : undefined; if (f) this.removeUpload(f); }
    }
    await this.sendWire(convId, { t: 'leave' }).catch(() => {});
    await this.lock.run(async () => {
      if (this.mls!.hasGroup(convId)) this.mls!.deleteGroup(convId);
      const old = this.conversations.get(convId);
      if (old) this.dropOldGroups(old);
      await this.saveMls();
    });
    const c = this.conversations.get(convId);
    if (c) c.left = true;
    for (const m of old) { await deleteMessage(m.id); if (m.file) fileDelete(m.file.id).catch(() => {}); }
    if (c && wipe) { c.lastText = ''; c.pins = undefined; c.unread = 0; c.news = undefined; }
    await this.saveConversations();
    this.emit();
  }

  // ---------- a 1:1 chat that the other person is not in ----------
  /** Chats whose other person has said goodbye and is being taken out of the group: what is sent now reaches nobody. */
  private goodbyes = new Set<string>();
  /** When to try next to bring the other person into a chat (see withPeer). */
  private peerTry = new Map<string, { n: number; at: number }>();
  private peerTimer?: ReturnType<typeof setTimeout>;

  /**
   * A 1:1 chat with nobody but me in its group: the other person deleted it, or their devices could not be added
   * when it was made. The server takes a message for such a chat like any other, and nobody ever gets it.
   */
  isLonely(c: Conversation | undefined): boolean {
    if (!c || c.kind !== 'direct' || c.hidden || c.saved || c.left || c.into || c.biz || !this.mls?.hasGroup(c.id) || this.isOutside(c)) return false;
    return this.goodbyes.has(c.id) || (this.mls.members(c.id) as Member[]).every((m) => parseIdentity(m.identity).userId === this.me!.id);
  }

  /**
   * Makes sure that the other person is in a 1:1 chat before something is sent there; brings them (back) in if not.
   * False: not possible now (none of their devices has a key left for a new chat until their app is opened again), so
   * the message must wait. `now`: I have just written, so don't wait for the next planned try.
   */
  private async withPeer(convId: string, now = false): Promise<boolean> {
    const c = this.conversations.get(convId);
    if (!this.isLonely(c)) return true;
    const peer = c!.peer;
    if (!peer) throw new Error('The other person is not in this chat any more. Open their profile and press Message.');
    if (this.blocked.has(peer)) throw new Error(`You blocked ${this.nameOf(peer)}.`);
    const planned = this.peerTry.get(convId);
    if (!now && planned && planned.at > Date.now()) return false;
    if (!(await this.directory([peer])).has(peer)) throw new Error(`${this.nameOf(peer)} has no account here any more.`);
    if (this.goodbyes.has(convId)) { await this.removeUser(convId, peer); this.goodbyes.delete(convId); }
    await this.addUsers(convId, [peer]);
    if (!this.isLonely(this.conversations.get(convId))) { this.peerTry.delete(convId); return true; }
    const n = planned?.n ?? 0;
    this.peerTry.set(convId, { n: n + 1, at: Date.now() + [20, 60, 180, 600, 1200][Math.min(n, 4)] * 1000 });
    return false;
  }

  /** The person whose app has to be opened before what I wrote in this chat can go out. */
  waitsFor(c: Conversation): string | undefined {
    return c.peer && this.outbox.some((o) => o.convId === c.id) && this.isLonely(c) ? this.nameOf(c.peer) : undefined;
  }

  /**
   * I deleted this chat, and the other person has written to me again: it comes back, empty, and is looked at like a
   * new chat (a request if I don't know them, nothing if I blocked them). Only they can bring it back, not a late
   * message of my own devices.
   */
  private async writtenAgain(c: Conversation, senderDevice: string | null) {
    const members = (this.mls!.members(c.id) as Member[]).map((m) => parseIdentity(m.identity));
    const adder = members.find((m) => m.deviceId === senderDevice)?.userId;
    if (!adder || adder === this.me!.id || members.some((m) => m.userId !== adder && m.userId !== this.me!.id)) return;
    if (!this.blocked.has(adder)) Object.assign(c, { left: false, into: undefined, peer: adder, request: undefined, requestFrom: undefined, viaLink: undefined, archived: undefined });
    this.screenNewConversation(c, senderDevice);
  }

  // ---------- messaging ----------
  /** Blocks sending while any member's identity key changed and was not acknowledged. */
  blockedBy(convId: string): Contact | undefined {
    const c = this.conversations.get(convId);
    return c?.userIds.map((u) => this.contacts.get(u)).find((x) => x?.changedKey);
  }

  /** A 1:1 chat with someone I blocked. */
  private withBlocked(c: Conversation | undefined): boolean {
    return !!c && c.kind === 'direct' && !c.hidden && c.userIds.some((u) => this.blocked.has(u));
  }
  private directWith(c: Conversation | undefined, userId: string): boolean {
    return !!c && c.kind === 'direct' && !c.hidden && c.userIds.includes(userId);
  }

  /**
   * What a message may do to a closed app on the other side (the server's part: apps/server/src/wakeup.ts). The
   * server cannot read a message, so it wakes closed apps by a push that says only "New activity", and it must be
   * told which messages deserve that. Only what a person would want to be called for does: a message, a call, a
   * reaction, a planned call. A move in a game is `soft`: it wakes somebody only when none of their devices is
   * connected, so playing at the computer does not make the phone in the pocket buzz at every move. Everything
   * the apps tell each other by themselves (read marks, who is online, profiles, lists kept the same on my own
   * devices) wakes nobody. My own other devices are never woken by what I do, except to take a call over.
   */
  private static wakes(w: Wire): 'people' | 'soft' | 'own' | 'none' {
    switch (w.t) {
      case 'text': case 'file': case 'sched-change': case 'story': return 'people';
      case 'call': return w.action === 'end' ? 'none' : 'people';
      case 'reaction': return w.on ? 'people' : 'none';
      case 'callmove': return 'own';
      case 'move': case 'score': case 'sched-rsvp': case 'todo-done': return 'soft';
      default: return 'none';
    }
  }
  /** `may` is asked at the last moment, when nothing can change the chat or my choices any more; false: nothing is sent. */
  private async sendWire(convId: string, w: Wire, quiet = false, staff = false, may?: () => boolean) {
    const wakes = Engine.wakes(w);
    // A server that does not know `soft` yet would wake every closed device at every move: better nobody.
    if (wakes === 'none' || (wakes === 'soft' && !this.config.softSend)) quiet = true;
    // Nothing my app sends by itself may show a blocked person that I am there: no read mark, no "opened", no
    // "seen your story". Only what I do on purpose (and the withdrawal of my photo and status) goes out.
    if ((w.t === 'read' || w.t === 'opened' || w.t === 'story-seen') && this.withBlocked(this.conversations.get(convId))) return;
    const blocked = this.blockedBy(convId);
    if (blocked) throw new Error(`${blocked.name}'s security key changed. Review it before sending.`);
    if (this.isOutside(this.conversations.get(convId))) { this.markOutside(convId); throw new Error(Engine.OUTSIDE_TEXT); }
    // First, so that their apps find my name when this arrives.
    if (Engine.OWN_PRESS.has(w.t)) await this.tellMet(convId);
    try {
      await this.lock.run(async () => {
        if (may && !may()) throw new Error('not for this chat any more');
        const epoch = this.mls!.epoch(convId);
        const ct = this.mls!.encrypt(convId, pad(enc.encode(JSON.stringify(w))));
        await this.saveMls();
        await api('POST', `/conversations/${convId}/messages`, { epoch, payload: b64(ct), ...(quiet ? { quiet: true } : {}), ...(staff ? { staff: true } : {}), ...(!quiet && wakes === 'soft' ? { soft: true } : {}), ...(!quiet && wakes === 'own' ? { own: true } : {}), ...(!quiet && this.config.ring && w.t === 'call' && w.action === 'invite' && w.mode !== 'quiet' && canRingPhone(w.callId) ? { ring: w.callId } : {}) });
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && e.message === 'not a member') { this.markOutside(convId); throw new Error(Engine.OUTSIDE_TEXT); }
      throw e;
    }
    const c = this.conversations.get(convId);
    if (c) c.sentSinceUpdate = (c.sentSinceUpdate ?? 0) + 1;
    // What I write myself is my part in the chat; the server counts the same messages (ring_ok, in the server's
    // api.ts at POST /conversations/:id/messages: not noPush, not soft, not own). Change both together.
    if (c && !c.met && !c.isChannel && !quiet && wakes === 'people') { c.met = true; this.shareProfile().catch(console.error); }
  }
  /** What goes out only when I play or answer myself, though it wakes nobody: a move, a seat taken, a result. */
  private static OWN_PRESS: ReadonlySet<Wire['t']> = new Set(['move', 'score', 'seat', 'prog', 'raceres', 'sched-rsvp']);
  /**
   * My own part in a chat opens my name and photo to the people in it, even with a private profile; a message I
   * write does that on the server by itself. Never called for something the app does without me.
   */
  private async tellMet(convId: string): Promise<void> {
    const c = this.conversations.get(convId);
    if (!c || c.met || c.isChannel) return;
    const was = c.met;
    c.met = true;
    await api('POST', `/conversations/${convId}/met`).then(() => { this.shareProfile().catch(console.error); return this.saveConversations(); }).catch(() => { if (was === undefined) delete c.met; else c.met = was; });
  }
  /** Somebody whose profile was closed to me did something in a chat: their name may have opened, so ask again (not more than every 3 s). */
  private askedOpened = new Map<string, number>();
  /** Also called when somebody appears in a call or a game's room. */
  maybeOpened(userId: string, again = 2): Promise<void> {
    if (userId === this.me?.id || !this.contacts.get(userId)?.closed) return Promise.resolve();
    const last = this.askedOpened.get(userId) ?? 0;
    // Asked a moment ago: the answer may have come just before they acted. Once more, a little later.
    if (Date.now() - last < 3000) return again > 0 ? new Promise((r) => setTimeout(r, 3000 - (Date.now() - last))).then(() => this.maybeOpened(userId, again - 1)) : Promise.resolve();
    this.askedOpened.set(userId, Date.now());
    return this.directory([userId]).then(() => this.emit()).catch(() => {});
  }

  /** Text messages written without a connection. They are kept across restarts and go out in order, once. */
  private outbox: { convId: string; w: Extract<Wire, { t: 'text' }> }[] = [];
  /** Messages written before the server confirmed the session at a fast start (null: confirmed). See fastStart. */
  private early: Set<string> | null = null;
  private flushing = false;
  /** Texts taken back before the server had them, and those that were on their way at least once. */
  private takenBack = new Set<string>();
  private wasSent = new Set<string>();
  private mayGo = (id: string) => () => { if (this.takenBack.has(id)) return false; this.wasSent.add(id); return true; };
  /** Takes back a text that waits for the server. True when it is certain that nobody gets it. */
  async takeBack(id: string): Promise<boolean> {
    this.takenBack.add(id);
    this.outbox = this.outbox.filter((o) => o.w.id !== id);
    await secureSet('outbox', this.outbox);
    const m = await getMessage<Message>(id);
    if (m) await this.dropMessage(m);
    await this.saveConversations();
    this.emit();
    return !this.wasSent.has(id);
  }
  private async flushOutbox() {
    if (this.flushing || !this.outbox.length || this.status !== 'online') return;
    this.flushing = true;
    try {
      const waiting = new Set<string>();
      for (;;) {
        const next = this.outbox.find((o) => !waiting.has(o.convId));
        if (!next) break;
        const { w } = next, convId = this.homeOf(next.convId);
        let failed = false;
        try {
          if (!(await this.withPeer(convId))) { waiting.add(next.convId); continue; }
          // The receiver ignores a message id it already has, so a send whose answer was lost can't duplicate.
          await this.sendWire(convId, w, false, false, this.mayGo(w.id));
        } catch (e) {
          if (e instanceof NetworkError) {
            // Still no connection: try again when it is back, and in a while in case nothing announces it.
            setTimeout(() => this.flushOutbox().catch(console.error), 8000);
            break;
          }
          console.warn('could not send a queued message', e);
          failed = true;
        }
        // By its id: it may have been taken back meanwhile, and then another one is the first.
        this.outbox = this.outbox.filter((o) => o.w.id !== w.id);
        await secureSet('outbox', this.outbox);
        const m = await getMessage<Message>(w.id);
        if (m) {
          delete m.pending;
          if (failed) m.failed = true;
          await putMessage(m);
        }
        this.emit();
      }
      clearTimeout(this.peerTimer);
      const soonest = Math.min(...[...waiting].map((id) => this.peerTry.get(this.homeOf(id))?.at ?? Infinity));
      if (soonest < Infinity) this.peerTimer = setTimeout(() => this.flushOutbox().catch(console.error), Math.max(1000, soonest - Date.now()));
    } finally {
      this.flushing = false;
    }
  }

  private async sendStored(convId: string, w: Extract<Wire, { t: 'text' | 'file' | 'call' }>) {
    const ch = this.conversations.get(convId);
    if (ch?.isChannel && (!this.canPost(ch) || w.t === 'call')) throw new Error(w.t === 'call' ? 'Channels have no calls.' : 'Only the owner and admins can post in this channel.');
    if (w.t !== 'call' && ch?.timer && !ch.saved && !ch.hidden && !(w.t === 'text' && (w.sched || w.todo || w.game || w.duel || w.race))) w.ttl = ch.timer.secs;
    if (w.t === 'text') {
      const blocked = this.blockedBy(convId);
      if (blocked) throw new Error(`${blocked.name}'s security key changed. Review it before sending.`);
      // The message is in the chat at once, with a clock until the server has it: on a slow line it used to
      // appear only when the server had answered, and for those seconds it looked lost.
      await this.applyWire(convId, this.myIdentity, w, new Date().toISOString());
      const shown = await getMessage<Message>(w.id);
      if (shown) {
        shown.pending = true;
        await putMessage(shown);
      }
      this.emit();
      // Behind earlier queued messages, or offline: queue. Otherwise send now and queue only if the network fails.
      // What waits in another chat for its person holds nothing up here.
      let queued = this.status !== 'online' || this.outbox.some((o) => o.convId === convId || !this.peerTry.has(o.convId));
      if (!queued) {
        try {
          if (await this.withPeer(convId, true)) await this.sendWire(convId, w, false, false, this.mayGo(w.id));
          else queued = true;
        } catch (e) {
          if (!(e instanceof NetworkError)) {
            // The server refused it: it leaves the chat again and the person is told why.
            const gone = await getMessage<Message>(w.id);
            if (gone) await this.dropMessage(gone);
            await this.saveConversations();
            this.emit();
            throw e;
          }
          queued = true;
        }
      }
      if (queued && this.takenBack.has(w.id)) return;
      if (queued) {
        this.outbox.push({ convId, w });
        this.early?.add(w.id);
        await secureSet('outbox', this.outbox);
        this.flushOutbox().catch(console.error);
      } else {
        const sent = await getMessage<Message>(w.id);
        if (sent) {
          delete sent.pending;
          await putMessage(sent);
        }
      }
      await this.saveConversations();
      this.emit();
      return;
    }
    if ((w.t === 'file' || w.action === 'invite') && !(await this.withPeer(convId, true))) {
      throw new Error(`${this.nameOf(ch!.peer!)} can't get this yet: their app has to be opened once first. Write a message instead: it waits here and goes out by itself.`);
    }
    await this.sendWire(convId, w);
    await this.applyWire(convId, this.myIdentity, w, new Date().toISOString());
    await this.saveConversations();
    this.emit();
  }

  // ---------- scheduled messages ----------
  /**
   * Written now, sent later. The text stays on this device, in the encrypted store, and is encrypted for the chat
   * only at the moment it goes out: a message encrypted ahead of time could not be read any more once the chat's
   * keys have moved on. So it is this device that sends it, and it must be running (open, or opened later).
   */
  later: LaterMsg[] = [];
  private laterLoaded = false;
  private async loadLater() {
    if (this.laterLoaded) return;
    this.later = (await secureGet<LaterMsg[]>('later').catch(() => undefined)) ?? [];
    this.folders = cleanFolders(await kvGet<Folder[]>('folders').catch(() => undefined));
    // The app stopped in the middle of sending one: it may or may not have gone out, so the person decides.
    for (const x of this.later) if (x.sending && Date.now() - x.sending > 60_000) { delete x.sending; x.missed = true; x.error = 'it may not have been sent, please check the chat'; }
    this.laterLoaded = true;
  }
  private async saveLater() { await secureSet('later', this.later); this.syncWakeups(); this.emit(); }
  laterFor(convId: string): LaterMsg[] { return this.later.filter((x) => x.conv === convId).sort((a, b) => a.when - b.when); }
  async scheduleMessage(convId: string, text: string, when: number) {
    await this.loadLater();
    const t = text.trim().slice(0, 16_000);
    if (!t) throw new Error('Write the message first.');
    if (!validWhen(when) || when <= Date.now()) throw new Error('Choose a time in the future.');
    const c = this.conversations.get(convId);
    if (!c || c.left || !this.canPost(c)) throw new Error('You cannot send to this chat.');
    if (this.later.length >= 100) throw new Error('Too many scheduled messages.');
    this.later.push({ id: uuid(), conv: convId, text: t, when });
    await this.saveLater();
  }
  async changeLater(id: string, change: { text?: string; when?: number }) {
    await this.loadLater();
    const x = this.later.find((l) => l.id === id);
    if (!x) return;
    if (change.when !== undefined) {
      if (!validWhen(change.when) || change.when <= Date.now()) throw new Error('Choose a time in the future.');
      x.when = change.when; delete x.missed; delete x.error;
    }
    if (change.text !== undefined) { const t = change.text.trim().slice(0, 16_000); if (!t) throw new Error('Write the message first.'); x.text = t; }
    await this.saveLater();
  }
  async cancelLater(id: string) {
    await this.loadLater();
    this.later = this.later.filter((l) => l.id !== id);
    await this.saveLater();
  }
  /**
   * Sends one now (the person pressed Send Now, or its time has come). It is first marked as being sent and saved,
   * and removed only after it went out: it can neither go twice nor get lost without a trace if the app stops in between.
   */
  async sendLaterNow(id: string) {
    await this.loadLater();
    const x = this.later.find((l) => l.id === id);
    if (!x || x.sending) return;
    x.sending = Date.now(); delete x.missed; delete x.error;
    await secureSet('later', this.later);
    try {
      await this.sendText(x.conv, x.text);
      this.later = this.later.filter((l) => l.id !== id);
    } catch (e: any) {
      // Not sent (left the chat, a changed security key): it stays, with the reason, for the person to decide.
      delete x.sending; x.missed = true; x.error = String(e?.message ?? e).slice(0, 200);
    }
    await this.saveLater();
  }
  private async checkLater() {
    if (!this.me || !this.session?.approved) return;
    await this.loadLater();
    const now = Date.now();
    const due = this.later.filter((x) => !x.missed && !x.sending && x.when <= now);
    if (!due.length) return;
    // One tab at a time, and the list is read again inside, so two windows of the same account never both send.
    const run = async () => {
      this.later = (await secureGet<LaterMsg[]>('later').catch(() => undefined)) ?? [];
      for (const x of this.later.filter((l) => !l.missed && !l.sending && l.when <= Date.now()).sort((a, b) => a.when - b.when)) {
        if (Date.now() - x.when > LATER_GRACE_MS) { x.missed = true; continue; }
        await this.sendLaterNow(x.id);
      }
      await this.saveLater();
    };
    if (navigator.locks) await navigator.locks.request(`capetown-later-${dbName()}`, { ifAvailable: true }, async (lock) => { if (lock) await run(); });
    else await run();
  }

  /** Pins or unpins a message for everyone in the chat. */
  async pinMessage(convId: string, target: string, on: boolean) {
    const c = this.conversations.get(convId);
    if (!c || !this.canPost(c)) throw new Error('Only the owner and admins can pin here.');
    const w = { t: 'pin' as const, target, on, at: Date.now() };
    await this.sendWire(convId, w);
    await this.applyWire(convId, this.myIdentity, w, new Date().toISOString());
    await this.saveConversations();
    this.emit();
  }

  // ---------- channels ----------
  /** Whose directory entries this device asks for in a chat. A subscriber of a channel asks only about those who run it. */
  peersOf(c: Conversation | undefined, users: string[]): string[] {
    if (!c?.isChannel || this.canPost(c)) return users;
    const run = new Set([this.me!.id, ...(c.channel ? [c.channel.owner, ...c.channel.admins] : [])]);
    return users.filter((u) => run.has(u));
  }
  /** Whether `userId` (default: me) may post in this chat. Always true outside channels. */
  canPost(c: Conversation, userId = this.me?.id ?? ''): boolean {
    if (!c.isChannel) return true;
    return !!c.channel && (c.channel.owner === userId || c.channel.admins.includes(userId));
  }
  isChannelOwner(c: Conversation): boolean { return !!c.isChannel && !!c.channel && c.channel.owner === this.me?.id; }
  private async charterValid(convId: string, ch: Charter): Promise<boolean> {
    try {
      const sig = unb64(ch.sig);
      if (sig.length !== 64 || typeof ch.v !== 'number' || !Number.isFinite(ch.v)) return false;
      const msg = enc.encode(`capetown-channel-v1:${ch.owner}:${ch.by}:${charterText(convId, ch)}`);
      // My own key if I am the owner; otherwise the owner's device key from the certified directory.
      let keyB64: string | undefined;
      if (ch.owner === this.me!.id && ch.by === this.session!.deviceId) keyB64 = b64(this.mls!.raw.signaturePublicKey);
      else {
        keyB64 = (await this.directory([ch.owner])).get(ch.owner)?.devices.find((d) => d.id === ch.by)?.signatureKey;
        // A new identity key of the owner, taken without a press in ordinary chats, must not be able to rewrite
        // who may post here: the channel stays with the key its owner had when this device joined.
        const conv = this.conversations.get(convId), ownerKey = this.contacts.get(ch.owner)?.identityKey;
        if (conv && ownerKey && ch.owner !== this.me!.id) {
          if (!conv.channelOwnerKey) conv.channelOwnerKey = ownerKey;
          else if (conv.channelOwnerKey !== ownerKey) return false;
        }
      }
      if (!keyB64) return false;
      const key = await crypto.subtle.importKey('raw', unb64(keyB64), { name: 'Ed25519' }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'Ed25519' }, key, sig, msg);
    } catch { return false; }
  }
  private signCharter(convId: string, admins: string[], nonce: string, pub?: number): Charter {
    const v = Date.now();
    const base = { owner: this.me!.id, admins: [...new Set(admins)].filter((a) => a !== this.me!.id), v, ...(pub ? { pub: Math.min(pub, v) } : {}) };
    return { ...base, nonce, by: this.session!.deviceId!, sig: b64(this.mls!.signChannelCharter(charterText(convId, base))) };
  }
  private charterRelayed = new Map<string, number>();
  private charterSeen = new Map<string, number>();
  /**
   * Sends the current list, at most twice a minute per channel. Those who run the channel answer at once. A
   * subscriber's device waits 10 to 40 seconds and stays silent if anyone has sent the current list meanwhile, so
   * one replayed old list cannot make a thousand devices answer.
   */
  private relayCharterSoon(convId: string) {
    if (Date.now() - (this.charterRelayed.get(convId) ?? 0) < 30_000) return;
    this.charterRelayed.set(convId, Date.now());
    const c = this.conversations.get(convId);
    const runs = !!c && this.canPost(c);
    const asked = Date.now();
    setTimeout(() => {
      if (!runs && (this.charterSeen.get(convId) ?? 0) >= asked) return;
      this.relayCharter(convId).catch(() => {});
    }, runs ? 500 + Math.random() * 1500 : 10_000 + Math.random() * 30_000);
  }
  // ---------- business accounts ----------
  /**
   * A business is run by several people (lib/business.ts, the server's business.ts). Its chats are ordinary encrypted
   * groups that the server marks as the business's: the company group, and one chat with each customer. Who of the
   * business is in them follows the list of its people: a device of anybody in the business adds those who joined
   * and takes out those who left. The server holds no keys, so it can only say what is to do.
   */
  myBusinesses: MyBusiness[] = [];
  private bizShown = new Map<string, { name: string; logo: string; username: string } | null>();
  inBusiness(id: string): boolean { return this.myBusinesses.some((b) => b.id === id && b.state === 'member'); }
  /** The name and logo of a business for a chat's row: of mine at once, of another one as soon as it was asked for. */
  bizInfo(id: string): { name: string; logo: string; username: string } | undefined {
    const mine = this.myBusinesses.find((b) => b.id === id);
    if (mine) return mine;
    if (!this.bizShown.has(id)) {
      this.bizShown.set(id, null);
      api<{ name: string; logo: string; username: string }>('GET', `/businesses/${id}/shown`).then((b) => { this.bizShown.set(id, { name: b.name, logo: b.logo, username: b.username }); this.emit(); }).catch(() => { setTimeout(() => this.bizShown.delete(id), 60_000); });
    }
    return this.bizShown.get(id) ?? undefined;
  }
  /** The name of a group as lists and notifications say it: a business's chats are named after the business. */
  groupName(c: Conversation): string | undefined {
    if (!c.biz) return c.title;
    const name = this.bizInfo(c.biz.id)?.name || c.biz.name || 'Business';
    if (!c.biz.customer) return name;
    return c.biz.customer === this.me?.id ? name : `${this.nameOf(c.biz.customer)} · ${name}`;
  }
  /** The company group of a business I run: made once, then opened. */
  async businessTeam(id: string): Promise<string> {
    const b = this.myBusinesses.find((x) => x.id === id && x.state === 'member');
    if (!b) throw new Error('You are not in this business.');
    const have = [...this.conversations.values()].find((c) => c.biz?.id === id && !c.biz.customer && !c.left);
    if (have) return have.id;
    if (b.team) throw new Error('The company group is being set up for you. Try again in a moment.');
    if (b.role === 'staff') throw new Error('The owner or an admin opens the company group first.');
    const conv = await this.createConversation('group', [], b.name, false, false, { id, name: b.name, team: true });
    await this.syncBusiness();
    return conv;
  }
  /** My chat with a business, as its customer: one chat that everybody of the business is in. */
  async businessChat(id: string): Promise<string> {
    const have = [...this.conversations.values()].find((c) => c.biz?.id === id && c.biz.customer === this.me!.id && !c.left);
    if (have) return have.id;
    const shown = await api<{ name: string }>('GET', `/businesses/${id}/shown`);
    const { userIds } = await api<{ userIds: string[] }>('GET', `/businesses/${id}/people`);
    return this.createConversation('group', userIds.filter((u) => u !== this.me!.id), undefined, false, false, { id, name: shown.name, team: false });
  }
  private syncingBusiness = false;
  private businessesRead = false;
  private syncBusinessAgain = false;
  /** Reads my businesses anew and does what their chats need: lets in who joined, takes out who left. */
  async syncBusiness(): Promise<void> {
    if (!this.config.businesses || !this.session?.approved || !this.mls) return;
    if (this.syncingBusiness) { this.syncBusinessAgain = true; return; }
    this.syncingBusiness = true;
    try {
      do {
        this.syncBusinessAgain = false;
        const asked = new Set(this.myBusinesses.filter((b) => b.state === 'invited').map((b) => b.id)), first = !this.businessesRead;
        this.myBusinesses = await api<MyBusiness[]>('GET', '/businesses/mine');
        this.businessesRead = true;
        // An invitation that came while the app is open is said once; one that waited is shown in Settings.
        // Somebody I blocked cannot reach me with an invitation either: it is declined without a word.
        for (const b of this.myBusinesses.filter((x) => x.state === 'invited' && x.invitedBy && this.blocked.has(x.invitedBy))) {
          await api('POST', `/businesses/${b.id}/answer`, { accept: false }).catch(() => {});
          this.myBusinesses = this.myBusinesses.filter((x) => x !== b);
        }
        const fresh = first ? undefined : this.myBusinesses.find((b) => b.state === 'invited' && !asked.has(b.id));
        if (fresh) notifyLocal('', undefined, `You are invited to work in ${fresh.name}. Open GateCape, Settings, Businesses to answer.`, 'capetown-business');
        // The server's marks on my chats: a business that was renamed, or one that is gone (its chats are plain groups then).
        if (this.myBusinesses.length || [...this.conversations.values()].some((c) => c.biz)) {
          const list = await api<{ id: string; biz?: Conversation['biz'] }[]>('GET', '/conversations');
          let changed = false;
          for (const m of list) {
            const c = this.conversations.get(m.id);
            if (!c || c.kind !== 'group' || c.isChannel) continue;
            const now = m.biz ? bizMark(m.biz) : undefined;
            if (JSON.stringify(now) !== JSON.stringify(c.biz)) { if (now) c.biz = now; else delete c.biz; changed = true; }
            if (c.biz && c.request && this.inBusiness(c.biz.id)) { c.request = false; delete c.requestFrom; changed = true; }
          }
          if (changed) await this.saveConversations();
        }
        // Chats of a business I am no longer in: the server gives me nothing of them from the moment I was taken
        // out, so they end here too, without waiting for somebody's device to remove mine from the group.
        for (const c of [...this.conversations.values()]) {
          if (!c.biz || c.left || c.biz.customer === this.me!.id || this.inBusiness(c.biz.id)) continue;
          await this.noteLocally(c.id, `You are no longer in ${c.biz.name || 'this business'}. This chat has ended for you.`).catch(() => {});
          await this.lock.run(async () => {
            if (this.mls!.hasGroup(c.id)) this.mls!.deleteGroup(c.id);
            this.dropOldGroups(c);
            c.left = true; c.evicted = true;
            await this.saveMls();
            await this.saveConversations();
          });
        }
        this.emit();
        if (!this.myBusinesses.some((b) => b.state === 'member')) continue;
        const todo = await api<{ conversationId: string; add: string[]; remove: string[] }[]>('GET', '/businesses/sync');
        for (const t of todo) {
          const c = this.conversations.get(t.conversationId);
          if (!c || c.left || !this.mls.hasGroup(c.id)) continue;
          for (const u of t.remove) if (typeof u === 'string' && u !== this.me!.id) await this.removeUser(c.id, u).catch((e) => console.debug('business: could not take', u, 'out of', c.id, e?.message));
          const add = t.add.filter((u) => typeof u === 'string' && !this.blocked.has(u));
          if (add.length) await this.addUsers(c.id, add).catch(async () => {
            for (const u of add) await this.addUsers(c.id, [u]).catch((e) => console.debug('business: could not let', u, 'into', c.id, e?.message));
          });
        }
      } while (this.syncBusinessAgain);
    } finally {
      this.syncingBusiness = false;
    }
  }

  /** A channel: an encrypted group where only the owner and appointed admins post. */
  async createChannel(title: string, userIds: string[]): Promise<string> {
    if (!this.config.channels) throw new Error('Channels need a server update.');
    return this.createConversation('group', userIds, title, true);
  }
  /** Owner only: who else may post. */
  async setChannelAdmins(convId: string, admins: string[]) {
    const c = this.conversations.get(convId);
    if (!c || !this.isChannelOwner(c)) throw new Error('Only the owner can appoint admins.');
    const ch = this.signCharter(convId, admins.filter((a) => c.userIds.includes(a)), c.channel!.nonce, c.channel!.pub);
    await this.sendWire(convId, { t: 'channel', ...ch });
    c.channel = ch;
    await this.saveConversations();
    this.emit();
    // Where the server lets only owner and admins change the group, it has to know the new list.
    await this.syncAdmins(c);
  }
  /** Passes the owner-signed list on to devices that joined (they don't see earlier messages). */
  private async relayCharter(convId: string) {
    const c = this.conversations.get(convId);
    if (!c?.isChannel || !c.channel) return;
    // The owner signs afresh with this device, so the signature can be checked against a device that is still listed.
    const ch = this.isChannelOwner(c) && c.channel.by !== this.session!.deviceId ? this.signCharter(convId, c.channel.admins, c.channel.nonce, c.channel.pub) : c.channel;
    if (ch !== c.channel) c.channel = ch;
    await this.sendWire(convId, { t: 'channel', ...ch }).catch(() => {});
  }

  // ---------- public channels ----------
  /**
   * A channel is private (by invitation) until its owner makes it public, and the owner can switch back at any
   * time. Public means: listed in the catalogue with its name, description and picture, and anyone in GateCape may
   * join without an invitation. It stays the same encrypted group, but with an open door: whoever joins reads
   * what is posted from then on, and the operator of the server can join like anyone else. So a public channel is
   * not private, and the app says so.
   *
   * What makes a channel public is the list its owner signs (Charter.pub), not the server's word: a device lets a
   * newcomer in only if the signed list it holds says "public".
   */
  isPublic(c: Conversation | undefined): boolean { return !!c?.isChannel && !!c.channel?.pub; }
  /** Whether views of posts are counted in this channel: only one that is private, was never public, and has
   *  at most VIEWS_MAX_PEOPLE people. A view reaches every device in the channel, so it stays out of channels
   *  where strangers may sit. */
  viewsOn(c: Conversation | undefined): boolean {
    return !!c?.isChannel && !c.guarded && !this.isPublic(c) && c.userIds.length <= VIEWS_MAX_PEOPLE;
  }
  /** Whether my own views are sent in this channel (see sendRead). */
  sendsViews(c: Conversation): boolean { return this.viewsHow(c) !== null; }
  /** Whether those who run this channel are shown views of its posts. */
  viewsCounted(c: Conversation | undefined): boolean { return !!c?.isChannel && (!!this.config.staffSend || this.viewsOn(c)); }

  /** Owner only: opens the channel to everyone, or makes it private again. `about` is the description for the catalogue. */
  async setChannelPublic(convId: string, on: boolean, about = ''): Promise<void> {
    const c = this.conversations.get(convId);
    if (!c || c.left || !this.isChannelOwner(c)) throw new Error('Only the owner can change this.');
    if (!this.config.publicChannels) throw new Error('Public channels need a server update.');
    const text = about.replace(/\s+/g, ' ').trim().slice(0, CHANNEL_ABOUT_MAX);
    if (on && !c.title?.trim()) throw new Error('Give the channel a name first.');
    // The catalogue first: it is where a moderator's "no" is learned, and when closing, the door shuts before the word goes round.
    await api('PUT', `/channels/${convId}/public`, on ? { public: true, title: c.title!.trim(), about: text, icon: this.iconOf(c) ?? null, admins: c.channel!.admins } : { public: false });
    if (on) c.guarded = true;
    if (!!c.channel!.pub === on) {
      c.pubAbout = on ? text : undefined;
      await this.saveConversations();
      this.emit();
      return;
    }
    const ch = this.signCharter(convId, c.channel!.admins, c.channel!.nonce, on ? Date.now() : undefined);
    try {
      await this.sendWire(convId, { t: 'channel', ...ch });
    } catch (e) {
      // The subscribers were not told: take the catalogue back to what they know.
      if (on) await api('PUT', `/channels/${convId}/public`, { public: false }).catch(() => {});
      throw e;
    }
    c.channel = ch;
    c.pubAbout = on ? text : undefined;
    await this.notePublic(c, ch);
    await this.saveConversations();
    this.emit();
  }

  private async notePublic(c: Conversation, ch: Charter) {
    await putMessage({
      id: `public-${c.id}-${ch.v}`, conv: c.id, at: Math.min(ch.v, Date.now()), from: ch.owner, fromDevice: ch.by, type: 'system',
      text: ch.pub
        ? 'This channel is now public. Anyone in GateCape can find it and join without an invitation, and reads what is posted from now on. Earlier posts stay with those who were here.'
        : 'This channel is now private. New people join by invitation only. Everyone who is here stays.',
      reactions: {}, readBy: [], mine: false,
    } satisfies Message);
  }

  /** What the server holds about my own channel's listing (owner). */
  async channelListing(convId: string): Promise<{ public: boolean; about: string; removed: boolean }> {
    const r = await api<{ public: boolean; about: string; removed: boolean; guarded?: boolean }>('GET', `/channels/${convId}/public`);
    const c = this.conversations.get(convId);
    if (c && r.guarded && !c.guarded) c.guarded = true;
    if (c && r.public && c.pubAbout === undefined) { c.pubAbout = r.about; await this.saveConversations(); }
    // A moderator took it out of the catalogue: nobody can join any more, so the channel says "private" again.
    if (c && r.removed && c.channel?.pub && this.isChannelOwner(c) && !c.left) {
      const ch = this.signCharter(convId, c.channel.admins, c.channel.nonce);
      await this.sendWire(convId, { t: 'channel', ...ch });
      c.channel = ch;
      c.pubAbout = undefined;
      await this.notePublic(c, ch);
      await this.saveConversations();
      this.emit();
    }
    return r;
  }
  /** At start, the owner's device checks that its public channels are still listed. */
  private async checkListings(): Promise<void> {
    if (!this.config.publicChannels) return;
    for (const c of [...this.conversations.values()]) {
      if (this.isPublic(c) && this.isChannelOwner(c) && !c.left) await this.channelListing(c.id).catch(() => {});
      if (c.isChannel && this.isChannelOwner(c) && !c.left) await this.syncAdmins(c).catch(() => {});
    }
  }

  /** The owner's device keeps the catalogue's name and picture in step with the channel's. */
  private listingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private listingSoon(c: Conversation) {
    if (!c.channel?.pub || !this.isChannelOwner(c) || !this.config.publicChannels) return;
    clearTimeout(this.listingTimers.get(c.id));
    this.listingTimers.set(c.id, setTimeout(async () => {
      this.listingTimers.delete(c.id);
      try {
        await requestsOpen();
        const now = this.conversations.get(c.id);
        if (!now || now.left || !now.channel?.pub || !this.isChannelOwner(now) || !now.title?.trim()) return;
        const about = now.pubAbout ?? (await this.channelListing(c.id)).about;
        await api('PUT', `/channels/${c.id}/public`, { public: true, title: now.title.trim(), about, icon: this.iconOf(now) ?? null, admins: now.channel.admins });
      } catch (e) { console.warn('channel listing', e); }
    }, 1500));
  }

  /** The catalogue of public channels, searchable by name and description. */
  listPublicChannels(q = ''): Promise<PublicChannel[]> {
    return api<PublicChannel[]>('GET', `/channels/public?q=${encodeURIComponent(q.trim().slice(0, 100))}`);
  }

  /** Channels I asked to join and am not in yet, with the name the catalogue showed. */
  pendingJoins = new Map<string, { title: string; at: number }>();
  private joinTimer: ReturnType<typeof setInterval> | null = null;
  private joinsAskedAt = 0;

  /**
   * Joins a public channel. The server cannot add anyone to an encrypted group: it passes the request on, and a
   * device of the channel's owner or of an admin adds me, within seconds if one of them is online. Returns true
   * if I am in already.
   */
  async joinChannel(id: string, title: string): Promise<boolean> {
    const have = this.conversations.get(id);
    if (have && !have.left && this.mls!.hasGroup(id)) return true;
    const r = await api<{ state: 'joined' | 'waiting' }>('POST', `/channels/${id}/join`);
    this.pendingJoins.set(id, { title: title.slice(0, 100), at: Date.now() });
    await kvSet('channelJoins', [...this.pendingJoins]);
    const self = this.ownDevicesGroup();
    if (self) this.sendWire(self.id, { t: 'joining', conv: id, title: title.slice(0, 100) }).catch(() => {});
    if (r.state === 'joined') await this.sync().catch(() => {});
    this.resumeJoins();
    this.emit();
    return this.joinedChannel(id);
  }
  joinedChannel(id: string): boolean {
    const c = this.conversations.get(id);
    return !!c && !c.left && !!this.mls?.hasGroup(id);
  }
  async cancelJoin(id: string): Promise<void> {
    this.pendingJoins.delete(id);
    await kvSet('channelJoins', [...this.pendingJoins]);
    await api('DELETE', `/channels/${id}/join`).catch(() => {});
    this.emit();
  }
  /** While I wait, the request is offered again every few seconds for a few minutes; after that, when the app is next opened. */
  private resumeJoins() {
    this.joinsAskedAt = Date.now();
    if (this.joinTimer || !this.pendingJoins.size) return;
    this.joinTimer = setInterval(() => {
      for (const id of [...this.pendingJoins.keys()]) if (this.joinedChannel(id)) this.pendingJoins.delete(id);
      if (!this.pendingJoins.size || Date.now() - this.joinsAskedAt > 3 * 60_000 || !this.session?.approved) {
        clearInterval(this.joinTimer!);
        this.joinTimer = null;
        kvSet('channelJoins', [...this.pendingJoins]).catch(() => {});
        this.emit();
        return;
      }
      if (this.status !== 'online') return;
      for (const [id, j] of [...this.pendingJoins]) {
        // Asked a week ago and still not in: the server has dropped the request too.
        if (Date.now() - j.at > 7 * 86_400_000) { this.pendingJoins.delete(id); continue; }
        api<{ state: string }>('POST', `/channels/${id}/join`)
          .then((r) => { if (r.state === 'joined' && !this.joinedChannel(id)) return this.sync(); })
          .catch((e) => {
            // Not public any more, full, or not for me: stop waiting.
            if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) { this.pendingJoins.delete(id); this.emit(); }
          });
      }
    }, 5000);
  }

  /**
   * Lets in the people who wait to join public channels I run (as owner or admin), and brings in new devices of
   * people who are in already. A newcomer only if the owner-signed list here says the channel is public.
   */
  /** The group's epoch at which a person's device was last added, as this device saw it (not kept across restarts). */
  private lastAdded = new Map<string, number>();
  private servingJoins = false;
  private async serveJoins(): Promise<void> {
    if (this.servingJoins || !this.session?.approved || !this.config.publicChannels || !this.mls) return;
    const runs = (c: Conversation | undefined): c is Conversation => !!c && !!c.isChannel && !!c.guarded && this.canPost(c) && !c.left && !c.request && this.mls!.hasGroup(c.id);
    if (![...this.conversations.values()].some(runs)) return;
    this.servingJoins = true;
    try {
      await requestsOpen();
      for (let round = 0; round < 5; round++) {
        const list = await api<{ conversationId: string; userId: string }[]>('GET', '/channels/joins');
        const by = new Map<string, string[]>();
        for (const j of list) {
          const c = this.conversations.get(j.conversationId);
          if (!runs(c) || typeof j.userId !== 'string') continue;
          if (!this.isPublic(c) && !c.userIds.includes(j.userId)) continue;
          by.set(c.id, [...(by.get(c.id) ?? []), j.userId]);
        }
        for (const [convId, users] of by) {
          // All at once; if one of them cannot be added, the others still are.
          await this.addUsers(convId, users).catch(async () => {
            for (const u of users) await this.addUsers(convId, [u]).catch((e) => console.debug('could not let', u, 'into', convId, e?.message));
          });
        }
        if (list.length < 20) break;
      }
    } finally {
      this.servingJoins = false;
    }
  }

  /**
   * A channel I came into by asking, whose owner-signed list has not arrived after a few minutes: it has not shown
   * that it is the public channel I chose, so it is screened like any invitation from whoever added me.
   */
  private async screenUnproven(): Promise<void> {
    let changed = false;
    for (const c of this.conversations.values()) {
      if (c.askedJoin === undefined || Date.now() - (c.joinedAt ?? 0) < JOIN_PROOF_MS) continue;
      const by = c.askedJoin;
      delete c.askedJoin;
      if (!c.channel?.pub && !c.left) this.screenNewConversation(c, by);
      changed = true;
    }
    if (changed) { await this.saveConversations(); this.emit(); }
  }

  /** The owner tells the server who the admins are, where the server lets only owner and admins change the group. */
  private async syncAdmins(c: Conversation): Promise<void> {
    // In a channel that is or was public the admins may change the group; in every channel their devices get the
    // views of posts. An older server takes the list only for the first kind.
    if (!this.isChannelOwner(c) || c.left || !(this.config.staffSend || (c.guarded && this.config.publicChannels))) return;
    await requestsOpen();
    await api('PUT', `/channels/${c.id}/admins`, { admins: c.channel!.admins });
  }
  private async healPublic(convId: string, since: number): Promise<void> {
    const c = this.conversations.get(convId);
    if (!c || c.left || !this.isChannelOwner(c) || c.channel?.pub) return;
    await requestsOpen();
    const r = await api<{ public: boolean; removed: boolean }>('GET', `/channels/${convId}/public`);
    if (!r.public || r.removed) return;
    const ch = this.signCharter(convId, c.channel!.admins, c.channel!.nonce, since);
    await this.sendWire(convId, { t: 'channel', ...ch });
    c.channel = ch;
    await this.notePublic(c, ch);
    await this.saveConversations();
    this.emit();
  }
  /**
   * In a channel where only the owner and admins change the group, a subscriber's device does not add its user's
   * new devices itself: it asks, the same way a newcomer asks to join.
   */
  private ownDevicesAsked = new Map<string, number>();
  private async askForOwnDevices(c: Conversation): Promise<void> {
    if (Date.now() - (this.ownDevicesAsked.get(c.id) ?? 0) < 10 * 60_000) return;
    const present = new Set((this.mls!.members(c.id) as Member[]).map((m) => m.identity));
    const mine = (await this.directory([this.me!.id])).get(this.me!.id)?.devices ?? [];
    if (!mine.some((d) => !present.has(`${this.me!.id}:${d.id}`))) return;
    this.ownDevicesAsked.set(c.id, Date.now());
    await api('POST', `/channels/${c.id}/join`).catch(() => {});
  }

  /** Owner: removes someone and keeps them out. They cannot ask to join again until the owner adds them. */
  async keepOut(convId: string, userId: string): Promise<void> {
    const c = this.conversations.get(convId);
    if (!c || !this.isChannelOwner(c)) throw new Error('Only the owner can do this.');
    if (this.config.publicChannels) await api('POST', `/channels/${convId}/keep-out`, { userId });
    if (c.channel!.admins.includes(userId)) await this.setChannelAdmins(convId, c.channel!.admins.filter((a) => a !== userId));
    await this.removeUser(convId, userId);
  }

  /**
   * Reports a public channel to GateCape's moderators, from the catalogue or from inside it. `messageIds` are
   * posts I choose to send along, readable.
   */
  async reportChannel(channelId: string, reason: string, note: string, messageIds: string[] = []): Promise<void> {
    const c = this.conversations.get(channelId);
    const evidence: { text: string; at: number; mine: boolean }[] = [];
    for (const id of messageIds.slice(0, 5)) {
      const m = await getMessage<Message>(id);
      if (m && m.conv === channelId && c && this.canPost(c, m.from) && typeof m.text === 'string' && m.text && !m.once) evidence.push({ text: m.text.slice(0, 1000), at: m.at, mine: false });
    }
    await api('POST', '/reports', { channel: channelId, reason, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}), ...(evidence.length ? { evidence } : {}) });
  }

  // People who just joined a public channel see nothing of what was posted before (that is how the encryption
  // works). So those who run the channel hand them its name, its picture and the latest posts made since it
  // became public: one encrypted file, whose key goes round in a small message. Never anything from the time
  // the channel was private.
  private recapWant = new Map<string, Set<string>>();
  private recapTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private recapSeen = new Map<string, number>();
  private recapSoon(convId: string, users: string[]) {
    const c = this.conversations.get(convId);
    if (!users.length || !c || !this.isPublic(c) || !this.canPost(c) || c.left) return;
    const want = this.recapWant.get(convId) ?? new Set<string>();
    for (const u of users) if (u !== this.me!.id) want.add(u);
    this.recapWant.set(convId, want);
    if (this.recapTimers.has(convId) || !want.size) return;
    // The owner's device answers first; an admin's a little later, and only for those nobody has served meanwhile.
    const wait = this.isChannelOwner(c) ? 1500 + Math.random() * 1500 : 6000 + Math.random() * 6000;
    this.recapTimers.set(convId, setTimeout(() => {
      this.recapTimers.delete(convId);
      this.sendRecap(convId).catch((e) => console.warn('channel recap', e));
    }, wait));
  }
  private async sendRecap(convId: string) {
    const c = this.conversations.get(convId);
    const want = this.recapWant.get(convId);
    this.recapWant.delete(convId);
    if (!c || !want || !this.isPublic(c) || !this.canPost(c) || c.left) return;
    const users = [...want].filter((u) => c.userIds.includes(u) && Date.now() - (this.recapSeen.get(`${convId}:${u}`) ?? 0) > 10 * 60_000).slice(0, 100);
    if (!users.length) return;
    await requestsOpen();
    const since = c.channel!.pub!, fileSince = Date.now() - RECAP_FILE_DAYS * 86_400_000;
    const posts = (await listMessages<Message>(convId))
      .filter((m) => (m.type === 'text' || m.type === 'file') && m.at >= since && !m.once && !m.expires && !m.pending && !m.failed && !m.sched && !m.game && !m.duel && !m.race && !m.loc?.live
        && this.canPost(c, m.from) && (m.type === 'text' || (!!m.file && m.at >= fileSince)))
      .sort((a, b) => a.at - b.at).slice(-RECAP_POSTS)
      .map(({ id, at, from, fromDevice, type, text, file, replyTo, edited, sticker, voice, round, album, mysticker, loc, card, fwdFrom }) => ({ id, at, from, fromDevice, type, text, file, replyTo, edited, sticker, voice, round, album, mysticker, loc, card, fwdFrom }));
    const bundle = { v: 1, title: c.title ?? '', icon: this.iconOf(c) ?? null, iconV: c.iconV ?? 0, posts };
    const ref = await encryptAndUpload(new File([JSON.stringify(bundle)], 'recap.json', { type: 'application/json' }), undefined, 7 * 86_400);
    for (const u of users) this.recapSeen.set(`${convId}:${u}`, Date.now());
    await this.sendWire(convId, { t: 'recap', for: users, file: ref }, true);
  }
  private async importRecap(convId: string, ref: FileRef, by: string): Promise<void> {
    if (!ref || typeof ref.id !== 'string' || !(ref.size > 0) || ref.size > RECAP_MAX_BYTES) return;
    await requestsOpen();
    const blob = await downloadAndDecrypt(ref, false);
    if (blob.size > RECAP_MAX_BYTES) return;
    const b = JSON.parse(await blob.text());
    const c = this.conversations.get(convId);
    if (!c || c.left || !this.isPublic(c) || !b || b.v !== 1 || !Array.isArray(b.posts)) return;
    const since = c.channel!.pub!;
    const str = (x: unknown, max: number) => (typeof x === 'string' && x.length <= max ? x : undefined);
    let newest: Message | undefined, oldest: Message | undefined;
    for (const p of b.posts.slice(-RECAP_POSTS)) {
      // What it holds was written by another device: every field is checked like a message that just arrived.
      const id = str(p?.id, 80), from = str(p?.from, 40);
      if (!id || !from || !this.canPost(c, from) || (p.type !== 'text' && p.type !== 'file')) continue;
      if (typeof p.at !== 'number' || !Number.isFinite(p.at) || p.at < since || p.at > Date.now() + 60_000) continue;
      const text = str(p.text, 16_000);
      const file = p.type === 'file' ? recapFile(p.file) : undefined;
      if (p.type === 'file' ? !file : !text && !p.sticker && !p.loc && !p.card) continue;
      if (await getMessage(id)) continue;
      const loc = p.loc && typeof p.loc.lat === 'number' && typeof p.loc.lon === 'number' && Math.abs(p.loc.lat) <= 90 && Math.abs(p.loc.lon) <= 180 && !p.loc.live ? { lat: p.loc.lat, lon: p.loc.lon, ...(typeof p.loc.acc === 'number' ? { acc: p.loc.acc } : {}) } : undefined;
      const card = p.card && str(p.card.id, 40) && str(p.card.name, 100) ? { id: p.card.id, name: p.card.name, ...(str(p.card.username, 40) ? { username: p.card.username } : {}) } : undefined;
      const wave = Array.isArray(p.voice?.wave) && p.voice.wave.length <= 200 && p.voice.wave.every((n: unknown) => typeof n === 'number' && n >= 0 && n <= 31) ? p.voice.wave : null;
      const msg: Message = {
        id, conv: convId, at: p.at, from, fromDevice: str(p.fromDevice, 40) ?? '', type: p.type, reactions: {}, readBy: [], mine: from === this.me!.id,
        ...(text ? { text } : {}), ...(file ? { file } : {}),
        ...(str(p.replyTo, 80) ? { replyTo: p.replyTo } : {}),
        ...(typeof p.edited === 'number' && Number.isFinite(p.edited) ? { edited: Math.min(p.edited, Date.now()) } : {}),
        ...(str(p.sticker, 40) && p.type === 'text' ? { sticker: p.sticker } : {}),
        ...(file && wave && typeof p.voice.dur === 'number' && p.voice.dur >= 0 && p.voice.dur < 7200 ? { voice: { dur: p.voice.dur, wave } } : {}),
        ...(file && typeof p.round?.dur === 'number' && p.round.dur >= 0 && p.round.dur < 7200 ? { round: { dur: p.round.dur } } : {}),
        ...(file && validAlbum(p.album) ? { album: p.album } : {}),
        ...(file && !text && stickerNote(p, file) ? { mysticker: true as const } : {}),
        ...(loc ? { loc } : {}), ...(card ? { card } : {}),
        ...(str(p.fwdFrom, 80)?.trim() ? { fwdFrom: p.fwdFrom.trim() } : {}),
      };
      await putMessage(msg);
      if (!newest || msg.at >= newest.at) newest = msg;
      if (!oldest || msg.at < oldest.at) oldest = msg;
    }
    // These posts did not reach this device from their authors: one person who runs the channel passed them on.
    if (oldest && c.joinedAt) {
      await putMessage({
        id: `recap-${convId}-${c.joinedAt}`, conv: convId, at: oldest.at - 1, from: by, fromDevice: '', type: 'system',
        text: `Earlier posts, from before you joined. ${this.nameOf(by)} passed them on to you.`, reactions: {}, readBy: [], mine: false,
      } satisfies Message);
    }
    // The name and the picture, unless the channel's own messages have brought them already.
    const title = str(b.title, 100)?.trim();
    if (title) c.title = title;
    if (typeof b.iconV === 'number' && Number.isFinite(b.iconV) && b.iconV > (c.iconV ?? 0) && b.iconV <= Date.now() + ICON_AHEAD_MAX && validIcon(b.icon)) { c.icon = b.icon; c.iconV = b.iconV; }
    if (newest && newest.at >= (c.lastMsgAt ?? 0)) {
      c.lastMsgAt = newest.at;
      c.lastText = previewOf(newest, this.nameOf(newest.from));
      c.lastMine = false;
    }
    await this.saveConversations();
    this.emit();
  }

  /** Plans a call. The time, type and topic travel only inside the encrypted message. */
  async scheduleCall(convId: string, when: number, video: boolean, topic?: string, mins?: number) {
    if (!validWhen(when) || when < Date.now()) throw new Error('Choose a time in the future.');
    const t = tidyTopic(topic);
    // What an older app version shows instead of the card. Its time is in UTC, since it cannot be converted there.
    const fallback = `Scheduled ${video ? 'video' : 'voice'} call: ${new Date(when).toISOString().slice(0, 16).replace('T', ' ')} UTC${t ? `. ${t}` : ''}`;
    await this.sendStored(convId, { t: 'text', id: uuid(), at: Date.now(), text: fallback, sched: { when, video, ...(t ? { topic: t } : {}), ...(tidyMins(mins) ? { mins } : {}) } });
  }
  async changeScheduled(convId: string, target: string, change: { when?: number; mins?: number; video?: boolean; topic?: string | null; cancel?: boolean }) {
    if (change.when !== undefined && (!validWhen(change.when) || change.when < Date.now())) throw new Error('Choose a time in the future.');
    const w = { t: 'sched-change' as const, target, at: Date.now(), ...change };
    await this.sendWire(convId, w);
    await this.applyWire(convId, this.myIdentity, w, new Date().toISOString());
    await this.saveConversations();
    this.emit();
  }
  async rsvpScheduled(convId: string, target: string, going: boolean) {
    await this.sendWire(convId, { t: 'sched-rsvp', target, going });
    await this.applyWire(convId, this.myIdentity, { t: 'sched-rsvp', target, going }, new Date().toISOString());
    this.emit();
  }
  // ---------- tasks given in a chat ----------
  /** Gives the people of a chat a task: a card there, and a line under "Assigned to me" in their Tasks. Returns the card's id. */
  async giveTask(convId: string, task: { title: string; due?: string; note?: string }): Promise<string> {
    const c = this.conversations.get(convId), todo = todoFrom(task);
    if (!todo) throw new Error('Give the task a name.');
    if (!this.canForwardTo(c) || c.saved || c.isChannel || c.hidden) throw new Error('A task can be given in a chat with a person or in a group.');
    const id = uuid();
    // What an older app version shows instead of the card.
    await this.sendStored(convId, { t: 'text', id, at: Date.now(), text: `Task: ${todo.title}${todo.due ? ` (due ${todo.due})` : ''}`, todo: { title: todo.title, ...(todo.due ? { due: todo.due } : {}), ...(todo.note ? { note: todo.note } : {}) } });
    return id;
  }
  async tickGiven(convId: string, target: string, done: boolean) {
    const w = { t: 'todo-done' as const, target, done, at: Date.now() };
    await this.sendWire(convId, w);
    await this.applyWire(convId, this.myIdentity, w, new Date().toISOString());
    this.emit();
  }
  private todoIds: Set<string> | null = null;
  /**
   * The tasks of my chats, given by others (`mine` false: "Assigned to me") and by me. The history is searched once;
   * after that the ids are known. Nothing from somebody I have not let in yet, and nothing from a chat I left.
   */
  async givenTasks(): Promise<{ conv: Conversation; m: Message }[]> {
    if (!this.todoIds) {
      const ids = this.todoIds = new Set<string>();
      for (const c of [...this.conversations.values()]) if (!c.hidden && !c.into && !c.isChannel && !c.saved) for (const m of await listMessages<Message>(c.id)) if (m.todo) ids.add(m.id);
    }
    const out: { conv: Conversation; m: Message }[] = [];
    for (const id of [...this.todoIds]) {
      const m = await getMessage<Message>(id), c = m && this.conversations.get(m.conv);
      if (!m?.todo || !c || c.hidden || c.request || c.isChannel || c.left) continue;
      out.push({ conv: c, m });
    }
    return out.sort((a, b) => b.m.at - a.m.at);
  }
  private indexSched(c: Conversation, m: Message) {
    const rest = (c.sched ?? []).filter((x) => x.id !== m.id && x.when > Date.now() - (SCHED_MINS_MAX * 60_000 + 3_600_000));
    if (m.sched) this.schedIds?.add(m.id);
    if (m.sched && schedUpcoming(m.sched)) rest.push({ id: m.id, when: m.sched.when });
    c.sched = rest.length ? rest.sort((a, b) => a.when - b.when) : undefined;
    this.syncWakeups();
  }
  /** Upcoming scheduled calls of all chats, soonest first. */
  async upcomingCalls(): Promise<{ conv: Conversation; m: Message }[]> {
    const out: { conv: Conversation; m: Message }[] = [];
    for (const c of this.conversations.values()) {
      if (c.left || c.hidden || c.request) continue;
      for (const x of c.sched ?? []) {
        const m = await getMessage<Message>(x.id);
        if (m?.sched && schedUpcoming(m.sched)) out.push({ conv: c, m });
      }
    }
    return out.sort((a, b) => a.m.sched!.when - b.m.sched!.when);
  }
  private schedIds: Set<string> | null = null;
  /** All scheduled calls of my chats, past and cancelled ones too, for the calendar. The history is searched once; after that the ids are known. */
  async scheduledCalls(): Promise<{ conv: Conversation; m: Message }[]> {
    if (!this.schedIds) {
      const ids = this.schedIds = new Set<string>();
      for (const c of [...this.conversations.values()]) if (!c.hidden && !c.into && !c.isChannel) for (const m of await listMessages<Message>(c.id)) if (m.sched) ids.add(m.id);
    }
    const out: { conv: Conversation; m: Message }[] = [];
    for (const id of [...this.schedIds]) {
      const m = await getMessage<Message>(id), c = m && this.conversations.get(m.conv);
      // Somebody I have not let in yet puts nothing into my calendar, and a chat I left has no calls to come.
      if (!m?.sched || !c || c.hidden || c.request || c.isChannel || (c.left && m.sched.when > Date.now())) continue;
      out.push({ conv: c, m });
    }
    return out;
  }
  private eventListeners = new Set<(r: EventReminder) => void>();
  private taskListeners = new Set<(r: TaskReminder) => void>();
  onTaskReminder(l: (r: TaskReminder) => void) { this.taskListeners.add(l); return () => { this.taskListeners.delete(l); }; }
  onEventReminder(l: (r: EventReminder) => void) { this.eventListeners.add(l); return () => { this.eventListeners.delete(l); }; }
  private schedListeners = new Set<(r: SchedReminder) => void>();
  onSchedReminder(l: (r: SchedReminder) => void) {
    this.schedListeners.add(l);
    // The reminder clock runs once the app's main screen is up (in a hidden frame of another account too).
    if (!this.schedTimer) { const tick = () => { this.checkSchedReminders().catch(console.error); this.checkLater().catch(console.error); this.sweepExpired().catch(console.error); };
      this.schedTimer = setInterval(tick, 15_000); setTimeout(tick, 1500); this.loadLater().then(() => { this.syncWakeups(); this.emit(); }).catch(() => {}); }
    return () => { this.schedListeners.delete(l); };
  }
  private schedTimer?: ReturnType<typeof setInterval>;
  /**
   * Reminders: 10 minutes before and at the start, each once per device. Never a ring, only a notice.
   * Skipped for a call the person answered "Can't" to.
   */
  private async checkSchedReminders() {
    if (!this.me) return;
    const now = Date.now();
    const key = `${dbName()}.schedfired`;
    let fired: Record<string, number> = {};
    try { fired = JSON.parse(localStorage.getItem(key) ?? '{}'); } catch {}
    let changed = false;
    for (const k of Object.keys(fired)) if (fired[k] < now - 8 * 86_400_000) { delete fired[k]; changed = true; }
    for (const { conv, m } of await this.upcomingCalls()) {
      const sc = m.sched!;
      if (sc.rsvp[this.me.id] === false) continue;
      const kind = now >= sc.when && now < sc.when + 5 * 60_000 ? 'now' : now >= sc.when - 10 * 60_000 && now < sc.when ? 'soon' : null;
      if (!kind) continue;
      const k = `${m.id}:${sc.when}:${kind}`;
      if (fired[k]) continue;
      fired[k] = now; changed = true;
      const title = conv.kind === 'group' ? conv.title ?? 'Group' : this.nameOf(conv.userIds.find((u) => u !== this.me!.id) ?? '');
      notifyLocal(title, conv.kind === 'group' ? conv.title : undefined, kind === 'now' ? `Scheduled call with ${title} starts now` : `Scheduled call with ${title} in 10 minutes`, `sched-${m.id}`);
      for (const l of this.schedListeners) l({ conv: conv.id, id: m.id, when: sc.when, video: sc.video, topic: sc.topic, kind });
    }
    // My own events. A reminder that came due while the app was closed is still given until the event has begun.
    const st = await this.stores().catch(() => null);
    await st?.loadCalendar();
    for (const e of st?.calendarEvents() ?? []) for (const { at, of } of st!.reminders(e, now - 8 * 86_400_000, now + 1)) {
      if (now > (e.day ? of.end : Math.max(at, of.start) + 5 * 60_000)) continue;
      const k = `ev:${e.id}:${of.start}:${e.remind}`;
      if (fired[k]) continue;
      fired[k] = now; changed = true;
      // The notice outside the app does not say which event: what is written in the calendar stays in the app.
      notifyLocal('', undefined, 'A reminder from your calendar', `event-${e.id}`);
      for (const l of this.eventListeners) l({ id: e.id, title: e.title, start: of.start, allDay: !!e.day });
    }
    // My tasks. A reminder that came due while the app was closed is given for a day; an older one is passed over.
    if (this.hasTasks()) {
      const tasks = await this.tasksStore();
      await tasks.loadTasks();
      for (const r of tasks.taskReminders(now - 8 * 86_400_000, now + 1)) {
        const k = `task:${r.id}:${r.at}`;
        if (fired[k]) continue;
        fired[k] = now; changed = true;
        if (r.at < now - 86_400_000) continue;
        // The notice outside the app does not say which task: what is written in a task stays in the app.
        notifyLocal('', undefined, 'A reminder from your tasks', `task-${r.id}`);
        for (const l of this.taskListeners) l({ id: r.id, title: r.title });
      }
    }
    if (changed) localStorage.setItem(key, JSON.stringify(fired));
  }
  private wakeTimer?: ReturnType<typeof setTimeout>;
  private wakeShift(): number {
    const key = `${dbName()}.wakeshift`;
    let v = Number(localStorage.getItem(key));
    if (!localStorage.getItem(key) || !(v >= 0 && v <= 2)) { v = crypto.getRandomValues(new Uint8Array(1))[0] % 3; localStorage.setItem(key, String(v)); }
    return v;
  }
  /**
   * So that a reminder also arrives while the app is closed, this device asks the server to wake it at those
   * moments. The server gets only the times: no chat, no topic, no participants. It deletes each one once sent.
   */
  private syncWakeups() {
    clearTimeout(this.wakeTimer);
    this.wakeTimer = setTimeout(async () => {
      const now = Date.now();
      const times = new Set<number>();
      for (const { m } of await this.upcomingCalls()) {
        if (m.sched!.rsvp[this.me?.id ?? ''] === false) continue;
        // Each device asks for its own slightly earlier minute (0 to 2 before), so equal times on the server
        // say less about who is in the same call. What to show is decided here, on the device.
        const early = this.wakeShift() * 60_000;
        for (const t of [m.sched!.when - 10 * 60_000, m.sched!.when]) if (t - early > now + 30_000) times.add(Math.floor((t - early) / 60_000) * 60_000);
      }
      // A scheduled message needs this device awake too: the notice asks the person to open the app.
      for (const x of this.later) if (!x.missed && x.when > now + 30_000) times.add(Math.floor(x.when / 60_000) * 60_000);
      // My own events: their reminders of the next weeks. The server again gets only the minute.
      const mine = new Set<number>();
      const st = await this.stores().catch(() => null);
      await st?.loadCalendar().catch(() => {});
      for (const e of st?.calendarEvents() ?? []) for (const { at } of st!.reminders(e, now + 30_000, now + 60 * 86_400_000)) mine.add(Math.floor(at / 60_000) * 60_000);
      // And the reminders of my tasks, the same way.
      if (this.hasTasks()) try { const tasks = await this.tasksStore(); await tasks.loadTasks(); for (const r of tasks.taskReminders(now + 30_000, now + 60 * 86_400_000)) mine.add(Math.floor(r.at / 60_000) * 60_000); } catch { /* without them */ }
      // The server takes 40. Calls and scheduled messages come first: a daily event must not push out a call in three weeks.
      const soonest = (s: Set<number>, n: number) => [...s].sort((a, b) => a - b).slice(0, n), calls = soonest(times, 40);
      const list = [...calls, ...soonest(new Set([...mine].filter((t) => !times.has(t))), 40 - calls.length)].sort((a, b) => a - b);
      const sig = list.join(',');
      const key = `${dbName()}.wakeups`;
      if (sig === (localStorage.getItem(key) ?? '')) return;
      // An older server doesn't know this address yet: the reminders then work only while the app is open.
      try { await api('PUT', '/me/wakeups', { times: list }); localStorage.setItem(key, sig); } catch {}
    }, 1500);
  }

  /** One of GateCape's own stickers. `fallback` is what an older app version shows instead. */
  async sendSticker(convId: string, sticker: string, fallback: string) {
    await this.sendStored(convId, { t: 'text', id: uuid(), at: Date.now(), text: fallback, sticker });
  }

  async sendText(convId: string, text: string, replyTo?: string, once?: boolean) {
    await this.sendStored(convId, { t: 'text', id: uuid(), at: Date.now(), text, replyTo, ...(once ? { once: true } : {}) });
  }

  savedChat(): Conversation | undefined {
    // A device linked a moment ago can make a second one before the first arrives. All devices then settle on the
    // same one: the one with notes in it, else the lowest id. The app hides an empty extra one (isSpareSaved).
    return [...this.conversations.values()].filter((c) => c.saved && !c.left && !c.hidden)
      .sort((a, b) => Number(!!b.lastText) - Number(!!a.lastText) || a.id.localeCompare(b.id))[0];
  }
  isSpareSaved(c: Conversation): boolean {
    return !!c.saved && !c.lastText && this.savedChat()?.id !== c.id;
  }

  private openingSaved: Promise<string> | null = null;
  /** Opens Saved Messages, creating it on first use: an encrypted group with only my own devices in it. */
  openSaved(): Promise<string> {
    const have = this.savedChat();
    if (have) return Promise.resolve(have.id);
    this.openingSaved ??= (async () => {
      const id = await this.createConversation('group', [], 'Saved Messages');
      this.conversations.get(id)!.saved = true;
      await this.saveConversations();
      await this.sendWire(id, { t: 'saved' }).catch(console.warn);
      this.emit();
      return id;
    })().finally(() => (this.openingSaved = null));
    return this.openingSaved;
  }

  /** Copies a message to Saved Messages, with a link back to the original. View-once messages can't be saved. */
  async saveMessage(msgId: string, album?: string): Promise<void> {
    const m = await getMessage<Message>(msgId);
    if (!m || m.once || m.expires || m.file?.big || (m.type !== 'text' && m.type !== 'file')) throw new Error("This message can't be saved.");
    const to = await this.openSaved();
    const fwd: Fwd = { conv: m.conv, id: m.id, from: this.nameOf(m.from).slice(0, 80) };
    const base = { id: uuid(), at: Date.now(), fwd };
    if (m.type === 'file' && m.file) {
      // An own copy that the server keeps: the original upload is removed after 30 days, or when its sender deletes it.
      const blob = await downloadAndDecrypt(m.file);
      const file = await encryptAndUpload(new File([blob], m.file.name, { type: m.file.mime }), undefined, undefined, true);
      await this.sendStored(to, { t: 'file', ...base, file, text: m.text, ...(m.voice ? { voice: m.voice } : {}), ...(m.round ? { round: m.round } : {}), ...(m.mysticker ? { mysticker: true as const } : {}), ...(album ? { album } : {}) });
    } else await this.sendStored(to, { t: 'text', ...base, text: m.text ?? '', ...(m.loc ? { loc: { lat: m.loc.lat, lon: m.loc.lon, acc: m.loc.acc } } : {}), ...(m.card ? { card: m.card } : {}) });
  }

  /** Copies several messages to Saved Messages; an album stays an album. */
  async saveMessages(msgIds: string[]): Promise<void> {
    const albums = await this.newAlbums(msgIds);
    for (const id of msgIds) await this.saveMessage(id, albums.get(id));
  }
  /** For copies of messages: photos of one album get a new album id of their own, so nothing ties them to the original. */
  private async newAlbums(msgIds: string[]): Promise<Map<string, string>> {
    const groups = new Map<string, string[]>();
    for (const id of msgIds) {
      const m = await getMessage<Message>(id);
      if (m?.album) { const k = `${m.from}:${m.album}`; groups.set(k, [...(groups.get(k) ?? []), id]); }
    }
    const out = new Map<string, string>();
    for (const ids of groups.values()) if (ids.length > 1) { const a = uuid(); for (const id of ids) out.set(id, a); }
    return out;
  }

  /** What Forward and Save can take: not view once, not a disappearing message, not a call card, not a large file (it lies elsewhere and for a few days only). */
  canForward(m: Message): boolean {
    return (m.type === 'text' || m.type === 'file') && !m.once && !m.expires && !m.sched && !m.todo && !m.file?.big;
  }
  /** Chats a message can be forwarded to. */
  canForwardTo(c: Conversation | undefined): c is Conversation {
    return !!c && !c.left && !c.into && !c.hidden && !c.request && this.canPost(c);
  }
  /**
   * Forwards a message to another chat as a new message of mine, marked "Forwarded from" with the writer's name.
   * It names neither the chat it came from nor the original message, and gives the writer's own name, never the
   * private name I keep for them in my contacts. A file is uploaded again as an own copy, so
   * it does not go away when the original is deleted.
   */
  async forwardMessage(msgId: string, to: string, album?: string): Promise<void> {
    const m = await getMessage<Message>(msgId);
    const c = this.conversations.get(to);
    if (!m || !this.canForward(m)) throw new Error("This message can't be forwarded.");
    if (!this.canForwardTo(c)) throw new Error("You can't send messages to this chat.");
    if (c.saved) return this.saveMessage(msgId, album);
    const base = { id: uuid(), at: Date.now(), fwdFrom: (m.fwdFrom ?? (m.from === this.me?.id ? this.me.name : this.contacts.get(m.from)?.name) ?? 'Unknown').slice(0, 80) };
    if (m.type === 'file' && m.file) {
      const blob = await downloadAndDecrypt(m.file);
      const file = await encryptAndUpload(new File([blob], m.file.name, { type: m.file.mime }), undefined, this.uploadTtl(to));
      if (validThumb(m.file.thumb)) file.thumb = m.file.thumb;
      await this.sendStored(to, { t: 'file', ...base, file, text: m.text, ...(m.voice ? { voice: m.voice } : {}), ...(m.round ? { round: m.round } : {}), ...(m.mysticker ? { mysticker: true as const } : {}), ...(album ? { album } : {}) });
    } else await this.sendStored(to, { t: 'text', ...base, text: m.text ?? '', ...(m.loc ? { loc: { lat: m.loc.lat, lon: m.loc.lon, acc: m.loc.acc } } : {}), ...(m.card ? { card: m.card } : {}), ...(m.sticker ? { sticker: m.sticker } : {}) });
  }

  /** Forwards several messages, in the order given. One that cannot go (deleted meanwhile) does not hold up the rest. */
  async forwardMessages(msgIds: string[], to: string): Promise<void> {
    const failed: Error[] = [];
    const albums = await this.newAlbums(msgIds);
    for (const id of msgIds) await this.forwardMessage(id, to, albums.get(id)).catch((e) => { failed.push(e); });
    if (!failed.length) return;
    throw msgIds.length === 1 ? failed[0] : new Error(`${failed.length} of ${msgIds.length} messages were not forwarded. ${failed[0].message}`);
  }

  /**
   * Live location. The position goes into the chat as an ordinary encrypted message and later ones replace it,
   * at most every 20 seconds, until the time is up or I stop. It runs only while this app is open on this device:
   * a web app gets no position in the background, so closing it ends the sharing (the others see the last
   * position and when it was taken). The server sees that small messages go out regularly and that they need no
   * wake-up, never the position.
   */
  liveShares = new Map<string, { conv: string; until: number; watch: number; beat: ReturnType<typeof setInterval> }>();
  liveIn(convId: string): string | undefined { for (const [id, v] of this.liveShares) if (v.conv === convId) return id; return undefined; }
  async sendLiveLocation(convId: string, loc: Place, span: number) {
    if (!(LIVE_SPANS as readonly number[]).includes(span)) throw new Error('Choose 15 minutes, 1 hour or 8 hours.');
    const c = this.conversations.get(convId);
    if (this.withBlocked(c)) throw new Error('Unblock this person to share a live location.');
    const old = this.liveIn(convId);
    if (old) await this.stopLive(old);
    if (!this.config.quietSend) throw new Error('Live location needs a newer server. Try again later.');
    const id = uuid(), until = Date.now() + span;
    // Written first: if the app dies right after the start, the next start still knows what to end.
    const listed = [...this.liveShares].map(([k, v]) => ({ id: k, conv: v.conv, until: v.until }));
    await secureSet('liveShares', [...listed, { id, conv: convId, until }]);
    await this.sendStored(convId, { t: 'text', id, at: Date.now(), text: 'Live location', loc: { lat: loc.lat, lon: loc.lon, acc: loc.acc, live: { until, at: Date.now() } } });
    // The browser reports positions as they come; the newest one waits here and goes out on the next beat.
    let latest: GeolocationPosition | null = null;
    const watch = navigator.geolocation.watchPosition((p) => { latest = p; }, (e) => { if (e.code === e.PERMISSION_DENIED) void this.stopLive(id); }, { enableHighAccuracy: true, maximumAge: 10_000 });
    const beat = setInterval(async () => {
      if (!this.liveShares.has(id)) return clearInterval(beat);
      // Before every position: the card must still be there and running, and I must still be in the chat.
      // Deleted, expired, cleared, left or removed: nothing more goes out.
      const m = await getMessage<Message>(id).catch(() => undefined);
      const cv = this.conversations.get(convId);
      if (!m?.mine || !m.loc?.live || m.loc.live.ended || Date.now() > until || !cv || cv.left || this.withBlocked(cv) || !this.mls?.hasGroup(convId)) return void this.stopLive(id);
      const p = latest;
      if (!p || !this.liveShares.has(id)) return;
      latest = null;
      const at = Date.now(), lat = p.coords.latitude, lon = p.coords.longitude, acc = Math.round(p.coords.accuracy);
      this.sendWire(convId, { t: 'loc', target: id, lat, lon, acc, at }, true).then(async () => {
        const mm = await getMessage<Message>(id);
        if (mm?.loc?.live && !mm.loc.live.ended) { mm.loc = { lat, lon, acc, live: { ...mm.loc.live, at } }; await putMessage(mm); this.emit(); }
      }).catch(() => {});
    }, LIVE_EVERY);
    this.liveShares.set(id, { conv: convId, until, watch, beat });
    this.emit();
  }
  private dropLive(id: string) {
    const sh = this.liveShares.get(id);
    if (!sh) return;
    navigator.geolocation?.clearWatch(sh.watch); clearInterval(sh.beat);
    this.liveShares.delete(id);
    void secureSet('liveShares', [...this.liveShares].map(([k, v]) => ({ id: k, conv: v.conv, until: v.until })));
  }
  /** Ends a live location of mine (also one started on another of my devices) and tells the chat. */
  async stopLive(id: string) {
    const conv = this.liveShares.get(id)?.conv;
    this.dropLive(id);
    this.emit();
    const m = await getMessage<Message>(id).catch(() => undefined);
    if (m && (!m.mine || !m.loc?.live || m.loc.live.ended)) return;
    if (m?.loc?.live) { m.loc.live.ended = true; await putMessage(m); this.emit(); }
    // Also when my copy of the card is gone (deleted for me, cleared): the others still show it as running.
    const to = m?.conv ?? conv;
    if (to && this.mls?.hasGroup(to)) await this.sendWire(to, { t: 'loc', target: id, at: Date.now(), stop: true }, true).catch(() => {});
  }
  async stopAllLive() { for (const id of [...this.liveShares.keys()]) await this.stopLive(id); }
  /** After a restart nothing is shared any more: say so in the chats where it was running. */
  private async endLeftoverLive() {
    const left = (await secureGet<{ id: string }[]>('liveShares').catch(() => undefined)) ?? [];
    if (!left.length) return;
    await secureSet('liveShares', []);
    for (const l of left) if (!this.liveShares.has(l.id)) await this.stopLive(l.id).catch(() => {});
  }

  /**
   * Games (Apps tab). The card is an ordinary encrypted message in a 1:1 chat; each move is one more. A step is
   * taken only if it is the next one in order, from the player whose turn it is, and the rules allow it. The same
   * check runs for my own steps and for the other person's, on every device.
   */
  games: { id: string; conv: string; kind: GameKind; at: number }[] = [];
  private async listGame(m: Message) {
    if (!m.game || this.games.some((g) => g.id === m.id)) return;
    this.games = [{ id: m.id, conv: m.conv, kind: m.game.kind, at: m.at }, ...this.games].slice(0, 60);
    await secureSet('games', this.games);
  }
  /**
   * One game at a time between two people. Two cards of one chat that name the same last game (`prev`) were
   * started without knowing of each other, at the same moment or while offline: the one started first stays, the
   * other is closed, whatever has happened in it. The choice reads only what came with the two cards (`prev`,
   * the starter's time, the card's id), so every device makes the same one, in whatever order the cards arrive.
   */
  private async settleDoubles(m: Message) {
    const g = m.game!;
    if (g.prev === undefined || g.t === undefined) return;
    for (const e of this.games) {
      if (e.id === m.id || e.conv !== m.conv) continue;
      const o = await getMessage<Message>(e.id), og = o?.game;
      if (!o || !og || og.prev !== g.prev || og.t === undefined || Math.abs(og.t - g.t) > DOUBLE_WINDOW) continue;
      const lost = og.t < g.t || (og.t === g.t && o.id < m.id) ? m : o;
      if (lost.game!.over?.why === 'double') continue;
      lost.game!.over = { why: 'double' };
      delete lost.game!.offer;
      await putMessage(lost);
    }
  }
  /** Every game of a chat that this device holds, the one started last first. */
  private async gamesOf(convId: string): Promise<Message[]> {
    const ms = await Promise.all(this.games.filter((e) => e.conv === convId).map((e) => getMessage<Message>(e.id).catch(() => undefined)));
    const when = (x: Message) => x.game!.t ?? x.at;
    return ms.filter((x): x is Message => !!x?.game).sort((a, b) => when(b) - when(a) || (a.id < b.id ? 1 : -1));
  }
  /** The unfinished game of a chat, if there is one (the one started last, should older chats hold several). */
  async runningGame(convId: string): Promise<Message | undefined> {
    return (await this.gamesOf(convId)).find((x) => !x.game!.over);
  }
  /**
   * May I call this game off, with no winner? Yes while nobody has moved, and when the other person is to move
   * and nothing has happened in it for three days: a game somebody walked away from must not block a new one.
   */
  canDropGame(m: Message): boolean {
    const g = m.game, c = this.conversations.get(m.conv);
    if (!g || g.over || !c) return false;
    if (!g.moves.length) return true;
    const black = c.userIds.find((u) => u !== g.white) ?? '';
    return toMove(g, black) !== this.me!.id && Date.now() - (g.touched ?? m.at) >= LEFT_AFTER;
  }
  private applyGameStep(m: Message, c: Conversation, userId: string, w: { n: number; mv?: unknown; act?: unknown }, at: number): boolean {
    const g = m.game!, n = g.moves.length;
    if (!this.gameStepInner(m, c, userId, w)) return false;
    g.touched = Date.now();
    if (g.moves.length === n + 1) {
      // The thinking time of this move: from the move before it (or the start of the game) to now. A game from
      // before the times were kept starts counting here, with nothing for its earlier moves.
      const spent = g.spent?.length === n ? g.spent : Array<number>(n).fill(0);
      const from = g.spent?.length === n ? g.last ?? g.t ?? m.at : at;
      g.spent = [...spent, Math.max(0, at - from)];
      g.last = Math.max(from, at);
    }
    return true;
  }
  private gameStepInner(m: Message, c: Conversation, userId: string, w: { n: number; mv?: unknown; act?: unknown }): boolean {
    const g = m.game!;
    if (c.kind !== 'direct' || !c.userIds.includes(userId)) return false;
    const black = c.userIds.find((u) => u !== g.white);
    if (!black) return false;
    // A game that was called off and given up at the same moment: giving up counts, on both devices.
    if (g.over && !(g.over.why === 'left' && w.act === 'resign')) return false;
    // Calling off, like giving up, does not depend on the move count. Every device takes it; the app offers it
    // only where canDropGame allows.
    if (w.act === 'drop') { g.over = { why: 'left' }; delete g.offer; return true; }
    // Giving up and draw talk do not depend on the move count, so they come out the same on both sides
    // whatever order they and a move cross in. An offer stands until it is answered: if a move cleared it, an
    // offer and a move that cross would leave it standing on one side only, and an Accept there would end the
    // game for one person and not for the other.
    if (w.act === 'resign') { g.over = { why: 'resign', winner: userId === g.white ? black : g.white }; delete g.offer; return true; }
    if (w.act === 'offer') {
      if (g.offer === userId) return false;
      if (g.offer) { g.over = { why: 'agreed' }; delete g.offer; return true; } // both offered at once: that is an agreement
      g.offer = userId;
      return true;
    }
    if (w.act === 'accept' || w.act === 'decline') {
      if (!g.offer || g.offer === userId) return false;
      if (w.act === 'accept') g.over = { why: 'agreed' };
      delete g.offer;
      return true;
    }
    if (w.act !== undefined) return false;
    if (w.n !== g.moves.length) return false; // not the next move: late, repeated or made up
    if (typeof w.mv !== 'string' || w.mv.length > (g.kind === 'salvo' ? NET_MOVE_MAX : 40) || g.moves.length >= MAX_MOVES) return false;
    if (toMove(g, black) !== userId || !legalNext(g, w.mv)) return false;
    g.moves = [...g.moves, w.mv];
    const over = endAfter(g, black);
    if (over) { g.over = over; delete g.offer; }
    return true;
  }
  /** Starts a game with the other person of a 1:1 chat. `white`: who moves first. */
  async startGame(convId: string, kind: GameKind, white: 'me' | 'them', code?: string): Promise<string> {
    const c = this.conversations.get(convId);
    if (!c || c.kind !== 'direct' || c.saved || c.hidden || c.userIds.length !== 2) throw new Error('Games are played in a chat with one person.');
    const id = uuid(), them = c.userIds.find((u) => u !== this.me!.id)!;
    const had = await this.gamesOf(convId), open = had.find((x) => !x.game!.over);
    if (open) throw new Error(`Your game of ${gameName(open.game!.kind)} with ${this.nameOf(them)} is not finished yet. One game at a time: finish it first.`);
    await this.sendStored(convId, { t: 'text', id, at: Date.now(), text: `${gameName(kind)}: open GateCape to play`, game: { kind, white: white === 'me' ? this.me!.id : them, prev: had[0]?.id ?? '', ...(code && GAME_CODE.test(code) ? { code } : {}) } });
    return id;
  }
  private async gameStep(msgId: string, step: { mv?: string; act?: 'resign' | 'offer' | 'accept' | 'decline' | 'drop' }) {
    const m = await getMessage<Message>(msgId);
    const c = m && this.conversations.get(m.conv);
    if (!m?.game || !c) throw new Error('This game is no longer here.');
    if (this.withBlocked(c)) throw new Error('Unblock this person to go on with the game.');
    if (step.act === 'drop' && !this.canDropGame(m)) throw new Error('This game cannot be called off now.');
    const before: Game = { ...m.game, moves: [...m.game.moves] };
    const w = { t: 'move' as const, target: msgId, n: m.game.moves.length, ...step, at: Date.now() };
    if (!this.applyGameStep(m, c, this.me!.id, w, w.at)) throw new Error(step.mv ? 'That move is not possible.' : 'That is not possible now.');
    c.news = undefined; // whoever moves has seen the move before
    // Kept first, then sent: if the app closes in between, the board still shows my move and sends it again when
    // it is opened (gameNudge). If the server refuses, the step is taken back.
    await putMessage(m);
    this.emit();
    try { await this.sendWire(m.conv, w); } catch (e) {
      if (navigator.onLine !== false && !(e instanceof TypeError)) {
        const now = await getMessage<Message>(msgId);
        if (now?.game && now.game.moves.length === m.game.moves.length) { now.game = before; await putMessage(now); this.emit(); }
        throw e;
      }
    }
  }
  gameMove(msgId: string, mv: string) { return this.gameStep(msgId, { mv }); }
  gameAct(msgId: string, act: 'resign' | 'offer' | 'accept' | 'decline' | 'drop') { return this.gameStep(msgId, { act }); }
  /** Sends my last move once more, in case it never left this device. The other side ignores a move it has. */
  async gameNudge(msgId: string) {
    const m = await getMessage<Message>(msgId);
    const c = m && this.conversations.get(m.conv);
    if (!m?.game || !c || m.game.over || !m.game.moves.length || this.withBlocked(c)) return;
    const black = c.userIds.find((u) => u !== m.game!.white);
    if (!black || lastMover(m.game, black) !== this.me!.id) return;
    await this.sendWire(m.conv, { t: 'move', target: msgId, n: m.game.moves.length - 1, mv: m.game.moves[m.game.moves.length - 1], ...(m.game.last ? { at: m.game.last } : {}) }, true).catch(() => {});
  }

  /**
   * Challenges (lib/games/duel.ts). The card is an ordinary encrypted message in a chat with one person or a
   * group; it carries the game and a seed, so everyone plays the same board. A result is one more encrypted
   * message that names the card. Each person's first result stands, on every device.
   */
  duels: { id: string; conv: string; game: DuelGameId; at: number }[] = [];
  private async listDuel(m: Message) {
    if (!m.duel || this.duels.some((d) => d.id === m.id)) return;
    this.duels = [{ id: m.id, conv: m.conv, game: m.duel.game, at: m.at }, ...this.duels].slice(0, 60);
    await secureSet('duels', this.duels);
  }
  private applyScore(m: Message, c: Conversation, userId: string, w: { v?: unknown; done?: unknown }, at: number): boolean {
    const d = m.duel!;
    if (c.saved || c.hidden || c.isChannel || !c.userIds.includes(userId)) return false;
    if (d.scores[userId] || Object.keys(d.scores).length >= MAX_SCORES) return false;
    const r = resultFrom(d.game, w);
    if (!r) return false;
    d.scores = { ...d.scores, [userId]: { ...r, at: Number.isFinite(at) ? at : Date.now() } };
    return true;
  }
  /** Who is playing which challenge right now and how far they are (by card id, then user id). In memory only. */
  duelLive = new Map<string, Record<string, Live>>();
  private dropProgress(msgId: string, userId: string) {
    const of = this.duelLive.get(msgId);
    if (!of?.[userId]) return;
    const { [userId]: _gone, ...rest } = of;
    if (Object.keys(rest).length) this.duelLive.set(msgId, rest); else this.duelLive.delete(msgId);
  }
  /**
   * May my progress in a challenge be shown to this chat? Not when I hide my online status from its people (progress
   * says "in the app right now"), and not in a large chat (one stored message per member device for each update).
   */
  duelLiveAllowed(c: Conversation | undefined): boolean {
    if (!c || c.saved || c.hidden || c.isChannel || c.left || c.userIds.length > LIVE_MAX_MEMBERS) return false;
    return this.lastSeenPolicy !== 'nobody' && this.presenceAllowed(c);
  }
  /**
   * May a game window join the game's room (chat and voice) by itself, without a press? Being in the room shows
   * that I am at the game right now, so the rule is the one for live progress, and never with somebody I blocked.
   */
  gameRoomAllowed(c: Conversation | undefined): boolean {
    return this.duelLiveAllowed(c) && !c!.request && !this.withBlocked(c);
  }
  private liveOut = new Map<string, { last: number; sentV: number; v: number; n: number; timer?: ReturnType<typeof setTimeout> }>();
  /**
   * My progress in a challenge I am playing. Goes out at most every PROG_EVERY ms, only when the number changed,
   * and without waking closed apps. Losing one does not matter: the next one, or the result, follows.
   */
  duelProgress(msgId: string, v: number) {
    if (!Number.isInteger(v) || v < 0) return;
    const o = this.liveOut.get(msgId) ?? { last: 0, sentV: -1, v, n: 0 };
    o.v = v;
    this.liveOut.set(msgId, o);
    if (o.timer || o.v === o.sentV) return;
    const send = async () => {
      o.timer = undefined;
      if (o.v === o.sentV || o.n >= LIVE_MAX_SENDS || !this.liveOut.has(msgId)) return;
      const m = await getMessage<Message>(msgId).catch(() => undefined);
      const c = m && this.conversations.get(m.conv);
      if (!m?.duel || !c || !this.duelLiveAllowed(c) || m.duel.scores[this.me!.id] || this.withBlocked(c) || navigator.onLine === false) return;
      o.sentV = o.v; o.last = Date.now(); o.n++;
      await this.sendWire(m.conv, { t: 'prog', target: msgId, v: o.sentV }, true).catch(() => {});
    };
    o.timer = setTimeout(() => { void send(); }, Math.max(0, o.last + PROG_EVERY - Date.now()));
  }
  /** While my game is open and nothing changes (thinking over a puzzle), the last number is said again now and then, so I stay on the others' lists. */
  duelProgressBeat(msgId: string) {
    const o = this.liveOut.get(msgId);
    if (!o || document.hidden) return;
    o.sentV = -1;
    this.duelProgress(msgId, o.v);
  }
  /** My game of a challenge is closed or over: nothing more goes out for it. */
  duelProgressEnd(msgId: string) {
    const o = this.liveOut.get(msgId);
    if (o?.timer) clearTimeout(o.timer);
    this.liveOut.delete(msgId);
  }
  /** Sends a challenge into a chat with one person or a group. Returns the card's id. */
  async startDuel(convId: string, game: DuelGameId, opt: string): Promise<string> {
    const c = this.conversations.get(convId), spec = duelSpec(game);
    if (!c || !spec || c.saved || c.hidden || c.isChannel || c.left || c.userIds.length < 2) throw new Error('A challenge goes into a chat with one person or a group.');
    if (!spec.opts.some((o) => o.id === opt)) opt = spec.opts[0].id;
    if (this.withBlocked(c)) throw new Error('Unblock this person to send a challenge.');
    const id = uuid(), what = optName(game, opt);
    await this.sendStored(convId, { t: 'text', id, at: Date.now(), text: `${spec.name} challenge${what ? ` (${what})` : ''}: open GateCape to play`, duel: { game, opt, seed: newSeed() } });
    return id;
  }
  /**
   * Races between people (lib/games/race.ts, lib/raceLink.ts). The card is an ordinary encrypted message in a chat
   * with one person or a group; it carries the race's id and the track, nothing else. Returns the card's id.
   */
  async startRace(convId: string, track: RaceTrack, code?: string): Promise<string> {
    const c = this.conversations.get(convId);
    if (!c || c.saved || c.hidden || c.isChannel || c.left || c.userIds.length < 2) throw new Error('A race goes into a chat with one person or a group.');
    if (!isRaceTrack(track)) track = 'meadow';
    if (isTable(track) && c.userIds.length < 3) throw new Error('Preferans needs three people: choose a group.');
    if (this.withBlocked(c)) throw new Error('Unblock this person to race them.');
    const id = uuid();
    await this.sendStored(convId, { t: 'text', id, at: Date.now(), text: track === SEA ? 'Pirates, a battle at sea: open GateCape to join' : track === MAZE ? 'Bomber, a maze with bombs: open GateCape to join' : track === BEACH ? 'Volleyball on the beach: open GateCape to join' : track === ISLE ? 'Builder, an island of cubes: open GateCape to join' : isTable(track) ? 'Preferans for three: open GateCape to join' : `Rally (${TRACKS.find((t) => t.id === track)!.name}): open GateCape to join`, race: { id: newRaceId(), track, ...(track === ISLE ? { host: this.myIdentity } : {}), ...(code && GAME_CODE.test(code) ? { code } : {}) } });
    return id;
  }
  /** The race is over: its result goes to the chat, once. Sent by the device that drove the computer's cars. */
  async raceFinish(msgId: string, rows: RaceRow[]) {
    const m = await getMessage<Message>(msgId);
    const c = m && this.conversations.get(m.conv);
    if (!m?.race || !c || m.race.res || c.left) return;
    const ok = raceResultFrom(m.race.track)(rows, c.userIds, this.me!.id);
    if (!ok) return;
    m.race.res = ok; m.race.by = this.me!.id;
    await putMessage(m);
    this.emit();
    await this.sendWire(m.conv, { t: 'raceres', target: msgId, rows: ok }).catch(() => {});
  }
  /** At a table of cards: when somebody's result on the card is another one than this device has on its own sheet, its own is shown here. */
  async raceOwnResult(msgId: string, rows: RaceRow[]) {
    const m = await getMessage<Message>(msgId);
    const key = (r: RaceRow[]) => r.map((x) => `${x.u}/${x.t}/${x.x ?? ''}`).sort().join();
    if (!m?.race?.res || key(m.race.res) === key(rows)) return;
    m.race.res = rows; m.race.by = this.me!.id;
    await putMessage(m); this.emit();
  }
  /** Takes a seat at a table of cards with the keys this device made for that match. Once: a second word would not count. */
  async raceSeat(msgId: string, pk: string) {
    const m = await getMessage<Message>(msgId);
    const c = m && this.conversations.get(m.conv), who = this.myIdentity;
    if (!m?.race || !c || c.left || m.race.seats?.[who]) return;
    await this.sendWire(m.conv, { t: 'seat', target: msgId, pk });
    const now = await getMessage<Message>(msgId); if (!now?.race) return;
    (now.race.seats ??= {})[who] ??= pk;
    await putMessage(now); this.emit();
  }
  /** The devices ("user:device") that are in the chat now, and may play: a person whose security key changed must be accepted first. */
  raceDevices(convId: string): string[] {
    const all = (this.mls!.members(convId) as Member[]).map((m) => m.identity);
    return all.filter((i) => !this.contacts.get(parseIdentity(i).userId)?.changedKey);
  }
  /** A race's result in a few words, for lists. */
  raceLine(r: Race): string {
    const first = r.res?.[0];
    return first ? `${first.u ? (first.u === this.me?.id ? 'You' : this.nameOf(first.u)) : 'The computer'} won${r.track === BEACH ? ` ${first.t}:${r.res![1].t}` : isTable(r.track) ? '' : first.t ? ` in ${raceClock(first.t / 100)}` : ''}` : raceName(r);
  }
  /** My game of a challenge has ended. Kept first, then sent; if it does not get out, duelNudge sends it later. */
  async duelFinish(msgId: string, r: DuelResult) {
    const m = await getMessage<Message>(msgId);
    const c = m && this.conversations.get(m.conv);
    if (!m?.duel || !c) throw new Error('This challenge is no longer here.');
    const me = this.me!.id;
    this.duelProgressEnd(msgId);
    if (m.duel.scores[me]) return;
    if (!this.applyScore(m, c, me, r, Date.now())) throw new Error('That result cannot be sent.');
    m.duel.unsent = true;
    await putMessage(m);
    this.emit();
    await this.duelNudge(msgId);
  }
  /** Sends my result if it has not left this device yet. Other devices ignore a result they have. */
  async duelNudge(msgId: string) {
    const m = await getMessage<Message>(msgId);
    const c = m && this.conversations.get(m.conv);
    const mine = m?.duel?.scores[this.me!.id];
    if (!m?.duel?.unsent || !c || !mine || c.left || this.withBlocked(c)) return;
    try { await this.sendWire(m.conv, { t: 'score', target: msgId, v: mine.v, ...(mine.done ? { done: true } : {}) }); } catch { return; }
    const now = await getMessage<Message>(msgId);
    if (now?.duel?.unsent) { delete now.duel.unsent; await putMessage(now); this.emit(); }
  }

  /** Sends my position once. The text is what older app versions show. */
  async sendLocation(convId: string, loc: Place) {
    await this.sendStored(convId, { t: 'text', id: uuid(), at: Date.now(), text: `Location: ${loc.lat.toFixed(5)}, ${loc.lon.toFixed(5)}`, loc });
  }

  /**
   * Shares one of my contacts as a card with their name and @username: no email and no photo. Writing to the
   * person goes through the normal path, so someone with a private profile still gets a message request first.
   */
  async sendContact(convId: string, userId: string) {
    let ct = this.contacts.get(userId);
    // Their name may have opened to me since I last asked.
    if (ct?.closed) { await this.directory([userId]).catch(() => {}); ct = this.contacts.get(userId); }
    if (!ct) throw new Error('This person is not in your contacts.');
    const card: Card = { id: ct.id, name: ct.name.slice(0, 80), username: ct.username ?? undefined };
    await this.sendStored(convId, { t: 'text', id: uuid(), at: Date.now(), text: `Contact: ${card.name}${card.username ? ` (@${card.username})` : ''}`, card });
  }

  /** `id`: the message's id, when the caller may have to send it again. Receivers ignore an id they already have. */
  async sendFile(convId: string, file: FileRef, text?: string, once?: boolean, media?: { id?: string; voice?: { dur: number; wave: number[] }; round?: { dur: number }; album?: string }) {
    if (once && file.thumb) { file = { ...file }; delete file.thumb; }
    const { id, ...note } = media ?? {};
    await this.sendStored(convId, { t: 'file', id: id ?? uuid(), at: Date.now(), file, text, ...(once ? { once: true } : {}), ...note });
  }

  /** A sticker the person made (the Sticker maker). An older version of the app shows it as a photo. */
  async sendMySticker(convId: string, file: FileRef) {
    await this.sendStored(convId, { t: 'file', id: uuid(), at: Date.now(), file, mysticker: true });
  }

  /**
   * Uploads that will never be sent (the window was closed, a photo taken out): deleted from the server. Their ids
   * are kept until that has worked, because it is often a lost connection that leads here.
   */
  dropUploads(ids: string[] = []): Promise<void> {
    return (this.dropping = this.dropping.then(async () => {
      const list = [...new Set([...((await kvGet<string[]>('dropUploads')) ?? []), ...ids])].slice(-200);
      if (!list.length) return;
      await kvSet('dropUploads', list);
      const left: string[] = [];
      for (const id of list) await api('DELETE', `/attachments/${id}`).catch((e) => { if (!(e instanceof ApiError && e.status === 404)) left.push(id); });
      await kvSet('dropUploads', left);
    }).catch((e) => console.warn('uploads not removed', e)));
  }
  private dropping: Promise<void> = Promise.resolve();
  /** Deletes a file I sent from where it lies: a large one from Share-IT, which only the device that sent it can do. */
  private removeUpload(id: string): void {
    dropBig(bigConfig(this.config), id).then((big) => { if (!big) return api('DELETE', `/attachments/${id}`); }).catch(() => {});
  }

  /** Removes a message from this device and fixes the chat's preview line. */
  private async dropMessage(m: Message) {
    // A live location of mine ends with its card: before the card goes, so the stop still reaches the chat.
    if (this.liveShares.has(m.id)) await this.stopLive(m.id);
    await deleteMessage(m.id);
    const pc = this.conversations.get(m.conv);
    if (pc?.pins?.some((x) => x.id === m.id)) { pc.pins = pc.pins.filter((x) => x.id !== m.id); if (!pc.pins.length) pc.pins = undefined; }
    if (m.file) fileDelete(m.file.id).catch(() => {}); // the local copy goes with the message
    // A file in Saved Messages is my own kept upload: deleting the note frees it on the server too.
    if (m.file && m.mine && this.conversations.get(m.conv)?.saved) this.removeUpload(m.file.id);
    const c = this.conversations.get(m.conv);
    if (!c || m.at < c.lastAt) return;
    const rest = (await listMessages<Message>(m.conv)).filter((x) => x.type !== 'system').sort((a, b) => a.at - b.at);
    const last = rest[rest.length - 1];
    c.lastText = last ? previewOf(last, this.nameOf(last.from)) : '';
    c.lastMine = last ? last.mine && last.type !== 'call' : false;
    c.lastReadBy = last?.readBy ?? [];
    if (last) c.lastAt = last.at;
    c.lastMsgAt = last?.at;
  }

  /**
   * Makes a chat's line in the list agree with its newest message: the time, whose it is and who has read it.
   * Does nothing for a chat with no messages on this device. Returns whether anything changed.
   */
  private async repairPreview(c: Conversation): Promise<boolean> {
    if (c.hidden) return false;
    const msgs = (await listMessages<Message>(c.id)).filter((x) => x.type !== 'system');
    if (!msgs.length) return false;
    const last = msgs.reduce((a, b) => (b.at >= a.at ? b : a));
    const mine = last.mine && last.type !== 'call';
    const readBy = mine ? last.readBy ?? [] : [];
    const same = c.lastAt === last.at && c.lastMsgAt === last.at && !!c.lastMine === mine && (c.lastReadBy ?? []).join() === readBy.join();
    if (same) return false;
    // A chat whose time is older than its newest message keeps its text: only a too-late time or a wrong tick is put right.
    if (c.lastAt < last.at || !c.lastText) c.lastText = previewOf(last, this.nameOf(last.from));
    c.lastAt = last.at;
    c.lastMsgAt = last.at;
    c.lastMine = mine;
    c.lastReadBy = readBy;
    return true;
  }

  /** Once per device: chat lines that an older version left with a time and a tick of no message are put right. */
  private async repairPreviewsOnce() {
    if (await kvGet<boolean>('previewFix1')) return;
    let changed = false;
    for (const c of this.conversations.values()) changed = (await this.repairPreview(c).catch(() => false)) || changed;
    await kvSet('previewFix1', true);
    if (changed) { await this.saveConversations(); this.emit(); }
  }

  /** Changes the text of my own message (or the caption of my file) for everyone. */
  async editMessage(msgId: string, text: string): Promise<void> {
    const m = await getMessage<Message>(msgId);
    if (!m || !m.mine) throw new Error('You can edit only your own messages.');
    const w = { t: 'edit' as const, target: msgId, text: text.trim(), at: Date.now() };
    if (m.type === 'text' && !w.text) throw new Error('A message needs some text.');
    await this.sendWire(m.conv, w);
    await this.applyWire(m.conv, this.myIdentity, w, new Date().toISOString());
    await this.saveConversations();
    this.emit();
  }

  /** Deletes a message here only, or (my own messages) for everyone, including its file on the server. */
  async deleteMessageFor(msgId: string, everyone: boolean): Promise<void> { return this.deleteMessagesFor([msgId], everyone); }

  /** The same for several messages at once. */
  async deleteMessagesFor(msgIds: string[], everyone: boolean): Promise<void> {
    const list: Message[] = [];
    for (const id of msgIds) { const m = await getMessage<Message>(id); if (m) list.push(m); }
    if (!list.length) return;
    if (everyone && list.some((m) => !m.mine)) throw new Error('You can delete only your own messages for everyone.');
    if (!everyone) {
      const self = this.ownDevicesGroup();
      if (self) this.sendWire(self.id, { t: 'hide', targets: list.map((m) => m.id) }).catch(console.warn);
    }
    try {
      for (const m of list) {
        if (everyone) {
          await this.sendWire(m.conv, { t: 'delete', target: m.id });
          const fileId = m.file?.id ?? m.onceFile;
          if (fileId) this.removeUpload(fileId);
          this.offDisk([m]);
        }
        await this.dropMessage(m);
      }
    } finally {
      // Also when the network ends in the middle: what is gone is gone, and the screen says so.
      await this.saveConversations();
      this.emit();
    }
  }

  /**
   * Finds messages by their text. It runs entirely on this device, over the locally stored (decrypted) history:
   * nothing that is searched for ever leaves the device.
   */
  async searchMessages(query: string, convId?: string, limit = 80): Promise<Message[]> {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const convs = convId ? [convId] : [...this.conversations.values()].filter((c) => !c.hidden).map((c) => c.id);
    const out: Message[] = [];
    for (const id of convs) {
      for (const m of await listMessages<Message>(id)) {
        if (m.once || (m.type !== 'text' && m.type !== 'file')) continue;
        if (m.text?.toLowerCase().includes(q) || (m.file && !m.voice && !m.round && !m.mysticker && m.file.name.toLowerCase().includes(q))) out.push(m);
      }
    }
    return out.sort((a, b) => b.at - a.at).slice(0, limit);
  }

  /**
   * Marks a view-once message as opened: erases its content on this device, tells my other devices to do the
   * same and tells the sender. Call it once the content is in hand (a file already downloaded and decrypted).
   */
  async markOnceOpened(msgId: string): Promise<void> {
    const m = await getMessage<Message>(msgId);
    if (!m || !m.once || m.mine || m.opened) return;
    m.opened = true;
    delete m.text;
    delete m.file;
    await putMessage(m);
    this.emit();
    await this.sendWire(m.conv, { t: 'opened', target: msgId }).catch(console.warn);
  }

  async react(convId: string, target: string, emoji: string, on: boolean) {
    await this.sendWire(convId, { t: 'reaction', target, emoji, on });
    await this.applyWire(convId, this.myIdentity, { t: 'reaction', target, emoji, on }, new Date().toISOString());
    this.emit();
  }

  /** Turns disappearing messages on (seconds) or off (0) for a chat. Applies to messages sent from now on. */
  async setTimer(convId: string, secs: number) {
    const c = this.conversations.get(convId);
    if (!c || c.saved || c.hidden || c.left) throw new Error("This chat can't have a timer.");
    if (!this.canPost(c)) throw new Error('Only the owner and admins can set this here.');
    if (secs !== 0 && !validTtl(secs)) throw new Error('Choose a time between 5 seconds and 31 days.');
    const w = { t: 'timer' as const, secs };
    await this.sendWire(convId, w);
    await this.applyWire(convId, this.myIdentity, w, new Date().toISOString());
    await this.saveConversations();
    this.emit();
  }

  /**
   * Deletes the messages whose time is up, on this device. Every device does this by itself: there is nothing
   * the server could do, and nothing to wait for. Runs at start and every few seconds while the app is open.
   */
  private sweeping = false;
  /**
   * The time used for expiry: this device's clock, but never earlier than the newest server time it has seen,
   * so that setting the clock back does not keep messages alive.
   */
  private seenTime = 0;
  private seenSaved = 0;
  private now(): number {
    if (!this.seenTime) this.seenTime = Number(localStorage.getItem(`${dbName()}.seentime`)) || 1;
    // A stored time far ahead of this device's clock is not believed (see sawServerTime).
    return this.seenTime <= Date.now() + SEEN_AHEAD_MAX ? Math.max(Date.now(), this.seenTime) : Date.now();
  }
  private sawServerTime(t: number) {
    // At most a day ahead of this device's own clock: a wrong or hostile time far in the future would otherwise
    // make every disappearing message on this device vanish, for good. So a bad time costs at most a day of
    // lifetime, and setting the clock back by more than a day still does not keep messages.
    if (!Number.isFinite(t) || t > Date.now() + SEEN_AHEAD_MAX || t <= this.now()) return;
    this.seenTime = t;
    if (t - this.seenSaved > 60_000) { this.seenSaved = t; try { localStorage.setItem(`${dbName()}.seentime`, String(t)); } catch { /* private mode */ } }
  }
  /** For an upload: how long the server should keep the file of a message sent to this chat now (undefined: the usual rule). */
  uploadTtl(convId: string): number | undefined {
    const t = this.conversations.get(convId)?.timer?.secs;
    return t && t + 3600 <= 30 * 86_400 ? t + 3600 : undefined;
  }
  async sweepExpired() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const now = this.now();
      let changed = false;
      for (const c of this.conversations.values()) {
        if (!c.nextExpiry || c.nextExpiry > now) continue;
        let next = Infinity;
        for (const m of await listMessages<Message>(c.id)) {
          if (!m.expires) continue;
          if (m.expires > now) { next = Math.min(next, m.expires); continue; }
          // My own upload goes from the server too (otherwise it would stay there until the 30 day rule).
          const fid = m.file?.id ?? m.onceFile;
          if (m.mine && fid) this.removeUpload(fid);
          await this.dropMessage(m);
        }
        c.nextExpiry = next === Infinity ? undefined : next;
        changed = true;
      }
      if (changed) { await this.saveConversations(); this.emit(); }
    } finally { this.sweeping = false; }
  }

  async setTitle(convId: string, title: string) {
    await this.sendWire(convId, { t: 'meta', title });
    const c = this.conversations.get(convId)!;
    c.title = title;
    this.listingSoon(c);
    await this.saveConversations();
    this.emit();
  }

  /** The picture to show for a group or channel, if it has one. */
  iconOf(c: Conversation): string | undefined {
    return c.kind === 'group' && !c.saved && c.icon?.startsWith('data:image/jpeg;base64,') ? c.icon : undefined; // checked in full when it arrived
  }

  /**
   * Sets (or with null removes) the picture of a group or channel, for everyone in it. In a channel only the owner
   * and admins can; every other device checks that itself. The picture goes only into the encrypted group.
   */
  async setIcon(convId: string, icon: string | null) {
    const c = this.conversations.get(convId);
    if (!c || c.kind !== 'group' || c.saved || c.hidden || c.left) throw new Error("This chat can't have a picture.");
    if (!this.canPost(c)) throw new Error('Only the owner and admins can change the picture here.');
    if (icon !== null && !validIcon(icon)) throw new Error('This picture cannot be used.');
    if (icon === null && !c.icon) return;
    const v = Math.max(this.now(), (c.iconV ?? 0) + 1);
    await this.sendWire(convId, { t: 'icon', icon, v });
    c.icon = icon;
    c.iconV = v;
    this.listingSoon(c);
    await this.saveConversations();
    this.emit();
  }

  async markRead(convId: string) {
    const c = this.conversations.get(convId);
    if (!c) return;
    if (!c.unread && !c.news) return; // nothing changed: emitting here would make the caller's effect run again, in a loop
    c.unread = 0;
    c.news = undefined;
    await this.saveConversations();
    this.emit();
    // In a channel this goes out too: the owner and admins see who has viewed a post, other subscribers do not.
    if (!c.left && !c.request && !(c.kind === 'direct' && c.userIds.some((u) => this.blocked.has(u)))) await this.sendRead(c).catch(() => {});
  }
  /**
   * Tells the chat how far I have read. In a channel this is a "view", meant for its owner and admins:
   * - 'staff': the server hands it to their devices only, so no other subscriber's device ever gets it. Works in
   *   every channel, public ones too.
   * - 'group' (a server without that): it travels to every device in the channel like a message, so it is sent
   *   only in a small channel that was never public (viewsOn) and only by someone who shows everyone when they
   *   are online.
   * Nothing is sent by someone who switched views off (shareViews).
   */
  viewsHow(c: Conversation): 'staff' | 'group' | null {
    if (!c.isChannel || !this.shareViews) return null;
    if (this.config.staffSend) return this.viewsUntold ? null : 'staff';
    return this.config.quietSend && this.viewsOn(c) && this.presenceAllowed(c) ? 'group' : null;
  }
  private async sendRead(c: Conversation) {
    if (!c.isChannel) return this.sendWire(c.id, { t: 'read', upTo: Date.now() });
    const how = this.viewsHow(c);
    if (!how) return;
    if (how === 'staff') {
      // The other subscribers never get these messages, and each one moves my sending key one step on. Their
      // devices can skip only so many steps (2000) before they could no longer read a reaction of mine, so within
      // one epoch of the group I send a limited number.
      const e = this.mls!.epoch(c.id);
      const sent = c.viewsSent?.e === e ? c.viewsSent.n : 0;
      if (sent >= VIEWS_PER_EPOCH) return;
      c.viewsSent = { e, n: sent + 1 };
    }
    await this.sendWire(c.id, { t: 'read', upTo: Date.now(), ...(how === 'staff' ? { name: this.me?.name?.slice(0, 80) } : {}) }, true, how === 'staff');
  }
  /** "Show channel owners what I have viewed": a choice of this device. Not chosen: on, unless I show nobody when I am online. */
  get shareViews(): boolean {
    const v = localStorage.getItem(`${dbName()}.views`);
    return v ? v === 'on' : this.lastSeenPolicy !== 'nobody';
  }
  setShareViews(on: boolean) {
    localStorage.setItem(`${dbName()}.views`, on ? 'on' : 'off');
    this.emit();
  }
  /**
   * Someone who does not show everyone when they are online has told no stranger so far when they are in the app.
   * A view would tell a channel's owner exactly that. So from such a device nothing is sent until its owner has
   * been told in a channel, once, what the owner of a channel sees, and has let it stand (answerViewsNotice).
   * Having made the choice in Settings counts as well.
   */
  private get viewsUntold(): boolean {
    return this.lastSeenPolicy !== 'everyone' && !localStorage.getItem(`${dbName()}.views`) && !localStorage.getItem(`${dbName()}.viewsTold`);
  }
  /** Whether this channel shows that one-time line now. */
  viewsNoticeDue(c: Conversation | undefined): boolean {
    return !!c?.isChannel && !!c.channel && !c.left && !c.request && !this.canPost(c) && !!this.config.staffSend && this.shareViews && this.viewsUntold;
  }
  /** The answer to that line: let it stand (views are sent from now on, this channel's first) or switch views off. */
  async answerViewsNotice(convId: string, on: boolean) {
    localStorage.setItem(`${dbName()}.viewsTold`, '1');
    if (!on) return this.setShareViews(false);
    this.emit();
    const c = this.conversations.get(convId);
    if (c && !c.left && !c.request) await this.sendRead(c).catch(() => {});
  }

  setOpenConversation(id: string | null) {
    this.openConv = id;
  }

  typingPing(convId: string) {
    if (this.withBlocked(this.conversations.get(convId))) return;
    if (this.conversations.get(convId)?.isChannel) return;
    api('POST', `/conversations/${convId}/typing`).catch(() => {});
  }

  messages(convId: string): Promise<Message[]> {
    return listMessages<Message>(convId).then((l) => l.map((m) => {
      const ok = soundMessage(m);
      if (ok !== m) putMessage(ok).catch(() => {});
      return ok;
    }).sort((a, b) => a.at - b.at));
  }

  // ---------- calls ----------
  /** The id of a call on this device's phone screen. */
  phoneCallId(callId: string): string { return phoneCallId(callId, this.session?.deviceId ?? ''); }
  /** A call's id is a UUID, because the iPhone's call screen knows calls by nothing else. */
  async callInvite(convId: string, video: boolean, callId: string = uuid(), mode?: CallMode): Promise<string> {
    await this.sendStored(convId, { t: 'call', id: uuid(), at: Date.now(), action: 'invite', callId, video, ...(mode ? { mode } : {}) });
    return callId;
  }

  async callEnd(convId: string, callId: string, video: boolean) {
    await this.sendStored(convId, { t: 'call', id: uuid(), at: Date.now(), action: 'end', callId, video }).catch(() => {});
  }

  /**
   * Adds someone to a running 1:1 call: a new MLS group with all three is created,
   * the call continues there (fresh keys from the new group), and the 1:1 chat tells
   * the other participant to follow.
   */
  async moveCallToGroup(convId: string, callId: string, video: boolean, newUserId: string): Promise<{ groupId: string; callId: string }> {
    const c = this.conversations.get(convId)!;
    const others = c.userIds.filter((u) => u !== this.me!.id && u !== newUserId);
    const groupId = await this.createConversation('group', [...others, newUserId]);
    const toCallId = await this.callInvite(groupId, video);
    await this.sendStored(convId, { t: 'call', id: uuid(), at: Date.now(), action: 'move', callId, video, to: groupId, toCallId });
    return { groupId, callId: toCallId };
  }

  /** Re-announces a running group call, e.g. for someone just added to the group. */
  async callReinvite(convId: string, callId: string, video: boolean) {
    await this.callInvite(convId, video, callId);
  }

  sasListeners = new Set<(convId: string, from: string, w: SasWire) => void>();
  sendSas(convId: string, w: SasWire): Promise<void> {
    return this.sendWire(convId, w);
  }
  /** MLS exporter secret for the call verification code (a different label than the media key). */
  sasSecret(convId: string, context: string): Uint8Array {
    return this.mls!.exportSecret(convId, 'capetown-sas', enc.encode(context), 32);
  }
  /**
   * The group a call runs in: the chat's own, or an older chat with the same person that was joined into it, when
   * the other side called there (its app has not joined the two yet). Room and keys are those of that group.
   */
  private callGroups = new Map<string, string>();
  callGroup(convId: string, callId: string): string {
    const c = this.conversations.get(convId), g = this.callGroups.get(callId) ?? (c?.activeCall?.callId === callId ? c.activeCall.group : undefined);
    return g && c?.peer && this.homeOf(g) === convId && this.onlyUs(g, c.peer) ? g : convId;
  }
  epochOf(convId: string): number {
    return this.mls!.epoch(convId);
  }

  /** Media key for a call: MLS exporter over the conversation's current epoch. */
  /**
   * Which MLS ciphersuite the chat's group really runs on. The names are written out here for the two suites
   * this app can create: CLASSICAL and POST_QUANTUM in crates/mls-wasm/src/lib.rs. Change both places together,
   * or the call screen names a suite the chat does not use.
   */
  groupCrypto(convId: string): { pq: boolean; kem: string; cipher: string; hash: string; signature: string; epoch: number } {
    const pq = this.mls!.isPq(convId);
    return pq
      ? { pq, kem: 'ML-KEM-768 + X25519', cipher: 'AES-256-GCM', hash: 'SHA-384', signature: 'Ed25519', epoch: this.mls!.epoch(convId) }
      : { pq, kem: 'X25519', cipher: 'ChaCha20-Poly1305', hash: 'SHA-256', signature: 'Ed25519', epoch: this.mls!.epoch(convId) };
  }

  callKey(convId: string, callId: string): { key: Uint8Array; epoch: number } {
    return {
      key: this.mls!.exportSecret(convId, 'capetown-call', enc.encode(callId), 32),
      epoch: this.mls!.epoch(convId),
    };
  }

  async callToken(convId: string, callId: string, kind?: 'data'): Promise<{ url: string; token: string; room: string }> {
    // Entering a call or a game's room is my own press: the people there get my name before they see me in it.
    await this.tellMet(convId);
    return api('POST', '/calls/token', { conversationId: convId, callId, ...(kind ? { kind } : {}) });
  }
  /** The secret from which the devices of a race make their packet keys (lib/raceLink.ts): the MLS exporter over the chat's current epoch, under a label of its own. */
  raceSecret(convId: string, raceId: string, label: RaceLabel = 'capetown-race'): { secret: Uint8Array; epoch: number } {
    return { secret: this.mls!.exportSecret(convId, label, enc.encode(raceId), 32), epoch: this.mls!.epoch(convId) };
  }

  // ---------- push ----------
  /** Why push can't be enabled here, or null if it can. */
  pushBlocker(): 'ios-install' | 'unsupported' | 'not-configured' | null {
    if (nativeApp()) return !nativeCan('push') ? 'unsupported' : this.config.nativePush ? null : 'not-configured';
    if (!this.config.vapidPublicKey) return 'not-configured';
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
    if (ios && !standalone) return 'ios-install';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return 'unsupported';
    return null;
  }

  /** Must be called from a tap (iOS requires a user gesture for the permission prompt). */
  async enablePush(): Promise<boolean> {
    if (this.pushBlocker()) return false;
    if (nativeApp()) {
      const p = await nativePush(true);
      if (p.state !== 'on') throw new Error('Notifications are off for GateCape. Switch them on in the iPhone\'s Settings, Apps, GateCape, Notifications.');
      await this.syncPush(true);
      return true;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked for this site in your browser settings.' : 'Notifications were not allowed.');
    await this.syncPush(true);
    return true;
  }

  /**
   * Makes sure the server has this browser's push address for THIS device. The permission belongs to the browser,
   * but the server keeps the address per device: a second account, or a device linked again, has the permission
   * and yet no address on the server until this runs. Called at every start; asks nothing of the person.
   */
  /**
   * Tells the server which chats must not wake this account by push: the 1:1 chats with people I blocked. The
   * server learns "no push for this chat" and nothing about why (the person chose this on 2026-12-22).
   */
  async syncQuietChats(): Promise<void> {
    if (!this.config.quietChats || !this.session?.approved) return;
    // Also chats I deleted and those the person has left: a message of theirs can bring one back (withPeer), and
    // whoever is blocked wakes no closed app with it.
    const ids = [...this.conversations.values()].filter((c) => this.withBlocked(c) || (c.kind === 'direct' && !c.hidden && !!c.peer && this.blocked.has(c.peer) && c.userIds.every((u) => u === this.me!.id))).map((c) => c.id).sort().slice(0, 500);
    const sig = ids.join(',');
    if (((await kvGet<string>('quietPosted')) ?? '') === sig) return;
    await api('PUT', '/me/quiet-chats', { ids });
    await kvSet('quietPosted', sig);
  }

  /** Notices are allowed on this device, as far as known without asking (Settings). */
  pushAllowed(): boolean {
    return nativeApp() ? this.nativeAllowed : typeof Notification !== 'undefined' && Notification.permission === 'granted';
  }
  private nativeAllowed = false;
  /**
   * The iPhone app: Apple's addresses of this phone go to the server. The one for calls needs no permission, so
   * calls ring even for somebody who wants no notices. The hidden accounts cannot ask the app; the open one leaves
   * the addresses for them.
   */
  private async syncNativePush(force: boolean): Promise<boolean> {
    await startNative();
    if (!this.config.nativePush || !this.session?.deviceId || !this.session.approved) return false;
    let p: { state: string; alert: string | null; voip: string | null };
    if (isBackground) p = JSON.parse(localStorage.getItem('capetown.nativepush') ?? 'null') ?? { state: 'ask', alert: null, voip: null };
    else {
      if (!nativeCan('push')) return false;
      p = await nativePush();
      localStorage.setItem('capetown.nativepush', JSON.stringify(p));
      if (this.nativeAllowed !== (p.state === 'on')) { this.nativeAllowed = p.state === 'on'; this.emit(); }
    }
    const alert = p.state === 'on' ? p.alert : null;
    if (!alert && !p.voip) return false;
    await requestsOpen();
    const mark = `${dbName()}.pushsent`, sig = `${this.session.deviceId}|${alert}|${p.voip}`;
    const [was, at] = (localStorage.getItem(mark) ?? '').split('||');
    if (!force && was === sig && Date.now() - Number(at) < 86_400_000) return !!alert;
    await api('POST', '/push/native', { alert, voip: p.voip });
    localStorage.setItem(mark, `${sig}||${Date.now()}`);
    return !!alert;
  }

  async syncPush(force = false): Promise<boolean> {
    if (nativeApp()) return this.syncNativePush(force);
    if (this.pushBlocker() || Notification.permission !== 'granted' || !this.session?.deviceId || !this.session.approved) return false;
    await requestsOpen();
    const reg = await navigator.serviceWorker.ready;
    const key = this.config.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/');
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key + '='.repeat((4 - (key.length % 4)) % 4)) }));
    const mark = `${dbName()}.pushsent`, sig = `${this.session.deviceId}|${sub.endpoint}`;
    // Sent again once a day even when nothing changed, in case the server lost it.
    const [was, at] = (localStorage.getItem(mark) ?? '').split('||');
    if (!force && was === sig && Date.now() - Number(at) < 86_400_000) return true;
    await api('POST', '/push/subscribe', sub.toJSON());
    localStorage.setItem(mark, `${sig}||${Date.now()}`);
    return true;
  }

  /** What stands between this device and a notification, in words for Settings. Null: nothing found. */
  async pushProblem(): Promise<string | null> {
    const b = this.pushBlocker();
    if (b) return b === 'ios-install' ? 'Notifications work only in the app installed on the Home Screen.' : b === 'not-configured' ? 'Notifications are not set up on this server.' : "This browser doesn't support notifications.";
    if (nativeApp()) return this.nativeAllowed ? null : 'Notifications are not enabled yet.';
    if (Notification.permission === 'denied') return 'Notifications are blocked for GateCape in the browser. Allow them in the site settings (the icon left of the address) and reload.';
    if (Notification.permission !== 'granted') return 'Notifications are not enabled yet.';
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
    if (!reg) return 'The part of the app that receives notifications is not running. Reload the app.';
    return null;
  }

  /** Settings, "Send test notification": refreshes the address on the server, then asks the server for one push. */
  async testPush(): Promise<string> {
    const p = await this.pushProblem();
    if (p) return p;
    await this.syncPush(true);
    const { result } = await api<{ result: string }>('POST', '/push/test');
    if (result === 'sent') return 'Sent. A notification "Test notification" should appear within a few seconds, with your system\'s sound. If nothing appears, the browser or the system is holding it back: check that notifications are allowed for the browser in the system settings and that Do Not Disturb or Focus is off.';
    if (result === 'off') return 'Notifications are not set up on this server.';
    if (result === 'gone' || result === 'no-subscription') return 'The server had no working address for this device. It was just renewed: press the button once more.';
    return 'The push service did not accept the message. Try again in a minute.';
  }
}

export function deviceName(): string {
  const ua = navigator.userAgent;
  // The Linux terminal client (apps/terminal) runs this engine too and brings the name its owner gave it.
  const terminal = /^CapeTownTerminal\/.* name=(\S*)$/.exec(ua);
  if (terminal) return decodeURIComponent(terminal[1]) || 'Terminal on Linux';
  const browser = /EdgiOS\/|Edg\//.test(ua) ? 'Edge' : /FxiOS\/|Firefox\//.test(ua) ? 'Firefox' : /CriOS\/|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return `${browser}${os ? ' on ' + os : ''}`;
}

/** Checks the voice, round-video or album details of a received file message. */
function mediaNote(w: { voice?: unknown; round?: unknown; album?: unknown; once?: unknown }): Pick<Message, 'voice' | 'round' | 'album'> {
  const num = (x: unknown) => (typeof x === 'number' && isFinite(x) ? Math.max(0, Math.min(3600, x)) : 0);
  const v = w.voice as { dur?: unknown; wave?: unknown } | undefined;
  const r = w.round as { dur?: unknown } | undefined;
  if (v && typeof v === 'object') {
    const wave = Array.isArray(v.wave) ? v.wave.slice(0, 64).map((x) => Math.max(1, Math.min(31, Math.round(num(x))))) : [];
    return { voice: { dur: num(v.dur), wave } };
  }
  if (r && typeof r === 'object') return { round: { dur: num(r.dur) } };
  if (validAlbum(w.album) && w.once !== true) return { album: w.album };
  return {};
}

/** Whether a received file may stand in the chat as a sticker: said so by its sender, and a small picture. Anything else is shown as the file it is. */
/** The largest file that is shown as a sticker. */
export const STICKER_FILE_MAX = 1_000_000;
const stickerNote = (w: { mysticker?: unknown }, f: FileRef): boolean => w.mysticker === true && !f.big && f.size > 0 && f.size <= STICKER_FILE_MAX && (f.mime === 'image/webp' || f.mime === 'image/png');

/** Checks the optional place or contact card of a received text message. */
export const VIEWS_MAX_PEOPLE = 20;
const VIEWS_PER_EPOCH = 1000;
/** What only the owner and admins of a channel may send. Reactions, leaving and "I have viewed up to here" stay open to everyone. */
const CHANNEL_POST_WIRES = new Set(['recap', 'loc', 'text', 'file', 'call', 'edit', 'delete', 'meta', 'icon', 'timer', 'sched-change', 'sched-rsvp', 'pin', 'story', 'story-del', 'profile', 'gallery', 'presence']);
/** One open game invitation link of mine: its code and when it was made. */
export interface GameCode { code: string; at: number }
const GAME_CODE = /^[A-Za-z0-9_-]{22,64}$/;
const GAME_CODES_MAX = 5;
const GAME_CODE_MS = 7 * 86_400_000;
/** The codes that still count: well formed, less than a week old, the newest few. */
function cleanGameCodes(list: unknown, spent: GameCode[] = []): GameCode[] {
  if (!Array.isArray(list)) return [];
  const now = Date.now(), seen = new Set<string>(spent.map((x) => x.code));
  return list
    .filter((x): x is GameCode => !!x && typeof x.code === 'string' && GAME_CODE.test(x.code) && typeof x.at === 'number' && x.at <= now + 60_000 && now - x.at < GAME_CODE_MS)
    .filter((x) => !seen.has(x.code) && !!seen.add(x.code))
    .map((x) => ({ code: x.code, at: x.at }))
    .sort((a, b) => b.at - a.at)
    .slice(0, GAME_CODES_MAX);
}
/** Spent codes worth remembering: for a week from when they were spent, which is as long as any code lives. */
function cleanSpentCodes(list: unknown): GameCode[] {
  if (!Array.isArray(list)) return [];
  const now = Date.now(), seen = new Set<string>();
  return list
    .filter((x): x is GameCode => !!x && typeof x.code === 'string' && GAME_CODE.test(x.code) && typeof x.at === 'number' && x.at <= now + 60_000 && now - x.at < GAME_CODE_MS)
    .filter((x) => !seen.has(x.code) && !!seen.add(x.code))
    .map((x) => ({ code: x.code, at: x.at }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 100);
}
/** A task of a chat as it may be kept: a name, and at most a day and a note. Who ticked it never comes with the card. */
function todoFrom(x: unknown): Todo | undefined {
  const t = x as { title?: unknown; due?: unknown; note?: unknown } | undefined;
  if (!t || typeof t !== 'object' || typeof t.title !== 'string') return undefined;
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, max) : '');
  const title = clean(t.title, TODO_TITLE_MAX).replace(/\s+/g, ' '), note = clean(t.note, TODO_NOTE_MAX);
  if (!title) return undefined;
  const due = typeof t.due === 'string' && /^\d{4}-\d\d-\d\d$/.test(t.due) && !Number.isNaN(Date.parse(`${t.due}T00:00:00Z`)) ? t.due : undefined;
  return { title, ...(due ? { due } : {}), ...(note ? { note } : {}) };
}
function validWhen(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x > Date.now() - 366 * 86_400_000 && x < Date.now() + 2 * 366 * 86_400_000;
}
const tidyTopic = (x: unknown) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, SCHED_TOPIC_MAX) || undefined : undefined);
const SCHED_MINS_MAX = 1440;
const tidyMins = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 5 && x <= SCHED_MINS_MAX ? x : undefined);
const raceName = (r: Race) => (r.track === SEA ? 'Pirate battle' : r.track === MAZE ? 'Bomber' : r.track === BEACH ? 'Volleyball' : r.track === ISLE ? 'Builder' : isTable(r.track) ? 'Preferans' : 'Rally');
/** 64 bytes in base64. */
const SEAT_KEY = /^[A-Za-z0-9+/]{86}==$/;
function extras(w: { loc?: unknown; card?: unknown; sticker?: unknown; sched?: unknown; todo?: unknown; game?: unknown; duel?: unknown; race?: unknown }): { loc?: Place; card?: Card; sticker?: string; sched?: Sched; todo?: Todo; game?: Game; duel?: Duel; race?: Race } {
  const gm = w.game as { kind?: unknown; white?: unknown; prev?: unknown } | undefined;
  if (gm && isGameKind(gm.kind) && typeof gm.white === 'string') return { game: { kind: gm.kind, white: gm.white, moves: [], ...(typeof gm.prev === 'string' && gm.prev.length <= 64 ? { prev: gm.prev } : {}) } };
  const du = duelFrom(w.duel);
  if (du) return { duel: du };
  const rc = raceFrom(w.race);
  if (rc) return { race: rc };
  const l = w.loc as Place | undefined, c = w.card as Card | undefined;
  const sc = w.sched as { when?: unknown; mins?: unknown; video?: unknown; topic?: unknown } | undefined;
  if (sc && validWhen(sc.when)) return { sched: { when: sc.when, mins: tidyMins(sc.mins), video: sc.video === true, topic: tidyTopic(sc.topic), rsvp: {} } };
  const td = todoFrom(w.todo);
  if (td) return { todo: td };
  // One of our own stickers: only its short name travels.
  if (typeof w.sticker === 'string' && /^[a-z]{2,20}$/.test(w.sticker)) return { sticker: w.sticker };
  if (l && typeof l.lat === 'number' && typeof l.lon === 'number' && Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180) {
    const lv = (l as { live?: { until?: unknown; at?: unknown } }).live;
    const live = lv && typeof lv.until === 'number' && Number.isFinite(lv.until) && lv.until <= Date.now() + LIVE_MAX
      ? { live: { until: lv.until, at: typeof lv.at === 'number' && Number.isFinite(lv.at) ? Math.min(lv.at, Date.now()) : Date.now() } } : {};
    return { loc: { lat: l.lat, lon: l.lon, acc: typeof l.acc === 'number' && l.acc >= 0 ? Math.round(l.acc) : undefined, ...live } };
  }
  if (c && typeof c.id === 'string' && /^[0-9a-f-]{36}$/i.test(c.id) && typeof c.name === 'string') {
    return { card: { id: c.id, name: c.name.slice(0, 80), username: typeof c.username === 'string' ? c.username.slice(0, 40) : undefined } };
  }
  return {};
}

/** The excerpt shown in the pinned bar. */
function pinText(m: Message): string {
  if (m.sched) return 'Scheduled call';
  if (m.todo) return 'Task';
  if (m.sticker || m.mysticker) return 'Sticker';
  if (m.game) return gameName(m.game.kind);
  if (m.duel) return `${duelName(m.duel.game)} challenge`;
  if (m.race) return raceName(m.race);
  if (m.loc) return m.loc.live ? 'Live location' : 'Location';
  if (m.card) return `Contact: ${m.card.name}`;
  if (m.voice) return m.text?.trim() ? m.text.slice(0, 100) : 'Voice message';
  if (m.round) return 'Video message';
  if (m.type === 'file') return m.text?.trim() ? m.text.slice(0, 100) : `File: ${m.file?.name ?? ''}`.slice(0, 100);
  return (m.text ?? '').replace(/\s+/g, ' ').slice(0, 100);
}

/** For history transfer: a view-once message without its text or file, marked as already opened for a recipient. */
function withoutOnceContent(m: Message): Message {
  if (!m.once) return m;
  const { text: _t, file: _f, ...rest } = m;
  return { ...rest, ...(m.mine || m.from === engine.me?.id ? {} : { opened: true }) };
}

function previewOf(m: Message, name: string): string {
  if (m.sched) return `${name}: ${m.sched.cancelled ? 'Cancelled call' : 'Scheduled call'}`;
  if (m.todo) return `${name}: Task`;
  if (m.sticker || m.mysticker) return `${name}: Sticker`;
  if (m.game) return `${name}: ${gameName(m.game.kind)}`;
  if (m.duel) return `${name}: ${duelName(m.duel.game)} challenge`;
  if (m.race) return `${name}: ${raceName(m.race)}`;
  if (m.loc) return `${name}: 📍 ${m.loc.live ? 'Live location' : 'Location'}`;
  if (m.card) return `${name}: 👤 ${m.card.name}`;
  if (m.voice) return `${name}: ${m.text?.trim() || 'Voice message'}`.slice(0, 120);
  if (m.round) return `${name}: Video message`;
  if (m.once) return `${name}: View-once ${m.onceKind ?? 'message'}`;
  if (m.story) return `${name}: ${m.text ?? ''} (story reply)`.slice(0, 120);
  if (m.type === 'file') {
    const words = m.text?.trim(), mime = m.file?.mime ?? '';
    return `${name}: ${/^image\//.test(mime) ? `📷 ${words || 'Photo'}` : /^video\//.test(mime) ? `🎥 ${words || 'Video'}` : `📎 ${m.file?.name}`}`.slice(0, 120);
  }
  if (m.type === 'call') return m.call?.action === 'invite' ? `${name} started ${m.call.mode === 'urgent' ? 'an urgent' : m.call.mode === 'quiet' ? 'a quiet' : 'a'} ${m.call.video ? 'video' : 'voice'} call` : m.call?.action === 'move' ? 'Call moved to a group' : 'Call ended';
  return `${name}: ${m.text ?? ''}`.slice(0, 120);
}

/** How long a call rings. */
const RING_MS = 45_000;
/** What the inbox brought while it is being read (syncInbox); told in one go at its end. */
interface News { from: string; group?: string; body?: string; call?: string; conv?: string }
/** The number a chat adds to a total: its unread messages; one for a request, and one for news that is no message. */
export const unreadOf = (c: Conversation): number => (c.request ? 1 : c.unread || (c.news ? 1 : 0));
let collecting: News[] | null = null;

function notifyLocal(from: string, group?: string, body?: string, tag = 'capetown', call?: string, conv?: string) {
  if (collecting && tag === 'capetown') { collecting.push({ from, group, body, call, conv }); return; }
  if (document.visibilityState === 'visible' || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  // Content-free on purpose: no message text in OS notifications.
  // From a hidden frame the notification is for an account that is not the open one: name it.
  const account = isBackground ? ` · for ${engine.me?.name ?? 'your other account'}` : '';
  // While App Lock is closed, a notification names nobody.
  if (isLocked()) { group = undefined; body = body && !from ? body : 'New message'; }
  new Notification(group ? `${group}` : 'GateCape', { body: (body ?? `New message from ${from}`) + account, tag: isBackground ? `${tag}-${activeSlot}` : tag, icon: '/icon-192.png' });
}

export const engine = new Engine();
setEngine(engine);
(window as any).capetown = engine;
