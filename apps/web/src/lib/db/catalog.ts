// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ident, type Result, type Session } from './wire';

/**
 * What DB asks a database about itself: its databases, schemas, tables and their parts. Every name that goes into
 * such a question goes apart from the statement ($1), so a table called `"; DROP ...` is only a name. Statements that
 * need a name in their text (SELECT * FROM a table) put it in quotes with `ident`.
 */
export interface Rel { oid: string; name: string; /** r table, p partitioned table, v view, m materialized view, f foreign table, S sequence. */ kind: string; /** The database's own estimate; -1: it has none yet. */ rows: number }
export interface Col { name: string; type: string; notNull: boolean; fallback: string | null; key: boolean }
export const KINDS: Record<string, string> = { r: 'Table', p: 'Table in parts', v: 'View', m: 'Stored view', f: 'Foreign table', S: 'Sequence' };

export const databases = async (s: Session): Promise<string[]> => (await s.rows('SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate ORDER BY datname')).rows.map((r) => r[0] ?? '');
/** The person's schemas first, PostgreSQL's own last. */
export const schemas = async (s: Session): Promise<string[]> => (await s.rows(`SELECT nspname FROM pg_namespace WHERE nspname !~ '^pg_(toast|temp)' ORDER BY nspname IN ('pg_catalog', 'information_schema'), nspname`)).rows.map((r) => r[0] ?? '');
export const relations = async (s: Session, schema: string): Promise<Rel[]> => (await s.rows(
  `SELECT c.oid, c.relname, c.relkind, c.reltuples::bigint FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = $1 AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S') ORDER BY c.relkind NOT IN ('r', 'p'), c.relkind = 'S', c.relname`, [schema])).rows.map((r) => ({ oid: r[0] ?? '', name: r[1] ?? '', kind: r[2] ?? 'r', rows: Number(r[3] ?? -1) }));
export const columns = async (s: Session, oid: string): Promise<Col[]> => (await s.rows(
  `SELECT a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid),
     EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = a.attrelid AND i.indisprimary AND a.attnum = ANY (i.indkey))
   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE a.attrelid = $1::oid AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`, [oid])).rows.map((r) => ({ name: r[0] ?? '', type: r[1] ?? '', notNull: r[2] === 't', fallback: r[3], key: r[4] === 't' }));
export const indexes = (s: Session, oid: string): Promise<Result> => s.rows(`SELECT c.relname AS "Index", pg_get_indexdef(i.indexrelid) AS "Definition" FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE i.indrelid = $1::oid ORDER BY NOT i.indisprimary, c.relname`, [oid]);
export const constraints = (s: Session, oid: string): Promise<Result> => s.rows(`SELECT conname AS "Rule", pg_get_constraintdef(oid) AS "Definition" FROM pg_constraint WHERE conrelid = $1::oid ORDER BY contype, conname`, [oid]);
export const viewText = async (s: Session, oid: string): Promise<string> => (await s.rows('SELECT pg_get_viewdef($1::oid, true)', [oid])).rows[0]?.[0] ?? '';

/** The statement that shows a page of a table. `where` is typed by the person and goes in as it is: it is their statement. */
export function pageSql(schema: string, table: string, o: { where?: string; order?: { column: string; down: boolean }; /** With no order chosen: by the key, so that the pages do not shift between two looks. */ keys?: string[]; limit: number; offset: number }): string {
  const where = o.where?.trim().replace(/;+\s*$/, '');
  return `SELECT * FROM ${ident(schema)}.${ident(table)}${where ? ` WHERE ${where}` : ''}${o.order ? ` ORDER BY ${ident(o.order.column)}${o.order.down ? ' DESC' : ''}` : o.keys?.length ? ` ORDER BY ${o.keys.map(ident).join(', ')}` : ''} LIMIT ${Math.floor(o.limit)} OFFSET ${Math.floor(o.offset)}`;
}
export const countSql = (schema: string, table: string, where?: string): string => { const w = where?.trim().replace(/;+\s*$/, ''); return `SELECT count(*) FROM ${ident(schema)}.${ident(table)}${w ? ` WHERE ${w}` : ''}`; };

/** One row, found by its key: the values of the key's columns as they were read. Null where a row cannot be told from the others. */
export function rowKey(cols: Col[], names: string[], row: (string | null)[]): { column: string; value: string }[] | null {
  const keys = cols.filter((c) => c.key);
  if (!keys.length) return null;
  const out: { column: string; value: string }[] = [];
  for (const k of keys) { const i = names.indexOf(k.name); if (i < 0 || row[i] === null) return null; out.push({ column: k.name, value: row[i]! }); }
  return out;
}
const whereKey = (key: { column: string; value: string }[], from: number) => key.map((k, i) => `${ident(k.column)} = $${from + i}`).join(' AND ');
/** Changes one cell of one row. The values go apart from the statement. The database's word comes back ("UPDATE 1"). */
export async function setCell(s: Session, schema: string, table: string, key: { column: string; value: string }[], column: string, value: string | null): Promise<string> {
  const a = await s.ask(`UPDATE ${ident(schema)}.${ident(table)} SET ${ident(column)} = $1 WHERE ${whereKey(key, 2)}`, [value, ...key.map((k) => k.value)]);
  if (a.error) throw a.error;
  return a.results[0]?.tag ?? '';
}
export async function deleteRow(s: Session, schema: string, table: string, key: { column: string; value: string }[]): Promise<string> {
  const a = await s.ask(`DELETE FROM ${ident(schema)}.${ident(table)} WHERE ${whereKey(key, 1)}`, key.map((k) => k.value));
  if (a.error) throw a.error;
  return a.results[0]?.tag ?? '';
}

/** A result as a .csv file's text (RFC 4180). NULL is an empty field. */
export function toCsv(r: Result): string {
  const f = (v: string | null) => (v === null ? '' : /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [r.columns.map((c) => f(c.name)).join(','), ...r.rows.map((row) => row.map(f).join(','))].join('\r\n') + '\r\n';
}
