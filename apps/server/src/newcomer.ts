// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyReply, FastifyRequest } from 'fastify';
import { noteLimit } from './attacks.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool } from './db.js';
import { getJson, giveBack, locked, setJson, take } from './shared.js';

/**
 * An account made here with a name and a passkey (ownsign.ts) costs nobody anything, so a program could make many.
 * What such an account may do is therefore smaller at first:
 *
 * - "own": it has the 'passkey' way and no outside one (Google, Microsoft, ORCID) that speaks for it. "new": own, and
 *   younger than OWN_NEW_DAYS. Accounts made with an outside service are neither.
 * - An outside way added later speaks for the account (way_lifts), but one such way for one account in LIFT_DAYS:
 *   otherwise one Google account could be handed round. Both are looked up at every use and never stored as "lifted".
 * - A new account writes first to a few people a day, puts nothing where everybody sees it, and has a share of the
 *   room and of the lines that others have.
 * - All own accounts together, whatever their age, have a ceiling of their own for lines and for files, so that
 *   waiting out the first days with many accounts brings nothing.
 *
 * Counts per address are in the shared store and end by themselves; no address is written into the database or the log.
 */
const DAYS = config.own.newDays;
const LIFT_DAYS = 3;
const FIRST_A_DAY = 5, FIRST_A_DAY_PER_ADDRESS = 20, UNANSWERED_A_DAY = 20;
const NAMES_A_DAY = 3, NAMES_A_DAY_PER_ADDRESS = 5, JOINS_A_DAY = 5, CLAIMS_A_DEVICE = 30;
/** Kept files of a new account, for Saved Messages and for the Disk each. */
export const NEW_BYTES = 100 * 1024 * 1024;
/** What a new account may upload in a day besides, and all new ones of one address together. */
const UPLOAD_A_DAY = 200 * 1024 * 1024, UPLOAD_A_DAY_PER_ADDRESS = 500 * 1024 * 1024;
const DAY = 24 * 3_600_000;

const LIFT_HASH = (w: string) => `sha256(convert_to('gatecape-lift:' || ${w}.kind || ':' || ${w}.subject, 'UTF8'))`;
export const OWN_SQL = (u: string) => `(EXISTS (SELECT 1 FROM sign_ins w WHERE w.user_id=${u}.id AND w.kind='passkey')
  AND NOT EXISTS (SELECT 1 FROM sign_ins w JOIN way_lifts l ON l.way_hash=${LIFT_HASH('w')} AND l.user_id=w.user_id WHERE w.user_id=${u}.id AND w.kind<>'passkey'))`;
export const NEW_SQL = (u: string) => `(${u}.created_at > now() - interval '${DAYS} days' AND ${OWN_SQL(u)})`;

export async function isOwn(userId: string): Promise<boolean> {
  return (await pool.query(`SELECT 1 FROM users u WHERE u.id=$1 AND ${OWN_SQL('u')}`, [userId])).rowCount! > 0;
}
export async function isNew(userId: string): Promise<boolean> {
  return (await pool.query(`SELECT 1 FROM users u WHERE u.id=$1 AND ${NEW_SQL('u')}`, [userId])).rowCount! > 0;
}

/** An outside way was added to an account made here: from now on it speaks for it, unless it did so for another one just now. */
export async function liftBy(c: { query: typeof pool.query }, userId: string, kind: string, subject: string): Promise<void> {
  await c.query(`DELETE FROM way_lifts l WHERE l.at < now() - make_interval(days => $1) AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id=l.user_id)`, [LIFT_DAYS]);
  await c.query(
    `INSERT INTO way_lifts (way_hash, user_id) SELECT ${LIFT_HASH('w')}, w.user_id FROM sign_ins w
      WHERE w.kind=$2 AND w.subject=$3 AND w.user_id=$1 AND EXISTS (SELECT 1 FROM sign_ins p WHERE p.user_id=$1 AND p.kind='passkey')
     ON CONFLICT (way_hash) DO UPDATE SET user_id=EXCLUDED.user_id, at=now() WHERE way_lifts.user_id=EXCLUDED.user_id OR way_lifts.at < now() - make_interval(days => $4)`, [userId, kind, subject, LIFT_DAYS]);
}

