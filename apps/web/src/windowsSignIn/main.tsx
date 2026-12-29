// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// /windows-signin/: the page the Windows program opens in the person's own browser to sign in (see
// lib/windowsSignIn.ts). A page of its own, apart from the messenger: it stores nothing, and an account that is open
// in this browser is neither read nor changed. The session it gets goes to the program and is not kept here.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { api, type ServerConfig } from '../lib/api';
import { surviveTranslation } from '../lib/translated';
import { loadGis } from '../lib/gis';
import { passkeyAssertion, passkeysSupported } from '../lib/passkeys';
import { answerAddress, readAsked } from '../lib/windowsSignIn';

// Read once and taken out of the address bar, so that a reload or a copied address cannot use it again.
const done = location.hash === '#done';
const asked = readAsked(location.hash);
history.replaceState(null, '', location.pathname);

// The address that carries the session back opens the account for whoever made the key in it. Our own link is safe;
// somebody else's could ask the person to copy that address over, so the page says it in plain words (audit).
const Warning = () => <p className="muted small keepaddress">If the browser then shows an error, close it. Never send its address to anybody: it opens your account.</p>;

type Step = { token?: string; needsPasskey?: boolean; ticket?: string };

function SignIn() {
  const btn = useRef<HTMLDivElement>(null);
  const [cfg, setCfg] = useState<ServerConfig | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const [useCode, setUseCode] = useState(false);
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (f: () => Promise<Step>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await f();
      if (r.needsPasskey && r.ticket) setTicket(r.ticket);
      else if (r.token) {
        const to = await answerAddress(asked!, r.token);
        setSent(true);
        location.replace(to);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { if (asked) api<ServerConfig>('GET', '/config').then(setCfg).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!cfg?.googleClientId || ticket) return;
    loadGis().then(() => {
      window.google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: (r: { credential: string }) => run(() => api('POST', '/auth/google', { credential: r.credential })) });
      if (btn.current) window.google.accounts.id.renderButton(btn.current, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'en' });
    }).catch((e) => setError(e.message));
  }, [cfg, ticket]);

  if (done) return <><h1>You are signed in</h1><p className="muted">Go back to the GateCape window. You can close this page.</p></>;
  if (!asked) return <><h1>Start in the app</h1><p className="muted">Open GateCape for Windows and press "Continue with Google" there. This page then opens by itself.</p></>;
  if (sent) return <><h1>Almost there</h1><p className="muted">Passing the sign-in to the GateCape window. If nothing happens, press "Continue with Google" in that window again.</p><Warning /></>;
  return (
    <>
      <h1>{ticket ? 'One more step' : 'Sign in to GateCape for Windows'}</h1>
      {ticket ? (
        <>
          <p className="muted">This account is protected by a passkey. Confirm with Windows Hello, your phone or your security key.</p>
          <Warning />
          {!useCode ? (
            <>
              <button disabled={busy} onClick={() => run(() => passkeyAssertion(ticket))}>Continue with passkey</button>
              <button className="link" onClick={() => { setUseCode(true); setError(null); }}>Use a recovery code instead</button>
            </>
          ) : (
            <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(() => api('POST', '/auth/recovery', { ticket, code })); }}>
              <input name="recovery" placeholder="XXXXX-XXXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} required />
              <button disabled={busy}>Sign in with recovery code</button>
              <p className="muted small">Each code works once.</p>
              <button type="button" className="link" onClick={() => { setUseCode(false); setError(null); }}>Use my passkey</button>
            </form>
          )}
          <button className="link" onClick={() => { setTicket(null); setUseCode(false); setError(null); }}>Cancel</button>
        </>
      ) : (
        <>
          <p className="muted">The GateCape window on this computer asked for this and goes on by itself when you are done. If you did not start it there, close this page.</p>
          <Warning />
          {cfg?.googleClientId && <div ref={btn} className="gbtn" />}
          {cfg?.passkeys && passkeysSupported() && <button className="secondary passkeybtn" disabled={busy} onClick={() => run(() => passkeyAssertion())}>Use a passkey</button>}
          {cfg?.passkeys && cfg.rpBefore && passkeysSupported() && <button className="link" name="olderpasskey" disabled={busy} onClick={() => run(() => passkeyAssertion(undefined, true))}>Use an older passkey</button>}
          {cfg?.devLogin && (
            <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(() => api('POST', '/auth/dev', { email })); }}>
              <p className="small muted">Development login</p>
              <input type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <button disabled={busy}>Sign in</button>
            </form>
          )}
        </>
      )}
      {(busy || (!cfg && !error)) && <div className="spinner" />}
      {error && <p className="error">{error}</p>}
    </>
  );
}

surviveTranslation();
createRoot(document.getElementById('root')!).render(
  <div className="center"><div className="card login"><img src="/icon-192.png" width={72} height={72} alt="" /><SignIn /></div></div>,
);
