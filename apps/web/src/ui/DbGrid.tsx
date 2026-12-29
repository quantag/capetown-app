// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { kindOf, type Result } from '../lib/db/wire';

/** The table that shows rows in DB, for the real window (ui/Db.tsx) and the example on the public page (ui/DbTry.tsx). Every cell is text. */
export function Grid({ r, from = 0, onCell, order, onOrder, body, boxRef, onKeyDown }: { r: Result; /** The number of rows before the first one here. */ from?: number; onCell?: (row: number, col: number) => void; order?: { column: string; down: boolean }; onOrder?: (column: string) => void; /** Rows that are drawn by the caller (ui/DbEdit.tsx). */ body?: ReactNode; boxRef?: RefObject<HTMLDivElement | null>; onKeyDown?: (e: KeyboardEvent) => void }) {
  const kinds = useMemo(() => r.columns.map((c) => kindOf(c.type)), [r]);
  return (
    <div className="dbgridbox" ref={boxRef} tabIndex={onKeyDown ? 0 : undefined} onKeyDown={onKeyDown}>
      <table className="dbgrid" data-grid>
        <thead><tr><th className="dbn" />{r.columns.map((c, i) => <th key={i} className={kinds[i] === 'number' ? 'ar' : undefined}>{onOrder ? <button name="db-order" data-column={c.name} onClick={() => onOrder(c.name)}>{c.name}{order?.column === c.name && <span aria-label={order.down ? 'descending' : 'ascending'}>{order.down ? ' ▾' : ' ▴'}</span>}</button> : c.name}</th>)}</tr></thead>
        {body ?? <tbody>{r.rows.map((row, n) => (
          <tr key={n}><td className="dbn">{from + n + 1}</td>{row.map((v, i) => <td key={i} className={v === null ? 'nul' : kinds[i] === 'number' ? 'ar' : undefined} onClick={onCell && (() => onCell(n, i))}>{v === null ? 'NULL' : v.length > 300 ? `${v.slice(0, 300)}…` : v}</td>)}</tr>
        ))}</tbody>}
      </table>
    </div>
  );
}

export const SIZES = [50, 200, 1000];
/** Turns pages: first, previous, a page by its number, next, last, and how many rows a page has. `pages` null: not counted yet. */
export function Pager({ at, page, pages, about, more, size, sizes = SIZES, busy, onPage, onLast, onSize }: { at: 'top' | 'end'; page: number; pages: number | null; /** A guess of the pages, where they are not counted. */ about?: number; more: boolean; size: number; sizes?: number[]; busy?: boolean; onPage: (page: number) => void; onLast: () => void; onSize: (size: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  useEffect(() => setTyped(null), [page, size]);
  const jump = () => { const n = Math.floor(Number(typed)); setTyped(null); if (typed && n >= 1 && n !== page) onPage(pages ? Math.min(n, pages) : n); };
  return (
    <form className={`dbpager dbpager-${at}`} data-pager={at} aria-label="Pages" onSubmit={(e) => { e.preventDefault(); jump(); }}>
      <button type="button" className="secondary dbsmall" name="db-first" aria-label="First page" title="First page" disabled={busy || page <= 1} onClick={() => onPage(1)}>«</button>
      <button type="button" className="secondary dbsmall" name="db-prev" aria-label="Previous page" disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>‹<span> Previous</span></button>
      <label>Page <input name="db-page" inputMode="numeric" autoComplete="off" maxLength={9} style={{ width: `${Math.max(2, (typed ?? String(page)).length) + 2.5}ch` }} value={typed ?? String(page)} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))} onBlur={jump} /></label>
      {(pages || about) && <span data-pages>of {pages ? pages.toLocaleString() : `about ${Math.max(about!, page + (more ? 1 : 0)).toLocaleString()}`}</span>}
      <button type="button" className="secondary dbsmall" name="db-next" aria-label="Next page" disabled={busy || !more} onClick={() => onPage(page + 1)}><span>Next </span>›</button>
      <button type="button" className="secondary dbsmall" name="db-last" aria-label="Last page" title="Last page" disabled={busy || !more} onClick={onLast}>»</button>
      <select name="db-size" aria-label="Rows on a page" value={size} onChange={(e) => onSize(Number(e.target.value))}>{sizes.map((n) => <option key={n} value={n}>{n.toLocaleString()} rows</option>)}</select>
    </form>
  );
}
/** A result that is here already, page by page. Turning a page asks no database: nothing runs again. */
export function Paged({ r, size, sizes, onSize, onCell }: { r: Result; size: number; sizes?: number[]; onSize: (size: number) => void; onCell?: (row: number, col: number) => void }) {
  const [at, setAt] = useState(0);
  useEffect(() => setAt(0), [r]);
  const pages = Math.max(1, Math.ceil(r.rows.length / size)), page = Math.min(pages, Math.floor(at / size) + 1), from = (page - 1) * size;
  const part = useMemo(() => ({ ...r, rows: r.rows.slice(from, from + size) }), [r, from, size]);
  const pager = (where: 'top' | 'end') => r.rows.length > (sizes ?? SIZES)[0] && <Pager at={where} page={page} pages={pages} more={page < pages} size={size} sizes={sizes} onPage={(n) => setAt((n - 1) * size)} onLast={() => setAt((pages - 1) * size)} onSize={onSize} />;
  return <>{pager('top')}<Grid r={part} from={from} onCell={onCell && ((row, col) => onCell(from + row, col))} />{pager('end')}</>;
}
