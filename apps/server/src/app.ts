// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import Fastify from 'fastify';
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
  await app.register(cors, { origin: config.corsOrigins, credentials: false, methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE'] });
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });
  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof ZodError) return reply.code(400).send({ error: 'bad request', issues: err.issues });
    app.log.error(err);
    return reply.code((err as any).statusCode ?? 500).send({ error: (err as any).statusCode ? err.message : 'internal error' });
  });
  rateLimit(app);
  // "since" is when this process started: the monitor tells a restart loop by it (monitor-core.ts).
  const since = Date.now();
  app.get('/health', async () => ({ ok: true, since }));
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
