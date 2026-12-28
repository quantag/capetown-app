// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type ReactNode } from 'react';
import { engine } from '../lib/engine';
import { isOfficial, officialId } from '../lib/official';
import { openProfile } from './profileBus';
import { canInstall, install, isInstalled, onInstallChange, platform, type Platform } from '../lib/install';
import { GUIDES, INSTALL_ALWAYS, INSTALL_INTRO, PLATFORMS, WINDOWS_WAYS } from '../lib/guides';
import { linkOrigin } from '../lib/place';
import { WINDOWS_APP_BUTTON, WINDOWS_APP_URL } from '../lib/site';

/** The address people type, without the scheme. On a test or private server it is that server's address. */
const SITE = new URL(linkOrigin()).host;

/** A text from lib/guides.ts: **words** become bold, {site} becomes this site's address. */
export function rich(text: string): ReactNode {
  return text.replace(/\{site\}/g, SITE).split('**').map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
}

/**
 * Help: how to put GateCape on the Home Screen or desktop, per platform. Shown inside Settings and, for people
 * who have no account yet, on the home page.
 */
export function Help() {
  const [tab, setTab] = useState<Platform>(platform());
  const [, tick] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => onInstallChange(() => tick((x) => x + 1)), []);
  const g = GUIDES[tab];
  // Support is the official GateCape account, reached like any chat. Offered only once that account exists.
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
      <h5 className="grouptitle">Install GateCape as an app</h5>
      <div className="group pad">
        <p className="small">{INSTALL_INTRO}</p>
        {isInstalled() || done ? (
          <p className="small helpok">{done ? 'Installed. Look for the GateCape icon on this device.' : 'You are using the installed app on this device.'}</p>
        ) : canInstall() && (
          <button className="helpinstall" onClick={() => install().then(setDone).catch(() => {})}>Install GateCape</button>
        )}
      </div>

      <div className="seg helptabs" role="tablist">
        {PLATFORMS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === 'windows' && WINDOWS_APP_URL !== '' && (
        <>
          <h5 className="grouptitle">{WINDOWS_WAYS.browser.title} · {WINDOWS_WAYS.browser.tag}</h5>
          <div className="group pad"><p className="small">{WINDOWS_WAYS.browser.text}</p></div>
        </>
      )}
      {g.ways.map((w) => (
        <div key={w.browser}>
          <h5 className="grouptitle">{g.title} · {w.browser}</h5>
          <div className="group helpsteps">
            <ol>{w.steps.map((s, i) => <li key={i}>{rich(s)}</li>)}</ol>
          </div>
        </div>
      ))}

      {tab === 'windows' && WINDOWS_APP_URL !== '' && (
        <>
          <h5 className="grouptitle">{WINDOWS_WAYS.program.title} · {WINDOWS_WAYS.program.tag}</h5>
          <div className="group pad helpwinapp">
            <p className="small">{WINDOWS_WAYS.program.text}</p>
            {!isInstalled() && <a className="helpget" href={WINDOWS_APP_URL} target="_blank" rel="noopener noreferrer">{WINDOWS_APP_BUTTON}</a>}
          </div>
        </>
      )}

      <h5 className="grouptitle">Good to know</h5>
      <div className="group helpnotes">
        <ul>
          {g.notes.map((n, i) => <li key={i}>{rich(n)}</li>)}
          <li>{INSTALL_ALWAYS}</li>
        </ul>
      </div>

      <h5 className="grouptitle">Remove the app</h5>
      <div className="group pad"><p className="small">{rich(g.remove)}</p></div>

      {support && support !== engine.me?.id && (
        <>
          <h5 className="grouptitle">Support</h5>
          <div className="group pad">
            {signedIn ? (
              <>
                <p className="small">Write to the GateCape team in a chat. It is end-to-end encrypted like every chat. The real account carries the mark Official GateCape account in its profile; no other account speaks for GateCape.</p>
                <button className="helpinstall" onClick={contact}>Contact support</button>
                {supportErr && <p className="small error">{supportErr}</p>}
              </>
            ) : (
              <p className="small">Once you have opened GateCape, Help in Settings has a Contact support button. It starts an end-to-end encrypted chat with the GateCape team.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
