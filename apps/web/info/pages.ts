// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The pages of the information site, getcapetown.com: plain HTML written by the build (vite.info.config.ts), with
 * no messenger code, no account and no connection to the server. The words that the app's own home page also has
 * come from src/lib/site.ts and src/lib/guides.ts, so the two cannot drift apart. The rules for wording stand in
 * site.ts: only what is live, no promise of perfect security, nothing claimed about other messengers.
 */
import * as site from '../src/lib/site';
import * as gs from '../src/lib/gamesSite';
import * as guides from '../src/lib/guides';
import { LINUX, LINUX_PATH, linuxPage } from './linux';
import { TOPICS, type Topic } from './topics';

export interface Release { version: string; date: string; notes: string[] }
export interface Page { path: string; title: string; description: string; keywords?: string[]; body: string; ld?: object }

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

const NAV = [['/#features', 'Features'], ['/security/', 'Security'], ['/games/', 'Games'], ['/help/', 'Help']] as const;
const head = (path: string) => `<a class="skip" href="#main">Skip to the text</a>
<header class="top"><div class="w">
  <a class="brand" href="/"><img src="/icon.svg" width="36" height="36" alt="">CapeTown</a>
  <nav aria-label="Pages">${NAV.map(([h, t]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  <a class="btn small" href="${site.APP_OPEN_URL}">Open CapeTown</a>
</div></header>`;

const foot = () => `<footer class="foot"><div class="w">
  <div class="footgrid">
    <div><a class="brand" href="/"><img src="/icon.svg" width="36" height="36" alt="">CapeTown</a><p>${esc(site.MOTTO)}</p></div>
    <div><h2>Messenger</h2><a href="${site.APP_OPEN_URL}">Open CapeTown</a><a href="/#features">Features</a><a href="/help/#install">Install the app</a>${LINUX ? `<a href="${LINUX_PATH}">Linux terminal</a>` : ''}<a href="/whats-new/">What’s new</a></div>
    <div><h2>Learn</h2><a href="/security/">How it protects you</a><a href="/security/#server">What the server knows</a><a href="/help/">Help</a></div>
    <div><h2>Looking for</h2>${TOPICS.map((t) => `<a href="${t.path}">${esc(t.nav)}</a>`).join('')}</div>
    <div><h2>Play</h2><a href="/games/">All games</a><a href="/games/fame/">Halls of fame</a></div>
    ${site.OPEN ? `<div><h2>Open source</h2><a href="${site.SOURCE_URL}">Source code</a><a href="${site.DISCUSSIONS_URL}">Discussions</a></div>` : ''}
  </div>
  <p class="note">CapeTown is an independent project. It is not affiliated with Telegram, WhatsApp or Snapchat; those names belong to their owners.</p>
</div></footer>`;

