// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useReducer, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { engine } from '../lib/host';
import { dbName } from '../lib/accounts';
import { FaceCancelled, faceMaybe, faceName } from '../lib/vault/face';
import { ask, type Question } from '../lib/vault/lend';
import {
  allowPlain, begunHere, checked, checkedThere, checkHere, closeSecrets, dropDraft, keepHere, look, lock, openByFace, ownHere, NoCheck, type NoWhy, onVault, openByCode, openByPassword, openOnce, refuseNewer, secretsAgain, Shut, secretsOpen, setBegun, touch, type Look,
} from '../lib/vault/vault';
import { COMMON_SAYS, isCommon, makeMaster, masterFault, masterWeak } from '../lib/vault/words';
import { I, Icon } from './icons';
import './vault.css';

/** The Vault's lock: the check of this device or of another one, then the master password; or the recovery code. Used by the Vault's own window and by the small one over other tools (VaultAsk.tsx). */

export const NO_HELP = { autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'off', spellCheck: false, 'data-1p-ignore': '', 'data-lpignore': 'true', 'data-bwignore': '' } as const;
export const says = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** The person's own names, which make a poor password. */
export const ownWords = (): string[] => [engine.me?.name, engine.me?.username, engine.me?.email].flatMap((x) => (x ?? '').split(/[\s@._-]+/));

/** A field for a password, with an eye to look at it. The browser is asked not to keep, check or complete it. */
export function Secret({ value, onValue, label, ...more }: { value: string; onValue: (v: string) => void; label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [seen, setSeen] = useState(false);
  return (
    <label className="vfield"><span>{label}</span>
      <span className="veye"><input {...NO_HELP} {...more} autoComplete="new-password" type={seen ? 'text' : 'password'} value={value} onChange={(e) => onValue(e.target.value)} />
        <button type="button" className="round flat" aria-label={seen ? 'Hide' : 'Show'} aria-pressed={seen} onClick={() => setSeen(!seen)}><Icon d={I.eye} size={20} /></button></span>
    </label>
  );
}
/** This device made a passkey but gave no key for it: not offered again at every opening. */
const NO_FACE = () => `${dbName()}.vault-noface`;
export const noFace = () => { try { return !!localStorage.getItem(NO_FACE()); } catch { return false; } };
export const setNoFace = (on: boolean, why?: NoWhy) => { try { if (on) localStorage.setItem(NO_FACE(), why ?? '1'); else { localStorage.removeItem(NO_FACE()); /* The person asks for a new try: one new passkey may be made then. */ if (begunHere()?.none) setBegun(null); } } catch { /* private mode */ } };
/** Which step of the check failed on this device, in words. Empty: it was never tried and failed here. */
export function noFaceSays(): string {
  let why = ''; try { why = localStorage.getItem(NO_FACE()) ?? ''; } catch { /* private mode */ }
  const name = faceName();
  if (why === 'refused') return `${name} made the passkey for the Vault, and when the Vault asked it for the key, it showed an error or was cancelled.`;
  if (why === 'none-refused') return `${name} made the passkey without the part that gives a key for encryption, and asking it for the key all the same ended in an error or was cancelled.`;
  if (why === 'none-made') return `The passkey was made, but the place that keeps it said that it gives no key for encryption. Passkeys kept in some password managers and browser profiles can't do that.`;
  if (why === 'none-used') return `The passkey was made and ${name} confirmed, but no key for encryption came with the answer.`;
  return why ? `${name} was asked on this device and did not give the Vault its key.` : '';
}
/** Whether this device has a check that can protect the Vault. Null: not known yet. */
export function useCan(): [boolean | null, (v: boolean, why?: NoWhy) => void] {
  const [can, setCan] = useState<boolean | null>(null);
  useEffect(() => { let on = true; void faceMaybe().then((v) => { allowPlain(!(v && !noFace())); if (on) setCan(v && !noFace()); }); return () => { on = false; }; }, []);
  return [can, (v, why) => { setNoFace(!v, why); allowPlain(!v); setCan(v); }];
}
/**
 * The check of this device was tried and did not come to an end: the system showed an error, or the person gave up. A page
 * is not told which. So there is always a way on without it: this device is then confirmed by another one, like one
 * that has no check.
 */
export function NoHello({ onNone, children }: { onNone: () => void; children: string }) {
  return <button type="button" className="link" name="vault-no-face" onClick={onNone}>{faceName()} does not work here? {children}</button>;
}
export const account = () => engine.me?.name ?? '';
/** The name a Vault has when the person gave it none, and the one offered for a new Vault. */
export const vaultName = (n?: string) => n || `Vault of ${engine.me?.username ? `@${engine.me.username}` : account() || 'mine'}`;

/** Choosing a master password, twice, with a suggestion for those who want one. */
export function NewMaster({ button, busy, both = true, onDone }: { button: string; busy: boolean; both?: boolean; onDone: (p: string) => void }) {
  const [p, setP] = useState(''), [again, setAgain] = useState(''), [idea, setIdea] = useState(''), [err, setErr] = useState('');
  /** The password that the person was warned of. It is theirs to choose: the same once more is taken. */
  const [warned, setWarned] = useState<{ p: string; says: string } | null>(null), warn = warned?.p === p ? warned.says : '';
  // Loaded early: after a pause between the press and the check some browsers refuse the check.
  useEffect(() => { void isCommon('').catch(() => {}); }, []);
  const go = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return;
    const bad = masterFault(p, ownWords(), both) ?? (p !== again ? 'The two passwords are not the same.' : null);
    setErr(bad ?? ''); if (bad) return;
    const says = warn ? null : masterWeak(p, ownWords(), both) ?? ((await isCommon(p)) ? COMMON_SAYS : null);
    if (says) setWarned({ p, says }); else onDone(p);
  };
  return (
    <form className="vform" onSubmit={go} autoComplete="off">
      <Secret label="New master password" name="vault-new" value={p} onValue={setP} />
      <Secret label="The same once more" name="vault-again" value={again} onValue={setAgain} />
      {idea
        ? <p className="videa"><b>{idea}</b><span className="small muted">Write it down and type it above.</span></p>
        : <button type="button" className="link" name="vault-idea" onClick={() => setIdea(makeMaster())}>Suggest one</button>}
      {err && <p className="error small" role="alert">{err}</p>}
      {warn && !err && <p className="vwarn small" role="alert" data-weak>{warn} You can use it anyway: it is your choice.</p>}
      <button name="vault-set" disabled={busy || !p}>{busy ? 'One moment…' : warn && !err ? 'Use it anyway' : button}</button>
    </form>
  );
}

