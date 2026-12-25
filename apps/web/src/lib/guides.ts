// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How to install CapeTown, per platform. Plain data, so the same steps are shown in Help, on the home page, and
 * are written into index.html by the build for search engines (see vite.config.ts). In a text, **words** are
 * shown bold and {site} is the address people type. Keep the words "sign in" out of these texts: the home page
 * carries them, and tests press the button of that name.
 */
import type { Platform } from './install';

export const INSTALL_TITLE = 'Install CapeTown on your phone or computer';
export const INSTALL_INTRO = 'CapeTown runs in the browser, so there is nothing to download from a store. You can still put it on your Home Screen or desktop: it then opens in its own window, with its own icon, and can notify you about messages and calls.';
export const INSTALL_ALWAYS = 'The installed app updates itself. There is nothing to download again.';

/** The Install button, wherever it stands: on the home page, in the messenger's menu and above the chat list. */
export const INSTALL_BUTTON = 'Install app';
export const INSTALL_HERE = { computer: 'Install on this computer', handheld: 'Install on this device' };
export const INSTALL_DIALOG = 'Install CapeTown';
export const INSTALL_NOW = 'Install now';
export const INSTALL_DONE = 'Installed. Look for the CapeTown icon on this device.';
/** In a browser tab, when the app was installed from this browser. */
export const INSTALLED_HERE = 'CapeTown is already installed on this device. The steps below are for your other devices.';
export const INSTALL_OTHER = 'Steps for other devices';

/**
 * Windows has two ways, and they are not the same thing: the browser's own install keeps what the browser has,
 * the program from the releases starts empty. Both texts say so, so nobody is surprised by a second log-in.
 */
export const WINDOWS_WAYS = {
  browser: {
    title: 'Way 1 · From your browser',
    tag: 'Recommended',
    text: 'Chrome, Edge or Firefox turns CapeTown into an app: its own window, an icon in the Start menu and on the taskbar. Nothing is downloaded, and it keeps the account, chats and keys you already have in that browser.',
  },
  program: {
    title: 'Way 2 · Windows program',
    tag: 'Download',
    text: 'A separate program: its own window, an icon by the clock, and notifications while the window is closed. It shares nothing with your browser, so you log in there once more and approve it like any new device. Unpack the file and start CapeTown.exe. It is not signed yet, so Windows asks once before the first start: choose More info, then Run anyway.',
  },
};

/**
 * What to press where a page may not start the installation itself: the browser keeps that to its own button or
 * menu. One line and a drawing of the thing to press; `missing` is for when it is not there. `bar`: it is in the
 * address bar, so the window stands under it with an arrow up.
 */
export interface Press { sign: 'bar' | 'apps' | 'dots' | 'share' | 'dock' | 'none'; bar?: boolean; text: string; missing?: string }
export const PRESS: Record<'chrome' | 'edge' | 'firefox' | 'safari' | 'ios' | 'android' | 'none', Press> = {
  chrome: { sign: 'bar', bar: true, text: 'Press this icon at the right end of the address bar, then **Install**.', missing: 'Not there? Menu **⋮**, then **Cast, save, and share**, then **Install page as app…**' },
  edge: { sign: 'apps', bar: true, text: 'Press this icon at the right end of the address bar, then **Install**.', missing: 'Not there? Menu **…**, then **More tools**, **Apps**, **Install this site as an app**.' },
  firefox: { sign: 'bar', bar: true, text: 'Press this icon at the right end of the address bar, next to the star.', missing: 'Not there? Update Firefox: it needs version 143, or 150 from the Microsoft Store.' },
  safari: { sign: 'dock', text: 'In the menu bar at the top press **File**, then **Add to Dock**.' },
  ios: { sign: 'share', text: 'Press **Share** in the browser, then **Add to Home Screen**.', missing: 'No Share button? It can be inside **•••** next to the address.' },
  android: { sign: 'dots', text: 'Open the browser menu, then press **Add to Home screen** or **Install app**.' },
  none: { sign: 'none', text: 'This browser cannot install sites as apps. Open **{site}** in Chrome or Edge and press Install app there.' },
};

export const PLATFORMS: { id: Platform; label: string }[] = [
  { id: 'ios', label: 'iPhone' },
  { id: 'android', label: 'Android' },
  { id: 'windows', label: 'Windows' },
  { id: 'mac', label: 'Mac' },
];

/** One browser: a heading and its numbered steps. */
export interface Way { browser: string; steps: string[] }
export interface Guide {
  title: string;
  ways: Way[];
  notes: string[];
  remove: string;
}

