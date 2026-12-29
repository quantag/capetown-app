// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { randomBytes, randomInt } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { createSession, requireDevice, requireUser } from './auth.js';
import { tellDevices } from './signins.js';
import { noteSignIn } from './visits.js';
import { sha256 } from './crypto.js';

/**
 * Passkeys. Rules:
 * - Optional. An account without passkeys works as before.
 * - The first passkey can only be added from an approved device, so a stolen Google account alone cannot add one
 *   and lock the owner out. Further ones need a recent confirmation (requireFresh).
 * - Once an account has a passkey, Google sign-in only gives a ticket; a session needs the passkey or a one-time
 *   recovery code as well. A passkey alone also signs in.
 * - User verification (biometrics or PIN) is required, and the origin and RP ID are checked on every response.
 * - Challenges are single use and expire after 5 minutes.
 * - A passkey belongs to one domain for good (passkeys.rp_id). An account never has passkeys of two: further ones get
 *   the domain of those it has, the first one the newer domain (config.webauthn.newRpId).
 * - An account made here (ownsign.ts) opens with its passkeys alone. Its last passkey stays while it has no outside
 *   way to sign in, and it has one long recovery key in place of the short codes.
 */
export const RP_NAME = 'GateCape';
const FRESH_MINUTES = 5;
const MAX_PASSKEYS = 10;
const RECOVERY_CODES = 8;
// No look-alikes (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const origins = () => config.webauthn.origins;

export async function putChallenge(value: string, kind: string, userId: string | null, minutes = 5, data: Record<string, unknown> | null = null) {
  await pool.query(`DELETE FROM auth_challenges WHERE expires_at < now()`);
  await pool.query(`INSERT INTO auth_challenges (value, kind, user_id, expires_at, data) VALUES ($1,$2,$3, now() + make_interval(mins => $4), $5)`, [value, kind, userId, minutes, data ? JSON.stringify(data) : null]);
}
/** Takes a challenge out (single use). Returns its user (or null) when it existed, was of this kind and not expired. */
export async function takeChallenge(value: string, kind: string): Promise<{ userId: string | null; data: any } | null> {
  const { rows } = await pool.query(`DELETE FROM auth_challenges WHERE value=$1 AND kind=$2 AND expires_at > now() RETURNING user_id, data`, [value, kind]);
  return rows[0] ? { userId: rows[0].user_id, data: rows[0].data } : null;
}
/** Looks at a ticket without using it up (it is consumed when the second step succeeds). */
async function ticketUser(ticket: string): Promise<string | null> {
  const { rows } = await pool.query(`SELECT user_id FROM auth_challenges WHERE value=$1 AND kind='ticket' AND expires_at > now()`, [ticket]);
  return rows[0]?.user_id ?? null;
}

export async function hasPasskeys(userId: string): Promise<boolean> {
  return (await pool.query('SELECT 1 FROM passkeys WHERE user_id=$1 LIMIT 1', [userId])).rowCount! > 0;
}

/** Passkeys from before there was a second domain are of the first. Run at every start, after the tables are there. */
export async function nameOldPasskeys(): Promise<void> { await pool.query('UPDATE passkeys SET rp_id=$1 WHERE rp_id IS NULL', [config.webauthn.rpId]); }
/** The domain this account's passkeys belong to; for one without passkeys, the domain a first one gets. */
export async function rpOf(userId: string): Promise<string> {
  const { rows } = await pool.query(`SELECT rp_id AS rp FROM passkeys WHERE user_id=$1 ORDER BY created_at, id LIMIT 1`, [userId]);
  return rows[0] ? rows[0].rp || config.webauthn.rpId : config.webauthn.newRpId;
}
/** The account was made here: it opens with its passkeys alone (ownsign.ts). */
export async function madeHere(userId: string, c: { query: typeof pool.query } = pool): Promise<boolean> {
  return (await c.query(`SELECT 1 FROM sign_ins WHERE user_id=$1 AND kind='passkey'`, [userId])).rowCount! > 0;
}

