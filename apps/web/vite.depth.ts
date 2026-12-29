// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { CUT, DEPTH, modelUrl } from './src/lib/photoedit/depthFiles';

const runtime = fileURLToPath(new URL('./node_modules/onnxruntime-web/dist/', import.meta.url));
const MODELS = [DEPTH.model, CUT.model];

/** A file with its sum compared. A file that is not the checked one stops the build, as with the face tracking (vite.config.ts). */
const checked = (path: string, want: string, what: string): string => {
  const got = createHash('sha256').update(readFileSync(path)).digest('hex');
  if (got !== want) throw new Error(`${what} is not the checked file (sha256 ${got}); the build stops here.`);
  return path;
};
const fileFor = (path: string): string | null => {
  const model = MODELS.find((m) => modelUrl(m) === path);
  if (model) return checked(fileURLToPath(new URL(`./models/${model.from}`, import.meta.url)), model.sha256, model.from);
  const name = path.startsWith(DEPTH.dir) ? path.slice(DEPTH.dir.length) : '';
  return Object.hasOwn(DEPTH.runtime, name) ? checked(runtime + name, DEPTH.runtime[name], name) : null;
};

/**
 * Puts the depth model of PhotoEdit, the cut-out model of the Sticker maker and the program that runs them next to the built site, so a device loads them
 * from us and from nowhere else. They are not in public/: the information site needs none of it. While developing,
 * the same addresses are answered when they are asked for.
 */
export const depthFiles = (): Plugin => ({
  name: 'capetown-depth',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '').replace(/[?#].*$/, '');
      if (!path.startsWith(DEPTH.dir)) return next();
      const file = fileFor(path);
      if (!file) return next();
      res.setHeader('content-type', path.endsWith('.wasm') ? 'application/wasm' : path.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream');
      res.end(readFileSync(file));
    });
  },
  writeBundle(options) {
    const dir = options.dir!;
    mkdirSync(dir + DEPTH.dir, { recursive: true });
    for (const path of [...MODELS.map(modelUrl), ...Object.keys(DEPTH.runtime).map((n) => DEPTH.dir + n)]) copyFileSync(fileFor(path)!, dir + path);
  },
});
