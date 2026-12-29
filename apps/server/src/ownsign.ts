// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { createSession, requireDevice, requireUser } from './auth.js';
import { noteLimit } from './attacks.js';
import { callerAddress, callerNet } from './caller.js';
import { config } from './config.js';
import { sha256 } from './crypto.js';
import { pool, tx } from './db.js';
import { notOfficial, reservedUsername } from './official.js';
import { madeHere, putChallenge, requireFresh, RP_NAME, verifyNew } from './passkeys.js';
import { giveBack, take } from './shared.js';
import { tellDevices } from './signins.js';
import { noteSignIn } from './visits.js';

/**
 * Accounts made here: a name and a passkey, no outside service. Rules:
 *
 * - The server keeps no password and nothing that could be used as one: a passkey's public key, and the hash of a
 *   spare key of about 128 bits that the owner's device made up.
 * - The passkey must check the person (Face ID, fingerprint, PIN) at every use; without that nothing is made.
 * - Nothing is written into `users` before the passkey is verified. The name is for show, need not be unique, and
 *   cannot pass for the service.
 * - The account has the way 'passkey' in sign_ins (its own id as the subject), so that no account is without a way.
 *   This row is never removed; the last passkey and the last outside way guard each other (passkeys.ts, signins.ts).
 * - The recovery key gives no sign-in by itself: it lets one new passkey be added, once. Chats stay closed to whoever
 *   comes in so until another device approves, or the identity reset has waited its day; the devices are told.
 * - Making accounts is limited per address and in all. What a new one may do: newcomer.ts.
 */
const HOUR = 3_600_000;
/** Accounts begun and not finished, all together. */
const OPEN_MAX = 20_000;
/** Begun in five minutes from one address, and from one /48: nobody uses up the places of all. */
const OPEN_PER_ADDRESS = 20, OPEN_PER_NET = 60;

const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu;
/** Cyrillic and Greek letters that look like Latin ones. */
const ALIKE: Record<string, string> = { а: 'a', в: 'b', с: 'c', ԁ: 'd', е: 'e', ё: 'e', һ: 'h', і: 'i', ї: 'i', ј: 'j', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', ѕ: 's', т: 't', у: 'y', ү: 'y', х: 'x', ԝ: 'w', α: 'a', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x' };
/** A name as it may be shown, or null: too short or long, an address, or one that would pass for the service. */
export function ownName(typed: string): string | null {
  const name = typed.normalize('NFC').replace(UNSEEN, '').replace(/\s+/g, ' ').trim();
  if (!name || [...name].length > 40 || name.includes('@') || !/[\p{L}\p{N}]/u.test(name)) return null;
  // At most two marks on a letter: more of them run over the lines above and below.
  if (/\p{M}{3}/u.test(name.normalize('NFD'))) return null;
  // Compared after folding what looks alike: letters of other scripts, spaces and dots between, and every word for itself.
  const f = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/./gsu, (c) => ALIKE[c] ?? c);
  if (/g[a4]tec[a4]pe|c[a4]pet[o0]wn/.test(f.replace(/[^a-z0-9]/g, '')) || reservedUsername(f) || f.split(/[^\p{L}\p{N}]+/u).some((w) => w && reservedUsername(w))) return null;
  return name;
}
const BAD_NAME = { error: 'Choose another name: 1 to 40 characters, no @, and not one that belongs to GateCape.', code: 'name' };

const keyHash = (key: string) => sha256(`gatecape-recovery-key:${key.toUpperCase().replace(/[^A-Z0-9]/g, '')}`);
const anyJson = z.record(z.string(), z.any());
const label = z.string().trim().min(1).max(60).default('Passkey');

/** Takes a place in the counts of new accounts for this address: how to give it back, or null when one of them is full. */
async function takePlace(req: FastifyRequest): Promise<(() => Promise<void>) | null> {
  const ip = callerAddress(req.ip), net = callerNet(req.ip), n = config.own;
  const counts: [string, number, number][] = [[`own-h:${ip}`, n.perHour, HOUR], [`own-d:${ip}`, n.perDay, 24 * HOUR], ...(net ? [[`own-n:${net}`, n.netPerDay, 24 * HOUR] as [string, number, number]] : []), ['own-all', n.allPerHour, HOUR]];
  const took: string[] = [], back = async () => { await Promise.all(took.map((t) => giveBack(t))); };
  for (const [k, max, ms] of counts) {
    if (await take(k, max, ms)) { took.push(k); continue; }
    await back();
    noteLimit(req, k === 'own-all' ? 'own-all' : 'own-address');
    req.log.warn(k === 'own-all' ? 'new account refused: all of the hour are used' : 'new account refused: too many from one address');
    return null;
  }
  return back;
}
const FULL = { error: 'Too many new accounts from this network right now. Try again later, or continue with Google, Microsoft or ORCID.', code: 'too_many_accounts' };

