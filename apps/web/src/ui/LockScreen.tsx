// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { lockConfig, resetLockAfterSignIn, unlock, unlockWithBiometric, waitSeconds } from '../lib/applock';
import { NativeGoogleButton } from './Login';
import { loadGis } from '../lib/gis';
import { nativeGoogle } from '../lib/nativeApp';
import { listPasskeys } from '../lib/passkeys';
import { Icon, I } from './icons';

/** Shown in front of the app while App Lock is closed. Calls still ring; answering needs the unlock first. */
export function LockScreen() {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState('');
  const [, tick] = useState(0);
  const wait = waitSeconds();
  useEffect(() => { if (!wait) return; const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, [wait > 0]);
  const cred = lockConfig()?.cred;
  const ringing = [...engine.conversations.values()].some((c) => !c.left && c.activeCall && c.activeCall.from !== engine.me?.id && Date.now() - c.activeCall.at < 45_000);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!code || busy || wait) return;
    setBusy(true);
    setError(null);
    const ok = await unlock(code).catch(() => false);
    setBusy(false);
    setCode('');
    if (!ok) setError(waitSeconds() ? null : 'Wrong passcode.');
  };
  const bio = async () => {
    setError(null);
    try { if (!(await unlockWithBiometric())) setError('That did not work. Use the passcode.'); } catch { setError('That did not work. Use the passcode.'); }
  };
  const proved = async (how: { email: string } | { credential: string }) => {
    setBusy(true);
    setError(null);
    try {
      if (await engine.proveOwner(how)) await resetLockAfterSignIn();
      else setError('That is a different account. Sign in with the account that is open on this device.');
    } catch (err: any) {
      setError(err.message);
    }
    setBusy(false);
  };
  const [erase, setErase] = useState(false);
  // Whether the account has a passkey decides what "forgot" can offer.
  const [hasPasskeys, setHasPasskeys] = useState<boolean | null>(null);
  useEffect(() => {
    if (!forgot) return;
    listPasskeys().then((l) => setHasPasskeys(l.passkeys.length > 0)).catch(() => setHasPasskeys(false));
  }, [forgot]);
  const gbtn = useRef<HTMLDivElement>(null);
  const iosClient = engine.config?.googleIosClientId;
  const viaApp = nativeGoogle(iosClient);
  useEffect(() => {
    const id = engine.config?.googleClientId;
    if (!forgot || !id || !hasPasskeys || viaApp) return;
    loadGis().then(() => {
      window.google.accounts.id.initialize({ client_id: id, callback: (r: { credential: string }) => proved({ credential: r.credential }) });
      if (gbtn.current) window.google.accounts.id.renderButton(gbtn.current, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'en' });
    }).catch((e) => setError(e.message));
  }, [forgot, hasPasskeys]);

  return (
    <div className="lockscreen" role="dialog" aria-label="CapeTown is locked">
      <div className="lockcard">
        <div className="lockicon"><Icon d={I.lock} size={34} /></div>
        <h2>CapeTown is locked</h2>
        {ringing && <p className="lockcall">Incoming call. Unlock to answer.</p>}
        {!forgot ? (
          <>
            <form onSubmit={submit}>
              <input name="passcode" type="password" inputMode="text" autoComplete="off" autoFocus placeholder="Passcode" value={code} disabled={busy || wait > 0} onChange={(e) => setCode(e.target.value)} />
              <button disabled={busy || !code || wait > 0}>Unlock</button>
            </form>
            {wait > 0 && <p className="muted small">Too many wrong tries. Try again in {wait > 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait} seconds`}.</p>}
            {cred && <button className="secondary" name="biometric" onClick={bio}>Use fingerprint or face</button>}
            {error && <p className="error">{error}</p>}
            <button className="link" onClick={() => { setForgot(true); setError(null); }}>Forgot passcode?</button>
          </>
        ) : (
          <>
            {hasPasskeys === null && <div className="spinner" />}
            {hasPasskeys && (
              <>
                <p className="muted small">Sign in to your account once more and confirm with your passkey to remove the passcode. Your chats and history on this device stay as they are.</p>
                {viaApp ? <NativeGoogleButton clientId={iosClient!} disabled={busy} failed={setError} done={(credential) => proved({ credential })} /> : <div ref={gbtn} />}
                {engine.config?.devLogin && (
                  <form className="devlogin" onSubmit={(e) => { e.preventDefault(); proved({ email }); }}>
                    <input type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                    <button disabled={busy}>Sign in</button>
                  </form>
                )}
              </>
            )}
            {hasPasskeys === false && (
              <p className="muted small">Without the passcode, the only way back in is to erase CapeTown on this device and sign in again. A passkey on your account would let you keep everything, but this account has none.</p>
            )}
            {error && <p className="error">{error}</p>}
            {hasPasskeys !== null && (erase
              ? (
                <>
                  <p className="small">Erase all chats, history and keys of this account on this device? Your other devices keep theirs. If this is your only device, the history is gone for good.</p>
                  <div className="row"><button className="flat" onClick={() => setErase(false)}>Cancel</button><button className="danger" name="erase" disabled={busy} onClick={() => { setBusy(true); engine.logout(); }}>Erase and Sign Out</button></div>
                </>
              )
              : <button className="link danger" name="askerase" onClick={() => setErase(true)}>Erase CapeTown on this device</button>)}
            <button className="link" onClick={() => { setForgot(false); setError(null); }}>Back</button>
          </>
        )}
      </div>
    </div>
  );
}
