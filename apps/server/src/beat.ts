// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { share } from './newcomer.js';
import type { FastifyInstance } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool } from './db.js';
import { isOwnAddress, mayCheck } from './probe.js';
import { pushNote } from './push.js';
import { count, getJson, giveBack, setJson, take } from './shared.js';
import { plain, publicAddress } from './ssh.js';

/**
 * Servers that report by themselves, for the Monitor's alerts where this server cannot look in: a machine behind a
 * VPN or a firewall. The person turns it on for one server in the Monitor and gets an address with a secret in it;
 * a line in that machine's cron calls the address every minute. When the calls stop for five minutes, the person's
 * devices are told, and told again when they come back.
 *
 * Nothing goes out from here for this, and nothing is learned about the machine but that it called:
 *  - the call is a GET (or POST) to /beat/<token> with no account. No body is read and nothing of the request is
 *    kept: not the caller's address, not a header. The row holds the time of the last call;
 *  - the token is 32 random bytes. Only its hash is kept, so the address is shown once, to the device that asked;
 *    a new one replaces it. Who holds it can say "alive" and nothing else;
 *  - the label the person gave the server is kept here, so that an alert can name it; the app says so;
 *  - an unknown token answers 404, so that a wrong line fails loudly under `curl -f`. Unknown tokens are counted per
 *    caller address before the database is asked;
 *  - few per account, and only for accounts that may use the Monitor's checks; few alerts in an hour, together with
 *    the watches (watch.ts);
 *  - silence can be this server's own fault. No alarm is sent while this node itself took no request from outside
 *    (a caller that is neither this machine, a private network nor another node of ours) for two minutes, or, where places outside are named (CHECK_ANCHORS), while none of them answers; and the time
 *    this node was not running does not count as silence. Such a hold ends by itself after a quarter of an hour;
 *  - a row ends with the switch, the entry, the account, or when no device of the person asked for it for 90 days.
 * The request log names /beat/ addresses without the token (app.ts).
 */
export const BEATS = 10, BEATS_ADMIN = 30;
const SILENT_S = 300, HOLD_S = 900, SWEEP_MS = 30_000, CLAIM = 50, IDLE_DAYS = 90;
const MIN = 60_000, ALERTS_PER_HOUR = 12;
/** One call per token is counted in this time; more are answered and change nothing. */
const ONE_TOKEN_MS = 20_000;
/** Calls with a token that is none, from one address in ten minutes, before it is refused without a lookup. */
const MISSES = 30, MISS_MS = 10 * MIN;
const QUIET_MS = 2 * MIN;

const Id = z.string().uuid();
const Body = z.object({ name: z.string().max(60).regex(/^[^\x00-\x1f\x7f]*$/), fresh: z.boolean().optional() });
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const hashOf = (token: string) => createHash('sha256').update(`beat ${token}`).digest('base64url');

const started = Date.now();
/** When this node last took a request from outside (any route). Its own, by its nature: it is about this node's line. */
let heard = 0;
/** Only a caller from outside counts: not this machine, not a private network, not another node of ours, which could all go on asking while the line to the world is down. */
export const heardFrom = (ip: string): void => { const a = plain(ip.split('%')[0]!.replace(/^::ffff:(?=\d+\.)/i, '')); if (publicAddress(a) && !isOwnAddress(a)) heard = Date.now(); };

const reaches = (a: { host: string; port: number }) => new Promise<boolean>((done) => {
  const so = connect({ host: a.host, port: a.port });
  const end = (ok: boolean) => { so.destroy(); done(ok); };
  so.setTimeout(4000, () => end(false)); so.once('connect', () => end(true)); so.once('error', () => end(false));
});
/** Is the silence probably ours: nothing reaches this node, or this node reaches nothing. */
async function ownFault(): Promise<boolean> {
  if (config.checkAnchors.length) {
    const had = await getJson<{ ok: boolean }>('probe:anchors').catch(() => null);
    if (had) return !had.ok;
    const ok = (await Promise.all(config.checkAnchors.map(reaches))).some(Boolean);
    await setJson('probe:anchors', { ok }, 30_000).catch(() => {});
    return !ok;
  }
  return Date.now() - heard > QUIET_MS;
}