export function useVault(): { at: Look | null; again: () => Promise<Look | null> } {
  const [at, setAt] = useState<Look | null>(null), [, draw] = useReducer((x: number) => x + 1, 0), live = useRef(true);
  const again = useCallback(async () => { const l = await look().catch(() => null); if (live.current && l) setAt(l); return l; }, []);
  useEffect(() => {
    live.current = true; void again();
    const off = onVault(() => { draw(); void again(); });
    const used = () => touch();
    // Out of sight: what was shown is hidden, and the next secret asks again.
    const hid = () => { if (document.hidden) { closeSecrets(); draw(); } };
    const wiped = () => { dropDraft(); lock(); };
    // Reading is use too: a wheel or a finger that scrolls, not only a press.
    const USE = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
    for (const e of USE) window.addEventListener(e, used, { capture: true, passive: true }); document.addEventListener('visibilitychange', hid); engine.wipeListeners.add(wiped);
    return () => { live.current = false; off(); for (const e of USE) window.removeEventListener(e, used, { capture: true }); document.removeEventListener('visibilitychange', hid); engine.wipeListeners.delete(wiped); };
  }, [again]);
  return { at, again };
}

/**
 * The first half of opening, done on another device of mine: this one shows a number, the other one asks for it and for
 * its check. `onDone`: the secret is here, and the master password comes next.
 */
