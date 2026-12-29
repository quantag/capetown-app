// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { share } from './newcomer.js';
import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool } from './db.js';
import { AskShape, Want, ONE_PLACE_A_MINUTE, askTarget, givePlaceBack, mayCheck, placeOf, takePlace, targetOf, type Result, type Target } from './probe.js';
import { pushNote } from './push.js';
import { getJson, setJson, tableAll, tableDrop, tablePut, take } from './shared.js';
import { lineMark } from './ssh.js';

/**
 * Alerts of the Monitor tool: sites and servers that a person asked this server to watch around the clock, also while
 * their app is closed. Off until the person turns it on for one site or server, and the app says what that means:
 * from then on its address is kept HERE (probe_watches), readable for whoever runs this server, until they turn it off.
 * Everything else of the Monitor stays on the person's devices.
 *
 * What is done for a watched address is what probe.ts does for a press, by the same rules for addresses and ports,
 * every five minutes: one GET to a web site, or a look at the greeting of an SSH server. Never a sign-in: no password
 * and no key ever comes here. When it stops answering, or answers again, or its certificate is about to end, the
 * person's devices get a push that names the site.
 *
 * So that this is no way to load somebody's site, and no source of false alarms:
 *  - few per account (WATCHES), and only for accounts that may use the checks at all; a suspended account's are skipped;
 *  - several people who watch the same address share one request (the answer is kept for a minute), and all watches
 *    together keep within the budget per target address of probe.ts;
 *  - a watch that no device of the person has looked at for 90 days ends by itself, so that nothing is asked for ever
 *    on behalf of somebody who is gone;
 *  - "down" needs two bad answers a minute apart, "up again" two good ones;
 *  - when the fault is probably here (this server's network), nobody is told until that passes, for a quarter of an
 *    hour at most. Where places outside are named (CHECK_ANCHORS) they decide: the fault is here if none of them
 *    answers. Otherwise it is judged by how many of the different places watched fail at the same moment; places,
 *    not checks, so that one dead server with many names, or one account with a list of dead addresses, is one;
 *  - a new or changed watch counts among the different places an account may check in a day, as a press does, so
 *    that changing a watch again and again is no way around that limit;
 *  - few alerts per account in an hour.
 * The rows are claimed in the database, so several API nodes share the work and none is done twice.
 */
const EVERY_S = 300, AGAIN_S = 60, SWEEP_MS = 20_000, CLAIM = 20, AT_ONCE = 5;
export const WATCHES = 10, WATCHES_ADMIN = 30;
const IDLE_DAYS = 90, DOWN_AFTER = 2, UP_AFTER = 2;
const CERT_DAYS = [14, 3] as const;
const ALERTS_PER_HOUR = 12, MIN = 60_000;
/** The own-fault guard: of at least this many different places asked in three minutes, more than this share bad. */
const GUARD_MIN = 10, GUARD_SHARE = 0.5, GUARD_MS = 3 * MIN;
/** A held alarm is sent after this many more bad answers anyway, a minute apart each: a guard that never lets go would hide the very outage the person wants to hear of. */
export const HOLD_MAX = 15;

const Id = z.string().uuid();
const Body = AskShape;

/** Why a result is bad for the person, as a short word for the app; null when it is fine. As lib/monitor/check.ts judges. */
export function badness(r: Result, api?: Want | null): string | null {
  if (!r.up) return r.why ?? 'unreachable';
  // An API is fine with the one status the person named, or else with any 2xx: a sign-in page is no healthy service.
  if (api ? (api.status !== undefined ? r.status !== api.status : !(r.status !== undefined && r.status >= 200 && r.status < 300)) : r.status !== undefined && r.status >= 400 && r.status !== 401 && r.status !== 403) return `status ${r.status ?? 0}`;
  if (r.cert && !r.cert.ok) return 'cert';
  if (r.match === false) return `answer ${r.miss ?? 'value'}`;
  if (api?.ms !== undefined && (r.ms ?? 0) > api.ms) return 'slow';
  return null;
}

export interface Row { down: boolean; fails: number; oks: number; told: boolean; cert_told: number | null }
export interface Step extends Row { nextS: number; alert?: 'down' | 'up'; cert?: number; since?: boolean }
/**
 * What one answer does to a watch. `suspect`: the fault is probably ours at this moment; then nothing becomes
 * "down", until it has failed for a quarter of an hour. Certificate: told once two weeks before its end and once three days before.
 */
