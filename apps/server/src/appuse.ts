// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { dropStars } from './favorites.js';
import { logAction, NAME_SQL, staff } from './mod.js';
import { APPS } from './visits.js';

/**
 * App use: which games and tools an account opens, when and for how long. The administrator reads it by name (Analytics,
 * People, and the Admin app), to see what is used and what has to get better.
 *
 * Only with APP_USE=1 (config.ts), and never of an account that switched it off in Settings (App Use), where everybody also
 * sees their own list. The switch lives here and is obeyed here, whatever an app sends; switching off deletes what was kept
 * in the same step. The app says nothing about it by itself, by the owner's decision (2026-12-28): the Privacy page does
 * ("Which apps you open"), and has to be live before this is switched on. Of a browser with Global Privacy Control
 * nothing is kept unless its person switched it on.
 *
 * app_use   per account, app and day: how many times, and when last
 * app_opens per account and day, in their order: the app, the start and how long it was in front
 *
 * Times are rounded down to a quarter of an hour and lengths kept in bands. Of apps in which people meet (SEVERAL, and any
 * game played as a challenge) only the day is kept: two accounts with one game, one quarter and one length would say who
 * plays with whom. They are not in app_opens at all, so no gap in the order shows them either.
 *
 * Never: what is done in an app, a text, a file, a search, a chat or a call; an address or a device. And never joined to
 * `visits`, which hold a country and a source: while this is on, visits.ts keeps no visit of somebody with an account.
 */
export const KEEP_DAYS = 90;
/** The form of an app's name; which ones there are is in visits.ts (APPS). */
export const APP_ID = /^[gt]:[a-z][a-z0-9-]{0,23}$/;
/** Apps in which people meet each other. A NEW GAME FOR SEVERAL PEOPLE gets its id here. */
const SEVERAL = new Set(['g:chess', 'g:checkers', 'g:reversi', 'g:salvo', 'g:buggies', 'g:ahoy', 'g:bomber', 'g:volley', 'g:preferans', 't:vr']);
export const dayOnly = (app: string): boolean => SEVERAL.has(app);
/** Openings of one account that are listed in a day; more are only added up. */
const OPENS_A_DAY = 300;
const OPENS_MAX = 100_000;
/** The bands of a length: under a minute, 1, 5, 15, 30, 60 minutes and more. */
export const BANDS = 6;

const day = `(now() AT TIME ZONE 'utc')::date`;
const midnight = `date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc'`;
const quarter = `date_bin('15 minutes', now(), '2001-01-01')`;

/** One at a time for an account, so that switching off at the same moment comes before an opening, or after it and deletes it. */
const hold = (c: pg.PoolClient, userId: string) => c.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [userId]);

/** Whether anything about the apps of an account may be kept. `asksNot`: its browser asks not to be tracked. */
export async function useAllowed(c: pg.PoolClient, userId: string, asksNot: boolean): Promise<boolean> {
  const yes = (await c.query('SELECT yes FROM app_use_choice WHERE user_id=$1', [userId])).rows[0]?.yes;
  return yes !== false && !(asksNot && yes !== true);
}

/** One opening. The number it has in the day's list, or null where it is not listed: switched off, an app for several people, a full list. */
export function noteUse(userId: string, app: string, several: boolean, asksNot: boolean): Promise<number | null> {
  return tx(async (c) => {
    if (!APPS.has(app)) return null;
    await hold(c, userId);
    if (!(await useAllowed(c, userId, asksNot))) return null;
    const only = several || dayOnly(app);
    await c.query(
      `INSERT INTO app_use (user_id, app, day, opens, last_at) VALUES ($1, $2, ${day}, 1, ${only ? midnight : quarter})
       ON CONFLICT (user_id, app, day) DO UPDATE SET opens = LEAST(app_use.opens + 1, ${OPENS_MAX}), last_at = GREATEST(app_use.last_at, EXCLUDED.last_at)`, [userId, app]);
    if (only) return null;
    const r = await c.query(
      `INSERT INTO app_opens (user_id, day, n, app, at) SELECT $1, ${day}, coalesce(max(n), 0) + 1, $2, ${quarter} FROM app_opens WHERE user_id=$1 AND day=${day} HAVING coalesce(max(n), 0) < ${OPENS_A_DAY} RETURNING n`, [userId, app]);
    return r.rowCount ? Number(r.rows[0].n) : null;
  });
}

/** What an account chose in Settings: on, off, or null while it chose nothing. */
const choiceOf = async (userId: string): Promise<boolean | null> => (await pool.query('SELECT yes FROM app_use_choice WHERE user_id=$1', [userId])).rows[0]?.yes ?? null;

async function choose(userId: string, yes: boolean): Promise<void> {
  await tx(async (c) => {
    await hold(c, userId);
    await c.query('INSERT INTO app_use_choice (user_id, yes, day) VALUES ($1, $2, current_date) ON CONFLICT (user_id) DO UPDATE SET yes = $2, day = current_date', [userId, yes]);
    if (yes) return;
    await c.query('DELETE FROM app_opens WHERE user_id=$1', [userId]);
    await c.query('DELETE FROM app_use WHERE user_id=$1', [userId]);
    await dropStars(c, userId);
  });
}

export async function tidyUse(): Promise<void> {
  await pool.query('DELETE FROM app_use WHERE day < current_date - $1::int', [KEEP_DAYS]);
  await pool.query('DELETE FROM app_opens WHERE day < current_date - $1::int', [KEEP_DAYS]);
}

