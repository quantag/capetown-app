// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isLocked, onLock } from '../lib/applock';
import { Unlock, useVault } from './VaultOpen';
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
/** A list of entries of the open Vault to pick one from: names, users and places, never a secret. Null: none picked. */
export function pickVault(items: PickItem[], title: string): Promise<string | null> {
  return new Promise((ok) => {
    const el = document.body.appendChild(document.createElement('div')), root = createRoot(el);
    let over = false;
    const end = (v: string | null) => { if (over) return; over = true; off(); ok(v); setTimeout(() => { root.unmount(); el.remove(); }); };
    const off = onLock(() => { if (isLocked()) end(null); });
    root.render(<Pick items={items} title={title} end={end} />);
  });
}
function Pick({ items, title, end }: { items: PickItem[]; title: string; end: (v: string | null) => void }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase(), shown = t ? items.filter((i) => `${i.name} ${i.user} ${i.site}`.toLowerCase().includes(t)) : items;
  return (
    <div className="backdrop top" onClick={() => end(null)}>
      <div className="modal vaskbox vpick" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header><b>{title}</b><button className="round flat" aria-label="Close" onClick={() => end(null)}><Icon d={I.close} /></button></header>
        <div className="body">
          {items.length > 6 && <input name="vault-picksearch" placeholder="Search" autoComplete="off" autoCapitalize="none" value={q} onChange={(e) => setQ(e.target.value)} />}
          {!items.length && <p className="muted" data-pickempty>The Vault has no such entry yet. Type it here once and it is kept there.</p>}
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
