// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { randomBytes, randomInt } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { config } from './config.js';
import { pool } from './db.js';
import { createSession, requireDevice, requireUser } from './auth.js';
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
 */
const RP_NAME = 'GateCape';
const FRESH_MINUTES = 5;
const MAX_PASSKEYS = 10;
const RECOVERY_CODES = 8;
// No look-alikes (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const rpID = () => config.webauthn.rpId;
const origins = () => config.webauthn.origins;

async function putChallenge(value: string, kind: string, userId: string | null, minutes = 5) {
  await pool.query(`DELETE FROM auth_challenges WHERE expires_at < now()`);
  await pool.query(`INSERT INTO auth_challenges (value, kind, user_id, expires_at) VALUES ($1,$2,$3, now() + make_interval(mins => $4))`, [value, kind, userId, minutes]);
}
/** Takes a challenge out (single use). Returns its user (or null) when it existed, was of this kind and not expired. */
async function takeChallenge(value: string, kind: string): Promise<{ userId: string | null } | null> {
  const { rows } = await pool.query(`DELETE FROM auth_challenges WHERE value=$1 AND kind=$2 AND expires_at > now() RETURNING user_id`, [value, kind]);
  return rows[0] ? { userId: rows[0].user_id } : null;
}
/** Looks at a ticket without using it up (it is consumed when the second step succeeds). */
async function ticketUser(ticket: string): Promise<string | null> {
  const { rows } = await pool.query(`SELECT user_id FROM auth_challenges WHERE value=$1 AND kind='ticket' AND expires_at > now()`, [ticket]);
  return rows[0]?.user_id ?? null;
}

export async function hasPasskeys(userId: string): Promise<boolean> {
  return (await pool.query('SELECT 1 FROM passkeys WHERE user_id=$1 LIMIT 1', [userId])).rowCount! > 0;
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

/** Verifies an assertion against a stored passkey. `userId` set: the passkey must belong to that account. */
async function verifyAssertion(response: any, kind: 'login' | 'confirm', userId: string | null): Promise<string | null> {
  if (typeof response?.id !== 'string') return null;
  const { rows } = await pool.query('SELECT id, user_id, public_key, counter, transports FROM passkeys WHERE id=$1', [response.id]);
  const pk = rows[0];
  if (!pk || (userId && pk.user_id !== userId)) return null;
  let bound: { userId: string | null } | null = null;
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: async (ch) => {
      bound = await takeChallenge(ch, kind);
      return !!bound;
    },
    expectedOrigin: origins(),
    expectedRPID: rpID(),
    requireUserVerification: true,
    credential: { id: pk.id, publicKey: new Uint8Array(pk.public_key), counter: Number(pk.counter), transports: pk.transports as any },
  }).catch(() => null);
  if (!result?.verified) return null;
  // A challenge issued for one account cannot be answered with another account's passkey.
  const b = bound as { userId: string | null } | null;
  if (b?.userId && b.userId !== pk.user_id) return null;
  await pool.query('UPDATE passkeys SET counter=$2, last_used=now() WHERE id=$1', [pk.id, result.authenticationInfo.newCounter]);
  return pk.user_id;
}

