// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { settledAccount } from './newcomer.js';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { kickUntilGone } from './calls.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { notify } from './hub.js';
import { logAction, staff } from './mod.js';
import { notOfficial, reservedUsername } from './official.js';
import { requireFresh } from './passkeys.js';
import { cleanCover, COVER_MAX } from './profiles.js';
import { take } from './shared.js';

/**
 * Business accounts: a page of its own with its own @username, run by several people.
 *
 * - Whoever makes a business is its owner. The owner invites people of GateCape and gives each a role: an admin
 *   changes the page, invites staff and takes staff out; staff answer customers. Only the owner makes or unmakes an
 *   admin, hands the business over, or deletes it. An invitation counts for nothing until the invited person accepts.
 * - The page (name, category, about, address, opening hours, phone, email, web site, logo, cover) is public by its
 *   nature and is shown at /profiles/<username>, next to people's pages. The mark "Business" is the business's own
 *   word: nobody has checked who stands behind it, and the page says nothing else.
 * - Chats. A business has a company group for its people, and one chat with each customer who writes to it. Both are
 *   ordinary encrypted groups; the server only knows which business a chat belongs to. Who is in them follows
 *   business_members: a device of somebody in the business asks /businesses/sync what is to do and adds or removes
 *   people itself (the server cannot, it holds no keys). The commit route lets nobody but people of the business,
 *   and the customer, be added to such a chat.
 * - BUSINESSES=0 switches all of it off.
 */

export const ROLES = ['owner', 'admin', 'staff'] as const;
export type Role = (typeof ROLES)[number];
export const CATEGORIES = [
  'shop', 'food', 'beauty', 'health', 'fitness', 'education', 'repair', 'home', 'cars', 'travel', 'events',
  'art', 'it', 'finance', 'legal', 'realestate', 'media', 'nonprofit', 'other',
] as const;
/** People in one business, invited ones counted. Every one of them is in every chat with a customer. */
export const MEMBERS_MAX = 50;
/** Businesses one account may have made. */
export const OWNED_MAX = 5;
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{2,31}$/;
const UUID = z.string().uuid();

const clean = (x: string) => x.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
const line = (max: number, min = 0) => z.string().transform(clean).pipe(z.string().min(min).max(max));
/** A web address as it is kept and shown: https only, a plain host name, no name and password, no port. */
export function webAddress(typed: string): string | null {
  const t = typed.trim();
  if (!t) return '';
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(u.hostname)) return null;
  const out = `https://${u.hostname}${u.pathname === '/' ? '' : u.pathname}${u.search}`;
  return out.length <= 120 && !/[\s<>"'`\\]/.test(out) ? out : null;
}
const validZone = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
/** Opening hours: for each day up to three spans, in minutes of the day, in order and apart. A span may end at 24:00. */
const SPANS = z.array(z.tuple([z.number().int().min(0).max(1439), z.number().int().min(1).max(1440)])).max(3)
  .refine((s) => s.every(([a, b], i) => a < b && (i === 0 || s[i - 1]![1] <= a)), 'hours');
