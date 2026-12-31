// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { logAction, staff } from './mod.js';
import { getJson, locked, setJson, tableAll, tableDrop, tablePut, take } from './shared.js';
import { countryOf } from './zones.js';

/**
 * Visits: how people find GateCape and what they do there, so that the site can be made better at keeping them. A visit
 * is a row (where from, first page, country, kind of device) and its steps in their order: pages, apps opened, games
 * played, the sign-in screen, a new account. The admin reads them in the Analytics app.
 *
 * Only with VISITS=1 (config.ts). Without it nothing is noted, and /visit answers the same and does nothing.
 *
 * How a visit is recognised, with nothing stored in the browser (no cookie, no id): a keyed hash of the network address
 * and the browser's name. The key is random, made anew each day (UTC) and forgotten with it, and the hash lives only in
 * the shared store (shared.ts) while the visit goes on, until midnight at the latest: it is never in the database. So the pages of gatecape.com and
 * the messenger at gatecape.app join into one visit, and nobody, we included, can tell that somebody came back on another day.
 *
 * Never kept: the network address, the browser's name, an account, a device, a chat, the full address of the page
 * somebody came from (its host only), an address that is not in the list of our own pages below. And no clock: a visit has
 * its day, its length in a few bands and the order of its steps, because the web server's log knows address, time and
 * page of every request, and the times of a visit would find its line there. For that reason /visit itself is in no log.
 * From the sign-in on, the apps that are opened are only counted per day (visit_sums) and not listed under the visit:
 * together with the app use of accounts (admin.ts) the list would name the account.
 * While app use is on (appuse.ts), a visit ends with the sign-in, and one of somebody who had an account before is deleted then.
 * Honest limit: on a day with one new account, the one visit that ended in a new account is easily guessed to be theirs, and
 * so is a visit of somebody who signed in, or was signed in, on a day when few did.
 *
 * Two people behind one address with the same browser within half an hour are one visit; that is the price of no cookie.
 * And a visit ends at midnight (UTC), because its code does.
 */
export const KEEP_DAYS = 90;
const PAUSE_MS = 30 * 60_000;
const DAY_MS = 86_400_000;
const STEPS_MAX = 100;
/** New visits a day at most: a flood of made-up ones ends here and not in the database. */
const VISITS_A_DAY = 50_000;
/** And from one address, which may be a school or a phone network: whoever changes the browser's name makes no crowd. */
const PER_ADDRESS = 200;
/** "Here now" is whoever took a step in this time. */
const NOW_MS = 5 * 60_000;

/** What a page may say. 'signin' and 'signup' are not among them: the server sees those itself (noteSignIn). */
const SAID = ['page', 'open', 'play', 'ask', 'login', 'install', 'stay'] as const;
type Kind = (typeof SAID)[number] | 'signin' | 'signup';
const word = z.string().max(80).optional().catch(undefined);
const Said = z.object({ k: z.enum(SAID), n: word, r: word, s: word, c: word, z: word, a: z.boolean().optional().catch(undefined), m: z.boolean().optional().catch(undefined) });
type Said = z.infer<typeof Said>;

const ROBOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|monitor|curl|wget|python|http-?client|externalhit|embed|scan/i;
/** The kind of device by the browser's name, and '' for a robot or for no name. */
export function deviceOf(ua: string | undefined): string {
  if (!ua || ROBOT.test(ua)) return '';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux|X11|BSD/.test(ua)) return 'Linux';
  return 'Other';
}

