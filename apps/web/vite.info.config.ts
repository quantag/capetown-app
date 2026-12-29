// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Builds the information site, gatecape.com, into dist-info: the pages of info/pages.ts and the public games and tools.
// It holds no messenger: the only program in it is the games pages (src/games/main.tsx).
//   pnpm --filter @capetown/web build:info
import './info/place';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import sharp from 'sharp';
import { BUILD, RELEASES, VERSION, frame, gamesPages, pdfFiles, publicUrls } from './vite.config';
import { TERMINAL, TERMINAL_SHOTS, TERMINAL_PATH, terminalInstaller, terminalVersion } from './info/terminal';
import { alternates, everyPage } from './info/pages';
import { MOVED, movedPage } from './info/help';
import { INFO_URL, ON_INFO } from './src/lib/site';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** The pages of the apps as their own component draws them (info/apps.ts), for the other languages. */
const apps = runnerImport<typeof import('./info/apps')>(here('info/apps.ts'), { configFile: false, root: here('.'), logLevel: 'error' }).then((m) => m.module.apps);

const infoPages = (): Plugin => ({
  name: 'capetown-info',
  enforce: 'post',
  // Which of them exist in which language, for the menu and the links of the English pages (src/lib/siteLanguage.ts).
  async config() {
    const list = await apps, { ready } = everyPage(RELEASES, list);
    return { define: { __APP_LANGUAGES__: JSON.stringify(Object.fromEntries(list.map((p) => [p.path, [...ready(p.path)].join(' ')]).filter(([, l]) => l))) } };
  },
  async writeBundle(options) {
    const dir = options.dir!, put = (name: string, text: string) => { mkdirSync(`${dir}/${name}`.replace(/\/[^/]*$/, ''), { recursive: true }); writeFileSync(`${dir}/${name}`, text); };
    const css = readFileSync(here('info/info.css'), 'utf8'), js = readFileSync(here('info/info.js'), 'utf8').replace('%API%', (process.env.VITE_API_URL ?? loadEnv('production', here('.'), 'VITE_').VITE_API_URL ?? '').replace(/[^a-z0-9.:/-]/gi, '')), games = readFileSync(here('info/games.css'), 'utf8');
    const v = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 10);
    // Pages, with their style sheet and script under an address that changes with the content.
    put('info.css', css); put('info.js', js); put('games.css', games);
    if (!ON_INFO) throw new Error('info/place.ts must be the first import.');
    if (!frame.html) throw new Error('The frame of the apps\u2019 pages is gone.');
    const { files: all, gaps, ready } = everyPage(RELEASES, await apps, frame.html);
    // The games pages, written by the games plugin just before, get this site's colours and name their languages.
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));
    const colours = (html: string, more = '') => html.replace('</head>', () => `${more}<link rel="stylesheet" href="/games.css?v=${v(games)}" /></head>`);
    for (const f of [...['games', 'tools', 'apps', 'city'].flatMap((d) => walk(`${dir}/${d}`))].filter((x) => x.endsWith('.html'))) {
      const html = readFileSync(f, 'utf8'), path = /<link rel="canonical" href="https:\/\/[^/"]+([^"]*)"/.exec(html)?.[1] ?? '';
      writeFileSync(f, colours(html, alternates(path, ready(path))));
    }
    for (const p of all) put(p.path === '/404' ? '404.html' : `${p.path.slice(1)}index.html`, (p.html.includes('<div id="root">') ? colours(p.html) : p.html).replace('%CSS%', v(css)).replace('%JS%', v(js)));
    // The other languages (info/languages.ts): what is missing never stops a build, but it is said.
    for (const [code, list] of Object.entries(gaps)) if (list.length) console.warn(`info/lang/${code}.json: ${new Set(list.map((g) => g.key)).size} passages without a translation, on ${new Set(list.map((g) => g.page)).size} pages (pnpm --filter @capetown/web langs)`);
    // The pages that became parts of the one documentation page, /help/: each address leads to its part.
    put('moved.js', readFileSync(here('info/moved.js'), 'utf8'));
    for (const m of MOVED) put(`${m.from.slice(1)}index.html`, movedPage(m));
    // A page that was here for a day (sign-in is going to grow beyond Google): on to the home page.
    put('messenger-without-phone-number/index.html', `<!doctype html><meta charset="utf-8"><title>GateCape</title><link rel="canonical" href="${INFO_URL}/"><meta http-equiv="refresh" content="0; url=/"><a href="/">GateCape</a>`);
    // Two pages that are gone: their old addresses, still known to search engines, lead to the messenger's page.
    for (const old of ['telegram', 'whatsapp']) put(`${old}-alternative/index.html`, `<!doctype html><meta charset="utf-8"><title>GateCape</title><link rel="canonical" href="${INFO_URL}/messenger/"><meta http-equiv="refresh" content="0; url=/messenger/"><a href="/messenger/">GateCape</a>`);
    // Only the public files these pages use: no service worker, no app manifest, nothing of the messenger.
    for (const f of ['favicon.ico', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'og.png']) copyFileSync(here(`public/${f}`), `${dir}/${f}`);
    copyFileSync(here('info/mountain.webp'), `${dir}/mountain.webp`);
    // The program for the terminal (apps/terminal): its installer, and what an installed one asks once a day.
    if (TERMINAL) {
      for (const d of ['terminal', 'linux']) { put(`${d}/install.sh`, terminalInstaller()); put(`${d}/version.json`, terminalVersion()); }
      for (const f of TERMINAL_SHOTS) copyFileSync(here(`info/terminal/${f}.webp`), `${dir}/terminal/${f}.webp`);
    }
    copyFileSync(here('node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2'), `${dir}/mona-sans.woff2`);
    mkdirSync(`${dir}/shots/small`, { recursive: true });
    for (const f of readdirSync(here('public/shots')).filter((x) => x.endsWith('.png'))) {
      copyFileSync(here(`public/shots/${f}`), `${dir}/shots/${f}`);
      await sharp(here(`public/shots/${f}`)).resize(320, 320, { fit: 'cover' }).webp({ quality: 80 }).toFile(`${dir}/shots/small/${f.replace('.png', '.webp')}`);
    }
    // The larger pictures of the apps' own pages, as tools/app-shots made them.
    for (const f of readdirSync(here('public/shots')).filter((x) => x.endsWith('.webp'))) copyFileSync(here(`public/shots/${f}`), `${dir}/shots/${f}`);
    const urls = [...all.filter((p) => p.listed).map((p) => INFO_URL + p.path), ...publicUrls()];
    put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
    put('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${INFO_URL}/sitemap.xml\n`);
    put('version.json', JSON.stringify({ build: BUILD, version: VERSION }));
  },
});

export default defineConfig({
  plugins: [react(), gamesPages(), infoPages(), pdfFiles()],
  publicDir: false,
  define: { __ON_INFO__: 'true', __BUILD__: JSON.stringify(BUILD), __VERSION__: JSON.stringify(VERSION), __RELEASES__: '[]' },
  worker: { format: 'es' },
  build: { target: 'es2022', outDir: 'dist-info', rollupOptions: { input: { games: here('games/index.html') } } },
});
