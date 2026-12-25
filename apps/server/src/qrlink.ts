// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { pool } from './db.js';
import { sha256 } from './crypto.js';
import { requireDevice, requireUser } from './auth.js';
import { requireFresh } from './passkeys.js';
import { notOfficial } from './official.js';

/**
 * Adding a device with a QR code, without signing in on it first.
 *
 * 1. The new device makes a secret S, shows it as a QR code, and registers `id` = hash(S) here together with the
 *    hash of a second secret, `claim`, which is NOT in the QR code (POST /auth/qr).
 * 2. A device that is already in the account scans S, its owner agrees, and it lets `id` in (POST /me/qr-link).
 *    An account with passkeys confirms with one first: this way in stands in for the sign-in and its second step.
 * 3. The new device collects a session once, with `claim` (POST /auth/qr/claim). Whoever only photographed the QR
 *    code cannot. The session is a "linked" one (official.ts): until approval it can register its device, nothing
 *    else, and it ends after 15 minutes.
 * 4. The new device leaves a MAC over its device id and signature key, keyed with S (POST /me/qr-proof). The other
 *    one fetches it, checks it against the key it is about to sign, and approves as usual. The server never has S,
 *    so it cannot put a key of its own in place of the new device's.
 *
 * In memory, like the request limits (one API instance): a restart only means showing a new code.
 */
const MINUTES = 3;
const MAX_WAITING = 5000;
const HASH = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

interface Wait { claim: Buffer; until: number; userId?: string; by?: string; session?: Buffer; proof?: { deviceId: string; mac: string } }
const waiting = new Map<string, Wait>();
function live(id: string): Wait | null {
  const w = waiting.get(id);
  if (w && w.until > Date.now()) return w;
  waiting.delete(id);
  return null;
}
const GONE = { error: 'This QR code is no longer valid. Show a new one on the new device and scan it again.', code: 'qr_gone' };

export function qrLinkRoutes(app: FastifyInstance, userInfo: (id: string) => Promise<unknown>, createSession: (userId: string, fresh: boolean) => Promise<string>) {
  app.post('/auth/qr', async (req, reply) => {
    const { id, claim } = z.object({ id: HASH, claim: HASH }).parse(req.body);
    const now = Date.now();
    for (const [k, w] of waiting) if (w.until <= now) waiting.delete(k);
    if (waiting.has(id)) return reply.code(409).send({ error: 'This code is already in use.' });
    if (waiting.size >= MAX_WAITING) return reply.code(503).send({ error: 'Too many devices are being linked right now. Try again in a minute.' });
    waiting.set(id, { claim: Buffer.from(claim, 'base64url'), until: now + MINUTES * 60_000 });
    return { seconds: MINUTES * 60 };
  });

  /** Asked by the new device every few seconds. The session is given out once. */
  app.post('/auth/qr/claim', async (req, reply) => {
    const { id, claim } = z.object({ id: HASH, claim: HASH }).parse(req.body);
    const w = live(id);
    if (!w || w.session || !timingSafeEqual(sha256(claim), w.claim)) return reply.code(404).send(GONE);
    if (!w.userId) return { waiting: true };
    w.session = Buffer.alloc(0); // taken: a second request at the same moment gets nothing
    const token = await createSession(w.userId, false);
    const hash = sha256(token);
    await pool.query('UPDATE sessions SET linked_at=now() WHERE token_hash=$1', [hash]);
    w.session = hash;
    return { token, user: await userInfo(w.userId) };
  });

  /** An approved device lets the new one in. */
  app.post('/me/qr-link', { preHandler: [requireDevice, notOfficial, requireFresh] }, async (req, reply) => {
    const { id } = z.object({ id: HASH }).parse(req.body);
    const w = live(id);
    if (!w || w.userId) return reply.code(404).send(GONE);
    w.userId = req.session!.userId;
    w.by = req.session!.deviceId!;
    w.until = Date.now() + MINUTES * 60_000;
    return { ok: true };
  });

  /** The device that let a code in takes that back, as long as the new device has not collected its session. */
  app.post('/me/qr-link/cancel', { preHandler: requireDevice }, async (req) => {
    const { id } = z.object({ id: HASH }).parse(req.body);
    const w = live(id);
    if (w && !w.session && w.by === req.session!.deviceId) waiting.delete(id);
    return { ok: true };
  });

  /** The new device, registered and still waiting for approval, shows that it is the one whose code was scanned. */
  app.post('/me/qr-proof', { preHandler: requireUser }, async (req: FastifyRequest, reply: FastifyReply) => {
    const { id, mac } = z.object({ id: HASH, mac: HASH }).parse(req.body);
    const s = req.session!;
    const w = live(id);
    if (!w?.session?.equals(s.tokenHash) || !s.deviceId) return reply.code(404).send(GONE);
    w.proof = { deviceId: s.deviceId, mac };
    return { ok: true };
  });

  app.post('/me/qr-link/proof', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: HASH }).parse(req.body);
    const w = live(id);
    if (!w || w.by !== req.session!.deviceId) return reply.code(404).send(GONE);
    if (!w.proof) return { waiting: true };
    waiting.delete(id);
    return w.proof;
  });
}
