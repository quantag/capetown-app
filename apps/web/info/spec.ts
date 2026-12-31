// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * gatecape.com/specification/: the answer to "What is it?" on the home page (the owner's wish, 2026-12-29: "everything
 * for work and everything for rest", "not only games", then all protocols and the security in detail).
 *
 * The first part is for everybody: what GateCape is, and every app in it, written from the public lists, so a new app
 * comes in by itself. The second states facts of the code as it is: when a cipher, a size, a protocol or a number
 * changes there, change it here. It names nothing of the servers GateCape runs on beyond what the open source says. The
 * wording rules of src/lib/site.ts hold: only what is live, no promise of perfect security, no other messenger named.
 * WHAT IS NOT END-TO-END ENCRYPTED stands in OPEN_TO_US and must not say less than Privacy (legal.ts).
 */
import * as site from '../src/lib/site';
import { cityLists } from '../src/lib/citySite';
import { siteTool } from '../src/lib/toolsSite';
import type { Page } from './pages';
import { PRIVACY_PATH, PRIVACY_READY } from './legal';
import { TERMINAL, TERMINAL_HELP } from './terminal';
import { wayRows } from './whole';

export const SPEC_PATH = '/specification/';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const table = (rows: [string, string][]) => `<table>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</table>`;
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

/** The folders of Apps that are for rest; all others, a new one too, are for work. */
const REST = ['games', 'life', 'media', 'music', 'vr'];
const folderRows = (rest: boolean): [string, string][] => cityLists().filter((f) => REST.includes(f.id) === rest).map((f) => [
  esc(f.name),
  f.id === 'games' ? `${f.apps.map((a) => `<a href="${a.path}">${esc(a.name)}</a>`).join(', ')}`
    : f.apps.map((a) => { const t = siteTool(a.id); return `<a href="${a.path}">${esc(a.name)}</a>${t ? `: ${esc(t.kind)}` : ''}`; }).join('<br>'),
]);
const WORK_ROWS = (): [string, string][] => [['Messenger', '<a href="/messenger/">Chats, groups, channels, voice and video calls</a>, with files, voice messages and stories'], ...folderRows(false)];

const pq = site.SECURITY.find((s) => s.title.includes('PQC'))!;
const RFC = (n: number, text: string) => `<a href="https://www.rfc-editor.org/rfc/rfc${n}">${text}</a>`;

