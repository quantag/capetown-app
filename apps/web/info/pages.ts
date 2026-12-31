// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The pages of the information site, gatecape.com: plain HTML written by the build (vite.info.config.ts), with
 * no messenger code and no account. Their one word to the server is the note of a visit (info.js). The words that the app's own home page also has
 * come from src/lib/site.ts and src/lib/guides.ts, so the two cannot drift apart. The rules for wording stand in
 * site.ts: only what is live, no promise of perfect security, nothing claimed about other messengers.
 */
import * as site from '../src/lib/site';
import * as gs from '../src/lib/gamesSite';
import * as ts from '../src/lib/toolsSite';
import * as cs from '../src/lib/citySite';
import * as guides from '../src/lib/guides';
import { HELP_PATH, PLATFORMS_PATH, platformCards } from './platforms';
import { helpPage } from './help';
import { SPEC_PATH, specPage } from './spec';
import { TOPICS, type Topic } from './topics';
import { wholePart } from './whole';
import { SERVICES, SERVICES_PATH, servicePages, servicesPart } from './services';
import { LANGUAGES, OTHERS, editions, keepLanguage, translateHtml, type Gap } from './languages';
import { PRIVACY_READY, legalLinks, privacyPage, supportPage } from './legal';

export interface Release { version: string; date: string; notes: string[] }
export interface Page { path: string; title: string; description: string; keywords?: string[]; body: string; ld?: object; /** The picture for link previews, when it has one of its own. */ image?: string }

