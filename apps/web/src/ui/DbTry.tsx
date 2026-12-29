// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState } from 'react';
import type { Col } from '../lib/db/catalog';
import { dirty, noDraft, readOnly } from '../lib/db/edit';
import { FIRST, NotHere, SCHEMA, TABLES, runExample, type ExTable } from '../lib/db/example';
import type { Result } from '../lib/db/wire';
import { needAccount } from '../lib/guest';
import { Full } from './Full';
import { ColumnForm, Columns, EditGrid, useDraft, useLeave, type Guard } from './DbEdit';
import { Paged, Pager } from './DbGrid';
import { I, Icon } from './icons';
import './ssh.css';
import './db.css';

/**
 * DB on the public page: an example database to look around in. It is held in the page (lib/db/example.ts) and
 * connects to nothing; opening it starts nothing. A database of one's own needs its password in a Vault and a
 * connection, both of which exist only in an account, so every such step asks for the sign-in. Nothing typed here
 * is kept. It draws with the real window's styles and names, so it looks and behaves like it.
 */
const OWN = 'Your own PostgreSQL databases are opened in GateCape, with a free account: the password stays in your Vault, the connection is encrypted between your device and the database, and an SSH tunnel reaches a database that listens only on its own server.';
const ask = (what = OWN) => void needAccount(what);
const RUN = <path d="M8 5.500v13l10.500-6.500z" />;
const TREE = <path d="M4 6h16M4 12h16M4 18h16" />;
const quoted = (v: string) => `'${v.replace(/'/g, "''")}'`;

const WRITES = 'Statements that change something run on a database of your own, in GateCape with a free account. The example can only be read.';
/** The example is small, and so are its pages. */
const SIZES = [10, 50];
type Got = { r?: Result; fault?: string; write?: boolean };
const answer = (sql: string): Got => { try { return { r: runExample(sql) }; } catch (e) { if (e instanceof NotHere) return { fault: e.message, write: e.write }; throw e; } };

function Statements() {
  const [size, setSize] = useState(SIZES[0]), [sql, setSql] = useState(FIRST), [r, setR] = useState<Result | null>(null), [err, setErr] = useState<string | null>(null);
  const run = () => {
    const g = answer(sql);
    setR(g.r ?? null); setErr(g.fault ?? null);
    if (g.write) ask(WRITES);
  };
  return (
    <>
      <div className="dbedit">
        <textarea name="db-sql" spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder="SELECT …" maxLength={2000} value={sql} onChange={(e) => setSql(e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } }} />
        <div className="dbbar">
          <button name="db-run" disabled={!sql.trim()} onClick={run}><Icon d={RUN} size={18} /> Run</button>
          <button className="secondary" name="db-keepsql" disabled={!sql.trim()} onClick={() => ask('Statements are kept in your account, the same on all your devices. That works in GateCape, with a free account.')}>Keep</button>
        </div>
      </div>
      <div className="dbout" data-out>
        {err && <div className="dberr" role="alert" data-nothere><b>{err}</b></div>}
        {!r && !err && <p className="small muted">Ctrl+Enter or Run answers the statement from the example. Try another table, a condition or an order.</p>}
        {r && <div className="dbres" data-result={0}>
          <div className="dbtag small"><b data-tag>{r.tag}</b><span className="muted"> · {r.rows.length.toLocaleString()} {r.rows.length === 1 ? 'row' : 'rows'}</span></div>
          <Paged r={r} size={size} sizes={SIZES} onSize={setSize} />
        </div>}
      </div>
    </>
  );
}

const SAVES = 'Changes are saved in a database of your own, in GateCape with a free account. The example can be edited to try it, and stays as it is.';

