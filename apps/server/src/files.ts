// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, link, mkdir, readdir, readFile, rename, stat, statfs, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { config } from './config.js';
import { pool, sharedSecret } from './db.js';
import { nodeId } from './node.js';
import { tableAll, tablePut, take } from './shared.js';

/**
 * Uploaded files (always ciphertext) on one server or on several.
 *
 * What a file is (whose, until when, kept or not) is a row in the database, the same for every API node. The bytes
 * are in the folder of a "store": the nodes of one server share one folder and one store name (FILE_STORE, "main"
 * unless set); another server is another store. The row lists the stores that hold the bytes.
 *
 *  - An upload lands in the store of the node that took it.
 *  - Every store copies what it lacks from a store that has it, a few seconds later (`sync`), so each server ends up
 *    with every file and any one of them can be lost. A download that arrives before the copy fetches the file
 *    first. Where the other stores are is configuration, never something a node is told at run time: NODE_PEERS
 *    lists them ("store=http://address:port", with commas), and NODE_URL says that this node is one of several.
 *    The shared store (shared.ts) only tells which of them is up right now. Without NODE_URL, as on a single
 *    server, nothing of this exists: no copying, and no address for it.
 *  - Deleting marks the row; each store then removes its bytes (the store that took the request at once, the
 *    others within seconds, or within the hour when they do not know of each other), and the row goes when no store has them. Nothing is deleted because a row is
 *    MISSING: after a database was brought back from a copy, files are found again by the small "<id>.meta" file
 *    beside each one, which is still written for exactly this.
 *
 * Between stores a file is fetched with a link signed by a key all nodes share (table node_secrets), good for a
 * minute, at an address of its own (/node/blob). It gives out ciphertext only, as the download links do. What a
 * store takes from another is bounded: never more than the file's size as the row has it, or than an upload may be.
 */
/** `disk`: a file of the owner's Disk (disk.ts). Like a kept one it has no time of its own, and it has its own limit. */
export interface AttachmentMeta { owner: string; exp?: number; keep?: boolean; disk?: boolean; size?: number }

export const STORE = (process.env.FILE_STORE || 'main').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'main';
const UUID = z.string().uuid();
const dir = () => config.attachmentsDir;
export const blobPath = (id: string) => join(dir(), id);
const metaPath = (id: string) => join(dir(), `${id}.meta`);
const gone = (p: string) => unlink(p).catch(() => {});

// ---------- what a file is ----------
interface Row { owner: string; exp: Date | null; keep: boolean; disk: boolean; size: string | null; stores: string[]; deleted: boolean }
const rowOf = async (id: string): Promise<Row | null> =>
  (await pool.query('SELECT owner, exp, keep, disk, size, stores, deleted_at IS NOT NULL AS deleted FROM attachments WHERE id=$1', [id])).rows[0] ?? null;
const metaOf = (r: Row): AttachmentMeta => ({ owner: r.owner, ...(r.exp ? { exp: r.exp.getTime() } : {}), ...(r.keep ? { keep: true } : {}), ...(r.disk ? { disk: true } : {}), ...(r.size !== null ? { size: Number(r.size) } : {}) });

/** A file from before the table, or one whose row a restored database does not have: taken from its ".meta" file. */
async function adopt(id: string): Promise<AttachmentMeta | null> {
  let meta: AttachmentMeta, at: Date;
  try {
    meta = JSON.parse(await readFile(metaPath(id), 'utf8'));
    at = (await stat(metaPath(id))).mtime;
  } catch { return null; }
  if (!meta || !UUID.safeParse(meta.owner).success) return null;
  const blob = await stat(blobPath(id)).catch(() => null);
  // A file whose owner is no account any more is nobody's: it enters as deleted, and the sweep removes it.
  await pool.query(
    `INSERT INTO attachments (id, owner, exp, keep, size, created_at, stores, disk, deleted_at)
     VALUES ($1,$2,to_timestamp($3::double precision / 1000),$4,$5,$6,$7,$8, CASE WHEN EXISTS (SELECT 1 FROM users WHERE id=$2) THEN NULL ELSE now() END)
     ON CONFLICT (id) DO NOTHING`,
    [id, meta.owner, typeof meta.exp === 'number' ? meta.exp : null, meta.keep === true, typeof meta.size === 'number' ? meta.size : blob?.size ?? null, at, blob ? [STORE] : [], meta.disk === true]);
  const r = await rowOf(id);
  return r && !r.deleted ? metaOf(r) : null;
}

