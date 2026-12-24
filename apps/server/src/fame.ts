// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, tx } from './db.js';
import { requireDevice } from './auth.js';
import { activeRole, logAction, staff } from './mod.js';
import { reservedUsername } from './official.js';

/**
 * Halls of fame: one table of the best results per game, across everyone who chose to be in it.
 *
 * Nobody is in a hall unless they joined, and joining is a choice made in the app with a name picked for this
 * purpose (it need not be the profile's name). Until then the app sends no result and the server holds none.
 * Leaving erases the name and every result. What is kept: the hall name, and per game the best number. Results
 * are what the player's own app reports; the server only refuses numbers the game cannot produce.
 *
 * The lists carry hall names and numbers only: no account id, no @username, no photo, and not when a result
 * was made (that would tell everyone when a person was in the app). Staff get the ids as
 * well, so that a name that breaks the rules can be taken out.
 */

/** 'score' and 'wins': the higher number is better. 'time': seconds, the lower the better. */
interface Spec { mode: 'score' | 'time' | 'wins'; opts: string[]; max: number }
const SCORE = 100_000_000;
export const FAME_GAMES: Record<string, Spec> = {
  chess: { mode: 'wins', opts: [''], max: 0 },
  checkers: { mode: 'wins', opts: [''], max: 0 },
  reversi: { mode: 'wins', opts: [''], max: 0 },
  doubles: { mode: 'score', opts: ['4', '5'], max: SCORE },
  mines: { mode: 'time', opts: ['small', 'medium', 'large'], max: 5999 },
  bricks: { mode: 'score', opts: [''], max: SCORE },
  sudoku: { mode: 'time', opts: ['easy', 'medium', 'hard'], max: 359_999 },
  maze: { mode: 'score', opts: [''], max: SCORE },
  blocks: { mode: 'score', opts: [''], max: SCORE },
  claim: { mode: 'score', opts: [''], max: SCORE },
  skyguard: { mode: 'score', opts: [''], max: SCORE },
  fives: { mode: 'score', opts: [''], max: SCORE },
  solitaire: { mode: 'time', opts: ['1', '3'], max: 359_999 },
  python: { mode: 'score', opts: [''], max: 100_000 },
  rooftops: { mode: 'score', opts: [''], max: 100_000 },
  cellars: { mode: 'score', opts: [''], max: 100_000 },
  // Crates counts the levels solved.
  crates: { mode: 'score', opts: [''], max: 500 },
  // Salvo: the harm done, and more for a win (lib/games/salvo.ts, SCORE_MAX).
  salvo: { mode: 'score', opts: ['easy', 'medium', 'hard'], max: 1100 },
};
const TOP = 50;
/** Wins one account may report in a day (a win is one finished game against another person). */
const WINS_PER_DAY = 40;

