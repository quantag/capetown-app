// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isNew, isOwn, share } from './newcomer.js';
import type { FastifyInstance } from 'fastify';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect, isIP } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool } from './db.js';
import { activeRole } from './mod.js';
import { getJson, giveBack, setJson, take } from './shared.js';
import { HOST, OwnAddresses, addresses, barred, lineMark, ownNames, sshHello } from './ssh.js';

/**
 * The checks of the Monitor tool (Apps, Tools): does a web site answer, does a server answer at its SSH port. A browser
 * cannot ask another site that, so this server asks for it, once per request, and says what came back:
 *  - a web site: the status of the answer (200, 404, 503 ...), how long it took, and until when its certificate is
 *    good and whether it fits the name. One GET; the body of the answer is never read, and nothing of it or of its
 *    headers is passed on. A redirect is not followed;
 *  - an API (a health address of a service): the same, and if the person wants, whether its answer holds a text or
 *    a value at a place in its JSON. Then up to 64 KB of the answer are read, compared here and forgotten: the caller
 *    learns yes or no, never the answer. Not on this server's own addresses, except for admins;
 *  - a server: whether something at the port greets as an SSH server does, how long that took, and the name of the
 *    program it gives in its greeting (which it tells everybody). Nothing is sent to it.
 *
 * The list of what somebody watches is on their devices only. Nothing asks from here by itself, and no result is kept.
 * What is kept, for 14 days as for the SSH client, is one row per account, address and day (probe_lines, with the
 * sealed mark of ssh.ts; cli.ts, check-who): the day somebody complains about requests from this server's address,
 * the account can be found.
 *
 * Something that asks any address on request can be turned against others, so:
 *  - only accounts, on an approved device: every account with CHECKS=all, else only admins;
 *  - only public addresses: nothing on this machine, in its container network or behind it. The name is looked up once
 *    and the request goes to the address that was checked;
 *  - this server's own addresses: for everybody only the front page ("/", no query) of a web site at 80 or 443 (people
 *    here watch sites that live on this server, and its status and certificate tell nothing new). Every other path
 *    and port there only for admins, as in ssh.ts: the request comes from this machine's own network;
 *  - only http and https, at 80, 443 or a port from 1024 on. Only GET, with no header and no body of the caller's
 *    choosing, and an answer of one number: no way to send something somewhere, and little to learn about a stranger's
 *    site that a browser would not show;
 *  - few questions: per account, per address of the caller, per target over all accounts (so that many accounts
 *    together do not load one site), and to few different places a day, so that it is no tool for searching the net.
 *    Counted in the shared store (shared.ts), for all API nodes together. Each node also holds only so many checks at
 *    one moment.
 */
const TIMEOUT_MS = 10_000;
const MIN = 60_000, DAY = 24 * 60 * MIN;
interface Limits { minute: number; /** Different places a day. */ places: number }
const ANYBODY: Limits = { minute: 60, places: 40 }, ADMIN: Limits = { minute: 240, places: 1000 };
/** Several accounts behind one address (a family, an office) together. */
const ONE_ADDRESS = 180;
/** One name, and one address (many sites can live at one), over everybody but the admins. */
const ONE_NAME = 12, ONE_PLACE = 120;
/** Says who asks, with the page that explains it, so that the owner of a site can tell these visits from others. */
const AGENT = `GateCape-Monitor/1.0${config.infoOrigins[0] ? ` (+${config.infoOrigins[0]}/apps/tools/monitor/)` : ''}`;
/** Checks under way on this node at one moment: each holds a connection for up to ten seconds. */
const AT_ONCE = 200;
let underWay = 0;

export type Why = 'name' | 'private' | 'own' | 'not-yet' | 'port' | 'timeout' | 'refused' | 'unreachable' | 'tls' | 'not-http' | 'not-ssh';
export interface Result {
  /** Something answered as asked. For a web site whatever its status says. */
  up: boolean;
  /** Milliseconds from opening the connection to the answer. */
  ms?: number;
  /** A web site's status. */
  status?: number;
  /** Its certificate: good until (seconds), and whether it is trusted and fits the name; `why` is the library's word when not. */
  cert?: { until: number; ok: boolean; why?: string };
  /** The greeting of an SSH server. */
  hello?: string;
  /** An API whose answer was to hold a text or a value: does it. `miss` says why not; the answer itself is never passed on. */
  match?: boolean;
  miss?: 'text' | 'not-json' | 'field' | 'value' | 'long';
  why?: Why;
}

