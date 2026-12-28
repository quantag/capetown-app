// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import type { Contact } from '../lib/engine';
import { engine, useEngine } from '../lib/host';
import { isGuest, needAccount } from '../lib/guest';
import { keepFile } from '../lib/keepFile';
import { squarePhoto } from '../lib/photo';
import { onToolsArrived } from '../lib/tools/changed';
import { ADDRESS_TYPES, CARDS_MAX, DATE_TYPES, LIST_MAX, MAIL_TYPES, NETWORKS, NOTE_MAX, PHONE_TYPES, blank, dayWords, doubles, empty, indexOf, join, nameOf, networkName, nextDay, ownName, phoneKey, social, socialUrl, sortKey, twin, typeName, type Address, type Card } from '../lib/contacts/card';
import { parseCsv, toGoogleCsv, toOutlookCsv } from '../lib/contacts/csv';
import { dropCards, loadCards, saveCard, saveCards } from '../lib/contacts/store';
import { keep, weigh, type Found } from '../lib/contacts/take';
import { FILE_MAX, forCode, fromCode, parseVcards, textOf, toVcard, toVcards } from '../lib/contacts/vcard';
import { Avatar } from './Avatar';
import { convAvatar, convTitle } from './convNames';
import { I, Icon } from './icons';
import { go, onGo, openProfile, takeCardId } from './profileBus';
import './contactbook.css';

/**
 * Contacts, a tool in Apps: the address book. The people of the messenger are in it by themselves, and each can get
 * a card with everything else about them; people with no GateCape get cards too. Cards come from and go to the files
 * of other address books (vCard, and the tables of Google and Outlook), and one card fits into a QR code.
 * What is kept and how it reaches the person's other devices is lib/contacts/store.ts; this file is the windows.
 */
const S = {
  star: <path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1.050 5.900L12 16.900 6.750 19.700 7.800 13.800 3.500 9.700l5.900-.800z" />,
  qr: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2.500v2.500H14zM18 18h2v2h-2zM18 14h2M14 19v1" /></>,
  inbox: <path d="M12 4v10M8 10.500l4 4 4-4M5 19.500h14" />,
  outbox: <path d="M12 15V5M8 8.500l4-4 4 4M5 19.500h14" />,
  pair: <><circle cx="9" cy="12" r="5.500" /><circle cx="15" cy="12" r="5.500" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><path d="m3.500 7.500 8.500 6 8.500-6" /></>,
  me: <><circle cx="12" cy="8.500" r="3.500" /><path d="M5 20c.600-3.600 3.400-5.500 7-5.500s6.400 1.900 7 5.500" /></>,
  out: <path d="M8 16 16.500 7.500M9.500 7.500h7v7" />,
  cake: <><path d="M4.500 20v-6.500a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2V20M3 20h18M12 11.500V8M12 5.500v.01M4.500 16c1.800 1.400 3.200 1.400 5 0s3.200-1.400 5 0 3.200 1.400 5 0" /></>,
};
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** One line of the list: a card, a person of the messenger, or both. */
interface Row { key: string; card: Card; person?: Contact; name: string; photo?: string; kept: boolean }
type Page = { is: 'list' } | { is: 'one'; key: string } | { is: 'edit'; card: Card; fresh: boolean; from?: string } | { is: 'import' } | { is: 'export' } | { is: 'scan' } | { is: 'doubles' };
const split = (full: string): { first: string; last: string } => { const w = full.trim().split(/\s+/); return w.length > 1 ? { last: w.pop()!, first: w.join(' ') } : { first: full.trim(), last: '' }; };
/** The card of a person of the messenger that has none yet: what the messenger shows, to add to. */
function cardOf(p: Contact): Card {
  const c = blank();
  return { ...c, user: p.id, ...(p.closed ? {} : split(engine.nameOf(p.id))), socials: p.username ? [{ kind: 'gatecape', value: p.username }] : [] };
}
/** A card as others get it, in a file or a code: with the name and the GateCape link that the messenger knows. */
function whole(r: Row): Card {
  const c = { ...r.card };
  if (!ownName(c) && r.person) Object.assign(c, split(r.name));
  const u = r.person?.username;
  if (u && !c.socials.some((s) => s.kind === 'gatecape')) c.socials = [...c.socials, { kind: 'gatecape', value: u }];
  return c;
}
const fileName = (name: string, ext: string) => `${(name.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim() || 'contact').slice(0, 60)}.${ext}`;

