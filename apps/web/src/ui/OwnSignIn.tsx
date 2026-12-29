// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine } from '../lib/engine';
import { goOnAt, realBrowser, wayOut } from '../lib/leaveApp';
import { newRecoveryKey, proofName, saveRecoveryKey } from '../lib/ownSign';
import { newcomerSkin } from '../lib/theme';
import { CODE_FIELD } from './Login';

type Run = (f: () => Promise<void>) => void;

/** A new account: a name, then the device's own check. `to`: the profile whose Message was pressed; the chat opens right after. */
export function OwnForm({ busy, run, to }: { busy: boolean; run: Run; to?: string }) {
  const [name, setName] = useState('');
  return (
    <form className="ownnew" onSubmit={(e) => { e.preventDefault(); run(async () => { await engine.loginNew(name.trim(), !!to); if (to) newcomerSkin(); }); }}>
      <input name="ownname" placeholder="Your name" aria-label="Your name" maxLength={40} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
      <button disabled={busy || !name.trim()}>Continue</button>
      <p className="muted small">New here? Your name and {proofName()} are all it takes. There is no password.</p>
    </form>
  );
}

/** Inside another app's window, where neither passkeys nor Google work: the way to the same address in the real browser. */
export function LeaveApp({ to, onStay }: { to?: string; onStay: () => void }) {
  const url = goOnAt(!!to);
  const [copied, setCopied] = useState(false);
  const [tried, setTried] = useState(false);
  const copy = () => navigator.clipboard.writeText(url).then(() => setCopied(true)).catch(() => prompt('Copy this link', url));
  return (
    <div className="leaveapp" data-leaveapp>
      <h2>Continue in {realBrowser()}</h2>
      <p className="muted">{to ? `To write to @${to}, open` : 'Open'} this page in {realBrowser()}. The window of this app cannot sign you in.</p>
      <a className="button" href={wayOut(url)} onClick={() => setTimeout(() => setTried(true), 1500)}>Open in {realBrowser()}</a>
      <p className={tried ? 'leavehint' : 'leavehint muted small'}>{tried ? 'Still here? ' : 'Or: '}press the three dots <b>⋯</b> at the edge of this window and choose <b>Open in browser</b>.</p>
      <button className="secondary" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
      <button className="link" onClick={onStay}>Try here anyway</button>
    </div>
  );
}

/** Every passkey is lost: the recovery key lets this device make a new one. */
export function RecoverForm({ busy, run, onBack }: { busy: boolean; run: Run; onBack: () => void }) {
  const [key, setKey] = useState('');
  return (
    <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(() => engine.loginWithKey(key)); }}>
      <p className="muted">Enter your recovery key. Then confirm with {proofName()}: this device gets a new passkey for your account, and the key is used up.</p>
      <input name="recoverykey" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-X" {...CODE_FIELD} value={key} onChange={(e) => setKey(e.target.value)} required />
      <button disabled={busy || key.replace(/[^A-Za-z0-9]/g, '').length < 26}>Continue</button>
      <p className="muted small">Your chats are on your devices only. Approve this one on another device that has them, or start with an empty list.</p>
      <button type="button" className="link" onClick={onBack}>Back</button>
    </form>
  );
}

/** Makes a recovery key and shows it once. It counts only after its end was typed, so an old key is not lost to one nobody wrote down. */
export function RecoveryKeyMake({ onDone }: { onDone: (saved: boolean) => void }) {
  const [key] = useState(newRecoveryKey);
  const [typed, setTyped] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = key.replace(/-/g, '').slice(-4);
  const save = async () => {
    setBusy(true);
    setError(null);
    try { await saveRecoveryKey(key); engine.recoveryKeySaved(); onDone(true); } catch (e: any) { setError(e.message); setBusy(false); }
  };
  return (
    <div className="backdrop top">
      <div className="modal confirm codes" role="dialog" aria-label="Recovery key">
        {!asking ? (
          <>
            <b>Your recovery key</b>
            <p className="muted small">It lets you back into your account when you have lost every device. Keep it away from this device, for example on paper. It is shown only this once, and we cannot read it.</p>
            <pre className="codelist" data-recoverykey>{key}</pre>
            <p className="small">If you lose all your devices, your passkey and this key, nobody can give you the account back.</p>
            <button className="secondary" onClick={() => navigator.clipboard?.writeText(key).catch(() => {})}>Copy</button>
            <button onClick={() => setAsking(true)}>I saved it</button>
            <button className="link" onClick={() => onDone(false)}>Not now</button>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <b>Check what you saved</b>
            <p className="muted small">Type the last 4 characters of the key.</p>
            <input name="keyend" maxLength={5} {...CODE_FIELD} value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button disabled={busy || typed.toUpperCase().replace(/[^A-Z0-9]/g, '') !== end}>Done</button>
            <button type="button" className="link" onClick={() => setAsking(false)}>Show the key again</button>
            {error && <p className="error">{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
}

/** Over the chats until the account has a recovery key; "Later" puts it away until the app is opened again. */
export function RecoveryKeyLine() {
  const [making, setMaking] = useState(false);
  const [later, setLater] = useState(false);
  if (making) return <RecoveryKeyMake onDone={() => setMaking(false)} />;
  if (!engine.needsRecoveryKey || later) return null;
  return (
    <div className="addeddevice recoverykeyline" role="status">
      <p><b>Save your recovery key.</b> Without it, a lost phone can mean a lost account.</p>
      <div className="row"><button className="secondary" name="makekey" onClick={() => setMaking(true)}>Show the key</button><button className="link" onClick={() => setLater(true)}>Later</button></div>
    </div>
  );
}