/**
 * What the answer of an API is to hold: a piece of text anywhere in it, or a value at a place in its JSON
 * (`path` as status or checks.db.status). The comparison is made here; the caller learns yes or no. `status`: the
 * one status that is good (without it every 2xx is); `ms`: an answer slower than this counts as bad. Those two are
 * judged where the result is judged (the app, watch.ts).
 */
export const Want = z.object({ status: z.number().int().min(100).max(599).optional(), ms: z.number().int().min(50).max(10_000).optional(), text: z.string().min(1).max(200).optional(), path: z.string().regex(/^[A-Za-z0-9_-]{1,40}(\.[A-Za-z0-9_-]{1,40}){0,5}$/).optional(), equals: z.string().max(200).optional() }).strict()
  .refine((w) => !(w.text !== undefined && w.path !== undefined) && (w.equals === undefined) === (w.path === undefined), 'text, or path with equals');
export type Want = z.infer<typeof Want>;
export const AskShape = z.union([
  z.object({ kind: z.literal('web'), url: z.string().min(8).max(600) }),
  z.object({ kind: z.literal('api'), url: z.string().min(8).max(600), want: Want.optional() }),
  z.object({ kind: z.literal('ssh'), host: z.string().min(1).max(253), port: z.number().int().min(1).max(65535) }),
]);
const Ask = AskShape;
/** How much of an API's answer is read for the comparison. A health address answers in a few lines. */
const BODY_MAX = 64 * 1024;
/** Does the answer hold what was asked for. */
export function holds(body: string, want: Want): { match: boolean; miss?: Result['miss'] } {
  if (want.text !== undefined) return body.includes(want.text) ? { match: true } : { match: false, miss: 'text' };
  let at: unknown;
  try { at = JSON.parse(body); } catch { return { match: false, miss: 'not-json' }; }
  for (const key of want.path!.split('.')) {
    if (at === null || typeof at !== 'object' || !Object.prototype.hasOwnProperty.call(at, key)) return { match: false, miss: 'field' };
    at = (at as Record<string, unknown>)[key];
  }
  if (at !== null && typeof at === 'object') return { match: false, miss: 'value' };
  return String(at) === want.equals ? { match: true } : { match: false, miss: 'value' };
}

/** What a web address asks for, or null when it is none that is checked here. */
export function webTarget(text: string): { host: string; port: number; secure: boolean; path: string; hostHeader: string } | null {
  let u: URL;
  try { u = new URL(text); } catch { return null; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) return null;
  const host = u.hostname.replace(/^\[|\]$/g, ''), secure = u.protocol === 'https:', port = u.port ? Number(u.port) : secure ? 443 : 80;
  if (!(isIP(host) || HOST.test(host))) return null;
  if (port !== 80 && port !== 443 && port < 1024) return null;
  return { host: host.toLowerCase().replace(/\.$/, ''), port, secure, path: `${u.pathname}${u.search}`, hostHeader: u.host };
}

const fault = (e: NodeJS.ErrnoException | null, secure: boolean): Why => {
  const code = String(e?.code ?? '');
  if (code === 'ECONNREFUSED') return 'refused';
  if (code === 'ETIMEDOUT' || code === 'ABORT_ERR') return 'timeout';
  if (code.startsWith('HPE_')) return 'not-http';
  if (secure && (code.startsWith('ERR_SSL') || code.startsWith('ERR_TLS') || code === 'EPROTO' || code === 'ECONNRESET')) return 'tls';
  return 'unreachable';
};

/**
 * One GET to the address that was checked, with the name the caller wrote; the answer's first line is all that is
 * read. Only for an API whose answer is to hold something (`want`), up to BODY_MAX of it is read, compared here and
 * forgotten.
 */