const day = SPANS.default([]);
const HOURS = z.object({ mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day });
const PAGE = z.object({
  name: line(60, 2),
  category: z.enum(CATEGORIES).or(z.literal('')).default(''),
  about: line(300).default(''),
  address: line(160).default(''),
  phone: z.string().transform(clean).pipe(z.string().regex(/^(?:\+?[0-9][0-9 ()./-]{3,24})?$/)).default(''),
  email: z.string().transform(clean).pipe(z.string().max(100).regex(/^(?:[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+)?$/)).default(''),
  website: z.string().max(200).default('').transform((x, ctx) => { const w = webAddress(x); if (w === null) { ctx.addIssue({ code: 'custom', message: 'website' }); return ''; } return w; }),
  hours: HOURS.nullable().default(null),
  tz: z.string().max(64).default('').refine((x) => !x || validZone(x), 'tz'),
});
const pageOf = (b: any) => ({
  about: b.page?.about ?? '', address: b.page?.address ?? '', phone: b.page?.phone ?? '', email: b.page?.email ?? '',
  website: b.page?.website ?? '', hours: b.page?.hours ?? null, tz: b.page?.tz ?? '',
});
/** What anybody may know of a business: its page. */
const shown = (b: any) => ({
  business: true as const, id: b.id as string, username: b.username as string, name: b.name as string, category: b.category as string,
  logo: (b.logo as string | null) ?? '', ...pageOf(b), ...(b.cover_at ? { cover: Number(b.cover_at) } : {}),
});

/** Tells every device of these people that something about their businesses changed. */
async function tell(userIds: string[]) {
  if (!userIds.length) return;
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id = ANY($1) AND cert IS NOT NULL AND revoked_at IS NULL LIMIT 2000', [[...new Set(userIds)]]);
  for (const r of rows) notify(r.id, { t: 'business' });
}
const peopleOf = async (businessId: string): Promise<string[]> =>
  (await pool.query('SELECT user_id FROM business_members WHERE business_id=$1', [businessId])).rows.map((r) => r.user_id as string);
/** For other parts of the server (Market, Termin): this person's role in a business, null for an outsider or somebody only invited. */
export const businessRole = (userId: string, businessId: string): Promise<Role | null> => roleOf(pool, businessId, userId);
const roleOf = async (c: pg.PoolClient | pg.Pool, businessId: string, userId: string): Promise<Role | null> =>
  ((await c.query(`SELECT m.role FROM business_members m JOIN businesses b ON b.id=m.business_id WHERE m.business_id=$1 AND m.user_id=$2 AND m.state='member'`, [businessId, userId])).rows[0]?.role as Role | undefined) ?? null;

/**
 * True in SQL when `conv` is a chat of a business and `user` is neither one of its people nor the chat's customer:
 * somebody who was taken out of the business, left it, or whose business was handed on. Their devices are still in
 * the encrypted group until a device of the business removes them (/businesses/sync), which can take a while. Until
 * then the server gives them nothing of that chat and takes nothing from them: no message, no commit, no call.
 * Used wherever something of a chat is queued, handed out or accepted (api.ts). Not by deleting their
 * conversation_devices rows: the removal inside the group is worked out from those.
 */
export const BUSINESS_OUT_SQL = (conv: string, user: string) =>
  `EXISTS (SELECT 1 FROM conversations bz WHERE bz.id=${conv} AND bz.business IS NOT NULL AND bz.business_customer IS DISTINCT FROM ${user}
            AND NOT EXISTS (SELECT 1 FROM business_members bm WHERE bm.business_id=bz.business AND bm.user_id=${user} AND bm.state='member'))`;
export const BUSINESS_OUT = { code: 403, error: 'You are not in this business any more.', errorCode: 'business_out' } as const;

/** One space of @usernames for people and businesses: taken while the name is locked, so two cannot take it at once. */
export async function usernameFree(c: pg.PoolClient, name: string, but?: { user?: string; business?: string }): Promise<boolean> {
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`username:${name.toLowerCase()}`]);
  const u = await c.query('SELECT 1 FROM users WHERE lower(username)=lower($1) AND id IS DISTINCT FROM $2', [name, but?.user ?? null]);
  const b = await c.query('SELECT 1 FROM businesses WHERE lower(username)=lower($1) AND id IS DISTINCT FROM $2', [name, but?.business ?? null]);
  return !u.rowCount && !b.rowCount;
}

/**
 * SQL: the business in the row `b` is up, which is what everybody outside it goes by: its page, its cover, its
 * shop in the Market, and a new chat with it. Not up: a moderator took it down, or its owner is suspended. The
 * second ends by itself when the suspension ends or the business has another owner; until then its people keep
 * their chats and their settings of it, as with one taken down.
 */
