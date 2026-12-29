// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { settledAccount } from './newcomer.js';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { NAME_SQL } from './api.js';
import { requireDevice } from './auth.js';
import { BUSINESS_UP_SQL, businessRole, type Role } from './business.js';
import { config } from './config.js';
import type pg from 'pg';
import { pool, tx } from './db.js';
import { cleanJpeg, SHOWS_SQL } from './profiles.js';
import { giveBack, take } from './shared.js';

/**
 * The Market: things people sell, give away or look for. A listing is public by its owner's choice: anybody can read
 * the list and open a listing by its address, https://<messenger>/market/<id>, with no account.
 *
 * - Nothing here is end-to-end encrypted, and the app says so before a listing is published. The words and photos
 *   lie on the server as they are shown.
 * - Publishing, changing and writing to a seller need an account on an approved device. Buyer and seller talk in an
 *   ordinary chat; the Market takes no money and knows nothing of what the two agree on.
 * - Of the seller a listing shows what their public profile shows: the name and @username of a listed public
 *   profile. For anybody else it shows no name at all. Never the account's id, the email or a photo.
 * - A listing of a suspended account is not shown. A moderator can take a listing down on a report (mod.ts): its
 *   photos go, and the owner keeps a line that says why.
 * - Photos are plain JPEGs the app has drawn anew; the server takes every note out of them again (cleanJpeg).
 * - A business (business.ts) can have listings of its own: its shop. Such a listing names the business as the seller,
 *   never the person who typed it, and whoever writes about it writes to the business. Everybody in the business
 *   publishes and changes its listings; only its owner and admins change a price or delete one. The listings go with
 *   the business when it is deleted, and are not shown while a moderator has taken the business down.
 * - MARKET=0 switches all of it off.
 */
export const KINDS = ['sell', 'want'] as const;
export const CATEGORIES = ['electronics', 'home', 'clothing', 'kids', 'vehicles', 'sport', 'books', 'property', 'services', 'other'] as const;
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'UAH', 'PLN', 'CZK', 'SEK', 'NOK', 'DKK', 'CAD', 'AUD'] as const;
export const PHOTOS_MAX = 6;
/** Rows of one account, whatever their state, and how many it may publish in a day. */
export const LISTINGS_MAX = 50, NEW_PER_DAY = 10;
/** The same for a business, whoever of it publishes. */
export const SHOP_MAX = 300, SHOP_NEW_PER_DAY = 60;
/** A listing is in the list for this long after its owner published or renewed it. */
export const FRESH_MS = 60 * 86_400_000;
export const PAGE = 24;
const PHOTO = { bytes: 400 * 1024, minW: 100, minH: 100, maxW: 1600, maxH: 1600 };
const THUMB = { bytes: 60 * 1024, minW: 50, minH: 50, maxW: 480, maxH: 480 };
const DAY = 86_400_000;

const ID = z.string().regex(/^[a-z2-9]{10}$/);
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newId = () => Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
/** Marks that turn text around or hide in it have no place in a listing. */
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202f\u2066-\u2069]/g;
const line = (min: number, max: number) => z.string().max(max * 4).transform((x) => x.replace(UNSEEN, ' ').replace(/\s+/g, ' ').trim()).pipe(z.string().min(min).max(max));
const text = (max: number) => z.string().max(max * 2).transform((x) => x.replace(UNSEEN, ' ').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()).pipe(z.string().max(max));
const B64 = (bytes: number) => z.string().max(Math.ceil(bytes / 3) * 4 + 4).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const Photo = z.union([
  z.object({ jpeg: B64(PHOTO.bytes), thumb: B64(THUMB.bytes) }).strict(),
  // A photo the listing has already, by its place there.
  z.object({ keep: z.number().int().min(0).max(PHOTOS_MAX - 1) }).strict(),
]);
const Listing = z.object({
  kind: z.enum(KINDS),
  title: line(3, 80),
  body: text(3000).default(''),
  // In hundredths. null: not said, the two agree on it. 0: for free.
  price: z.number().int().min(0).max(99_999_999_999).nullable(),
  currency: z.enum(CURRENCIES),
  category: z.enum(CATEGORIES),
  place: line(0, 60).default(''),
  photos: z.array(Photo).max(PHOTOS_MAX).default([]),
  // A new listing only: the business it is published for, by somebody in it.
  business: z.string().uuid().optional(),
});

