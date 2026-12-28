// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet, secureDelete } from '../storage';
import { docSync, type DocSync } from '../tools/docs';
import { Day, Err, MAX_COLS, MAX_ROWS, cellAt, cellName, dayDate, dayNumber, evaluate, reads, restructured, shifted, tidy, type Val } from './formula';

/**
 * The spreadsheet: what a sheet is, what typed text means, how values are written, and every change to a sheet as
 * a function from one sheet to the next (so Undo only keeps the sheets before). Sheets are kept on this device in
 * the encrypted store, one record per sheet and one list of them. Nothing goes to the server.
 *
 * What is typed is read in the device's own way of writing numbers and days, and stored in one fixed form (1234.5,
 * 2026-12-24), so a sheet means the same whatever the device is set to.
 */

export type Format = 'num' | 'pct' | 'EUR' | 'USD' | 'GBP';
export interface Cell {
  /** The text of the cell: a number, a day, TRUE or FALSE, a formula from `=` on, or text (after `'` if it could be read as something else). */
  v: string;
  b?: 1; a?: 'l' | 'c' | 'r'; f?: Format; /** Digits after the decimal sign. */ d?: number; /** Which background colour, from 1. */ bg?: number;
}
export interface Sheet { id: string; name: string; at: number; rows: number; cols: number; cells: Record<string, Cell>; w: Record<number, number> }
export interface SheetInfo { id: string; name: string; at: number }
/** A block of cells, corners included. */
export interface Block { c1: number; r1: number; c2: number; r2: number }

export const ROWS = 100, COLS = 26, COL_W = 100, MIN_W = 36, MAX_W = 480, NAME_MAX = 60, TEXT_MAX = 5000, FILLS = 6;

export const blank = (name: string): Sheet => ({ id: crypto.randomUUID(), name, at: Date.now(), rows: ROWS, cols: COLS, cells: {}, w: {} });

