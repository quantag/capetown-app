// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Col } from './catalog';
import { ident } from './wire';

/** Adding and changing a column of a table: the form's fields, and the statements made of them. They are shown as they are before anything runs. */
export interface ColForm { name: string; type: string; /** Length of a text, or precision and scale of a number: "255", "10,2". */ size: string; notNull: boolean; fallback: string; comment: string; /** Convert values even where that loses something. */ force: boolean }
export const TYPES = ['integer', 'bigint', 'smallint', 'numeric', 'real', 'double precision', 'text', 'character varying', 'character', 'boolean', 'date', 'time without time zone', 'timestamp with time zone', 'timestamp without time zone', 'interval', 'uuid', 'json', 'jsonb', 'bytea', 'inet'];

/** "numeric(10,2)" is "numeric" and "10,2"; "timestamp(3) with time zone" keeps its words together. */
export function splitType(t: string): { type: string; size: string } {
  const m = /^([^("]+)\((\d+(?:,-?\d+)?)\)(.*)$/.exec(t);
  return m ? { type: (m[1].trimEnd() + m[3]).trim(), size: m[2] } : { type: t, size: '' };
}
export function joinType(type: string, size: string): string {
  const t = type.trim(), n = size.replace(/\s/g, '');
  if (!n) return t;
  const m = /^(timestamp|time)\b(.*)$/i.exec(t) ?? /^(.*?)((?:\[\])+)$/.exec(t);
  return m ? `${m[1]}(${n})${m[2]}` : `${t}(${n})`;
}
export const formOf = (c?: Col): ColForm => ({ name: c?.name ?? '', ...(c ? splitType(c.type) : { type: 'text', size: '' }), notNull: c?.notNull ?? false, fallback: (!c?.fixed && c?.fallback) || '', comment: c?.comment ?? '', force: false });
/** A text inside a statement (a comment cannot go apart from it). */
export const literal = (s: string): string => (s.includes('\\') ? ` E'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`.trimStart() : `'${s.replace(/'/g, "''")}'`);

export function formFault(f: ColForm): string | null {
  if (!f.name.trim()) return 'Please give the column a name.';
  if (new TextEncoder().encode(f.name.trim()).length > 63) return 'A name has at most 63 bytes in PostgreSQL.';
  if (!f.type.trim()) return 'Please choose a type.';
  if (f.size.trim() && !/^\d+(\s*,\s*-?\d+)?$/.test(f.size.trim())) return 'The length is a number such as 255, or precision and scale such as 10,2.';
  return null;
}
/** The statements for a new column, or for what was changed in one. Nothing changed: none. */
export function columnSql(schema: string, table: string, f: ColForm, had?: Col): string[] {
  const t = `ALTER TABLE ${ident(schema)}.${ident(table)}`, name = f.name.trim(), type = joinType(f.type, f.size), fallback = f.fallback.trim(), out: string[] = [];
  const comment = () => `COMMENT ON COLUMN ${ident(schema)}.${ident(table)}.${ident(name)} IS ${f.comment.trim() ? literal(f.comment.trim()) : 'NULL'}`;
  if (!had) {
    out.push(`${t} ADD COLUMN ${ident(name)} ${type}${fallback ? ` DEFAULT ${fallback}` : ''}${f.notNull ? ' NOT NULL' : ''}`);
    if (f.comment.trim()) out.push(comment());
    return out;
  }
  const c = `${t} ALTER COLUMN ${ident(name)}`, was = formOf(had);
  if (name !== had.name) out.push(`${t} RENAME COLUMN ${ident(had.name)} TO ${ident(name)}`);
  if (type !== had.type) out.push(`${c} TYPE ${type}${f.force ? ` USING ${ident(name)}::${type}` : ''}`);
  if (!had.fixed && fallback !== was.fallback) out.push(fallback ? `${c} SET DEFAULT ${fallback}` : `${c} DROP DEFAULT`);
  if (f.notNull !== had.notNull) out.push(`${c} ${f.notNull ? 'SET' : 'DROP'} NOT NULL`);
  if (f.comment.trim() !== was.comment) out.push(comment());
  return out;
}
/** What the statements do to a table that is in use. */
export function columnCare(f: ColForm, had?: Col): string[] {
  const out: string[] = [], type = joinType(f.type, f.size);
  if (had && type !== had.type) out.push('Another type can make PostgreSQL write the whole table anew. Until that is done nobody else can read or write it: on a large table choose a quiet time.');
  if (had && f.force && type !== had.type) out.push('Values that do not fit are converted all the same: a text that is too long loses its end, a number its decimals.');
  if (had && f.notNull && !had.notNull) out.push('Every row is checked for NULL first, and the table is locked while that runs.');
  if (!had && f.notNull && !f.fallback.trim()) out.push('A table that has rows takes a new column that may not be empty only with a default.');
  if (had && f.name.trim() && f.name.trim() !== had.name) out.push('Programs that use the old name of the column stop working until they know the new one.');
  return out;
}