/** After Google (or dev) sign-in: a ticket instead of a session when the account has passkeys. */
export async function passkeyTicket(userId: string): Promise<string | null> {
  if (!(await hasPasskeys(userId))) return null;
  const ticket = randomBytes(32).toString('base64url');
  await putChallenge(ticket, 'ticket', userId, 10);
  return ticket;
}

async function markFresh(tokenHash: Buffer) {
  await pool.query('UPDATE sessions SET fresh_at=now() WHERE token_hash=$1', [tokenHash]);
}

/**
 * For sensitive actions on an account with passkeys: the session must have confirmed with a passkey or a recovery
 * code in the last few minutes (signing in counts). Accounts without passkeys pass.
 */
export async function requireFresh(req: FastifyRequest, reply: FastifyReply) {
  const s = req.session!;
  if (!(await hasPasskeys(s.userId))) return;
  const { rows } = await pool.query(`SELECT fresh_at > now() - make_interval(mins => $2) AS ok FROM sessions WHERE token_hash=$1`, [s.tokenHash, FRESH_MINUTES]);
  if (!rows[0]?.ok) return reply.code(403).send({ error: 'confirm with your passkey first', code: 'confirm_required' });
}

/**
 * For registering a passkey: fresh as above, or the one-time permission a device gets when it joined with a code
 * from another device and was approved there (official.ts). The permission is spent by the attempt to save the
 * passkey, whether it succeeds or not.
 */
async function hasPasskeyGrant(tokenHash: Buffer): Promise<boolean> {
  return (await pool.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND passkey_grant_until > now()', [tokenHash])).rowCount! > 0;
}
export async function freshOrGrant(req: FastifyRequest, reply: FastifyReply) {
  if (await hasPasskeyGrant(req.session!.tokenHash)) return;
  return requireFresh(req, reply);
}

/**
 * Staff accounts (moderator, admin) that have a passkey: adding or removing a passkey needs the passkey itself, used
 * in the last few minutes. Otherwise a recovery code, which only makes a session "fresh", could be turned into a new
 * passkey and with it into moderation rights.
 */
export async function staffNeedsPasskey(req: FastifyRequest, reply: FastifyReply) {
  const s = req.session!;
  const { rows } = await pool.query(
    `SELECT u.role <> 'user' AND EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id=u.id) AS staff, COALESCE(se.passkey_at > now() - make_interval(mins => $2), false) AS ok
       FROM users u JOIN sessions se ON se.user_id=u.id WHERE se.token_hash=$1`, [s.tokenHash, FRESH_MINUTES]);
  if (rows[0]?.staff && !rows[0].ok) {
    return reply.code(403).send({ error: 'Confirm with one of your passkeys first. A recovery code is not enough for an account with a staff role; if the passkeys are lost, the admin has to remove the role first.', code: 'confirm_required' });
  }
}

function newCodes(): string[] {
  return Array.from({ length: RECOVERY_CODES }, () => {
    const c = Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  });
}
const codeHash = (code: string) => sha256(`capetown-recovery:${code.toUpperCase().replace(/[^A-Z0-9]/g, '')}`);
async function replaceCodes(userId: string): Promise<string[]> {
  const codes = newCodes();
  await pool.query('DELETE FROM recovery_codes WHERE user_id=$1', [userId]);
  for (const c of codes) await pool.query('INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1,$2)', [userId, codeHash(c)]);
  return codes;
}
async function useCode(userId: string, code: string): Promise<boolean> {
  const { rowCount } = await pool.query('UPDATE recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL', [userId, codeHash(code)]);
  return rowCount === 1;
}

/** Whether an outside service leads to this account. */
const outsideWay = async (c: { query: typeof pool.query }, userId: string): Promise<boolean> => (await c.query(`SELECT 1 FROM sign_ins WHERE user_id=$1 AND kind<>'passkey' LIMIT 1`, [userId])).rowCount! > 0;

const TOO_SOON = 'What is left to open this account was added less than 7 days ago. Until then only the new one can be removed.';
/**
 * For an account made here, under the lock of its users row: whether this passkey or outside way may go. Something must
 * be left that opens the account, and something older than a week, unless the one that goes is itself younger: a
 * minute with somebody's open phone must not be enough to put one's own passkey in the place of theirs.
 */
export async function mayGo(c: { query: typeof pool.query }, userId: string, what: { passkey: string } | { way: string }): Promise<'last' | 'soon' | null> {
  const { rows } = await c.query(
    `SELECT id::text AS id, 'passkey' AS of, created_at > now() - interval '7 days' AS young FROM passkeys WHERE user_id=$1
     UNION ALL SELECT id::text, 'way', added_at > now() - interval '7 days' FROM sign_ins WHERE user_id=$1 AND kind<>'passkey'`, [userId]);
  const is = (r: any) => ('passkey' in what ? r.of === 'passkey' && r.id === what.passkey : r.of === 'way' && r.id === what.way);
  const rest = rows.filter((r) => !is(r));
  if (!rest.length) return 'last';
  return rest.every((r) => r.young) && !rows.find(is)?.young ? 'soon' : null;
}
/**
 * A passkey that a recovery key added in the last week can be removed on any approved device without a confirmation:
 * the owner whose key was found may have lost the very passkey they would confirm with.
 */
async function freshUnlessByKey(req: FastifyRequest, reply: FastifyReply) {
  const { rowCount } = await pool.query(`SELECT 1 FROM passkeys WHERE id=$1 AND user_id=$2 AND by_key_at > now() - interval '7 days'`, [String((req.params as any).id), req.session!.userId]);
  if (rowCount && !req.session!.byKey) return;
  return requireFresh(req, reply);
}

/** Verifies a new passkey against the challenge of this kind that it answers, which says for which domain it was asked. */
export async function verifyNew(response: any, kind: string, fits: (t: { userId: string | null; data: any }) => boolean) {
  let taken: { userId: string | null; data: any } | null = null;
  let rp = '';
  // The library compares the domain itself, so the challenge has to be taken out before it is asked.
  let challenge = '';
  try { challenge = String(JSON.parse(Buffer.from(String(response?.response?.clientDataJSON), 'base64url').toString('utf8')).challenge ?? ''); } catch { /* refused below */ }
  if (challenge && challenge.length <= 200) taken = await takeChallenge(challenge, kind);
  if (!taken || !fits(taken) || !taken.data?.rp) return { result: null, taken: null, rp };
  rp = String(taken.data.rp);
  const result = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: origins(), expectedRPID: rp, requireUserVerification: true }).catch(() => null);
  return { result, taken, rp };
}

