// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import * as site from './src/lib/site';
import * as guides from './src/lib/guides';
import * as gs from './src/lib/gamesSite';
import { gameGroups, toolGroups } from './src/lib/appGroups';
import * as ts from './src/lib/toolsSite';
import { APP_FOLDERS } from './src/lib/appFolders';
import { named, present, type Named } from './src/lib/addresses';
import * as cs from './src/lib/citySite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppPage, appGroupOf } from './src/ui/AppPage';
import { shotsOf, wordsOf, type AppKind } from './src/lib/appPages';
import { translateFiles } from './vite.translate';
import { carFiles } from './vite.cars';
import { depthFiles } from './vite.depth';
import { foodFiles } from './vite.food';
import { convertFiles } from './vite.convert';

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
 * (The window title of a signed-in app, "GateCape v1.x", is set by the app itself: see ui/App.tsx.)
 */
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const seoHtml = (): Plugin => ({
  name: 'capetown-seo',
  transformIndexHtml(html) {
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'GateCape',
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
      `<meta property="og:site_name" content="GateCape" />`,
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
      const ways = g.ways.map((w) => `<div class="lfeat lway"><h3>Install GateCape on ${esc(g.title)} with ${esc(w.browser)}</h3><ol>${w.steps.map((s) => `<li>${rich(s)}</li>`).join('')}</ol></div>`).join('');
      return `${ways}<ul class="linstnotes">${g.notes.map((n) => `<li>${rich(n)}</li>`).join('')}</ul>`;
    }).join('');
    const body = [
      `<div class="landing seo">`,
      `<header class="lhead"><div class="lwrap"><span class="lbrand"><img src="/icon.svg" width="32" height="32" alt="" />GateCape</span></div></header>`,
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
    return html.replace('<!--seo-head-->', head).replace('<!--seo-body-->', body);
  },
});

/**
 * The public pages of the Apps tab: a list of the games and one address per game, playable with no account, and the
 * same for the tools (the program is src/games/main.tsx, the words are src/lib/gamesSite.ts and toolsSite.ts). On the
 * information site (ON_INFO in src/lib/site.ts) they are below /apps/, with a page per folder (src/lib/addresses.ts). The build writes a real index.html for each address, with
 * its own title, description, structured data and the words of the page, so the web server needs no rule for them
 * and a search engine reads each game's page without running anything. What an app's page says is in src/lib/appPages. sitemap.xml is written from the same list.
 */
