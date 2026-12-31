// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Privacy and Support, the two pages the footer of gatecape.com links to at its very bottom.
 *
 * Rules for the Privacy page: every sentence is about what is live today, feature by feature, and is checked against
 * the server's code (README, "What the server stores") before it changes. Something the software can do but that is
 * switched off on our server (screen time) is described as off. A new tool or feature with a server part
 * gets its line here in the same release. How the encryption works is NOT told again here: Specification has it (info/spec.ts).
 *
 * WHO_IS_RESPONSIBLE is empty on purpose, by the owner's decision: the page names nobody, and questions go to the
 * support chat. Filled in, it is shown as the second part of the page, as HTML.
 */
import * as site from '../src/lib/site';
import type { Page } from './pages';

export const PRIVACY_PATH = '/privacy/';
export const SUPPORT_PATH = '/support/';
/** Shown under the headline. Change it with the text. */
const PRIVACY_CHANGED = '29 December 2026';
const WHO_IS_RESPONSIBLE = '';
/** False takes the Privacy page away, with every link to it. */
export const PRIVACY_READY: boolean = true;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const id = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const doc = (parts: [title: string, html: string][]) => `<section class="snow doc"><div class="w cols">
<nav class="toc" aria-label="On this page">${parts.map(([h]) => `<a href="#${id(h)}">${esc(h)}</a>`).join('')}</nav>
<div class="text">${parts.map(([h, html]) => `<h2 id="${id(h)}">${esc(h)}</h2>\n${html}`).join('\n')}
</div></div></section>`;

const ASK = `In GateCape open Settings, Help, and press <b>Contact support</b>. That chat is end-to-end encrypted like any other.`;

