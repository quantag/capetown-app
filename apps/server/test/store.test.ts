// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The storage module, group by group: what each function does, and what the tables enforce for it today. The second
// part is the list another store has to keep by itself. Needs a database: run with STORE_TEST=1 and DATABASE_URL set
// against a database that may be written to; skipped otherwise.
import { describe, expect, it } from 'vitest';

const on = process.env.STORE_TEST === '1';
process.env.DATABASE_URL ??= 'postgres://nobody@127.0.0.1:1/none';
const { migrate, pool } = await import('../src/db.js');
const store = await import('../src/store/index.js');
if (on) await migrate();

describe.skipIf(!on)('plays', () => {
  const game = `t${Date.now() % 1e9}`;
  it('counts from one, and tells every game counted', async () => {
    expect((await store.plays.all())[game]).toBeUndefined();
    expect(await store.plays.count(game)).toBe(1);
    expect(await store.plays.count(game)).toBe(2);
    expect((await store.plays.all())[game]).toBe(2);
  });
  it('loses none of many at the same moment', async () => {
    const before = (await store.plays.all())[game]!;
    const got = await Promise.all(Array.from({ length: 40 }, () => store.plays.count(game)));
    expect((await store.plays.all())[game]).toBe(before + 40);
    expect(new Set(got).size).toBe(40);
  });
  it('gives numbers, also large ones', async () => {
    await pool.query('UPDATE game_plays SET n = 5000000000 WHERE game = $1', [game]);
    expect(await store.plays.count(game)).toBe(5000000001);
  });
  it('what the table enforces: one row per game, and a number in it', async () => {
    await expect(pool.query('INSERT INTO game_plays (game, n) VALUES ($1, 1)', [game])).rejects.toThrow(/duplicate/);
    await expect(pool.query('INSERT INTO game_plays (game, n) VALUES ($1, NULL)', [game + 'x'])).rejects.toThrow(/null/);
    await pool.query('DELETE FROM game_plays WHERE game = $1', [game]);
  });
});