export async function readMeta(id: string): Promise<AttachmentMeta | null> {
  if (!UUID.safeParse(id).success) return null;
  const r = await rowOf(id);
  if (r) return r.deleted ? null : metaOf(r);
  return adopt(id);
}

export async function writeMeta(id: string, meta: AttachmentMeta): Promise<void> {
  await pool.query('INSERT INTO attachments (id, owner, exp, keep, size, disk) VALUES ($1,$2,to_timestamp($3::double precision / 1000),$4,$5,$6)',
    [id, meta.owner, meta.exp ?? null, meta.keep === true, meta.size ?? null, meta.disk === true]);
  await mkdir(dir(), { recursive: true });
  await writeFile(metaPath(id), JSON.stringify(meta), { flag: 'wx' }).catch(() => {});
}

/**
 * Takes ids that a device chose for its own uploads (POST /disk/pack). All of them or none: an id that any row has,
 * a deleted one too, or that any file in the folder bears (one from before the table), is somebody's, and then nothing
 * is written and false is the answer. Only what was taken here may be cleaned up by the caller afterwards.
 */
export async function claimDisk(owner: string, files: { id: string; size: number }[]): Promise<boolean> {
  for (const f of files) for (const p of [blobPath(f.id), `${blobPath(f.id)}.part`, metaPath(f.id)]) if (await stat(p).catch((e) => { if (e?.code === 'ENOENT') return null; throw e; })) return false;
  try {
    await pool.query('INSERT INTO attachments (id, owner, exp, keep, size, disk) SELECT x.id, $1, NULL, false, x.size, true FROM unnest($2::uuid[], $3::bigint[]) AS x(id, size)', [owner, files.map((f) => f.id), files.map((f) => f.size)]);
  } catch (e: any) { if (e?.code === '23505') return false; throw e; }
  await mkdir(dir(), { recursive: true });
  for (const f of files) await writeFile(metaPath(f.id), JSON.stringify({ owner, disk: true, size: f.size } satisfies AttachmentMeta), { flag: 'wx' }).catch(() => {});
  return true;
}

/** The bytes are complete in this store. `size`: how many, written down where the row does not say yet. */
export async function stored(id: string, size?: number): Promise<void> {
  await pool.query('UPDATE attachments SET stores = array_append(stores, $2), size = COALESCE(size, $3) WHERE id=$1 AND NOT ($2 = ANY(stores))', [id, STORE, size ?? null]);
}

const unlinkLocal = (id: string) => Promise.all([blobPath(id), `${blobPath(id)}.part`, metaPath(id)].map(gone));

export async function removeAttachment(id: string): Promise<void> {
  await pool.query('UPDATE attachments SET deleted_at = COALESCE(deleted_at, now()), stores = array_remove(stores, $2) WHERE id=$1', [id, STORE]);
  await unlinkLocal(id);
}

/** Everything an account uploaded goes with the account. */
export async function removeFilesOf(userId: string): Promise<void> {
  await adoptAll();
  const { rows } = await pool.query('SELECT id FROM attachments WHERE owner=$1 AND deleted_at IS NULL', [userId]);
  for (const r of rows) await removeAttachment(r.id);
}

/** Bytes of kept files (Saved Messages): this account's and everyone's. */
export async function keptBytes(userId: string): Promise<{ mine: number; all: number }> {
  const r = (await pool.query(
    `SELECT COALESCE(sum(size) FILTER (WHERE owner=$1), 0) AS mine, COALESCE(sum(size), 0) AS total FROM attachments WHERE keep AND deleted_at IS NULL`, [userId])).rows[0];
  return { mine: Number(r.mine), all: Number(r.total) };
}

