// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** The sign-in service itself. Any other address only in tests, which play the service themselves. */
function outsideBase(name: string, real: string[]): string {
  const base = (process.env[name] ?? '').trim().replace(/\/+$/, '') || real[0]!;
  if (!real.includes(base) && process.env.NODE_ENV !== 'test') throw new Error(`${name} can only be ${real.join(' or ')}`);
  return base;
}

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

/** A setting with fixed words; the first one is what it is when not set. A word it does not know stops the server. */
function oneOf<T extends string>(name: string, words: readonly [T, ...T[]]): T {
  const v = (process.env[name] || words[0]) as T;
  if (!words.includes(v)) throw new Error(`${name} must be one of: ${words.join(', ')}`);
  return v;
}

/**
 * The Weather tool (weather.ts). MET Norway wants to know who asks: a web address of whoever runs this server. A server
 * that has none (a developer's machine) does not ask them; the tests give an address of their own in WEATHER_URL.
 */
function weather(): { on: boolean; url: string; contact: string } {
  const contact = (process.env.WEATHER_CONTACT || process.env.INFO_ORIGIN || env('CORS_ORIGINS', 'http://localhost:5173')).split(',')[0].trim();
  if (!/^[\x21-\x7e]+$/.test(contact)) throw new Error('WEATHER_CONTACT must be a web or email address');
  const url = process.env.WEATHER_URL || 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
  const known = !!process.env.WEATHER_URL || !/^https?:\/\/(localhost|127\.)/.test(contact);
  return { on: env('WEATHER', '1') === '1' && known, url, contact };
}

/**
 * The satellites of the Astro tool (sky.ts), from CelesTrak. As with the weather: this server asks them only when it
 * can say who asks, so not on a developer's machine; the tests give an address of their own in SKY_URL. SKY=0 switches it off.
 */
