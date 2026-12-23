// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { passkeysSupported } from '../lib/passkeys';
import { otherAccounts, switchTo } from '../lib/accounts';
import { nativeGoogle, nativeGoogleSignIn } from '../lib/nativeApp';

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

/**
 * "Continue with Google" inside the iPhone app: our own button, which asks the app for the system's sign-in sheet
 * (lib/nativeApp.ts). Google's own button cannot be used there. `done` gets Google's ID token.
 */
export function NativeGoogleButton({ clientId, disabled, done, failed }: { clientId: string; disabled?: boolean; done: (credential: string) => void | Promise<void>; failed: (message: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const go = async () => {
    setOpen(true);
    failed(null);
    try {
      const credential = await nativeGoogleSignIn(clientId);
      if (credential) await done(credential);
    } catch (e: any) {
      failed(e.message);
    } finally {
      setOpen(false);
    }
  };
  return (
    <button type="button" className="gnative" disabled={disabled || open} onClick={go}>
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span>Continue with Google</span>
    </button>
  );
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

  // Inside the iPhone app the sign-in goes through the app; Google's own button is not loaded at all there.
  const viaApp = nativeGoogle(cfg.googleIosClientId);
  useEffect(() => {
    if (!cfg.googleClientId || viaApp) return;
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
  }, [cfg.googleClientId, viaApp]);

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
        {viaApp ? <NativeGoogleButton clientId={cfg.googleIosClientId!} disabled={busy} failed={setError} done={(credential) => run(() => engine.loginGoogle(credential))} />
          : cfg.googleClientId ? <div ref={btn} className="gbtn" /> : <p className="muted small">Google sign-in is not configured on this server.</p>}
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
