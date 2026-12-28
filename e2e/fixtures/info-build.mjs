// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Builds the information site into a folder, for the tests that serve it as the web server does. Vite lets one build
// of a project run at a time and refuses a second; tests run side by side, so a refused build waits and tries again.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const WEB = fileURLToPath(new URL('../../apps/web', import.meta.url));

export function buildInfo(dir) {
  for (let n = 0; ; n++) {
    const r = spawnSync('npx', ['vite', 'build', '--config', 'vite.info.config.ts', '--outDir', dir, '--emptyOutDir', '--logLevel', 'warn'], { cwd: WEB, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] });
    if (r.status === 0) return;
    if (n < 30 && /another Vite build process/.test(r.stderr ?? '')) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000); continue; }
    process.stderr.write(r.stderr ?? ''); throw new Error('The information site did not build.');
  }
}
