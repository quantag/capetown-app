// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type ReactNode } from 'react';
import { engine } from '../lib/engine';
import { isOfficial, officialId } from '../lib/official';
import { openProfile } from './profileBus';
import { canInstall, install, isInstalled, onInstallChange, platform, type Platform } from '../lib/install';

/** The address people type, without the scheme. On a test or private server it is that server's address. */
const SITE = location.host;

const TABS: { id: Platform; label: string }[] = [
  { id: 'ios', label: 'iPhone' },
  { id: 'android', label: 'Android' },
  { id: 'windows', label: 'Windows' },
  { id: 'mac', label: 'Mac' },
];

interface Guide {
  title: string;
  /** Each way is one browser: a heading and its numbered steps. */
  ways: { browser: string; steps: ReactNode[] }[];
  notes: ReactNode[];
  remove: ReactNode;
}

// The menu names below are the ones the browsers' own help pages use (checked December 2026). Browsers rename
// these items from time to time, so each step also says where the item is.
const chromeDesktop = {
  browser: 'Chrome',
  steps: [
    <>Open <b>{SITE}</b> in Chrome.</>,
    <>Click the <b>Install</b> icon at the right end of the address bar. If it is not there, open the <b>⋮</b> menu at the top right and choose <b>Cast, save, and share</b>, then <b>Install page as app…</b></>,
    <>Click <b>Install</b>. CapeTown opens in its own window.</>,
  ],
};
const edgeDesktop = {
  browser: 'Microsoft Edge',
  steps: [
    <>Open <b>{SITE}</b> in Edge.</>,
    <>Open the <b>…</b> menu at the top right and choose <b>More tools</b>, then <b>Apps</b>, then <b>Install this site as an app</b>. Edge may also offer the install itself in the address bar.</>,
    <>Click <b>Install</b>. CapeTown opens in its own window.</>,
  ],
};

const GUIDES: Record<Platform, Guide> = {
  ios: {
    title: 'iPhone and iPad',
    ways: [{
      browser: 'Safari',
      steps: [
        <>Open <b>{SITE}</b> in Safari.</>,
        <>Tap <b>Share</b>, the square with an arrow pointing up. On iOS 26 it can be inside the <b>•••</b> button next to the address.</>,
        <>Scroll down the list and tap <b>Add to Home Screen</b>. If you see the switch <b>Open as Web App</b>, leave it on.</>,
        <>Tap <b>Add</b>. The CapeTown icon appears on your Home Screen.</>,
        <>Open CapeTown from that icon and sign in there. The installed app keeps its own data, apart from Safari, so it asks you once more.</>,
      ],
    }],
    notes: [
      <><b>Notifications work only in the installed app.</b> Open CapeTown from the Home Screen icon, go to Settings, then Notifications and Sounds, and tap Enable notifications. If you use several accounts, turn them on in each account.</>,
      <>Chrome, Edge and Firefox on iPhone can do the same: their Share menu also has Add to Home Screen. This needs iOS 16.4 or newer.</>,
    ],
    remove: <>Touch and hold the CapeTown icon, then tap <b>Remove App</b>. This also deletes the keys and chats stored in the app on this device.</>,
  },
  android: {
    title: 'Android',
    ways: [{
      browser: 'Chrome',
      steps: [
        <>Open <b>{SITE}</b> in Chrome.</>,
        <>Tap the <b>⋮</b> menu next to the address bar.</>,
        <>Tap <b>Add to Home screen</b>. Depending on the Chrome version the item is called <b>Install app</b> or <b>Install and create shortcut</b>.</>,
        <>Tap <b>Install</b>. CapeTown appears on your home screen and in the list of apps.</>,
      ],
    }],
    notes: [
      <>Samsung Internet, Edge and Firefox have a similar item in their menu.</>,
      <>Once installed, CapeTown shows up in the phone's Share menu, so you can send photos, files and links to a chat from other apps.</>,
      <>To get notifications, open Settings, then Notifications and Sounds, and tap Enable notifications.</>,
    ],
    remove: <>Touch and hold the CapeTown icon and choose <b>Uninstall</b>, or open the phone's Settings, then Apps, then CapeTown, then Uninstall.</>,
  },
  windows: {
    title: 'Windows',
    ways: [chromeDesktop, edgeDesktop],
    notes: [
      <>After installing you find CapeTown in the Start menu. Right-click its icon on the taskbar and choose <b>Pin to taskbar</b> to keep it there.</>,
      <>The same steps work on Linux and on a Chromebook.</>,
      <>In a browser that cannot install apps, CapeTown works the same way in a tab.</>,
    ],
    remove: <>In the CapeTown window open the <b>⋮</b> menu (in Edge <b>…</b>) and choose <b>Uninstall CapeTown</b>. You can also remove it in Windows Settings, under Apps.</>,
  },
  mac: {
    title: 'Mac',
    ways: [
      {
        browser: 'Safari',
        steps: [
          <>Open <b>{SITE}</b> in Safari. This needs macOS Sonoma 14 or newer.</>,
          <>In the menu bar choose <b>File</b>, then <b>Add to Dock</b>. The <b>Share</b> button in the toolbar has the same item.</>,
          <>Click <b>Add</b>. CapeTown appears in the Dock.</>,
          <>Open CapeTown from the Dock. If it asks you to sign in, do it there once.</>,
        ],
      },
      chromeDesktop,
      edgeDesktop,
    ],
    notes: [
      <>To get notifications and the unread number on the icon, allow notifications when CapeTown asks inside the installed app. You can change this later in System Settings, under Notifications.</>,
    ],
    remove: <>Installed from Safari: delete CapeTown from the Applications folder inside your home folder. Installed from Chrome or Edge: in the CapeTown window open the <b>⋮</b> menu and choose <b>Uninstall CapeTown</b>.</>,
  },
};

