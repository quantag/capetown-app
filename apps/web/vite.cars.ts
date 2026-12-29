// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { PACK, SOURCE, packUrl, type PackFile } from './src/lib/cars/pack';

/** What was fetched once stays here for the next build. The files are in no repository: they are too large to stay in its history for good. */
const kept = fileURLToPath(new URL('./node_modules/.cache/capetown-cars/', import.meta.url));
const LIMIT = 300_000;
const sum = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
/** A file that came but is not the checked one always stops the build: a swapped model is never shipped. */
class Changed extends Error {}

async function packFile(f: PackFile, limit?: AbortSignal): Promise<string> {
  const at = kept + f.sha256;
  if (existsSync(at) && sum(readFileSync(at)) === f.sha256) return at;
  let last: unknown;
  for (let i = 0; i < 4 && !limit?.aborted; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    try {
      const r = await fetch(SOURCE + f.from, { signal: AbortSignal.any([AbortSignal.timeout(120_000), ...(limit ? [limit] : [])]) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = new Uint8Array(await r.arrayBuffer());
      if (body.length === f.bytes && sum(body) !== f.sha256) throw new Changed(`${f.from} of Cars is not the checked file (sha256 ${sum(body)}); the build stops here.`);
      if (body.length !== f.bytes) throw new Error(`${body.length} bytes instead of ${f.bytes}`);
      mkdirSync(kept, { recursive: true });
      writeFileSync(`${at}.${process.pid}`, body); renameSync(`${at}.${process.pid}`, at);
      return at;
    } catch (e) { if (e instanceof Changed) throw e; last = e; }
  }
  throw new Error(`${f.from}: ${(last as Error)?.message ?? 'no time left'}`);
}

/**
 * Puts the files with which the Cars tool names a car in a photo next to the built site, under the addresses that
 * src/lib/cars/pack.ts gives them, so a device loads them from us. The build fetches them once from where they are
 * published (SOURCE), compares the sums, and keeps them in node_modules/.cache/capetown-cars, which the build should
 * carry from run to run. While developing, the same addresses are answered when they are asked for.
 *
 * A file that cannot be fetched does not stop the build: a fix for the messenger must not wait for another server.
 * The log says so, and Cars says that the download is not there; the library works all the same.
 */
export const carFiles = (): Plugin => ({
  name: 'capetown-cars',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '').replace(/[?#].*$/, ''), f = PACK.find((x) => packUrl(x) === path);
      if (!f) return next();
      packFile(f).then((at) => { res.setHeader('content-type', 'application/octet-stream'); res.end(readFileSync(at)); }, (e) => { console.error(e.message); res.statusCode = 502; res.end(); });
    });
  },
  async writeBundle(options) {
    const dir = options.dir!, missing: string[] = [], limit = AbortSignal.timeout(LIMIT);
    mkdirSync(`${dir}/cars`, { recursive: true });
    for (const f of PACK) try { copyFileSync(await packFile(f, limit), dir + packUrl(f)); } catch (e) { if (e instanceof Changed) throw e; missing.push((e as Error).message); }
    if (missing.length) console.warn(`::warning::Cars lacks ${missing.length} of its ${PACK.length} files: ${missing.join('; ')}`);
  },
});
