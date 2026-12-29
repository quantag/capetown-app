// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type ReactNode } from 'react';
import { needAccount } from '../lib/guest';
import { makePassword, RECIPE, strength, WEAK, type Recipe } from '../lib/vault/words';
import { Full } from './Full';
import { I, Icon } from './icons';
import './vault.css';

/**
 * The Vault on the public page: an example to look around in. A real Vault holds secrets, and it is made only in an
 * account (its key belongs to the messenger's address and to the person's devices), so nothing typed here is kept
 * anywhere: the entries are made up, live in this window only, and every step that would keep something asks for the
 * sign-in. The password maker is the real one. It draws with the Vault's own styles, so it looks like the real window.
 */
type Kind = 'password' | 'ssh' | 'note';
interface Example { id: string; kind: Kind; name: string; user?: string; site?: string; secret: string; note?: string; print?: string }
const KIND: Record<Kind, { one: string; many: string; secret: string }> = {
  password: { one: 'Password', many: 'Passwords', secret: 'Password' }, ssh: { one: 'SSH key', many: 'SSH keys', secret: 'Private key' }, note: { one: 'Note', many: 'Notes', secret: '' },
};
const EXAMPLES: Example[] = [
  { id: '1', kind: 'password', name: 'Harbour Bakery shop', user: 'nomvula\u0040example.org', site: 'shop.example.org', secret: 'k7#Vd2pQ-wz8Lm4t!Rsa', note: 'The account for flour orders. Renews every March.' },
  { id: '2', kind: 'password', name: 'Mail', user: 'nomvula\u0040example.org', site: 'mail.example.org', secret: 'T9v-pLq3!xWm6#Zk2dHb' },
  { id: '3', kind: 'password', name: 'Old forum', user: 'nomvula', site: 'forum.example.net', secret: 'summer2019', note: 'Weak, and used twice: "Check my passwords" finds such ones.' },
  { id: '4', kind: 'ssh', name: 'Web server', user: 'deploy', site: 'web.example.org', secret: '-----BEGIN OPENSSH PRIVATE KEY-----\n(an example, no real key)\n-----END OPENSSH PRIVATE KEY-----', print: 'SHA256:Example0000000000000000000000000000000000' },
  { id: '5', kind: 'note', name: 'Wi-Fi of the shop', secret: '', note: 'Network: HarbourBakery\nPassword: fresh-bread-every-day' },
];
const HUES = ['#2f7dd1', '#2b8a57', '#b4552d', '#7a4fc0', '#b03a6b', '#0f7c86', '#8a6a12'];
const KEY = <><circle cx="8" cy="15" r="4" /><path d="M11 12l8.500-8.500M16 7l3 3M13.500 9.500l2 2" /></>;
const Mark = ({ x }: { x: Example }) => <span className="vletter" aria-hidden="true" style={{ background: HUES[[...x.name].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length] }}>{x.kind === 'password' ? [...x.name][0]?.toUpperCase() : <Icon d={x.kind === 'note' ? I.file : KEY} size={20} />}</span>;
const KEEP = 'A Vault of your own is made in GateCape, with a free account: on a phone it opens with its fingerprint, face or PIN check, on a computer whose check can\u2019t do that with a master password that only you know, and nothing in it can be read by our server.';
const ask = () => void needAccount(KEEP);

export default function VaultTry({ onClose }: { onClose: () => void }) {
  const [at, setAt] = useState<string | 'maker' | null>(null), [q, setQ] = useState(''), [kind, setKind] = useState<Kind | null>(null), [note, setNote] = useState<string | null>(null);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 4000); return () => clearTimeout(t); }, [note]);
  const one = EXAMPLES.find((x) => x.id === at);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = EXAMPLES.filter((x) => (!kind || x.kind === kind) && words.every((w) => `${x.name} ${x.user ?? ''} ${x.site ?? ''}`.toLowerCase().includes(w)));
  const copy = (text: string, name: string) => navigator.clipboard.writeText(text).then(() => setNote(`${name} copied. It is an example.`), () => setNote('This browser did not let the page copy.'));
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal vault" translate="no" data-vault-try onClick={(e) => e.stopPropagation()}>
        <header>
          {at && <button className="round flat" aria-label="Back" name="vault-back" onClick={() => setAt(null)}><Icon d={I.back} /></button>}
          <b>{one ? one.name : at === 'maker' ? 'Make a password' : 'Example Vault'}</b>
          <Full app="vault" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {!at && <>
            <p className="vnote" data-vault-example>An example to look around in: these entries are made up, and nothing you do here is kept. <button className="link" name="vault-own" onClick={ask}>Make a Vault of my own</button></p>
            <div className="vtop">
              <input type="search" name="vault-search" aria-label="Search the Vault" placeholder="Search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
              <button name="vault-add" onClick={ask}><Icon d={I.plus} size={18} /> Add</button>
            </div>
            <div className="vchips" role="group" aria-label="Kind"><button aria-pressed={!kind} onClick={() => setKind(null)}>All</button>{(Object.keys(KIND) as Kind[]).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND[k].many}</button>)}</div>
            <div className="vlist">{shown.map((x) => (
              <div key={x.id} className="vrow" data-entry={x.name}>
                <button className="rowbtn" name="vault-item" onClick={() => setAt(x.id)}><Mark x={x} /><span className="grow"><span className="rowtitle">{x.name}</span><span className="small muted">{x.user || x.site || KIND[x.kind].one}</span></span></button>
                {x.kind !== 'note' && <button className="round flat" name="vault-copy" aria-label={`Copy the ${KIND[x.kind].secret.toLowerCase()} of ${x.name}`} title={`Copy ${KIND[x.kind].secret.toLowerCase()}`} onClick={() => void copy(x.secret, KIND[x.kind].secret)}><Icon d={I.copy} size={20} /></button>}
              </div>))}</div>
            {!shown.length && <p className="muted vempty">Nothing found.</p>}
            <button className="secondary" name="vault-maker" onClick={() => setAt('maker')}>Make a strong password</button>
            <button className="secondary" name="vault-import" onClick={ask}>Bring my passwords from another manager</button>
          </>}
          {one && <Entry x={one} onCopy={copy} />}
          {at === 'maker' && <Maker onCopy={copy} />}
        </div>
        {note && <p className="vsay" role="status">{note}</p>}
      </div>
    </div>
  );
}