function Table({ table, guard, leave }: { table: ExTable; guard: { current: Guard | null }; leave: (f: () => void) => void }) {
  const [tab, setTab] = useState<'data' | 'structure'>('data'), [where, setWhere] = useState(''), [asked, setAsked] = useState(''), [order, setOrder] = useState<{ column: string; down: boolean } | undefined>();
  const key = table.cols.find((c) => c.key)?.name;
  const by = order ?? (key ? { column: key, down: false } : undefined);
  const [size, setSize] = useState(SIZES[0]), [offset, setOffset] = useState(0);
  const rows = `FROM ${SCHEMA}.${table.name}${asked.trim() ? ` WHERE ${asked}` : ''}`;
  const own = `SELECT * ${rows}${by ? ` ORDER BY ${by.column}${by.down ? ' DESC' : ''}` : ''} LIMIT ${size} OFFSET ${offset}`;
  const got = useMemo(() => answer(own), [own]), total = useMemo(() => Number(answer(`SELECT count(*) ${rows}`).r?.rows[0]?.[0] ?? 0), [rows]);
  const pages = Math.max(1, Math.ceil(total / size)), page = Math.floor(offset / size) + 1;
  const pager = (where: 'top' | 'end') => <Pager at={where} page={page} pages={pages} more={page < pages} size={size} sizes={SIZES} onPage={(n) => leave(() => setOffset((n - 1) * size))} onLast={() => leave(() => setOffset((pages - 1) * size))} onSize={(n) => leave(() => { setSize(n); setOffset(Math.floor(offset / n) * n); })} />;
  // The SQL field: the statement of the rows shown, until the visitor writes one.
  const [typed, setTyped] = useState<string | null>(null), [mine, setMine] = useState<Got | null>(null), sql = typed ?? own;
  const back = () => { setTyped(null); setMine(null); };
  const go = () => leave(() => { if (sql.trim() === own.trim()) return back(); const g = answer(sql); setMine(g); if (g.write) ask(WRITES); });
  const cols = useMemo<Col[]>(() => table.cols.map((c) => ({ name: c.name, type: c.type, notNull: !!c.notNull, fallback: null, key: !!c.key })), [table]);
  const d = useDraft(), [form, setForm] = useState<{ col?: Col } | null>(null), real = table.kind === 'r';
  useEffect(() => d.set(noDraft()), [got.r]);
  useEffect(() => { guard.current = { dirty: () => dirty(d.ref.current), saving: () => false, save: () => { ask(SAVES); return Promise.resolve(false); }, drop: () => d.set(noDraft()) }; return () => { guard.current = null; }; }, []);
  return (
    <div className="dbfill" data-table={table.name}>
      <div className="dbhead">
        <b>{SCHEMA}.{table.name}</b><span className="small muted"> {table.kind === 'v' ? 'view' : 'table'}</span>
        <div className="dbtabs" role="tablist">
          <button role="tab" aria-selected={tab === 'data'} name="db-tabdata" className={tab === 'data' ? 'on' : ''} onClick={() => setTab('data')}>Rows</button>
          <button role="tab" aria-selected={tab === 'structure'} name="db-tabstructure" className={tab === 'structure' ? 'on' : ''} onClick={() => leave(() => setTab('structure'))}>Structure</button>
        </div>
      </div>
      {tab === 'data' && <>
        <div className="dbsql">
          <textarea name="db-tsql" aria-label="SQL" rows={2} spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder="SELECT …" maxLength={2000} value={sql} onChange={(e) => setTyped(e.target.value === own ? null : e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); go(); } }} />
          <button name="db-trun" title="Run this SQL (Ctrl+Enter)" disabled={!sql.trim()} onClick={go}><Icon d={RUN} size={18} /> Run</button>
        </div>
        {(typed !== null || mine) && <div className="dbtag small"><button className="secondary dbsmall" name="db-trows" onClick={back}>Back to the rows of {table.name}</button></div>}
        {mine && <div className="dbout" data-tout>
          {mine.fault && <div className="dberr" role="alert"><b>{mine.fault}</b></div>}
          {mine.r && <div className="dbres"><div className="dbtag small"><b data-tag>{mine.r.tag}</b></div><Paged r={mine.r} size={size} sizes={SIZES} onSize={setSize} /></div>}
        </div>}
      </>}
      {tab === 'data' && !mine && <>
        <form className="dbbar" onSubmit={(e) => { e.preventDefault(); leave(() => { setOffset(0); setAsked(where); }); }}>
          <input name="db-where" className="dbwhere" spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder={`Only rows where…  for example  ${table.cols[1].name} LIKE ${quoted('%a%')}`} value={where} onChange={(e) => setWhere(e.target.value)} />
          <button name="db-refresh" aria-label="Show the rows again" title="Show the rows again"><Icon d={I.search} size={18} /></button>
        </form>
        <div className="dbtag small">{pager('top')}<span data-range>{got.r ? (got.r.rows.length ? `Rows ${offset + 1} to ${offset + got.r.rows.length}` : 'No rows') : ''}</span><span className="muted" data-count>{got.r ? `${total} in all` : ''}</span></div>
        {got.fault && <div className="dberr" role="alert"><b>{got.fault}</b></div>}
        {got.r && <EditGrid r={got.r} from={offset} cols={cols} d={d} order={order} why={readOnly(table.kind, cols)} onSave={() => ask(SAVES)} onOrder={(c) => leave(() => { setOffset(0); setOrder(order?.column === c ? (order.down ? undefined : { column: c, down: true }) : { column: c, down: false }); })} />}
        {pager('end')}
      </>}
      {tab === 'structure' && (
        <div className="dbout">
          <Columns cols={cols} onAdd={real ? () => setForm({}) : undefined} onOpen={real ? (c) => setForm({ col: c }) : undefined} />
          {table.text && <pre className="dbnotes" data-view>{table.text}</pre>}
        </div>
      )}
      {form && <ColumnForm schema={SCHEMA} table={table.name} col={form.col} taken={cols.map((c) => c.name)} onClose={() => setForm(null)} onRun={() => Promise.reject(needAccount(SAVES))} />}
    </div>
  );
}

