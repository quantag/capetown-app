// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import pg from 'pg';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20 });

/** `always`: apply schema.sql even when it was applied before (FORCE_MIGRATE=1 does the same for a start). */
export async function migrate(always = process.env.FORCE_MIGRATE === '1'): Promise<void> {
  const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  // One node at a time: two nodes that start together would otherwise create the same table at the same moment,
  // and one of them would fail. The second waits here and then finds everything in place.
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock($1)', [MIGRATE_LOCK]);
    try {
      // Only when the tables are not yet what this version wants: creating and changing tables takes locks that
      // the requests of the nodes already running would wait for, so a node that joins or restarts leaves them be.
      const hash = createHash('sha256').update(sql).digest('hex');
      const known = (await c.query(`SELECT to_regclass('schema_state') IS NOT NULL AS there`)).rows[0].there
        && (await c.query('SELECT hash FROM schema_state')).rows[0]?.hash === hash;
      if (known && !always) return;
      await c.query(sql);
      await c.query('INSERT INTO schema_state (one, hash) VALUES (true, $1) ON CONFLICT (one) DO UPDATE SET hash = $1, at = now()', [hash]);
    } finally { await c.query('SELECT pg_advisory_unlock($1)', [MIGRATE_LOCK]).catch(() => {}); }
  } finally { c.release(); }
}
const MIGRATE_LOCK = 7_411_001;

/** A key that all API nodes share (table node_secrets): made by the first node that asks, the same for all after. */
export async function sharedSecret(name: string, make: () => Buffer): Promise<Buffer> {
  await pool.query('INSERT INTO node_secrets (name, value) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [name, make()]);
  return (await pool.query('SELECT value FROM node_secrets WHERE name=$1', [name])).rows[0].value as Buffer;
}

/**
 * The account the API is signed in to the database with: its name, and whether it has rights beyond its own
 * tables (superuser, may create databases or accounts). The API must run on a limited account; deploy/db-roles.sh
 * makes one and deploy/server-setup.sh switches a new install to it.
 */
export async function dbAccount(): Promise<{ name: string; limited: boolean }> {
  const { rows } = await pool.query(`SELECT rolname AS name, NOT (rolsuper OR rolcreatedb OR rolcreaterole) AS limited FROM pg_roles WHERE rolname = current_user`);
  return { name: rows[0]?.name ?? '?', limited: rows[0]?.limited === true };
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
