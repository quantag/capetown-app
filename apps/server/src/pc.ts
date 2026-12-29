// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { createHmac } from 'node:crypto';
import { request } from 'node:http';
import type { Socket } from 'node:net';
import { sessionFromToken, requireDevice } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool } from './db.js';
import { listen } from './hub.js';
import { takeLine, type LineLimits } from './lines.js';
import { activeRole } from './mod.js';

/**
 * "PC" in Apps, Development: a small Linux machine of one's own on this server. This file only asks whether somebody may,
 * and passes a terminal's bytes on. The machines, what guards them and every limit on them are in a service of their own
 * (deploy/pc, door.mjs), which the API reaches through one socket file and nothing else: the API cannot run anything on
 * this server. It names a machine by a keyed hash of the account's id, so that service never learns whose it is.
 *
 * Unlike the rest of GateCape a machine is not end-to-end encrypted: what is typed passes through here in the clear and
 * the files lie on this server. The app says so before the first start; nothing here is ever logged but that a machine
 * was started, by which account and when (pc_starts, 14 days, for complaints about what came from this server's address).
 *
 *  - PC=off|admin. Open to every account only after what README.md, "PC", names for that is built;
 *  - on an approved device only, looked at again every minute; signing out, a suspension or the end of the role ends the
 *    line, and sweep() stops the machine itself and erases those of deleted accounts.
 */
const AUTH_MS = 10_000, CHECK_MS = 60_000, FIRST_FRAME_MAX = 1024, HIGH = 1024 * 1024, WAITING_PER_ADDRESS = 10, LINES = 8;
const STARTS: LineLimits = { minute: 20, day: 400, places: 1 };
export const machineOf = (userId: string): string => createHmac('sha256', config.pc.key).update(`pc ${userId}`).digest('hex');

/** Asks the door. A refusal it has a word for comes back as that word. */
export class PcNo extends Error { constructor(readonly word: string) { super(word); } }
function ask<T>(method: 'GET' | 'POST' | 'DELETE', path: string): Promise<T> {
  return new Promise((yes, no) => {
    const r = request({ socketPath: config.pc.door, method, path, timeout: 40_000 }, (a) => {
      let s = ''; a.setEncoding('utf8'); a.on('data', (b: string) => { s += b; if (s.length > 1e6) a.destroy(new Error('too long')); }); a.on('error', no);
      a.on('end', () => { try { const j = JSON.parse(s); if (a.statusCode === 200) yes(j); else no(new PcNo(String(j.no ?? 'error'))); } catch { no(new PcNo('error')); } });
    });
    r.on('timeout', () => r.destroy(new PcNo('away'))); r.on('error', (e) => no(e instanceof PcNo ? e : new PcNo('away'))); r.end();
  });
}
/** A terminal in a machine, or its files (SFTP): the raw stream, in frames (door.mjs). */
function far(id: string, what: string): Promise<Socket> {
  return new Promise((yes, no) => {
    const r = request({ socketPath: config.pc.door, path: `/pc/${id}/${what}`, headers: { connection: 'Upgrade', upgrade: 'pc' }, timeout: 20_000 });
    r.on('upgrade', (_a, socket, head) => { socket.setTimeout(0); if (head.length) socket.unshift(head); yes(socket as Socket); });
    r.on('response', (a) => { let s = ''; a.setEncoding('utf8'); a.on('data', (b: string) => { if (s.length < 1000) s += b; }); a.on('end', () => { try { no(new PcNo(String(JSON.parse(s).no))); } catch { no(new PcNo('error')); } }); });
    r.on('timeout', () => r.destroy(new PcNo('away'))); r.on('error', (e) => no(e instanceof PcNo ? e : new PcNo('away'))); r.end();
  });
}
export function frame(kind: 0 | 1, b: Buffer): Buffer { const h = Buffer.alloc(5); h[0] = kind; h.writeUInt32BE(b.length, 1); return Buffer.concat([h, b]); }
/** Takes whole frames out of what arrived; what is left over waits for more. Null: not frames. */
export function frames(had: Buffer): { out: [number, Buffer][]; rest: Buffer } | null {
  const out: [number, Buffer][] = [];
  while (had.length >= 5) {
    const len = had.readUInt32BE(1);
    if (had[0]! > 1 || len > 1024 * 1024) return null;
    if (had.length < 5 + len) break;
    out.push([had[0]!, had.subarray(5, 5 + len)]); had = had.subarray(5 + len);
  }
  return { out, rest: had };
}
const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;

