// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The formulas of the spreadsheet: reading them, working them out, and moving their references when cells move.
 * Plain functions with no window and no storage; the sheet itself is in ./sheet.ts. A formula is only ever read by
 * the small parser below: nothing in a cell is run as code, and no function here can reach the network.
 */

export const MAX_COLS = 52;
export const MAX_ROWS = 2000;

/** What went wrong in a cell. `code` is shown in the cell, `ERROR_TEXT` says it in words. */
export class Err { constructor(readonly code: ErrCode) {} }
export type ErrCode = '#ERROR!' | '#NAME?' | '#REF!' | '#DIV/0!' | '#VALUE!' | '#NUM!' | '#CYCLE!';
export const ERROR_TEXT: Record<ErrCode, string> = {
  '#ERROR!': 'This formula is not complete or has a sign too many.',
  '#NAME?': 'There is no function with this name.',
  '#REF!': 'This formula uses a cell that is not there.',
  '#DIV/0!': 'This divides by zero or by an empty cell.',
  '#VALUE!': 'This formula needs a number, but got text.',
  '#NUM!': 'This has no result that can be shown as a number.',
  '#CYCLE!': 'This formula uses its own result.',
};
/** A calendar day, counted in days since 30 December 1899 as spreadsheets do. */
export class Day { constructor(readonly n: number) {} }
export type Val = number | string | boolean | null | Err | Day;

// ---------- names of cells ----------
/** 0 is A, 25 is Z, 26 is AA. */
export function colName(c: number): string { return c < 26 ? String.fromCharCode(65 + c) : colName(Math.floor(c / 26) - 1) + colName(c % 26); }
export function colIndex(s: string): number { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
export const cellName = (c: number, r: number): string => colName(c) + (r + 1);
export function cellAt(name: string): { c: number; r: number } | null {
  const m = /^([A-Z]{1,2})([1-9]\d{0,4})$/.exec(name);
  return m ? { c: colIndex(m[1]), r: Number(m[2]) - 1 } : null;
}

// ---------- days ----------
const DAY0 = Date.UTC(1899, 11, 30);
/** The day as a number, or null when there is no such day (31 February). */
export function dayNumber(y: number, m: number, d: number): number | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 9999 || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return Math.round((t.getTime() - DAY0) / 86_400_000);
}
export const dayDate = (n: number): Date => new Date(DAY0 + Math.floor(n) * 86_400_000);

// ---------- reading ----------
export interface Ref { c: number; r: number; /** `$` before the column or the row: it stays when the formula is copied. */ fc: boolean; fr: boolean }
type Tok = { t: 'num'; v: number; at: number; to: number } | { t: 'str'; v: string; at: number; to: number } | { t: 'ref'; a: Ref; at: number; to: number }
  | { t: 'range'; a: Ref; b: Ref; at: number; to: number } | { t: 'cols'; a: Ref; b: Ref; at: number; to: number } | { t: 'name'; v: string; at: number; to: number } | { t: 'op'; v: string; at: number; to: number };

// Letters of other keyboards that look the same as Latin ones: "А1" typed on such a keyboard means A1.
const TWINS: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', І: 'I', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X', Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' };
const SIGNS: Record<string, string> = { '×': '*', '·': '*', '÷': '/', '−': '-', '–': '-', '≤': '<=', '≥': '>=', '≠': '<>' };

const REF = /(\$?)([A-Z]{1,2})(\$?)([1-9]\d{0,4})(?![A-Z0-9_])/y;
const COLS = /(\$?)([A-Z]{1,2})\s*:\s*(\$?)([A-Z]{1,2})(?![A-Z0-9_$])/y;

