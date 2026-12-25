// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64 } from './bytes';
import { API_URL } from './apiUrl';

export { API_URL } from './apiUrl';

/** The request never got an answer: offline, or the server is restarting. Nothing is wrong with the account. */
export class NetworkError extends Error {
  constructor() {
    super("Can't reach the CapeTown server right now. It will retry when you're back online.");
  }
}

export class ApiError extends Error {
  constructor(public status: number, public body: any) {
    super(body?.error ?? `HTTP ${status}`);
  }
}

/** Called when the server answers that this account is suspended (any request can be the first to learn it). */
export interface Suspension { until: string | null; reason: string }
let suspendedHook: ((s: Suspension) => void) | null = null;
export const onSuspendedAnswer = (f: (s: Suspension) => void) => (suspendedHook = f);

let token: string | null = null;
export const setToken = (t: string | null) => (token = t);
export const getToken = () => token;

/**
 * While the app shows stored chats before the server has confirmed the session (see engine.init), every request
 * waits here. The gate opens when the session is confirmed or the server can't be reached; it fails when the
 * session turned out to be over, and then nothing that waited is sent.
 */
let hold: Promise<void> | null = null;
export const holdRequests = (p: Promise<void> | null) => (hold = p);
/** For what talks to another service on the account's behalf without api() (the browser's push service). */
export const requestsOpen = async () => { if (hold) await hold; };

export async function api<T = any>(method: string, path: string, body?: unknown, opts?: { early?: boolean }): Promise<T> {
  if (hold && !opts?.early) await hold;
  const res = await fetch(API_URL + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch(() => {
    // The browser only says "Failed to fetch": offline, or the server is restarting.
    throw new NetworkError();
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 && data?.code === 'suspended') suspendedHook?.({ until: data.until ?? null, reason: String(data.reason ?? 'other') });
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export interface ServerConfig {
  /** The server keeps halls of fame for the games (older servers don't send this). */
  fame?: boolean;
  /** The server has waiting rooms for the games: finding somebody to play with (older servers don't send this). */
  seek?: boolean;
  /** The server adds up screen time (older servers don't send this). */
  screenTime?: boolean;
  /** The server keeps the Public part of profile galleries (older servers don't send this). */
  publicGallery?: boolean;
  /** The server keeps links to single private photos and videos (older servers don't send this). */
  galleryShares?: boolean;
  /** A new device can be let in by scanning its QR code (older servers don't send this). */
  qrLink?: boolean;
  /** The server can skip push for chats the person silenced (older servers don't send this). */
  quietChats?: boolean;
  /** The server takes `quiet` on a message: delivered as usual, but no push to closed apps. */
  quietSend?: boolean;
  /** The server takes `soft` (wake a person only if none of their devices is connected) and `own` on a message, and never wakes the sender's own devices otherwise. */
  softSend?: boolean;
  /** The server can hand a channel message to the devices of its owner and admins only (views of posts). */
  staffSend?: boolean;
  googleClientId: string;
  /** Google's client for the iPhone app, when the server has one: the app signs in with it (lib/nativeApp.ts). */
  googleIosClientId?: string;
  devLogin: boolean;
  /** The server supports passkeys (older servers don't send this). */
  passkeys?: boolean;
  /** The server can reach the iPhone app through Apple's push service. */
  nativePush?: boolean;
  /** The server takes `ring` on a message that is a ringing call (older servers don't send this). */
  ring?: boolean;
  vapidPublicKey: string;
  livekitUrl: string;
  /** The server can mark a group as a channel (older servers don't send this). */
  channels?: boolean;
  /** The server keeps a catalogue of public channels and passes on requests to join them. */
  publicChannels?: boolean;
  /** The server takes reports and has roles (older servers don't send this). */
  reports?: boolean;
  /** The server keeps services offered and needed for public profiles (older servers don't send this). */
  services?: boolean;
  /** The server can send a test notification (older servers don't send this). */
  pushTest?: boolean;
  /** The server keeps post-quantum key packages apart from classical ones (see lib/pq.ts). */
  pq?: boolean;
}

export type Who = 'everyone' | 'contacts' | 'nobody';
export interface Privacy {
  calls: Who;
  photo: Who;
  groups: 'everyone' | 'contacts';
  /** Who sees my online status and last seen. Unset: everyone for a public profile, contacts for a private one. */
  lastSeen?: Who;
}

export interface UserInfo {
  id: string;
  email: string;
  name: string;
  picture: string;
  username?: string | null;
  public?: boolean;
  privacy?: Partial<Privacy>;
  identityKey: string | null;
  identityEpoch: number;
  /** Only on the official account's own devices (see lib/official.ts and the server's official.ts). */
  official?: boolean;
  /** The official account has no passkey yet: the server refuses everything but adding one. */
  needsPasskey?: boolean;
}

export interface DirectoryUser extends UserInfo {
  devices: { id: string; signatureKey: string; cert: string; /** Has post-quantum key packages ready. */ pq?: boolean }[];
}

export interface InboxItem {
  id: number;
  conversationId: string;
  kind: 'application' | 'commit' | 'welcome';
  senderDevice: string | null;
  epoch: number | null;
  payload: string;
  at: string;
}

export const toB64 = b64;
