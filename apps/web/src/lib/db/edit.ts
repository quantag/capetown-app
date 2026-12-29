// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { rowKey, type Col } from './catalog';
import { CAPS, ident, type PgError, type Result, type Session } from './wire';

/**
 * Changes made in the grid of a table. They are only a draft until Save: then all of them go in one transaction, so
 * that all are in the database or none. Every row that is changed or deleted is compared with what
 * the person saw; if somebody else changed it meanwhile, nothing is saved. Every value goes apart from the statement.
 */
export interface Change { /** What the person saw. */ old: string | null; v: string | null }
/** Rows and columns by their place in the result. In a new row a column that is missing gets what the database gives by itself. */
export interface Draft { cells: Record<number, Record<number, Change>>; gone: number[]; added: Record<number, string | null>[] }
export const noDraft = (): Draft => ({ cells: {}, gone: [], added: [] });
export const dirty = (d: Draft): boolean => !!d.gone.length || !!d.added.length || Object.keys(d.cells).length > 0;
export function drafted(d: Draft): string {
  const n = Object.keys(d.cells).filter((r) => !d.gone.includes(Number(r))).length, rows = (k: number, w: string) => k && `${k} ${k === 1 ? 'row' : 'rows'} ${w}`;
  return [rows(n, 'changed'), rows(d.added.length, 'added'), rows(d.gone.length, 'deleted')].filter(Boolean).join(', ');
}
/** Puts a value into a cell of a row that is in the database. The value it had takes the change away again. */
export function put(d: Draft, row: number, col: number, old: string | null, v: string | null): Draft {
  const { [col]: had, ...rest } = d.cells[row] ?? {}, was = had ? had.old : old;
  const next = v === was ? rest : { ...rest, [col]: { old: was, v } }, { [row]: _, ...cells } = d.cells;
  return { ...d, cells: Object.keys(next).length ? { ...cells, [row]: next } : cells };
}
export const isText = (type: string) => /^(text|character|citext|name|bpchar)\b/.test(type) && !type.endsWith('[]');
/** What was typed into a cell, as a value. An emptied cell of a type that has no empty value (a number, a date) is NULL. */
export const typedValue = (s: string, type: string): string | null => (s === '' && !isText(type) ? null : s);
/** Why the rows of a table can only be read here, or null. */
export function readOnly(kind: string, cols: Col[]): string | null {
  if (kind !== 'r' && kind !== 'p') return 'Only a table can be edited here.';
  return cols.some((c) => c.key) ? null : 'This table has no primary key, so one row cannot be told from another: it can only be read here.';
}

/** The row that stopped a Save: `row` counts in the result, new rows after it. */
export class RowFault extends Error { constructor(public row: number, public why: PgError | Error) { super(why.message); this.name = 'RowFault'; } }
const LONG = { ...CAPS, cell: 5_000_000 };

/** All of `f` or nothing of it. Inside a transaction that the person has begun it is a part of that one, which stays open. */
export async function atomic<T>(s: Session, f: () => Promise<T>): Promise<T> {
  let ending = false;
  const say = async (sql: string) => { const a = await s.ask(sql); if (a.error) throw a.error; return a.results[0]?.tag ?? ''; };
  const state = await s.idle(); // a statement of the person's may still run, and open or end a transaction
  if (state === 'E') throw new Error('A transaction of yours has failed and is still open. Run ROLLBACK in SQL first, then save again.');
  const inside = state === 'T';
  await say(inside ? 'SAVEPOINT gatecape_save' : 'BEGIN');
  try {
    const r = await f(); ending = true;
    const tag = await say(inside ? 'RELEASE SAVEPOINT gatecape_save' : 'COMMIT');
    if (!inside && tag !== 'COMMIT') throw new Error('The database did not take the changes. Nothing was saved.');
    return r;
  } catch (e) {
    if (s.ended) throw new Error(ending && !inside ? 'The connection ended while the changes were being taken over, so it is not certain that they were saved. Connect again and look.' : 'The connection ended. Nothing was saved.');
    await say(inside ? 'ROLLBACK TO SAVEPOINT gatecape_save' : 'ROLLBACK').catch(() => {});
    throw e;
  }
}

