// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { backendPicture } from './backend.js';
import { config } from './config.js';
import { pool, tx } from './db.js';
import { activeRole, logAction, staff } from './mod.js';
import { putChallenge, rpOf, verifyAssertion } from './passkeys.js';
import { locked, take } from './shared.js';

/**
 * The app "Server" (Apps, Tools, for the admin only): the servers right now, and the few things that can be done to
 * them: restart an API node, the calls or the monitor; take a node out of the balancer and put it back; how many nodes
 * run on this server.
 *
 * This process does none of that itself and has no right to. It puts a small file into a folder, and deploy/control.py,
 * a service on the machine, does what it finds there if it is in its own fixed list, and writes down how the servers
 * are. Without that service (switched off, or a server without it) the app shows the servers and has no buttons.
 *
 * Every press needs the passkey: the challenge is made for exactly one action (POST /control/ask), and what is done is
 * read from the challenge's own row, not from the answer (POST /control/do). Each one is in the staff log.
 *
 * Only on the nodes of the first server (config.away, HOME_ONLY in deploy/nodes.sh): only they have the folder.
 */
const NODE = /^[a-z][a-z0-9-]{0,20}$/;
const DATA = /^[a-z0-9][a-z0-9-]{0,39}$/;
const DOS = ['restart', 'out', 'in', 'count', 'data-on', 'data-off', 'copies-on', 'copies-off', 'data-limit', 'data-undo'] as const;
const Action = z.discriminatedUnion('do', [
  z.object({ do: z.literal('restart'), to: z.union([z.literal('calls'), z.literal('monitor'), z.string().regex(/^api-[1-9]$/)]) }).strict(),
  z.object({ do: z.literal('out'), to: z.string().regex(NODE) }).strict(),
  z.object({ do: z.literal('in'), to: z.string().regex(NODE) }).strict(),
  z.object({ do: z.literal('count'), to: z.string().regex(/^[1-9]$/) }).strict(),
  // Data nodes (deploy/mirror). A wish names one by its name and a fixed thing; "data-off", "copies-off" and
  // "data-limit" are done by the service a day later and can be called back with "data-undo" until then.
  z.object({ do: z.enum(['data-on', 'data-off', 'copies-on', 'copies-off', 'data-undo']), to: z.string().regex(DATA) }).strict(),
  z.object({ do: z.literal('data-limit'), to: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39} [1-9][0-9]{0,4}$/) }).strict(),
]);
export type Action = z.infer<typeof Action>;

/** The service writes every 10 seconds; after this long without a word it counts as not running. */
const SILENT_MS = 45_000;
const RUNS = ['running', 'restarting', 'exited', 'paused', 'created', 'dead', 'missing', 'away', 'other'] as const;
const HOW = ['ok', 'last', 'gone', 'room', 'memory', 'busy', 'failed', 'limit', 'waits'] as const;
const N = z.number().nonnegative().finite();
const Facts = { run: z.enum(RUNS).catch('other'), since: N, restarts: N, mem: N, health: z.enum(['', 'healthy', 'unhealthy', 'starting']).catch('') };
const Done = z.object({ do: z.enum(DOS), to: z.string().max(46), at: N });
/** Fields by name, like everything the admin's pages show: what else the file may hold one day does not get out. */
const State = z.object({
  at: N, docker: z.boolean(), most: N,
  nodes: z.array(z.object({ name: z.string().regex(NODE), id: z.string().max(64), away: z.boolean(), ready: z.boolean(), out: z.boolean(), ...Facts })).max(300),
  services: z.array(z.object({ name: z.enum(['db', 'redis', 'calls', 'monitor']), ...Facts })).max(10),
  disk: z.object({ free: N, total: N }),
  // The drives of the machine. `at` is where one is mounted; a service of before this was added sends none.
  drives: z.array(z.object({ at: z.string().max(80), total: N, free: N, used: N, holds: z.array(z.enum(['system', 'database', 'files'])).max(3), pc: N.default(0), pcUsed: N.default(0) })).max(12).catch([]),
  doing: Done.extend({ id: z.string().max(32) }).nullable(),
  done: z.array(Done.extend({ id: z.string().max(32), ended: N, how: z.enum(HOW).catch('failed') })).max(50),
  // Wishes for data nodes that wait their day: `due` is when the service does them unless they are called back.
  waiting: z.array(Done.extend({ id: z.string().max(32), due: N })).max(20).catch([]).default([]),
});
export type Door = z.infer<typeof State>;

