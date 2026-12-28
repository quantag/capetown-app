// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Uploaded files without a browser: rows in the database, bytes in stores, files from before the table, deleting,
// the clean-up, and copying between the stores of two servers. The checks are in apps/server/test/files.test.ts.
import { spawnSync } from 'node:child_process';
const r = spawnSync('node', ['--import', 'tsx', 'test/files.test.ts'], { cwd: new URL('../apps/server/', import.meta.url), encoding: 'utf8', timeout: 120000 });
process.stdout.write(r.stdout ?? '');
if (r.status !== 0) { process.stdout.write(`FAIL file checks (exit ${r.status})\n${(r.stderr ?? '').slice(-2000)}\n`); process.exit(1); }