/** Saves a draft over the rows of `r`. Deletes first, then changes, then new rows. */
export async function saveDraft(s: Session, schema: string, table: string, cols: Col[], r: Result, d: Draft): Promise<void> {
  const names = r.columns.map((c) => c.name), where = `${ident(schema)}.${ident(table)}`;
  const by = (row: number) => { const k = rowKey(cols, names, r.rows[row]); if (!k) throw new RowFault(row, new Error('This row has no key to find it by.')); return k; };
  const only = (k: { column: string }[], from: number) => k.map((x, i) => `${ident(x.column)} = $${from + i}`).join(' AND ');
  /** Compares a row as it is now with what was seen. A cell that was shown cut is compared as far as it was shown. */
  const compare = (now: (string | null)[][], seen: { col: number; old: string | null }[]) => {
    if (now.length !== 1) throw new Error('This row is not in the table any more: somebody deleted it or changed its key.');
    const other = seen.filter((x, i) => { const v = now[0][i]; return x.old !== null && v !== null && x.old.length === CAPS.cell ? v.slice(0, CAPS.cell) !== x.old : v !== x.old; });
    if (other.length) throw new Error(`Somebody else changed ${other.map((x) => `"${names[x.col]}"`).join(', ')} in this row after you opened it. Drop your changes to see the row as it is now.`);
  };
  const list = (seen: { col: number }[]) => seen.map((x) => ident(names[x.col])).join(', ');
  const one = async (sql: string, values: (string | null)[], want: string) => {
    const a = await s.ask(sql, values);
    if (a.error) throw a.error;
    const tag = a.results[0]?.tag ?? '';
    if (tag !== want) throw new Error(`The database answered "${tag}" where "${want}" was expected.`);
  };
  const at = async (row: number, f: () => Promise<void>) => { try { await f(); } catch (e) { throw e instanceof RowFault || s.ended ? e : new RowFault(row, e as Error); } };
  await atomic(s, async () => {
    for (const row of d.gone) await at(row, async () => {
      const k = by(row), seen = r.rows[row].map((old, col) => ({ col, old }));
      compare((await s.rows(`DELETE FROM ${where} WHERE ${only(k, 1)} RETURNING ${list(seen)}`, k.map((x) => x.value), LONG)).rows, seen);
    });
    for (const [n, cells] of Object.entries(d.cells)) {
      const row = Number(n), set = Object.entries(cells).map(([c, x]) => ({ col: Number(c), ...x }));
      if (d.gone.includes(row)) continue;
      await at(row, async () => {
        const k = by(row);
        compare((await s.rows(`SELECT ${list(set)} FROM ${where} WHERE ${only(k, 1)} FOR UPDATE`, k.map((x) => x.value), LONG)).rows, set);
        await one(`UPDATE ${where} SET ${set.map((x, i) => `${ident(names[x.col])} = $${i + 1}`).join(', ')} WHERE ${only(k, set.length + 1)}`, [...set.map((x) => x.v), ...k.map((x) => x.value)], 'UPDATE 1');
      });
    }
    for (const [i, x] of d.added.entries()) await at(r.rows.length + i, async () => {
      const set = Object.entries(x);
      await one(set.length ? `INSERT INTO ${where} (${set.map(([c]) => ident(names[Number(c)])).join(', ')}) VALUES (${set.map((_, j) => `$${j + 1}`).join(', ')})` : `INSERT INTO ${where} DEFAULT VALUES`, set.map(([, v]) => v), 'INSERT 0 1');
    });
  });
}
/** A cell that was shown cut, whole. */
export async function wholeCell(s: Session, schema: string, table: string, key: { column: string; value: string }[], column: string): Promise<string | null> {
  const r = await s.rows(`SELECT ${ident(column)} FROM ${ident(schema)}.${ident(table)} WHERE ${key.map((k, i) => `${ident(k.column)} = $${i + 1}`).join(' AND ')}`, key.map((k) => k.value), LONG);
  if (r.rows.length !== 1) throw new Error('This row is not in the table any more.');
  if (r.cut) throw new Error('This cell is longer than 5 million signs. It is shown cut and cannot be edited here.');
  return r.rows[0][0];
}
