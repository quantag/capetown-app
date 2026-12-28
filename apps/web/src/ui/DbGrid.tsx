// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from 'react';
import { kindOf, type Result } from '../lib/db/wire';

/** The table that shows rows in DB, for the real window (ui/Db.tsx) and the example on the public page (ui/DbTry.tsx). Every cell is text. */
export function Grid({ r, onCell, order, onOrder }: { r: Result; onCell?: (row: number, col: number) => void; order?: { column: string; down: boolean }; onOrder?: (column: string) => void }) {
  const kinds = useMemo(() => r.columns.map((c) => kindOf(c.type)), [r]);
  return (
    <div className="dbgridbox">
      <table className="dbgrid" data-grid>
        <thead><tr><th className="dbn" />{r.columns.map((c, i) => <th key={i} className={kinds[i] === 'number' ? 'ar' : undefined}>{onOrder ? <button name="db-order" data-column={c.name} onClick={() => onOrder(c.name)}>{c.name}{order?.column === c.name && <span aria-label={order.down ? 'descending' : 'ascending'}>{order.down ? ' ▾' : ' ▴'}</span>}</button> : c.name}</th>)}</tr></thead>
        <tbody>{r.rows.map((row, n) => (
          <tr key={n}><td className="dbn">{n + 1}</td>{row.map((v, i) => <td key={i} className={v === null ? 'nul' : kinds[i] === 'number' ? 'ar' : undefined} onClick={onCell && (() => onCell(n, i))}>{v === null ? 'NULL' : v.length > 300 ? `${v.slice(0, 300)}…` : v}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}