function Entry({ x, onCopy }: { x: Example; onCopy: (text: string, name: string) => void }) {
  const [seen, setSeen] = useState(false), k = KIND[x.kind];
  const Line = ({ name, children, copy }: { name: string; children: ReactNode; copy?: string }) => <div className="vline"><span className="small muted">{name}</span><span className="vvalue">{children}</span>{copy !== undefined && <button className="round flat" aria-label={`Copy ${name.toLowerCase()}`} title="Copy" onClick={() => onCopy(copy, name)}><Icon d={I.copy} size={20} /></button>}</div>;
  return (
    <div className="ventry">
      {x.user && Line({ name: 'User name', children: x.user, copy: x.user })}
      {x.kind !== 'note' && Line({ name: k.secret, copy: x.secret, children: <span className={`vsecret${x.kind === 'password' ? '' : ' long'}`} data-secret>{seen ? x.secret : '••••••••••••'}</span> })}
      {x.site && Line({ name: 'Site', children: x.site })}
      {x.print && Line({ name: 'Fingerprint', children: x.print })}
      {seen ? x.note && Line({ name: 'Notes', children: <span className="vtext" data-note>{x.note}</span> }) : <p className="small muted">Notes are hidden too.</p>}
      {x.kind === 'password' && seen && strength(x.secret) < WEAK && <p className="vwarn">This password is easy to guess.</p>}
      <button className="vbig" name="vault-show" onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button>
      <p className="small muted">In your own Vault, Show and Copy ask for the fingerprint or face check of your device first, or for your master password.</p>
      <div className="vtwo">
        <button className="secondary" name="vault-edit" onClick={ask}>Change</button>
        <button className="secondary" name="vault-delete" onClick={ask}>Delete</button>
      </div>
    </div>
  );
}

/** The Vault's own password maker. What it makes is shown and can be copied, and is kept nowhere. */
function Maker({ onCopy }: { onCopy: (text: string, name: string) => void }) {
  const [r, setR] = useState<Recipe>(RECIPE), [p, setP] = useState(() => makePassword(RECIPE));
  const change = (next: Recipe) => { setR(next); setP(makePassword(next)); };
  return (
    <div className="ventry">
      <div className="vline"><span className="small muted">Password</span><span className="vvalue"><span className="vsecret" data-made>{p}</span></span><button className="round flat" aria-label="Copy password" title="Copy" onClick={() => onCopy(p, 'Password')}><Icon d={I.copy} size={20} /></button></div>
      <label className="small muted">Length: {r.length}<input type="range" name="vault-length" min={8} max={40} value={r.length} onChange={(e) => change({ ...r, length: Number(e.target.value) })} /></label>
      <label className="check"><input type="checkbox" className="tick" name="vault-digits" checked={r.digits} onChange={(e) => change({ ...r, digits: e.target.checked })} /> Digits</label>
      <label className="check"><input type="checkbox" className="tick" name="vault-signs" checked={r.signs} onChange={(e) => change({ ...r, signs: e.target.checked })} /> Signs</label>
      <button className="vbig" name="vault-again" onClick={() => setP(makePassword(r))}>Another one</button>
      <button className="secondary" name="vault-keep" onClick={ask}>Keep it in my Vault</button>
      <p className="small muted">Made on this device, with the random numbers of your browser. It goes to no server.</p>
    </div>
  );
}
