// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { randomBytes, randomInt } from 'node:crypto';
import { pool, tx } from './db.js';
import { sha256 } from './crypto.js';
import { notify } from './hub.js';
import { take } from './shared.js';

/**
 * The service's own account ("GateCape Support"), which people write to from Help.
 *
 * - It is made only by a command on the server host (official-cli.ts). Nothing over the API can create it,
 *   mark an account official, or make a sign-in code.
 * - It has no Google account. The command prints a one-time code; POST /auth/service-code turns it into a
 *   session once. The person then adds a passkey, and later sign-ins use the passkey.
 * - Until it has a passkey its session may only set up the device and add the passkey (see BARE_ROUTES).
 * - A code used on an account that is already set up (the device was lost) removes its passkeys and signs out
 *   every other session. The session it gives is not "fresh" and never counts as a strong factor, so the
 *   identity reset that follows waits its full time while approved devices exist.
 * - A second device can join with a short code from a device that is already in (see /me/link-code below).
 * - Its username, visibility and privacy cannot be changed over the API and it cannot be deleted there.
 * - It takes part only in chats with one person, and a person can send it a limited number of messages an hour.
 */
export const OFFICIAL_SUB = 'official:capetown';
export const OFFICIAL_USERNAME = 'capetown';
export const OFFICIAL_NAME = 'GateCape Support';
const CODE_MINUTES = 15;
/** Messages one person may send to the official account in an hour. */
export const OFFICIAL_MESSAGES_PER_HOUR = 300;

// Names that would pass for the service itself. Compared after folding look-alike characters.
const RESERVED_WORDS = ['capetown', 'gatecape', 'support', 'admin', 'administrator', 'help', 'helpdesk', 'official', 'security', 'staff', 'moderator', 'system', 'service'];
const fold = (s: string) => s.toLowerCase().replace(/[_\s.\-]/g, '').replace(/0/g, 'o').replace(/[1l|!]/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't');
const RESERVED = RESERVED_WORDS.map(fold);

/** True for a @username only the official account may hold: a reserved word, or anything starting with "capetown" or "gatecape". And a name like those of the village's guests ("Guest-12345", city.ts) is nobody's. */
export function reservedUsername(name: string): boolean {
  const f = fold(name);
  return f.startsWith(fold('capetown')) || f.startsWith(fold('gatecape')) || RESERVED.includes(f) || /^guest_*\d/i.test(name);
}

export async function isOfficial(userId: string): Promise<boolean> {
  return (await pool.query('SELECT 1 FROM users WHERE id=$1 AND official', [userId])).rowCount! > 0;
}

// Grouped so it is easy to read aloud and type: 26 characters, about 128 bits ("A" fills the 32nd place).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789ABCDEFGHJKMNPQRSTUVWXYZ23456789ABCD'.slice(0, 32);
const normalise = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const codeHash = (code: string) => sha256(`capetown-service:${normalise(code)}`);
function newCode(): string {
  const bytes = randomBytes(26);
  const c = Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
  return c.match(/.{1,5}/g)!.join('-');
}

/** A new one-time code for the official account; earlier unused codes stop working. */
export async function issueServiceCode(userId: string): Promise<string> {
  const code = newCode();
  await pool.query('DELETE FROM service_codes WHERE user_id=$1 OR expires_at < now()', [userId]);
  await pool.query(`INSERT INTO service_codes (code_hash, user_id, expires_at) VALUES ($1,$2, now() + make_interval(mins => $3))`, [codeHash(code), userId, CODE_MINUTES]);
  return code;
}

/** Makes the official account if it does not exist yet. Reports ordinary users who hold a reserved name. */
export async function ensureOfficial(): Promise<{ userId: string; created: boolean; conflicts: string[] }> {
  const others = await pool.query<{ username: string }>('SELECT username FROM users WHERE username IS NOT NULL AND NOT official');
  const conflicts = others.rows.map((r) => r.username).filter(reservedUsername);
  const have = await pool.query('SELECT id FROM users WHERE official');
  // The service was called CapeTown until December 2026. A name chosen since then is left alone.
  await pool.query(`UPDATE users SET name=$1 WHERE official AND name='CapeTown Support'`, [OFFICIAL_NAME]);
  if (have.rows[0]) return { userId: have.rows[0].id, created: false, conflicts };
  if (conflicts.some((c) => c.toLowerCase() === OFFICIAL_USERNAME)) throw new Error(`@${OFFICIAL_USERNAME} is held by an ordinary account; free it first`);
  const { rows } = await pool.query(
    `INSERT INTO users (google_sub, email, name, picture, username, public, official, privacy)
     VALUES ($1, '', $2, '', $3, true, true, $4) RETURNING id`,
    [OFFICIAL_SUB, OFFICIAL_NAME, OFFICIAL_USERNAME, { calls: 'nobody', photo: 'everyone', groups: 'contacts', lastSeen: 'nobody' }],
  );
  return { userId: rows[0].id, created: true, conflicts };
}

/**
 * What a session of the official account may call while the account has no passkey: set up its device (or ask
 * for the identity reset after a lost device), add the passkey, look at itself, sign out. Nothing else.
 */
const BARE_ROUTES = new Set([
  'GET /me', 'GET /config', 'POST /auth/logout', 'POST /devices', 'GET /devices',
  'POST /identity/reset', 'GET /identity/reset',
  'GET /passkeys', 'POST /passkeys/register/options', 'POST /passkeys/register/verify',
]);
/**
 * A session that came from a sign-in code of another device, or from a scanned QR code (qrlink.ts), until that device approves it: it may look at
 * itself, register its device and sign out. No device list, no identity reset, no deletion, nothing else.
 */