/** Whether this account may have a machine now. */
const may = async (userId: string): Promise<boolean> => config.pc.who === 'admin' && (await activeRole(userId)) === 'admin';

/**
 * Every minute: machines of accounts that are gone are erased, and those of accounts that may not have one any more
 * (suspended, no admin now) are stopped. A machine that this database does not know is only stopped, never erased here:
 * after a restored copy of the database that would delete people's things. Unused ones go by the service's own rule.
 */
export async function sweepPcs(): Promise<number> {
  // While the service is not there nothing of it runs; only what waits to be erased counts as overdue.
  const there = await ask<Record<string, boolean>>('GET', '/list').catch((e) => { if (e instanceof PcNo && e.word === 'away') return null; throw e; });
  if (!there) return Number((await pool.query('SELECT count(*)::int AS n FROM pcs WHERE user_id IS NULL')).rows[0].n);
  const { rows } = await pool.query<{ id: string; user_id: string | null; suspended: boolean }>('SELECT p.id, p.user_id, COALESCE(u.suspended_until > now(), false) AS suspended FROM pcs p LEFT JOIN users u ON u.id=p.user_id');
  let left = 0;
  const known = new Map(rows.map((r) => [r.id, r]));
  for (const r of rows) {
    if (!(r.id in there)) { if (!r.user_id) await pool.query('DELETE FROM pcs WHERE id=$1', [r.id]); continue; }
    if (r.user_id) continue;
    try { await ask('DELETE', `/pc/${r.id}`); await pool.query('DELETE FROM pcs WHERE id=$1', [r.id]); } catch { left++; }
  }
  for (const [id, on] of Object.entries(there)) {
    if (!on) continue;
    const r = known.get(id);
    if (r && !r.user_id) continue;
    if (!r || r.suspended || !(await may(r.user_id!))) await ask('POST', `/pc/${id}/stop`).catch(() => { left++; });
  }
  return left;
}