/** The parts of a formula (without its first `=`), each with its place in the text. Throws an Err. */
function tokens(src: string): Tok[] {
  const s = [...src].map((ch) => { const u = ch.toUpperCase(); return u.length === ch.length ? u : ch; }).join('');
  const twin = s.replace(/[^\x00-\x7f]/g, (ch) => TWINS[ch] ?? ch);
  // With `;` between the arguments, a comma is always a decimal comma, as in many countries.
  const semi = twin.replace(/"[^"]*"/g, '').includes(';');
  const out: Tok[] = [], open: boolean[] = [];
  const refAt = (i: number): { a: Ref; to: number } | null => {
    REF.lastIndex = i;
    const m = REF.exec(twin);
    return m ? { a: { c: colIndex(m[2]), r: Number(m[4]) - 1, fc: !!m[1], fr: !!m[3] }, to: REF.lastIndex } : null;
  };
  let i = 0;
  while (i < twin.length) {
    const ch = twin[i], at = i;
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"') {
      let v = ''; i++;
      for (;;) {
        if (i >= src.length) throw new Err('#ERROR!');
        if (src[i] === '"') { if (src[i + 1] === '"') { v += '"'; i += 2; continue; } i++; break; }
        v += src[i++];
      }
      out.push({ t: 'str', v, at, to: i }); continue;
    }
    if (/[0-9.]/.test(ch)) {
      const comma = semi || !open[open.length - 1];
      const re = comma ? /(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:E[+-]?\d+)?/y : /(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?/y;
      re.lastIndex = i;
      const m = re.exec(twin);
      if (!m) throw new Err('#ERROR!');
      i = re.lastIndex;
      out.push({ t: 'num', v: Number(m[0].replace(',', '.')), at, to: i }); continue;
    }
    if (/[A-Z$_]/.test(ch) || /\p{L}/u.test(ch)) {
      const a = refAt(i);
      if (a) {
        const gap = /\s*:\s*/y; gap.lastIndex = a.to;
        const b = gap.exec(twin) ? refAt(gap.lastIndex) : null;
        if (b) { i = b.to; out.push({ t: 'range', a: a.a, b: b.a, at, to: i }); } else { i = a.to; out.push({ t: 'ref', a: a.a, at, to: i }); }
        continue;
      }
      COLS.lastIndex = i;
      const m = COLS.exec(twin);
      if (m) { i = COLS.lastIndex; out.push({ t: 'cols', a: { c: colIndex(m[2]), r: 0, fc: !!m[1], fr: true }, b: { c: colIndex(m[4]), r: MAX_ROWS - 1, fc: !!m[3], fr: true }, at, to: i }); continue; }
      const w = /[\p{L}_$][\p{L}\d_.]*/uy; w.lastIndex = i;
      const n = w.exec(twin)!;
      i = w.lastIndex;
      out.push({ t: 'name', v: n[0], at, to: i }); continue;
    }
    if (ch === '#') { const m = /^#(REF!|DIV\/0!|VALUE!|NAME\?|NUM!|CYCLE!|ERROR!)/.exec(twin.slice(i)); if (m) { i += m[0].length; out.push({ t: 'op', v: m[0], at, to: i }); continue; } throw new Err('#ERROR!'); }
    const two = twin.slice(i, i + 2);
    let op = SIGNS[ch] ?? (two === '<=' || two === '>=' || two === '<>' ? two : ch);
    if (!'+-*/^&=<>()%,;<=>=<>'.includes(op)) throw new Err('#ERROR!');
    i += SIGNS[ch] ? 1 : op.length;
    if (op === '(') { const p = out[out.length - 1]; open.push(p?.t === 'name' && p.to <= at); }
    if (op === ')') open.pop();
    if (op === ';') op = ',';
    out.push({ t: 'op', v: op, at, to: i });
  }
  return out;
}

type Node = { k: 'val'; v: Val } | { k: 'ref'; a: Ref } | { k: 'range'; c1: number; r1: number; c2: number; r2: number } | { k: 'neg' | 'pct'; x: Node } | { k: 'bin'; op: string; x: Node; y: Node } | { k: 'fn'; name: string; args: Node[] };

const LEVEL: string[][] = [['=', '<', '>', '<=', '>=', '<>'], ['&'], ['+', '-'], ['*', '/'], ['^']];

function parse(src: string): Node {
  const ts = tokens(src);
  let i = 0, deep = 0;
  const isOp = (v: string) => { const t = ts[i]; return t?.t === 'op' && t.v === v; };
  const level = (l: number): Node => {
    if (l === LEVEL.length) return unary();
    let x = level(l + 1);
    for (;;) {
      const t = ts[i];
      if (t?.t !== 'op' || !LEVEL[l].includes(t.v)) return x;
      i++;
      x = { k: 'bin', op: t.v, x, y: level(l + 1) };
    }
  };
  const expr = (): Node => { if (++deep > 60) throw new Err('#ERROR!'); const n = level(0); deep--; return n; };
  const unary = (): Node => {
    let minus = false;
    for (;;) { if (isOp('-')) { minus = !minus; i++; } else if (isOp('+')) i++; else break; }
    let x = atom();
    while (isOp('%')) { i++; x = { k: 'pct', x }; }
    return minus ? { k: 'neg', x } : x;
  };
  const inside = (a: Ref) => a.c < MAX_COLS && a.r < MAX_ROWS;
  const atom = (): Node => {
    const t = ts[i++];
    if (!t) throw new Err('#ERROR!');
    if (t.t === 'num' || t.t === 'str') return { k: 'val', v: t.v };
    if (t.t === 'ref') return inside(t.a) ? { k: 'ref', a: t.a } : { k: 'val', v: new Err('#REF!') };
    if (t.t === 'range' || t.t === 'cols') return inside(t.a) && inside(t.b) ? { k: 'range', c1: Math.min(t.a.c, t.b.c), c2: Math.max(t.a.c, t.b.c), r1: Math.min(t.a.r, t.b.r), r2: Math.max(t.a.r, t.b.r) } : { k: 'val', v: new Err('#REF!') };
    if (t.t === 'name') {
      if (!isOp('(')) { if (t.v === 'TRUE' || t.v === 'FALSE') return { k: 'val', v: t.v === 'TRUE' }; throw new Err('#NAME?'); }
      i++;
      const args: Node[] = [];
      if (isOp(')')) { i++; return { k: 'fn', name: t.v, args }; }
      for (;;) {
        args.push(isOp(',') || isOp(')') ? { k: 'val', v: null } : expr());
        if (isOp(',')) { i++; continue; }
        if (isOp(')')) { i++; break; }
        // The last brackets may be left open, as people do when they type quickly.
        if (i >= ts.length) break;
        throw new Err('#ERROR!');
      }
      return { k: 'fn', name: t.v, args };
    }
    if (t.v === '(') { const x = expr(); if (isOp(')')) i++; else if (i < ts.length) throw new Err('#ERROR!'); return x; }
    if (t.v[0] === '#') return { k: 'val', v: new Err(t.v as ErrCode) };
    throw new Err('#ERROR!');
  };
  const n = expr();
  if (i < ts.length) throw new Err('#ERROR!');
  return n;
}

const cache = new Map<string, Node | Err>();
function parsed(src: string): Node | Err {
  let n = cache.get(src);
  if (n === undefined) {
    try { n = parse(src); } catch (e) { n = e instanceof Err ? e : new Err('#ERROR!'); }
    if (cache.size > 5000) cache.clear();
    cache.set(src, n);
  }
  return n;
}

// ---------- working out ----------
const num = (v: Val): number | Err => {
  if (typeof v === 'number') return v;
  if (v === null) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Err) return v;
  if (v instanceof Day) return v.n;
  const t = v.trim();
  return t && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : new Err('#VALUE!');
};
const str = (v: Val): string => (v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v instanceof Day ? dayDate(v.n).toISOString().slice(0, 10) : v instanceof Err ? v.code : typeof v === 'number' ? String(tidy(v)) : v);
/** Takes the dust off a sum of decimals: 0.1 + 0.2 is 0.3. */
export const tidy = (n: number): number => (Number.isInteger(n) ? n : Number(n.toPrecision(14)));
const sure = (n: number): Val => (Number.isFinite(n) ? n : new Err('#NUM!'));

