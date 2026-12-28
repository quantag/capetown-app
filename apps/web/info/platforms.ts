// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The systems GateCape runs on, as the tabs of "Install" on the one documentation page, gatecape.com/help/ (help.ts).
 * The steps come from src/lib/guides.ts, the same ones as in the app's Help; what stands here besides them is what
 * people ask next on that system. Up to 1.227 every system had a page of its own (`old`): those addresses lead here.
 * The program for the terminal has a manual of its own further down that page (terminal.ts).
 */
import * as guides from '../src/lib/guides';
import * as site from '../src/lib/site';
import { TERMINAL, TERMINAL_HELP, terminalCommands } from './terminal';

const HOST = new URL(site.APP_URL).host;
const rich = (t: string) => t.replace(/\{site\}/g, HOST).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const icon = (d: string) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const steps = (w: guides.Way) => `<h3>${w.browser}</h3><ol>${w.steps.map((s) => `<li>${rich(s)}</li>`).join('')}</ol>`;
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

export const HELP_PATH = '/help/';
/** Where "install" and "all platforms" lead. /platforms/ was a page of its own. */
export const PLATFORMS_PATH = `${HELP_PATH}#install`;
/** `id` names the tab (the same ids as guides.GUIDES where there is a guide), `at` its place on the page: /help/#windows. */
export interface Platform { id: string; at: string; path: string; name: string; text: string; icon: string; old?: string; html: string }
interface Manual { id: keyof typeof guides.GUIDES; at: string; old: string; name: string; text: string; icon: string; lead: string; notify: string; good: string[] }

const MANUALS: Manual[] = [
  {
    id: 'windows', at: 'windows', old: '/windows/', name: 'Windows', text: 'From Chrome, Edge or Firefox, with an icon in the Start menu.',
    icon: icon('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>'),
    lead: 'Your browser turns GateCape into an app with its own window and an icon in the Start menu. There is nothing to download, and it takes less than a minute.',
    notify: `<p>In GateCape open <b>Settings, Notifications and Sounds</b> and press <b>Enable notifications</b>. If the browser asks, choose <b>Allow</b>. If nothing appears later, look in Windows under <b>Settings, System, Notifications</b> whether your browser or GateCape is switched on there, and whether Do not disturb is off.</p>`,
    good: ['The installed app uses the same account, chats and keys as the browser you installed it from.', 'To keep GateCape on the taskbar, right-click its icon there and choose <b>Pin to taskbar</b>.', 'If your browser cannot install apps, GateCape works the same way in a tab.', 'On a Chromebook, follow the steps for Chrome.'],
  },
  {
    id: 'mac', at: 'mac', old: '/mac/', name: 'macOS', text: 'From Safari, Chrome or Edge, with an icon in the Dock.',
    icon: icon('<rect x="5" y="5" width="14" height="10" rx="1.500"/><path d="M2.500 19h19l-2-4h-15z"/>'),
    lead: 'Put GateCape in the Dock from Safari, or install it from Chrome or Edge. It opens in its own window.',
    notify: `<p>In the installed app open <b>Settings, Notifications and Sounds</b> and press <b>Enable notifications</b>. If macOS asks, choose <b>Allow</b>. You can change this later in <b>System Settings, Notifications</b>, where GateCape has its own line.</p>`,
    good: ['An app made by Safari keeps its own data, apart from Safari. So it can ask you to log in once more.', 'An app made by Chrome or Edge uses the account and chats of that browser.', 'Add to Dock needs macOS Sonoma 14 or newer. On an older Mac use Chrome or Edge.', ...(TERMINAL ? [`If you like the keyboard, there is also a <a href="${TERMINAL_HELP}">program for the terminal</a>.`] : [])],
  },
  {
    id: 'ios', at: 'iphone', old: '/iphone/', name: 'iPhone and iPad', text: 'Added to the Home Screen from Safari or Chrome.',
    icon: icon('<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M10.500 5h3"/>'),
    lead: 'Add GateCape to your Home Screen. It then opens full screen like any other app, and it can notify you about messages and calls.',
    notify: `<p>On an iPhone and iPad they work only in the installed app, not in a browser tab. Open GateCape from its icon, go to <b>Settings, Notifications and Sounds</b> and tap <b>Enable notifications</b>, then <b>Allow</b>. If you use several accounts, do this in each of them.</p>`,
    good: ['You need iOS or iPadOS 16.4 or newer.', 'Log in from the icon, not in the browser: the installed app keeps its own chats and keys.', '<b>Removing the icon deletes the chats and keys in it.</b> Have GateCape on a second device before you do that, or your old messages are gone.', 'GateCape is not in the App Store. These steps are the way to install it.'],
  },
  {
    id: 'android', at: 'android', old: '/android/', name: 'Android', text: 'From Chrome or another browser, in the list of your apps.',
    icon: icon('<rect x="6" y="2.500" width="12" height="19" rx="2.500"/><path d="M11 18.500h2"/>'),
    lead: 'Install GateCape from Chrome. It appears on your home screen and in the list of apps, and other apps can share photos and files to it.',
    notify: `<p>In GateCape open <b>Settings, Notifications and Sounds</b> and tap <b>Enable notifications</b>, then <b>Allow</b>. If they come late or not at all, open the phone’s Settings, Apps, and look at GateCape and your browser: notifications must be allowed, and the battery setting should not restrict them.</p>`,
    good: ['The installed app uses the same account, chats and keys as the browser you installed it from. Clearing that browser’s data can delete them.', 'In the Share menu of your photos and other apps, choose GateCape to send something straight to a chat.', 'Samsung Internet, Edge and Firefox can add GateCape too. Look in their menu for a similar item.', 'GateCape is not in Google Play. These steps are the way to install it.'],
  },
];
const way = (w: guides.Way) => `<div>${steps(w)}</div>`;
const windowsProgram = () => (site.WINDOWS_APP_URL ? `<h3>${guides.WINDOWS_WAYS.program.title}</h3><p>${guides.WINDOWS_WAYS.program.text}</p><p><a class="btn dark" href="${site.WINDOWS_APP_URL}">${site.WINDOWS_APP_BUTTON}</a></p>` : '');
const manual = (m: Manual): Platform => {
  const g = guides.GUIDES[m.id];
  return {
    id: m.id, at: m.at, path: `${HELP_PATH}#${m.at}`, name: m.name, text: m.text, icon: m.icon, old: m.old,
    html: `<p>${m.lead}</p><div class="ways">${g.ways.map(way).join('')}</div>${m.id === 'windows' ? windowsProgram() : ''}
<h3>Notifications</h3>${m.notify}
<h3>Good to know</h3>${list(m.good)}
<h3>Update and remove</h3><p>${rich(guides.INSTALL_ALWAYS)}</p><p>${rich(g.remove)}</p>`,
  };
};