export default function ContactBook({ onClose }: { onClose: () => void }) {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [page, setPage] = useState<Page>({ is: 'list' });
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [menu, setMenu] = useState(false);
  // The people of the messenger change with the engine, which redraws this window.
  const seen = useEngine();
  const again = () => loadCards().then(setCards, (e) => setErr(words(e)));
  useEffect(() => { void again(); return onToolsArrived(() => { void again(); }); }, []);

  // Opened for one card: from a birthday in the Calendar, or after a contact file of a chat was taken.
  const ready = !!cards;
  useEffect(() => { if (!ready) return; const open = () => { const id = takeCardId(); if (id) { setNote(null); setPage({ is: 'one', key: id }); void again(); } }; open(); return onGo((g) => { if (g.to === 'contacts') open(); }); }, [ready]);
  const mine = cards?.find((c) => c.me);
  const rows = useMemo<Row[]>(() => {
    if (!cards) return [];
    const by = new Map(cards.filter((c) => c.user && !c.me).map((c) => [c.user!, c])), out: Row[] = [];
    const people = new Map([...engine.contacts.values()].filter((p) => p.saved && p.id !== engine.me?.id).map((p) => [p.id, p]));
    for (const c of cards) {
      if (c.me) continue;
      const p = c.user ? people.get(c.user) : undefined;
      out.push({ key: c.id, card: c, person: p, name: ownName(c) || (p ? engine.nameOf(p.id) : '') || nameOf(c) || 'No name', photo: c.photo ?? (p ? engine.avatarOf(p.id) : undefined), kept: true });
    }
    for (const p of people.values()) if (!by.has(p.id)) out.push({ key: `u-${p.id}`, card: cardOf(p), person: p, name: engine.nameOf(p.id), photo: engine.avatarOf(p.id), kept: false });
    return out.sort((a, b) => order(a).localeCompare(order(b)));
  }, [cards, seen]);
  const groups = useMemo(() => [...new Set(rows.flatMap((r) => r.card.groups))].sort((a, b) => a.localeCompare(b)), [rows]);

  const back = (said?: string) => { setNote(said ?? null); setErr(null); setPage({ is: 'list' }); void again(); };
  if (!cards) return <Box name="Contacts" onClose={onClose}>{err ? <p className="error small" role="alert">{err}</p> : <p className="small muted">…</p>}</Box>;

  if (page.is === 'edit') return <Edit card={page.card} fresh={page.fresh} from={page.from} cards={cards} groups={groups} onBack={() => (page.fresh ? back() : setPage({ is: 'one', key: page.card.me ? 'me' : page.card.id }))} onSaved={(c, said) => { void again().then(() => { setNote(said ?? null); setPage({ is: 'one', key: c.me ? 'me' : c.id }); }); }} />;
  if (page.is === 'import') return <Import cards={cards} onBack={back} />;
  if (page.is === 'export') return <Export rows={rows} groups={groups} group={group} onBack={back} />;
  if (page.is === 'scan') return <Scan onBack={back} onCard={(c) => setPage({ is: 'edit', card: c, fresh: true, from: 'From the code. Look it over, then save it.' })} />;
  if (page.is === 'doubles') return <Doubles cards={cards} onBack={back} />;
  if (page.is === 'one') {
    const r: Row | undefined = page.key === 'me' ? (mine ? { key: 'me', card: mine, name: nameOf(mine) || 'My card', photo: mine.photo, kept: true } : undefined) : rows.find((x) => x.key === page.key) ?? rows.find((x) => x.person && (`u-${x.person.id}` === page.key || x.person.id === page.key));
    if (r) return <One row={r} note={note} onBack={back} onClose={onClose} onEdit={() => { setNote(null); setPage({ is: 'edit', card: r.card, fresh: !r.kept }); }} onChanged={again} />;
  }

  const f = q.trim().toLocaleLowerCase(), digits = f.replace(/\D/g, '');
  const hit = (r: Row) => !f || [r.name, r.card.nick, r.card.org, r.card.title, r.card.note, r.person?.username ?? '', ...r.card.emails.map((e) => e.value), ...r.card.socials.map((s) => s.value), ...r.card.groups, ...r.card.addresses.map((a) => `${a.city} ${a.country}`)].some((x) => x.toLocaleLowerCase().includes(f)) || (digits.length > 2 && r.card.phones.some((p) => p.value.replace(/\D/g, '').includes(digits)));
  const shown = rows.filter((r) => (group === '*' ? r.card.fav : group === '@' ? !!r.person : !group || r.card.groups.includes(group)) && hit(r));
  const soon = rows.map((r) => ({ r, d: r.card.bday ? nextDay(r.card.bday) : null })).filter((x) => x.d && x.d.in <= 7).sort((a, b) => a.d!.in - b.d!.in).slice(0, 4);
  const letter = (r: Row) => { const k = order(r), ch = [...k.trim()][0]?.toLocaleUpperCase() ?? '#'; return /\p{L}/u.test(ch) ? ch : '#'; };
  const startMine = () => {
    setMenu(false);
    if (mine) return setPage({ is: 'one', key: 'me' });
    const me = engine.me;
    setPage({ is: 'edit', fresh: true, from: 'Your own card: what you put here is what others get when you show them its code or send it. Nothing is shared before you do that.', card: { ...blank(), me: true, ...split(me?.name ?? ''), socials: me?.username ? [{ kind: 'gatecape', value: me.username }] : [] } });
  };
  let last = '';
  return (
    <Box name="Contacts" onClose={onClose} right={<>
      <button className="round flat" name="ct-new" aria-label="New contact" title="New contact" onClick={() => { setNote(null); setPage({ is: 'edit', card: blank(), fresh: true }); }}><Icon d={I.plus} /></button>
      <span className="ctmenuat">
        <button className="round flat" name="ct-menu" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon d={I.more} /></button>
        {menu && <><div className="menu-backdrop" onClick={() => setMenu(false)} /><div className="menu ctmenu" role="menu">
          <button name="ct-mine" onClick={startMine}><Icon d={S.me} size={20} /> My card</button>
          <button name="ct-scan" onClick={() => { setMenu(false); setPage({ is: 'scan' }); }}><Icon d={S.qr} size={20} /> Scan a code</button>
          <button name="ct-import" onClick={() => { setMenu(false); setPage({ is: 'import' }); }}><Icon d={S.inbox} size={20} /> Import from a file</button>
          <button name="ct-export" disabled={!rows.length} onClick={() => { setMenu(false); setPage({ is: 'export' }); }}><Icon d={S.outbox} size={20} /> Export to a file</button>
          <button name="ct-doubles" disabled={cards.length < 2} onClick={() => { setMenu(false); setPage({ is: 'doubles' }); }}><Icon d={S.pair} size={20} /> Find doubles</button>
        </div></>}
      </span>
    </>}>
      <label className="search ctsearch"><Icon d={I.search} size={18} /><input name="ct-search" placeholder="Name, phone, mail, company" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {(groups.length > 0 || rows.some((r) => r.card.fav) || rows.some((r) => r.person)) && <div className="ctchips" role="tablist">
        {[['', 'All'], ...(rows.some((r) => r.card.fav) ? [['*', 'Favourites']] : []), ...(rows.some((r) => r.person) ? [['@', 'GateCape']] : []), ...groups.map((g) => [g, g])].map(([id, name]) => <button key={id} role="tab" aria-selected={group === id} className={group === id ? 'on' : ''} data-group={name} onClick={() => setGroup(id)}>{name}</button>)}
      </div>}
      {err && <p className="error small" role="alert">{err}</p>}
      {note && <p className="small ctnote" role="status">{note}</p>}
      {!f && !group && soon.length > 0 && <div className="ctsoon" data-birthdays>
        <span className="ctsoonmark" aria-hidden="true"><Icon d={S.cake} size={20} /></span>
        <span className="grow">{soon.map(({ r, d }) => <button key={r.key} className="link" onClick={() => setPage({ is: 'one', key: r.key })}>{r.name}: birthday {d!.in === 0 ? 'today' : d!.in === 1 ? 'tomorrow' : `in ${d!.in} days`}{d!.age ? `, turns ${d!.age}` : ''}</button>)}</span>
      </div>}
      <div className="ctlist" data-count={shown.length}>
        {shown.map((r) => { const l = letter(r), head = l !== last; last = l; return (
          <div key={r.key}>
            {head && <div className="ctletter" aria-hidden="true">{l}</div>}
            <button className="ctrow" name="ct-open" data-card={r.name} onClick={() => { setNote(null); setPage({ is: 'one', key: r.key }); }}>
              <Avatar name={r.name} src={r.photo} size={42} />
              <span className="grow"><span className="rowtitle">{r.name}{r.card.fav && <span className="ctfav" aria-label="Favourite"><Icon d={S.star} size={14} /></span>}</span><span className="small muted ctline">{sub(r)}</span></span>
              {r.person && <span className="ctin" title="In GateCape">GateCape</span>}
            </button>
          </div>
        ); })}
      </div>
      {!rows.length && <div className="ctempty" data-empty>
        <p>No contacts yet.</p>
        <p className="small muted">Add somebody with the plus above, or bring your address book along: from a phone, Google, Apple or Outlook, as a .vcf or .csv file.</p>
        <button name="ct-import-first" onClick={() => setPage({ is: 'import' })}>Import from a file</button>
      </div>}
      {rows.length > 0 && !shown.length && <p className="small muted" data-nothing>Nobody found.</p>}
      <p className="small muted ctfoot">Cards are kept encrypted on your devices and travel only between them, end-to-end encrypted. GateCape's server cannot read them, and nobody in your cards is looked up or told about it.</p>
    </Box>
  );
}
/** Where a line stands in the list: by the family name on its card, or else by the name it shows. */
const order = (r: Row): string => (ownName(r.card) ? sortKey(r.card) : r.name.toLocaleLowerCase());
const sub = (r: Row): string => [r.card.org, r.card.title].filter(Boolean).join(', ') || r.card.phones[0]?.value || r.card.emails[0]?.value || (r.person?.username ? `@${r.person.username}` : '');

