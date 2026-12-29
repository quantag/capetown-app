// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireDevice, requireUser, verifyGoogleIdToken } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { notify } from './hub.js';
import { notOfficial } from './official.js';
import { OUTSIDE_KINDS, OUTSIDE_PROOF, outsideIdentity, outsideOn } from './oidc.js';
import { liftBy } from './newcomer.js';
import { madeHere, mayGo, requireFresh } from './passkeys.js';

/**
 * Ways to sign in. Rules:
 * - The account is ours. A way to sign in (a Google or Microsoft account, an ORCID iD) only leads to it, and an account can have
 *   several. The server keeps no password of any kind: only the permanent id the outside service gives.
 * - One way leads to one account. Ways are never matched by email: two ways with the same email are two ways.
 * - Signing in with a way nobody has makes a new account. Having several accounts is allowed; they are not joined.
 * - A way is added or removed only from an approved device, with a recent passkey confirmation when the account
 *   has passkeys. So a stolen Google account alone can neither attach itself for good nor remove the owner's ways.
 * - The last way cannot be removed. An account made here with a passkey (ownsign.ts) may lose its last outside way while
 *   it has a passkey: the passkeys alone open it. Every approved device of the account is told about a change, and each of them
 *   also notices it by itself the next time it is opened (the app compares the list with the one it knew).
 * - No way is removed while another way of the account is younger than a week, unless the account has a passkey
 *   that is older than a week itself.
 *   Otherwise a minute with somebody's unlocked device would do: add one's own Google account, remove the owner's.
 *   With the wait the owner sees the notice first and removes the stranger's way, which is allowed at once.
 * - What passkeys demand stays as it was: with a passkey on the account, any of these ways alone gives a ticket only.
 */
export type SignInKind = 'google' | 'microsoft' | 'orcid' | 'dev';
/** The way of an account that was made here with a passkey (ownsign.ts). It is not one of the list below and is never removed. */
const OUTSIDE = `kind <> 'passkey'`;
const MAX_WAYS = 5;
const SETTLE_DAYS = 7;

/**
 * The same way written as one text, as users.google_sub held it before there was a list: a Google id as it is,
 * anything else with its kind in front. The hash of a suspended sign-in (suspended_signins) is made from this, so
 * the rows written before this change keep working.
 */
export const legacySub = (kind: SignInKind, subject: string) => (kind === 'google' ? subject : `${kind}:${subject}`);
/** The same in SQL, for the row alias `s` of sign_ins. */
export const LEGACY_SUB_SQL = (s: string) => `CASE WHEN ${s}.kind = 'google' THEN ${s}.subject ELSE ${s}.kind || ':' || ${s}.subject END`;
const SUSPENDED_HASH_SQL = (text: string) => `sha256(convert_to('capetown-suspended:' || ${text}, 'UTF8'))`;
/** The hash kept for a suspended sign-in, of the row alias `s` of sign_ins. */
export const SUSPENDED_WAY_SQL = (s: string) => SUSPENDED_HASH_SQL(LEGACY_SUB_SQL(s));

const NOT_THIS_WAY = 'this account cannot sign in this way';

/**
 * Finds the account a way leads to, or makes a new one for a way nobody has. The way an account was made with
 * keeps its email, name and picture in step, as before; a way added later changes nothing in the profile.
 */
export async function signInBy(kind: SignInKind, subject: string, p: { email: string; name: string; picture: string; label?: string }): Promise<string> {
  const legacy = legacySub(kind, subject);
  // What the owner sees beside the way in their list: its email, or for a service that gives none its own id.
  const label = p.label ?? p.email;
  return tx(async (c) => {
    const known = await c.query(
      `UPDATE sign_ins s SET last_used=now(), email=$3 FROM users u
        WHERE s.kind=$1 AND s.subject=$2 AND u.id=s.user_id RETURNING u.id, u.official, u.google_sub`, [kind, subject, label]);
    const k = known.rows[0];
    if (k) {
      // No sign-in by Google or by the development login can land on the official account.
      if (k.official) throw new Error(NOT_THIS_WAY);
      if (k.google_sub === legacy) await c.query('UPDATE users SET email=$2, name=$3, picture=$4 WHERE id=$1', [k.id, p.email, p.name, p.picture]);
      return k.id as string;
    }
    // A new account. The unique users.google_sub keeps two requests at once from making two accounts: the second
    // waits here and then finds the first one's.
    const made = await c.query(
      `INSERT INTO users (google_sub, email, name, picture) VALUES ($1,$2,$3,$4) ON CONFLICT (google_sub) DO NOTHING RETURNING id`,
      [legacy, p.email, p.name, p.picture]);
    if (!made.rows[0]) {
      // An account that has this sign-in but no row in the list yet: made a moment ago by the other request, or by
      // an earlier version of the server.
      const old = await c.query('SELECT id, official FROM users WHERE google_sub=$1', [legacy]);
      if (!old.rows[0] || old.rows[0].official) throw new Error(NOT_THIS_WAY);
      const id = old.rows[0].id as string;
      await c.query(`INSERT INTO sign_ins (kind, subject, user_id, email, last_used) VALUES ($1,$2,$3,$4, now()) ON CONFLICT (kind, subject) DO NOTHING`, [kind, subject, id, label]);
      await c.query('UPDATE users SET email=$2, name=$3, picture=$4 WHERE id=$1', [id, p.email, p.name, p.picture]);
      return id;
    }
    const id = made.rows[0].id as string;
    await c.query(`INSERT INTO sign_ins (kind, subject, user_id, email, last_used) VALUES ($1,$2,$3,$4, now())`, [kind, subject, id, label]);
    // A new account for a sign-in that deleted itself while suspended: the rest of that suspension applies.
    await c.query(`DELETE FROM suspended_signins WHERE until <= now()`);
    await c.query(
      `UPDATE users u SET suspended_until=x.until, suspended_reason=x.reason FROM suspended_signins x
        WHERE u.id=$1 AND x.sub_hash = ${SUSPENDED_HASH_SQL('$2::text')}`, [id, legacy]);
    return id;
  });
}