const sh = (t: string) => `<pre tabindex="0"><code>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre>`;
const chromeLinux: guides.Way = { browser: 'Chrome, Chromium or Edge', steps: [
  'Open **{site}**.',
  'Click the **Install** icon at the right end of the address bar. If it is not there, open the **⋮** menu and choose **Cast, save, and share**, then **Install page as app…** In Edge it is the **…** menu, **More tools**, **Apps**.',
  'Click **Install**. GateCape appears among your programs.',
] };
const inTerminal = (command: string, more: string) => (TERMINAL ? `<h3>In the terminal</h3><p>A program for the keyboard only, also over SSH, which lets your scripts send messages too. ${more}</p>${sh(command)}<p>How to link it to your account and use it: <a href="${TERMINAL_HELP}">GateCape in the terminal</a>.</p>` : '');
const linux = (): Platform => ({
  id: 'linux', at: 'linux', path: `${HELP_PATH}#linux`, name: 'Linux', text: 'A window from Chrome, or a program for the terminal, also over SSH.',
  icon: icon('<rect x="3" y="4.500" width="18" height="15" rx="2"/><path d="M7 9.500l3 2.500-3 2.500M12.500 15h4"/>'),
  html: `<p>On a desktop GateCape runs in the browser, with calls, games and everything else. Chrome, Chromium and Edge give it a window and an icon of its own.</p>
<div class="ways">${way(chromeLinux)}</div>
${inTerminal(terminalCommands.linux, 'It needs a 64-bit computer (Intel, AMD or ARM) and glibc 2.28 or newer.')}
<h3>Notifications</h3><p>In GateCape open <b>Settings, Notifications and Sounds</b> and press <b>Enable notifications</b>. If the browser asks, choose <b>Allow</b>.</p>
<h3>Good to know</h3>${list(['The installed app uses the same account, chats and keys as the browser you installed it from.', 'In Firefox GateCape works in a tab.', 'The program for the terminal is a device of its own in your account, with its own keys.'])}
<h3>Update and remove</h3><p>${rich(guides.INSTALL_ALWAYS)}</p><p>To remove the window, open GateCape, open the <b>⋮</b> menu in its title bar and choose <b>Uninstall GateCape</b>.</p>`,
});
/** Only what was run: the terminal program is tested on FreeBSD 14 and 15 with every release; no browser on FreeBSD was tried. */
const freebsd = (): Platform => ({
  id: 'freebsd', at: 'freebsd', path: `${HELP_PATH}#freebsd`, name: 'FreeBSD', text: 'A program for the terminal, also over SSH and for scripts.',
  icon: icon('<circle cx="12" cy="13" r="7.500"/><path d="M5.500 9.500C4 8 3.500 5.500 4 4c1.500-.500 3.500 0 5 1.500M18.500 9.500C20 8 20.500 5.500 20 4c-1.500-.500-3.500 0-5 1.500"/>'),
  html: `<p>On FreeBSD GateCape is a program for the terminal: your chats and groups with the keyboard only, on your own computer or over SSH, and one command that lets scripts write to you.</p>
${inTerminal(terminalCommands.freebsd, 'It needs FreeBSD 14 or newer on amd64 or arm64, and Node.js from the packages, which you install once as root.')}
<h3>In a browser</h3><p>GateCape is a web app, so a current Firefox or Chromium from the packages should open it in a tab at <a href="${site.APP_OPEN_URL}">${HOST}</a>. We have not tested a browser on FreeBSD yet, calls in particular. The program for the terminal is tested on FreeBSD 14 and 15, on amd64.</p>
<h3>Good to know</h3>${list(['The program is a device of its own in your account, with its own keys. You link it with a QR code from GateCape on a phone.', 'It has chats, groups and files. Calls, games and stories are named in the chat and open in the app on another device.', 'To update, run the install command again. Your chats stay.'])}`,
});