export function askWeb(dest: string, t: NonNullable<ReturnType<typeof webTarget>>, timeoutMs = TIMEOUT_MS, want?: Want): Promise<Result> {
  return new Promise((done) => {
    const began = Date.now();
    let over = false;
    const end = (r: Result) => { if (over) return; over = true; clearTimeout(late); req.destroy(); done(r); };
    const req = (t.secure ? httpsRequest : httpRequest)({
      host: dest, port: t.port, path: t.path, method: 'GET', agent: false,
      headers: { host: t.hostHeader, 'user-agent': AGENT, accept: want ? 'application/json, text/plain;q=0.9, */*;q=0.5' : '*/*', 'accept-encoding': 'identity', connection: 'close' },
      // The certificate is looked at here and reported, and the request goes on either way: what comes back is a number.
      ...(t.secure ? { servername: isIP(t.host) ? undefined : t.host, rejectUnauthorized: false } : {}),
    });
    const late = setTimeout(() => end({ up: false, why: 'timeout' }), timeoutMs);
    req.on('response', (res) => {
      const ms = Date.now() - began, r: Result = { up: true, ms, status: res.statusCode ?? 0 };
      if (t.secure) {
        const s = res.socket as TLSSocket, c = s.getPeerCertificate?.(), until = Date.parse(c?.valid_to ?? '');
        if (until) r.cert = { until: Math.floor(until / 1000), ok: s.authorized, ...(s.authorized ? {} : { why: String(s.authorizationError ?? 'error').slice(0, 60) }) };
      }
      if (!want || (want.text === undefined && want.path === undefined)) { res.destroy(); return end(r); }
      const got: Buffer[] = [];
      let size = 0;
      res.on('data', (b: Buffer) => { size += b.length; if (size > BODY_MAX) { res.destroy(); end({ ...r, match: false, miss: 'long' }); } else got.push(b); });
      res.on('end', () => end({ ...r, ...holds(Buffer.concat(got).toString('utf8'), want) }));
      res.on('error', () => end({ up: false, why: 'unreachable' }));
    });
    req.on('error', (e: NodeJS.ErrnoException) => end({ up: false, why: fault(e, t.secure) }));
    req.end();
  });
}

/** Waits for the greeting of an SSH server and sends nothing. */
export function askSsh(dest: string, port: number, timeoutMs = TIMEOUT_MS): Promise<Result> {
  return new Promise((done) => {
    const began = Date.now();
    let over = false, got = Buffer.alloc(0), met = false;
    const s = connect({ host: dest, port });
    const end = (r: Result) => { if (over) return; over = true; clearTimeout(late); s.destroy(); done(r); };
    const late = setTimeout(() => end({ up: false, why: met ? 'not-ssh' : 'timeout' }), timeoutMs);
    s.on('connect', () => { met = true; });
    s.on('data', (b: Buffer) => {
      got = Buffer.concat([got, b]);
      const is = sshHello(got);
      if (is === 'no') return end({ up: false, why: 'not-ssh' });
      if (is === 'more') return;
      const line = /^SSH-[\x20-\x7e]{1,120}/m.exec(got.toString('latin1'))?.[0];
      end({ up: true, ms: Date.now() - began, ...(line ? { hello: line } : {}) });
    });
    s.on('error', (e: NodeJS.ErrnoException) => end({ up: false, why: met ? 'not-ssh' : fault(e, false) }));
    s.on('close', () => end({ up: false, why: met ? 'not-ssh' : 'unreachable' }));
  });
}

const busy = (reply: { code: (n: number) => { header: (k: string, v: number) => { send: (b: unknown) => unknown } } }) =>
  reply.code(429).header('retry-after', 60).send({ error: 'Too many checks in a short time. Please wait a minute.' });

export type WebTarget = NonNullable<ReturnType<typeof webTarget>>;
export interface Target { web: WebTarget | null; host: string; port: number; /** An API: what its answer is to hold, if anything. */ want?: Want }
/** Reads what is asked for; a string is the reason why it is nothing that is checked here. */
export function targetOf(ask: z.infer<typeof AskShape>): Target | string {
  if (ask.kind === 'web' || ask.kind === 'api') {
    const web = webTarget(ask.url);
    return web ? { web, host: web.host, port: web.port, ...(ask.kind === 'api' && ask.want ? { want: ask.want } : {}) } : 'This is not a web address that can be checked.';
  }
  if (!(isIP(ask.host) || HOST.test(ask.host))) return 'This is not an address of a server.';
  return { web: null, host: ask.host.toLowerCase().replace(/\.$/, ''), port: ask.port };
}

