// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Builds the information site, getcapetown.com, into dist-info: the pages of info/pages.ts and the public games.
// It holds no messenger: the only program in it is the games pages (src/games/main.tsx).
//   pnpm --filter @capetown/web build:info
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import sharp from 'sharp';
import { BUILD, RELEASES, VERSION, gamesPages } from './vite.config';
import { LINUX, linuxInstaller, linuxVersion } from './info/linux';
import { pages, render } from './info/pages';
import * as gs from './src/lib/gamesSite';
import { INFO_URL } from './src/lib/site';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const infoPages = (): Plugin => ({
  name: 'capetown-info',
  enforce: 'post',
  async writeBundle(options) {
    const dir = options.dir!, put = (name: string, text: string) => { mkdirSync(`${dir}/${name}`.replace(/\/[^/]*$/, ''), { recursive: true }); writeFileSync(`${dir}/${name}`, text); };
    const css = readFileSync(here('info/info.css'), 'utf8'), js = readFileSync(here('info/info.js'), 'utf8'), games = readFileSync(here('info/games.css'), 'utf8');
    const v = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 10);
    // The games pages, written by the games plugin just before, get this site's colours.
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));
    for (const f of walk(`${dir}/games`).filter((x) => x.endsWith('.html'))) writeFileSync(f, readFileSync(f, 'utf8').replace('</head>', `<link rel="stylesheet" href="/games.css?v=${v(games)}" /></head>`));
    // Pages, with their style sheet and script under an address that changes with the content.
    put('info.css', css); put('info.js', js); put('games.css', games);
    const all = pages(RELEASES);
    for (const p of all) put(p.path === '/404' ? '404.html' : `${p.path.slice(1)}index.html`, render(p).replace('%CSS%', v(css)).replace('%JS%', v(js)));
    // Only the public files these pages use: no service worker, no app manifest, nothing of the messenger.
    for (const f of ['favicon.ico', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'og.png']) copyFileSync(here(`public/${f}`), `${dir}/${f}`);
    copyFileSync(here('info/mountain.webp'), `${dir}/mountain.webp`);
    // The terminal program for Linux (apps/terminal): its installer, and what an installed one asks once a day.
    if (LINUX) { put('linux/install.sh', linuxInstaller()); put('linux/version.json', linuxVersion()); copyFileSync(here('info/terminal.webp'), `${dir}/terminal.webp`); }
    copyFileSync(here('node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2'), `${dir}/mona-sans.woff2`);
    mkdirSync(`${dir}/shots/small`, { recursive: true });
    for (const f of readdirSync(here('public/shots')).filter((x) => x.endsWith('.png'))) {
      copyFileSync(here(`public/shots/${f}`), `${dir}/shots/${f}`);
      await sharp(here(`public/shots/${f}`)).resize(320, 320, { fit: 'cover' }).webp({ quality: 80 }).toFile(`${dir}/shots/small/${f.replace('.png', '.webp')}`);
    }
    const urls = [...all.filter((p) => p.path !== '/404').map((p) => p.path), gs.GAMES_PATH, ...gs.SITE_GAMES.map((g) => gs.gamePath(g.id)), gs.famePath(), ...gs.FAME_SITE_GAMES.map((g) => gs.famePath(g.id))];
    put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${INFO_URL}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
    put('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${INFO_URL}/sitemap.xml\n`);
    put('version.json', JSON.stringify({ build: BUILD, version: VERSION }));
  },
});

export default defineConfig({
  plugins: [react(), gamesPages(), infoPages()],
  publicDir: false,
  define: { __BUILD__: JSON.stringify(BUILD), __VERSION__: JSON.stringify(VERSION), __RELEASES__: '[]' },
  worker: { format: 'es' },
  build: { target: 'es2022', outDir: 'dist-info', rollupOptions: { input: { games: here('games/index.html') } } },
});
