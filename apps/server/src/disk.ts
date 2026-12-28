// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { mkdir, statfs } from 'node:fs/promises';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { diskBytes, readMeta, removeAttachment } from './files.js';
import { notify } from './hub.js';

/**
 * The Disk in Apps, Tools: a small drive of files and folders per account, the same on all of its devices.
 *
 * - The files are uploaded like every other file: sealed on the device, each with a key of its own. They are marked
 *   `disk` (POST /attachments), which exempts them from the 30-day cleanup and counts them against the Disk's limits.
 * - The list is kept here, one row per file or folder, so that every device and a device that is new sees the same.
 *   What a row says (the name, the folder it lies in, the key of its file) is sealed with the account's Disk key
 *   (`meta`), which this server never has. The server knows how many things there are, how large each file is, and
 *   when a row changed. It does not know which rows are folders' children: deleting a folder names all rows.
 * - The Disk key is made on a device and goes to the account's other devices through the messenger. For somebody
 *   who lost all of them, `wrap` is that key sealed with a recovery code that only the person has. `kid` names the
 *   key, so that a device can tell whether the key it holds is the one of the list here.
 *
 * Nothing here is public, and nothing is given to another account.
 */
const UUID = z.string().uuid();
const SEALED = z.string().min(24).max(6000).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const KID = z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/);

/** Why this account cannot take `size` more bytes, in words for the person; null when it can. */
export async function diskRoom(userId: string, size: number): Promise<string | null> {
  const used = await diskBytes(userId);
  if (used.mine + size > config.disk.perUser) return 'Your Disk is full. Delete some files to make room.';
  if (used.all + size > config.disk.total) return 'The server has no room for more files right now.';
  // What the volume itself says. A volume that cannot be asked takes nothing.
  await mkdir(config.attachmentsDir, { recursive: true }).catch(() => {});
  const v = await statfs(config.attachmentsDir).catch(() => null);
  if (!v) return 'The server has no room for more files right now.';
  const free = Number(v.bavail) * Number(v.bsize), floor = Math.max(config.disk.freeBytes, (Number(v.blocks) * Number(v.bsize) * config.disk.freePercent) / 100);
  if (free - size < floor) return 'The server has no room for more files right now.';
  return null;
}

/** The account's other devices look at the list again. */
async function tell(userId: string, except: string): Promise<void> {
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1', [userId]);
  for (const r of rows) if (r.id !== except) notify(r.id, { t: 'disk' });
}

export function diskRoutes(app: FastifyInstance) {
  if (!config.disk.on) return;

  app.get('/disk', { preHandler: requireDevice }, async (req) => {
    const me = req.session!.userId;
    const head = (await pool.query('SELECT kid, wrap FROM disk_heads WHERE user_id=$1', [me])).rows[0] ?? null;
    const { rows } = await pool.query('SELECT id, file, size, meta, v, at FROM disk_items WHERE user_id=$1 ORDER BY at, id', [me]);
    return {
      head, used: (await diskBytes(me)).mine, limit: config.disk.perUser, fileMax: config.maxAttachmentBytes, itemsMax: config.disk.items,
      items: rows.map((r) => ({ id: r.id, ...(r.file ? { file: r.file } : {}), size: Number(r.size), meta: r.meta, v: r.v, at: new Date(r.at).getTime() })),
    };
  });

  /** The first device makes the key. A second one that comes at the same moment gets the first one's back. */
  app.post('/disk/head', { preHandler: requireDevice }, async (req) => {
    const { kid, wrap } = z.object({ kid: KID, wrap: SEALED }).parse(req.body);
    const me = req.session!.userId;
    await pool.query('INSERT INTO disk_heads (user_id, kid, wrap) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO NOTHING', [me, kid, wrap]);
    return (await pool.query('SELECT kid, wrap FROM disk_heads WHERE user_id=$1', [me])).rows[0];
  });

  /** A new recovery code: the same key, sealed again. Only a device that names the key can do it. */
  app.put('/disk/head', { preHandler: requireDevice }, async (req, reply) => {
    const { kid, wrap } = z.object({ kid: KID, wrap: SEALED }).parse(req.body);
    const r = await pool.query('UPDATE disk_heads SET wrap=$3 WHERE user_id=$1 AND kid=$2', [req.session!.userId, kid, wrap]);
    return r.rowCount ? { ok: true } : reply.code(409).send({ error: 'This device has another key than the Disk.' });
  });

  /**
   * A new file or folder, or a new name or place for one that is there (`v`: the version the device saw; somebody
   * who changed it meanwhile is not overwritten). A file names its upload, which must be this account's, a Disk
   * file, complete, and in no other row.
   */
  app.put('/disk/items/:id', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const body = z.object({ meta: SEALED, file: UUID.optional(), v: z.number().int().positive().optional() }).parse(req.body);
    const me = req.session!.userId;
    const out = await tx(async (c) => {
      // One at a time per person, so that the limit holds.
      await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [me]);
      const had = (await c.query('SELECT user_id, v FROM disk_items WHERE id=$1', [id])).rows[0];
      if (had) {
        if (had.user_id !== me) return { code: 404, error: 'not found' };
        if (body.v !== had.v) return { code: 409, error: 'This was changed on another device. Look at the list again.' };
        const r = (await c.query('UPDATE disk_items SET meta=$2, v=v+1, at=now() WHERE id=$1 RETURNING v, at', [id, body.meta])).rows[0];
        return { v: r.v as number, at: new Date(r.at).getTime() };
      }
      if (body.v !== undefined) return { code: 404, error: 'not found' };
      const n = (await c.query('SELECT count(*)::int AS n FROM disk_items WHERE user_id=$1', [me])).rows[0].n;
      if (n >= config.disk.items) return { code: 400, error: `A Disk holds up to ${config.disk.items} files and folders. Delete some first.` };
      let size = 0;
      if (body.file) {
        const f = (await c.query('SELECT owner, size, stores FROM attachments WHERE id=$1 AND disk AND deleted_at IS NULL', [body.file])).rows[0];
        if (!f || f.owner !== me || !f.stores.length) return { code: 400, error: 'upload the file first' };
        if ((await c.query('SELECT 1 FROM disk_items WHERE file=$1', [body.file])).rowCount) return { code: 400, error: 'upload the file first' };
        size = Number(f.size ?? 0);
      }
      const r = (await c.query('INSERT INTO disk_items (id, user_id, file, size, meta) VALUES ($1,$2,$3,$4,$5) RETURNING v, at', [id, me, body.file ?? null, size, body.meta])).rows[0];
      return { v: r.v as number, at: new Date(r.at).getTime() };
    });
    if ('code' in out) return reply.code(out.code!).send({ error: out.error });
    void tell(me, req.session!.deviceId!).catch(() => {});
    return out;
  });

  /** Deletes files and folders, and the files' bytes with them. A folder's content is named by the device. */
  app.post('/disk/delete', { preHandler: requireDevice }, async (req) => {
    const { ids } = z.object({ ids: z.array(UUID).min(1).max(config.disk.items) }).parse(req.body);
    const me = req.session!.userId;
    const { rows } = await pool.query('DELETE FROM disk_items WHERE user_id=$1 AND id = ANY($2::uuid[]) RETURNING file', [me, ids]);
    for (const r of rows) if (r.file && (await readMeta(r.file))?.owner === me) await removeAttachment(r.file);
    if (rows.length) void tell(me, req.session!.deviceId!).catch(() => {});
    return { ok: true, deleted: rows.length, used: (await diskBytes(me)).mine };
  });
}
