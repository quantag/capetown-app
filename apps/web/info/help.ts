// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * gatecape.com/help/: the whole documentation on one page (the owner's wish, 2026-12-28): install on every system,
 * common questions, the manual of the terminal program, the technical description ("Specifications") and what the
 * server knows. Before that these were pages of their own (/security/, /platforms/, /windows/ ..., /terminal/);
 * MOVED says where each of those addresses leads now, and the build writes a forwarding page for each.
 *
 * Specifications states facts of the code as it is: when a cipher, a size or a number changes there, change it here.
 * It names nothing of the servers GateCape runs on beyond what the open source says. The wording rules of
 * src/lib/site.ts hold: only what is live, no promise of perfect security, nothing claimed about other messengers.
 */
import { PRIVACY_READY } from './legal';
import { wayRows } from './whole';
import * as site from '../src/lib/site';
import { TERMINAL, TERMINAL_HELP, TERMINAL_PATH, terminalParts, terminalSection } from './terminal';
import { HELP_PATH, MOVED_PLATFORMS, PLATFORMS, installSection } from './platforms';

/**
 * An address that was a page. `at` is the part of the documentation it became. `pre`: the old page had parts of its
 * own; a link to one of them (/security/#server) goes to the part named `pre` + that name.
 */
export interface Moved { from: string; at: string; pre?: string }
export const MOVED: Moved[] = [
  { from: '/security/', at: 'specifications', pre: '' },
  ...MOVED_PLATFORMS,
  ...(TERMINAL ? [{ from: TERMINAL_PATH, at: 'terminal', pre: 'terminal-' }, { from: '/linux/', at: 'terminal', pre: 'terminal-' }] : []),
];

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const table = (rows: [string, string][]) => `<table>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</table>`;

const FAQ: [string, string][] = [
  ['Is GateCape free?', 'Yes. There are no ads, and the games inside are free too.'],
  ['How do I sign in?', 'Type your name and confirm with Face ID, your fingerprint or the PIN of your device. Or continue with Google, Microsoft or ORCID. Your email is not shown to other people, and GateCape keeps no password of yours.'],
  ['How do I invite someone?', 'Open the menu in GateCape and send your personal invite link in any app you like. Whoever opens it and signs in sees your profile.'],
  ['What is the recovery key?', 'If your account opens with a passkey, make a recovery key in Settings, Privacy and Security, <b>Passkeys</b>, and keep it away from your devices, for example on paper. When every device is lost, press <b>Lost your passkey?</b> on the sign-in screen and type it. It works once. Without your devices, your passkey and this key nobody can give you the account back, and neither can we.'],
  ['How do I add another device?', 'Sign in on the new device, then approve it on one you already use, with the code the new device shows. Or, on the new device, choose <b>Link with a QR code</b> and scan it from the old one: Settings, Devices, <b>Scan QR code</b>.'],
  ...(TERMINAL ? [['Is there a version for the terminal?', `Yes, for Linux, macOS and FreeBSD. It works with the keyboard only, also over SSH, and scripts can send messages with it. <a href="${TERMINAL_HELP}">How to install and use it</a>.`] as [string, string]] : []),
  ['I lost my phone. What now?', 'If you have another device, open Settings, Devices there and remove the lost one. If it was your only device, sign in on a new one and start a new identity. Your account stays, the old messages do not, and your contacts are told that your keys changed.'],
  ['Notifications do not arrive on my iPhone', 'On an iPhone they work only in the installed app. Install GateCape as shown above, open it from its icon, then go to Settings, Notifications and Sounds, and tap <b>Enable notifications</b>.'],
  ['I removed the app. Where are my chats?', 'Chats are kept on your devices, not on the server. On an iPhone, removing the app deletes its chats. If GateCape is still on another device, approve the new one there and choose to copy your messages.'],
  ['How do I delete my account?', 'In GateCape, in Settings. This cannot be undone.'],
  ['Who do I ask?', 'In GateCape open Settings, Help, and press <b>Contact support</b>. All the ways to reach us are on the <a href="/support/">Support</a> page.'],
];
const strip = (t: string) => t.replace(/<[^>]+>/g, '');

const pq = site.SECURITY.find((s) => s.title.includes('PQC'))!;
const RFC = (n: number, text: string) => `<a href="https://www.rfc-editor.org/rfc/rfc${n}">${text}</a>`;

