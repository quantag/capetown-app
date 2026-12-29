// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { rowKey, type Col } from '../lib/db/catalog';
import { TYPES, columnCare, columnSql, formFault, formOf, joinType, type ColForm } from '../lib/db/column';
import { dirty, drafted, isText, noDraft, put, typedValue, type Draft } from '../lib/db/edit';
import { CAPS, kindOf, type Result } from '../lib/db/wire';
import { Grid } from './DbGrid';
import './ssh.css';
import './db.css';

/**
 * Editing in DB, for the real window (ui/Db.tsx) and the example on the public page (ui/DbTry.tsx): the grid whose
 * cells are changed in place, the form of a column, and the question before unsaved changes are left. Nothing here
 * talks to a database: a change is a draft (lib/db/edit.ts) until its window saves it.
 */
export const Ask = ({ onClose, children, wide }: { onClose: () => void; children: ReactNode; wide?: boolean }) => (
  <div className="backdrop top sxask" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className={`modal confirm${wide ? ' dbwide' : ''}`} onClick={(e) => e.stopPropagation()}>{children}</div></div>
);
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** A cell that came at its cap was cut. */
const isCut = (v: string | null | undefined) => v?.length === CAPS.cell;

/** The draft of a grid. `ref` holds it too, so that a Save right after a cell was left sees that cell. */
export interface Drafting { draft: Draft; ref: { current: Draft }; set: (d: Draft) => void }
export function useDraft(): Drafting {
  const [draft, show] = useState<Draft>(noDraft), ref = useRef(draft);
  const set = (d: Draft) => { ref.current = d; show(d); };
  return { draft, ref, set };
}

/** What an open table says about its unsaved changes. */
export interface Guard { dirty: () => boolean; /** A Save is on its way. */ saving: () => boolean; /** True: saved. */ save: () => Promise<boolean>; drop: () => void }
/** `leave(f)` does f at once where nothing is unsaved, else it asks first. */
export function useLeave() {
  const guard = useRef<Guard | null>(null), [to, setTo] = useState<{ f: () => void } | null>(null);
  // Closing the page would lose the changes without a word, and so would the reload to a new version (lib/update.ts).
  useEffect(() => {
    const on = (e: Event) => { if (guard.current?.dirty()) e.preventDefault(); }, names = ['beforeunload', 'gatecape-reload'];
    names.forEach((n) => window.addEventListener(n, on)); return () => names.forEach((n) => window.removeEventListener(n, on));
  }, []);
  const save = (f: () => void) => { void guard.current?.save().then((ok) => { if (ok) f(); }); };
  const leave = (f: () => void) => { const g = guard.current; if (!g?.dirty()) f(); else if (g.saving()) save(f); else setTo({ f }); };
  const question = to && (
    <Ask onClose={() => setTo(null)}>
      <b>Your changes are not saved</b>
      <p className="small">They are only here in the grid. The database does not have them yet.</p>
      <button name="db-leavesave" onClick={() => { setTo(null); save(to.f); }}>Save them</button>
      <button className="danger" name="db-leavedrop" onClick={() => { setTo(null); guard.current?.drop(); to.f(); }}>Drop the changes</button>
      <button className="secondary" name="db-leavestay" onClick={() => setTo(null)}>Stay here</button>
    </Ask>
  );
  return { guard, leave, question };
}