export const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const APP_HOST = new URL(site.APP_URL).host;
const rich = (t: string) => esc(t.replace(/\{site\}/g, APP_HOST)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

const P = (d: string) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON: Record<site.IconKey, string> = {
  chats: P('<path d="M4 5h11a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M20 9a1 1 0 0 1 1 1v8h-1v2.500l-3.500-2.500H11"/>'),
  video: P('<rect x="3" y="6" width="12" height="12" rx="2.500"/><path d="m15 11 6-3.500v9L15 13"/>'),
  mic: P('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>'),
  photo: P('<rect x="3" y="4.500" width="18" height="15" rx="2.500"/><circle cx="8.500" cy="9.500" r="1.500"/><path d="m4 17 5-4.500 3.500 3L16 12l5 4.500"/>'),
  once: P('<circle cx="12" cy="12" r="9"/><path d="M10.500 9 12.500 8v8"/>'),
  clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>'),
  devices: P('<rect x="2.500" y="5" width="13" height="10" rx="1.500"/><path d="M6 19h6"/><rect x="16.500" y="9" width="5" height="10" rx="1.200"/>'),
  bell: P('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4"/>'),
  smile: P('<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500a4.500 4.500 0 0 0 7 0M9 9.500v.01M15 9.500v.01"/>'),
};

const NAV = [['/messenger/', 'Messenger'], ['/apps/', 'Apps'], [SERVICES_PATH, 'Services'], [HELP_PATH, 'Help']] as const;
/**
 * The languages, at the right end of the header: a list that opens without any program (info.js remembers the choice).
 * Each leads to this page in that language, or to its home page where this page is not translated.
 */
const languages = (path: string, code: string, ready: Set<string>) => {
  const now = LANGUAGES.find((l) => l.code === code)!, here = path === '/404' ? '/' : path;
  const link = (l: typeof now) => {
    const has = l.code === 'en' || ready.has(l.code);
    return `<a href="${l.code === 'en' ? here : `/${l.code}${has ? here : '/'}`}" hreflang="${l.code}" lang="${l.code}" data-lang="${l.code}"${l.code === code ? ' aria-current="true"' : ''}${has && l.offer ? ` data-offer="${l.offer}" data-close="${l.close}"` : ''}>${l.flag}${l.name}</a>`;
  };
  return `<details class="langs"><summary aria-label="Language: ${now.name}">${now.flag}<span>${now.code.toUpperCase()}</span></summary><div>${LANGUAGES.map(link).join('')}</div></details>`;
};
const head = (path: string) => `<a class="skip" href="#main">Skip to the text</a>
<header class="top"><div class="w">
  <a class="brand" href="/"><img src="/icon.svg" width="36" height="36" alt="">GateCape</a>
  <nav aria-label="Pages">${NAV.map(([h, t]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  <a class="btn small" href="${site.APP_OPEN_URL}">Open GateCape</a>
  <langs></langs>
</div></header>`;

const foot = () => `<footer class="foot"><div class="w">
  <div class="footgrid">
    <div><a class="brand" href="/"><img src="/icon.svg" width="36" height="36" alt="">GateCape</a><p>${esc(site.MOTTO)}</p></div>
    <div><h2>Messenger</h2><a href="${site.APP_OPEN_URL}">Open GateCape</a><a href="/messenger/">What it can do</a><a href="/whats-new/">What’s new</a><a href="${HELP_PATH}">Help</a><a href="${SPEC_PATH}">Specification</a></div>
    <div><h2>Services</h2>${SERVICES.slice(0, 4).map((x) => `<a href="${x.path}">${esc(x.name)}</a>`).join('')}<a href="${SERVICES_PATH}">All services</a></div>
    <div><h2>More to read</h2>${TOPICS.filter((t) => t.path !== '/open-source-messenger/').map((t) => `<a href="${t.path}">${esc(t.nav)}</a>`).join('')}</div>
    ${site.OPEN ? `<div><h2>Open source</h2><a href="${site.SOURCE_URL}">Source code</a><a href="${site.DISCUSSIONS_URL}">Discussions</a></div>` : ''}
  </div>
  <p class="legal">${legalLinks()}</p>
  <p class="note">${esc(site.COPYRIGHT)}</p>
</div></footer>`;

const cta = () => `<section class="end"><div class="w">
  <img src="/icon-512.png" width="112" height="112" alt="">
  <h2>Start your first private chat</h2>
  <p>It takes less than a minute, and it is free.</p>
  <a class="btn" href="${site.APP_OPEN_URL}">Open GateCape</a>
</div></section>`;

// ---------- home ----------
/** A drawing of the app made of plain elements: made-up people, no screenshot. */
const row = (n: string, c: string, t: string, at: string, more = '') => `<div class="crow${more.includes('on') ? ' on' : ''}"><i class="ava" style="--c:${c}">${n[0]}</i><span><b>${n}</b><small>${t}</small></span><em>${at}${/\d/.test(more) ? `<u>${more.replace(/\D/g, '')}</u>` : ''}</em></div>`;
const desk = `<div class="desk" aria-hidden="true">
  <div class="side"><div class="find">Search</div>
    ${row('Amara', '#2f9fb0', 'Voice message', '18:42', 'on')}${row('Weekend hike', '#d98a3d', 'Leo: I have the map', '18:30', '3')}${row('Leo', '#7d6fd0', 'See you at six', '17:05')}${row('Book club', '#4d9a62', 'Nia: chapter four!', '16:21', '1')}${row('Saved Messages', '#3b82c4', 'Tickets.pdf', 'Tue')}
  </div>
  <div class="talk">
    <div class="bar"><i class="ava" style="--c:#2f9fb0">A</i><span><b>Amara</b><small>online, end-to-end encrypted</small></span></div>
    <div class="msgs">
      <p>Landed! The view from the mountain is unreal</p>
      <p class="me">Send pictures! Call tonight?</p>
      <p class="voice"><i>${P('<path d="M8 5.500v13l10-6.500z" fill="currentColor"/>')}</i><span>${[7, 14, 9, 18, 12, 22, 9, 16, 11, 20, 13, 7, 17, 10, 14, 6].map((h) => `<s style="height:${h}px"></s>`).join('')}</span>0:14</p>
      <p class="sys">Video call, 24 min</p>
      <p class="me">Best call of the week</p>
    </div>
    <div class="write">Message</div>
  </div>
</div>`;
const phone = `<div class="phone" aria-hidden="true"><div class="screen">
  <div class="bar"><i class="ava" style="--c:#d98a3d">W</i><span><b>Weekend hike</b><small>5 members</small></span></div>
  <div class="msgs"><p><b style="color:#9a5b17">Leo</b>I have the map</p><p><b style="color:#24744a">Nia</b>Who brings the coffee?</p><p class="me">Me. Start at seven?</p><p><b style="color:#24744a">Nia</b>Seven it is</p></div>
  <div class="write">Message</div>
</div></div>`;

/** All tools with a picture, some of those that need an account in large (as many as leave no gap in rows of three), and the two games that look best. */
const SHAREIT = '<span class="mark"><svg viewBox="0 0 54 54" fill="currentColor" aria-hidden="true"><path opacity=".6" d="M53.365 32.849A27 27 0 1 0 32.849 53.365L24.144 44.659A14.507 14.507 0 0 1 44.659 24.144Z"/><path d="M27.008 27.008a10.652 10.652 0 0 1 15.063 0l8.802 8.801a10.652 10.652 0 0 1-15.063 15.064l-8.802-8.802a10.652 10.652 0 0 1 0-15.063Z"/></svg></span>';
const shot = (src: string) => `<img src="${src}" width="812" height="812" alt="" loading="lazy">`;
const card = (x: { name: string; text: string; href: string; pic: string; go: string }, wide = false) => `<li${wide ? ' class="wide"' : ''}><a href="${x.href}">${x.pic}<b>${esc(x.name)}</b><span>${esc(x.text)}</span><em>${x.go}</em></a></li>`;
const tools = () => [...ts.SITE_TOOLS].sort((a, b) => Number(!!b.account) - Number(!!a.account)).map((t, i, all) => card({
  name: t.name, text: t.lead, href: t.href ?? ts.toolPath(t.id), pic: t.href ? SHAREIT : shot(ts.toolShot(t.id)), go: t.href ? 'Open Share\u2011IT' : 'See more',
}, i < [0, 4, 2][all.length % 3])).join('');
/** The person chose to keep only a couple of games here; all the others are in the list of games. */
const BEST_GAMES = ['ahoy', 'builder'];
const games = () => BEST_GAMES.map((id) => site.GAMES.find((g) => g.img === `/shots/${id}.png`)!).map((g) => card({ name: g.title, text: g.text, href: gs.gamePath(g.img.replace(/^.*\/|\.png$/g, '')), pic: shot(g.img), go: 'See more' }, true)).join('');

/** What the messenger's page promises right at the top. Every line must be true today and lead to where it can be checked. */
const VOWS: { icon: string; title: string; text: string; link: string; href: string }[] = [
  { icon: P('<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3M12 14.500v2.500"/>'), title: 'No back door', text: 'The keys to your chats stay on your devices. Our server passes on encrypted messages and has no key to open them.', link: 'What the server knows', href: `${SPEC_PATH}#server` },
  ...(site.OPEN ? [{ icon: P('<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>'), title: 'Open source', text: 'The app, the server and the encryption are public, so anyone can check how they work.', link: 'Read the code', href: site.SOURCE_URL }] : []),
  ...(site.OPEN ? [{ icon: P('<rect x="4" y="4" width="16" height="6.500" rx="2"/><rect x="4" y="13.500" width="16" height="6.500" rx="2"/><path d="M8 7.250h.01M8 16.750h.01M12 7.250h4M12 16.750h4"/>'), title: 'On your own server', text: 'Install GateCape yourself, also inside your local network. Only sign-in and notifications still go out to the internet.', link: 'What it needs', href: '/self-hosted-messenger/' }] : []),
  { icon: P('<circle cx="12" cy="12" r="1.500"/><ellipse cx="12" cy="12" rx="10" ry="4.200" transform="rotate(45 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4.200" transform="rotate(-45 12 12)"/>'), title: 'PQC enabled', text: 'Post-quantum encryption is built in. It is optional and off by default. A chat uses it once everyone in it has turned it on.', link: 'How it works', href: '/post-quantum-messenger/' },
  { icon: P('<path d="M14.500 6.500a4.500 4.500 0 0 0-5.700 5.700l-5.300 5.300a2.100 2.100 0 0 0 3 3l5.300-5.300a4.500 4.500 0 0 0 5.700-5.700l-2.700 2.700-2.500-.500-.5-2.500z"/>'), title: 'Tools inside', text: 'A calendar with your calls, mail for your own mailboxes, the weather, a vault for passwords, an SSH client, a translator, a spreadsheet and big files by a link. All free, with no ads.', link: 'See the tools', href: '/messenger/#tools' },
];

const big = site.FEATURES.slice(0, 3), rest = site.FEATURES.slice(3);
/** Just links (the person's wish): a new door is one more line here. It does not say "no sign-up": people see that themselves. */
const straight = (list: { name: string; href: string }[]) => list.map((x) => `<a href="${x.href}">${esc(x.name)}</a>`).join(' ');
const DOORS: { name: string; href: string; html: string }[] = [
  { name: 'Messenger', href: '/messenger/', html: `<p>${site.OPEN ? 'Open source, PQC enabled' : 'PQC enabled'}. Chat, audio and video calls.</p>` },
  // One press from here to a game or tool that runs: a few from several folders, about two lines of them. The rest is behind "Apps".
  { name: 'Apps', href: ts.APPS_PATH, html: `<p class="straight">${straight([
    ...['ahoy', 'chess', 'solitaire'].map((id) => ({ name: gs.siteGame(id)!.name, href: gs.gamePath(id) })),
    ...['weather', 'sheet', 'docs', 'code', 'synth'].map((id) => ts.siteTool(id)!).map((t) => ({ name: t.name, href: ts.toolPath(t.id) })),
  ])}</p>` },
];
const home = (): Page => ({
  path: '/', title: site.HOME_TITLE, description: site.HOME_DESCRIPTION, keywords: ['all-in-one platform', 'messenger with mail, calendar and documents', 'free online tools without registration', 'free browser games no sign-up', 'online spreadsheet without account', 'weather without ads', 'open source messenger', 'PQC enabled messenger'],
  ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'GateCape', slogan: site.SLOGAN, url: `${site.INFO_URL}/`, description: site.HOME_DESCRIPTION },
  body: `
<section class="hero gate"><div class="w">
  <h1>${esc(site.SLOGAN)}</h1>
  <p class="one">${esc(site.HOME_LEAD)}</p>
  <div class="light"><img src="/mountain.webp" width="1040" height="801" alt="" fetchpriority="high"></div>
  <p class="enter"><a class="btn" href="${cs.CITY_PATH}" title="${esc(cs.CITY_NAME)}: walk to every game and tool in 3D">${esc(cs.CITY_ENTER)}</a></p>
  <p class="what"><a class="btn line" href="${SPEC_PATH}">What is it?</a></p>
  <ul class="doors">${DOORS.map((d) => `<li><h2><a href="${d.href}">${esc(d.name)}</a></h2>${d.html}</li>`).join('')}</ul>
</div></section>${wholePart()}${servicesPart()}`,
});

