// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { addPasskey, listPasskeys, newRecoveryCodes, passkeysSupported, removePasskey, renamePasskey, type PasskeyList } from '../lib/passkeys';
import { deviceLabel } from '../lib/ownSign';
import { engine } from '../lib/engine';
import { RecoveryKeyMake } from './OwnSignIn';
import { I, Icon } from './icons';

/** Settings, Privacy and Security, Passkeys: add, rename and remove passkeys, and manage recovery codes. */
export function Passkeys() {
  const [list, setList] = useState<PasskeyList | null>(null);
  const [name, setName] = useState(deviceLabel());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [asking, setAsking] = useState<'first' | null>(null);
  const [making, setMaking] = useState(false);
  const load = () => listPasskeys().then(setList).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  /** A change made right here needs no notice on this device; the others announce it. */
  const tellNoOne = async () => { await engine.noteSignIns(undefined, true).catch(() => {}); };
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const add = () => run(async () => {
    setAsking(null);
    const c = await addPasskey(name.trim() || deviceLabel());
    if (c) setCodes(c);
    if (list?.own) await tellNoOne();
  });

  if (!passkeysSupported()) return <div className="pagebody"><p className="muted">This browser does not support passkeys.</p></div>;
  const has = (list?.passkeys.length ?? 0) > 0;
  return (
    <div className="pagebody passkeys">
      <p className="muted small">
        A passkey uses Face ID, Touch ID, Windows Hello or a security key. {list?.own ? 'It is how you open your account: there is no password. Add one on every device you use.' : 'With one on your account, signing in needs Google and the passkey, so a stolen Google account is not enough. A passkey can also sign you in on its own.'}
      </p>
      {list && !has && <p className="muted">No passkeys yet.</p>}
      {list?.passkeys.map((p) => (
        <div className="group item passkey" key={p.id}>
          <span className="pkicon"><Icon d={I.lock} size={20} /></span>
          <div className="grow">
            <b>{p.name}</b>
            <div className="muted small">Added {new Date(p.createdAt).toLocaleDateString()}{p.lastUsed ? `, last used ${new Date(p.lastUsed).toLocaleDateString()}` : ''}</div>
          </div>
          <button className="link" disabled={busy} onClick={() => { const n = prompt('Name for this passkey', p.name)?.trim(); if (n) run(() => renamePasskey(p.id, n)); }}>Rename</button>
          {!(list.only && list.passkeys.length === 1) && <button className="link dangertext" disabled={busy} onClick={() => {
            const last = list.passkeys.length === 1;
            if (confirm(last ? `Remove "${p.name}"? It is your only passkey: your account then opens with your other ways to sign in alone, and the recovery codes or key stop working.` : `Remove "${p.name}"?`)) run(async () => { await removePasskey(p.id); if (list.own) await tellNoOne(); });
          }}>Remove</button>}
        </div>
      ))}
      <label className="small muted">Name for the new passkey
        <input name="passkeyname" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
      <button disabled={busy || !list} onClick={() => (has || list?.own ? add() : setAsking('first'))}>Add a passkey</button>
      {list?.own && (
        <div className="recovery">
          <b>Recovery key</b>
          <p className={`small ${list.recoveryKeyAt ? 'muted' : 'error'}`}>{list.recoveryKeyAt ? `Made ${new Date(list.recoveryKeyAt).toLocaleDateString()}. It lets you add a new passkey if you lose every device. A new key replaces it.` : 'You have none. If you lose every device, nobody can give you the account back.'}</p>
          <button className="secondary" name="newkey" disabled={busy} onClick={() => setMaking(true)}>{list.recoveryKeyAt ? 'New recovery key' : 'Make a recovery key'}</button>
        </div>
      )}
      {making && <RecoveryKeyMake onDone={() => { setMaking(false); void load(); }} />}
      {has && !list?.own && (
        <div className="recovery">
          <b>Recovery codes</b>
          <p className={`small ${list!.recoveryCodesLeft <= 2 ? 'error' : 'muted'}`}>
            {list!.recoveryCodesLeft} of 8 left. Each one signs you in once if you lose every passkey.
            {list!.recoveryCodesLeft === 0 ? ' You have none left: without a passkey you could not sign in.' : ''}
          </p>
          <button className="secondary" disabled={busy} onClick={() => { if (confirm('Make new recovery codes? The old ones stop working.')) run(async () => setCodes(await newRecoveryCodes())); }}>New recovery codes</button>
        </div>
      )}
      {busy && <div className="spinner" />}
      {error && <p className="error">{error}</p>}

      {asking === 'first' && (
        <div className="backdrop" onClick={() => setAsking(null)}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Before you turn this on</b>
            <p className="muted small">After this, signing in on a new device needs this passkey. If you lose it, the only way in is one of the recovery codes you get in the next step. Without both, nobody can open the account, including us.</p>
            <button onClick={add}>Continue</button>
            <button className="link" onClick={() => setAsking(null)}>Cancel</button>
          </div>
        </div>
      )}
      {codes && (
        <div className="backdrop top">
          <div className="modal confirm codes">
            <b>Save your recovery codes</b>
            <p className="muted small">They are shown only this once. Keep them somewhere safe that is not this device, for example printed or in a password manager.</p>
            <pre className="codelist">{codes.join('\n')}</pre>
            <button className="secondary" onClick={() => navigator.clipboard?.writeText(codes.join('\n')).catch(() => {})}>Copy</button>
            <button onClick={() => setCodes(null)}>I saved them</button>
          </div>
        </div>
      )}
    </div>
  );
}
