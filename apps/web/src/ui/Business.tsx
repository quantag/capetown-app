// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import './business.css';
import defaultCover from '../assets/profile/cover.jpg';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  ABOUT_LEN, ADDRESS_LEN, answer, CATEGORIES, clock, coverOf, create, DAY_NAME, DAYS, invite, load, minutes, NAME_LEN, remove, removeCover, rename, report as reportBusiness,
  ROLE_CAN, ROLE_NAME, saveCover, saveLogo, savePage, setRole, takeOut, type Business, type Day, type Hours, type Member, type PageInput, type Role, type Shown,
} from '../lib/business';
import { engine, type MyBusiness } from '../lib/engine';
import { REASONS } from '../lib/moderation';
import { withConfirm } from '../lib/passkeys';
import { squarePhoto } from '../lib/photo';
import { profileLink } from '../lib/profileLink';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { BusinessInfo, BusinessMark } from './BusinessInfo';
import { convTitle } from './convNames';
import { I, Icon } from './icons';
import { Modal } from './Modal';
import { go as goTo } from './profileBus';
import { PageCover } from './PageCover';

const spansText = (s: [number, number][]) => s.map(([a, b]) => `${clock(a)}-${clock(b === 1440 ? 0 : b)}`).join(', ');
/** "09:00-13:00, 14:00-18:00" as spans; null when it cannot be read. Empty: closed that day. */
function spansOf(text: string): [number, number][] | null {
  const out: [number, number][] = [];
  for (const part of text.split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})$/.exec(part);
    const a = m ? minutes(m[1]!) : null, b = m ? minutes(m[2]!, true) : null;
    if (a === null || b === null || a >= b || (out.length && out[out.length - 1]![1] > a)) return null;
    out.push([a, b]);
  }
  return out.length <= 3 ? out : null;
}
const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

/** Settings, Businesses: the ones I run or work in, invitations, and making a new one. */
export default function Businesses({ onOpenChat, start }: { onOpenChat: (convId: string) => void; start?: string }) {
  useEngine();
  const [at, setAt] = useState<string | null>(start ?? null);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { engine.syncBusiness().catch((e) => setError(e.message)); }, []);
  const list = engine.myBusinesses, invited = list.filter((b) => b.state === 'invited'), mine = list.filter((b) => b.state === 'member');
  const reply = async (b: MyBusiness, accept: boolean) => {
    setError(null); setBusy(b.id);
    try { await answer(b.id, accept); await engine.syncBusiness(); if (accept) setAt(b.id); } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  if (at && mine.some((b) => b.id === at)) return <Manage id={at} onBack={() => setAt(null)} onOpenChat={onOpenChat} />;
  if (making) return <NewBusiness onBack={() => setMaking(false)} onMade={(id) => { setMaking(false); setAt(id); }} />;
  return (
    <div data-businesses>
      {error && <p className="error">{error}</p>}
      {invited.length > 0 && (
        <>
          <h5 className="grouptitle">Invitations</h5>
          <div className="group">
            {invited.map((b) => (
              <div className="bizperson" key={b.id} data-bizinvited={b.username}>
                <Avatar name={b.name} src={b.logo || undefined} size={40} group />
                <div className="grow"><b>{b.name}</b><span className="muted small">{b.invitedBy ? `${engine.nameOf(b.invitedBy)} invites you` : 'You are invited'} as {ROLE_NAME[b.role]}</span></div>
                <button name="bizaccept" disabled={!!busy} onClick={() => reply(b, true)}>Accept</button>
                <button className="secondary" name="bizdecline" disabled={!!busy} onClick={() => reply(b, false)}>Decline</button>
              </div>
            ))}
          </div>
          <p className="groupnote">Accepting puts you into the business's company group and into its chats with customers: customers of the business can then write to you there, and the others in the business see your name.</p>
        </>
      )}
      {mine.length > 0 && (
        <div className="group">
          {mine.map((b) => (
            <button className="rowbtn" key={b.id} name={`biz-${b.username}`} onClick={() => setAt(b.id)}>
              <Avatar name={b.name} src={b.logo || undefined} size={36} group />
              <span className="grow">{b.name}<span className="muted small" style={{ display: 'block' }}>@{b.username} · {ROLE_NAME[b.role]}{b.removed ? ' · taken down' : ''}</span></span>
              <span className="chev"><Icon d={I.chevron} size={18} /></span>
            </button>
          ))}
        </div>
      )}
      <div className="group"><button className="rowbtn accent" name="biznew" onClick={() => setMaking(true)}><span className="grow">New business</span></button></div>
      <p className="groupnote">A business has its own page and @name, apart from your personal profile. You invite people and give them roles; together you answer customers in one chat each, and you have a company group for chats, calls and meetings.</p>
    </div>
  );
}