function compare(a: Val, b: Val): number {
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  const x = a instanceof Day ? a.n : a, y = b instanceof Day ? b.n : b;
  const kind = (v: unknown) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  if (kind(x) !== kind(y)) return kind(x) - kind(y);
  if (typeof x === 'number') { const p = tidy(x), q = tidy(y as number); return p < q ? -1 : p > q ? 1 : 0; }
  const s = String(x).toLowerCase(), t = String(y).toLowerCase();
  return s < t ? -1 : s > t ? 1 : 0;
}
const holds = (op: string, d: number) => (op === '=' ? d === 0 : op === '<>' ? d !== 0 : op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0);

function binary(op: string, a: Val, b: Val): Val {
  if (a instanceof Err) return a;
  if (b instanceof Err) return b;
  if (op === '&') return str(a) + str(b);
  if (LEVEL[0].includes(op)) return holds(op, compare(a, b));
  const x = num(a), y = num(b);
  if (x instanceof Err) return x;
  if (y instanceof Err) return y;
  switch (op) {
    case '+': { const n = x + y; return (a instanceof Day) !== (b instanceof Day) ? new Day(n) : sure(n); }
    case '-': { const n = x - y; return a instanceof Day && !(b instanceof Day) ? new Day(n) : sure(n); }
    case '*': return sure(x * y);
    case '/': return y === 0 ? new Err('#DIV/0!') : sure(x / y);
    default: return sure(x ** y);
  }
}

