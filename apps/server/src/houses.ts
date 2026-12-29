// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { settledAccount } from './newcomer.js';
import { giveBack, take } from './shared.js';

/**
 * The houses people build on the kind planet of the village (the web app's lib/city/house.ts and kind.ts).
 *
 * - One plot per account, taken by an account that has settled (newcomer.ts). Everybody may see every house, also
 *   with no account; only its owner changes it. A house stays until its owner gives the plot back or deletes the
 *   account, or a moderator takes it down.
 * - A house is a list of ready pieces, three bytes each: which cell, which kind, which way, which colour. There is no
 *   text field, no picture and no file. The list is checked here piece by piece, and nothing else is kept.
 * - Whose house it is, others see only if the owner chose it, and only while the owner's profile is public and listed.
 *   No account id is in any answer.
 * - `v` comes from one sequence for all houses, so it never repeats on a plot: a report names what was seen, and can
 *   never meet the next owner of the plot.
 * - A house that was taken down leaves a line apart from the plot (house_bans): giving the plot back does not undo it.
 */
export const HOUSE = { cells: 14 * 14 * 9 + 14 * 14, floorFrom: 14 * 14 * 9, kinds: 48, pieces: 1200, heavy: 40, banDays: 30 };
/** The numbers of the kinds that lie on the ground, and of those that cost much to draw (lib/city/house.ts, KINDS). */
export const FLOOR = new Set([42, 43, 44, 45, 46, 47]), HEAVY = new Set([24, 25, 30, 31, 32, 37]);

/** Is this a house? Pieces in the order of their cells, none twice, each of a known kind and in a place for it. */
export function isHouse(raw: Uint8Array): boolean {
  if (raw.length % 3 || raw.length > HOUSE.pieces * 3) return false;
  let last = -1, heavy = 0;
  for (let i = 0; i < raw.length; i += 3) {
    const v = raw[i]! * 65536 + raw[i + 1]! * 256 + raw[i + 2]!, cell = v >> 13, kind = (v >> 6) & 127;
    if (cell <= last || cell >= HOUSE.cells || kind >= HOUSE.kinds || FLOOR.has(kind) !== (cell >= HOUSE.floorFrom)) return false;
    if (HEAVY.has(kind) && ++heavy > HOUSE.heavy) return false;
    last = cell;
  }
  return true;
}
const Body = z.string().max(HOUSE.pieces * 4).regex(/^(?:[A-Za-z0-9+/]{4})*$/).transform((s) => Buffer.from(s, 'base64')).refine(isHouse, 'not a house');
const Plot = z.coerce.number().int().min(1).max(999);

const NAME = `CASE WHEN h.show_name AND u.public AND u.username IS NOT NULL AND NOT u.unlisted THEN '@' || u.username ELSE '' END`;
const SHUT = `COALESCE(u.suspended_until > now(), false)`;
const KEPT_MS = 3000;
let kept: { at: number; body: string } | null = null;

/** The ban of an account that a moderator took a house from, while it lasts. */
const banOf = async (c: pg.Pool | pg.PoolClient, me: string): Promise<{ reason: string; until: Date } | undefined> => (await c.query('SELECT reason, until FROM house_bans WHERE user_id=$1 AND until > now()', [me])).rows[0];
/** A house as it was seen, for a report (mod.ts): only while it still is that one. */
export const seenHouse = async (plot: number, v: number): Promise<{ owner: string; body: Buffer } | undefined> =>
  (await pool.query(`SELECT h.user_id AS owner, h.body FROM houses h JOIN users u ON u.id=h.user_id WHERE h.plot=$1 AND h.v=$2 AND NOT ${SHUT}`, [plot, v])).rows[0];
/** A moderator takes a house down (in the transaction that closes the reports about it): the plot is free again, and the owner takes none for a while. */
export async function takeDown(c: pg.PoolClient, owner: string, reason: string): Promise<void> {
  await c.query('DELETE FROM houses WHERE user_id=$1', [owner]);
  await c.query(`INSERT INTO house_bans (user_id, reason, until) VALUES ($1, $2, now() + make_interval(days => $3)) ON CONFLICT (user_id) DO UPDATE SET reason=$2, until=EXCLUDED.until`, [owner, reason, HOUSE.banDays]);
}