/** One cell in a window of its own: a long text, or one to be read or copied. With `onKeep` it can be changed; that goes into the grid, not into the database. */
export function CellView({ value, column, type = 'text', whole, onClose, onKeep }: { value: string | null; column?: string; type?: string; /** Fetches a cell that is shown cut. */ whole?: () => Promise<string | null>; onClose: () => void; onKeep?: (v: string | null, /** What is in the database, where the whole cell was fetched. */ read?: string | null) => void }) {
  const [read, setRead] = useState<string | null | undefined>(undefined), [v, setV] = useState(value ?? ''), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const was = read === undefined ? value : read, cut = read === undefined && isCut(value);
  const fetch = () => { setBusy(true); setErr(null); whole!().then((t) => { setRead(t); setV(t ?? ''); }, (e) => setErr(words(e))).finally(() => setBusy(false)); };
  // A text field knows only one kind of line end. Windows' kind is put back, so that a small change stays small.
  const windows = !!was && was.includes('\r'), mixed = windows && /(^|[^\r])\n|\r(?!\n)/.test(was), ends = (t: string) => (windows && !mixed ? t.replace(/\r?\n/g, '\r\n') : t);
  const keep = (x: string | null) => { onKeep!(x === null ? x : ends(x), read); onClose(); };
  return (
    <Ask onClose={onClose} wide>
      <b>{column ?? 'Cell'}{was === null && <span className="muted"> · NULL</span>}</b>
      <textarea name="db-cell" className="dbcell" rows={8} spellCheck={false} readOnly={!onKeep || cut} value={v} onChange={(e) => setV(e.target.value)} />
      {cut && <p className="small muted">This cell is longer than {CAPS.cell.toLocaleString()} signs and is shown cut.{onKeep ? ' To change it, load all of it first.' : ''}</p>}
      {mixed && onKeep && !cut && v !== was && <p className="small muted" data-lineends>The lines of this text end in different ways. Changed here, all of them end in the same way.</p>}
      {err && <p className="error small" role="alert">{err}</p>}
      {cut && whole && <button className="secondary" name="db-cellwhole" disabled={busy} onClick={fetch}>{busy ? 'Loading…' : 'Load all of it'}</button>}
      {onKeep && !cut && <button name="db-cellsave" disabled={v === (was ?? '') && (was !== null || !isText(type))} onClick={() => keep(typedValue(v, type))}>Put into the grid</button>}
      {onKeep && was !== null && <button className="secondary" name="db-cellnull" onClick={() => keep(null)}>Set to NULL</button>}
      <button className="secondary" name="db-cellcopy" onClick={() => { void navigator.clipboard?.writeText(v).catch(() => {}); }}>Copy</button>
      <button className="secondary" onClick={onClose}>Close</button>
    </Ask>
  );
}

type Values = Record<number, string | null>;
/** One row. It is drawn again only when something of it changed, so that a page of 1,000 rows stays quick. */
const Row = memo(function Row({ n, no, row, ch, isNew, gone, bad, sel, edit, first, cols, right, commit }: { n: number; no: string; row: (string | null)[]; /** The changed cells of this row; in a new row all that are given. */ ch: Values | undefined; isNew: boolean; gone: boolean; bad: boolean; sel: number; edit: number; first: string | null; cols: (Col | undefined)[]; right: boolean[]; commit: (n: number, col: number, text: string, shown: string, go: 'stay' | 'down' | 'next' | 'back') => void }) {
  return (
    <tr data-n={n} className={`${gone ? 'gone' : ''}${isNew ? ' fresh' : ''}${bad ? ' bad' : ''}`.trim() || undefined}>
      <td className="dbn">{gone ? '✕' : no}</td>
      {cols.map((c, i) => {
        const given = !!ch && i in ch, v = given ? ch[i] : isNew ? undefined : row[i];
        const look = `${v === null || v === undefined ? 'nul' : right[i] ? 'ar' : ''}${given ? ' chg' : ''}${sel === i ? ' sel' : ''}${c?.fixed ? ' fix' : ''}`.trim() || undefined;
        if (edit === i) return <td key={i} className={`${look ?? ''} edt`}><CellInput value={v ?? null} first={first} type={c?.type ?? 'text'} name={c?.name ?? ''} done={(t, shown, go) => commit(n, i, t, shown, go)} /></td>;
        return <td key={i} className={look}>{v === undefined ? 'default' : v === null ? 'NULL' : v.length > 300 ? `${v.slice(0, 300)}…` : v}</td>;
      })}
    </tr>
  );
});
function CellInput({ value, first, type, name, done }: { value: string | null; /** The key that opened it: it replaces what was there. */ first: string | null; type: string; name: string; done: (text: string, shown: string, go: 'stay' | 'down' | 'next' | 'back') => void }) {
  const over = useRef(false), shown = value ?? '', el = useRef<HTMLInputElement & HTMLSelectElement>(null);
  useEffect(() => { el.current?.focus(); if (first === null && type !== 'boolean') el.current?.select(); }, []);
  const end = (t: string, go: 'stay' | 'down' | 'next' | 'back') => { if (over.current) return; over.current = true; done(t, shown, go); };
  const key = (e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return; // the grid saves; leaving the field keeps the text
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); end(e.currentTarget.value, 'down'); } else if (e.key === 'Tab') { e.preventDefault(); end(e.currentTarget.value, e.shiftKey ? 'back' : 'next'); } else if (e.key === 'Escape') { e.preventDefault(); end(shown, 'stay'); }
  };
  const all = { ref: el, name: 'db-in', 'aria-label': name, onKeyDown: key, onBlur: (e: { currentTarget: { value: string } }) => end(e.currentTarget.value, 'stay') };
  return type === 'boolean'
    ? <select {...all} defaultValue={first && /[tf]/i.test(first) ? first.toLowerCase() : shown}><option value="">NULL</option><option value="t">true</option><option value="f">false</option></select>
    : <input {...all} spellCheck={false} autoCapitalize="none" autoCorrect="off" autoComplete="off" defaultValue={first ?? shown} />;
}

