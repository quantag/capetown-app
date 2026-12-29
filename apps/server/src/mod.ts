// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { NEW_SQL } from './newcomer.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type pg from 'pg';
import { requireDevice, requireUser } from './auth.js';
import { BUSINESS_UP_SQL } from './business.js';
import { kickUntilGone, type KickLog } from './calls.js';
import { leaveCity } from './city.js';
import { dropStars } from './favorites.js';
import { pool, tx } from './db.js';
import { forgetHouses, seenHouse, takeDown } from './houses.js';
import { MAY_OPEN, dropMediaFiles } from './gallery.js';
import { notify } from './hub.js';
import { birthOf, shows } from './profiles.js';
import { hasPasskeys } from './passkeys.js';
import { SUSPENDED_WAY_SQL } from './signins.js';

/**
 * Roles, reports and suspension.
 *
 * - Three roles: user, moderator, admin. Admin is given only by a command on the server (cli.ts); no route here
 *   can make one. An admin invites moderators, the invited person accepts.
 * - A role counts only while the account has a passkey, and every moderation call needs that passkey used on this
 *   session in the last few minutes (a recovery code or a fresh sign-in is not enough).
 * - Nobody gets to read chats, calls or Stories through this, or to see emails or contact lists: the server does
 *   not have them. A moderator sees the reported account's public details, the reasons, and what the reporter
 *   chose to send along. Never who reported.
 * - A suspended account answers 403 everywhere (see auth.ts). Nothing of it is deleted, its place in chats and
 *   its waiting messages stay.
 */

export const REASONS = ['spam', 'harassment', 'impersonation', 'illegal', 'sexual', 'other'] as const;
const Reason = z.enum(REASONS);
const UUID = z.string().uuid();
/** A listing of the Market, by its id (market.ts). */
const LISTING = z.string().regex(/^[a-z2-9]{10}$/);
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{2,31}$/;
const PASSKEY_MINUTES = 5;
const REPORTS_PER_DAY = 10, NEW_REPORTS_PER_DAY = 2;
export const NAME_SQL = (t: string) => `CASE WHEN ${t}.name = ${t}.email OR ${t}.name LIKE '%@%' THEN 'GateCape user' ELSE ${t}.name END`;

export type Role = 'user' | 'moderator' | 'admin';

/** The role that counts right now: none without a passkey on the account. */
export async function activeRole(userId: string): Promise<Role> {
  const { rows } = await pool.query(`SELECT role FROM users WHERE id=$1 AND EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id=users.id)`, [userId]);
  const r = rows[0]?.role;
  return r === 'admin' || r === 'moderator' ? r : 'user';
}

declare module 'fastify' {
  interface FastifyRequest {
    role?: Role;
  }
}

export const staff = (min: 'moderator' | 'admin') => async (req: FastifyRequest, reply: FastifyReply) => {
  const s = req.session!;
  const role = await activeRole(s.userId);
  // The same answer whether the route exists for this person or not.
  if (role === 'user' || (min === 'admin' && role !== 'admin')) return reply.code(404).send({ error: 'not found' });
  const { rows } = await pool.query(`SELECT passkey_at > now() - make_interval(mins => $2) AS ok FROM sessions WHERE token_hash=$1`, [s.tokenHash, PASSKEY_MINUTES]);
  if (!rows[0]?.ok) return reply.code(403).send({ error: 'confirm with your passkey first', code: 'passkey_required' });
  req.role = role;
};

/** Adds a row to the staff log. Each row carries the hash of the previous one. */
export async function logAction(c: pg.PoolClient, actor: string | null, action: string, target: string | null, detail = ''): Promise<void> {
  await c.query(`SELECT pg_advisory_xact_lock(740118)`);
  const prev: Buffer | null = (await c.query('SELECT hash FROM mod_log ORDER BY id DESC LIMIT 1')).rows[0]?.hash ?? null;
  const at = new Date();
  await c.query('INSERT INTO mod_log (at, actor, action, target, detail, prev, hash) VALUES ($1,$2,$3,$4,$5,$6,$7)', [at, actor, action, target, detail, prev, rowHash(prev, at, actor, action, target, detail)]);
}
export function rowHash(prev: Buffer | null, at: Date, actor: string | null, action: string, target: string | null, detail: string): Buffer {
  return createHash('sha256').update(prev ?? Buffer.alloc(0)).update(JSON.stringify([at.toISOString(), actor, action, target, detail])).digest();
}
/** Checks the whole chain. Returns the id of the first row that does not fit, or null when all is in order. */
export async function verifyLog(): Promise<{ rows: number; badAt: number | null; last?: { id: number; hash: string } }> {
  const { rows } = await pool.query('SELECT id, at, actor, action, target, detail, prev, hash FROM mod_log ORDER BY id');
  let prev: Buffer | null = null;
  for (const r of rows) {
    const fits = (r.prev === null ? prev === null : prev !== null && Buffer.compare(r.prev, prev) === 0) && Buffer.compare(r.hash, rowHash(prev, new Date(r.at), r.actor, r.action, r.target, r.detail)) === 0;
    if (!fits) return { rows: rows.length, badAt: Number(r.id) };
    prev = r.hash;
  }
  const end = rows[rows.length - 1];
  return { rows: rows.length, badAt: null, ...(end ? { last: { id: Number(end.id), hash: (end.hash as Buffer).toString('hex') } } : {}) };
}