const PRIVACY: [string, string][] = [
  ['In short', list([
    'Chats, files and calls are end-to-end encrypted. Our server passes them on and has no key to open them.',
    'The server knows what it needs to run your account: how you sign in, your devices, and which devices belong to which chat.',
    'What you publish yourself is public: a public profile, a business page, a listing in the Market, a result in a hall of fame.',
    'Our own server counts visits without your name, and notes with your account which of our apps you open and when. Administrators read both. You can switch off the second in Settings.',
    'There are no ads and no advertising trackers. We do not sell data and do not hand it to anyone for advertising.',
  ]) + `<p>How the encryption works is on its own page: <a href="/specification/#technical">Specification</a>.</p>`],
  ...(WHO_IS_RESPONSIBLE ? [['Who is responsible', WHO_IS_RESPONSIBLE] as [string, string]] : []),
  ['This site', `<p>gatecape.com is made of plain pages. It sets no cookies and has no code of advertising or statistics services. Fonts and pictures come from this site itself. We count visits ourselves: see <a href="#how-we-count-visits">How we count visits</a>.</p>
<p>The games and tools you try here run in your browser. What you make in them stays in this browser's storage until you clear it, and is not sent to us. So does the list of the apps you opened, by which the village knows at which doors to show a description. The houses on the kind planet are read from our server without saying who you are. The village here tells our server where you walk while you walk there. The other people in it see you only after you press Meet others, as <a href="#games-and-meeting-places">described below</a>. A few tools need a server to work and say so: the Weather asks ours for a forecast, the Market reads the public listings.</p>
<p>Like any web server, ours sees the network address of every request and writes a log line for it: the address, the time and the page. That is so for this site, for the messenger and for the tools that ask our server. Our call server sees the network addresses of the devices in a call and of everybody who meets others in the village, with an account or without, and limits against abuse count requests per address. The server’s logs keep these lines; they are used only to run and protect the service. When an address has very many sign-ins refused, or searches our server for holes, the address, the day and the number can be kept for 14 days, so that administrators see attacks.</p>`],
  ['How we count visits', `<p>To learn how people find GateCape and where they give up, our own server notes visits to gatecape.com and to the messenger. No other service is involved. For a visit it keeps:</p>
${list([
    'the day, and roughly how long it took,',
    'whether it was the first visit of that day,',
    'the site that led here (its name, not the page), or the name a link of ours carries, or that the installed app was opened,',
    'the country, by the time zone your browser names, the language and the kind of device, such as “iPhone” or “Windows”,',
    'the steps in their order: which of our pages, games and tools were opened, whether a game was begun, whether the sign-in was shown, and whether somebody signed in or made an account. Whose profile or which listing was opened is not kept.',
  ])}
<p>Once you are signed in, a visit takes in no more of the apps you open; they are added up for everybody together, per day. Which apps you yourself open is noted <a href="#which-apps-you-open">apart from visits</a>. Your name, your account, your network address and the time of day are not written down with a visit, and nothing of your chats or of what you do inside a tool. Nothing is stored in your browser for it. To tell that two pages belong to one visit, the server works out a code from the network address and the browser’s name with a key that is made anew every day; code and key are thrown away at the end of the day at the latest and never written into the database, so nobody is recognised on another day. On a day when few people come, a visit in which somebody made an account, signed in or was signed in already could still be guessed to belong to that account.</p>
<p>Administrators read this, and it is deleted after 90 days. If your browser asks not to be tracked (Global Privacy Control or Do Not Track), your visits are not noted.</p>
<p>If you choose a language on gatecape.com, that choice is remembered in this browser only, so that the next page opens in it. No cookie is set, and the choice is not sent to us; the address of a page tells its language, such as gatecape.com/de/.</p>`],
  ['Your account', `<p>You make an account with a name and a passkey, or sign in with Google, Microsoft or ORCID. A passkey is a key that your device keeps and opens with Face ID, your fingerprint or its PIN; the server gets only its public half, never your face or fingerprint. An account made this way has no email with us.</p><p>From Google, Microsoft or ORCID the server gets the permanent id it gives your account there and a name to show. From Google it also gets your email and the address of your Google photo; from Microsoft a label, such as your address there, which only you see in your list of ways to sign in. We never see or keep a password. Such a service learns that you sign in to GateCape.</p>
<p>For your account the server keeps:</p>
${list([
    'Your name and email. The email is never shown to other people, but somebody who types your exact email can find you.',
    'The photo of your Google account, if you signed in with Google. The browser of whoever sees it loads it from Google’s picture servers.',
    'Each way you sign in, when it was added and when it was last used.',
    'For an account made with a passkey: that it was made so. During its first days it can do less, and whoever it writes to sees that it is new until they answer. Against floods of made-up accounts the server counts, for a day and per network address, how many were made and how much new ones send; no address is saved with the account.',
    'Your devices: their public keys, a name for each and when it was last online.',
    'Your sessions, the public keys of your passkeys, and recovery codes or your recovery key as hashes that cannot be read back.',
    'Your privacy choices, and which chats should not wake your devices.',
    'Your @username and public profile, if you made one.',
    'Where notifications for each device go: an address that the browser’s or the phone’s maker gave the app.',
  ])}
<p>A passkey for the Vault, Face ID and the App Lock passcode stay on your device.</p>`],
  ['Chats, files and calls', `<p>The server cannot read messages, reactions, stories, photos, videos, voice messages, files, or the sound and picture of calls. That includes chats with a business, the cards and moves of games played in a chat, and VR chat.</p>
<p>It does know which devices are members of which chat, because it has to deliver there, and when an encrypted message passes. It can tell from this who is in a chat with whom, and it sees the sizes of messages and files. Encrypted messages that could not be delivered are deleted after 30 days.</p>
<p>Files over 100 MB go through our file service Share-IT, sealed on your device. It sees their size, the time and the network addresses of the devices that send and fetch them, and deletes them after 7 days at the latest.</p>
<p>Your chats themselves are kept on your devices, not on the server.</p>`],
  ['What you make public', `<p>These are not end-to-end encrypted, because you publish them. The server keeps them readable and shows them to the people named here.</p>
${list([
    '<b>A public profile:</b> the name, photo, text and services you put on it, and its cover picture, at its own address, also for people with no account. Public profiles are listed in Browse for everybody signed in; one you take out of Browse still opens by its link. Your date of birth is there only if you choose “Everyone” for it; otherwise the server never gets it readable: it stays on your devices or goes end-to-end encrypted to the people you chat with.',
    '<b>The Public part of your gallery:</b> photos, videos and captions, for whoever may open your profile. The Private part is encrypted and only yours.',
    '<b>A link to a single private photo:</b> an encrypted copy lies on the server. Its key is only in the link, in the part browsers do not send.',
    '<b>A business page:</b> its name, logo, text, address, opening hours, phone, email and web site, and who runs it with which role. The page is public. Its people see who runs it; the app of anybody signed in who writes to the business learns their account ids, to make the chat with them.',
    '<b>A listing in the Market:</b> title, text, price, place and photos, open to everyone by its link. The seller is shown by name only if their profile is public; otherwise as “a GateCape user”. Anyone signed in can write to the seller, also when the seller’s profile is private.',
    '<b>A public channel:</b> its name, description and picture stand in the list of channels for everybody signed in. Posts are encrypted like any chat, but since anyone can join, anyone can read them from then on, we included. In any channel, the owner and admins see who viewed a post unless you switch that off in Settings.',
    '<b>A hall of fame:</b> only if you join one. Then the name you pick for it and your best results are shown. Leaving erases both.',
    '<b>Your coins</b>, if your profile is public and listed in Browse: a step such as “50+”, not the number, as it was when the day began. Two switches in My Profile hide the step or show the exact number, also renewed once a day. From the exact number, people could work out which name in a hall of fame is yours, so it is off at first.',
  ])}`],
  ['Tools', `<p>Most tools work on your device alone: Spreadsheet, Documents, Slides, Code editor, Math, PDFs, the e-book reader, PhotoEdit, VideoEdit, the Sticker maker, BoomEditor, Convert, the Translator, Pocket Synth, the Tuner, DJ, Cars. Their files and your photos do not leave it. The Translator, PhotoEdit, the Sticker maker, Food and Cars fetch their models from our site once and then work on the device, so a text you translate or a meal or a car you photograph is not sent anywhere.</p>
<p>What you keep in a tool travels between your own devices end-to-end encrypted, like a chat with yourself: calendar events, tasks, contacts, the food diary, lists of servers and towns, your projects with their commands and values. Passwords and keys travel only inside the Vault, which is sealed with a key that never leaves your devices.</p>
<p>Some tools need our server. This is what it keeps for them:</p>
${list([
    '<b>Disk:</b> your files, sealed on your device, and for each the size and when it changed. Names and folders are sealed with keys that come from the key in your Vault. Files stay until you delete them or your account.',
    '<b>Files of your chats on your Disk:</b> once you have made a Disk, the photos, videos and files you send and get in chats are also put into its folder Attachments, still encrypted, and stay there until you delete them. The people you write with have the same: what you send them can stay on their Disks. If you delete a message for everyone, its file leaves the Disks too, unless somebody has renamed or moved it there. Our server can tell that several Disks hold the same file, not what it is. View-once and disappearing messages, voice and round video messages, stickers, public channels and message requests you have not accepted are left out. You can switch this off in the Disk.',
    '<b>SSH (also from FM and the Code editor), Mail, DB, Git, Tester, VPN and calendars from other services:</b> the browser cannot reach such servers by itself, so ours passes the encrypted connection on. For 14 days it keeps which account opened a connection, when, and a keyed hash of the address. It answers a complaint that names an address; it is no readable list of your servers. No password, no letter, no code, no command and no answer: those are encrypted between your browser and the other server. If you load the pictures of a letter in Mail, the sites they lie at learn that the letter was opened, and that it was through GateCape, but not your address. That connection is passed on in the same way: our server sees the name of the site, not which picture, and keeps the same record for 14 days.',
    '<b>Monitor:</b> the same 14-day lines for checks. If you turn on alerts while the app is closed for a site or server, its address is kept until you turn that off, or for 90 days after your devices last asked for it. A server that reports by itself is kept by the label you gave it, not by its address.',
    '<b>Weather:</b> the app asks for a town’s forecast without saying whose account it is. Forecasts come from MET Norway, which sees the town and our server, not you.',
    '<b>Astro:</b> the orbits of satellites come from CelesTrak through our server, the same answer for everybody. Your town stays on the device.',
    '<b>Money:</b> your browser talks to Monobank directly, with the token you put into your Vault. Our server sees neither the token nor your accounts.',
    '<b>PC:</b> a Linux computer on our server, where a server offers it (for now to its administrators). It is <b>not</b> end-to-end encrypted: it runs on our server, so whoever runs the server could read what you type and keep there. Its files stay until you erase it, delete your account, or do not use it for 30 days. We keep for 14 days when it was started and by which account, to answer complaints, and per day how much processor time and traffic it used.',
    '<b>MultiAI:</b> what you ask there leaves GateCape. Your question, the talk so far, the files you add and what you wrote about yourself go to the companies of the AIs in that chat: Anthropic, OpenAI, Google, DeepSeek, or a service you named yourself. They go with your own key from your Vault, and each company handles them by its own terms. Your browser asks the four named companies directly, so they also see its network address. To a service you named yourself our server passes the encrypted connection on, and keeps for 14 days which account opened it, when, and a keyed hash of the address. Our server can read neither the talk nor the key.',
    '<b>Calendar reminders for a closed app:</b> the moment and the device to wake. No chat, no topic, no people.',
    '<b>Food:</b> nothing it can read. The diary and your body details stay on your devices and travel between them sealed.',
  ])}`],
  ['Games and meeting places', list([
    'How often each game is played is counted as one total for everybody, with no account attached.',
    '<b>Coins:</b> the server keeps with your account how many you have and how many you ever got, and for the last day you got one: which games you won, up to three wins each, and which coins you found on the planet. While you are in a hall of fame it also keeps your best place in each table that gave you a chest; leaving erases that and keeps one sum. It keeps no times. Coins cannot be bought, paid out or given to others, and give no advantage in a game that counts for a hall of fame.',
    '<b>Look for a player:</b> while you wait, people who open that game see your name, and your photo if your profile shows it to everyone. Nothing of it is written down, and the seat is gone when you stop.',
    '<b>The village:</b> people walking there at the same time see your figure, whether you drive one of the cars or scooters, and on the map of the village where you are: in the messenger those with an account, and, once you agreed to it, visitors of gatecape.com with no account too. If your profile is public and listed in Browse, they also see your @username and the 3D person you made, and people with an account your photo if your page shows it. The server keeps that 3D person only for such a profile; otherwise others see a figure with no name. <b>Hide from others</b> takes you out of their sight. While you walk in the village, the place where you walk is passed on, and gone from our server after some seconds. An administrator sees it, also when you are hidden from others or walk alone on gatecape.com, where nobody is signed in; then without your name.',
    '<b>Guests in the village:</b> on gatecape.com you walk alone until you press Meet others. Your browser keeps that choice until you press Walk alone. Then the others see you as a guest with a number made up for this visit, such as Guest-12345. So that nobody floods the village, the server counts guests for each network address, under a code whose key it forgets at midnight (UTC); the address itself is not kept.',
    '<b>Talks in the village:</b> two people who stand near each other can write to each other if the other one agrees. The lines are encrypted between the two browsers and are saved nowhere by us; the talk is gone when one of the two leaves. The other person can copy what you write. Whom a figure belonged to is remembered for half an hour, so that somebody with an account can report or block it. A block lasts until you lift it in the village, under Places. If three people report guests of one network address on one day, no guest comes in from there until midnight (UTC).',
    '<b>How many people are in the village</b> is counted as two numbers for every hour, visitors and people with an account, and kept for 90 days. So that nobody is counted twice, a code that cannot be turned back stands for each of them for an hour.',
    '<b>Houses on the kind planet:</b> a house you build there is public. Everybody who comes sees it, also without an account, and can keep a picture of it. It is made of ready pieces; there is no text field, no photo and no file. Our server keeps with your account which plot is yours, the pieces, and whether your @username stands on the board. You choose that when you take the plot and can change it later; the name shows only while your profile is public and listed in Browse. The house stays until you give the plot back or delete your account; safety copies of the database keep it for a while longer. If somebody reports a house, moderators see it as it was at that moment. If one is taken down, we keep the reason with your account for 30 days, and you can take no plot during that time.',
    '<b>Live games and VR chat</b> pass through our call server in packets that only the people in that chat can open.',
  ])],
  ['Which apps you open', `<p>In the messenger, administrators can see, <b>by your name</b>, which of our apps you open, when and for how long, but never what is in them. They use it to see what is used and what has to get better. For this our server keeps with your account:</p>
${list([
    'which game or tool of ours you opened, on which day, and how often that day,',
    'when it began, to a quarter of an hour, and roughly how long it was in front of you, such as “5 to 15 min”.',
    'Of games and rooms for several people, and of challenges, only the day and how often, so that it does not show who plays with whom.',
  ])}
<p>No text, no file, no search, no chat and no call is part of it, and it is not joined to visits. It is deleted after 90 days, or with your account.</p>
<p><b>You can say no at any time</b>: in Settings, Privacy and Security, App Use you see everything that is kept about you, and the switch there stops it and deletes it from the database at once; safety copies of the database keep it until they are replaced. Nothing works worse without it. A browser that sends Global Privacy Control is left out by itself. Coins are kept apart from this, and the switch does not delete them: see Coins under <a href="#games-and-meeting-places">Games and meeting places</a>.</p>
<p>Apart from that, your own devices remember which apps you have opened, also when App Use is switched off, so that the village describes at the doors only those you have not. That list passes between your devices encrypted, our server cannot read it, and signing out removes it from the device.</p>
<p><b>Favorites</b> pass between your devices encrypted too, and signing out removes them from the device. The page of an app shows how many people have it in Favorites. For this sum our server also gets the list of your Favorites and keeps a mark for each app. The mark does not carry your name; our server could work out whose it is, and does so only to change or delete it. Only the sum is shown, renewed once a day. The App Use switch stops this too and deletes your marks at once, and so does deleting your account.</p>`],
  ['Notifications', `<p>To wake a closed app the server sends a short signal through the push service of your browser’s maker, or through Apple for the iPhone app. The signal says only what kind of thing waits: a message, a call, an alert of the Monitor. It carries no name and no text of a message, and what it does carry is encrypted for your device. Those services learn that a GateCape notification went to your device, and when.</p>`],
  ['What we do not collect', `<p>We do not record what you do inside an app; that and when you open one is <a href="#which-apps-you-open">told above</a>. Visits are counted <a href="#how-we-count-visits">without your name or account</a>. We do not record what you search for. The app does not send us your location from the device. There is no advertising id.</p>
<p>The software can count screen time per day for each account, for whoever runs a server and switches that on. On our server it is switched off. If that changes, this page changes.</p>`],
  ['Reports and moderation', `<p>When you report a person, a business or a listing, you may add a note and up to five messages that you choose to disclose. The same goes for the lines of a talk in the village. The app says before you send that moderators will be able to read them. Moderators see that, the public details of the reported account and the reasons, never who reported.</p>
<p>The note and the disclosed messages are erased when the report is closed, or after 30 days if it is still open. Who reported is erased 30 days after closing, the closed report itself after a year. What moderators do (a suspension, a removal) is kept in a log.</p>
<p>Administrators can see the list of accounts: name, @username, when the account was made, when it was last online and how many devices it has. They cannot read chats.</p>`],
  ['How long things are kept', list([
    'Account data: until you delete your account.',
    'Undelivered encrypted messages: 30 days.',
    'Encrypted photos, videos and files sent in chats: 30 days at most, stories about a day. The copies on the Disks of the people in the chat, files in your Saved Messages and everything on your Disk: until they are deleted there.',
    'Copies on a second server of ours: photos, videos and files without an end time of their own can also lie there, so that a broken drive loses nothing. What is encrypted here is encrypted there too. Stories and disappearing messages are not copied. A file deleted here leaves that server 7 days later; when very many files are deleted at once, it can take some weeks.',
    'Safety copies of the database (accounts, lists of chats and their members, settings; never the text of messages, which the server cannot read): encrypted copies lie on a second server of ours, which has no key to open them. A copy is deleted after 14 days at most.',
    'Large files at Share-IT: 7 days at most.',
    'Starts of a PC: 14 days. The PC itself: until you erase it, or 30 days after you last used it.',
    'Connection lines of SSH (also from FM and the Code editor), Mail, DB, Git, Tester, VPN, calendars, MultiAI and Monitor checks: 14 days.',
    'Listings in the Market: in the list for 60 days after you published or renewed them; kept until you delete them.',
    'Visits: 90 days.',
    'Which apps you open: 90 days, or until you switch it off.',
    'Addresses that attacked the server: 14 days.',
    'Coins: until you delete your account.',
    'Reports: as told above.',
  ]) + `<p>Deleting your account in Settings removes your account from the server at once, with your public profile, gallery, listings and Disk files. A business with other people passes to one of them, with its shop listings. A business you run alone is deleted. Some things outlive the account:</p>${list([
    'Safety copies of the database keep what they held until those copies are replaced: an encrypted copy lies on a second server of ours, and what you delete can live on in those copies for up to 14 days.',
    'Copies of your files on our second server go 7 days later; when there are very many, it can take some weeks.',
    'The log of what moderators did stays. Reports you made stay for their own time, without your name. Reports about you go with the account.',
    'The server’s logs run out by themselves.',
    'If the account was suspended, a hash of its sign-in id is kept until the suspension ends, so that deleting does not lift it.',
    'Messages you sent stay on the devices of the people who received them.',
  ])}`],
  ['Your choices', `${list([
    'See and remove your devices and ways to sign in: Settings.',
    'Make your profile private or public, and choose who sees your photo and when you were online: Settings, Privacy and Security.',
    'Leave a hall of fame, take down a listing, close a business page: where you made it.',
    'Delete your account: Settings. This cannot be undone.',
  ])}
<p>You can ask what the server holds about your account, and ask to have it corrected or deleted. ${ASK} If you live in the European Union you can also turn to the data protection authority of your country.</p>`],
  ['Running your own server', `<p>GateCape is open source. This page is about the service at gatecape.app and gatecape.com. Whoever runs their own server decides these things for it.</p>${site.OPEN ? `<p>The list for developers is in the <a href="${site.SOURCE_URL}#what-the-server-stores">documentation of the source code</a>.</p>` : ''}`],
  ['Changes', `<p>When GateCape starts to keep something new, this page says so in the same release. The date under the headline is that of the last change.</p>`],
];