/** The rows of a table with a key, to be changed in place. `why`: they can only be read, and this is said. */
export function EditGrid({ r, from, cols: all, d, order, onOrder, why, busy, loading, bad, onSave, onStop, whole, children }: { r: Result; from: number; cols: Col[]; d: Drafting; order?: { column: string; down: boolean }; onOrder: (column: string) => void; why: string | null; /** A Save is on its way. */ busy?: boolean; /** Other rows are on their way: these are not changed any more. */ loading?: boolean; /** The row that stopped a Save. */ bad?: number | null; onSave: () => void; onStop?: () => void; whole?: (row: number, col: number) => Promise<string | null>; children?: ReactNode }) {
  const [sel, setSel] = useState<{ row: number; col: number } | null>(null), [edit, setEdit] = useState<{ first: string | null } | null>(null), [big, setBig] = useState(false);
  const box = useRef<HTMLDivElement>(null), { draft } = d, base = r.rows.length, total = base + draft.added.length;
  const cols = useMemo(() => r.columns.map((c) => all.find((x) => x.name === c.name)), [r, all]);
  const right = useMemo(() => r.columns.map((c) => kindOf(c.type) === 'number'), [r]);
  // Rows read anew, for example after a Save: the mark stays where the same row is still there.
  const before = useRef(r);
  useEffect(() => {
    const was = before.current; before.current = r;
    if (was === r) return;
    const id = (x: Result, n: number) => JSON.stringify(x.rows[n] && rowKey(all, x.columns.map((c) => c.name), x.rows[n])) ?? '';
    setSel((s) => (s && r.rows[s.row] && was.rows[s.row] && s.col < r.columns.length && id(r, s.row) !== 'null' && id(r, s.row) === id(was, s.row) ? s : null)); setEdit(null); setBig(false);
  }, [r]);
  useEffect(() => { if (sel && sel.row >= total) { setSel(null); setEdit(null); } }, [total]);
  useEffect(() => { if (sel) box.current?.querySelector('td.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [sel]);
  useEffect(() => { if (typeof bad === 'number') box.current?.querySelector('tr.bad')?.scrollIntoView({ block: 'nearest' }); }, [bad]);

  const valueAt = (row: number, col: number): string | null | undefined => { const x = row < base ? d.ref.current.cells[row]?.[col] : undefined; return row < base ? (x ? x.v : r.rows[row][col]) : d.ref.current.added[row - base]?.[col]; };
  const setCell = (row: number, col: number, v: string | null | undefined, read?: string | null) => {
    const now = d.ref.current;
    if (row < base) d.set(put(now, row, col, read !== undefined ? read : r.rows[row][col], v ?? null));
    else d.set({ ...now, added: now.added.map((a, i) => { if (i !== row - base) return a; const { [col]: _, ...rest } = a; return v === undefined ? rest : { ...rest, [col]: v }; }) });
  };
  const open = (row: number, col: number) => !why && !busy && !loading && !cols[col]?.fixed && !d.ref.current.gone.includes(row);
  /** Opens a cell for typing: in the grid, or in a window where the text is long or has lines. */
  const start = (row: number, col: number, first: string | null = null) => {
    setSel({ row, col });
    const v = valueAt(row, col);
    if (!open(row, col) || (typeof v === 'string' && (v.length > 200 || /[\r\n]/.test(v)))) { setEdit(null); setBig(true); } else setEdit({ first });
  };
  const commit = (row: number, col: number, text: string, shown: string, go: 'stay' | 'down' | 'next' | 'back') => {
    setEdit(null);
    if (text !== shown) setCell(row, col, text === '' && row >= base ? undefined : typedValue(text, cols[col]?.type ?? 'text'));
    if (go === 'stay') return;
    box.current?.focus({ preventScroll: true });
    if (go === 'down') { if (row + 1 < base + d.ref.current.added.length) setSel({ row: row + 1, col }); return; }
    let to = col + (go === 'next' ? 1 : -1);
    while (cols[to]?.fixed) to += go === 'next' ? 1 : -1;
    if (to >= 0 && to < cols.length) start(row, to);
  };
  const held = useRef(commit); held.current = commit;
  const steady = useMemo(() => (...a: Parameters<typeof commit>) => held.current(...a), []);
  const press = (e: MouseEvent) => {
    const td = (e.target as HTMLElement).closest('td'), tr = td?.closest('tr');
    if (!td || !tr || (e.target as HTMLElement).closest('input, select')) return;
    const row = Number(tr.dataset.n), col = td.cellIndex - 1;
    if (why) { if (col >= 0) { setSel({ row, col }); setBig(true); } return; }
    if (col >= 0 && sel?.row === row && sel.col === col && !edit) { if (!window.getSelection()?.toString()) start(row, col); } else { setSel({ row, col: Math.max(0, col) }); box.current?.focus({ preventScroll: true }); }
  };
  const add = () => { const now = d.ref.current; d.set({ ...now, added: [...now.added, {}] }); start(base + now.added.length, Math.max(0, cols.findIndex((c) => c && !c.fixed && !c.fallback))); };
  const remove = () => {
    if (!sel) return;
    const now = d.ref.current;
    if (sel.row >= base) d.set({ ...now, added: now.added.filter((_, i) => i !== sel.row - base) });
    else d.set({ ...now, gone: now.gone.includes(sel.row) ? now.gone.filter((x) => x !== sel.row) : [...now.gone, sel.row] });
  };
  const key = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); box.current?.focus({ preventScroll: true }); if (dirty(d.ref.current) && !busy && !loading) onSave(); return; }
    if (!sel || why || big || e.target !== box.current) return;
    const go = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (go) { e.preventDefault(); setSel({ row: Math.min(total - 1, Math.max(0, sel.row + go[0])), col: Math.min(cols.length - 1, Math.max(0, sel.col + go[1])) }); return; }
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); start(sel.row, sel.col); } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && open(sel.row, sel.col)) { e.preventDefault(); start(sel.row, sel.col, e.key); }
  };
  const changed = useMemo(() => Object.fromEntries(Object.entries(draft.cells).map(([n, x]) => [n, Object.fromEntries(Object.entries(x).map(([c, y]) => [c, y.v]))])) as Record<number, Values>, [draft.cells]);
  const is = dirty(draft), at = sel && valueAt(sel.row, sel.col), gone = !!sel && draft.gone.includes(sel.row);
  const line = (n: number) => <Row key={n} n={n} no={n < base ? String(from + n + 1) : 'new'} row={r.rows[n] ?? NONE} ch={n < base ? changed[n] : draft.added[n - base]} isNew={n >= base} gone={draft.gone.includes(n)} bad={bad === n} sel={sel?.row === n ? sel.col : -1} edit={edit && sel?.row === n ? sel.col : -1} first={edit?.first ?? null} cols={cols} right={right} commit={steady} />;
  return (
    <>
      <div className="dbbar dbeditbar" data-editbar>
        {why ? <span className="small muted" data-readonly>{why}</span> : <>
          <button className="secondary dbsmall" name="db-rowadd" disabled={busy || loading} onClick={add}>Add row</button>
          <button className="secondary dbsmall" name="db-rowdelete" disabled={busy || loading || !sel} onClick={remove}>{gone ? 'Keep row' : 'Delete row'}</button>
          <button className="secondary dbsmall" name="db-null" disabled={busy || !sel || at === null || !open(sel.row, sel.col)} onClick={() => setCell(sel!.row, sel!.col, null)}>NULL</button>
          <button className="secondary dbsmall" name="db-cellopen" disabled={!sel} onClick={() => { setEdit(null); setBig(true); }}>Open cell</button>
          <span className="grow small" role="status" data-draft>{busy ? 'Saving…' : is ? `${drafted(draft)}, not saved yet` : <span className="muted">Press a cell twice to change it.</span>}</span>
          {busy && onStop && <button className="danger dbsmall" name="db-savestop" onClick={onStop}>Stop</button>}
          {is && <button className="secondary dbsmall" name="db-drop" disabled={busy} onClick={() => { setEdit(null); d.set(noDraft()); }}>Drop changes</button>}
          <button className="dbsmall" name="db-save" title="Save (Ctrl+S)" disabled={busy || loading || !is} onClick={onSave}>Save</button>
        </>}
      </div>
      {children}
      <Grid r={r} order={order} onOrder={onOrder} boxRef={box} onKeyDown={key} body={<tbody onClick={press}>{Array.from({ length: total }, (_, n) => line(n))}</tbody>} />
      {big && sel && <CellView value={at ?? null} column={cols[sel.col]?.name} type={cols[sel.col]?.type} onClose={() => { setBig(false); box.current?.focus({ preventScroll: true }); }}
        whole={whole && sel.row < base && !draft.cells[sel.row]?.[sel.col] ? () => whole(sel.row, sel.col) : undefined} onKeep={open(sel.row, sel.col) ? (v, read) => setCell(sel.row, sel.col, v, read) : undefined} />}
    </>
  );
}
const NONE: (string | null)[] = [];