const WAY_OUT = 'Or add Google, Microsoft or ORCID in Settings, Sign-in Methods, and it works at once.';
export const FIRST_FULL = { error: `A new account can write first to ${FIRST_A_DAY} people a day during its first ${DAYS} days. Try again tomorrow. ${WAY_OUT}`, code: 'new_account' };
export const UNANSWERED_FULL = { error: `This person has not answered yet. A new account can send ${UNANSWERED_A_DAY} messages a day until they do.`, code: 'new_account' };
export const EMAIL_CLOSED = { error: `A new account finds people by their @username. ${WAY_OUT}`, code: 'new_account' };
export const JOINS_FULL = { error: `A new account can ask to join ${JOINS_A_DAY} channels a day. Try again tomorrow. ${WAY_OUT}`, code: 'new_account' };
export const NEW_FULL = `A new account has 100 MB during its first ${DAYS} days. ${WAY_OUT}`;

/** For what everybody can see: not in an account's first days. */
export async function settledAccount(req: FastifyRequest, reply: FastifyReply) {
  if (req.session!.fresh) return reply.code(403).send({ error: `A new account can do this ${DAYS} days after it was made. ${WAY_OUT}`, code: 'new_account' });
}

/** Takes from two counts, or from neither. */
async function both(a: [string, number], b: [string, number], n: number): Promise<boolean> {
  if (!(await take(a[0], a[1], DAY, n))) return false;
  if (await take(b[0], b[1], DAY, n)) return true;
  await giveBack(a[0], n);
  return false;
}

/**
 * A new account turns to these people. Whoever it shares a chat with, the support account and the people of a business
 * it is a customer of cost nothing; anybody else is counted once a day, however many requests it takes to reach them.
 * False: the day's are used up, and nobody was counted.
 */
