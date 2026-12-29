// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { lazy, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';

interface Card {
  id: string;
  name: string;
  hint: string;
  /** The inside of an SVG sign on a 24x24 grid, as in icons.tsx. */
  icon: ReactNode;
  /** The colour of its card. */
  colour: string;
  /** On the public pages, in place of the window: for a tool whose real window cannot work without an account (the Vault). An example to look around in. */
  Try?: LazyExoticComponent<ComponentType<{ onClose: () => void }>>;
}

/**
 * One app in the Tools folder. A built-in one has a View: its window is loaded when it is opened and draws its own frame,
 * as the games do. A site of its own has an href: the card is a link that opens the site in the browser. It is not shown
 * in a frame here, so nothing from outside runs inside the messenger and its Content-Security-Policy stays as it is.
 */
export type Tool = Card & ({ View: LazyExoticComponent<ComponentType<{ onClose: () => void; /** On the public pages, with no account. */ guest?: boolean }>>; href?: undefined } | { href: string; View?: undefined } | { /** Works only with an account: its window is in IN_CHATS of Tools.tsx. */ account: true; View?: undefined; href?: undefined });

/**
 * Everything in the Tools folder, in this order. A new tool is one more entry here, and one in lib/toolsSite.ts for its
 * public page. The public pages load this list too, so a View must not import the engine or anything of the chats: what
 * a tool does with chats belongs in a window of its own, named in IN_CHATS of Tools.tsx.
 */