let own: OwnAddresses | null = null;
/** Is this one of the addresses this server itself has (its own names, its other nodes). False while they are not known yet. */
export const isOwnAddress = (ip: string): boolean => !!own?.known?.has(ip);
/** Where the request for a target goes, after the checks of the address; or why it does not go anywhere. */
export async function placeOf(t: Target, admin: boolean): Promise<{ dest: string } | { why: Why }> {
  const found = await addresses(t.host);
  if (!found.length) return { why: 'name' };
  // Every address is checked, not only the one that is used: a name that leads inside as well is not a public one.
  // The front page of a web site at its usual ports tells nothing new, also on this server. Anything else there is
  // for admins: such a request comes from this machine's own network, and a path or query of the caller's choosing
  // could reach something that trusts local addresses. So is a question about what the answer holds: yes or no
  // to a text of the caller's choosing would read a page out piece by piece.
  const everybodys = !!t.web && (t.port === 80 || t.port === 443) && t.web.path === '/' && t.want?.text === undefined && t.want?.path === undefined;
  const no = config.sshRelayPrivate ? null : barred(found, admin || everybodys, own?.known ?? null);
  if (no) return { why: no };
  return { dest: found.find((a) => isIP(a) === 4) ?? found[0]! };
}
/** The request itself. Null: this node holds as many as it can at this moment. */
export async function askTarget(t: Target, dest: string): Promise<Result | null> {
  if (underWay >= AT_ONCE) return null;
  underWay++;
  try { return t.web ? await askWeb(dest, t.web, TIMEOUT_MS, t.want) : await askSsh(dest, t.port); } finally { underWay--; }
}
/** May these checks be used by this account at all. */
export const mayCheck = async (userId: string): Promise<{ admin: boolean; ok: boolean }> => { const admin = (await activeRole(userId)) === 'admin'; return { admin, ok: admin || config.checks === 'all' }; };
export const ONE_PLACE_A_MINUTE = ONE_PLACE;
/** One more of the different places an account may have checked in a day; false when the day's are used up. */
export const takePlace = async (userId: string, admin: boolean): Promise<boolean> =>
  (admin || !(await isOwn(userId)) || (await take('probe:places-own', config.own.linesPerDay, DAY))) && take(`probe:places:${userId}`, admin ? ADMIN.places : share(await isNew(userId), ANYBODY.places), DAY);
export const givePlaceBack = (userId: string): Promise<void> => giveBack(`probe:places:${userId}`);

export async function probes(app: FastifyInstance) {
  if (config.checks === 'off') return;
  own = new OwnAddresses(ownNames(), config.sshOwnAddresses);
  const lookOwn = async (): Promise<void> => {
    await own!.look().catch(() => {});
    setTimeout(() => void lookOwn(), own!.known ? 3_600_000 : 60_000).unref();
  };
  void lookOwn();

  app.post('/probe', { preHandler: requireDevice }, async (req, reply) => {
    const s = req.session!, t = targetOf(Ask.parse(req.body));
    const { admin, ok } = await mayCheck(s.userId);
    if (!ok) return reply.code(403).send({ error: 'On this server the Monitor is for its administrators.', code: 'admins' });
    if (typeof t === 'string') return reply.code(400).send({ error: t });
    const max = admin ? ADMIN : ANYBODY, ip = callerAddress(req.ip);
    reply.header('cache-control', 'no-store');

    if (!(await take(`probe:u:${s.userId}`, share(s.fresh, max.minute), MIN)) || (!admin && !(await take(`probe:ip:${ip}`, ONE_ADDRESS, MIN)))) {
      req.log.warn({ user: s.userId }, 'check refused: too many');
      return busy(reply);
    }
    if (!admin && !(await take(`probe:n:${t.host}`, ONE_NAME, MIN))) return busy(reply);

    const at = await placeOf(t, admin);
    if ('why' in at) return { up: false, why: at.why } satisfies Result;
    const { dest } = at;
    if (!admin && !(await take(`probe:a:${dest}`, ONE_PLACE, MIN))) return busy(reply);

    // The first question of the day to a place: counted among the places of the account, and written down.
    const place = `probe:p:${s.userId}:${dest}:${t.port}`;
    if (!(await getJson<number>(place))) {
      if (!(await takePlace(s.userId, admin))) {
        req.log.warn({ user: s.userId }, 'check refused: too many places');
        return reply.code(429).header('retry-after', 3600).send({ error: 'This account has checked very many different addresses today. Please try again tomorrow.' });
      }
      await pool.query('INSERT INTO probe_lines (user_id, target) VALUES ($1,$2)', [s.userId, lineMark(dest, t.port)]);
      await setJson(place, 1, DAY);
    }
    return (await askTarget(t, dest)) ?? busy(reply);
  });
}