/** Bytes of Disk files: this account's and everyone's. A file whose upload was only announced counts already. */
export async function diskBytes(userId: string): Promise<{ mine: number; all: number }> {
  const r = (await pool.query(
    `SELECT COALESCE(sum(size) FILTER (WHERE owner=$1), 0) AS mine, COALESCE(sum(size), 0) AS total FROM attachments WHERE disk AND deleted_at IS NULL`, [userId])).rows[0];
  return { mine: Number(r.mine), all: Number(r.total) };
}

/** Rows for the files in this folder that have none (see adopt). Every node does it at its start. */
export async function adoptAll(): Promise<number> {
  const ids = (await readdir(dir()).catch(() => [] as string[])).filter((f) => f.endsWith('.meta')).map((f) => f.slice(0, -5)).filter((id) => UUID.safeParse(id).success);
  let n = 0;
  for (let i = 0; i < ids.length; i += 1000) {
    const part = ids.slice(i, i + 1000);
    const known = new Set((await pool.query('SELECT id FROM attachments WHERE id = ANY($1::uuid[])', [part])).rows.map((r) => r.id as string));
    for (const id of part) if (!known.has(id) && (await adopt(id))) n++;
  }
  return n;
}

// ---------- the bytes ----------
/** Takes an upload into this store. Not if there is one already, or it is not what the link said. */
export async function takeUpload(id: string, body: Readable, size: number): Promise<'ok' | 'exists' | 'failed'> {
  if (config.away) return 'failed';
  await mkdir(dir(), { recursive: true });
  const final = blobPath(id);
  const r = await rowOf(id);
  // A file that was deleted meanwhile takes no bytes any more, however long its upload link still runs.
  if (r?.deleted) return 'failed';
  if ((await stat(final).catch(() => null)) || r?.stores.length) return 'exists';
  const tmp = `${final}.part`;
  try {
    await pipeline(body, createWriteStream(tmp, { flags: 'wx' }));
    if ((await stat(tmp)).size !== size) throw new Error('size mismatch');
    await rename(tmp, final);
  } catch {
    await gone(tmp);
    return 'failed';
  }
  await stored(id, size);
  return 'ok';
}

/**
 * The bytes of one upload under the id of another one as well (a file of a chat that goes on somebody's Disk). Bytes
 * never change once they are there, so both names point at the same ones on the disk (a hard link), and they go when
 * the last name goes. Where the file system cannot do that they are copied. `to` was taken with claimDisk.
 */
export async function sameBytes(from: string, to: string, size: number): Promise<boolean> {
  if (config.away) return false;
  if (!(await stat(blobPath(from)).catch(() => null)) && !(several && (await pull(from)))) return false;
  if ((await stat(blobPath(from)).catch(() => null))?.size !== size) return false;
  const tmp = `${blobPath(to)}.part`;
  try {
    await link(blobPath(from), blobPath(to)).catch(async (e) => {
      if (e?.code === 'ENOENT' || e?.code === 'EEXIST') throw e;
      await copyFile(blobPath(from), tmp);
      if ((await stat(tmp)).size !== size) throw new Error('size mismatch');
      await rename(tmp, blobPath(to));
    });
  } catch { await gone(tmp); return false; }
  await stored(to, size);
  return true;
}

/** The file for a download: from this store, or fetched from another one first. Null: there is no such file. */
export async function openBlob(id: string): Promise<{ size: number; stream: Readable } | null> {
  const r = await rowOf(id);
  const meta = r ? (r.deleted ? null : metaOf(r)) : await adopt(id);
  if (!meta || (meta.exp && meta.exp < Date.now())) return null;
  let st = await stat(blobPath(id)).catch(() => null);
  if (!st && several && r?.stores.some((s) => s !== STORE) && (await pull(id))) st = await stat(blobPath(id)).catch(() => null);
  if (st) return { size: st.size, stream: createReadStream(blobPath(id)) };
  // No copy could be made here (this server is short of room): passed on from the store that has it, and not kept.
  return r && several && !(await roomFor(Number(r.size ?? 0))) ? await passOn(id) : null;
}

