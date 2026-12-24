// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type pg from 'pg';
import { requireDevice } from './auth.js';
import { pool, tx } from './db.js';
import { notify } from './hub.js';

/**
 * Public channels.
 *
 * A channel is private (by invitation) unless its owner makes it public, and the owner can switch back at any time.
 * A public channel is still the same encrypted group; what changes is who may come in:
 *
 * - The owner gives the server a listing (name, description, picture), readable by every signed-in account, and
 *   the catalogue shows it. Nothing else of the channel is given to the server.
 * - Anyone may ask to join. The server cannot add anybody to an encrypted group, so it passes the request to the
 *   devices of the channel's owner and admins, and one of them adds the newcomer. Those devices do it only if the
 *   list signed by the owner says the channel is public: the server cannot open a private channel by claiming it is.
 * - Strangers are now members of the group, and the server cannot read what a commit does. So from the moment a
 *   channel has been public, only its owner and admins may commit at all (mayChangeMembers, used by the commit
 *   route): a subscriber cannot remove anybody, whatever their app sends. A subscriber's own new devices are
 *   brought in by the owner's and admins' devices through the same requests.
 * - Since anyone can join, anyone can read what is posted from then on, the operator of the server included (by
 *   joining like everyone else). The app says so wherever a channel is marked Public.
 *
 * Only the account that created the channel (its owner) can change the listing. A moderator can take a listing
 * out for good (mod.ts).
 */

const UUID = z.string().uuid();
/** The same form the app makes for a channel's picture: a small JPEG. */
const ICON = z.string().max(80_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/);
export const CHANNEL_MAX_DEVICES = 1000;
const PAGE = 30;
/** Requests one account may have waiting at the same time, and new ones per hour: per account, and per channel. */
const MAX_WAITING = 10;
const JOINS_PER_HOUR = 10, CHANNEL_JOINS_PER_HOUR = 60;
// In memory (one API instance), like the other limits.
const asked = new Map<string, number[]>();
function takeJoin(key: string, max: number, now = Date.now()): boolean {
  const list = (asked.get(key) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= max) { asked.set(key, list); return false; }
  list.push(now);
  asked.set(key, list);
  return true;
}
/**
 * A message for those who run a channel only ("I have viewed the posts", see the messages route): how large it may
 * be, and how many one device may send into one channel in an hour. In memory, fixed one-hour windows.
 */
export const STAFF_MESSAGE_MAX = 1024;
const STAFF_MESSAGES_PER_HOUR = 60;
const staffSent = new Map<string, { n: number; reset: number }>();
export function staffMessageAllowed(key: string, now = Date.now()): boolean {
  let h = staffSent.get(key);
  if (!h || h.reset <= now) {
    if (staffSent.size > 100_000) for (const [k, v] of staffSent) if (v.reset <= now) staffSent.delete(k);
    staffSent.set(key, (h = { n: 0, reset: now + 3_600_000 }));
  }
  return ++h.n <= STAFF_MESSAGES_PER_HOUR;
}
/** For the browser tests (see /dev/reset-limits). */
export function resetJoinLimits() { asked.clear(); staffSent.clear(); }
/** A JPEG as our own app makes it: the data really starts like one. */
const isJpeg = (dataUrl: string) => { const b = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1, dataUrl.indexOf(',') + 9), 'base64'); return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff; };
/** How long a device has to add a newcomer before the request is offered to another device. */
const LEASE_SECONDS = 25;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Who runs the channel as the server knows it: its creator, and the admins the creator named. */
const RUNS_SQL = (conv: string, user: string) =>
  `(EXISTS (SELECT 1 FROM conversations o WHERE o.id=${conv} AND o.created_by=${user}) OR EXISTS (SELECT 1 FROM channel_admins a WHERE a.conversation_id=${conv} AND a.user_id=${user}))`;

/** Whether this account may commit in a channel that is or was public: its owner and admins only. */
export async function mayChangeMembers(c: pg.PoolClient, conversationId: string, createdBy: string | null, userId: string): Promise<boolean> {
  if (createdBy === userId) return true;
  return (await c.query('SELECT 1 FROM channel_admins WHERE conversation_id=$1 AND user_id=$2', [conversationId, userId])).rowCount! > 0;
}

/** Tells the devices of those who run the channel that somebody waits to be let in. */
async function tellMembers(conversationId: string) {
  const { rows } = await pool.query(`SELECT cd.device_id FROM conversation_devices cd WHERE cd.conversation_id=$1 AND ${RUNS_SQL('$1', 'cd.user_id')} LIMIT 200`, [conversationId]);
  for (const r of rows) notify(r.device_id, { t: 'channel-join' });
}