async function tell(userId: string, name: string, what: 'down' | 'up', log: FastifyInstance['log']): Promise<void> {
  const { ok } = await mayCheck(userId);
  if (!ok) return;
  const { rows: u } = await pool.query('SELECT COALESCE(suspended_until > now(), false) AS s FROM users WHERE id=$1', [userId]);
  if (!u[0] || u[0].s) return;
  if (!(await take(`probe:alerts:${userId}`, ALERTS_PER_HOUR, 60 * MIN))) { log.warn({ user: userId }, 'monitor alert not sent: too many in an hour'); return; }
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1 AND cert IS NOT NULL AND revoked_at IS NULL', [userId]);
  await Promise.all(rows.map((d) => pushNote(d.id, { t: 'beat', l: name, s: what },
    what === 'down' ? 'Monitor: one of your servers stopped reporting.' : 'Monitor: a server reports again.').catch(() => {})));
}

/**
 * Finds the servers that fell silent and tells their people. The time this node was not running is no silence.
 * `ours`: for a test, in place of the look at this node's own line.
 */
export async function sweep(log: FastifyInstance['log'], ours?: boolean): Promise<number> {
  await pool.query('DELETE FROM probe_beats WHERE touched_at < now() - make_interval(days => $1)', [IDLE_DAYS]);
  // In a test the node has only just started, and the times are moved by hand.
  const since = new Date(ours === undefined ? started : 0);
  const due = await pool.query(
    `SELECT user_id, id, GREATEST(last_at, $2::timestamptz) < now() - make_interval(secs => $3) AS long
       FROM probe_beats WHERE NOT down AND last_at IS NOT NULL AND GREATEST(last_at, $2::timestamptz) < now() - make_interval(secs => $1) LIMIT $4`,
    [SILENT_S, since, SILENT_S + HOLD_S, CLAIM]);
  if (!due.rows.length) return 0;
  const hold = ours ?? await ownFault();
  let told = 0;
  for (const d of due.rows) {
    if (hold && !d.long) continue;
    // Claimed by one node: only the one that turns it to "down" tells.
    const got = await pool.query(
      `UPDATE probe_beats SET down = true, since = now() WHERE user_id=$1 AND id=$2 AND NOT down AND GREATEST(last_at, $4::timestamptz) < now() - make_interval(secs => $3) RETURNING name`,
      [d.user_id, d.id, SILENT_S, since]);
    if (!got.rows[0]) continue;
    told++;
    await tell(d.user_id, got.rows[0].name, 'down', log).catch(() => {});
  }
  if (hold && told < due.rows.length) log.warn({ held: due.rows.length - told }, 'monitor alerts held: servers stopped reporting, but the fault may be this server\'s own connection');
  return told;
}

const shown = (r: any) => ({ id: r.id, name: r.name, lastAt: r.last_at ? Math.floor(new Date(r.last_at).getTime() / 1000) : null, down: r.down, since: r.since ? Math.floor(new Date(r.since).getTime() / 1000) : null });