// A function declaration and not a constant: market.ts and mod.ts use it while they load, and these files import each other.
export function BUSINESS_UP_SQL(b: string): string {
  return `(NOT ${b}.removed AND NOT EXISTS (SELECT 1 FROM business_members bo JOIN users bu ON bu.id=bo.user_id
     WHERE bo.business_id=${b}.id AND bo.role='owner' AND bu.suspended_until > now()))`;
}

/** The public page of a business by its @username, for anybody; undefined when there is none. */
export async function publicBusiness(name: string) {
  if (!config.businesses || !USERNAME.test(name)) return undefined;
  const b = (await pool.query(`SELECT b.* FROM businesses b WHERE lower(b.username)=lower($1) AND ${BUSINESS_UP_SQL('b')}`, [name])).rows[0];
  return b ? shown(b) : undefined;
}
export async function businessCover(name: string): Promise<Buffer | undefined> {
  if (!config.businesses || !USERNAME.test(name)) return undefined;
  return (await pool.query(`SELECT b.cover FROM businesses b WHERE lower(b.username)=lower($1) AND ${BUSINESS_UP_SQL('b')} AND b.cover IS NOT NULL`, [name])).rows[0]?.cover;
}

/**
 * For POST /conversations: a chat that belongs to a business. `team`: its company group, made once by its owner or
 * an admin. Otherwise the chat of a customer with the business, one per customer; somebody of the business is no
 * customer of it. Answers the id of the chat that is there already, or null when this one may be made.
 */
export async function businessChat(c: pg.PoolClient, businessId: string, userId: string, team: boolean): Promise<{ error: string; code: number } | { existing: string } | { customer: string | null }> {
  if (!config.businesses) return { code: 404, error: 'Not found' };
  const b = (await c.query(`SELECT b.id, b.removed, ${BUSINESS_UP_SQL('b')} AS up FROM businesses b WHERE b.id=$1 FOR UPDATE OF b`, [businessId])).rows[0];
  // The company group goes by `removed` alone: the people of a business whose owner is suspended still work together.
  if (!b || b.removed || (!team && !b.up)) return { code: 404, error: 'This business is not there any more.' };
  const role = await roleOf(c, businessId, userId);
  if (team) {
    if (role !== 'owner' && role !== 'admin') return { code: 403, error: 'Only the owner and admins can open the company group.' };
    const have = (await c.query('SELECT id FROM conversations WHERE business=$1 AND business_customer IS NULL', [businessId])).rows[0];
    return have ? { existing: have.id } : { customer: null };
  }
  if (role) return { code: 400, error: 'You are in this business yourself: write in its company group.' };
  const have = (await c.query('SELECT id FROM conversations WHERE business=$1 AND business_customer=$2', [businessId, userId])).rows[0];
  if (have) {
    // A chat the customer has left (deleted) no longer stands in the way of a new one; it stays with the business as it was.
    const inIt = (await c.query('SELECT 1 FROM conversation_devices WHERE conversation_id=$1 AND user_id=$2 LIMIT 1', [have.id, userId])).rowCount! > 0;
    if (inIt) return { existing: have.id };
    await c.query('UPDATE conversations SET business_customer=NULL, business=NULL WHERE id=$1', [have.id]);
  }
  if (!(await take(`bizchat:${userId}`, 20, 86_400_000))) return { code: 429, error: 'Too many new chats with businesses today. Try again tomorrow.' };
  return { customer: userId };
}

/**
 * For the commit route: in a chat of a business only its people and the chat's customer are added, and only by one
 * of them. (What a commit really holds the server cannot read; a device it was not told about gets no messages.)
 */
export async function mayAddToBusinessChat(c: pg.PoolClient, businessId: string, customer: string | null, byUser: string, addDevices: string[]): Promise<boolean> {
  const { rows } = await c.query(`SELECT user_id FROM business_members WHERE business_id=$1 AND state='member'`, [businessId]);
  const may = new Set(rows.map((r) => r.user_id as string));
  if (customer) may.add(customer);
  if (!may.has(byUser)) return false;
  const who = await c.query('SELECT DISTINCT user_id FROM devices WHERE id = ANY($1)', [addDevices]);
  return who.rows.every((r) => may.has(r.user_id));
}