// ---------- the messenger ----------
const messenger = (): Page => ({
  path: '/messenger/', title: site.INFO_TITLE, description: site.INFO_DESCRIPTION, keywords: ['most secure messenger', 'encrypted messenger', 'messenger with no back door', 'messenger with password vault', 'messenger with SSH client', 'messenger with offline translator', 'messenger with tools', 'messenger with games', ...site.SEO_KEYWORDS],
  ld: {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'GateCape', slogan: site.PROMISE, url: `${site.INFO_URL}/messenger/`, description: site.INFO_DESCRIPTION, image: `${site.INFO_URL}/og.png`,
    applicationCategory: 'CommunicationApplication', operatingSystem: 'Web browser (Android, iOS, Windows, macOS, Linux)', isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, featureList: [...VOWS.map((v) => v.title), ...site.FEATURES.map((f) => f.title)],
    ...(site.OPEN ? { license: 'https://www.apache.org/licenses/LICENSE-2.0', sameAs: [site.SOURCE_URL] } : {}),
  },
  body: `
<section class="hero"><div class="w">
  <div class="pitch">
    <h1>${esc(site.PROMISE)}</h1>
    <p class="lead">${esc(site.LEAD)}</p>
    <p class="acts"><a class="btn" href="${site.APP_OPEN_URL}">Open GateCape</a><a class="btn line" href="${PLATFORMS_PATH}">Install the app</a></p>
    <p class="made">${site.OPEN ? '<a href="/open-source-messenger/">Open source</a>, free' : 'Free'}, with no ads. ${esc(site.MOTTO)}.</p>
  </div>
  <figure class="peak">
    <div class="art"><img src="/mountain.webp" width="1040" height="801" alt="The GateCape mountain: snow, rock and ice around an open gate with a sunset behind it" fetchpriority="high"></div>
    <figcaption><b>What our server sees</b><span class="cipher" aria-hidden="true"><code>9f 3c a1 07 e8 5b 42 d6 1e 90 bb 7a</code><code>c4 18 6d f2 03 a9 5e 71 8c 2f d0 36</code><code>5a e7 90 1b 6c 48 f3 25 b8 0d 97 ce</code></span></figcaption>
  </figure>
  <ul class="vows">${VOWS.map((v) => `<li>${v.icon}<h2>${esc(v.title)}</h2><p>${esc(v.text)}</p><a href="${v.href}">${esc(v.link)}</a></li>`).join('')}</ul>
</div></section>

<section class="show"><div class="w">${desk}${phone}</div></section>

<section class="snow" id="features"><div class="w">
  <h2>${esc(site.FEATURES_TITLE)}</h2><p class="sub">${esc(site.FEATURES_SUB)}</p>
  <div class="bigs">${big.map((f) => `<article>${ICON[f.icon]}<h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></article>`).join('')}</div>
  <div class="feats">${rest.map((f) => `<article>${ICON[f.icon]}<div><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p>${f.install ? `<a href="${PLATFORMS_PATH}">How to install</a>` : ''}</div></article>`).join('')}</div>
  <h2 class="platsh" id="platforms">On every device you have</h2><p class="sub">One account on all of them. Choose your system for the steps.</p>
  ${platformCards()}
</div></section>

<section class="deep"><div class="w">
  <h2>${esc(site.SECURITY_TITLE)}</h2><p class="sub">${esc(site.SECURITY_SUB)}</p>
  <div class="secs">${site.SECURITY.slice(0, 6).map((s) => `<div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('')}</div>
  <p class="acts"><a class="btn line" href="${SPEC_PATH}">Specification</a></p>
</div></section>

<section class="play" id="tools"><div class="w">
  <h2>Tools you would otherwise look for elsewhere</h2><p class="sub">They are part of GateCape, in the Apps tab next to your chats. Free, with no ads.</p>
  <ul class="tools">${tools()}</ul>
  <h2 class="gamesh">And games, when work is done</h2>
  <ul class="tools">${games()}</ul>
  <p class="acts"><a class="btn" href="${ts.TOOLS_PATH}">All tools</a><a class="btn line" href="${gs.GAMES_PATH}">All games</a></p>
</div></section>

<section class="snow"><div class="w">
  <h2>${esc(site.WHY_TITLE)}</h2>
  <div class="why">${site.WHY.map((x) => `<div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div>`).join('')}</div>
  <div class="open">
    ${site.OPEN ? `<div><h2>${esc(site.OPEN_TITLE)}</h2><p>${esc(site.OPEN_TEXT)}</p><p class="acts"><a class="btn dark" href="${site.SOURCE_URL}">Read the code</a><a href="${site.DISCUSSIONS_URL}">Found a bug? Tell us</a></p></div>` : ''}
    <div><h2>${esc(site.MADE_TITLE)}</h2><p>${esc(site.MADE_TEXT)}</p><p class="acts"><a href="/whats-new/">See what is new</a></p></div>
  </div>
</div></section>
${cta()}`,
});

// ---------- one question, one page ----------
const topic = (t: Topic): Page => {
  const id = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    path: t.path, title: t.title, description: t.description, keywords: t.keywords,
    ld: { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'GateCape', item: `${site.INFO_URL}/` }, { '@type': 'ListItem', position: 2, name: t.nav, item: `${site.INFO_URL}${t.path}` }] },
    body: `
<section class="page"><div class="w"><h1>${esc(t.h1)}</h1><p class="lead">${esc(t.lead)}</p><p class="acts"><a class="btn" href="${site.APP_OPEN_URL}">Open GateCape</a><a class="btn line" href="${SPEC_PATH}">Specification</a></p></div></section>
<section class="snow doc"><div class="w cols">
<nav class="toc" aria-label="On this page">${t.parts.map(([h]) => `<a href="#${id(h)}">${esc(h)}</a>`).join('')}</nav>
<div class="text">${t.parts.map(([h, html]) => `<h2 id="${id(h)}">${esc(h)}</h2>\n${html}`).join('\n')}
<h2>Read next</h2><ul>${TOPICS.filter((x) => x !== t).map((x) => `<li><a href="${x.path}">${esc(x.h1)}</a></li>`).join('')}</ul>
</div></div></section>
${cta()}`,
  };
};

// ---------- what is new ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (d: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : d; };
/** Notes for whoever runs a server do not belong on a page for everybody. */
const forPeople = (n: string) => !/server update|server apply|server-setup|\.env\b|audit/i.test(n);
const news = (releases: Release[]): Page => {
  const list = releases.map((r) => ({ ...r, notes: r.notes.filter(forPeople) })).filter((r) => r.notes.length).slice(0, 25);
  return {
    path: '/whats-new/', title: 'What is new in GateCape', description: 'The latest versions of the GateCape messenger and what changed in each of them.',
    body: `
<section class="page"><div class="w"><h1>What’s new</h1><p class="lead">GateCape updates itself. These are the latest versions.</p></div></section>
<section class="snow news"><div class="w">${list.map((r) => `<article id="v${r.version}"><header><h2>${r.version}</h2><time>${day(r.date)}</time></header><ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></article>`).join('')}
${site.OPEN ? `<p class="acts"><a href="${site.SOURCE_URL}/blob/main/CHANGELOG.md">All versions</a></p>` : ''}</div></section>
${cta()}`,
  };
};

const missing = (): Page => ({ path: '/404', title: 'Page not found | GateCape', description: 'This page does not exist.', body: `<section class="page lost"><div class="w"><h1>There is nothing at this address</h1><p class="lead">The page may have moved. The home page leads to everything else.</p><p class="acts"><a class="btn" href="/">Home page</a><a class="btn line" href="${HELP_PATH}">Help</a></p></div></section>` });

export const pages = (releases: Release[]): Page[] => [home(), messenger(), ...TOPICS.map(topic), ...servicePages(), helpPage(cta()), specPage(cta()), ...(PRIVACY_READY ? [privacyPage()] : []), supportPage(), news(releases), missing()];

/** `code`: the language `p` is in. `ready`: the languages other than English that have this page. `links`: the pages that exist in this language. */
const render = (p: Page, code: string, ready: Set<string>, links: Set<string>, gaps?: Gap[], used?: Set<string>): string => {
  const at = (c: string) => `${site.INFO_URL}${c === 'en' ? '' : `/${c}`}${p.path}`, url = at(code), lost = p.path === '/404', other = code !== 'en';
  const frame = (html: string) => (other ? keepLanguage(translateHtml(html, code, gaps, used), code, links) : html);
  return `<!doctype html>
<html lang="${code}"${LANGUAGES.find((l) => l.code === code)!.rtl ? ' dir="rtl"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
${p.keywords ? `<meta name="keywords" content="${esc(p.keywords.join(', '))}">\n` : ''}${lost ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">${ready.size ? ['en', ...ready].map((c) => `\n<link rel="alternate" hreflang="${c}" href="${at(c)}">`).join('') + `\n<link rel="alternate" hreflang="x-default" href="${at('en')}">` : ''}`}
<meta name="theme-color" content="#020d13">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:site_name" content="GateCape">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${site.INFO_URL}/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/mona-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/info.css?v=%CSS%">
${p.ld ? `<script type="application/ld+json">${JSON.stringify(p.ld).replace(/</g, '\\u003c')}</script>` : ''}
<script src="/info.js?v=%JS%" defer></script>
</head>
<body>
${frame(head(p.path)).replace('<langs></langs>', languages(p.path, code, ready))}
<main id="main">${other ? keepLanguage(p.body, code, links) : p.body}</main>
${frame(foot())}
</body>
</html>
`;
};

/** An address of a page that is not ready in a language any more (or not yet): on to the English one. */
const toEnglish = (path: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>GateCape</title><meta name="robots" content="noindex"><link rel="canonical" href="${site.INFO_URL}${path}"><meta http-equiv="refresh" content="0; url=${path}"><a href="${path}">GateCape</a></html>`;

/** The names of a page's languages for search engines. */
export const alternates = (path: string, ready: Set<string>) => (ready.size ? [...['en', ...ready].map((c) => `<link rel="alternate" hreflang="${c}" href="${site.INFO_URL}${c === 'en' ? '' : `/${c}`}${path}">`), `<link rel="alternate" hreflang="x-default" href="${site.INFO_URL}${path}">`].join('\n') : '');
/** A page of the apps in another language (apps.ts): in the frame of the built games page, with no program. The app opens on the English page. */
const renderApp = (p: Page, code: string, ready: Set<string>, links: Set<string>, shell: string): string => {
  const url = `${site.INFO_URL}/${code}${p.path}`, image = p.image ?? `${site.INFO_URL}/og.png`;
  const tags = `<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${url}">
${alternates(p.path, ready)}
<meta property="og:site_name" content="GateCape">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="${p.image ? 'summary' : 'summary_large_image'}">
${(p.ld as object[] | undefined ?? []).map((x) => `<script type="application/ld+json">${JSON.stringify(x).replaceAll(`"${site.INFO_URL}${p.path}"`, `"${url}"`).replace(/</g, '\\u003c')}</script>`).join('\n')}
<script src="/info.js?v=%JS%" defer></script>`;
  return shell.replace(/<script type="module"[^>]*><\/script>|<link rel="modulepreload"[^>]*>/g, '')
    .replace(/<html[^>]*>/, `<html lang="${code}"${LANGUAGES.find((l) => l.code === code)!.rtl ? ' dir="rtl"' : ''}>`)
    .replace('<!--games-head-->', () => tags)
    .replace('<!--games-body-->', () => keepLanguage(p.body, code, links).replace('<langs></langs>', languages(p.path, code, ready)));
};

/** Every page as a file: in English, then in each language it is ready in. `apps`: the pages of the apps, whose English files are written elsewhere (gamesPages in vite.config.ts), and `shell`, the built page they stand in. `gaps`: what has no translation, by language. */
export const everyPage = (releases: Release[], apps: Page[] = [], shell = '') => {
  const all = pages(releases), langs = editions([...all, ...apps]), ofApp = new Set(apps.map((p) => p.path)), files: { path: string; html: string; listed: boolean }[] = [], gaps: Record<string, Gap[]> = {}, used: Record<string, Set<string>> = {};
  const ready = (path: string) => new Set(langs.filter((e) => e.pages.some((p) => p.path === path)).map((e) => e.code));
  for (const p of all) files.push({ path: p.path, html: render(p, 'en', ready(p.path), new Set()), listed: p.path !== '/404' });
  for (const e of langs) {
    const links = new Set(e.pages.map((p) => p.path));
    for (const p of e.pages) files.push({ path: `/${e.code}${p.path}`, html: ofApp.has(p.path) ? renderApp(p, e.code, ready(p.path), links, shell) : render(p, e.code, ready(p.path), links, e.gaps, e.used), listed: true });
    for (const path of e.forward) files.push({ path: `/${e.code}${path}`, html: toEnglish(path), listed: false });
    gaps[e.code] = e.gaps; used[e.code] = e.used;
  }
  if (OTHERS.length !== langs.length) throw new Error('A language is missing.');
  return { files, gaps, used, ready };
};