export function step(w: Row, bad: string | null, certDays: number | null, suspect: boolean): Step {
  const s: Step = { down: w.down, fails: w.fails, oks: w.oks, told: w.told, cert_told: w.cert_told, nextS: EVERY_S };
  if (bad) {
    s.oks = 0; s.fails = Math.min(w.fails + 1, 1000);
    if (!w.down) {
      s.nextS = AGAIN_S;
      if (s.fails >= DOWN_AFTER && (!suspect || s.fails >= DOWN_AFTER + HOLD_MAX)) { s.down = true; s.told = true; s.alert = 'down'; s.since = true; s.nextS = EVERY_S; }
    }
  } else {
    s.fails = 0; s.oks = Math.min(w.oks + 1, 1000);
    if (w.down) {
      s.nextS = AGAIN_S;
      if (s.oks >= UP_AFTER) { s.down = false; s.since = true; s.nextS = EVERY_S; if (w.told) s.alert = 'up'; s.told = false; }
    }
    if (certDays !== null) {
      const level = CERT_DAYS.filter((d) => certDays <= d).at(-1) ?? null;
      if (level === null) s.cert_told = null;
      else if (w.cert_told === null || level < w.cert_told) { s.cert_told = level; s.cert = Math.max(0, certDays); }
    }
  }
  return s;
}

const keyOf = (t: Target) => createHash('sha256').update(t.web ? `web ${t.web.secure ? 's' : 'p'} ${t.web.hostHeader} ${t.web.path} ${t.want?.text !== undefined || t.want?.path !== undefined ? JSON.stringify([t.want.text, t.want.path, t.want.equals]) : ''}` : `ssh ${t.host} ${t.port}`).digest('base64url').slice(0, 32);
/** What a row asks for. An API row always has a `want`, empty when nothing but the status is looked at. */
const rowWant = (r: { kind: string; want?: unknown }): Want | null => { if (r.kind !== 'api') return null; const w = Want.safeParse(r.want ?? {}); return w.success ? w.data : {}; };
const rowTarget = (r: { kind: string; url: string | null; host: string; port: number; want?: unknown }): Target | string =>
  targetOf(r.kind === 'web' ? { kind: 'web', url: r.url ?? '' } : r.kind === 'api' ? { kind: 'api', url: r.url ?? '', want: rowWant(r) ?? {} } : { kind: 'ssh', host: r.host, port: r.port });

/** Does a place outside answer at all: a connection, nothing sent. */
const reaches = (a: { host: string; port: number }) => new Promise<boolean>((done) => {
  const so = connect({ host: a.host, port: a.port });
  const end = (ok: boolean) => { so.destroy(); done(ok); };
  so.setTimeout(4000, () => end(false)); so.once('connect', () => end(true)); so.once('error', () => end(false));
});
/**
 * Is the fault probably ours. Asked only when a watch is about to be called "down". With places outside named, they
 * are asked (once in half a minute for all watches together); without, by the share of the different places that
 * failed in the last minutes. A place is the address a request went to, so many names on one server count once.
 */
async function ownFault(): Promise<boolean> {
  if (config.checkAnchors.length) {
    const had = await getJson<{ ok: boolean }>('probe:anchors').catch(() => null);
    if (had) return !had.ok;
    const ok = (await Promise.all(config.checkAnchors.map(reaches))).some(Boolean);
    await setJson('probe:anchors', { ok }, 30_000).catch(() => {});
    return !ok;
  }
  const all = await tableAll<{ p: string; at: number; bad: boolean }>('probe-guard').catch(() => []);
  const now = all.filter((x) => x.at > Date.now() - GUARD_MS);
  for (const x of all) if (x.at <= Date.now() - GUARD_MS) await tableDrop('probe-guard', x.p).catch(() => {});
  return now.length >= GUARD_MIN && now.filter((x) => x.bad).length / now.length > GUARD_SHARE;
}