/** The first look of an admin on a day goes into the staff log. */
export async function logUseLook(admin: string): Promise<void> {
  const seen = await pool.query(`SELECT 1 FROM mod_log WHERE actor=$1 AND action='app-use-viewed' AND at >= date_trunc('day', now()) LIMIT 1`, [admin]);
  if (!seen.rowCount) await tx((c) => logAction(c, admin, 'app-use-viewed', null));
}

/** One account's days, the newest first: the openings in their order, and the apps of which only the day is kept. The same for its owner and for the admin. */
async function daysOf(userId: string, days: number) {
  const opens = (await pool.query(`SELECT day::text AS day, app, at, long FROM app_opens WHERE user_id=$1 AND day > ${day} - $2::int ORDER BY day DESC, n DESC LIMIT 2000`, [userId, days])).rows;
  const sums = (await pool.query(`SELECT day::text AS day, app, opens FROM app_use WHERE user_id=$1 AND day > ${day} - $2::int ORDER BY day DESC, opens DESC, app LIMIT 2000`, [userId, days])).rows;
  const out = new Map<string, { day: string; opens: { app: string; at: string; long: number }[]; sums: { app: string; opens: number }[] }>();
  const of = (d: string) => { let v = out.get(d); if (!v) out.set(d, (v = { day: d, opens: [], sums: [] })); return v; };
  for (const r of sums) of(String(r.day)).sums.push({ app: String(r.app), opens: Number(r.opens) });
  for (const r of opens) of(String(r.day)).opens.push({ app: String(r.app), at: new Date(r.at).toISOString(), long: Number(r.long) });
  return [...out.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}

const Span = z.object({ days: z.coerce.number().int().min(1).max(KEEP_DAYS).default(7) });
const App = z.string().regex(APP_ID);

// Rules for whoever adds to this file (security read, 2026-12-28):
// 1. Nothing is kept about an account that switched it off, and switching off deletes at once.
// 2. Something new that is collected (a screen, a button, a search) is a new line on the Privacy page and a new review.
// 3. For the role admin alone, with a fresh passkey: not for moderators, not for the support account.
export function appUseRoutes(app: FastifyInstance) {
  if (!config.appUse) return;
  // No log line: with its time and address it would tell what the quarter hours and bands leave out.
  const mine = { preHandler: requireDevice, logLevel: 'silent' as const };
  app.get('/me/app-use', mine, async (req, reply) => {
    const id = req.session!.userId;
    reply.header('cache-control', 'no-store');
    return { choice: await choiceOf(id), days: await daysOf(id, KEEP_DAYS) };
  });
  app.get('/me/app-use/choice', mine, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    return { choice: await choiceOf(req.session!.userId) };
  });
  app.put('/me/app-use/choice', mine, async (req, reply) => {
    await choose(req.session!.userId, z.object({ yes: z.boolean() }).parse(req.body).yes);
    return reply.code(204).send();
  });
  // `several` has to be said: versions of the app before 1.251.0 do not, and are refused.
  app.post('/me/app-use', mine, async (req) => {
    const b = z.object({ app: App, several: z.boolean() }).parse(req.body);
    return { n: await noteUse(req.session!.userId, b.app, b.several, req.headers['sec-gpc'] === '1') };
  });
  // How long it is open by now: only ever more, and only for an opening of today or yesterday.
  app.post('/me/app-use/long', mine, async (req, reply) => {
    const b = z.object({ app: App, n: z.number().int().min(1).max(OPENS_A_DAY), long: z.number().int().min(0).max(BANDS - 1) }).parse(req.body);
    await pool.query(
      `UPDATE app_opens SET long = GREATEST(long, $4) WHERE user_id=$1 AND app=$2 AND n=$3
          AND day = (SELECT max(day) FROM app_opens WHERE user_id=$1 AND app=$2 AND n=$3 AND day >= ${day} - 1)`, [req.session!.userId, b.app, b.n, b.long]);
    return reply.code(204).send();
  });

  const admin = { preHandler: [requireDevice, staff('admin')] };
  // Everybody who opened something, and how many switched it off.
  app.get('/mod/admin/people-use', admin, async (req, reply) => {
    const { days, user } = Span.extend({ user: z.string().uuid().optional() }).parse(req.query);
    reply.header('cache-control', 'no-store');
    await logUseLook(req.session!.userId);
    if (user) return { days: await daysOf(user, days) };
    const off = Number((await pool.query('SELECT count(*) AS n FROM app_use_choice WHERE NOT yes')).rows[0].n);
    const { rows } = await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, u.username, sum(a.opens)::int AS opens, count(DISTINCT a.day)::int AS here, max(a.day)::text AS last,
              (SELECT array_agg(x.app ORDER BY x.n DESC, x.app) FROM (SELECT app, sum(opens) AS n FROM app_use WHERE user_id = u.id AND day > ${day} - $1::int GROUP BY app ORDER BY 2 DESC, 1 LIMIT 3) x) AS top
         FROM app_use a JOIN users u ON u.id = a.user_id WHERE a.day > ${day} - $1::int
        GROUP BY u.id ORDER BY max(a.day) DESC, sum(a.opens) DESC, u.id LIMIT 500`, [days]);
    return {
      off,
      people: rows.map((r) => ({ id: String(r.id), name: String(r.name), username: r.username ? String(r.username) : null, opens: Number(r.opens), here: Number(r.here), last: String(r.last), top: (r.top ?? []).map(String) })),
    };
  });
}
