// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The services of gatecape.com: the parts of GateCape that can be used by themselves, one page for each (the owner's
 * wish, 2026-12-31: somebody who only wants a cloud drive reads about the drive, and needs nothing else).
 *
 * RULES FOR EVERY PAGE HERE
 * - It stands by itself: what it is, who it is for, how it works, how it is protected, how to begin.
 * - It says plainly what works today and what is only planned (`state`, and the part "Today and next"). A service that
 *   is a plan promises no date. No prices, no customers, no numbers we did not measure, no certifications, and no form
 *   that collects an address.
 * - Facts about the Disk are the rows of spec.ts and the words of its app page; facts about the PKI are the decided
 *   parts of its design, with no number that is still open. A text about security is read by the security thread
 *   before it is published.
 * - The wording rules of the whole site hold: no other messenger and no company is named, and a page says what a
 *   free account adds, never that none is needed.
 *
 * A NEW SERVICE is one entry in SERVICES. It then has its page, its card on /services/ and on the home page, and its
 * line in the footer.
 */
import * as site from '../src/lib/site';
import { toolPath } from '../src/lib/toolsSite';
import type { Page } from './pages';

export const SERVICES_PATH = '/services/';
const SPEC = '/specification/';

/** `live`: people use it today, inside GateCape. `plan`: decided and designed, nothing of it runs yet. */
type State = 'live' | 'plan';
export interface Service {
  path: string; name: string; state: State;
  /** One sentence for the cards. */
  card: string;
  title: string; description: string; keywords: string[]; h1: string; lead: string;
  /** The two lines under the lead: what is true today, and what is not there yet. */
  today: string; next: string;
  /** The button that leads to the thing itself, when there is one. */
  go?: [text: string, href: string];
  parts: [title: string, html: string][];
  sign: string;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const steps = (items: string[]) => `<ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;
const table = (rows: [string, string][]) => `<table class="facts"><tbody>${rows.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody></table>`;
const STATE: Record<State, string> = { live: 'Works today', plan: 'Planned' };

const DISK = toolPath('disk');

export const SERVICES: Service[] = [
  {
    path: `${SERVICES_PATH}cloud-storage/`, name: 'Cloud Storage', state: 'live',
    card: 'A drive for your files that is encrypted on your device. The server stores what it cannot read.',
    title: 'Encrypted cloud storage, open source | GateCape Cloud Storage',
    description: 'GateCape Cloud Storage is a drive for your files, encrypted on your device before anything is stored. The same on every device, with a recovery code, and open source. What works today and what is planned.',
    keywords: ['encrypted cloud storage', 'end-to-end encrypted cloud drive', 'zero-knowledge cloud storage', 'open source cloud storage', 'private cloud drive', 'self-hosted cloud storage', 'cloud drive in the browser', 'client-side encrypted storage'],
    h1: 'Cloud storage that cannot read your files',
    lead: 'A drive for your files and folders, the same on every device you use. Everything is encrypted on your device before it is stored, the names too.',
    today: 'It works today as the Disk inside GateCape, with a free account.',
    next: 'As a service of its own, with an interface for other programs, it is planned and not offered yet.',
    go: ['See the Disk', DISK],
    sign: '<path d="M7 18.500a4.500 4.500 0 0 1-.600-8.960 6 6 0 0 1 11.500 1.500A3.800 3.800 0 0 1 17.500 18.500z"/>',
    parts: [
      ['What it is', `<p>A place on the internet for your files, like the drives you know, with one difference that matters: the files are locked on your device, and only your devices have the key. What reaches our server is sealed. We store it, keep copies of it and hand it back to you, and we cannot open it.</p>
<p>You do not need the rest of GateCape to use it. Open the Disk, put your files there, and open them again on your phone or on another computer.</p>`],
      ['Who it is for', list([
        '<b>One person</b> who wants the same files on the phone and on the computer, and does not want a stranger to be able to look into them.',
        '<b>Everyone in a family or a small team</b>, each with a drive of their own for scans, contracts and photos, out of reach of whoever runs the storage. A drive that several people share does not exist yet.',
        '<b>Somebody who runs their own server.</b> The code is public, so the same drive can stand on a machine of yours.',
      ])],
      ['How it works', steps([
        'You make your Disk. It shows a recovery code, once. Write it down.',
        'You upload files, or drop them in, and sort them into folders.',
        'Your device seals each file and its name, and sends the sealed bytes to the server.',
        'On another device of yours the same key opens them again. Nothing is opened on the way.',
      ]) + `<p>Files can be renamed, moved and deleted, pictures can be looked at in place, and any file can be saved back to the device. Files stay until you delete them. A deleted file leaves our second server 7 days later; when very many are deleted at once, it can take some weeks.</p>`],
      ['How it is protected', table([
        ['Encryption', 'Every file is sealed on your device with a random key of its own. Its name, its folder and that key are sealed too (AES-256-GCM), and padded so that the length of a name does not show.'],
        ['The key', 'One random 256-bit key for a Disk, made on your device. The keys in use are made from it with HKDF-SHA-256.'],
        ['Where the key lies', 'In your Vault. On a phone the fingerprint or face check of the device opens it, on a computer your master password.'],
        ['Recovery', 'A code of 25 signs (125 random bits), shown once. The server keeps a copy of the key of the Disk that only this code opens.'],
        ['What the server sees', 'How many files and folders there are, how large each file is and when it changed. Not the names, not what is inside.'],
        ['Copies', 'Files can also lie on a second server of ours, so that a broken drive loses nothing. What is encrypted here is encrypted there too.'],
        ['Open code', `The app, the server and the encryption are public under the ${site.LICENSE} license.`],
      ]) + `<p>One thing we cannot do for you: without one of your devices and without the recovery code, nobody can bring the files back, and we cannot either. That is the price of a drive that only you can open.</p>
<p>The full list of what is and is not encrypted in GateCape is in the <a href="${SPEC}#disk">Specification</a>.</p>`],
      ['Today and next', `<h3>Works today</h3>` + list([
        'Files and folders, the same on all your devices, in a browser on a phone or a computer.',
        'About 1 GB of room for an account.',
        'The recovery code for the day when all your devices are gone.',
        'Copies of the stored files on a second server.',
        'The code to run it on your own server.',
      ]) + `<h3>Not there yet</h3>` + list([
        'An account for the storage alone. Today the Disk comes with a free GateCape account and its Vault.',
        'An interface (API) for other programs and for backups.',
        'Folders shared with other people, and links to a file.',
        'More room than the amount every account gets, and plans for teams.',
        'Storage spread over any number of servers, with a chosen number of copies. This is being built.',
      ]) + `<p>We name no dates for these, and there are no prices yet. <a href="/whats-new/">What’s new</a> shows each part when it is really there.</p>`],
      ['How to begin', steps([
        `Open the <a href="${DISK}">page of the Disk</a> and press Try, to see it with example files.`,
        'To keep files, make a free account. It takes less than a minute.',
        'Make your Vault, then your Disk, and write down the recovery code.',
      ]) + `<p>To run it yourself, begin with the <a href="${site.SOURCE_URL}/tree/main/deploy#readme">guide for your own server</a>.</p>`],
      ['Questions', `<h3>Can GateCape open my files?</h3><p>No. The key is in your Vault, and our server never has it. One limit is the same for every app in a browser: the code that does the encryption comes from our server, so you trust us to deliver the code that is public.</p>
<h3>What if I lose the recovery code?</h3><p>As long as you have one of your devices, the files are safe. Without a device and without the code they are lost.</p>
<h3>Do I have to use the messenger?</h3><p>No. The Disk is one of the apps, and you can use it and nothing else.</p>
<h3>Can a company buy it for its staff?</h3><p>Not yet. There is no offer for companies today, and we will not take your address for a waiting list. The code is open, so a company can run it on its own server now.</p>`],
    ],
  },
  {
    path: `${SERVICES_PATH}pki/`, name: 'PKI, PQC enabled', state: 'plan',
    card: 'Certificates for servers and devices, signed twice: with a classic and a post-quantum signature.',
    title: 'PQC enabled PKI: post-quantum certificates for servers and devices | GateCape',
    description: 'GateCape PKI is a certificate authority with hybrid post-quantum signatures (ML-DSA with Ed25519) for servers and devices. It is a design today, nothing of it runs yet. What is decided and what stays classic.',
    keywords: ['PQC PKI', 'PQC enabled PKI', 'post-quantum PKI', 'post-quantum certificate authority', 'ML-DSA certificates', 'hybrid post-quantum certificates', 'quantum-safe PKI', 'device certificates', 'open source PKI', 'FIPS 204'],
    h1: 'A PKI that is ready for quantum computers',
    lead: 'A certificate authority of your own for servers and devices. Every certificate is signed twice, with a classic signature and a post-quantum one, and it counts only when both hold.',
    today: 'This is a design. Nothing of it runs yet, in GateCape or anywhere else.',
    next: 'It is built for GateCape first. As a service for others it is an idea, with no offer and no date.',
    sign: '<path d="M12 3 5 5.800v5.700c0 4.300 2.900 7.300 7 9 4.100-1.700 7-4.700 7-9V5.800z"/><path d="m9 12 2.200 2.200L15 10"/>',
    parts: [
      ['What it is', `<p>A public key infrastructure (PKI) answers one question: is this server, or this device, really one of ours? It does so with certificates, which a certificate authority signs.</p>
<p>GateCape is getting a PKI of its own. The servers that run the service and every device of every account will hold a certificate, and each side will check the other’s before it trusts it. It is post-quantum from the first day, so that it does not have to be rebuilt later.</p>
<p>We describe it here because it is a part that can stand alone: a group of servers and devices that has nothing to do with GateCape needs the same thing.</p>`],
      ['Who it is for', list([
        '<b>People who use GateCape.</b> They will see in Settings which service their app is connected to and the fingerprint of its root, so that they can compare it, and which certificate each of their devices holds.',
        '<b>Somebody who runs GateCape on their own servers.</b> The setup makes an authority for that installation, and its owner holds the root key.',
        '<b>Later, perhaps, others</b> who need certificates for their own servers and devices and want them post-quantum. This is not offered today.',
      ])],
      ['How it will work', steps([
        'When a group of servers is set up, it gets a name and a root key. The root key is kept away from the servers, with the owner.',
        'The root signs the keys that do the daily work. They sign the certificates of the servers.',
        'A device makes its own keys. It sends only the public ones, and the authority signs a certificate for them when the device is approved.',
        'When a device connects, it checks the signature of the server, and it proves that it holds its own key.',
        'Certificates are short-lived and renew themselves. A removed device is no longer accepted.',
      ]) + `<p>The apps will show all of it: the name of the service and the fingerprint of its root, and for each device when its certificate was issued, how long it is good, and which algorithms signed it. Private keys are never shown, and the private keys of devices and servers never leave the place where they were made.</p>`],
      ['How it is protected', table([
        ['Two signatures', 'Every signature that matters is two: Ed25519, the proven classic method, and ML-DSA, the post-quantum one. A check passes only when both hold. So a flaw in the new method, or a quantum computer against the old one, opens nothing by itself.'],
        ['Standards', '<a href="https://csrc.nist.gov/pubs/fips/204/final">ML-DSA (FIPS 204)</a>, standardised by NIST, in X.509 certificates as <a href="https://www.rfc-editor.org/rfc/rfc9881">RFC 9881</a> describes, and Ed25519 certificates as in <a href="https://www.rfc-editor.org/rfc/rfc8410">RFC 8410</a>. No cryptography of our own.'],
        ['Root key', 'Kept offline by the owner of the installation, and brought out only to sign the keys that do the daily work.'],
        ['Private keys', 'The private keys of devices and servers are made where they are used, and never sent anywhere. The authority sees public keys only.'],
        ['Open code', `It will be public with the rest of GateCape, under the ${site.LICENSE} license.`],
      ]) + `<h3>What it cannot do</h3>` + list([
        'A web page cannot prove that it is the real one: the check would be run by code that the same address delivered. So in a browser the check protects against a changed server behind the page, and the installed apps are the answer for who needs more.',
        'Some things around it stay classic whatever we do: the public certificate of a web address, passkeys, and the notification services of the makers of phones and browsers.',
      ])],
      ['Today and next', `<h3>Works today</h3>` + list([
        `Nothing of the PKI. What GateCape has today is post-quantum encryption for the messages themselves: optional, off by default, and a chat uses it once everyone in it has turned it on. <a href="/post-quantum-messenger/">How that works</a>`,
      ]) + `<h3>Decided</h3>` + list([
        'GateCape gets its own PKI.',
        'Servers and devices get certificates.',
        'It is post-quantum, as a hybrid with a classic signature.',
        'The apps show all the information about the certificates.',
      ]) + `<h3>Not there yet</h3>` + list([
        'All of the code. The design is written and is being checked for security before the first line.',
        'Any offer to use it outside GateCape. There is no interface for it and no price.',
      ]) + `<p>We name no date. <a href="/whats-new/">What’s new</a> will show each step when it is really there.</p>`],
      ['How to begin', `<p>There is nothing to turn on today, and we collect no addresses for a waiting list.</p>` + list([
        `Read the code as it appears: everything is published on <a href="${site.SOURCE_URL}">GitHub</a>.`,
        `Ask or suggest in the <a href="${site.DISCUSSIONS_URL}">discussions</a>.`,
        `If you want post-quantum protection now, it exists for chats, files and calls: <a href="/post-quantum-messenger/">a PQC enabled messenger</a>.`,
      ])],
      ['Questions', `<h3>Why post-quantum already?</h3><p>A certificate authority lives for many years, and a root key is hard to replace once thousands of devices trust it. It is easier to begin with both kinds of signature than to change later.</p>
<h3>Why two signatures and not only the new one?</h3><p>The post-quantum methods are young. The classic one has been attacked for a long time and holds against the computers of today. Together they cover both risks.</p>
<h3>Is it certified?</h3><p>No. It uses published standards, and it has no certification.</p>
<h3>Does this replace the certificate of a web site?</h3><p>No. Browsers decide which authorities they trust for web addresses. This PKI is for the servers and devices of one service among themselves.</p>`],
    ],
  },
  {
    path: `${SERVICES_PATH}own-server/`, name: 'Your own server', state: 'live',
    card: 'The whole of GateCape on a machine of yours, also inside a local network. Chats, calls and files pass through your server and no other.',
    title: 'GateCape on your own server: self-hosted messenger, calls and storage | GateCape',
    description: 'Install GateCape on your own server, also inside a local network: end-to-end encrypted chats, calls, storage and tools, open source. What it needs, what still uses the internet, and what is not offered yet.',
    keywords: ['self-hosted messenger', 'on-premise messenger', 'self-hosted collaboration platform', 'private messenger server', 'messenger for local network', 'self-hosted video calls', 'self-hosted encrypted storage', 'open source messenger server'],
    h1: 'All of it on a server that is yours',
    lead: 'For a company, a school, a club or a family: install GateCape yourself. The accounts, the chats, the calls and the files then live on your machine.',
    today: 'It works today: the code and the guide are public, and you install it yourself.',
    next: 'A server that we install and look after for you is not offered yet.',
    go: ['What it needs', '/self-hosted-messenger/'],
    sign: '<rect x="4" y="4" width="16" height="6.500" rx="2"/><rect x="4" y="13.500" width="16" height="6.500" rx="2"/><path d="M8 7.250h.01M8 16.750h.01M12 7.250h4M12 16.750h4"/>',
    parts: [
      ['What it is', `<p>The same GateCape that runs at our address, installed on a server of yours: the messenger with groups, channels and calls, and the apps around it.</p>
<p>The server can stand inside your local network. Nobody outside has to be able to reach it, and calls stay in the network as well.</p>`],
      ['Who it is for', list([
        '<b>A company or an office</b> that wants its talk and its files on machines it owns.',
        '<b>A school, a club or a family</b> that wants a closed place of its own.',
        '<b>Somebody who wants to check.</b> You run exactly the code you can read.',
      ]) + `<p>You should be at home with Docker, DNS and certificates. It is not a one-press install.</p>`],
      ['How it works', steps([
        'You take the code from GitHub and follow the guide for your own server.',
        'The server, its database and the call server run together in Docker. The web app stands on a web server such as Apache.',
        'People open your address in a browser and can add it to the home screen. Nothing has to be installed on their devices.',
        'You install updates and make backups yourself.',
      ]) + `<p>Your server is a world of its own: people on it cannot write to people on other GateCape servers.</p>`],
      ['How it is protected', table([
        ['End to end', 'The chats stay end-to-end encrypted on your server too. Whoever runs the server cannot read them.'],
        ['What is stored', `The accounts, the encrypted messages that wait for delivery and the encrypted files, on your machine. Like every server, it also knows who is in which chat, when messages pass and how large they are: <a href="${SPEC}#server">what the server knows</a>.`],
        ['Open code', `Everything is public under the ${site.LICENSE} license.`],
        ['Trust', 'The browser gets the app from your server, so the people on it trust whoever runs it to deliver the real one.'],
      ]) + `<p>The protocols and ciphers are the same as at our address. They are listed in the <a href="${SPEC}">Specification</a>.</p>`],
      ['Today and next', `<h3>Works today</h3>` + list([
        'The whole app on your server: chats, groups, channels, calls, stories, the tools and the games.',
        'A server inside a local network that nobody outside can reach.',
        'A guide with the steps, and the settings as files.',
      ]) + `<h3>Still needs the internet</h3>` + list([
        'Signing in with an outside account.',
        'A domain name that you own, and certificates for it. The name can point to an address inside your network.',
        'Notifications for a closed app. They go through the push service of the browser’s maker, with no names and no text in them.',
      ]) + `<h3>Not there yet</h3>` + list([
        'A network with no internet at all.',
        'A server that we install, update and back up for you.',
        'Paid help, or an agreement about answer times.',
        'Writing between two GateCape servers.',
      ]) + `<p>We name no date for these, and there are no prices. <a href="/whats-new/">What’s new</a> shows what has arrived.</p>`],
      ['How to begin', steps([
        `Read <a href="/self-hosted-messenger/">what it needs</a>.`,
        `Follow the <a href="${site.SOURCE_URL}/tree/main/deploy#readme">guide for your own server</a>.`,
        `Ask in the <a href="${site.DISCUSSIONS_URL}">discussions</a> when something does not work.`,
      ])],
      ['Questions', `<h3>What does it cost?</h3><p>The code is free under the ${site.LICENSE} license. You pay for your own server.</p>
<h3>Can I use only a part, such as the storage?</h3><p>You install the whole app and use what you need. Parts that install alone do not exist yet.</p>`],
    ],
  },
  {
    path: `${SERVICES_PATH}calls/`, name: 'Calls and meetings', state: 'live',
    card: 'Voice and video calls for two or for a group, with screen sharing. The call server forwards what it cannot decode.',
    title: 'End-to-end encrypted video calls and meetings, open source | GateCape',
    description: 'Voice and video calls for two or a whole group, with screen sharing and scheduled meetings, end-to-end encrypted with a key from the chat. Works in the browser. What works today and what is planned.',
    keywords: ['encrypted video calls', 'end-to-end encrypted video meetings', 'open source video calls', 'group video calls in the browser', 'encrypted screen sharing', 'private video meetings', 'post-quantum video calls'],
    h1: 'Calls that the call server cannot listen to',
    lead: 'Voice and video for two people or a whole group, with screen sharing, in a browser on a phone or a computer. Sound and picture are encrypted on the devices.',
    today: 'It works today inside GateCape, between people who have a free account.',
    next: 'A meeting that a guest joins by a link, and calls as a part of somebody else’s product, are not there yet.',
    go: ['See the messenger', '/messenger/'],
    sign: '<rect x="3" y="6" width="12" height="12" rx="2.500"/><path d="m15 11 6-3.500v9L15 13"/>',
    parts: [
      ['What it is', `<p>Calls that start from a chat. One press calls the other person, or everyone in a group. Nobody has to install a program or type a meeting number.</p>
<p>The difference to most meeting services is where the key is. It is made on the devices of the people in the call. The server in the middle passes on frames and cannot decode them.</p>`],
      ['Who it is for', list([
        '<b>Two people</b> who want to talk without wondering who else can listen.',
        '<b>A team or a family</b> that meets at a fixed time and wants the meeting in everybody’s calendar.',
        '<b>Somebody who runs their own server.</b> Calls then stay on it, also inside a local network.',
      ])],
      ['How it works', steps([
        'Open a chat or a group and press the call button, for voice or for video.',
        'Choose how it rings for the others: Urgent, Normal or Quiet.',
        'Share your screen, and add more people while you talk.',
        'Or schedule the call. It stands in the calendar of everyone in the chat, in their own time zone, with a reminder.',
      ])],
      ['How it is protected', table([
        ['Path', 'Sound and picture pass through our call server, which forwards frames it cannot decode.'],
        ['Encryption', 'Every frame with AES-GCM. The key is made on the devices from a 256-bit secret of the chat’s MLS group (<a href="https://www.rfc-editor.org/rfc/rfc9420">RFC 9420</a>), a new one for every call, and it changes when someone joins or leaves.'],
        ['Call code', 'Four characters that both sides can compare aloud, to be sure that nobody sits in between.'],
        ['Post-quantum', 'A call in a chat that uses post-quantum encryption takes its key from that chat. That encryption is optional and off by default, and a chat uses it once everyone in it has turned it on.'],
        ['Open code', `The app and the server are public under the ${site.LICENSE} license.`],
      ]) + `<p>More in the <a href="${SPEC}#calls">Specification</a>.</p>`],
      ['Today and next', `<h3>Works today</h3>` + list([
        'Voice and video calls, one to one or in a group.',
        'Screen sharing.',
        'Adding people during a call.',
        'Scheduled calls with a reminder, shown in the Calendar.',
        'A voice call beside a game for two or more.',
      ]) + `<h3>Not there yet</h3>` + list([
        'A meeting that somebody outside GateCape joins by a link.',
        'Calls to and from telephone numbers.',
        'An interface to build calls into another product.',
        'Plans for companies.',
      ]) + `<p>We name no date for these, and there are no prices. <a href="/whats-new/">What’s new</a> shows what has arrived.</p>`],
      ['How to begin', steps([
        `Open GateCape and make a free account. It takes less than a minute.`,
        'Find the other person by their username, or invite them with a link.',
        'Open the chat and press the call button.',
      ]) + `<p>To keep calls inside your own network, see <a href="${SERVICES_PATH}own-server/">your own server</a>.</p>`],
      ['Questions', `<h3>Does the other person need an account?</h3><p>Today, yes. A guest who joins by a link is not built yet.</p>
<h3>Can GateCape listen to a call?</h3><p>It cannot hear or see one, because the call server has no key for the frames it forwards. It does see who is in a call, when and for how long. One limit is the same for every app in a browser: the code that does the encryption comes from our server, so you trust us to deliver the code that is public.</p>
<h3>Does it work on a phone?</h3><p>Yes, in the browser, and GateCape can be added to the home screen.</p>`],
    ],
  },
  {
    path: `${SERVICES_PATH}vault/`, name: 'Vault', state: 'live',
    card: 'A locked place for passwords, SSH keys and notes. It is encrypted on your device, and the server never gets the master password.',
    title: 'Encrypted password vault, open source | GateCape Vault',
    description: 'GateCape Vault keeps passwords, SSH keys, notes and small files, encrypted on your device with Argon2id and AES-256-GCM. The same on every device, with a recovery code. What works today and what is planned.',
    keywords: ['encrypted password vault', 'open source password manager', 'password manager in the browser', 'zero-knowledge password manager', 'SSH key vault', 'secrets vault', 'Argon2id password manager'],
    h1: 'One locked place for every password and key',
    lead: 'Passwords, SSH keys, notes and small text files, the same on all your devices. Everything is encrypted on your device before it goes anywhere.',
    today: 'It works today as the Vault inside GateCape, with a free account.',
    next: 'Filling in passwords on web sites, and a vault that several people share, are not there yet.',
    go: ['See the Vault', toolPath('vault')],
    sign: '<rect x="3.500" y="4" width="17" height="15" rx="2.500"/><circle cx="12" cy="11.500" r="3.500"/><path d="M12 8V6.500M12 16.500V15M8.500 11.500H7M17 11.500h-1.500M6.500 19v1.500M17.500 19v1.500"/>',
    parts: [
      ['What it is', `<p>A place for everything you would otherwise have to remember or write on paper. You remember one master password. The Vault keeps the rest, makes strong passwords for you, and finds those that are weak or used twice.</p>
<p>You can use it and nothing else of GateCape. If you use the other apps, they keep their passwords and keys there too, so there is one lock instead of many.</p>`],
      ['Who it is for', list([
        '<b>Anyone</b> who has more passwords than fit in a head.',
        '<b>People who work with servers</b> and want their SSH keys and tokens behind one lock, on the phone as well.',
        '<b>Somebody who wants to read the code</b> of the program that holds their passwords.',
      ])],
      ['How it works', steps([
        'Choose a long master password and write down the recovery code.',
        'Add entries, or bring your passwords as a CSV file from another program.',
        'On a phone, open it with your face or fingerprint from then on. On a computer the master password opens it.',
        'Copy a password when you need it. The Vault locks itself again.',
      ]) + `<p>You can save an encrypted backup as a file whenever you want one.</p>`],
      ['How it is protected', table([
        ['Encryption', 'One random 256-bit key for a vault. Every entry is sealed on the device with AES-256-GCM and bound to its place, so that entries cannot be swapped or an old version passed off as a new one.'],
        ['Master password', 'Made into a key with Argon2id (<a href="https://www.rfc-editor.org/rfc/rfc9106">RFC 9106</a>), 64 MiB of memory and 3 passes. The server never gets it.'],
        ['Opening', 'On a phone whose fingerprint or face check gives out a key, that check or the phone’s code opens the vault. On a computer the master password does.'],
        ['Recovery', 'A recovery code, made together with the vault.'],
        ['Between your devices', 'Sent encrypted. The server stores what it cannot read.'],
        ['Open code', `The app, the server and the encryption are public under the ${site.LICENSE} license.`],
      ]) + `<p>On a computer the master password is all that guards the Vault, so choose a long one. And one limit is the same for every app in a browser: the code that does the encryption comes from our server, so you trust us to deliver the code that is public.</p>
<p>More in the <a href="${SPEC}#vault">Specification</a>.</p>`],
      ['Today and next', `<h3>Works today</h3>` + list([
        'Passwords, SSH keys, notes and small files, up to 5,000 entries.',
        'The same Vault on all your devices.',
        'Strong passwords made for you, and a check for weak ones and ones used twice.',
        'Passwords brought over as a CSV file, and an encrypted backup file.',
        'The other apps of GateCape, such as Mail and the SSH client, ask the Vault for their passwords and keys.',
      ]) + `<h3>Not there yet</h3>` + list([
        'Filling in passwords on web sites. You copy them from the Vault.',
        'A vault, or single entries, shared with other people.',
        'An interface for other programs.',
        'An account for the Vault alone. Today it comes with a free GateCape account.',
      ]) + `<p>We name no date for these, and there are no prices. <a href="/whats-new/">What’s new</a> shows what has arrived.</p>`],
      ['How to begin', steps([
        `Open the <a href="${toolPath('vault')}">page of the Vault</a> and press Try, to see it with example entries.`,
        'To keep your own, make a free account.',
        'Choose a master password, and write down the recovery code.',
      ])],
      ['Questions', `<h3>What if I forget the master password?</h3><p>The recovery code helps. Without both nobody can open the Vault, and we cannot either.</p>
<h3>Can GateCape read my passwords?</h3><p>No. They are encrypted on your device, and our server never gets the master password.</p>
<h3>Do I have to use the messenger?</h3><p>No. The Vault is one of the apps, and you can use it and nothing else.</p>`],
    ],
  },
  {
    path: `${SERVICES_PATH}sign-in/`, name: 'Sign-in with passkeys', state: 'live',
    card: 'Accounts with a name and a passkey. No password exists, so none can be stolen from the server.',
    title: 'Passwordless sign-in with passkeys (WebAuthn), open source | GateCape',
    description: 'GateCape signs people in with a name and a passkey: WebAuthn with a fingerprint, face or device code, and no password kept on the server. Devices are approved by the devices you already use. What works today and what is planned.',
    keywords: ['passwordless sign-in', 'passkey sign-in', 'WebAuthn sign-in', 'passkey authentication open source', 'sign in without password', 'device approval', 'identity service'],
    h1: 'Sign-in with no password to steal',
    lead: 'An account is a name and a passkey. The passkey stays with you, behind the fingerprint, face or code check of your device, and the server keeps nothing that could be typed in by somebody else.',
    today: 'It works today as the way into GateCape.',
    next: 'Using it to sign in to other web sites and programs is planned and not offered yet.',
    go: ['Open GateCape', site.APP_OPEN_URL],
    sign: '<circle cx="8" cy="14" r="4.500"/><path d="m11.500 11 8-8M16.500 6l2.500 2.500M14 8.500l2 2"/>',
    parts: [
      ['What it is', `<p>The part of GateCape that knows who you are. It makes accounts, signs people in, and decides which devices belong to an account.</p>
<p>It keeps no passwords at all. A passkey is a pair of keys: the private one stays with you, on your device or in the password manager you chose, and never comes to our server. The server holds only the public one. A list stolen from the server does not open any account.</p>`],
      ['Who it is for', list([
        '<b>People who use GateCape.</b> It is how they come in.',
        '<b>Somebody who runs GateCape on their own server.</b> The same sign-in comes with it.',
        '<b>Later, perhaps, other services</b> that want to let their people sign in this way. This is not offered today.',
      ])],
      ['How it works', steps([
        'Choose a name. Your device makes a passkey and asks for your fingerprint, your face or its code.',
        'GateCape asks you to make a recovery key in Settings. Write it down and keep it away from your devices. It is for the day when every device is gone.',
        'A further device is approved from one you already use, with a code or by scanning a QR code.',
        'Settings lists all your devices, and you can remove any of them.',
      ]) + `<p>Somebody who prefers it can come in with an outside account instead (OpenID Connect). Then that service does the sign-in, and GateCape still keeps no password.</p>`],
      ['How it is protected', table([
        ['Passkeys', '<a href="https://www.w3.org/TR/webauthn-3/">WebAuthn</a>, always with the check of the person: a fingerprint, a face or the code of the device.'],
        ['Passwords', 'None is kept by GateCape.'],
        ['Recovery', 'Recovery codes or a recovery key, of which the server keeps only hashes.'],
        ['Devices', 'An Ed25519 identity key for every account. A device belongs to an account when the identity key, or a device approved before, has signed for it.'],
        ['What others see', 'Your email is never shown to other people.'],
        ['Open code', `The app and the server are public under the ${site.LICENSE} license.`],
      ]) + `<p>More in the <a href="${SPEC}#account">Specification</a>.</p>`],
      ['Today and next', `<h3>Works today</h3>` + list([
        'Accounts with a name and a passkey.',
        'Coming in with an outside account instead.',
        'New devices approved by a device you use, with a code or a QR code.',
        'A list of your devices, and removing one.',
        'Deleting the account in Settings.',
      ]) + `<h3>Not there yet</h3>` + list([
        'Signing in to other web sites and programs with a GateCape account.',
        'An interface for other services.',
        `Certificates for every device. They are designed: <a href="${SERVICES_PATH}pki/">PKI, PQC enabled</a>.`,
      ]) + `<p>Passkeys themselves are of the classic kind: their standard has no post-quantum form yet.</p>
<p>We name no date for these, and there are no prices. <a href="/whats-new/">What’s new</a> shows what has arrived.</p>`],
      ['How to begin', steps([
        `<a href="${site.APP_OPEN_URL}">Open GateCape</a> and choose a name.`,
        'Let your device make the passkey.',
        'Make the recovery key when GateCape asks for it, and write it down.',
      ])],
      ['Questions', `<h3>What if I lose my device?</h3><p>Another device of yours still works. If you have none, the recovery key that you made in Settings lets a new device make a new passkey for your account. It works once. Messages that were kept only on the lost devices do not come back with it. Without your devices, your passkey and this key nobody can give you the account back, and neither can we.</p>
<h3>Is my fingerprint sent to the server?</h3><p>No. The check happens on your device. The server only sees that the passkey answered.</p>
<h3>Can other sites use it today?</h3><p>No. Today it signs people in to GateCape only.</p>`],
    ],
  },
  {
    path: `${SERVICES_PATH}monitoring/`, name: 'Monitoring', state: 'live',
    card: 'Watches your web sites, servers and APIs, and tells your devices when one stops answering.',
    title: 'Monitoring for web sites, servers and APIs | GateCape Monitor',
    description: 'GateCape Monitor checks whether your web sites, Linux servers and APIs answer, how fast, and how long their certificates are still good, and alerts your devices. What works today and what is planned.',
    keywords: ['website monitoring', 'uptime monitoring', 'server monitoring', 'API health check monitoring', 'certificate expiry monitoring', 'monitoring from a phone', 'monitoring without agent'],
    h1: 'Know that everything is up',
    lead: 'One line says whether all your web sites, servers and APIs answer. Below it each one shows how fast it is, how its last checks went, and how long its certificate is still good.',
    today: 'It works today as the Monitor inside GateCape, with a free account.',
    next: 'A public status page, alerts for a whole team and an interface for programs are not there yet.',
    go: ['See the Monitor', toolPath('monitor')],
    sign: '<rect x="3" y="4.500" width="18" height="12.500" rx="2.500"/><path d="M6.500 11h2.500l1.500-3 2.500 6 1.500-3h3M9 20.500h6"/>',
    parts: [
      ['What it is', `<p>A watchman for what you run on the internet. You give it addresses, and it asks them again and again. When one stops answering, answers again, or its certificate is about to end, your devices are told.</p>
<p>Nothing has to be installed on your servers. You can use the Monitor and nothing else of GateCape.</p>`],
      ['Who it is for', list([
        '<b>Somebody with a web site or a shop</b> who wants to hear of an outage before the customers do.',
        '<b>People who look after servers</b> and want load, memory and disks at a glance, on the phone too.',
        '<b>Developers</b> who want the health address of their service checked for the right answer.',
      ])],
      ['How it works', steps([
        'Add a web site by its address, or a server.',
        'Press Check now, or leave the Monitor open: it checks every few minutes.',
        'Turn on alerts for what must not fail. Those are checked around the clock, also while the app is closed.',
      ]) + `<p>For a server that you reach with the SSH client, Look inside reads its load, memory, disks and failed services. It changes nothing there. A server behind a firewall can report by itself, with one line in its cron.</p>`],
      ['How it is protected', table([
        ['Your list', 'The list of what you watch and the results are on your devices, sent between them encrypted.'],
        ['Alerts', 'For an address with alerts on, GateCape’s server keeps that address, so that it can check it while the app is closed.'],
        ['Passwords and keys', 'In your Vault. The server never gets a password or a key.'],
        ['What we keep', 'GateCape asks each address for you, so your site sees a visit from GateCape. For 14 days we keep a sealed mark of which account had which address checked, to answer complaints about abuse.'],
        ['Limits', 'Only addresses on the internet can be checked, and there are limits on how many checks one account can ask for.'],
      ])],
      ['Today and next', `<h3>Works today</h3>` + list([
        'Web sites: the answer, the time it took, and the days left on the certificate.',
        'Linux servers: whether SSH answers, and with the SSH client the load, memory, disks, failed services and a waiting restart.',
        'APIs: the status, the longest time allowed, and a text or a JSON field that the answer must hold.',
        'Servers behind a VPN, checked from your device through your VPN profile.',
        'Alerts to your own devices while the app is closed.',
      ]) + `<h3>Not there yet</h3>` + list([
        'A public status page for your customers.',
        'Alerts to a team, or by email and telephone.',
        'Long-term charts and reports.',
        'An interface for other programs.',
        'An account for the Monitor alone. Today it comes with a free GateCape account.',
      ]) + `<p>We name no date for these, and there are no prices. <a href="/whats-new/">What’s new</a> shows what has arrived.</p>`],
      ['How to begin', steps([
        `Open the <a href="${toolPath('monitor')}">page of the Monitor</a> and press Try.`,
        'To keep your list and get alerts, make a free account.',
        'Add your first address and turn on its alert.',
      ])],
      ['Questions', `<h3>Do I have to install something on my server?</h3><p>No. A server behind a firewall can report by itself with one line in its cron, if you like.</p>
<h3>Does GateCape know what I watch?</h3><p>It asks the addresses for you and keeps the sealed mark described above for 14 days. A list it keeps only of the addresses you turn alerts on for.</p>
<h3>Do I have to use the messenger?</h3><p>No. The Monitor is one of the apps, and you can use it and nothing else.</p>`],
    ],
  },
];

const id = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const sign = (s: Service) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s.sign}</svg>`;
const badge = (s: Service) => `<em class="state ${s.state}">${STATE[s.state]}</em>`;
/** A service as a card: on /services/, on the home page and at the end of the other services' pages. */
const card = (s: Service) => `<li><a href="${s.path}">${sign(s)}<b>${esc(s.name)}</b>${badge(s)}<span>${esc(s.card)}</span></a></li>`;
const crumbs = (...more: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['GateCape', '/'], ...more].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${site.INFO_URL}${path}` })) });

const servicePage = (s: Service): Page => ({
  path: s.path, title: s.title, description: s.description, keywords: s.keywords, ld: crumbs(['Services', SERVICES_PATH], [s.name, s.path]),
  body: `
<section class="page service"><div class="w">
  <p class="crumb"><a href="${SERVICES_PATH}">Services</a></p>
  <h1>${esc(s.h1)}</h1><p class="lead">${esc(s.lead)}</p>
  <div class="now ${s.state}">${badge(s)}<p>${esc(s.today)}</p><p>${esc(s.next)}</p></div>
  <p class="acts">${s.go ? `<a class="btn" href="${s.go[1]}">${esc(s.go[0])}</a>` : ''}<a class="btn line" href="#today-and-next">Today and next</a></p>
</div></section>
<section class="snow doc"><div class="w cols">
<nav class="toc" aria-label="On this page">${s.parts.map(([h]) => `<a href="#${id(h)}">${esc(h)}</a>`).join('')}</nav>
<div class="text">${s.parts.map(([h, html]) => `<h2 id="${id(h)}">${esc(h)}</h2>\n${html}`).join('\n')}
</div></div></section>
<section class="deep more"><div class="w">
  <h2>Other services</h2>
  <ul class="services">${SERVICES.filter((x) => x !== s).map(card).join('')}</ul>
  <p class="acts"><a class="btn line" href="${SERVICES_PATH}">All services</a></p>
</div></section>`,
});

const overview = (): Page => ({
  path: SERVICES_PATH, title: 'Services: the parts of GateCape, one by one | GateCape',
  description: 'The parts GateCape is built from can stand alone: encrypted cloud storage, a PQC enabled PKI, calls, a password vault, sign-in with passkeys, monitoring, or all of it on your own server. One page for each, with what works today and what is planned.',
  keywords: ['encrypted cloud storage', 'PQC enabled PKI', 'post-quantum PKI', 'encrypted video calls', 'password vault', 'passkey sign-in', 'uptime monitoring', 'self-hosted messenger', 'open source infrastructure'],
  ld: crumbs(['Services', SERVICES_PATH]),
  body: `
<section class="page service"><div class="w">
  <h1>Take one part, leave the rest</h1>
  <p class="lead">GateCape is built from parts that do not need each other. Somebody who only wants a cloud drive can read about the drive, and use it, without anything else.</p>
  <ul class="services">${SERVICES.map(card).join('')}</ul>
</div></section>
<section class="snow doc"><div class="w"><div class="text">
<h2>What the marks mean</h2>
<ul><li><b>${STATE.live}</b>: people use it now, inside GateCape, with a free account.</li><li><b>${STATE.plan}</b>: it is decided and designed, and nothing of it runs yet.</li></ul>
<h2>What is not there yet</h2>
<p>Today every part is reached through GateCape. Offering one of them alone to other people and companies, with an account of its own, an interface for programs and a price, is planned. None of that exists yet, and we name no date. Each page says where its service stands.</p>
<h2>What all of them share</h2>
<ul><li>What can be encrypted on your device is, and the server stores what it cannot read. <a href="${SPEC}#server">What the server knows</a></li><li>The code is public under the ${site.LICENSE} license. <a href="${site.SOURCE_URL}">Read the code</a></li><li>They can run on a server of your own. <a href="/self-hosted-messenger/">What that needs</a></li></ul>
</div></div></section>`,
});

export const servicePages = (): Page[] => [overview(), ...SERVICES.map(servicePage)];
/** The services on the home page, between everything there is and what it stands on. */
export const servicesPart = () => `
<section class="deep alone" id="services"><div class="w">
  <h2>Or take one part alone</h2><p class="sub">The parts of GateCape can stand by themselves. Each has a page of its own.</p>
  <ul class="services">${SERVICES.map(card).join('')}</ul>
</div></section>`;
