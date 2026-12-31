// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHmac, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { ATTACK_SQL } from './attack-sql.js';
import { requireDevice, sessionFromToken } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { logAction, staff } from './mod.js';
import { count, getJson, locked, setJson } from './shared.js';

/**
 * Attacks: how often this server refuses what looks like one, for the admin's Analytics app. Reading only: nothing here
 * blocks anybody (ratelimit.ts, fail2ban and the firewall do).
 *
 * Sums, always on: per hour, a kind and a word from the lists below, and how many. Nothing of a person is in them, and
 * nothing the caller sent: no path, no email, no name, no code, no token.
 *   signin  a sign-in, second step or recovery code that was refused     scan   an address asked for that only a search for holes asks for
 *   limit   a request limit was reached, by the rule's name              token  a sign-in that has ended, was made up or is missing (mostly old installed apps)
 *   site    scans of the web sites, counted by the host (deploy/attacks-host.py)     ssh  failed tries and bans at the SSH port, from there too
 *
 * Addresses, only with ATTACK_ADDRESSES=1 (config.ts): an address whose sign-ins and scans were refused 50 times within
 * an hour is kept for 14 days with the day and the number, in a table that joins to nothing. Before that it exists only
 * as a keyed hash in the shared store, until the hour ends. A caller with a real session is never noted with an address.
 */
export const SUM_DAYS = 90, SOURCE_DAYS = 14;
const FROM = 50;
const HOUR = 3_600_000;
/** Addresses kept a day at most, the busiest ones: a flood from everywhere must not fill the table. */
const SOURCES_A_DAY = 200;

