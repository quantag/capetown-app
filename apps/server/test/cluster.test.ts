// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The cluster's statement: the API hands on what root published and nothing that is not one.
import Fastify from 'fastify';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.DATABASE_URL ??= 'postgres://nobody@127.0.0.1:1/none';
const dir = mkdtempSync(join(tmpdir(), 'cluster-'));
process.env.CONTROL_DIR = dir;
mkdirSync(join(dir, 'state'));
const file = join(dir, 'state', 'cluster.json');
const { cluster, statement } = await import('../src/cluster.js');
const good = { statement: JSON.stringify({ v: 1, name: 'home' }), sig: { ed25519: 'A'.repeat(88), mldsa65: 'B'.repeat(4412) } };

describe('GET /cluster', () => {
  it('says so where there is no cluster, hands on a statement, and nothing else', async () => {
    const app = Fastify();
    await app.register(cluster);
    expect((await app.inject('/cluster')).statusCode).toBe(404);
    writeFileSync(file, JSON.stringify(good));
    expect(await statement(Date.now() + 11_000)).toEqual(good);
    const r = await app.inject('/cluster');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual(good);
    expect(r.headers['cache-control']).toBe('no-store');
    // A file with more in it than a statement (a key that got there by a mistake, say) is not handed on.
    writeFileSync(file, JSON.stringify({ ...good, key: 'x' }));
    expect(await statement(Date.now() + 22_000)).toBeNull();
    writeFileSync(file, JSON.stringify({ ...good, sig: { ed25519: 'A'.repeat(88) } }));
    expect(await statement(Date.now() + 33_000)).toBeNull();
    writeFileSync(file, 'not json');
    expect(await statement(Date.now() + 44_000)).toBeNull();
    rmSync(file);
    expect(await statement(Date.now() + 55_000)).toBeNull();
    await app.close();
  });
});
