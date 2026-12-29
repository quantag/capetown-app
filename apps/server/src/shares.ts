// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { settledAccount } from './newcomer.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { readMeta, removeAttachment, signAttachment } from './api.js';
import { bearerOf, requireDevice } from './auth.js';
import { pool, tx } from './db.js';

/**
 * Links to one photo or video of the Private part of a gallery.
 *
 * - The file behind a link is a copy, encrypted with a key of its own. That key is in the part of the link after
 *   the #, which no browser sends to any server. So this server hands out ciphertext and cannot look at it.
 * - `sealed` is the description of the file (its keys, the caption), encrypted with the link's key. `box` is the
 *   link's key, encrypted for the owner's own devices, so that the link can be copied again later.
 * - `for_user`: the link works only on an approved device of that account. That is a rule this server applies.
 * - Switching a link off deletes the copy.
 */
const SHARES_MAX = 500;
const UUID = z.string().uuid();
const Text64 = (max: number) => z.string().max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);

async function drop(owner: string, rows: { files: string[] }[]): Promise<void> {
  for (const r of rows) for (const id of r.files) if ((await readMeta(id))?.owner === owner) await removeAttachment(id);
}

export function shareRoutes(app: FastifyInstance) {
  app.post('/me/shares', { preHandler: [requireDevice, settledAccount] }, async (req, reply) => {
    const body = z.object({ item: UUID, forUser: UUID.optional(), sealed: Text64(8000), box: Text64(400), files: z.array(UUID).length(2) }).parse(req.body);
    const me = req.session!.userId;
    for (const id of body.files) {
      const meta = await readMeta(id);
      if (!meta?.keep || meta.owner !== me) return reply.code(400).send({ error: 'upload the files first' });
    }
    if (body.forUser && (body.forUser === me || !(await pool.query('SELECT 1 FROM users WHERE id=$1', [body.forUser])).rowCount)) return reply.code(404).send({ error: 'not found' });
    const id = await tx(async (c) => {
      await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [me]);
      if ((await c.query('SELECT count(*)::int AS n FROM gallery_shares WHERE user_id=$1', [me])).rows[0].n >= SHARES_MAX) return null;
      return (await c.query('INSERT INTO gallery_shares (user_id, for_user, item, sealed, box, files) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [me, body.forUser ?? null, body.item, body.sealed, body.box, body.files])).rows[0].id as string;
    });
    return id ? { id } : reply.code(400).send({ error: `You have ${SHARES_MAX} links already. Switch some off first.` });
  });

  app.get('/me/shares', { preHandler: requireDevice }, async (req) => {
    const { item } = z.object({ item: UUID }).parse(req.query);
    const { rows } = await pool.query('SELECT id, for_user AS "forUser", box, created_at AS at FROM gallery_shares WHERE user_id=$1 AND item=$2 ORDER BY created_at', [req.session!.userId, item]);
    return rows;
  });

  // One link, all links to one photo (it is being deleted), or all links for one person (they are being blocked).
  app.delete('/me/shares', { preHandler: requireDevice }, async (req, reply) => {
    const q = z.object({ id: UUID.optional(), item: UUID.optional(), forUser: UUID.optional() }).parse(req.query);
    const [col, val] = q.id ? ['id', q.id] : q.item ? ['item', q.item] : ['for_user', q.forUser];
    if (!val) return reply.code(400).send({ error: 'which one?' });
    const me = req.session!.userId;
    const { rows } = await pool.query(`DELETE FROM gallery_shares WHERE user_id=$1 AND ${col}=$2 RETURNING files`, [me, val]);
    await drop(me, rows);
    return { ok: true, count: rows.length };
  });

  // Whoever opens a link; for a link to everybody no account is needed.
  app.get('/shared/:id', async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const r = (await pool.query(
      `SELECT s.user_id, s.for_user, s.sealed, s.files FROM gallery_shares s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND NOT COALESCE(u.suspended_until > now(), false)`, [id])).rows[0];
    if (!r) return reply.code(404).send({ error: 'This link does not work any more.' });
    if (r.for_user) {
      if (!bearerOf(req)) return reply.code(403).send({ error: 'This link is for one person. Sign in to GateCape to open it.', code: 'for_someone' });
      await requireDevice(req, reply);
      if (reply.sent) return reply;
      const me = req.session!.userId;
      if (me !== r.for_user && me !== r.user_id) return reply.code(403).send({ error: 'This link is for somebody else.', code: 'for_someone_else' });
    }
    reply.header('cache-control', 'no-store');
    return { sealed: r.sealed, file: signAttachment('GET', r.files[0]), thumb: signAttachment('GET', r.files[1]) };
  });
}