const cta = () => `<section class="end"><div class="w">
  <img src="/icon-512.png" width="112" height="112" alt="">
  <h2>Start your first private chat</h2>
  <p>It takes less than a minute, and it is free.</p>
  <a class="btn" href="${site.APP_OPEN_URL}">Open CapeTown</a>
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

/** Every game as a small picture that leads to its page. */
const wall = () => site.GAMES.map((g) => `<a href="${site.gamePlayUrl(g.img)}"><img src="${g.img.replace('/shots/', '/shots/small/').replace('.png', '.webp')}" width="320" height="320" alt="${esc(g.title)}" loading="lazy"><span>${esc(g.title)}</span></a>`).join('');

/** What the home page promises right at the top. Every line must be true today and lead to where it can be checked. */
const VOWS: { icon: string; title: string; text: string; link: string; href: string }[] = [
  { icon: P('<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3M12 14.500v2.500"/>'), title: 'No back door', text: 'The keys to your chats stay on your devices. Our server passes on encrypted messages and has no key to open them.', link: 'What the server knows', href: '/security/#server' },
  ...(site.OPEN ? [{ icon: P('<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>'), title: 'Open source', text: 'The app, the server and the encryption are public, so anyone can check how they work.', link: 'Read the code', href: site.SOURCE_URL }] : []),
  ...(site.OPEN ? [{ icon: P('<rect x="4" y="4" width="16" height="6.500" rx="2"/><rect x="4" y="13.500" width="16" height="6.500" rx="2"/><path d="M8 7.250h.01M8 16.750h.01M12 7.250h4M12 16.750h4"/>'), title: 'On your own server', text: 'Install CapeTown yourself, also inside your local network. Only sign-in and notifications still go out to the internet.', link: 'What it needs', href: '/self-hosted-messenger/' }] : []),
  { icon: P('<circle cx="12" cy="12" r="1.500"/><ellipse cx="12" cy="12" rx="10" ry="4.200" transform="rotate(45 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4.200" transform="rotate(-45 12 12)"/>'), title: 'PQC enabled', text: 'Post-quantum encryption is built in. It is optional and off by default. A chat uses it once everyone in it has turned it on.', link: 'How it works', href: '/post-quantum-messenger/' },
  { icon: P('<path d="M7.500 7h9a5 5 0 0 1 4.900 6l-.7 3.500a2.300 2.300 0 0 1-4 1L14.500 15h-5l-2.200 2.500a2.300 2.300 0 0 1-4-1L2.600 13a5 5 0 0 1 4.900-6zM8 9.500v3M6.500 11h3M15.500 11h.01M17.500 11h.01"/>'), title: `${gs.SITE_GAMES.length} games inside`, text: 'Play alone or challenge a chat. All free, with no ads. You can try them here without an account.', link: 'Play now', href: '/games/' },
  { icon: P('<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M11 18.500h2M4 4l16 16"/>'), title: 'No phone number', text: 'Sign in with Google and pick a @username. Your number stays yours, and nobody sees your email.', link: 'How people find you', href: '/messenger-without-phone-number/' },
];
/** Where the three texts of site.WHY go on. */
const WHY_MORE = ['/telegram-alternative/', '/whatsapp-alternative/', ''];

const big = site.FEATURES.slice(0, 3), rest = site.FEATURES.slice(3);
const home = (): Page => ({
  path: '/', title: site.INFO_TITLE, description: site.INFO_DESCRIPTION, keywords: ['most secure messenger', 'encrypted messenger', 'messenger with no back door', 'messenger with games', ...site.SEO_KEYWORDS],
  ld: {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'CapeTown', slogan: site.SLOGAN, url: `${site.INFO_URL}/`, description: site.INFO_DESCRIPTION, image: `${site.INFO_URL}/og.png`,
    applicationCategory: 'CommunicationApplication', operatingSystem: 'Web browser (Android, iOS, Windows, macOS, Linux)', isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, featureList: [...VOWS.map((v) => v.title), ...site.FEATURES.map((f) => f.title)],
    ...(site.OPEN ? { license: 'https://www.apache.org/licenses/LICENSE-2.0', sameAs: [site.SOURCE_URL] } : {}),
  },
  body: `
<section class="hero"><div class="w">
  <div class="pitch">
    <h1>${esc(site.SLOGAN)}</h1>
    <p class="lead">${esc(site.LEAD)}</p>
    <p class="acts"><a class="btn" href="${site.APP_OPEN_URL}">Open CapeTown</a><a class="btn line" href="/help/#install">Install the app</a></p>
    <p class="made">An alternative to <a href="/telegram-alternative/">Telegram</a> and <a href="/whatsapp-alternative/">WhatsApp</a>. Free, with no ads. ${esc(site.MOTTO)}.</p>
  </div>
  <figure class="peak">
    <div class="art"><img src="/mountain.webp" width="1040" height="801" alt="The CapeTown mountain: snow, rock and ice around a speech bubble" fetchpriority="high">
      <div class="hole" aria-hidden="true"><p>Landed! Call tonight?</p><p>Tickets are booked</p><p>Miss you already</p></div></div>
    <figcaption><b>What our server sees</b><span class="cipher" aria-hidden="true"><code>9f 3c a1 07 e8 5b 42 d6 1e 90 bb 7a</code><code>c4 18 6d f2 03 a9 5e 71 8c 2f d0 36</code><code>5a e7 90 1b 6c 48 f3 25 b8 0d 97 ce</code></span></figcaption>
  </figure>
  <ul class="vows">${VOWS.map((v) => `<li>${v.icon}<h2>${esc(v.title)}</h2><p>${esc(v.text)}</p><a href="${v.href}">${esc(v.link)}</a></li>`).join('')}</ul>
</div></section>

<section class="show"><div class="w">${desk}${phone}</div></section>

