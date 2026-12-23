// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, useSyncExternalStore } from 'react';
import { engine } from '../lib/engine';
import { Login } from './Login';
import { ABOUT_HASH, Landing } from './Landing';
import { SEO_TITLE } from '../lib/site';
import { VERSION } from '../lib/update';
import { DeviceSetup } from './DeviceSetup';
import { Main } from './Main';
import { Welcome } from './Welcome';
import { LockScreen } from './LockScreen';
import { Suspended } from './Suspended';
import { PasskeyFirst, PasskeyOffer } from './Official';
import { isLocked, loadLock, onLock } from '../lib/applock';
import { nativeApp } from '../lib/nativeApp';
import { accounts, activeSlot, addAccount, otherAccounts, rememberActive, switchTo } from '../lib/accounts';

export function useEngine() {
  return useSyncExternalStore(
    (l) => engine.subscribe(l),
    () => engine.version,
  );
}

const installed = () => !!nativeApp() || matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEngine();

  // The home page stays reachable after signing in, at the site's address followed by #about.
  const [about, setAbout] = useState(location.hash === ABOUT_HASH);
  // #service is the sign-in of the official account. On a device where somebody is signed in already it opens
  // as one more account, on a free place; the open account stays as it is.
  const [service, setService] = useState(location.hash === '#service');
  const [noRoom, setNoRoom] = useState(false);
  const signedIn = ready && !!engine.session;
  useEffect(() => {
    // Read the address again: the sign-in form clears it just before it signs in.
    if (service && signedIn && location.hash === '#service' && !addAccount()) setNoRoom(true);
  }, [service, signedIn]);
  useEffect(() => {
    const onHash = () => { setAbout(location.hash === ABOUT_HASH); setService(location.hash === '#service'); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const closeAbout = () => { history.replaceState(null, '', location.pathname + location.search); setAbout(false); };

  // Window title: the version for someone who is signed in (installed apps show it in their title bar; the
  // unread count in front of it is kept), the home page's own title for a visitor.
  useEffect(() => {
    if (!ready) return;
    if (!signedIn) document.title = SEO_TITLE;
    else if (!/CapeTown v/.test(document.title)) document.title = `CapeTown v${VERSION}`;
  }, [ready, signedIn]);

  const [locked, setLocked] = useState(isLocked());
  useEffect(() => onLock(() => setLocked(isLocked())), []);
  useEffect(() => {
    // The lock is read first, so a locked app never shows a chat, not even for a moment.
    loadLock()
      .catch(() => {})
      .then(() => engine.init())
      .then(() => setReady(true))
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);

  // A signed-in account is listed for the switcher even before its device is approved.
  const me = engine.session?.user;
  useEffect(() => {
    if (me) rememberActive({ id: me.id, name: me.name, username: me.username ?? undefined, avatar: accounts().find((a) => a.slot === activeSlot)?.avatar, unread: accounts().find((a) => a.slot === activeSlot)?.unread ?? 0 });
  }, [me?.id, me?.name]);

  if (error) return <div className="center"><div className="card"><h2>Can't reach CapeTown</h2><p className="muted">{error}</p><button onClick={() => location.reload()}>Retry</button></div></div>;
  if (!ready) return <div className="center"><div className="spinner" /></div>;
  const s = engine.session;
  if (s && service && location.hash === '#service') return noRoom
    ? <div className="center"><div className="card"><h2>No free place for another account</h2><p className="muted">This browser already holds three accounts. Open this address in another browser profile, or sign out of one account first.</p><button onClick={() => { history.replaceState(null, '', location.pathname); setService(false); setNoRoom(false); }}>Back</button></div></div>
    : <div className="center"><div className="spinner" /></div>;
  // A visitor who has no account here yet gets the home page, with the same sign-in on it. The installed app,
  // the passkey step and adding another account keep the plain sign-in screen.
  if (!s) return service || engine.passkeyTicket || otherAccounts().length > 0 || installed() ? <Login /> : <Landing />;
  if (engine.suspended) return <Suspended />;
  if (!s.deviceId || !s.approved) return (
    <>
      <DeviceSetup />
      {otherAccounts().length > 0 && <div className="acctfoot">{otherAccounts().map((a) => <button key={a.slot} className="link" onClick={() => switchTo(a.slot)}>Switch to {a.name}</button>)}</div>}
    </>
  );
  if (s.user.needsPasskey) return <PasskeyFirst />;
  if (s.passkeyOffer) return <PasskeyOffer />;
  if (engine.welcomePending) return <Welcome />;
  // Locked: the app keeps running underneath (messages arrive, calls ring) but is hidden and can't be used.
  // The same tree is kept in both states, so unlocking returns to exactly where the person was.
  return (
    <>
      <div className={locked ? 'appwrap lockedunder' : 'appwrap'} ref={(el) => { if (el) el.inert = locked; }}><Main /></div>
      {about && !locked && <div className="aboutover"><Landing back={closeAbout} /></div>}
      {locked && <LockScreen />}
    </>
  );
}