const open = new Map<string, number>(), waiting = new Map<string, number>();
const bump = (m: Map<string, number>, k: string, d: number) => { const n = (m.get(k) ?? 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };

export async function pc(app: FastifyInstance) {
  if (config.pc.who === 'off') return;

  const mine = async (req: { session?: { userId: string } }) => { const u = req.session!.userId; if (!(await may(u))) throw Object.assign(new Error('Only for administrators.'), { statusCode: 403 }); return machineOf(u); };
  const said = (e: unknown) => { if (e instanceof PcNo) return { no: e.word }; throw e; };
  app.get('/pc/state', { preHandler: requireDevice }, async (req) => { const id = await mine(req); return ask<object>('GET', `/pc/${id}`).catch(said); });
  app.post('/pc/stop', { preHandler: requireDevice }, async (req) => { const id = await mine(req); return ask<object>('POST', `/pc/${id}/stop`).catch(said); });
  app.delete('/pc', { preHandler: requireDevice }, async (req) => {
    const id = await mine(req);
    const r = await ask<object>('DELETE', `/pc/${id}`).catch(said);
    if (!('no' in r)) await pool.query('DELETE FROM pcs WHERE id=$1', [id]);
    return r;
  });

  app.get('/pc', { websocket: true }, (socket, req) => {
    const ip = callerAddress(req.ip);
    let there: Socket | null = null, files = false, unlisten: (() => void) | null = null, held = '', begun = false, ended = false, counted = true, check: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => end('timeout'), AUTH_MS);
    /** Ends the line, not the machine; `why` is a word the app has a sentence for. */
    const end = (why: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer); clearInterval(check);
      if (counted) { counted = false; bump(waiting, ip, -1); }
      if (held) bump(open, held, -1);
      try { unlisten?.(); } catch { /* nothing to undo */ }
      there?.destroy();
      try { socket.close(4000, why); } catch { try { socket.terminate(); } catch { /* gone */ } }
    };
    bump(waiting, ip, 1);
    socket.on('error', () => end('protocol'));
    socket.on('close', () => end('closed'));
    if ((waiting.get(ip) ?? 0) > WAITING_PER_ADDRESS) return end('many');

    const begin = async (raw: Buffer) => {
      let m: { token?: unknown; files?: unknown; n?: unknown; cols?: unknown; rows?: unknown };
      try { m = JSON.parse(raw.toString('utf8')); } catch { return end('protocol'); }
      if (typeof m !== 'object' || m === null) return end('protocol');
      const { token, n, cols, rows } = m;
      if (typeof token !== 'string' || token.length < 16 || token.length > 256) return end('unauthorized');
      const allowed = async () => {
        const s = await sessionFromToken(token);
        if (!s?.deviceId || s.bare || s.linked || s.suspended) return null;
        const { rows: d } = await pool.query('SELECT cert IS NOT NULL AS ok FROM devices WHERE id=$1', [s.deviceId]);
        return d[0]?.ok && (await may(s.userId)) ? { userId: s.userId, deviceId: s.deviceId } : null;
      };
      const s = await allowed();
      if (!s) return end('unauthorized');
      files = m.files === true;
      if (!files && (!whole(n, 1, 99) || !whole(cols, 2, 500) || !whole(rows, 2, 300))) return end('protocol');
      if (ended) return;
      if ((open.get(s.userId) ?? 0) >= LINES) return end('many');
      held = s.userId; bump(open, held, 1);
      if (await takeLine('pc', [[s.userId, STARTS]], 'pc')) return end('many');
      if (ended) return;
      if (counted) { counted = false; bump(waiting, ip, -1); }
      clearTimeout(timer);
      unlisten = listen(s.deviceId, (e) => { if (e.t === 'revoked' || e.t === 'suspended') end('unauthorized'); });
      check = setInterval(() => { allowed().then((ok) => { if (!ok) end('unauthorized'); }).catch(() => { /* asked again in a minute */ }); }, CHECK_MS);

      const id = machineOf(s.userId);
      const before = await ask<{ is: string }>('GET', `/pc/${id}`);
      // The first start is made in the window of PC, which says what the server can read.
      if (files && before.is === 'none') return end('none');
      // Written down before it exists, so that no machine is ever left that nobody can name.
      await pool.query('INSERT INTO pcs (id, user_id) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET user_id=$2', [id, s.userId]);
      if (before.is !== 'on') {
        await ask('POST', `/pc/${id}/start?staff=1`);
        await pool.query('INSERT INTO pc_starts (user_id) VALUES ($1)', [s.userId]);
      }
      if (ended) return;
      const f = await far(id, files ? 'files' : `terminal?n=${n}&cols=${cols}&rows=${rows}`);
      f.on('error', () => end('closed'));
      if (ended) return void f.destroy();
      there = f;
      socket.send('{"t":"open"}');
      let had: Buffer = Buffer.alloc(0), why = 'closed';
      f.on('close', () => end(why));
      f.on('data', (b: Buffer) => {
        const got = frames(had.length ? Buffer.concat([had, b]) : b);
        if (!got) return end('error');
        had = got.rest;
        for (const [kind, x] of got.out) {
          if (kind === 1) { try { why = String(JSON.parse(x.toString('utf8')).end).slice(0, 20); } catch { /* the usual word */ } continue; }
          socket.send(x, () => { if (f.isPaused() && socket.bufferedAmount < HIGH / 2) f.resume(); });
        }
        if (socket.bufferedAmount > HIGH) f.pause();
      });
      f.on('drain', () => socket.resume());
    };

    socket.on('message', (raw: unknown, isBinary: boolean) => {
      if (ended) return;
      const b = Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as ArrayBuffer);
      if (!begun) {
        begun = true;
        if (isBinary || b.length > FIRST_FRAME_MAX) return end('protocol');
        begin(b).catch((e) => { if (e instanceof PcNo) return end(e.word); req.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'pc line failed'); end('error'); });
        return;
      }
      if (!there) return; // sizes and keys before the terminal is there are of no use
      if (isBinary) { if (!there.write(frame(0, b))) socket.pause(); return; }
      if (files) return end('protocol');
      let m: { cols?: unknown; rows?: unknown } | null = null;
      try { m = b.length > 200 ? null : JSON.parse(b.toString('utf8')); } catch { /* below */ }
      if (!m || !whole(m.cols, 2, 500) || !whole(m.rows, 2, 300)) return end('protocol');
      there.write(frame(1, Buffer.from(JSON.stringify({ cols: m.cols, rows: m.rows }))));
    });
  });
}