/** Ends everything a suspended account has running, at once: sockets, calls. Its chats and waiting messages stay. */
async function cutLive(userId: string, log: KickLog) {
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
  for (const d of rows) notify(d.id, { t: 'suspended' });
  kickUntilGone(rows.map((d) => `${userId}:${d.id}`), undefined, log);
  await leaveCity(userId).catch(() => { /* its seat ends in some minutes, and there is no new one */ });
}
/** What every report has, for the ones that come in elsewhere (city.ts). */
export const NOTE_MAX = 500, REPORT_TEXTS = z.array(z.object({ text: z.string().max(1000), at: z.number().int().optional(), mine: z.boolean().optional() })).max(5);
export const REPORTS = z.object({ reason: Reason, note: z.string().trim().max(NOTE_MAX).optional() });
/** May this account report that one now? `said`: it did today, which is answered like a new one. */
export async function reportsLeft(me: string, target: string, fresh: boolean): Promise<'some' | 'said' | 'none'> {
  const mine = (await pool.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE target=$2)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`, [me, target])).rows[0];
  return mine.same > 0 ? 'said' : mine.n >= (fresh ? NEW_REPORTS_PER_DAY : REPORTS_PER_DAY) ? 'none' : 'some';
}

const days = (n: number | null) => (n === null ? 'until lifted' : `${n} day${n === 1 ? '' : 's'}`);

export async function modRoutes(app: FastifyInstance) {
  // ---------- report (anyone) ----------
  app.post('/reports', { preHandler: requireDevice }, async (req, reply) => {
    const body = z.object({
      // The person; left out when the report is about a public channel (the server knows whose it is).
      target: UUID.optional(),
      reason: Reason,
      note: z.string().trim().max(500).optional(),
      // Messages of the reported person that the reporter chooses to disclose. Text only, small.
      evidence: z.array(z.object({ text: z.string().max(1000), at: z.number().int().optional(), mine: z.boolean().optional() })).max(5).optional(),
      // The report is about a public channel: `target` is then its owner.
      channel: UUID.optional(),
      // The report is about one photo or video in the Public part of a gallery: `target` is then its owner.
      media: UUID.optional(),
      // The report is about one listing in the Market: `target` is then whose it is.
      listing: LISTING.optional(),
      // The report is about a business account: `target` is then its owner.
      business: UUID.optional(),
      // The report is about a house on the kind planet, as it was seen: its plot and the number of that state.
      house: z.object({ plot: z.number().int().min(1).max(999), v: z.number().int() }).optional(),
    }).parse(req.body);
    const me = req.session!.userId;
    if (body.house) {
      // Any house can be reported by anyone signed in. What was seen is copied, because its owner can rebuild it at once.
      const seen = await seenHouse(body.house.plot, body.house.v);
      if (!seen) return reply.code(409).send({ error: 'This house has changed. Look at it again.', code: 'changed' });
      if (seen.owner === me) return reply.code(404).send({ error: 'not found' });
      const sent = (await pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE target=$2 AND house IS NOT NULL)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`,
        [me, seen.owner],
      )).rows[0];
      if (sent.same > 0) return { ok: true };
      if (sent.n >= (req.session!.fresh ? NEW_REPORTS_PER_DAY : REPORTS_PER_DAY)) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
      await pool.query('INSERT INTO reports (target, reporter, reason, note, house, house_body) VALUES ($1,$2,$3,$4,$5,$6)', [seen.owner, me, body.reason, body.note || null, body.house.plot, seen.body]);
      return { ok: true };
    }
    if (body.business) {
      // Any business that is up can be reported by anyone signed in who does not work in it.
      const owner: string | undefined = (await pool.query(
        `SELECT m.user_id FROM businesses b JOIN business_members m ON m.business_id=b.id AND m.role='owner'
          WHERE b.id=$1 AND NOT b.removed AND NOT EXISTS (SELECT 1 FROM business_members x WHERE x.business_id=b.id AND x.user_id=$2 AND x.state='member')`, [body.business, me])).rows[0]?.user_id;
      if (!owner || owner === me) return reply.code(404).send({ error: 'not found' });
      const sent = (await pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE business=$2 AND listing IS NULL)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`,
        [me, body.business],
      )).rows[0];
      if (sent.same > 0) return { ok: true };
      if (sent.n >= (req.session!.fresh ? NEW_REPORTS_PER_DAY : REPORTS_PER_DAY)) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
      await pool.query('INSERT INTO reports (target, reporter, reason, note, business) VALUES ($1,$2,$3,$4,$5)', [owner, me, body.reason, body.note || null, body.business]);
      return { ok: true };
    }
    if (body.listing) {
      // Any listing that everybody can open can be reported by anyone signed in.
      // One of a business (its shop) is the business's: the report goes against the business, that is its owner,
      // with the business and the listing named, and nobody who works in it reports it. Who typed the listing is
      // for the moderator to see, not the one the report is about.
      const l = (await pool.query(
        `SELECT l.business, CASE WHEN l.business IS NULL THEN l.user_id ELSE (SELECT m.user_id FROM business_members m WHERE m.business_id=l.business AND m.role='owner') END AS owner,
                l.business IS NOT NULL AND EXISTS (SELECT 1 FROM business_members x WHERE x.business_id=l.business AND x.user_id=$2 AND x.state='member') AS inside
           FROM market_listings l JOIN users u ON u.id=l.user_id LEFT JOIN businesses b ON b.id=l.business
          WHERE l.id=$1 AND l.removed IS NULL AND l.state IN ('open','sold')
            AND CASE WHEN l.business IS NOT NULL THEN ${BUSINESS_UP_SQL('b')} ELSE NOT COALESCE(u.suspended_until > now(), false) END`, [body.listing, me])).rows[0];
      const owner: string | undefined = l?.owner;
      if (!owner || owner === me || l.inside) return reply.code(404).send({ error: 'not found' });
      const sent = (await pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE listing=$2)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`,
        [me, body.listing],
      )).rows[0];
      if (sent.same > 0) return { ok: true };
      if (sent.n >= (req.session!.fresh ? NEW_REPORTS_PER_DAY : REPORTS_PER_DAY)) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
      await pool.query('INSERT INTO reports (target, reporter, reason, note, listing, business) VALUES ($1,$2,$3,$4,$5,$6)', [owner, me, body.reason, body.note || null, body.listing, l.business ?? null]);
      return { ok: true };
    }
    if (body.media) {
      const owner: string | undefined = (await pool.query(`SELECT m.user_id FROM public_media m JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.removed IS NULL AND ${MAY_OPEN}`, [body.media, me])).rows[0]?.user_id;
      if (!owner || owner === me) return reply.code(404).send({ error: 'not found' });
      const sent = (await pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE media=$2)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`,
        [me, body.media],
      )).rows[0];
      if (sent.same > 0) return { ok: true };
      if (sent.n >= (req.session!.fresh ? NEW_REPORTS_PER_DAY : REPORTS_PER_DAY)) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
      await pool.query('INSERT INTO reports (target, reporter, reason, note, media) VALUES ($1,$2,$3,$4,$5)', [owner, me, body.reason, body.note || null, body.media]);
      return { ok: true };
    }
    if (body.channel) {
      // Any public channel can be reported by anyone who can see it in the catalogue; a private one never this way.
      const owner: string | undefined = (await pool.query('SELECT created_by FROM conversations WHERE id=$1 AND channel AND public AND NOT pub_removed AND created_by IS NOT NULL', [body.channel])).rows[0]?.created_by;
      if (!owner || owner === me) return reply.code(404).send({ error: 'not found' });
      const sent = (await pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE channel=$2)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`,
        [me, body.channel],
      )).rows[0];
      if (sent.same > 0) return { ok: true };
      if (sent.n >= (req.session!.fresh ? NEW_REPORTS_PER_DAY : REPORTS_PER_DAY)) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
      await pool.query('INSERT INTO reports (target, reporter, reason, note, evidence, channel) VALUES ($1,$2,$3,$4,$5,$6)', [
        owner, me, body.reason, body.note || null, body.evidence?.length ? JSON.stringify(body.evidence) : null, body.channel,
      ]);
      return { ok: true };
    }
    if (!body.target) return reply.code(400).send({ error: 'who?' });
    // Only someone the reporter can already see: a public profile, or a person they share a chat with (a message
    // request is a chat). Otherwise the same answer as for an account that does not exist.
    const visible = body.target !== me && (await pool.query(
      `SELECT 1 FROM users u WHERE u.id=$1 AND ((u.public AND u.username IS NOT NULL AND NOT u.unlisted)
          OR EXISTS (SELECT 1 FROM conversation_devices a JOIN conversation_devices b ON b.conversation_id=a.conversation_id WHERE a.user_id=$2 AND b.user_id=u.id))`,
      [body.target, me],
    )).rowCount! > 0;
    if (!visible) return reply.code(404).send({ error: 'not found' });
    const left = await reportsLeft(me, body.target, !!req.session!.fresh);
    if (left === 'said') return { ok: true }; // one per person per day; said the same way, so nothing is learned
    if (left === 'none') return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
    await pool.query('INSERT INTO reports (target, reporter, reason, note, evidence) VALUES ($1,$2,$3,$4,$5)', [
      body.target, me, body.reason, body.note || null, body.evidence?.length ? JSON.stringify(body.evidence) : null,
    ]);
    return { ok: true };
  });

  // ---------- my role, my invitation ----------
  app.get('/mod/me', { preHandler: requireUser }, async (req) => {
    const u = req.session!.userId;
    const row = (await pool.query('SELECT role FROM users WHERE id=$1', [u])).rows[0];
    const invited = (await pool.query('SELECT 1 FROM mod_invites WHERE user_id=$1', [u])).rowCount! > 0;
    return { role: await activeRole(u), needsPasskey: row?.role !== 'user' && !(await hasPasskeys(u)), invited };
  });
  app.post('/mod/invite/answer', { preHandler: requireDevice }, async (req, reply) => {
    const { accept } = z.object({ accept: z.boolean() }).parse(req.body);
    const u = req.session!.userId;
    if (accept && !(await hasPasskeys(u))) return reply.code(400).send({ error: 'Add a passkey first (Settings, Passkeys). A moderator needs one.', code: 'passkey_needed' });
    const done = await tx(async (c) => {
      const inv = (await c.query('DELETE FROM mod_invites WHERE user_id=$1 RETURNING invited_by', [u])).rows[0];
      if (!inv) return false;
      if (accept) await c.query(`UPDATE users SET role='moderator' WHERE id=$1 AND role='user'`, [u]);
      await logAction(c, u, accept ? 'moderator-accepted' : 'moderator-declined', u);
      return true;
    });
    return done ? { ok: true } : reply.code(404).send({ error: 'not found' });
  });

  // ---------- reports (moderators) ----------
  app.get('/mod/reports', { preHandler: [requireDevice, staff('moderator')] }, async (req) => {
    const me = req.session!.userId;
    // Not the ones about me, not the ones I sent, and reports about staff go to the admin only.
    const { rows } = await pool.query(
      `SELECT r.id, r.target, r.reason, r.note, r.evidence, r.created_at, EXISTS (SELECT 1 FROM users u WHERE u.id=r.reporter AND ${NEW_SQL('u')}) AS by_new, r.channel, r.media, r.house, r.house_body, EXISTS (SELECT 1 FROM houses hs WHERE hs.user_id=r.target AND hs.plot=r.house) AS house_up, r.listing, r.business, bz.username AS b_username, bz.name AS b_name, bz.category AS b_category, bz.page AS b_page, bz.removed AS b_removed, ml.title AS l_title, ml.body AS l_body, ml.price AS l_price, ml.currency AS l_currency, ml.place AS l_place, ml.kind AS l_kind, ml.photos AS l_photos, ml.state AS l_state, CASE WHEN ml.business IS NOT NULL THEN ml.user_id END AS l_typed, (SELECT ${NAME_SQL('tu')} FROM users tu WHERE tu.id=ml.user_id AND ml.business IS NOT NULL) AS l_typed_name, pm.caption AS media_caption, pm.file AS media_file, pm.thumb AS media_thumb, pm.dur AS media_dur, cv.pub_title, cv.pub_about, cv.pub_icon, cv.public AS channel_public, u.username, ${NAME_SQL('u')} AS name, u.public, u.unlisted, u.public_avatar, u.created_at AS joined, u.offers, u.needs, u.open_to_work, u.page, u.cover_at,
              u.suspended_until > now() AS suspended
         FROM reports r JOIN users u ON u.id=r.target LEFT JOIN conversations cv ON cv.id=r.channel LEFT JOIN public_media pm ON pm.id=r.media AND pm.user_id=r.target AND pm.removed IS NULL
         LEFT JOIN market_listings ml ON ml.id=r.listing AND (ml.user_id=r.target OR (ml.business IS NOT NULL AND ml.business=r.business)) AND ml.removed IS NULL
         LEFT JOIN businesses bz ON bz.id=r.business
        WHERE r.closed_at IS NULL AND r.target <> $1
          AND NOT EXISTS (SELECT 1 FROM reports x WHERE x.target=r.target AND x.closed_at IS NULL AND x.reporter=$1)
          AND ($2 OR u.role='user')
        ORDER BY r.created_at LIMIT 500`,
      [me, req.role === 'admin'],
    );
    const byTarget = new Map<string, any>();
    for (const r of rows) {
      let t = byTarget.get(r.target);
      if (!t) byTarget.set(r.target, (t = {
        target: { id: r.target, name: r.name, username: r.public ? r.username : null, public: r.public, unlisted: r.unlisted, picture: r.public ? r.public_avatar ?? '' : '', joined: r.joined, suspended: !!r.suspended,
          // What the profile shows publicly, since a report can be about that.
          offers: r.public && shows(r.page, 'offers') ? r.offers : [], needs: r.public && shows(r.page, 'needs') ? r.needs : [], openToWork: r.public && r.open_to_work && shows(r.page, 'offers'),
          // Their page at /profiles/<username>, as anybody sees it with no account: only the parts that are shown.
          ...(r.public && !r.unlisted && r.username ? { page: {
            about: shows(r.page, 'about') ? r.page?.about ?? '' : '', status: shows(r.page, 'status') ? r.page?.status ?? '' : '',
            links: shows(r.page, 'links') ? r.page?.links ?? {} : {}, games: shows(r.page, 'games') ? r.page?.games ?? [] : [],
            ...birthOf(r.page), ...(r.cover_at ? { cover: Number(r.cover_at) } : {}) } } : {}) },
        reports: [],
      }));
      t.reports.push({ id: r.id, reason: r.reason, note: r.note ?? '', evidence: r.evidence ?? [], at: r.created_at,
        // Sent by an account made here a few days ago (newcomer.ts): many of those can be one person. Never who.
        ...(r.by_new ? { byNew: true } : {}),
        // About one public photo or video; without `file` its owner has deleted it, or it was taken down already.
        ...(r.media ? { media: { id: r.media, ...(r.media_file ? { file: r.media_file, thumb: r.media_thumb, caption: r.media_caption ?? '', dur: r.media_dur ?? undefined } : {}) } } : {}),
        // About one listing in the Market; without `title` its owner has deleted it, or it was taken down already.
        ...(r.listing ? { listing: { id: r.listing, ...(r.l_title ? { title: r.l_title, body: r.l_body, price: r.l_price === null ? null : Number(r.l_price), currency: r.l_currency, place: r.l_place, kind: r.l_kind, photos: r.l_photos, state: r.l_state,
          // Of a business: who of it typed the listing. For the moderator only; the report is about the business.
          ...(r.l_typed ? { typedBy: { id: r.l_typed, name: r.l_typed_name ?? '' } } : {}) } : {}) } } : {}),
        // About a house of theirs: what the reporter saw, and whether they still have that plot.
        ...(r.house ? { house: { plot: r.house, body: r.house_body ? (r.house_body as Buffer).toString('base64') : '', up: r.house_up } } : {}),
        // About a business this person owns: what its page shows; without `username` it has been deleted since.
        ...(r.business ? { business: { id: r.business, ...(r.b_username ? { username: r.b_username, name: r.b_name, category: r.b_category, about: typeof r.b_page?.about === 'string' ? r.b_page.about : '', removed: !!r.b_removed } : {}) } } : {}),
        // About a public channel of this person: what its listing shows to everyone, and whether it is still listed.
        ...(r.channel ? { channel: { id: r.channel, title: r.pub_title ?? '', about: r.pub_about ?? '', icon: r.pub_icon ?? null, listed: !!r.channel_public } } : {}) });
    }
    return [...byTarget.values()];
  });

  app.post('/mod/reports/close', { preHandler: [requireDevice, staff('moderator')] }, async (req, reply) => {
    const body = z.object({
      target: UUID,
      // 'close-channel': take the reported public channel out of the catalogue for good (it goes on as a private one).
      // 'remove-media': take one reported public photo or video down.
      // 'remove-listing': take one reported listing of the Market down.
      // 'remove-house': take the reported house down; its owner takes no plot for a while.
      action: z.enum(['dismiss', 'unlist', 'suspend', 'close-channel', 'remove-media', 'remove-listing', 'remove-house']),
      channel: UUID.optional(),
      media: UUID.optional(),
      listing: LISTING.optional(),
      // The reports the moderator had on screen: only those are closed. One that came in since stays open.
      reports: z.array(UUID).min(1).max(500),
      days: z.union([z.literal(1), z.literal(7), z.literal(30), z.null()]).optional(),
      reason: Reason.optional(),
    }).parse(req.body);
    const me = req.session!.userId;
    if (body.action === 'suspend' && (body.days === undefined || !body.reason)) return reply.code(400).send({ error: 'choose how long and why' });
    if (body.action === 'close-channel' && !body.channel) return reply.code(400).send({ error: 'which channel?' });
    if (body.action === 'remove-media' && (!body.media || !body.reason)) return reply.code(400).send({ error: 'choose which one and why' });
    if (body.action === 'remove-listing' && (!body.listing || !body.reason)) return reply.code(400).send({ error: 'choose which one and why' });
    if (body.action === 'remove-house' && !body.reason) return reply.code(400).send({ error: 'choose why' });
    let files: ({ id?: string } | null)[] = [];
    const res = await tx(async (c) => {
      const t = (await c.query('SELECT role, official FROM users WHERE id=$1 FOR UPDATE', [body.target])).rows[0];
      const mineToo = (await c.query('SELECT 1 FROM reports WHERE target=$1 AND closed_at IS NULL AND reporter=$2', [body.target, me])).rowCount! > 0;
      if (!t || body.target === me || mineToo || (t.role !== 'user' && req.role !== 'admin') || (t.official && req.role !== 'admin')) return 'no'; // the official account: an admin only
      // A channel is closed only on a report about that very channel, and only if it is this person's.
      if (body.action === 'close-channel') {
        const about = await c.query('SELECT 1 FROM reports r JOIN conversations cv ON cv.id=r.channel AND cv.created_by=r.target WHERE r.target=$1 AND r.channel=$2 AND r.closed_at IS NULL AND r.id = ANY($3)', [body.target, body.channel, body.reports]);
        if (!about.rowCount) return 'no';
      }
      if (body.action === 'remove-media') {
        const about = await c.query('SELECT m.file, m.thumb FROM reports r JOIN public_media m ON m.id=r.media AND m.user_id=r.target WHERE r.target=$1 AND r.media=$2 AND r.closed_at IS NULL AND r.id = ANY($3) AND m.removed IS NULL FOR UPDATE OF m', [body.target, body.media, body.reports]);
        if (!about.rowCount) return 'no';
        files = [about.rows[0].file, about.rows[0].thumb];
        await c.query('UPDATE public_media SET removed=$2, file=NULL, thumb=NULL, caption=NULL WHERE id=$1', [body.media, body.reason]);
      }
      // A listing is taken down only on a report about that very listing, and only if it is this person's. Its photos
      // go; its words stay for the owner, with the reason.
      if (body.action === 'remove-listing') {
        const about = await c.query('SELECT 1 FROM reports r JOIN market_listings l ON l.id=r.listing AND (l.user_id=r.target OR (l.business IS NOT NULL AND l.business=r.business)) WHERE r.target=$1 AND r.listing=$2 AND r.closed_at IS NULL AND r.id = ANY($3) AND l.removed IS NULL FOR UPDATE OF l', [body.target, body.listing, body.reports]);
        if (!about.rowCount) return 'no';
        await c.query('DELETE FROM market_photos WHERE listing=$1', [body.listing]);
        await c.query('UPDATE market_listings SET removed=$2, photos=0 WHERE id=$1', [body.listing, body.reason]);
      }
      // A house goes only on a report about a house of this person; also when they have moved to another plot since.
      if (body.action === 'remove-house') {
        if (!(await c.query('SELECT 1 FROM reports WHERE target=$1 AND house IS NOT NULL AND closed_at IS NULL AND id = ANY($2)', [body.target, body.reports])).rowCount) return 'no';
        await takeDown(c, body.target, body.reason!);
      }
      const only = body.action === 'close-channel' ? body.channel : body.action === 'remove-media' ? body.media : body.action === 'remove-listing' ? body.listing : undefined;
      // Closing erases what the reporter disclosed and their note.
      const closed = await c.query(`UPDATE reports SET closed_at=now(), outcome=$2, evidence=NULL, note=NULL, house_body=NULL WHERE target=$1 AND closed_at IS NULL AND id = ANY($3)${body.action === 'remove-house' ? ' AND house IS NOT NULL' : ''}${only ? ` AND ${body.action === 'close-channel' ? 'channel' : body.action === 'remove-listing' ? 'listing' : 'media'}=$4` : ''}`,
        only ? [body.target, body.action, body.reports, only] : [body.target, body.action, body.reports]);
      if (!closed.rowCount) return 'no';
      if (body.action === 'close-channel') {
        await c.query(`UPDATE conversations SET public=false, pub_removed=true, pub_title=NULL, pub_about=NULL, pub_icon=NULL, pub_since=NULL WHERE id=$1`, [body.channel]);
        await c.query('DELETE FROM channel_joins WHERE conversation_id=$1', [body.channel]);
      }
      if (body.action === 'unlist') await c.query(`UPDATE users SET unlisted=true, public_avatar=NULL, offers='{}', needs='{}', open_to_work=false, page='{}', cover=NULL, cover_at=NULL WHERE id=$1`, [body.target]);
      // Lifting a suspension for good also has to reach a sign-in that deleted its account: see /mod/lift.
      if (body.action === 'suspend') {
        await c.query(`UPDATE users SET suspended_until = CASE WHEN $2::int IS NULL THEN 'infinity'::timestamptz ELSE now() + make_interval(days => $2::int) END, suspended_reason=$3, appeal=NULL WHERE id=$1`,
          [body.target, body.days ?? null, body.reason]);
        await dropStars(c, body.target);
      }
      await logAction(c, me, body.action, body.target, body.action === 'suspend' ? `${days(body.days ?? null)}, ${body.reason}; ${closed.rowCount} report(s)` : body.action === 'remove-media' || body.action === 'remove-listing' || body.action === 'remove-house' ? `${body.reason}; ${closed.rowCount} report(s)` : `${closed.rowCount} report(s)`);
      return 'ok';
    });
    if (res !== 'ok') return reply.code(404).send({ error: 'not found' });
    if (body.action === 'remove-house' || body.action === 'suspend' || body.action === 'unlist') forgetHouses();
    if (files.length) await dropMediaFiles(body.target, files);
    if (body.action === 'suspend') await cutLive(body.target, app.log);
    return { ok: true };
  });

  // A photo of a reported listing, for the moderators: also when its owner has taken the listing back meanwhile, but
  // only while a report about it is open.
  app.get('/mod/market/:id/photo/:n', { preHandler: [requireDevice, staff('moderator')] }, async (req, reply) => {
    const p = z.object({ id: LISTING, n: z.coerce.number().int().min(0).max(5) }).parse(req.params);
    const r = (await pool.query(
      `SELECT p.jpeg FROM market_photos p JOIN market_listings l ON l.id=p.listing
        WHERE p.listing=$1 AND p.n=$2 AND l.user_id <> $3 AND EXISTS (SELECT 1 FROM reports r WHERE r.listing=l.id AND (r.target=l.user_id OR (l.business IS NOT NULL AND r.business=l.business)) AND r.closed_at IS NULL)`, [p.id, p.n, req.session!.userId])).rows[0];
    reply.header('x-content-type-options', 'nosniff').header('cache-control', 'no-store');
    if (!r) return reply.code(404).send({ error: 'not found' });
    return reply.header('content-type', 'image/jpeg').header('content-security-policy', "default-src 'none'; sandbox").send(r.jpeg);
  });

  // ---------- admin ----------
  app.get('/mod/suspended', { preHandler: [requireDevice, staff('admin')] }, async () => {
    const { rows } = await pool.query(
      `SELECT id, ${NAME_SQL('users')} AS name, CASE WHEN public THEN username END AS username, suspended_reason AS reason, appeal,
              CASE WHEN suspended_until = 'infinity' THEN NULL ELSE suspended_until END AS until
         FROM users WHERE suspended_until > now() ORDER BY suspended_until LIMIT 500`);
    return rows;
  });
  app.post('/mod/lift', { preHandler: [requireDevice, staff('admin')] }, async (req, reply) => {
    const { target, relist } = z.object({ target: UUID, relist: z.boolean().optional() }).parse(req.body);
    const ok = await tx(async (c) => {
      const r = await c.query(`UPDATE users SET suspended_until=NULL, suspended_reason=NULL, appeal=NULL${relist ? ', unlisted=false' : ''} WHERE id=$1 AND (suspended_until IS NOT NULL OR $2)`, [target, !!relist]);
      if (!r.rowCount) return false;
      // Also for the sign-in itself, or deleting the account and coming back would bring the suspension back.
      await c.query(`DELETE FROM suspended_signins x USING sign_ins s WHERE s.user_id=$1 AND x.sub_hash = ${SUSPENDED_WAY_SQL('s')}`, [target]);
      await logAction(c, req.session!.userId, relist ? 'lift-and-relist' : 'lift', target);
      return true;
    });
    return ok ? { ok: true } : reply.code(404).send({ error: 'not found' });
  });

  app.get('/mod/team', { preHandler: [requireDevice, staff('admin')] }, async () => {
    const team = (await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, u.username, u.role, EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id=u.id) AS active FROM users u WHERE u.role <> 'user' ORDER BY u.role, lower(u.username)`)).rows;
    const invited = (await pool.query(`SELECT u.id, ${NAME_SQL('u')} AS name, u.username FROM mod_invites i JOIN users u ON u.id=i.user_id ORDER BY i.created_at`)).rows;
    return { team, invited };
  });
  app.post('/mod/team', { preHandler: [requireDevice, staff('admin')] }, async (req, reply) => {
    const { username } = z.object({ username: z.string().trim().max(40) }).parse(req.body);
    const name = username.replace(/^@/, '');
    if (!USERNAME.test(name)) return reply.code(400).send({ error: 'enter a @username' });
    const u = (await pool.query(`SELECT id, role FROM users WHERE lower(username)=lower($1) AND public AND identity_key IS NOT NULL`, [name])).rows[0];
    if (!u) return reply.code(404).send({ error: 'no public GateCape profile with that username' });
    if (u.role !== 'user') return reply.code(400).send({ error: 'already on the team' });
    await tx(async (c) => {
      await c.query('INSERT INTO mod_invites (user_id, invited_by) VALUES ($1,$2) ON CONFLICT (user_id) DO NOTHING', [u.id, req.session!.userId]);
      await logAction(c, req.session!.userId, 'moderator-invited', u.id);
    });
    return { ok: true };
  });
  app.delete('/mod/team/:id', { preHandler: [requireDevice, staff('admin')] }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const ok = await tx(async (c) => {
      const inv = await c.query('DELETE FROM mod_invites WHERE user_id=$1', [id]);
      // Only moderators: an admin is removed with the command on the server, like it was made.
      const r = await c.query(`UPDATE users SET role='user' WHERE id=$1 AND role='moderator'`, [id]);
      if (!inv.rowCount && !r.rowCount) return false;
      await logAction(c, req.session!.userId, r.rowCount ? 'moderator-removed' : 'invite-withdrawn', id);
      return true;
    });
    return ok ? { ok: true } : reply.code(404).send({ error: 'not found' });
  });

  app.get('/mod/log', { preHandler: [requireDevice, staff('admin')] }, async () => {
    const { rows } = await pool.query(
      `SELECT l.id, l.at, l.action, l.detail, COALESCE(a.username, CASE WHEN l.actor IS NULL THEN 'server command' ELSE 'deleted account' END) AS actor,
              COALESCE(t.username, ${NAME_SQL('t')}, '') AS target
         FROM mod_log l LEFT JOIN users a ON a.id=l.actor LEFT JOIN users t ON t.id=l.target ORDER BY l.id DESC LIMIT 200`);
    return rows;
  });
  app.get('/mod/stats', { preHandler: [requireDevice, staff('admin')] }, async () => {
    const r = (await pool.query(
      `SELECT (SELECT count(*) FROM users)::int AS accounts,
              (SELECT count(*) FROM users WHERE public AND username IS NOT NULL AND NOT unlisted)::int AS public,
              (SELECT count(DISTINCT target) FROM reports WHERE closed_at IS NULL)::int AS reported,
              (SELECT count(*) FROM users WHERE suspended_until > now())::int AS suspended,
              (SELECT count(*) FROM users WHERE role <> 'user')::int AS staff`)).rows[0];
    return r;
  });

  // ---------- the suspended person ----------
  app.post('/me/appeal', { preHandler: requireUser }, async (req, reply) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(1000) }).parse(req.body);
    // One per suspension.
    const r = await pool.query(`UPDATE users SET appeal=$2 WHERE id=$1 AND suspended_until > now() AND appeal IS NULL`, [req.session!.userId, text]);
    return r.rowCount ? { ok: true } : reply.code(400).send({ error: 'An appeal was already sent, or this account is not suspended.' });
  });
}

/** How long a report may stay open with readable text in it. After that the text goes; the report stays in the queue. */
export const OPEN_EVIDENCE_DAYS = 30;

/**
 * Housekeeping. Who reported is forgotten 30 days after a report is closed; old closed reports go after a year.
 * A report nobody closed does not keep its readable text for ever either: the note and the disclosed messages
 * are erased after OPEN_EVIDENCE_DAYS, the report itself (reason, date) stays for the moderators.
 */
export async function tidyReports(): Promise<void> {
  await pool.query(`UPDATE reports SET reporter=NULL WHERE reporter IS NOT NULL AND closed_at < now() - interval '30 days'`);
  await pool.query(`DELETE FROM reports WHERE closed_at < now() - interval '1 year'`);
  await pool.query('DELETE FROM house_bans WHERE until < now()');
  await pool.query(`UPDATE reports SET evidence=NULL, note=NULL, house_body=NULL WHERE closed_at IS NULL AND (evidence IS NOT NULL OR note IS NOT NULL OR house_body IS NOT NULL) AND created_at < now() - make_interval(days => $1)`, [OPEN_EVIDENCE_DAYS]);
}