function Box({ name, onBack, onClose, right, children }: { name: string; onBack?: () => void; onClose: () => void; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="backdrop top ctover" onClick={onBack ?? onClose}>
      <div className="modal ctbox" onClick={(e) => e.stopPropagation()}>
        <header>
          {onBack && <button className="round flat" name="ct-back" aria-label="Back" onClick={onBack}><Icon d={I.back} /></button>}
          <b className="grow">{name}</b>
          {right}
          {!onBack && <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>}
        </header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}
const Ask = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className="backdrop top ctask" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className="modal confirm" onClick={(e) => e.stopPropagation()}>{children}</div></div>
);

// ---------- one card ----------
function One({ row, note, onBack, onClose, onEdit, onChanged }: { row: Row; note: string | null; onBack: (said?: string) => void; onClose: () => void; onEdit: () => void; onChanged: () => Promise<unknown> }) {
  const c = row.card, p = row.person;
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [share, setShare] = useState(false), [del, setDel] = useState(false), [copied, setCopied] = useState('');
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await f(); } catch (e) { setErr(words(e)); } finally { setBusy(false); } };
  const chat = () => engine.createConversation('direct', [p!.id]);
  const copy = (v: string) => { void navigator.clipboard?.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(''), 1500); }, () => {}); };
  const b = c.bday ? nextDay(c.bday) : null;
  const line = (kind: string, value: ReactNode, raw: string, href?: string | null, out?: boolean) => (
    <div className="ctfield" key={`${kind}:${raw}`} data-field={kind}>
      <span className="grow"><span className="small muted">{kind}</span>{href ? <a href={href} {...(out ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{value}</a> : <span>{value}</span>}</span>
      <button className="round flat small" aria-label={`Copy ${raw}`} title="Copy" onClick={() => copy(raw)}><Icon d={copied === raw ? I.tick : I.copy} size={18} /></button>
    </div>
  );
  const place = (a: Address) => [a.street, [a.zip, a.city].filter(Boolean).join(' '), a.region, a.country].filter(Boolean).join(', ');
  return (
    <Box name={c.me ? 'My card' : 'Contact'} onBack={() => onBack()} onClose={onClose} right={<>
      {row.kept && !c.me && <button className={`round flat${c.fav ? ' cton' : ''}`} name="ct-fav" aria-pressed={!!c.fav} aria-label="Favourite" title="Favourite" disabled={busy} onClick={() => run(async () => { await saveCard({ ...c, fav: c.fav ? undefined : true }); await onChanged(); })}><Icon d={S.star} /></button>}
      <button className="round flat" name="ct-share" aria-label="Share" title="Code, file or chat" onClick={() => setShare(true)}><Icon d={S.qr} /></button>
      <button className="round flat" name="ct-edit" aria-label="Edit" title={row.kept ? 'Edit' : 'Add details'} onClick={onEdit}><Icon d={I.edit} /></button>
    </>}>
      <div className="cthead">
        <Avatar name={row.name} src={row.photo} size={96} />
        <h2 data-name>{row.name}</h2>
        {(c.org || c.title || c.dept) && <p className="muted">{[c.title, c.dept, c.org].filter(Boolean).join(', ')}</p>}
        {c.nick && nameOf(c) !== c.nick && <p className="muted small">"{c.nick}"</p>}
        {p && <p className="small ctin" data-ingatecape>In GateCape{p.username ? ` as @${p.username}` : ''}</p>}
      </div>
      {note && <p className="small ctnote" role="status">{note}</p>}
      {err && <p className="error small" role="alert">{err}</p>}
      {(p || c.phones.length > 0 || c.emails.length > 0) && <div className="ctacts">
        {p && <button name="ct-message" disabled={busy} onClick={() => run(async () => { const conv = await chat(); go({ to: 'message', conv }); onClose(); })}><Icon d={I.chats} size={20} /><span>Message</span></button>}
        {p && <button name="ct-call" disabled={busy} onClick={() => run(async () => { const conv = await chat(); go({ to: 'call', conv, video: false }); onClose(); })}><Icon d={I.phone} size={20} /><span>Call</span></button>}
        {p && <button name="ct-video" disabled={busy} onClick={() => run(async () => { const conv = await chat(); go({ to: 'call', conv, video: true }); onClose(); })}><Icon d={I.video} size={20} /><span>Video</span></button>}
        {p && <button name="ct-profile" onClick={() => openProfile(p.id)}><Icon d={S.me} size={20} /><span>Profile</span></button>}
        {!p && c.phones[0] && <a className="ctact" href={`tel:${c.phones[0].value.replace(/[^\d+*#]/g, '')}`}><Icon d={I.phone} size={20} /><span>Phone</span></a>}
        {c.emails[0] && !isGuest() && <button name="ct-mail" title={`Write to ${c.emails[0].value} in Mail`} onClick={() => { go({ to: 'mail', write: c.emails[0].value }); onClose(); }}><Icon d={S.mail} size={20} /><span>Mail</span></button>}
      </div>}
      {!row.kept && <p className="small muted" data-nocard>This person is in your GateCape contacts. Press the pencil to add phones, addresses, a birthday or notes: they stay with you and are not shown to them.</p>}
      {c.phones.map((x) => line(typeName(x.type), x.value, x.value, `tel:${x.value.replace(/[^\d+*#]/g, '')}`))}
      {c.emails.map((x) => line(`${typeName(x.type)} mail`, x.value, x.value, `mailto:${encodeURIComponent(x.value).replace(/%40/g, '@')}`))}
      {c.socials.map((s) => line(networkName(s.kind), <>{s.value}{socialUrl(s) && <Icon d={S.out} size={14} />}</>, socialUrl(s) ?? s.value, socialUrl(s), true))}
      {c.addresses.map((a) => line(`${typeName(a.type)} address`, place(a), place(a)))}
      {c.bday && line('Birthday', <>{dayWords(c.bday)}{b && <span className="muted"> · {b.in === 0 ? 'today' : b.in === 1 ? 'tomorrow' : `in ${b.in} days`}{b.age ? `, turns ${b.age}` : ''}</span>}</>, dayWords(c.bday))}
      {c.dates.map((d) => line(typeName(d.type), dayWords(d.value), dayWords(d.value)))}
      {c.extras.map((e) => line(e.label, e.value, e.value))}
      {c.groups.length > 0 && <div className="ctfield" data-field="Groups"><span className="grow"><span className="small muted">Groups</span><span className="ctchips still">{c.groups.map((g) => <span key={g}>{g}</span>)}</span></span></div>}
      {c.note && <div className="ctfield" data-field="Note"><span className="grow"><span className="small muted">Note</span><span className="ctnotetext">{c.note}</span></span></div>}
      {row.kept && <button className="secondary ctdel" name="ct-delete" disabled={busy} onClick={() => setDel(true)}>{c.me ? 'Delete my card' : 'Delete the card'}</button>}
      {del && <Ask onClose={() => setDel(false)}>
        <p><b>Delete the card of {row.name}?</b></p>
        <p className="small muted">{p ? 'What you added here goes, on all your devices. The person stays in your GateCape contacts, and your chat with them stays.' : 'It goes on all your devices.'}</p>
        <button className="danger" name="ct-delete-yes" disabled={busy} onClick={() => run(async () => { await dropCards([c.id]); onBack(`The card of ${row.name} was deleted.`); })}>Delete</button>
        <button className="secondary" onClick={() => setDel(false)}>Cancel</button>
      </Ask>}
      {share && <Share row={row} onClose={() => setShare(false)} />}
    </Box>
  );
}

// ---------- a card as a code, a file, a message ----------
function Share({ row, onClose }: { row: Row; onClose: () => void }) {
  const card = useMemo(() => whole(row), [row]), code = useMemo(() => forCode(card), [card]);
  const [src, setSrc] = useState(''), [err, setErr] = useState<string | null>(null), [send, setSend] = useState(false), [sent, setSent] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(code.text, { margin: 2, width: 640, errorCorrectionLevel: 'L' }).then(setSrc, () => setErr('This card is too long for a code. Save it as a file instead.')); }, [code.text]);
  const file = () => new File([toVcard(card)], fileName(row.name, 'vcf'), { type: 'text/vcard' });
  if (send) return <SendCard file={file()} name={row.name} onClose={() => setSend(false)} onSent={(to) => { setSend(false); setSent(`Sent to ${to}.`); }} />;
  return (
    <div className="backdrop top ctask" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal confirm ctshare" onClick={(e) => e.stopPropagation()}>
        <p><b>{row.name}</b></p>
        {src ? <img className="ctcode" data-code={code.text} src={src} alt="QR code with this card" /> : !err && <div className="ctcode" />}
        <p className="small muted">A phone's camera reads this code and offers to save the contact. {code.left.length > 0 ? `A code holds little, so left out: the picture, ${code.left.join(', ')}. A file holds everything.` : 'The picture is not in a code; a file holds it too.'}</p>
        {err && <p className="error small" role="alert">{err}</p>}
        {sent && <p className="small" role="status">{sent}</p>}
        <button name="ct-share-file" onClick={() => { keepFile(file(), fileName(row.name, 'vcf')).catch((e) => setErr(words(e))); }}>Save as a file (.vcf)</button>
        <button className="secondary" name="ct-share-chat" onClick={() => (isGuest() ? void needAccount('A card is sent to a person or a group of your chats, and that works with a free GateCape account.') : setSend(true))}>Send to a chat</button>
        <button className="secondary" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
function SendCard({ file, name, onClose, onSent }: { file: File; name: string; onClose: () => void; onSent: (to: string) => void }) {
  const [to, setTo] = useState<string | null>(null), [q, setQ] = useState(''), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const chats = [...engine.conversations.values()].filter((c) => engine.canForwardTo(c) && !engine.isSpareSaved(c) && convTitle(c).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.lastAt - a.lastAt);
  const chosen = to ? engine.conversations.get(to) : undefined;
  const sendIt = async () => {
    if (!chosen) return;
    try {
      setErr(null); setBusy('Sending…');
      // Fetched when a card is really sent: the public page, where nobody can send one, does without it.
      const { encryptAndUpload } = await import('../lib/attachments');
      const ref = await encryptAndUpload(file, undefined, engine.uploadTtl(chosen.id), !!chosen.saved);
      await engine.sendFile(chosen.id, ref);
      if (alive.current) onSent(convTitle(chosen));
    } catch (e) { if (alive.current) { setErr(words(e)); setBusy(null); } }
  };
  return (
    <div className="backdrop top ctask" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="modal sharepick forwardpick" onClick={(e) => e.stopPropagation()}>
        <header><b>Send the card of {name}</b><button className="round flat" aria-label="Close" disabled={!!busy} onClick={onClose}><Icon d={I.close} /></button></header>
        <p className="small muted ctsendnote">It goes as a .vcf file, which phones and mail programs open. Whoever is in the chat gets everything on the card.</p>
        <label className="search"><Icon d={I.search} size={18} /><input name="sendsearch" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <ul className="convlist body">{chats.map((c) => (
          <li key={c.id} className={c.id === to ? 'active' : ''} data-chat={convTitle(c)} onClick={() => !busy && setTo(c.id)}>
            {c.saved ? <span className="archicon savedicon"><Icon d={I.bookmark} size={22} /></span> : <Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} />}
            <div className="meta"><span className="title">{convTitle(c)}</span></div>{c.id === to && <Icon d={I.tick} size={22} />}
          </li>
        ))}{!chats.length && <li className="muted small">No chats found.</li>}</ul>
        {err && <p className="error small" role="alert">{err}</p>}
        <div className="ctsendact"><button name="ct-send" disabled={!chosen || !!busy} onClick={sendIt}>{busy ?? (chosen ? `Send to ${convTitle(chosen)}` : 'Choose a chat')}</button></div>
      </div>
    </div>
  );
}

