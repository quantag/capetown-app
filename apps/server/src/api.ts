// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { resetRateLimits } from './ratelimit.js';
import { z } from 'zod';
import { AccessToken } from 'livekit-server-sdk';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { createSession, requireDevice, requireUser, upsertUser, verifyGoogleIdToken } from './auth.js';
import { b64, deviceCertMessage, linkCode, parseChainCert, unb64, verifyDeviceChain, verifyEd25519 } from './crypto.js';
import { notify, isOnline } from './hub.js';
import { hasPasskeys, passkeyRoutes, passkeyTicket, requireFresh } from './passkeys.js';
import { activeRole, logAction, modRoutes } from './mod.js';
import { sha256 } from './crypto.js';
import { isPushEndpoint, nativePushOn, pushWake, vapidPublicKey, woken } from './push.js';
import { APNS_TOKEN } from './apns.js';
import { devicesToPush, mayRing, phoneCallId } from './wakeup.js';
import { kickUntilGone } from './calls.js';
import { cancelReset, pendingReset, resetGate } from './resets.js';
import { STAFF_MESSAGE_MAX, staffMessageAllowed, channelRoutes, joinsServed, keptOut, mayChangeMembers, resetJoinLimits } from './channels.js';
import { fameRoutes } from './fame.js';
import { playsRoutes } from './plays.js';
import { galleryRoutes } from './gallery.js';
import { shareRoutes } from './shares.js';
import { screenTimeRoutes } from './screentime.js';
import { justMet, resetSeats, seekRoutes } from './seek.js';
import { qrLinkRoutes } from './qrlink.js';
import { notOfficial, officialMessageAllowed, officialRoutes, reservedUsername } from './official.js';

const B64 = z.string().max(4 * 1024 * 1024);
const CHANNEL_MAX_DEVICES = 1000;
const UUID = z.string().uuid();
/** @username: 3-32 chars, letters, digits, underscore, starting with a letter. Unique ignoring case. */
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{2,31}$/;
/** Per device and per suite. */
const MAX_KEY_PACKAGES = 200;
/** 'c' classical, 'pq' hybrid post-quantum. Callers that predate the choice send nothing and get classical. */
const SUITE = z.enum(['c', 'pq']).default('c');

// Attachments are opaque ciphertext stored on disk, reached through short-lived signed URLs.
const urlKey = randomBytes(32);
export function signAttachment(method: 'PUT' | 'GET', id: string, size = 0): string {
  const exp = Math.floor(Date.now() / 1000) + 900;
  const sig = createHmac('sha256', urlKey).update(`${method}:${id}:${size}:${exp}`).digest('base64url');
  return `${config.publicUrl}/attachments/${id}/blob?exp=${exp}&size=${size}&sig=${sig}`;
}
function checkAttachment(method: 'PUT' | 'GET', id: string, q: { exp?: string; size?: string; sig?: string }): number | null {
  const exp = Number(q.exp), size = Number(q.size ?? 0);
  if (!q.sig || !(exp > Date.now() / 1000)) return null;
  const want = createHmac('sha256', urlKey).update(`${method}:${id}:${size}:${exp}`).digest();
  const got = Buffer.from(q.sig, 'base64url');
  return got.length === want.length && timingSafeEqual(got, want) ? size : null;
}
/** A user's display name for others: never their email (older accounts used it when Google had no name). */
/** Rows Browse gives the service's own account, which sees every account (see /users/browse). */
const BROWSE_ALL_LIMIT = 500;
const NAME_SQL = (t: string) => `CASE WHEN ${t}.name = ${t}.email OR ${t}.name LIKE '%@%' THEN 'CapeTown user' ELSE ${t}.name END`;

const blobPath = (id: string) => join(config.attachmentsDir, id);

/** Sidecar "<id>.meta" next to each blob: who uploaded it and when it expires (if it has a ttl). */
export interface AttachmentMeta { owner: string; exp?: number; keep?: boolean; size?: number }
const metaPath = (id: string) => join(config.attachmentsDir, `${id}.meta`);
async function writeMeta(id: string, meta: AttachmentMeta) {
  await mkdir(config.attachmentsDir, { recursive: true });
  await writeFile(metaPath(id), JSON.stringify(meta), { flag: 'wx' });
}
/** Bytes of kept files (Saved Messages): this account's and everyone's. */
async function keptBytes(userId: string): Promise<{ mine: number; all: number }> {
  let mine = 0, all = 0;
  for (const f of await readdir(config.attachmentsDir).catch(() => [] as string[])) {
    if (!f.endsWith('.meta')) continue;
    const m = await readMeta(f.slice(0, -5));
    if (!m?.keep) continue;
    all += m.size ?? 0;
    if (m.owner === userId) mine += m.size ?? 0;
  }
  return { mine, all };
}

export async function readMeta(id: string): Promise<AttachmentMeta | null> {
  try {
    return JSON.parse(await readFile(metaPath(id), 'utf8'));
  } catch {
    return null;
  }
}
export async function removeAttachment(id: string) {
  await Promise.all([blobPath(id), `${blobPath(id)}.part`, metaPath(id)].map((p) => unlink(p).catch(() => {})));
}

// Upload quota: bytes of attachment upload links handed out per user in the last 24 hours.
// In memory (one API instance); stops one account from filling the server's disk.
const uploads = new Map<string, { at: number; size: number }[]>();
function takeUploadQuota(userId: string, size: number): boolean {
  const since = Date.now() - 24 * 3600 * 1000;
  const list = (uploads.get(userId) ?? []).filter((u) => u.at > since);
  const used = list.reduce((n, u) => n + u.size, 0);
  if (used + size > config.maxUploadBytesPerDay || list.length >= config.maxUploadsPerDay) {
    uploads.set(userId, list);
    return false;
  }
  list.push({ at: Date.now(), size });
  uploads.set(userId, list);
  return true;
}

/**
 * Cuts a revoked device off everywhere: no more fan-out to it, no push wake-ups,
 * and its open WebSockets (on any API instance) are closed.
 */
async function cutOffDevices(c: { query: typeof pool.query }, deviceIds: string[]) {
  if (!deviceIds.length) return;
  await c.query('DELETE FROM push_subscriptions WHERE device_id = ANY($1)', [deviceIds]);
  await c.query('DELETE FROM native_push WHERE device_id = ANY($1)', [deviceIds]);
  await c.query('DELETE FROM wakeups WHERE device_id = ANY($1)', [deviceIds]);
  await c.query('DELETE FROM conversation_devices WHERE device_id = ANY($1)', [deviceIds]);
  await c.query('DELETE FROM inbox WHERE device_id = ANY($1)', [deviceIds]);
}

/** Google photo shown to others only if the owner's photo privacy allows it (contacts = shares a chat). */
const PHOTO_SQL = (shares: string) =>
  `CASE WHEN u.custom_avatar THEN ''
        WHEN coalesce(u.privacy->>'photo','everyone')='everyone' THEN u.picture
        WHEN u.privacy->>'photo'='contacts' AND ${shares} THEN u.picture
        ELSE '' END`;
const SHARES_SQL = (me: string) =>
  // A channel does not count: its subscribers are strangers to each other.
  `EXISTS (SELECT 1 FROM conversation_devices a JOIN conversation_devices b ON b.conversation_id=a.conversation_id
            JOIN conversations cv ON cv.id=a.conversation_id AND NOT cv.channel
            WHERE a.user_id=${me} AND b.user_id=u.id)`;

/** Tells devices that something waits for them. A closed app is woken by push, unless its owner silenced that chat. */
/**
 * The people in a chat whose phones a call may ring: they wrote in this chat or opened it, take calls at all, and
 * this caller has not rung them too often. For everybody else a call is a notice like any message.
 */
async function ringable(userIds: string[], conversationId: string, callerId: string): Promise<Set<string>> {
  const { rows } = await pool.query(
    `SELECT u.id FROM users u WHERE u.id = ANY($1::uuid[]) AND COALESCE(u.privacy->>'calls', 'everyone') <> 'nobody'
        AND (EXISTS (SELECT 1 FROM ring_ok r WHERE r.conversation_id=$2 AND r.user_id=u.id)
          OR EXISTS (SELECT 1 FROM conversations c WHERE c.id=$2 AND c.created_by=u.id))`, [userIds, conversationId]);
  return new Set(rows.map((r) => r.id as string).filter((u) => mayRing(callerId, u)));
}