/** Verifies an assertion against a stored passkey. `userId` set: the passkey must belong to that account. */
export async function verifyAssertion(response: any, kind: 'login' | 'confirm' | 'control', userId: string | null): Promise<{ userId: string; passkey: string; data: any } | null> {
  if (typeof response?.id !== 'string') return null;
  const { rows } = await pool.query('SELECT id, user_id, public_key, counter, transports, rp_id FROM passkeys WHERE id=$1', [response.id]);
  const pk = rows[0];
  if (!pk || (userId && pk.user_id !== userId)) return null;
  let bound: { userId: string | null; data: any } | null = null;
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: async (ch) => {
      bound = await takeChallenge(ch, kind);
      return !!bound;
    },
    expectedOrigin: origins(),
    expectedRPID: pk.rp_id || config.webauthn.rpId,
    requireUserVerification: true,
    credential: { id: pk.id, publicKey: new Uint8Array(pk.public_key), counter: Number(pk.counter), transports: pk.transports as any },
  }).catch(() => null);
  if (!result?.verified) return null;
  // A challenge issued for one account cannot be answered with another account's passkey.
  const b = bound as { userId: string | null; data: any } | null;
  if (b?.userId && b.userId !== pk.user_id) return null;
  // Nor one made for another domain. One without a domain is from before there were two.
  if ((b?.data?.rp ?? config.webauthn.rpId) !== (pk.rp_id || config.webauthn.rpId)) return null;
  await pool.query('UPDATE passkeys SET counter=$2, last_used=now() WHERE id=$1', [pk.id, result.authenticationInfo.newCounter]);
  return { userId: pk.user_id, passkey: pk.id, data: b?.data ?? null };
}