// ---------- the device's way of writing ----------
export interface Way { tag: string | undefined; dec: string; group: string; order: string }
export function wayOf(tag?: string): Way {
  const p = new Intl.NumberFormat(tag, { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions).formatToParts(12345.6);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  const order = new Intl.DateTimeFormat(tag, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date()).map((x) => ({ day: 'd', month: 'm', year: 'y' })[x.type as string] ?? '').join('');
  return { tag, dec: get('decimal') || '.', group: get('group'), order };
}
let own: Way | null = null;
export const way = (): Way => (own ??= wayOf());

/** A number as people type it: 1 234,50 or 1,234.50 or 1234.5. Returns null when it is not one. */
export function readNumber(s: string, w: Way = way()): number | null {
  let t = s.trim().replace(/^[−–]/, '-').replace(/(\d)[\s\u00a0\u202f'’](?=\d{3}(?!\d))/g, '$1');
  if (!/^-?[\d.,]*\d[\d.,]*(e[+-]?\d+)?$/i.test(t)) return null;
  const dots = t.split('.').length - 1, commas = t.split(',').length - 1;
  const drop = (g: string) => { const [h, ...rest] = t.replace(/^-/, '').split(g); const last = rest.length ? rest[rest.length - 1].split(/[.,]/)[0] : ''; if (!/^\d{1,3}$/.test(h) || rest.slice(0, -1).some((x) => !/^\d{3}$/.test(x)) || !/^\d{3}$/.test(last)) return false; t = t.split(g).join(''); return true; };
  if (dots && commas) { const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ','; if (!drop(dec === '.' ? ',' : '.')) return null; t = t.replace(dec, '.'); }
  else if (dots + commas > 1) { if (!drop(dots ? '.' : ',')) return null; }
  // One sign with three digits after it: 1,234 is a thousand where people group with it, else one and a bit.
  else if (dots + commas === 1) { const sign = dots ? '.' : ','; if (!(sign === w.group && sign !== w.dec && !/e/i.test(t) && drop(sign))) t = t.replace(',', '.'); }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
/** A day as people type it: 24.12.2026, 2026-12-24, or 12/24/2026 in the device's order. */
function readDay(s: string, w: Way): number | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return dayNumber(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (m) return dayNumber(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (m) return w.order.startsWith('m') ? dayNumber(+m[3], +m[1], +m[2]) : dayNumber(+m[3], +m[2], +m[1]);
  return null;
}
const isoDay = (n: number) => dayDate(n).toISOString().slice(0, 10);
const MONEY: [RegExp, Format][] = [[/€|\bEUR\b/i, 'EUR'], [/\$|\bUSD\b/i, 'USD'], [/£|\bGBP\b/i, 'GBP']];
// Whole numbers with a leading zero or more than 15 digits are text: see read().
const NUMBER = /^-?(?!0\d)(?!\d{16,}$)\d+(\.\d+)?(e[+-]?\d+)?$/i, ISO = /^\d{4}-\d{2}-\d{2}$/;

/** What typed text means, in the stored form, with the look it brings along (12% and 5 € keep their sign). */
export function read(typed: string, w: Way = way()): Pick<Cell, 'v' | 'f' | 'd'> {
  const s = typed.slice(0, TEXT_MAX), t = s.trim();
  if (!t) return { v: '' };
  if (s[0] === "'" || t[0] === '=') return { v: t[0] === '=' ? (t.length > 1 ? t : "'=") : s };
  if (/^(true|false)$/i.test(t)) return { v: t.toUpperCase() };
  const day = readDay(t, w);
  if (day !== null) return { v: isoDay(day) };
  let body = t, f: Format | undefined;
  if (/%$/.test(t)) { body = t.slice(0, -1); f = 'pct'; } else for (const [re, k] of MONEY) if (re.test(t)) { body = t.replace(re, ''); f = k; break; }
  // A leading zero (postcodes, codes) and very long rows of digits (account numbers) stay text: as numbers they would lose digits.
  if (/^\s*-?0\d/.test(body) || body.replace(/\D/g, '').length > 15) return { v: s };
  const n = readNumber(body, w);
  if (n === null) return { v: s };
  const digits = /[.,](\d+)$/.exec(body.trim())?.[1].length ?? 0;
  if (f === 'pct') return { v: String(tidy(n / 100)), f, ...(digits && !Number.isInteger(n) ? { d: Math.min(digits, 6) } : {}) };
  return { v: Math.abs(n) >= 1e15 ? n.toExponential() : String(n), ...(f ? { f } : {}) };
}
/** The value of a cell's own text (not of a formula). */
export function literal(v: string): Val {
  if (v === '') return null;
  if (v[0] === "'") return v.slice(1);
  if (NUMBER.test(v)) { const n = Number(v); return Number.isFinite(n) ? n : v; }
  if (v === 'TRUE' || v === 'FALSE') return v === 'TRUE';
  if (ISO.test(v)) { const [y, m, d] = v.split('-').map(Number), n = dayNumber(y, m, d); if (n !== null) return new Day(n); }
  return v;
}

const formats = new Map<string, Intl.NumberFormat>();
function nf(w: Way, o: Intl.NumberFormatOptions): Intl.NumberFormat {
  const k = `${w.tag}|${JSON.stringify(o)}`;
  let f = formats.get(k);
  if (!f) formats.set(k, (f = new Intl.NumberFormat(w.tag, o)));
  return f;
}
export const showDay = (n: number, w: Way = way()): string => (n >= 1 && n < 2_958_466 ? dayDate(n).toLocaleDateString(w.tag, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }) : '#NUM!');
/** A value the way the cell shows it. */
export function show(v: Val, cell?: Cell, w: Way = way()): string {
  if (v === null) return '';
  if (v instanceof Err) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return v;
  if (v instanceof Day) return showDay(v.n, w);
  const f = cell?.f, d = cell?.d;
  const digits = (std: number) => ({ minimumFractionDigits: d ?? std, maximumFractionDigits: d ?? std });
  if (f === 'num') return nf(w, { useGrouping: true, ...digits(2) }).format(v);
  if (f === 'pct') return nf(w, { style: 'percent', ...digits(0) }).format(v);
  if (f) return nf(w, { style: 'currency', currency: f, currencyDisplay: 'narrowSymbol', ...digits(2) }).format(v);
  if (d !== undefined) return nf(w, { useGrouping: false, ...digits(d) }).format(v);
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e15 || a < 1e-7)) return v.toExponential(5).replace(/\.?0+e/, 'e').replace('.', w.dec);
  return String(Number(v.toPrecision(11))).replace('.', w.dec);
}
/** The text of a cell as it stands in the field for typing, so that typing it again gives the same cell. */
export function editable(cell: Cell | undefined, w: Way = way()): string {
  if (!cell) return '';
  const l = cell.v[0] === '=' ? '' : literal(cell.v);
  if (l instanceof Day) return showDay(l.n, w);
  if (typeof l === 'number') return cell.f === 'pct' ? `${String(tidy(l * 100)).replace('.', w.dec)}%` : cell.v.replace('.', w.dec);
  return cell.v;
}

// ---------- values ----------
/** Works out the whole sheet once and answers for every cell. */
export function values(s: Sheet): (c: number, r: number) => Val {
  const done = new Map<string, Val>();
  const formulas = new Map<string, string>();
  for (const [k, c] of Object.entries(s.cells)) if (c.v[0] === '=') formulas.set(k, c.v.slice(1)); else done.set(k, literal(c.v));
  const get = (c: number, r: number): Val => done.get(cellName(c, r)) ?? null;
  // The formulas a formula waits for. In big blocks only cells that hold a formula matter.
  const waits = (src: string): string[] => {
    const out: string[] = [];
    for (const b of reads(src)) {
      if ((b.c2 - b.c1 + 1) * (b.r2 - b.r1 + 1) > formulas.size) { for (const k of formulas.keys()) { const p = cellAt(k)!; if (p.c >= b.c1 && p.c <= b.c2 && p.r >= b.r1 && p.r <= b.r2) out.push(k); } continue; }
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const k = cellName(c, r); if (formulas.has(k)) out.push(k); }
    }
    return out;
  };
  // In depth, with a list of its own instead of calls: a column of a thousand running sums must not overflow.
  const state = new Map<string, 1 | 2>();
  for (const start of formulas.keys()) {
    if (state.has(start)) continue;
    const path: { k: string; next: string[]; i: number }[] = [{ k: start, next: waits(formulas.get(start)!), i: 0 }];
    state.set(start, 1);
    while (path.length) {
      const top = path[path.length - 1];
      if (top.i < top.next.length) {
        const k = top.next[top.i++], st = state.get(k);
        if (!st) { state.set(k, 1); path.push({ k, next: waits(formulas.get(k)!), i: 0 }); }
        // A ring: every cell on it is marked.
        else if (st === 1) for (let j = path.length - 1; j >= 0; j--) { done.set(path[j].k, new Err('#CYCLE!')); if (path[j].k === k) break; }
        continue;
      }
      path.pop();
      state.set(top.k, 2);
      if (!done.has(top.k)) done.set(top.k, evaluate(formulas.get(top.k)!, get));
    }
  }
  return get;
}

// ---------- changes ----------
export const inBlock = (b: Block, c: number, r: number) => c >= b.c1 && c <= b.c2 && r >= b.r1 && r <= b.r2;
const bare = (c: Cell) => c.v === '' && !c.b && !c.a && !c.f && c.d === undefined && !c.bg;
function change(s: Sheet, edits: Iterable<[string, Cell | null]>): Sheet {
  const cells = { ...s.cells };
  for (const [k, c] of edits) if (!c || bare(c)) delete cells[k]; else cells[k] = c;
  return { ...s, cells, at: Date.now() };
}
function* each(b: Block): Generator<[number, number, string]> { for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) yield [c, r, cellName(c, r)]; }

