// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useState } from 'react';
import { FIRST, NotHere, SCHEMA, TABLES, runExample, type ExTable } from '../lib/db/example';
import type { Result } from '../lib/db/wire';
import { needAccount } from '../lib/guest';
import { Grid } from './DbGrid';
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

function Statements() {
  const [sql, setSql] = useState(FIRST), [r, setR] = useState<Result | null>(null), [err, setErr] = useState<string | null>(null);
  const run = () => {
    setErr(null); setR(null);
    try { setR(runExample(sql)); } catch (e) { if (e instanceof NotHere) { setErr(e.message); if (e.write) ask('Statements that change something run on a database of your own, in GateCape with a free account. The example can only be read.'); } else throw e; }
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
          <div className="dbtag small"><b data-tag>{r.tag}</b><span className="muted"> · {r.rows.length.toLocaleString()} {r.rows.length === 1 ? 'row' : 'rows'} shown</span></div>
          <Grid r={r} />
        </div>}
      </div>
    </>
  );
}

function Table({ table }: { table: ExTable }) {
  const [tab, setTab] = useState<'data' | 'structure'>('data'), [where, setWhere] = useState(''), [asked, setAsked] = useState(''), [order, setOrder] = useState<{ column: string; down: boolean } | undefined>();
  const key = table.cols.find((c) => c.key)?.name;
  const got = useMemo((): { r?: Result; fault?: string } => {
    const by = order ?? (key ? { column: key, down: false } : undefined);
    try { return { r: runExample(`SELECT * FROM ${SCHEMA}.${table.name}${asked.trim() ? ` WHERE ${asked}` : ''}${by ? ` ORDER BY ${by.column}${by.down ? ' DESC' : ''}` : ''}`) }; } catch (e) { if (e instanceof NotHere) return { fault: e.message }; throw e; }
  }, [table, asked, order, key]);
  return (
    <div className="dbfill" data-table={table.name}>
      <div className="dbhead">
        <b>{SCHEMA}.{table.name}</b><span className="small muted"> {table.kind === 'v' ? 'view' : 'table'}</span>
        <div className="dbtabs" role="tablist">
          <button role="tab" aria-selected={tab === 'data'} name="db-tabdata" className={tab === 'data' ? 'on' : ''} onClick={() => setTab('data')}>Rows</button>
          <button role="tab" aria-selected={tab === 'structure'} name="db-tabstructure" className={tab === 'structure' ? 'on' : ''} onClick={() => setTab('structure')}>Structure</button>
        </div>
      </div>
      {tab === 'data' && <>
        <form className="dbbar" onSubmit={(e) => { e.preventDefault(); setAsked(where); }}>
          <input name="db-where" className="dbwhere" spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder={`Only rows where…  for example  ${table.cols[1].name} LIKE ${quoted('%a%')}`} value={where} onChange={(e) => setWhere(e.target.value)} />
          <button name="db-refresh" aria-label="Show the rows again" title="Show the rows again"><Icon d={I.search} size={18} /></button>
        </form>
        <div className="dbtag small"><span data-range>{got.r ? (got.r.rows.length ? `Rows 1 to ${got.r.rows.length}` : 'No rows') : ''}</span><span className="muted" data-count>{got.r ? `${got.r.rows.length} in all` : ''}</span></div>
        {got.fault && <div className="dberr" role="alert"><b>{got.fault}</b></div>}
        {got.r && <Grid r={got.r} order={order} onOrder={(c) => setOrder(order?.column === c ? (order.down ? undefined : { column: c, down: true }) : { column: c, down: false })} onCell={() => ask('Changing a cell or deleting a row works on a database of your own, in GateCape with a free account. The example can only be read.')} />}
      </>}
      {tab === 'structure' && (
        <div className="dbout">
          <Grid r={{ columns: ['Column', 'Type', 'Empty allowed', 'Key'].map((n) => ({ name: n, type: 25, table: 0, attr: 0 })), rows: table.cols.map((c) => [c.name, c.type, c.notNull ? 'no' : 'yes', c.key ? 'key' : '']), tag: '', dropped: 0, cut: 0 }} />
          {table.text && <pre className="dbnotes" data-view>{table.text}</pre>}
        </div>
      )}
    </div>
  );
}

export default function DbTry({ onClose }: { onClose: () => void }) {
  const [at, setAt] = useState<string | null>(null), [side, setSide] = useState(false);
  const table = TABLES.find((x) => x.name === at);
  return (
    <div className="backdrop top sxover dbback">
      <div className="modal dbwin" data-db-try data-state="open">
        <header>
          <button className="round flat dbtreebtn" name="db-tree" aria-label="Tables" aria-pressed={side} onClick={() => setSide(!side)}><Icon d={TREE} /></button>
          <b className="grow dbtitle">Example database</b>
          <button className="secondary dbsmall" name="db-own" onClick={() => ask()}>Add my database</button>
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="dbmain">
          <nav className={`dbside${side ? ' on' : ''}`} aria-label="Schemas and tables">
            <button className={`dbnode dbq${!table ? ' on' : ''}`} name="db-query" onClick={() => { setAt(null); setSide(false); }}><Icon d={I.edit} size={17} /> Statements</button>
            <div data-schema={SCHEMA}>
              <p className="dbnode dbschema"><span aria-hidden="true">▾</span> {SCHEMA}</p>
              {TABLES.map((x) => <button key={x.name} className={`dbnode dbleaf${at === x.name ? ' on' : ''}`} name="db-rel" data-rel={x.name} title={x.kind === 'v' ? 'view' : 'table'} onClick={() => { setAt(x.name); setSide(false); }}><i className={`dbk k${x.kind}`} aria-hidden="true">{x.kind === 'v' ? 'V' : 'T'}</i>{x.name}</button>)}
            </div>
          </nav>
          <section className="dbpane">
            <div hidden={!!table} className="dbfill"><Statements /></div>
            {table && <Table key={table.name} table={table} />}
          </section>
        </div>
        <footer className="dbfoot small muted" data-info>An example held in this page: a made-up shop. It connects to nothing, and nothing you type here is kept.</footer>
      </div>
    </div>
  );
}