/** One argument of a function: a single value, or the values of a block of cells row by row. */
type Arg = { one: Val } | { many: Val[]; cols: number };
const first = (a: Arg | undefined): Val => (!a ? null : 'one' in a ? a.one : a.many.length === 1 ? a.many[0] : new Err('#VALUE!'));

/** The numbers among the arguments. In a block of cells text and empty cells are passed over; a single text is an error. */
function numbers(args: Arg[]): { ns: number[]; days: boolean } | Err {
  const ns: number[] = [];
  let days = true;
  for (const a of args) {
    if ('one' in a) { if (a.one === null) continue; const n = num(a.one); if (n instanceof Err) return n; ns.push(n); if (!(a.one instanceof Day)) days = false; continue; }
    for (const v of a.many) { if (v instanceof Err) return v; if (typeof v === 'number') { ns.push(v); days = false; } else if (v instanceof Day) ns.push(v.n); }
  }
  return { ns, days: days && ns.length > 0 };
}
const over = (args: Arg[], f: (ns: number[]) => Val, keepDays = false): Val => { const n = numbers(args); if (n instanceof Err) return n; const v = f(n.ns); return keepDays && n.days && typeof v === 'number' ? new Day(v) : v; };
/** A function of plain numbers. */
const plain = (args: Arg[], least: number, f: (...n: number[]) => Val): Val => {
  if (args.length < least) return new Err('#ERROR!');
  const ns: number[] = [];
  for (const a of args) { const n = num(first(a)); if (n instanceof Err) return n; ns.push(n); }
  return f(...ns);
};
const all = (args: Arg[]): Val[] => args.flatMap((a) => ('one' in a ? [a.one] : a.many));
const round = (n: number, d = 0, how: (x: number) => number = Math.round): Val => {
  const p = 10 ** Math.max(-15, Math.min(15, Math.trunc(d)));
  return sure((Math.sign(n) * how(tidy(Math.abs(n) * p))) / p);
};
/** Does a value meet a condition such as ">10", "<>x" or plain "milk"? */
function meets(v: Val, cond: Val): boolean {
  if (v instanceof Err) return false;
  let op = '=', want: Val = cond;
  if (typeof cond === 'string') {
    const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(cond)!;
    op = m[1] ?? '=';
    const n = num(m[2]);
    want = m[2] !== '' && !(n instanceof Err) ? n : m[2];
  }
  if (want instanceof Err) return false;
  if (v === null) return op === '<>' ? want !== '' : op === '=' && want === '';
  if (typeof (v instanceof Day ? v.n : v) !== typeof (want instanceof Day ? want.n : want)) return op === '<>';
  return holds(op, compare(v, want));
}
/** Text functions: an error passes through. */
const text = (args: Arg[], f: (s: string, n: number | null) => Val): Val => {
  const a = first(args[0]); if (a instanceof Err) return a;
  if (args.length < 2) return f(str(a), null);
  const n = num(first(args[1])); return n instanceof Err ? n : f(str(a), n);
};
const day = (args: Arg[], f: (d: Date) => number): Val => { const n = num(first(args[0])); return n instanceof Err ? n : n < 1 ? new Err('#NUM!') : f(dayDate(n)); };

