// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Server-side checks without a browser: removal from calls is retried and confirmed, cleanup jobs record failures
// and alert, an open report loses its readable text after 30 days. The checks are in apps/server/test.
import { spawnSync } from 'node:child_process';
const r = spawnSync('node', ['--import', 'tsx', 'test/housekeeping.test.ts'], { cwd: new URL('../apps/server/', import.meta.url), encoding: 'utf8', timeout: 120000 });
process.stdout.write(r.stdout ?? '');
if (r.status !== 0) { process.stdout.write(`FAIL housekeeping checks (exit ${r.status})\n${(r.stderr ?? '').slice(-2000)}\n`); process.exit(1); }
