// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type pg from 'pg';
import { requireDevice, requireUser } from './auth.js';
import { kickUntilGone, type KickLog } from './calls.js';
import { pool, tx } from './db.js';
import { MAY_OPEN, dropMediaFiles } from './gallery.js';
import { notify } from './hub.js';
import { hasPasskeys } from './passkeys.js';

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
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{2,31}$/;
const PASSKEY_MINUTES = 5;
const REPORTS_PER_DAY = 10;
export const NAME_SQL = (t: string) => `CASE WHEN ${t}.name = ${t}.email OR ${t}.name LIKE '%@%' THEN 'CapeTown user' ELSE ${t}.name END`;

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
    }).parse(req.body);
    const me = req.session!.userId;
    if (body.media) {
      const owner: string | undefined = (await pool.query(`SELECT m.user_id FROM public_media m JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.removed IS NULL AND ${MAY_OPEN}`, [body.media, me])).rows[0]?.user_id;
      if (!owner || owner === me) return reply.code(404).send({ error: 'not found' });
      const sent = (await pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE media=$2)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`,
        [me, body.media],
      )).rows[0];
      if (sent.same > 0) return { ok: true };
      if (sent.n >= REPORTS_PER_DAY) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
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
      if (sent.n >= REPORTS_PER_DAY) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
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
    const mine = (await pool.query(
      `SELECT count(*)::int AS n, count(*) FILTER (WHERE target=$2)::int AS same FROM reports WHERE reporter=$1 AND created_at > now() - interval '1 day'`,
      [me, body.target],
    )).rows[0];
    if (mine.same > 0) return { ok: true }; // one per person per day; said the same way, so nothing is learned
    if (mine.n >= REPORTS_PER_DAY) return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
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
      `SELECT r.id, r.target, r.reason, r.note, r.evidence, r.created_at, r.channel, r.media, pm.caption AS media_caption, pm.file AS media_file, pm.thumb AS media_thumb, pm.dur AS media_dur, cv.pub_title, cv.pub_about, cv.pub_icon, cv.public AS channel_public, u.username, ${NAME_SQL('u')} AS name, u.public, u.unlisted, u.public_avatar, u.created_at AS joined, u.offers, u.needs, u.open_to_work,
              u.suspended_until > now() AS suspended
         FROM reports r JOIN users u ON u.id=r.target LEFT JOIN conversations cv ON cv.id=r.channel LEFT JOIN public_media pm ON pm.id=r.media AND pm.user_id=r.target AND pm.removed IS NULL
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
          offers: r.public ? r.offers : [], needs: r.public ? r.needs : [], openToWork: r.public && r.open_to_work },
        reports: [],
      }));
      t.reports.push({ id: r.id, reason: r.reason, note: r.note ?? '', evidence: r.evidence ?? [], at: r.created_at,
        // About one public photo or video; without `file` its owner has deleted it, or it was taken down already.
        ...(r.media ? { media: { id: r.media, ...(r.media_file ? { file: r.media_file, thumb: r.media_thumb, caption: r.media_caption ?? '', dur: r.media_dur ?? undefined } : {}) } } : {}),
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
      action: z.enum(['dismiss', 'unlist', 'suspend', 'close-channel', 'remove-media']),
      channel: UUID.optional(),
      media: UUID.optional(),
      // The reports the moderator had on screen: only those are closed. One that came in since stays open.
      reports: z.array(UUID).min(1).max(500),
      days: z.union([z.literal(1), z.literal(7), z.literal(30), z.null()]).optional(),
      reason: Reason.optional(),
    }).parse(req.body);
    const me = req.session!.userId;
    if (body.action === 'suspend' && (body.days === undefined || !body.reason)) return reply.code(400).send({ error: 'choose how long and why' });
    if (body.action === 'close-channel' && !body.channel) return reply.code(400).send({ error: 'which channel?' });
    if (body.action === 'remove-media' && (!body.media || !body.reason)) return reply.code(400).send({ error: 'choose which one and why' });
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
      const only = body.action === 'close-channel' ? body.channel : body.action === 'remove-media' ? body.media : undefined;
      // Closing erases what the reporter disclosed and their note.
      const closed = await c.query(`UPDATE reports SET closed_at=now(), outcome=$2, evidence=NULL, note=NULL WHERE target=$1 AND closed_at IS NULL AND id = ANY($3)${only ? ` AND ${body.action === 'close-channel' ? 'channel' : 'media'}=$4` : ''}`,
        only ? [body.target, body.action, body.reports, only] : [body.target, body.action, body.reports]);
      if (!closed.rowCount) return 'no';
      if (body.action === 'close-channel') {
        await c.query(`UPDATE conversations SET public=false, pub_removed=true, pub_title=NULL, pub_about=NULL, pub_icon=NULL, pub_since=NULL WHERE id=$1`, [body.channel]);
        await c.query('DELETE FROM channel_joins WHERE conversation_id=$1', [body.channel]);
      }
      if (body.action === 'unlist') await c.query(`UPDATE users SET unlisted=true, public_avatar=NULL, offers='{}', needs='{}', open_to_work=false WHERE id=$1`, [body.target]);
      // Lifting a suspension for good also has to reach a sign-in that deleted its account: see /mod/lift.
      if (body.action === 'suspend') {
        await c.query(`UPDATE users SET suspended_until = CASE WHEN $2::int IS NULL THEN 'infinity'::timestamptz ELSE now() + make_interval(days => $2::int) END, suspended_reason=$3, appeal=NULL WHERE id=$1`,
          [body.target, body.days ?? null, body.reason]);
      }
      await logAction(c, me, body.action, body.target, body.action === 'suspend' ? `${days(body.days ?? null)}, ${body.reason}; ${closed.rowCount} report(s)` : body.action === 'remove-media' ? `${body.reason}; ${closed.rowCount} report(s)` : `${closed.rowCount} report(s)`);
      return 'ok';
    });
    if (res !== 'ok') return reply.code(404).send({ error: 'not found' });
    if (files.length) await dropMediaFiles(body.target, files);
    if (body.action === 'suspend') await cutLive(body.target, app.log);
    return { ok: true };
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
      await c.query(`DELETE FROM suspended_signins x USING users u WHERE u.id=$1 AND x.sub_hash = sha256(convert_to('capetown-suspended:' || u.google_sub, 'UTF8'))`, [target]);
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
    if (!u) return reply.code(404).send({ error: 'no public CapeTown profile with that username' });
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
  await pool.query(`UPDATE reports SET evidence=NULL, note=NULL WHERE closed_at IS NULL AND (evidence IS NOT NULL OR note IS NOT NULL) AND created_at < now() - make_interval(days => $1)`, [OPEN_EVIDENCE_DAYS]);
}