export function AskOther({ sids, onDone, once }: { sids: string[]; onDone: () => void; once?: boolean }) {
  const [state, setState] = useState<'' | 'wait' | 'no'>(''), [number, setNumber] = useState(''), [err, setErr] = useState(''), q = useRef<Question | null>(null), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; q.current?.end(); }; }, []);
  const go = async () => {
    setErr(''); setNumber(''); setState('wait');
    try {
      const x = await ask(sids, (t) => { if (live.current) setNumber(t); });
      if (!live.current) { x.end(); return; }
      q.current = x;
      const d = await x.answer;
      if (!live.current) { d?.s.fill(0); return; }
      if (d) { checkedThere(d); d.s.fill(0); onDone(); } else setState('no');
    } catch (e) { if (live.current) { setErr(says(e)); setState(''); } }
  };
  return (
    <div className="vlock" data-ask-other>
      {state === 'wait' ? (number
        ? <><p>Type this number on your other device and confirm there.</p><p className="vcode" data-number>{number}</p></>
        : <p role="status">Open GateCape on your phone or another device where you have used this Vault. It asks there whether that is you.</p>)
        : <p>{state === 'no' ? 'It was not confirmed. The other device must be connected, and the Vault must have been opened on it before.' : once ? 'To open the Vault on this device for the first time, confirm once on your phone or another device where you have used it. After that the master password alone opens it here.' : 'To open the Vault here, confirm on your phone or another device where you have used it.'}</p>}
      {err && <p className="error small" role="alert">{err}</p>}
      {state !== 'wait' ? <button className="vbig" name="vault-ask" onClick={go}>{state === 'no' ? 'Ask again' : 'Ask my other device'}</button> : <button className="link" name="vault-ask-end" onClick={() => q.current?.end()}>Stop</button>}
    </div>
  );
}

/**
 * Nothing starts by itself here: neither the check nor a question. The person presses first. That is safer when a link
 * has opened the window, and browsers want a press before the check anyway.
 */