const SELECTION = { residentKey: 'required', userVerification: 'required' } as const;

export function ownSignRoutes(app: FastifyInstance, userInfo: (id: string) => Promise<unknown>) {
  if (config.ownSignIn) {
    app.post('/auth/new/options', async (req, reply) => {
      const name = ownName(z.object({ name: z.string().max(200) }).parse(req.body).name);
      if (!name) return reply.code(400).send(BAD_NAME);
      const ip = callerAddress(req.ip), net = callerNet(req.ip);
      if (!(await take(`own-o:${ip}`, OPEN_PER_ADDRESS, HOUR / 12)) || (net && !(await take(`own-on:${net}`, OPEN_PER_NET, HOUR / 12)))) { noteLimit(req, 'own-address'); return reply.code(429).header('retry-after', 300).send(FULL); }
      // Unfinished ones go after five minutes; a program must not pile them up meanwhile.
      if ((await pool.query(`SELECT count(*)::int AS n FROM auth_challenges WHERE kind='new' AND expires_at > now()`)).rows[0].n >= OPEN_MAX) return reply.code(429).header('retry-after', 300).send(FULL);
      const id = randomUUID(), rp = config.webauthn.newRpId;
      const options = await generateRegistrationOptions({
        rpName: RP_NAME, rpID: rp, userID: new TextEncoder().encode(id), userName: name, userDisplayName: name,
        attestationType: 'none', authenticatorSelection: SELECTION,
      });
      await putChallenge(options.challenge, 'new', null, 5, { rp, id, name });
      return options;
    });

    app.post('/auth/new/verify', async (req, reply) => {
      const { response, passkey } = z.object({ response: anyJson, passkey: label }).parse(req.body);
      const { result, taken, rp } = await verifyNew(response, 'new', (t) => !t.userId && typeof t.data?.id === 'string' && typeof t.data?.name === 'string');
      if (!result?.verified) return reply.code(400).send({ error: 'This passkey could not be verified. Try again.' });
      const id = taken!.data.id as string, name = taken!.data.name as string, c = result.registrationInfo.credential;
      const back = await takePlace(req);
      if (!back) return reply.code(429).header('retry-after', 3600).send(FULL);
      try { await tx(async (q) => {
        await q.query(`INSERT INTO users (id, google_sub, email, name) VALUES ($1,$2,'',$3)`, [id, `passkey:${id}`, name]);
        await q.query(`INSERT INTO sign_ins (kind, subject, user_id, last_used) VALUES ('passkey',$1,$2, now())`, [id, id]);
        await q.query('INSERT INTO passkeys (id, user_id, public_key, counter, transports, name, rp_id, last_used) VALUES ($1,$2,$3,$4,$5,$6,$7, now())',
          [c.id, id, Buffer.from(c.publicKey), c.counter, c.transports ?? [], passkey, rp]);
      }); } catch (e: any) {
        await back();
        if (e?.code === '23505') return reply.code(409).send({ error: 'This passkey already opens an account. Use it to sign in.' });
        throw e;
      }
      req.log.info('account made with a passkey');
      void noteSignIn(req, id);
      return { token: await createSession(id, true, c.id), user: await userInfo(id) };
    });
  }

  // ---------- the recovery key ----------
  /** The device made the key up; only its hash arrives. A new one takes the place of the old one. */
  app.post('/me/recovery-key', { preHandler: [requireDevice, notOfficial, requireFresh] }, async (req, reply) => {
    const { hash } = z.object({ hash: z.string().regex(/^[A-Za-z0-9+/]{43}=$/) }).parse(req.body);
    const u = req.session!.userId;
    if (!(await madeHere(u))) return reply.code(400).send({ error: 'This account has recovery codes instead: see Passkeys in Settings.' });
    await pool.query('INSERT INTO recovery_keys (user_id, key_hash) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET key_hash=EXCLUDED.key_hash, made_at=now()', [u, Buffer.from(hash, 'base64')]);
    req.log.info('recovery key made');
    return { ok: true };
  });

  const WRONG = { error: 'This recovery key is wrong or was already used.' };
  const STAFF = { error: 'A recovery key is not enough for an account with a staff role. The admin has to remove the role first.' };
  /** A new passkey with the key. The key is used up only when the passkey is saved: a cancelled prompt costs nothing. */
  app.post('/auth/recovery-key/options', async (req, reply) => {
    const h = keyHash(z.object({ key: z.string().max(100) }).parse(req.body).key);
    const u = (await pool.query('SELECT u.id, u.name, u.role, u.official FROM recovery_keys r JOIN users u ON u.id=r.user_id WHERE r.key_hash=$1', [h])).rows[0];
    if (!u || u.official) return reply.code(401).send(WRONG);
    if (u.role !== 'user') return reply.code(403).send(STAFF);
    const rp = (await pool.query('SELECT rp_id FROM passkeys WHERE user_id=$1 ORDER BY created_at, id LIMIT 1', [u.id])).rows[0]?.rp_id ?? config.webauthn.newRpId;
    const options = await generateRegistrationOptions({
      rpName: RP_NAME, rpID: rp, userID: new TextEncoder().encode(u.id), userName: u.name, userDisplayName: u.name,
      attestationType: 'none', authenticatorSelection: SELECTION,
    });
    await putChallenge(options.challenge, 'recover', u.id, 5, { rp, hash: h.toString('base64') });
    return options;
  });

  app.post('/auth/recovery-key/verify', async (req, reply) => {
    const { response, passkey } = z.object({ response: anyJson, passkey: label }).parse(req.body);
    const { result, taken, rp } = await verifyNew(response, 'recover', (t) => !!t.userId && typeof t.data?.hash === 'string');
    if (!result?.verified) return reply.code(400).send({ error: 'This passkey could not be verified. Try again.' });
    const u = taken!.userId!, c = result.registrationInfo.credential;
    const done = await tx(async (q) => {
      // The role again, under the lock: it may have been given meanwhile.
      const who = (await q.query('SELECT role FROM users WHERE id=$1 FOR UPDATE', [u])).rows[0];
      if (who?.role !== 'user') return 'staff' as const;
      if (!(await q.query('DELETE FROM recovery_keys WHERE user_id=$1 AND key_hash=$2', [u, Buffer.from(taken!.data.hash, 'base64')])).rowCount) return 'used' as const;
      await q.query('INSERT INTO passkeys (id, user_id, public_key, counter, transports, name, rp_id, last_used, by_key_at) VALUES ($1,$2,$3,$4,$5,$6,$7, now(), now())',
        [c.id, u, Buffer.from(c.publicKey), c.counter, c.transports ?? [], passkey, rp]);
      return 'ok' as const;
    }).catch((e: any) => { if (e?.code === '23505') return 'known' as const; throw e; });
    // All of it was taken back, so the key is still good.
    if (done === 'known') return reply.code(409).send({ error: 'This passkey already opens an account. Use it to sign in.' });
    if (done === 'used') return reply.code(401).send(WRONG);
    if (done === 'staff') return reply.code(403).send(STAFF);
    req.log.info('passkey added with a recovery key');
    await tellDevices(u, 'added', null);
    void noteSignIn(req, u);
    return { token: await createSession(u, true, c.id), user: await userInfo(u) };
  });

  // ---------- the name ----------
  /** An account of an outside service has the name from there; one made here changes it here. */
  app.post('/me/name', { preHandler: [requireUser, notOfficial] }, async (req: FastifyRequest, reply) => {
    const name = ownName(z.object({ name: z.string().max(200) }).parse(req.body).name);
    if (!name) return reply.code(400).send(BAD_NAME);
    const u = req.session!.userId;
    if (!(await madeHere(u))) return reply.code(400).send({ error: 'The name of this account comes from the service it was made with.' });
    if (!(await take(`own-name:${u}`, 5, 24 * HOUR))) return reply.code(429).send({ error: 'The name was changed several times today. Try again tomorrow.' });
    await pool.query('UPDATE users SET name=$2 WHERE id=$1', [u, name]);
    return { name };
  });
}
