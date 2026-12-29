// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { settledAccount } from './newcomer.js';
import { z } from 'zod';
import { readMeta, removeAttachment } from './api.js';
import { requireDevice, requireUser } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';

/**
 * The Public part of a profile's gallery: photos and videos a person chose to show to everybody who can open
 * their profile. (The Private part is not here: the server only stores its ciphertext, see lib/gallery.ts in the app.)
 *
 * - The files are uploaded like every other file, but their keys are given to the server with the entry. So this
 *   is NOT end-to-end encrypted: the server can read them, and hands the keys to whoever may open the profile.
 * - Who that is: signed-in people, for a listed public profile; for any other profile only those who share a chat
 *   or a group with its owner (not a channel). Everybody else gets an empty list, the same as for an account without photos.
 * - A moderator can take an entry down on a report (mod.ts). Its files go; the owner keeps a line that says why.
 */
export const PUBLIC_MAX = 200;
export const PUBLIC_VIDEO_BYTES = 50 * 1024 * 1024;

const UUID = z.string().uuid();
const B64 = z.string().max(64).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const ref = (mime: z.ZodType<string>, max: number) => z.object({
  id: UUID, name: z.string().max(200), mime, size: z.number().int().positive().max(max),
  key: B64, nonce: B64, chunk: z.literal(64 * 1024), sha256: B64,
});
const Photo = ref(z.literal('image/jpeg'), 8 * 1024 * 1024);
const Video = ref(z.enum(['video/mp4', 'video/quicktime', 'video/webm']), PUBLIC_VIDEO_BYTES);
const Caption = z.string().trim().max(500);

/** Whether `viewer` ($2) may open the profile of `u`. For a private profile: a chat or a
 * group in common. A channel does not count, its subscribers don't know each other. */
export const MAY_OPEN = `(u.id=$2 OR ((u.public AND u.username IS NOT NULL AND NOT u.unlisted)
  OR EXISTS (SELECT 1 FROM conversation_devices a JOIN conversation_devices b ON b.conversation_id=a.conversation_id JOIN conversations k ON k.id=a.conversation_id AND NOT COALESCE(k.channel, false) WHERE a.user_id=$2 AND b.user_id=u.id)))`;

/** Deletes the files of an entry, but only files that belong to its owner. */
export async function dropMediaFiles(owner: string, files: ({ id?: string } | null)[]): Promise<void> {
  for (const f of files) if (f?.id && UUID.safeParse(f.id).success && (await readMeta(f.id))?.owner === owner) await removeAttachment(f.id);
}

export function galleryRoutes(app: FastifyInstance) {
  if (!config.publicGallery) return;

  app.get('/users/:id/gallery', { preHandler: requireDevice }, async (req) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const me = req.session!.userId;
    const { rows } = await pool.query(
      `SELECT m.id, m.at, m.caption, m.dur, m.file, m.thumb, m.removed FROM public_media m JOIN users u ON u.id=m.user_id
        WHERE m.user_id=$1 AND ${MAY_OPEN} AND (u.id=$2 OR (m.removed IS NULL AND NOT COALESCE(u.suspended_until > now(), false)))
        ORDER BY m.at DESC, m.id LIMIT ${PUBLIC_MAX}`, [id, me]);
    return rows.map((r) => ({ id: r.id, at: new Date(r.at).getTime(), file: r.file, thumb: r.thumb, ...(r.caption ? { caption: r.caption } : {}), ...(r.dur ? { dur: r.dur } : {}), ...(r.removed ? { removed: r.removed } : {}) }));
  });

  app.post('/me/gallery', { preHandler: [requireDevice, settledAccount] }, async (req, reply) => {
    const body = z.object({ file: z.union([Photo, Video]), thumb: ref(z.literal('image/jpeg'), 512 * 1024), caption: Caption.optional(), dur: z.number().positive().max(61).optional() }).parse(req.body);
    const me = req.session!.userId;
    // Only files this account uploaded, and only ones that stay (the others go after 30 days).
    for (const f of [body.file, body.thumb]) {
      const meta = await readMeta(f.id);
      if (!meta?.keep || meta.owner !== me) return reply.code(400).send({ error: 'upload the files first' });
    }
    const row = await tx(async (c) => {
      // One at a time per person, so that the limit holds.
      await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [me]);
      const n = (await c.query('SELECT count(*)::int AS n FROM public_media WHERE user_id=$1', [me])).rows[0].n;
      if (n >= PUBLIC_MAX) return null;
      return (await c.query('INSERT INTO public_media (user_id, caption, dur, file, thumb) VALUES ($1,$2,$3,$4,$5) RETURNING id, at',
        [me, body.caption || null, body.dur ?? null, JSON.stringify(body.file), JSON.stringify(body.thumb)])).rows[0];
    });
    if (!row) return reply.code(400).send({ error: `The public part holds up to ${PUBLIC_MAX} photos and videos. Delete some first.` });
    return { id: row.id, at: new Date(row.at).getTime() };
  });

  app.post('/me/gallery/:id', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const { caption } = z.object({ caption: Caption }).parse(req.body);
    const r = await pool.query('UPDATE public_media SET caption=$3 WHERE id=$1 AND user_id=$2 AND removed IS NULL', [id, req.session!.userId, caption || null]);
    return r.rowCount ? { ok: true } : reply.code(404).send({ error: 'not found' });
  });

  app.delete('/me/gallery/:id', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const me = req.session!.userId;
    const r = (await pool.query('DELETE FROM public_media WHERE id=$1 AND user_id=$2 RETURNING file, thumb', [id, me])).rows[0];
    if (!r) return reply.code(404).send({ error: 'not found' });
    await dropMediaFiles(me, [r.file, r.thumb]);
    return { ok: true };
  });
}
