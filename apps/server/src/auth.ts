// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyReply, FastifyRequest } from 'fastify';
import { OAuth2Client } from 'google-auth-library';
import { config } from './config.js';
import { pool } from './db.js';
import { randomToken, sha256 } from './crypto.js';
import { callerAddress } from './caller.js';
import { NEW_SQL, takeNewRequest } from './newcomer.js';
import { bareAllowed, linkedAllowed } from './official.js';

export interface Session {
  userId: string;
  deviceId: string | null;
  tokenHash: Buffer;
  /** The account is suspended: until when (null: until an admin lifts it) and why. */
  suspended?: { until: string | null; reason: string };
  /** The service's own account (official.ts). */
  official: boolean;
  /** An official account that has no passkey yet: it may only set up its device and add the passkey. */
  bare: boolean;
  /** Came from a sign-in code of another device and its device is not approved yet (official.ts). */
  linked: boolean;
  /** Opened with a passkey that a recovery key added less than a week ago (ownsign.ts). */
  byKey: boolean;
  /** The same, and its device is not approved: only KEY_ROUTES. */
  keyOnly?: boolean;
  /** An account made here with a passkey, in its first days (newcomer.ts). */
  fresh: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    session?: Session;
  }
}

const google = new OAuth2Client();

/** Verifies a Google ID token (from Google Identity Services) and returns its claims. */
export async function verifyGoogleIdToken(idToken: string) {
  if (!config.googleClientId) throw new Error('GOOGLE_CLIENT_ID not configured');
  // A token is made out to one client: the site's, or the iPhone app's when the server has been given one.
  const audience = config.googleIosClientId ? [config.googleClientId, config.googleIosClientId] : config.googleClientId;
  const ticket = await google.verifyIdToken({ idToken, audience });
  const p = ticket.getPayload();
  if (!p?.sub || !p.email || !p.email_verified) throw new Error('unverified Google account');
  return { sub: p.sub, email: p.email, name: p.name?.trim() || 'GateCape user', picture: p.picture ?? '' };
}