interface PublicPage { title: string; description: string; keywords: string[]; url: string; image: string; small: boolean; ld: unknown; /** Further structured data, a block each. */ lds?: unknown[]; main: string; more: [title: string, text: string] }
const free = { isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } };
/** The page of one game or tool, drawn by the same component as in the browser, so that the two cannot drift apart. */
const appHtml = (kind: AppKind, id: string): string => renderToStaticMarkup(createElement(AppPage, { kind, id }));
const crumbsLd = (steps: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Apps', ts.appsUrl()], ...steps].map(([n, item], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item })) });
/** Where the page stands in the site, and its questions, for search engines. */
const appLds = (kind: AppKind, id: string, name: string, url: string): unknown[] => {
  const list = kind === 'game' ? gs.gameUrl() : ts.toolUrl(), faq = wordsOf(kind, id)?.faq ?? [];
  const folder = APP_FOLDERS.find((f) => f.kind === kind && f.id === appGroupOf(kind, id).id);
  return [
    crumbsLd([[kind === 'game' ? 'Games' : 'Tools', list], ...(folder ? [[folder.name, folder.url] as [string, string]] : []), [name, url]]),
    ...(faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) }] : []),
  ];
};
/** The pictures and the abilities of an app, as its structured data names them. */
const appLd = (kind: AppKind, id: string) => {
  const shots = shotsOf(kind, id), points = (kind === 'tool' ? ts.siteTool(id)?.account?.points : undefined) ?? wordsOf(kind, id)?.points;
  return { ...(shots.length ? { screenshot: shots.map((x) => `${site.INFO_URL}${x.src}`) } : {}), ...(points ? { featureList: points } : {}), inLanguage: 'en' };
};
/** Puts one page's words into the built file: the tags for search engines and link previews, and the text itself. */
const fill = (html: string, p: PublicPage): string => {
  const head = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    `<meta name="keywords" content="${esc(p.keywords.join(', '))}" />`,
    `<link rel="canonical" href="${p.url}" />`,
    `<meta property="og:site_name" content="GateCape" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${p.url}" />`,
    `<meta property="og:image" content="${p.image}" />`,
    `<meta name="twitter:card" content="${p.small ? 'summary' : 'summary_large_image'}" />`,
    `<meta name="twitter:image" content="${p.image}" />`,
    `<meta name="twitter:title" content="${esc(p.title)}" />`,
    `<meta name="twitter:description" content="${esc(p.description)}" />`,
    ...[p.ld, ...(p.lds ?? [])].map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`),
  ].join('\n    ');
  const body = [
    `<div class="landing gsite gseo">`,
    `<header class="lhead"><div class="lwrap"><a class="lbrand" href="/"><img src="/icon.svg" width="32" height="32" alt="" />GateCape</a><nav>${site.ON_INFO ? `<a href="${ts.APPS_PATH}">Apps</a>` : `<a href="${gs.GAMES_PATH}">Games</a><a href="${ts.TOOLS_PATH}">Tools</a><a href="${gs.FAME_PATH}">Hall of fame</a>`}<a href="/">Messenger</a></nav></div></header>`,
    p.main,
    `<section class="lsec lalt lcta"><div class="lwrap"><h2>${esc(p.more[0])}</h2><p class="lsub">${esc(p.more[1])}</p><a class="gbtn" href="/">${esc(gs.GAMES_MORE_BUTTON)}</a></div></section>`,
    `<footer class="lfoot"><div class="lwrap"><span>${esc(site.COPYRIGHT)}</span>${site.ON_INFO ? '<span class="glinks"><a href="/privacy/">Privacy</a><a href="/support/">Support</a></span>' : ''}</div></footer>`,
    `</div>`,
  ].join('');
  return html.replace('<!--games-head-->', () => head).replace('<!--games-body-->', () => body);
};
const heroHtml = (eyebrow: string, h1: string, lead: string) => `<section class="lhero ghero"><div class="lwrap"><p class="leyebrow">GateCape ${eyebrow}</p><h1>${esc(h1)}</h1><p class="llead">${esc(lead)}</p></div></section>`;
/** 'apps': the page with all folders. 'tools': the list of tools. 'tools/<id>': one tool. */
const toolPage = (address: string): PublicPage => {
  const t = ts.siteTool(address.slice(6)), og = `${site.INFO_URL}/og.png`;
  if (address === 'apps') return {
    title: ts.APPS_SEO_TITLE, description: ts.APPS_SEO_DESCRIPTION, keywords: [...gs.GAMES_KEYWORDS.slice(0, 4), ...ts.TOOLS_KEYWORDS], url: ts.appsUrl(), image: og, small: false,
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: ts.APPS_HEAD, url: ts.appsUrl(), description: ts.APPS_SEO_DESCRIPTION, hasPart: [{ '@type': 'WebPage', name: 'Games', url: gs.gameUrl() }, { '@type': 'WebPage', name: 'Tools', url: ts.toolUrl() }] },
    main: `${heroHtml('Apps', ts.APPS_HEAD, ts.APPS_LEAD)}<section class="lsec gsec"><div class="lwrap"><h2><a href="${gs.GAMES_PATH}">Games</a></h2><p>${esc(ts.APPS_GAMES_TEXT)}</p>${toolGroups(ts.SITE_TOOLS.map((x) => x.id)).map((grp) => `<h2><a href="${ts.toolFolderPath(grp.id)}">${esc(grp.name)}</a></h2><p>${esc(grp.ids.map((id) => ts.SITE_TOOLS.find((x) => x.id === id)!.name).join(', '))}.</p>`).join('')}</div></section>`,
    more: [gs.GAMES_MORE_TITLE, gs.GAMES_MORE_TEXT],
  };
  const more: [string, string] = [ts.TOOLS_MORE_TITLE, ts.TOOLS_MORE_TEXT];
  if (!t) return {
    title: ts.TOOLS_SEO_TITLE, description: ts.TOOLS_SEO_DESCRIPTION, keywords: ts.TOOLS_KEYWORDS, url: ts.toolUrl(), image: og, small: false,
    ld: { '@context': 'https://schema.org', '@type': 'ItemList', name: ts.TOOLS_HEAD, url: ts.toolUrl(), numberOfItems: ts.TOOL_PAGES.length, itemListElement: ts.TOOL_PAGES.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, url: ts.toolUrl(x.id) })) },
    main: `${heroHtml('Tools', ts.TOOLS_HEAD, ts.TOOLS_LEAD)}${toolGroups(ts.SITE_TOOLS.map((x) => x.id)).map((grp) => `<section class="lsec lgames gsec"><div class="lwrap"><h2>${esc(grp.name)}</h2><div class="lgamegrid">${grp.ids.map((id) => ts.SITE_TOOLS.find((x) => x.id === id)!).map((x) => `<a class="lgame gplay" href="${x.href ?? ts.toolPath(x.id)}">${x.href ? '' : `<img src="${ts.toolShot(x.id)}" alt="Screenshot of ${esc(x.name)}" width="812" height="812" loading="lazy" />`}<span class="gplayrow"><h3>${esc(x.name)}</h3></span><p>${esc(x.lead)}</p></a>`).join('')}</div></div></section>`).join('')}`,
    more,
  };
  return {
    title: ts.toolSeoTitle(t), description: ts.toolSeoDescription(t), keywords: [t.name, `${t.name} online`, `${t.name} free`, ...(t.account ? [t.kind] : [`${t.name} no account`, ...ts.TOOLS_KEYWORDS])], url: ts.toolUrl(t.id), image: `${site.INFO_URL}${ts.toolShot(t.id)}`, small: true,
    ld: { '@context': 'https://schema.org', '@type': 'WebApplication', name: t.name, url: ts.toolUrl(t.id), description: t.lead, image: `${site.INFO_URL}${ts.toolShot(t.id)}`, operatingSystem: 'Web browser (Android, iOS, Windows, macOS, Linux)', applicationCategory: t.id === 'synth' ? 'MultimediaApplication' : 'BusinessApplication', ...appLd('tool', t.id), ...free, publisher: { '@type': 'Organization', name: 'GateCape', url: `${site.INFO_URL}/` } },
    lds: appLds('tool', t.id, t.name, ts.toolUrl(t.id)),
    main: appHtml('tool', t.id),
    more,
  };
};
/** 'folder/<kind>/<id>': a folder of games or tools, on the information site. */
const folderPage = (address: string): PublicPage => {
  const [, kind, id] = address.split('/'), f = APP_FOLDERS.find((x) => x.kind === kind && x.id === id)!, game = kind === 'game';
  const cards = [...f.games.map((x) => ({ x, href: gs.gamePath(x.id), pic: gs.gameShot(x.id), url: gs.gameUrl(x.id) })), ...f.tools.map((x) => ({ x, href: x.href ?? ts.toolPath(x.id), pic: x.href ? '' : ts.toolShot(x.id), url: x.href ?? ts.toolUrl(x.id) }))];
  return {
    title: f.title, description: f.lead, keywords: [f.head, ...cards.map((c) => c.x.name), ...(game ? gs.GAMES_KEYWORDS.slice(0, 4) : ts.TOOLS_KEYWORDS.slice(0, 1))], url: f.url, image: `${site.INFO_URL}/og.png`, small: false,
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: f.head, url: f.url, description: f.lead, mainEntity: { '@type': 'ItemList', numberOfItems: cards.length, itemListElement: cards.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.x.name, url: c.url })) } },
    lds: [crumbsLd([[game ? 'Games' : 'Tools', game ? gs.gameUrl() : ts.toolUrl()], [f.name, f.url]])],
    main: `<section class="lhero ghero"><div class="lwrap"><nav class="apcrumbs" aria-label="Where this is"><a href="${ts.APPS_PATH}">Apps</a><a href="${game ? gs.GAMES_PATH : ts.TOOLS_PATH}">${game ? 'Games' : 'Tools'}</a></nav><h1>${esc(f.head)}</h1><p class="llead">${esc(f.lead)}</p></div></section><section class="lsec lgames gsec"><div class="lwrap"><div class="lgamegrid">${cards.map(({ x, href, pic }) => `<a class="lgame gplay${game ? ` g-${x.id}` : ''}" href="${href}">${pic ? `<img src="${pic}" alt="Screenshot of ${esc(x.name)}" width="812" height="812" loading="lazy" />` : ''}<span class="gplayrow"><h3>${esc(x.name)}</h3></span><p>${esc(x.lead)}</p></a>`).join('')}</div><p class="gothers"><a href="${game ? gs.GAMES_PATH : ts.TOOLS_PATH}">All ${game ? 'games' : 'tools'}</a></p></div></section>`,
    more: game ? [gs.GAMES_MORE_TITLE, gs.GAMES_MORE_TEXT] : [ts.TOOLS_MORE_TITLE, ts.TOOLS_MORE_TEXT],
  };
};
/** 'city': the city of apps. Its words, and every door as a plain link, for search engines and for browsers without 3D. */
const cityPage = (): PublicPage => ({
  title: cs.CITY_SEO_TITLE, description: cs.CITY_LEAD, keywords: cs.CITY_KEYWORDS, url: cs.cityUrl(), image: `${site.INFO_URL}/og.png`, small: false,
  ld: { '@context': 'https://schema.org', '@type': 'WebApplication', name: cs.CITY_NAME, url: cs.cityUrl(), description: cs.CITY_LEAD, operatingSystem: 'Web browser (Android, iOS, Windows, macOS, Linux)', applicationCategory: 'EntertainmentApplication', ...free, publisher: { '@type': 'Organization', name: 'GateCape', url: `${site.INFO_URL}/` } },
  main: `${heroHtml('Village', cs.CITY_NAME, cs.CITY_LEAD)}<section class="lsec gsec"><div class="lwrap"><p>${esc(cs.CITY_HOW)}</p>${cs.cityLists().map((f) => `<h2>${esc(f.name)}</h2><p class="gcitydoors">${f.apps.map((a) => `<a href="${a.path}">${esc(a.name)}</a>`).join(' ')}</p>`).join('')}</div></section>`,
  more: [gs.GAMES_MORE_TITLE, gs.GAMES_MORE_TEXT],
});
const pageOf = (address: string | null): PublicPage => {
  if (address === 'city') return cityPage();
  if (address?.startsWith('folder/')) return folderPage(address);
  if (address === 'apps' || address === 'tools' || address?.startsWith('tools/')) return toolPage(address);
  // 'fame' and 'fame/<id>' are the halls of fame: all of them, or one game's table.
  const fame = address === 'fame' || !!address?.startsWith('fame/'), id = fame ? address!.slice(5) || null : address;
  const g = gs.siteGame(id);
  const title = fame ? (g ? gs.fameSeoTitle(g) : gs.FAME_SEO_TITLE) : g ? gs.gameSeoTitle(g) : gs.GAMES_SEO_TITLE;
  const description = fame ? (g ? gs.fameSeoDescription(g) : gs.FAME_SEO_DESCRIPTION) : g ? gs.gameSeoDescription(g) : gs.GAMES_SEO_DESCRIPTION;
  const url = fame ? gs.fameUrl(g?.id) : gs.gameUrl(g?.id), image = g ? `${site.INFO_URL}${gs.gameShot(g.id)}` : `${site.INFO_URL}/og.png`;
  const ld = fame
    ? { '@context': 'https://schema.org', '@type': 'WebPage', name: g ? `${g.name}: hall of fame` : gs.FAME_HEAD, url, description, isPartOf: { '@type': 'WebSite', name: 'GateCape', url: `${site.INFO_URL}/` } }
    : g
    ? { '@context': 'https://schema.org', '@type': 'VideoGame', name: g.name, url, description: g.lead, image, genre: g.kind, gamePlatform: 'Web browser', operatingSystem: 'Web browser (Android, iOS, Windows, macOS, Linux)', applicationCategory: 'Game', playMode: g.two ? 'MultiPlayer' : 'SinglePlayer', ...appLd('game', g.id), ...free, publisher: { '@type': 'Organization', name: 'GateCape', url: `${site.INFO_URL}/` } }
    : { '@context': 'https://schema.org', '@type': 'ItemList', name: gs.GAMES_HEAD, url, numberOfItems: gs.SITE_GAMES.length, itemListElement: gs.SITE_GAMES.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, url: gs.gameUrl(x.id) })) };
  const card = (x: gs.SiteGame) => `<a class="lgame gplay g-${x.id}" href="${gs.gamePath(x.id)}"><img src="${gs.gameShot(x.id)}" alt="Screenshot of ${esc(x.name)}" width="812" height="812" loading="lazy" /><span class="gplayrow"><h3>${esc(x.name)}</h3><span class="gplaybtn">See more</span></span><p>${esc(x.lead)}</p></a>`;
  const grids = gameGroups(gs.SITE_GAMES.map((x) => x.id)).map((grp) => `<section class="lsec lgames gsec"><div class="lwrap"><h2>${esc(grp.name)}</h2><div class="lgamegrid">${grp.ids.map((id) => gs.SITE_GAMES.find((x) => x.id === id)!).map(card).join('')}</div></div></section>`).join('');
  const halls = `<ul>${gs.FAME_SITE_GAMES.map((x) => `<li><a href="${gs.famePath(x.id)}">${esc(x.name)}: hall of fame</a></li>`).join('')}</ul>`;
  const main = fame
    ? `<section class="lhero ghero"><div class="lwrap gseoone"><p class="leyebrow">GateCape Games</p><h1>${esc(g ? `${g.name}: hall of fame` : gs.FAME_HEAD)}</h1><p class="llead">${esc(g ? gs.fameSeoDescription(g) : gs.FAME_LEAD)}</p><p>${esc(gs.FAME_HOW)}</p>${g ? `<p><a href="${gs.gamePath(g.id)}#play">Play ${esc(g.name)}</a></p><p><a href="${gs.FAME_PATH}">All halls of fame</a></p>` : halls}<p><a href="${gs.GAMES_PATH}">All games</a></p></div></section>`
    : g
    ? appHtml('game', g.id)
    : `${heroHtml('Games', gs.GAMES_HEAD, gs.GAMES_LEAD)}${grids}`;
  const keywords = g ? [g.name, `${g.name} online`, `${g.name} free`, `${g.name} no account`, g.kind, ...gs.GAMES_KEYWORDS.slice(0, 4)] : gs.GAMES_KEYWORDS;
  return { title, description, keywords, url, image, small: !!g, ld, lds: g && !fame ? appLds('game', g.id, g.name, url) : undefined, main, more: [gs.GAMES_MORE_TITLE, gs.GAMES_MORE_TEXT] };
};
const gameHtml = (html: string, address: string | null): string => fill(html, pageOf(address));
/** Every public page: the name gameHtml knows it by (null: the list of games) and what it is among the addresses (lib/addresses.ts). */
const PUBLIC_PAGES: [address: string | null, what: Named][] = [
  ['apps', { list: 'apps' }],
  [null, { list: 'games' }], ...gs.SITE_GAMES.map((g): [string, Named] => [g.id, { list: 'games', app: g.id }]),
  ['fame', { list: 'games', fame: true }], ...gs.FAME_SITE_GAMES.map((g): [string, Named] => [`fame/${g.id}`, { list: 'games', fame: true, app: g.id }]),
  ['tools', { list: 'tools' }], ...ts.TOOL_PAGES.map((t): [string, Named] => [`tools/${t.id}`, { list: 'tools', app: t.id }]),
  ...APP_FOLDERS.map((f): [string, Named] => [`folder/${f.kind}/${f.id}`, { list: f.kind === 'game' ? 'games' : 'tools', folder: f.id }]),
  ['city', { list: 'city' }],
];
/** Their addresses on the information site, for search engines. */
export const publicUrls = (): string[] => PUBLIC_PAGES.map(([, what]) => site.INFO_URL + present(what));
/** The pages that are translated: all but the halls of fame and the village, which are programs. The body comes from info/apps.ts. */
export const appPages = () => PUBLIC_PAGES.filter(([, what]) => !what.fame && what.list !== 'city').map(([address, what]) => { const p = pageOf(address); return { path: present(what), title: p.title, description: p.description, ld: [p.ld, ...(p.lds ?? [])] as object[], image: p.small ? p.image : undefined }; });
/** A page by the names of before, which are those of the code: games/<id>, tools/<id>. Beside a messenger that is still its address. */
const before = (w: Named): string | null => w.folder || w.list === 'apps' ? null : w.list === 'city' ? 'city' : `${w.list}${w.fame ? '/fame' : ''}${w.app ? `/${w.app}` : ''}`;
/** While developing: which page an address is, or undefined for one that is not a public page. */
const publicPage = (url: string): string | null | undefined => {
  const path = url.replace(/[?#].*$/, ''), n = named(path);
  // Beside a messenger /apps/ is the account's, and there are no pages for folders.
  if (!n || path === '/games/index.html' || (!site.ON_INFO && /^\/apps(\/|$)/.test(path))) return undefined;
  if (n.folder) return site.ON_INFO ? `folder/${n.list === 'games' ? 'game' : 'tool'}/${n.folder}` : undefined;
  if (n.list === 'apps' || n.list === 'city') return n.list;
  if (n.list === 'tools') return ts.siteTool(n.app) ? `tools/${n.app}` : 'tools';
  return n.fame ? (n.app ? `fame/${n.app}` : 'fame') : n.app ?? null;
};
/** The built page they all stand in, before a page's words are put in: the other languages stand in it too (vite.info.config.ts). */
export const frame = { html: '' };
export const gamesPages = (): Plugin => ({
  name: 'capetown-games-pages',
  // The list of addresses for search engines, written where both the build and the test server find it.
  config() {
    const urls = [`${site.INFO_URL}/`, ...publicUrls()];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc><changefreq>weekly</changefreq></url>`).join('\n')}\n</urlset>\n`;
    const file = new URL('./public/sitemap.xml', import.meta.url);
    if (readFileSync(file, 'utf8') !== xml) writeFileSync(file, xml);
  },
  // While developing and in the browser tests one file answers every public address.
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && publicPage(req.url) !== undefined) { (req as { originalUrl?: string }).originalUrl ??= req.url; req.url = '/games/index.html'; }
      next();
    });
  },
  transformIndexHtml: {
    order: 'pre',
    handler(html, ctx) {
      if (!ctx.server || !html.includes('<!--games-head-->')) return html;
      return gameHtml(html, publicPage(ctx.originalUrl ?? '') ?? null);
    },
  },
  // The build: the one built page becomes a file per address.
  writeBundle(options) {
    const dir = options.dir!, built = readFileSync(`${dir}/games/index.html`, 'utf8');
    if (!built.includes('<!--games-head-->') || !built.includes('<!--games-body-->')) throw new Error('games/index.html lost its markers; the games pages cannot be written.');
    frame.html = built;
    const put = (folder: string, address: string | null) => { mkdirSync(`${dir}/${folder}`, { recursive: true }); writeFileSync(`${dir}/${folder}/index.html`, gameHtml(built, address)); };
    for (const [address, what] of PUBLIC_PAGES) {
      const old = before(what);
      // The addresses of before stay for the links that are out there: the same page, which names its address of today to
      // search engines and changes to it when it starts (src/games/main.tsx).
      const all = site.ON_INFO ? [...(old ? [old, `apps/${old}`] : []), present(what).slice(1, -1)] : old ? [old] : [];
      for (const folder of new Set(all)) put(folder, address);
    }
    // The synthesizer stood among the games for a while.
    for (const folder of ['games/synth', ...(site.ON_INFO ? ['apps/games/synth'] : [])]) put(folder, 'tools/synth');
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

/**
 * PDF.js (the PDFs tool) fetches a few files of its own while it reads a PDF: character tables and standard fonts for
 * files that do not carry theirs, colour profiles, and the readers for two kinds of scanned pictures (WebAssembly, with
 * a plain-script twin for the public pages, which may not run WebAssembly). They are served from /pdfjs/ of our own
 * site, straight out of the pinned npm package, and from nowhere else. The readers are programs: each is compared with
 * the value written down when it was checked, as the MediaPipe files are, and a changed package stops the build.
 */
const PDFJS_SHA256: Record<string, string> = {
  'wasm/openjpeg.wasm': '7ea4b2b04613370ad4e9c1162da750cc88b4b176eac0d0c164b3caff23fc0a46',
  'wasm/jbig2.wasm': '466f45c2a61a698152fb5400c27e56ff2ceb73dcb71fde3fc366a502308eaab0',
  'wasm/qcms_bg.wasm': '663d86126d5f5fcb1c61490f94353e2a8375660b8c5498ab3ebab5a34b08800e',
  'wasm/openjpeg_nowasm_fallback.js': '2855f1590e7fd7abbbf204cd13a5c09d30c92fe2c9313fb72b64aa763fe8b4f3',
  'wasm/jbig2_nowasm_fallback.js': '70150223396487e1ccfef7eac61fc780074ad7fcc9e843b702a8a3bc23107494',
};
export const pdfFiles = (): Plugin => {
  const from = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url));
  const list = (): [string, string][] => {
    const out: [string, string][] = [];
    for (const d of ['cmaps', 'standard_fonts', 'iccs']) for (const f of readdirSync(`${from}${d}`)) out.push([`${d}/${f}`, `${from}${d}/${f}`]);
    for (const name of Object.keys(PDFJS_SHA256)) {
      const got = createHash('sha256').update(readFileSync(`${from}${name}`)).digest('hex');
      if (got !== PDFJS_SHA256[name]) throw new Error(`pdfjs-dist/${name} is not the checked file (sha256 ${got}); the build stops here.`);
      out.push([name, `${from}${name}`]);
    }
    for (const f of readdirSync(`${from}wasm`)) if (/^LICENSE/.test(f)) out.push([`wasm/${f}`, `${from}wasm/${f}`]);
    out.push(['LICENSE', `${from}LICENSE`]);
    return out;
  };
  const TYPES: Record<string, string> = { '.wasm': 'application/wasm', '.js': 'text/javascript' };
  return {
    name: 'capetown-pdfjs',
    generateBundle() { for (const [name, file] of list()) this.emitFile({ type: 'asset', fileName: `pdfjs/${name}`, source: readFileSync(file) }); },
    // While developing, the same files under the same address.
    configureServer(server) {
      const files = new Map(list());
      server.middlewares.use('/pdfjs', (q, r, next) => {
        const file = files.get(decodeURIComponent((q.url ?? '').split('?')[0].replace(/^\//, '')));
        if (!file) return next();
        r.setHeader('content-type', TYPES[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream'); r.end(readFileSync(file));
      });
    },
  };
};

/** Writes /version.json next to index.html so running apps can see that a newer build is out. */
const versionFile = (): Plugin => ({
  name: 'capetown-version',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD, version: VERSION }) });
  },
});

export default defineConfig({
  plugins: [react(), versionFile(), seoHtml(), gamesPages(), mediapipeFiles(), translateFiles(), carFiles(), depthFiles(), convertFiles(), foodFiles(), pdfFiles()],
  define: { __ON_INFO__: JSON.stringify(site.ON_INFO), __BUILD__: JSON.stringify(BUILD), __VERSION__: JSON.stringify(VERSION), __RELEASES__: JSON.stringify(RELEASES) },
  worker: { format: 'es' },
  // A library that only a worker loads is not seen when the dev server looks through the code at its start; found later, it
  // makes the page load anew in the middle of work (and of a test). PhotoEdit's depth worker loads the first one, Git's the others.
  optimizeDeps: { include: ['onnxruntime-web/wasm', 'isomorphic-git', 'buffer', 'pako', 'diff3'] },
  build: { target: 'es2022', sourcemap: true, rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), games: fileURLToPath(new URL('./games/index.html', import.meta.url)), shared: fileURLToPath(new URL('./shared/index.html', import.meta.url)), windowsSignIn: fileURLToPath(new URL('./windows-signin/index.html', import.meta.url)) } } },
  server: { port: 5173 },
  test: { environment: 'node' },
} as any);