async function wakeDevices(deviceIds: string[], conversationId?: string, noPush = false, pushOnly?: ReadonlySet<string>, ring?: { call: string; devices: ReadonlySet<string> }) {
  let quiet = new Set<string>();
  if (conversationId && deviceIds.length && !noPush) {
    const { rows } = await pool.query('SELECT d.id FROM devices d JOIN quiet_chats q ON q.user_id=d.user_id AND q.conversation_id=$2 WHERE d.id = ANY($1::uuid[])', [deviceIds, conversationId]);
    quiet = new Set(rows.map((r) => r.id as string));
  }
  let nativeOnly = new Set<string>();
  if (ring?.devices.size && nativePushOn()) {
    const { rows } = await pool.query('SELECT device_id FROM native_push WHERE voip IS NOT NULL AND device_id = ANY($1::uuid[])', [[...ring.devices]]);
    nativeOnly = new Set(rows.map((r) => r.device_id as string));
  }
  for (const d of deviceIds) {
    notify(d, { t: 'inbox' });
    if (noPush || quiet.has(d) || (pushOnly && !pushOnly.has(d))) continue;
    // A call is pushed to the iPhone app even when it seems connected: iOS stops an app that was put away without
    // telling the server, and a call that comes a minute later is lost. The app shows one ring for one call id.
    const rings = !!ring?.devices.has(d);
    if (!(await isOnline(d)) || (rings && nativeOnly.has(d))) pushWake(d, rings ? 'call' : 'activity', rings ? phoneCallId(ring!.call, d) : undefined).catch(() => {});
  }
}

/** The people, of those given, who have a device connected right now (any of their devices, in this chat or not). */
async function usersConnected(userIds: string[]): Promise<Set<string>> {
  const on = new Set<string>();
  if (!userIds.length) return on;
  const { rows } = await pool.query('SELECT id, user_id FROM devices WHERE user_id = ANY($1::uuid[]) AND revoked_at IS NULL', [userIds]);
  for (const r of rows) if (!on.has(r.user_id) && (await isOnline(r.id))) on.add(r.user_id);
  return on;
}

async function userInfo(userId: string) {
  const { rows } = await pool.query(
    `SELECT id, email, name, picture, username, public, privacy, identity_key, identity_epoch, official,
            official AND NOT EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id = users.id) AS needs_passkey
       FROM users WHERE id=$1`, [userId]);
  const u = rows[0];
  return u && {
    id: u.id, email: u.email, name: u.name, picture: u.picture, username: u.username, public: u.public, privacy: u.privacy, identityKey: u.identity_key ? b64(u.identity_key) : null, identityEpoch: u.identity_epoch,
    // Only the official account's own devices get these: they switch on its stricter rules in the app.
    ...(u.official ? { official: true, needsPasskey: u.needs_passkey } : {}),
  };
}

// Relay budget: what one account may put into other devices' queues per hour, as bytes times recipients. Without
// it one signed-in account could fill the database's disk with large messages in minutes. In memory, like the
// upload quota. An ordinary message is a few kilobytes, so nobody meets this limit by writing.
const relayed = new Map<string, { start: number; bytes: number }>();
function takeRelayBudget(userId: string, bytes: number, now = Date.now()): boolean {
  let b = relayed.get(userId);
  if (!b || now - b.start > 3_600_000) relayed.set(userId, (b = { start: now, bytes: 0 }));
  if (b.bytes + bytes > config.relayBytesPerHour) return false;
  b.bytes += bytes;
  if (relayed.size > 50_000) for (const [k, v] of relayed) if (now - v.start > 3_600_000) relayed.delete(k);
  return true;
}
const RELAY_FULL = { error: 'You are sending a lot of data. Please wait a while and try again.', code: 'relay_limit' };

// Key packages are single-use, and anyone signed in may take one of any device (that is how people are added to
// chats). So that one account cannot empty somebody's supply and make them unreachable, an account gets only a few
// packages of the same device per hour; the owner's app tops the supply up after every one taken.
const CLAIMS_PER_DEVICE_PER_HOUR = 10;
const claimed = new Map<string, { start: number; n: number }>();
function mayClaim(userId: string, deviceId: string, now = Date.now()): boolean {
  const k = `${userId}|${deviceId}`;
  let c = claimed.get(k);
  if (!c || now - c.start > 3_600_000) claimed.set(k, (c = { start: now, n: 0 }));
  if (claimed.size > 200_000) for (const [key, v] of claimed) if (now - v.start > 3_600_000) claimed.delete(key);
  return ++c.n <= CLAIMS_PER_DEVICE_PER_HOUR;
}

