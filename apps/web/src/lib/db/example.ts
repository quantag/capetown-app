// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Result } from './wire';

/**
 * The example database of the public page (ui/DbTry.tsx): a small made-up shop, held in the page. Nothing here
 * connects anywhere. It answers plain SELECT statements over one table, enough to look around in: columns or *, or
 * count(*); WHERE with comparisons joined by AND; ORDER BY one column; LIMIT and OFFSET. Everything else is for a
 * real database, which is reached only from an account.
 */
export interface ExCol { name: string; type: string; oid: number; key?: true; notNull?: true }
export interface ExTable { name: string; kind: 'r' | 'v'; cols: ExCol[]; rows: (string | null)[][]; text?: string }
const INT = 23, TEXT = 25, NUM = 1700, DATE = 1082, BOOL = 16;
const customers: ExTable = {
  name: 'customers', kind: 'r',
  cols: [{ name: 'id', type: 'integer', oid: INT, key: true, notNull: true }, { name: 'name', type: 'text', oid: TEXT, notNull: true }, { name: 'town', type: 'text', oid: TEXT }, { name: 'since', type: 'date', oid: DATE, notNull: true }],
  rows: [['1', 'Nomvula Dlamini', 'Cape Town', '2023-03-14'], ['2', 'Pieter van Wyk', 'Stellenbosch', '2023-06-02'], ['3', 'Aisha Parker', 'Cape Town', '2024-01-19'], ['4', 'Thabo Mokoena', 'Paarl', '2024-05-07'], ['5', 'Lerato Khumalo', null, '2024-11-23'], ['6', 'Johan Botha', 'Hermanus', '2025-02-11'], ['7', 'Zanele Ndlovu', 'Cape Town', '2025-08-30'], ['8', 'Fatima Abrahams', 'Paarl', '2026-04-05']],
};
const products: ExTable = {
  name: 'products', kind: 'r',
  cols: [{ name: 'id', type: 'integer', oid: INT, key: true, notNull: true }, { name: 'name', type: 'text', oid: TEXT, notNull: true }, { name: 'price', type: 'numeric(10,2)', oid: NUM, notNull: true }, { name: 'in_stock', type: 'boolean', oid: BOOL, notNull: true }],
  rows: [['1', 'Sourdough loaf', '48.00', 't'], ['2', 'Rye bread', '52.50', 't'], ['3', 'Croissant', '22.00', 't'], ['4', 'Milk tart', '65.00', 'f'], ['5', 'Koeksister', '12.50', 't'], ['6', 'Cinnamon bun', '28.00', 't'], ['7', 'Rusks, 500 g', '74.90', 't'], ['8', 'Seed loaf', '58.00', 'f'], ['9', 'Baguette', '26.00', 't'], ['10', 'Carrot cake, slice', '38.00', 't']],
};
const orders: ExTable = {
  name: 'orders', kind: 'r',
  cols: [{ name: 'id', type: 'integer', oid: INT, key: true, notNull: true }, { name: 'customer_id', type: 'integer', oid: INT, notNull: true }, { name: 'product_id', type: 'integer', oid: INT, notNull: true }, { name: 'pieces', type: 'integer', oid: INT, notNull: true }, { name: 'ordered_on', type: 'date', oid: DATE, notNull: true }, { name: 'note', type: 'text', oid: TEXT }],
  rows: Array.from({ length: 36 }, (_, i) => {
    const n = i + 1, c = (i * 5) % 8 + 1, p = (i * 7) % 10 + 1, day = new Date(Date.UTC(2026, 9, 1 + i * 2)).toISOString().slice(0, 10);
    return [String(n), String(c), String(p), String(i % 4 + 1), day, i % 6 === 2 ? 'for the weekend' : i % 9 === 4 ? 'sliced, please' : null];
  }),
};
const cheap: ExTable = {
  name: 'cheap_products', kind: 'v', cols: [products.cols[0], products.cols[1], products.cols[2]].map((c) => ({ name: c.name, type: c.type, oid: c.oid })),
  rows: products.rows.filter((r) => Number(r[2]) < 30).map((r) => r.slice(0, 3)),
  text: ' SELECT id,\n    name,\n    price\n   FROM shop.products\n  WHERE price < 30::numeric;',
};
export const SCHEMA = 'shop';
export const TABLES: ExTable[] = [customers, orders, products, cheap];
export const FIRST = "SELECT name, price FROM shop.products WHERE in_stock = true ORDER BY price DESC";