/** The sign-in by its address: the words that are kept. Refusals elsewhere are not a sign-in's. */
const SIGN_IN: Record<string, string> = {
  '/auth/google': 'Google', '/auth/passkey/options': 'Passkey', '/auth/passkey/verify': 'Passkey', '/auth/recovery': 'Recovery code', '/auth/confirm': 'Confirmation',
  '/auth/link-code': 'Code of a new device', '/auth/service-code': 'Support code', '/auth/qr': 'QR code', '/auth/qr/claim': 'QR code',
};
/** What a search for holes asks for. deploy/attacks-host.py has the same list for the web server's logs; change both together. */
const SCANS: [string, RegExp][] = [
  ['Commands', /\.\.\/|\/etc\/passwd|\/bin\/(ba)?sh|cgi-bin|\$\{|<script|union(\+| |\/\*).{0,20}select/i],
  ['WordPress', /\/(wp-[a-z]+|wordpress|xmlrpc\.php)/i],
  ['Secrets', /\/\.(env|git|aws|ssh|svn|ds_store|htpasswd|htaccess|vscode|docker)|\/(id_rsa|config\.(json|php|ya?ml)|credentials|secrets?\.(json|ya?ml))|\.(sql|bak|pem)(\.gz)?$/i],
  ['Admin pages', /^\/(phpmyadmin|pma|adminer|admin|administrator|manager\/html|cpanel|solr|actuator|jenkins|console|telescope|_profiler|server-status|boaform|hnap1)(\/|\.|$)/i],
  ['Other programs', /\.(php\d?|aspx?|jspx?|cgi)$/i],
];
export const OTHER = 'Other addresses';
/** The kind of hole somebody looks for, by the path; "other" for a path that is only unknown. */
export function scanOf(path: string): string {
  let p = path.slice(0, 500);
  try { p = decodeURIComponent(p); } catch { /* as it came */ }
  return SCANS.find(([, re]) => re.test(p))?.[0] ?? OTHER;
}

// ---------- counting ----------
/** What was counted since the last write, about a minute ago at most. The words come from fixed lists, so this stays small. */
let sums = new Map<string, number>();
let sources = new Map<string, number>();
const hourOf = (t: number) => new Date(Math.floor(t / HOUR) * HOUR).toISOString();
const add = (kind: string, what: string) => { const k = `${hourOf(Date.now())}|${kind}|${what}`; sums.set(k, (sums.get(k) ?? 0) + 1); };

async function hourKey(): Promise<string> {
  const name = `attack:key:${hourOf(Date.now()).slice(0, 13)}`, had = await getJson<string>(name);
  if (had) return had;
  return locked('attack-key', async () => {
    const now = await getJson<string>(name);
    if (now) return now;
    const made = randomBytes(32).toString('base64url');
    await setJson(name, made, HOUR - (Date.now() % HOUR));
    return made;
  });
}
/** One more refusal for this address. It is written down only from the fiftieth in the hour on. */
async function suspect(req: FastifyRequest, kind: 'signin' | 'scan'): Promise<void> {
  if (!config.attackAddresses || req.session) return;
  const h = req.headers.authorization;
  // A server that tells unknown sessions to wait (auth.ts: restored, or still empty) throws here: that is an unknown session too.
  if (h?.startsWith('Bearer ') && (await sessionFromToken(h.slice(7)).catch(() => null))) return;
  const address = callerAddress(req.ip), hash = createHmac('sha256', await hourKey()).update(address).digest('base64url').slice(0, 22);
  const { n } = await count(`attack:${hash}`, HOUR - (Date.now() % HOUR));
  if (n < FROM) return;
  const k = `${new Date().toISOString().slice(0, 10)}|${kind}|${address}`;
  if (sources.has(k) || sources.size < 1000) sources.set(k, (sources.get(k) ?? 0) + (n === FROM ? FROM : 1));
}
const suspectSafe = (req: FastifyRequest, kind: 'signin' | 'scan') => { suspect(req, kind).catch(() => { /* the sum has it */ }); };

/** From ratelimit.ts: a limit was reached. Only the one for guessing codes speaks against an address; many people share the others. */
export function noteLimit(req: FastifyRequest, rule: string): void {
  add('limit', rule);
  if (rule === 'second-step') suspectSafe(req, 'signin');
}

/** Writes down what was counted. What cannot be written now is kept for the next time. */
export async function flushAttacks(): Promise<void> {
  const s = sums, a = sources;
  sums = new Map(); sources = new Map();
  let crowded = false;
  try {
    for (const [k, n] of s) {
      const [hour, kind, what] = k.split('|');
      await pool.query('INSERT INTO attack_sums (hour, kind, what, n) VALUES ($1,$2,$3,$4) ON CONFLICT (hour, kind, what) DO UPDATE SET n = attack_sums.n + $4', [hour, kind, what, n]);
      s.delete(k);
    }
    for (const [k, n] of a) {
      const [day, kind, address] = k.split('|');
      await pool.query('INSERT INTO attack_sources (day, address, kind, n) VALUES ($1,$2,$3,$4) ON CONFLICT (day, address, kind) DO UPDATE SET n = attack_sources.n + $4', [day, address, kind, n]);
      a.delete(k);
      crowded = true;
    }
    if (crowded) await pool.query(`DELETE FROM attack_sources s USING (SELECT day, address, kind, row_number() OVER (PARTITION BY day ORDER BY n DESC, address, kind) AS place
      FROM attack_sources WHERE day >= (now() AT TIME ZONE 'utc')::date - 1) x WHERE x.place > $1 AND s.day = x.day AND s.address = x.address AND s.kind = x.kind`, [SOURCES_A_DAY]);
  } catch {
    for (const [k, n] of s) sums.set(k, (sums.get(k) ?? 0) + n);
    for (const [k, n] of a) if (sources.size < 1000) sources.set(k, (sources.get(k) ?? 0) + n);
  }
}

export async function tidyAttacks(): Promise<void> {
  await pool.query('DELETE FROM attack_sums WHERE hour < now() - make_interval(days => $1)', [SUM_DAYS]);
  // Switched off: the ones that were kept go too.
  await pool.query(`DELETE FROM attack_sources WHERE day < (now() AT TIME ZONE 'utc')::date - $1::int`, [config.attackAddresses ? SOURCE_DAYS : -1]);
}

// ---------- what the host counted ----------
/** Sums the host's own small program wrote (deploy/attacks-host.py), picked by name and capped. A number only ever rises, so reading twice adds nothing. */
export function hostSums(raw: unknown, now = Date.now()): { at: number; rows: [hour: string, kind: string, what: string, n: number][] } | null {
  const f = raw as { at?: unknown; hours?: unknown } | null;
  if (!f || typeof f !== 'object' || !f.hours || typeof f.hours !== 'object') return null;
  const words: Record<string, [string, string]> = { 'ssh-try': ['ssh', 'Failed tries'], 'ssh-ban': ['ssh', 'Bans'], ...Object.fromEntries(SCANS.map(([w]) => [w, ['site', w] as [string, string]])) };
  const rows: [string, string, string, number][] = [];
  for (const [h, kinds] of Object.entries(f.hours).slice(0, 100)) {
    const t = /^\d{4}-\d\d-\d\dT\d\d$/.test(h) ? Date.parse(`${h}:00:00Z`) : NaN;
    if (!(t > now - 4 * 24 * HOUR && t <= now) || !kinds || typeof kinds !== 'object') continue;
    for (const [w, [kind, what]] of Object.entries(words)) {
      const n = (kinds as Record<string, unknown>)[w];
      if (typeof n === 'number' && Number.isInteger(n) && n > 0) rows.push([new Date(t).toISOString(), kind, what, Math.min(n, 1e9)]);
    }
  }
  const at = Number(f.at);
  return { at: at > 0 && at <= now + HOUR ? at : 0, rows };
}
async function hostFile() {
  try { const t = await readFile(config.attacksHost, 'utf8'); return t.length < 500_000 ? hostSums(JSON.parse(t)) : null; } catch { return null; }
}
/** With servers of several hosts the busiest one's number stands, not their sum. */
export async function readHost(): Promise<void> {
  for (const r of (await hostFile())?.rows ?? []) await pool.query('INSERT INTO attack_sums (hour, kind, what, n) VALUES ($1,$2,$3,$4) ON CONFLICT (hour, kind, what) DO UPDATE SET n = GREATEST(attack_sums.n, $4)', r);
}

/** Before the routes: sees every answer. */
export function watchAttacks(app: FastifyInstance): void {
  app.addHook('onResponse', async (req, reply) => {
    const status = reply.statusCode;
    if (status < 400 || req.method === 'OPTIONS') return;
    if (status === 404 && req.is404) {
      const what = scanOf((req.url ?? '').split(/[?#]/)[0]!);
      add('scan', what);
      // An address that is only unknown may be asked for by an old version of our own app.
      if (what !== OTHER) suspectSafe(req, 'scan');
    } else if (status === 401 || status === 403) {
      const route = req.routeOptions.url ?? '', how = Object.hasOwn(SIGN_IN, route) ? SIGN_IN[route]! : null;
      // The confirmation asks for a session first: without one the refusal is an ended sign-in, not a guess.
      if (how && (req.session || route !== '/auth/confirm')) { add('signin', how); suspectSafe(req, 'signin'); }
      else if (status === 401) add('token', req.headers.authorization ? 'Ended or made up' : 'None');
    }
  });
  const timer = setInterval(() => { void flushAttacks(); }, 60_000);
  timer.unref();
  app.addHook('onClose', async () => { clearInterval(timer); await flushAttacks(); });
}

async function logLook(admin: string): Promise<void> {
  const seen = await pool.query(`SELECT 1 FROM mod_log WHERE actor=$1 AND action='attacks-viewed' AND at >= date_trunc('day', now()) LIMIT 1`, [admin]);
  if (!seen.rowCount) await tx((c) => logAction(c, admin, 'attacks-viewed', null));
}

// Rules for whoever adds to this file (security read, 2026-12-28):
// 1. Nothing a caller typed or sent is kept or logged: words come from the lists above.
// 2. An address is never looked up at an outside service, and no link leads to one. A push says a number, never an address.
export function attackRoutes(app: FastifyInstance) {
  app.get('/mod/admin/attacks', { preHandler: [requireDevice, staff('admin')] }, async (req, reply) => {
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(SUM_DAYS).default(7) }).parse(req.query);
    reply.header('cache-control', 'no-store');
    await logLook(req.session!.userId);
    await flushAttacks();
    const from = `hour >= date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc' - make_interval(days => $1::int - 1)`;
    const q = async (sql: string) => (await pool.query(sql, [days])).rows;
    const step = days === 1 ? 'hour' : 'day';
    const series = await q(`SELECT s.t AT TIME ZONE 'utc' AS at, coalesce(sum(a.n), 0) AS n
      FROM generate_series(date_trunc('day', now() AT TIME ZONE 'utc') - make_interval(days => $1::int - 1), date_trunc('${step}', now() AT TIME ZONE 'utc'), interval '1 ${step}') s(t)
      LEFT JOIN attack_sums a ON date_trunc('${step}', a.hour AT TIME ZONE 'utc') = s.t AND ${ATTACK_SQL} GROUP BY s.t ORDER BY s.t`);
    const list = await q(`SELECT kind, what, sum(n) AS n FROM attack_sums WHERE ${from} GROUP BY kind, what ORDER BY 3 DESC, 1, 2 LIMIT 100`);
    const [now] = (await pool.query(`SELECT coalesce(sum(n) FILTER (WHERE hour >= t.day), 0) AS today, coalesce(sum(n) FILTER (WHERE hour < t.day), 0) / 7 AS usual
      FROM attack_sums, (SELECT date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc' AS day) t WHERE hour >= t.day - interval '7 days' AND ${ATTACK_SQL}`)).rows;
    const from2 = `day > (now() AT TIME ZONE 'utc')::date - $1::int`;
    const found = config.attackAddresses ? await q(`SELECT address, sum(n) AS n, max(day)::text AS last, bool_or(kind = 'signin') AS signin, bool_or(kind = 'scan') AS scan FROM attack_sources WHERE ${from2} GROUP BY address ORDER BY 2 DESC, 1 LIMIT 50`) : null;
    return {
      at: Date.now(), days, step, today: Number(now?.today ?? 0), usual: Math.round(Number(now?.usual ?? 0)),
      series: series.map((r) => ({ at: new Date(r.at).toISOString(), n: Number(r.n) })),
      list: list.map((r) => ({ kind: String(r.kind), what: String(r.what), n: Number(r.n) })),
      addresses: found?.map((r) => ({ address: String(r.address), n: Number(r.n), last: String(r.last), signin: r.signin === true, scan: r.scan === true })) ?? null,
      host: (await hostFile())?.at ?? null,
    };
  });
}
