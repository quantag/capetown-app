// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool } from './db.js';
import { cleanupState } from './jobs.js';
import { staff } from './mod.js';
import { CODES, type Code } from './monitor-core.js';
import { nodes } from './node.js';
import { getJson, sharedState } from './shared.js';

/**
 * Settings, Backend (admin): how the servers are doing right now. Reading only: nothing here starts, stops or
 * changes anything.
 *
 * - Nodes: every API process that reported itself lately (node.ts): alive or not, since when, version, load,
 *   memory, disk, open connections. One server shows one row; a further node appears by itself.
 * - Database: does it answer and how fast, its version and size, connections in use, and two counts (accounts,
 *   approved devices). Redis: answers or not.
 * - The monitor's last picture (monitor.ts), when its state file can be read from this node: which parts it counts
 *   as working, and since when. Only the parts: never the push addresses the file also holds.
 * - Housekeeping: "ok" or "late", as on /health.
 *
 * Nothing about a person is in the answer: no account, no address of a caller, no content.
 * For an admin with a passkey used in the last minutes, like the other /mod routes; to everybody else the address
 * does not exist.
 */
const within = <T>(ms: number, p: Promise<T>): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('timeout')), ms).unref())]);

export interface DbState { ok: boolean; ms: number; version?: string; size?: number; connections?: number; maxConnections?: number; accounts?: number; devices?: number }

async function database(): Promise<DbState> {
  const t = Date.now();
  try {
    const { rows } = await within(5000, pool.query(
      `SELECT current_setting('server_version') AS version,
              pg_database_size(current_database())::bigint AS size,
              (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS connections,
              current_setting('max_connections')::int AS max,
              (SELECT count(*)::int FROM users) AS accounts,
              (SELECT count(*)::int FROM devices WHERE cert IS NOT NULL AND revoked_at IS NULL) AS devices`));
    const r = rows[0];
    return { ok: true, ms: Date.now() - t, version: String(r.version).split(' ')[0], size: Number(r.size), connections: r.connections, maxConnections: r.max, accounts: r.accounts, devices: r.devices };
  } catch {
    return { ok: false, ms: Date.now() - t };
  }
}

export interface MonitorPart { code: Code; down: boolean; since: number; note?: string }
/** `log`: when parts went down and came back, the newest first. */
export interface MonitorState { at: number; parts: MonitorPart[]; log: { at: number; code: Code; down: boolean }[] }

/** What the monitor last saw: from its file, or from the shared store on a node that has no such file. Null when neither has it. Nothing but the parts. */
export async function monitorPicture(file = join(dirname(config.monitorSealed), 'monitor.json')): Promise<MonitorState | null> {
  try {
    const s = (await readFile(file, 'utf8').then((t) => JSON.parse(t), () => getJson('monitor:picture'))) as { at?: unknown; state?: { parts?: Record<string, { down?: unknown; since?: unknown; note?: unknown }> }; log?: unknown } | null;
    const parts = s?.state?.parts;
    if (!parts || typeof parts !== 'object') return null;
    const out: MonitorPart[] = [];
    for (const code of CODES) {
      const p = parts[code];
      if (!p || typeof p !== 'object') continue;
      out.push({ code, down: p.down === true, since: Number(p.since) || 0, ...(p.down === true && typeof p.note === 'string' ? { note: p.note.slice(0, 120) } : {}) });
    }
    const log = (Array.isArray(s?.log) ? s.log : []).slice(-30).filter((l) => l && CODES.includes(l.code) && Number(l.at) > 0)
      .map((l) => ({ at: Number(l.at), code: l.code as Code, down: l.down === true })).reverse();
    return { at: Number(s?.at) || 0, parts: out, log };
  } catch {
    return null;
  }
}

/**
 * A node's report as the page gets it: these fields, by name. Whatever else node.ts may report one day (an address
 * inside the network, a path, a setting) does not reach the page without being added here on purpose.
 */
const nodeRow = (n: Awaited<ReturnType<typeof nodes>>[number]) => ({
  id: String(n.id), host: String(n.host), pid: Number(n.pid), version: String(n.version ?? ''), since: Number(n.since), at: Number(n.at),
  load1: Number(n.load1), cores: Number(n.cores), memUsed: Number(n.memUsed), memTotal: Number(n.memTotal), rss: Number(n.rss),
  diskFree: Number(n.diskFree), diskTotal: Number(n.diskTotal), sockets: Number(n.sockets), alive: n.alive === true, me: n.me === true,
});

// Rules for whoever adds to this page (audit, 2026-12-27):
// 1. It stays view only. A button that restarts or changes something is a different kind of route: it needs its
//    own review, a line in the staff log and a fresh passkey for each press.
// 2. Nothing is passed through as it comes: fields are picked by name (nodeRow, monitorPicture).
// 3. The few things that can be done to a server are in control.ts, with rules of their own.
/** The copy of the uploaded files on another server, as its program last wrote it down (deploy/mirror). Null when there is none. */
/** `total`: the size of the drive there, `room`: the most the mirror may take of it; 0 where the program has not said. */
export interface MirrorState { at: number; files: number; bytes: number; free: number; total: number; room: number; note: string }
async function mirror(): Promise<MirrorState | null> {
  const r = (await within(5000, pool.query('SELECT at, files, bytes, free, total, room, note FROM file_mirror WHERE id = 1'))).rows[0];
  return r ? { at: new Date(r.at).getTime(), files: Number(r.files), bytes: Number(r.bytes), free: Number(r.free), total: Number(r.total), room: Number(r.room), note: String(r.note).slice(0, 120) } : null;
}
/** How many uploaded files (chats, Disk) are kept and how large they are together. Counted at most once a minute. */
export interface FilesState { count: number; bytes: number }
let counted: { at: number; is: FilesState } | null = null;
async function files(): Promise<FilesState | null> {
  if (counted && Date.now() - counted.at < 60_000) return counted.is;
  const r = (await within(5000, pool.query('SELECT count(*)::bigint AS count, coalesce(sum(size), 0)::bigint AS bytes FROM attachments WHERE deleted_at IS NULL'))).rows[0];
  counted = { at: Date.now(), is: { count: Number(r.count), bytes: Number(r.bytes) } };
  return counted.is;
}
export async function backendPicture() {
  const [list, db, redis, monitor, copy, kept] = await Promise.all([
    nodes().catch(() => []),
    database(),
    sharedState().catch(() => 'down' as const),
    monitorPicture(),
    mirror().catch(() => null),
    files().catch(() => null),
  ]);
  return { at: Date.now(), nodes: list.map(nodeRow), db, redis, monitor, mirror: copy, files: kept, cleanup: cleanupState() };
}
export function backendRoutes(app: FastifyInstance) {
  app.get('/mod/backend', { preHandler: [requireDevice, staff('admin')] }, async (_req, reply) => {
    reply.header('cache-control', 'no-store');
    return backendPicture();
  });
}
