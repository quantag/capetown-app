// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The cluster's statement about itself (deploy/cluster/cluster.py): its name, its id and its four certificates, signed
// by its signing key. It is public and the same for everybody, so nobody has to be signed in to read it; an app that
// knows the fingerprint of the cluster's root can check that it speaks to this cluster.
//
// The API only hands on what root wrote into a folder it cannot write to. It holds no key of the cluster, signs nothing
// and checks nothing: a statement is worth what its signatures are worth to whoever reads it.
import type { FastifyInstance } from 'fastify';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { config } from './config.js';

const Published = z.object({
  statement: z.string().min(2).max(200_000),
  sig: z.object({ ed25519: z.string().regex(/^[A-Za-z0-9+/=]{80,100}$/), mldsa65: z.string().regex(/^[A-Za-z0-9+/=]{4000,5000}$/) }).strict(),
}).strict();
export type Published = z.infer<typeof Published>;

let kept: { at: number; is: Published | null } | null = null;

/** What the first server published, or null where there is no cluster (yet). Read again at most every ten seconds. */
export async function statement(now = Date.now()): Promise<Published | null> {
  if (kept && now - kept.at < 10_000) return kept.is;
  let is: Published | null = null;
  try { is = Published.parse(JSON.parse(await readFile(join(config.controlDir, 'state', 'cluster.json'), 'utf8'))); } catch { /* none, or not ours */ }
  kept = { at: now, is };
  return is;
}

export async function cluster(app: FastifyInstance) {
  app.get('/cluster', async (_req, reply) => {
    const s = await statement();
    if (!s) return reply.code(404).send({ error: 'This server belongs to no cluster yet.', code: 'no_cluster' });
    return reply.header('cache-control', 'no-store').send(s);
  });
}