// ---------- writing a card ----------
function TypePick({ value, known, name, onChange }: { value: string; known: string[]; name: string; onChange: (v: string) => void }) {
  const own = !known.includes(value);
  return <>
    <select name={name} aria-label="Kind" value={own ? '+' : value} onChange={(e) => onChange(e.target.value === '+' ? '' : e.target.value)}>{known.map((t) => <option key={t} value={t}>{typeName(t)}</option>)}<option value="+">Own label…</option></select>
    {own && <input name={`${name}-own`} aria-label="Own label" placeholder="Label" maxLength={40} value={value} autoFocus={!value} onChange={(e) => onChange(e.target.value)} />}
  </>;
}
function DayPick({ value, name, onChange }: { value: string; name: string; onChange: (v: string) => void }) {
  const m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(value), [d, setD] = useState(m ? String(+m[3]) : ''), [mo, setMo] = useState(m ? String(+m[2]) : ''), [y, setY] = useState(m && m[1] !== '-' ? m[1] : '');
  const set = (nd: string, nm: string, ny: string) => { setD(nd); setMo(nm); setY(ny); onChange(nd && nm ? `${/^\d{4}$/.test(ny) ? ny : '-'}-${nm.padStart(2, '0')}-${nd.padStart(2, '0')}` : ''); };
  return <span className="ctday">
    <input name={`${name}-day`} aria-label="Day" placeholder="Day" inputMode="numeric" maxLength={2} value={d} onChange={(e) => set(e.target.value.replace(/\D/g, ''), mo, y)} />
    <select name={`${name}-month`} aria-label="Month" value={mo} onChange={(e) => set(d, e.target.value, y)}><option value="">Month</option>{['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
    <input name={`${name}-year`} aria-label="Year, if you know it" placeholder="Year" inputMode="numeric" maxLength={4} value={y} onChange={(e) => set(d, mo, e.target.value.replace(/\D/g, ''))} />
  </span>;
}
function Edit({ card, fresh, from, cards, groups, onBack, onSaved }: { card: Card; fresh: boolean; from?: string; cards: Card[]; groups: string[]; onBack: () => void; onSaved: (c: Card, said?: string) => void }) {
  const [c, setC] = useState<Card>(card), [more, setMore] = useState(!!(card.prefix || card.middle || card.suffix || card.nick)), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [newGroup, setNewGroup] = useState('');
  const set = (part: Partial<Card>) => setC((x) => ({ ...x, ...part }));
  const text = (label: string, f: 'prefix' | 'first' | 'middle' | 'last' | 'suffix' | 'nick' | 'org' | 'dept' | 'title', max = 200) => <label>{label}<input name={`ct-${f}`} maxLength={max} value={c[f]} autoCapitalize="words" onChange={(e) => set({ [f]: e.target.value })} /></label>;
  const at = <T,>(l: T[], i: number, x: T | null): T[] => (x === null ? l.filter((_, j) => j !== i) : l.map((y, j) => (j === i ? x : y)));
  const rm = (label: string, on: () => void) => <button type="button" className="round flat small" aria-label={`Remove ${label}`} title="Remove" onClick={on}><Icon d={I.close} size={18} /></button>;
  const entries = (title: string, f: 'phones' | 'emails', known: string[], add: string, input: Record<string, string>) => <fieldset data-set={f}><legend>{title}</legend>
    {c[f].map((e, i) => <div className="ctrowedit" key={i}><TypePick name={`ct-${f}-type`} value={e.type} known={known} onChange={(type) => set({ [f]: at(c[f], i, { ...e, type }) })} /><input name={`ct-${f}-value`} className="grow" maxLength={200} value={e.value} {...input} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(ev) => set({ [f]: at(c[f], i, { ...e, value: ev.target.value }) })} />{rm(title, () => set({ [f]: at(c[f], i, null) }))}</div>)}
    {c[f].length < LIST_MAX && <button type="button" className="link" name={`ct-add-${f}`} onClick={() => set({ [f]: [...c[f], { type: known[0], value: '' }] })}>+ {add}</button>}
  </fieldset>;
  const adr = (a: Address, i: number, part: Partial<Address>) => set({ addresses: at(c.addresses, i, { ...a, ...part }) });
  const tidy = (): Card => ({ ...c, phones: c.phones.filter((e) => e.value.trim()).map((e) => ({ ...e, type: e.type.trim() || 'other' })), emails: c.emails.filter((e) => e.value.trim()).map((e) => ({ ...e, type: e.type.trim() || 'other' })), socials: c.socials.filter((s) => s.value.trim()).map((s) => social(s.kind, s.value)), dates: c.dates.filter((d) => d.value).map((d) => ({ ...d, type: d.type.trim() || 'other' })), extras: c.extras.filter((e) => e.label.trim() && e.value.trim()), addresses: c.addresses.map((a) => ({ ...a, type: a.type.trim() || 'other' })), groups: [...new Set([...c.groups, ...newGroup.split(',').map((g) => g.trim()).filter(Boolean)])] });
  const index = useMemo(() => indexOf(cards), [cards]), same = fresh && !c.me ? twin(tidy(), index) : undefined;
  const save = async (into?: Card) => {
    const t = tidy();
    if (empty(t) && !t.user) return setErr('Write at least a name, a phone or a mail address.');
    setBusy(true); setErr(null);
    try {
      const kept = await saveCard(into ? join(into, t) : t);
      // The name the person gave somebody of the messenger is the name the messenger shows too.
      const wasName = ownName(card), isName = ownName(kept);
      if (kept.user && !into && isName && isName !== wasName && isName !== engine.nameOf(kept.user)) await engine.updateContact(kept.user, { alias: isName.slice(0, 64) }).catch(() => {});
      onSaved(kept, into ? `Joined into the card of ${nameOf(into)}.` : undefined);
    } catch (e) { setErr(words(e)); setBusy(false); }
  };
  const photo = (f: File | undefined) => { if (f) squarePhoto(f).then((p) => set({ photo: p }), (e) => setErr(words(e))); };
  return (
    <Box name={c.me ? 'My card' : fresh ? 'New contact' : 'Edit'} onBack={onBack} onClose={onBack}>
      <form className="ctform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {from && <p className="small" data-from>{from}</p>}
        <div className="ctphoto">
          <Avatar name={nameOf(c) || '?'} src={c.photo} size={84} />
          <label className="link" role="button">{c.photo ? 'Change the photo' : 'Add a photo'}<input type="file" name="ct-photo" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; photo(f); }} /></label>
          {c.photo && <button type="button" className="link" name="ct-photo-none" onClick={() => set({ photo: undefined })}>Remove</button>}
        </div>
        <div className="cttwo">{text('First name', 'first')}{text('Last name', 'last')}</div>
        {more ? <><div className="cttwo">{text('Title before the name', 'prefix', 40)}{text('Middle name', 'middle')}</div><div className="cttwo">{text('After the name', 'suffix', 40)}{text('Nickname', 'nick')}</div></> : <button type="button" className="link" name="ct-more-name" onClick={() => setMore(true)}>+ Middle name, title, nickname</button>}
        <div className="cttwo">{text('Company', 'org')}{text('Job title', 'title')}</div>
        {(c.dept || more) && text('Department', 'dept')}
        {entries('Phones', 'phones', PHONE_TYPES, 'Phone', { type: 'tel', inputMode: 'tel', placeholder: '+27 21 555 0100' })}
        {entries('Mail', 'emails', MAIL_TYPES, 'Mail address', { type: 'email', inputMode: 'email', placeholder: 'name\u0040example.com' })}
        <fieldset data-set="socials"><legend>Links</legend>
          {c.socials.map((s, i) => { const n = NETWORKS.find((x) => x.id === s.kind); return <div className="ctrowedit" key={i}>
            <select name="ct-socials-kind" aria-label="Where" value={n ? s.kind : '+'} onChange={(e) => set({ socials: at(c.socials, i, { ...s, kind: e.target.value === '+' ? '' : e.target.value }) })}>{NETWORKS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="+">Other…</option></select>
            {!n && <input name="ct-socials-own" aria-label="Name of the network" placeholder="Network" maxLength={40} value={s.kind} onChange={(e) => set({ socials: at(c.socials, i, { ...s, kind: e.target.value.toLowerCase() }) })} />}
            <input name="ct-socials-value" className="grow" maxLength={400} value={s.value} placeholder={n?.hint ?? 'name or address'} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => set({ socials: at(c.socials, i, { ...s, value: e.target.value }) })} onBlur={() => set({ socials: at(c.socials, i, s.value.trim() ? social(s.kind, s.value) : s) })} />{rm('link', () => set({ socials: at(c.socials, i, null) }))}
          </div>; })}
          {c.socials.length < LIST_MAX && <button type="button" className="link" name="ct-add-socials" onClick={() => set({ socials: [...c.socials, { kind: 'web', value: '' }] })}>+ Link</button>}
          {c.socials.length > 0 && <p className="small muted">Paste a whole address, such as instagram.com/name, and its network is found by itself.</p>}
        </fieldset>
        <fieldset data-set="addresses"><legend>Addresses</legend>
          {c.addresses.map((a, i) => <div className="ctadr" key={i}>
            <div className="ctrowedit"><TypePick name="ct-addresses-type" value={a.type} known={ADDRESS_TYPES} onChange={(type) => adr(a, i, { type })} /><span className="grow" />{rm('address', () => set({ addresses: at(c.addresses, i, null) }))}</div>
            <input name="ct-street" aria-label="Street" placeholder="Street and number" maxLength={400} value={a.street} onChange={(e) => adr(a, i, { street: e.target.value })} />
            <div className="cttwo"><input name="ct-zip" aria-label="Postal code" placeholder="Postal code" maxLength={40} value={a.zip} onChange={(e) => adr(a, i, { zip: e.target.value })} /><input name="ct-city" aria-label="Town" placeholder="Town" maxLength={200} value={a.city} onChange={(e) => adr(a, i, { city: e.target.value })} /></div>
            <div className="cttwo"><input name="ct-region" aria-label="Region" placeholder="Region" maxLength={200} value={a.region} onChange={(e) => adr(a, i, { region: e.target.value })} /><input name="ct-country" aria-label="Country" placeholder="Country" maxLength={200} value={a.country} onChange={(e) => adr(a, i, { country: e.target.value })} /></div>
          </div>)}
          {c.addresses.length < LIST_MAX && <button type="button" className="link" name="ct-add-addresses" onClick={() => set({ addresses: [...c.addresses, { type: 'home', street: '', city: '', region: '', zip: '', country: '' }] })}>+ Address</button>}
        </fieldset>
        <fieldset data-set="days"><legend>Birthday and other days</legend>
          <div className="ctrowedit"><span className="ctdaylabel">Birthday</span><DayPick name="ct-bday" value={c.bday} onChange={(bday) => set({ bday })} /></div>
          {c.dates.map((d, i) => <div className="ctrowedit" key={i}><TypePick name="ct-dates-type" value={d.type} known={DATE_TYPES} onChange={(type) => set({ dates: at(c.dates, i, { ...d, type }) })} /><DayPick name="ct-date" value={d.value} onChange={(value) => set({ dates: at(c.dates, i, { ...d, value }) })} />{rm('day', () => set({ dates: at(c.dates, i, null) }))}</div>)}
          {c.dates.length < LIST_MAX && <button type="button" className="link" name="ct-add-dates" onClick={() => set({ dates: [...c.dates, { type: 'anniversary', value: '' }] })}>+ Another day</button>}
          <p className="small muted">Without a year is fine.</p>
        </fieldset>
        <fieldset data-set="extras"><legend>Your own fields</legend>
          {c.extras.map((x, i) => <div className="ctrowedit" key={i}><input name="ct-extras-label" aria-label="Name of the field" placeholder="Name, such as Shoe size" maxLength={60} value={x.label} onChange={(e) => set({ extras: at(c.extras, i, { ...x, label: e.target.value }) })} /><input name="ct-extras-value" className="grow" aria-label="Value" placeholder="Value" maxLength={400} value={x.value} onChange={(e) => set({ extras: at(c.extras, i, { ...x, value: e.target.value }) })} />{rm('field', () => set({ extras: at(c.extras, i, null) }))}</div>)}
          {c.extras.length < LIST_MAX && <button type="button" className="link" name="ct-add-extras" onClick={() => set({ extras: [...c.extras, { label: '', value: '' }] })}>+ Field</button>}
        </fieldset>
        {!c.me && <fieldset data-set="groups"><legend>Groups</legend>
          <div className="ctchips still">{[...new Set([...groups, ...c.groups])].map((g) => <button type="button" key={g} aria-pressed={c.groups.includes(g)} className={c.groups.includes(g) ? 'on' : ''} data-group={g} onClick={() => set({ groups: c.groups.includes(g) ? c.groups.filter((x) => x !== g) : [...c.groups, g] })}>{g}</button>)}</div>
          <input name="ct-group-new" aria-label="New group" placeholder="New group, such as Family" maxLength={60} value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
        </fieldset>}
        <label>Note<textarea name="ct-note" rows={3} maxLength={NOTE_MAX} value={c.note} onChange={(e) => set({ note: e.target.value })} /></label>
        {same && <div className="cttwin" data-twin><p className="small">You have a card for <b>{nameOf(same)}</b> with the same phone, mail or name.</p><button type="button" className="secondary" name="ct-join" disabled={busy} onClick={() => void save(same)}>Add this to that card</button></div>}
        {err && <p className="error small" role="alert">{err}</p>}
        <div className="ctsave"><button name="ct-save" disabled={busy}>{same ? 'Save as a new card' : 'Save'}</button><button type="button" className="secondary" onClick={onBack}>Cancel</button></div>
      </form>
    </Box>
  );
}

