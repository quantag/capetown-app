import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Build id shown in Settings and compared at runtime to detect a newer deployed version.
function buildId(): string {
  let sha = 'dev';
  try {
    sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    /* not a git checkout */
  }
  const t = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  return `${sha}-${t}`;
}
const BUILD = buildId();

/**
 * The human version and release notes come from CHANGELOG.md at the repo root: each "## x.y.z (date)" heading
 * starts a release, the newest first. "1.0.0" is shown as "1.0".
 */
function changelog() {
  const text = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8');
  const releases: { version: string; date: string; notes: string[] }[] = [];
  for (const line of text.split('\n')) {
    const h = line.match(/^## (\d+\.\d+\.\d+)\s*(?:\((.*)\))?/);
    if (h) releases.push({ version: h[1].replace(/\.0$/, ''), date: h[2] ?? '', notes: [] });
    else if (releases.length && line.startsWith('- ')) releases[releases.length - 1].notes.push(line.slice(2).trim());
  }
  if (!releases.length) throw new Error('CHANGELOG.md has no "## x.y.z" release heading');
  return releases;
}
const RELEASES = changelog();
const VERSION = RELEASES[0].version;

/** Puts the version into the page title, which installed desktop apps show in their title bar. */
const htmlTitle = (): Plugin => ({
  name: 'capetown-title',
  transformIndexHtml: (html) => html.replace('<title>CapeTown</title>', `<title>CapeTown v${VERSION}</title>`),
});

/**
 * The face tracking for masks (MediaPipe, Apache 2.0) ships its program as two files in its npm package. They are
 * copied next to the model in public/mediapipe/wasm, so the app loads them from our own site and from nowhere else.
 */
const MEDIAPIPE_SHA256: Record<string, string> = {
  'face_landmarker.task': '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  'wasm/vision_wasm_internal.js': '4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb',
  'wasm/vision_wasm_internal.wasm': 'f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7',
  'wasm/vision_wasm_nosimd_internal.js': '927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f',
  'wasm/vision_wasm_nosimd_internal.wasm': '3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4',
};
const mediapipeFiles = (): Plugin => ({
  name: 'capetown-mediapipe',
  // In `config`, so the files are there before the dev server lists the public folder.
  config() {
    const from = new URL('./node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url), to = new URL('./public/mediapipe/', import.meta.url);
    mkdirSync(new URL('wasm/', to), { recursive: true });
    // Every file is compared with the value written down when it was checked (audit): a changed package or a
    // swapped model stops the build instead of being shipped. Change a value only together with the version pin.
    for (const [name, want] of Object.entries(MEDIAPIPE_SHA256)) {
      if (name.startsWith('wasm/')) copyFileSync(new URL(name.slice(5), from), new URL(name, to));
      const got = createHash('sha256').update(readFileSync(new URL(name, to))).digest('hex');
      if (got !== want) throw new Error(`mediapipe/${name} is not the checked file (sha256 ${got}); the build stops here.`);
    }
  },
});

/** Writes /version.json next to index.html so running apps can see that a newer build is out. */
const versionFile = (): Plugin => ({
  name: 'capetown-version',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD, version: VERSION }) });
  },
});

export default defineConfig({
  plugins: [react(), versionFile(), htmlTitle(), mediapipeFiles()],
  define: { __BUILD__: JSON.stringify(BUILD), __VERSION__: JSON.stringify(VERSION), __RELEASES__: JSON.stringify(RELEASES) },
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true },
  server: { port: 5173 },
  test: { environment: 'node' },
} as any);
