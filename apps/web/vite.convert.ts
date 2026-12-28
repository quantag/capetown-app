// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { CORE } from './src/lib/convert/core';
import { SOURCES, SOURCE_DIR, type SourceFile } from './src/lib/convert/sources';

const from = fileURLToPath(new URL('./node_modules/@ffmpeg/core/dist/esm/', import.meta.url));
/** A file that is not the checked one always stops the build, as with the translator and the face tracking. */
const checked = (name: string): string => {
  const got = createHash('sha256').update(readFileSync(from + name)).digest('hex');
  if (got !== CORE.files[name]) throw new Error(`${name} of the converter is not the checked file (sha256 ${got}); the build stops here.`);
  return from + name;
};

const sum = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
/** What was fetched once stays here for the next build. */
const kept = fileURLToPath(new URL('./node_modules/.cache/capetown-convert-source/', import.meta.url));
const LIMIT = 420_000;
/** One archive of the source, from the cache or from where it is published. Only the checked bytes are taken. */
async function sourceFile(f: SourceFile, limit: AbortSignal): Promise<string> {
  const at = kept + f.file;
  if (existsSync(at) && sum(readFileSync(at)) === f.sha256) return at;
  let last: unknown;
  for (let i = 0; i < 5 && !limit.aborted; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    try {
      const r = await fetch(f.from, { signal: AbortSignal.any([AbortSignal.timeout(90_000), limit]) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = new Uint8Array(await r.arrayBuffer());
      // An archive that a site packs anew on request can come out in other bytes one day: then it is not served, and said.
      if (sum(body) !== f.sha256) throw new Error(`not the checked file (sha256 ${sum(body)}, ${body.length} bytes)`);
      mkdirSync(kept, { recursive: true });
      writeFileSync(`${at}.${process.pid}`, body); renameSync(`${at}.${process.pid}`, at);
      return at;
    } catch (e) { last = e; }
  }
  throw new Error(`${f.file}: ${(last as Error)?.message ?? 'no time left'}`);
}
/** The two files of GateCape that load and start the program. They are under the GPL too and go out with its source. */
const OURS = ['worker.ts', 'core.ts'];
const licence = () => readFileSync(fileURLToPath(new URL('./src/lib/convert/GPL-2.0.txt', import.meta.url)));
/** The page that says what the program is, under which licence, and where its source lies. */
const about = (): string => [
  'FFmpeg for the browser, as the Convert tool of GateCape uses it',
  '================================================================',
  '',
  'Convert turns videos and sound into other formats with FFmpeg, built for WebAssembly by the ffmpeg.wasm',
  'project (npm package @ffmpeg/core 0.13.0, the single-thread core, unchanged). It is a program of its own:',
  'the tool starts it in a worker and hands it a file and a command line.',
  '',
  'It is free software under the GNU General Public License, version 2 or (at your option) any later version.',
  'It comes with no warranty. The licence: LICENSE.txt in this folder. You may use it, study it, change it and',
  'pass it on under that licence.',
  '',
  'The two files of GateCape that load and start it are under the same licence and lie in this folder:',
  ...OURS.map((n) => `  gatecape-${n}`),
  'The rest of GateCape is a separate work and only sends it messages.',
  '',
  'The program as it is served',
  ...Object.entries(CORE.files).map(([name, sha]) => `  ${CORE.dir}${name}\n    sha256 ${sha}`),
  '',
  'Its source, in this folder',
  'The first archive holds the recipe: its Dockerfile names every library below at the very commit, and build/ and',
  'patches/ hold the steps. "make prd" there builds the program.',
  ...SOURCES.map((f) => `  ${f.file}\n    ${f.what}. Licence: ${f.licence}.\n    ${f.bytes} bytes, sha256 ${f.sha256}\n    taken from ${f.from}`),
  '',
].join('\n');

/**
 * Puts FFmpeg (the Convert tool's program for videos and sound) next to the built site, under an address with its
 * version in it, so a device loads it from us, once, and from nowhere else. While developing, the same addresses are
 * answered when they are asked for. It is no part of the app's own program: the tool starts it in a worker.
 */
export const convertFiles = (): Plugin => ({
  name: 'capetown-convert',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '').replace(/[?#].*$/, ''), name = path.startsWith(CORE.dir) ? path.slice(CORE.dir.length) : '';
      if (path === `${SOURCE_DIR}LICENSE.txt` || path === `${SOURCE_DIR}README.txt`) { res.setHeader('content-type', 'text/plain; charset=utf-8'); res.end(path.endsWith('README.txt') ? about() : licence()); return; }
      if (!Object.hasOwn(CORE.files, name)) return next();
      res.setHeader('content-type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
      res.end(readFileSync(checked(name)));
    });
  },
  async writeBundle(options) {
    const dir = options.dir!;
    mkdirSync(dir + CORE.dir, { recursive: true }); mkdirSync(dir + SOURCE_DIR, { recursive: true });
    for (const name of Object.keys(CORE.files)) copyFileSync(checked(name), dir + CORE.dir + name);
    // The licence and the source go out with the program, always: the program must never be served without them
    // (the duty of the GPL). So an archive that cannot be had stops the build. What was fetched once is kept in
    // node_modules/.cache/capetown-convert-source, which the build should carry from run to run.
    for (const name of OURS) copyFileSync(fileURLToPath(new URL(`./src/lib/convert/${name}`, import.meta.url)), `${dir}${SOURCE_DIR}gatecape-${name}`);
    writeFileSync(`${dir}${SOURCE_DIR}LICENSE.txt`, licence()); writeFileSync(`${dir}${SOURCE_DIR}README.txt`, about());
    const todo = [...SOURCES], missing: string[] = [], limit = AbortSignal.timeout(LIMIT);
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let f; (f = todo.shift());) try { copyFileSync(await sourceFile(f, limit), dir + SOURCE_DIR + f.file); } catch (e) { missing.push((e as Error).message); }
    }));
    if (missing.length) throw new Error(`The source of FFmpeg lacks ${missing.length} of its ${SOURCES.length} archives, and the program is not served without its source; the build stops here. ${missing.join('; ')}`);
  },
});
