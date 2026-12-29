// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How to install and use GateCape in a terminal (apps/terminal) on Linux, macOS and FreeBSD: a part of the one
 * documentation page, gatecape.com/help/#terminal (help.ts). Up to 1.227 it was a page at /terminal/, which leads there
 * now; the installer and version.json stay at /terminal/. The manual, the installer and version.json appear only when apps/terminal/release.json names a published version with
 * its sums. Up to 1.1.0 all this was at /linux/: installed programs ask there, so the two files stay there as well.
 * Every command here must work as written; `capetown help` and apps/terminal/README.md say the same.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as site from '../src/lib/site';

const file = (p: string) => readFileSync(fileURLToPath(new URL(`../../terminal/${p}`, import.meta.url)), 'utf8');
const release = JSON.parse(file('release.json')) as { version: string; sha256: Record<string, string> };
const FILES = ['linux-x64', 'linux-arm64', 'macos-x64', 'macos-arm64', 'freebsd'];
export const TERMINAL = /^\d+\.\d+\.\d+$/.test(release.version) && FILES.every((f) => /^[0-9a-f]{64}$/.test(release.sha256[f] ?? ''));
/** Where the installer and version.json are, and where the manual was. */
export const TERMINAL_PATH = '/terminal/';
/** Where the manual is. Its parts have ids that begin with `terminal-`. */
export const TERMINAL_HELP = '/help/#terminal';
export const terminalCommands = {
  linux: 'curl -fsSL https://gatecape.com/terminal/install.sh | sh',
  freebsd: 'pkg install node26\nfetch -qo - https://gatecape.com/terminal/install.sh | sh',
};
export const terminalVersion = () => JSON.stringify({ version: release.version });
export const terminalInstaller = () => {
  let t = file('install.sh').replace('%VERSION%', release.version);
  for (const f of FILES) t = t.replace(`%${f.toUpperCase().replace('-', '_')}%`, release.sha256[f]);
  if (/%[A-Z0-9_]+%/.test(t)) throw new Error('install.sh has a place that was not filled in');
  return t;
};

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sh = (t: string) => `<pre tabindex="0"><code>${esc(t)}</code></pre>`;
const table = (rows: [string, string][]) => `<table>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</table>`;
const k = (...keys: string[]) => keys.map((x) => `<kbd>${x}</kbd>`).join(' ');

/**
 * Pictures of the running program (info/terminal/, made with tools/terminal-shots): twice the size they are shown in,
 * and a press opens them alone, because a phone shows them small.
 */
export const TERMINAL_SHOTS = ['link', 'full', 'select', 'reply', 'file', 'search', 'line', 'line-files', 'send', 'chats'] as const;
type Shot = (typeof TERMINAL_SHOTS)[number];
const shot = (name: Shot, alt: string, says: string) => {
  // The size of a WebP picture with a VP8 frame stands in its header.
  const b = readFileSync(fileURLToPath(new URL(`./terminal/${name}.webp`, import.meta.url)));
  if (b.toString('latin1', 12, 16) !== 'VP8 ') throw new Error(`terminal/${name}.webp is not a plain WebP picture`);
  const w = b.readUInt16LE(26) & 0x3fff, h = b.readUInt16LE(28) & 0x3fff;
  return `<figure class="term"><a href="/terminal/${name}.webp" style="max-width:${Math.round(w / 2)}px"><img src="/terminal/${name}.webp" width="${w}" height="${h}" alt="${alt}" loading="lazy"></a><figcaption>${says}</figcaption></figure>`;
};