/** A statement the example cannot answer. `write`: it would change or define something, which is for a real database. */
export class NotHere extends Error { constructor(message: string, public write = false) { super(message); this.name = 'NotHere'; } }
const SIMPLE = 'The example answers simple SELECT statements over one of its tables: columns or *, count(*), WHERE with AND, ORDER BY, LIMIT. On a database of your own every statement runs.';

type Tok = { t: 'word' | 'num' | 'str' | 'op'; v: string };
function tokens(sql: string): Tok[] {
  const out: Tok[] = [], re = /\s+|--[^\n]*|"((?:[^"]|"")*)"|'((?:[^']|'')*)'|(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(<>|!=|<=|>=|[=<>*,.();])|(.)/gy;
  for (let m = re.exec(sql); m; m = re.exec(sql)) {
    if (m[1] !== undefined) out.push({ t: 'word', v: m[1].replace(/""/g, '"') });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2].replace(/''/g, "'") });
    else if (m[3] !== undefined) out.push({ t: 'num', v: m[3] });
    else if (m[4] !== undefined) out.push({ t: 'word', v: m[4].toLowerCase() });
    else if (m[5] !== undefined) out.push({ t: 'op', v: m[5] });
    else if (m[6] !== undefined) throw new NotHere(SIMPLE);
  }
  return out;
}
/** LIKE as a pattern of the browser's. Several % in a row are one, and a pattern with many of them is refused, so that no pattern can keep the page busy. */
function like(pattern: string, flags: string): RegExp {
  const p = pattern.replace(/%+/g, '%');
  if (p.length > 200 || p.split('%').length > 11) throw new NotHere('The example takes a LIKE pattern with up to ten % signs.');
  return new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')}$`, flags);
}