export async function reachOut(userId: string, ip: string, people: string[]): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT u.id FROM users u WHERE u.id = ANY($2::uuid[]) AND u.id<>$1 AND NOT u.official
        AND NOT EXISTS (SELECT 1 FROM conversation_devices a JOIN conversation_devices b ON b.conversation_id=a.conversation_id
                          JOIN conversations cv ON cv.id=a.conversation_id AND NOT cv.channel WHERE a.user_id=$1 AND b.user_id=u.id)
        AND NOT EXISTS (SELECT 1 FROM conversations cv JOIN business_members m ON m.business_id=cv.business AND m.state='member'
                         WHERE cv.business_customer=$1 AND m.user_id=u.id)`, [userId, [...new Set(people)]]);
  return firsts(userId, ip, rows.map((r) => r.id as string));
}
/** The same for a business, which is one, however many work there. */
export const reachBusiness = (userId: string, ip: string, business: string) => firsts(userId, ip, [`b:${business}`]);
async function firsts(userId: string, ip: string, who: string[]): Promise<boolean> {
  if (!who.length) return true;
  return locked(`first:${userId}`, async () => {
    const key = `first-who:${userId}`, known = (await getJson<string[]>(key)) ?? [];
    const fresh = who.filter((w) => !known.includes(w));
    if (!fresh.length) return true;
    if (!(await both([`first:${userId}`, FIRST_A_DAY], [`first-ip:${ip}`, FIRST_A_DAY_PER_ADDRESS], fresh.length))) return false;
    await setJson(key, [...known, ...fresh].slice(-50), DAY);
    return true;
  });
}

/** One more message in a direct chat whose other side has not answered. */
export const takeUnanswered = (userId: string, conversationId: string) => take(`unanswered:${userId}:${conversationId}`, UNANSWERED_A_DAY, DAY);
/** Of these people, those whom a new account's message may still wake: they answered it before, or not too often today. */
export async function mayWake(userId: string, people: string[]): Promise<Set<string>> {
  const { rows } = await pool.query(
    `SELECT u.id, EXISTS (SELECT 1 FROM conversation_devices a JOIN conversation_devices b ON b.conversation_id=a.conversation_id
                            JOIN conversations cv ON cv.id=a.conversation_id AND NOT cv.channel
                           WHERE a.user_id=$1 AND b.user_id=u.id AND (cv.created_by=u.id OR EXISTS (SELECT 1 FROM ring_ok r WHERE r.conversation_id=cv.id AND r.user_id=u.id))) AS knows
       FROM users u WHERE u.id = ANY($2::uuid[])`, [userId, [...new Set(people)]]);
  const out = new Set<string>();
  for (const r of rows) if (r.id === userId || r.knows || (await take(`new-wake:${userId}:${r.id}`, UNANSWERED_A_DAY, DAY))) out.add(r.id as string);
  return out;
}
/** A new account takes a @username. */
export const takeUsername = (userId: string, ip: string) => both([`own-username:${userId}`, NAMES_A_DAY], [`own-username-ip:${ip}`, NAMES_A_DAY_PER_ADDRESS], 1);
export const takeChannelJoin = (userId: string) => take(`new-join:${userId}`, JOINS_A_DAY, DAY);
/** All new accounts together take a few key packages of one device, so that they cannot empty its supply. */
export const takeNewClaim = (deviceId: string) => take(`new-claim:${deviceId}`, CLAIMS_A_DEVICE, 3_600_000);

/** The room an own account has for kept files: its own limit, and what all own accounts together may hold. Null: not an own account. */
export async function ownRoom(userId: string, kind: 'keep' | 'disk', size: number, perUser: number, total: number): Promise<{ perUser: number; full: boolean } | null> {
  if (!(await isOwn(userId))) return null;
  return { perUser: (await isNew(userId)) ? Math.min(NEW_BYTES, perUser) : perUser, full: (await heldByOwn(kind)) + size > total / 2 };
}
/** Files of chats: those that are there, and those announced within the hour whose bytes may still come. */
const PLAIN = `NOT a.keep AND NOT a.disk AND a.deleted_at IS NULL AND (a.stores <> '{}' OR a.created_at > now() - interval '1 hour')`;
/** Who holds less than this may send although the room of all own accounts is used up. */
const LITTLE = 25 * 1024 * 1024;
async function heldByOwn(kind: 'keep' | 'disk' | 'plain'): Promise<number> {
  const which = { keep: 'a.keep', disk: 'a.disk', plain: PLAIN }[kind];
  return Number((await pool.query(
    `SELECT COALESCE(sum(a.size), 0) AS n FROM sign_ins p JOIN attachments a ON a.owner=p.user_id JOIN users u ON u.id=p.user_id
      WHERE p.kind='passkey' AND ${which} AND a.deleted_at IS NULL AND ${OWN_SQL('u')}`)).rows[0].n);
}
/**
 * An ordinary file for a chat (they stay for up to 30 days), announced by an own account. Looking at the room and writing
 * the file down (`write`, with its size) are one step for all of them. In turn: what this account holds, what all own
 * accounts hold, and for a new one its day and its address's. When all the room is used, whoever holds little may still
 * send, so that a few accounts cannot close the way for every new person. Null: written down; otherwise why not.
 */
export async function ownUpload(req: FastifyRequest, size: number, write: () => Promise<void>): Promise<{ error: string; code?: string } | null> {
  const u = req.session!.userId;
  return locked('own-files', async () => {
    const mine = Number((await pool.query(`SELECT COALESCE(sum(a.size), 0) AS n FROM attachments a WHERE a.owner=$1 AND ${PLAIN}`, [u])).rows[0].n);
    if (mine + size > config.own.filesPerUser) return { error: 'The files you sent in the last 30 days fill the room of this account. Older ones make room again.' };
    if (mine + size > LITTLE && (await heldByOwn('plain')) + size > config.own.filesTotal) { noteLimit(req, 'own-files'); return { error: 'The server has no room for more large files right now. Try again later.' }; }
    if (req.session!.fresh && !(await both([`new-up:${u}`, UPLOAD_A_DAY], [`new-up-ip:${callerAddress(req.ip)}`, UPLOAD_A_DAY_PER_ADDRESS], size))) {
      noteLimit(req, 'new-upload');
      return { error: 'A new account can send fewer files at first. Try again tomorrow.', code: 'new_account' };
    }
    await write();
    return null;
  });
}

/** Marks of outside ways that no longer lead to the account they spoke for. */
export const expireLifts = () => pool.query(
  `DELETE FROM way_lifts l WHERE l.at < now() - make_interval(days => $1) AND NOT EXISTS (SELECT 1 FROM sign_ins w WHERE w.user_id=l.user_id AND ${LIFT_HASH('w')}=l.way_hash)`, [LIFT_DAYS]);

/** A quarter for a new account of what an account has otherwise. */
export const share = (fresh: boolean | undefined, n: number): number => (fresh ? Math.ceil(n / 4) : n);
/** Requests a minute of all new accounts behind one address: more accounts do not mean more requests. */
export const takeNewRequest = (ip: string) => config.rateLimitPerMinute <= 0 ? Promise.resolve(true) : take(`new-rl:${ip}`, config.rateLimitPerMinute * 2, 60_000);
