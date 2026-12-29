// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import { isLocked, onLock } from '../lib/applock';
import { engine } from '../lib/engine';
import { LEND_MS, offer, onAsked, question, refuse, typed, give, type Asked } from '../lib/vault/lend';
import { FaceCancelled, faceName } from '../lib/vault/face';
import { endLease } from '../lib/vault/apps';
import { I, Icon } from './icons';
import './vault.css';

/**
 * Another device of mine is opening the Vault and needs this one's check (lib/vault/lend.ts). The question appears by
 * itself, but nothing starts by itself: the person presses, types the number that stands on the other device, and only
 * then the check comes. It appears only on a device that could answer, and not behind App Lock.
 */
export default function VaultLend() {
  const [q, setQ] = useState<(Asked & { vault: string; sid: string; name: string; called?: string }) | null>(null), [, draw] = useReducer((x: number) => x + 1, 0);
  const [step, setStep] = useState<'ask' | 'wait' | 'number' | 'done'>('ask'), [t, setT] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const now = useRef<string | null>(null);
  useEffect(() => {
    const look = async () => {
      const x = question();
      if (x?.n === now.current) return;
      if (!x) { now.current = null; setQ(null); return; }
      now.current = x.n;
      // A tool may have left the Vault open for a moment (lib/vault/apps.ts): another device's question finds it locked.
      endLease();
      const can = await import('../lib/vault/vault').then((v) => v.canLend(x.sids)).catch(() => null);
      const name = can && (await engine.otherDevices().catch(() => [])).find((d) => d.id === x.device)?.name;
      if (now.current !== x.n) return;
      setStep('ask'); setT(''); setErr(''); setBusy(false);
      // A device that the list of my devices does not name gets no answer.
      setQ(can && name ? { ...x, ...can, name } : null);
    };
    const f = () => void look();
    f(); onAsked.add(f);
    const off = onLock(draw), timer = setInterval(f, 3000);
    return () => { onAsked.delete(f); off(); clearInterval(timer); };
  }, []);
  // Answered: said for a moment, and the question itself is over by then.
  useEffect(() => { if (step !== 'done') return; const x = setTimeout(() => setStep('ask'), 4000); return () => clearTimeout(x); }, [step]);
  if (step === 'done') return <div className="toast" role="status" data-lent>Confirmed. Type the master password on the other device.</div>;
  if (!q || isLocked()) return null;
  const yes = async () => {
    setBusy(true); setErr(''); setStep('wait');
    try { if (await offer(q, q.vault, q.sid)) setStep('number'); else { setErr('The other device did not answer. Start again there.'); setStep('ask'); } } catch (e) { setErr((e as Error).message); setStep('ask'); }
    setBusy(false);
  };
  const go = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return;
    setBusy(true); setErr('');
    try {
      if (!(await typed(q, t))) { setQ(null); alert('That is not the number on the other device, so nothing was sent. If somebody else asked you to do this, remove devices that you do not know in Settings, Devices.'); return; }
      const d = await (await import('../lib/vault/vault')).secretFor(q.sid);
      if (!d) throw new Error('The check could not be used here. Open the Vault on this device first.');
      await give(q, t, d); d.s.fill(0);
      setStep('done');
    } catch (x) { setErr(x instanceof FaceCancelled ? 'Not confirmed. Try again.' : (x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="backdrop top">
      <form className="modal vaskbox" role="dialog" aria-label="Open the Vault on another device" data-lend onSubmit={go} autoComplete="off">
        <header><b>Vault</b></header>
        <div className="body vlock">
          <span className="vmark" aria-hidden="true"><Icon d={I.lock} size={34} /></span>
          <p>Another device of yours wants to open {q.called ? <>the Vault <b data-lend-vault>{q.called}</b></> : 'the Vault'}. It calls itself <b>{q.name}</b>.</p>
          {step !== 'number' ? <>
            <p className="small muted">Go on only if you are opening the Vault on that device right now.</p>
            {err && <p className="error small" role="alert">{err}</p>}
            <button type="button" className="vbig" name="lend-yes" disabled={busy} onClick={yes}>{busy ? 'One moment…' : 'Yes, that is me'}</button>
            <button type="button" className="secondary" name="lend-no" onClick={() => { refuse(q); setQ(null); }}>No</button>
          </> : <>
            <label className="vfield"><span>The number on the other device</span><input className="vnumber" name="lend-number" value={t} onChange={(e) => setT(e.target.value)} inputMode="numeric" autoComplete="off" maxLength={6} autoFocus /></label>
            {err && <p className="error small" role="alert">{err}</p>}
            <button className="vbig" name="lend-go" disabled={busy || t.replace(/\D/g, '').length !== 4}>{busy ? 'One moment…' : `Confirm with ${faceName()}`}</button>
            <button type="button" className="secondary" name="lend-no" onClick={() => { refuse(q); setQ(null); }}>Cancel</button>
          </>}
          <p className="small muted">The question ends after {LEND_MS / 60_000} minutes.</p>
        </div>
      </form>
    </div>
  );
}
