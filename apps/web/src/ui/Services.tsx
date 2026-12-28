// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import { myServices, noServices, saveServices, servicesOf, SERVICE_LEN, SERVICES_MAX, type Services } from '../lib/services';

/** The chips shown on a profile card and in Browse People. */
export function ServiceChips({ s, compact }: { s: Services; compact?: boolean }) {
  if (noServices(s)) return null;
  return (
    <div className={compact ? 'services compact' : 'services'}>
      {s.openToWork && <span className="chip work">Open to work</span>}
      {s.offers.length > 0 && <div className="chiprow"><span className="muted small chiplabel">Offers</span>{s.offers.map((x) => <span className="chip offer" key={x}>{x}</span>)}</div>}
      {s.needs.length > 0 && <div className="chiprow"><span className="muted small chiplabel">Needs</span>{s.needs.map((x) => <span className="chip need" key={x}>{x}</span>)}</div>}
    </div>
  );
}

/** On another person's profile card: what their public profile offers and needs, if anything. */
export function ServicesOf({ userId }: { userId: string }) {
  const [s, setS] = useState<Services | null>(null);
  useEffect(() => { setS(null); if (engine.config.services) servicesOf(userId).then(setS).catch(() => {}); }, [userId]);
  if (noServices(s)) return null;
  return <div className="group pad profileservices"><ServiceChips s={s!} /></div>;
}

function ListEditor({ name, label, hint, items, onChange }: { name: string; label: string; hint: string; items: string[]; onChange: (l: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t.length < 2 || items.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    onChange([...items, t]); setText('');
  };
  return (
    <div className="svcedit" data-list={name}>
      <b>{label}</b>
      <div className="chiprow">
        {items.map((x) => <span className="chip" key={x}>{x}<button type="button" className="chipx" aria-label={`Remove ${x}`} onClick={() => onChange(items.filter((y) => y !== x))}>×</button></span>)}
        {items.length === 0 && <span className="muted small">Nothing yet</span>}
      </div>
      {items.length < SERVICES_MAX && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input name={`${name}-new`} placeholder={hint} maxLength={SERVICE_LEN} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" name={`${name}-add`} className="secondary" disabled={text.trim().length < 2}>Add</button>
        </form>
      )}
    </div>
  );
}

/** In My Profile: edit what I offer, what I need, and "open to work". Only with a public profile and a @username. */
export function ServicesForm({ onError }: { onError: (m: string) => void }) {
  const me = engine.session!.user;
  const can = me.public && !!me.username;
  const [s, setS] = useState<Services | null>(null);
  const [saved, setSaved] = useState<Services | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (can) myServices().then((x) => { setS(x); setSaved(x); }).catch((e) => onError(e.message)); }, [can]);
  if (!can) return <p className="groupnote">Services are part of a public profile. Make your profile public (Privacy and Security) and choose a @username to list what you offer or need.</p>;
  if (!s) return <p className="groupnote">Loading…</p>;
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);
  return (
    <>
      <div className="group pad svcform">
        <label className="checkrow"><input type="checkbox" name="opentowork" checked={s.openToWork} onChange={(e) => setS({ ...s, openToWork: e.target.checked })} /> <span>Open to work</span></label>
        <ListEditor name="offers" label="I offer" hint="For example: web design" items={s.offers} onChange={(offers) => setS({ ...s, offers })} />
        <ListEditor name="needs" label="I need" hint="For example: a photographer" items={s.needs} onChange={(needs) => setS({ ...s, needs })} />
        <button name="saveservices" disabled={!dirty || busy} onClick={() => { setBusy(true); saveServices(s).then((x) => { setS(x); setSaved(x); }).catch((e) => onError(e.message)).finally(() => setBusy(false)); }}>{busy ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
      </div>
      <p className="groupnote"><b className="publictag">Public.</b> Unlike your chats, this is not encrypted: {engine.config.publicProfiles ? 'everyone can see it on your profile, also without an account, and in Browse People,' : 'everyone on GateCape can see it in Browse People and on your profile,'} and the server can read it. It is erased when you make your profile private, remove your @username or delete your account.</p>
    </>
  );
}