const FN: Record<string, (a: Arg[]) => Val> = {
  SUM: (a) => over(a, (n) => sure(n.reduce((x, y) => x + y, 0))),
  AVERAGE: (a) => over(a, (n) => (n.length ? sure(n.reduce((x, y) => x + y, 0) / n.length) : new Err('#DIV/0!')), true),
  MIN: (a) => over(a, (n) => n.reduce((x, y) => Math.min(x, y), n.length ? n[0] : 0), true),
  MAX: (a) => over(a, (n) => n.reduce((x, y) => Math.max(x, y), n.length ? n[0] : 0), true),
  MEDIAN: (a) => over(a, (n) => { if (!n.length) return new Err('#NUM!'); const s = [...n].sort((x, y) => x - y), h = s.length >> 1; return s.length & 1 ? s[h] : (s[h - 1] + s[h]) / 2; }, true),
  PRODUCT: (a) => over(a, (n) => (n.length ? sure(n.reduce((x, y) => x * y, 1)) : 0)),
  COUNT: (a) => all(a).filter((v) => typeof v === 'number' || v instanceof Day).length,
  COUNTA: (a) => all(a).filter((v) => v !== null).length,
  COUNTIF: (a) => (a.length < 2 ? new Err('#ERROR!') : all([a[0]]).filter((v) => meets(v, first(a[1]))).length),
  SUMIF: (a) => {
    if (a.length < 2) return new Err('#ERROR!');
    const test = all([a[0]]), from = a[2] ? all([a[2]]) : test, cond = first(a[1]);
    let n = 0;
    for (let i = 0; i < test.length; i++) if (meets(test[i], cond)) { const v = from[i]; if (v instanceof Err) return v; if (typeof v === 'number') n += v; }
    return sure(n);
  },
  ROUND: (a) => plain(a, 1, (n, d) => round(n, d)),
  ROUNDUP: (a) => plain(a, 1, (n, d) => round(n, d, Math.ceil)),
  ROUNDDOWN: (a) => plain(a, 1, (n, d) => round(n, d, Math.floor)),
  ABS: (a) => plain(a, 1, (n) => Math.abs(n)),
  INT: (a) => plain(a, 1, (n) => Math.floor(n)),
  MOD: (a) => plain(a, 2, (n, m) => (m === 0 ? new Err('#DIV/0!') : sure(tidy(n - m * Math.floor(n / m))))),
  POWER: (a) => plain(a, 2, (n, p) => sure(n ** p)),
  SQRT: (a) => plain(a, 1, (n) => sure(Math.sqrt(n))),
  PI: () => Math.PI,
  AND: (a) => logic(a, (v) => v.every(Boolean)),
  OR: (a) => logic(a, (v) => v.some(Boolean)),
  NOT: (a) => logic(a, (v) => !v[0]),
  CONCAT: (a) => { const v = all(a); return v.find((x) => x instanceof Err) ?? v.map(str).join(''); },
  LEN: (a) => text(a, (s) => s.length),
  UPPER: (a) => text(a, (s) => s.toUpperCase()),
  LOWER: (a) => text(a, (s) => s.toLowerCase()),
  TRIM: (a) => text(a, (s) => s.trim().replace(/\s+/g, ' ')),
  LEFT: (a) => text(a, (s, n) => s.slice(0, Math.max(0, n ?? 1))),
  RIGHT: (a) => text(a, (s, n) => ((n ?? 1) > 0 ? s.slice(-(n ?? 1)) : '')),
  TODAY: () => { const d = new Date(); return new Day(dayNumber(d.getFullYear(), d.getMonth() + 1, d.getDate())!); },
  DATE: (a) => plain(a, 3, (y, m, d) => { const n = dayNumber(y, m, d); return n === null ? new Err('#NUM!') : new Day(n); }),
  YEAR: (a) => day(a, (d) => d.getUTCFullYear()),
  MONTH: (a) => day(a, (d) => d.getUTCMonth() + 1),
  DAY: (a) => day(a, (d) => d.getUTCDate()),
};
function logic(args: Arg[], f: (v: boolean[]) => boolean): Val {
  const out: boolean[] = [];
  for (const v of all(args)) { if (v instanceof Err) return v; if (v === null || typeof v === 'string') { if (typeof v === 'string') return new Err('#VALUE!'); continue; } out.push(v instanceof Day ? true : !!v); }
  return out.length || !args.length ? f(out) : f([false]);
}
/** Every function there is, for the help text. IF and IFERROR only work out the part they need. */
export const FUNCTIONS = [...Object.keys(FN), 'IF', 'IFERROR'].sort();

/** The value of a formula (without its `=`). `get` gives the value of another cell. */
export function evaluate(src: string, get: (c: number, r: number) => Val): Val {
  const root = parsed(src);
  if (root instanceof Err) return root;
  const arg = (n: Node): Arg => {
    if (n.k !== 'range') return { one: run(n) };
    const many: Val[] = [];
    for (let r = n.r1; r <= n.r2; r++) for (let c = n.c1; c <= n.c2; c++) many.push(get(c, r));
    return { many, cols: n.c2 - n.c1 + 1 };
  };
  const run = (n: Node): Val => {
    switch (n.k) {
      case 'val': return n.v;
      case 'ref': return get(n.a.c, n.a.r);
      case 'range': return n.c1 === n.c2 && n.r1 === n.r2 ? get(n.c1, n.r1) : new Err('#VALUE!');
      case 'neg': { const v = num(run(n.x)); return v instanceof Err ? v : -v; }
      case 'pct': { const v = num(run(n.x)); return v instanceof Err ? v : v / 100; }
      case 'bin': return binary(n.op, run(n.x), run(n.y));
      case 'fn': {
        if (n.name === 'IF') {
          if (n.args.length < 2) return new Err('#ERROR!');
          const c = run(n.args[0]);
          if (c instanceof Err) return c;
          if (typeof c === 'string') return new Err('#VALUE!');
          return (c instanceof Day ? c.n : c) ? run(n.args[1]) : n.args[2] ? run(n.args[2]) : false;
        }
        if (n.name === 'IFERROR') { if (!n.args.length) return new Err('#ERROR!'); const v = run(n.args[0]); return v instanceof Err ? (n.args[1] ? run(n.args[1]) : '') : v; }
        const f = Object.hasOwn(FN, n.name) ? FN[n.name] : undefined;
        return f ? f(n.args.map(arg)) : new Err('#NAME?');
      }
    }
  };
  const v = run(root);
  return v === null ? 0 : v;
}

