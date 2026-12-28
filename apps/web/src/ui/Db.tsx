// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { engine } from '../lib/engine';
import { KINDS, columns, constraints, countSql, databases, deleteRow, indexes, pageSql, relations, rowKey, schemas, setCell, toCsv, viewText, type Col, type Rel } from '../lib/db/catalog';
import { pairs } from '../lib/db/cert';
import { connect, type Live, type Typed, type Ui } from '../lib/db/connect';
import type { Shown } from '../lib/db/line';
import { CONNS_MAX, KEPT_MAX, SQL_MAX, change, loadBook, placeId, readAddress, title, vaultSite, type Book, type Conn, type Kept } from '../lib/db/store';
import { CAPS, DbError, PgError, kindOf, type Answer, type Result } from '../lib/db/wire';
import { saveFile } from '../lib/files/device';
import { loadBook as loadSsh, title as sshTitle } from '../lib/ssh/store';
import { VaultClosed, endLease, vaultChoose } from '../lib/vault/apps';
import { onToolsArrived } from '../lib/tools/changed';
import { Grid } from './DbGrid';
import { I, Icon } from './icons';
import './sheet.css';
import './ssh.css';
import './db.css';

/**
 * DB, a tool in Apps: a small client for the person's own PostgreSQL databases. Saved connections, the schemas and
 * tables of a database, the rows of a table, and a window for statements with their results. What is kept is
 * lib/db/store.ts, the password is in the Vault, the connection is lib/db/connect.ts; this file is only the windows.
 *
 * Everything a database sends is shown as text, by React, and never as anything else. Nothing connects and nothing
 * runs by itself: a connection opens on a press, a kept statement is put into the editor and waits for Run.
 */