export const privacyPage = (): Page => ({
  path: PRIVACY_PATH, title: 'Privacy: what GateCape knows about you', description: 'What the GateCape messenger, its tools and its games keep about you, feature by feature: what the server cannot read, what it knows, what is public, how long it is kept and how to delete it.',
  keywords: ['GateCape privacy', 'messenger privacy', 'what data a messenger keeps', 'no ads', 'no trackers'],
  body: `
<section class="page"><div class="w"><h1>Privacy</h1><p class="lead">What GateCape keeps about you and what it cannot see, feature by feature.</p><p class="dated">Last changed: ${PRIVACY_CHANGED}</p><p class="dated">The site speaks other languages too. For Privacy this English text is the one that counts.</p></div></section>
${doc(PRIVACY)}`,
});

const SUPPORT: [string, string][] = [
  ['Find an answer', `<p><a href="/help/">Help</a> has the install steps for every system and the <a href="/help/#questions">common questions</a>: adding a device, notifications on an iPhone, a lost phone, deleting your account.</p>`],
  ['Write to us', `<p>${ASK} The GateCape team answers there. The account that answers carries the official mark.</p>
<p>It helps to say which device and browser you use and which version of GateCape: Settings shows it.</p>`],
  ...(site.OPEN ? [['Bugs and ideas', `<p>Found a bug or miss something? Tell us in the <a href="${site.DISCUSSIONS_URL}">Discussions</a> of the open source project. They are public, so leave out anything private.</p>`] as [string, string]] : []),
  ['A security problem', `<p>Please do not describe it in public. Write to support as above, and say what you found, how to repeat it and which version you used.</p>`],
  ['Report a person, a business or a listing', `<p>Open the profile, the business page or the listing in GateCape and press <b>Report</b>. Moderators see what you choose to send, the public details of what you reported and your reasons, never who reported.${PRIVACY_READY ? ` <a href="${PRIVACY_PATH}#reports-and-moderation">What happens with a report</a>.` : ''}</p>`],
  ['Your data', `<p>${PRIVACY_READY ? `What GateCape keeps and how to delete it is on the <a href="${PRIVACY_PATH}">Privacy</a> page.` : 'What our server knows is told in the <a href="/specification/#server">Specification</a>. You can delete your account in Settings.'} Questions about your own data go to support too.</p>`],
];

export const supportPage = (): Page => ({
  path: SUPPORT_PATH, title: 'GateCape support: how to reach us', description: 'How to get help with GateCape: answers to common questions, the support chat inside the app, where to report a bug, a security problem or a person.',
  body: `
<section class="page"><div class="w"><h1>Support</h1><p class="lead">Where to find an answer, and how to reach us when there is none.</p><p class="acts"><a class="btn" href="/help/">Open Help</a><a class="btn line" href="${site.APP_OPEN_URL}">Open GateCape</a></p></div></section>
${doc(SUPPORT)}`,
});

/** The last row of the footer: the two links, before the copyright line. */
export const legalLinks = () => `${PRIVACY_READY ? `<a href="${PRIVACY_PATH}">Privacy</a>` : ''}<a href="${SUPPORT_PATH}">Support</a>`;