/** `fresh` false: the session has not proved a strong factor (used for the official account's one-time code). */
export async function createSession(userId: string, fresh = true, passkey: string | null = null): Promise<string> {
  const token = randomToken();
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, fresh_at, passkey_id) VALUES ($1,$2, now() + make_interval(days => $3), CASE WHEN $4 THEN now() END, $5)`,
    [sha256(token), userId, config.sessionDays, fresh, passkey],
  );
  return token;
}

/**
 * An approved device stays signed in as long as it is used: its session's end moves on, at most once a day, whenever
 * it asks for something (sessionFromToken). This does the same once, at the start of the server, for sessions from
 * before that rule, also of devices that are not opened now: at the end of its session a device erases its chats.
 */
export async function keepDeviceSessions(): Promise<number> {
  const r = await pool.query(
    `UPDATE sessions s SET extended_at=now(), expires_at=now() + make_interval(days => $1) FROM devices d
      WHERE d.id=s.device_id AND d.cert IS NOT NULL AND d.revoked_at IS NULL AND s.extended_at IS NULL AND s.expires_at > now()`, [config.deviceSessionDays]);
  return r.rowCount ?? 0;
}

/**
 * A device that is told "no such session" erases everything it holds, and messages exist only on devices. A server
 * whose database is empty (a new machine before its copy of the database has arrived) cannot say that of anybody:
 * whoever comes with a token had an account in the database that is missing. So it answers "not now" (503, or a
 * closed socket), and the devices keep what they have and try again.
 */
let hasAccounts = false;
async function mayJudgeSessions(): Promise<void> {
  if (hasAccounts) return;
  hasAccounts = (await pool.query('SELECT 1 FROM users LIMIT 1')).rowCount! > 0;
  if (!hasAccounts) throw Object.assign(new Error('the database has no accounts'), { statusCode: 503, code: 'EMPTY_DATABASE' });
}

/**
 * For 30 days after the database was brought back from a copy (RESTORED_AT), a session it does not know is not
 * proof that the device was signed out: it may have signed in after the copy was made, and a device that hears
 * "no such session" erases its chats. Such a device is told to wait (503 RESTORED): it erases nothing and shows
 * "sign in again". One exception: the device names itself (the header x-device), and if the database knows that
 * device as removed, it gets the plain "no" as always, so a removed (stolen) phone still erases itself. The id is
 * only a claim, and that is enough: it can make an honest app erase or wait and opens nothing.
 * The other side of it: an expired session also waits during these 30 days.
 */
const RESTORED_DAYS = 30;
const DEVICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function restoredStop(device: string | undefined): Promise<void> {
  if (!config.restoredAt || Date.now() / 1000 - config.restoredAt > RESTORED_DAYS * 86400) return;
  if (device && DEVICE_ID.test(device) && (await pool.query('SELECT 1 FROM devices WHERE id=$1 AND revoked_at IS NOT NULL', [device])).rowCount) return;
  throw Object.assign(new Error('This server was restored from a copy. Sign in again.'), { statusCode: 503, code: 'RESTORED' });
}

export async function sessionFromToken(token: string | undefined, device?: string): Promise<Session | null> {
  if (!token) return null;
  const h = sha256(token);
  const { rows } = await pool.query(
    `SELECT s.user_id, s.device_id, d.revoked_at, u.suspended_until > now() AS suspended, u.official,
            u.official AND NOT EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id = u.id) AS bare,
            d.cert IS NOT NULL AND (s.extended_at IS NULL OR s.extended_at < now() - interval '1 day') AS extend,
            s.linked_at IS NOT NULL AND d.cert IS NULL AS linked, s.linked_at < now() - interval '15 minutes' AS link_late,
            EXISTS (SELECT 1 FROM passkeys p WHERE p.id=s.passkey_id AND p.user_id=u.id AND p.by_key_at > now() - interval '7 days') AS by_key, d.cert IS NOT NULL AS approved,
            ${NEW_SQL('u')} AS fresh,
            CASE WHEN u.suspended_until = 'infinity' THEN NULL ELSE u.suspended_until END AS until, u.suspended_reason
       FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN devices d ON d.id = s.device_id
      WHERE s.token_hash=$1 AND s.expires_at > now()`,
    [h],
  );
  const r = rows[0];
  if (!r) { await mayJudgeSessions(); await restoredStop(device); return null; }
  if (r.revoked_at) return null;
  if (r.linked && r.link_late) {
    // Not approved in time: the sign-in from a code ends, and the device it registered goes with it.
    await pool.query('DELETE FROM sessions WHERE token_hash=$1', [h]);
    if (r.device_id) await pool.query('UPDATE devices SET revoked_at=now() WHERE id=$1 AND cert IS NULL', [r.device_id]);
    return null;
  }
  if (r.extend) await pool.query('UPDATE sessions SET extended_at=now(), expires_at=now() + make_interval(days => $2) WHERE token_hash=$1', [h, config.deviceSessionDays]);
  return {
    userId: r.user_id, deviceId: r.device_id, tokenHash: h, official: r.official, bare: r.bare, linked: r.linked, byKey: r.by_key, fresh: r.fresh,
    ...(r.by_key && !r.approved ? { keyOnly: true } : {}),
    ...(r.suspended ? { suspended: { until: r.until ? new Date(r.until).toISOString() : null, reason: r.suspended_reason ?? 'other' } } : {}),
  };
}

/**
 * What a suspended account can still do: see that it is suspended, appeal once, confirm with its passkey, delete
 * itself and sign out. Everything else answers 403 with the end date and the reason.
 */
const SUSPENDED_MAY = new Set(['GET /me', 'POST /me/appeal', 'DELETE /me', 'POST /auth/logout', 'POST /auth/confirm', 'POST /auth/confirm/options', 'GET /passkeys']);
function suspendedStop(req: FastifyRequest, reply: FastifyReply, s: Session): boolean {
  if (!s.suspended || SUSPENDED_MAY.has(`${req.method} ${req.routeOptions.url}`)) return false;
  reply.code(403).send({ error: 'This account is suspended.', code: 'suspended', until: s.suspended.until, reason: s.suspended.reason });
  return true;
}

/**
 * What a session from a recovery key may do until its device is approved or a reset went through: set the device up,
 * ask for the reset and look at it, confirm, sign out. A found key opens nothing else.
 */
const KEY_ROUTES = new Set(['GET /me', 'GET /config', 'GET /devices', 'POST /devices', 'DELETE /devices/:id', 'POST /identity/reset', 'GET /identity/reset', 'POST /auth/confirm', 'POST /auth/confirm/options', 'GET /passkeys', 'POST /auth/logout']);
/** The stops that both checks below share. True: the answer has been sent. */
async function stopped(req: FastifyRequest, reply: FastifyReply, s: Session): Promise<boolean> {
  if (s.keyOnly && !KEY_ROUTES.has(`${req.method} ${req.routeOptions.url}`)) { reply.code(403).send({ error: 'This device has to be approved first.', code: 'approval_required' }); return true; }
  if (s.fresh && !(await takeNewRequest(callerAddress(req.ip)))) { reply.code(429).header('retry-after', 60).send({ error: 'Too many requests. Please wait a moment and try again.' }); return true; }
  return false;
}

const PASSKEY_FIRST = { error: 'Add a passkey to this account first.', code: 'passkey_required' };

function bearer(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : undefined;
}
/** The device the app says it is (see restoredStop). Never used to decide who somebody is. */
const claimed = (req: FastifyRequest): string | undefined => (typeof req.headers['x-device'] === 'string' ? req.headers['x-device'] : undefined);

export const bearerOf = (req: FastifyRequest): string | undefined => bearer(req) ?? undefined;

export async function requireUser(req: FastifyRequest, reply: FastifyReply) {
  const s = await sessionFromToken(bearer(req), claimed(req));
  if (!s) return reply.code(401).send({ error: 'unauthorized' });
  if (suspendedStop(req, reply, s)) return reply;
  if (s.bare && !bareAllowed(req)) return reply.code(403).send(PASSKEY_FIRST);
  if (s.linked && !linkedAllowed(req)) return reply.code(403).send({ error: 'This device has to be approved first.', code: 'approval_required' });
  if (await stopped(req, reply, s)) return reply;
  req.session = s;
}

/** Requires a registered, approved (certified) device. */
export async function requireDevice(req: FastifyRequest, reply: FastifyReply) {
  const s = await sessionFromToken(bearer(req), claimed(req));
  if (!s) return reply.code(401).send({ error: 'unauthorized' });
  if (suspendedStop(req, reply, s)) return reply;
  if (s.bare && !bareAllowed(req)) return reply.code(403).send(PASSKEY_FIRST);
  if (s.linked && !linkedAllowed(req)) return reply.code(403).send({ error: 'This device has to be approved first.', code: 'approval_required' });
  if (await stopped(req, reply, s)) return reply;
  if (!s.deviceId) return reply.code(403).send({ error: 'device not registered' });
  const { rows } = await pool.query('SELECT cert FROM devices WHERE id=$1', [s.deviceId]);
  if (!rows[0]?.cert) return reply.code(403).send({ error: 'device pending approval' });
  req.session = s;
}