function sky(): { on: boolean; url: string; contact: string } {
  const w = weather(), url = process.env.SKY_URL || 'https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=csv';
  const known = !!process.env.SKY_URL || !/^https?:\/\/(localhost|127\.)/.test(w.contact);
  return { on: env('SKY', '1') === '1' && known, url, contact: w.contact };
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

/** Only the host of a page that may use the passkeys; anything else would make passkeys that open nowhere. */
function newRpId(v: string | undefined): string {
  const first = process.env.WEBAUTHN_RP_ID || new URL(env('CORS_ORIGINS', 'http://localhost:5173').split(',')[0].trim()).hostname;
  const name = (v ?? '').trim();
  return name && passkeyOrigins(process.env.PASSKEY_ORIGINS ?? env('CORS_ORIGINS', 'http://localhost:5173')).some((o) => new URL(o).hostname === name) ? name : first;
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
   * The information site (gatecape.com), and its past address, with commas. It has no accounts; it may call the two routes the public games pages
   * need (app.ts, INFO_ROUTES). They are on purpose not among corsOrigins, and never one of the passkey origins.
   */
  infoOrigins: (process.env.INFO_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  corsOrigins: env('CORS_ORIGINS', 'http://localhost:5173').split(',').map((s) => s.trim()),
  /**
   * Passkeys are bound to this domain for good: changing it later makes every stored passkey unusable.
   * Default: the host of the first allowed web origin (capetown-app.site in production).
   */
  /** Files kept for Saved Messages (no 30-day cleanup): limit per account and for the whole server. */
  keepBytesPerUser: Number(env('KEEP_BYTES_PER_USER', String(1024 ** 3))),
  keepBytesTotal: Number(env('KEEP_BYTES_TOTAL', String(10 * 1024 ** 3))),
  /**
   * The Disk in Apps, Tools (disk.ts). DISK=0 switches it off. How much one account may keep, how much all accounts
   * together (set it to what the volume under ATTACHMENTS_DIR can spare), and how many files and folders one may have.
   */
  disk: { on: env('DISK', '1') === '1', perUser: Number(env('DISK_BYTES_PER_USER', String(1024 ** 3))), total: Number(env('DISK_BYTES_TOTAL', String(20 * 1024 ** 3))), items: Number(env('DISK_ITEMS_PER_USER', '5000')),
    /**
     * The room the volume under ATTACHMENTS_DIR must keep free, asked from the volume itself at every upload to a
     * Disk: this many bytes, or this share of the volume in percent, whichever is more. The limits above are
     * promises; this is the measurement, so that the Disk can never fill a disk that other things live on.
     */
    freeBytes: Number(env('DISK_FREE_BYTES', String(5 * 1024 ** 3))), freePercent: Number(env('DISK_FREE_PERCENT', '10')) },
  webauthn: {
    /** The pages that may use the passkeys. Default: the allowed web origins. */
    origins: passkeyOrigins(process.env.PASSKEY_ORIGINS ?? env('CORS_ORIGINS', 'http://localhost:5173')),
    rpId: process.env.WEBAUTHN_RP_ID || new URL(env('CORS_ORIGINS', 'http://localhost:5173').split(',')[0].trim()).hostname,
    /** The domain for the passkeys of accounts that have none yet. Not one of the pages above (a server at another address): rpId. */
    newRpId: newRpId(process.env.WEBAUTHN_NEW_RP_ID),
  },
  /** The Application (client) ID of the app registered at Microsoft. Public; empty: no Microsoft sign-in for mailboxes. */
  microsoftClientId: env('MICROSOFT_CLIENT_ID', ''),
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
  /** New accounts with a name and a passkey, without an outside service (ownsign.ts). 0: no new ones; those that exist go on. */
  ownSignIn: env('OWN_SIGN_IN', '1') === '1',
  /**
   * How many of them may be made: per address an hour and a day, per larger IPv6 network a day, all together an hour.
   * For how many days one counts as new (newcomer.ts); how many lines of each kind and how many bytes of files for
   * chats all accounts made here may have together, whatever their age.
   */
  own: {
    perHour: Number(env('OWN_PER_HOUR', '10')), perDay: Number(env('OWN_PER_DAY', '30')), netPerDay: Number(env('OWN_NET_PER_DAY', '60')), allPerHour: Number(env('OWN_ALL_PER_HOUR', '300')),
    newDays: Math.max(0, Math.floor(Number(env('OWN_NEW_DAYS', '3')) || 0)), linesPerDay: Number(env('OWN_LINES_PER_DAY', '2000')), filesPerUser: Number(env('OWN_FILES_BYTES_PER_USER', String(500 * 1024 ** 2))), filesTotal: Number(env('OWN_FILES_BYTES_TOTAL', String(5 * 1024 ** 3))),
  },
  /** Allows POST /auth/dev with just an email. Never enable in production. */
  devLogin: env('DEV_LOGIN', '0') === '1',
  /**
   * Screen time (screentime.ts): count how long each account has the app in use and show everybody's sums to the
   * admin. Off unless set to 1: people must be able to read about it in the privacy policy before it starts.
   */
  /** The Public part of the profile gallery (gallery.ts). PUBLIC_GALLERY=0 switches it off: nothing is shown or taken. */
  publicGallery: env('PUBLIC_GALLERY', '1') === '1',
  /** Public profiles open at their own address with no account (profiles.ts). PUBLIC_PROFILES=0 switches it off. */
  publicProfiles: env('PUBLIC_PROFILES', '1') === '1',
  /** The short address for profile links and where it must send a name on (shortLink.ts). Empty: there is none. */
  shortLink: { host: env('SHORT_LINK_HOST', ''), to: env('SHORT_LINK_TO', 'https://gatecape.app') },
  /** Business accounts (business.ts). */
  businesses: env('BUSINESSES', '1') === '1',
  /**
   * The Market (market.ts): listings of things for sale or wanted, open to everybody by their address. MARKET=0
   * switches it off. Its photos lie in the database; MARKET_MB is the room all of them together may take.
   */
  market: { on: env('MARKET', '1') === '1', bytes: Number(env('MARKET_MB', '500')) * 1024 * 1024 },
  /** How many plots the kind planet of the village has (houses.ts); 0 switches houses off. Not more than PLOTS in the web app's lib/city/kind.ts. */
  houses: Math.max(0, Math.min(999, Number(env('HOUSE_PLOTS', '96')) || 0)),
  screenTime: env('SCREEN_TIME', '0') === '1',
  /**
   * App use (admin.ts): a signed-in app says which game or tool its account opened, and the admin reads who uses what
   * and when in the Admin app. Off unless set to 1, like screen time and for the same reason.
   */
  appUse: env('APP_USE', '0') === '1',
  /** Visits (visits.ts): where visitors come from and what they do, with no account and no cookie. Off unless set to 1. */
  visits: env('VISITS', '0') === '1',
  /** Attacks (attacks.ts): sums are always kept; the addresses behind very many refusals only when this is 1. The file is the host's own count. */
  attackAddresses: env('ATTACK_ADDRESSES', '0') === '1',
  attacksHost: env('ATTACKS_HOST', '/host-attacks/sums.json'),
  /** A sign-in that has no approved device behind it ends after this many days. */
  sessionDays: Number(env('SESSION_DAYS', '30')),
  /** Seconds since 1970 at which this server's database was brought back from a copy ("mirror restore-all" writes it); 0 = never. See auth.ts. */
  restoredAt: Number(env('RESTORED_AT', '0')) || 0,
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
  /**
   * Signing in with Microsoft and with ORCID (oidc.ts). Each needs a client registered with the service, with
   * the redirect URI PUBLIC_API_URL + /auth/microsoft/callback or /auth/orcid/callback. Without both of its
   * values the server does not offer that service.
   */
  microsoft: {
    // The same registration as Mail's microsoftClientId above; signing in also needs its secret.
    clientId: (process.env.MICROSOFT_CLIENT_ID ?? '').trim(),
    clientSecret: (process.env.MICROSOFT_CLIENT_SECRET ?? '').trim(),
    base: outsideBase('MICROSOFT_BASE', ['https://login.microsoftonline.com']),
  },
  orcid: {
    clientId: (process.env.ORCID_CLIENT_ID ?? '').trim(),
    clientSecret: (process.env.ORCID_CLIENT_SECRET ?? '').trim(),
    // Not ORCID's sandbox: it is another registry, where the same iD can be another person, and both would be
    // kept as the same way to sign in.
    base: outsideBase('ORCID_BASE', ['https://orcid.org']),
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
  /** The line for the SSH client in Apps, Tools (ssh.ts), who may use it: admin (admins only), all, or off. */
  sshRelay: oneOf('SSH_RELAY', ['admin', 'all', 'off']),
  /** Further addresses of this machine that its names do not lead to, with commas: closed to the SSH client for all but admins. */
  sshOwnAddresses: (process.env.SSH_OWN_ADDRESSES ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  /** The ports at this machine's own addresses that the SSH client may reach for everybody, with commas; not set or empty: none. Others only for admins. */
  sshOwnPorts: (process.env.SSH_OWN_PORTS ?? '').split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0 && n < 65536),
  /** For the tests only: lets it connect to this machine and the network around it. Never in production (see below). */
  sshRelayPrivate: env('SSH_RELAY_PRIVATE', '0') === '1',
  /** The line for the Mail tool in Apps, Tools (mail.ts), who may use it: admin (admins only), all, or off. */
  mailRelay: oneOf('MAIL_RELAY', ['admin', 'all', 'off']),
  /** The line for the Tester in Apps, Tools (tester.ts), who may use it: admin (admins only), all, or off. */
  testerRelay: oneOf('TESTER_RELAY', ['admin', 'all', 'off']),
  /** The line for DB in Apps, Tools, the client for PostgreSQL databases (pg.ts), who may use it: admin (admins only), all, or off. */
  dbRelay: oneOf('DB_RELAY', ['admin', 'all', 'off']),
  /** The same line for the Calendar's calendars of other services (tester.ts, CALENDAR), who may use it: admin, all, or off. */
  calendarRelay: oneOf('CALENDAR_RELAY', ['admin', 'all', 'off']),
  /** The same line for the pictures of letters in Mail, asked for by the person (tester.ts, PICTURES), who may use it: admin, all, or off. */
  pictureRelay: oneOf('PICTURE_RELAY', ['admin', 'all', 'off']),
  /** The same line for MultiAI's services of a person's own choice (tester.ts, AI), who may use it: admin, all, or off. */
  aiRelay: oneOf('AI_RELAY', ['admin', 'all', 'off']),
  /** The same line for Git, to GitHub and other git servers over https (tester.ts, GIT), who may use it: admin, all, or off. */
  gitRelay: oneOf('GIT_RELAY', ['admin', 'all', 'off']),
  /**
   * The line to people's own OpenVPN servers, for the SSH client (vpn.ts), who may use it: admin, all, or off. And its
   * caps for an account that is no admin: lines at a time, hours a line may last, bytes a day in both directions.
   */
  vpnRelay: oneOf('VPN_RELAY', ['admin', 'all', 'off']),
  vpnLines: Math.max(1, Number(env('VPN_LINES', '2')) || 2),
  vpnHours: Math.max(1, Number(env('VPN_HOURS', '12')) || 12),
  vpnBytesPerDay: Math.max(1024 ** 2, Number(env('VPN_BYTES_PER_DAY', String(1024 ** 3))) || 1024 ** 3),
  /**
   * NODE_AWAY=1 (deploy/node-remote.sh): this node runs on a server that belongs to other work too. No line and no
   * check that people ask for leaves from its address, and it takes no uploads; Apache sends those to the first
   * server (deploy/nodes.sh), and here their addresses do not exist, should it ever not. /config is the same everywhere.
   */
  away: process.env.NODE_AWAY === '1',
  /**
   * PC in Apps, Development (pc.ts): off, or admin. The key names the machines and is written by deploy/pc.sh; without a
   * proper one there is no PC. The door is the socket file of the service that runs them.
   */
  pc: { who: (process.env.PC_KEY ?? '').length >= 32 ? oneOf('PC', ['off', 'admin']) : 'off' as const, key: process.env.PC_KEY ?? '', door: process.env.PC_DOOR || '/pc/pc.sock' },
  /** The door of deploy/control.py, for the admin's app Server (control.ts): the folder with `ask` and `state` in it. */
  controlDir: env('CONTROL_DIR', '/control'),
  /** The checks of the Monitor tool in Apps, Tools (probe.ts), who may use it: admin (admins only), all, or off. */
  checks: oneOf('CHECKS', ['admin', 'all', 'off']),
  /**
   * For the Monitor's alerts (watch.ts): places outside this server's own network, as host:port separated by commas,
   * that are asked when a watched site fails. If none of them answers either, the fault is here and no alarm is sent.
   */
  checkAnchors: (process.env.CHECK_ANCHORS ?? '').split(',').map((x) => /^\s*([a-z0-9.-]{1,253}):(\d{1,5})\s*$/i.exec(x)).filter((m): m is RegExpExecArray => !!m && +m[2]! > 0 && +m[2]! < 65536).slice(0, 4).map((m) => ({ host: m[1]!, port: +m[2]! })),
  /** The forecast for the Weather tool. WEATHER=0 switches it off. */
  weather: weather(),
  sky: sky(),
  /**
   * Files over maxAttachmentBytes go through this Share-IT server, sealed on the
   * sender's device. The address is where its API begins: <address>/status must answer. Empty: larger files cannot be sent. The host must also stand in connect-src of the site's
   * Content-Security-Policy (deploy/apache/capetown-site.conf).
   */
  bigFilesUrl: (process.env.BIG_FILES_URL || '').replace(/\/+$/, ''),
  maxBigFileBytes: Number(env('MAX_BIG_FILE_BYTES', String(2 * 1024 ** 3))),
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
if (config.sshRelayPrivate && process.env.NODE_ENV === 'production') {
  throw new Error('SSH_RELAY_PRIVATE=1 is not allowed with NODE_ENV=production');
}