<section class="snow" id="features"><div class="w">
  <h2>${esc(site.FEATURES_TITLE)}</h2><p class="sub">${esc(site.FEATURES_SUB)}</p>
  <div class="bigs">${big.map((f) => `<article>${ICON[f.icon]}<h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></article>`).join('')}</div>
  <div class="feats">${rest.map((f) => `<article>${ICON[f.icon]}<div><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p>${f.install ? '<a href="/help/#install">How to install</a>' : ''}</div></article>`).join('')}</div>
</div></section>

<section class="deep"><div class="w">
  <h2>${esc(site.SECURITY_TITLE)}</h2><p class="sub">${esc(site.SECURITY_SUB)}</p>
  <div class="secs">${site.SECURITY.slice(0, 6).map((s) => `<div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('')}</div>
  <p class="acts"><a class="btn line" href="/security/">See exactly how it works</a></p>
</div></section>

<section class="play"><div class="w">
  <h2>${esc(site.GAMES_TITLE)}</h2><p class="sub">${esc(site.GAMES_SUB)}</p>
  <div class="wall">${wall()}</div>
  <p class="acts"><a class="btn" href="/games/">${esc(site.GAMES_PLAY)}</a></p>
</div></section>

<section class="snow"><div class="w">
  <h2>${esc(site.WHY_TITLE)}</h2>
  <div class="why">${site.WHY.map((x, i) => `<div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${WHY_MORE[i] ? `<a href="${WHY_MORE[i]}">Read more</a>` : ''}</div>`).join('')}</div>
  <div class="open">
    ${site.OPEN ? `<div><h2>${esc(site.OPEN_TITLE)}</h2><p>${esc(site.OPEN_TEXT)}</p><p class="acts"><a class="btn dark" href="${site.SOURCE_URL}">Read the code</a><a href="${site.DISCUSSIONS_URL}">Found a bug? Tell us</a></p></div>` : ''}
    <div><h2>${esc(site.MADE_TITLE)}</h2><p>${esc(site.MADE_TEXT)}</p><p class="acts"><a href="/whats-new/">See what is new</a></p></div>
  </div>
</div></section>
${cta()}`,
});

// ---------- security ----------
const pq = site.SECURITY.find((s) => s.title.includes('PQC'))!;
const security = (): Page => ({
  path: '/security/', title: 'Secure messenger: how CapeTown encrypts chats and calls', description: 'How a secure messenger works, in plain words: end-to-end encryption with MLS, keys only on your devices, encrypted calls, and exactly what our server knows.',
  keywords: ['secure messenger', 'end-to-end encrypted messenger', 'encrypted chat', 'encrypted group chat', 'encrypted video calls', 'MLS', 'RFC 9420', 'what the server knows'],
  body: `
<section class="page"><div class="w"><h1>How CapeTown protects you</h1><p class="lead">${esc(site.SECURITY_SUB)} The parts that are not covered are on this page too.</p></div></section>
<section class="snow doc"><div class="w cols">
<nav class="toc" aria-label="On this page"><a href="#chats">Chats and files</a><a href="#calls">Calls</a><a href="#devices">Your devices</a><a href="#account">Your account</a><a href="#pq">Post-quantum</a><a href="#server">What the server knows</a><a href="#limits">Limits</a><a href="#report">Report a problem</a></nav>
<div class="text">
<h2 id="chats">Chats and files</h2>
<p>Every chat is end-to-end encrypted, one to one and in groups. There is no unencrypted mode. CapeTown uses <a href="https://www.rfc-editor.org/rfc/rfc9420">Messaging Layer Security (MLS, RFC 9420)</a>, the open standard of the Internet Engineering Task Force, through the open source library OpenMLS.</p>
<p>The members of a chat are devices. Each has keys of its own, made on that device. The keys change as people and devices come and go, so someone who leaves a group cannot read what is written after that.</p>
<p>Photos, videos and files are encrypted on your device before they are uploaded. The key travels inside the encrypted message.</p>
<h2 id="calls">Calls</h2>
<p>Sound and picture are encrypted with a key that comes from the chat itself. Calls pass through our call server, which forwards data it cannot decode. Both sides can compare a short call code to be sure that nobody sits in between.</p>
<h2 id="devices">Your devices</h2>
<p>A new device has to be approved from one you already use, with a code or by scanning a QR code. You choose whether old messages go along. In Settings you see all your devices and can remove any of them.</p>
<p>To be sure of a contact, compare the safety number or scan their QR code. CapeTown warns you if their keys ever change.</p>
<h2 id="account">Your account</h2>
<p>You sign in with Google. No phone number is asked for, and your email is never shown to other people. A passkey adds a second step, App Lock puts a passcode on the app, and you can delete your account in Settings.</p>
<h2 id="pq">Post-quantum encryption</h2>
<p>${esc(pq.text)}</p>
<p>Two limits: channels do not use it yet, and messages sent before a chat switched keep the protection they had.</p>
<h2 id="server">What the server knows</h2>
<div class="knows">
  <div><h3>It cannot read</h3><ul><li>Messages, reactions and stories</li><li>Private photos, videos, voice messages and files</li><li>Sound and picture of calls</li><li>Any key that opens them</li></ul></div>
  <div><h3>It does know</h3><ul><li>Your Google account id, email and name</li><li>Your @username and public profile, if you made one</li><li>Your devices, their public keys and when they were last online</li><li>Which devices belong to which chat, because it has to deliver there</li></ul></div>
</div>
<p>Encrypted messages that could not be delivered are deleted after 30 days.</p>
<p>Two things are readable by design, because you publish them yourself: photos you put in the <b>Public</b> part of your profile, and messages you choose to attach when you report somebody. The app says so before you send a report.</p>
${site.OPEN ? `<p>The full list is in the <a href="${site.SOURCE_URL}#what-the-server-stores">documentation of the source code</a>.</p>` : ''}
<h2 id="limits">Limits</h2>
<ul>
<li>Someone who can use your unlocked device can read your chats. App Lock helps with that.</li>
<li>If you lose every device, your old messages are gone. We have no copy that anyone could read.</li>
<li>CapeTown runs in the browser, so you trust this service to deliver the right app. A public, signed list of the published files is not built yet.</li>
<li>Screenshots cannot be prevented, also not for photos that open only once.</li>
</ul>
<h2 id="report">Report a security problem</h2>
<p>Please do not describe it in public. In CapeTown open Settings, Help, and press <b>Contact support</b>. That chat is end-to-end encrypted like any other. Say what you found, how to repeat it and which version you used.</p>
</div></div></section>
${cta()}`,
});

