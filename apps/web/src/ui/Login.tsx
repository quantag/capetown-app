// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { passkeysSupported } from '../lib/passkeys';
import { otherAccounts, switchTo } from '../lib/accounts';

declare global {
  interface Window {
    google?: any;
  }
}

export function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.appendChild(s);
  });
}

/** A field for a code: the keyboard must not correct, complete or suggest words in it (iPhone turned codes into words). */
export const CODE_FIELD = { autoCapitalize: 'characters', autoCorrect: 'off', autoComplete: 'off', spellCheck: false } as const;

/** `bare`: only the card, for the home page, which places it in its own layout. */
export function Login({ bare }: { bare?: boolean } = {}) {
  const btn = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const cfg = engine.config;

  useEffect(() => {
    if (!cfg.googleClientId) return;
    loadGis()
      .then(() => {
        window.google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          callback: async (r: { credential: string }) => {
            setBusy(true);
            try {
              await engine.loginGoogle(r.credential);
            } catch (e: any) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          },
        });
        if (btn.current) window.google.accounts.id.renderButton(btn.current, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'en' });
      })
      .catch((e) => setError(e.message));
  }, [cfg.googleClientId]);

  const [code, setCode] = useState('');
  // Kept from the moment the screen opened: the address is cleared before the code is sent.
  const [service, setService] = useState(location.hash === '#service');
  // Which code: the one from the server command, or one made on a device that is already in the account.
  const [fromDevice, setFromDevice] = useState(location.hash !== '#service');
  const [useCode, setUseCode] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Second step: this account is protected by a passkey.
  if (engine.passkeyTicket) return (
    <div className="center">
      <div className="card login">
        <img src="/icon-192.png" width={72} height={72} alt="" />
        <h1>One more step</h1>
        <p className="muted">This account is protected by a passkey. Confirm with Face ID, Touch ID, Windows Hello or your security key.</p>
        {!useCode ? (
          <>
            <button disabled={busy} onClick={() => run(() => engine.loginPasskey())}>Continue with passkey</button>
            <button className="link" onClick={() => { setUseCode(true); setError(null); }}>Use a recovery code instead</button>
          </>
        ) : (
          <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(() => engine.loginRecoveryCode(code)); }}>
            <input name="recovery" placeholder="XXXXX-XXXXX" {...CODE_FIELD} value={code} onChange={(e) => setCode(e.target.value)} required />
            <button disabled={busy}>Sign in with recovery code</button>
            <p className="muted small">Each code works once.</p>
            <button type="button" className="link" onClick={() => { setUseCode(false); setError(null); }}>Use my passkey</button>
          </form>
        )}
        <button className="link" onClick={() => engine.cancelPasskeyStep()}>Cancel</button>
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );

  // The official account's one-time code. Reached only by the address ending in #service; nothing links to it.
  if (!bare && service) return (
    <div className="center">
      <div className="card login">
        <img src="/icon-192.png" width={72} height={72} alt="" />
        <h1>{fromDevice ? 'Code from another device' : 'Service code'}</h1>
        {fromDevice
          ? <p className="muted">For the official CapeTown account. On a device where it is open, go to Settings, Devices, Add a device with a code, and enter that code here.</p>
          : <p className="muted">For the official CapeTown account. Enter the one-time code that the server command printed.</p>}
        <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(async () => { history.replaceState(null, '', location.pathname); await (fromDevice ? engine.loginLinkCode(code) : engine.loginServiceCode(code)); }); }}>
          {fromDevice
            ? <input name="linkcode" placeholder="XXXXX-XXXXX" {...CODE_FIELD} value={code} onChange={(e) => setCode(e.target.value)} required />
            : <input name="servicecode" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-X" {...CODE_FIELD} value={code} onChange={(e) => setCode(e.target.value)} required />}
          <button disabled={busy}>{fromDevice ? 'Continue' : 'Open the account'}</button>
        </form>
        <button className="link" onClick={() => { setFromDevice(!fromDevice); setCode(''); setError(null); }}>{fromDevice ? 'Use a code from the server instead' : 'Use a code from another device instead'}</button>
        <button className="link" onClick={() => { if (location.hash === '#service') { history.replaceState(null, '', location.pathname); location.reload(); } else { setService(false); setCode(''); setError(null); } }}>Back</button>
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );

  const dev = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await engine.loginDev(email);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const card = (
      <div className="card login">
        {!bare && <>
          <img src="/icon-192.png" width={72} height={72} alt="" />
          <h1>CapeTown</h1>
          <p className="muted">Private chat and calls. Messages, files and calls are end-to-end encrypted: only your devices hold the keys.</p>
        </>}
        {bare && <h2>Open CapeTown</h2>}
        {bare && <p className="muted small">Free. Continue with your Google account, no phone number needed.</p>}
        {cfg.googleClientId ? <div ref={btn} className="gbtn" /> : <p className="muted small">Google sign-in is not configured on this server.</p>}
        {cfg.passkeys && passkeysSupported() && <button className="secondary passkeybtn" disabled={busy} onClick={() => run(() => engine.loginPasskey())}>Use a passkey</button>}
        {cfg.devLogin && (
          <form onSubmit={dev} className="devlogin">
            <p className="small muted">Development login</p>
            <input type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <button disabled={busy}>Sign in</button>
          </form>
        )}
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
        {!bare && <button className="link havecode" onClick={() => { setService(true); setFromDevice(true); setCode(''); setError(null); }}>Have a code?</button>}
        {otherAccounts().length > 0 && (
          <div className="backto">
            <p className="muted small">Adding another account. Your other {otherAccounts().length === 1 ? 'account stays' : 'accounts stay'} signed in.</p>
            {otherAccounts().map((a) => <button key={a.slot} className="link" onClick={() => switchTo(a.slot)}>Back to {a.name}</button>)}
          </div>
        )}
      </div>
  );
  return bare ? card : <div className="center">{card}</div>;
}
