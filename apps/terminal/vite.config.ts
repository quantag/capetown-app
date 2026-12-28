// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// One file with everything in it, dist/capetown.cjs: the messenger's own engine (apps/web/src/lib/engine.ts) and its
// encryption module, with a few browser parts replaced by ours (src/replace). build.sh makes a program of it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const { version } = JSON.parse(readFileSync(here('package.json'), 'utf8')) as { version: string };

/** What the engine imports from its own folder and gets from ours. The rest is the web app's code, unchanged. */
const REPLACED: Record<string, string> = { './storage': 'storage', './apiUrl': 'apiUrl', './messageSound': 'messageSound', './vault/store': 'vault', './calendar/store': 'calendar', './tasks/store': 'tasks', './tools/sync': 'tools' };
const LIB = here('../web/src/lib/');
const replaced = (): Plugin => ({
  name: 'capetown-terminal-parts',
  enforce: 'pre',
  async resolveId(source, importer) {
    const name = REPLACED[source];
    if (name && importer?.startsWith(LIB)) return here(`src/replace/${name}.ts`);
    return null;
  },
});

export default defineConfig({
  plugins: [replaced()],
  define: { __TERMINAL_VERSION__: JSON.stringify(version), __BUILD__: '"terminal"', __VERSION__: JSON.stringify(version), __RELEASES__: '[]' },
  ssr: { noExternal: true },
  build: {
    ssr: here('src/main.ts'),
    target: 'node26',
    outDir: 'dist',
    minify: true,
    assetsInlineLimit: 100_000_000, // the encryption module goes into the file as well
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'capetown.cjs', codeSplitting: false } },
  },
});
