// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from 'react';
import { engine } from '../lib/engine';
import { Login } from './Login';
import { Landing } from './Landing';
import { ProfilePage } from './ProfilePage';
import { openedProfile } from '../lib/profileLink';
import { takeMessageAsk } from '../lib/leaveApp';
import { wantChat } from '../lib/page';
import { MovedPage } from './Moved';
import { atHome, leaveOldSite, closedHere, marketLink, movedPage, onPlace, openApp, wrapped } from '../lib/place';
import { VERSION } from '../lib/update';
import { messengerPage, noVisit, visitAccount, visitPage } from '../lib/visit';
import { isBackground } from '../lib/accounts';
import { DeviceSetup } from './DeviceSetup';
import { Main } from './Main';
import { Welcome } from './Welcome';
import { LockScreen } from './LockScreen';
import { Suspended } from './Suspended';
import { PasskeyFirst, PasskeyOffer } from './Official';
import { JoinedAccount } from './LinkDevice';
import { isLocked, loadLock, onLock } from '../lib/applock';
import { accounts, activeSlot, addAccount, otherAccounts, rememberActive, switchTo } from '../lib/accounts';

/** The Market for somebody who is not signed in, at its own address. Like every tool, it is fetched when it is opened. */
const MarketPage = lazy(() => import('./MarketPage'));

export function useEngine() {
  return useSyncExternalStore(
    (l) => engine.subscribe(l),
    () => engine.version,
  );
}