async function setAdmins(c: pg.PoolClient, conversationId: string, admins: string[]) {
  await c.query('DELETE FROM channel_admins WHERE conversation_id=$1', [conversationId]);
  // Only people who are in the channel, as the server knows it.
  if (admins.length) {
    await c.query(
      `INSERT INTO channel_admins (conversation_id, user_id)
       SELECT DISTINCT $1::uuid, cd.user_id FROM conversation_devices cd WHERE cd.conversation_id=$1 AND cd.user_id = ANY($2) ON CONFLICT DO NOTHING`,
      [conversationId, admins],
    );
  }
}

/** Called when a commit added devices: their owners no longer wait, and the owner adding someone lifts a ban. */
export async function joinsServed(c: pg.PoolClient, conversationId: string, userIds: string[], byUser: string) {
  if (!userIds.length) return;
  await c.query('DELETE FROM channel_joins WHERE conversation_id=$1 AND user_id = ANY($2)', [conversationId, userIds]);
  await c.query('DELETE FROM channel_bans b USING conversations cv WHERE b.conversation_id=$1 AND cv.id=$1 AND cv.created_by=$3 AND b.user_id = ANY($2)', [conversationId, userIds, byUser]);
}

/** Whether newcomers who are kept out of this channel are among `userIds` (so nobody but the owner lets them in). */
export async function keptOut(c: pg.PoolClient, conversationId: string, userIds: string[], byUser: string): Promise<boolean> {
  if (!userIds.length) return false;
  const { rowCount } = await c.query(
    `SELECT 1 FROM channel_bans b JOIN conversations cv ON cv.id=b.conversation_id
      WHERE b.conversation_id=$1 AND b.user_id = ANY($2) AND cv.created_by IS DISTINCT FROM $3 LIMIT 1`,
    [conversationId, userIds, byUser],
  );
  return rowCount! > 0;
}

