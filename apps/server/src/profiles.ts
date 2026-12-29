// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { settledAccount } from './newcomer.js';
import { z } from 'zod';
import { NAME_SQL, PUBLIC_PHOTO_SQL, signAttachment, USERNAME } from './api.js';
import { businessCover, publicBusiness } from './business.js';
import { coinsShown } from './coins.js';
import { config } from './config.js';
import { requireDevice, requireUser } from './auth.js';
import { pool } from './db.js';
import { isOnline } from './hub.js';
import { PUBLIC_MAX } from './gallery.js';
import { activeRole } from './mod.js';

/**
 * A public profile by its address, https://<messenger>/profiles/<username>, for anybody, with no account.
 *
 * - A listed public profile has one. A private profile answers with its @username and "private" alone (the person's
 *   decision of 2026-12-27; before, it answered like an unknown name). Unlisted, suspended and unknown names all get
 *   the same 404.
 * - It carries what the owner made public and nothing else: name, @username, the photo if everyone may see it,
 *   services, and the Public part of the gallery. Never the email, the account's id, the online status, or the names
 *   the files had on the owner's device.
 * - The date of birth is there only if the owner chose "Everyone" for it (POST /me/birth); it is not kept otherwise.
 * - Every part has the owner's own "show on my public page" switch (users.page.show). A part that is switched off is
 *   left out here, on the server, whatever the page asks for.
 * - PUBLIC_PROFILES=0 switches it off.
 */

/**
 * The parts of a page, each with its switch. A part with no saved choice is shown, as it was before the switches
 * came, except the online mark, which nobody outside saw before and which needs the owner's own yes, and the exact
 * number of coins (coins.ts: without it others see a step).
 * Gifts are not a part yet; they would be one more key here and a table of their own.
 */
export const PARTS = ['name', 'photo', 'about', 'status', 'online', 'links', 'offers', 'needs', 'games', 'gallery', 'coins', 'coinsexact'] as const;
export type Part = (typeof PARTS)[number];
export const shows = (page: any, part: Part): boolean => (typeof page?.show?.[part] === 'boolean' ? page.show[part] : part !== 'online' && part !== 'coinsexact');
/** The same in SQL, for what signed-in people get: offers and needs in the lists, name and photo of somebody they share no chat with. */
export const SHOWS_SQL = (part: Part, u = 'u') => `COALESCE((${u}.page->'show'->>'${part}')::boolean, true)`;

/** Links lead to these sites only, and are kept as the name there, never as an address somebody typed. */
export const SITES: Record<string, RegExp> = {
  instagram: /^[A-Za-z0-9._]{1,30}$/, facebook: /^[A-Za-z0-9.]{5,50}$/, patreon: /^[A-Za-z0-9_]{1,64}$/,
  tiktok: /^[A-Za-z0-9._]{2,24}$/, youtube: /^[A-Za-z0-9._-]{3,30}$/, linkedin: /^[A-Za-z0-9-]{3,100}$/,
  orcid: /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/, researchgate: /^[A-Za-z0-9_-]{2,100}$/,
};
const line = (max: number) => z.string().transform((x) => x.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).pipe(z.string().max(max));
/** A figure in 3D as its owner's app writes it: one sign per choice (the web app's lib/figure/look.ts has the same pattern). */
export const LOOK = /^[0-9a-z]{14}$/;
const PAGE = z.object({
  about: line(200).default(''),
  status: line(80).default(''),
  links: z.record(z.string(), z.string()).default({}).transform((l) => Object.fromEntries(Object.entries(l).filter(([site, name]) => SITES[site]?.test(name)))),
  games: z.array(z.string().regex(/^[a-z]{2,16}$/)).max(8).default([]).transform((g) => [...new Set(g)]),
  show: z.record(z.string(), z.boolean()).default({}).transform((sh) => Object.fromEntries(PARTS.filter((k) => typeof sh[k] === 'boolean').map((k) => [k, sh[k]]))),
});
const pageOf = (page: any) => ({
  about: page?.about ?? '', status: page?.status ?? '', links: page?.links ?? {}, games: page?.games ?? [],
  show: Object.fromEntries(PARTS.map((k) => [k, shows(page, k)])),
});
const DAY = 86_400_000;
/**
 * A date of birth, "1990-05-14" or "--05-14" without the year (the web app's lib/birth.ts has the same rule). It
 * reaches the server only when its owner shows it to everyone; otherwise it goes from device to device, encrypted.
 */
