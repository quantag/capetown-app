// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { mkdir, statfs } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { takeUploadQuota } from './api.js';
import { NEW_BYTES, NEW_FULL, ownRoom } from './newcomer.js';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { claimDisk, diskBytes, readMeta, removeAttachment, sameBytes, takeUpload } from './files.js';
import { notify } from './hub.js';
import { locked, take } from './shared.js';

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
 * - The files of the account's chats come onto the Disk by themselves, without its key being asked for: a device seals
 *   the row to a public key that comes from the Disk key and that this server is never told, and names the chat's
 *   upload. The bytes are not sent again (files.ts, sameBytes). They get half of the Disk's room at most.
 *
 * Nothing here is public, and nothing is given to another account.
 */
const UUID = z.string().uuid();
const SEALED = z.string().min(24).max(6000).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const KID = z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/);

const TAG = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
/** Files of chats: how many in one request, how many requests an hour, and the part of all the Disks' room they may fill. */
const CHAT_ITEMS = 25, CHAT_REQUESTS_AN_HOUR = 400, CHAT_TOTAL = 0.7;
type ChatState = 'in' | 'had' | 'no' | 'wait' | 'full';
interface ChatFile { tag: string; src: string; id: string; file: string; meta: string }
/**
 * Marks of files that were deleted before any device put them here: `most` for one account, the newest stay. What names
 * no row costs nobody any room of their Disk, so it needs an end of its own.
 */
const MARKS = 20_000;
export async function fewerMarks(c: { query: typeof pool.query }, me: string, most = MARKS): Promise<void> {
  await c.query('DELETE FROM disk_tags WHERE user_id=$1 AND tag IN (SELECT tag FROM disk_tags WHERE user_id=$1 AND item IS NULL ORDER BY at DESC, tag OFFSET $2)', [me, most]);
}
/** Ends the writing of one file and takes back what it wrote. */
class Refused extends Error { constructor(readonly state: ChatState) { super(state); } }