export function passkeyRoutes(app: FastifyInstance, userInfo: (id: string) => Promise<unknown>) {
  const anyJson = z.record(z.string(), z.any());

  // ---------- manage ----------
  app.get('/passkeys', { preHandler: requireUser }, async (req) => {
    const u = req.session!.userId;
    const { rows } = await pool.query('SELECT id, name, created_at, last_used FROM passkeys WHERE user_id=$1 ORDER BY created_at', [u]);
    const left = await pool.query('SELECT count(*)::int AS n FROM recovery_codes WHERE user_id=$1 AND used_at IS NULL', [u]);
    return { passkeys: rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsed: r.last_used })), recoveryCodesLeft: left.rows[0].n, rpId: rpID() };
  });

  app.post('/passkeys/register/options', { preHandler: [requireDevice, freshOrGrant, staffNeedsPasskey] }, async (req, reply) => {
    const u = req.session!.userId;
    const user = (await pool.query('SELECT email, name FROM users WHERE id=$1', [u])).rows[0];
    const have = (await pool.query('SELECT id, transports FROM passkeys WHERE user_id=$1', [u])).rows;
    if (have.length >= MAX_PASSKEYS) return reply.code(400).send({ error: `You can have up to ${MAX_PASSKEYS} passkeys.` });
    const options = await generateRegistrationOptions({
      rpName: RP_NAME, rpID: rpID(),
      userID: new TextEncoder().encode(u), userName: user.email || user.name, userDisplayName: user.name,
      attestationType: 'none',
      excludeCredentials: have.map((p) => ({ id: p.id, transports: p.transports })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    await putChallenge(options.challenge, 'register', u);
    return options;
  });

  app.post('/passkeys/register/verify', { preHandler: [requireDevice, freshOrGrant, staffNeedsPasskey] }, async (req, reply) => {
    const u = req.session!.userId;
    // The one-time permission ends here, before the result is known.
    const granted = (await pool.query('UPDATE sessions SET passkey_grant_until=NULL WHERE token_hash=$1 AND passkey_grant_until > now()', [req.session!.tokenHash])).rowCount! > 0;
    const { response, name } = z.object({ response: anyJson, name: z.string().trim().min(1).max(60) }).parse(req.body);
    const result = await verifyRegistrationResponse({
      response: response as any,
      expectedChallenge: async (ch) => (await takeChallenge(ch, 'register'))?.userId === u,
      expectedOrigin: origins(), expectedRPID: rpID(), requireUserVerification: true,
    }).catch(() => null);
    if (!result?.verified) return reply.code(400).send({ error: 'This passkey could not be verified. Try again.' });
    const c = result.registrationInfo.credential;
    const first = !(await hasPasskeys(u));
    await pool.query('INSERT INTO passkeys (id, user_id, public_key, counter, transports, name) VALUES ($1,$2,$3,$4,$5,$6)',
      [c.id, u, Buffer.from(c.publicKey), c.counter, c.transports ?? [], name]);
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
    return { ok: true, recoveryCodes: first ? await replaceCodes(u) : undefined };
  });

  app.post('/passkeys/:id/name', { preHandler: requireUser }, async (req) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(60) }).parse(req.body);
    await pool.query('UPDATE passkeys SET name=$3 WHERE id=$1 AND user_id=$2', [(req.params as any).id, req.session!.userId, name]);
    return { ok: true };
  });

  app.delete('/passkeys/:id', { preHandler: [requireUser, requireFresh, staffNeedsPasskey] }, async (req, reply) => {
    const u = req.session!.userId;
    const { rowCount } = await pool.query('DELETE FROM passkeys WHERE id=$1 AND user_id=$2', [(req.params as any).id, u]);
    if (!rowCount) return reply.code(404).send({ error: 'not found' });
    if (!(await hasPasskeys(u))) await pool.query('DELETE FROM recovery_codes WHERE user_id=$1', [u]);
    req.log.info('passkey removed');
    return { ok: true };
  });

  app.post('/passkeys/recovery-codes', { preHandler: [requireUser, requireFresh] }, async (req, reply) => {
    const u = req.session!.userId;
    if (!(await hasPasskeys(u))) return reply.code(400).send({ error: 'Add a passkey first.' });
    return { recoveryCodes: await replaceCodes(u) };
  });

  // ---------- sign in ----------
  /** With a ticket (after Google): only that account's passkeys. Without: any passkey of this site signs in. */
  app.post('/auth/passkey/options', async (req, reply) => {
    const { ticket } = z.object({ ticket: z.string().max(100).optional() }).parse(req.body ?? {});
    let userId: string | null = null;
    if (ticket) {
      userId = await ticketUser(ticket);
      if (!userId) return reply.code(401).send({ error: 'This sign-in expired. Start again.' });
    }
    const allow = userId ? (await pool.query('SELECT id, transports FROM passkeys WHERE user_id=$1', [userId])).rows : [];
    const options = await generateAuthenticationOptions({ rpID: rpID(), userVerification: 'required', allowCredentials: allow.map((p) => ({ id: p.id, transports: p.transports })) });
    await putChallenge(options.challenge, 'login', userId);
    return options;
  });

  app.post('/auth/passkey/verify', async (req, reply) => {
    const { response, ticket } = z.object({ response: anyJson, ticket: z.string().max(100).optional() }).parse(req.body);
    const expected = ticket ? await ticketUser(ticket) : null;
    if (ticket && !expected) return reply.code(401).send({ error: 'This sign-in expired. Start again.' });
    const userId = await verifyAssertion(response, 'login', expected);
    if (!userId) return reply.code(401).send({ error: 'This passkey was not accepted.' });
    if (ticket) await takeChallenge(ticket, 'ticket');
    void noteSignIn(req, userId);
    return { token: await createSession(userId), user: await userInfo(userId) };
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
    const options = await generateAuthenticationOptions({ rpID: rpID(), userVerification: 'required', allowCredentials: allow.map((p) => ({ id: p.id, transports: p.transports })) });
    await putChallenge(options.challenge, 'confirm', u);
    return options;
  });

  app.post('/auth/confirm', { preHandler: requireUser }, async (req, reply) => {
    const body = z.object({ response: anyJson.optional(), code: z.string().max(40).optional() }).parse(req.body);
    const u = req.session!.userId;
    const ok = body.response ? (await verifyAssertion(body.response, 'confirm', u)) === u : body.code ? await useCode(u, body.code) : false;
    if (!ok) return reply.code(401).send({ error: body.code ? 'This recovery code is wrong or was already used.' : 'This passkey was not accepted.' });
    await markFresh(req.session!.tokenHash);
    // Moderation asks for the passkey itself: a recovery code does not count there.
    if (body.response) await pool.query('UPDATE sessions SET passkey_at=now() WHERE token_hash=$1', [req.session!.tokenHash]);
    return { ok: true };
  });
}