/** One watch, once. */
async function checkOne(w: any, log: FastifyInstance['log']): Promise<void> {
  const later = (s: number) => pool.query(`UPDATE probe_watches SET next_at = now() + make_interval(secs => $3) WHERE user_id=$1 AND id=$2`, [w.user_id, w.id, s]);
  if (w.idle) { await pool.query('DELETE FROM probe_watches WHERE user_id=$1 AND id=$2', [w.user_id, w.id]); return; }
  const { admin, ok } = await mayCheck(w.user_id);
  const t = rowTarget(w);
  if (w.suspended || !ok || typeof t === 'string') return;
  // What another watch of the same address learned in the last minute is good for this one too.
  const key = `probe:w:${keyOf(t)}`;
  const had = admin ? null : await getJson<{ r: Result; dest: string | null }>(key).catch(() => null);
  let r = had?.r ?? null, dest = had?.dest ?? null;
  if (!r) {
    const at = await placeOf(t, admin);
    if ('why' in at) {
      // Our own list of addresses is not ready: that says nothing about the site.
      if (at.why === 'not-yet') { await later(AGAIN_S); return; }
      r = { up: false, why: at.why };
    } else {
      if (!(await take(`probe:a:${at.dest}`, ONE_PLACE_A_MINUTE, MIN))) { await later(AGAIN_S); return; }
      r = await askTarget(t, at.dest);
      if (!r) { await later(AGAIN_S); return; }
      dest = at.dest;
    }
    if (!admin) await setJson(key, { r, dest }, MIN).catch(() => {});
  }
  // Once a day for each watcher, also for one who got the answer that another watch of the same address fetched.
  if (dest && !w.lined) {
    await pool.query('INSERT INTO probe_lines (user_id, target) VALUES ($1,$2)', [w.user_id, lineMark(dest, t.port)]);
    await pool.query('UPDATE probe_watches SET lined_on = current_date WHERE user_id=$1 AND id=$2', [w.user_id, w.id]);
  }
  const bad = badness(r, rowWant(w)), certDays = r.cert?.ok ? Math.floor((r.cert.until - Date.now() / 1000) / 86400) : null;
  const place = dest ?? `name ${t.host}`;
  if (!config.checkAnchors.length) await tablePut('probe-guard', place, { p: place, at: Date.now(), bad: !!bad }, GUARD_MS).catch(() => {});
  const suspect = !!bad && !w.down && w.fails + 1 >= DOWN_AFTER && await ownFault();
  const s = step(w, bad, certDays, suspect);
  if (suspect && !s.down) log.warn('a monitor alert is held: the fault may be this server\'s own connection');
  await pool.query(
    `UPDATE probe_watches SET fails=$3, oks=$4, down=$5, told=$6, cert_told=$7, why=$8, status=$9, ms=$10, cert_until=$11, checked_at=now(),
            since = CASE WHEN $12 THEN now() ELSE since END, next_at = now() + make_interval(secs => $13)
      WHERE user_id=$1 AND id=$2`,
    [w.user_id, w.id, s.fails, s.oks, s.down, s.told, s.cert_told, bad, r.status ?? null, r.ms ?? null, r.cert ? new Date(r.cert.until * 1000) : null, !!s.since, s.nextS]);
  const what = s.alert ?? (s.cert !== undefined ? 'cert' : null);
  if (!what) return;
  if (!(await take(`probe:alerts:${w.user_id}`, ALERTS_PER_HOUR, 60 * MIN))) { log.warn({ user: w.user_id }, 'monitor alert not sent: too many in an hour'); return; }
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1 AND cert IS NOT NULL AND revoked_at IS NULL', [w.user_id]);
  const name = t.web ? t.web.hostHeader : t.port === 22 ? t.host : `${t.host}:${t.port}`;
  await Promise.all(rows.map((d) => pushNote(d.id, { t: 'site', h: name, s: what, ...(what === 'cert' ? { n: s.cert } : {}) },
    what === 'down' ? 'Monitor: one of your sites or servers does not answer.' : what === 'up' ? 'Monitor: it answers again.' : 'Monitor: a certificate of one of your sites ends soon.').catch(() => {})));
}

/** Takes the watches whose time has come, each by one node only, and checks them. Gives how many. */
export async function sweep(log: FastifyInstance['log']): Promise<number> {
  const { rows } = await pool.query(
    `UPDATE probe_watches w SET next_at = now() + make_interval(secs => $2)
      WHERE (w.user_id, w.id) IN (SELECT user_id, id FROM probe_watches WHERE next_at <= now() ORDER BY next_at LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING w.*, w.lined_on = current_date AS lined, w.touched_at < now() - make_interval(days => $3) AS idle,
                (SELECT COALESCE(u.suspended_until > now(), false) FROM users u WHERE u.id = w.user_id) AS suspended`,
    [CLAIM, EVERY_S, IDLE_DAYS]);
  const todo = [...rows];
  const one = async () => { for (let w = todo.shift(); w; w = todo.shift()) await checkOne(w, log).catch((e) => log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'a monitor watch failed')); };
  await Promise.all(Array.from({ length: AT_ONCE }, one));
  return rows.length;
}

const shown = (r: any) => ({ id: r.id, kind: r.kind, ...(r.kind === 'web' ? { url: r.url } : r.kind === 'api' ? { url: r.url, want: rowWant(r) ?? {} } : { host: r.host, port: r.port }), down: r.down, since: r.since ? Math.floor(new Date(r.since).getTime() / 1000) : null, why: r.why ?? null, checkedAt: r.checked_at ? Math.floor(new Date(r.checked_at).getTime() / 1000) : null });

