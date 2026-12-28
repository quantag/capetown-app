// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { logAction, NAME_SQL, staff } from './mod.js';

/**
 * Screen time: how long each account had GateCape open and in use, one number per day.
 *
 * - The app says so on its WebSocket ping (`on`: in front of the person and in use; ws.ts). An app that says
 *   nothing (an older one, a hidden window, a background account) is not counted.
 * - Two devices used at the same moment count once: time is added per account, not per device.
 * - Kept: account, day, milliseconds. Not kept: when in the day, on which device, or what was done.
 * - Only with SCREEN_TIME=1 (config.ts). Without it nothing is counted and the addresses below do not exist.
 * - A person reads their own days, an admin everybody's sums; that an admin looked goes into the staff log. Days go after KEEP_DAYS.
 */
export const KEEP_DAYS = 90;
/** The app pings every 25 s. A device that has been silent for longer than this is not in use any more. */
const SILENT_MS = 40_000;
const DAY_MS = 86_400_000;

interface Use { at: number; devices: Map<string, number> }
const using = new Map<string, Use>();
/** Counted and not yet written: "user day" -> milliseconds. */
let waiting = new Map<string, number>();

/** The person's own date: `tz` is what their device's getTimezoneOffset() says (minutes, UTC minus local). */
export const localDay = (now: number, tz: number): string => new Date(now - tz * 60_000).toISOString().slice(0, 10);
export const goodTz = (v: unknown): number => (Number.isInteger(v) && Math.abs(v as number) <= 14 * 60 ? (v as number) : 0);

/** A device says it is in use (`on`) or has just stopped. Adds the time since the account's last word, if it was in use. */
export function beat(userId: string, deviceId: string, on: boolean, tz: number, now = Date.now()): void {
  let u = using.get(userId);
  if (!u) {
    if (!on) return;
    using.set(userId, (u = { at: now, devices: new Map() }));
  }
  for (const [d, at] of u.devices) if (now - at > SILENT_MS) u.devices.delete(d);
  if (u.devices.size && now > u.at) {
    const key = `${userId} ${localDay(now, tz)}`;
    waiting.set(key, (waiting.get(key) ?? 0) + Math.min(now - u.at, SILENT_MS));
    writeSoon?.();
  }
  u.at = now;
  if (on) u.devices.set(deviceId, now); else u.devices.delete(deviceId);
  if (!u.devices.size) using.delete(userId);
}

/**
 * Set once the routes exist: writes what was counted a moment after it was counted, everybody's in one go. The
 * numbers are read through any API node, and only the database is the same for all of them.
 */
let writeSoon: (() => void) | null = null;

/** Writes what was counted. What could not be written is kept for the next try. */
export async function flush(): Promise<void> {
  const now = Date.now();
  for (const [id, u] of using) if (now - u.at > SILENT_MS) using.delete(id);
  if (!waiting.size) return;
  const batch = waiting;
  waiting = new Map();
  const keys = [...batch.keys()].map((k) => k.split(' '));
  try {
    // An account deleted meanwhile is simply not there to join.
    await pool.query(
      `INSERT INTO screen_time (user_id, day, ms)
       SELECT u.id, x.day, x.ms FROM unnest($1::uuid[], $2::date[], $3::int[]) AS x(user_id, day, ms) JOIN users u ON u.id=x.user_id
       ON CONFLICT (user_id, day) DO UPDATE SET ms = LEAST(screen_time.ms + EXCLUDED.ms, ${DAY_MS})`,
      [keys.map((k) => k[0]), keys.map((k) => k[1]), [...batch.values()].map((v) => Math.min(Math.round(v), DAY_MS))],
    );
  } catch (e) {
    for (const [k, v] of batch) waiting.set(k, (waiting.get(k) ?? 0) + v);
    throw e;
  }
}

/** For tests: what is counted and not yet written. */
export const pending = (): Map<string, number> => new Map(waiting);

const Tz = z.object({ tz: z.coerce.number().int().min(-840).max(840).default(0) });

/** The first look of an admin on a day goes into the staff log. */
async function logLook(admin: string): Promise<void> {
  const seen = await pool.query(`SELECT 1 FROM mod_log WHERE actor=$1 AND action='screentime-viewed' AND at >= date_trunc('day', now()) LIMIT 1`, [admin]);
  if (!seen.rowCount) await tx((c) => logAction(c, admin, 'screentime-viewed', null));
}

export function screenTimeRoutes(app: FastifyInstance) {
  if (!config.screenTime) return;
  const write = () => { flush().catch((e) => app.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'could not write screen time; tried again soon')); };
  setInterval(write, 30_000).unref();
  let timer: NodeJS.Timeout | null = null;
  writeSoon = () => { timer ??= setTimeout(() => { timer = null; write(); }, 200).unref(); };

  app.get('/me/screentime', { preHandler: requireDevice }, async (req) => {
    const { tz } = Tz.parse(req.query);
    await flush();
    const { rows } = await pool.query(`SELECT to_char(day, 'YYYY-MM-DD') AS day, ms FROM screen_time WHERE user_id=$1 ORDER BY day DESC LIMIT ${KEEP_DAYS + 2}`, [req.session!.userId]);
    return { today: localDay(Date.now(), tz), days: rows };
  });

  app.get('/mod/screentime', { preHandler: [requireDevice, staff('admin')] }, async (req) => {
    const { tz, days } = Tz.extend({ days: z.coerce.number().int().min(1).max(KEEP_DAYS).default(7) }).parse(req.query);
    await flush();
    await logLook(req.session!.userId);
    // The last `days` days up to today, by the admin's calendar; someone further east may already be a day ahead.
    const { rows } = await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, u.username, sum(s.ms)::bigint AS ms, count(*)::int AS days
         FROM screen_time s JOIN users u ON u.id=s.user_id
        WHERE s.day > $1::date - $2::int GROUP BY u.id ORDER BY sum(s.ms) DESC, u.id LIMIT 500`,
      [localDay(Date.now(), tz), days],
    );
    return rows.map((r) => ({ ...r, ms: Number(r.ms) }));
  });
}
