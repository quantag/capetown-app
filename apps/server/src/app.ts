// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { ZodError } from 'zod';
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
  app.get('/health', async () => ({ ok: true }));
  await app.register(api);
  await app.register(ws);
  return app;
}