/** Whose listing it is, as far as their public profile says. */
// (A function: api.ts and this file name each other, so NAME_SQL is not there yet when this file is read.)
const sellerSql = () => `CASE WHEN l.business IS NOT NULL THEN b.name WHEN u.public AND u.username IS NOT NULL AND NOT u.unlisted AND ${SHOWS_SQL('name')} THEN ${NAME_SQL('u')} ELSE '' END AS seller_name,
  CASE WHEN l.business IS NOT NULL THEN b.username WHEN u.public AND NOT u.unlisted THEN u.username END AS seller_username, l.business AS biz`;
/** Where listings are read from, with whose they are. */
const FROM = 'market_listings l JOIN users u ON u.id=l.user_id LEFT JOIN businesses b ON b.id=l.business';
/**
 * A listing that others may see at all: not taken down, and of an account that is there and not suspended. One of a
 * business goes by the business alone (up: not taken down, its owner not suspended): whoever typed it may have left since.
 */
const SEEN_SQL = `l.removed IS NULL AND CASE WHEN l.business IS NOT NULL THEN ${config.businesses ? BUSINESS_UP_SQL('b') : 'false'}
  ELSE u.identity_key IS NOT NULL AND NOT COALESCE(u.suspended_until > now(), false) END`;
const COLUMNS = 'l.id, l.kind, l.title, l.body, l.price, l.currency, l.category, l.place, l.state, l.photos, l.photos_at, l.at, l.fresh';

function shown(r: any, whole: boolean) {
  return {
    id: r.id, kind: r.kind, title: r.title, ...(whole ? { body: r.body } : {}), price: r.price === null ? null : Number(r.price), currency: r.currency,
    category: r.category, place: r.place, state: r.state, photos: r.photos, photosAt: Number(r.photos_at),
    // The day only, not the moment somebody was at their device.
    at: Math.floor(Number(r.at) / DAY) * DAY + DAY / 2,
    ...(r.state === 'open' && Number(r.fresh) + FRESH_MS < Date.now() ? { ended: true } : {}),
    // Of a business: its id, to write to it and to open its shop; with the whole listing its logo too.
    seller: { name: r.seller_name ?? '', username: r.seller_username ?? null, ...(r.biz ? { business: r.biz as string, ...(whole && r.seller_logo ? { logo: r.seller_logo as string } : {}) } : {}) },
  };
}
const mine = (r: any) => ({
  id: r.id, kind: r.kind, title: r.title, body: r.body, price: r.price === null ? null : Number(r.price), currency: r.currency, category: r.category, place: r.place,
  state: r.state, photos: r.photos, photosAt: Number(r.photos_at), at: Number(r.at), until: Number(r.fresh) + FRESH_MS, ...(r.removed ? { removed: r.removed } : {}),
  // Of a business I am in, and what I am there: staff neither change its price nor delete it.
  ...(r.biz ? { business: { id: r.biz as string, name: (r.biz_name as string) ?? '', role: r.role as Role } } : {}),
});
/** My listings: my own, and those of the businesses I am in. */
const MINE_SQL = `SELECT ${COLUMNS}, l.removed, l.business AS biz, b.name AS biz_name, m.role
   FROM market_listings l LEFT JOIN businesses b ON b.id=l.business
   LEFT JOIN business_members m ON m.business_id=l.business AND m.user_id=$1 AND m.state='member'
  WHERE ((l.business IS NULL AND l.user_id=$1) OR m.user_id IS NOT NULL)`;
const mineOne = async (c: pg.PoolClient | pg.Pool, me: string, id: string) => mine((await c.query(`${MINE_SQL} AND l.id=$2`, [me, id])).rows[0]);
/**
 * One listing I may change, held for the change. 'self': my own. Otherwise my role in the business it belongs to.
 * null: it is not there, or not mine to change.
 */
