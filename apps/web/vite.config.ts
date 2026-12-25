// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import * as site from './src/lib/site';
import * as guides from './src/lib/guides';
import * as gs from './src/lib/gamesSite';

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
export const BUILD = buildId();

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
export const RELEASES = changelog();
export const VERSION = RELEASES[0].version;

/**
 * Writes the home page's words into index.html: title, description, keywords, link preview tags, structured
 * data, and the text itself inside #root. Search engines and link previews read them without running the app;
 * the app replaces the text with the real page when it starts. The words come from src/lib/site.ts, the same
 * file the page uses, so the two cannot drift apart, and the open source wording follows SOURCE_URL here too.
 * (The window title of a signed-in app, "CapeTown v1.x", is set by the app itself: see ui/App.tsx.)
 */
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const seoHtml = (): Plugin => ({
  name: 'capetown-seo',
  transformIndexHtml(html) {
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'CapeTown',
      url: `${site.INFO_URL}/`,
      description: site.SEO_DESCRIPTION,
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'Web browser (Android, iOS, Windows, macOS, Linux)',
      softwareVersion: VERSION,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      featureList: site.FEATURES.map((f) => f.title),
      ...(site.OPEN ? { license: 'https://www.apache.org/licenses/LICENSE-2.0', sameAs: [site.SOURCE_URL] } : {}),
    };
    const head = [
      `<meta name="description" content="${esc(site.SEO_DESCRIPTION)}" />`,
      `<meta name="keywords" content="${esc(site.SEO_KEYWORDS.join(', '))}" />`,
      `<link rel="canonical" href="${site.INFO_URL}/" />`,
      `<meta property="og:site_name" content="CapeTown" />`,
      `<meta property="og:title" content="${esc(site.SEO_TITLE)}" />`,
      `<meta property="og:description" content="${esc(site.SEO_DESCRIPTION)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:url" content="${site.INFO_URL}/" />`,
      `<meta property="og:image" content="${site.INFO_URL}/og.png" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:image" content="${site.INFO_URL}/og.png" />`,
      `<meta name="twitter:title" content="${esc(site.SEO_TITLE)}" />`,
      `<meta name="twitter:description" content="${esc(site.SEO_DESCRIPTION)}" />`,
      `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
      `<style>html.known .seo { display: none; }</style>`,
    ].join('\n    ');
    const list = (items: { title: string; text: string }[], cls: string) => items.map((i) => `<div class="${cls}"><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></div>`).join('');
    // The install steps, every platform one after another (the page shows one at a time).
    const rich = (t: string) => esc(t.replace(/\{site\}/g, new URL(site.APP_URL).host)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const howto = guides.PLATFORMS.map(({ id }) => {
      const g = guides.GUIDES[id];
      const ways = g.ways.map((w) => `<div class="lfeat lway"><h3>Install CapeTown on ${esc(g.title)} with ${esc(w.browser)}</h3><ol>${w.steps.map((s) => `<li>${rich(s)}</li>`).join('')}</ol></div>`).join('');
      return `${ways}<ul class="linstnotes">${g.notes.map((n) => `<li>${rich(n)}</li>`).join('')}</ul>`;
    }).join('');
    const body = [
      `<div class="landing seo">`,
      `<header class="lhead"><div class="lwrap"><span class="lbrand"><img src="/icon.svg" width="32" height="32" alt="" />CapeTown</span></div></header>`,
      `<section class="lhero"><div class="lwrap"><div class="lpitch"><p class="leyebrow">${esc(site.MOTTO)}</p><h1>${esc(site.HEADLINE)}</h1><p class="llead">${esc(site.LEAD)}</p></div></div></section>`,
      `<section class="lsec"><div class="lwrap"><h2>${esc(site.FEATURES_TITLE)}</h2><p class="lsub">${esc(site.FEATURES_SUB)}</p><div class="lgrid">${list(site.FEATURES, 'lfeat')}</div></div></section>`,
      `<section class="lsec lalt linst"><div class="lwrap"><h2>${esc(guides.INSTALL_TITLE)}</h2><p class="lsub">${esc(guides.INSTALL_INTRO)}</p><div class="lways">${howto}</div></div></section>`,
      `<section class="lsec lgames"><div class="lwrap"><h2>${esc(site.GAMES_TITLE)}</h2><p class="lsub">${esc(site.GAMES_SUB)}</p><p class="lplayrow"><a class="lplay" href="${site.GAMES_PLAY_URL}">${esc(site.GAMES_PLAY)}</a></p><div class="lgamegrid">${site.GAMES.map((g) => `<figure class="lgame"><img src="${esc(g.img)}" alt="${esc(g.alt)}" width="812" height="812" loading="lazy" /><figcaption><h3><a href="${site.gamePlayUrl(g.img)}">${esc(g.title)}</a></h3><p>${esc(g.text)}</p></figcaption></figure>`).join('')}</div></div></section>`,
      `<section class="lsec lalt"><div class="lwrap"><h2>${esc(site.SECURITY_TITLE)}</h2><p class="lsub">${esc(site.SECURITY_SUB)}</p><div class="lseclist">${list(site.SECURITY, 'lsecitem')}</div></div></section>`,
      `<section class="lsec"><div class="lwrap"><h2>${esc(site.WHY_TITLE)}</h2><div class="lwhy">${list(site.WHY, 'lfeat')}</div></div></section>`,
      `<section class="lsec lalt"><div class="lwrap"><h2>${esc(site.MADE_TITLE)}</h2><p>${esc(site.MADE_TEXT)}</p></div></section>`,
      site.OPEN ? `<section class="lsec lalt"><div class="lwrap"><h2>${esc(site.OPEN_TITLE)}</h2><p>${esc(site.OPEN_TEXT)} <a href="${esc(site.SOURCE_URL)}">Source code</a></p></div></section>` : '',
      `<footer class="lfoot"><div class="lwrap"><span>${esc(site.COPYRIGHT)}</span></div></footer>`,
      `</div>`,
    ].join('');
    return html.replace('<title>CapeTown</title>', `<title>${esc(site.SEO_TITLE)}</title>`).replace('<!--seo-head-->', head).replace('<!--seo-body-->', body);
  },
});

/**
 * The public games pages: /games/ and one address per game, /games/<id>/, playable with no account (the program is
 * src/games/main.tsx, the words are src/lib/gamesSite.ts). The build writes a real index.html for each address, with
 * its own title, description, structured data and the words of the page, so the web server needs no rule for them
 * and a search engine reads each game's page without running anything. sitemap.xml is written from the same list.
 */
const gameHtml = (html: string, address: string | null): string => {
  // 'fame' and 'fame/<id>' are the halls of fame: all of them, or one game's table.
  const fame = address === 'fame' || !!address?.startsWith('fame/'), id = fame ? address!.slice(5) || null : address;
  const g = gs.siteGame(id);
  const title = fame ? (g ? gs.fameSeoTitle(g) : gs.FAME_SEO_TITLE) : g ? gs.gameSeoTitle(g) : gs.GAMES_SEO_TITLE;
  const description = fame ? (g ? gs.fameSeoDescription(g) : gs.FAME_SEO_DESCRIPTION) : g ? gs.gameSeoDescription(g) : gs.GAMES_SEO_DESCRIPTION;
  const url = fame ? gs.fameUrl(g?.id) : gs.gameUrl(g?.id), image = g ? `${site.INFO_URL}${gs.gameShot(g.id)}` : `${site.INFO_URL}/og.png`;
  const free = { isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } };
  const ld = fame
    ? { '@context': 'https://schema.org', '@type': 'WebPage', name: g ? `${g.name}: hall of fame` : gs.FAME_HEAD, url, description, isPartOf: { '@type': 'WebSite', name: 'CapeTown', url: `${site.INFO_URL}/` } }
    : g
    ? { '@context': 'https://schema.org', '@type': 'VideoGame', name: g.name, url, description: g.lead, image, genre: g.kind, gamePlatform: 'Web browser', operatingSystem: 'Web browser (Android, iOS, Windows, macOS, Linux)', applicationCategory: 'Game', playMode: g.two ? 'MultiPlayer' : 'SinglePlayer', ...free, publisher: { '@type': 'Organization', name: 'CapeTown', url: `${site.INFO_URL}/` } }
    : { '@context': 'https://schema.org', '@type': 'ItemList', name: gs.GAMES_HEAD, url, numberOfItems: gs.SITE_GAMES.length, itemListElement: gs.SITE_GAMES.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, url: gs.gameUrl(x.id) })) };
  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<meta name="keywords" content="${esc((g ? [g.name, `${g.name} online`, `${g.name} free`, `${g.name} no account`, g.kind, ...gs.GAMES_KEYWORDS.slice(0, 4)] : gs.GAMES_KEYWORDS).join(', '))}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:site_name" content="CapeTown" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta name="twitter:card" content="${g ? 'summary' : 'summary_large_image'}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ');
  const card = (x: gs.SiteGame) => `<a class="lgame gplay g-${x.id}" href="${gs.gamePath(x.id)}"><img src="${gs.gameShot(x.id)}" alt="Screenshot of ${esc(x.name)}" width="812" height="812" loading="lazy" /><span class="gplayrow"><h3>${esc(x.name)}</h3><span class="gplaybtn">Play</span></span><p>${esc(x.lead)}</p></a>`;
  const grid = (title: string, two: boolean) => `<section class="lsec lgames gsec"><div class="lwrap"><h2>${esc(title)}</h2><div class="lgamegrid">${gs.SITE_GAMES.filter((x) => !!x.two === two).map(card).join('')}</div></div></section>`;
  const halls = `<ul>${gs.FAME_SITE_GAMES.map((x) => `<li><a href="${gs.famePath(x.id)}">${esc(x.name)}: hall of fame</a></li>`).join('')}</ul>`;
  const main = fame
    ? `<section class="lhero ghero"><div class="lwrap gseoone"><p class="leyebrow">CapeTown Games</p><h1>${esc(g ? `${g.name}: hall of fame` : gs.FAME_HEAD)}</h1><p class="llead">${esc(g ? gs.fameSeoDescription(g) : gs.FAME_LEAD)}</p><p>${esc(gs.FAME_HOW)}</p>${g ? `<p><a href="${gs.gamePath(g.id)}">Play ${esc(g.name)}</a></p><p><a href="${gs.FAME_PATH}">All halls of fame</a></p>` : halls}<p><a href="${gs.GAMES_PATH}">All games</a></p></div></section>`
    : g
    ? `<section class="lhero ghero"><div class="lwrap gseoone"><p class="leyebrow">CapeTown Games</p><h1>${esc(g.name)}</h1><p class="llead">${esc(g.lead)}</p><img src="${gs.gameShot(g.id)}" alt="Screenshot of ${esc(g.name)}" width="812" height="812" /><h2>How to play ${esc(g.name)}</h2><p>${esc(g.how)}</p><p>${esc(gs.GAMES_PRIVATE)}</p><p><a href="${gs.GAMES_PATH}">All games</a></p></div></section>`
    : `<section class="lhero ghero"><div class="lwrap"><p class="leyebrow">CapeTown Games</p><h1>${esc(gs.GAMES_HEAD)}</h1><p class="llead">${esc(gs.GAMES_LEAD)}</p></div></section>${grid(gs.GAMES_ONE_TITLE, false)}${grid(gs.GAMES_TWO_TITLE, true)}`;
  const body = [
    `<div class="landing gsite gseo">`,
    `<header class="lhead"><div class="lwrap"><a class="lbrand" href="/"><img src="/icon.svg" width="32" height="32" alt="" />CapeTown</a><nav><a href="${gs.GAMES_PATH}">Games</a><a href="${gs.FAME_PATH}">Hall of fame</a><a href="/">Messenger</a></nav></div></header>`,
    main,
    `<section class="lsec lalt lcta"><div class="lwrap"><h2>${esc(gs.GAMES_MORE_TITLE)}</h2><p class="lsub">${esc(gs.GAMES_MORE_TEXT)}</p><a class="gbtn" href="/">${esc(gs.GAMES_MORE_BUTTON)}</a></div></section>`,
    `<footer class="lfoot"><div class="lwrap"><span>${esc(site.COPYRIGHT)}</span></div></footer>`,
    `</div>`,
  ].join('');
  return html.replace('<!--games-head-->', head).replace('<!--games-body-->', body);
};
const GAME_ADDRESS = /^\/games(?:\/(fame(?:\/[a-z]+)?|[a-z]+))?\/?(?:[?#].*)?$/;
export const gamesPages = (): Plugin => ({
  name: 'capetown-games-pages',
  // The list of addresses for search engines, written where both the build and the test server find it.
  config() {
    const urls = [`${site.INFO_URL}/`, gs.gameUrl(), ...gs.SITE_GAMES.map((g) => gs.gameUrl(g.id)), gs.fameUrl(), ...gs.FAME_SITE_GAMES.map((g) => gs.fameUrl(g.id))];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc><changefreq>weekly</changefreq></url>`).join('\n')}\n</urlset>\n`;
    const file = new URL('./public/sitemap.xml', import.meta.url);
    if (readFileSync(file, 'utf8') !== xml) writeFileSync(file, xml);
  },
  // While developing and in the browser tests one file answers every games address.
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && GAME_ADDRESS.test(req.url)) { (req as { originalUrl?: string }).originalUrl ??= req.url; req.url = '/games/index.html'; }
      next();
    });
  },
  transformIndexHtml: {
    order: 'pre',
    handler(html, ctx) {
      if (!ctx.server || !html.includes('<!--games-head-->')) return html;
      return gameHtml(html, GAME_ADDRESS.exec(ctx.originalUrl ?? '')?.[1] ?? null);
    },
  },
  // The build: the one built page becomes a file per address.
  writeBundle(options) {
    const dir = options.dir!, built = readFileSync(`${dir}/games/index.html`, 'utf8');
    if (!built.includes('<!--games-head-->') || !built.includes('<!--games-body-->')) throw new Error('games/index.html lost its markers; the games pages cannot be written.');
    for (const g of gs.SITE_GAMES) {
      mkdirSync(`${dir}/games/${g.id}`, { recursive: true });
      writeFileSync(`${dir}/games/${g.id}/index.html`, gameHtml(built, g.id));
    }
    for (const g of gs.FAME_SITE_GAMES) {
      mkdirSync(`${dir}/games/fame/${g.id}`, { recursive: true });
      writeFileSync(`${dir}/games/fame/${g.id}/index.html`, gameHtml(built, `fame/${g.id}`));
    }
    writeFileSync(`${dir}/games/fame/index.html`, gameHtml(built, 'fame'));
    writeFileSync(`${dir}/games/index.html`, gameHtml(built, null));
  },
});

/**
 * The face tracking for masks (MediaPipe, Apache 2.0) ships its program as two files in its npm package. They are
 * copied next to the model in public/mediapipe/wasm, so the app loads them from our own site and from nowhere else.
 */
const MEDIAPIPE_SHA256: Record<string, string> = {
  'face_landmarker.task': '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  'selfie_segmenter.tflite': '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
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
  plugins: [react(), versionFile(), seoHtml(), gamesPages(), mediapipeFiles()],
  define: { __BUILD__: JSON.stringify(BUILD), __VERSION__: JSON.stringify(VERSION), __RELEASES__: JSON.stringify(RELEASES) },
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true, rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), games: fileURLToPath(new URL('./games/index.html', import.meta.url)), shared: fileURLToPath(new URL('./shared/index.html', import.meta.url)), windowsSignIn: fileURLToPath(new URL('./windows-signin/index.html', import.meta.url)) } } },
  server: { port: 5173 },
  test: { environment: 'node' },
} as any);
