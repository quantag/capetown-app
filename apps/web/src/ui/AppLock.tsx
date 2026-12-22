// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import { IDLE_CHOICES, addBiometric, biometricsSupported, checkPasscode, disableLock, enableLock, lockConfig, lockNow, onLock, removeBiometric, setIdle, waitSeconds } from '../lib/applock';

const idleLabel = (m: number) => (m === 0 ? 'Only when the app is closed' : m === 1 ? 'After 1 minute' : m === 60 ? 'After 1 hour' : `After ${m} minutes`);

/** Settings page for App Lock: a passcode in front of the app on this device. */
export function AppLock() {
  const [, force] = useState(0);
  useEffect(() => onLock(() => force((x) => x + 1)), []);
  const cfg = lockConfig();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [idle, setIdleChoice] = useState(5);
  const [cur, setCur] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);
  useEffect(() => { biometricsSupported().then(setBio); }, []);
  const run = async (f: () => Promise<void>) => { setBusy(true); setError(null); try { await f(); } catch (e: any) { setError(e.message); } setBusy(false); };

  const note = (
    <p className="groupnote">
      App Lock asks for a passcode when CapeTown is opened on this device, and again after a while without use. Calls still ring while it is locked, and notifications name nobody.
      It keeps out someone who picks up your unlocked phone or computer. It is a lock on the app, not extra encryption: it does not stop someone who can copy this browser's data and knows how to read it.
      The lock belongs to this account on this device; your other accounts and devices have their own.
      If you forget the passcode: with a passkey on your account you can remove it and keep everything. Without a passkey the only way back in is to erase CapeTown on this device and sign in again, so consider adding a passkey first.
    </p>
  );

  if (!cfg) return (
    <>
      <form className="group pad applock" onSubmit={(e) => { e.preventDefault(); if (a.length < 4) return setError('Use at least 4 characters.'); if (a !== b) return setError('The two passcodes are not the same.'); run(async () => { await enableLock(a, idle); setA(''); setB(''); }); }}>
        <label>Passcode<input name="newpass" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} placeholder="At least 4 characters" /></label>
        <label>Repeat it<input name="newpass2" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <label>Lock<select name="idle" value={idle} onChange={(e) => setIdleChoice(Number(e.target.value))}>{IDLE_CHOICES.map((m) => <option key={m} value={m}>{idleLabel(m)}</option>)}</select></label>
        {error && <p className="error">{error}</p>}
        <button disabled={busy || !a || !b}>Turn On App Lock</button>
      </form>
      {note}
    </>
  );

  const withCurrent = (f: () => Promise<void>) => run(async () => {
    if (waitSeconds()) throw new Error(`Too many wrong tries. Try again in ${waitSeconds()} seconds.`);
    if (!(await checkPasscode(cur))) throw new Error('Wrong passcode.');
    setCur('');
    await f();
  });
  return (
    <>
      <div className="group pad applock">
        <div className="row between"><b>App Lock is on</b><button className="secondary" name="locknow" onClick={() => lockNow()}>Lock Now</button></div>
        <label>Lock<select name="idle" value={cfg.idle} onChange={(e) => setIdle(Number(e.target.value))}>{IDLE_CHOICES.map((m) => <option key={m} value={m}>{idleLabel(m)}</option>)}</select></label>
        {bio && (cfg.cred
          ? <div className="row between"><span>Fingerprint or face unlock is on</span><button className="link danger" onClick={() => run(removeBiometric)}>Remove</button></div>
          : <button className="secondary" name="addbio" disabled={busy} onClick={() => run(() => addBiometric(engine.me?.name ?? 'CapeTown'))}>Unlock with Fingerprint or Face</button>)}
      </div>
      <div className="group pad applock">
        <label>Current passcode<input name="curpass" type="password" autoComplete="off" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
        <label>New passcode<input name="newpass" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} placeholder="Leave empty to keep it" /></label>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button disabled={busy || !cur || a.length < 4} onClick={() => withCurrent(async () => { await enableLock(a, cfg.idle); setA(''); })}>Change Passcode</button>
          <button className="danger" name="lockoff" disabled={busy || !cur} onClick={() => withCurrent(disableLock)}>Turn Off</button>
        </div>
      </div>
      {note}
    </>
  );
}
