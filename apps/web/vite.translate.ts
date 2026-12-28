// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { ENGINE, PACKS, SOURCE, packUrl, type PackFile } from './src/lib/translate/packs';

const engine = fileURLToPath(new URL('./node_modules/@browsermt/bergamot-translator/worker/', import.meta.url));
/** What was fetched once stays here for the next build. It is not in public/: the information site needs none of it. */
const kept = fileURLToPath(new URL('./node_modules/.cache/capetown-translate/', import.meta.url));
const sum = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const LIMIT = 180_000;
/** A file that is not the checked one. This always stops the build, as with the face tracking (vite.config.ts). */
class Changed extends Error {}

const engineFile = (name: string): string => {
  const got = sum(readFileSync(engine + name));
  if (got !== ENGINE.files[name]) throw new Changed(`${name} of the translator is not the checked file (sha256 ${got}); the build stops here.`);
  return engine + name;
};

async function packFile(f: PackFile, limit?: AbortSignal): Promise<string> {
  const at = kept + f.sha256;
  if (existsSync(at) && sum(readFileSync(at)) === f.sha256) return at;
  let last: unknown;
  for (let i = 0; i < 4 && !limit?.aborted; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    try {
      const r = await fetch(SOURCE + f.from, { signal: AbortSignal.any([AbortSignal.timeout(60_000), ...(limit ? [limit] : [])]) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = new Uint8Array(await r.arrayBuffer());
      if (body.length === f.bytes && sum(body) !== f.sha256) throw new Changed(`${f.from} is not the checked file (sha256 ${sum(body)}); the build stops here.`);
      if (body.length !== f.bytes) throw new Error(`${body.length} bytes instead of ${f.bytes}`);
      mkdirSync(kept, { recursive: true });
      writeFileSync(`${at}.${process.pid}`, body); renameSync(`${at}.${process.pid}`, at);
      return at;
    } catch (e) { if (e instanceof Changed) throw e; last = e; }
  }
  throw new Error(`${f.from}: ${(last as Error)?.message ?? 'no time left'}`);
}

/**
 * Puts the translator's program and its language packs next to the built site, so a device loads them from us and
 * tells nobody else which languages it reads. While developing, the same addresses are answered when they are asked for.
 *
 * A pack that cannot be fetched does not stop the build: a fix for the messenger must not wait for another company's
 * server, also not when it hangs (LIMIT is for all files together). The log says so, and the translator says that this language could not be loaded.
 */
export const translateFiles = (): Plugin => {
  const files = Object.values(PACKS).flat();
  return {
    name: 'capetown-translate',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').replace(/[?#].*$/, ''), name = path.startsWith(ENGINE.dir) ? path.slice(ENGINE.dir.length) : '';
        const pack = files.find((f) => packUrl(f) === path);
        if (Object.hasOwn(ENGINE.files, name)) { res.setHeader('content-type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript'); res.end(readFileSync(engineFile(name))); return; }
        if (!pack) return next();
        packFile(pack).then((at) => { res.setHeader('content-type', 'application/octet-stream'); res.end(readFileSync(at)); }, (e) => { console.error(e.message); res.statusCode = 502; res.end(); });
      });
    },
    async writeBundle(options) {
      const dir = options.dir!, missing: string[] = [];
      mkdirSync(dir + ENGINE.dir, { recursive: true }); mkdirSync(`${dir}/translate`, { recursive: true });
      for (const name of Object.keys(ENGINE.files)) copyFileSync(engineFile(name), dir + ENGINE.dir + name);
      const todo = [...files], limit = AbortSignal.timeout(LIMIT);
      await Promise.all(Array.from({ length: 6 }, async () => {
        for (let f; (f = todo.shift());) try { copyFileSync(await packFile(f, limit), dir + packUrl(f)); } catch (e) { if (e instanceof Changed) throw e; missing.push((e as Error).message); }
      }));
      if (missing.length) console.warn(`::warning::The translator lacks ${missing.length} of its ${files.length} files: ${missing.join('; ')}`);
    },
  };
};