// ---------- one question, one page ----------
const topic = (t: Topic): Page => {
  const id = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    path: t.path, title: t.title, description: t.description, keywords: t.keywords,
    ld: { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'CapeTown', item: `${site.INFO_URL}/` }, { '@type': 'ListItem', position: 2, name: t.nav, item: `${site.INFO_URL}${t.path}` }] },
    body: `
<section class="page"><div class="w"><h1>${esc(t.h1)}</h1><p class="lead">${esc(t.lead)}</p><p class="acts"><a class="btn" href="${site.APP_OPEN_URL}">Open CapeTown</a><a class="btn line" href="/security/">How it protects you</a></p></div></section>
<section class="snow doc"><div class="w cols">
<nav class="toc" aria-label="On this page">${t.parts.map(([h]) => `<a href="#${id(h)}">${esc(h)}</a>`).join('')}</nav>
<div class="text">${t.parts.map(([h, html]) => `<h2 id="${id(h)}">${esc(h)}</h2>\n${html}`).join('\n')}
<h2>Read next</h2><ul>${TOPICS.filter((x) => x !== t).map((x) => `<li><a href="${x.path}">${esc(x.h1)}</a></li>`).join('')}</ul>
</div></div></section>
${cta()}`,
  };
};

// ---------- help ----------
const FAQ: [string, string][] = [
  ['Is CapeTown free?', 'Yes. There are no ads, and the games inside are free too.'],
  ['Do I need a phone number?', 'No. You sign in with a Google account. Your email is not shown to other people.'],
  ['How do I invite someone?', 'Open the menu in CapeTown and send your personal invite link in any app you like. Whoever opens it and signs in sees your profile.'],
  ['How do I add another device?', 'Sign in on the new device, then approve it on one you already use, with the code the new device shows. Or, on the new device, choose <b>Link with a QR code</b> and scan it from the old one: Settings, Devices, <b>Scan QR code</b>.'],
  ['I lost my phone. What now?', 'If you have another device, open Settings, Devices there and remove the lost one. If it was your only device, sign in on a new one and start a new identity. Your account stays, the old messages do not, and your contacts are told that your keys changed.'],
  ['Notifications do not arrive on my iPhone', 'On an iPhone they work only in the installed app. Install CapeTown as shown above, open it from its icon, then go to Settings, Notifications and Sounds, and tap <b>Enable notifications</b>.'],
  ['I removed the app. Where are my chats?', 'Chats are kept on your devices, not on the server. On an iPhone, removing the app deletes its chats. If CapeTown is still on another device, approve the new one there and choose to copy your messages.'],
  ['How do I delete my account?', 'In CapeTown, in Settings. This cannot be undone.'],
  ['Who do I ask?', 'In CapeTown open Settings, Help, and press <b>Contact support</b>.'],
];
if (LINUX) FAQ.splice(4, 0, ['Is there a version for the terminal?', `Yes, for Linux. It works with the keyboard only, also over SSH, and scripts can send messages with it. <a href="${LINUX_PATH}">How to install and use it</a>.`]);
const strip = (t: string) => t.replace(/<[^>]+>/g, '');
const help = (): Page => ({
  path: '/help/', title: 'CapeTown help: install the app, add devices, notifications', description: 'How to install CapeTown on iPhone, Android, Windows and Mac, add another device, get notifications, and what to do when you lose your phone.',
  ld: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) },
  body: `
<section class="page"><div class="w"><h1>Help</h1><p class="lead">Install CapeTown, add your devices, and find answers to common questions.</p></div></section>
<section class="snow doc" id="install"><div class="w">
<h2>${esc(guides.INSTALL_TITLE)}</h2><p class="sub">${esc(guides.INSTALL_INTRO)}</p>
<div class="tabs">
${guides.PLATFORMS.map((p, i) => `<input type="radio" name="os" id="os-${p.id}"${i ? '' : ' checked'}><label for="os-${p.id}">${esc(p.label)}</label>`).join('')}
${guides.PLATFORMS.map(({ id }) => { const g = guides.GUIDES[id]; return `<div class="panel p-${id}"><h3 class="ph">${esc(g.title)}</h3><div class="ways">${g.ways.map((x) => `<div><h3>${esc(x.browser)}</h3><ol>${x.steps.map((s) => `<li>${rich(s)}</li>`).join('')}</ol></div>`).join('')}</div><ul>${[...g.notes, guides.INSTALL_ALWAYS].map((n) => `<li>${rich(n)}</li>`).join('')}</ul><p><b>To remove it:</b> ${rich(g.remove)}</p></div>`; }).join('')}
</div></div></section>
<section class="snow faq"><div class="w"><h2>Common questions</h2>
${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}
</div></section>
${cta()}`,
});

