// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64 } from './bytes';
import { API_URL } from './apiUrl';

import { isGuest, needAccount } from './guest';
export { API_URL } from './apiUrl';

/** The request never got an answer: offline, or the server is restarting. Nothing is wrong with the account. */
export class NetworkError extends Error {
  constructor() {
    super("Can't reach the GateCape server right now. It will retry when you're back online.");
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

/**
 * The server's database was brought back from a copy that does not know this sign-in (503 RESTORED): nothing here is
 * erased, and the person is asked to sign in again.
 */
let restoredHook: (() => void) | null = null;
export const onRestoredAnswer = (f: () => void) => (restoredHook = f);
/** This device's id goes with every request, so that a restored server can tell a removed device from one it never saw. */
let device: (() => string | undefined) | null = null;
export const deviceSource = (f: () => string | undefined) => (device = f);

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
  // On the public pages nobody is signed in: nothing is asked of the server in an account's name.
  if (isGuest()) throw needAccount();
  if (hold && !opts?.early) await hold;
  const res = await fetch(API_URL + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}`, ...(device?.() ? { 'x-device': device()! } : {}) } : {}) },
    body: body instanceof Uint8Array ? (body as Uint8Array<ArrayBuffer>) : body !== undefined ? JSON.stringify(body) : undefined,
  }).catch(() => {
    // The browser only says "Failed to fetch": offline, or the server is restarting.
    throw new NetworkError();
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 && data?.code === 'suspended') suspendedHook?.({ until: data.until ?? null, reason: String(data.reason ?? 'other') });
  if (res.status === 503 && data?.code === 'RESTORED' && token) restoredHook?.();
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export interface ServerConfig {
  /** New accounts with a name and a passkey (its ownsign.ts). */
  ownSignIn?: boolean;
  /** Older passkeys belong to this other domain: they have a button of their own. */
  rpBefore?: string;
  /** The server has the Market (its market.ts). */
  market?: boolean;
  /** The server keeps halls of fame for the games (older servers don't send this). */
  fame?: boolean;
  /** GateCape's own coins (lib/coins.ts). */
  coins?: boolean;
  /** The server has waiting rooms for the games: finding somebody to play with (older servers don't send this). */
  /** The city of apps hands out passes for meeting others (server's city.ts). */
  city?: boolean;
  /** The kind planet of the village has houses people build (server's houses.ts). */
  houses?: boolean;
  seek?: boolean;
  /** The server adds up screen time (older servers don't send this). */
  screenTime?: boolean;
  /** The server has the admin's Backend page (its backend.ts). */
  backend?: boolean;
  /** The server answers the Admin app (its admin.ts). */
  adminApp?: boolean;
  /** The server answers the app Server (its control.ts). */
  serverApp?: boolean;
  /** The server notes which game or tool an account opens, for the Admin app (lib/appUse.ts). */
  appUse?: boolean;
  /** The server counts how many people have an app in Favorites (its favorites.ts). */
  favorites?: boolean;
  /** The server has the visits for the Analytics app (its visits.ts); whether they are noted is said there. */
  analytics?: boolean;
  /** The server has the Disk of Apps, Tools (its disk.ts). */
  disk?: boolean;
  /** It takes many small files for the Disk in one request (POST /disk/pack). */
  diskPack?: boolean;
  /** The server has the line of Git (tester.ts, GIT), and who may use it. */
  gitLine?: 'admin' | 'all';
  /** PC: who may have a machine on this server. Not there: nobody. */
  pc?: 'admin' | 'all';
  /** The server keeps the Public part of profile galleries (older servers don't send this). */
  publicGallery?: boolean;
  /** The server keeps links to single private photos and videos (older servers don't send this). */
  galleryShares?: boolean;
  /** The server shows public profiles to people with no account (older servers don't send this). */
  publicProfiles?: boolean; profilePage?: boolean;
  /** The short address for profile links answers as it must right now (the server asks it): show and copy that one. */
  shortLink?: boolean;
  /** A public page can carry a date of birth (older servers don't send this). */
  profileBirth?: boolean;
  /** The server has business accounts (older servers don't send this). */
  businesses?: boolean;
  /** The server has a line for the SSH client, and who may use it (older servers don't send this). */
  ssh?: 'admin' | 'all';
  /** Mail in Apps, Tools: who may open lines to mail servers through this server. Absent: nobody (an older server, or switched off). */
  mail?: 'admin' | 'all';
  /** The Tester in Apps, Tools: who may send requests to services through this server. Absent: nobody. */
  tester?: 'admin' | 'all';
  /** DB in Apps, Tools: who may connect to databases directly through this server. Not there: the server has no such line (yet). */
  db?: 'admin' | 'all';
  /** The line to people's own OpenVPN servers, for the SSH client: who may use it. Absent: this server has none (yet). */
  vpn?: 'admin' | 'all';
  /** The Monitor's checks (Apps, Tools): who may use them. Older servers and those without them don't send this. */
  checks?: 'admin' | 'all';
  /** A new device can be let in by scanning its QR code (older servers don't send this). */
  qrLink?: boolean;
  /** Files over `over` bytes go, sealed, through this Share-IT server (lib/bigFile.ts). Left out: they cannot be sent. */
  bigFiles?: { url: string; over: number; max: number };
  /** The server can skip push for chats the person silenced (older servers don't send this). */
  quietChats?: boolean;
  /** The server takes `quiet` on a message: delivered as usual, but no push to closed apps. */
  quietSend?: boolean;
  /** The server takes `soft` (wake a person only if none of their devices is connected) and `own` on a message, and never wakes the sender's own devices otherwise. */
  softSend?: boolean;
  /** The server can hand a channel message to the devices of its owner and admins only (views of posts). */
  staffSend?: boolean;
  googleClientId: string;
  /** The app's id at Microsoft: Mail signs in to Outlook mailboxes with it (lib/mail/oauth.ts). Public. */
  microsoftClientId?: string;
  /** The server has a line for the pictures of letters (tester.ts, PICTURES). */
  pictures?: boolean;
  /** Google's client for the iPhone app, when the server has one: the app signs in with it (lib/nativeApp.ts). */
  googleIosClientId?: string;
  devLogin: boolean;
  /** The server supports passkeys (older servers don't send this). */
  passkeys?: boolean;
  /** Signing in with Microsoft, with ORCID is set up on the server (lib/outside.ts). */
  microsoft?: boolean;
  orcid?: boolean;
  /** The server keeps a list of ways to sign in per account (Settings, Sign-in Methods). */
  signIns?: boolean;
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
  /** Only from GET /me: a photo of my own was chosen, or hidden, on some device. */
  customPhoto?: boolean;
  id: string;
  email: string;
  name: string;
  picture: string;
  username?: string | null;
  public?: boolean;
  /** Somebody else's private profile, and they have not met me: I get the @username and no more. */
  private?: boolean;
  privacy?: Partial<Privacy>;
  identityKey: string | null;
  identityEpoch: number;
  /** My own account, made here with a name and a passkey: it opens with its passkeys, and its name is changed here. */
  own?: boolean;
  /** Somebody else's account, made here a few days ago or not answered by me yet. */
  fresh?: boolean;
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
