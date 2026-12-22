// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import pg from 'pg';
import { readFileSync } from 'node:fs';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20 });

export async function migrate(): Promise<void> {
  const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(sql);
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