/** All systems in the order they are shown. */
const M = MANUALS.map(manual);
export const PLATFORMS: Platform[] = [M[0], M[1], linux(), freebsd(), M[2], M[3]];

/** The systems as cards that lead to their steps: on the messenger's page. */
export const platformCards = () => `<ul class="plats">${PLATFORMS.map((p) => `<li><a href="${p.path}">${p.icon}<b>${p.name}</b><span>${p.text}</span></a></li>`).join('')}</ul>`;

const SECOND = `<p><b>New to GateCape?</b> Log in, and you can start.</p>
<p><b>Already on another device?</b> Then bring your chats along:</p>
<ol><li>Log in here with the same account. If GateCape asks, choose <b>Link to my other device</b>. It shows a code.</li><li>Open GateCape on the other device. It asks about the new sign-in by itself. Type the code there, or scan the QR code.</li><li>Leave <b>Also copy my old messages</b> ticked if you want them here, and press <b>Approve</b>.</li></ol>
<p>Keep GateCape open on both until the chats have arrived. From then on each device works by itself, also when the other one is switched off.</p>`;

/** "Install" of the documentation page: a tab for every system, then what is the same on all of them. */
export const installSection = () => `<section class="snow doc" id="install"><div class="w">
<h2>${guides.INSTALL_TITLE}</h2><p class="sub">${guides.INSTALL_INTRO} One account works on all your devices.</p>
<div class="tabs">
${PLATFORMS.map((p, i) => `<input type="radio" name="os" id="os-${p.id}"${i ? '' : ' checked'}><label for="os-${p.id}" id="${p.at}">${p.name}</label>`).join('')}
${PLATFORMS.map((p) => `<div class="panel manual p-${p.id}">${p.html}</div>`).join('\n')}
</div>
<div class="manual platnote" id="your-account-and-chats"><h2>Your account and chats</h2>${SECOND}
<p>GateCape also works in a tab of any current browser, with nothing to install: open <a href="${site.APP_OPEN_URL}">${HOST}</a>. On a Chromebook, follow the steps for Chrome under Windows.</p></div>
</div></section>`;

/** Addresses of the pages that became parts of the documentation page, and where each leads now. */
export const MOVED_PLATFORMS: { from: string; at: string }[] = [{ from: '/platforms/', at: 'install' }, ...MANUALS.map((m) => ({ from: m.old, at: m.at }))];