async function held(c: pg.PoolClient, id: string, me: string, alsoRemoved = false): Promise<{ was: any; role: Role | 'self' } | null> {
  const was = (await c.query(`SELECT photos, price, currency, business, user_id FROM market_listings WHERE id=$1 ${alsoRemoved ? '' : 'AND removed IS NULL'} FOR UPDATE`, [id])).rows[0];
  if (!was) return null;
  if (!was.business) return was.user_id === me ? { was, role: 'self' } : null;
  const role = config.businesses ? await businessRole(me, was.business) : null;
  return role ? { was, role } : null;
}
/**
 * Before an account is deleted: what it typed for a business stays with the business, under its owner's name in
 * the books (nobody sees that name). Called after the businesses it owned were handed on or deleted.
 */
export async function keepShopListings(c: pg.PoolClient, userId: string): Promise<void> {
  await c.query(
    `UPDATE market_listings l SET user_id = m.user_id FROM business_members m
      WHERE l.user_id=$1 AND l.business IS NOT NULL AND m.business_id=l.business AND m.role='owner' AND m.user_id<>$1`, [userId]);
}

/** Photos of a listing as they are stored. null: one of them is not a picture a listing may have. */
function cleaned(photos: z.infer<typeof Photo>[]): ({ keep: number } | { jpeg: Buffer; thumb: Buffer })[] | null {
  const out: ({ keep: number } | { jpeg: Buffer; thumb: Buffer })[] = [];
  for (const p of photos) {
    if ('keep' in p) { out.push(p); continue; }
    const jpeg = cleanJpeg(Buffer.from(p.jpeg, 'base64'), PHOTO), thumb = cleanJpeg(Buffer.from(p.thumb, 'base64'), THUMB);
    if (!jpeg || !thumb) return null;
    out.push({ jpeg, thumb });
  }
  return out;
}
const BAD_PHOTO = 'One of the photos cannot be used. Choose it again.';
const FULL = 'The Market cannot take more photos right now. Publish without photos, or try again later.';

