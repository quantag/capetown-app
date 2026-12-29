// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { engine, withPasskeys } from '../lib/engine';
import { loadGis } from '../lib/gis';
import { nativeGoogle } from '../lib/nativeApp';
import { withConfirm } from '../lib/passkeys';
import { NativeGoogleButton, OutsideMark } from './Login';
import { OUTSIDE_NAME, outsideOffered, outsideReturn, outsideStart, type OutsideProof } from '../lib/outside';
import { I, Icon } from './icons';
import { dateTime } from '../lib/time';

interface Way { id: string; kind: 'google' | 'microsoft' | 'orcid' | 'dev'; email: string; addedAt: string; lastUsed: string | null; first: boolean }
interface Ways { signIns: Way[]; max: number; /** Only for an account made here: these open it too. */ passkeys?: { id: string; name: string }[] }
const KIND: Record<Way['kind'], string> = { google: 'Google', microsoft: 'Microsoft', orcid: 'ORCID', dev: 'Development login' };

/** Settings, Privacy and Security, Sign-in Methods: the ways that open this account; add another one, remove one. */
export function SignIns() {
  const [list, setList] = useState<Ways | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const run = async (f: () => Promise<Ways>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const l = await withConfirm(f);
      setList(l);
      // Made right here: this device has nothing to announce to itself.
      engine.noteSignIns(withPasskeys(l), true).catch(() => {});
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  // Also when another device of the account changed the list.
  const [, tick] = useState(0);
  useEffect(() => engine.subscribe(() => tick((n) => n + 1)), []);
  const changed = engine.signInsChangedAt;
  useEffect(() => { api<Ways>('GET', '/me/sign-ins').then(setList).catch((e) => setError(e.message)); }, [changed]);

  // Back from Microsoft or ORCID with an account to add. If the passkey has to confirm first and the browser
  // wants a press of a button for that, the result waits here for it (it is good for a few minutes).
  const [waiting, setWaiting] = useState<OutsideProof | null>(null);
  const addOutside = (proof: OutsideProof) => run(() => api<Ways>('POST', `/me/sign-ins/${proof.kind}`, { ticket: proof.ticket, verifier: proof.verifier })).then((ok) => setWaiting(ok ? null : proof));
  useEffect(() => {
    const r = outsideReturn('add');
    if (!r) return;
    if ('error' in r) return setError(r.error);
    addOutside(r);
  }, []);

  const addGoogle = (credential: string) => run(() => api<Ways>('POST', '/me/sign-ins/google', { credential }));
  const gbtn = useRef<HTMLDivElement>(null);
  const iosClient = engine.config?.googleIosClientId;
  const viaApp = nativeGoogle(iosClient);
  const full = !!list && list.signIns.length >= list.max;
  useEffect(() => {
    const id = engine.config?.googleClientId;
    if (!id || viaApp || !list || full) return;
    loadGis().then(() => {
      window.google.accounts.id.initialize({ client_id: id, callback: (r: { credential: string }) => addGoogle(r.credential) });
      if (gbtn.current) window.google.accounts.id.renderButton(gbtn.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'en' });
    }).catch((e) => setError(e.message));
  }, [!!list, full]);

  return (
    <div className="pagebody passkeys signins">
      <p className="muted small">
        These open your account. Each of them leads to this account only, and you can use whichever is at hand. We keep no password{list?.passkeys ? ': your passkeys open the account, and so does each service you add here.' : ': the service you choose confirms that it is you.'}
      </p>
      {list?.signIns.map((w) => (
        <div className="group item passkey" key={w.id}>
          <span className="pkicon"><Icon d={I.lock} size={20} /></span>
          <div className="grow">
            <b>{KIND[w.kind] ?? w.kind}</b>
            <div className="small">{w.email}</div>
            <div className="muted small">Added {new Date(w.addedAt).toLocaleDateString()}{w.lastUsed ? `, last used ${new Date(w.lastUsed).toLocaleDateString()}` : ''}</div>
          </div>
          {(list.signIns.length > 1 || !!list.passkeys?.length) && (
            <button className="link dangertext" name="removeway" disabled={busy} onClick={() => {
              if (confirm(`Remove ${KIND[w.kind] ?? w.kind} (${w.email})? It will no longer open this account. Used again later, it would start a new, empty account.`)) run(() => api<Ways>('DELETE', `/me/sign-ins/${w.id}`));
            }}>Remove</button>
          )}
        </div>
      ))}
      {!!list?.passkeys?.length && <p className="small" data-ownways>This account opens with your passkey{list.passkeys.length > 1 ? 's' : ''}: {list.passkeys.map((p) => p.name).join(', ')}. See Passkeys in Privacy and Security.</p>}
      {list && list.signIns.length === 1 && !list.passkeys && <p className="muted small">This is the only way into the account, so it cannot be removed.</p>}
      {list && !full && (
        <>
          <b>Add another one</b>
          <p className="muted small">Choose the {outsideOffered().length ? 'account' : 'Google account'} that should also open this account. If it already opens another account here, it has to be removed there first: accounts are not joined.</p>
          {viaApp ? <NativeGoogleButton clientId={iosClient!} disabled={busy} failed={setError} done={(credential) => { addGoogle(credential); }} /> : <div ref={gbtn} />}
          {waiting
            ? <button className="secondary outsidebtn" name="outsidefinish" disabled={busy} onClick={() => addOutside(waiting)}><OutsideMark kind={waiting.kind} />Confirm and add this {OUTSIDE_NAME[waiting.kind]} account</button>
            : outsideOffered().map((k) => (
              <button key={k} className="secondary outsidebtn" name={k} disabled={busy} onClick={() => { setError(null); outsideStart(k, 'add').catch((e) => setError(e.message)); }}><OutsideMark kind={k} />Continue with {OUTSIDE_NAME[k]}</button>
            ))}
          {engine.config?.devLogin && (
            <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(() => api<Ways>('POST', '/me/sign-ins/dev', { email })).then(() => setEmail('')); }}>
              <input name="wayemail" type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <button name="addway" disabled={busy}>Add</button>
            </form>
          )}
        </>
      )}
      {full && <p className="muted small">An account can have up to {list!.max}. Remove one to add another.</p>}
      {busy && <div className="spinner" />}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** A way to sign in that was added to the account or removed from it on another device. Stays until dismissed. */
export function SignInNotices({ onOpen }: { onOpen: (page: 'signins' | 'passkeys') => void }) {
  return <>{engine.signInNotices.map((n) => (
    <div className="addeddevice signinnotice" key={n.id} role="status">
      {n.what === 'added' && n.byKey
        ? <p><b>A new passkey was added with your recovery key</b>, noticed {dateTime(n.at)}. Not you? Remove it now, then make a new recovery key: the old one is used up.</p>
        : n.what === 'added'
        ? <p><b>{n.label}</b> was added as a way to sign in to your account, noticed {dateTime(n.at)}. Not you? Remove it.</p>
        : <p><b>{n.label}</b> no longer opens your account: it was removed, noticed {dateTime(n.at)}. Not you? Check your ways to sign in and your devices.</p>}
      <div className="row"><button className="secondary" onClick={() => onOpen(n.id.startsWith('pk:') ? 'passkeys' : 'signins')}>{n.id.startsWith('pk:') ? 'Passkeys' : 'Sign-in Methods'}</button><button className="link" name="dismisssignin" onClick={() => engine.dismissSignIn(n.id)}>It was me</button></div>
    </div>
  ))}</>;
}
