// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * gatecape.com/help/: how GateCape is used, on one page (the owner's wish, 2026-12-28): install on every system, common
 * questions, the manual of the terminal program, how to report a security problem. The technical description is
 * /specification/ (spec.ts). Before that these were pages of their own (/security/, /platforms/, /windows/ ...,
 * /terminal/); MOVED says where each of those addresses leads now, and the build writes a forwarding page for each.
 */
import { SPEC_PATH } from './spec';
import * as site from '../src/lib/site';
import { TERMINAL, TERMINAL_HELP, TERMINAL_PATH, terminalParts, terminalSection } from './terminal';
import { HELP_PATH, MOVED_PLATFORMS, PLATFORMS, installSection } from './platforms';

/**
 * An address that was a page. `at` is the part of the documentation it became. `pre`: the old page had parts of its
 * own; a link to one of them (/security/#server) goes to the part named `pre` + that name.
 */
export interface Moved { from: string; /** The page it leads to, when that is not Help. */ to?: string; at: string; pre?: string }
export const MOVED: Moved[] = [
  { from: '/security/', to: SPEC_PATH, at: 'technical', pre: '' },
  ...MOVED_PLATFORMS,
  ...(TERMINAL ? [{ from: TERMINAL_PATH, at: 'terminal', pre: 'terminal-' }, { from: '/linux/', at: 'terminal', pre: 'terminal-' }] : []),
];

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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

/** The technical description is a page of its own (spec.ts, the owner's wish of 2026-12-29). What stays here leads there. */
const specifications = () => `<h2 id="specifications">Specification</h2>
<p>What GateCape is and how it is built stands on a page of its own: the protocols, how each part is encrypted, what our server knows and what is not covered. <a href="${SPEC_PATH}">Read the specification</a>.</p>
<h2 id="report">Report a security problem</h2>
<p>Please do not describe it in public. In GateCape open Settings, Help, and press <b>Contact support</b>. That chat is end-to-end encrypted like any other. Say what you found, how to repeat it and which version you used.</p>`;

/** The parts of the page, for the line under its heading and for the list beside the long text. */
const JUMP: [string, string][] = [['install', 'Install'], ['questions', 'Common questions'], ...(TERMINAL ? [['terminal', 'Terminal'] as [string, string]] : []), ['specifications', 'Specification'], ['report', 'Report a problem']];
const toc = () => [
  ...(TERMINAL ? [`<a href="#terminal"><b>In the terminal</b></a>`, ...terminalParts().map((p) => `<a href="#${p.id}">${p.title}</a>`)] : []),
  `<a href="#specifications"><b>Specification</b></a>`, `<a href="#report"><b>Report a problem</b></a>`,
].join('');

export const helpPage = (cta: string) => ({
  path: HELP_PATH, title: 'GateCape help: install, devices, questions, terminal',
  description: 'How to use GateCape: install it on Windows, macOS, Linux, FreeBSD, iPhone and Android, answers to common questions, and the program for the terminal.',
  keywords: ['GateCape help', 'install GateCape', 'messenger for Windows', 'messenger for Mac', 'messenger for Linux', 'FreeBSD messenger', 'messenger for iPhone', 'messenger for Android', 'terminal messenger', 'send message from script'],
  ld: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) },
  body: `
<section class="page"><div class="w"><h1>Help</h1><p class="lead">How to install GateCape on ${PLATFORMS.length} systems, answers to common questions, and the program for the terminal. How it is built stands in the <a href="${SPEC_PATH}">specification</a>.</p>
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
<html lang="en" data-moved="${m.to ?? HELP_PATH}" data-at="${m.at}"${m.pre === undefined ? '' : ` data-pre="${m.pre}"`}>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GateCape help</title>
<link rel="canonical" href="${site.INFO_URL}${m.to ?? HELP_PATH}">
<script src="/moved.js"></script>
<meta http-equiv="refresh" content="0; url=${m.to ?? HELP_PATH}#${m.at}">
<a href="${m.to ?? HELP_PATH}#${m.at}">GateCape help</a>
</html>
`;
