// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { useAllowed } from './appuse.js';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { APPS } from './visits.js';

/**
 * How many accounts have a game or a tool in their Favorites. The page of each app on the information site shows it.
 *
 * An account counts once per app, so the server has to know a star again. A row is the app and a mark, a keyed hash of the
 * account and the app: a copy of the table alone tells nobody whose stars they are. THIS SERVER COULD work it out, because
 * it has the key; it does so only to change or delete an account's stars. So this is something kept about an account:
 * who switched App Use off is not counted, and switching it off, a suspension and deleting the account delete the marks.
 *
 * The public numbers are drawn once a day. A number that moved at the press of a star would show that somebody is there.
 */
const KEY = createHmac('sha256', config.livekit.apiSecret).update('capetown app stars').digest();
/** Which key made a mark: with another secret the old marks can be neither found nor deleted, so they go (tidyStars). */
const KEY_ID = createHmac('sha256', KEY).update('id').digest('hex').slice(0, 12);
const marks = (userId: string, apps: Iterable<string>) => [...apps].map((a) => createHmac('sha256', KEY).update(`${userId} ${a}`).digest());
/** Apps that only the admin has: their number would tell how many administrators there are. */
const ADMINS = new Set(config.pc.who === 'admin' ? ['t:pc'] : []);

/**
 * Deletes an account's stars but those named in `but`. It goes over the apps in the table, not over today's list, so an
 * app that was taken away leaves nothing behind. When an account is deleted: after its row in `users` is gone, in the
 * same transaction, so that no star can follow.
 */
export async function dropStars(c: pg.PoolClient, userId: string, but: ReadonlySet<string> = new Set()): Promise<void> {
  const apps = (await c.query<{ app: string }>('SELECT DISTINCT app FROM app_stars')).rows.map((r) => r.app).filter((a) => !but.has(a));
  if (apps.length) await c.query('DELETE FROM app_stars WHERE mark = ANY($1::bytea[])', [marks(userId, apps)]);
}

/** Marks of another key go, and all of them where App Use is off: nobody has the switch to say no then. */
export async function tidyStars(): Promise<void> { await pool.query('DELETE FROM app_stars WHERE key <> $1 OR NOT $2', [KEY_ID, config.appUse]); }

export async function starsOfToday(): Promise<Record<string, number>> {
  const today = async () => (await pool.query<{ counts: Record<string, number> }>(`SELECT counts FROM app_stars_day WHERE day = (now() AT TIME ZONE 'utc')::date`)).rows[0]?.counts;
  const had = await today();
  if (had) return had;
  // Whoever is first on a day draws the numbers; of two at once, one counts.
  await pool.query(
    `INSERT INTO app_stars_day (day, counts) SELECT (now() AT TIME ZONE 'utc')::date, coalesce(jsonb_object_agg(app, n), '{}') FROM (SELECT app, count(*) AS n FROM app_stars WHERE key = $1 AND app = ANY($2::text[]) GROUP BY app) s ON CONFLICT DO NOTHING`,
    [KEY_ID, [...APPS].filter((a) => !ADMINS.has(a))]);
  await pool.query(`DELETE FROM app_stars_day WHERE day < (now() AT TIME ZONE 'utc')::date`);
  return (await today()) ?? {};
}

const Stars = z.object({ apps: z.array(z.string().max(48)).max(300) });

export function favoritesRoutes(app: FastifyInstance) {
  // Only where people have the switch to say no to it (App Use in Settings).
  if (!config.appUse) return;
  // The app sends all it has, so a lost answer or a second device changes nothing. No log line: it would tell who and when.
  // `kept` false: not counted (a new account, App Use switched off), said without an error; the app asks again at a later start.
  app.put('/me/favorites', { preHandler: requireDevice, logLevel: 'silent' }, async (req, reply) => {
    const id = req.session!.userId, on = new Set(Stars.parse(req.body).apps.filter((a) => APPS.has(a) && !ADMINS.has(a)));
    const kept = !req.session!.fresh && await tx(async (c) => {
      // One at a time for an account, and never after its deletion or suspension.
      if (!(await c.query('SELECT 1 FROM users WHERE id=$1 AND NOT COALESCE(suspended_until > now(), false) FOR NO KEY UPDATE', [id])).rowCount) return false;
      if (!(await useAllowed(c, id, req.headers['sec-gpc'] === '1'))) return false;
      await dropStars(c, id, on);
      if (on.size) await c.query('INSERT INTO app_stars (app, mark, key) SELECT a, m, $3 FROM unnest($1::text[], $2::bytea[]) AS s(a, m) ON CONFLICT DO NOTHING', [[...on], marks(id, on), KEY_ID]);
      return true;
    });
    return reply.header('cache-control', 'no-store').send({ kept });
  });

  // For everybody, with no account: the same answer all day.
  app.get('/favorites', async (_req, reply) => reply.header('cache-control', 'no-store').send({ apps: await starsOfToday() }));
}