export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEngine();

  // The site's own address is the home page, also for someone who is signed in; the messenger is at /app
  // (lib/place.ts). Signed in, the messenger keeps running under the home page.
  const home = useSyncExternalStore(onPlace, atHome);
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
    const onHash = () => setService(location.hash === '#service');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Signing in on the home page leads into the messenger. Someone who was signed in already stays on the page
  // they opened.
  useEffect(() => {
    if (!ready) return;
    let was = !!engine.session;
    return engine.subscribe(() => { const now = !!engine.session; if (now && !was) openApp(true); was = now; });
  }, [ready]);

  // The visit (lib/visit.ts): how this window was opened, and whether an account was there already. The admin's own
  // messenger is not counted, so with an account the server's word about the role comes first.
  const role = engine.session ? (engine.roleKnown ? engine.role : null) : 'visitor';
  useEffect(() => {
    if (!ready || !role || movedPage()) return;
    if (isBackground || role === 'admin') { noVisit(); return; }
    visitPage(messengerPage(), wrapped(), role !== 'visitor');
    visitAccount(role !== 'visitor');
  }, [ready, role]);

  // Window title: the version for someone who is signed in (installed apps show it in their title bar; the
  // unread count in front of it is kept), else only the name, as index.html says while the program loads.
  useEffect(() => {
    if (!ready) return;
    if (movedPage()) document.title = 'GateCape has moved';
    else if (!signedIn) document.title = 'GateCape';
    else if (!/GateCape v/.test(document.title)) document.title = `GateCape v${VERSION}`;
  }, [ready, signedIn, home]);

  /** On the public page of a profile, somebody with no account pressed Sign in. */
  const [signIn, setSignIn] = useState(false);
  // Message was pressed in another app's window and the person went on here (lib/leaveApp.ts): the sign-in for that
  // profile opens at once. Somebody who is signed in gets the profile only; a link alone never starts a chat.
  const [asked] = useState(takeMessageAsk);
  useEffect(() => { const to = openedProfile(); if (ready && asked && !engine.session && to && to !== '?') { wantChat(to); setSignIn(true); } }, [ready]);
  const [locked, setLocked] = useState(isLocked());
  useEffect(() => onLock(() => setLocked(isLocked())), []);
  useEffect(() => {
    if (closedHere() && leaveOldSite()) return;
    // The lock is read first, so a locked app never shows a chat, not even for a moment.
    loadLock()
      .catch(() => {})
      .then(() => engine.init())
      // At the old address with nothing of this person in the browser: on to the new ones (lib/place.ts).
      .then(() => { if (!engine.session && !engine.passkeyTicket && !accounts().length && leaveOldSite()) return; setReady(true); })
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);

  // A signed-in account is listed for the switcher even before its device is approved.
  const me = engine.session?.user;
  useEffect(() => {
    if (me) rememberActive({ id: me.id, name: me.name, username: me.username ?? undefined, avatar: accounts().find((a) => a.slot === activeSlot)?.avatar, unread: accounts().find((a) => a.slot === activeSlot)?.unread ?? 0 });
  }, [me?.id, me?.name]);

  // It needs nothing from the server, so it stands there at once.
  if (movedPage()) return <MovedPage back={accounts().length || engine.session ? () => openApp(true) : undefined} />;
  if (error) return <div className="center"><div className="card"><h2>Can't reach GateCape</h2><p className="muted">{error}</p><button onClick={() => location.reload()}>Retry</button></div></div>;
  if (!ready) return <div className="center"><div className="spinner" /></div>;
  const s = engine.session;
  // Before anything of the account is drawn: a browser that translates the page sends its words to the browser's
  // maker, and that must never be a chat. So with an account nothing is translated, except the places that hold only
  // our own words and say so themselves (translate="yes": games, the list of apps, the tools in OPEN_WORDS of Tools.tsx).
  if (s) document.body.setAttribute('translate', 'no'); else document.body.removeAttribute('translate');
  if (s && service && location.hash === '#service') return noRoom
    ? <div className="center"><div className="card"><h2>No free place for another account</h2><p className="muted">This browser already holds three accounts. Open this address in another browser profile, or sign out of one account first.</p><button onClick={() => { history.replaceState(null, '', location.pathname); setService(false); setNoRoom(false); }}>Back</button></div></div>
    : <div className="center"><div className="spinner" /></div>;
  // A visitor who has no account here yet gets the home page, with the same sign-in on it. The installed app,
  // the passkey step and adding another account keep the plain sign-in screen.
  const profile = openedProfile();
  if (!s && profile && !signIn && !service && !engine.passkeyTicket && engine.config.publicProfiles) return <ProfilePage username={profile} onSignIn={() => setSignIn(true)} />;
  // The Market's list and listings are open to everybody: at /market/... a visitor gets them, with the way in.
  const market = marketLink();
  if (!s && market !== null && !signIn && !service && !engine.passkeyTicket && engine.config.market) return <Suspense fallback={<div className="center"><div className="spinner" /></div>}><MarketPage start={market || undefined} onSignIn={() => setSignIn(true)} /></Suspense>;
  if (!s) return service || engine.passkeyTicket || otherAccounts().length > 0 || wrapped() || !home ? <Login /> : <Landing />;
  // Not in the chats yet (a step of setting up is open): the home page stands alone, and its button leads to that step.
  if (home && (engine.suspended || !s.deviceId || !s.approved || s.user.needsPasskey || s.passkeyOffer || s.joinedByQr || engine.welcomePending)) return <Landing back={() => openApp()} />;
  if (engine.suspended) return <Suspended />;
  if (!s.deviceId || !s.approved) return (
    <>
      <DeviceSetup />
      {otherAccounts().length > 0 && <div className="acctfoot">{otherAccounts().map((a) => <button key={a.slot} className="link" onClick={() => switchTo(a.slot)}>Switch to {a.name}</button>)}</div>}
    </>
  );
  if (s.user.needsPasskey) return <PasskeyFirst />;
  if (s.passkeyOffer) return <PasskeyOffer />;
  if (s.joinedByQr) return <JoinedAccount />;
  if (engine.welcomePending) return <Welcome />;
  // Locked: the app keeps running underneath (messages arrive, calls ring) but is hidden and can't be used.
  // The same tree is kept in both states, so unlocking returns to exactly where the person was.
  return (
    <>
      <div className={locked ? 'appwrap lockedunder' : 'appwrap'} ref={(el) => { if (el) el.inert = locked; }}><Main /></div>
      {home && !locked && <div className="aboutover"><Landing back={() => openApp()} /></div>}
      {locked && <LockScreen />}
    </>
  );
}
