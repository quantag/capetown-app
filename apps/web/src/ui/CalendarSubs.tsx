// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Found } from '../lib/calendar/dav';
import type { Secret } from '../lib/calendar/follow';
import { putSub, type Got, type Sub } from '../lib/calendar/subs';
import { clock } from '../lib/time';
import { I, Icon } from './icons';

/**
 * Calendars of other services that the person follows by address: the list, and the form for one more. They are
 * read-only here. The fetching (lib/calendar/follow.ts, with the code for the encrypted line) is loaded when it is
 * first used.
 */
const work = () => import('../lib/calendar/follow');
const COLOURS = ['Blue', 'Green', 'Orange', 'Red', 'Purple', 'Grey'];
const when = (t: number) => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return `${today ? 'today' : d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${clock(t)}`; };
export interface Followed { sub: Sub; got: Got | null }

export default function CalendarSubs({ list, secrets, onChanged, onClose }: { list: Followed[]; /** Secret addresses and account passwords read from the Vault, held while the calendar's window is open. */ secrets: Map<string, Secret>; onChanged: () => Promise<void> | void; onClose: () => void }) {
  const [form, setForm] = useState(list.length === 0), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [ask, setAsk] = useState<string | null>(null);
  const [address, setAddress] = useState(''), [name, setName] = useState(''), [colour, setColour] = useState(1), [secret, setSecret] = useState(false), [touched, setTouched] = useState(false);
  // A private link is ticked as secret by itself; the person can untick it.
  useEffect(() => { if (touched || !address.trim()) return; let on = true; void import('../lib/calendar/fetch').then((m) => { try { if (on) setSecret(m.looksSecret(m.calendarAddress(address))); } catch { /* not an address yet */ } }); return () => { on = false; }; }, [address, touched]);
  const run = async (what: string, f: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(what); setError(null);
    try { await f(); } catch (e) { setError((e as Error).message || 'That did not work.'); } finally { await onChanged(); setBusy(null); }
  };
  const add = () => run('add', async () => {
    const r = await (await work()).follow({ address, name, colour, secret });
    if (r.sub.vault) secrets.set(r.sub.id, r.address);
    setForm(false); setAddress(''); setName(''); setTouched(false); setSecret(false);
  });
  const again = () => run('all', async () => {
    const w = await work(), hidden = list.filter((x) => x.sub.vault && !secrets.has(x.sub.id)).map((x) => x.sub);
    // The Vault is asked once, for all of them.
    if (hidden.length) for (const [id, a] of await w.secretsOf(hidden)) secrets.set(id, a);
    let failed = 0, closed = 0;
    // Many calendars are spread over time: GateCape's server passes on so many requests a minute.
    const gap = list.length > 8 ? 3500 : 0; let n = 0;
    for (const { sub } of list) {
      const a = sub.vault ? secrets.get(sub.id) : undefined;
      if (sub.vault && !a) { closed++; continue; }
      if (gap && n++) await new Promise((r) => setTimeout(r, gap));
      await (sub.vault ? w.refreshSecret(sub, a!) : w.refresh(sub)).catch(() => { failed++; });
    }
    if (closed) throw new Error(closed === 1 ? 'What one calendar needs is no longer in the Vault, or names another site. Remove the calendar and add it again.' : `What ${closed} calendars need is no longer in the Vault. Remove them and add them again.`);
    if (failed) throw new Error(failed === 1 ? 'One calendar could not be fetched. Its line says why.' : `${failed} calendars could not be fetched. Their lines say why.`);
  });
  // An account at a calendar server (CalDAV): its calendars are found first, then the person picks.
  const [mode, setMode] = useState<'address' | 'account'>('address'), [server, setServer] = useState(''), [user, setUser] = useState(''), [password, setPassword] = useState('');
  const [found, setFound] = useState<Found | null>(null), [picked, setPicked] = useState<Set<string>>(new Set()), [other, setOther] = useState<string | null>(null), answer = useRef<((yes: boolean) => void) | null>(null);
  const say = (yes: boolean) => { answer.current?.(yes); answer.current = null; setOther(null); };
  const connect = () => run('connect', async () => {
    const f = await (await work()).connect(server, { user: user.trim(), password }, (host) => new Promise<boolean>((yes) => { answer.current = yes; setOther(host); }));
    setFound(f); setPicked(new Set(f.calendars.map((c) => c.path)));
  });
  const keep = () => run('add', async () => {
    const picks = found!.calendars.filter((c) => picked.has(c.path)).map((c, i) => ({ path: c.path, name: c.name, colour: (colour + i) % COLOURS.length, tag: c.tag }));
    const account = { user: user.trim(), password }, r = await (await work()).followAccount({ site: found!.site, account, picks });
    for (const s of r.subs) secrets.set(s.id, account);
    setForm(false); setFound(null); setPassword(''); setServer(''); setUser(''); setMode('address');
    if (r.failed) throw new Error(r.failed === 1 ? 'One calendar could not be fetched. Its line says why.' : `${r.failed} calendars could not be fetched. Their lines say why.`);
  });
  const toggle = (s: Sub) => run(s.id, () => { const { off: _o, ...rest } = s; return putSub(s.off ? rest : { ...s, off: true }); });
  const remove = (s: Sub) => run(s.id, async () => { setAsk(null); secrets.delete(s.id); await (await work()).unfollow(s); });

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal caldialog calsubs" role="dialog" aria-label="Calendars by address" onClick={(e) => e.stopPropagation()}>
        <header><b>Calendars by address</b><button type="button" className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {!form && <>
            <ul className="sublist">
              {list.map(({ sub, got }) => (
                <li key={sub.id} data-sub={sub.name} data-events={got?.events.length ?? 0} className={sub.off ? 'off' : ''}>
                  <span className="subdot" style={{ '--cal': `var(--cal${sub.colour + 1})` } as CSSProperties} />
                  <span className="grow">
                    <b>{sub.name}</b>
                    <span className="small muted">{sub.vault ? `${new URL(sub.site!).host} · ${sub.dav ? 'account, password in the Vault' : 'secret address in the Vault'}` : new URL(sub.address!).host}</span>
                    {got?.error ? <span className="small error" data-suberror>{got.error}</span>
                      : <span className="small muted">{got?.at ? `${got.events.length} ${got.events.length === 1 ? 'event' : 'events'} · fetched ${when(got.at)}${got.lost ? ` · ${got.lost} left out` : ''}` : 'Not fetched on this device yet'}</span>}
                  </span>
                  {ask === sub.id
                    ? <><button className="danger small" name="sub-drop" disabled={!!busy} onClick={() => void remove(sub)}>Remove</button><button className="secondary small" onClick={() => setAsk(null)}>Keep</button></>
                    : <><button className="secondary small" name="sub-show" role="switch" aria-checked={!sub.off} disabled={!!busy} onClick={() => void toggle(sub)}>{sub.off ? 'Show' : 'Hide'}</button><button className="round flat" name="sub-remove" aria-label={`Remove ${sub.name}`} disabled={!!busy} onClick={() => setAsk(sub.id)}><Icon d={I.trash} size={18} /></button></>}
                </li>
              ))}
            </ul>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="calacts">
              <button className="secondary" name="subs-refresh" disabled={!!busy} onClick={() => void again()}>{busy === 'all' ? 'Fetching…' : 'Fetch again'}</button>
              <button className="primary" name="subs-add" disabled={!!busy} onClick={() => { setError(null); setForm(true); }}>Add a calendar</button>
            </div>
            <p className="small muted">These calendars are read-only here. Those with a public address are fetched again by themselves while the Calendar is open; those with a secret address or an account when you press Fetch again, because the Vault asks you first.</p>
          </>}
          {form && <div className="seg calmode" role="tablist"><button type="button" role="tab" name="mode-address" aria-selected={mode === 'address'} className={mode === 'address' ? 'on' : ''} disabled={!!busy} onClick={() => { setError(null); setMode('address'); }}>By address</button><button type="button" role="tab" name="mode-account" aria-selected={mode === 'account'} className={mode === 'account' ? 'on' : ''} disabled={!!busy} onClick={() => { setError(null); setMode('account'); }}>Account (CalDAV)</button></div>}
          {form && mode === 'account' && !found && <form className="schedform" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
            <label>Calendar server<input name="dav-server" value={server} autoFocus inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="caldav.example.org" onChange={(e) => setServer(e.target.value)} /></label>
            <label>Name<input name="dav-user" value={user} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" onChange={(e) => setUser(e.target.value)} /></label>
            <label>Password<input name="dav-password" type="password" value={password} autoComplete="off" onChange={(e) => setPassword(e.target.value)} /></label>
            <p className="small muted">For a service that speaks CalDAV: your own server, Nextcloud, Fastmail, iCloud and others. Many want an app password here, made in the account{'\u2019'}s security settings. The name and password are kept in your Vault and nowhere else, and go to the calendar server only, over an encrypted line that GateCape{'\u2019'}s server cannot read. The calendars are read-only here: nothing is changed at the server.</p>
            {other && <div className="calother" role="alertdialog" aria-label="Another site"><p>Your calendars lie at another site: <b data-other>{other}</b>. Send the name and password there?</p><div className="calacts"><button type="button" className="secondary" name="dav-stay" onClick={() => say(false)}>No</button><button type="button" className="primary" name="dav-go" onClick={() => say(true)}>Yes, connect</button></div></div>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="calacts">
              {list.length > 0 && <button type="button" className="secondary" disabled={!!busy} onClick={() => { setError(null); setForm(false); }}>Back</button>}
              <button className="primary" name="dav-connect" disabled={!!busy || !server.trim() || !user.trim() || !password}>{busy === 'connect' ? 'Connecting…' : 'Connect'}</button>
            </div>
          </form>}
          {form && mode === 'account' && found && <form className="schedform" onSubmit={(e) => { e.preventDefault(); void keep(); }}>
            <p className="small muted">Calendars of {user.trim()} at {new URL(found.site).host}:</p>
            <ul className="sublist">{found.calendars.map((c) => <li key={c.path}><label className="caltick grow" data-dav={c.name}><input type="checkbox" className="tick" checked={picked.has(c.path)} onChange={(e) => setPicked((was) => { const n = new Set(was); if (e.target.checked) n.add(c.path); else n.delete(c.path); return n; })} /> {c.name}</label></li>)}</ul>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="calacts">
              <button type="button" className="secondary" disabled={!!busy} onClick={() => { setError(null); setFound(null); }}>Back</button>
              <button className="primary" name="dav-save" disabled={!!busy || picked.size === 0}>{busy === 'add' ? 'Fetching…' : picked.size === 1 ? 'Follow 1 calendar' : `Follow ${picked.size} calendars`}</button>
            </div>
          </form>}
          {form && mode === 'address' && <form className="schedform" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <label>Address<input name="sub-address" value={address} autoFocus inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://… or webcal://…" onChange={(e) => setAddress(e.target.value)} /></label>
            <label>Name (optional)<input name="sub-name" value={name} maxLength={60} placeholder="The calendar's own name" onChange={(e) => setName(e.target.value)} /></label>
            <div className="calcolours" role="radiogroup" aria-label="Colour">{COLOURS.map((n, i) => <button key={n} type="button" role="radio" aria-checked={colour === i} aria-label={n} title={n} style={{ '--cal': `var(--cal${i + 1})` } as CSSProperties} onClick={() => setColour(i)} />)}</div>
            <label className="caltick"><input type="checkbox" className="tick" name="sub-secret" checked={secret} onChange={(e) => { setTouched(true); setSecret(e.target.checked); }} /> This address is secret (a private link)</label>
            <p className="small muted">{secret ? 'A secret address is kept in your Vault and nowhere else. The calendar is fetched when you ask for it.' : 'The address is kept with the Calendar\u2019s settings, on your devices only.'} The calendar is fetched from this device over an encrypted line through GateCape{'\u2019'}s server, which sees the name of the site and nothing of the address or the calendar.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="calacts">
              {list.length > 0 && <button type="button" className="secondary" disabled={!!busy} onClick={() => { setError(null); setForm(false); }}>Back</button>}
              <button className="primary" name="sub-save" disabled={!!busy || !address.trim()}>{busy === 'add' ? 'Fetching…' : 'Subscribe'}</button>
            </div>
          </form>}
        </div>
      </div>
    </div>
  );
}