const NAME = z.string()
  .transform((x) => x.normalize('NFKC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2).max(24).regex(/^[^@<>]+$/, 'no @, < or >'));
const Where = z.object({ game: z.string().max(16), opt: z.string().max(8).default('') });
function spec(game: string, opt: string): Spec | undefined {
  const s = Object.hasOwn(FAME_GAMES, game) ? FAME_GAMES[game] : undefined;
  return s && s.opts.includes(opt) ? s : undefined;
}

export function fameRoutes(app: FastifyInstance) {
  // Am I in the halls, and under which name.
  app.get('/fame/me', { preHandler: requireDevice }, async (req) => {
    const r = (await pool.query('SELECT fame_name, fame_removed FROM users WHERE id=$1', [req.session!.userId])).rows[0];
    return { name: r?.fame_name ?? null, removed: !!r?.fame_removed };
  });

  // Join, or change the name.
  app.post('/fame/me', { preHandler: requireDevice }, async (req, reply) => {
    const { name } = z.object({ name: NAME }).parse(req.body);
    const s = req.session!;
    if (!s.official && reservedUsername(name)) return reply.code(400).send({ error: 'This name is reserved. Please choose another.' });
    const me = (await pool.query('SELECT fame_removed FROM users WHERE id=$1', [s.userId])).rows[0];
    if (me?.fame_removed) return reply.code(403).send({ error: 'A moderator took this account out of the halls of fame.' });
    // One name, one person (ignoring case), so nobody can pass for somebody else in a table.
    // Nor may anybody sit in a table under another account's @username.
    const taken = await pool.query('SELECT 1 FROM users WHERE (lower(fame_name)=lower($1) OR lower(username)=lower($1)) AND id<>$2', [name, s.userId]);
    if (taken.rowCount) return reply.code(409).send({ error: 'Somebody else is in the hall under this name. Please choose another.' });
    try {
      await pool.query('UPDATE users SET fame_name=$2 WHERE id=$1', [s.userId, name]);
    } catch (e: any) {
      if (e?.code === '23505') return reply.code(409).send({ error: 'Somebody else is in the hall under this name. Please choose another.' });
      throw e;
    }
    return { name };
  });

  // Leave: the name and every result go.
  app.delete('/fame/me', { preHandler: requireDevice }, async (req) => {
    const me = req.session!.userId;
    await tx(async (c) => {
      await c.query('UPDATE users SET fame_name=NULL WHERE id=$1', [me]);
      await c.query('DELETE FROM fame_scores WHERE user_id=$1', [me]);
      await c.query('DELETE FROM fame_wins WHERE user_id=$1', [me]);
    });
    return { name: null };
  });

  // My best result in a one-player game. Kept only when it beats what is there.
  app.post('/fame/score', { preHandler: requireDevice }, async (req, reply) => {
    const { game, opt, v } = Where.extend({ v: z.number().int() }).parse(req.body);
    const sp = spec(game, opt);
    if (!sp || sp.mode === 'wins' || v < 1 || v > sp.max) return reply.code(400).send({ error: 'not a result of this game' });
    const me = req.session!.userId;
    const r = await pool.query(
      `INSERT INTO fame_scores (user_id, game, opt, v)
       SELECT id, $2, $3, $4 FROM users WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed
       ON CONFLICT (user_id, game, opt) DO UPDATE SET v=EXCLUDED.v, at=now()
         WHERE ${sp.mode === 'time' ? 'EXCLUDED.v < fame_scores.v' : 'EXCLUDED.v > fame_scores.v'}`,
      [me, game, opt, v]);
    if (!r.rowCount && !(await pool.query('SELECT 1 FROM users WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed', [me])).rowCount) return reply.code(409).send({ error: 'not in the hall of fame', code: 'not_joined' });
    return { ok: true, kept: !!r.rowCount };
  });

  // A game for two that I won. `ref` names the game (a hash made by the app) so that each one counts once,
  // whichever of my devices reports it.
  app.post('/fame/win', { preHandler: requireDevice }, async (req, reply) => {
    const { game, ref } = z.object({ game: z.string().max(16), ref: z.string().regex(/^[0-9a-f]{32}$/) }).parse(req.body);
    const sp = spec(game, '');
    if (!sp || sp.mode !== 'wins') return reply.code(400).send({ error: 'not a game for two' });
    const me = req.session!.userId;
    return tx(async (c) => {
      const u = (await c.query('SELECT 1 FROM users WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed FOR UPDATE', [me])).rowCount;
      if (!u) { reply.code(409); return { error: 'not in the hall of fame', code: 'not_joined' }; }
      const today = (await c.query(`SELECT count(*)::int AS n FROM fame_wins WHERE user_id=$1 AND at > now() - interval '1 day'`, [me])).rows[0].n;
      if (today >= WINS_PER_DAY) { reply.code(429); return { error: 'Enough wins for one day. The rest count tomorrow.' }; }
      const ins = await c.query('INSERT INTO fame_wins (user_id, game, ref) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [me, game, Buffer.from(ref, 'hex')]);
      if (ins.rowCount) await c.query(
        `INSERT INTO fame_scores (user_id, game, opt, v) VALUES ($1,$2,'',1)
         ON CONFLICT (user_id, game, opt) DO UPDATE SET v=fame_scores.v+1, at=now()`, [me, game]);
      return { ok: true, kept: !!ins.rowCount };
    });
  });

  // One hall: the best TOP, and where I stand.
  app.get('/fame/top', { preHandler: requireDevice }, async (req, reply) => {
    const { game, opt } = Where.parse(req.query);
    const sp = spec(game, opt);
    if (!sp) return reply.code(400).send({ error: 'no such game' });
    const me = req.session!.userId;
    const staff = (await activeRole(me)) !== 'user';
    const order = sp.mode === 'time' ? 'ASC' : 'DESC';
    const shown = `u.fame_name IS NOT NULL AND NOT u.fame_removed AND NOT COALESCE(u.suspended_until > now(), false)`;
    const { rows } = await pool.query(
      `SELECT u.fame_name AS name, f.v, f.user_id = $3 AS me${staff ? ', f.user_id AS id' : ''}
         FROM fame_scores f JOIN users u ON u.id = f.user_id
        WHERE f.game=$1 AND f.opt=$2 AND ${shown}
        ORDER BY f.v ${order}, f.at, f.user_id LIMIT ${TOP}`, [game, opt, me]);
    const mine = (await pool.query(
      `SELECT f.v, (SELECT count(*)::int FROM fame_scores g JOIN users u ON u.id = g.user_id
                     WHERE g.game=f.game AND g.opt=f.opt AND ${shown} AND (g.v ${sp.mode === 'time' ? '<' : '>'} f.v OR (g.v = f.v AND g.at < f.at))) + 1 AS place
         FROM fame_scores f WHERE f.user_id=$3 AND f.game=$1 AND f.opt=$2`, [game, opt, me])).rows[0];
    const total = (await pool.query(`SELECT count(*)::int AS n FROM fame_scores f JOIN users u ON u.id = f.user_id WHERE f.game=$1 AND f.opt=$2 AND ${shown}`, [game, opt])).rows[0].n;
    return { rows, mine: mine ? { v: mine.v, place: mine.place } : null, total, staff };
  });

  // Staff: take a person out of the halls (a name that breaks the rules, results that cannot be). Their name and
  // results go and they cannot join again. Written to the staff log.
  // Like every staff action it needs the passkey, used in the last few minutes.
  app.post('/fame/remove', { preHandler: [requireDevice, staff('moderator')] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.body);
    const me = req.session!.userId;
    await tx(async (c) => {
      const r = await c.query('UPDATE users SET fame_name=NULL, fame_removed=true WHERE id=$1 AND fame_name IS NOT NULL RETURNING id', [id]);
      if (!r.rowCount) return;
      await c.query('DELETE FROM fame_scores WHERE user_id=$1', [id]);
      await c.query('DELETE FROM fame_wins WHERE user_id=$1', [id]);
      await logAction(c, me, 'fame-remove', id);
    });
    return { ok: true };
  });
}