export function marketRoutes(app: FastifyInstance) {
  if (!config.market.on) return;
  const open = (reply: { header: (k: string, v: string) => unknown }) => { reply.header('cache-control', 'no-store'); reply.header('x-robots-tag', 'noindex'); };

  // The list, newest first, for anybody. `q` looks in titles and texts; `before` is the end of the page before.
  app.get('/market', async (req, reply) => {
    open(reply);
    const q = z.object({
      q: z.string().max(60).optional(), category: z.enum(CATEGORIES).optional(), kind: z.enum(KINDS).optional(),
      before: z.string().regex(/^\d{1,15}\.[a-z2-9]{10}$/).optional(),
    }).parse(req.query);
    const words = (q.q ?? '').replace(UNSEEN, ' ').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
    const where = [`l.state='open'`, 'l.fresh > $1', SEEN_SQL], args: unknown[] = [Date.now() - FRESH_MS];
    // Every word must be there. % and _ are letters like any other here.
    for (const w of words) { args.push(`%${w.replace(/[\\%_]/g, '\\$&')}%`); where.push(`(lower(l.title) LIKE $${args.length} OR lower(l.body) LIKE $${args.length} OR lower(l.place) LIKE $${args.length})`); }
    if (q.category) { args.push(q.category); where.push(`l.category=$${args.length}`); }
    if (q.kind) { args.push(q.kind); where.push(`l.kind=$${args.length}`); }
    if (q.before) { const [at, id] = q.before.split('.'); args.push(at, id); where.push(`(l.at, l.id) < ($${args.length - 1}::bigint, $${args.length})`); }
    const { rows } = await pool.query(
      `SELECT ${COLUMNS}, ${sellerSql()} FROM ${FROM} WHERE ${where.join(' AND ')} ORDER BY l.at DESC, l.id DESC LIMIT ${PAGE + 1}`, args);
    const page = rows.slice(0, PAGE), last = page[page.length - 1];
    return { listings: page.map((r) => shown(r, false)), ...(rows.length > PAGE && last ? { next: `${last.at}.${last.id}` } : {}) };
  });

  // The shop of a business: what it has in the list now, newest first, for anybody. For its page and for the Market.
  app.get('/market/business/:id', async (req, reply) => {
    open(reply);
    const id = z.string().uuid().safeParse((req.params as { id?: string }).id);
    const q = z.object({ before: z.string().regex(/^\d{1,15}\.[a-z2-9]{10}$/).optional() }).parse(req.query);
    const b = id.success && config.businesses ? (await pool.query(`SELECT b.id, b.username, b.name, b.category, b.logo FROM businesses b WHERE b.id=$1 AND ${BUSINESS_UP_SQL('b')}`, [id.data])).rows[0] : undefined;
    if (!b) return reply.code(404).send({ error: 'There is no shop at this address.', code: 'no_shop' });
    const where = ['l.business=$1', `l.state='open'`, 'l.fresh > $2', SEEN_SQL], args: unknown[] = [b.id, Date.now() - FRESH_MS];
    const count = (await pool.query(`SELECT count(*)::int AS n FROM ${FROM} WHERE ${where.join(' AND ')}`, args)).rows[0].n as number;
    if (q.before) { const [at, lid] = q.before.split('.'); args.push(at, lid); where.push(`(l.at, l.id) < ($${args.length - 1}::bigint, $${args.length})`); }
    const { rows } = await pool.query(`SELECT ${COLUMNS}, ${sellerSql()} FROM ${FROM} WHERE ${where.join(' AND ')} ORDER BY l.at DESC, l.id DESC LIMIT ${PAGE + 1}`, args);
    const page = rows.slice(0, PAGE), last = page[page.length - 1];
    return {
      business: { id: b.id as string, username: b.username as string, name: b.name as string, category: b.category as string, logo: (b.logo as string | null) ?? '' },
      count, listings: page.map((r) => shown(r, false)), ...(rows.length > PAGE && last ? { next: `${last.at}.${last.id}` } : {}),
    };
  });

  // One listing by its address, for anybody. A sold one stays readable, marked; one its owner took back does not.
  app.get('/market/:id', async (req, reply) => {
    open(reply);
    const id = ID.safeParse((req.params as { id?: string }).id);
    const r = id.success ? (await pool.query(
      `SELECT ${COLUMNS}, ${sellerSql()}, b.logo AS seller_logo FROM ${FROM} WHERE l.id=$1 AND l.state IN ('open','sold') AND ${SEEN_SQL}`, [id.data])).rows[0] : undefined;
    if (!r) return reply.code(404).send({ error: 'There is no listing at this address.', code: 'no_listing' });
    return shown(r, true);
  });

  // A photo of a listing that can be seen. `?small` is its small picture for the list.
  app.get('/market/:id/photo/:n', async (req, reply) => {
    const p = z.object({ id: ID, n: z.coerce.number().int().min(0).max(PHOTOS_MAX - 1) }).safeParse(req.params);
    const small = (req.query as Record<string, unknown>).small !== undefined;
    const r = p.success ? (await pool.query(
      `SELECT ${small ? 'p.thumb' : 'p.jpeg'} AS b FROM market_photos p JOIN ${FROM} ON l.id=p.listing
        WHERE p.listing=$1 AND p.n=$2 AND l.state IN ('open','sold') AND ${SEEN_SQL}`, [p.data.id, p.data.n])).rows[0] : undefined;
    reply.header('x-robots-tag', 'noindex').header('x-content-type-options', 'nosniff');
    if (!r) return reply.code(404).header('cache-control', 'no-store').send({ error: 'Not found' });
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'public, max-age=300').header('content-security-policy', "default-src 'none'; sandbox").send(r.b);
  });

  // Whom to write to about a listing. Only somebody signed in learns it, and only to start the chat: the answer is
  // the account's id, as finding a person by their @username gives it, or the business whose listing it is (one
  // writes to the business, not to the person who typed the listing). One's own listing has nobody to write to.
  app.post('/market/:id/contact', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: ID }).parse(req.params);
    const r = (await pool.query(`SELECT l.user_id, l.business FROM ${FROM} WHERE l.id=$1 AND l.state IN ('open','sold') AND ${SEEN_SQL}`, [id])).rows[0];
    if (!r) return reply.code(404).send({ error: 'This listing is not there any more.' });
    if (r.business) {
      if (await businessRole(req.session!.userId, r.business)) return reply.code(400).send({ error: 'This is a listing of your own business.' });
      return { business: r.business as string };
    }
    if (r.user_id === req.session!.userId) return reply.code(400).send({ error: 'This is your own listing.' });
    return { userId: r.user_id };
  });

  // ---------- my own listings ----------
  app.get('/me/market', { preHandler: requireDevice }, async (req) => {
    const { rows } = await pool.query(`${MINE_SQL} ORDER BY l.at DESC, l.id DESC LIMIT ${LISTINGS_MAX + SHOP_MAX}`, [req.session!.userId]);
    return rows.map(mine);
  });

  const BODY = 5 * 1024 * 1024;
  app.post('/me/market', { preHandler: [requireDevice, settledAccount], bodyLimit: BODY }, async (req, reply) => {
    const body = Listing.parse(req.body), me = req.session!.userId, biz = body.business;
    const photos = cleaned(body.photos);
    if (!photos || photos.some((p) => 'keep' in p)) return reply.code(400).send({ error: BAD_PHOTO });
    // For a business: by somebody in it, and counted for the business, whoever of it publishes.
    if (biz && !(config.businesses && (await businessRole(me, biz)))) return reply.code(403).send({ error: 'You are not in this business.' });
    const key = biz ? `market-new-b:${biz}` : `market-new:${me}`, perDay = biz ? SHOP_NEW_PER_DAY : NEW_PER_DAY, most = biz ? SHOP_MAX : LISTINGS_MAX;
    if (!(await take(key, perDay, DAY))) return reply.code(429).send({ error: `${biz ? 'A business' : 'You'} can publish ${perDay} listings a day. Try again tomorrow.` });
    const now = Date.now();
    const res = await tx(async (c) => {
      // One at a time per person or business, so that the limit holds.
      if (biz) {
        const b = (await c.query('SELECT removed FROM businesses WHERE id=$1 FOR UPDATE', [biz])).rows[0];
        if (!b || b.removed) return 'down';
        if ((await c.query('SELECT count(*)::int AS n FROM market_listings WHERE business=$1', [biz])).rows[0].n >= most) return 'many';
      } else {
        await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [me]);
        if ((await c.query('SELECT count(*)::int AS n FROM market_listings WHERE user_id=$1 AND business IS NULL', [me])).rows[0].n >= most) return 'many';
      }
      if (photos.length && Number((await c.query('SELECT COALESCE(sum(bytes), 0) AS n FROM market_photos')).rows[0].n) > config.market.bytes) return 'full';
      for (let tries = 0; ; tries++) {
        const id = newId();
        const made = await c.query(
          `INSERT INTO market_listings (id, user_id, kind, title, body, price, currency, category, place, photos, photos_at, at, fresh, business)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$11,$12) ON CONFLICT (id) DO NOTHING`,
          [id, me, body.kind, body.title, body.body, body.price, body.currency, body.category, body.place, photos.length, now, biz ?? null]);
        if (!made.rowCount) { if (tries > 5) throw new Error('no free id'); continue; }
        let n = 0;
        for (const p of photos) if ('jpeg' in p) await c.query('INSERT INTO market_photos (listing, n, jpeg, thumb, bytes) VALUES ($1,$2,$3,$4,$5)', [id, n++, p.jpeg, p.thumb, p.jpeg.length + p.thumb.length]);
        return { made: await mineOne(c, me, id) };
      }
    }).catch(async (e) => { await giveBack(key); throw e; });
    if (typeof res === 'string') {
      await giveBack(key);
      if (res === 'down') return reply.code(403).send({ error: 'This business cannot publish listings.' });
      return reply.code(400).send({ error: res === 'many' ? `${biz ? 'The business has' : 'You have'} ${most} listings. Delete one that is no longer needed first.` : FULL });
    }
    return res.made;
  });

  // Change a listing: its words, its price, its photos in their new order. One that a moderator took down stays as it is.
  app.put('/me/market/:id', { preHandler: requireDevice, bodyLimit: BODY }, async (req, reply) => {
    const { id } = z.object({ id: ID }).parse(req.params);
    const body = Listing.parse(req.body), me = req.session!.userId;
    const photos = cleaned(body.photos);
    if (!photos) return reply.code(400).send({ error: BAD_PHOTO });
    const res = await tx(async (c) => {
      const h = await held(c, id, me);
      if (!h) return 'none';
      const was = h.was;
      // The price of a business's listing is its owner's and admins' to set.
      if (h.role === 'staff' && ((was.price === null ? null : Number(was.price)) !== body.price || was.currency !== body.currency)) return 'price';
      const keeps = photos.filter((p): p is { keep: number } => 'keep' in p).map((p) => p.keep);
      if (new Set(keeps).size !== keeps.length || keeps.some((k) => k >= was.photos)) return 'bad';
      const same = keeps.length === photos.length && keeps.length === was.photos && keeps.every((k, i) => k === i);
      if (!same) {
        if (photos.some((p) => 'jpeg' in p) && Number((await c.query('SELECT COALESCE(sum(bytes), 0) AS n FROM market_photos')).rows[0].n) > config.market.bytes) return 'full';
        // Out of the way first (a place can be taken only once), then each to its new place; what is not kept goes.
        await c.query('UPDATE market_photos SET n = n + 100 WHERE listing=$1', [id]);
        let n = 0;
        for (const p of photos) {
          if ('keep' in p) await c.query('UPDATE market_photos SET n=$3 WHERE listing=$1 AND n=$2', [id, p.keep + 100, n++]);
          else await c.query('INSERT INTO market_photos (listing, n, jpeg, thumb, bytes) VALUES ($1,$2,$3,$4,$5)', [id, n++, p.jpeg, p.thumb, p.jpeg.length + p.thumb.length]);
        }
        await c.query('DELETE FROM market_photos WHERE listing=$1 AND n >= 100', [id]);
      }
      await c.query(
        `UPDATE market_listings SET kind=$2, title=$3, body=$4, price=$5, currency=$6, category=$7, place=$8, photos=$9, photos_at=CASE WHEN $10 THEN photos_at ELSE $11 END WHERE id=$1`,
        [id, body.kind, body.title, body.body, body.price, body.currency, body.category, body.place, photos.length, same, Date.now()]);
      return { made: await mineOne(c, me, id) };
    });
    if (res === 'none') return reply.code(404).send({ error: 'not found' });
    if (res === 'price') return reply.code(403).send({ error: 'Only the owner or an admin of the business changes a price.' });
    if (res === 'bad') return reply.code(400).send({ error: BAD_PHOTO });
    if (res === 'full') return reply.code(400).send({ error: FULL });
    return res.made;
  });

  // Sold, taken back, open again. Opening it says that it still holds, so it counts as renewed; it does not move up in the list.
  app.post('/me/market/:id/state', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: ID }).parse(req.params);
    const { state } = z.object({ state: z.enum(['open', 'sold', 'closed']) }).parse(req.body);
    const me = req.session!.userId;
    const r = await tx(async (c) => {
      if (!(await held(c, id, me))) return null;
      await c.query(`UPDATE market_listings SET state=$2, fresh=CASE WHEN $2='open' THEN $3 ELSE fresh END WHERE id=$1`, [id, state, Date.now()]);
      return mineOne(c, me, id);
    });
    return r ?? reply.code(404).send({ error: 'not found' });
  });

  app.delete('/me/market/:id', { preHandler: requireDevice }, async (req, reply) => {
    const { id } = z.object({ id: ID }).parse(req.params);
    const r = await tx(async (c) => {
      const h = await held(c, id, req.session!.userId, true);
      if (!h) return 'none';
      if (h.role === 'staff') return 'staff';
      await c.query('DELETE FROM market_listings WHERE id=$1', [id]);
      return 'ok';
    });
    if (r === 'staff') return reply.code(403).send({ error: 'Only the owner or an admin of the business deletes a listing.' });
    return r === 'ok' ? { ok: true } : reply.code(404).send({ error: 'not found' });
  });
}