// ---------- between stores ----------
/** This node is one of several servers' nodes (NODE_URL is where the others reach it). */
const several = !!process.env.NODE_URL;
interface Peer { store: string; url: string }
interface Beat { node: string; store: string; at: number }
const BEAT_MS = 45_000;
/** The other stores, from this node's own configuration: "store=http://address:port", with commas. */
function configured(): Peer[] {
  const out: Peer[] = [];
  for (const part of (process.env.NODE_PEERS || '').split(',')) {
    const m = /^\s*([A-Za-z0-9_-]{1,32})=(https?:\/\/[^\s,]+?)\/*\s*$/.exec(part);
    if (m && m[1] !== STORE) out.push({ store: m[1]!, url: m[2]! });
  }
  return out;
}
let linkKey: Buffer | null = null;
const key = async () => (linkKey ??= await sharedSecret('node-link', () => randomBytes(32)));
const sign = (k: Buffer, id: string, exp: number) => createHmac('sha256', k).update(`node blob:${id}:${exp}`).digest();

/** The configured stores that said lately that they are up. Should the shared store not answer: all of them. */
async function upNow(): Promise<Peer[]> {
  const all = configured();
  if (!all.length) return all;
  const now = Date.now();
  const beats = await tableAll<Beat>('file-stores').catch(() => null);
  if (!beats) return all;
  const up = new Set(beats.filter((b) => now - b.at < BEAT_MS).map((b) => b.store));
  return all.filter((p) => up.has(p.store));
}

/**
 * Room this server keeps free: copies of files must not fill the disk of a machine that has other work too. On such a
 * server it is a tenth of the disk if that is more. Uploads go to the first server only (NODE_AWAY).
 */
async function roomFor(size: number): Promise<boolean> {
  const d = await statfs(dir()).catch(() => null);
  if (!d) return !config.away;
  const floor = Math.max(Number(process.env.FILE_FREE_BYTES || 5 * 1024 ** 3), config.away ? (d.blocks * d.bsize) / 10 : 0);
  return d.bavail * d.bsize - size >= floor;
}
/** Asks another store for a file. Null when it does not have it, or has something of another size than the row says. */
async function ask(p: Peer, id: string, known: number | null): Promise<{ size: number; body: Readable } | null> {
  const exp = Math.floor(Date.now() / 1000) + 60;
  const res = await fetch(`${p.url}/node/blob/${id}?exp=${exp}&sig=${sign(await key(), id, exp).toString('base64url')}`, { redirect: 'error', signal: AbortSignal.timeout(10 * 60_000) });
  const size = Number(res.headers.get('content-length')), most = known ?? config.maxAttachmentBytes;
  if (!res.ok || !res.body || !res.headers.has('content-length') || !Number.isInteger(size) || size < 0 || size > most || (known !== null && size !== known)) { await res.body?.cancel(); return null; }
  return { size, body: Readable.fromWeb(res.body as any) };
}
async function passOn(id: string): Promise<{ size: number; stream: Readable } | null> {
  const row = await rowOf(id);
  if (!row || row.deleted) return null;
  for (const p of (await upNow()).filter((x) => row.stores.includes(x.store))) {
    const got = await ask(p, id, row.size === null ? null : Number(row.size)).catch(() => null);
    if (got) return { size: got.size, stream: got.body };
  }
  return null;
}

const pulling = new Map<string, Promise<boolean>>();
/** Copies one file from a store that has it into this one. */
function pull(id: string): Promise<boolean> {
  let run = pulling.get(id);
  if (!run) {
    run = pullNow(id).catch(() => false).finally(() => pulling.delete(id));
    pulling.set(id, run);
  }
  return run;
}
async function pullNow(id: string): Promise<boolean> {
  const row = await rowOf(id);
  if (!row || row.deleted) return false;
  // Never more than the file is, as the row says, or than any upload may be: a store that answers wrongly must not
  // fill this server's disk.
  const known = row.size === null ? null : Number(row.size);
  if (!(await roomFor(known ?? config.maxAttachmentBytes))) return false;
  for (const p of (await upNow()).filter((x) => row.stores.includes(x.store))) {
    const tmp = `${blobPath(id)}.${nodeId.replace(/[^A-Za-z0-9_-]/g, '')}.pull`;
    try {
      const got = await ask(p, id, known);
      if (!got) continue;
      const { size, body } = got;
      await mkdir(dir(), { recursive: true });
      let seen = 0;
      await pipeline(body, async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) { if ((seen += chunk.length) > size) throw new Error('more than announced'); yield chunk; }
      }, createWriteStream(tmp));
      if ((await stat(tmp)).size !== size) throw new Error('size mismatch');
      // Deleted while it was on its way: it must not come back.
      const r = await rowOf(id);
      if (!r || r.deleted) { await gone(tmp); return false; }
      await rename(tmp, blobPath(id));
      await writeFile(metaPath(id), JSON.stringify(metaOf(r))).catch(() => {});
      await stored(id, size);
      return true;
    } catch { await gone(tmp); }
  }
  return false;
}