/** The technical description. Each group: its place on the page, its heading, its rows. */
const SPECS: [id: string, title: string, rows: [string, string][]][] = [
  // What the apps share. Every row was checked against the code on 2026-12-28; when another app learns to use the Disk or
  // the Vault, or a program for Windows is offered again, change the row. How the apps work together comes from whole.ts.
  ['platform', 'The platform', [
    ['One account', 'The same account opens the messenger, the tools, the games and the pages of a business, on all your devices. Your @username and your profile are the same everywhere'],
    ['One Vault', 'Mail, the SSH client, VPN, DB, Git, Monitor, Tester, Money, MultiAI and the calendars you follow by a secret address keep their passwords and keys in the Vault, and the key of your Disk lies there too. An app asks the Vault when it needs one'],
    ['One Disk', 'Encrypted storage for files and folders, the same on all your devices. Documents, Spreadsheet, PDFs, PhotoEdit, Convert and the Code editor open files from the Disk and save them there, FM sorts, copies and moves its files in two panels, eBook opens books and DJ opens music from it, MultiAI reads files from it, Mail takes attachments from it and saves them to it, and Git keeps its repositories there as folders. Each asks your Vault for the key of the Disk and lets it go when you close the app. The device stays a second place for files everywhere'],
    ['The same on every device', 'Your devices pass on to each other, encrypted, your calendar, tasks and contacts, documents, spreadsheets, the settings of the apps and the best results of the games. What belongs to one device stays there: App Lock, the choice of camera and microphone, and the files of PDFs and books'],
    ['Talking is built in', 'Chats and calls are in the same app as the tools and games. A PDF or an edited photo goes to a chat from its tool, a call is scheduled in the chat it belongs to, and games for two or more have a chat and a voice call of their own'],
    ['Work on the device', 'Documents, spreadsheets, PDFs, photos, conversions, translations and mathematics are worked on in the browser on your device, not on our server'],
    ['Nothing to install', 'The messenger, the tools and the games need nothing but a browser, and an app is loaded when it is first opened. Only two extras are programs: the client for the terminal, and the one that connects a Kinect to VR chat. On gatecape.com the games and tools can be tried; saving in a tool and acting in your name need an account'],
    ['For a business', 'A page with a @name of its own, a team with the roles Owner, Admin and Staff, a shop in the Market, and one chat for each customer that the whole team sees'],
  ]],
  ['together', 'How the apps work together', wayRows()],
  ['chats', 'Messages', [
    ['Protocol', `${RFC(9420, 'Messaging Layer Security (MLS, RFC 9420)')}, the open standard of the Internet Engineering Task Force, in chats of two and in groups alike. Every chat is end-to-end encrypted; there is no unencrypted mode`],
    ['Library', 'OpenMLS, open source, written in Rust and compiled to WebAssembly. It runs on your device'],
    ['Cipher suite', '<code>MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519</code>: key agreement X25519, encryption ChaCha20-Poly1305, hash SHA-256, signatures Ed25519'],
    ['Members', 'The members of a chat are devices. Each has keys of its own, made on that device. The keys change as people and devices come and go, so someone who leaves a group cannot read what is written after that'],
    ['Public channels', 'A channel that its owner made public can be joined and read by anyone. What is posted there is meant for everybody'],
    ['Delivery', 'The server passes on encrypted messages. One that could not be delivered is deleted after 30 days'],
  ]],
  ['pq', 'Post-quantum encryption (PQC)', [
    ['Use', esc(pq.text)],
    ['Cipher suite', '<code>MLS_128_MLKEM768X25519_AES256GCM_SHA384_Ed25519</code>: key agreement X-Wing, which is ML-KEM-768 (FIPS 203) together with X25519, so that both would have to be broken; encryption AES-256-GCM, hash SHA-384'],
    ['Standard', 'The suite comes from the IETF draft <code>draft-ietf-mls-pq-ciphersuites</code> (number <code>0x0011</code>). The draft is not a finished standard yet'],
    ['Stays as it was', 'Signatures (Ed25519), and the connection between the app and the server (TLS, as your browser makes it)'],
    ['Limits', 'Channels do not use it yet. Messages sent before a chat switched keep the protection they had'],
  ]],
  ['files', 'Photos, videos and files', [
    ['Encryption', 'On your device, before the upload: AES-256-GCM with a new random key for every file, in pieces of 64 KB. A file that was cut short does not open'],
    ['Check', 'The SHA-256 sum of the encrypted file is compared before it is opened'],
    ['Key', 'Travels inside the encrypted message, so it has the protection of the chat'],
    ['Large files', 'Files over 100 MB go through our file service Share-IT in the same way, and it keeps them for 7 days at most. It sees how large they are and the network addresses of the devices that send and fetch them, not what is in them or what they are called'],
  ]],
  ['calls', 'Voice and video calls', [
    ['Path', 'Sound and picture pass through our call server, which forwards frames it cannot decode'],
    ['Encryption', `Every frame with AES-GCM. The key is made on the devices from a 256-bit secret of the chat’s MLS group (the exporter of ${RFC(9420, 'RFC 9420')}), a new one for every call, and it changes when someone joins or leaves`],
    ['Call code', `Four characters that both sides can compare aloud, to be sure that nobody sits in between. The devices agree on them by committing to random values first and showing them afterwards, as in ZRTP (${RFC(6189, 'RFC 6189')})`],
    ['Post-quantum', 'A call in a chat that uses post-quantum encryption takes its key from that chat'],
  ]],
  ['devices', 'Devices and identity', [
    ['Identity', 'An Ed25519 identity key for every account. Its private part is made in the browser and cannot be exported from it. A device belongs to an account when the identity key, or a device approved before, has signed for it'],
    ['New device', 'Approved from a device you already use, with a code or by scanning a QR code. You choose whether old messages go along. Settings lists all your devices, and you can remove any of them'],
    ['Safety number', '60 digits made from the identity keys of both people. Compare them or scan the QR code to be sure of a contact. GateCape warns you if their keys ever change'],
    ['On the device', 'Chats and keys are kept in the browser’s own database (IndexedDB), encrypted with AES-256-GCM under a key that cannot be exported from the browser. That protects a copy of the storage, not a device somebody uses unlocked'],
    ['App Lock', 'A passcode in front of the app, optionally with the device’s fingerprint or face check. It is a screen lock: only a slow salted hash of the passcode is kept (PBKDF2, SHA-256, 310,000 rounds)'],
  ]],
  ['account', 'Account', [
    // The ways the sign-in screen of gatecape.app offers: the server's /config says microsoft and orcid (true on 2026-12-28).
    // A way that is switched off there must leave this row and the first answer of FAQ.
    ['Sign-in', 'A name and a passkey (WebAuthn, always with the check of the person), or Google, Microsoft or ORCID (OpenID Connect). No password is kept by GateCape'],
    ['Second step', 'Passkeys (WebAuthn), with recovery codes or a recovery key of which the server keeps only hashes'],
    ['What others see', 'Your email is never shown to other people'],
    ['Leaving', 'You can delete your account in Settings'],
  ]],
  ['vault', 'Vault for passwords and keys', [
    ['Encryption', 'One random 256-bit key for a vault. Every entry is sealed on the device with AES-256-GCM and bound to its place, so that entries cannot be swapped or an old version passed off as a new one'],
    ['Master password', 'Made into a key with Argon2id (RFC 9106), 64 MiB of memory and 3 passes'],
    ['Opening', 'On a phone whose fingerprint or face check gives out a key, that check or the phone’s code opens the vault. On a computer the master password does'],
    ['Recovery', 'A recovery code, made together with the vault'],
  ]],
  ['programs', 'Programs', [
    ['Web app', 'Runs in a current browser on phones and computers and installs from it as an app. Written in TypeScript; the encryption is Rust compiled to WebAssembly'],
    ['iPhone and iPad', 'From the Home Screen, on iOS or iPadOS 16.4 or newer'],
    ...(TERMINAL ? [['Terminal', `Linux on 64-bit Intel, AMD or ARM with glibc 2.28 or newer, macOS 13.5 or newer, FreeBSD 14 or newer with Node.js 24 or newer. <a href="${TERMINAL_HELP}">Manual</a>`] as [string, string]] : []),
    ['Notifications', 'Web Push, the standard of the browsers. A notification carries no names and no text'],
    ...(site.OPEN ? [
      ['Source code', `<a href="${site.SOURCE_URL}">Public</a>: the app, the server and the encryption, under the ${site.LICENSE} licence`] as [string, string],
      ['Your own server', `GateCape can be installed on a server of your own, also inside a local network. <a href="/self-hosted-messenger/">What it needs</a>`] as [string, string],
    ] : []),
  ]],
];