export async function api(app: FastifyInstance) {
  /**
   * Disconnects devices from running calls, in the background: a call server that is down must not fail the
   * request. Retried and checked again until the old join tokens have run out; the outcome is logged (calls.ts).
   */
  const leaveCalls = (identities: string[], conversationId?: string) => kickUntilGone(identities, conversationId, app.log);

  // ---------- auth ----------
  app.post('/auth/google', async (req, reply) => {
    const { credential } = z.object({ credential: z.string() }).parse(req.body);
    let claims;
    try {
      claims = await verifyGoogleIdToken(credential);
    } catch (e) {
      return reply.code(401).send({ error: 'invalid Google credential' });
    }
    const userId = await upsertUser(claims.sub, claims.email, claims.name, claims.picture);
    // With passkeys on the account, Google alone is not enough: the app continues with /auth/passkey or /auth/recovery.
    const ticket = await passkeyTicket(userId);
    if (ticket) return { needsPasskey: true, ticket };
    return { token: await createSession(userId), user: await userInfo(userId) };
  });

  if (config.devLogin) {
    app.log.warn('DEV_LOGIN is enabled: anyone can log in as any email');
    // The browser tests all come from one address and would use up each other's limits (e2e/run-all.sh).
    app.post('/dev/reset-limits', async () => { resetRateLimits(); resetJoinLimits(); resetSeats(); return { ok: true }; });
    // e2e/wake.mjs: which devices the server decided to wake by push since the last look (nothing is sent in a test).
    app.post('/dev/woken', async () => ({ woken: woken.splice(0) }));
    app.post('/auth/dev', async (req) => {
      const { email, name } = z.object({ email: z.string().email(), name: z.string().optional() }).parse(req.body);
      const userId = await upsertUser(`dev:${email}`, email, name ?? email.split('@')[0], '');
      const ticket = await passkeyTicket(userId);
      if (ticket) return { needsPasskey: true, ticket };
      return { token: await createSession(userId), user: await userInfo(userId) };
    });
  }

  app.get('/config', async () => ({
    googleClientId: config.googleClientId,
    // Only when set: the iPhone app then signs in through iOS's own sheet with this client.
    googleIosClientId: config.googleIosClientId || undefined,
    devLogin: config.devLogin,
    vapidPublicKey: vapidPublicKey(),
    livekitUrl: config.livekit.url,
    passkeys: true,
    // The server can reach the iPhone app through Apple, and takes `ring` on a message.
    nativePush: nativePushOn() || undefined, ring: true,
    channels: true, publicChannels: true, reports: true, services: true, pushTest: true, quietChats: true, quietSend: true, softSend: true, staffSend: true, fame: true, seek: true, screenTime: config.screenTime, publicGallery: config.publicGallery, galleryShares: true, qrLink: true,
    // This server keeps post-quantum key packages apart from classical ones. An app must see this before it
    // uploads any: an older server would hand them out to apps that cannot use them.
    pq: config.pq,
  }));

  passkeyRoutes(app, userInfo);
  await modRoutes(app);
  channelRoutes(app);
  fameRoutes(app);
  playsRoutes(app);
  screenTimeRoutes(app);
  galleryRoutes(app);
  shareRoutes(app);
  seekRoutes(app);
  officialRoutes(app, userInfo, createSession, requireDevice);
  qrLinkRoutes(app, userInfo, createSession);

  app.post('/auth/logout', { preHandler: requireUser }, async (req) => {
    await pool.query('DELETE FROM sessions WHERE token_hash=$1', [req.session!.tokenHash]);
    return { ok: true };
  });

  app.get('/me', { preHandler: requireUser }, async (req) => {
    const s = req.session!;
    let device = null;
    if (s.deviceId) {
      const { rows } = await pool.query('SELECT id, name, cert IS NOT NULL AS approved, link_code FROM devices WHERE id=$1', [s.deviceId]);
      device = rows[0] && { id: rows[0].id, name: rows[0].name, approved: rows[0].approved, linkCode: rows[0].link_code };
    }
    // A suspended account learns only that, until when and why.
    // A device that joined with a code and was approved may save one passkey for a few minutes (official.ts).
    const grant = s.official && !s.linked && (await pool.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND passkey_grant_until > now()', [s.tokenHash])).rowCount! > 0;
    return { user: await userInfo(s.userId), device, role: await activeRole(s.userId), ...(s.suspended ? { suspended: s.suspended } : {}), ...(grant ? { passkeyOffer: true } : {}) };
  });

  // ---------- devices and identity ----------
  app.post('/devices', { preHandler: requireUser }, async (req, reply) => {
    const body = z
      .object({ id: UUID.optional(), name: z.string().max(100), signatureKey: B64, identityKey: B64.optional(), cert: B64.optional() })
      .parse(req.body);
    const s = req.session!;
    if (s.deviceId) return reply.code(409).send({ error: 'session already has a device' });
    const sigKey = unb64(body.signatureKey);
    const user = await userInfo(s.userId);
    let identityKey = user.identityKey ? unb64(user.identityKey) : null;
    let approved = false;
    if (!identityKey) {
      // First device: establishes the user's identity key.
      if (!body.identityKey || !body.cert) return reply.code(400).send({ error: 'first device must provide identityKey and cert' });
      identityKey = unb64(body.identityKey);
      if (!verifyEd25519(identityKey, deviceCertMessage(s.userId, sigKey), unb64(body.cert))) {
        return reply.code(400).send({ error: 'bad cert' });
      }
      const set = await pool.query('UPDATE users SET identity_key=$2 WHERE id=$1 AND identity_key IS NULL', [s.userId, identityKey]);
      if (!set.rowCount) return reply.code(409).send({ error: 'another device set up this account at the same time; reload' });
      approved = true;
    }
    const { rows } = await pool.query(
      'INSERT INTO devices (id, user_id, name, signature_key, cert, link_code) VALUES (coalesce($6::uuid, gen_random_uuid()),$1,$2,$3,$4,$5) RETURNING id, link_code',
      [s.userId, body.name, sigKey, approved ? unb64(body.cert!) : null, approved ? null : linkCode(), body.id ?? null],
    );
    await pool.query('UPDATE sessions SET device_id=$2 WHERE token_hash=$1', [s.tokenHash, rows[0].id]);
    if (!approved) await notifyUserDevices(s.userId, rows[0].id);
    return { device: { id: rows[0].id, approved, linkCode: rows[0].link_code }, user: await userInfo(s.userId) };
  });

  app.get('/devices', { preHandler: requireUser }, async (req) => {
    const { rows } = await pool.query(
      `SELECT id, name, cert, cert IS NOT NULL AS approved, link_code, signature_key, created_at, last_seen,
              EXISTS (SELECT 1 FROM sessions se WHERE se.device_id = devices.id AND se.linked_at IS NOT NULL) AS via_code
       FROM devices WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at`,
      [req.session!.userId],
    );
    return rows.map((r) => ({
      id: r.id, name: r.name, approved: r.approved, linkCode: r.approved ? null : r.link_code,
      // Which device let this one in (null: the account's first device, or approved with the identity key).
      approvedBy: r.cert ? parseChainCert(r.cert)?.by ?? null : null,
      signatureKey: b64(r.signature_key), createdAt: r.created_at, lastSeen: r.last_seen,
      // It signed in with a code made on another device of this account (official account only).
      ...(r.via_code && !r.approved && req.session!.official ? { viaCode: true } : {}),
    }));
  });

  /** An approved device that holds the identity key signs a pending device. */
  app.post('/devices/:id/approve', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const { cert, linkCode: code } = z.object({ cert: B64, linkCode: z.string() }).parse(req.body);
    const s = req.session!;
    const { rows } = await pool.query(
      `SELECT d.signature_key, d.link_code, u.identity_key FROM devices d JOIN users u ON u.id=d.user_id
       WHERE d.id=$1 AND d.user_id=$2 AND d.cert IS NULL AND d.revoked_at IS NULL`,
      [id, s.userId],
    );
    const d = rows[0];
    if (!d) return reply.code(404).send({ error: 'no such pending device' });
    if (d.link_code !== code) return reply.code(400).send({ error: 'link code does not match' });
    if (id === s.deviceId) return reply.code(403).send({ error: 'a device cannot approve itself' });
    // Only an approved, unrevoked device approves (a pending or Google-only session never gets here with a say).
    const me = await pool.query('SELECT signature_key, cert FROM devices WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND cert IS NOT NULL', [s.deviceId, s.userId]);
    if (!me.rowCount) return reply.code(403).send({ error: 'only an approved device can approve' });
    // Official account: a device that came in with a code is approved only by a session that showed its passkey in the last five
    // minutes, whatever client asks. The permission to save a passkey (below) then always follows. Other accounts
    // confirmed when they let the scanned QR code in (qrlink.ts).
    const viaCode = await pool.query(
      `SELECT (SELECT passkey_at > now() - interval '5 minutes' FROM sessions WHERE token_hash=$2) AS ok
         FROM sessions WHERE device_id=$1 AND linked_at IS NOT NULL LIMIT 1`, [id, s.tokenHash]);
    if (s.official && viaCode.rowCount && !viaCode.rows[0].ok) return reply.code(403).send({ error: 'confirm with your passkey first', code: 'confirm_required' });
    const raw = unb64(cert);
    if (raw.length !== 64) {
      // Approved by this device: the approver in the certificate must be the caller, with the key and the
      // certificate the server already holds for it. Nothing about the approver is taken from the request.
      const c = parseChainCert(raw);
      if (!c || c.by !== s.deviceId || !Buffer.from(c.key).equals(me.rows[0].signature_key) || !Buffer.from(c.cert).equals(me.rows[0].cert)) {
        return reply.code(400).send({ error: 'bad cert' });
      }
    }
    if (!verifyDeviceChain(d.identity_key, s.userId, d.signature_key, raw)) {
      return reply.code(400).send({ error: 'bad cert' });
    }
    await pool.query('UPDATE devices SET cert=$2, link_code=NULL WHERE id=$1', [id, unb64(cert)]);
    // A device that came in with a code from another device has no passkey to confirm with. When the approver
    // used its own passkey in the last five minutes, the new device may register one passkey within ten minutes.
    if (s.official) await pool.query(
      `UPDATE sessions SET passkey_grant_until = now() + interval '10 minutes'
        WHERE device_id=$1 AND linked_at IS NOT NULL
          AND EXISTS (SELECT 1 FROM sessions a WHERE a.token_hash=$2 AND a.passkey_at > now() - interval '5 minutes')`,
      [id, s.tokenHash]);
    notify(id, { t: 'devices-changed' });
    await notifyUserDevices(s.userId);
    return { ok: true };
  });

  app.delete('/devices/:id', { preHandler: requireUser }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const s = req.session!;
    // Any session may sign out its own device; removing another device needs an approved device.
    if (id !== s.deviceId) {
      const own = s.deviceId ? await pool.query('SELECT 1 FROM devices WHERE id=$1 AND cert IS NOT NULL AND revoked_at IS NULL', [s.deviceId]) : null;
      if (!own?.rowCount) return reply.code(403).send({ error: 'only an approved device can remove other devices' });
    }
    const r = await pool.query('UPDATE devices SET revoked_at=now() WHERE id=$1 AND user_id=$2 RETURNING id', [id, s.userId]);
    if (!r.rowCount) return reply.code(404).send({ error: 'not found' });
    await pool.query('DELETE FROM sessions WHERE device_id=$1', [id]);
    await pool.query('DELETE FROM key_packages WHERE device_id=$1', [id]);
    await cutOffDevices(pool, [id]);
    notify(id, { t: 'revoked' });
    leaveCalls([`${s.userId}:${id}`]);
    await notifyUserDevices(s.userId);
    return { ok: true };
  });

  /**
   * Start a new identity when no existing device is available. Revokes all other devices;
   * contacts will see an identity-change warning.
   */
  app.post('/identity/reset', { preHandler: [requireUser, requireFresh] }, async (req, reply) => {
    const body = z.object({ id: UUID.optional(), name: z.string().max(100), signatureKey: B64, identityKey: B64, cert: B64 }).parse(req.body);
    const s = req.session!;
    const sigKey = unb64(body.signatureKey);
    const idKey = unb64(body.identityKey);
    if (!verifyEd25519(idKey, deviceCertMessage(s.userId, sigKey), unb64(body.cert))) return reply.code(400).send({ error: 'bad cert' });
    // While the account still has approved devices the reset waits, so they can be told and can cancel it.
    // An account with passkeys only gets here after a passkey or recovery code (requireFresh), which is proof enough.
    // The official account never skips the wait: its one-time code is not a strong factor.
    const waiting = await resetGate(s, { strong: !s.official && (await hasPasskeys(s.userId)) });
    if (waiting) return reply.code(202).send(waiting);
    let revoked: string[] = [];
    const deviceId = await tx(async (c) => {
      const old = await c.query('UPDATE devices SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL RETURNING id', [s.userId]);
      revoked = old.rows.map((r) => r.id as string);
      await cutOffDevices(c, revoked);
      await c.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [s.userId, s.tokenHash]);
      await c.query('UPDATE users SET identity_key=$2, identity_epoch=identity_epoch+1 WHERE id=$1', [s.userId, idKey]);
      // A staff role never survives a change of keys: it has to be given again.
      const hadRole = await c.query(`UPDATE users SET role='user' WHERE id=$1 AND role<>'user'`, [s.userId]);
      if (hadRole.rowCount) await logAction(c, s.userId, 'role-ended-reset', s.userId);
      await c.query('DELETE FROM mod_invites WHERE user_id=$1', [s.userId]);
      const { rows } = await c.query('INSERT INTO devices (id, user_id, name, signature_key, cert) VALUES (coalesce($5::uuid, gen_random_uuid()),$1,$2,$3,$4) RETURNING id', [s.userId, body.name, sigKey, unb64(body.cert), body.id ?? null]);
      await c.query('UPDATE sessions SET device_id=$2 WHERE token_hash=$1', [s.tokenHash, rows[0].id]);
      return rows[0].id as string;
    });
    for (const d of revoked) notify(d, { t: 'revoked' });
    leaveCalls(revoked.map((d) => `${s.userId}:${d}`));
    return { device: { id: deviceId, approved: true }, user: await userInfo(s.userId) };
  });

  app.get('/identity/reset', { preHandler: requireUser }, async (req) => pendingReset(req.session!));

  /** An approved device stops a pending reset and signs out the session that asked for it. */
  app.delete('/identity/reset', { preHandler: requireDevice }, async (req) => ({ canceled: await cancelReset(req.session!.userId) }));

  // ---------- key packages ----------
  app.post('/key-packages', { preHandler: requireDevice }, async (req, reply) => {
    const { packages, suite } = z.object({ packages: z.array(B64).max(MAX_KEY_PACKAGES), suite: SUITE }).parse(req.body);
    if (suite === 'pq' && !config.pq) return reply.code(400).send({ error: 'post-quantum key packages are not accepted yet' });
    const d = req.session!.deviceId!;
    const { rows } = await pool.query('SELECT count(*)::int AS n, (SELECT count(*)::int FROM key_packages WHERE device_id=$1) AS total FROM key_packages WHERE device_id=$1 AND suite=$2', [d, suite]);
    if (rows[0].n + packages.length > MAX_KEY_PACKAGES) return reply.code(400).send({ error: 'too many key packages' });
    for (const p of packages) await pool.query('INSERT INTO key_packages (device_id, data, suite) VALUES ($1,$2,$3)', [d, unb64(p), suite]);
    // A device that just got its first key packages (of either kind) can now be added to conversations.
    if (rows[0].n === 0) await notifyUserDevices(req.session!.userId, d);
    // Its first post-quantum ones: tell the people it shares chats with, so those chats can move to post-quantum groups.
    if (rows[0].n === 0 && suite === 'pq' && packages.length) {
      const peers = await pool.query('SELECT DISTINCT cd2.device_id FROM conversation_devices cd JOIN conversation_devices cd2 ON cd2.conversation_id=cd.conversation_id WHERE cd.device_id=$1 AND cd2.device_id<>$1', [d]);
      for (const r of peers.rows) notify(r.device_id, { t: 'devices-changed' });
    }
    return { count: rows[0].n + packages.length };
  });

  app.get('/key-packages/count', { preHandler: requireDevice }, async (req) => {
    const { suite } = z.object({ suite: SUITE }).parse(req.query);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM key_packages WHERE device_id=$1 AND suite=$2', [req.session!.deviceId, suite]);
    return { count: rows[0].n };
  });

  /** Public directory info for users: identity key and approved devices with certs. */
  app.post('/users/devices', { preHandler: requireDevice }, async (req) => {
    const { userIds } = z.object({ userIds: z.array(UUID).max(200) }).parse(req.body);
    // Never another user's email (only your own); the Google photo follows the owner's photo privacy.
    const { rows } = await pool.query(
      `SELECT u.id AS user_id, CASE WHEN u.id=$2 THEN u.name ELSE ${NAME_SQL('u')} END AS name, u.username, u.identity_key, u.identity_epoch, d.id AS device_id, d.signature_key, d.cert,
              ($3 AND EXISTS (SELECT 1 FROM key_packages k WHERE k.device_id=d.id AND k.suite='pq')) AS pq,
              CASE WHEN u.id=$2 THEN u.email ELSE '' END AS email,
              CASE WHEN u.id=$2 THEN u.picture ELSE ${PHOTO_SQL(SHARES_SQL('$2'))} END AS picture
       FROM users u LEFT JOIN devices d ON d.user_id=u.id AND d.cert IS NOT NULL AND d.revoked_at IS NULL
       WHERE u.id = ANY($1)`,
      [userIds, req.session!.userId, config.pq],
    );
    const out: Record<string, any> = {};
    for (const r of rows) {
      out[r.user_id] ??= { id: r.user_id, name: r.name, email: r.email, picture: r.picture, username: r.username, identityKey: r.identity_key ? b64(r.identity_key) : null, identityEpoch: r.identity_epoch, devices: [] };
      if (r.device_id) out[r.user_id].devices.push({ id: r.device_id, signatureKey: b64(r.signature_key), cert: b64(r.cert), pq: r.pq });
    }
    return Object.values(out);
  });

  /** Claims one KeyPackage per requested device (consumed). */
  app.post('/key-packages/claim', { preHandler: requireDevice }, async (req) => {
    const { deviceIds, suite } = z.object({ deviceIds: z.array(UUID).max(500), suite: SUITE }).parse(req.body);
    const out: Record<string, string | null> = {};
    // My own devices are not counted: a new device of mine has to be added to every chat I am in, by my other
    // devices, and the limit exists to stop somebody else from emptying a supply.
    const own = new Set((await pool.query('SELECT id FROM devices WHERE user_id=$1 AND id = ANY($2::uuid[])', [req.session!.userId, deviceIds])).rows.map((r) => r.id as string));
    for (const d of suite === 'pq' && !config.pq ? [] : [...new Set(deviceIds)]) {
      if (!own.has(d) && !mayClaim(req.session!.userId, d)) { out[d] = null; continue; }
      const { rows } = await pool.query(
        `DELETE FROM key_packages WHERE id = (SELECT id FROM key_packages WHERE device_id=$1 AND suite=$2 ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING data`,
        [d, suite],
      );
      out[d] = rows[0] ? b64(rows[0].data) : null;
      if (rows[0]) notify(d, { t: 'devices-changed' }); // nudges the owner to top up
    }
    return out;
  });

  // Find a user by email or by @username (the @ is optional).
  app.get('/users/lookup', { preHandler: requireUser }, async (req, reply) => {
    const { q, email } = z.object({ q: z.string().trim().min(1).max(254).optional(), email: z.string().optional() }).parse(req.query);
    const query = (q ?? email ?? '').trim();
    const byEmail = query.includes('@') && !query.startsWith('@');
    const value = byEmail ? query : query.replace(/^@/, '');
    if (!byEmail && !USERNAME.test(value)) return reply.code(400).send({ error: 'enter an email or a @username' });
    // The answer never carries an email, even when the caller searched by one.
    const { rows } = await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, '' AS email, ${PHOTO_SQL(SHARES_SQL('$2'))} AS picture, u.username
         FROM users u WHERE ${byEmail ? 'lower(u.email)=lower($1)' : 'lower(u.username)=lower($1) AND u.public AND NOT u.unlisted'} AND u.identity_key IS NOT NULL
          AND NOT COALESCE(u.suspended_until > now(), false)`,
      [value, req.session!.userId],
    );
    if (!rows[0]) return reply.code(404).send({ error: byEmail ? 'no CapeTown user with that email' : 'no public CapeTown profile with that username' });
    return rows[0];
  });

  // Privacy choices are enforced by the user's own devices (the server can't read calls or messages);
  // stored here so all of the user's devices share them.
  // ---------- online status ----------
  /**
   * My devices hand a random "presence token" to the people who may see my status, inside end-to-end encrypted
   * messages; the server keeps only its hash. So the server never learns my contact or block lists: it answers
   * a status request only when the asker shares a chat with me and shows the token. null switches status off.
   */
  app.post('/me/presence-token', { preHandler: requireDevice }, async (req) => {
    const { hash } = z.object({ hash: B64.nullable() }).parse(req.body);
    const bytes = hash ? unb64(hash) : null;
    if (bytes && bytes.length !== 32) throw Object.assign(new Error('bad hash'), { statusCode: 400 });
    await pool.query('UPDATE users SET presence_hash=$2 WHERE id=$1', [req.session!.userId, bytes]);
    return { ok: true };
  });

  app.post('/users/presence', { preHandler: requireDevice }, async (req) => {
    const { items } = z.object({ items: z.array(z.object({ id: UUID, token: z.string().min(16).max(128) })).max(200) }).parse(req.body);
    const me = req.session!.userId;
    const tokens = new Map(items.map((i) => [i.id, createHash('sha256').update(i.token).digest()]));
    const { rows } = await pool.query(
      `SELECT u.id, u.presence_hash, (SELECT max(d.last_seen) FROM devices d WHERE d.user_id=u.id AND d.revoked_at IS NULL) AS last_seen,
              ARRAY(SELECT d.id FROM devices d WHERE d.user_id=u.id AND d.revoked_at IS NULL AND d.cert IS NOT NULL) AS devices,
              (SELECT presence_hash IS NULL FROM users WHERE id=$2) AS asker_hidden
         FROM users u WHERE u.id = ANY($1) AND u.id <> $2 AND ${SHARES_SQL('$2')}`,
      [[...tokens.keys()], me],
    );
    const out: { id: string; online?: boolean; lastSeen?: string | null; recently?: boolean }[] = [];
    for (const r of rows) {
      const want = tokens.get(r.id)!;
      if (!r.presence_hash || r.presence_hash.length !== want.length || !timingSafeEqual(r.presence_hash, want)) continue;
      let online = false;
      for (const d of r.devices as string[]) if (await isOnline(d)) { online = true; break; }
      const seen: Date | null = r.last_seen;
      // Someone who hides their own status gets only a rough answer about others.
      if (r.asker_hidden) out.push({ id: r.id, recently: online || (!!seen && Date.now() - seen.getTime() < 3 * 24 * 3600 * 1000) });
      else out.push({ id: r.id, online, lastSeen: online ? null : seen?.toISOString() ?? null });
    }
    return out;
  });

  /**
   * Deletes my account: profile, email, @username, devices, sessions, key packages, push subscriptions, queued
   * messages and every file I uploaded. Signs out all my devices. Chats stay for the other people in them.
   * Signing in again with the same Google account creates a new, empty account.
   */
  // Only from an approved device: a Google sign-in alone must not be able to delete the account.
  app.delete('/me', { preHandler: [requireDevice, notOfficial, requireFresh] }, async (req, reply) => {
    const { confirm } = z.object({ confirm: z.literal('DELETE') }).parse(req.body ?? {});
    void confirm;
    const userId = req.session!.userId;
    const devices = (await pool.query<{ id: string }>('SELECT id FROM devices WHERE user_id=$1', [userId])).rows.map((r) => r.id);
    await tx(async (c) => {
      // A suspended account may delete itself, but the suspension waits for the same sign-in to come back: only a
      // hash of the sign-in's id is kept, until the suspension runs out.
      await c.query(
        `INSERT INTO suspended_signins (sub_hash, until, reason) SELECT sha256(convert_to('capetown-suspended:' || google_sub, 'UTF8')), suspended_until, COALESCE(suspended_reason, 'other')
           FROM users WHERE id=$1 AND suspended_until > now()
         ON CONFLICT (sub_hash) DO UPDATE SET until=EXCLUDED.until, reason=EXCLUDED.reason`, [userId]);
      await cutOffDevices(c, devices);
      await c.query('UPDATE conversations SET created_by=NULL WHERE created_by=$1', [userId]);
      await c.query('DELETE FROM users WHERE id=$1', [userId]); // cascades to devices, sessions, key packages, memberships
    });
    for (const d of devices) notify(d, { t: 'revoked' });
    leaveCalls(devices.map((d) => `${userId}:${d}`));
    // Uploaded files (attachments, stories, history bundles): found by the owner in their sidecar.
    const files = await readdir(config.attachmentsDir).catch(() => [] as string[]);
    for (const f of files) {
      if (!f.endsWith('.meta')) continue;
      const id = f.slice(0, -5);
      if ((await readMeta(id))?.owner === userId) await removeAttachment(id);
    }
    req.log.info('account deleted');
    return reply.send({ ok: true });
  });

  app.post('/me/privacy', { preHandler: [requireUser, notOfficial] }, async (req) => {
    const who = z.enum(['everyone', 'contacts', 'nobody']);
    const privacy = z.object({ calls: who, photo: who, groups: z.enum(['everyone', 'contacts']), lastSeen: who.optional() }).parse(req.body);
    // A photo that is no longer for everyone leaves Browse at once.
    await pool.query(
      `UPDATE users SET privacy=$2, public_avatar=CASE WHEN $3 THEN public_avatar ELSE NULL END,
              custom_avatar=CASE WHEN $3 THEN custom_avatar ELSE true END WHERE id=$1`,
      [req.session!.userId, privacy, privacy.photo === 'everyone'],
    );
    return privacy;
  });

  // The photo shown in Browse. Only sent by public profiles whose photo is visible to everyone.
  app.post('/me/public-avatar', { preHandler: requireUser }, async (req) => {
    const { avatar, custom } = z.object({
      avatar: z.string().max(120_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).nullable(),
      custom: z.boolean(),
    }).parse(req.body);
    await pool.query('UPDATE users SET public_avatar=$2, custom_avatar=$3 WHERE id=$1', [req.session!.userId, avatar, custom]);
    return { ok: true };
  });

  app.post('/me/public', { preHandler: [requireUser, notOfficial] }, async (req) => {
    const { public: isPublic } = z.object({ public: z.boolean() }).parse(req.body);
    // Going private erases what was public by choice: the services lists and "open to work".
    await pool.query(`UPDATE users SET public=$2${isPublic ? '' : ", offers='{}', needs='{}', open_to_work=false"} WHERE id=$1`, [req.session!.userId, isPublic]);
    return { public: isPublic };
  });

  // Services I offer, services I need, and "open to work": only on a public profile with a @username. Plain text.
  app.get('/me/services', { preHandler: requireUser }, async (req) => {
    const r = (await pool.query('SELECT offers, needs, open_to_work FROM users WHERE id=$1', [req.session!.userId])).rows[0];
    return { offers: r?.offers ?? [], needs: r?.needs ?? [], openToWork: !!r?.open_to_work };
  });
  app.post('/me/services', { preHandler: requireDevice }, async (req, reply) => {
    const item = z.string().transform((x) => x.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).pipe(z.string().min(2).max(60));
    const list = z.array(item).max(8).transform((l) => [...new Map(l.map((x) => [x.toLowerCase(), x])).values()]);
    const body = z.object({ offers: list, needs: list, openToWork: z.boolean() }).parse(req.body);
    const r = await pool.query(
      `UPDATE users SET offers=$2, needs=$3, open_to_work=$4 WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted`,
      [req.session!.userId, body.offers, body.needs, body.openToWork]);
    if (!r.rowCount) {
      const u = (await pool.query('SELECT unlisted FROM users WHERE id=$1', [req.session!.userId])).rows[0];
      return reply.code(400).send({ error: u?.unlisted ? 'Your profile is not listed in Browse People, so it cannot show services.' : 'Services need a public profile with a @username.' });
    }
    return { offers: body.offers, needs: body.needs, openToWork: body.openToWork };
  });

  // What one public profile offers and needs, for its profile card. Anything else answers as if there were nothing.
  app.get('/users/:id/services', { preHandler: requireUser }, async (req) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const r = (await pool.query(
      `SELECT offers, needs, open_to_work FROM users WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted AND NOT COALESCE(suspended_until > now(), false)`, [id])).rows[0];
    return { offers: r?.offers ?? [], needs: r?.needs ?? [], openToWork: !!r?.open_to_work };
  });

  // Public profiles with a username, searchable by @username or name. No emails here.
  //
  // The service's own account (official.ts) administers the service and gets every account that has finished
  // setting up: private, not listed and suspended ones too, each marked as such. Only on an approved device, and
  // that account cannot work without a passkey. Still no emails, and nothing here says more than name, @username
  // and the photo the owner's photo privacy allows. Nobody else can ask for this view: it follows from the
  // session's account, never from the request.
  app.get('/users/browse', { preHandler: requireUser }, async (req) => {
    const { q, show } = z.object({ q: z.string().trim().max(64).default(''), show: z.enum(['all', 'offers', 'needs', 'work', 'private']).default('all') }).parse(req.query);
    const term = q.replace(/^@/, '').replace(/[\\%_]/g, (c) => '\\' + c);
    const s = req.session!;
    const everyone = s.official && !!s.deviceId
      && (await pool.query('SELECT 1 FROM devices WHERE id=$1 AND user_id=$2 AND cert IS NOT NULL AND revoked_at IS NULL', [s.deviceId, s.userId])).rowCount! > 0;
    if (show === 'private' && !everyone) return [];
    const { rows } = await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, u.username, u.offers, u.needs, u.open_to_work AS "openToWork",
              CASE WHEN NOT u.public THEN ${PHOTO_SQL(SHARES_SQL('$2'))}
                   WHEN coalesce(u.privacy->>'photo','everyone')<>'everyone' THEN ''
                   ELSE COALESCE(u.public_avatar, CASE WHEN u.custom_avatar THEN '' ELSE u.picture END) END AS picture
              ${everyone ? `, NOT u.public AS private, u.unlisted, COALESCE(u.suspended_until > now(), false) AS suspended` : ''}
         FROM users u
        WHERE u.identity_key IS NOT NULL AND u.id <> $2
          AND ${everyone ? 'true' : 'u.public AND u.username IS NOT NULL AND NOT u.unlisted AND NOT COALESCE(u.suspended_until > now(), false)'}
          AND ($1 = '' OR lower(u.username) LIKE lower($1) || '%' OR lower(${NAME_SQL('u')}) LIKE '%' || lower($1) || '%'
               OR ($3 <> 'needs' AND lower(array_to_string(u.offers, E'\n')) LIKE '%' || lower($1) || '%')
               OR ($3 <> 'offers' AND lower(array_to_string(u.needs, E'\n')) LIKE '%' || lower($1) || '%'))
          AND CASE $3 WHEN 'offers' THEN cardinality(u.offers) > 0 WHEN 'needs' THEN cardinality(u.needs) > 0 WHEN 'work' THEN u.open_to_work
                      WHEN 'private' THEN NOT u.public ELSE true END
        ORDER BY lower(u.username) NULLS LAST, lower(${NAME_SQL('u')}), u.id LIMIT ${everyone ? BROWSE_ALL_LIMIT : 50}`,
      [term, s.userId, show],
    );
    return rows;
  });

  app.post('/me/username', { preHandler: [requireUser, notOfficial] }, async (req, reply) => {
    const { username } = z.object({ username: z.string().trim().nullable() }).parse(req.body);
    const value = username ? username.replace(/^@/, '') : null;
    if (value !== null && !USERNAME.test(value)) {
      return reply.code(400).send({ error: 'Username: 3 to 32 characters, letters, digits and _, starting with a letter.' });
    }
    // Names that would pass for the service itself. Same answer as for a name somebody else holds.
    if (value !== null && reservedUsername(value)) return reply.code(409).send({ error: 'That username is taken.' });
    try {
      await pool.query(`UPDATE users SET username=$2${value === null ? ", offers='{}', needs='{}', open_to_work=false" : ''} WHERE id=$1`, [req.session!.userId, value]);
    } catch (e: any) {
      if (e.code === '23505') return reply.code(409).send({ error: 'That username is taken.' });
      throw e;
    }
    return { username: value };
  });

  // ---------- conversations ----------
  app.post('/conversations', { preHandler: requireDevice }, async (req, reply) => {
    const { id, kind, peer, channel, met } = z.object({ id: UUID, kind: z.enum(['direct', 'group']), peer: UUID.optional(), channel: z.boolean().optional(), met: z.boolean().optional() }).parse(req.body);
    const isChannel = kind === 'group' && channel === true;
    const s = req.session!;
    if (kind === 'direct' && (!peer || peer === s.userId)) return reply.code(400).send({ error: 'direct chat needs another user' });
    if (kind === 'group' && s.official) return reply.code(403).send({ error: 'Not available for this account.' });
    const directKey = kind === 'direct' ? [s.userId, peer!].sort().join(':') : null;
    return tx(async (c) => {
      // A direct chat this user has left (none of their devices remain in it) no longer blocks a new one.
      // Two who have just found each other in a game's waiting room (seek.ts) may also start anew when it was the
      // other one who had deleted their old chat: picking somebody there is their wish to be in touch.
      if (directKey) {
        const outs = met && justMet(s.userId, peer!) ? [s.userId, peer!] : [s.userId];
        await c.query(
          `UPDATE conversations SET direct_key=NULL WHERE direct_key=$1 AND created_at < now() - interval '2 minutes'
           AND EXISTS (SELECT 1 FROM unnest($2::uuid[]) AS o(u)
                        WHERE NOT EXISTS (SELECT 1 FROM conversation_devices cd WHERE cd.conversation_id=conversations.id AND cd.user_id=o.u))`,
          [directKey, outs],
        );
      }
      const ins = await c.query(
        'INSERT INTO conversations (id, kind, created_by, direct_key, channel) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (direct_key) DO NOTHING RETURNING id',
        [id, kind, s.userId, directKey, isChannel],
      );
      if (!ins.rowCount) {
        // The two users already have a direct chat (maybe started by the other side at the same time).
        const { rows } = await c.query('SELECT id FROM conversations WHERE direct_key=$1', [directKey]);
        return { id: rows[0].id as string, existing: true };
      }
      await c.query('INSERT INTO conversation_devices (conversation_id, device_id, user_id) VALUES ($1,$2,$3)', [id, s.deviceId, s.userId]);
      return { id, existing: false, epoch: 0 };
    });
  });

  app.get('/conversations', { preHandler: requireDevice }, async (req) => {
    const { rows } = await pool.query(
      `SELECT c.id, c.kind, c.epoch, c.created_at, c.channel, c.pub_ever,
              array_agg(DISTINCT cd2.user_id) AS user_ids
       FROM conversation_devices cd JOIN conversations c ON c.id=cd.conversation_id
       JOIN conversation_devices cd2 ON cd2.conversation_id=c.id
       WHERE cd.device_id=$1 GROUP BY c.id ORDER BY c.created_at`,
      [req.session!.deviceId],
    );
    // For a channel the answer has a number, not the subscribers.
    return rows.map((r) => (r.channel
      // guarded: it is or was public, so only its owner and admins change who is in it.
      ? { id: r.id, kind: r.kind, epoch: Number(r.epoch), userIds: [], channel: true, count: r.user_ids.length, ...(r.pub_ever ? { guarded: true } : {}) }
      : { id: r.id, kind: r.kind, epoch: Number(r.epoch), userIds: r.user_ids }));
  });

  /**
   * Submit an MLS Commit. The server orders commits: it is accepted only if `epoch`
   * equals the conversation's current epoch. `addDevices` / `removeDevices` declare
   * the membership change so the server knows where to fan out.
   */
  app.post('/conversations/:id/commit', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const body = z
      .object({
        epoch: z.number().int().nonnegative(),
        commit: B64,
        welcome: B64.optional(),
        addDevices: z.array(UUID).max(500).default([]),
        removeDevices: z.array(UUID).max(500).default([]),
      })
      .parse(req.body);
    const s = req.session!;
    // Checked before anything is written: an error object returned from tx() would still commit.
    if (body.addDevices.length && !body.welcome) return reply.code(400).send({ error: 'welcome required when adding devices' });
    // Counted against the sender's relay budget before anything is stored: the commit goes to every member device,
    // the welcome to every added one.
    const members = (await pool.query('SELECT count(*)::int AS n FROM conversation_devices WHERE conversation_id=$1', [id])).rows[0].n as number;
    if (!takeRelayBudget(s.userId, Math.ceil(body.commit.length * 0.75) * members + Math.ceil((body.welcome?.length ?? 0) * 0.75) * body.addDevices.length)) {
      return reply.code(429).header('retry-after', 600).send(RELAY_FULL);
    }
    const result = await tx(async (c) => {
      const conv = await c.query('SELECT epoch, channel, kind, pub_ever, created_by FROM conversations WHERE id=$1 FOR UPDATE', [id]);
      if (!conv.rows[0]) return { code: 404, error: 'no such conversation' };
      if (conv.rows[0].channel && body.addDevices.length) {
        // The measured limit of a channel (see CHANGELOG 1.25): beyond it every join gets slow for everyone.
        const n = await c.query('SELECT count(*)::int AS n FROM conversation_devices WHERE conversation_id=$1', [id]);
        if (n.rows[0].n + body.addDevices.length > CHANNEL_MAX_DEVICES) return { code: 400, error: 'This channel is full.' };
      }
      const member = await c.query('SELECT 1 FROM conversation_devices WHERE conversation_id=$1 AND device_id=$2', [id, s.deviceId]);
      if (!member.rowCount) return { code: 403, error: 'not a member' };
      // A channel that is or was public has strangers in it. The server cannot read a commit, so it cannot let a
      // subscriber make "only harmless" ones: there, nobody but the owner and the admins changes the group at all.
      if (conv.rows[0].channel && conv.rows[0].pub_ever && !(await mayChangeMembers(c, id, conv.rows[0].created_by, s.userId))) {
        return { code: 403, error: 'Only the owner and admins can change who is in this channel.', errorCode: 'posters_only' };
      }
      // The official account is only ever in chats with one person: it cannot be put into a group or channel.
      if (conv.rows[0].kind !== 'direct' && body.addDevices.length) {
        const off = await c.query('SELECT 1 FROM devices d JOIN users u ON u.id = d.user_id WHERE d.id = ANY($1) AND u.official LIMIT 1', [body.addDevices]);
        if (off.rowCount) return { code: 403, error: 'This account cannot be added to groups.' };
      }
      // Someone the owner keeps out of a channel comes back only through the owner.
      if (conv.rows[0].channel && body.addDevices.length) {
        const who = await c.query('SELECT DISTINCT user_id FROM devices WHERE id = ANY($1) AND user_id <> $2', [body.addDevices, s.userId]);
        if (await keptOut(c, id, who.rows.map((r) => r.user_id as string), s.userId)) return { code: 403, error: 'The owner keeps this person out of the channel.' };
      }
      const epoch = Number(conv.rows[0].epoch);
      if (epoch !== body.epoch) return { code: 409, error: 'epoch mismatch', epoch };
      // Fan the commit out to every current member device except the sender.
      const { rows: recipients } = await c.query('SELECT device_id FROM conversation_devices WHERE conversation_id=$1 AND device_id<>$2', [id, s.deviceId]);
      const commit = unb64(body.commit);
      await c.query('INSERT INTO conversation_commits (conversation_id, epoch, hash) VALUES ($1,$2,$3)', [id, epoch, createHash('sha256').update(commit).digest()]);
      for (const r of recipients) {
        await c.query('INSERT INTO inbox (device_id, conversation_id, kind, sender_device, epoch, payload) VALUES ($1,$2,$3,$4,$5,$6)', [r.device_id, id, 'commit', s.deviceId, epoch, commit]);
      }
      // Who has a device in the chat before this commit, also one that this very commit replaces.
      const here = new Set((await c.query('SELECT DISTINCT user_id FROM conversation_devices WHERE conversation_id=$1', [id])).rows.map((r) => r.user_id as string));
      let left: string[] = [];
      if (body.removeDevices.length) {
        const gone = await c.query('SELECT device_id, user_id FROM conversation_devices WHERE conversation_id=$1 AND device_id = ANY($2)', [id, body.removeDevices]);
        left = gone.rows.map((r) => `${r.user_id}:${r.device_id}`);
        await c.query('DELETE FROM conversation_devices WHERE conversation_id=$1 AND device_id = ANY($2)', [id, body.removeDevices]);
      }
      const added: string[] = [], invited = new Set<string>();
      if (body.addDevices.length) {
        const { rows: devs } = await c.query('SELECT id, user_id FROM devices WHERE id = ANY($1) AND cert IS NOT NULL AND revoked_at IS NULL', [body.addDevices]);
        if (conv.rows[0].channel) await joinsServed(c, id, [...new Set(devs.map((d) => d.user_id as string))], s.userId);
        // Somebody who left and is brought back by another person has not written in the chat since.
        await c.query(
          `DELETE FROM ring_ok r WHERE r.conversation_id=$1 AND r.user_id = ANY($2::uuid[])
             AND NOT EXISTS (SELECT 1 FROM conversation_devices x WHERE x.conversation_id=$1 AND x.user_id=r.user_id)`, [id, devs.map((d) => d.user_id)]);
        const welcome = unb64(body.welcome!);
        for (const d of devs) {
          await c.query('INSERT INTO conversation_devices (conversation_id, device_id, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [id, d.id, d.user_id]);
          await c.query('INSERT INTO inbox (device_id, conversation_id, kind, sender_device, epoch, payload) VALUES ($1,$2,$3,$4,$5,$6)', [d.id, id, 'welcome', s.deviceId, epoch + 1, welcome]);
          added.push(d.id);
          if (d.user_id !== s.userId && !here.has(d.user_id)) invited.add(d.id);
        }
      }
      await c.query('UPDATE conversations SET epoch=epoch+1 WHERE id=$1', [id]);
      return { code: 200, epoch: epoch + 1, wake: [...recipients.map((r) => r.device_id as string), ...added], invited, left: left.filter((i) => !added.includes(i.split(':')[1])) };
    });
    if (result.code !== 200) return reply.code(result.code).send('errorCode' in result ? { error: result.error, code: result.errorCode } : result);
    // Devices taken out of the chat also leave its running call.
    if (result.left?.length) leaveCalls(result.left, id);
    // A commit is the apps' own business (a new device of somebody, new keys): it goes out to those who are connected
    // and waits for the rest. A push only for people who were not in the chat until now. Linking one new device makes
    // a commit in every chat, and each of them used to show "New activity" on every closed app in that chat.
    await wakeDevices(result.wake!, id, false, result.invited);
    return { epoch: result.epoch };
  });

  /** SHA-256 of the commit accepted at `epoch`, for a member who does not know whether its own commit got through. */
  app.get('/conversations/:id/commits/:epoch', { preHandler: requireDevice }, async (req, reply) => {
    const { id, epoch } = z.object({ id: UUID, epoch: z.coerce.number().int().nonnegative() }).parse(req.params);
    const member = await pool.query('SELECT 1 FROM conversation_devices WHERE conversation_id=$1 AND device_id=$2', [id, req.session!.deviceId]);
    if (!member.rowCount) return reply.code(403).send({ error: 'not a member' });
    const { rows } = await pool.query('SELECT hash FROM conversation_commits WHERE conversation_id=$1 AND epoch=$2', [id, epoch]);
    return { hash: rows[0] ? b64(rows[0].hash) : null };
  });

  /** Submit an MLS application message (ciphertext). */
  app.post('/conversations/:id/messages', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    // `quiet`: the sender's app says this message needs no wake-up of a closed app (a follow-up such as the next
    // position of a live location). It can only make the server do less: the message is stored and delivered as usual.
    // `staff`: in a channel, the sender's app asks that only the devices of those who run the channel (its creator
    // and the admins the creator named, see channels.ts) get this message. That is how "I have viewed the posts"
    // travels: no other subscriber's device is handed it. Like `quiet` it can only make the server do less. Such a
    // message never wakes a closed app, and it is small.
    // `soft` and `own`: see wakeup.ts. The sender's own other devices are not woken unless `own` says so, and a
    // `soft` message (a move in a game) wakes only people who have no device connected.
    // `ring`: this message is a call that rings, with the call's random id. The iPhone app needs a push of its own kind
    // for that. The server learns nothing it does not know a moment later, when the caller asks to join that call
    // (/calls/token).
    const { payload, epoch, quiet, staff, soft, own, ring } = z.object({ ring: UUID.optional(), payload: B64, epoch: z.number().int().nonnegative(), quiet: z.boolean().optional(), staff: z.boolean().optional(), soft: z.boolean().optional(), own: z.boolean().optional() }).parse(req.body);
    const s = req.session!;
    const data = unb64(payload);
    const { rows } = await pool.query(
      `SELECT cd.device_id, cd.user_id, u.official, c.channel,
              (c.created_by = cd.user_id OR EXISTS (SELECT 1 FROM channel_admins a WHERE a.conversation_id=c.id AND a.user_id=cd.user_id)) AS runs
         FROM conversation_devices cd JOIN users u ON u.id = cd.user_id JOIN conversations c ON c.id = cd.conversation_id
        WHERE cd.conversation_id=$1`, [id]);
    if (!rows.some((r) => r.device_id === s.deviceId)) return reply.code(403).send({ error: 'not a member' });
    if (staff) {
      if (!rows[0].channel) return reply.code(400).send({ error: 'Only a channel has this.' });
      if (data.length > STAFF_MESSAGE_MAX) return reply.code(413).send({ error: 'too large' });
      if (!staffMessageAllowed(`${s.deviceId}:${id}`)) return reply.code(429).header('retry-after', 600).send({ error: 'Too many of these. Please try again later.' });
    }
    // Anyone can write to the official account without being accepted first, so what one person sends is capped.
    if (!s.official && rows.some((r) => r.official) && !officialMessageAllowed(s.userId)) {
      return reply.code(429).header('retry-after', 600).send({ error: 'You have sent a lot of messages to support. Please wait a while.' });
    }
    const reached = rows.filter((r) => (!staff || r.runs) && r.device_id !== s.deviceId);
    const targets = reached.map((r) => r.device_id as string);
    if (!takeRelayBudget(s.userId, data.length * targets.length)) return reply.code(429).header('retry-after', 600).send(RELAY_FULL);
    if (targets.length) {
      await pool.query(
        `INSERT INTO inbox (device_id, conversation_id, kind, sender_device, epoch, payload)
         SELECT unnest($1::uuid[]), $2, 'application', $3, $4, $5`,
        [targets, id, s.deviceId, epoch, data],
      );
    }
    const noPush = quiet === true || staff === true;
    const people = reached.map((r) => ({ device: r.device_id as string, user: r.user_id as string }));
    const usersOnline = soft && !noPush ? await usersConnected([...new Set(people.map((p) => p.user).filter((u) => u !== s.userId))]) : undefined;
    // Something a person did in this chat, not what an app sends by itself: from now on calls here may ring them.
    if (!noPush && !soft && !own && !rows[0].channel) await pool.query('INSERT INTO ring_ok (conversation_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, s.userId]);
    let rings: { call: string; devices: Set<string> } | undefined;
    if (ring && !noPush && !rows[0].channel) {
      const who = await ringable([...new Set(people.map((p) => p.user).filter((u) => u !== s.userId))], id, s.userId);
      rings = { call: ring, devices: new Set(people.filter((p) => who.has(p.user)).map((p) => p.device)) };
    }
    await wakeDevices(targets, id, noPush, new Set(devicesToPush(people, { sender: s.userId, own: own === true, soft: soft === true, usersOnline })), rings);
    return { ok: true };
  });

  /** Typing indicator: not stored, sent to online member devices only. */
  app.post('/conversations/:id/typing', { preHandler: requireDevice }, async (req) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const s = req.session!;
    const { rows } = await pool.query('SELECT device_id FROM conversation_devices WHERE conversation_id=$1 AND device_id<>$2 AND EXISTS (SELECT 1 FROM conversation_devices WHERE conversation_id=$1 AND device_id=$2)', [id, s.deviceId]);
    for (const r of rows) notify(r.device_id, { t: 'typing', conversationId: id, userId: s.userId });
    return { ok: true };
  });

  // ---------- inbox ----------
  app.get('/inbox', { preHandler: requireDevice }, async (req) => {
    const { after } = z.object({ after: z.coerce.number().int().default(0) }).parse(req.query);
    const { rows } = await pool.query(
      `SELECT id, conversation_id, kind, sender_device, epoch, payload, created_at FROM inbox
       WHERE device_id=$1 AND id>$2 ORDER BY id LIMIT 500`,
      [req.session!.deviceId, after],
    );
    return rows.map((r) => ({
      id: Number(r.id), conversationId: r.conversation_id, kind: r.kind, senderDevice: r.sender_device,
      epoch: r.epoch === null ? null : Number(r.epoch), payload: b64(r.payload), at: r.created_at,
    }));
  });

  app.post('/inbox/ack', { preHandler: requireDevice }, async (req) => {
    const { upTo } = z.object({ upTo: z.number().int() }).parse(req.body);
    await pool.query('DELETE FROM inbox WHERE device_id=$1 AND id<=$2', [req.session!.deviceId, upTo]);
    return { ok: true };
  });

  // ---------- calls ----------
  // `kind: 'data'` is the pass for a race between people (lib/raceLink.ts in the web app): the same room rules as
  // a call, but the device may only send and receive data packets, no microphone and no camera. A race's id
  // begins with "race-", and such a room never gets a pass that may publish media.
  app.post('/calls/token', { preHandler: requireDevice }, async (req, reply) => {
    const { conversationId, callId, kind } = z.object({ conversationId: UUID, callId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), kind: z.enum(['call', 'data']).default('call') }).parse(req.body);
    const s = req.session!;
    if ((kind === 'data') !== callId.startsWith('race-')) return reply.code(400).send({ error: 'wrong kind of room' });
    const m = await pool.query('SELECT 1 FROM conversation_devices WHERE conversation_id=$1 AND device_id=$2', [conversationId, s.deviceId]);
    if (!m.rowCount) return reply.code(403).send({ error: 'not a member' });
    const room = `${conversationId}.${callId}`;
    const at = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { identity: `${s.userId}:${s.deviceId}`, ttl: config.callTokenSeconds });
    if (kind === 'data') at.addGrant({ room, roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: true });
    else at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
    return { url: config.livekit.url, token: await at.toJwt(), room };
  });

  // ---------- attachments (ciphertext only) ----------
  app.post('/attachments', { preHandler: requireDevice }, async (req, reply) => {
    // ttl (seconds, at most 30 days): the blob is deleted after it, e.g. 25 hours for a story.
    // keep: a file in the uploader's Saved Messages. It is exempt from the 30-day cleanup and counts against a
    // per-account and a server-wide limit instead. The server cannot check what the file is for, only the limits.
    const { size, ttl, keep } = z.object({ size: z.number().int().positive(), ttl: z.number().int().positive().max(30 * 24 * 3600).optional(), keep: z.boolean().optional() }).parse(req.body);
    if (size > config.maxAttachmentBytes) return reply.code(413).send({ error: 'too large' });
    if (!takeUploadQuota(req.session!.userId, size)) return reply.code(429).send({ error: 'daily upload limit reached, try again later' });
    if (keep) {
      const used = await keptBytes(req.session!.userId);
      if (used.mine + size > config.keepBytesPerUser) return reply.code(507).send({ error: 'Your Saved Messages storage is full. Delete some saved files to make room.', code: 'keep_full' });
      if (used.all + size > config.keepBytesTotal) return reply.code(507).send({ error: 'The server has no room for more saved files right now.', code: 'keep_full' });
    }
    const id = randomUUID();
    await writeMeta(id, { owner: req.session!.userId, exp: !keep && ttl ? Date.now() + ttl * 1000 : undefined, ...(keep ? { keep: true, size } : {}) });
    return { id, uploadUrl: signAttachment('PUT', id, size) };
  });

  // The uploader can delete an attachment early (a deleted story).
  app.delete('/attachments/:id', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const meta = await readMeta(id);
    if (!meta || meta.owner !== req.session!.userId) return reply.code(404).send({ error: 'not found' });
    await removeAttachment(id);
    return { ok: true };
  });

  app.get('/attachments/:id', { preHandler: requireDevice }, async (req) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    return { downloadUrl: signAttachment('GET', id) };
  });

  app.addContentTypeParser('application/octet-stream', (_req, payload, done) => done(null, payload));

  app.put('/attachments/:id/blob', { bodyLimit: config.maxAttachmentBytes + 1024 }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const size = checkAttachment('PUT', id, req.query as any);
    if (size === null) return reply.code(403).send({ error: 'bad or expired link' });
    if (Number(req.headers['content-length']) !== size) return reply.code(400).send({ error: 'size mismatch' });
    await mkdir(config.attachmentsDir, { recursive: true });
    const final = blobPath(id);
    if (await stat(final).catch(() => null)) return reply.code(409).send({ error: 'exists' });
    const tmp = `${final}.part`;
    try {
      await pipeline(req.body as Readable, createWriteStream(tmp, { flags: 'wx' }));
      if ((await stat(tmp)).size !== size) throw new Error('size mismatch');
      await rename(tmp, final);
    } catch (e) {
      await unlink(tmp).catch(() => {});
      return reply.code(400).send({ error: 'upload failed' });
    }
    return { ok: true };
  });

  app.get('/attachments/:id/blob', async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    if (checkAttachment('GET', id, req.query as any) === null) return reply.code(403).send({ error: 'bad or expired link' });
    const meta = await readMeta(id);
    if (meta?.exp && meta.exp < Date.now()) return reply.code(404).send({ error: 'not found' });
    const st = await stat(blobPath(id)).catch(() => null);
    if (!st) return reply.code(404).send({ error: 'not found' });
    reply.header('content-type', 'application/octet-stream').header('content-length', st.size).header('cache-control', 'private, max-age=900');
    return reply.send(createReadStream(blobPath(id)));
  });

  // ---------- push ----------
  // Wake-ups for scheduled calls. The device sends the full list of moments it wants; the server learns nothing else.
  app.put('/me/wakeups', { preHandler: requireDevice }, async (req) => {
    const { times } = z.object({ times: z.array(z.number().int()).max(40) }).parse(req.body);
    const now = Date.now();
    const ok = [...new Set(times.filter((t) => t > now && t < now + 2 * 366 * 86_400_000).map((t) => Math.floor(t / 60_000) * 60_000))];
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('DELETE FROM wakeups WHERE device_id=$1', [req.session!.deviceId]);
      if (ok.length) await c.query('INSERT INTO wakeups (device_id, at) SELECT $1, to_timestamp(t / 1000.0) FROM unnest($2::bigint[]) AS t ON CONFLICT DO NOTHING', [req.session!.deviceId, ok]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    return { ok: true, count: ok.length };
  });

  // Chats this person wants no push for. The app sends the full list; the server is not told the reason.
  app.put('/me/quiet-chats', { preHandler: requireDevice }, async (req) => {
    const { ids } = z.object({ ids: z.array(z.string().uuid()).max(500) }).parse(req.body);
    const list = [...new Set(ids)];
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('DELETE FROM quiet_chats WHERE user_id=$1', [req.session!.userId]);
      if (list.length) await c.query('INSERT INTO quiet_chats (user_id, conversation_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING', [req.session!.userId, list]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    return { ok: true, count: list.length };
  });

  app.post('/push/subscribe', { preHandler: requireDevice }, async (req, reply) => {
    const sub = z.object({ endpoint: z.string().url().max(2048), keys: z.object({ p256dh: z.string().max(256), auth: z.string().max(256) }) }).parse(req.body);
    if (!isPushEndpoint(sub.endpoint)) return reply.code(400).send({ error: 'unsupported push service' });
    await pool.query(
      `INSERT INTO push_subscriptions (device_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
       ON CONFLICT (device_id) DO UPDATE SET endpoint=EXCLUDED.endpoint, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth`,
      [req.session!.deviceId, sub.endpoint, sub.keys.p256dh, sub.keys.auth],
    );
    return { ok: true };
  });

  // The iPhone app's push addresses (apns.ts). `null`: the person allows no notices; calls may still ring.
  app.post('/push/native', { preHandler: requireDevice }, async (req, reply) => {
    if (!nativePushOn()) return reply.code(404).send({ error: 'not set up on this server' });
    const token = z.string().regex(APNS_TOKEN).nullable();
    const { alert, voip } = z.object({ alert: token, voip: token }).parse(req.body);
    await pool.query(
      `INSERT INTO native_push (device_id, alert, voip) VALUES ($1,$2,$3)
       ON CONFLICT (device_id) DO UPDATE SET alert=EXCLUDED.alert, voip=EXCLUDED.voip`,
      [req.session!.deviceId, alert, voip],
    );
    return { ok: true };
  });

  // "Send test notification" in Settings: one push to this device, whether it is online or not, and what became of it.
  app.post('/push/test', { preHandler: requireDevice }, async (req) => ({ result: await pushWake(req.session!.deviceId!, 'test') }));
}

async function notifyUserDevices(userId: string, except?: string) {
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
  for (const r of rows) if (r.id !== except) notify(r.id, { t: 'devices-changed' });
}