export default function DbTry({ onClose }: { onClose: () => void }) {
  const [at, setAt] = useState<string | null>(null), [side, setSide] = useState(false);
  const table = TABLES.find((x) => x.name === at), { guard, leave, question } = useLeave();
  return (
    <div className="backdrop top sxover dbback">
      <div className="modal dbwin" data-db-try data-state="open">
        <header>
          <button className="round flat dbtreebtn" name="db-tree" aria-label="Tables" aria-pressed={side} onClick={() => setSide(!side)}><Icon d={TREE} /></button>
          <b className="grow dbtitle">Example database</b>
          <button className="secondary dbsmall" name="db-own" onClick={() => ask()}>Add my database</button>
          <Full app="db" wide />
          <button className="round flat" aria-label="Close" onClick={() => leave(onClose)}><Icon d={I.close} /></button>
        </header>
        <div className="dbmain">
          <nav className={`dbside${side ? ' on' : ''}`} aria-label="Schemas and tables">
            <button className={`dbnode dbq${!table ? ' on' : ''}`} name="db-query" onClick={() => leave(() => { setAt(null); setSide(false); })}><Icon d={I.edit} size={17} /> SQL</button>
            <div data-schema={SCHEMA}>
              <p className="dbnode dbschema"><span aria-hidden="true">▾</span> {SCHEMA}</p>
              {TABLES.map((x) => <button key={x.name} className={`dbnode dbleaf${at === x.name ? ' on' : ''}`} name="db-rel" data-rel={x.name} title={x.kind === 'v' ? 'view' : 'table'} onClick={() => { if (at === x.name) setSide(false); else leave(() => { setAt(x.name); setSide(false); }); }}><i className={`dbk k${x.kind}`} aria-hidden="true">{x.kind === 'v' ? 'V' : 'T'}</i>{x.name}</button>)}
            </div>
          </nav>
          <section className="dbpane">
            <div hidden={!!table} className="dbfill"><Statements /></div>
            {table && <Table key={table.name} table={table} guard={guard} leave={leave} />}
          </section>
        </div>
        <footer className="dbfoot small muted" data-info>An example held in this page: a made-up shop. It connects to nothing, and nothing you type here is kept.</footer>
      </div>
      {question}
    </div>
  );
}