const specifications = () => `<h2 id="specifications">Specifications</h2>
<p>The technical description of GateCape: what the platform gives, what it is built on and how every part is encrypted. ${esc(site.SECURITY_SUB)} What is not covered stands under <a href="#limits">Limits</a>.</p>
${SPECS.map(([id, title, rows]) => `<h3 id="${id}">${title}</h3>\n${table(rows)}`).join('\n')}
<h2 id="server">What the server knows</h2>
<div class="knows">
  <div><h3>In chats and calls it cannot read</h3><ul><li>Messages, reactions and stories</li><li>Private photos, videos, voice messages and files</li><li>Sound and picture of calls</li><li>Any key that opens them</li></ul></div>
  <div><h3>It does know</h3><ul><li>Your name, and the id and email that Google, Microsoft or ORCID gives if you sign in there</li><li>Your @username and public profile, if you made one</li><li>Your devices, their public keys and when they were last online</li><li>Which devices belong to which chat, because it has to deliver there</li></ul></div>
</div>
<p>Encrypted messages that could not be delivered are deleted after 30 days.</p>
<p>What you publish yourself is readable by design, for the server as for everybody it is meant for: your public profile with its cover and the photos in its <b>Public</b> part, a public channel, what you offer in the Market, and the page and shop of a business. The same holds for messages you choose to attach when you report somebody; the app says so before you send a report.</p>
${site.OPEN ? `<p>The full list is in the <a href="${site.SOURCE_URL}#what-the-server-stores">documentation of the source code</a>.</p>` : ''}
${PRIVACY_READY ? '<p>What each tool and game keeps, for how long, and how to delete it: <a href="/privacy/">Privacy</a>.</p>' : ''}
<h2 id="limits">Limits</h2>
<ul>
<li>Someone who can use your unlocked device can read your chats. App Lock helps with that.</li>
<li>If you lose every device, your old messages are gone. We have no copy that anyone could read.</li>
<li>GateCape runs in the browser, so you trust this service to deliver the right app. A public, signed list of the published files is not built yet.</li>
<li>Screenshots cannot be prevented, also not for photos that open only once.</li>
</ul>
<h2 id="report">Report a security problem</h2>
<p>Please do not describe it in public. In GateCape open Settings, Help, and press <b>Contact support</b>. That chat is end-to-end encrypted like any other. Say what you found, how to repeat it and which version you used.</p>`;

