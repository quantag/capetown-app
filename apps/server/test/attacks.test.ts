// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { OTHER, hostSums, scanOf } from '../src/attacks.js';
import { isWave } from '../src/monitor-core.js';

describe('what is kept of an attack', () => {
  it('sorts scans by what they look for, and keeps nothing of the path', () => {
    const want: Record<string, string> = {
      '/wp-login.php': 'WordPress', '/blog/wp-includes/x': 'WordPress', '/xmlrpc.php': 'WordPress', '/.env': 'Secrets', '/api/.git/config': 'Secrets', '/backup.sql': 'Secrets', '/dump.sql.gz': 'Secrets',
      '/phpmyadmin/index.php': 'Admin pages', '/admin': 'Admin pages', '/a.php': 'Other programs', '/x/%2e%2e/%2e%2e/etc/passwd': 'Commands', '/$%7bjndi:ldap': 'Commands',
      '/apps/tools/admin/': OTHER, '/me/new-route': OTHER, '/%zz': OTHER, '/administration-of-things': OTHER,
    };
    for (const [path, word] of Object.entries(want)) expect([path, scanOf(path)]).toEqual([path, word]);
  });
  it('takes little time for hostile paths', () => {
    const t = Date.now();
    for (const x of ['union ', '/.', '../', '<', '$', 'wp-']) for (let i = 0; i < 200; i++) scanOf(x.repeat(5000));
    expect(Date.now() - t).toBeLessThan(1000);
  });
  it("reads the host's numbers by name and drops the rest", () => {
    const now = Date.parse('2026-12-28T12:30:00Z');
    const got = hostSums({ at: now - 1000, seen: { a: 1 }, hours: {
      '2026-12-28T12': { WordPress: 3, 'ssh-try': 5, 'ssh-ban': 1, evil: 9, Secrets: '7', Commands: -1 }, '2026-12-28T13': { WordPress: 1 }, '2026-12-01T10': { WordPress: 1 }, "x'": { WordPress: 1 }, '2026-12-28T11': null } }, now)!;
    expect(got.at).toBe(now - 1000);
    expect(got.rows.map((r) => r.slice(1).join(' ')).sort()).toEqual(['site WordPress 3', 'ssh Bans 1', 'ssh Failed tries 5']);
    for (const bad of [null, 5, 'x', {}, { hours: 3 }]) expect(hostSums(bad, now)).toBe(null);
  });
  it('calls it a wave far above the usual only', () => {
    expect([isWave(999, 0), isWave(1000, 0), isWave(1000, 100), isWave(1001, 100), isWave(50_000, 9000)]).toEqual([false, true, false, true, false]);
  });
});
