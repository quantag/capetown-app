// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`missing env ${name}`);
  return v;
}

/** A Google client ID as Google issues them, or nothing. A value of any other shape is not used. */
function googleClient(v: string | undefined): string {
  const id = (v ?? '').trim();
  if (id && !/^[0-9]{6,30}-[a-z0-9]{10,60}\.apps\.googleusercontent\.com$/.test(id)) throw new Error('GOOGLE_IOS_CLIENT_ID is not a Google client ID');
  return id;
}

/** Every entry must be a full https address (localhost apart): a mistake here must stop the server, not weaken sign-in. */
function passkeyOrigins(v: string): string[] {
  const list = v.split(',').map((s) => s.trim()).filter(Boolean);
  for (const o of list) {
    const u = URL.canParse(o) ? new URL(o) : null;
    if (!u || u.origin !== o || (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname))) throw new Error(`PASSKEY_ORIGINS: ${o} is not an https origin`);
  }
  if (!list.length) throw new Error('PASSKEY_ORIGINS is empty');
  return list;
}

export const config = {
  port: Number(env('PORT', '8080')),
  /**
   * Accept and hand out post-quantum key packages (PQ_KEY_PACKAGES=1). Off until the app ships the final
   * ciphersuite: without key packages on the server no app can create a post-quantum group, whatever it is told.
   */
  pq: env('PQ_KEY_PACKAGES', '0') === '1',
  host: env('HOST', '0.0.0.0'),
  databaseUrl: env('DATABASE_URL', 'postgres://capetown:capetown@localhost:5432/capetown'),
  redisUrl: process.env.REDIS_URL || '',
  /**
   * The information site (getcapetown.com). It has no accounts; it may call the two routes the public games pages
   * need (app.ts, INFO_ROUTES). It is on purpose not one of corsOrigins, and never one of the passkey origins.
   */
  infoOrigin: (process.env.INFO_ORIGIN ?? '').trim(),
  corsOrigins: env('CORS_ORIGINS', 'http://localhost:5173').split(',').map((s) => s.trim()),
  /**
   * Passkeys are bound to this domain for good: changing it later makes every stored passkey unusable.
   * Default: the host of the first allowed web origin (capetown-app.site in production).
   */
  /** Files kept for Saved Messages (no 30-day cleanup): limit per account and for the whole server. */
  keepBytesPerUser: Number(env('KEEP_BYTES_PER_USER', String(1024 ** 3))),
  keepBytesTotal: Number(env('KEEP_BYTES_TOTAL', String(10 * 1024 ** 3))),
  webauthn: {
    /** The pages that may use the passkeys. Default: the allowed web origins. */
    origins: passkeyOrigins(process.env.PASSKEY_ORIGINS ?? env('CORS_ORIGINS', 'http://localhost:5173')),
    rpId: process.env.WEBAUTHN_RP_ID || new URL(env('CORS_ORIGINS', 'http://localhost:5173').split(',')[0].trim()).hostname,
  },
  googleClientId: env('GOOGLE_CLIENT_ID', '22941756719-ubgt39t5odj6v83n5gkpuh53vrvgmgio.apps.googleusercontent.com'),
  /**
   * Google's client of the type "iOS" for the iPhone app (apps/ios), from the same Google Cloud project. With it
   * set, sign-ins made in the app are accepted too. Empty: the app cannot sign in with Google.
   */
  googleIosClientId: googleClient(process.env.GOOGLE_IOS_CLIENT_ID),
  /**
   * Apple's push service for the iPhone app (apns.ts): the .p8 key file of the developer account in base64, its key
   * id, the team id and the app's bundle id. `server-setup.sh apns` writes them. Without them the app gets no push.
   */
  apns: { key: Buffer.from(process.env.APNS_KEY || '', 'base64').toString('utf8'), keyId: process.env.APNS_KEY_ID || '', teamId: process.env.APNS_TEAM_ID || '', topic: process.env.APNS_TOPIC || 'app.getcapetown', host: process.env.APNS_HOST || undefined },
  /** Allows POST /auth/dev with just an email. Never enable in production. */
  devLogin: env('DEV_LOGIN', '0') === '1',
  /**
   * Screen time (screentime.ts): count how long each account has the app in use and show everybody's sums to the
   * admin. Off unless set to 1: people must be able to read about it in the privacy policy before it starts.
   */
  /** The Public part of the profile gallery (gallery.ts). PUBLIC_GALLERY=0 switches it off: nothing is shown or taken. */
  publicGallery: env('PUBLIC_GALLERY', '1') === '1',
  screenTime: env('SCREEN_TIME', '0') === '1',
  /** A sign-in that has no approved device behind it ends after this many days. */
  sessionDays: Number(env('SESSION_DAYS', '30')),
  /**
   * An approved device stays signed in for this many days after it was last used (auth.ts, keepDeviceSessions). Not a
   * small number: a device whose session has ended erases its chats. Removing the device ends its session at once.
   */
  deviceSessionDays: Number(env('DEVICE_SESSION_DAYS', '365')),
  livekit: {
    url: env('LIVEKIT_URL', 'ws://localhost:7880'),
    /** Where the API reaches LiveKit's room API; empty = LIVEKIT_URL with http(s). */
    apiUrl: process.env.LIVEKIT_API_URL || '',
    apiKey: env('LIVEKIT_API_KEY', 'devkey'),
    apiSecret: env('LIVEKIT_API_SECRET', 'devsecret_devsecret_devsecret_dev'),
  },
  /** Public base URL of this API, used in signed attachment URLs. */
  publicUrl: env('PUBLIC_API_URL', 'http://localhost:8080'),
  attachmentsDir: env('ATTACHMENTS_DIR', './data/attachments'),
  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: env('VAPID_SUBJECT', 'mailto:admin@capetown-app.site'),
  },
  /**
   * The check from outside the server (tools/outside-check.sh) shows this token to fetch the alerts the monitor
   * prepared for it (GET /monitor/sealed). Empty or shorter than 32 characters: the address does not exist.
   */
  monitorToken: process.env.MONITOR_TOKEN || '',
  monitorSealed: process.env.MONITOR_SEALED || './data/sealed.json',
  maxAttachmentBytes: Number(env('MAX_ATTACHMENT_BYTES', String(100 * 1024 * 1024))),
  /** Requests one caller may make per minute (0 switches all request limits off). */
  rateLimitPerMinute: Number(env('RATE_LIMIT_PER_MINUTE', '1200')),
  /**
   * How many proxies in front of the API set X-Forwarded-For (Apache = 1). Only that many
   * entries are believed, so a client cannot fake its address with its own header.
   */
  trustProxyHops: Number(env('TRUST_PROXY_HOPS', '1')),
  /** Waiting period before an identity reset takes effect while the account still has devices (0 = none). */
  resetDelaySeconds: Number(env('RESET_DELAY_SECONDS', String(24 * 3600))),
  /** Lifetime of a call join token. LiveKit renews it for people who are in the call. */
  callTokenSeconds: Number(env('CALL_TOKEN_SECONDS', '600')),
  /** Upload links one user may request in 24 hours. */
  /** Ciphertext one account may put into other devices' queues per hour, counted as bytes times recipients. */
  relayBytesPerHour: Number(env('RELAY_BYTES_PER_HOUR', String(1024 ** 3))),
  maxUploadsPerDay: Number(env('MAX_UPLOADS_PER_DAY', '3000')),
  /** Total attachment bytes one user may upload in 24 hours. */
  maxUploadBytesPerDay: Number(env('MAX_UPLOAD_BYTES_PER_DAY', String(2 * 1024 * 1024 * 1024))),
};

// The test login must never run in the production image (NODE_ENV=production in the Dockerfile).
if (config.devLogin && process.env.NODE_ENV === 'production') {
  throw new Error('DEV_LOGIN=1 is not allowed with NODE_ENV=production');
}
