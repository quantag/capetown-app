// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Which addresses a node on another server does not have (NODE_AWAY), and that Apache keeps exactly those at home.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

process.env.NODE_AWAY = '1';
process.env.DATABASE_URL ??= 'postgres://nobody@127.0.0.1:1/none';

it('has no line and no check that people choose the target of', async () => {
  const { pool } = await import('../src/db.js');
  (pool as { query: unknown }).query = async () => ({ rows: [{ value: Buffer.alloc(32) }], rowCount: 1 });
  const { buildApp } = await import('../src/app.js');
  const away = (await buildApp()).printRoutes({ commonPrefix: false });
  const { config } = await import('../src/config.js');
  (config as { away: boolean }).away = false;
  const home = (await buildApp()).printRoutes({ commonPrefix: false });
  const only = (/^HOME_ONLY="([^"]+)"/m.exec(readFileSync(new URL('../../../deploy/nodes.sh', import.meta.url), 'utf8')) ?? [])[1]!.split(' ');
  const tops = (t: string) => new Set([...t.matchAll(/^(?:├──|└──) (\/[a-z-]*)/gm)].map((m) => m[1]!));
  const a = tops(away), missing = [...tops(home)].filter((p) => !a.has(p));
  expect(missing.length).toBeGreaterThan(5);
  expect(missing.filter((p) => !only.includes(p))).toEqual([]);
});