export function isBirth(v: unknown): v is string {
  const m = typeof v === 'string' ? /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const year = m[1] === '-' ? 2000 : Number(m[1]), at = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[3])));
  return year >= 1900 && at.getUTCMonth() === Number(m[2]) - 1 && at.getUTCDate() === Number(m[3]) && at.getTime() <= Date.now() + DAY;
}
/** The date of birth of a page, for an answer: nothing when it is not shown. */
export function birthOf(page: any): { birth?: string } { return isBirth(page?.birth) ? { birth: page.birth } : {}; }

/** The cover of a page: one wide JPEG, drawn again by the owner's app from the part of a photo they picked. */
export const COVER_MAX = 400 * 1024, COVER_W = 2000, COVER_H = 1000;
/** What a stored picture may be: its size in bytes and in points. */
export interface JpegRule { bytes: number; minW: number; minH: number; maxW: number; maxH: number }
/**
 * A picture as it is stored: the same JPEG with every note taken out (EXIF with place and time, the camera,
 * comments, colour profiles, a thumbnail of the uncut photo). The app sends none, but the server does not rely on
 * that. null: not a plain JPEG of a size the rule allows.
 */
export function cleanJpeg(b: Buffer, rule: JpegRule): Buffer | null {
  if (b.length < 200 || b.length > rule.bytes || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out: Buffer[] = [b.subarray(0, 2)];
  let i = 2, sized = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1]!;
    if (m === 0xff) { i++; continue; } // padding
    if (m === 0xd8 || m === 0xd9 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) return null; // nothing of these belongs before the picture's data
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) return null;
    if (m === 0xda) {
      // The picture's data, to its end: no second picture and nothing else may follow.
      const end = b.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (!sized || end < i) return null;
      out.push(b.subarray(i, end + 2));
      return Buffer.concat(out);
    }
    // Baseline only, which is what a browser's canvas writes: one scan, so no note can stand between scans.
    if (m === 0xc0) {
      if (len < 8) return null;
      const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7);
      if (sized || w < rule.minW || h < rule.minH || w > rule.maxW || h > rule.maxH) return null;
      sized = true;
    } else if (m >= 0xc1 && m <= 0xcf && m !== 0xc4 && m !== 0xcc) return null; // progressive and the rarer kinds
    // Application notes (APP0 to APP15) and comments are left out; tables and the frame are kept.
    if (!((m >= 0xe0 && m <= 0xef) || m === 0xfe)) out.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}
/** A cover as it is stored (cleanJpeg). null: not a plain JPEG of a size a cover may have. */
export const cleanCover = (b: Buffer): Buffer | null => cleanJpeg(b, { bytes: COVER_MAX, minW: 300, minH: 100, maxW: COVER_W, maxH: COVER_H });
const strip = (f: Record<string, unknown>) => ({ ...f, name: '' });

const ONLINE_KEPT_MS = 3 * 60_000;
const onlineKept = new Map<string, { at: number; online: boolean }>();

/** The 3D person and the photo a public, listed profile shows, or null. */
export async function figureOf(name: string): Promise<{ id: string; figure: string; picture: string } | null> {
  const u = USERNAME.test(name) ? (await pool.query(
    `SELECT u.id, ${PUBLIC_PHOTO_SQL} AS picture, u.page FROM users u WHERE lower(u.username)=lower($1) AND u.public AND NOT u.unlisted AND u.identity_key IS NOT NULL
        AND NOT COALESCE(u.suspended_until > now(), false)`, [name])).rows[0] : undefined;
  return u ? { id: u.id, figure: typeof u.page?.figure === 'string' && LOOK.test(u.page.figure) ? u.page.figure : '', picture: shows(u.page, 'photo') ? u.picture ?? '' : '' } : null;
}