export async function beats(app: FastifyInstance) {
  if (config.checks === 'off') return;
  let busy = false;
  setInterval(() => { if (busy) return; busy = true; sweep(app.log).catch(() => {}).finally(() => { busy = false; }); }, SWEEP_MS).unref();

  app.get('/probe/beats', { preHandler: requireDevice }, async (req, reply) => {
    const { rows } = await pool.query('UPDATE probe_beats SET touched_at = now() WHERE user_id=$1 RETURNING *', [req.session!.userId]);
    reply.header('cache-control', 'no-store');
    return { max: (await mayCheck(req.session!.userId)).admin ? BEATS_ADMIN : BEATS, silentS: SILENT_S, beats: rows.map(shown) };
  });

  /** Turns it on for one entry, or renames it. The address is in the answer only when it was just made (`fresh`, or the first time). */
  app.put('/probe/beats/:id', { preHandler: requireDevice }, async (req, reply) => {
    const userId = req.session!.userId, id = Id.parse((req.params as { id: string }).id), ask = Body.parse(req.body);
    const { admin, ok } = await mayCheck(userId);
    if (!ok) return reply.code(403).send({ error: 'On this server the Monitor is for its administrators.', code: 'admins' });
    if (!(await take(`probe:bset:${userId}`, 30, 60 * MIN))) return reply.code(429).send({ error: 'Too many changes in a short time. Please wait a while.' });
    reply.header('cache-control', 'no-store');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(740120, hashtext($1))', [userId]);
      const had = (await c.query('SELECT 1 FROM probe_beats WHERE user_id=$1 AND id=$2', [userId, id])).rows[0];
      if (had && !ask.fresh) {
        await c.query('UPDATE probe_beats SET name=$3, touched_at=now() WHERE user_id=$1 AND id=$2', [userId, id, ask.name]);
        await c.query('COMMIT');
        return { ok: true };
      }
      if (!had && (await c.query('SELECT count(*)::int AS n FROM probe_beats WHERE user_id=$1', [userId])).rows[0].n >= (admin ? BEATS_ADMIN : share(req.session!.fresh, BEATS))) {
        await c.query('ROLLBACK');
        return reply.code(409).send({ error: `GateCape takes reports of ${admin ? BEATS_ADMIN : BEATS} servers at most for one account.`, code: 'full' });
      }
      const token = randomBytes(32).toString('base64url');
      await c.query(
        `INSERT INTO probe_beats (user_id, id, token, name) VALUES ($1,$2,$3,$4)
         ON CONFLICT (user_id, id) DO UPDATE SET token=$3, name=$4, touched_at=now(), last_at=NULL, down=false, since=NULL`,
        [userId, id, hashOf(token), ask.name]);
      await c.query('COMMIT');
      return { ok: true, url: `${config.publicUrl.replace(/\/$/, '')}/beat/${token}` };
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  });

  app.delete('/probe/beats/:id', { preHandler: requireDevice }, async (req) => {
    const id = Id.parse((req.params as { id: string }).id);
    const r = await pool.query('DELETE FROM probe_beats WHERE user_id=$1 AND id=$2', [req.session!.userId, id]);
    return { ok: true, was: r.rowCount! > 0 };
  });

  // The call of a server. In a part of its own, where no body is read whatever it says it is.
  await app.register(async (open) => {
    open.removeAllContentTypeParsers();
    open.addContentTypeParser('*', (_req, payload, done) => { payload.resume(); done(null); });
    const call = async (req: any, reply: any) => {
      reply.header('cache-control', 'no-store');
      const ip = callerAddress(req.ip), token = String((req.params as { token: string }).token ?? '');
      if ((await count(`beat:miss:${ip}`, MISS_MS, 0)).n >= MISSES) return reply.code(429).send();
      const miss = async () => { await count(`beat:miss:${ip}`, MISS_MS); return reply.code(404).send(); };
      if (!TOKEN.test(token)) return miss();
      const hash = hashOf(token);
      // More often than it is counted: answered as well, so that a cron line never fails for being eager.
      if (!(await take(`beat:t:${hash}`, 1, ONE_TOKEN_MS))) return reply.code(204).send();
      const { rows } = await pool.query(
        `UPDATE probe_beats b SET last_at = now(), down = false, since = CASE WHEN b.down THEN now() ELSE b.since END
           FROM (SELECT user_id, id, down FROM probe_beats WHERE token=$1 FOR UPDATE) was
          WHERE b.user_id = was.user_id AND b.id = was.id RETURNING b.user_id, b.name, was.down AS was_down`, [hash]);
      // Not counted as a call of that token: the next try of it must be a miss again, not an answer.
      if (!rows[0]) { await giveBack(`beat:t:${hash}`).catch(() => {}); return miss(); }
      if (rows[0].was_down) void tell(rows[0].user_id, rows[0].name, 'up', req.log).catch(() => {});
      return reply.code(204).send();
    };
    open.route({ method: ['GET', 'POST'], url: '/beat/:token', bodyLimit: 1024, handler: call });
    // A line with something behind the token: a miss from here, so that the server's own "route not found" line
    // never writes the address into the log.
    open.route({ method: ['GET', 'POST', 'PUT', 'DELETE', 'HEAD', 'PATCH'], url: '/beat/*', bodyLimit: 1024, handler: async (req: any, reply: any) => { const ip = callerAddress(req.ip); if ((await count(`beat:miss:${ip}`, MISS_MS, 0)).n < MISSES) await count(`beat:miss:${ip}`, MISS_MS); return reply.code(404).send(); } });
  });
}