// ---------- files ----------
async function readFiles(files: File[]): Promise<Found> {
  const out: Found = { cards: [], photos: new Map(), skipped: 0, files: [] };
  for (const f of files) {
    if (f.size > FILE_MAX) throw new Error(`"${f.name}" is too large for this (over 40 MB).`);
    const text = textOf(new Uint8Array(await f.arrayBuffer())), room = CARDS_MAX * 2 - out.cards.length;
    if (/BEGIN:VCARD/i.test(text)) { const r = parseVcards(text, room); out.cards.push(...r.cards); out.skipped += r.skipped; for (const [id, p] of r.photos) out.photos.set(id, p); }
    else { const r = parseCsv(text, room); if (!r.cards.length) throw new Error(`"${f.name}" is neither a vCard file (.vcf) nor a table of contacts (.csv) with headings such as First Name, Phone, E-mail.`); out.cards.push(...r.cards); out.skipped += r.skipped; }
    out.files.push(f.name);
  }
  return out;
}
function Import({ cards, onBack }: { cards: Card[]; onBack: (said?: string) => void }) {
  const [found, setFound] = useState<Found | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null), [group, setGroup] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  const plan = useMemo(() => (found ? weigh(found, cards) : null), [found, cards]);
  const room = CARDS_MAX - cards.length;
  const run = async () => {
    if (!found || !plan) return;
    setBusy('Importing…'); setErr(null);
    try {
      await keep(found, plan, group, setBusy);
      onBack(`${plan.fresh.length} ${plan.fresh.length === 1 ? 'card' : 'cards'} added${plan.grown.length ? `, ${plan.grown.length} that you had got what was new` : ''}.`);
    } catch (e) { setErr(words(e)); setBusy(null); }
  };
  return (
    <Box name="Import from a file" onBack={() => !busy && onBack()} onClose={() => !busy && onBack()}>
      <input ref={pick} type="file" hidden multiple name="ct-file" accept=".vcf,.vcard,.csv,.txt,text/vcard,text/x-vcard,text/csv,text/directory" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) { setErr(null); setBusy('Reading…'); readFiles(fs).then(setFound, (x) => setErr(words(x))).finally(() => setBusy(null)); } }} />
      {!found ? <>
        <p>Choose the file of your address book. It is read on this device and goes to no server.</p>
        <button name="ct-choose" disabled={!!busy} onClick={() => pick.current?.click()}>{busy ?? 'Choose a file'}</button>
        <p className="small muted"><b>vCard (.vcf)</b>: what phones, Apple Contacts, Google Contacts and most mail programs export. All its versions are read, with pictures.</p>
        <p className="small muted"><b>Table (.csv)</b>: as Google Contacts and Outlook export it, or any table with headings such as First Name, Last Name, Phone, E-mail.</p>
        <p className="small muted">Where to get it: on an iPhone, Contacts, Lists, hold "All Contacts", Export. In Google Contacts, Export, vCard. In Outlook, People, Manage contacts, Export.</p>
      </> : plan && <div className="ctplan" data-plan>
        <p><b>{found.cards.length}</b> {found.cards.length === 1 ? 'contact' : 'contacts'} in {found.files.length === 1 ? `"${found.files[0]}"` : `${found.files.length} files`}.</p>
        <ul>
          <li data-new={plan.fresh.length}><b>{plan.fresh.length}</b> new {plan.fresh.length === 1 ? 'card' : 'cards'}</li>
          {plan.grown.length > 0 && <li data-grown={plan.grown.length}><b>{plan.grown.length}</b> that you have already get what the file adds; nothing of yours is removed or replaced</li>}
          {plan.same > 0 && <li data-same={plan.same}><b>{plan.same}</b> that you have already, with nothing new</li>}
          {found.skipped > 0 && <li><b>{found.skipped}</b> left out: no name, phone or mail</li>}
        </ul>
        {plan.fresh.length > room && <p className="error small" role="alert">Contacts holds up to {CARDS_MAX} cards, and there is room for {Math.max(0, room)} more.</p>}
        <label>Put them into a group, if you like<input name="ct-import-group" placeholder="Such as Work, or From the old phone" maxLength={60} value={group} onChange={(e) => setGroup(e.target.value)} /></label>
        <p className="small muted">Nobody in the file is looked up, invited or told. Whether one of them uses GateCape is not checked.</p>
        {err && <p className="error small" role="alert">{err}</p>}
        <div className="ctsave"><button name="ct-import-run" onClick={() => void run()} disabled={!!busy || plan.fresh.length > room || plan.fresh.length + plan.grown.length === 0}>{busy ?? (plan.fresh.length + plan.grown.length === 0 ? 'Nothing new in it' : 'Import')}</button><button className="secondary" disabled={!!busy} onClick={() => setFound(null)}>Another file</button></div>
      </div>}
      {!found && err && <p className="error small" role="alert">{err}</p>}
    </Box>
  );
}
type Format = 'vcf' | 'vcf4' | 'google' | 'outlook';
const FORMATS: Record<Format, { label: string; hint: string; ext: string }> = {
  vcf: { label: 'vCard', hint: 'A .vcf file. Phones, Apple, Google and most mail programs take it. Holds everything, with pictures.', ext: 'vcf' },
  vcf4: { label: 'vCard 4.0', hint: 'The newer .vcf. For programs that ask for version 4.', ext: 'vcf' },
  google: { label: 'Google CSV', hint: 'A table for Google Contacts, and for a spreadsheet. No pictures.', ext: 'csv' },
  outlook: { label: 'Outlook CSV', hint: 'A table for Outlook. It has fixed columns: what does not fit them goes into the notes. No pictures.', ext: 'csv' },
};
function Export({ rows, groups, group, onBack }: { rows: Row[]; groups: string[]; group: string; onBack: (said?: string) => void }) {
  const [which, setWhich] = useState(groups.includes(group) || group === '*' ? group : ''), [format, setFormat] = useState<Format>('vcf'), [pics, setPics] = useState(true), [err, setErr] = useState<string | null>(null);
  const list = rows.filter((r) => (which === '*' ? r.card.fav : !which || r.card.groups.includes(which)));
  const save = async () => {
    try {
      const cards = list.map(whole), text = format === 'google' ? toGoogleCsv(cards) : format === 'outlook' ? toOutlookCsv(cards) : toVcards(cards, { version: format === 'vcf4' ? '4.0' : '3.0', photo: pics });
      const name = fileName(`GateCape contacts${which && which !== '*' ? ` ${which}` : ''}`, FORMATS[format].ext);
      await keepFile(new File([text], name, { type: FORMATS[format].ext === 'vcf' ? 'text/vcard' : 'text/csv' }), name);
      onBack(`${cards.length} ${cards.length === 1 ? 'contact' : 'contacts'} written to "${name}".`);
    } catch (e) { setErr(words(e)); }
  };
  return (
    <Box name="Export to a file" onBack={() => onBack()} onClose={() => onBack()}>
      <div className="ctform">
        <label>Which<select name="ct-export-which" value={which} onChange={(e) => setWhich(e.target.value)}><option value="">All contacts ({rows.length})</option>{rows.some((r) => r.card.fav) && <option value="*">Favourites</option>}{groups.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <div><span className="small muted">Format</span><div className="seg ctseg">{(Object.keys(FORMATS) as Format[]).map((f) => <button key={f} type="button" name={`ct-format-${f}`} className={format === f ? 'on' : ''} aria-pressed={format === f} onClick={() => setFormat(f)}>{FORMATS[f].label}</button>)}</div></div>
        <p className="small muted">{FORMATS[format].hint}</p>
        {(format === 'vcf' || format === 'vcf4') && <label className="check"><input type="checkbox" name="ct-export-photos" checked={pics} onChange={(e) => setPics(e.target.checked)} /> With pictures</label>}
        <p className="small" data-plainwarn>The file is not encrypted: whoever gets it reads everything in it. Keep it where you would keep your address book.</p>
        {err && <p className="error small" role="alert">{err}</p>}
        <button name="ct-export-run" disabled={!list.length} onClick={() => void save()}>Save {list.length} {list.length === 1 ? 'contact' : 'contacts'}</button>
      </div>
    </Box>
  );
}

// ---------- a code ----------
function Scan({ onBack, onCard }: { onBack: () => void; onCard: (c: Card) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null), [other, setOther] = useState(false), [cam, setCam] = useState(true);
  const got = (text: string): boolean => { const c = fromCode(text); if (c) onCard(c); else setOther(true); return !!c; };
  useEffect(() => {
    let over = false, timer = 0, stream: MediaStream | undefined;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setCam(false); return; }
      const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }).then((x) => (stream = x))]);
      const v = video.current;
      if (over || !v) return s.getTracks().forEach((t) => t.stop());
      v.srcObject = s; await v.play().catch(() => {});
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
      const look = () => {
        if (over) return;
        const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight, 1));
        c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
        if (c.width && c.height) { g.drawImage(v, 0, 0, c.width, c.height); const hit = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height); if (hit?.data && got(hit.data)) return; }
        timer = window.setTimeout(look, 160);
      };
      look();
    })().catch(() => { stream?.getTracks().forEach((t) => t.stop()); if (!over) setCam(false); });
    return () => { over = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  const picture = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setOther(false);
    try {
      const [{ default: jsQR }, bmp] = await Promise.all([import('jsqr'), createImageBitmap(f)]);
      for (const side of [1600, 900, 500]) {
        const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
        const hit = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
        if (hit?.data) { got(hit.data); return; }
      }
      setErr('No code was found in this picture.');
    } catch { setErr('This picture could not be read.'); }
  };
  return (
    <Box name="Scan a code" onBack={onBack} onClose={onBack}>
      {cam ? <video ref={video} className="qrcamera" muted playsInline /> : <p className="small" data-nocamera>The camera cannot be used here. Choose a picture of the code instead.</p>}
      <p className="small muted">{other ? 'This code holds no contact.' : 'Point the camera at the code of a contact: from GateCape, from a phone\u2019s "Share contact", or from a business card.'}</p>
      {err && <p className="error small" role="alert">{err}</p>}
      <label className="ctpick" role="button">Choose a picture of a code<input type="file" name="ct-code-picture" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void picture(f); }} /></label>
      <p className="small muted">The code is read on this device. You see the card before anything is saved.</p>
    </Box>
  );
}