/** When an account is deleted: a business it owns goes to its longest-serving admin, then staff; with nobody left it is deleted. */
export async function handOverBusinesses(c: pg.PoolClient, userId: string): Promise<string[]> {
  const told: string[] = [];
  const { rows } = await c.query(`SELECT business_id FROM business_members WHERE user_id=$1 AND role='owner'`, [userId]);
  for (const r of rows) {
    const next = (await c.query(
      `SELECT user_id FROM business_members WHERE business_id=$1 AND user_id<>$2 AND state='member' ORDER BY (role='admin') DESC, at LIMIT 1`, [r.business_id, userId])).rows[0];
    await c.query('DELETE FROM business_members WHERE business_id=$1 AND user_id=$2', [r.business_id, userId]);
    if (next) { await c.query(`UPDATE business_members SET role='owner' WHERE business_id=$1 AND user_id=$2`, [r.business_id, next.user_id]); told.push(next.user_id); }
    else await c.query('DELETE FROM businesses WHERE id=$1', [r.business_id]);
  }
  return told;
}
export const tellBusinessPeople = tell;

export function businessRoutes(app: FastifyInstance) {
  if (!config.businesses) return;
  const ID = z.object({ id: UUID });
  const fail = (reply: any, code: number, error: string, errorCode?: string) => reply.code(code).send({ error, ...(errorCode ? { code: errorCode } : {}) });

  // My businesses, and the ones I am invited to.
  app.get('/businesses/mine', { preHandler: requireDevice }, async (req) => {
    const { rows } = await pool.query(
      `SELECT b.*, m.role, m.state, m.invited_by,
              (SELECT id FROM conversations cv WHERE cv.business=b.id AND cv.business_customer IS NULL) AS team,
              (SELECT count(*)::int FROM business_members x WHERE x.business_id=b.id AND x.state='member') AS people
         FROM business_members m JOIN businesses b ON b.id=m.business_id WHERE m.user_id=$1 ORDER BY b.created_at`, [req.session!.userId]);
    return rows.map((b) => ({ ...shown(b), role: b.role, state: b.state, people: b.people, ...(b.team && b.state === 'member' ? { team: b.team } : {}), ...(b.state === 'invited' && b.invited_by ? { invitedBy: b.invited_by } : {}), ...(b.removed ? { removed: true } : {}) }));
  });

  app.post('/businesses', { preHandler: [requireDevice, notOfficial, settledAccount] }, async (req, reply) => {
    const body = z.object({ username: z.string().trim().max(40), name: line(60, 2), category: z.enum(CATEGORIES).or(z.literal('')).default('') }).parse(req.body);
    const username = body.username.replace(/^@/, '');
    if (!USERNAME.test(username)) return fail(reply, 400, 'Username: 3 to 32 characters, letters, digits and _, starting with a letter.');
    if (reservedUsername(username)) return fail(reply, 409, 'That username is taken.', 'taken');
    const me = req.session!.userId;
    const r = await tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`business-owner:${me}`]);
      const n = (await c.query(`SELECT count(*)::int AS n FROM business_members WHERE user_id=$1 AND role='owner'`, [me])).rows[0].n as number;
      if (n >= OWNED_MAX) return { code: 400, error: `One account can run ${OWNED_MAX} businesses of its own.` };
      if (!(await usernameFree(c, username))) return { code: 409, error: 'That username is taken.', errorCode: 'taken' };
      const b = (await c.query('INSERT INTO businesses (username, name, category, created_by) VALUES ($1,$2,$3,$4) RETURNING *', [username, body.name, body.category, me])).rows[0];
      await c.query(`INSERT INTO business_members (business_id, user_id, role, state) VALUES ($1,$2,'owner','member')`, [b.id, me]);
      return { code: 200, b };
    });
    if (r.code !== 200) return fail(reply, r.code, r.error!, r.errorCode);
    await tell([me]);
    return { ...shown(r.b), role: 'owner', state: 'member', people: 1 };
  });

  // A business as the people in it see it: the page and who is in it. Invited people see the page and who asked them.
  app.get('/businesses/:id', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    const me = (await pool.query('SELECT role, state FROM business_members WHERE business_id=$1 AND user_id=$2', [id, req.session!.userId])).rows[0];
    const b = me ? (await pool.query('SELECT * FROM businesses WHERE id=$1', [id])).rows[0] : undefined;
    if (!b) return fail(reply, 404, 'Not found');
    const members = me.state === 'member' ? (await pool.query('SELECT user_id, role, state FROM business_members WHERE business_id=$1 ORDER BY (role=\'owner\') DESC, (role=\'admin\') DESC, at', [id])).rows : [];
    const team = me.state === 'member' ? (await pool.query('SELECT id FROM conversations WHERE business=$1 AND business_customer IS NULL', [id])).rows[0]?.id : undefined;
    return { ...shown(b), role: me.role, state: me.state, members: members.map((m) => ({ userId: m.user_id, role: m.role, state: m.state })), ...(team ? { team } : {}), ...(b.removed ? { removed: true } : {}) };
  });

  // The page, for anybody signed in: by @username or by id. What /profiles/<username> shows with no account.
  app.get('/businesses/by/:username', { preHandler: requireDevice }, async (req, reply) => {
    const name = z.object({ username: z.string().max(64) }).parse(req.params).username.replace(/^@/, '');
    const b = await publicBusiness(name);
    if (!b) return fail(reply, 404, 'No business here.');
    const mine = (await pool.query('SELECT role, state FROM business_members WHERE business_id=$1 AND user_id=$2', [b.id, req.session!.userId])).rows[0];
    return { ...b, people: await count(b.id), ...(mine ? { role: mine.role, state: mine.state } : {}) };
  });
  app.get('/businesses/:id/shown', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    const b = (await pool.query(`SELECT b.* FROM businesses b WHERE b.id=$1 AND ${BUSINESS_UP_SQL('b')}`, [id])).rows[0];
    return b ? { ...shown(b), people: await count(id) } : fail(reply, 404, 'No business here.');
  });

  /** How many people read a customer's chat with this business. A number, never who. */
  const count = async (id: string) => (await pool.query(`SELECT count(*)::int AS n FROM business_members WHERE business_id=$1 AND state='member'`, [id])).rows[0].n as number;

  /** The owner or an admin of a business that is still there, or the answer that says no. */
  const runs = async (id: string, userId: string, reply: any, ownerOnly = false): Promise<Role | null> => {
    const role = await roleOf(pool, id, userId);
    if (!role) { fail(reply, 404, 'Not found'); return null; }
    if (role === 'staff' || (ownerOnly && role !== 'owner')) { fail(reply, 403, ownerOnly ? 'Only the owner can do this.' : 'Only the owner and admins can do this.'); return null; }
    return role;
  };

  app.post('/businesses/:id/page', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    if (!(await runs(id, req.session!.userId, reply))) return;
    const parsed = PAGE.safeParse(req.body);
    if (!parsed.success) {
      const at = String(parsed.error.issues[0]?.path[0] ?? parsed.error.issues[0]?.message ?? '');
      return fail(reply, 400, at === 'website' ? 'The web site: an https address like https://example.com.' : at === 'phone' ? 'The phone number: digits, with + in front for the country.' : at === 'email' ? 'This is not an email address.' : at === 'hours' ? 'Opening hours: each span ends after it begins, and spans of a day do not overlap.' : at === 'name' ? 'The name: 2 to 60 characters.' : 'This cannot be saved.');
    }
    const { name, category, ...page } = parsed.data;
    const b = (await pool.query('UPDATE businesses SET name=$2, category=$3, page=$4 WHERE id=$1 RETURNING *', [id, name, category, page])).rows[0];
    await tell(await peopleOf(id));
    return shown(b);
  });

  // Another @username: the owner alone, since every link to the page changes with it.
  app.post('/businesses/:id/username', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    if (!(await runs(id, req.session!.userId, reply, true))) return;
    const username = z.object({ username: z.string().trim().max(40) }).parse(req.body).username.replace(/^@/, '');
    if (!USERNAME.test(username)) return fail(reply, 400, 'Username: 3 to 32 characters, letters, digits and _, starting with a letter.');
    if (reservedUsername(username)) return fail(reply, 409, 'That username is taken.', 'taken');
    if (!(await take(`bizname:${id}`, 5, 86_400_000))) return fail(reply, 429, 'The username was changed too often today.');
    const ok = await tx(async (c) => {
      if (!(await usernameFree(c, username, { business: id }))) return false;
      await c.query('UPDATE businesses SET username=$2 WHERE id=$1', [id, username]);
      return true;
    });
    if (!ok) return fail(reply, 409, 'That username is taken.', 'taken');
    await tell(await peopleOf(id));
    return { username };
  });

  app.put('/businesses/:id/logo', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    if (!(await runs(id, req.session!.userId, reply))) return;
    const { logo } = z.object({ logo: z.string().max(120_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).nullable() }).parse(req.body);
    await pool.query('UPDATE businesses SET logo=$2 WHERE id=$1', [id, logo]);
    await tell(await peopleOf(id));
    return { ok: true };
  });
  app.put('/businesses/:id/cover', { preHandler: requireDevice, bodyLimit: COVER_MAX * 2 }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    if (!(await runs(id, req.session!.userId, reply))) return;
    const { jpeg } = z.object({ jpeg: z.string().max(Math.ceil(COVER_MAX / 3) * 4 + 4).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).parse(req.body);
    const cover = cleanCover(Buffer.from(jpeg, 'base64'));
    if (!cover) return fail(reply, 400, 'This picture cannot be a cover.');
    if (!(await take(`bizcover:${id}`, 10, 3_600_000))) return fail(reply, 429, 'The cover was changed too often. Try again in an hour.');
    const at = Date.now();
    await pool.query('UPDATE businesses SET cover=$2, cover_at=$3 WHERE id=$1', [id, cover, at]);
    return { cover: at };
  });
  app.delete('/businesses/:id/cover', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    if (!(await runs(id, req.session!.userId, reply))) return;
    await pool.query('UPDATE businesses SET cover=NULL, cover_at=NULL WHERE id=$1', [id]);
    return { ok: true };
  });

  // Inviting somebody: the owner invites admins and staff, an admin invites staff.
  app.post('/businesses/:id/members', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    const me = req.session!.userId;
    const role = await runs(id, me, reply);
    if (!role) return;
    const body = z.object({ userId: UUID, role: z.enum(['admin', 'staff']) }).parse(req.body);
    if (body.role === 'admin' && role !== 'owner') return fail(reply, 403, 'Only the owner can invite an admin.');
    const them = (await pool.query('SELECT official FROM users WHERE id=$1 AND identity_key IS NOT NULL', [body.userId])).rows[0];
    if (!them || them.official) return fail(reply, 404, 'Nobody to invite here.');
    if (!(await take(`bizinvite:${me}`, 30, 86_400_000))) return fail(reply, 429, 'Too many invitations today. Try again tomorrow.');
    const r = await tx(async (c) => {
      await c.query('SELECT 1 FROM businesses WHERE id=$1 FOR UPDATE', [id]);
      const n = (await c.query('SELECT count(*)::int AS n FROM business_members WHERE business_id=$1', [id])).rows[0].n as number;
      if (n >= MEMBERS_MAX) return `A business can have ${MEMBERS_MAX} people.`;
      const ins = await c.query(`INSERT INTO business_members (business_id, user_id, role, state, invited_by) VALUES ($1,$2,$3,'invited',$4) ON CONFLICT DO NOTHING`, [id, body.userId, body.role, me]);
      return ins.rowCount ? '' : 'This person is in the business already, or has an invitation.';
    });
    if (r) return fail(reply, 400, r);
    await tell([...(await peopleOf(id))]);
    return { ok: true };
  });

  // The invited person's own answer.
  app.post('/businesses/:id/answer', { preHandler: [requireDevice, notOfficial] }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    const { accept } = z.object({ accept: z.boolean() }).parse(req.body);
    const me = req.session!.userId;
    const r = accept
      ? await pool.query(`UPDATE business_members SET state='member', at=now() WHERE business_id=$1 AND user_id=$2 AND state='invited'`, [id, me])
      : await pool.query(`DELETE FROM business_members WHERE business_id=$1 AND user_id=$2 AND state='invited'`, [id, me]);
    if (!r.rowCount) return fail(reply, 404, 'This invitation is not there any more.');
    await tell([me, ...(await peopleOf(id))]);
    return { ok: true };
  });

  // Another role for somebody. The owner alone makes and unmakes admins, and hands the business over ('owner':
  // the one who was owner becomes an admin).
  app.put('/businesses/:id/members/:userId', { preHandler: requireDevice }, async (req, reply) => {
    const { id, userId } = z.object({ id: UUID, userId: UUID }).parse(req.params);
    const me = req.session!.userId;
    const { role } = z.object({ role: z.enum(ROLES) }).parse(req.body);
    if (!(await runs(id, me, reply, true))) return;
    // Handing over is as weighty as deleting: the owner shows it is them (a passkey used a moment ago).
    if (role === 'owner') { await requireFresh(req, reply); if (reply.sent) return; }
    if (userId === me) return fail(reply, 400, 'Hand the business over to somebody else to change your own role.');
    const r = await tx(async (c) => {
      const them = (await c.query('SELECT role, state FROM business_members WHERE business_id=$1 AND user_id=$2 FOR UPDATE', [id, userId])).rows[0];
      if (!them) return 'This person is not in the business.';
      if (role === 'owner') {
        if (them.state !== 'member') return 'They have not accepted the invitation yet.';
        await c.query(`UPDATE business_members SET role='admin' WHERE business_id=$1 AND user_id=$2 AND role='owner'`, [id, me]);
      }
      await c.query('UPDATE business_members SET role=$3 WHERE business_id=$1 AND user_id=$2', [id, userId, role]);
      return '';
    });
    if (r) return fail(reply, 400, r);
    await tell(await peopleOf(id));
    return { ok: true };
  });

  // Taking somebody out, withdrawing an invitation, or leaving oneself. The owner cannot leave: they hand over or delete.
  app.delete('/businesses/:id/members/:userId', { preHandler: requireDevice }, async (req, reply) => {
    const { id, userId } = z.object({ id: UUID, userId: UUID }).parse(req.params);
    const me = req.session!.userId;
    const mine = (await pool.query('SELECT role, state FROM business_members WHERE business_id=$1 AND user_id=$2', [id, me])).rows[0];
    if (!mine) return fail(reply, 404, 'Not found');
    const them = userId === me ? mine : (await pool.query('SELECT role, state FROM business_members WHERE business_id=$1 AND user_id=$2', [id, userId])).rows[0];
    if (!them) return fail(reply, 404, 'This person is not in the business.');
    if (them.role === 'owner') return fail(reply, 400, 'The owner hands the business over or deletes it.');
    if (userId !== me && (mine.state !== 'member' || !(mine.role === 'owner' || (mine.role === 'admin' && them.role === 'staff')))) return fail(reply, 403, 'Only the owner and admins can do this.');
    const before = await peopleOf(id);
    await pool.query(`DELETE FROM business_members WHERE business_id=$1 AND user_id=$2 AND role<>'owner'`, [id, userId]);
    // From this moment the server gives them nothing of the business's chats (BUSINESS_OUT_SQL); a call that runs
    // there ends for them now. The devices of the others take them out of the groups when they next look.
    const { rows } = await pool.query('SELECT cd.conversation_id, cd.device_id FROM conversation_devices cd JOIN conversations c ON c.id=cd.conversation_id WHERE c.business=$1 AND cd.user_id=$2 AND c.business_customer IS DISTINCT FROM $2', [id, userId]);
    for (const r of rows) void kickUntilGone([`${userId}:${r.device_id}`], r.conversation_id, app.log);
    await tell(before);
    return { ok: true };
  });

  // The end of a business: its page and @username go, and its chats stay with the people in them as plain groups.
  app.delete('/businesses/:id', { preHandler: [requireDevice, requireFresh] }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    if (!(await runs(id, req.session!.userId, reply, true))) return;
    const before = await peopleOf(id);
    await pool.query('DELETE FROM businesses WHERE id=$1', [id]);
    await tell(before);
    return { ok: true };
  });

  // A moderator takes a business down (no page, no new chats, nothing of it in other apps) or puts it back.
  // Its people keep their chats; the step is in the staff log.
  app.put('/mod/businesses/:username', { preHandler: [requireDevice, staff('moderator')] }, async (req, reply) => {
    const name = z.object({ username: z.string().max(64) }).parse(req.params).username.replace(/^@/, '');
    const { removed } = z.object({ removed: z.boolean() }).parse(req.body);
    const id = await tx(async (c) => {
      const b = (await c.query('UPDATE businesses SET removed=$2 WHERE lower(username)=lower($1) RETURNING id', [name, removed])).rows[0];
      if (b) await logAction(c, req.session!.userId, removed ? 'business-removed' : 'business-restored', null, `@${name} ${b.id}`);
      return b?.id as string | undefined;
    });
    if (!id) return fail(reply, 404, 'No business here.');
    await tell(await peopleOf(id));
    return { ok: true, removed };
  });

  // For somebody who wants to write to a business: whom their app puts into the chat. Ids only; a name is given
  // by the rules for names, as for anybody else in a group.
  app.get('/businesses/:id/people', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = ID.parse(req.params);
    if (!(await take(`bizpeople:${req.session!.userId}`, 60, 3_600_000))) return fail(reply, 429, 'Too many requests. Try again later.');
    const { rows } = await pool.query(
      `SELECT m.user_id FROM business_members m JOIN businesses b ON b.id=m.business_id WHERE m.business_id=$1 AND m.state='member' AND ${BUSINESS_UP_SQL('b')} ORDER BY m.at`, [id]);
    if (!rows.length) return fail(reply, 404, 'This business is not there any more.');
    return { userIds: rows.map((r) => r.user_id as string) };
  });

  // What this device has to do in the chats of the businesses I am in: whom to add (people of the business who
  // are not in a chat yet) and whom to take out (people who left the business). Never the customer.
  app.get('/businesses/sync', { preHandler: requireDevice }, async (req) => {
    const s = req.session!;
    const { rows } = await pool.query(
      `SELECT c.id,
              ARRAY(SELECT m.user_id FROM business_members m WHERE m.business_id=c.business AND m.state='member'
                      AND EXISTS (SELECT 1 FROM devices d WHERE d.user_id=m.user_id AND d.cert IS NOT NULL AND d.revoked_at IS NULL)
                      AND NOT EXISTS (SELECT 1 FROM conversation_devices x WHERE x.conversation_id=c.id AND x.user_id=m.user_id)) AS add,
              ARRAY(SELECT DISTINCT x.user_id FROM conversation_devices x WHERE x.conversation_id=c.id AND x.user_id IS DISTINCT FROM c.business_customer
                      AND NOT EXISTS (SELECT 1 FROM business_members m WHERE m.business_id=c.business AND m.user_id=x.user_id AND m.state='member')) AS remove
         FROM conversations c JOIN conversation_devices me ON me.conversation_id=c.id AND me.device_id=$1
         JOIN business_members mm ON mm.business_id=c.business AND mm.user_id=$2 AND mm.state='member'
        WHERE c.business IS NOT NULL ORDER BY c.created_at LIMIT 2000`, [s.deviceId, s.userId]);
    return rows.filter((r) => r.add.length || r.remove.length).slice(0, 200).map((r) => ({ conversationId: r.id as string, add: r.add as string[], remove: r.remove as string[] }));
  });
}