class Refused extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

/** Adds a way to an account that is signed in. Returns false when the account had it already. */
async function addWay(userId: string, kind: SignInKind, subject: string, email: string): Promise<boolean> {
  const legacy = legacySub(kind, subject);
  return tx(async (c) => {
    // One change of an account's ways at a time.
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [userId]);
    const have = await c.query('SELECT user_id FROM sign_ins WHERE kind=$1 AND subject=$2', [kind, subject]);
    if (have.rows[0]) {
      if (have.rows[0].user_id === userId) return false;
      throw new Refused(409, 'This sign-in already opens another GateCape account. It can lead to one account only: remove it there first.', 'way_taken');
    }
    // An account made by an earlier version of the server, not in the list yet.
    if ((await c.query('SELECT 1 FROM users WHERE google_sub=$1 AND id<>$2', [legacy, userId])).rowCount) {
      throw new Refused(409, 'This sign-in already opens another GateCape account. It can lead to one account only: remove it there first.', 'way_taken');
    }
    // The sign-in of an account that deleted itself while suspended stays where it is until that has run out.
    if ((await c.query(`SELECT 1 FROM suspended_signins WHERE until > now() AND sub_hash = ${SUSPENDED_HASH_SQL('$1::text')}`, [legacy])).rowCount) {
      throw new Refused(403, 'This sign-in cannot be added now.', 'way_suspended');
    }
    if ((await c.query('SELECT count(*)::int AS n FROM sign_ins WHERE user_id=$1 AND ' + OUTSIDE, [userId])).rows[0].n >= MAX_WAYS) {
      throw new Refused(409, `An account can have up to ${MAX_WAYS} ways to sign in. Remove one first.`, 'too_many');
    }
    await c.query('INSERT INTO sign_ins (kind, subject, user_id, email) VALUES ($1,$2,$3,$4)', [kind, subject, userId, email]);
    await liftBy(c as any, userId, kind, subject);
    return true;
  });
}

export async function tellDevices(userId: string, what: 'added' | 'removed', except: string | null): Promise<void> {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM devices WHERE user_id=$1 AND cert IS NOT NULL AND revoked_at IS NULL', [userId]);
  for (const r of rows) if (r.id !== except) notify(r.id, { t: 'signins-changed', what });
}

const list = async (userId: string) => (await pool.query(
  `SELECT s.id, s.kind, s.email, s.added_at AS "addedAt", s.last_used AS "lastUsed", ${LEGACY_SUB_SQL('s')} = u.google_sub AS first
     FROM sign_ins s JOIN users u ON u.id = s.user_id WHERE s.user_id=$1 AND s.${OUTSIDE} ORDER BY s.added_at, s.id`, [userId])).rows;
/**
 * The answer of all these routes. An account made here has its passkeys in it too: they open it by themselves, so its
 * devices announce a new or removed one like any other way.
 */
const all = async (userId: string) => ({
  signIns: await list(userId), max: MAX_WAYS,
  ...((await madeHere(userId)) ? { passkeys: (await pool.query('SELECT id, name, created_at AS "addedAt", by_key_at IS NOT NULL AS "byKey" FROM passkeys WHERE user_id=$1 ORDER BY created_at, id', [userId])).rows, recoveryKey: (await pool.query('SELECT 1 FROM recovery_keys WHERE user_id=$1', [userId])).rowCount! > 0 } : {}),
});