export const TOOLS: Tool[] = [
  { id: 'calendar', name: 'Calendar', hint: 'Your scheduled calls and events', View: lazy(() => import('./Calendar')), icon: <><rect x="3.500" y="5" width="17" height="15.500" rx="2.500" /><path d="M3.500 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" /></>, colour: '#1d7d8c' },
  { id: 'contacts', name: 'Contacts', hint: 'Your address book, with import, export and QR codes', View: lazy(() => import('./ContactBook')), icon: <><rect x="4.500" y="3.500" width="15" height="17" rx="2.500" /><circle cx="12" cy="10" r="2.500" /><path d="M8 16.500c.600-2 2.100-3 4-3s3.400 1 4 3M2.500 8h2M2.500 12h2M2.500 16h2" /></>, colour: '#8a5a2b' },
  { id: 'tasks', name: 'Tasks', hint: 'Lists of things to do, with due days and reminders', View: lazy(() => import('./Tasks')), icon: <><circle cx="12" cy="12" r="8.500" /><path d="m8.300 12.300 2.600 2.600 4.900-5.300" /></>, colour: '#6a4bbf' },
  { id: 'mail', name: 'Mail', hint: 'Your own mailboxes, with IMAP, POP3 and SMTP', View: lazy(() => import('./Mail')), icon: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><path d="m3.500 7.500 8.500 6 8.500-6" /></>, colour: '#b4532a' },
  { id: 'weather', name: 'Weather', hint: 'Now, hour by hour and the days ahead', icon: <><path d="M8.500 5.500V3M4.600 7.100 2.900 5.400M3 11H1.500M12.400 7.100l1.700-1.700M5.300 13.200a4 4 0 1 1 6.900-3.700" /><path d="M8 20.500a4 4 0 0 1-.3-8 5.600 5.600 0 0 1 10.700.900A3.600 3.600 0 0 1 18 20.500z" /></>, colour: '#2f7fc9', View: lazy(() => import('./Weather')) },
  { id: 'cars', name: 'Cars', hint: 'A library of car models, and which car is in a photo', View: lazy(() => import('./Cars')), icon: <><path d="M3.500 16.500v-3.200a2 2 0 0 1 1.300-1.900l1.700-.600 1.700-3.600a2 2 0 0 1 1.800-1.200h4.500a2 2 0 0 1 1.700.900l2.400 3.700 1.300.400a2 2 0 0 1 1.400 1.900v3.600h-2M9 16.500h6M6.500 10.800h11.200" /><circle cx="7" cy="16.500" r="2" /><circle cx="17" cy="16.500" r="2" /></>, colour: '#b03a48' },
  { id: 'food', name: 'Food', hint: 'What you eat and drink, and how the day adds up', icon: <><path d="M7 3v7a2.500 2.500 0 0 0 5 0V3M9.500 3v18M17 21V3c-2 1.500-3 4-3 7.500 0 1.700 1 2.500 3 2.500" /></>, colour: '#c4622d', View: lazy(() => import('./Food')) },
  { id: 'astro', name: 'Astro', hint: 'The sky over you: planets, Moon, stars and satellites', View: lazy(() => import('./Astro')), icon: <><circle cx="12" cy="12" r="3.200" /><ellipse cx="12" cy="12" rx="9.500" ry="3.600" transform="rotate(-24 12 12)" /><path d="M18.500 4.500v2.500M17.250 5.750h2.500M5.500 17.500h.01" /></>, colour: '#3b3f8f' },
  { id: 'sheet', name: 'Spreadsheet', hint: 'Tables with sums and formulas', icon: <><rect x="3.500" y="4.500" width="17" height="15" rx="2" /><path d="M3.500 9.500h17M3.500 14.500h17M9.500 4.500v15" /></>, colour: '#2b8a57', View: lazy(() => import('./Sheet')) },
  { id: 'math', name: 'Math', hint: 'Solve equations, work with formulas, draw graphs', icon: <><path d="M4 4v16h16" /><path d="M6.500 16.500c2.800 0 3.200-10 6-10s2.700 7 6 7" /></>, colour: '#a2446c', View: lazy(() => import('./Math')) },
  { id: 'docs', name: 'Documents', hint: 'Texts with headings, tables and pictures', icon: <><path d="M6.500 3.500h7.500l4 4v12.500a.500.500 0 0 1-.500.500h-11a.500.500 0 0 1-.500-.500v-16a.500.500 0 0 1 .500-.500z" /><path d="M14 3.500v4h4M9 12h6M9 15.500h6" /></>, colour: '#2f62b8', View: lazy(() => import('./Paper')) },
  { id: 'pdf', name: 'PDFs', hint: 'Read a PDF, sign it with a finger, fill it in', icon: <><path d="M6.500 3.500h7.500l4 4v12.500a.500.500 0 0 1-.500.500h-11a.500.500 0 0 1-.500-.500v-16a.500.500 0 0 1 .500-.500z" /><path d="M14 3.500v4h4M8.500 16.500c2-1 3.500-4 3.500-6 0-1.200-1.500-1.200-1.500 0 0 2.500 2.500 5 5 5.500" /></>, colour: '#b3261e', View: lazy(() => import('./Pdf')) },
  { id: 'multiai', name: 'MultiAI', hint: 'Claude, ChatGPT, Gemini and others in one chat, answering you and each other', View: lazy(() => import('./MultiAi')), icon: <><path d="M4 5.500h10.500a2 2 0 0 1 2 2V12a2 2 0 0 1-2 2H9l-3.500 3v-3H4a2 2 0 0 1-2-2V7.500a2 2 0 0 1 2-2z" /><path d="M19.500 9.500h.500a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2h-1.500v2.500L15.500 18H12" /><path d="M6 9.800h.010M9.300 9.800h.010M12.600 9.800h.010" /></>, colour: '#4a3fb5' },
  { id: 'code', name: 'Code editor', hint: 'Code and text files, with colours for 30 languages', icon: <path d="m8.500 7-5 5 5 5M15.500 7l5 5-5 5M13.500 4.500l-3 15" />, colour: '#5b4bc4', View: lazy(() => import('./Code')) },
  { id: 'ebook', name: 'eBook', hint: 'A reader for your books: EPUB, FB2, Kindle, comics and text', icon: <><path d="M12 6.500C10.300 5.200 8 4.500 5.500 4.500H3.500v13.500h2c2.500 0 4.800.700 6.500 2 1.700-1.300 4-2 6.500-2h2V4.500h-2C16 4.500 13.700 5.200 12 6.500z" /><path d="M12 6.500V20" /></>, colour: '#8b4a3a', View: lazy(() => import('./Ebook')) },
  { id: 'photo', name: 'PhotoEdit', hint: 'Improve photos, filters, crop, and 3D from a photo', icon: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><circle cx="8.500" cy="10" r="1.700" /><path d="m4 17 5-4.500 3.500 3 3-2.500 5 4" /><path d="M17.500 2.500v3M16 4h3" /></>, colour: '#8b3fb0', View: lazy(() => import('./PhotoEdit')) },
  { id: 'convert', name: 'Convert', hint: 'Pictures, videos and sound into other formats; text into Base64 and back', View: lazy(() => import('./Convert')), icon: <><path d="M4.500 9.500a7.800 7.800 0 0 1 14-2.500M19.500 14.500a7.800 7.800 0 0 1-14 2.500" /><path d="M19 3.500V7.500h-4M5 20.500V16.500h4" /></>, colour: '#b0563a' },
  { id: 'synth', name: 'Pocket Synth', hint: 'Keys, drums and a tape for your own tunes', icon: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><path d="M3 12h18M8 12v7M12.500 12v7M17 12v7" /><circle cx="7" cy="8.500" r="1" /><circle cx="11" cy="8.500" r="1" /><path d="M15 8.500h3" /></>, colour: '#1f4fe0', View: lazy(() => import('./Synth')) },
  { id: 'tuner', name: 'Tuner', hint: 'Tune a guitar, a ukulele and other strings', View: lazy(() => import('./Tuner')), icon: <><path d="M8.500 3v6.500a3.500 3.500 0 0 0 7 0V3M12 13v8" /><path d="M4.500 6v3.500M19.500 6v3.500" /></>, colour: '#c9861a' },
  { id: 'dj', name: 'DJ', hint: 'Two decks and a mixer for your music, in time with the beat', View: lazy(() => import('./Dj')), icon: <><circle cx="9.500" cy="13" r="6.500" /><circle cx="9.500" cy="13" r="1.500" /><path d="M20 4v8.500l-3.500 4M18 4h4" /></>, colour: '#7a35c9' },
  { id: 'translate', name: 'Translator', hint: 'Six languages, on your device and without internet', View: lazy(() => import('./Translate')), icon: <><path d="M3.500 6h9M8 3.500V6M11 6c-.800 4-3.500 7-7 8.500M5.500 9c1.200 2.300 3 4 5.500 5" /><path d="M12 20.500l4.250-10 4.250 10M13.500 17h5.500" /></>, colour: '#1c63b8' },
  { id: 'money', name: 'Money', hint: 'Your Monobank cards, accounts and jars', View: lazy(() => import('./Money')), icon: <><rect x="2.500" y="6" width="19" height="13" rx="2.500" /><circle cx="12" cy="12.500" r="2.800" /><path d="M6 9.500h.01M18 15.500h.01" /></>, colour: '#1f6b52' },
  { id: 'disk', name: 'Disk', hint: 'Your files and folders, on all your devices', View: lazy(() => import('./Disk')), icon: <><rect x="3" y="13" width="18" height="6.500" rx="2" /><path d="M5.500 13 7.300 5.800A1.800 1.800 0 0 1 9 4.500h6a1.800 1.800 0 0 1 1.700 1.300L18.500 13M7 16.300h.01M10 16.300h.01" /></>, colour: '#3a78c2' },
  { id: 'market', name: 'Market', hint: 'Sell, give away and find things, by a link anybody can open', View: lazy(() => import('./Market')), icon: <><path d="M4 9.500 5.300 4.500h13.400L20 9.500" /><path d="M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0" /><path d="M5.500 12.500v7h13v-7M10 19.500v-4h4v4" /></>, colour: '#c2571a' },
  { id: 'vault', name: 'Vault', hint: 'Passwords and keys, locked with a password of your own', icon: <><rect x="3.500" y="4" width="17" height="15" rx="2.500" /><circle cx="12" cy="11.500" r="3.500" /><path d="M12 8V6.500M12 16.500V15M8.500 11.500H7M17 11.500h-1.500M6.500 19v1.500M17.500 19v1.500" /></>, colour: '#26415f', account: true, Try: lazy(() => import('./VaultTry')) },
  { id: 'vpn', name: 'VPN', hint: 'OpenVPN profiles, so that the SSH client reaches servers inside your VPN', View: lazy(() => import('./Vpn')), icon: <><path d="M12 3 4.500 6v5.500c0 4.300 3 8 7.500 9.500 4.500-1.500 7.500-5.200 7.500-9.500V6z" /><path d="M9 12.500v-2a3 3 0 0 1 6 0v2M8.500 12.500h7v4h-7z" /></>, colour: '#3b5a4a' },
  { id: 'monitor', name: 'Monitor', hint: 'Are your web sites and servers up?', View: lazy(() => import('./Monitor')), icon: <><rect x="3" y="4.500" width="18" height="12.500" rx="2.500" /><path d="M6.500 11h2.500l1.500-3 2.500 6 1.500-3h3M9 20.500h6" /></>, colour: '#1f7a55' },
  { id: 'ssh', name: 'SSH client', hint: 'Terminals on your own servers', View: lazy(() => import('./Ssh')), icon: <><rect x="3" y="4.500" width="18" height="15" rx="2.500" /><path d="M7 9.500l3 2.500-3 2.500M12.500 15h4" /></>, colour: '#37506b' },
  { id: 'db', name: 'DB', hint: 'Your PostgreSQL databases: tables, rows and statements', icon: <><ellipse cx="12" cy="6" rx="7.500" ry="3" /><path d="M4.500 6v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3V6M4.500 12v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3v-6" /></>, colour: '#336791', account: true, Try: lazy(() => import('./DbTry')) },
  { id: 'git', name: 'Git', hint: 'Repositories of GitHub on your Disk: clone, commit, push', icon: <><circle cx="7" cy="5.500" r="2.200" /><circle cx="7" cy="18.500" r="2.200" /><circle cx="17" cy="9" r="2.200" /><path d="M7 7.700v8.600M17 11.200c0 3.300-3.500 3.600-6.500 4.300-1.500.400-2.600.800-3.200 1.600" /></>, colour: '#c8502c', account: true, Try: lazy(() => import('./GitTry')) },
  { id: 'tester', name: 'Tester', hint: 'Requests to your services, with checks on every answer', View: lazy(() => import('./Tester')), icon: <><path d="M9 3.500h6M10 3.500v5.500L4.800 18a1.700 1.700 0 0 0 1.500 2.500h11.400a1.700 1.700 0 0 0 1.500-2.500L14 9V3.500" /><path d="m8.800 15.200 2.200 2.200 4.200-4.200" /></>, colour: '#6a4fb3' },
  { id: 'vr', name: 'VR chat', hint: 'Meet in a 3D room, with a headset or without', View: lazy(() => import('./VrChat')), icon: <><path d="M3 9.500A2.500 2.500 0 0 1 5.500 7h13A2.500 2.500 0 0 1 21 9.500v5a2.500 2.500 0 0 1-2.500 2.500h-3.200a2 2 0 0 1-1.700-.900l-.500-.800a1.300 1.300 0 0 0-2.200 0l-.500.800a2 2 0 0 1-1.700.900H5.500A2.500 2.500 0 0 1 3 14.500z" /><path d="M7 11.500h2M15 11.500h2" /></>, colour: '#5b4bc4' },
  { id: 'shareit', name: 'Share-IT', hint: 'Big files by a link, at share\u2011it.site', icon: <g transform="translate(2 2) scale(.37)" fill="currentColor" stroke="none"><path opacity=".6" d="M53.365 32.849A27 27 0 1 0 32.849 53.365L24.144 44.659A14.507 14.507 0 0 1 44.659 24.144Z" /><path d="M27.008 27.008a10.652 10.652 0 0 1 15.063 0l8.802 8.801a10.652 10.652 0 0 1-15.063 15.064l-8.802-8.802a10.652 10.652 0 0 1 0-15.063Z" /></g>, colour: '#2558dd', href: 'https://share-it.site/' },
];