// ---------- what is new ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (d: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : d; };
/** Notes for whoever runs a server do not belong on a page for everybody. */
const forPeople = (n: string) => !/server update|server apply|server-setup|\.env\b|audit/i.test(n);
const news = (releases: Release[]): Page => {
  const list = releases.map((r) => ({ ...r, notes: r.notes.filter(forPeople) })).filter((r) => r.notes.length).slice(0, 25);
  return {
    path: '/whats-new/', title: 'What is new in CapeTown', description: 'The latest versions of the CapeTown messenger and what changed in each of them.',
    body: `
<section class="page"><div class="w"><h1>What’s new</h1><p class="lead">CapeTown updates itself. These are the latest versions.</p></div></section>
<section class="snow news"><div class="w">${list.map((r) => `<article id="v${r.version}"><header><h2>${r.version}</h2><time>${day(r.date)}</time></header><ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></article>`).join('')}
${site.OPEN ? `<p class="acts"><a href="${site.SOURCE_URL}/blob/main/CHANGELOG.md">All versions</a></p>` : ''}</div></section>
${cta()}`,
  };
};

const missing = (): Page => ({ path: '/404', title: 'Page not found | CapeTown', description: 'This page does not exist.', body: `<section class="page lost"><div class="w"><h1>There is nothing at this address</h1><p class="lead">The page may have moved. The home page leads to everything else.</p><p class="acts"><a class="btn" href="/">Home page</a><a class="btn line" href="/help/">Help</a></p></div></section>` });

export const pages = (releases: Release[]): Page[] => [home(), security(), ...TOPICS.map(topic), ...(LINUX ? [linuxPage(cta())] : []), help(), news(releases), missing()];

export const render = (p: Page): string => {
  const url = `${site.INFO_URL}${p.path}`, lost = p.path === '/404';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
${p.keywords ? `<meta name="keywords" content="${esc(p.keywords.join(', '))}">\n` : ''}${lost ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`}
<meta name="theme-color" content="#00303f">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:site_name" content="CapeTown">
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
${head(p.path)}
<main id="main">${p.body}</main>
${foot()}
</body>
</html>
`;
};