// Leaving the proof of a scanned QR code (qrlink.ts) and withdrawing its own device when the person cancels: that
// route lets a session without an approved device remove only its own.
const LINKED_ROUTES = new Set(['GET /me', 'GET /config', 'POST /devices', 'DELETE /devices/:id', 'POST /me/qr-proof', 'POST /auth/logout']);
export const linkedAllowed = (req: FastifyRequest) => LINKED_ROUTES.has(`${req.method} ${req.routeOptions.url}`);
export const bareAllowed = (req: FastifyRequest) => BARE_ROUTES.has(`${req.method} ${req.routeOptions.url}`);

/** For routes the official account must not use at all. */
export async function notOfficial(req: FastifyRequest, reply: FastifyReply) {
  if (req.session?.official) return reply.code(403).send({ error: 'Not available for this account.' });
}

// Messages to the official account, per sender, fixed one-hour windows (counted in the shared store).
export const officialMessageAllowed = (senderUserId: string): Promise<boolean> => take(`official:${senderUserId}`, OFFICIAL_MESSAGES_PER_HOUR, 3_600_000);

const LINK_MINUTES = 5;
const LINK_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const linkHash = (code: string) => `link:${sha256(`capetown-link:${normalise(code)}`).toString('hex')}`;

export function officialRoutes(
  app: FastifyInstance, userInfo: (id: string) => Promise<unknown>, createSession: (userId: string, fresh: boolean) => Promise<string>,
  requireDevice: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
) {
  /**
   * A second device for the official account without moving a passkey: an approved device that used its passkey
   * in the last few minutes gets a short one-time code. Entered on the new device it gives a session that can
   * only register that device; the device then waits for the usual approval with its own link code.
   */
  app.post('/me/link-code', { preHandler: requireDevice }, async (req, reply) => {
    const s = req.session!;
    if (!s.official) return reply.code(403).send({ error: 'Not available for this account.' });
    // The passkey itself, not a recovery code and not the sign-in: /auth/confirm sets passkey_at.
    const ok = await pool.query(`SELECT 1 FROM sessions WHERE token_hash=$1 AND passkey_at > now() - make_interval(mins => 5)`, [s.tokenHash]);
    if (!ok.rowCount) return reply.code(403).send({ error: 'confirm with your passkey first', code: 'confirm_required' });
    const code = Array.from({ length: 10 }, () => LINK_ALPHABET[randomInt(LINK_ALPHABET.length)]).join('');
    await pool.query(`DELETE FROM auth_challenges WHERE (kind='link' AND user_id=$1) OR expires_at < now()`, [s.userId]);
    await pool.query(`INSERT INTO auth_challenges (value, kind, user_id, expires_at) VALUES ($1,'link',$2, now() + make_interval(mins => $3))`, [linkHash(code), s.userId, LINK_MINUTES]);
    req.log.warn('official account: sign-in code for another device made');
    return { code: `${code.slice(0, 5)}-${code.slice(5)}`, minutes: LINK_MINUTES };
  });

  /** The new device's side. Same answer for a wrong, used and expired code; strict per-address limit. */
  app.post('/auth/link-code', async (req, reply) => {
    const { code } = z.object({ code: z.string().max(40) }).parse(req.body);
    const { rows } = await pool.query(
      `DELETE FROM auth_challenges c USING users u
        WHERE c.value=$1 AND c.kind='link' AND c.expires_at > now() AND u.id = c.user_id AND u.official RETURNING c.user_id`,
      [linkHash(code)],
    );
    const userId = rows[0]?.user_id as string | undefined;
    if (!userId) return reply.code(401).send({ error: 'This code is wrong or no longer valid.' });
    const token = await createSession(userId, false);
    await pool.query('UPDATE sessions SET linked_at=now() WHERE token_hash=$1', [sha256(token)]);
    // Every approved device hears about it at once, before the new device even asks to be approved.
    const devs = await pool.query('SELECT id FROM devices WHERE user_id=$1 AND cert IS NOT NULL AND revoked_at IS NULL', [userId]);
    for (const d of devs.rows) notify(d.id, { t: 'link-used' });
    req.log.warn('official account: signed in with a code from another device');
    return { token, user: await userInfo(userId) };
  });

  /**
   * Sign-in for the official account with a one-time code from the server command. The answer is the same for a
   * wrong, expired, used and unknown code. Counted by the strict per-address limit (ratelimit.ts, second-step).
   */
  app.post('/auth/service-code', async (req, reply) => {
    const { code } = z.object({ code: z.string().max(80) }).parse(req.body);
    const userId = await tx(async (c) => {
      // One statement takes the code out, so it cannot be used twice, and only for an account marked official.
      const { rows } = await c.query(
        `DELETE FROM service_codes s USING users u
          WHERE s.code_hash=$1 AND s.expires_at > now() AND u.id = s.user_id AND u.official RETURNING s.user_id`,
        [codeHash(code)],
      );
      const id = rows[0]?.user_id as string | undefined;
      if (!id) return null;
      // Whoever signs in with a code starts over: no passkey of before, no other session, no recovery code.
      await c.query('DELETE FROM passkeys WHERE user_id=$1', [id]);
      await c.query('DELETE FROM recovery_codes WHERE user_id=$1', [id]);
      await c.query('DELETE FROM sessions WHERE user_id=$1', [id]);
      await c.query('DELETE FROM identity_resets WHERE user_id=$1', [id]);
      return id;
    });
    if (!userId) return reply.code(401).send({ error: 'This code is wrong or no longer valid.' });
    req.log.warn('official account: signed in with a service code');
    return { token: await createSession(userId, false), user: await userInfo(userId) };
  });
}