function NewBusiness({ onBack, onMade }: { onBack: () => void; onMade: (id: string) => void }) {
  const [name, setName] = useState(''), [username, setUsername] = useState(''), [category, setCategory] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const make = async () => {
    setError(null); setBusy(true);
    try { const b = await create(username.trim(), name.trim(), category); await engine.syncBusiness(); onMade(b.id); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <form className="bizform" data-biznew onSubmit={(e) => { e.preventDefault(); void make(); }}>
      <div className="group pad">
        <label>Name<input name="bizname" autoFocus maxLength={NAME_LEN} placeholder="As customers know it" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>@username<input name="bizusername" maxLength={33} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="the address of the page" value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        <label>Category<select name="bizcategory" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Choose…</option>{CATEGORIES.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        {error && <p className="error small">{error}</p>}
        <div style={{ display: 'flex', gap: 8 }}><button name="bizcreate" disabled={busy || name.trim().length < 2 || username.trim().length < 3}>{busy ? 'Creating…' : 'Create'}</button><button type="button" className="secondary" onClick={onBack}>Cancel</button></div>
      </div>
      <p className="groupnote"><b className="publictag">Public.</b> The page of a business is open to everybody at {profileLink(username.trim().replace(/^@/, '') || 'name')}, also without an account. You are its owner; your own name is not on it.</p>
    </form>
  );
}

/** One business as the people in it see it: its page, its people, its chats. */
function Manage({ id, onBack, onOpenChat }: { id: string; onBack: () => void; onOpenChat: (convId: string) => void }) {
  useEngine();
  const [b, setB] = useState<Business | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const mark = engine.myBusinesses.find((x) => x.id === id);
  const reload = () => load(id).then(setB).catch((e) => setError(e.message));
  // Read again whenever the server said that something about my businesses changed.
  useEffect(() => { void reload(); }, [id, JSON.stringify(mark)]);
  if (!b) return <div data-bizmanage>{error ? <p className="error">{error}</p> : <p className="groupnote">Loading…</p>}<button className="link" onClick={onBack}>All businesses</button></div>;
  const runs = b.role !== 'staff';
  const run = async (fn: () => Promise<unknown>) => {
    setError(null); setBusy(true);
    try { await fn(); await engine.syncBusiness(); await reload(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const chats = [...engine.conversations.values()].filter((c) => c.biz?.id === id && c.biz.customer && !c.left).sort((x, y) => y.lastAt - x.lastAt);
  return (
    <div data-bizmanage={b.username}>
      <button className="link" name="bizback" onClick={onBack}>All businesses</button>
      <div className="group pad">
        <div className="bizlogo">
          <Avatar name={b.name} src={b.logo || undefined} size={56} group />
          <div className="grow"><b>{b.name}</b><div><BusinessMark category={b.category} /></div><div className="muted small">@{b.username} · you are {ROLE_NAME[b.role]}</div></div>
        </div>
        {b.removed && <p className="error small">This business was taken down by a moderator. Its page is not shown, and nobody can start a chat with it.</p>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button name="bizteam" disabled={busy} onClick={() => run(async () => onOpenChat(await engine.businessTeam(id)))}>Company group</button>
          <button className="secondary" name="bizlink" onClick={() => navigator.clipboard.writeText(profileLink(b.username)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {})}>{copied ? 'Link copied' : 'Copy page link'}</button>
        </div>
        {error && <p className="error small" data-bizerror>{error}</p>}
      </div>
      <p className="groupnote">The company group is for everybody in the business: chat, group calls, and meetings set for a time (they show in the Calendar).</p>

      {chats.length > 0 && (
        <>
          <h5 className="grouptitle">Customers</h5>
          <div className="group" data-bizchats>
            {chats.slice(0, 30).map((c) => (
              <button className="rowbtn" key={c.id} onClick={() => onOpenChat(c.id)}>
                <Avatar name={engine.nameOf(c.biz!.customer!)} src={engine.avatarOf(c.biz!.customer!)} size={32} />
                <span className="grow">{convTitle(c)}{c.lastText && <span className="muted small" style={{ display: 'block' }}>{c.lastText}</span>}</span>
                {c.unread > 0 && <span className="badge">{c.unread}</span>}
              </button>
            ))}
          </div>
        </>
      )}

      <h5 className="grouptitle">People</h5>
      <People b={b} run={run} busy={busy} />

      {runs && <><h5 className="grouptitle">Page</h5><PageEditor b={b} onSaved={() => { void engine.syncBusiness(); void reload(); }} /></>}
      {!runs && <><h5 className="grouptitle">Page</h5><div className="group pad">{b.about && <p style={{ margin: 0 }}>{b.about}</p>}<BusinessInfo b={b} /></div></>}

      <div className="group">
        {b.role === 'owner'
          ? <button className="rowbtn danger" name="bizdelete" disabled={busy} onClick={() => { if (confirm(`Delete ${b.name}? Its page and @${b.username} go for good. Its chats stay with the people in them as plain groups.`)) void run(async () => { await withConfirm(() => remove(id)); onBack(); }); }}><span className="grow">Delete this business</span></button>
          : <button className="rowbtn danger" name="bizleave" disabled={busy} onClick={() => { if (confirm(`Leave ${b.name}? You leave its company group and its chats with customers.`)) void run(async () => { await takeOut(id, engine.me!.id); onBack(); }); }}><span className="grow">Leave this business</span></button>}
      </div>
    </div>
  );
}

function People({ b, run, busy }: { b: Business; run: (fn: () => Promise<unknown>) => Promise<void>; busy: boolean }) {
  const me = engine.me!.id;
  const [q, setQ] = useState(''), [role, setNewRole] = useState<'admin' | 'staff'>('staff');
  const [found, setFound] = useState<{ id: string; name: string } | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => { const ids = b.members.map((m) => m.userId).filter((u) => !engine.contacts.has(u)); if (ids.length) engine.directory(ids).catch(() => {}); }, [b.members.length]);
  const may = (m: Member) => m.userId !== me && m.role !== 'owner' && (b.role === 'owner' || (b.role === 'admin' && m.role === 'staff'));
  const inIt = new Set(b.members.map((m) => m.userId));
  const text = q.trim().toLowerCase();
  const known = text.length < 2 ? [] : [...engine.contacts.values()].filter((c) => c.id !== me && !inIt.has(c.id) && !c.closed && !engine.blocked.has(c.id)
    && (engine.nameOf(c.id).toLowerCase().includes(text) || (c.username ?? '').toLowerCase().includes(text.replace(/^@/, '')))).slice(0, 6);
  const find = async () => {
    setNote(''); setFound(null);
    try {
      const u = await engine.lookupUser(q.trim());
      if (u.id === me || inIt.has(u.id)) return setNote('They are in the business already.');
      await engine.directory([u.id]).catch(() => {});
      setFound({ id: u.id, name: engine.nameOf(u.id) });
    } catch (e: any) { setNote(e?.status === 404 ? 'Nobody found. Write their exact @username or email.' : e.message); }
  };
  const ask = (userId: string) => run(async () => { await invite(b.id, userId, role); setQ(''); setFound(null); });
  const change = (m: Member, to: Role) => {
    if (to === m.role) return;
    if (to === 'owner') { if (!confirm(`Hand ${b.name} over to ${engine.nameOf(m.userId)}? They become its owner, you become an admin.`)) return; return void run(() => withConfirm(() => setRole(b.id, m.userId, to))); }
    void run(() => setRole(b.id, m.userId, to));
  };
  return (
    <>
      <div className="group" data-bizpeople>
        {b.members.map((m) => (
          <div className="bizperson" key={m.userId} data-bizperson={m.role} data-state={m.state}>
            <Avatar name={engine.nameOf(m.userId)} src={engine.avatarOf(m.userId)} size={36} />
            <div className="grow"><b>{engine.nameOf(m.userId)}{m.userId === me ? ' (you)' : ''}</b><span className="muted small">{m.state === 'invited' ? `Invited as ${ROLE_NAME[m.role]}, has not answered yet` : ROLE_NAME[m.role]}</span></div>
            {b.role === 'owner' && m.userId !== me && m.state === 'member' && (
              <select name="bizrole" aria-label={`Role of ${engine.nameOf(m.userId)}`} disabled={busy} value={m.role} onChange={(e) => change(m, e.target.value as Role)}>
                <option value="staff">Staff</option><option value="admin">Admin</option><option value="owner">Owner</option>
              </select>
            )}
            {may(m) && <button className="icon" name="biztakeout" disabled={busy} title={m.state === 'invited' ? 'Withdraw the invitation' : 'Take out of the business'} aria-label={`${m.state === 'invited' ? 'Withdraw the invitation of' : 'Take out'} ${engine.nameOf(m.userId)}`} onClick={() => { if (m.state === 'invited' || confirm(`Take ${engine.nameOf(m.userId)} out of ${b.name}? They leave its company group and its chats with customers.`)) void run(() => takeOut(b.id, m.userId)); }}><Icon d={I.close} size={18} /></button>}
          </div>
        ))}
      </div>
      {b.role !== 'staff' && (
        <div className="group pad" data-bizinvite>
          <b>Invite somebody</b>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input name="bizwho" className="grow" style={{ minWidth: 160 }} placeholder="Name, @username or email" autoCapitalize="none" autoCorrect="off" value={q} onChange={(e) => { setQ(e.target.value); setFound(null); setNote(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} />
            {b.role === 'owner' && <select name="biznewrole" aria-label="Role" value={role} onChange={(e) => setNewRole(e.target.value as 'admin' | 'staff')}><option value="staff">Staff</option><option value="admin">Admin</option></select>}
            <button className="secondary" name="bizfind" disabled={busy || text.length < 3} onClick={find}>Find</button>
          </div>
          {[...(found ? [found] : []), ...known.filter((c) => c.id !== found?.id).map((c) => ({ id: c.id, name: engine.nameOf(c.id) }))].map((u) => (
            <div className="bizperson" key={u.id} style={{ padding: '4px 0' }} data-bizfound>
              <Avatar name={u.name} src={engine.avatarOf(u.id)} size={32} />
              <div className="grow"><b>{u.name}</b></div>
              <button name="bizinvite" disabled={busy} onClick={() => ask(u.id)}>Invite as {ROLE_NAME[role]}</button>
            </div>
          ))}
          {note && <p className="muted small">{note}</p>}
          <ul className="bizroles">{(['owner', 'admin', 'staff'] as Role[]).map((r) => <li key={r}><b>{ROLE_NAME[r]}.</b> {ROLE_CAN[r]}</li>)}</ul>
        </div>
      )}
      <p className="groupnote">Everybody in the business is in its company group and in every chat with a customer, and reads what is written there. Somebody you take out leaves those chats; what they received before stays on their devices.</p>
    </>
  );
}

function PageEditor({ b, onSaved }: { b: Business; onSaved: () => void }) {
  const first = (x: Business) => ({ name: x.name, category: x.category, about: x.about, address: x.address, phone: x.phone, email: x.email, website: x.website.replace(/^https:\/\//, '') });
  const days = (x: Business) => Object.fromEntries(DAYS.map((d) => [d, x.hours ? spansText(x.hours[d]) : ''])) as Record<Day, string>;
  const [f, setF] = useState(first(b)), [h, setH] = useState(days(b));
  const [cover, setCover] = useState(b.cover), [logo, setLogo] = useState(b.logo);
  const [nick, setNick] = useState(b.username), [nickNote, setNickNote] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setLogo(b.logo); setCover(b.cover); setNick(b.username); }, [b.logo, b.cover, b.username]);
  const bad = DAYS.find((d) => spansOf(h[d]) === null);
  const dirty = JSON.stringify([f, h]) !== JSON.stringify([first(b), days(b)]);
  const save = async () => {
    setError(null); setBusy(true); setSaved(false);
    try {
      const hours = Object.fromEntries(DAYS.map((d) => [d, spansOf(h[d]) ?? []])) as Hours;
      const any = DAYS.some((d) => hours[d].length);
      const p: PageInput = { ...f, name: f.name.trim(), hours: any ? hours : null, tz: any ? b.tz || deviceZone() : '' };
      await savePage(b.id, p);
      setSaved(true); onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const pickLogo = async (picked: File | undefined) => {
    if (!picked) return;
    setError(null);
    try { const data = await squarePhoto(picked); await saveLogo(b.id, data); setLogo(data); onSaved(); } catch (e) { setError((e as Error).message); }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setSaved(false); };
  return (
    <>
      <div className="group pad bizform" data-bizpage>
        <div className="bizlogo">
          <Avatar name={b.name} src={logo || undefined} size={56} group />
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="secondary" name="bizlogo" onClick={() => file.current?.click()}>{logo ? 'Change logo' : 'Add a logo'}</button>
          {logo && <button type="button" className="secondary" onClick={() => saveLogo(b.id, null).then(() => { setLogo(''); onSaved(); }).catch((e) => setError(e.message))}>Remove</button>}
        </div>
        <div><b className="small">Cover</b><PageCover username={b.username} cover={cover} onCover={(at) => { setCover(at); onSaved(); }} onError={setError} store={{ save: (jpeg) => saveCover(b.id, jpeg), remove: () => removeCover(b.id) }} /></div>
        <label>Name<input name="bizname" maxLength={NAME_LEN} value={f.name} onChange={set('name')} /></label>
        <label>Category<select name="bizcategory" value={f.category} onChange={set('category')}><option value="">None</option>{CATEGORIES.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        <label>About<textarea name="bizabout" rows={3} maxLength={ABOUT_LEN} placeholder="What you do, in a few words" value={f.about} onChange={set('about')} /></label>
        <label>Address<input name="bizaddress" maxLength={ADDRESS_LEN} placeholder="Street, town" value={f.address} onChange={set('address')} /></label>
        <div>
          <b className="small">Opening hours</b>
          <div className="bizdays">
            {DAYS.map((d) => (
              <div className="bizday" key={d}><b>{DAY_NAME[d]}</b>
                <input type="text" name={`bizhours-${d}`} inputMode="text" placeholder="closed" aria-label={`Opening hours on ${DAY_NAME[d]}`} aria-invalid={spansOf(h[d]) === null} value={h[d]} onChange={(e) => { setH({ ...h, [d]: e.target.value }); setSaved(false); }} />
                {d === 'mon' && h.mon.trim() && spansOf(h.mon) && <button type="button" className="link small" name="bizhours-all" onClick={() => { setH({ ...h, tue: h.mon, wed: h.mon, thu: h.mon, fri: h.mon }); setSaved(false); }}>Same to Friday</button>}
              </div>
            ))}
          </div>
          <span className="muted small">Like 09:00-18:00, or 09:00-13:00, 14:00-18:00 with a break. Empty means closed. {b.tz || deviceZone() ? `Times of ${(b.tz || deviceZone()).replace(/_/g, ' ')}.` : ''}</span>
        </div>
        <label>Phone<input name="bizphone" type="tel" maxLength={26} placeholder="+49 30 1234567" value={f.phone} onChange={set('phone')} /></label>
        <label>Email<input name="bizemail" type="email" maxLength={100} autoCapitalize="none" value={f.email} onChange={set('email')} /></label>
        <label>Web site<input name="bizwebsite" maxLength={120} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="example.com" value={f.website} onChange={set('website')} /></label>
        {bad && <p className="error small">{DAY_NAME[bad]}: write the hours like 09:00-18:00.</p>}
        {error && <p className="error small" data-bizerror>{error}</p>}
        <button name="bizsave" disabled={busy || !!bad || !dirty || f.name.trim().length < 2} onClick={save}>{busy ? 'Saving…' : saved && !dirty ? 'Saved' : 'Save'}</button>
      </div>
      <p className="groupnote"><b className="publictag">Public.</b> Everything here is shown to anybody at {profileLink(b.username)}, also without an account, and nothing of it is encrypted. What you leave empty is not shown.</p>
      {b.role === 'owner' && (
        <>
          <div className="group pad bizform">
            <label>@username<input name="biznick" maxLength={33} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={nick} onChange={(e) => { setNick(e.target.value); setNickNote(''); }} /></label>
            <button className="secondary" name="biznicksave" disabled={nick.trim().replace(/^@/, '') === b.username || nick.trim().length < 3} onClick={() => rename(b.id, nick.trim()).then(() => { setNickNote('Changed'); onSaved(); }).catch((e) => setNickNote(e.message))}>Change</button>
            {nickNote && <span className="muted small">{nickNote}</span>}
          </div>
          <p className="groupnote">The page moves to the new address at once, and links with the old @username stop working.</p>
        </>
      )}
    </>
  );
}

/** A business's page inside the messenger, for anybody signed in: what it shows, and the way to write to it. */
// The Shop reads the Market's side: a window of its own, fetched when a card is shown.
const BusinessShop = lazy(() => import('./BusinessShop'));

export function BusinessCard({ b, onClose, onOpenChat, onManage }: { b: Shown & { role?: Role; state?: 'invited' | 'member'; people?: number }; onClose: () => void; onOpenChat: (convId: string) => void; onManage: (id: string) => void }) {
  const [own, setOwn] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [copied, setCopied] = useState(false);
  const [reporting, setReporting] = useState<'no' | 'form' | 'sent'>('no'), [reason, setReason] = useState(''), [note, setNote] = useState('');
  const sendReport = () => { setError(null); setBusy(true); reportBusiness(b.id, reason, note).then(() => setReporting('sent')).catch((e) => setError((e as Error).message)).finally(() => setBusy(false)); };
  useEffect(() => {
    if (!b.cover) return;
    let url = '', gone = false;
    coverOf(b.username, b.cover).then((u) => { if (gone) { if (u) URL.revokeObjectURL(u); } else { url = u; setOwn(u); } }).catch(() => {});
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [b.username, b.cover]);
  const member = b.state === 'member';
  const go = async (fn: () => Promise<string>) => { setError(null); setBusy(true); try { onOpenChat(await fn()); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return (
    <Modal title="Business" onClose={onClose}>
      <div className="bizcard" data-bizcard={b.username}>
        <div className="bizcover" aria-hidden="true"><img src={own || defaultCover} alt="" /></div>
        <div className="biztop">
          <Avatar name={b.name} src={b.logo || undefined} size={72} group />
          <div><h3>{b.name}</h3><div className="muted">@{b.username}</div><BusinessMark category={b.category} /></div>
        </div>
        {b.about && <p>{b.about}</p>}
        <BusinessInfo b={b} />
        <Suspense fallback={null}><BusinessShop id={b.id} onOpen={(listing) => { onClose(); goTo({ to: 'market', id: listing }); }} onAll={() => { onClose(); goTo({ to: 'market', shop: b.id }); }} /></Suspense>
        {error && <p className="error small">{error}</p>}
        <div className="bizacts">
          {member
            ? <><button name="bizteam" disabled={busy} onClick={() => go(() => engine.businessTeam(b.id))}>Company group</button><button className="secondary" name="bizmanage" onClick={() => onManage(b.id)}>Manage</button></>
            : <button name="bizmessage" disabled={busy} onClick={() => go(() => engine.businessChat(b.id))}>{busy ? 'Opening…' : 'Message'}</button>}
          <button className="secondary" onClick={() => navigator.clipboard.writeText(profileLink(b.username)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {})}>{copied ? 'Link copied' : 'Copy link'}</button>
        </div>
        {!member && <p className="muted small" data-bizreaders>Your message goes to one chat that everybody working in this business reads and answers{b.people ? ` (${b.people} ${b.people === 1 ? 'person' : 'people'} now)` : ''}. It is end-to-end encrypted between you and them. GateCape has not checked who runs this business.</p>}
        {!member && b.state !== 'invited' && reporting === 'no' && <button className="link small" name="bizreport" onClick={() => setReporting('form')}>Report this business</button>}
        {reporting === 'form' && (
          <div className="bizreport">
            <b>What is wrong?</b>
            {REASONS.map((r) => <label key={r.id} className="checkrow"><input type="radio" name="bizreason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} /> <span>{r.label}</span></label>)}
            <textarea name="biznote" placeholder="Add a note for the moderators (optional)" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="muted small">The moderators see the business's page, the reason and your note. Nothing of your chat with it is sent. The business is not told who reported.</p>
            <div className="bizacts"><button name="bizsendreport" disabled={!reason || busy} onClick={sendReport}>{busy ? 'Sending…' : 'Send report'}</button><button className="secondary" onClick={() => setReporting('no')}>Cancel</button></div>
          </div>
        )}
        {reporting === 'sent' && <p className="small" data-bizreported>Thank you. A moderator will look at it. The business is not told who reported.</p>}
      </div>
    </Modal>
  );
}
