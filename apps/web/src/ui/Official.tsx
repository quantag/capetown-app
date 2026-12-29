// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine } from '../lib/engine';
import { addPasskey, passkeysSupported } from '../lib/passkeys';
import { isOfficial } from '../lib/official';
import { I, Icon } from './icons';

/** The mark next to the official account's name. Shown only when id and identity key match the build. */
export function OfficialMark({ userId, label }: { userId: string | null | undefined; label?: boolean }) {
  if (!isOfficial(userId)) return null;
  return <span className={label ? 'official label' : 'official'} title="Official GateCape account"><Icon d={I.tick} size={label ? 14 : 12} />{label && 'Official GateCape account'}</span>;
}

/**
 * First start of the official account: it was opened with a one-time code, and the server lets it do nothing
 * until it has a passkey. From then on the passkey is how it signs in.
 */
export function PasskeyFirst() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      setCodes((await addPasskey('First passkey')) ?? []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="center">
      <div className="card login passkeyfirst">
        <img src="/icon-192.png" width={72} height={72} alt="" />
        {codes ? (
          <>
            <h1>Passkey added</h1>
            <p className="muted">From now on this account opens with the passkey: on the sign-in screen choose Continue with a passkey. Add a second one, on a security key, in Settings.</p>
            {codes.length > 0 && <>
              <p className="muted small">These codes confirm sensitive actions when the passkey is not at hand. They are shown once. Print them and keep them offline.</p>
              <pre className="codelist">{codes.join('\n')}</pre>
            </>}
            <button onClick={() => engine.passkeyAdded().catch((e) => setError(e.message))}>Continue</button>
          </>
        ) : (
          <>
            <h1>Protect this account</h1>
            <p className="muted">This is the official GateCape account. The one-time code has been used up. Add a passkey now: it is the only way to open the account again.</p>
            {passkeysSupported()
              ? <button disabled={busy} onClick={add}>Add a passkey</button>
              : <p className="error">This browser has no passkeys. Use a current browser.</p>}
            <button className="link" onClick={() => engine.logout()}>Cancel and sign out</button>
          </>
        )}
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

/**
 * A device that joined the official account with a code from another device, right after it was approved there:
 * for a few minutes it may save a passkey of its own, so next time it opens the account without a code.
 */
export function PasskeyOffer() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await addPasskey('Added with a code');
      setDone(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="center">
      <div className="card login passkeyoffer">
        <img src="/icon-192.png" width={72} height={72} alt="" />
        {done ? (
          <>
            <h1>Passkey added</h1>
            <p className="muted">Next time this device opens the account with Continue with a passkey.</p>
            <button onClick={() => engine.dismissPasskeyOffer()}>Continue</button>
          </>
        ) : (
          <>
            <h1>This device is approved</h1>
            <p className="muted">Add a passkey kept on this device now, so it can open the account again by itself. This is possible for a few minutes and works once.</p>
            {passkeysSupported()
              ? <button disabled={busy} onClick={add}>Add a passkey</button>
              : <p className="error">This browser has no passkeys.</p>}
            <button className="link" onClick={() => engine.dismissPasskeyOffer()}>Not now</button>
          </>
        )}
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