/** The blocks of cells a formula reads. */
export function reads(src: string): { c1: number; r1: number; c2: number; r2: number }[] {
  const out: { c1: number; r1: number; c2: number; r2: number }[] = [];
  const walk = (n: Node) => {
    if (n.k === 'ref') out.push({ c1: n.a.c, c2: n.a.c, r1: n.a.r, r2: n.a.r });
    else if (n.k === 'range') out.push(n);
    else if (n.k === 'bin') { walk(n.x); walk(n.y); } else if (n.k === 'fn') n.args.forEach(walk); else if (n.k !== 'val') walk(n.x);
  };
  const n = parsed(src);
  if (!(n instanceof Err)) walk(n);
  return out;
}

// ---------- moving references ----------
const write = (a: Ref): string => `${a.fc ? '$' : ''}${colName(a.c)}${a.fr ? '$' : ''}${a.r + 1}`;
type Move = (a: Ref, b: Ref, whole: boolean) => [Ref, Ref] | null;

/** Writes a formula again with its references moved; one that points nowhere any more becomes #REF!. */
function moved(src: string, f: Move): string {
  let ts: Tok[];
  try { ts = tokens(src); } catch { return src; }
  let out = '', at = 0;
  for (const t of ts) {
    if (t.t !== 'ref' && t.t !== 'range' && t.t !== 'cols') continue;
    const p = f(t.a, t.t === 'ref' ? t.a : t.b, t.t === 'cols');
    const old = src.slice(t.at, t.to);
    let now = '#REF!';
    if (p) now = t.t === 'ref' ? write(p[0]) : t.t === 'range' ? `${write(p[0])}:${write(p[1])}` : `${p[0].fc ? '$' : ''}${colName(p[0].c)}:${p[1].fc ? '$' : ''}${colName(p[1].c)}`;
    out += src.slice(at, t.at) + (now === old.toUpperCase() ? old : now);
    at = t.to;
  }
  return out + src.slice(at);
}

/** A formula copied to a cell `dc` to the right and `dr` down: references without `$` move along. */
export function shifted(src: string, dc: number, dr: number): string {
  const one = (a: Ref, whole: boolean): Ref => ({ ...a, c: a.fc ? a.c : a.c + dc, r: a.fr || whole ? a.r : a.r + dr });
  const ok = (a: Ref) => a.c >= 0 && a.r >= 0 && a.c < MAX_COLS && a.r < MAX_ROWS;
  return moved(src, (a, b, whole) => { const x = one(a, whole), y = one(b, whole); return ok(x) && ok(y) ? [x, y] : null; });
}

/** A formula after `n` rows or columns were put in before `at` (n > 0) or taken out from `at` on (n < 0). */
export function restructured(src: string, axis: 'c' | 'r', at: number, n: number): string {
  return moved(src, (a, b, whole) => {
    if (whole && axis === 'r') return [a, b];
    // The two corners in order, so that "first" and "last" mean what they say.
    const [lo, hi] = a[axis] <= b[axis] ? [a, b] : [b, a];
    let x = lo[axis], y = hi[axis];
    if (n > 0) { if (x >= at) x += n; if (y >= at) y += n; } else {
      const end = at - n;
      x = x >= end ? x + n : x >= at ? at : x;
      y = y >= end ? y + n : y >= at ? at - 1 : y;
      if (x > y) return null;
    }
    if (y >= (axis === 'c' ? MAX_COLS : MAX_ROWS)) return null;
    const p = { ...lo, [axis]: x }, q = { ...hi, [axis]: y };
    return lo === a ? [p, q] : [q, p];
  });
}