/**
 * Help: how to put CapeTown on the Home Screen or desktop, per platform. Shown inside Settings and, for people
 * who have no account yet, on the home page.
 */
export function Help() {
  const [tab, setTab] = useState<Platform>(platform());
  const [, tick] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => onInstallChange(() => tick((x) => x + 1)), []);
  const g = GUIDES[tab];
  // Support is the official CapeTown account, reached like any chat. Offered only once that account exists.
  const support = officialId();
  const signedIn = !!engine.session?.approved;
  const [supportErr, setSupportErr] = useState<string | null>(null);
  const contact = () => {
    setSupportErr(null);
    // The chat opens only when the key this device got for the account is one pinned in the build. With any other
    // key the person would be writing to whoever holds that key, so Help does not lead there at all.
    engine.directory([support!]).then((d) => (d.has(support!) && isOfficial(support) ? openProfile(support!) : setSupportErr('Support is not available right now.'))).catch((e) => setSupportErr(e.message));
  };
  return (
    <div className="help">
      <h5 className="grouptitle">Install CapeTown as an app</h5>
      <div className="group pad">
        <p className="small">CapeTown runs in the browser, so there is nothing to download from a store. You can still put it on your Home Screen or desktop: it then opens in its own window, with its own icon, and can notify you about messages and calls.</p>
        {isInstalled() || done ? (
          <p className="small helpok">{done ? 'Installed. Look for the CapeTown icon on this device.' : 'You are using the installed app on this device.'}</p>
        ) : canInstall() && (
          <button className="helpinstall" onClick={() => install().then(setDone).catch(() => {})}>Install CapeTown</button>
        )}
      </div>

      <div className="seg helptabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {g.ways.map((w) => (
        <div key={w.browser}>
          <h5 className="grouptitle">{g.title} · {w.browser}</h5>
          <div className="group helpsteps">
            <ol>{w.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </div>
        </div>
      ))}

      <h5 className="grouptitle">Good to know</h5>
      <div className="group helpnotes">
        <ul>
          {g.notes.map((n, i) => <li key={i}>{n}</li>)}
          <li>The installed app updates itself. There is nothing to download again.</li>
        </ul>
      </div>

      <h5 className="grouptitle">Remove the app</h5>
      <div className="group pad"><p className="small">{g.remove}</p></div>

      {support && support !== engine.me?.id && (
        <>
          <h5 className="grouptitle">Support</h5>
          <div className="group pad">
            {signedIn ? (
              <>
                <p className="small">Write to the CapeTown team in a chat. It is end-to-end encrypted like every chat. The real account carries the mark Official CapeTown account in its profile; no other account speaks for CapeTown.</p>
                <button className="helpinstall" onClick={contact}>Contact support</button>
                {supportErr && <p className="small error">{supportErr}</p>}
              </>
            ) : (
              <p className="small">Once you have opened CapeTown, Help in Settings has a Contact support button. It starts an end-to-end encrypted chat with the CapeTown team.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