/** Hosts that are known by a name. Matched as a whole or as the end after a dot. */
const NAMES: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
  [/(^|\.)yandex\.[a-z.]+$|^ya\.ru$/, 'Yandex'], [/(^|\.)ecosia\.org$/, 'Ecosia'], [/(^|\.)search\.yahoo\.com$/, 'Yahoo'], [/(^|\.)search\.brave\.com$/, 'Brave Search'],
  [/(^|\.)(facebook\.com|fb\.me|fb\.com)$/, 'Facebook'], [/(^|\.)instagram\.com$/, 'Instagram'], [/^t\.co$|(^|\.)(twitter|x)\.com$/, 'X'],
  [/(^|\.)reddit\.com$/, 'Reddit'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'], [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'], [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)(t\.me|telegram\.org)$|^org\.telegram\./, 'Telegram'], [/(^|\.)(whatsapp\.com|wa\.me)$/, 'WhatsApp'], [/(^|\.)github\.com$/, 'GitHub'],
  [/(^|\.)producthunt\.com$/, 'Product Hunt'], [/^news\.ycombinator\.com$/, 'Hacker News'], [/(^|\.)(chatgpt\.com|openai\.com)$/, 'ChatGPT'], [/(^|\.)claude\.ai$/, 'Claude'], [/(^|\.)perplexity\.ai$/, 'Perplexity'],
];
const OURS = /(^|\.)(gatecape|getcapetown)\.(com|app)$|(^|\.)capetown-app\.site$/;
/** A word somebody put into a link (utm_source and the like): letters, digits and a few signs, or nothing. */
export const tagOf = (v: string | undefined): string => { const t = (v ?? '').trim().toLowerCase(); return /^[a-z0-9._-]{1,40}$/.test(t) ? t : ''; };
/** Where a visit came from: the name in the link first, then the site that led here, then nothing known. */
export function sourceOf(s: Pick<Said, 'r' | 's' | 'a'>): string {
  const tag = tagOf(s.s);
  if (tag) return tag;
  const host = (s.r ?? '').toLowerCase();
  // A name with a dot and a word at its end: a bare address of a machine says nothing, and might be somebody's home.
  if (/^[a-z0-9][a-z0-9.-]{0,60}\.[a-z][a-z0-9-]*[a-z0-9]$/.test(host) && !OURS.test(host)) return NAMES.find(([re]) => re.test(host))?.[1] ?? host.replace(/^www\./, '');
  return s.a ? 'Installed app' : 'Direct';
}
/**
 * Every game, tool and page we have. Whatever else is named is kept as "other", so an address that one day holds a name
 * cannot bring it here. A NEW GAME OR TOOL gets its id here (e2e/analytics.mjs compares this with the site's own list).
 */