export function Unlock({ at, why, onOpen, onCode, code: given }: { at: Look; why?: string; onOpen: (told?: string) => void; onCode?: (code: string) => void; code?: string }) {
  const [p, setP] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [there, setThere] = useState(false), [can, setCan] = useCan();
  const [failed, setFailed] = useState(false), [lost, setLost] = useState(!!given), [code, setCode] = useState(given ?? ''), others = engine.otherDeviceCount() > 0, [, draw] = useReducer((x: number) => x + 1, 0);
  /** The check on this device, or the answer of another one. */
  const here = at.face && !there, own = at.own && !here, asks = at.both && !here && !own && !checked(at.sids);
  /** The check alone opens it here; `pw`: this time with the master password. */
  const [pw, setPw] = useState(false), quick = at.quick && !!can && here && !pw;
  const byFace = () => run(async () => { if ((await openByFace()) === 'open') { onOpen(); return; } setPw(true); setErr('The master password is needed this once: the Vault was changed on another device of yours, or this device has to learn it anew.'); });
  const run = async (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setErr('');
    try { await f(); } catch (e) {
      if (e instanceof NoCheck) { setCan(false, e.why); setErr(`${noFaceSays()} So it can't protect the Vault on this device now. To go on without it, press the button once more.`); }
      else { setErr(e instanceof FaceCancelled ? 'Not confirmed. Try again.' : says(e)); if (e instanceof FaceCancelled) setFailed(true); }
    }
    setBusy(false);
  };
  const byPassword = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    // The check comes first, right after the press; the slow step with the password follows.
    if (at.both && !checked(at.sids)) { if (own ? !(await ownHere()) : !here || !(await checkHere())) { setThere(true); setErr('This device can\'t confirm this time.'); return; } }
    // The other device has confirmed already. If the check of this one can't be set up now, the Vault opens all the same, and that is said afterwards.
    let told: string | undefined;
    if (at.both && !here && can) try { await keepHere(account()); } catch (e) { if (!(e instanceof NoCheck) || !checked(at.sids)) throw e; setCan(false, e.why); told = `The Vault is open. ${noFaceSays()} So this device can't protect it by itself yet, and your other device confirms each time.`; }
    const r = await openByPassword(p);
    if (r === 'open') { setP(''); onOpen(told); return; }
    if (r === 'check') { setErr('That took too long. Please confirm once more.'); return; }
    setErr(r === 'old' ? 'That was the password before the change.' : 'That is not the master password.');
  }); };
  const byCode = (next: string) => run(async () => { const c = await openByCode(code, next, account()); if (c) onCode!(c); else setErr('This recovery code does not open the Vault.'); });
  const once = () => run(async () => { if (await openOnce(code)) onOpen(); else setErr('This recovery code does not open the Vault.'); });
  const refuseIt = () => run(async () => { await refuseNewer(); setThere(false); lock(); });
  return (
    <div className="vlock">
      <span className="vmark" aria-hidden="true"><Icon d={I.lock} size={34} /></span>
      <p className="vname" data-vault-name><b>{vaultName(at.name)}</b><span className="small muted">{[account(), engine.me?.username && `@${engine.me.username}`].filter(Boolean).join(' · ')}</span></p>
      {why && <p>{why}</p>}
      {lost ? (
        <>
          <p className="small muted">{can ? 'Type the recovery code that you wrote down, and choose a new master password. You get a new code then; this one ends.' : 'Type the recovery code that you wrote down. This device has no fingerprint, face or PIN check that can protect the Vault, so it opens only to read. The code stays good: use it again on a phone to choose a new master password.'}</p>
          <label className="vfield"><span>Recovery code</span><input {...NO_HELP} name="vault-code" value={code} onChange={(e) => setCode(e.target.value)} /></label>
          {can ? <NewMaster button={`Open with ${faceName()}`} busy={busy} onDone={byCode} /> : <button name="vault-once" disabled={busy || !code} onClick={once}>{busy ? 'Opening…' : 'Open to read'}</button>}
          {err && <p className="error small" role="alert">{err}</p>}
          {failed && can && <NoHello onNone={() => { setCan(false); setErr(''); }}>Open it to read instead</NoHello>}
          <button className="link" onClick={() => { setLost(false); setErr(''); }}>Back</button>
          <p className="small muted">No code either? Then nobody can open this Vault, GateCape can't either.</p>
        </>
      ) : (
        <>
          {at.coming && <p>Your Vault has come from your other device.</p>}
          {at.newer && <div className="vnote"><p>The Vault was changed on your other device: a new master password, or the move to {faceName()} together with the password. If you did not do that, somebody else has: remove devices you don't know in Settings, Devices.</p><button type="button" className="link" name="vault-refuse" onClick={refuseIt}>I did not change it, open what is on this device</button></div>}
          {quick ? <button name="vault-face" className="vbig" disabled={busy} onClick={() => void byFace()}>{busy ? 'Opening…' : `Open with ${faceName()}`}</button>
          : asks ? (others ? <AskOther key={at.sids.join()} sids={at.sids} once={can === false} onDone={() => { setErr(''); draw(); }} /> : <p>This device can't confirm it, and you have no other device in your account. The recovery code opens the Vault.</p>) : (
            <form className="vform" onSubmit={byPassword} autoComplete="off">
              {at.both && !here && !own && <p className="small muted" data-confirmed>Confirmed on your other device.{can ? ` From now on ${faceName()} is asked here.` : ''}</p>}
              <Secret label="Master password" name="vault-password" value={p} onValue={setP} />
              <button name="vault-open" className="vbig" disabled={busy || !p}>{busy ? 'Opening…' : at.both && (here || can) ? `Open with ${faceName()}` : 'Open'}</button>
            </form>)}
          {err && <p className="error small" role="alert">{err}</p>}
          {failed && can && at.both && !here && checked(at.sids) && <NoHello onNone={() => { setCan(false); setErr(''); }}>Go on without it on this device</NoHello>}
          {quick && <button type="button" className="link" name="vault-use-password" onClick={() => { setPw(true); setErr(''); }}>Use the master password</button>}
          {here && !quick && others && <button type="button" className="link" name="vault-there" onClick={() => { setThere(true); setErr(''); }}>Confirm on another device</button>}
          {there && at.face && <button type="button" className="link" onClick={() => { setThere(false); setErr(''); }}>Confirm on this device</button>}
          {onCode && <button type="button" className="link" name="vault-lost" onClick={() => { setLost(true); setErr(''); }}>I have only the recovery code</button>}
        </>
      )}
    </div>
  );
}

/** Runs what needs the secrets. If they are closed, the check comes first, or the whole opening. */
export function useSecrets(at: Look | null) {
  const [ask, setAsk] = useState<(() => void) | null>(null), [err, setErr] = useState('');
  const withSecrets = useCallback(async (f: () => unknown) => {
    setErr('');
    const run = async () => { try { await f(); } catch (e) { if (e instanceof Shut) setAsk(() => () => void run()); else setErr(says(e)); } };
    if (secretsOpen()) return run();
    try { if (await secretsAgain()) return run(); } catch (e) { if (e instanceof FaceCancelled) return; setErr(says(e)); return; }
    setAsk(() => () => void run());
  }, []);
  const dialog = ask && at && (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setAsk(null); }}>
      <div className="modal vaskbox" role="dialog" aria-label="Open the Vault" onClick={(e) => e.stopPropagation()}>
        <div className="body"><Unlock at={at} onOpen={() => { const go = ask; setAsk(null); go(); }} /><button className="secondary" onClick={() => setAsk(null)}>Cancel</button></div>
      </div>
    </div>
  );
  return { withSecrets, dialog, err, setErr };
}
