// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { logAction, NAME_SQL, staff } from './mod.js';

/**
 * The Admin app (Apps, Tools, for the admin only): the accounts, the apps, and who uses which app and when.
 * The servers' part of the same window is backend.ts.
 *
 * Two different things live here.
 *
 * 1. What the database holds anyway, read for the admin: the accounts (name, @name, role, joined, last seen, number
 *    of devices), sums over them, and how often each game was played by everybody together (plays.ts).
 *
 * 2. App use, which is collected for this page and for nothing else: an app that is signed in says "this account
 *    opened this game or tool". Kept per account, app and day: how many times, and when last. No content, nothing
 *    of what was done inside, no device. Rows go after KEEP_DAYS. "When last" is kept to the minute (audit,
 *    2026-12-28): two accounts that open the same board for two at the same moment would otherwise show the admin
 *    who plays with whom more exactly than the page needs.
 *    Only with APP_USE=1 (config.ts). Without it nothing is taken or kept, and the page says that it is off.
 *
 * Never in an answer: an email (the name of an account that still is its email is replaced, as everywhere in
 * moderation), an address of a caller, a chat, a contact.
 *
 * For an admin with a passkey used in the last minutes, like the other /mod routes; to everybody else the addresses
 * do not exist. That an admin looked at who uses what goes into the staff log, once a day.
 */
export const KEEP_DAYS = 90;
/** 'g:<game>' or 't:<tool>', as the app's lists name them. The server does not know the list of tools. */
export const APP_ID = /^[gt]:[a-z][a-z0-9-]{0,23}$/;
/** Different apps one account can be noted for in one day: more than there are, far less than a made-up flood. */
const APPS_A_DAY = 150;
const OPENS_MAX = 100_000;
const PEOPLE_MAX = 1000;

const Span = z.object({ days: z.coerce.number().int().min(1).max(KEEP_DAYS).default(7) });
const day = `(now() AT TIME ZONE 'utc')::date`;

/** One opening of an app. False: not noted (the day's list of this account is full). */
export async function noteUse(userId: string, app: string): Promise<boolean> {
  const r = await pool.query(
    `INSERT INTO app_use (user_id, app, day, opens, last_at)
     SELECT $1, $2, ${day}, 1, date_trunc('minute', now())
      WHERE EXISTS (SELECT 1 FROM app_use WHERE user_id=$1 AND app=$2 AND day=${day})
         OR (SELECT count(*) FROM app_use WHERE user_id=$1 AND day=${day}) < ${APPS_A_DAY}
     ON CONFLICT (user_id, app, day) DO UPDATE SET opens = LEAST(app_use.opens + 1, ${OPENS_MAX}), last_at = date_trunc('minute', now())`,
    [userId, app],
  );
  return (r.rowCount ?? 0) > 0;
}

/** The first look of an admin on a day goes into the staff log. */
async function logLook(admin: string): Promise<void> {
  const seen = await pool.query(`SELECT 1 FROM mod_log WHERE actor=$1 AND action='app-use-viewed' AND at >= date_trunc('day', now()) LIMIT 1`, [admin]);
  if (!seen.rowCount) await tx((c) => logAction(c, admin, 'app-use-viewed', null));
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : null);