export function signInRoutes(app: FastifyInstance) {
  // The account's own ways. The id the outside service gave is not sent out; the email is the owner's own.
  app.get('/me/sign-ins', { preHandler: [requireUser, notOfficial] }, async (req) => all(req.session!.userId));

  const added = async (userId: string, deviceId: string | null, kind: SignInKind, subject: string, email: string) => {
    if (await addWay(userId, kind, subject, email)) await tellDevices(userId, 'added', deviceId);
    return all(userId);
  };
  const guard = { preHandler: [requireDevice, notOfficial, requireFresh] };

  app.post('/me/sign-ins/google', guard, async (req, reply) => {
    const { credential } = z.object({ credential: z.string().max(8192) }).parse(req.body);
    let claims;
    try {
      claims = await verifyGoogleIdToken(credential);
    } catch {
      return reply.code(401).send({ error: 'invalid Google credential' });
    }
    try {
      return await added(req.session!.userId, req.session!.deviceId, 'google', claims.sub, claims.email);
    } catch (e) {
      if (e instanceof Refused) return reply.code(e.status).send({ error: e.message, code: e.code });
      throw e;
    }
  });

  for (const kind of OUTSIDE_KINDS) {
    if (!outsideOn(kind)) continue;
    // The id comes from a sign-in at the service that this same browser started and finished (oidc.ts).
    app.post(`/me/sign-ins/${kind}`, guard, async (req, reply) => {
      const { ticket, verifier } = OUTSIDE_PROOF.parse(req.body);
      const who = await outsideIdentity(kind, ticket, verifier);
      if (!who) return reply.code(401).send({ error: 'This sign-in has run out. Start again.' });
      try {
        return await added(req.session!.userId, req.session!.deviceId, kind, who.sub, who.label);
      } catch (e) {
        if (e instanceof Refused) return reply.code(e.status).send({ error: e.message, code: e.code });
        throw e;
      }
    });
  }

  if (config.devLogin) {
    app.post('/me/sign-ins/dev', guard, async (req, reply) => {
      const { email } = z.object({ email: z.string().email() }).parse(req.body);
      try {
        return await added(req.session!.userId, req.session!.deviceId, 'dev', email, email);
      } catch (e) {
        if (e instanceof Refused) return reply.code(e.status).send({ error: e.message, code: e.code });
        throw e;
      }
    });
  }

  app.delete('/me/sign-ins/:id', guard, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const userId = req.session!.userId;
    const done = await tx(async (c) => {
      const u = await c.query('SELECT google_sub FROM users WHERE id=$1 FOR UPDATE', [userId]);
      const ways = await c.query(
        `SELECT id, kind, ${LEGACY_SUB_SQL('s')} AS legacy, added_at > now() - make_interval(days => $2) AS young FROM sign_ins s WHERE user_id=$1 ORDER BY added_at, id`, [userId, SETTLE_DAYS]);
      const outside = ways.rows.filter((w) => w.kind !== 'passkey'), mine = outside.find((w) => w.id === id);
      if (!mine) return 'missing' as const;
      // One made here opens with its passkeys too: what may go there is decided together with them (passkeys.ts).
      if (outside.length < 2 && outside.length === ways.rows.length) return 'last' as const;
      if (outside.length < ways.rows.length) {
        const no = await mayGo(c, userId, { way: id });
        if (no) return no;
      }
      // A passkey lifts the wait only when it is itself older than that: one added a minute ago proves nothing.
      const settled = (await c.query(`SELECT 1 FROM passkeys WHERE user_id=$1 AND created_at <= now() - make_interval(days => $2) LIMIT 1`, [userId, SETTLE_DAYS])).rowCount! > 0;
      if (outside.length === ways.rows.length && outside.some((w) => w.id !== id && w.young) && !settled) return 'soon' as const;
      await c.query('DELETE FROM sign_ins WHERE id=$1 AND user_id=$2', [id, userId]);
      // users.google_sub always names a way the account still has (schema.sql).
      if (u.rows[0].google_sub === mine.legacy) await c.query('UPDATE users SET google_sub=$2 WHERE id=$1', [userId, ways.rows.find((w) => w.id !== id)!.legacy]);
      // Whoever came in by the removed way and never got a device approved is signed out. Approved devices stay.
      await c.query(
        `DELETE FROM sessions se WHERE se.user_id=$1 AND se.token_hash<>$2
            AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.id=se.device_id AND d.cert IS NOT NULL AND d.revoked_at IS NULL)`, [userId, req.session!.tokenHash]);
      // So is a reset of the identity that such a sign-in asked for.
      await c.query('DELETE FROM identity_resets WHERE user_id=$1', [userId]);
      return 'ok' as const;
    });
    if (done === 'missing') return reply.code(404).send({ error: 'not found' });
    if (done === 'last') return reply.code(409).send({ error: 'This is the only way into the account. Add another one first.', code: 'last_way' });
    if (done === 'soon') {
      return reply.code(409).send({ error: `Another way to sign in was added to this account less than ${SETTLE_DAYS} days ago. Until then only that new one can be removed. An account whose passkey is older than that does not wait.`, code: 'too_soon' });
    }
    await tellDevices(userId, 'removed', req.session!.deviceId);
    return all(userId);
  });
}

/**
 * Accounts that no way leads to (the official account aside). There should be none; one can come about when the
 * server ran an earlier version for a while and a way added later made an account of its own there.
 */
export async function accountsWithoutWay(): Promise<number> {
  return (await pool.query(`SELECT count(*)::int AS n FROM users u WHERE NOT u.official AND NOT EXISTS (SELECT 1 FROM sign_ins s WHERE s.user_id = u.id)`)).rows[0].n;
}