/** Files that could not be copied a moment ago: left out for a while, so that the ones behind them get their turn. */
const failed = new Map<string, number>();
const FAILED_MS = 10 * 60_000;

/** One round: what the stores that can be reached right now have and this one lacks, oldest first. Returns how many were copied. */
export async function sync(limit = 50): Promise<number> {
  if (!several) return 0;
  const now = Date.now();
  const live = (await upNow()).map((p) => p.store);
  if (!live.length || !(await roomFor(0))) return 0;
  for (const [id, at] of failed) if (now - at > FAILED_MS || failed.size > 5000) failed.delete(id);
  // Only what a reachable store holds: files of a store that is away must not stand in the way of the others.
  const { rows } = await pool.query(
    `SELECT id FROM attachments WHERE deleted_at IS NULL AND stores && $3::text[] AND NOT ($1 = ANY(stores)) AND (exp IS NULL OR exp > now())
        AND NOT (id = ANY($4::uuid[])) ORDER BY created_at LIMIT $2`, [STORE, limit, live, [...failed.keys()]]);
  let n = 0;
  for (const r of rows) { if (await pull(r.id)) n++; else failed.set(r.id, now); }
  return n;
}

/** This store removes the bytes of deleted files it still has. Returns how many could not be removed. */
export async function sweep(leftovers = true): Promise<number> {
  const { rows } = await pool.query('SELECT id FROM attachments WHERE deleted_at IS NOT NULL AND $1 = ANY(stores) LIMIT 5000', [STORE]);
  let left = 0;
  for (const r of rows) {
    await unlinkLocal(r.id);
    if (await stat(blobPath(r.id)).catch(() => null)) { left++; continue; }
    await pool.query('UPDATE attachments SET stores = array_remove(stores, $2) WHERE id=$1', [r.id, STORE]);
  }
  if (!leftovers) return left;
  const names = await readdir(dir()).catch(() => [] as string[]);
  // Uploads and copies that were never finished.
  for (const f of names) {
    if (!f.endsWith('.part') && !f.endsWith('.pull')) continue;
    const st = await stat(join(dir(), f)).catch(() => null);
    if (st && Date.now() - st.mtimeMs > 24 * 3600_000) await gone(join(dir(), f));
  }
  // What is left of deleted files that this store is not listed for (an upload link never used, a copy that
  // stopped halfway): without this their small file would bring them back once the row is gone.
  const ids = names.filter((f) => f.endsWith('.meta')).map((f) => f.slice(0, -5)).filter((id) => UUID.safeParse(id).success);
  for (let i = 0; i < ids.length; i += 1000) {
    const { rows: dead } = await pool.query('SELECT id FROM attachments WHERE deleted_at IS NOT NULL AND id = ANY($1::uuid[])', [ids.slice(i, i + 1000)]);
    for (const r of dead) await unlinkLocal(r.id);
  }
  return left;
}