// Rules for whoever adds to this file (the same as for backend.ts):
// 1. It stays view only. A button that changes an account or a server is a different kind of route.
// 2. Fields are picked by name; a row of `users` is never passed through as it is. No email, ever.
// 3. Something new that is collected about a person gets its own switch and its own review first.
export function adminRoutes(app: FastifyInstance) {
  const admin = { preHandler: [requireDevice, staff('admin')] };

  if (config.appUse) {
    app.post('/me/app-use', { preHandler: requireDevice }, async (req, reply) => {
      const { app: id } = z.object({ app: z.string().regex(APP_ID) }).parse(req.body);
      await noteUse(req.session!.userId, id);
      return reply.code(204).send();
    });
  }

  // Everybody: sums, and one row per account, the one seen last first.
  app.get('/mod/admin/people', admin, async (req, reply) => {
    const { days } = Span.parse(req.query);
    if (config.appUse) await logLook(req.session!.userId);
    const sums = (await pool.query(
      `SELECT count(*)::int AS accounts,
              count(*) FILTER (WHERE u.created_at > now() - interval '7 days')::int AS new7,
              count(*) FILTER (WHERE u.created_at > now() - interval '30 days')::int AS new30,
              count(*) FILTER (WHERE u.suspended_until > now())::int AS suspended,
              count(*) FILTER (WHERE d.seen > now() - interval '1 day')::int AS active1,
              count(*) FILTER (WHERE d.seen > now() - interval '7 days')::int AS active7,
              count(*) FILTER (WHERE d.seen > now() - interval '30 days')::int AS active30,
              coalesce(sum(d.n), 0)::int AS devices
         FROM users u
         LEFT JOIN (SELECT user_id, max(last_seen) AS seen, count(*) AS n FROM devices WHERE cert IS NOT NULL AND revoked_at IS NULL GROUP BY user_id) d ON d.user_id = u.id`)).rows[0];
    const { rows } = await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, u.username, u.role, u.official, u.created_at, (u.suspended_until > now()) AS suspended,
              d.seen, coalesce(d.n, 0)::int AS devices,
              ${config.screenTime ? `(SELECT sum(s.ms)::bigint FROM screen_time s WHERE s.user_id = u.id AND s.day > ${day} - $1::int)` : 'NULL::bigint'} AS ms,
              ${config.appUse ? 'a.opens, a.apps, a.last_at, a.last_app' : 'NULL::int AS opens, NULL::int AS apps, NULL::timestamptz AS last_at, NULL::text AS last_app'}
         FROM users u
         LEFT JOIN (SELECT user_id, max(last_seen) AS seen, count(*) AS n FROM devices WHERE cert IS NOT NULL AND revoked_at IS NULL GROUP BY user_id) d ON d.user_id = u.id
         ${config.appUse ? `LEFT JOIN (SELECT user_id, sum(opens)::int AS opens, count(DISTINCT app)::int AS apps, max(last_at) AS last_at,
                                         (array_agg(app ORDER BY last_at DESC))[1] AS last_app
                                    FROM app_use WHERE day > ${day} - $1::int GROUP BY user_id) a ON a.user_id = u.id` : ''}
        WHERE $1::int > 0
        ORDER BY d.seen DESC NULLS LAST, u.created_at DESC, u.id LIMIT ${PEOPLE_MAX}`,
      [days],
    );
    reply.header('cache-control', 'no-store');
    return {
      at: Date.now(), days, appUse: config.appUse, screenTime: config.screenTime,
      sums: { accounts: sums.accounts, new7: sums.new7, new30: sums.new30, suspended: sums.suspended, active1: sums.active1, active7: sums.active7, active30: sums.active30, devices: sums.devices },
      people: rows.map((r) => ({
        id: String(r.id), name: String(r.name), username: r.username ? String(r.username) : null,
        role: r.role === 'admin' || r.role === 'moderator' ? r.role : 'user', official: r.official === true, suspended: r.suspended === true,
        joined: iso(r.created_at), seen: iso(r.seen), devices: Number(r.devices),
        ms: r.ms === null ? null : Number(r.ms), opens: r.opens === null ? null : Number(r.opens), apps: r.apps === null ? null : Number(r.apps),
        lastAt: iso(r.last_at), lastApp: r.last_app ? String(r.last_app) : null,
      })),
    };
  });

  // Every app that was opened in the span: how often, by how many people, when last. And the games' own counters.
  app.get('/mod/admin/apps', admin, async (req, reply) => {
    const { days } = Span.parse(req.query);
    const plays: Record<string, number> = {};
    for (const r of (await pool.query('SELECT game, n FROM game_plays')).rows) plays[String(r.game)] = Number(r.n);
    const rows = config.appUse
      ? (await pool.query(
        `SELECT app, sum(opens)::int AS opens, count(DISTINCT user_id)::int AS people, max(last_at) AS last_at
           FROM app_use WHERE day > ${day} - $1::int GROUP BY app ORDER BY sum(opens) DESC, app LIMIT 500`, [days])).rows
      : [];
    reply.header('cache-control', 'no-store');
    return { at: Date.now(), days, appUse: config.appUse, plays, apps: rows.map((r) => ({ app: String(r.app), opens: Number(r.opens), people: Number(r.people), lastAt: iso(r.last_at) })) };
  });

  // Who uses what and when: one person's apps, one app's people, or the latest of everybody.
  app.get('/mod/admin/use', admin, async (req, reply) => {
    const { days, user, app: one } = Span.extend({ user: z.string().uuid().optional(), app: z.string().regex(APP_ID).optional() }).parse(req.query);
    reply.header('cache-control', 'no-store');
    if (!config.appUse) return { at: Date.now(), days, appUse: false, rows: [] };
    await logLook(req.session!.userId);
    const { rows } = await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, u.username, a.app, sum(a.opens)::int AS opens, count(*)::int AS days, max(a.last_at) AS last_at
         FROM app_use a JOIN users u ON u.id = a.user_id
        WHERE a.day > ${day} - $1::int AND ($2::uuid IS NULL OR a.user_id = $2) AND ($3::text IS NULL OR a.app = $3)
        GROUP BY u.id, a.app ORDER BY max(a.last_at) DESC, u.id, a.app LIMIT 500`,
      [days, user ?? null, one ?? null],
    );
    return {
      at: Date.now(), days, appUse: true,
      rows: rows.map((r) => ({ id: String(r.id), name: String(r.name), username: r.username ? String(r.username) : null, app: String(r.app), opens: Number(r.opens), days: Number(r.days), lastAt: iso(r.last_at) })),
    };
  });
}
