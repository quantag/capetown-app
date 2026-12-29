// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Pages of gatecape.com for people who search for one thing: open source, a server of
 * their own, post-quantum encryption. One page for each question, and only where there is something true to say.
 *
 * Rules: facts about GateCape, and what it does not have is said too. No text names another messenger (the owner's
 * rule, 2026-12-29).
 */
import * as site from '../src/lib/site';

export interface Topic { path: string; nav: string; title: string; description: string; keywords: string[]; h1: string; lead: string; parts: [title: string, html: string][] }

const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

export const TOPICS: Topic[] = [
  {
    path: '/open-source-messenger/', nav: 'Open source messenger',
    title: 'Open source messenger with no back door | GateCape',
    description: 'GateCape is an open source, end-to-end encrypted messenger with no back door. The app, the server and the encryption are public under the Apache 2.0 license.',
    keywords: ['open source messenger', 'open source encrypted messenger', 'messenger with no back door', 'messenger without backdoor', 'Apache 2.0 messenger', 'MLS messenger'],
    h1: 'An open source messenger with no back door',
    lead: 'You should not have to trust a promise. The whole messenger is public, so you can read what it does with your messages.',
    parts: [
      ['What “no back door” means here', `<p>The keys that open your messages are made on your devices and stay there. Our server passes on encrypted messages and has no key to open them, and there is no master key and no hidden member of your chats. We could not hand over the content of your chats, because we do not have it.</p>
<p>The people in a chat, and the devices in it, are part of the encryption itself. You can compare a safety number with a contact, and GateCape warns you if their keys ever change.</p>`],
      ['What is open', list(['The app that runs in your browser', 'The server that delivers messages and stores what is waiting', 'The encryption layer, built on the open source library OpenMLS', 'The settings to run your own server']) + `<p>All of it is on <a href="${site.SOURCE_URL}">GitHub</a> under the ${site.LICENSE} license, with a <a href="${site.SOURCE_URL}/blob/main/CHANGELOG.md">list of changes</a> for every version. A new version may appear there some hours after it reaches the app.</p>`],
      ['A standard, not a secret recipe', `<p>GateCape uses <a href="https://www.rfc-editor.org/rfc/rfc9420">Messaging Layer Security (MLS, RFC 9420)</a>, a public standard of the Internet Engineering Task Force for encrypted groups. <a href="/security/">How it works, in plain words</a></p>`],
      ['What open source does not solve', `<p>GateCape runs in the browser, so you trust this service to deliver the same app that you can read. A public, signed list of the published files is not built yet. If that matters to you, you can <a href="/self-hosted-messenger/">run your own copy</a>.</p>`],
      ['Take part', `<p>Ask, suggest or tell us about a bug in the <a href="${site.DISCUSSIONS_URL}">discussions</a>. Please report a security problem <a href="/help/#report">in private</a>.</p>`],
    ],
  },
  {
    path: '/self-hosted-messenger/', nav: 'Self-hosted messenger',
    title: 'Self-hosted messenger for your local network | GateCape',
    description: 'Install GateCape on your own server, also inside a local network: an open source, end-to-end encrypted messenger with calls. What it needs, and what still uses the internet.',
    keywords: ['self-hosted messenger', 'on-premise messenger', 'messenger for local network', 'LAN messenger', 'private messenger server', 'self-hosted encrypted chat', 'self-hosted video calls', 'open source messenger server', 'Docker messenger'],
    h1: 'A messenger on your own server, in your own network',
    lead: 'For a company, a school, a club or a family: install GateCape yourself. Chats, files and calls then pass through your server and no other.',
    parts: [
      ['Your server, your data', `<p>The accounts, the encrypted messages that wait for delivery and the encrypted files are stored on your machine. The chats stay end-to-end encrypted there too: whoever runs the server cannot read them.</p>
<p>The server can stand inside your local network. Nobody outside has to be able to reach it, and calls stay in the network as well.</p>`],
      ['What you install', list(['The server, its database and the call server, together in Docker', 'The web app, on a web server such as Apache', 'Nothing on the devices: people open GateCape in the browser and can add it to the home screen']) + `<p>The steps are in the <a href="${site.SOURCE_URL}/tree/main/deploy#readme">guide for your own server</a>. You should be at home with Docker, DNS and certificates. The code is free under the ${site.LICENSE} license.</p>`],
      ['What still needs the internet', list(['<b>Signing in.</b> Accounts are made with Google, so the server and the device that signs in need a way out to the internet.', '<b>A domain name and certificates.</b> You need a name of a domain you own. It can point to an address inside your network.', '<b>Notifications for a closed app.</b> They go through the push service of the browser’s maker, with no names and no text in them. While the app is open, messages arrive without it.']) + '<p>A network with no internet at all is not supported yet.</p>'],
      ['Good to know', list(['Your server is a world of its own: people on it cannot write to people on other GateCape servers.', 'You install updates and make backups yourself.', 'It is the same app: groups, channels, calls, stories and the games.', 'The browser gets the app from your server, so the people on it trust whoever runs it to deliver the real one.'])],
      ['Questions', `<p>Ask in the <a href="${site.DISCUSSIONS_URL}">discussions</a> of the project.</p>`],
    ],
  },
  {
    path: '/post-quantum-messenger/', nav: 'Post-quantum messenger',
    title: 'Post-quantum messenger, PQC enabled with ML-KEM | GateCape',
    description: 'GateCape is a PQC enabled messenger: optional hybrid post-quantum encryption with ML-KEM-768 and X25519 for chats, files and calls. What it does and how to turn it on.',
    keywords: ['post-quantum messenger', 'PQC messenger', 'PQC enabled messenger', 'quantum-safe messenger', 'post-quantum encryption chat', 'ML-KEM messenger', 'ML-KEM-768 X25519', 'post-quantum cryptography'],
    h1: 'A PQC enabled messenger',
    lead: 'Post-quantum encryption protects messages against computers that do not exist yet. In GateCape you can turn it on today.',
    parts: [
      ['Why it matters now', `<p>A large quantum computer could one day break the key exchange that most encryption relies on. Somebody can record encrypted messages today and wait for that day. Post-quantum cryptography (PQC) uses mathematics that is meant to withstand such a computer.</p>`],
      ['How GateCape does it', `<p>The key exchange is a hybrid: <a href="https://csrc.nist.gov/pubs/fips/203/final">ML-KEM-768</a>, standardised by NIST, works together with X25519, the proven method. An attacker would have to break both. Files and calls take their keys from the chat, so they are covered as well.</p>`],
      ['How to turn it on', `<ol><li>Open Settings, then <b>Privacy and Security</b>.</li><li>Turn on post-quantum encryption.</li><li>Ask the others in the chat to do the same.</li></ol><p>It is optional and off by default. A chat and the calls in it use it once everyone in the chat has turned it on.</p>`],
      ['Limits', list(['Channels do not use it yet.', 'Messages sent before a chat switched keep the protection they had.', 'It protects the key exchange. The signatures that prove who sent a message are still of the classic kind.'])],
    ],
  },
];