const D = { mark: <><ellipse cx="12" cy="6" rx="7.500" ry="3" /><path d="M4.500 6v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3V6M4.500 12v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3v-6" /></>, run: <path d="M8 5.500v13l10.500-6.500z" />, stop: <rect x="6.500" y="6.500" width="11" height="11" rx="1.500" />, tree: <path d="M4 6h16M4 12h10M4 18h13" />, again: <path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 4.500v4h-4" /> };
type Page = { is: 'list' } | { is: 'edit'; id?: string } | { is: 'work'; id: string };
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
const PAGE = 200;

export default function Db({ onClose }: { onClose: () => void }) {
  const [book, setBook] = useState<Book | null>(null);
  const [page, setPage] = useState<Page>({ is: 'list' });
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [servers, setServers] = useState<{ id: string; title: string }[]>([]);
  const again = () => { void loadBook().then(setBook, (e) => setErr(words(e))); void loadSsh().then((b) => setServers(b.servers.filter((s) => !s.via).map((s) => ({ id: s.id, title: sshTitle(s) }))), () => {}); };
  useEffect(() => { again(); return onToolsArrived(again); }, []);
  const back = (said?: string) => { setNote(said ?? null); setPage({ is: 'list' }); again(); };
  if (!book) return <Box name="DB" onClose={onClose}>{err ? <p className="error small" role="alert">{err}</p> : <p className="small muted">…</p>}</Box>;
  const one = page.is !== 'list' && page.id ? book.conns.find((c) => c.id === page.id) : undefined;
  if (page.is === 'edit') return <Edit book={book} conn={one} servers={servers} onBack={back} />;
  if (page.is === 'work' && one) return <Work key={one.id} conn={one} book={book} onBack={() => back()} onBook={again} />;
  const direct = engine.config.db === 'all' || (engine.config.db === 'admin' && engine.role === 'admin');
  return (
    <Box name="DB" onClose={onClose}>
      {!direct && <p className="small" role="status" data-nodirect>{engine.config.db ? 'On this GateCape server only administrators may connect to databases directly. Through an SSH tunnel it works for everybody.' : 'GateCape\u2019s server cannot connect to databases directly yet: it needs its update. Through an SSH tunnel it works already.'}</p>}
      <div className="shnew"><button name="db-new" disabled={book.conns.length >= CONNS_MAX} onClick={() => { setNote(null); setPage({ is: 'edit' }); }}><Icon d={I.plus} size={18} /> Add a database</button></div>
      {err && <p className="error small" role="alert">{err}</p>}
      {note && <p className="small" role="status">{note}</p>}
      {book.conns.map((c) => (
        <div key={c.id} className="shrow" data-conn={title(c)}>
          <button className="rowbtn" name="db-open" onClick={() => { setNote(null); setPage({ is: 'work', id: c.id }); }}>
            <span className="shmark dbmark" aria-hidden="true"><Icon d={D.mark} size={22} /></span>
            <span className="grow"><span className="rowtitle">{title(c)}</span><span className="small muted sxline">{c.user}@{c.host}:{c.port}/{c.database || c.user}{c.ssh ? ` · through ${servers.find((s) => s.id === c.ssh)?.title ?? 'an SSH server'}` : ''}</span></span>
          </button>
          <button className="round flat" name="db-edit" aria-label={`Settings of ${title(c)}`} onClick={() => { setNote(null); setPage({ is: 'edit', id: c.id }); }}><Icon d={I.settings} size={20} /></button>
        </div>
      ))}
      {!book.conns.length && <p className="small" data-empty>No database yet. Add one by its address, or paste a line like postgres://user@host:5432/name.</p>}
      <p className="small muted">For your own PostgreSQL databases. The connection is made on this device and is encrypted between it and your database; GateCape passes it on and cannot read it: no password, no statement, no row. The password is kept in your Vault, and the list of databases is the same on all your devices. A database is reached from GateCape's address; for 14 days GateCape keeps a sealed mark of which account connected to which database, to answer complaints about abuse. A database that listens only on its own server is reached through an SSH tunnel, over a server of your SSH client.</p>
    </Box>
  );
}

function Box({ name, onBack, onClose, children }: { name: string; onBack?: () => void; onClose: () => void; children: ReactNode }) {
  return (
    <div className="backdrop top sxover" onClick={onBack ?? onClose}>
      <div className="modal sxbox" onClick={(e) => e.stopPropagation()}>
        <header>
          {onBack && <button className="round flat" name="db-back" aria-label="Back" onClick={onBack}><Icon d={I.back} /></button>}
          <b className="grow">{name}</b>
          {!onBack && <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>}
        </header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}
const Ask = ({ onClose, children, wide }: { onClose: () => void; children: ReactNode; wide?: boolean }) => (
  <div className="backdrop top sxask" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className={`modal confirm${wide ? ' dbwide' : ''}`} onClick={(e) => e.stopPropagation()}>{children}</div></div>
);

// ---------- a connection's settings ----------
function Edit({ book, conn, servers, onBack }: { book: Book; conn?: Conn; servers: { id: string; title: string }[]; onBack: (said?: string) => void }) {
  const [p, setP] = useState({ name: conn?.name ?? '', host: conn?.host ?? '', port: String(conn?.port ?? 5432), user: conn?.user ?? '', database: conn?.database ?? '', ssh: conn?.ssh ?? '' });
  const [err, setErr] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [dropped, setDropped] = useState(false);
  const pinned = conn ? book.certs[placeId(conn)] : undefined;
  const plainYes = conn ? book.plain?.[placeId(conn)] : undefined;
  const set = (k: keyof typeof p, v: string) => setP((x) => ({ ...x, [k]: v }));
  /** A whole address pasted into the first field fills the others. A password in it is not taken: it is typed at the first connection and goes to the Vault. */
  const host = (v: string) => {
    if (!/[/@]|^postgres/i.test(v)) return set('host', v);
    const a = readAddress(v);
    setDropped(!!a.password);
    setP((x) => ({ ...x, host: a.host, port: a.port ? String(a.port) : x.port, user: a.user ?? x.user, database: a.database ?? x.database }));
  };
  const save = async () => {
    const port = Number(p.port), h = p.host.trim().toLowerCase();
    if (!h || !/^[a-z0-9_.:-]+$/i.test(h)) return setErr('Please enter the address of the database: a name like db.example.com, or an address like 198.51.100.9.');
    if (!Number.isInteger(port) || port < 1 || port > 65535) return setErr('The port is a number from 1 to 65535. PostgreSQL\u2019s own is 5432.');
    if (!p.ssh && port < 1024) return setErr('GateCape connects to databases only at ports from 1024 up. PostgreSQL\u2019s own is 5432.');
    if (!p.user.trim()) return setErr('Please enter the user of the database.');
    const id = conn?.id ?? crypto.randomUUID();
    try {
      await change((b) => {
        const next: Conn = { id, name: p.name.trim().slice(0, 60), host: h, port, user: p.user.trim(), database: p.database.trim(), ...(p.ssh ? { ssh: p.ssh } : {}) };
        const at = b.conns.findIndex((c) => c.id === id);
        if (at >= 0) b.conns[at] = { ...next, ...(b.conns[at].vault ? { vault: b.conns[at].vault } : {}), v: b.conns[at].v }; else b.conns.push(next);
      });
      onBack();
    } catch (e) { setErr(words(e)); }
  };
  return (
    <Box name={conn ? 'Database' : 'Add a database'} onBack={() => onBack()} onClose={() => onBack()}>
      <form className="sxform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="sxtwo">
          <label>Address<input name="db-host" autoFocus={!conn} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={2000} placeholder="db.example.com or postgres://…" value={p.host} onChange={(e) => host(e.target.value)} /></label>
          <label>Port<input name="db-port" inputMode="numeric" maxLength={5} value={p.port} onChange={(e) => set('port', e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        {dropped && <p className="small" role="status" data-dropped>The password in the address was not taken. You are asked for it at the first connection, and it is kept in your Vault.</p>}
        <label>Database<input name="db-database" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={100} placeholder="the same as the user, if empty" value={p.database} onChange={(e) => set('database', e.target.value)} /></label>
        <label>User<input name="db-user" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={100} value={p.user} onChange={(e) => set('user', e.target.value)} /></label>
        <label>Connect through
          <select name="db-ssh" value={p.ssh} onChange={(e) => set('ssh', e.target.value)}>
            <option value="">Directly (the database is reachable from the internet, with TLS)</option>
            {servers.map((s) => <option key={s.id} value={s.id}>SSH tunnel: {s.title}</option>)}
            {p.ssh && !servers.some((s) => s.id === p.ssh) && <option value={p.ssh}>SSH tunnel: a server that is not in the SSH client any more</option>}
          </select>
        </label>
        {p.ssh
          ? <p className="small muted" data-tunnelhint>The address is the database's as that server sees it: 127.0.0.1 if the database runs on the server itself. The server must be in your SSH client with its key checked and its password or key in the Vault.</p>
          : servers.length === 0 && <p className="small muted">For a database that listens only on its own server, add that server in the SSH client first; then it can be chosen here as an SSH tunnel.</p>}
        <label>Name<input name="db-name" maxLength={60} placeholder="as you want to see it in the list" value={p.name} onChange={(e) => set('name', e.target.value)} /></label>
        <p className="small muted">{conn?.vault ? 'The password is in your Vault. If the address or the user is changed here, it is asked again.' : 'The password is asked at the first connection and kept in your Vault, nowhere else.'}</p>
        {err && <p className="error small" role="alert">{err}</p>}
        <button name="db-save">{conn ? 'Save' : 'Add'}</button>
        {conn && pinned && <button type="button" className="secondary" name="db-forgetcert" onClick={() => { void change((b) => { delete b.certs[placeId(conn)]; }).then(() => onBack('The certificate was forgotten. At the next connection the database\u2019s certificate is shown to you again.'), (e) => setErr(words(e))); }}>Forget the certificate</button>}
        {conn && plainYes && <button type="button" className="secondary" name="db-forgetplain" onClick={() => { void change((b) => { delete b.plain?.[placeId(conn)]; }).then(() => onBack('Taken back. Before the password goes to this database without TLS inside the tunnel again, you are asked.'), (e) => setErr(words(e))); }}>Ask again before sending the password without TLS</button>}
        {conn && <button type="button" className="secondary sxdel" name="db-remove" onClick={() => setGone(true)}>Remove from the list</button>}
      </form>
      {conn && pinned && <p className="small muted sxprint" data-pinned>Certificate kept for this database (SHA-256): {pairs(pinned)}</p>}
      {gone && conn && (
        <Ask onClose={() => setGone(false)}>
          <b>Remove "{title(conn)}"?</b>
          <p className="small muted">It is removed from the list on all your devices. Nothing changes in the database.{conn.vault ? ' Its password stays in your Vault; you can delete it there.' : ''}</p>
          <button className="danger" name="db-removeyes" onClick={() => { void change((b) => { b.conns = b.conns.filter((c) => c.id !== conn.id); }).then(() => onBack(`"${title(conn)}" was removed.`), (e) => { setGone(false); setErr(words(e)); }); }}>Remove</button>
          <button className="secondary" onClick={() => setGone(false)}>Cancel</button>
        </Ask>
      )}
    </Box>
  );
}

// ---------- questions while connecting ----------
type Question = { is: 'password'; error?: string; mayKeep: boolean; done: (t: Typed | null) => void } | { is: 'cert'; cert: Shown; done: (yes: boolean) => void } | { is: 'plain'; done: (yes: boolean) => void };

function PasswordAsk({ conn, q }: { conn: Conn; q: Extract<Question, { is: 'password' }> }) {
  const [v, setV] = useState('');
  const [keep, setKeep] = useState(true);
  const [pickErr, setPickErr] = useState<string | null>(null);
  const stop = () => { endLease(); q.done(null); };
  const pick = async () => {
    setPickErr(null);
    try {
      const h = conn.host.toLowerCase(), site = vaultSite(conn);
      const e = await vaultChoose('password', `To choose the password for ${conn.user}@${conn.host}`, (i) => (i.site === site ? 4 : 0) + (`${i.site} ${i.name}`.toLowerCase().includes(h) ? 2 : 0) + (i.user === conn.user ? 1 : 0));
      if (e) q.done({ password: e.secret, keep: true, from: e.id });
    } catch (e) { setPickErr(e instanceof VaultClosed ? 'The Vault was not opened.' : words(e)); }
  };
  return (
    <Ask onClose={stop}>
      <form className="sxform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); q.done({ password: v, keep: q.mayKeep && keep }); setV(''); }}>
        <b>Password for {conn.user}@{conn.host}</b>
        <label>Password<input name="db-password" autoFocus type="password" autoComplete="new-password" autoCapitalize="none" spellCheck={false} maxLength={1000} value={v} onChange={(e) => setV(e.target.value)} /></label>
        {q.mayKeep
          ? <label className="check"><input type="checkbox" name="db-keep" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep it in the Vault</label>
          : <p className="small muted" data-novault>The password is not kept: this device has no Vault yet. Make one in Apps, Tools, and you are not asked each time.</p>}
        {q.error && <p className="error small" role="alert">{q.error}</p>}
        {pickErr && <p className="error small" role="alert">{pickErr}</p>}
        <button name="db-ok">Connect</button>
        {q.mayKeep && <button type="button" className="secondary" name="db-fromvault" onClick={() => void pick()}>Choose from the Vault</button>}
        <button type="button" className="secondary" onClick={stop}>Cancel</button>
      </form>
    </Ask>
  );
}
const day = (t?: number) => (t === undefined ? 'unknown' : new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }));
function CertAsk({ q }: { q: Extract<Question, { is: 'cert' }> }) {
  const c = q.cert, s = c.says, now = Date.now(), old = s?.to !== undefined && s.to < now, early = s?.from !== undefined && s.from > now;
  return (
    <Ask onClose={() => q.done(false)}>
      <b>Is this your database?</b>
      <p className="small">{c.host} shows a certificate that no authority known to browsers vouches for. That is usual for a database: many sign their own. Nothing has been sent yet. Compare it with what you know of your database, and go on only if it is the right one.</p>
      <div className="dbcert" data-cert>
        {s ? <>
          <span>For</span><b>{s.subject}</b>
          <span>Signed by</span><b>{s.self ? 'itself' : s.issuer}</b>
          <span>Holds</span><b className={old || early ? 'error' : undefined}>{day(s.from)} to {day(s.to)}{old ? ' (expired)' : early ? ' (not yet)' : ''}</b>
        </> : <><span>Certificate</span><b>could not be read; only its fingerprint is known</b></>}
        <span>SHA-256</span><b className="sxprint" data-print>{pairs(c.print)}</b>
      </div>
      <p className="small muted">It is kept for this database after that. If the database ever shows another one, the connection stops and nothing is sent.</p>
      <button name="db-certyes" onClick={() => q.done(true)}>It is my database</button>
      <button className="secondary" name="db-certno" autoFocus onClick={() => q.done(false)}>Cancel</button>
    </Ask>
  );
}
function PlainAsk({ conn, q }: { conn: Conn; q: Extract<Question, { is: 'plain' }> }) {
  return (
    <Ask onClose={() => q.done(false)}>
      <b>Send the password without TLS?</b>
      <p className="small">The database at {conn.host}:{conn.port} offers no encryption of its own and asks for the password as it is. On the way to the SSH server it is inside the tunnel; from that server to the database it travels in the clear. On the server itself (127.0.0.1) nobody else sees it; across a network of others, somebody could.</p>
      <p className="small muted">You are asked this once for this database.</p>
      <button name="db-plainyes" onClick={() => q.done(true)}>Send it</button>
      <button className="secondary" autoFocus onClick={() => q.done(false)}>Cancel</button>
    </Ask>
  );
}

// ---------- a result ----------
/** Rows as a table. Every cell is text; a press on one opens it whole. */
const capsNote = (r: Result) => [r.dropped > 0 && `${r.dropped.toLocaleString()} more ${r.dropped === 1 ? 'row' : 'rows'} came and ${r.dropped === 1 ? 'is' : 'are'} not shown`, r.cut > 0 && `${r.cut} long ${r.cut === 1 ? 'cell is' : 'cells are'} cut at ${CAPS.cell.toLocaleString()} signs`].filter(Boolean).join('; ');
/** Where in the statement the database found the fault: line and place in it. */
function placeIn(sql: string, position?: number): string {
  if (!position) return '';
  const before = sql.slice(0, position - 1), line = before.split('\n').length;
  return ` (line ${line}, place ${position - before.lastIndexOf('\n') - 1})`;
}
const Fault = ({ e, sql }: { e: PgError; sql?: string }) => (
  <div className="dberr" role="alert" data-fault={e.code}>
    <b>{e.fields.S ?? 'ERROR'}: {e.message}{sql ? placeIn(sql, e.position) : ''}</b>
    {e.detail && <span>{e.detail}</span>}
    {e.hint && <span>Hint: {e.hint}</span>}
  </div>
);
const csvName = (name: string) => `${name.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'result'}.csv`;
const saveCsv = (r: Result, name: string) => saveFile(csvName(name), new Blob([toCsv(r)], { type: 'text/csv' }), 'text/csv');

// ---------- the window of one database ----------
type View = { is: 'query' } | { is: 'table'; schema: string; rel: Rel };
function Work({ conn, book, onBack, onBook }: { conn: Conn; book: Book; onBack: () => void; onBook: () => void }) {
  const [live, setLive] = useState<Live | null>(null);
  const [database, setDatabase] = useState<string | undefined>(undefined);
  const [said, setSaid] = useState('Connecting…');
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState<Question | null>(null);
  const [round, setRound] = useState(0);
  const [dbs, setDbs] = useState<string[]>([]);
  const [tree, setTree] = useState<{ schemas: string[]; rels: Record<string, Rel[] | 'loading' | string> }>({ schemas: [], rels: {} });
  const [view, setView] = useState<View>({ is: 'query' });
  const [side, setSide] = useState(false);
  const [state, setState] = useState('I');
  const liveRef = useRef<Live | null>(null);

  useEffect(() => {
    let off = false;
    setLive(null); setErr(null); setSaid('Connecting…'); setTree({ schemas: [], rels: {} }); setView({ is: 'query' }); setState('I');
    const ui: Ui = {
      say: (t) => { if (!off) setSaid(t); },
      password: (x) => new Promise((done) => { if (off) return done(null); setQ({ is: 'password', ...x, done: (t) => { setQ(null); done(t); } }); }),
      certificate: (cert) => new Promise((done) => { if (off) return done(false); setQ({ is: 'cert', cert, done: (y) => { setQ(null); done(y); } }); }),
      plain: () => new Promise((done) => { if (off) return done(false); setQ({ is: 'plain', done: (y) => { setQ(null); done(y); } }); }),
    };
    connect(conn, database, ui).then(async (l) => {
      if (off) return l.close();
      liveRef.current = l; setLive(l); onBook();
      void l.way.ended.then(() => { if (!off && liveRef.current === l) { setErr('The SSH server ended the connection.'); } });
      try {
        const [d, s] = [await databases(l.session).catch(() => [l.database]), await schemas(l.session)];
        if (off) return;
        setDbs(d.includes(l.database) ? d : [l.database, ...d]);
        setTree({ schemas: s, rels: {} });
        const first = s.includes('public') ? 'public' : s[0];
        if (first) void openSchema(l, first);
      } catch (e) { if (!off) setErr(words(e)); }
    }, (e) => { if (!off) { setQ(null); setErr(e instanceof DbError && e.kind === 'stopped' ? e.message : words(e)); } });
    return () => { off = true; liveRef.current?.close(); liveRef.current = null; endLease(); };
  }, [conn.id, database, round]);
  // A sign of life while the window is open, so that the line is not taken for dead.
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => { if (!document.hidden && !live.session.ended) void live.session.ask('SELECT 1').catch(() => {}); }, 240_000);
    return () => clearInterval(t);
  }, [live]);

  const openSchema = async (l: Live, schema: string) => {
    setTree((t) => ({ ...t, rels: { ...t.rels, [schema]: 'loading' } }));
    try { const list = await relations(l.session, schema); setTree((t) => ({ ...t, rels: { ...t.rels, [schema]: list } })); } catch (e) { setTree((t) => ({ ...t, rels: { ...t.rels, [schema]: words(e) } })); }
  };
  const toggle = (schema: string) => { if (!live) return; if (tree.rels[schema] !== undefined) setTree((t) => { const { [schema]: _, ...rest } = t.rels; return { ...t, rels: rest }; }); else void openSchema(live, schema); };
  const lost = !!live && live.session.ended;
  const name = title(conn);

  return (
    <div className="backdrop top sxover dbback">
      <div className="modal dbwin" data-db={name} data-state={live ? (lost ? 'lost' : 'open') : err ? 'failed' : 'connecting'}>
        <header>
          <button className="round flat" name="db-back" aria-label="Back to the list" onClick={onBack}><Icon d={I.back} /></button>
          <button className="round flat dbtreebtn" name="db-tree" aria-label="Tables" aria-pressed={side} onClick={() => setSide(!side)}><Icon d={D.tree} /></button>
          <b className="grow dbtitle">{name}</b>
          {state !== 'I' && live && <span className={`dbbadge${state === 'E' ? ' bad' : ''}`} data-transaction={state}>{state === 'E' ? 'failed transaction: ROLLBACK' : 'in a transaction'}</span>}
          {live && dbs.length > 1 && <select name="db-database" aria-label="Database" value={live.database} onChange={(e) => setDatabase(e.target.value)}>{dbs.map((d) => <option key={d} value={d}>{d}</option>)}</select>}
        </header>
        {!live ? (
          <div className="dbwait">
            {err ? <><p className="error" role="alert" data-failed>{err}</p><button name="db-again" onClick={() => setRound(round + 1)}>Try again</button><button className="secondary" onClick={onBack}>Back</button></> : <p className="muted" role="status">{said}</p>}
          </div>
        ) : (
          <div className="dbmain">
            <nav className={`dbside${side ? ' on' : ''}`} aria-label="Schemas and tables">
              <button className={`dbnode dbq${view.is === 'query' ? ' on' : ''}`} name="db-query" onClick={() => { setView({ is: 'query' }); setSide(false); }}><Icon d={I.edit} size={17} /> Statements</button>
              {tree.schemas.map((s) => { const rels = tree.rels[s]; return (
                <div key={s} data-schema={s}>
                  <button className="dbnode dbschema" name="db-schema" aria-expanded={rels !== undefined} onClick={() => toggle(s)}><span aria-hidden="true">{rels !== undefined ? '▾' : '▸'}</span> {s}</button>
                  {rels === 'loading' ? <p className="small muted dbleaf">…</p> : typeof rels === 'string' ? <p className="small error dbleaf">{rels}</p> : rels?.map((r) => (
                    <button key={r.oid} className={`dbnode dbleaf${view.is === 'table' && view.rel.oid === r.oid ? ' on' : ''}`} name="db-rel" data-rel={r.name} title={KINDS[r.kind]} onClick={() => { setView({ is: 'table', schema: s, rel: r }); setSide(false); }}><i className={`dbk k${r.kind}`} aria-hidden="true">{r.kind === 'r' || r.kind === 'p' ? 'T' : r.kind === 'S' ? '#' : 'V'}</i>{r.name}</button>
                  ))}
                  {Array.isArray(rels) && !rels.length && <p className="small muted dbleaf">nothing in it</p>}
                </div>
              ); })}
            </nav>
            <section className="dbpane">
              {(err || lost) && <div className="dberr" role="alert" data-lost><b>{err ?? 'The connection to the database ended.'}</b><button name="db-again" onClick={() => setRound(round + 1)}>Connect again</button></div>}
              {live.note && <p className="small" role="status" data-note>{live.note}</p>}
              <div hidden={view.is !== 'query'} className="dbfill"><Query live={live} book={book} onBook={onBook} onState={setState} name={name} /></div>
              {view.is === 'table' && <Table key={`${view.schema}.${view.rel.oid}`} live={live} schema={view.schema} rel={view.rel} onState={setState} />}
            </section>
          </div>
        )}
        {live && <footer className="dbfoot small muted" data-info>{live.info}</footer>}
      </div>
      {q?.is === 'password' && <PasswordAsk conn={conn} q={q} />}
      {q?.is === 'cert' && <CertAsk q={q} />}
      {q?.is === 'plain' && <PlainAsk conn={conn} q={q} />}
    </div>
  );
}