/** A name is one line of plain text: letters, digits, spaces and a few signs. Empty: the name is taken away. */
const ServerName = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  name: z.string().max(80).transform((x) => x.replace(/\s+/g, ' ').trim()).pipe(z.string().max(40).regex(/^[\p{L}\p{N} ._()#+-]*$/u)),
}).strict();
async function serverNames(): Promise<Record<string, string>> {
  return Object.fromEntries((await pool.query("SELECT id, name FROM servers WHERE name <> '' ORDER BY id LIMIT 50")).rows.map((r) => [String(r.id), String(r.name)]));
}

/**
 * What the other servers do for this one, as the programs that look after them wrote it down (tables services and
 * storage_policy, deploy/mirror). Fields by name and numbers only: a row's `facts` is not handed on as it is.
 */
const FACTS = ['files', 'bytes', 'free', 'total', 'room', 'left', 'trialAt'] as const;
async function serverServices() {
  const [rows, policy] = await Promise.all([
    pool.query('SELECT server, kind, of, state, at, note, facts FROM services ORDER BY server, kind LIMIT 200'),
    pool.query('SELECT copies FROM storage_policy WHERE id = 1'),
  ]);
  return {
    services: rows.rows.map((r) => ({
      server: String(r.server), kind: String(r.kind), of: String(r.of), state: String(r.state), at: r.at ? new Date(r.at).getTime() : 0, note: String(r.note).slice(0, 200),
      facts: Object.fromEntries(FACTS.map((k) => [k, Number(r.facts?.[k])]).filter(([, v]) => Number.isFinite(v as number) && (v as number) >= 0)) as Partial<Record<(typeof FACTS)[number], number>>,
      trial: r.facts?.trial === 'ok' || r.facts?.trial === 'bad' ? (r.facts.trial as 'ok' | 'bad') : '',
    })),
    copies: Number(policy.rows[0]?.copies ?? 0),
  };
}

/** What the service on the machine wrote last. Null: there is none, or it is silent. */
export async function door(now = Date.now()): Promise<Door | null> {
  try {
    const s = State.parse(JSON.parse(await readFile(join(config.controlDir, 'state', 'state.json'), 'utf8')));
    return now - s.at < SILENT_MS ? s : null;
  } catch {
    return null;
  }
}

/** Why this cannot be done right now, or null. The service looks again itself, under its own lock. */
export function refusal(d: Door, a: Action): string | null {
  if (d.doing) return 'Something is being done already. Wait until it has ended.';
  const here = d.nodes.filter((n) => !n.away), works = (n: Door['nodes'][number]) => !n.out && n.ready;
  if (a.do === 'count') {
    const n = Number(a.to);
    if (n > d.most) return `This server takes ${d.most} nodes at most.`;
    if (n === here.length) return 'There are that many already.';
    return n > here.length || here.slice(0, n).some(works) ? null : 'None of the nodes that would be left answers and gets requests. Put one back first.';
  }
  if (a.do === 'restart' && (a.to === 'calls' || a.to === 'monitor')) return null;
  // Wishes for data nodes: whether the node exists, and the rest, is decided by the service alone.
  if (a.do.startsWith('data-') || a.do.startsWith('copies-')) return null;
  const n = d.nodes.find((x) => x.name === a.to);
  if (!n) return 'There is no such node any more.';
  const other = here.some((x) => x !== n && works(x));
  if (a.do === 'restart') return n.away ? 'A node on another server is restarted there.' : here.length > 1 && works(n) && !other ? 'This is the last node of this server that answers and gets requests, so it goes on.' : null;
  if (a.do === 'in') return n.out ? null : 'This node gets requests already.';
  if (n.out) return 'This node is out already.';
  return other ? null : 'This is the last node of this server that answers, so it stays.';
}

/** An admin, without asking when the passkey was used: these routes ask for it themselves, for this very action. */
async function admin(req: FastifyRequest, reply: FastifyReply) {
  const s = req.session!;
  if ((await activeRole(s.userId)) !== 'admin') return reply.code(404).send({ error: 'not found' });
  // The support account can be opened with a one-time code (official.ts).
  if (s.official) return reply.code(403).send({ error: 'Not from the support account.' });
}
const NO_DOOR = { error: 'This server does not take commands from the app right now.', code: 'no_door' };

export async function control(app: FastifyInstance) {
  app.get('/control', { preHandler: [requireDevice, staff('admin')] }, async (_req, reply) => {
    reply.header('cache-control', 'no-store');
    const [picture, d, names, run] = await Promise.all([backendPicture(), door(), serverNames().catch(() => ({})), serverServices().catch(() => ({ services: [], copies: 0 }))]);
    return { ...picture, door: d, names, ...run };
  });

  // The admin's own name for a server: a label on their page and nothing else. It is asked for like the page itself
  // (an admin whose passkey was used in the last minutes). The staff log says that a server was named and which, never
  // the name: a name may be the hoster's or the person's own word for the machine, and it stays on the admin's page.
  app.put('/control/name', { preHandler: [requireDevice, staff('admin')] }, async (req, reply) => {
    const { id, name } = ServerName.parse(req.body), u = req.session!.userId;
    if (req.session!.official) return reply.code(403).send({ error: 'Not from the support account.' });
    if (!(await take(`control-name:${u}`, 30, 3_600_000))) return reply.code(429).send({ error: 'Too many tries. Please wait an hour.' });
    // Only a server that is known gets a name: the two that are there before any row is, a row of the storage side, or a
    // node that runs elsewhere. A row for anything else would stay for good, since nothing here deletes.
    const known = id === 'main' || id === 'mirror' || (await door())?.nodes.some((n) => n.away && n.id === id)
      || (await pool.query('SELECT 1 FROM servers WHERE id = $1 UNION ALL SELECT 1 FROM services WHERE server = $1 LIMIT 1', [id])).rowCount;
    if (!known) return reply.code(404).send({ error: 'There is no such server.' });
    await tx(async (c) => {
      await logAction(c, u, 'server-named', null, id);
      // A row is never taken away here: the storage side keeps its own facts in it
      await c.query('INSERT INTO servers (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = excluded.name', [id, name]);
      // No more rows than there can be servers
      if (Number((await c.query('SELECT count(*)::int AS n FROM servers')).rows[0].n) > 50) throw Object.assign(new Error('There are too many servers in the list.'), { statusCode: 409 });
    });
    reply.header('cache-control', 'no-store');
    return { names: await serverNames() };
  });

  app.post('/control/ask', { preHandler: [requireDevice, admin] }, async (req, reply) => {
    const action = Action.parse(req.body), u = req.session!.userId;
    if (!(await take(`control:${u}`, 30, 3_600_000))) return reply.code(429).send({ error: 'Too many tries. Please wait an hour.' });
    const d = await door();
    if (!d) return reply.code(503).send(NO_DOOR);
    const no = refusal(d, action);
    if (no) return reply.code(409).send({ error: no });
    // A passkey that a recovery key added counts here after a week, as for an identity reset (ownsign.ts).
    const allow = (await pool.query(`SELECT id, transports FROM passkeys WHERE user_id=$1 AND NOT COALESCE(by_key_at > now() - interval '7 days', false)`, [u])).rows;
    if (!allow.length) return reply.code(403).send({ error: 'This passkey was added with the recovery key less than 7 days ago. Until then it cannot be used for the servers; on the server itself everything can be done.' });
    const rp = await rpOf(u);
    const options = await generateAuthenticationOptions({ rpID: rp, userVerification: 'required', allowCredentials: allow.map((p) => ({ id: p.id, transports: p.transports })) });
    await putChallenge(options.challenge, 'control', u, 2, { rp, action, session: req.session!.tokenHash.toString('base64url') });
    return options;
  });

  app.post('/control/do', { preHandler: [requireDevice, admin] }, async (req, reply) => {
    const { response } = z.object({ response: z.record(z.string(), z.any()) }).strict().parse(req.body);
    const u = req.session!.userId;
    const by = await verifyAssertion(response, 'control', u);
    const young = by && (await pool.query(`SELECT 1 FROM passkeys WHERE id=$1 AND by_key_at > now() - interval '7 days'`, [by.passkey])).rowCount;
    if (!by || young || by.data?.session !== req.session!.tokenHash.toString('base64url')) return reply.code(401).send({ error: 'This passkey was not accepted.' });
    const action = Action.parse(by.data.action);
    // The passkey was used just now: the page may go on reading, as after any other confirmation.
    await pool.query('UPDATE sessions SET fresh_at=now(), passkey_at=now(), passkey_id=$2 WHERE token_hash=$1', [req.session!.tokenHash, by.passkey]);
    return locked('control', async () => {
      const d = await door();
      if (!d) return reply.code(503).send(NO_DOOR);
      const no = refusal(d, action);
      if (no) return reply.code(409).send({ error: no });
      // Written down first: what cannot be written down is not done.
      await tx((c) => logAction(c, u, `server-${action.do}`, null, action.to));
      const id = randomBytes(16).toString('hex'), folder = join(config.controlDir, 'ask'), half = join(folder, `${id}.new`);
      try {
        await writeFile(half, JSON.stringify({ do: action.do, to: action.to, at: Date.now() }), { flag: 'wx', mode: 0o600 });
        await rename(half, join(folder, `${id}.json`));
      } catch (e) {
        await rm(half, { force: true }).catch(() => {});
        req.log.error({ err: String((e as { code?: string })?.code ?? 'error') }, 'the ask for the server could not be written');
        return reply.code(503).send(NO_DOOR);
      }
      req.log.info({ do: action.do, to: action.to }, 'asked the server');
      return { id };
    });
  });
}