// The menu names below are the ones the browsers' own help pages use (checked December 2026). Browsers rename
// these items from time to time, so each step also says where the item is.
const chromeDesktop: Way = {
  browser: 'Chrome',
  steps: [
    `Open **{site}** in Chrome.`,
    `Click the **Install** icon at the right end of the address bar. If it is not there, open the **⋮** menu at the top right and choose **Cast, save, and share**, then **Install page as app…**`,
    `Click **Install**. CapeTown opens in its own window.`,
  ],
};
const edgeDesktop: Way = {
  browser: 'Microsoft Edge',
  steps: [
    `Open **{site}** in Edge.`,
    `Open the **…** menu at the top right and choose **More tools**, then **Apps**, then **Install this site as an app**. Edge may also offer the install itself in the address bar.`,
    `Click **Install**. CapeTown opens in its own window.`,
  ],
};

const firefoxWindows: Way = {
  browser: 'Firefox',
  steps: [
    `Open **{site}** in Firefox on Windows. This needs version 143 or newer, or 150 if Firefox came from the Microsoft Store.`,
    `Click the icon with the arrow pointing down, at the right end of the address bar next to the star.`,
    `CapeTown opens in its own window. When Windows asks to pin it to the taskbar, click **Yes**.`,
  ],
};

export const GUIDES: Record<Platform, Guide> = {
  ios: {
    title: 'iPhone and iPad',
    ways: [{
      browser: 'Safari',
      steps: [
        `Open **{site}** in Safari.`,
        `Tap **Share**, the square with an arrow pointing up. On iOS 26 it can be inside the **•••** button next to the address.`,
        `Scroll down the list and tap **Add to Home Screen**. If you see the switch **Open as Web App**, leave it on.`,
        `Tap **Add**. The CapeTown icon appears on your Home Screen.`,
        `Open CapeTown from that icon and log in there. The installed app keeps its own data, apart from Safari, so it asks you once more.`,
      ],
    }],
    notes: [
      `**Notifications work only in the installed app.** Open CapeTown from the Home Screen icon, go to Settings, then Notifications and Sounds, and tap Enable notifications. If you use several accounts, turn them on in each account.`,
      `Chrome, Edge and Firefox on iPhone can do the same: their Share menu also has Add to Home Screen. In Chrome the Share square is inside the address bar, usually on its left. This needs iOS 16.4 or newer.`,
    ],
    remove: `Touch and hold the CapeTown icon, then tap **Remove App**. This also deletes the keys and chats stored in the app on this device.`,
  },
  android: {
    title: 'Android',
    ways: [{
      browser: 'Chrome',
      steps: [
        `Open **{site}** in Chrome.`,
        `Tap the **⋮** menu next to the address bar.`,
        `Tap **Add to Home screen**. Depending on the Chrome version the item is called **Install app** or **Install and create shortcut**.`,
        `Tap **Install**. CapeTown appears on your home screen and in the list of apps.`,
      ],
    }],
    notes: [
      `Samsung Internet, Edge and Firefox have a similar item in their menu.`,
      `Once installed, CapeTown shows up in the phone's Share menu, so you can send photos, files and links to a chat from other apps.`,
      `To get notifications, open Settings, then Notifications and Sounds, and tap Enable notifications.`,
    ],
    remove: `Touch and hold the CapeTown icon and choose **Uninstall**, or open the phone's Settings, then Apps, then CapeTown, then Uninstall.`,
  },
  windows: {
    title: 'Windows',
    ways: [chromeDesktop, edgeDesktop, firefoxWindows],
    notes: [
      `After installing you find CapeTown in the Start menu. Right-click its icon on the taskbar and choose **Pin to taskbar** to keep it there.`,
      `The steps for Chrome and Edge work on Linux and on a Chromebook too.`,
      `In a browser that cannot install apps, CapeTown works the same way in a tab.`,
    ],
    remove: `In the CapeTown window open the **⋮** menu (in Edge **…**) and choose **Uninstall CapeTown**. You can also remove it in Windows Settings, under Apps. In Firefox click the same icon in the address bar of the CapeTown window.`,
  },
  mac: {
    title: 'Mac',
    ways: [
      {
        browser: 'Safari',
        steps: [
          `Open **{site}** in Safari. This needs macOS Sonoma 14 or newer.`,
          `In the menu bar choose **File**, then **Add to Dock**. The **Share** button in the toolbar has the same item.`,
          `Click **Add**. CapeTown appears in the Dock.`,
          `Open CapeTown from the Dock. If it asks you to log in, do it there once.`,
        ],
      },
      chromeDesktop,
      edgeDesktop,
    ],
    notes: [
      `To get notifications and the unread number on the icon, allow notifications when CapeTown asks inside the installed app. You can change this later in System Settings, under Notifications.`,
    ],
    remove: `Installed from Safari: delete CapeTown from the Applications folder inside your home folder. Installed from Chrome or Edge: in the CapeTown window open the **⋮** menu and choose **Uninstall CapeTown**.`,
  },
};
