// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Runs every test in this folder:  pnpm test  (in apps/web), or  node test/run.mjs [name ...]
// Two kinds live here. Files that import from 'vitest' are run by vitest. The others are plain programs that print
// their checks and end with an exit code; vitest counted every one of them as failed, because they end the process
// themselves. Each is run by tsx on its own, and one that fails makes the whole run fail.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), web = join(here, '..');
const only = process.argv.slice(2);
const files = readdirSync(here).filter((f) => f.endsWith('.test.ts') && (!only.length || only.some((n) => f.startsWith(n)))).sort();
const withVitest = files.filter((f) => /from 'vitest'/.test(readFileSync(join(here, f), 'utf8')));
const programs = files.filter((f) => !withVitest.includes(f));
// tsx is a tool of the server package; the tests here have always been run with that one.
const tsx = join(web, '..', 'server', 'node_modules', '.bin', 'tsx');
const run = (cmd, args) => spawnSync(cmd, args, { cwd: web, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', shell: process.platform === 'win32' });
const failed = [];

for (const f of programs) {
  const r = run(tsx, [join('test', f)]);
  const ok = r.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${f}`);
  if (!ok) { failed.push(f); console.log(`${r.stdout ?? ''}${r.stderr ?? ''}`.split('\n').filter((l) => !/: true\s*$|^ok\s/.test(l)).slice(-25).map((l) => `      ${l}`).join('\n')); }
}
if (withVitest.length) {
  const r = spawnSync('pnpm', ['exec', 'vitest', 'run', ...withVitest.map((f) => join('test', f))], { cwd: web, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) failed.push('vitest');
}
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(', ')}` : `\nAll ${files.length} test files passed.`);
process.exit(failed.length ? 1 : 0);