export function channelRoutes(app: FastifyInstance) {
  /** The owner makes the channel public (with its listing), updates the listing, or makes it private again. */
  app.put('/channels/:id/public', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const body = z.object({
      public: z.boolean(),
      title: z.string().max(100).optional(),
      about: z.string().max(300).optional(),
      icon: ICON.nullable().optional(),
      // Who else runs the channel, so that the server lets their devices (and nobody else's) change the group.
      admins: z.array(UUID).max(50).optional(),
    }).parse(req.body);
    if (body.icon && !isJpeg(body.icon)) return reply.code(400).send({ error: 'This picture cannot be used.' });
    const s = req.session!;
    const title = clean(body.title ?? '');
    if (body.public && !title) return reply.code(400).send({ error: 'A public channel needs a name.' });
    const res = await tx(async (c) => {
      const conv = (await c.query('SELECT channel, created_by, public, pub_removed FROM conversations WHERE id=$1 FOR UPDATE', [id])).rows[0];
      const member = await c.query('SELECT 1 FROM conversation_devices WHERE conversation_id=$1 AND device_id=$2', [id, s.deviceId]);
      // The same answer for a channel that does not exist and one that is somebody else's.
      if (!conv?.channel || conv.created_by !== s.userId || !member.rowCount) return 404;
      if (body.public && conv.pub_removed) return 403;
      if (body.public) {
        await c.query(
          `UPDATE conversations SET public=true, pub_ever=true, pub_title=$2, pub_about=$3, pub_icon=$4, pub_since=CASE WHEN public THEN pub_since ELSE now() END WHERE id=$1`,
          [id, title, clean(body.about ?? ''), body.icon ?? null],
        );
        if (body.admins) await setAdmins(c, id, body.admins);
      } else {
        await c.query(`UPDATE conversations SET public=false, pub_title=NULL, pub_about=NULL, pub_icon=NULL, pub_since=NULL WHERE id=$1`, [id]);
        await c.query('DELETE FROM channel_joins WHERE conversation_id=$1', [id]);
      }
      return 200;
    });
    if (res === 404) return reply.code(404).send({ error: 'not found' });
    if (res === 403) return reply.code(403).send({ error: 'A moderator took this channel out of the catalogue. It cannot be made public again.', code: 'channel_removed' });
    return { public: body.public };
  });

  /**
   * The owner tells the server who the admins are. In a channel that is or was public they may change the group
   * (see mayChangeMembers). In every channel their devices, with the owner's, are the ones that get a message sent
   * for those who run the channel only (views of posts).
   */
  app.put('/channels/:id/admins', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const { admins } = z.object({ admins: z.array(UUID).max(50) }).parse(req.body);
    const s = req.session!;
    const done = await tx(async (c) => {
      const conv = (await c.query('SELECT channel, created_by, pub_ever FROM conversations WHERE id=$1 FOR UPDATE', [id])).rows[0];
      const member = await c.query('SELECT 1 FROM conversation_devices WHERE conversation_id=$1 AND device_id=$2', [id, s.deviceId]);
      if (!conv?.channel || conv.created_by !== s.userId || !member.rowCount) return false;
      await setAdmins(c, id, admins.filter((a) => a !== s.userId));
      return true;
    });
    return done ? { ok: true } : reply.code(404).send({ error: 'not found' });
  });

  /** What the server holds about my own channel's listing. */
  app.get('/channels/:id/public', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const { rows } = await pool.query('SELECT public, pub_about, pub_removed, pub_ever FROM conversations WHERE id=$1 AND channel AND created_by=$2', [id, req.session!.userId]);
    if (!rows[0]) return reply.code(404).send({ error: 'not found' });
    return { public: rows[0].public, about: rows[0].pub_about ?? '', removed: !!rows[0].pub_removed, guarded: !!rows[0].pub_ever };
  });

  /** The catalogue: public channels, the largest first, searchable by name and description. */
  app.get('/channels/public', { preHandler: requireDevice }, async (req) => {
    const { q } = z.object({ q: z.string().trim().max(100).optional() }).parse(req.query);
    const s = req.session!;
    const term = (q ?? '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const { rows } = await pool.query(
      `SELECT c.id, c.pub_title, c.pub_about, c.pub_icon,
              (SELECT count(DISTINCT cd.user_id)::int FROM conversation_devices cd WHERE cd.conversation_id=c.id) AS people,
              (SELECT count(*)::int FROM conversation_devices cd WHERE cd.conversation_id=c.id) AS devices,
              EXISTS (SELECT 1 FROM conversation_devices cd WHERE cd.conversation_id=c.id AND cd.device_id=$2) AS joined,
              EXISTS (SELECT 1 FROM channel_joins j WHERE j.conversation_id=c.id AND j.user_id=$3) AS waiting
         FROM conversations c JOIN users o ON o.id=c.created_by
        WHERE c.channel AND c.public AND NOT c.pub_removed
          AND (o.suspended_until IS NULL OR o.suspended_until <= now())
          AND ($1 = '' OR c.pub_title ILIKE '%' || $1 || '%' OR c.pub_about ILIKE '%' || $1 || '%')
        ORDER BY people DESC, c.pub_since LIMIT ${PAGE}`,
      [term, s.deviceId, s.userId],
    );
    return rows.map((r) => ({
      id: r.id, title: r.pub_title, about: r.pub_about ?? '', icon: r.pub_icon ?? null, subscribers: r.people,
      full: r.devices >= CHANNEL_MAX_DEVICES, joined: r.joined, waiting: r.waiting,
    }));
  });

  /**
   * Ask to join a public channel. Asked again while waiting, it tells the devices of those who run the channel
   * once more. The answer says whether this device is in by now.
   *
   * Someone who is in the channel already asks the same way for a new device of theirs (also after the channel
   * went private again): in such a channel their own devices may not add it.
   */
  app.post('/channels/:id/join', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const s = req.session!;
    if (s.official) return reply.code(403).send({ error: 'Not available for this account.' });
    const conv = (await pool.query(
      `SELECT (c.public AND NOT c.pub_removed AND o.id IS NOT NULL AND (o.suspended_until IS NULL OR o.suspended_until <= now())) AS open,
              (SELECT count(*)::int FROM conversation_devices cd WHERE cd.conversation_id=c.id) AS devices,
              EXISTS (SELECT 1 FROM conversation_devices cd WHERE cd.conversation_id=c.id AND cd.device_id=$2) AS joined,
              EXISTS (SELECT 1 FROM conversation_devices cd WHERE cd.conversation_id=c.id AND cd.user_id=$3) AS other,
              EXISTS (SELECT 1 FROM channel_bans b WHERE b.conversation_id=c.id AND b.user_id=$3) AS banned,
              EXISTS (SELECT 1 FROM channel_joins j WHERE j.conversation_id=c.id AND j.user_id=$3) AS waiting
         FROM conversations c LEFT JOIN users o ON o.id=c.created_by
        WHERE c.id=$1 AND c.channel AND c.pub_ever`,
      [id, s.deviceId, s.userId],
    )).rows[0];
    // The same answer for a channel that does not exist, a private one, and one that is closed to this person.
    if (!conv || (!conv.open && !conv.other)) return reply.code(404).send({ error: 'This channel is not public any more.' });
    if (conv.joined) {
      await pool.query('DELETE FROM channel_joins WHERE conversation_id=$1 AND user_id=$2', [id, s.userId]);
      return { state: 'joined' };
    }
    if (conv.banned) return reply.code(403).send({ error: 'You cannot join this channel.' });
    if (conv.devices >= CHANNEL_MAX_DEVICES) return reply.code(400).send({ error: 'This channel is full.' });
    if (!conv.waiting) {
      const n = (await pool.query('SELECT count(*)::int AS n FROM channel_joins WHERE user_id=$1', [s.userId])).rows[0].n as number;
      if (n >= MAX_WAITING) return reply.code(429).send({ error: 'You are waiting to join many channels. Please wait for those first.' });
      // New requests are limited per account and per channel: each one costs every device in the channel a message.
      if (!takeJoin(`u:${s.userId}`, JOINS_PER_HOUR)) return reply.code(429).header('retry-after', 600).send({ error: 'You have asked to join many channels. Please try again later.' });
      if (!takeJoin(`c:${id}`, CHANNEL_JOINS_PER_HOUR)) return reply.code(429).header('retry-after', 600).send({ error: 'Many people are joining this channel right now. Please try again later.' });
      await pool.query(`DELETE FROM channel_joins WHERE created_at < now() - interval '7 days'`);
      await pool.query('INSERT INTO channel_joins (conversation_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, s.userId]);
    }
    await tellMembers(id);
    return { state: 'waiting' };
  });

  app.delete('/channels/:id/join', { preHandler: requireDevice }, async (req) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    await pool.query('DELETE FROM channel_joins WHERE conversation_id=$1 AND user_id=$2', [id, req.session!.userId]);
    return { ok: true };
  });

  /**
   * For a device of someone who runs channels (owner or admin): who waits to be let in. Nobody else gets anything
   * here. Each request is given to one device at a time; if that device does not add the person within a few
   * seconds, the next device that asks gets it. The answer names accounts by id only.
   */
  app.get('/channels/joins', { preHandler: requireDevice }, async (req) => {
    const s = req.session!;
    const { rows } = await pool.query(
      `UPDATE channel_joins j SET lease_device=$1, lease_until=now() + make_interval(secs => $2)
        WHERE (j.conversation_id, j.user_id) IN (
          SELECT x.conversation_id, x.user_id FROM channel_joins x
            JOIN conversations c ON c.id=x.conversation_id AND c.channel AND c.pub_ever
            JOIN conversation_devices cd ON cd.conversation_id=x.conversation_id AND cd.device_id=$1
           WHERE (x.lease_until IS NULL OR x.lease_until < now() OR x.lease_device=$1)
             AND ${RUNS_SQL('x.conversation_id', '$3')}
             -- a newcomer only while the channel is public; a new device of someone who is in, at any time
             AND ((c.public AND NOT c.pub_removed) OR EXISTS (SELECT 1 FROM conversation_devices m WHERE m.conversation_id=x.conversation_id AND m.user_id=x.user_id))
             AND NOT EXISTS (SELECT 1 FROM channel_bans b WHERE b.conversation_id=x.conversation_id AND b.user_id=x.user_id)
           ORDER BY x.created_at LIMIT 20 FOR UPDATE OF x SKIP LOCKED)
        RETURNING j.conversation_id, j.user_id`,
      [s.deviceId, LEASE_SECONDS, s.userId],
    );
    return rows.map((r) => ({ conversationId: r.conversation_id as string, userId: r.user_id as string }));
  });

  /**
   * The owner keeps someone out of the channel: they cannot ask to join again, and nobody but the owner can add
   * them. The owner adding them again lifts it.
   */
  app.post('/channels/:id/keep-out', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const { userId } = z.object({ userId: UUID }).parse(req.body);
    const s = req.session!;
    const own = await pool.query(
      `SELECT 1 FROM conversations c JOIN conversation_devices cd ON cd.conversation_id=c.id AND cd.device_id=$3 WHERE c.id=$1 AND c.channel AND c.created_by=$2`,
      [id, s.userId, s.deviceId],
    );
    if (!own.rowCount || userId === s.userId) return reply.code(404).send({ error: 'not found' });
    await pool.query('INSERT INTO channel_bans (conversation_id, user_id) SELECT $1, id FROM users WHERE id=$2 ON CONFLICT DO NOTHING', [id, userId]);
    await pool.query('DELETE FROM channel_joins WHERE conversation_id=$1 AND user_id=$2', [id, userId]);
    return { ok: true };
  });
}