/** Runs one SELECT over the example. Throws NotHere for anything else. */
export function runExample(sql: string): Result {
  const t = tokens(sql.trim().replace(/;\s*$/, ''));
  let i = 0;
  const is = (v: string) => t[i]?.v === v && t[i].t !== 'str';
  const eat = (v: string) => { if (!is(v)) throw new NotHere(SIMPLE); i++; };
  const word = () => { const x = t[i]; if (x?.t !== 'word') throw new NotHere(SIMPLE); i++; return x.v; };
  if (!t.length) throw new NotHere('Write a statement first, for example: SELECT * FROM shop.orders');
  if (t[0].t === 'word' && t[0].v !== 'select') throw new NotHere(`${t[0].v.toUpperCase()} is for a database of your own. The example can only be read.`, ['insert', 'update', 'delete', 'create', 'drop', 'alter', 'truncate', 'grant', 'revoke', 'copy', 'begin', 'commit', 'call', 'do', 'vacuum'].includes(t[0].v));
  eat('select');
  // What is asked for.
  let count = false; const want: string[] = [];
  if (is('*')) i++;
  else if (is('count')) { i++; eat('('); eat('*'); eat(')'); count = true; }
  else for (;;) { want.push(word()); if (is(',')) i++; else break; }
  eat('from');
  let name = word();
  if (is('.')) { if (name !== SCHEMA) throw new NotHere(`The example has one schema, ${SCHEMA}.`); i++; name = word(); }
  const table = TABLES.find((x) => x.name === name);
  if (!table) throw new NotHere(`The example has no table "${name}". It has: ${TABLES.map((x) => x.name).join(', ')}.`);
  const col = (n: string) => { const at = table.cols.findIndex((c) => c.name === n); if (at < 0) throw new NotHere(`The table ${table.name} has no column "${n}". It has: ${table.cols.map((c) => c.name).join(', ')}.`); return at; };
  // The condition.
  const tests: ((r: (string | null)[]) => boolean)[] = [];
  if (is('where')) {
    i++;
    for (;;) {
      const at = col(word()), numeric = [INT, NUM].includes(table.cols[at].oid), bool = table.cols[at].oid === BOOL;
      if (is('is')) { i++; const not = is('not'); if (not) i++; eat('null'); tests.push((r) => (r[at] === null) !== not); }
      else {
        let not = false; if (is('not')) { not = true; i++; }
        const op = t[i]; if (!op || !['=', '<>', '!=', '<', '>', '<=', '>=', 'like', 'ilike'].includes(op.v) || op.t === 'str') throw new NotHere(SIMPLE);
        i++;
        const v = t[i]; if (!v || (v.t === 'op') || (v.t === 'word' && !['true', 'false'].includes(v.v))) throw new NotHere(SIMPLE);
        i++;
        const lit = bool ? (/^(t|true|yes|on|1)$/i.test(v.v) ? 't' : 'f') : v.v;
        if (op.v === 'like' || op.v === 'ilike') { const re = like(lit, op.v === 'ilike' ? 'i' : ''); tests.push((r) => r[at] !== null && re.test(r[at]!) !== not); }
        else {
          if (not) throw new NotHere(SIMPLE);
          tests.push((r) => {
            if (r[at] === null) return false;
            const d = numeric ? Number(r[at]) - Number(lit) : r[at]! < lit ? -1 : r[at]! > lit ? 1 : 0;
            return op.v === '=' ? d === 0 : op.v === '<' ? d < 0 : op.v === '>' ? d > 0 : op.v === '<=' ? d <= 0 : op.v === '>=' ? d >= 0 : d !== 0;
          });
        }
      }
      if (is('and')) i++; else break;
    }
  }
  let rows = table.rows.filter((r) => tests.every((f) => f(r)));
  if (is('order')) {
    i++; eat('by');
    const at = col(word()), numeric = [INT, NUM].includes(table.cols[at].oid);
    let down = false; if (is('desc')) { down = true; i++; } else if (is('asc')) i++;
    // NULLs last going up, first going down, as PostgreSQL does.
    rows = [...rows].sort((a, b) => (a[at] === null ? (b[at] === null ? 0 : 1) : b[at] === null ? -1 : numeric ? Number(a[at]) - Number(b[at]) : a[at]! < b[at]! ? -1 : a[at]! > b[at]! ? 1 : 0) * (down ? -1 : 1));
  }
  let limit = Infinity, offset = 0;
  for (let n = 0; n < 2; n++) {
    if (is('limit')) { i++; if (t[i]?.t !== 'num') throw new NotHere(SIMPLE); limit = Number(t[i++].v); }
    else if (is('offset')) { i++; if (t[i]?.t !== 'num') throw new NotHere(SIMPLE); offset = Number(t[i++].v); }
  }
  if (i < t.length) throw new NotHere(SIMPLE);
  if (count) return { columns: [{ name: 'count', type: 20, table: 0, attr: 0 }], rows: [[String(rows.length)]], tag: 'SELECT 1', dropped: 0, cut: 0 } as Result;
  const picked = want.length ? want.map(col) : table.cols.map((_, n) => n);
  const out = rows.slice(offset, offset + limit).map((r) => picked.map((n) => r[n]));
  return { columns: picked.map((n) => ({ name: table.cols[n].name, type: table.cols[n].oid, table: 0, attr: 0 })), rows: out, tag: `SELECT ${out.length}`, dropped: 0, cut: 0 } as Result;
}