/**
 * Once among all nodes: files past their time are marked deleted (gone 30 days after upload, or at their own time;
 * kept files and Disk files stay), and rows of deleted files that no store has bytes for go after 35 days. Returns how many are
 * still overdue.
 */
export async function expire(): Promise<number> {
  // A kept file has no time of its own (api.ts gives `exp` only to files that are not kept), and none is taken here.
  await pool.query(`UPDATE attachments SET deleted_at = now() WHERE deleted_at IS NULL AND NOT keep AND NOT disk AND (created_at < now() - interval '30 days' OR exp < now())`);
  // A Disk file that is in nobody's list a day after its upload was announced (the upload broke off, or the app was
  // closed before the list was written) is not a file of the Disk. Nothing that is in a list is ever touched here.
  await pool.query(`UPDATE attachments a SET deleted_at = now() WHERE a.disk AND a.deleted_at IS NULL AND a.created_at < now() - interval '1 day'
                      AND NOT EXISTS (SELECT 1 FROM disk_items i WHERE i.file = a.id)`);
  // The mark of a chat's file that is no longer on a Disk: the file itself has left the chat's storage by then (30 days).
  await pool.query(`DELETE FROM disk_tags t WHERE NOT t.keep AND t.at < now() - interval '70 days' AND NOT EXISTS (SELECT 1 FROM disk_items i WHERE i.id = t.item)`);
  // The row of a deleted file stays for 35 days, longer than any left-over of it can, so that nothing brings it back.
  await pool.query(`DELETE FROM attachments WHERE deleted_at < now() - interval '35 days' AND stores = '{}'`);
  return Number((await pool.query(`SELECT count(*)::int AS n FROM attachments WHERE deleted_at < now() - interval '1 day' AND stores <> '{}'`)).rows[0].n);
}

export function startFiles(log: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void }): void {
  adoptAll().then((n) => { if (n) log.info({ files: n }, 'files without a row were taken into the table'); }, (e) => log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'could not look for files without a row'));
  if (!several) return;
  if (!configured().length) log.warn({}, 'NODE_URL is set but NODE_PEERS names no other store: files are not copied');
  const beat = () => { tablePut('file-stores', nodeId, { node: nodeId, store: STORE, at: Date.now() } satisfies Beat, 10 * 60_000).catch(() => {}); };
  beat();
  setInterval(beat, 15_000).unref();
  // One node of a store at a time looks for what the store lacks.
  setInterval(() => {
    // And removes what was deleted through another server meanwhile, so that it is gone here within seconds too.
    take(`files-sync:${STORE}`, 1, 9_000).then(async (mine) => { if (!mine) return 0; await sweep(false); return sync(); })
      .then((n) => { if (n) log.info({ files: n, store: STORE }, 'files copied from another store'); }, () => {});
  }, 10_000).unref();
}

export function fileRoutes(app: FastifyInstance): void {
  // On a single server this address does not exist.
  if (!several) return;
  /** For the other stores only: the bytes of a file, by a link signed with the nodes' own key. */
  app.get('/node/blob/:id', async (req, reply) => {
    const { id } = z.object({ id: UUID }).parse(req.params);
    const q = z.object({ exp: z.coerce.number().int(), sig: z.string().max(64) }).safeParse(req.query);
    const no = () => reply.code(404).send({ error: 'not found' });
    if (!q.success || !(q.data.exp > Date.now() / 1000) || q.data.exp > Date.now() / 1000 + 120) return no();
    const want = sign(await key(), id, q.data.exp), got = Buffer.from(q.data.sig, 'base64url');
    if (got.length !== want.length || !timingSafeEqual(got, want)) return no();
    const r = await rowOf(id);
    const st = r && !r.deleted ? await stat(blobPath(id)).catch(() => null) : null;
    if (!st) return no();
    return reply.header('content-type', 'application/octet-stream').header('content-length', st.size).header('cache-control', 'no-store').send(createReadStream(blobPath(id)));
  });
}
