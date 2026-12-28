// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { MODEL } from './src/lib/food/model';

const file = fileURLToPath(new URL('./models/food/dishes.tflite', import.meta.url));
let checked = false;
/** The model is compared with the sum written down when it was checked: a swapped file stops the build, as with the face tracking. */
function model(): string {
  if (!checked) {
    const got = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (got !== MODEL.sha256) throw new Error(`models/food/dishes.tflite is not the checked file (sha256 ${got}); the build stops here.`);
    checked = true;
  }
  return file;
}

/**
 * Puts the model that names a dish on a photo (Food, in Tools) next to the built app, under its sum as its name, so
 * a device loads it from our own site and keeps it for good. It is 21 MB and no part of the information site, so it
 * is not in public/. While developing, the same address is answered when it is asked for.
 */
export const foodFiles = (): Plugin => ({
  name: 'capetown-food',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if ((req.url ?? '').replace(/[?#].*$/, '') !== MODEL.url) return next();
      res.setHeader('content-type', 'application/octet-stream');
      res.end(readFileSync(model()));
    });
  },
  writeBundle(options) {
    const to = options.dir! + MODEL.url;
    mkdirSync(to.replace(/\/[^/]*$/, ''), { recursive: true });
    copyFileSync(model(), to);
  },
});