// Functions whose result is still money when they are given money.
const MONEY_FN = /^(SUM|SUMIF|AVERAGE|MIN|MAX|MEDIAN|ROUND|ROUNDUP|ROUNDDOWN|ABS)$/;
/** A formula over prices gives a price: the currency its cells share, if they have one. A division gives a rate, so it takes none. */
function currency(s: Sheet, src: string): Format | undefined {
  if (/[/=<>&"]/.test(src) || (src.toUpperCase().match(/[\p{L}_]+(?=\s*\()/gu) ?? []).some((n) => !MONEY_FN.test(n))) return undefined;
  let f: Format | undefined;
  for (const b of reads(src)) for (let r = b.r1; r <= Math.min(b.r2, s.rows - 1); r++) for (let c = b.c1; c <= Math.min(b.c2, s.cols - 1); c++) {
    const x = s.cells[cellName(c, r)]?.f;
    if (x !== 'EUR' && x !== 'USD' && x !== 'GBP') continue;
    if (f && f !== x) return undefined;
    f = x;
  }
  return f;
}

/** Typed text goes into a cell. The look of the cell stays; a sign typed with the number (%, €) sets it. */
export function typeInto(s: Sheet, c: number, r: number, typed: string, w: Way = way()): Sheet {
  const k = cellName(c, r), old = s.cells[k], n = read(typed, w);
  // A plain number typed into a percent cell is meant as percent: 5 is 5%.
  if (old?.f === 'pct' && !n.f && NUMBER.test(n.v)) n.v = String(tidy(Number(n.v) / 100));
  if (n.v[0] === '=' && !old?.f) { const f = currency(s, n.v.slice(1)); if (f) n.f = f; }
  if (old && old.v === n.v && (!n.f || n.f === old.f)) return s;
  if (!old && n.v === '') return s;
  return change(s, [[k, { ...old, ...n }]]);
}
export const clear = (s: Sheet, b: Block): Sheet => change(s, [...each(b)].filter(([, , k]) => s.cells[k]).map(([, , k]) => [k, { ...s.cells[k], v: '' }]));
/** Sets the look of a block of cells; undefined takes a property away. */
export const style = (s: Sheet, b: Block, look: Partial<Omit<Cell, 'v'>>): Sheet => change(s, [...each(b)].map(([, , k]) => {
  const c: Cell = { ...(s.cells[k] ?? { v: '' }), ...look };
  for (const p of Object.keys(look) as (keyof typeof look)[]) if (look[p] === undefined) delete c[p];
  return [k, c];
}));
const copied = (c: Cell | undefined, dc: number, dr: number): Cell | null => (c ? { ...c, v: c.v[0] === '=' ? `=${shifted(c.v.slice(1), dc, dr)}` : c.v } : null);
/** Fills a block from its first row (down) or its first column (right). */
export const fill = (s: Sheet, b: Block, dir: 'down' | 'right'): Sheet => change(s, [...each(b)].map(([c, r, k]) => (dir === 'down' ? [k, copied(s.cells[cellName(c, b.r1)], 0, r - b.r1)] : [k, copied(s.cells[cellName(b.c1, r)], c - b.c1, 0)])));

export interface Clip { text: string; cells: (Cell | undefined)[][]; c: number; r: number; /** Cut: the cells it takes away once it is put down. */ cut?: Block; sheet: string }
/** The room a sheet needs so that this cell is on it, within the largest size. */
const room = (s: Sheet, c: number, r: number): Sheet => (c < s.cols && r < s.rows ? s : { ...s, cols: Math.min(MAX_COLS, Math.max(s.cols, c + 1)), rows: Math.min(MAX_ROWS, Math.max(s.rows, r + 1)) });

/** Puts copied cells down. One copied cell fills the whole selection. Cut cells keep their formulas as they are. */
export function putClip(s: Sheet, clip: Clip, to: Block): { sheet: Sheet; block: Block } {
  const h = clip.cells.length, wd = clip.cells[0].length, many = h === 1 && wd === 1;
  const b: Block = many ? to : { c1: to.c1, r1: to.r1, c2: Math.min(MAX_COLS - 1, to.c1 + wd - 1), r2: Math.min(MAX_ROWS - 1, to.r1 + h - 1) };
  const edits = new Map<string, Cell | null>();
  if (clip.cut && clip.sheet === s.id) for (const [, , k] of each(clip.cut)) edits.set(k, null);
  for (const [c, r, k] of each(b)) {
    const from = clip.cells[many ? 0 : r - b.r1][many ? 0 : c - b.c1];
    const oc = clip.c + (many ? 0 : c - b.c1), or = clip.r + (many ? 0 : r - b.r1);
    edits.set(k, clip.cut ? (from ?? null) : copied(from, c - oc, r - or));
  }
  return { sheet: change(room(s, b.c2, b.r2), edits), block: b };
}
/** Puts text from anywhere (a table from another program, or a line) down, starting at a cell. */
export function putText(s: Sheet, text: string, c: number, r: number, w: Way = way()): { sheet: Sheet; block: Block; left: number } {
  const t = table(text, '\t'), wide = t.reduce((n, x) => Math.max(n, x.length), 1);
  const b: Block = { c1: c, r1: r, c2: Math.min(MAX_COLS - 1, c + wide - 1), r2: Math.min(MAX_ROWS - 1, r + Math.max(1, t.length) - 1) };
  const edits: [string, Cell | null][] = [];
  for (const [x, y, k] of each(b)) { const typed = t[y - r]?.[x - c] ?? ''; edits.push([k, { ...s.cells[k], ...read(typed, w) }]); }
  return { sheet: change(room(s, b.c2, b.r2), edits), block: b, left: Math.max(0, r + t.length - MAX_ROWS) + Math.max(0, c + wide - MAX_COLS) };
}

/** Puts `n` empty rows or columns in before `at` (n > 0), or takes out -n of them from `at` on (n < 0). */
export function restructure(s: Sheet, axis: 'c' | 'r', at: number, n: number): Sheet {
  const size = axis === 'c' ? s.cols : s.rows, most = axis === 'c' ? MAX_COLS : MAX_ROWS, end = at - n;
  if (n > 0) n = Math.min(n, most - size);
  if (!n || (n < 0 && size + n < 1)) return s;
  const cells: Record<string, Cell> = {};
  for (const [k, c] of Object.entries(s.cells)) {
    const p = cellAt(k)!;
    if (n < 0 && p[axis] >= at && p[axis] < end) continue;
    if (p[axis] >= at) p[axis] += n;
    cells[cellName(p.c, p.r)] = c.v[0] === '=' ? { ...c, v: `=${restructured(c.v.slice(1), axis, at, n)}` } : c;
  }
  let w = s.w;
  if (axis === 'c') { w = {}; for (const [k, x] of Object.entries(s.w)) { const i = Number(k); if (i < at) w[i] = x; else if (n > 0 || i >= end) w[i + n] = x; } }
  return { ...s, cells, w, at: Date.now(), [axis === 'c' ? 'cols' : 'rows']: size + n };
}
/** The last column and row that hold something, or -1. */
export function used(s: Sheet): { c: number; r: number } { let c = -1, r = -1; for (const [k, x] of Object.entries(s.cells)) if (x.v !== '') { const p = cellAt(k)!; c = Math.max(c, p.c); r = Math.max(r, p.r); } return { c, r }; }

/** The block of numbers above a cell (else to its left) that a sum would add up. */
export function sumOver(s: Sheet, get: (c: number, r: number) => Val, c: number, r: number): Block | null {
  const isNum = (x: number, y: number) => typeof get(x, y) === 'number';
  let a = r - 1; while (a >= 0 && isNum(c, a)) a--;
  if (a < r - 1) return { c1: c, c2: c, r1: a + 1, r2: r - 1 };
  a = c - 1; while (a >= 0 && isNum(a, r)) a--;
  return a < c - 1 ? { c1: a + 1, c2: c - 1, r1: r, r2: r } : null;
}

// ---------- text tables ----------
/** Reads a table in text: cells between `sep`, quotes around cells that hold a separator, a quote or a new line. */
export function table(text: string, sep: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = '', q = false, start = true;
  const t = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && start) { q = true; start = false; continue; }
    if (ch === sep) { row.push(cell); cell = ''; start = true; continue; }
    if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; start = true; continue; }
    cell += ch; start = false;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}