const PARTS: [title: string, html: string][] = [
  ['Install', `<p>On Linux and macOS:</p>
${sh(terminalCommands.linux)}
<p>On FreeBSD, with Node.js from its packages, which you install once as root:</p>
${sh(terminalCommands.freebsd)}
<p>The installer gets one file, checks it, and puts the program <code>capetown</code> into <code>~/.local/bin</code>. For root it goes to <code>/usr/local/bin</code>. On Linux and macOS it downloads about 50 MB and takes about 160 MB on the disk, on FreeBSD 2 MB and 5 MB. On macOS and FreeBSD the parts of the program are in <code>~/.local/lib/capetown</code>. Nothing else on your computer is changed. If you like to read a script before you run it, <a href="/terminal/install.sh">here it is</a>.</p>
${table([
    ['Linux', 'A 64-bit computer (Intel, AMD or ARM) and glibc 2.28 or newer, for example Debian 10, Ubuntu 20.04 or Fedora 29. Alpine Linux does not work. On a very small system a library can be missing; the installer then tells you which one'],
    ['macOS', 'macOS 13.5 or newer, on a Mac with an Apple chip or an Intel one'],
    ['FreeBSD', 'FreeBSD 14 or newer on amd64 or arm64, with Node.js 24 or newer'],
  ])}`],
  ['Link your account', `<p>You need GateCape on another device already, one with a camera. If you have no account yet, <a href="${site.APP_OPEN_URL}">open GateCape</a> on your phone first and sign in there.</p>
<ol><li>Run <code>capetown</code>. It shows a QR code.</li><li>On your phone open <b>Settings, Devices, Scan QR code</b> and point the camera at it.</li><li>Approve the new device there. Choose whether your old messages should come along.</li><li>The terminal shows whose account it joined and asks if that is you. Answer <code>y</code>.</li></ol>
${shot('link', 'The QR code in a terminal window, and below it the way to Settings, Devices, Scan QR code', 'What <code>capetown link</code> shows. The code is good for a short time; when it runs out, a new one appears by itself.')}
<p>There is no password to type, and this also works on a server over SSH: the code is made of letters, so it appears in your own window. If it looks torn, make the window larger or the letters smaller.</p>
<p>To tell your devices apart, give this one a name: <code>capetown link --name "Office server"</code>.</p>`],
  ['Two ways to use it', `<p>After linking, the same program works in two ways. Both use the same account and the same chats, so you can change between them at any time.</p>
<table class="wide"><tr><th scope="col"></th><th scope="col">Full screen</th><th scope="col">Plain lines</th></tr>
<tr><th scope="row">Start</th><td><code>capetown</code></td><td><code>capetown --line</code></td></tr>
<tr><th scope="row">Looks like</th><td>A messenger: chats on the left, the conversation on the right</td><td>A conversation that runs down the terminal, line by line</td></tr>
<tr><th scope="row">Good for</th><td>Everyday use: reading, replying, reactions, files, new chats and groups</td><td>One chat beside your work, a small window, a slow connection, a session you want to scroll back in</td></tr>
<tr><th scope="row">After you quit</th><td>The terminal looks as before, nothing of the chats stays in it</td><td>What was printed stays in the terminal’s history</td></tr></table>
<p>Scripts need neither of them: there are <a href="#terminal-send-from-scripts">commands</a> that do one thing and end.</p>`],
  ['Full screen', `${sh('capetown')}
${shot('full', 'A terminal window: a list of chats on the left, the group Weekend hike on the right, and a message being typed', 'The group Weekend hike is open. Office has one new message.')}
<ul><li><b>The list</b> shows the newest chat first, with the time and the last message. <code>&amp;</code> stands before a group and <code>#</code> before a channel. The number is how many messages are new.</li>
<li><b>The chat</b> shows who wrote and when. Beside your own messages, <code>✓</code> means sent, <code>✓✓</code> read, and <code>…</code> that it still waits for the connection.</li>
<li><b>The last row</b> always says which keys work right now, or what just happened, for example where a file was saved.</li></ul>
<p><b>Open a chat.</b> Go through the list with ${k('↑', '↓')} and press ${k('Enter')}, or press ${k('/')}, type a part of the name and press ${k('Enter')}. Then type, and send with ${k('Enter')}. What you began to type stays with its chat when you go to another one, until you quit.</p>
<p><b>Reply, react, edit, delete.</b> With an empty message field, press ${k('↑')} until the message you mean is marked. The last row shows what you can do with it.</p>
${shot('select', 'The message Me too, who brings the coffee, is marked, and the last row lists reply, save, edit, delete, react and copy', 'A message is chosen. One letter says what to do with it.')}
${shot('reply', 'Above the message field stands Reply to Nia, and the answer is being typed', 'After <b>r</b> the message you answer stands above the field. <b>Esc</b> takes it away again.')}
<p>${k('d')} asks whether to delete for everyone or only on your devices. ${k('+')} offers a row of emoji with numbers. ${k('y')} copies the text, if your terminal allows that.</p>
<p><b>Send a file.</b> Press ${k('Ctrl+O')} and type its path, or drag the file into the window. What stands in the message field goes along as the caption.</p>
${shot('file', 'The last row asks for the path of the file to send', 'Sending a file. The chat above also holds one, which <b>↑</b> and <b>s</b> save to your computer.')}
<p><b>Search.</b> ${k('Ctrl+F')} searches the open chat and goes to the newest message that fits.</p>
${shot('search', 'The message with the file route.pdf is marked, and the last row says that two messages were found', 'A search for “route”.')}
<p><b>Write to somebody new.</b> Press ${k('Ctrl+N')} and type a <code>@username</code> or an email address. Several of them, with spaces between, make a group, and you are asked for its name. When somebody new writes to you, the chat asks whether you accept, decline or block, and until you accept they do not learn that you have read anything.</p>
<p>In a window with fewer than 72 columns you see either the list or the chat, and ${k('Tab')} changes between them.</p>`],
  ['The keys', `<p>All keys of the full screen. <kbd>?</kbd> in the list of chats shows them too.</p>
${table([
    [k('↑', '↓') + ' ' + k('Enter'), 'Choose a chat and open it'],
    [k('/'), 'In the list: find a chat'],
    [k('Tab'), 'Between the chats and the message field'],
    [k('Enter'), 'Send'],
    [`${k('Alt+Enter')} or ${k('Ctrl+J')}`, 'New line'],
    [k('PgUp', 'PgDn'), 'Scroll the chat'],
    [`${k('↑')} in an empty field`, `Choose a message. Then ${k('r')} replies, ${k('s')} saves its file, ${k('e')} edits, ${k('d')} deletes, ${k('+')} reacts, ${k('y')} copies the text`],
    [k('Ctrl+O'), 'Send a file'],
    [k('Ctrl+N'), 'New chat or group'],
    [k('Ctrl+F'), 'Search this chat'],
    [k('Ctrl+L'), 'Draw the screen again, if something else wrote into it'],
    [k('Esc'), 'Back'],
    [k('Ctrl+C'), 'Quit'],
  ])}
<p>Saved files go to your downloads folder. A new message rings the terminal’s bell.</p>
<p>In the Terminal of macOS, use ${k('Ctrl+J')} for a new line, and ${k('Shift+Fn+↑')} and ${k('Shift+Fn+↓')} to scroll the chat, because Terminal keeps the keys without Shift for itself.</p>`],
  ['Plain lines', `${sh(`capetown --line          # shows your chats
capetown --line @leo     # opens this one at once`)}
${shot('line', 'Plain lines: the list of chats, the chat with Amara, a message sent and two new ones, one of them from another chat', 'The chat with Amara is chosen. The message from Tomas belongs to another chat, so its name stands in brackets.')}
<p>New messages are printed one after another, and what you type goes to the chat named before the <code>&gt;</code> when you press Enter. That chat stays the same until you choose another, also when somebody else writes to you.</p>
${table([
    ['<code>/chats</code>', 'Your chats, with numbers'],
    ['<code>/to 2</code> or <code>/to leo</code>', 'Write to this chat'],
    ['<code>/read 50</code>', 'The last messages of this chat'],
    ['<code>/file ~/photo.jpg</code>', 'Send a file'],
    ['<code>/save</code>', 'Save the newest file of this chat'],
    ['<code>/help</code>', 'All commands'],
    ['<code>/quit</code>', 'End'],
  ])}
${shot('line-files', 'Plain lines: a file is sent to Leo, then the chat with Amara is opened and her file is saved', 'Sending a file to Leo, then saving the one from Amara.')}
<p>A line that begins with <code>//</code> is sent with one <code>/</code>, so you can also write “/chats” to somebody. A name after <code>/to</code> may be a part of it; if several chats fit, nothing is chosen and they are listed.</p>
<p>A chat counts as read when you press Enter in it, not when a message is printed. Several pasted lines are one message, and it goes out when you press Enter. What was printed stays in the history of your terminal, also messages that are deleted or disappear later. Replies, reactions, editing and new chats are in the full screen only.</p>`],
  ['Send from scripts', `<p>Once the computer is linked, a script can send messages and files to your chats:</p>
${sh(`capetown send @leo "The backup is done"
capetown send "Family" --file photo.jpg "Look at this"
df -h | capetown send saved -
journalctl -u nginx -n 200 | capetown send @leo --file - --as nginx.log`)}
${shot('send', 'Three send commands, the exit code 0, and the latest messages of the chat with Leo', 'A text, the output of another command, and a file. A command that worked says nothing; <code>read</code> shows what arrived.')}
<p>The first word after <code>send</code> says where: a <code>@username</code> you have a chat with, the exact title of a group, <code>saved</code> for your Saved Messages, or the id of a chat from <code>capetown chats</code>. GateCape remembers which chat a name meant the first time, and refuses if it later means another one. In scripts the id is the safest choice, because it never changes. A script cannot start a new chat with somebody; do that in the messenger first.</p>
<p>From cron, write the full path, because cron does not know your <code>PATH</code>:</p>
${sh(`15 3 * * *  /usr/local/bin/backup.sh || $HOME/.local/bin/capetown send saved "Backup failed on $(hostname)"`)}
<p>Or tell yourself when something long has ended:</p>
${sh(`make -j8; capetown send saved "Build ended with code $?"`)}
<p>The command waits until the message has reached the server. If it cannot be reached, the message is taken back and the command says so with its exit code, so nothing goes out hours later by surprise. If the connection breaks just while sending, nobody can say whether the message arrived, and the command tells you that.</p>
${table([['<code>0</code>', 'Done'], ['<code>1</code>', 'Failed, the reason is printed'], ['<code>2</code>', 'The command was written wrongly'], ['<code>3</code>', 'This computer is not linked'], ['<code>75</code>', 'No connection, try again later']])}`],
  ['Other commands', `${shot('chats', 'The commands chats and status with their answers', 'The first column of <code>chats</code> is the id for scripts, then come the new messages and the name.')}
${table([
    ['<code>capetown chats</code>', 'Lists your chats with their ids'],
    ['<code>capetown read &lt;chat&gt; -n 50</code>', 'Prints the latest messages. Nothing is marked as read'],
    ['<code>capetown status</code>', 'The account and the number of unread messages'],
    ['<code>capetown passphrase</code>', 'Locks the chats on this computer, or unlocks them'],
    ['<code>capetown logout</code>', 'Signs out and deletes the chats and keys here'],
    ['<code>capetown help</code>', 'All commands and settings'],
  ])}
<p>With <code>--json</code>, <code>chats</code>, <code>read</code> and <code>status</code> print JSON for other programs.</p>`],
  ['Keep it safe', `<p>The terminal is a full device of your account, with keys of its own. Messages are encrypted and decrypted on your computer, with the same code as in the GateCape app.</p>
<ul><li>Chats and keys are kept encrypted in <code>~/.local/share/capetown</code>. Without a passphrase the key lies next to them, readable only by your user. Whoever can read your files, root included, can then read your chats.</li>
<li><code>capetown passphrase</code> changes that: GateCape asks for it at every start. If you forget it, the chats on this computer are lost, and you link it again. Scripts can take the passphrase from a file named in <code>CAPETOWN_PASSPHRASE_FILE</code>, which must be protected just as well.</li>
<li><b>On a server, use a separate account.</b> A linked server can read all chats of the account and write in its name, not only the chat your script uses. Make a second account for it and give it only the chats it needs.</li>
<li>Do not copy this folder to another computer, and do not bring it back from a backup or a snapshot. Two copies would use the same keys twice, which weakens the encryption. Link the computer again instead. On a Mac, GateCape tells Time Machine to leave the folder out.</li>
<li>While GateCape is open, commands of the same user work without the passphrase.</li>
<li>Other users of the computer can see the words of a running command. Send anything private through the pipe.</li>
<li>To shut a computer out, remove it on your phone under Settings, Devices. It deletes its chats the next time GateCape runs there.</li></ul>`],
  ['When something is wrong', `${table([
    ['The QR code looks torn or does not fit', 'Make the window larger or the letters smaller, then run <code>capetown link</code> again'],
    ['“This computer is not linked to an account”', 'Run <code>capetown link</code>. If it was linked before, somebody removed this device under Settings, Devices, or you signed out'],
    ['“GateCape is already running with this account”', 'It is open in another terminal of the same user, perhaps in <code>tmux</code> or <code>screen</code>. Close it there, or use the commands, which work beside it'],
    ['“Offline” in the last row', 'What you write waits and goes out when the connection is back'],
    ['“capetown: command not found”', 'The installer named the folder. Add it to your <code>PATH</code>, or start the program with its full path'],
    ['No colours wanted', 'Start it with <code>NO_COLOR=1 capetown</code>'],
  ])}`],
  ['What it does not do', `<ul><li>Calls, games, stories, stickers and view-once messages are named in the chat, and you open them in the app. Voice and video messages can be saved as files.</li>
<li>You cannot create an account in the terminal, and a device without another one to approve it cannot join.</li>
<li>While it is open, your contacts see you online.</li>
<li>Only one GateCape per user can be open at a time. Commands such as <code>send</code> work beside it.</li></ul>`],
  ['Update and remove', `<p>GateCape looks once a day whether there is a newer version and tells you. It asks this website for that and sends nothing about you or your account. <code>CAPETOWN_NO_UPDATE_CHECK=1</code> switches it off. To update, run the install command again. Your chats stay.</p>
<p>To remove it, sign out and delete the program:</p>
${sh(`capetown logout
rm -r "$(command -v capetown)" ~/.local/lib/capetown`)}
<p>On Linux there is no second folder, and <code>rm</code> says so. For root it is <code>/usr/local/lib/capetown</code>.</p>`],
  ['Your own server', `<p>If you <a href="/self-hosted-messenger/">run GateCape yourself</a>, name your server when you link:</p>
${sh('capetown link --server https://api.example.com')}
<p>The program is part of the <a href="${site.SOURCE_URL}">open source code</a>, in <code>apps/terminal</code>. The published files and their SHA-256 sums are in the <a href="${site.SOURCE_URL}/releases/tag/linux">releases</a>. This manual describes version ${release.version}.</p>`],
];

const id = (h: string) => `terminal-${h.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
/** The parts of the manual, for the list of contents of the documentation page. */
export const terminalParts = (): { id: string; title: string }[] => PARTS.map(([h]) => ({ id: id(h), title: h }));
export const terminalSection = () => `<h2 id="terminal">GateCape in the terminal</h2>
<p>Your chats and groups with the keyboard only, on Linux, macOS and FreeBSD, on your own computer or over SSH. Use it as a full screen or as plain lines, and let your scripts write to you, all end-to-end encrypted.</p>
${PARTS.map(([h, html]) => `<h3 id="${id(h)}">${h}</h3>\n${html}`).join('\n')}`;
