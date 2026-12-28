// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { MODEL } from './src/lib/food/model';
import { READ, readUrl } from './src/lib/food/readFiles';

/** What a device may ask for, the file in the repository behind it, and its sum. */
const FILES = [{ url: MODEL.url, from: 'dishes.tflite', sha256: MODEL.sha256 }, ...Object.values(READ).map((f) => ({ url: readUrl(f), from: f.from, sha256: f.sha256 }))];
const checked = new Set<string>();
/** Each file is compared with the sum written down when it was checked: a swapped file stops the build, as with the face tracking. */
function model(f: (typeof FILES)[number]): string {
  const file = fileURLToPath(new URL(`./models/food/${f.from}`, import.meta.url));
  if (!checked.has(f.from)) {
    const got = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (got !== f.sha256) throw new Error(`models/food/${f.from} is not the checked file (sha256 ${got}); the build stops here.`);
    checked.add(f.from);
  }
  return file;
}

/**
 * Puts the model that names a dish on a photo (Food, in Tools) and the small ones that read a receipt next to the
 * built app, under their sums as their names, so a device loads them from our own site and keeps them for good. They
 * are no part of the information site, so they are not in public/. While developing, the same addresses are answered when they are asked for.
 */
export const foodFiles = (): Plugin => ({
  name: 'capetown-food',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const f = FILES.find((x) => x.url === (req.url ?? '').replace(/[?#].*$/, ''));
      if (!f) return next();
      res.setHeader('content-type', 'application/octet-stream');
      res.end(readFileSync(model(f)));
    });
  },
  writeBundle(options) {
    for (const f of FILES) {
      const to = options.dir! + f.url;
      mkdirSync(to.replace(/\/[^/]*$/, ''), { recursive: true });
      copyFileSync(model(f), to);
    }
  },
});