const quoted = (s: string, sep: string) => (s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** The shown text of a block of cells as a table that other programs take. */
export function asText(s: Sheet, get: (c: number, r: number) => Val, b: Block): string {
  const rows: string[] = [];
  for (let r = b.r1; r <= b.r2; r++) { const row: string[] = []; for (let c = b.c1; c <= b.c2; c++) row.push(quoted(show(get(c, r), s.cells[cellName(c, r)]), '\t')); rows.push(row.join('\t')); }
  return rows.join('\n');
}
/** The sheet as a CSV file. Numbers are written in full and the device's way, with `;` between cells where the comma is the decimal sign. */
export function toCsv(s: Sheet, w: Way = way()): string {
  const get = values(s), u = used(s), sep = w.dec === ',' ? ';' : ',';
  const rows: string[] = [];
  for (let r = 0; r <= u.r; r++) { const row: string[] = []; for (let c = 0; c <= u.c; c++) { const v = get(c, r); row.push(quoted(typeof v === 'number' ? String(tidy(v)).replace('.', w.dec) : show(v, undefined, w), sep)); } rows.push(row.join(sep)); }
  return `\ufeff${rows.join('\r\n')}\r\n`;
}
/** A sheet from a CSV or TSV file; `left` is how many rows and columns did not fit. */
export function fromCsv(name: string, text: string, w: Way = way()): { sheet: Sheet; left: number } {
  // The separator is the one found most often in the first lines, outside quotes.
  const head = text.slice(0, 20_000).replace(/"[^"]*"/g, '').split(/\r?\n/).slice(0, 20).join('\n');
  const count = (ch: string) => head.split(ch).length - 1;
  const sep = count('\t') ? '\t' : count(';') && count(';') >= count(',') / 3 ? ';' : ',';
  const t = table(text, sep), wide = t.reduce((n, x) => Math.max(n, x.length), 0);
  const s = blank(name.slice(0, NAME_MAX));
  const cells: Record<string, Cell> = {};
  t.slice(0, MAX_ROWS).forEach((row, r) => row.slice(0, MAX_COLS).forEach((x, c) => { const n = read(x, w); if (n.v !== '') cells[cellName(c, r)] = n; }));
  return { sheet: { ...s, cells, rows: Math.min(MAX_ROWS, Math.max(ROWS, t.length)), cols: Math.min(MAX_COLS, Math.max(COLS, wide)) }, left: Math.max(0, t.length - MAX_ROWS) + Math.max(0, wide - MAX_COLS) };
}

// ---------- keeping ----------
const LIST = 'sheets', key = (id: string) => `sheet:${id}`;
// One write after the other, so that the list never loses an entry to a write that began earlier.
let queue: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
const readList = async (): Promise<SheetInfo[]> => (await secureGet<SheetInfo[]>(LIST)) ?? [];

const FORMATS: unknown[] = ['num', 'pct', 'EUR', 'USD', 'GBP'] satisfies Format[];
/** A sheet that came from outside, checked piece by piece: whatever a sheet cannot have is left out. */
export function sheetFrom(x: any): Sheet | null {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.cells || typeof x.cells !== 'object') return null;
  const whole = (v: unknown, from: number, to: number, or: number) => (Number.isInteger(v) ? Math.max(from, Math.min(to, v as number)) : or);
  const s: Sheet = { id: x.id, name: String(x.name ?? '').trim().slice(0, NAME_MAX) || 'Spreadsheet', at: whole(x.at, 0, 1e15, Date.now()), rows: whole(x.rows, 1, MAX_ROWS, ROWS), cols: whole(x.cols, 1, MAX_COLS, COLS), cells: {}, w: {} };
  for (const [k, c] of Object.entries<any>(x.cells)) {
    const at = cellAt(k);
    if (!at || cellName(at.c, at.r) !== k || at.c >= s.cols || at.r >= s.rows || !c || typeof c !== 'object' || typeof c.v !== 'string') continue;
    s.cells[k] = {
      v: c.v.slice(0, TEXT_MAX), ...(c.b === 1 ? { b: 1 } : {}), ...(c.a === 'l' || c.a === 'c' || c.a === 'r' ? { a: c.a } : {}), ...(FORMATS.includes(c.f) ? { f: c.f } : {}),
      ...(Number.isInteger(c.d) ? { d: whole(c.d, 0, 10, 2) } : {}), ...(Number.isInteger(c.bg) ? { bg: whole(c.bg, 1, FILLS, 1) } : {}),
    };
  }
  if (x.w && typeof x.w === 'object') for (let c = 0; c < s.cols; c++) if (Number.isFinite(x.w[c])) s.w[c] = whole(Math.round(x.w[c]), MIN_W, MAX_W, COL_W);
  return s;
}

