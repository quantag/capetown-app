// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { cleanupState } from './jobs.js';
import { sessionFromToken } from './auth.js';
import Fastify, { type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { ZodError } from 'zod';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { config } from './config.js';
import { api } from './api.js';
import { ws } from './ws.js';
import { rateLimit } from './ratelimit.js';

/** Believes X-Forwarded-For only from the configured number of proxies in front of the API. */
function trustProxy(): (addr: string, hop: number) => boolean {
  return (_addr, hop) => hop < config.trustProxyHops;
}

/** What the information site's games pages may ask for: the public halls of fame and how often games are played. */
const INFO_ROUTES = new Set(['/fame/public', '/plays']);

export async function buildApp() {
  // Request logs keep the method and path only: query strings can hold emails and signed attachment links.
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      serializers: { req: (req) => ({ method: req.method, url: (req.url ?? '').split('?')[0] }) },
    },
    bodyLimit: 8 * 1024 * 1024,
    trustProxy: trustProxy(),
  });
  const allow = { origin: config.corsOrigins, credentials: false, methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE'] };
  const allowInfo = { ...allow, origin: [...config.corsOrigins, config.infoOrigin], methods: ['GET', 'HEAD', 'POST'] };
  await app.register(cors, () => (req: FastifyRequest, done: (e: Error | null, o: typeof allow) => void) =>
    done(null, config.infoOrigin && INFO_ROUTES.has(req.url.split('?')[0]) ? allowInfo : allow));
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });
  // PostgreSQL's ways of saying "this value cannot be stored or compared": a zero byte in text, text that is not a
  // number, date or id, a value out of range or too long. That is the caller's mistake, not the server's.
  const BAD_VALUE = new Set(['22021', '22P02', '22P05', '22001', '22003', '22007', '22008', '22023', '54000', '54001']);
  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof ZodError) return reply.code(400).send({ error: 'bad request', issues: err.issues.slice(0, 20).map((i) => ({ path: i.path, message: i.message })) });
    if (typeof err?.code === 'string' && BAD_VALUE.has(err.code)) return reply.code(400).send({ error: 'bad request' });
    const status = Number(err?.statusCode) || 500;
    // The caller's mistakes (bad JSON, too large, refused) are not errors of the server: one short line at most,
    // so that nobody can fill the log by sending rubbish. A real server error is logged without the request's
    // content: the kind of error and where it happened.
    if (status >= 500) req.log.error({ err: String(err?.code ?? err?.name ?? 'error'), at: String(err?.stack ?? '').split('\n').slice(1, 4).map((l: string) => l.trim()).join(' | ') }, 'request failed');
    return reply.code(status).send({ error: status < 500 ? String(err?.message ?? 'bad request').slice(0, 200) : 'internal error' });
  });
  // Bodies are read and parsed before a route can check who is asking. So a large body is only accepted from a
  // caller whose session is real (one lookup, before a byte of the body is read); everyone else may send a small
  // one, which is all that signing in needs. File uploads carry their own signed link and are checked there.
  const UNSIGNED_BODY_MAX = 64 * 1024;
  app.addHook('onRequest', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || req.url.startsWith('/attachments/')) return;
    const len = Number(req.headers['content-length'] ?? 0);
    if (!(len > UNSIGNED_BODY_MAX) && !req.headers['transfer-encoding']) return;
    const h = req.headers.authorization;
    const known = h?.startsWith('Bearer ') ? await sessionFromToken(h.slice(7)).catch(() => null) : null;
    if (!known) return reply.code(413).send({ error: 'too large' });
  });
  rateLimit(app);
  // "cleanup" says only whether the housekeeping jobs keep their deadlines (jobs.ts); no details.
  // "since" is when this process started: the monitor tells a restart loop by it (monitor-core.ts).
  const since = Date.now();
  app.get('/health', async () => ({ ok: true, since, cleanup: cleanupState() }));
  // Alerts the monitor prepared for the check from outside (monitor.ts, "sealed"): finished push requests that say
  // "the server cannot be reached" and nothing else. Whoever holds them can send exactly those, for some hours.
  // Only the holder of MONITOR_TOKEN gets them; to everybody else the address does not exist.
  app.get('/monitor/sealed', async (req, reply) => {
    const sha = (v: string) => createHash('sha256').update(v).digest();
    const got = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1] ?? '';
    if (config.monitorToken.length < 32 || !timingSafeEqual(sha(got), sha(config.monitorToken))) return reply.code(404).send({ error: 'not found' });
    try {
      return reply.header('cache-control', 'no-store').type('application/json').send(await readFile(config.monitorSealed, 'utf8'));
    } catch {
      return reply.code(503).send({ error: 'not ready' });
    }
  });
  await app.register(api);
  await app.register(ws);
  return app;
}