/** The technical description. Each group: its place on the page, its heading, its rows. */
const SPECS: [id: string, title: string, rows: [string, string][]][] = [
  // What the apps share. Every row was checked against the code on 2026-12-28; when another app learns to use the Disk or
  // the Vault, or a program for Windows is offered again, change the row. How the apps work together comes from whole.ts.
  ['platform', 'The platform', [
    ['One account', 'The same account opens the messenger, the tools, the games and the pages of a business, on all your devices. Your @username and your profile are the same everywhere'],
    ['One Vault', 'Mail, the SSH client, VPN, DB, Git, Monitor, Tester, Money, MultiAI and the calendars you follow by a secret address keep their passwords and keys in the Vault, and the key of your Disk lies there too. An app asks the Vault when it needs one'],
    ['One Disk', 'Encrypted storage for files and folders, the same on all your devices. Documents, Spreadsheet, Slides, PDFs, PhotoEdit, VideoEdit, BoomEditor, the Sticker maker, Convert and the Code editor open files from the Disk and save them there, FM sorts, copies and moves its files in two panels, eBook opens books and DJ opens music from it, MultiAI reads files from it, Mail takes attachments from it and saves them to it, and Git keeps its repositories there as folders. The photos, videos and files of your chats come into its folder Attachments by themselves, up to half of its room. Each asks your Vault for the key of the Disk and lets it go when you close the app. The device stays a second place for files everywhere'],
    ['One project, all its parts', 'Projects links the servers of the SSH client, VPN profiles, databases, Git repositories, checks of the Monitor and suites of the Tester to an environment such as Dev or Prod. Each entry exists once, in its own app; its environment shows beside its name there, and Prod is red across an open terminal or database. A suite of the Tester runs against the environment you choose with its own values and secrets'],
    ['The same on every device', 'Your devices pass on to each other, encrypted, your calendar, tasks and contacts, documents, spreadsheets, presentations, the settings of the apps and the best results of the games. What belongs to one device stays there: App Lock, the choice of camera and microphone, and the files of PDFs and books'],
    ['Talking is built in', 'Chats and calls are in the same app as the tools and games. A PDF or an edited photo goes to a chat from its tool, stickers you made stand in the emoji panel of every chat, a call is scheduled in the chat it belongs to, and games for two or more have a chat and a voice call of their own'],
    ['Work on the device', 'Documents, spreadsheets, presentations, PDFs, photos, conversions, translations and mathematics are worked on in the browser on your device, not on our server'],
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
  ['disk', 'Disk', [
    ['Encryption', 'Every file is sealed on your device like the files of a chat, with a random key of its own. Its name, its folder and that key are sealed too (AES-256-GCM), and padded so that the length of a name does not show'],
    ['Key', 'One random 256-bit key for a Disk, made on your device. It lies in your Vault, and the keys in use are made from it with HKDF-SHA-256'],
    ['Recovery', 'A code of 25 signs (125 random bits), shown once. The server keeps a copy of the key of the Disk that only this code opens'],
    ['What the server sees', 'How many files and folders there are, how large each file is and when it changed'],
  ]],
  ['lines', 'Mail, servers and other services', [
    ['How it works', 'A web page cannot reach a mail server or a database by itself. So the encrypted connection begins on your device and ends at the other server, and ours passes the bytes between them without being able to read them. The other server sees the address of GateCape, and for 14 days we keep which account opened a connection, when, and a keyed hash of the address, to answer complaints'],
    ['TLS', 'TLS 1.2 and 1.3 by rustls, compiled to WebAssembly. The certificate is checked on your device. In DB and Git you can accept the certificate of a server of your own: it is shown to you, and only that one is accepted from then on'],
    ['Mail', 'IMAP, POP3 and SMTP, with TLS from the first byte or after STARTTLS. No address, no password and no letter is sent before the encryption stands'],
    ['SSH client', 'SSH 2 on your device, by russh, compiled to WebAssembly. Sign-in with a password, a key or the code a server asks for; keys in the OpenSSH, PEM and PuTTY formats. You compare the key of a server the first time, and if it changes, the connection stops. The Code editor opens files on servers over SFTP'],
    ['VPN', 'OpenVPN over TCP, for the SSH client and the checks of the Monitor, not for the whole device. TLS 1.2 or 1.3 for the control channel; AES-256-GCM, AES-128-GCM or ChaCha20-Poly1305 for the data'],
    ['DB', 'The PostgreSQL protocol, inside TLS or an SSH tunnel. Sign-in with SCRAM-SHA-256, or the older ways if the database knows no other'],
    ['Git', 'Git over HTTPS or SSH. The repository lies on your Disk'],
    ['Calendars', `iCalendar files and addresses (.ics), and calendar servers over CalDAV (${RFC(4791, 'RFC 4791')}), which are read, not written`],
    ['Tester', 'HTTPS requests to your own web services'],
    ['Monitor', 'Here our server itself asks the addresses you name. For 14 days it keeps the same marks of a check as of a connection. With alerts for a closed app it also keeps the address, until you turn them off or for 90 days after your devices last asked for it. What the Monitor reads inside a server goes through the SSH client'],
  ]],
  ['formats', 'Files it opens and saves', [
    ['Documents', 'Word (.docx), OpenDocument (.odt), plain text'],
    ['Spreadsheet', 'CSV'],
    ['Slides', 'Presentation files (.pptx), and PDF to give away'],
    ['BoomEditor', 'Maps of Boom (.boommap). A map from a .wad file is turned into a map of Boom on your device'],
    ['PDFs', 'PDF: read, sign, fill in, and put pages in order'],
    ['eBook', 'EPUB, FictionBook (.fb2), Kindle books without a lock (.mobi, .azw3), comics (.cbz), plain text'],
    ['Pictures, video and sound', 'JPEG, PNG, WebP, BMP and GIF; MP4, WebM, MOV, MKV and AVI; MP3, M4A, WAV, OGG and FLAC. Convert turns one into another, on your device'],
    ['Contacts and Calendar', 'vCard (.vcf), CSV and iCalendar (.ics)'],
    ['Vault', 'Passwords from other programs as a CSV file, and an encrypted backup of its own'],
  ]],
  ['connection', 'Connection and web app', [
    ['App and server', 'HTTPS, and a WebSocket inside TLS for what has to arrive at once. Chats are end-to-end encrypted inside that connection, so it is a second layer for them, not the only one'],
    ['Calls', 'WebRTC. Where a network lets no direct connection to our call server through, it goes by TURN, also over TLS'],
    ['Sign-in on a device', 'A random token. The server keeps only its SHA-256 hash'],
    ['What a page may load', 'A Content Security Policy lets the app run code only from GateCape itself and from Google’s sign-in button, and connect only to a fixed list of addresses. No code of advertising or statistics services is in it'],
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

/** What our server, or somebody else, can read. A rule with examples; the whole list is Privacy. */
const OPEN_TO_US = [
  '<b>What you publish:</b> a public profile with the Public part of its gallery, a business page, a listing in the Market, a public channel, a result in a hall of fame.',
  '<b>Ordinary mail:</b> we cannot read it, but your mail provider can, as with any mail program.',
  '<b>Questions to an AI:</b> what you write in MultiAI goes to the companies of the AIs you chose, with your own key. Our server cannot read it.',
  '<b>PC:</b> a Linux computer that runs on our server, where it is offered. Whoever runs the server could read what is typed and kept there.',
  '<b>GateCape Village:</b> while you walk there, the server passes on where you are. Administrators see it, also when you hide from others.',
  '<b>Playing with others:</b> while you look for a player, people who open that game see your name. A public profile can show your coins.',
  '<b>What a tool has to ask for:</b> the town of a forecast, the address of a site that the Monitor checks, the moment of a calendar reminder for a closed app, but not what it is about.',
  '<b>What you attach to a report:</b> moderators read the messages you choose to send them. The app says so before you send.',
];

const PARTS: [id: string, title: string][] = [...(site.OPEN ? [['open-source', 'Open source'] as [string, string]] : []), ['work', 'For work'], ['rest', 'For rest'], ['technical', 'How it is built'], ...SPECS.map(([id, title]): [string, string] => [id, title]), ['server', 'What the server knows'], ['open', 'What is not end-to-end encrypted'], ['limits', 'Limits']];
const BIG = ['open-source', 'work', 'rest', 'technical', 'server', 'open', 'limits'];

const TITLE = 'What is GateCape? Specification';
const DESCRIPTION = `Everything for work and everything for rest in one place${site.OPEN ? ', open source' : ''}: what GateCape is, every app in it, the protocols it speaks, how each part is encrypted, what the server knows and what is not covered.`;

export const specPage = (cta: string): Page => ({
  path: SPEC_PATH, title: TITLE, description: DESCRIPTION,
  keywords: ['what is GateCape', 'open source messenger', 'GateCape specification', 'end-to-end encrypted platform', 'MLS', 'RFC 9420', 'ML-KEM', 'post-quantum encryption', 'encrypted calls', 'encrypted cloud drive', 'what the server knows'],
  ld: { '@context': 'https://schema.org', '@type': 'TechArticle', headline: TITLE, description: DESCRIPTION, url: `${site.INFO_URL}${SPEC_PATH}`, about: { '@type': 'WebApplication', name: 'GateCape', url: site.APP_OPEN_URL, applicationCategory: 'CommunicationApplication', operatingSystem: 'Web browser' } },
  body: `
<section class="page"><div class="w"><h1>What is GateCape?</h1>
<p class="lead">Everything for work and everything for rest, the best of both in one place. You talk, write, plan, keep your files, look after your servers, and play, in the browser and with one account.${site.OPEN ? ' And it is open source.' : ''}</p>
${site.OPEN ? `<p class="acts"><a class="btn" href="${site.APP_OPEN_URL}">Open GateCape</a><a class="btn line" href="${site.SOURCE_URL}">Read the code</a></p>` : ''}
<nav class="jump" aria-label="On this page">${site.OPEN ? '<a href="#open-source">Open source</a>' : ''}<a href="#work">For work</a><a href="#rest">For rest</a><a href="#technical">How it is built</a><a href="#server">What the server knows</a><a href="#limits">Limits</a></nav></div></section>
<section class="snow doc"><div class="w cols">
<nav class="toc" aria-label="The specification">${PARTS.map(([id, t]) => `<a href="#${id}">${BIG.includes(id) ? `<b>${t}</b>` : t}</a>`).join('')}</nav>
<div class="text manual">
${site.OPEN ? `<h2 id="open-source">Open source</h2>
<p>The code of the app, the server and the encryption is <a href="${site.SOURCE_URL}">public</a>, under the ${site.LICENSE} licence. So nobody has to take this page at its word: anyone can read how messages and calls are encrypted and what the server does, and <a href="/self-hosted-messenger/">run a GateCape of their own</a>. The public copy can be some hours behind the live version, and a few scripts that set up our own servers are left out of it.</p>` : ''}
<h2 id="work">For work</h2>
<p>GateCape is not a game, and not only games. It is a messenger with calls, and around it the apps a working day needs. They know each other: a letter becomes a task, a task stands in the calendar, a document goes to a chat.</p>
${table(WORK_ROWS())}
<h2 id="rest">For rest</h2>
<p>When work is done, the same account opens the games, books, music and all the rest. Several games can be played with friends, with a chat and a voice call beside them.</p>
${table(folderRows(true))}
<p>It is free, with no ads. On this site you can try the games and most of the tools right away.</p>
<h2 id="technical">How it is built</h2>
<p>From here on it gets technical: what the platform is made of, the protocols it speaks and how every part is encrypted. ${esc(site.SECURITY_SUB)}</p>
${SPECS.map(([id, title, rows]) => `<h3 id="${id}">${title}</h3>\n${table(rows)}`).join('\n')}
<h2 id="server">What the server knows</h2>
<div class="knows">
  <div><h3>In chats and calls it cannot read</h3><ul><li>Messages, reactions and stories</li><li>Private photos, videos, voice messages and files</li><li>Sound and picture of calls</li><li>Any key that opens them</li></ul></div>
  <div><h3>It does know</h3><ul><li>Your name, and the id and email that Google, Microsoft or ORCID gives if you sign in there</li><li>Your @username and public profile, if you made one</li><li>Your devices, their public keys and when they were last online</li><li>Which devices belong to which chat, because it has to deliver there, so it can tell who is in a chat with whom</li><li>When an encrypted message passes, and how large messages and files are</li><li>The network address of every request, as any web server does, and of the devices in a call</li><li>Which of our apps you open and when, until you switch that off in Settings. Administrators can read it by your name</li><li>Visits, counted without your name</li></ul></div>
</div>
<p>Encrypted messages that could not be delivered are deleted after 30 days.</p>
<p>What you publish yourself is readable by design, for the server as for everybody it is meant for: your public profile with its cover and the photos in its <b>Public</b> part, a public channel, what you offer in the Market, and the page and shop of a business. The same holds for messages you choose to attach when you report somebody; the app says so before you send a report.</p>
${site.OPEN ? `<p>The full list is in the <a href="${site.SOURCE_URL}#what-the-server-stores">documentation of the source code</a>.</p>` : ''}
${PRIVACY_READY ? '<p>What each tool and game keeps, for how long, and how to delete it: <a href="/privacy/">Privacy</a>.</p>' : ''}
<h2 id="open">What is not end-to-end encrypted</h2>
<p>Chats, calls, the Vault and the Disk are. These, for example, are not, or leave GateCape:</p>
${list(OPEN_TO_US)}
${PRIVACY_READY ? `<p>The whole list, app by app, is on the page <a href="${PRIVACY_PATH}">Privacy</a>.</p>` : ''}
<h2 id="limits">Limits</h2>
<ul>
<li>Someone who can use your unlocked device can read your chats. App Lock helps with that.</li>
<li>If you lose every device, your old messages are gone. We have no copy that anyone could read.</li>
<li>GateCape runs in the browser, so you trust this service to deliver the right app. A public, signed list of the published files is not built yet.</li>
<li>Screenshots cannot be prevented, also not for photos that open only once.</li>
</ul>
<p>Found a security problem? <a href="/help/#report">Tell us in private</a>.</p>
</div></div></section>
${cta}`,
});