/** The sheets on this device, the one changed last on top. */
export const listSheets = (): Promise<SheetInfo[]> => turn(async () => (await readList()).sort((a, b) => b.at - a.at));
export const loadSheet = (id: string): Promise<Sheet | undefined> => turn(() => secureGet<Sheet>(key(id)));
const put = (s: Sheet): Promise<void> => turn(async () => {
  await secureSet(key(s.id), s);
  await secureSet(LIST, [{ id: s.id, name: s.name, at: s.at }, ...(await readList()).filter((x) => x.id !== s.id)]);
});
const drop = (id: string): Promise<number> => turn(async () => {
  const list = await readList();
  await secureSet(LIST, list.filter((x) => x.id !== id));
  await secureDelete(key(id));
  return list.find((x) => x.id === id)?.at ?? 0;
});
/**
 * Sheets are the same on all of a person's devices (lib/tools/docs.ts): one that changed goes to the others, end-to-end
 * encrypted, up to SHEET_LIMIT; a larger one stays where it is.
 */
export const SHEET_LIMIT = 1_000_000, SHEETS_MAX = 300;
export const sheetDocs: DocSync = docSync<Sheet>({
  k: 'sheet', limit: SHEET_LIMIT, max: SHEETS_MAX, nameMax: NAME_MAX,
  list: () => turn(readList), load: loadSheet, put, drop: async (id) => { await drop(id); }, from: sheetFrom,
});
export const saveSheet = async (s: Sheet): Promise<void> => { await put(s); await sheetDocs.changed(s.id); };
export const deleteSheet = async (id: string): Promise<void> => { await sheetDocs.removed(id, await drop(id)); };