// ---------- the same person twice ----------
function Doubles({ cards, onBack }: { cards: Card[]; onBack: (said?: string) => void }) {
  const sets = useMemo(() => doubles(cards), [cards]);
  const [done, setDone] = useState<string[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const open = sets.filter((s) => !done.includes(s[0].id));
  /** The card with the most in it stays, the others are joined into it and go. */
  const joinSet = async (s: Card[]) => {
    const weight = (c: Card) => (c.user ? 1000 : 0) + JSON.stringify(c).length, [base, ...rest] = [...s].sort((a, b) => weight(b) - weight(a));
    await saveCard(rest.reduce((into, c) => join(into, c), base));
    await dropCards(rest.map((c) => c.id));
  };
  const run = async (list: Card[][]) => { setBusy(true); setErr(null); try { for (const s of list) { await joinSet(s); setDone((d) => [...d, s[0].id]); } } catch (e) { setErr(words(e)); } finally { setBusy(false); } };
  const what = (s: Card[]) => { const phones = new Map<string, number>(); for (const c of s) for (const p of new Set(c.phones.map((x) => phoneKey(x.value)))) phones.set(p, (phones.get(p) ?? 0) + 1); const p = [...phones].find(([k, n]) => k && n > 1); const m = s[0].emails.find((e) => s.slice(1).some((c) => c.emails.some((x) => x.value.toLowerCase() === e.value.toLowerCase()))); return m ? `same mail address ${m.value}` : p ? 'same phone number' : 'same name'; };
  return (
    <Box name="Find doubles" onBack={() => onBack(done.length ? `${done.length} ${done.length === 1 ? 'double was' : 'doubles were'} joined.` : undefined)} onClose={() => onBack()}>
      {!open.length ? <p data-nodoubles>{done.length ? 'All joined.' : 'No doubles: no two cards share a phone number, a mail address or a whole name.'}</p> : <>
        <p className="small">Cards that look like one person. Joining keeps everything from both: phones, addresses and notes are added together, and one card stays.</p>
        {open.length > 1 && <button name="ct-join-all" disabled={busy} onClick={() => void run(open)}>Join all {open.length}</button>}
        {open.map((s) => <div className="ctdouble" key={s[0].id} data-double={nameOf(s[0])}>
          <span className="grow"><span className="rowtitle">{[...new Set(s.map((c) => nameOf(c) || 'No name'))].join(' / ')}</span><span className="small muted">{s.length} cards, {what(s)}</span></span>
          <button className="secondary" name="ct-join-one" disabled={busy} onClick={() => void run([s])}>Join</button>
        </div>)}
      </>}
      {err && <p className="error small" role="alert">{err}</p>}
    </Box>
  );
}