export function houseRoutes(app: FastifyInstance) {
  if (!config.houses) return;
  // In no log, here or in Apache's (deploy/apache): somebody who walks there asks again and again, and for the houses
  // near them, so the lines would tell how long an address was there and where.
  const silent = { logLevel: 'silent' as const };
  // ---------- everybody ----------
  app.get('/houses', silent, async (_req, reply) => {
    if (!kept || Date.now() - kept.at > KEPT_MS) {
      const { rows } = await pool.query(`SELECT h.plot, h.v, ${NAME} AS name, ${SHUT} AS shut FROM houses h JOIN users u ON u.id=h.user_id ORDER BY h.plot`);
      // The plot of a suspended account is taken, and nothing of its house is told.
      kept = { at: Date.now(), body: JSON.stringify({ plots: config.houses, houses: rows.filter((r) => !r.shut).map((r) => ({ plot: r.plot, v: Number(r.v), name: r.name })), shut: rows.filter((r) => r.shut).map((r) => r.plot) }) };
    }
    return reply.header('content-type', 'application/json; charset=utf-8').header('cache-control', 'no-store').header('x-robots-tag', 'noindex').send(kept.body);
  });
  app.get('/houses/:plot', silent, async (req, reply) => {
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex');
    const { plot } = z.object({ plot: Plot }).parse(req.params);
    const h = (await pool.query(`SELECT h.v, h.body FROM houses h JOIN users u ON u.id=h.user_id WHERE h.plot=$1 AND NOT ${SHUT}`, [plot])).rows[0];
    if (!h) return reply.code(404).send({ error: 'Nothing stands there.' });
    return { plot, v: Number(h.v), body: (h.body as Buffer).toString('base64') };
  });

  // ---------- my own ----------
  app.get('/me/house', { ...silent, preHandler: requireDevice }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const me = req.session!.userId, h = (await pool.query('SELECT plot, v, body, show_name FROM houses WHERE user_id=$1', [me])).rows[0], ban = await banOf(pool, me);
    // The name that could stand on the board: only one everybody can see on a public, listed profile anyway.
    const name = (await pool.query(`SELECT '@' || username AS n FROM users WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted`, [me])).rows[0]?.n ?? '';
    return { name, ...(req.session!.fresh ? { fresh: true } : {}), ...(ban ? { removed: { reason: ban.reason, until: ban.until } } : {}), ...(h ? { house: { plot: h.plot, v: Number(h.v), body: (h.body as Buffer).toString('base64'), showName: h.show_name } } : {}) };
  });
  app.post('/me/house', { ...silent, preHandler: [requireDevice, settledAccount] }, async (req, reply) => {
    const { plot, showName } = z.object({ plot: z.number().int().min(1).max(config.houses), showName: z.boolean() }).parse(req.body), me = req.session!.userId;
    const from = createHash('sha256').update(callerAddress(req.ip)).digest('base64url').slice(0, 22), DAY = 86_400_000;
    const slow = () => reply.code(429).send({ error: 'Too many plots were taken today. Please try again tomorrow.' });
    if (!(await take(`house:${me}`, 6, DAY))) return slow();
    if (!(await take(`house-from:${from}`, 10, DAY))) { await giveBack(`house:${me}`, 1); return slow(); }
    const res = await tx(async (c) => {
      // One at a time per person, so that a ban or a first plot is not overlooked.
      await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [me]);
      if (await banOf(c, me)) return 'removed';
      if ((await c.query('SELECT 1 FROM houses WHERE user_id=$1', [me])).rowCount) return 'has';
      const r = await c.query(`INSERT INTO houses (user_id, plot, body, v, show_name) VALUES ($1, $2, '', nextval('house_v'), $3) ON CONFLICT (plot) DO NOTHING RETURNING v`, [me, plot, showName]);
      return r.rowCount ? Number(r.rows[0].v) : 'taken';
    });
    if (res === 'removed') return reply.code(403).send({ error: 'A moderator took your house down. You can build again later.' });
    if (res === 'has') return reply.code(409).send({ error: 'You have a plot already.', code: 'has' });
    if (res === 'taken') return reply.code(409).send({ error: 'Somebody was faster: this plot is taken.', code: 'taken' });
    kept = null;
    return { plot, v: res };
  });
  // Saves the house. `v` is the one it was changed from: if another device saved meanwhile, that one is answered.
  app.put('/me/house', { ...silent, preHandler: [requireDevice, settledAccount] }, async (req, reply) => {
    const { v, body } = z.object({ v: z.number().int(), body: Body }).parse(req.body), me = req.session!.userId;
    const r = await pool.query(`UPDATE houses SET body=$3, v=nextval('house_v') WHERE user_id=$1 AND v=$2 AND NOT EXISTS (SELECT 1 FROM house_bans b WHERE b.user_id=$1 AND b.until > now()) RETURNING v`, [me, v, body]);
    if (r.rowCount) { kept = null; return { v: Number(r.rows[0].v) }; }
    const now = (await pool.query('SELECT plot, v, body FROM houses WHERE user_id=$1', [me])).rows[0];
    if (!now) return reply.code(404).send({ error: 'You have no plot.' });
    return reply.code(409).send({ error: 'Your house was changed on another device.', code: 'changed', v: Number(now.v), body: (now.body as Buffer).toString('base64') });
  });
  app.post('/me/house/name', { ...silent, preHandler: requireDevice }, async (req) => {
    const { show } = z.object({ show: z.boolean() }).parse(req.body);
    await pool.query('UPDATE houses SET show_name=$2 WHERE user_id=$1', [req.session!.userId, show]); kept = null;
    return { ok: true };
  });
  app.delete('/me/house', { ...silent, preHandler: requireDevice }, async (req) => { await pool.query('DELETE FROM houses WHERE user_id=$1', [req.session!.userId]); kept = null; return { ok: true }; });
}
/** Suspended, or taken down: gone from the next answer. */
export const forgetHouses = () => { kept = null; };