const GAMES = 'chess checkers reversi doubles mines bricks sudoku maze blocks claim skyguard fives solitaire python rooftops cellars penguins fashion crates salvo buggies rotors pit ahoy coconuts homeguard hanoi bomber volley kingdoms empires preferans trains builder pizza'.split(' ');
const TOOLS = 'astro boomedit calendar cars code contacts convert db disk dj docs ebook fm food git mail market math money monitor multiai pc pdf photo projects shareit sheet slides ssh stickers synth tasks tester translate tuner vault videoedit vpn vr weather'.split(' ');
export const APPS = new Set([...GAMES.map((g) => `g:${g}`), ...TOOLS.map((t) => `t:${t}`)]);
const PAGES = new Set([
  '@app', '@invite', '@profile', '@listing',
  '/', '/messenger/', '/apps/', '/games/', '/games/fame/', '/tools/', '/city/', '/market/', '/help/', '/specification/', '/privacy/', '/support/', '/whats-new/',
  '/open-source-messenger/', '/self-hosted-messenger/', '/post-quantum-messenger/', '/services/', '/services/cloud-storage/', '/services/pki/', '/services/own-server/', '/services/calls/', '/services/vault/', '/services/sign-in/', '/services/monitoring/',
  ...GAMES.flatMap((g) => [`/games/${g}/`, `/games/fame/${g}/`, `/apps/games/${g}/`]), ...TOOLS.flatMap((t) => [`/tools/${t}/`, `/apps/tools/${t}/`]),
]);
export const OTHER = 'other';
/** The name of a step as it is kept: one from the lists above, or "other". `signedIn`: there, where a page says no more than its folder. */
export function nameOf(k: Kind, n: string | undefined, signedIn = false): string {
  const v = n ?? '';
  if (k === 'page') { const p = !v || v.endsWith('/') || v.startsWith('@') ? v : `${v}/`; return !PAGES.has(p) ? OTHER : signedIn ? /^\/[a-z-]+\//.exec(p)?.[0] ?? p : p; }
  if (k === 'open' || k === 'play') return APPS.has(v) ? v : OTHER;
  if (k === 'ask') return APPS.has(v) ? v : '';
  return '';
}
/** The length of a visit in bands: under 10 seconds, a minute, 5 minutes, 30 minutes, and more. */
export const bandOf = (ms: number): number => [10_000, 60_000, 300_000, 1_800_000].filter((x) => ms >= x).length;

/** A visit that goes on, in the shared store only. `now`: its made-up name among those who are here now, which is not the row's id; `up`: a new account was made in it; `in`: somebody is signed in; `id` null: somebody with an account, of whom only sums are kept (config.appUse). */
interface Going { id: string | null; now: string; at: number; n: number; last: string; up?: boolean; in?: boolean }
const asksNot = (req: FastifyRequest) => req.headers['sec-gpc'] === '1' || req.headers.dnt === '1';
const today = () => new Date().toISOString().slice(0, 10);
const leftToday = () => DAY_MS - (Date.now() % DAY_MS);
let key: { day: string; v: string } | null = null;
async function dayKey(): Promise<string> {
  const day = today();
  if (key?.day === day) return key.v;
  const v = await locked('visit-key', async () => {
    const had = await getJson<string>(`visit:key:${day}`);
    if (had) return had;
    const made = randomBytes(32).toString('base64url');
    await setJson(`visit:key:${day}`, made, leftToday());
    return made;
  });
  key = { day, v };
  // Forgotten at midnight here too, whether or not another visit comes.
  setTimeout(() => { if (key?.day === day) key = null; }, leftToday()).unref();
  return v;
}

/**
 * Who is here now: a time under a made-up name, in the shared store only, and never beside the id of a visit. Times older
 * than five minutes are taken out while others come (once a minute at most), and all of them when nobody does.
 */
let swept = 0;
async function hereNow(name: string, now: number): Promise<void> {
  await tablePut('visits-now', name, [name, now], NOW_MS);
  if (now - swept < 60_000) return;
  swept = now;
  for (const [old, at] of await tableAll<[string, number]>('visits-now')) if (at < now - NOW_MS) await tableDrop('visits-now', old);
}

async function note(req: FastifyRequest, k: Kind, said: Partial<Said>): Promise<void> {
  const ua = String(req.headers['user-agent'] ?? '').slice(0, 400), device = deviceOf(ua);
  if (!device || asksNot(req)) return;
  const day = today(), secret = await dayKey(), address = callerAddress(req.ip);
  const code = (of: string) => createHmac('sha256', secret).update(of).digest('base64url').slice(0, 22);
  const who = code(`${address}\n${ua}`);
  await locked(`visit:${who}`, async () => {
    // Midnight has just passed: this code belongs to the day before and is not used any more.
    if (today() !== day) return;
    const now = Date.now();
    let v = await getJson<Going>(`visit:${who}`);
    if (!v) {
      // Only a page begins a visit: leaving one, or signing in where the pages said nothing, does not.
      if (k !== 'page' || !(await take(`visits:${code(address)}`, PER_ADDRESS, leftToday())) || !(await take('visits', VISITS_A_DAY, DAY_MS))) return;
      // With app use on, a visit of somebody with an account is not kept: day and apps would join its country and source to a name.
      if (config.appUse && said.m) v = { id: null, now: randomBytes(9).toString('base64url'), at: now, n: 0, last: '', in: true };
      else {
        const first = !(await getJson(`visit:seen:${who}`));
        if (first) await setJson(`visit:seen:${who}`, 1, leftToday());
        const lang = /^([a-z]{2,3})\b/i.exec(String(req.headers['accept-language'] ?? ''))?.[1]?.toLowerCase() ?? '';
        const r = await pool.query(
          `INSERT INTO visits (day, first, source, campaign, landing, country, lang, device) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [day, first, sourceOf(said), tagOf(said.c), nameOf(k, said.n, said.m), countryOf(said.z), lang, device]);
        v = { id: String(r.rows[0].id), now: randomBytes(9).toString('base64url'), at: now, n: 0, last: '' };
      }
    }
    if (k === 'signup') v.up = true;
    if (said.m || k === 'signin' || k === 'signup') v.in = true;
    if (config.appUse && v.in && !v.up && v.id) { await pool.query('DELETE FROM visits WHERE id=$1', [v.id]); v.id = null; }
    const name = nameOf(k, said.n, v.in), what = `${k} ${name}`, app = k === 'open' || k === 'play';
    if (app && v.in) await pool.query('INSERT INTO visit_sums (day, kind, app, n) VALUES ($1,$2,$3,1) ON CONFLICT (day, kind, app) DO UPDATE SET n = visit_sums.n + 1', [day, k, name]);
    const step = v.id && !(config.appUse && v.in && k !== 'signup') && k !== 'stay' && !(app && v.in) && what !== v.last && v.n < STEPS_MAX;
    if (step) { v.n++; v.last = what; await pool.query('INSERT INTO visit_steps (visit_id, n, kind, name) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [v.id, v.n, k, name]); }
    // An account that was there before; the one made in this very visit stays a newcomer's.
    if (v.id && !(config.appUse && v.in && k !== 'signup')) await pool.query(
      `UPDATE visits SET long=$2, steps=$3, opened = opened OR $4, played = played OR $5, login = login OR $6, signup = signup OR $7, member = member OR $8,
              last_kind = CASE WHEN $9 THEN $10 ELSE last_kind END, last_name = CASE WHEN $9 THEN $11 ELSE last_name END WHERE id=$1`,
      [v.id, bandOf(now - v.at), v.n, k === 'open', k === 'play', k === 'login' || k === 'signup', k === 'signup', !!v.in && !v.up, !!step, k, name]);
    if (today() === day) await setJson(`visit:${who}`, v, Math.min(PAUSE_MS, leftToday()));
    await hereNow(v.now, now);
  });
}
/** Never in the way of the request it belongs to: what cannot be noted is not noted. Only the kind of error is logged. */
const noteSafe = (req: FastifyRequest, k: Kind, said: Partial<Said> = {}) => note(req, k, said).catch((e) => { req.server.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'a visit was not noted'); });

/** Somebody signed in: 'signup' when the account was made just now. Only joins a visit that goes on; no account is kept with it. */
export async function noteSignIn(req: FastifyRequest, userId: string): Promise<void> {
  if (!config.visits) return;
  const fresh = await pool.query(`SELECT 1 FROM users WHERE id=$1 AND created_at > now() - interval '30 seconds'`, [userId]).then((r) => !!r.rowCount, () => null);
  if (fresh !== null) await noteSafe(req, fresh ? 'signup' : 'signin');
}

export async function tidyVisits(): Promise<void> {
  await pool.query('DELETE FROM visits WHERE day < current_date - $1::int', [KEEP_DAYS]);
  await pool.query('DELETE FROM visit_sums WHERE day < current_date - $1::int', [KEEP_DAYS]);
}

/** The first look of an admin on a day goes into the staff log. */
async function logLook(admin: string): Promise<void> {
  const seen = await pool.query(`SELECT 1 FROM mod_log WHERE actor=$1 AND action='visits-viewed' AND at >= date_trunc('day', now()) LIMIT 1`, [admin]);
  if (!seen.rowCount) await tx((c) => logAction(c, admin, 'visits-viewed', null));
}

const DIMS = ['source', 'campaign', 'landing', 'country', 'device', 'lang'] as const;
const Ask = z.object({
  days: z.coerce.number().int().min(1).max(KEEP_DAYS).default(7),
  who: z.enum(['new', 'members', 'all']).default('new'),
  by: z.enum(DIMS).optional(), is: z.string().max(80).optional(),
});
const WHO = { new: 'NOT v.member', members: 'v.member', all: 'true' };

// Rules for whoever adds to this file:
// 1. No account, device, address or anything a person typed is ever kept with a visit, and nothing is stored in the browser.
// 2. A new kind of step goes to a security read first and gets its line on the Privacy page (apps/web/info/legal.ts).
export function visitRoutes(app: FastifyInstance) {
  // Sent as plain text, which a browser may send from the information site, and while a page closes, with no question first.
  // No log line either: with its time and address it would find the visit.
  app.post('/visit', { bodyLimit: 1024, logLevel: 'silent' }, async (req, reply) => {
    if (config.visits) {
      let raw: unknown = req.body;
      if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
      const said = Said.safeParse(raw);
      if (!said.success) return reply.code(400).send({ error: 'bad request' });
      await noteSafe(req, said.data.k, said.data);
    }
    return reply.code(204).send();
  });

  app.get('/mod/admin/visits', { preHandler: [requireDevice, staff('admin')] }, async (req, reply) => {
    const { days, who, by, is } = Ask.parse(req.query);
    reply.header('cache-control', 'no-store');
    if (!config.visits) return { on: false, days };
    await logLook(req.session!.userId);
    // `by` is one of the column names above, never the caller's own text.
    const span = (back: number) => `FROM visits v WHERE v.day > (now() AT TIME ZONE 'utc')::date - ${back + 1} * $1::int AND v.day <= (now() AT TIME ZONE 'utc')::date - ${back} * $1::int
      AND ${WHO[who]} AND ($2::text IS NULL OR ${by ? `v.${by}` : "''"} = $2)`;
    const from = span(0);
    const args = [days, by ? is ?? '' : null];
    const q = async (sql: string, a: unknown[] = args) => (await pool.query(sql, a)).rows;
    const num = (r: Record<string, unknown>, ...k: string[]) => Object.fromEntries(k.map((x) => [x, Number(r[x] ?? 0)]));
    const SUMS = `count(*) AS visits, count(*) FILTER (WHERE v.first) AS visitors, count(*) FILTER (WHERE v.steps > 1) AS further, count(*) FILTER (WHERE v.opened) AS opened,
      count(*) FILTER (WHERE v.played) AS played, count(*) FILTER (WHERE v.login) AS login, count(*) FILTER (WHERE v.signup) AS signup`;
    const [sums] = await q(`SELECT ${SUMS}, percentile_disc(0.5) WITHIN GROUP (ORDER BY v.long) AS long ${from}`);
    // The same number of days before, to compare with; nothing when they reach back further than what is kept.
    const [before] = 2 * days > KEEP_DAYS ? [null] : await q(`SELECT count(*) AS visits, count(*) FILTER (WHERE v.first) AS visitors, count(*) FILTER (WHERE v.signup) AS signup
      ${span(1)}`);
    const perDay = await q(`SELECT d::date::text AS day, coalesce(x.visits, 0) AS visits, coalesce(x.signup, 0) AS signup
      FROM generate_series((now() AT TIME ZONE 'utc')::date - $1::int + 1, (now() AT TIME ZONE 'utc')::date, interval '1 day') d
      LEFT JOIN (SELECT v.day, count(*) AS visits, count(*) FILTER (WHERE v.signup) AS signup ${from} GROUP BY v.day) x ON x.day = d::date ORDER BY d`);
    const groups: Record<string, unknown[]> = {};
    for (const dim of DIMS) groups[dim] = (await q(`SELECT v.${dim} AS name, ${SUMS} ${from} GROUP BY v.${dim} ORDER BY count(*) DESC, v.${dim} LIMIT 25`)).map((r) => ({ name: String(r.name), ...num(r, 'visits', 'played', 'signup', 'further') }));
    const last = await q(`SELECT v.last_kind AS kind, v.last_name AS name, count(*) AS visits ${from} AND NOT v.signup GROUP BY 1, 2 ORDER BY count(*) DESC, 1, 2 LIMIT 15`);
    const pages = await q(`SELECT s.name, count(DISTINCT s.visit_id) AS visits FROM visit_steps s JOIN (SELECT v.id ${from}) x ON x.id = s.visit_id WHERE s.kind = 'page' GROUP BY s.name ORDER BY 2 DESC, 1 LIMIT 25`);
    const apps = await q(`SELECT s.name, count(DISTINCT s.visit_id) FILTER (WHERE s.kind = 'open') AS opened, count(DISTINCT s.visit_id) FILTER (WHERE s.kind = 'play') AS played
      FROM visit_steps s JOIN (SELECT v.id ${from}) x ON x.id = s.visit_id WHERE s.kind IN ('open','play') GROUP BY s.name ORDER BY 2 DESC, 1 LIMIT 25`);
    // The same for people with an account, per day and with no visit behind it: so not with a choice of visits.
    const used = by ? [] : (await pool.query(`SELECT app, coalesce(sum(n) FILTER (WHERE kind = 'open'), 0) AS opened, coalesce(sum(n) FILTER (WHERE kind = 'play'), 0) AS played
      FROM visit_sums WHERE day > (now() AT TIME ZONE 'utc')::date - $1::int GROUP BY app ORDER BY 2 DESC, 1 LIMIT 25`, [days])).rows;
    // Ids are random, so within a day the order says nothing.
    const recent = await q(`SELECT v.*, v.day::text AS date, (SELECT json_agg(json_build_array(s.kind, s.name) ORDER BY s.n) FROM visit_steps s WHERE s.visit_id = v.id) AS list ${from} ORDER BY v.day DESC, v.id LIMIT 50`);
    // New accounts of the same days, counted from what the server knows anyway; not joined to any visit.
    const [acc] = await q(`SELECT count(*) AS made, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM conversation_devices c JOIN conversation_devices o ON o.conversation_id = c.conversation_id AND o.user_id <> c.user_id WHERE c.user_id = u.id)) AS chat,
        count(*) FILTER (WHERE u.created_at < now() - interval '1 day') AS old, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM devices d WHERE d.user_id = u.id AND d.last_seen > u.created_at + interval '1 day')) AS back
      FROM users u WHERE NOT u.official AND (u.created_at AT TIME ZONE 'utc')::date > (now() AT TIME ZONE 'utc')::date - $1::int`, [days]);
    return {
      on: true, at: Date.now(), days, who, members: !config.appUse,
      sums: num(sums!, 'visits', 'visitors', 'further', 'opened', 'played', 'login', 'signup', 'long'),
      now: (await tableAll<[string, number]>('visits-now')).filter(([, t]) => t > Date.now() - NOW_MS).length,
      before: before ? num(before, 'visits', 'visitors', 'signup') : null,
      perDay: perDay.map((r) => ({ day: String(r.day), ...num(r, 'visits', 'signup') })),
      groups,
      last: last.map((r) => ({ kind: String(r.kind), name: String(r.name), ...num(r, 'visits') })),
      pages: pages.map((r) => ({ name: String(r.name), ...num(r, 'visits') })),
      apps: apps.map((r) => ({ app: String(r.name), ...num(r, 'opened', 'played') })),
      used: used.map((r) => ({ app: String(r.app), ...num(r, 'opened', 'played') })),
      accounts: num(acc!, 'made', 'chat', 'old', 'back'),
      recent: recent.map((r) => ({
        id: String(r.id), day: String(r.date), source: String(r.source), campaign: String(r.campaign), country: String(r.country), lang: String(r.lang), device: String(r.device),
        long: Number(r.long), member: r.member === true, played: r.played === true, signup: r.signup === true, steps: r.list ?? [],
      })),
    };
  });
}