export async function watches(app: FastifyInstance) {
  if (config.checks === 'off') return;
  let busy = false;
  setInterval(() => { if (busy) return; busy = true; (async () => { while ((await sweep(app.log)) >= CLAIM); })().catch(() => {}).finally(() => { busy = false; }); }, SWEEP_MS).unref();

  /** The person's watches, as this server has them. Asking is also the sign that somebody still wants them. */
  app.get('/probe/watches', { preHandler: requireDevice }, async (req, reply) => {
    const { rows } = await pool.query(`UPDATE probe_watches SET touched_at = now() WHERE user_id=$1 RETURNING *`, [req.session!.userId]);
    reply.header('cache-control', 'no-store');
    return { max: (await mayCheck(req.session!.userId)).admin ? WATCHES_ADMIN : WATCHES, watches: rows.map(shown) };
  });

  app.put('/probe/watches/:id', { preHandler: requireDevice }, async (req, reply) => {
    const userId = req.session!.userId, id = Id.parse((req.params as { id: string }).id), ask = Body.parse(req.body);
    const { admin, ok } = await mayCheck(userId);
    if (!ok) return reply.code(403).send({ error: 'On this server the Monitor is for its administrators.', code: 'admins' });
    const t = targetOf(ask);
    if (typeof t === 'string') return reply.code(400).send({ error: t });
    if (!(await take(`probe:wset:${userId}`, 60, 60 * MIN))) return reply.code(429).send({ error: 'Too many changes in a short time. Please wait a while.' });
    // Said at once, not by an alert a minute later.
    const at = await placeOf(t, admin);
    if ('why' in at && at.why !== 'name' && at.why !== 'not-yet') return reply.code(400).send({ error: at.why === 'own' ? 'This site is on the server that GateCape itself runs on. There only the front page of a site can be watched.' : 'This address is not on the internet, so GateCape cannot watch it.', code: at.why });
    const url = ask.kind === 'ssh' ? null : ask.url, want = ask.kind === 'api' ? JSON.stringify(ask.want ?? {}) : null;
    const c = await pool.connect();
    let taken = false;
    try {
      await c.query('BEGIN');
      // One at a time per account, so that two requests together cannot pass the count.
      await c.query('SELECT pg_advisory_xact_lock(740119, hashtext($1))', [userId]);
      const had = (await c.query('SELECT kind, url, host, port, want FROM probe_watches WHERE user_id=$1 AND id=$2', [userId, id])).rows[0];
      if (!had && (await c.query('SELECT count(*)::int AS n FROM probe_watches WHERE user_id=$1', [userId])).rows[0].n >= (admin ? WATCHES_ADMIN : share(req.session!.fresh, WATCHES))) {
        await c.query('ROLLBACK');
        return reply.code(409).send({ error: `GateCape watches ${admin ? WATCHES_ADMIN : WATCHES} sites and servers at most for one account.`, code: 'full' });
      }
      const there = had && had.kind === ask.kind && had.url === url && had.host === t.host && had.port === t.port;
      const same = there && (had.want ? JSON.stringify(rowWant(had)) : null) === want;
      // A new address to ask: one of the day's places, as with a press in the app.
      if (!there && !(await takePlace(userId, admin))) {
        await c.query('ROLLBACK');
        return reply.code(429).send({ error: 'Too many different sites and servers in one day. Please try again tomorrow.' });
      }
      taken = !there;
      if (same) await c.query('UPDATE probe_watches SET touched_at = now() WHERE user_id=$1 AND id=$2', [userId, id]);
      else await c.query(
        `INSERT INTO probe_watches (user_id, id, kind, url, host, port, want) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (user_id, id) DO UPDATE SET kind=$3, url=$4, host=$5, port=$6, want=$7, touched_at=now(), next_at=now(), fails=0, oks=0, down=false, told=false, cert_told=NULL, since=NULL, why=NULL, status=NULL, ms=NULL, cert_until=NULL, checked_at=NULL, lined_on=NULL`,
        [userId, id, ask.kind, url, t.host, t.port, want]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); if (taken) await givePlaceBack(userId).catch(() => {}); throw e; } finally { c.release(); }
    return { ok: true };
  });

  app.delete('/probe/watches/:id', { preHandler: requireDevice }, async (req) => {
    const id = Id.parse((req.params as { id: string }).id);
    const r = await pool.query('DELETE FROM probe_watches WHERE user_id=$1 AND id=$2', [req.session!.userId, id]);
    return { ok: true, was: r.rowCount! > 0 };
  });
}