/** The parts of the page, for the line under its heading and for the list beside the long text. */
const JUMP: [string, string][] = [['install', 'Install'], ['questions', 'Common questions'], ...(TERMINAL ? [['terminal', 'Terminal'] as [string, string]] : []), ['specifications', 'Specifications'], ['server', 'What the server knows'], ['report', 'Report a problem']];
const toc = () => [
  ...(TERMINAL ? [`<a href="#terminal"><b>In the terminal</b></a>`, ...terminalParts().map((p) => `<a href="#${p.id}">${p.title}</a>`)] : []),
  `<a href="#specifications"><b>Specifications</b></a>`, ...SPECS.map(([id, title]) => `<a href="#${id}">${title}</a>`),
  `<a href="#server"><b>What the server knows</b></a>`, `<a href="#limits">Limits</a>`, `<a href="#report">Report a problem</a>`,
].join('');

export const helpPage = (cta: string) => ({
  path: HELP_PATH, title: 'GateCape help and documentation: install, devices, terminal, specifications',
  description: 'The whole documentation of the GateCape messenger on one page: install it on Windows, macOS, Linux, FreeBSD, iPhone and Android, common questions, the terminal program, and how chats and calls are encrypted.',
  keywords: ['GateCape help', 'install GateCape', 'messenger for Windows', 'messenger for Mac', 'messenger for Linux', 'FreeBSD messenger', 'messenger for iPhone', 'messenger for Android', 'terminal messenger', 'send message from script', 'end-to-end encrypted messenger', 'MLS', 'RFC 9420', 'ML-KEM', 'what the server knows'],
  ld: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) },
  body: `
<section class="page"><div class="w"><h1>Help</h1><p class="lead">The whole documentation of GateCape on one page: how to install it on ${PLATFORMS.length} systems, answers to common questions, and the technical description.</p>
<nav class="jump" aria-label="On this page">${JUMP.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav></div></section>
${installSection()}
<section class="snow faq" id="questions"><div class="w"><h2>Common questions</h2>
${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}
</div></section>
<section class="snow doc"><div class="w cols">
<nav class="toc" aria-label="The documentation">${toc()}</nav>
<div class="text manual">${TERMINAL ? terminalSection() : ''}
${specifications()}
</div></div></section>
${cta}`,
});

/** The page that stands at an address of before: it leads to the part of the documentation, for people and for search engines. */
export const movedPage = (m: Moved) => `<!doctype html>
<html lang="en" data-moved="${HELP_PATH}" data-at="${m.at}"${m.pre === undefined ? '' : ` data-pre="${m.pre}"`}>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GateCape help</title>
<link rel="canonical" href="${site.INFO_URL}${HELP_PATH}">
<script src="/moved.js"></script>
<meta http-equiv="refresh" content="0; url=${HELP_PATH}#${m.at}">
<a href="${HELP_PATH}#${m.at}">GateCape help</a>
</html>
`;