export function passkeyRoutes(app: FastifyInstance, userInfo: (id: string) => Promise<unknown>) {
  const anyJson = z.record(z.string(), z.any());

  // ---------- manage ----------
  app.get('/passkeys', { preHandler: requireUser }, async (req) => {
    const u = req.session!.userId;
    const { rows } = await pool.query('SELECT id, name, created_at, last_used FROM passkeys WHERE user_id=$1 ORDER BY created_at', [u]);
    const left = await pool.query('SELECT count(*)::int AS n FROM recovery_codes WHERE user_id=$1 AND used_at IS NULL', [u]);
    return { passkeys: rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsed: r.last_used })), recoveryCodesLeft: left.rows[0].n, rpId: await rpOf(u),
      // Made here: the last passkey stays while there is no outside way, and one recovery key takes the place of the codes.
      ...((await madeHere(u)) ? { own: true, only: !(await outsideWay(pool, u)), recoveryKeyAt: (await pool.query('SELECT made_at FROM recovery_keys WHERE user_id=$1', [u])).rows[0]?.made_at ?? null } : {}) };
  });

  app.post('/passkeys/register/options', { preHandler: [requireDevice, freshOrGrant, staffNeedsPasskey] }, async (req, reply) => {
    const u = req.session!.userId;
    const user = (await pool.query('SELECT email, name FROM users WHERE id=$1', [u])).rows[0];
    const have = (await pool.query('SELECT id, transports FROM passkeys WHERE user_id=$1', [u])).rows;
    if (have.length >= MAX_PASSKEYS) return reply.code(400).send({ error: `You can have up to ${MAX_PASSKEYS} passkeys.` });
    const rp = await rpOf(u);
    const options = await generateRegistrationOptions({
      rpName: RP_NAME, rpID: rp,
      userID: new TextEncoder().encode(u), userName: user.email || user.name, userDisplayName: user.name,
      attestationType: 'none',
      excludeCredentials: have.map((p) => ({ id: p.id, transports: p.transports })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    await putChallenge(options.challenge, 'register', u, 5, { rp });
    return options;
  });

  app.post('/passkeys/register/verify', { preHandler: [requireDevice, freshOrGrant, staffNeedsPasskey] }, async (req, reply) => {
    const u = req.session!.userId;
    // The one-time permission ends here, before the result is known.
    const granted = (await pool.query('UPDATE sessions SET passkey_grant_until=NULL WHERE token_hash=$1 AND passkey_grant_until > now()', [req.session!.tokenHash])).rowCount! > 0;
    const { response, name } = z.object({ response: anyJson, name: z.string().trim().min(1).max(60) }).parse(req.body);
    const { result, rp } = await verifyNew(response, 'register', (t) => t.userId === u);
    if (!result?.verified) return reply.code(400).send({ error: 'This passkey could not be verified. Try again.' });
    const c = result.registrationInfo.credential;
    const own = await madeHere(u);
    const saved = await tx(async (q) => {
      await q.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [u]);
      const have = (await q.query('SELECT rp_id FROM passkeys WHERE user_id=$1', [u])).rows;
      if (have.length >= MAX_PASSKEYS) return 'full' as const;
      // Two first ones asked for at the same moment must not end up in two domains.
      if (have.some((p) => (p.rp_id || config.webauthn.rpId) !== rp)) return 'again' as const;
      const { rowCount } = await q.query('INSERT INTO passkeys (id, user_id, public_key, counter, transports, name, rp_id) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
        [c.id, u, Buffer.from(c.publicKey), c.counter, c.transports ?? [], name, rp]);
      return rowCount ? (have.length ? 'more' as const : 'first' as const) : 'again' as const;
    });
    if (saved === 'full') return reply.code(400).send({ error: `You can have up to ${MAX_PASSKEYS} passkeys.` });
    if (saved === 'again') return reply.code(409).send({ error: 'This passkey could not be saved. Try again.' });
    const first = saved === 'first';
    // Of an account made here every device announces it: its passkeys are its ways in (signins.ts).
    if (own) await tellDevices(u, 'added', req.session!.deviceId);
    // A passkey saved on the one-time permission does not make the session fresh.
    if (!granted) await markFresh(req.session!.tokenHash);
    if (first) {
      // Sessions from before the first passkey never passed a second step: sign-ins that were never tied to an
      // approved device end here, and the other devices must confirm before their next sensitive action.
      await pool.query('DELETE FROM sessions WHERE user_id=$1 AND device_id IS NULL AND token_hash<>$2', [u, req.session!.tokenHash]);
      await pool.query('UPDATE sessions SET fresh_at=NULL WHERE user_id=$1 AND token_hash<>$2', [u, req.session!.tokenHash]);
    }
    req.log.info('passkey added');
    // Recovery codes are created with the first passkey and shown exactly once.
    return { ok: true, recoveryCodes: first && !own ? await replaceCodes(u) : undefined };
  });

  app.post('/passkeys/:id/name', { preHandler: requireUser }, async (req) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(60) }).parse(req.body);
    await pool.query('UPDATE passkeys SET name=$3 WHERE id=$1 AND user_id=$2', [(req.params as any).id, req.session!.userId, name]);
    return { ok: true };
  });

  // From an approved device: whoever came in with a found recovery key must not take the owner's passkeys away.
  app.delete('/passkeys/:id', { preHandler: [requireDevice, freshUnlessByKey, staffNeedsPasskey] }, async (req, reply) => {
    const u = req.session!.userId, id = String((req.params as any).id);
    const done = await tx(async (c) => {
      // One change of what opens the account at a time (also signins.ts): two at once must not take both last ones.
      await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [u]);
      const have = (await c.query('SELECT id FROM passkeys WHERE user_id=$1', [u])).rows.map((r) => r.id as string);
      if (!have.includes(id)) return 'missing' as const;
      const no = (await madeHere(u, c)) ? await mayGo(c, u, { passkey: id }) : null;
      if (no) return no;
      const gone = (await c.query('DELETE FROM passkeys WHERE id=$1 AND user_id=$2 RETURNING by_key_at', [id, u])).rows[0];
      // Whoever signed in with it and never got a device approved is out, and so is a reset they asked for.
      await c.query(
        `DELETE FROM sessions se WHERE se.user_id=$1 AND se.passkey_id=$2 AND se.token_hash<>$3
            AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.id=se.device_id AND d.cert IS NOT NULL AND d.revoked_at IS NULL)`, [u, id, req.session!.tokenHash]);
      if (gone?.by_key_at) await c.query('DELETE FROM identity_resets WHERE user_id=$1', [u]);
      if (have.length === 1) {
        await c.query('DELETE FROM recovery_codes WHERE user_id=$1', [u]);
        await c.query('DELETE FROM recovery_keys WHERE user_id=$1', [u]);
      }
      return 'ok' as const;
    });
    if (done === 'missing') return reply.code(404).send({ error: 'not found' });
    if (done === 'last') return reply.code(409).send({ error: 'This passkey is the only way into the account. Add another passkey or another way to sign in first.', code: 'last_way' });
    if (done === 'soon') return reply.code(409).send({ error: TOO_SOON, code: 'too_soon' });
    if (await madeHere(u)) await tellDevices(u, 'removed', req.session!.deviceId);
    req.log.info('passkey removed');
    return { ok: true };
  });

  app.post('/passkeys/recovery-codes', { preHandler: [requireUser, requireFresh] }, async (req, reply) => {
    const u = req.session!.userId;
    if (!(await hasPasskeys(u))) return reply.code(400).send({ error: 'Add a passkey first.' });
    if (await madeHere(u)) return reply.code(400).send({ error: 'This account has a recovery key instead of codes.' });
    return { recoveryCodes: await replaceCodes(u) };
  });

  // ---------- sign in ----------
  /**
   * With a ticket (after Google): only that account's passkeys. Without: any passkey of this site signs in, of the
   * newer domain, or with `before` of the first one: a browser asks its keys for one domain at a time.
   */
  app.post('/auth/passkey/options', async (req, reply) => {
    const { ticket, before } = z.object({ ticket: z.string().max(100).optional(), before: z.boolean().optional() }).parse(req.body ?? {});
    let userId: string | null = null;
    if (ticket) {
      userId = await ticketUser(ticket);
      if (!userId) return reply.code(401).send({ error: 'This sign-in expired. Start again.' });
    }
    const allow = userId ? (await pool.query('SELECT id, transports FROM passkeys WHERE user_id=$1', [userId])).rows : [];
    const rp = userId ? await rpOf(userId) : before ? config.webauthn.rpId : config.webauthn.newRpId;
    const options = await generateAuthenticationOptions({ rpID: rp, userVerification: 'required', allowCredentials: allow.map((p) => ({ id: p.id, transports: p.transports })) });
    await putChallenge(options.challenge, 'login', userId, 5, { rp });
    return options;
  });

  app.post('/auth/passkey/verify', async (req, reply) => {
    const { response, ticket } = z.object({ response: anyJson, ticket: z.string().max(100).optional() }).parse(req.body);
    const expected = ticket ? await ticketUser(ticket) : null;
    if (ticket && !expected) return reply.code(401).send({ error: 'This sign-in expired. Start again.' });
    const by = await verifyAssertion(response, 'login', expected);
    if (!by) return reply.code(401).send({ error: 'This passkey was not accepted.' });
    const { userId } = by;
    if (ticket) await takeChallenge(ticket, 'ticket');
    void noteSignIn(req, userId);
    return { token: await createSession(userId, true, by.passkey), user: await userInfo(userId) };
  });

  /** Second step with a one-time recovery code instead of the passkey. */
  app.post('/auth/recovery', async (req, reply) => {
    const { ticket, code } = z.object({ ticket: z.string().max(100), code: z.string().max(40) }).parse(req.body);
    const userId = await ticketUser(ticket);
    if (!userId) return reply.code(401).send({ error: 'This sign-in expired. Start again.' });
    if (!(await useCode(userId, code))) return reply.code(401).send({ error: 'This recovery code is wrong or was already used.' });
    await takeChallenge(ticket, 'ticket');
    req.log.info('signed in with a recovery code');
    void noteSignIn(req, userId);
    return { token: await createSession(userId), user: await userInfo(userId) };
  });

  // ---------- confirm before a sensitive action ----------
  app.post('/auth/confirm/options', { preHandler: requireUser }, async (req) => {
    const u = req.session!.userId;
    const allow = (await pool.query('SELECT id, transports FROM passkeys WHERE user_id=$1', [u])).rows;
    const rp = await rpOf(u);
    const options = await generateAuthenticationOptions({ rpID: rp, userVerification: 'required', allowCredentials: allow.map((p) => ({ id: p.id, transports: p.transports })) });
    await putChallenge(options.challenge, 'confirm', u, 5, { rp });
    return options;
  });

  app.post('/auth/confirm', { preHandler: requireUser }, async (req, reply) => {
    const body = z.object({ response: anyJson.optional(), code: z.string().max(40).optional() }).parse(req.body);
    const u = req.session!.userId;
    const by = body.response ? await verifyAssertion(body.response, 'confirm', u) : null;
    const ok = body.response ? by?.userId === u : body.code ? await useCode(u, body.code) : false;
    if (!ok) return reply.code(401).send({ error: body.code ? 'This recovery code is wrong or was already used.' : 'This passkey was not accepted.' });
    await markFresh(req.session!.tokenHash);
    // Moderation asks for the passkey itself: a recovery code does not count there.
    if (by) await pool.query('UPDATE sessions SET passkey_at=now(), passkey_id=$2 WHERE token_hash=$1', [req.session!.tokenHash, by.passkey]);
    return { ok: true };
  });
}
