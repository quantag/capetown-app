// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Pages of getcapetown.com for people who search for one thing: a replacement for Telegram or WhatsApp, open source,
 * post-quantum encryption, no phone number. One page for each question, and only where there is something true to say.
 *
 * Rules: mostly facts about CapeTown, and what it does not have is said too. A sentence about another service must be
 * correct today and carry a link to that service's own words; check it again when the page changes. Text only, no logos.
 */
import * as site from '../src/lib/site';
import { SITE_GAMES } from '../src/lib/gamesSite';

export interface Topic { path: string; nav: string; title: string; description: string; keywords: string[]; h1: string; lead: string; parts: [title: string, html: string][] }

const GAMES = SITE_GAMES.length;
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const invite = `<p>A messenger is only as good as the people in it, so start with one friend or your family. Open the menu in CapeTown and send your personal invite link in any app you use today. Whoever opens it signs in and sees your profile. You can keep your old messenger for everybody else.</p>`;

export const TOPICS: Topic[] = [
  {
    path: '/telegram-alternative/', nav: 'Telegram alternative',
    title: 'Telegram alternative with end-to-end encrypted groups | CapeTown',
    description: 'Looking for an alternative to Telegram? CapeTown has chats, groups and channels with end-to-end encryption always on, open source app and server, and no phone number.',
    keywords: ['Telegram alternative', 'alternative to Telegram', 'open source Telegram alternative', 'encrypted Telegram alternative', 'apps like Telegram', 'Telegram alternative without phone number'],
    h1: 'An alternative to Telegram, with every chat end-to-end encrypted',
    lead: 'Groups, channels, reactions and all your devices in sync. In CapeTown the encryption is never something you have to switch on.',
    parts: [
      ['Encryption in every chat, groups included', `<p>Every chat in CapeTown is end-to-end encrypted: one to one, in groups and in channels. There is no other kind of chat. Only the devices of the people in it can read it, and our server cannot.</p>
<p>Telegram works differently. By <a href="https://telegram.org/faq">its own FAQ</a>, private and group chats in its cloud use encryption between the app and the server, and end-to-end encryption for messages is a feature of secret chats, which stay on the device where they were started.</p>`],
      ['All your devices, still encrypted', `<p>Use CapeTown on your phone, tablet and computer at once. You approve a new device from one you already use, and your history can come along, encrypted from device to device.</p>`],
      ['What you will find', list(['Groups, and channels where only you and your admins post, private or open to everyone', 'Replies, reactions, pinned messages, editing, search and Saved Messages', 'Voice and video calls, one to one or in a group, with screen sharing', 'Voice messages and round video messages', 'Scheduled messages, chats that clear themselves, photos to view once', `<a href="/games/">${GAMES} built-in games</a>`])],
      ['Open source, app and server', `<p>The code of the app, the server and the encryption is public under the ${site.LICENSE} license. <a href="${site.SOURCE_URL}">Read it</a> or <a href="/self-hosted-messenger/">run your own server</a>.</p>`],
      ['What is different, to be fair', list(['There are no bots.', 'You sign in with a Google account, not with a phone number.', 'Your old Telegram chats cannot be imported.', 'If you lose all your devices, your messages are gone, because nobody else has a copy that can be read.'])],
      ['How to switch', invite],
    ],
  },
  {
    path: '/whatsapp-alternative/', nav: 'WhatsApp alternative',
    title: 'WhatsApp alternative without a phone number | CapeTown',
    description: 'An alternative to WhatsApp that needs no phone number: end-to-end encrypted chats, groups, voice and video calls. Open source, no ads, in the browser on any device.',
    keywords: ['WhatsApp alternative', 'alternative to WhatsApp', 'WhatsApp alternative without phone number', 'open source WhatsApp alternative', 'apps like WhatsApp', 'private WhatsApp alternative'],
    h1: 'An alternative to WhatsApp, without a phone number',
    lead: 'Family chats, groups, voice and video calls, end-to-end encrypted. Nobody has to know your number, and we do not ask for it either.',
    parts: [
      ['No phone number, no address book', `<p>You sign in with a Google account. CapeTown does not ask for your phone number and does not read your address book. People find you by your @username, by your invite link, or by your exact email if they already know it. Your email is never shown to other people. <a href="/messenger-without-phone-number/">More about this</a></p>`],
      ['The things you use every day', list(['One to one chats and groups', 'Voice and video calls, also with the whole group, and you can add people while you talk', 'Voice messages, photos, albums and files', 'Stories that last a day', 'Photos and texts to view once, and chats that clear themselves'])],
      ['Private, and open about how', `<p>Every message, file and call is end-to-end encrypted with an open standard, <a href="/security/">MLS (RFC 9420)</a>. The app and the server are <a href="${site.SOURCE_URL}">open source</a>, so anyone can look at how it is done. There are no ads.</p>`],
      ['On your computer without your phone', `<p>CapeTown runs in the browser on any phone or computer. Each device has its own keys, so your computer keeps working when your phone is switched off. If you like an icon on your screen, <a href="/help/#install">install it like an app</a>.</p>`],
      ['What is different, to be fair', list(['Your contacts are not filled in for you, because the app does not see them. You invite people.', 'On an iPhone, notifications work once CapeTown is installed on the Home Screen.', 'Your old WhatsApp chats cannot be imported.', 'You need a Google account.'])],
      ['How to switch', invite],
    ],
  },
  {
    path: '/open-source-messenger/', nav: 'Open source messenger',
    title: 'Open source messenger with no back door | CapeTown',
    description: 'CapeTown is an open source, end-to-end encrypted messenger with no back door. The app, the server and the encryption are public under the Apache 2.0 license.',
    keywords: ['open source messenger', 'open source encrypted messenger', 'messenger with no back door', 'messenger without backdoor', 'Apache 2.0 messenger', 'MLS messenger'],
    h1: 'An open source messenger with no back door',
    lead: 'You should not have to trust a promise. The whole messenger is public, so you can read what it does with your messages.',
    parts: [
      ['What “no back door” means here', `<p>The keys that open your messages are made on your devices and stay there. Our server passes on encrypted messages and has no key to open them, and there is no master key and no hidden member of your chats. We could not hand over the content of your chats, because we do not have it.</p>
<p>The people in a chat, and the devices in it, are part of the encryption itself. You can compare a safety number with a contact, and CapeTown warns you if their keys ever change.</p>`],
      ['What is open', list(['The app that runs in your browser', 'The server that delivers messages and stores what is waiting', 'The encryption layer, built on the open source library OpenMLS', 'The settings to run your own server']) + `<p>All of it is on <a href="${site.SOURCE_URL}">GitHub</a> under the ${site.LICENSE} license, with a <a href="${site.SOURCE_URL}/blob/main/CHANGELOG.md">list of changes</a> for every version. A new version may appear there some hours after it reaches the app.</p>`],
      ['A standard, not a secret recipe', `<p>CapeTown uses <a href="https://www.rfc-editor.org/rfc/rfc9420">Messaging Layer Security (MLS, RFC 9420)</a>, a public standard of the Internet Engineering Task Force for encrypted groups. <a href="/security/">How it works, in plain words</a></p>`],
      ['What open source does not solve', `<p>CapeTown runs in the browser, so you trust this service to deliver the same app that you can read. A public, signed list of the published files is not built yet. If that matters to you, you can <a href="/self-hosted-messenger/">run your own copy</a>.</p>`],
      ['Take part', `<p>Ask, suggest or tell us about a bug in the <a href="${site.DISCUSSIONS_URL}">discussions</a>. Please report a security problem <a href="/security/#report">in private</a>.</p>`],
    ],
  },
  {
    path: '/self-hosted-messenger/', nav: 'Self-hosted messenger',
    title: 'Self-hosted messenger for your local network | CapeTown',
    description: 'Install CapeTown on your own server, also inside a local network: an open source, end-to-end encrypted messenger with calls. What it needs, and what still uses the internet.',
    keywords: ['self-hosted messenger', 'on-premise messenger', 'messenger for local network', 'LAN messenger', 'private messenger server', 'self-hosted encrypted chat', 'self-hosted video calls', 'open source messenger server', 'Docker messenger'],
    h1: 'A messenger on your own server, in your own network',
    lead: 'For a company, a school, a club or a family: install CapeTown yourself. Chats, files and calls then pass through your server and no other.',
    parts: [
      ['Your server, your data', `<p>The accounts, the encrypted messages that wait for delivery and the encrypted files are stored on your machine. The chats stay end-to-end encrypted there too: whoever runs the server cannot read them.</p>
<p>The server can stand inside your local network. Nobody outside has to be able to reach it, and calls stay in the network as well.</p>`],
      ['What you install', list(['The server, its database and the call server, together in Docker', 'The web app, on a web server such as Apache', 'Nothing on the devices: people open CapeTown in the browser and can add it to the home screen']) + `<p>The steps are in the <a href="${site.SOURCE_URL}/tree/main/deploy#readme">guide for your own server</a>. You should be at home with Docker, DNS and certificates. The code is free under the ${site.LICENSE} license.</p>`],
      ['What still needs the internet', list(['<b>Signing in.</b> Accounts are made with Google, so the server and the device that signs in need a way out to the internet.', '<b>A domain name and certificates.</b> You need a name of a domain you own. It can point to an address inside your network.', '<b>Notifications for a closed app.</b> They go through the push service of the browser’s maker, with no names and no text in them. While the app is open, messages arrive without it.']) + '<p>A network with no internet at all is not supported yet.</p>'],
      ['Good to know', list(['Your server is a world of its own: people on it cannot write to people on other CapeTown servers.', 'You install updates and make backups yourself.', 'It is the same app: groups, channels, calls, stories and the games.', 'The browser gets the app from your server, so the people on it trust whoever runs it to deliver the real one.'])],
      ['Questions', `<p>Ask in the <a href="${site.DISCUSSIONS_URL}">discussions</a> of the project.</p>`],
    ],
  },
  {
    path: '/post-quantum-messenger/', nav: 'Post-quantum messenger',
    title: 'Post-quantum messenger, PQC enabled with ML-KEM | CapeTown',
    description: 'CapeTown is a PQC enabled messenger: optional hybrid post-quantum encryption with ML-KEM-768 and X25519 for chats, files and calls. What it does and how to turn it on.',
    keywords: ['post-quantum messenger', 'PQC messenger', 'PQC enabled messenger', 'quantum-safe messenger', 'post-quantum encryption chat', 'ML-KEM messenger', 'ML-KEM-768 X25519', 'post-quantum cryptography'],
    h1: 'A PQC enabled messenger',
    lead: 'Post-quantum encryption protects messages against computers that do not exist yet. In CapeTown you can turn it on today.',
    parts: [
      ['Why it matters now', `<p>A large quantum computer could one day break the key exchange that most encryption relies on. Somebody can record encrypted messages today and wait for that day. Post-quantum cryptography (PQC) uses mathematics that is meant to withstand such a computer.</p>`],
      ['How CapeTown does it', `<p>The key exchange is a hybrid: <a href="https://csrc.nist.gov/pubs/fips/203/final">ML-KEM-768</a>, standardised by NIST, works together with X25519, the proven method. An attacker would have to break both. Files and calls take their keys from the chat, so they are covered as well.</p>`],
      ['How to turn it on', `<ol><li>Open Settings, then <b>Privacy and Security</b>.</li><li>Turn on post-quantum encryption.</li><li>Ask the others in the chat to do the same.</li></ol><p>It is optional and off by default. A chat and the calls in it use it once everyone in the chat has turned it on.</p>`],
      ['Limits', list(['Channels do not use it yet.', 'Messages sent before a chat switched keep the protection they had.', 'It protects the key exchange. The signatures that prove who sent a message are still of the classic kind.'])],
    ],
  },
  {
    path: '/messenger-without-phone-number/', nav: 'No phone number',
    title: 'Private messenger without a phone number | CapeTown',
    description: 'Chat and call without giving anyone your phone number. CapeTown is a private, end-to-end encrypted messenger that works on phone, tablet and computer without a SIM card.',
    keywords: ['messenger without phone number', 'private messenger', 'chat app without phone number', 'messenger without SIM card', 'encrypted video calls without phone number'],
    h1: 'A private messenger without a phone number',
    lead: 'Your number is tied to your bank, your doctor and half of your life. It does not have to be the key to your chats.',
    parts: [
      ['What you use instead', `<p>You sign in with a Google account and choose a name and a @username. That is all other people see. Your email is never shown to them, and there is no phone number to give away, because we never ask for one.</p>`],
      ['How people find you', list(['By the invite link that you send them', 'By your @username, if your profile is public', 'By your exact email, if they already know it'])],
      ['Works without a SIM card', `<p>A tablet, a laptop, an old phone on Wi-Fi: anything with a modern browser will do. Voice and video calls work there too, end-to-end encrypted like the chats.</p>`],
      ['What we do know', `<p>No phone number does not mean no data. Our server knows your Google account id, email and name, your devices, and which devices belong to which chat, because it has to deliver there. It cannot read what you write, send or say. <a href="/security/#server">The full list</a></p>`],
    ],
  },
];