/** What this account's Disk holds of chats: such files must never keep the person from saving one of their own. */
async function chatRoom(me: string, perUser: number, size: number): Promise<boolean> {
  const r = (await pool.query('SELECT count(*)::int AS n, COALESCE(sum(i.size), 0) AS bytes FROM disk_tags t JOIN disk_items i ON i.id=t.item AND i.user_id=t.user_id WHERE t.user_id=$1', [me])).rows[0];
  return r.n < config.disk.items / 2 && Number(r.bytes) + size <= perUser / 2 && (await diskBytes(me)).all + size <= config.disk.total * CHAT_TOTAL && (await diskRoom(me, size)) === null;
}
/** Puts one file of a chat on the Disk. Called with the account's room locked. */
async function fromChat(me: string, perUser: number, dir: { id: string; meta: string }, i: ChatFile): Promise<ChatState> {
  if ((await pool.query('SELECT 1 FROM disk_tags WHERE user_id=$1 AND tag=$2', [me, i.tag])).rowCount) return 'had';
  const SRC = 'SELECT keep, size, stores FROM attachments WHERE id=$1 AND deleted_at IS NULL AND exp IS NULL AND NOT disk';
  const src = (await pool.query(SRC, [i.src])).rows[0];
  if (!src) return 'no';
  if (!src.stores.length || src.size === null) return 'wait';
  const size = Number(src.size);
  if (size > config.maxAttachmentBytes) return 'no';
  if (!(await chatRoom(me, perUser, size))) return 'full';
  if (!(await claimDisk(me, [{ id: i.file, size }]))) return 'no';
  let done = false;
  try {
    if (!(await sameBytes(i.src, i.file, size))) return 'wait';
    const state = await tx(async (c): Promise<ChatState> => {
      await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [me]);
      // The mark first: of two devices, and of a putting in and a deletion, the earlier one stands.
      if (!(await c.query('INSERT INTO disk_tags (user_id, tag, item, keep) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [me, i.tag, i.id, src.keep])).rowCount) return 'had';
      // Deleted from the chat while its bytes got their second name: the deletion stands.
      if (!(await c.query(`${SRC} FOR SHARE`, [i.src])).rowCount) throw new Refused('no');
      const n = (await c.query('SELECT count(*)::int AS n FROM disk_items WHERE user_id=$1', [me])).rows[0].n;
      if (n + 2 > config.disk.items) throw new Refused('full');
      await c.query('INSERT INTO disk_items (id, user_id, meta) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [dir.id, me, dir.meta]);
      if (!(await c.query('SELECT 1 FROM disk_items WHERE id=$1 AND user_id=$2 AND file IS NULL', [dir.id, me])).rowCount) throw new Refused('no');
      if (!(await c.query('INSERT INTO disk_items (id, user_id, file, size, meta) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [i.id, me, i.file, size, i.meta])).rowCount) throw new Refused('no');
      return 'in';
    }).catch((e) => { if (e instanceof Refused) return e.state; throw e; });
    done = state === 'in';
    return state;
  } finally { if (!done) await removeAttachment(i.file).catch(() => {}); }
}

/** Why this account cannot take `size` more bytes, in words for the person; null when it can. */
export async function diskRoom(userId: string, size: number): Promise<string | null> {
  const used = await diskBytes(userId);
  const own = await ownRoom(userId, 'disk', size, config.disk.perUser, config.disk.total);
  if (own && used.mine + size > own.perUser) return own.perUser < config.disk.perUser ? NEW_FULL : 'Your Disk is full. Delete some files to make room.';
  if (own?.full) return 'The server has no room for more files right now.';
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

/** One request of /disk/pack: its size, and how many rows it may bring. */
const PACK_BYTES = 8 * 1024 * 1024, PACK_ITEMS = 250, PACK_LIST = 2 * 1024 * 1024;
/** Requests an account may have in the memory of this node at once. It guards this node's memory, so it is counted here. */
const PACKS_AT_ONCE = 2;
const packing = new Map<string, number>();
const PACK = z.object({
  items: z.array(z.object({ id: UUID, meta: SEALED, file: UUID.optional(), size: z.number().int().positive().optional() })).max(PACK_ITEMS),
  drop: z.array(z.object({ id: UUID, v: z.number().int().positive() })).max(PACK_ITEMS).default([]),
}).refine((p) => p.items.length + p.drop.length > 0);
/** The whole body, or null when it is longer than it may be. */
async function bodyOf(stream: Readable): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const b of stream) { if ((n += (b as Buffer).length) > PACK_BYTES) return null; parts.push(b as Buffer); }
  return Buffer.concat(parts);
}

/** The account's other devices look at the list again. */
async function tell(userId: string, except: string): Promise<void> {
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1', [userId]);
  for (const r of rows) if (r.id !== except) notify(r.id, { t: 'disk' });
}

export function diskRoutes(app: FastifyInstance) {
  if (!config.disk.on) return;

  // `room`: only how large it is and how much is used, for the profile.
  app.get('/disk', { preHandler: requireDevice }, async (req) => {
    const me = req.session!.userId, room = (req.query as { room?: string }).room === '1';
    const head = (await pool.query('SELECT kid, wrap FROM disk_heads WHERE user_id=$1', [me])).rows[0] ?? null;
    const { rows } = room ? { rows: [] } : await pool.query('SELECT id, file, size, meta, v, at FROM disk_items WHERE user_id=$1 ORDER BY at, id', [me]);
    return {
      head, used: (await diskBytes(me)).mine, limit: req.session!.fresh ? Math.min(NEW_BYTES, config.disk.perUser) : config.disk.perUser, fileMax: config.maxAttachmentBytes, itemsMax: config.disk.items,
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
   * Files of chats, put on the Disk by the account's devices. Each names the chat's upload (`src`); whoever knows that
   * id can download it anyway. An upload with an end of its own (view once, a chat with disappearing messages, a
   * story) is refused, whatever the device says, and so is a file of a Disk. `dir` is the folder, made when it is not
   * there. The answer says for each: in, had (it is or was on the Disk), no, wait (not uploaded whole yet), full.
   */
  app.post('/disk/attachments', { preHandler: requireDevice }, async (req, reply) => {
    const { dir, items } = z.object({
      dir: z.object({ id: UUID, meta: SEALED }),
      items: z.array(z.object({ tag: TAG, src: UUID, id: UUID, file: UUID, meta: SEALED })).min(1).max(CHAT_ITEMS),
    }).parse(req.body);
    const me = req.session!.userId;
    if (!(await pool.query('SELECT 1 FROM disk_heads WHERE user_id=$1', [me])).rowCount) return reply.code(409).send({ error: 'There is no Disk to put this on.' });
    if (!(await take(`disk-chat:${me}`, CHAT_REQUESTS_AN_HOUR, 3_600_000))) return reply.code(429).send({ error: 'too many requests, try again later' });
    const perUser = req.session!.fresh ? Math.min(NEW_BYTES, config.disk.perUser) : config.disk.perUser;
    const states: ChatState[] = [];
    // The room is looked at and taken in one step per account, as for every upload; one file at a time.
    for (const i of items) states.push(await locked(`disk-room:${me}`, () => fromChat(me, perUser, dir, i), 60_000));
    // The device that asked is told too: its own Disk window did not do this.
    if (states.includes('in')) void tell(me, '').catch(() => {});
    return { states };
  });

  /**
   * Files that were deleted from a chat for everybody go from the Disk too, unless the person gave one another name
   * or place there (then its row has a later version). The mark is written also where there is no row yet: another
   * device may be about to put the file there.
   */
  app.post('/disk/attachments/drop', { preHandler: requireDevice }, async (req, reply) => {
    const { tags } = z.object({ tags: z.array(TAG).min(1).max(500) }).parse(req.body);
    const me = req.session!.userId;
    if (!(await take(`disk-chat:${me}`, CHAT_REQUESTS_AN_HOUR, 3_600_000))) return reply.code(429).send({ error: 'too many requests, try again later' });
    const files = await locked(`disk-room:${me}`, () => tx(async (c) => {
      if (!(await c.query('SELECT 1 FROM disk_heads WHERE user_id=$1', [me])).rowCount) return [];
      await c.query('INSERT INTO disk_tags (user_id, tag) SELECT $1, t FROM unnest($2::text[]) AS t ON CONFLICT DO NOTHING', [me, tags]);
      await fewerMarks(c, me);
      return (await c.query('DELETE FROM disk_items i USING disk_tags t WHERE t.user_id=$1 AND t.tag = ANY($2::text[]) AND i.id=t.item AND i.user_id=$1 AND i.v=1 RETURNING i.file', [me, tags])).rows.map((r) => r.file as string);
    }), 60_000);
    for (const f of files) if ((await readMeta(f))?.owner === me) await removeAttachment(f);
    if (files.length) void tell(me, '').catch(() => {});
    return { ok: true, deleted: files.length };
  });

  /**
   * Rows that a device wrote while the Disk was closed, sealed again with the Disk's own key by a device that opened
   * it. That is no change by the person: the version stays, and a row that has been changed since is left alone.
   */
  app.post('/disk/attachments/sealed', { preHandler: requireDevice }, async (req) => {
    const { items } = z.object({ items: z.array(z.object({ id: UUID, meta: SEALED })).min(1).max(PACK_ITEMS) }).parse(req.body);
    const r = await pool.query('UPDATE disk_items i SET meta=x.meta FROM unnest($2::uuid[], $3::text[]) AS x(id, meta) WHERE i.id=x.id AND i.user_id=$1 AND i.v=1', [req.session!.userId, items.map((i) => i.id), items.map((i) => i.meta)]);
    return { ok: true, sealed: r.rowCount };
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
  /**
   * Many small files at once, for the code of a repository (Git): one request in place of three for each file. The
   * body is the length of a list (4 bytes, big end first), the list as JSON, and then the sealed files that the list
   * names a `size` for, one after another. An item without `size` but with `file` is one that was uploaded before, as
   * for PUT /disk/items; one with neither is a folder. The device chooses the uploads' ids, because a row's sealed
   * part names them; they are taken first, all or none, and an id that is anybody's already is refused (claimDisk).
   *
   * `drop` names rows that go in the same step, each in the version the device saw. All rows are written and all
   * dropped, or nothing is: if another device changed one of them meanwhile, the answer is 409.
   */
  app.post('/disk/pack', { preHandler: requireDevice, bodyLimit: PACK_BYTES }, async (req, reply) => {
    const me = req.session!.userId;
    const bad = (code: number, error: string) => reply.code(code).send({ error });
    if (!(req.body instanceof Readable)) return bad(400, 'bad request');
    if ((packing.get(me) ?? 0) >= PACKS_AT_ONCE) return bad(429, 'Too many requests. Please wait a moment and try again.');
    packing.set(me, (packing.get(me) ?? 0) + 1);
    try { return await pack(me, req.session!.deviceId!, req.body, bad); } finally { const n = packing.get(me)! - 1; if (n > 0) packing.set(me, n); else packing.delete(me); }
  });
  const pack = async (me: string, deviceId: string, body: Readable, bad: (code: number, error: string) => unknown) => {
    const b = await bodyOf(body);
    if (!b) return bad(413, 'too large');
    const n = b.length >= 4 ? b.readUInt32BE(0) : 0;
    if (!n || n > PACK_LIST || 4 + n > b.length) return bad(400, 'bad request');
    let json: unknown;
    try { json = JSON.parse(b.toString('utf8', 4, 4 + n)); } catch { return bad(400, 'bad request'); }
    const { items, drop } = PACK.parse(json);
    const fresh = items.filter((i) => i.size !== undefined), total = fresh.reduce((a, i) => a + i.size!, 0);
    const files = items.flatMap((i) => (i.file ? [i.file] : []));
    if (fresh.some((i) => !i.file) || 4 + n + total !== b.length || new Set(files).size !== files.length || new Set([...items, ...drop].map((i) => i.id)).size !== items.length + drop.length) return bad(400, 'bad request');

    /** The uploads this request took, and no others: only these are cleaned up. */
    let claimed: string[] = [];
    let done = false;
    try {
      if (fresh.length) {
        // As for a single upload: the look at the room and the writing down are one step per account.
        const no = await locked(`disk-room:${me}`, async () => {
          const full = await diskRoom(me, total);
          if (full) return { code: 507, error: full };
          if (!(await takeUploadQuota(me, total))) return { code: 429, error: 'daily upload limit reached, try again later' };
          if (!(await claimDisk(me, fresh.map((i) => ({ id: i.file!, size: i.size! }))))) return { code: 409, error: 'exists' };
          claimed = fresh.map((i) => i.file!);
          return null;
        });
        if (no) return bad(no.code, no.error);
        let at = 4 + n;
        for (const i of fresh) {
          if ((await takeUpload(i.file!, Readable.from([b.subarray(at, at + i.size!)]), i.size!)) !== 'ok') return bad(500, 'upload failed');
          at += i.size!;
        }
      }
      const out = await tx(async (c) => {
        await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [me]);
        const rows = drop.length ? (await c.query('SELECT id, v, file FROM disk_items WHERE user_id=$1 AND id = ANY($2::uuid[])', [me, drop.map((d) => d.id)])).rows : [];
        const seen = new Map(rows.map((r) => [r.id as string, r]));
        if (drop.some((d) => seen.get(d.id)?.v !== d.v)) return { code: 409, error: 'This was changed on another device. Look at the list again.' };
        if (items.length && (await c.query('SELECT 1 FROM disk_items WHERE id = ANY($1::uuid[]) LIMIT 1', [items.map((i) => i.id)])).rowCount) return { code: 409, error: 'exists' };
        const had = (await c.query('SELECT count(*)::int AS n FROM disk_items WHERE user_id=$1', [me])).rows[0].n;
        if (items.length && had - drop.length + items.length > config.disk.items) return { code: 400, error: `A Disk holds up to ${config.disk.items} files and folders. Delete some first.` };
        const size = new Map<string, number>();
        if (files.length) {
          const known = (await c.query('SELECT id, size FROM attachments WHERE id = ANY($1::uuid[]) AND owner=$2 AND disk AND deleted_at IS NULL AND cardinality(stores) > 0', [files, me])).rows;
          for (const f of known) size.set(f.id, Number(f.size ?? 0));
          if (files.some((f) => !size.has(f)) || (await c.query('SELECT 1 FROM disk_items WHERE file = ANY($1::uuid[]) LIMIT 1', [files])).rowCount) return { code: 400, error: 'upload the file first' };
        }
        if (drop.length) await c.query('DELETE FROM disk_items WHERE user_id=$1 AND id = ANY($2::uuid[])', [me, drop.map((d) => d.id)]);
        const made = items.length ? (await c.query(
          `INSERT INTO disk_items (id, user_id, file, size, meta) SELECT x.id, $1, x.file, x.size, x.meta
             FROM unnest($2::uuid[], $3::uuid[], $4::bigint[], $5::text[]) AS x(id, file, size, meta) RETURNING id, v, at`,
          [me, items.map((i) => i.id), items.map((i) => i.file ?? null), items.map((i) => (i.file ? size.get(i.file)! : 0)), items.map((i) => i.meta)])).rows : [];
        return { rows: made.map((r) => ({ id: r.id as string, v: r.v as number, at: new Date(r.at).getTime() })), old: rows.flatMap((r) => (r.file ? [r.file as string] : [])) };
      });
      if ('code' in out) return bad(out.code!, out.error!);
      done = true;
      for (const f of out.old!) if ((await readMeta(f))?.owner === me) await removeAttachment(f);
      void tell(me, deviceId).catch(() => {});
      return { rows: out.rows };
    } finally {
      // Nothing of a request that was refused stays behind.
      if (!done) for (const f of claimed) await removeAttachment(f).catch(() => {});
    }
  };
}
