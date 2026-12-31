// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dateTime } from '../lib/time';
import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import { QrPicture } from './LinkDevice';

/**
 * Which account this is, said so that two accounts of one person with the same name cannot be mixed up: the name, the
 * @username and the address of the sign-in that opened it. Shown only after signing in, to the one who signed in.
 */
function Account({ out }: { out?: boolean }) {
  const u = engine.session!.user;
  return (
    <div className="devacct" data-account>
      <b>{u.name}</b>{u.username ? <span> @{u.username}</span> : <span className="muted"> (no @username)</span>}
      {u.email && <div className="muted small">{u.email}</div>}
      {out && <button className="link" name="other-account" onClick={() => engine.logout()}>Not this account? Sign out and choose another</button>}
    </div>
  );
}

/** Shown when the user already has an identity and this browser is new or waiting for approval. */
export function DeviceSetup() {
  const s = engine.session!;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Let in by a scan: the other device finishes by itself. If it does not, the usual screen with the code follows.
  const [joining, setJoining] = useState(engine.qrJoining);
  useEffect(() => {
    if (!joining) return;
    const t = setTimeout(() => { engine.qrJoining = false; setJoining(false); }, 45_000);
    return () => clearTimeout(t);
  }, [joining]);
  const [confirmReset, setConfirmReset] = useState(false);

  const pending = engine.resetPending?.mine ? engine.resetPending : null;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (s.deviceId) return;
    const check = () => { setNow(Date.now()); engine.checkPendingReset().catch(() => {}); };
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, [s.deviceId]);

  useEffect(() => {
    if (!s.deviceId) return;
    const t = setInterval(() => engine.refreshMe().catch(() => {}), joining ? 1500 : 5000);
    return () => clearInterval(t);
  }, [s.deviceId, joining]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (joining && !s.approved) return (
    <div className="center">
      <div className="card">
        <h2>Adding this device</h2>
        <p>Joining this account. Keep GateCape open on both devices.</p>
        <Account />
        <div className="spinner" />
        <button className="link" onClick={() => engine.logout()}>Cancel</button>
      </div>
    </div>
  );

  if (s.deviceId && !s.approved) {
    return (
      <div className="center">
        <div className="card">
          <h2>Approve this device</h2>
          <p>This device asks to join the account:</p>
          <Account out />
          <p>On a device where you're already signed in to GateCape, open <b>Settings → Devices</b>, press <b>Scan QR code</b> and point its camera here:</p>
          {engine.pendingQr() && <QrPicture text={engine.pendingQr()} />}
          <p>Or type this code there:</p>
          <div className="linkcode">{s.linkCode}</div>
          <p className="muted small">The other device signs this device's key with your identity key, so your contacts don't see a new identity.</p>
          <div className="spinner" />
          <button className="link" onClick={() => engine.logout()}>Sign out</button>
        </div>
      </div>
    );
  }

  if (pending) {
    const due = new Date(pending.effectiveAt).getTime() <= now;
    return (
      <div className="center">
        <div className="card">
          <h2>New identity requested</h2>
          {due ? <p>The waiting time is over. You can start your new identity now.</p> : (
            <>
              <p>For your safety this takes effect on <b>{dateTime(pending.effectiveAt)}</b>. Your other devices were told and can cancel it.</p>
              <p className="muted small">Come back to this browser then and stay signed in here. If you find one of your devices before that, cancel the reset there and link this browser to it instead.</p>
            </>
          )}
          <button className="danger" disabled={busy || !due} onClick={() => run(() => engine.registerDevice({ reset: true }))}>Start a new identity</button>
          {error && <p className="error">{error}</p>}
          <button className="link" onClick={() => engine.logout()}>Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <div className="center">
      <div className="card">
        <h2>Welcome back, {s.user.name}</h2>
        <Account out />
        <p>This browser is new. Choose how to set it up:</p>
        <button disabled={busy} onClick={() => run(() => engine.registerDevice())}>Link to my other device</button>
        <p className="muted small">Recommended. You'll approve it from a device you already use, which then copies your chats and history here, end-to-end encrypted.</p>
        {!confirmReset ? (
          <button className="secondary" disabled={busy} onClick={() => setConfirmReset(true)}>I lost my other devices</button>
        ) : (
          <div className="warn">
            <p>Starting a new identity signs out all your other devices. Your contacts will see that your security key changed. Old history can't be recovered. If your account still has devices, it takes effect after 24 hours and those devices can cancel it.</p>
            <button className="danger" disabled={busy} onClick={() => run(() => engine.registerDevice({ reset: true }))}>Start a new identity</button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="link" onClick={() => engine.logout()}>Sign out</button>
      </div>
    </div>
  );
}