export function profileRoutes(app: FastifyInstance) {
  if (!config.publicProfiles) return;

  // My own page: what is on it, and which parts are shown. Like services, only with a listed public profile.
  app.get('/me/page', { preHandler: requireUser }, async (req) => {
    const u = (await pool.query('SELECT page, cover_at FROM users WHERE id=$1', [req.session!.userId])).rows[0];
    return { ...pageOf(u?.page), ...birthOf(u?.page), ...(u?.cover_at ? { cover: Number(u.cover_at) } : {}) };
  });
  // My own cover. Like the page, only with a listed public profile; it is erased with the page.
  app.put('/me/cover', { preHandler: [requireDevice, settledAccount], bodyLimit: COVER_MAX * 2 }, async (req, reply) => {
    const { jpeg } = z.object({ jpeg: z.string().max(Math.ceil(COVER_MAX / 3) * 4 + 4).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).parse(req.body);
    const clean = cleanCover(Buffer.from(jpeg, 'base64'));
    if (!clean) return reply.code(400).send({ error: 'This picture cannot be a cover.' });
    const at = Date.now();
    const r = await pool.query('UPDATE users SET cover=$2, cover_at=$3 WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted', [req.session!.userId, clean, at]);
    if (!r.rowCount) return reply.code(400).send({ error: 'A page needs a public profile with a @username.' });
    return { cover: at };
  });
  app.delete('/me/cover', { preHandler: requireDevice }, async (req) => {
    await pool.query('UPDATE users SET cover=NULL, cover_at=NULL WHERE id=$1', [req.session!.userId]);
    return { ok: true };
  });
  // Somebody's cover, with no account, as the page itself: only of a listed public profile that is not suspended.
  app.get('/profiles/:username/cover', async (req, reply) => {
    const name = z.object({ username: z.string().max(64) }).parse(req.params).username.replace(/^@/, '');
    const u = /^[A-Za-z0-9_]{1,32}$/.test(name) ? (await pool.query(
      `SELECT u.cover FROM users u WHERE lower(u.username)=lower($1) AND u.public AND NOT u.unlisted AND u.identity_key IS NOT NULL
          AND u.cover IS NOT NULL AND NOT COALESCE(u.suspended_until > now(), false)`, [name])).rows[0] : undefined;
    reply.header('x-robots-tag', 'noindex').header('x-content-type-options', 'nosniff');
    const cover: Buffer | undefined = u?.cover ?? (await businessCover(name));
    if (!cover) return reply.code(404).header('cache-control', 'no-store').send({ error: 'Not found' });
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'public, max-age=300').header('content-security-policy', "default-src 'none'; sandbox").send(cover);
  });
  // My figure in 3D for the village (apps/web/src/lib/figure/look.ts): a short word of choices, part of my public page.
  // Kept only with a listed public profile, like the page, and erased with it; `shown` says whether it was kept.
  app.post('/me/figure', { preHandler: requireDevice }, async (req) => {
    const { figure } = z.object({ figure: z.string().regex(LOOK) }).parse(req.body);
    const r = await pool.query(`UPDATE users SET page = jsonb_set(page, '{figure}', to_jsonb($2::text)) WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted`, [req.session!.userId, figure]);
    return { shown: !!r.rowCount };
  });
  // How somebody looks in the village, with no account, as the page itself: only of a listed public profile that is
  // not suspended. Their figure, and their photo if everyone may see it and their page shows it. Nothing else.
  // In no log: a line for each would show whom an address met in the village.
  app.get('/looks/:username', { logLevel: 'silent' }, async (req, reply) => {
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex');
    const u = await figureOf(z.object({ username: z.string().max(64) }).parse(req.params).username);
    return u ? { figure: u.figure, picture: u.picture } : reply.code(404).send({ error: 'Not found' });
  });
  // My date of birth for everyone, or null: not on my page. Kept only with a listed public profile, erased with the page.
  app.post('/me/birth', { preHandler: requireDevice }, async (req, reply) => {
    const { birth } = z.object({ birth: z.string().refine(isBirth).nullable() }).parse(req.body);
    if (birth === null) {
      await pool.query(`UPDATE users SET page = page - 'birth' WHERE id=$1`, [req.session!.userId]);
      return { shown: false };
    }
    const r = await pool.query(`UPDATE users SET page = jsonb_set(page, '{birth}', to_jsonb($2::text)) WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted`, [req.session!.userId, birth]);
    if (!r.rowCount) return reply.code(400).send({ error: 'Everyone can see it only on a listed public profile with a @username.' });
    return { shown: true };
  });
  app.post('/me/page', { preHandler: [requireDevice, settledAccount] }, async (req, reply) => {
    const body = PAGE.parse(req.body);
    // What is not shown is not kept: a line that is switched off does not stay readable on the server.
    if (body.show.about === false) body.about = '';
    if (body.show.status === false) body.status = '';
    // The figure and the date of birth are kept beside the page's own lines (they have their own addresses above).
    const r = await pool.query(`UPDATE users SET page = $2::jsonb || CASE WHEN page ? 'figure' THEN jsonb_build_object('figure', page->'figure') ELSE '{}'::jsonb END || CASE WHEN page ? 'birth' THEN jsonb_build_object('birth', page->'birth') ELSE '{}'::jsonb END WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted`, [req.session!.userId, JSON.stringify(body)]);
    if (!r.rowCount) return reply.code(400).send({ error: 'A page needs a public profile with a @username.' });
    return pageOf(body);
  });

  // Every part of somebody's page, with its switch, for the service's own account and active admins only: on an
  // approved device, and a role counts only with a passkey (as in /users/browse). Anybody else gets the answer of a
  // path that is not there. A status or About line that was switched off is not kept, so it is not here either.
  app.get('/users/:id/page', { preHandler: requireUser }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const s = req.session!;
    const may = !!s.deviceId && (s.official || (await activeRole(s.userId)) === 'admin')
      && (await pool.query('SELECT 1 FROM devices WHERE id=$1 AND user_id=$2 AND cert IS NOT NULL AND revoked_at IS NULL', [s.deviceId, s.userId])).rowCount! > 0;
    const u = may ? (await pool.query('SELECT page, offers, needs, open_to_work, public FROM users WHERE id=$1 AND identity_key IS NOT NULL', [id])).rows[0] : undefined;
    if (!u) return reply.code(404).send({ error: 'Not found' });
    return { ...pageOf(u.page), ...birthOf(u.page), offers: u.offers ?? [], needs: u.needs ?? [], openToWork: !!u.open_to_work, public: !!u.public };
  });

  app.get('/profiles/:username', async (req, reply) => {
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex');
    const name = z.object({ username: z.string().max(64) }).parse(req.params).username;
    const u = USERNAME.test(name) ? (await pool.query(
      `SELECT u.id, ${NAME_SQL('u')} AS name, u.username, ${PUBLIC_PHOTO_SQL} AS picture, u.offers, u.needs, u.open_to_work, u.page, u.presence_hash IS NOT NULL AS seen, u.public, u.cover_at
         FROM users u WHERE lower(u.username)=lower($1) AND NOT u.unlisted AND u.identity_key IS NOT NULL
          AND NOT COALESCE(u.suspended_until > now(), false)`, [name])).rows[0] : undefined;
    if (!u) {
      // The address may be a business's: its page is public by its nature (business.ts).
      const b = await publicBusiness(name);
      if (b) return b;
      return reply.code(404).send({ error: 'There is no public profile at this address.', code: 'no_profile' });
    }
    // A private profile has an address too, and it says that much and no more: the @username and a way to write.
    if (!u.public) return { username: u.username, private: true, name: '', picture: '', about: '', status: '', links: {}, games: [], services: { offers: [], needs: [], openToWork: false }, gallery: [] };
    const page = u.page, show = (part: Part) => shows(page, part);
    const media = config.publicGallery && show('gallery') ? (await pool.query(
      `SELECT id, at, caption, dur, file, thumb FROM public_media WHERE user_id=$1 AND removed IS NULL ORDER BY at DESC, id LIMIT ${PUBLIC_MAX}`, [u.id])).rows : [];
    // "Online" and nothing finer: never when they were here last. Only with the owner's own yes, and not for
    // somebody who hides their status from everyone.
    // The answer is kept for a few minutes, so that asking often does not tell the minute somebody came or went.
    let online = false;
    if (show('online') && u.seen) {
      const kept = onlineKept.get(u.id);
      if (kept && Date.now() - kept.at < ONLINE_KEPT_MS) online = kept.online;
      else {
        const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1 AND cert IS NOT NULL AND revoked_at IS NULL', [u.id]);
        for (const d of rows) if (await isOnline(d.id)) { online = true; break; }
        if (onlineKept.size > 5000) onlineKept.clear();
        onlineKept.set(u.id, { at: Date.now(), online });
      }
    }
    return {
      name: show('name') ? u.name : '', username: u.username, picture: show('photo') ? u.picture ?? '' : '',
      about: show('about') ? page?.about ?? '' : '', status: show('status') ? page?.status ?? '' : '',
      ...(online ? { online } : {}),
      ...birthOf(page),
      ...(show('coins') ? await coinsShown(u.id, show('coinsexact')) : {}),
      ...(u.cover_at ? { cover: Number(u.cover_at) } : {}),
      links: show('links') ? page?.links ?? {} : {}, games: show('games') ? page?.games ?? [] : [],
      services: { offers: show('offers') ? u.offers ?? [] : [], needs: show('needs') ? u.needs ?? [] : [], openToWork: !!u.open_to_work && show('offers') },
      gallery: media.map((m, i) => ({
        // The day only, not the moment; the milliseconds keep the order within a day.
        id: m.id, at: Math.floor(new Date(m.at).getTime() / DAY) * DAY + DAY / 2 + media.length - i, file: strip(m.file), thumb: strip(m.thumb),
        ...(m.caption ? { caption: m.caption } : {}), ...(m.dur ? { dur: m.dur } : {}),
        urls: { file: signAttachment('GET', m.file.id), thumb: signAttachment('GET', m.thumb.id) },
      })),
    };
  });
}
