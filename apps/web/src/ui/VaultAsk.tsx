// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { isLocked, onLock } from '../lib/applock';
import { NO_HELP, Secret, Unlock, says, useVault } from './VaultOpen';
import { I, Icon } from './icons';

/** The Vault's lock over another tool (lib/vault/apps.ts). It shows nothing of the Vault, only what it is opened for. */
export function askVault(why: string): Promise<boolean> {
  return new Promise((ok) => {
    const el = document.body.appendChild(document.createElement('div')), root = createRoot(el);
    let over = false;
    const end = (v: boolean) => { if (over) return; over = true; off(); ok(v); setTimeout(() => { root.unmount(); el.remove(); }); };
    // App Lock covers the app: this window lies outside of it and must not stay.
    const off = onLock(() => { if (isLocked()) end(false); });
    root.render(<Ask why={why} end={end} />);
  });
}
function Ask({ why, end }: { why: string; end: (v: boolean) => void }) {
  const { at } = useVault();
  return (
    <div className="backdrop top" onClick={() => end(false)}>
      <div className="modal vaskbox" role="dialog" aria-label="Open the Vault" onClick={(e) => e.stopPropagation()}>
        <header><b>Vault</b><button className="round flat" aria-label="Close" onClick={() => end(false)}><Icon d={I.close} /></button></header>
        <div className="body">{at && (at.here || at.coming
          ? <Unlock at={at} why={why} onOpen={() => end(true)} />
          : <p>There is no Vault on this device yet. Make one in Apps, Tools, Vault, and then come back here.</p>)}</div>
      </div>
    </div>
  );
}

export interface PickItem { id: string; name: string; user: string; site: string; /** Above zero: it looks made for this place. */ fit: number }
/** A new entry, typed right in the list: what is known of it before, and how it is put into the Vault (gives its id). */
export interface PickNew { name: string; user: string; make: (d: { name: string; user: string; secret: string }) => Promise<string> }
/** A list of entries of the open Vault to pick one from: names, users and places, never a secret. With `fresh`, a new one can be made there and is picked at once. Null: none picked. */
export function pickVault(items: PickItem[], title: string, fresh?: PickNew): Promise<string | null> {
  return new Promise((ok) => {
    const el = document.body.appendChild(document.createElement('div')), root = createRoot(el);
    let over = false;
    const end = (v: string | null) => { if (over) return; over = true; off(); ok(v); setTimeout(() => { root.unmount(); el.remove(); }); };
    const off = onLock(() => { if (isLocked()) end(null); });
    root.render(<Pick items={items} title={title} fresh={fresh} end={end} />);
  });
}
function Pick({ items, title, fresh, end }: { items: PickItem[]; title: string; fresh?: PickNew; end: (v: string | null) => void }) {
  const [q, setQ] = useState(''), [adding, setAdding] = useState(false);
  if (adding && fresh) return <Fresh fresh={fresh} onBack={() => setAdding(false)} end={end} />;
  const t = q.trim().toLowerCase(), shown = t ? items.filter((i) => `${i.name} ${i.user} ${i.site}`.toLowerCase().includes(t)) : items;
  return (
    <div className="backdrop top" onClick={() => end(null)}>
      <div className="modal vaskbox vpick" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header><b className="grow">{title}</b>{fresh && <button className="round flat" name="vault-pickadd" aria-label="Add a new one" title="Add a new one" onClick={() => setAdding(true)}><Icon d={I.plus} /></button>}<button className="round flat" aria-label="Close" onClick={() => end(null)}><Icon d={I.close} /></button></header>
        <div className="body">
          {items.length > 6 && <input name="vault-picksearch" placeholder="Search" autoComplete="off" autoCapitalize="none" value={q} onChange={(e) => setQ(e.target.value)} />}
          {!items.length && <p className="muted" data-pickempty>{fresh ? 'The Vault has no such entry yet. Add one with the plus.' : 'The Vault has no such entry yet. Type it here once and it is kept there.'}</p>}
          <div className="vpicklist">
            {shown.map((i) => (
              <button key={i.id} type="button" className="rowbtn" name="vault-pick" data-pick={i.name} onClick={() => end(i.id)}>
                <span className="grow"><span className="rowtitle">{i.name}</span><span className="small muted">{[i.user, i.site.replace(/^(ssh|mail):\/\//, '')].filter(Boolean).join(' · ') || 'No user or place named'}</span></span>
                {i.fit > 0 && <span className="small vpickfit">Fits</span>}
              </button>
            ))}
            {!!items.length && !shown.length && <p className="muted small">Nothing found.</p>}
          </div>
          <button type="button" className="secondary" onClick={() => end(null)}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
/** A new password: kept in the Vault that is open for this choice, and picked. A press beside the window does not throw away what was typed. */
function Fresh({ fresh, onBack, end }: { fresh: PickNew; onBack: () => void; end: (v: string | null) => void }) {
  const [name, setName] = useState(fresh.name), [user, setUser] = useState(fresh.user), [secret, setSecret] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = async (e: FormEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (busy || !name.trim() || !secret) return;
    setBusy(true); setErr('');
    try { end(await fresh.make({ name: name.trim(), user: user.trim(), secret })); } catch (x) { setErr(says(x)); setBusy(false); }
  };
  return (
    <div className="backdrop top" onClick={(e) => e.stopPropagation()}>
      <form className="modal vaskbox" role="dialog" aria-label="New password" data-picknew autoComplete="off" onSubmit={go}>
        <header><button type="button" className="round flat" name="vault-newback" aria-label="Back" disabled={busy} onClick={onBack}><Icon d={I.back} /></button><b className="grow">New password</b><button type="button" className="round flat" aria-label="Close" disabled={busy} onClick={() => end(null)}><Icon d={I.close} /></button></header>
        <div className="body vform">
          <label className="vfield"><span>Name</span><input {...NO_HELP} name="vault-newname" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} autoFocus={!name} /></label>
          <label className="vfield"><span>User</span><input {...NO_HELP} name="vault-newuser" maxLength={320} value={user} onChange={(e) => setUser(e.target.value)} /></label>
          <Secret label="Password" name="vault-newsecret" value={secret} onValue={setSecret} autoFocus={!!name} />
          {err && <p className="error small" role="alert">{err}</p>}
          <button name="vault-newsave" disabled={busy || !name.trim() || !secret}>{busy ? 'One moment\u2026' : 'Keep in the Vault and use'}</button>
        </div>
      </form>
    </div>
  );
}