/** The form of a new or a changed column. The statements are shown as they will run; nothing runs before Save. */
export function ColumnForm({ schema, table, col, taken, first, onClose, onRun, onStop }: { schema: string; table: string; /** The column to change; none: a new one. */ col?: Col; taken: string[]; /** What runs before the statements. */ first?: string | null; onClose: () => void; onRun: (sql: string[]) => Promise<void>; onStop?: () => void }) {
  const [f, setF] = useState<ColForm>(() => formOf(col)), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const on = (p: Partial<ColForm>) => setF((x) => ({ ...x, ...p }));
  const sql = columnSql(schema, table, f, col), care = columnCare(f, col), other = !!col && joinType(f.type, f.size) !== col.type;
  const fault = formFault(f) ?? (f.name.trim() !== col?.name && taken.includes(f.name.trim()) ? 'The table has a column of this name already.' : null);
  const run = () => { if (busy || fault || !sql.length) return; setBusy(true); setErr(null); onRun(sql).then(onClose, (e) => { setErr([words(e), (e as { detail?: string }).detail, (e as { hint?: string }).hint].filter(Boolean).join(' ')); setBusy(false); }); };
  return (
    <Ask onClose={() => { if (!busy) onClose(); }} wide>
      <form className="dbcolform" data-column={col?.name ?? ''} onSubmit={(e) => { e.preventDefault(); run(); }}>
        <b>{col ? `Column ${col.name}` : `New column in ${table}`}</b>
        <label>Name<input name="db-colname" autoFocus={!col} spellCheck={false} autoCapitalize="none" autoCorrect="off" autoComplete="off" value={f.name} onChange={(e) => on({ name: e.target.value })} /></label>
        <div className="dbtwo">
          <label>Type<input name="db-coltype" list="db-types" spellCheck={false} autoCapitalize="none" autoCorrect="off" autoComplete="off" value={f.type} onChange={(e) => on({ type: e.target.value })} /></label>
          <label>Length or precision<input name="db-colsize" placeholder="255 or 10,2" autoComplete="off" value={f.size} onChange={(e) => on({ size: e.target.value })} /></label>
        </div>
        <datalist id="db-types">{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
        <label className="check"><input type="checkbox" name="db-colnotnull" checked={f.notNull} disabled={col?.key} onChange={(e) => on({ notNull: e.target.checked })} /> May not be empty (NOT NULL)</label>
        {col?.fixed ? <p className="small muted">The database gives the values of this column itself.</p> : <label>Default, as SQL<input name="db-coldefault" placeholder="0, 'new' or now()" spellCheck={false} autoCapitalize="none" autoCorrect="off" autoComplete="off" value={f.fallback} onChange={(e) => on({ fallback: e.target.value })} /></label>}
        <label>Comment<input name="db-colcomment" autoComplete="off" value={f.comment} onChange={(e) => on({ comment: e.target.value })} /></label>
        {other && <label className="check"><input type="checkbox" name="db-colforce" checked={f.force} onChange={(e) => on({ force: e.target.checked })} /> Convert the values that are in it (USING)</label>}
        {fault ? <p className="small muted" data-colfault>{fault}</p> : sql.length ? <>
          <p className="small muted">This runs when you press Save, all of it or nothing:</p>
          <pre className="dbnotes" data-colsql>{[...(first ? [first] : []), ...sql].map((x) => `${x};`).join('\n')}</pre>
          {care.map((c) => <p key={c} className="small dbwarn" data-care>{c}</p>)}
        </> : <p className="small muted">Nothing is changed yet.</p>}
        {err && <p className="error small" role="alert">Nothing was changed. {err}</p>}
        <button name="db-colsave" disabled={busy || !!fault || !sql.length}>{busy ? 'Saving…' : 'Save'}</button>
        {busy && onStop ? <button type="button" className="danger" name="db-colstop" onClick={onStop}>Stop</button> : <button type="button" className="secondary" name="db-colcancel" onClick={onClose}>Cancel</button>}
      </form>
    </Ask>
  );
}

/** The columns of a table in its Structure tab. */
export function Columns({ cols, wait, onAdd, onOpen }: { cols: Col[]; /** A statement of the person's is still running. */ wait?: boolean; onAdd?: () => void; onOpen?: (c: Col) => void }) {
  const r = useMemo<Result>(() => ({ columns: ['Column', 'Type', 'Empty allowed', 'If nothing is given', 'Key', 'Comment'].map((n) => ({ name: n, type: 25, table: 0, attr: 0 })), rows: cols.map((c) => [c.name, c.type, c.notNull ? 'no' : 'yes', c.fallback, c.key ? 'key' : '', c.comment ?? '']), tag: '', dropped: 0, cut: 0 }), [cols]);
  return (
    <div className="dbres" data-columns>
      {onAdd && <div className="dbtag small"><button className="dbsmall" name="db-coladd" disabled={wait} onClick={onAdd}>Add a column</button>{onOpen && <span className="muted">Press a column to change it.</span>}</div>}
      <Grid r={r} onCell={onOpen && !wait ? (n) => onOpen(cols[n]) : undefined} />
    </div>
  );
}
