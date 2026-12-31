// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// No new SQL outside the storage module (src/store). store-left.json names the files that still reach the database
// themselves; the list may only get shorter. A file that moved its last query into the module leaves the list in the
// same change, and a file that is not on it never gets on it.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..', 'src');
const left: string[] = JSON.parse(readFileSync(join(__dirname, 'store-left.json'), 'utf8'));
// db.ts is the module's own ground (the pool, the schema); it is not "the rest of the server".
const reaches = (f: string) => /from '(\.\.?\/)+db\.js'|\.query\(|\bsql`/.test(readFileSync(join(src, f), 'utf8'));
// Every folder of src but the module's own, so that new SQL cannot begin in a folder nobody looks at.
const walk = (d: string): string[] => readdirSync(join(src, d), { withFileTypes: true }).flatMap((e) => {
  const p = d ? `${d}/${e.name}` : e.name;
  return e.isDirectory() ? (p === 'store' ? [] : walk(p)) : e.name.endsWith('.ts') ? [p] : [];
});
const now = walk('').filter((f) => f !== 'db.ts' && reaches(f)).sort();

describe('the storage module is the only new way to the database', () => {
  it('no file outside src/store began to reach the database itself', () => {
    expect(now.filter((f) => !left.includes(f))).toEqual([]);
  });
  it('a file that stopped doing so is taken off the list', () => {
    expect(left.filter((f) => !now.includes(f))).toEqual([]);
  });
  it('the list never grows', () => {
    expect(left.length).toBeLessThanOrEqual(48);
    expect([...left].sort()).toEqual(left);
  });
  it('the module hands out no database types', () => {
    for (const f of readdirSync(join(src, 'store'))) {
      const s = readFileSync(join(src, 'store', f), 'utf8');
      for (const line of s.split('\n').filter((l) => /^export (async )?function/.test(l))) expect(line, `${f}: ${line}`).not.toMatch(/PoolClient|QueryResult|pg\./);
    }
  });
});