// ---------- statements ----------
function Query({ live, book, onBook, onState, name }: { live: Live; book: Book; onBook: () => void; onState: (s: string) => void; name: string }) {
  const [sql, setSql] = useState('');
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState<{ answer: Answer; sql: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [keeping, setKeeping] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null | undefined>(undefined);
  const box = useRef<HTMLTextAreaElement>(null);
  const run = async () => {
    const t = box.current, picked = t && t.selectionEnd > t.selectionStart ? sql.slice(t.selectionStart, t.selectionEnd) : sql;
    if (busy || !picked.trim()) return;
    setBusy(true); setErr(null);
    try {
      const answer = await live.session.run(picked, CAPS, () => { void live.stop().catch(() => {}); });
      setA({ answer, sql: picked }); onState(answer.state);
    } catch (e) { setErr(words(e)); setA(null); } finally { setBusy(false); }
  };
  const keep = async () => {
    const n = (keeping ?? '').trim();
    if (!n || !sql.trim()) return;
    try { await change((b) => { const had = b.kept.find((k) => k.name === n); if (had) had.sql = sql.slice(0, SQL_MAX); else if (b.kept.length < KEPT_MAX) b.kept.push({ id: crypto.randomUUID(), name: n.slice(0, 80), sql: sql.slice(0, SQL_MAX) }); }); setKeeping(null); onBook(); } catch (e) { setErr(words(e)); }
  };
  const drop = async (k: Kept) => { try { await change((b) => { b.kept = b.kept.filter((x) => x.id !== k.id); }); onBook(); } catch (e) { setErr(words(e)); } };
  const loaded = book.kept.find((k) => k.sql === sql);
  return (
    <>
      <div className="dbedit">
        <textarea ref={box} name="db-sql" spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder="SELECT …" maxLength={SQL_MAX} value={sql} onChange={(e) => setSql(e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void run(); } }} />
        <div className="dbbar">
          {busy
            ? <button className="danger" name="db-stop" onClick={() => { void live.stop().catch((e) => setErr(`The database could not be asked to stop (${words(e)}).`)); }}><Icon d={D.stop} size={18} /> Stop</button>
            : <button name="db-run" disabled={!sql.trim()} onClick={() => void run()}><Icon d={D.run} size={18} /> Run</button>}
          {book.kept.length > 0 && <select name="db-kept" aria-label="Kept statements" value={loaded?.id ?? ''} onChange={(e) => { const k = book.kept.find((x) => x.id === e.target.value); if (k) { setSql(k.sql); setA(null); } }}><option value="">Kept statements…</option>{book.kept.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>}
          {keeping === null
            ? <button className="secondary" name="db-keepsql" disabled={!sql.trim()} onClick={() => setKeeping(loaded?.name ?? '')}>Keep</button>
            : <form className="dbkeep" onSubmit={(e) => { e.preventDefault(); void keep(); }}><input name="db-keepname" autoFocus maxLength={80} placeholder="Name of the statement" value={keeping} onChange={(e) => setKeeping(e.target.value)} /><button name="db-keepok" disabled={!keeping.trim()}>Keep</button><button type="button" className="secondary" onClick={() => setKeeping(null)}>Cancel</button></form>}
          {loaded && keeping === null && <button className="secondary sxdel" name="db-dropsql" onClick={() => void drop(loaded)}>Remove "{loaded.name}"</button>}
          {busy && <span className="small muted" role="status">Running…</span>}
        </div>
      </div>
      <div className="dbout" data-out>
        {err && <div className="dberr" role="alert"><b>{err}</b></div>}
        {!a && !err && <p className="small muted">Ctrl+Enter runs what is in the field, or only the part that is marked. A kept statement is put into the field and waits for Run. Kept statements are the same on all your devices.</p>}
        {a && <>
          {a.answer.results.map((r, i) => (
            <div key={i} className="dbres" data-result={i}>
              <div className="dbtag small"><b data-tag>{r.tag || 'empty statement'}</b>{r.columns.length > 0 && <span className="muted"> · {r.rows.length.toLocaleString()} {r.rows.length === 1 ? 'row' : 'rows'} shown</span>}{capsNote(r) && <span className="dbwarn" data-caps> · {capsNote(r)}</span>}{r.rows.length > 0 && <button className="secondary dbsmall" name="db-csv" onClick={() => void saveCsv(r, name).catch((e) => setErr(words(e)))}>Save as CSV</button>}</div>
              {r.columns.length > 0 && <Grid r={r} onCell={(n, c) => setShown(r.rows[n][c])} />}
            </div>
          ))}
          {a.answer.over && <p className="dbwarn small" role="status" data-over>The answer grew larger than {Math.round(CAPS.bytes / 1024 / 1024)} MB, so the database was asked to stop.</p>}
          {a.answer.error && <Fault e={a.answer.error} sql={a.sql} />}
          {a.answer.notices.length > 0 && <pre className="dbnotes" data-notices>{a.answer.notices.join('\n')}</pre>}
          <p className="small muted" data-took>{a.answer.error ? 'Stopped at the error' : 'Done'} in {a.answer.ms.toLocaleString()} ms.</p>
        </>}
      </div>
      {shown !== undefined && <CellView value={shown} onClose={() => setShown(undefined)} />}
    </>
  );
}

/** One cell, whole, to read and copy. With `onSave`, to change. */
function CellView({ value, column, onClose, onSave, onDelete }: { value: string | null; column?: string; onClose: () => void; onSave?: (v: string | null) => Promise<void>; onDelete?: () => Promise<void> }) {
  const [v, setV] = useState(value ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const cut = value !== null && value.length >= CAPS.cell;
  const act = (f: () => Promise<void>) => { if (busy) return; setBusy(true); setErr(null); f().then(onClose, (e) => { setErr(e instanceof PgError ? [e.message, e.detail].filter(Boolean).join(' ') : words(e)); setBusy(false); }); };
  return (
    <Ask onClose={onClose} wide>
      <b>{column ?? 'Cell'}{value === null && <span className="muted"> · NULL</span>}</b>
      <textarea name="db-cell" className="dbcell" rows={8} spellCheck={false} readOnly={!onSave || cut} value={v} onChange={(e) => setV(e.target.value)} />
      {cut && <p className="small muted">This cell is longer than {CAPS.cell.toLocaleString()} signs and is shown cut, so it cannot be changed here.</p>}
      {err && <p className="error small" role="alert">{err}</p>}
      {onSave && !cut && <button name="db-cellsave" disabled={busy || (v === (value ?? '') && value !== null)} onClick={() => act(() => onSave(v))}>Save</button>}
      {onSave && value !== null && <button className="secondary" name="db-cellnull" disabled={busy} onClick={() => act(() => onSave(null))}>Set to NULL</button>}
      <button className="secondary" name="db-cellcopy" onClick={() => { void navigator.clipboard?.writeText(value ?? '').catch(() => {}); }}>Copy</button>
      {onDelete && (sure
        ? <button className="danger" name="db-rowdeleteyes" disabled={busy} onClick={() => act(onDelete)}>Yes, delete this row</button>
        : <button className="secondary sxdel" name="db-rowdelete" onClick={() => setSure(true)}>Delete the row</button>)}
      <button className="secondary" onClick={onClose}>Close</button>
    </Ask>
  );
}

// ---------- a table ----------
function Table({ live, schema, rel, onState }: { live: Live; schema: string; rel: Rel; onState: (s: string) => void }) {
  const [tab, setTab] = useState<'data' | 'structure'>(rel.kind === 'S' ? 'structure' : 'data');
  const [cols, setCols] = useState<Col[] | null>(null);
  const [r, setR] = useState<Result | null>(null);
  const [fault, setFault] = useState<PgError | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [where, setWhere] = useState('');
  const [asked, setAsked] = useState('');
  const [order, setOrder] = useState<{ column: string; down: boolean } | undefined>(undefined);
  const [offset, setOffset] = useState(0);
  const [count, setCount] = useState<string | null>(null);
  const [at, setAt] = useState<{ row: number; col: number } | null>(null);
  const [more, setMore] = useState<{ indexes: Result; rules: Result; view: string } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const data = rel.kind !== 'S';

  useEffect(() => { let off = false; columns(live.session, rel.oid).then((c) => { if (!off) setCols(c); }, (e) => { if (!off) setFault(e instanceof PgError ? e : words(e)); }); return () => { off = true; }; }, [rel.oid]);
  useEffect(() => {
    // The columns first: with a key, the rows come in its order.
    if (!data || tab !== 'data' || !cols) return;
    let off = false;
    setBusy(true); setFault(null);
    live.session.run(pageSql(schema, rel.name, { where: asked, order, keys: cols.filter((c) => c.key).map((c) => c.name), limit: PAGE, offset }), { ...CAPS, rows: PAGE }).then((a) => {
      if (off) return;
      onState(a.state);
      if (a.error) { setFault(a.error); setR(null); } else setR(a.results[0] ?? null);
    }, (e) => { if (!off) setFault(words(e)); }).finally(() => { if (!off) setBusy(false); });
    return () => { off = true; };
  }, [tab, asked, order, offset, turn, cols]);
  useEffect(() => {
    if (tab !== 'structure' || more) return;
    let off = false;
    Promise.all([indexes(live.session, rel.oid), constraints(live.session, rel.oid), rel.kind === 'v' || rel.kind === 'm' ? viewText(live.session, rel.oid) : Promise.resolve('')]).then(([i, c, v]) => { if (!off) setMore({ indexes: i, rules: c, view: v }); }, (e) => { if (!off) setFault(e instanceof PgError ? e : words(e)); });
    return () => { off = true; };
  }, [tab]);

  const names = r?.columns.map((c) => c.name) ?? [];
  const key = at && r && cols && (rel.kind === 'r' || rel.kind === 'p') ? rowKey(cols, names, r.rows[at.row]) : null;
  const exact = async () => { setCount('…'); const a = await live.session.run(countSql(schema, rel.name, asked)).catch(() => null); setCount(a && !a.error ? Number(a.results[0]?.rows[0]?.[0] ?? 0).toLocaleString() : null); if (a) onState(a.state); };
  const changed = (tag: string, want: string) => { if (tag !== want) throw new Error(`The database answered "${tag}" where "${want}" was expected, so check the row.`); setSaid(tag); setTurn((t) => t + 1); };
  return (
    <div className="dbfill" data-table={rel.name}>
      <div className="dbhead">
        <b className="dbtitle">{schema}.{rel.name}</b><span className="small muted">{KINDS[rel.kind] ?? ''}</span>
        <div className="dbtabs" role="tablist">
          {data && <button role="tab" aria-selected={tab === 'data'} name="db-tabdata" className={tab === 'data' ? 'on' : ''} onClick={() => setTab('data')}>Rows</button>}
          <button role="tab" aria-selected={tab === 'structure'} name="db-tabstructure" className={tab === 'structure' ? 'on' : ''} onClick={() => setTab('structure')}>Structure</button>
        </div>
      </div>
      {tab === 'data' && <>
        <form className="dbbar" onSubmit={(e) => { e.preventDefault(); setOffset(0); setCount(null); setAsked(where); setTurn((t) => t + 1); }}>
          <input name="db-where" className="dbwhere" spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder="Only rows where…  for example  price > 10 AND name LIKE 'A%'" value={where} onChange={(e) => setWhere(e.target.value)} />
          <button name="db-refresh" aria-label="Show the rows again" title="Show the rows again"><Icon d={D.again} size={18} /></button>
        </form>
        <div className="dbtag small">
          <button className="secondary dbsmall" name="db-prev" disabled={busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Earlier</button>
          <span data-range>{r ? (r.rows.length ? `Rows ${(offset + 1).toLocaleString()} to ${(offset + r.rows.length).toLocaleString()}` : offset ? 'No more rows' : 'No rows') : busy ? '…' : ''}</span>
          <button className="secondary dbsmall" name="db-next" disabled={busy || !r || r.rows.length < PAGE} onClick={() => setOffset(offset + PAGE)}>Later</button>
          <span className="muted" data-count>{count !== null ? `${count} in all` : !asked && rel.rows >= 0 ? `about ${rel.rows.toLocaleString()} in all` : ''}</span>
          {count === null && <button className="secondary dbsmall" name="db-count" onClick={() => void exact()}>Count</button>}
          {r && r.rows.length > 0 && <button className="secondary dbsmall" name="db-csv" onClick={() => void saveCsv(r, rel.name).catch((e) => setFault(words(e)))}>Save as CSV</button>}
          {r && capsNote(r) && <span className="dbwarn" data-caps>{capsNote(r)}</span>}
          {said && <span role="status" data-said>{said}</span>}
        </div>
        {fault && (typeof fault === 'string' ? <div className="dberr" role="alert"><b>{fault}</b></div> : <Fault e={fault} />)}
        {r && <Grid r={r} order={order} onOrder={(c) => { setOffset(0); setOrder(order?.column === c ? (order.down ? undefined : { column: c, down: true }) : { column: c, down: false }); }} onCell={(row, col) => { setSaid(null); setAt({ row, col }); }} />}
      </>}
      {tab === 'structure' && (
        <div className="dbout">
          {fault && (typeof fault === 'string' ? <div className="dberr" role="alert"><b>{fault}</b></div> : <Fault e={fault} />)}
          {cols && <Grid r={{ columns: ['Column', 'Type', 'Empty allowed', 'If nothing is given', 'Key'].map((n) => ({ name: n, type: 25, table: 0, attr: 0 })), rows: cols.map((c) => [c.name, c.type, c.notNull ? 'no' : 'yes', c.fallback, c.key ? 'key' : '']), tag: '', dropped: 0, cut: 0 }} />}
          {more && more.indexes.rows.length > 0 && <Grid r={more.indexes} />}
          {more && more.rules.rows.length > 0 && <Grid r={more.rules} />}
          {more?.view && <pre className="dbnotes" data-view>{more.view}</pre>}
        </div>
      )}
      {at && r && r.rows[at.row] && <CellView value={r.rows[at.row][at.col]} column={names[at.col]} onClose={() => setAt(null)}
        onSave={key ? async (v) => changed(await setCell(live.session, schema, rel.name, key, names[at.col], v), 'UPDATE 1') : undefined}
        onDelete={key ? async () => changed(await deleteRow(live.session, schema, rel.name, key), 'DELETE 1') : undefined} />}
    </div>
  );
}
