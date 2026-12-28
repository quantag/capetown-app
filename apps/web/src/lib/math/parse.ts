// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Reads a line as people write mathematics: 2x^2 - 3x + 1 = 0, sin(2 pi t), [1 2; 3 4], f(x) = x^2. The result is a
 * tree of what was written; ./run.ts gives it its meaning. Nothing here is run as a program.
 */
import { MathError } from './expr';

export type Ast =
  | { k: 'num'; text: string }
  | { k: 'name'; name: string }
  | { k: 'call'; name: string; args: Ast[] }
  | { k: 'op'; op: '+' | '-' | '*' | '/' | '^' | '\\'; l: Ast; r: Ast }
  | { k: 'neg'; x: Ast }
  | { k: 'post'; op: '!' | "'"; x: Ast }
  | { k: 'eq'; l: Ast; r: Ast }
  | { k: 'mat'; rows: Ast[][] }
  | { k: 'abs'; x: Ast };

interface Tok { t: 'num' | 'name' | 'op' | 'end'; v: string; at: number; /** A blank stands before it, after it. */ before: boolean; after: boolean }

const SIGNS: Record<string, string> = { '×': '*', '·': '*', '⋅': '*', '∙': '*', '÷': '/', '−': '-', '–': '-', '—': '-', 'π': 'pi', '∞': 'inf', '√': 'sqrt', '∛': 'cbrt', '²': '^2', '³': '^3', '⁴': '^4', '¹': '^1', '⁰': '^0', '½': '(1/2)', '¼': '(1/4)', '¾': '(3/4)', '≠': '!=', '：': ':', '（': '(', '）': ')', '，': ',', '’': "'", '‘': "'", '′': "'", '**': '^' };
export const MAX_LINE = 2000;

function tokens(src: string): Tok[] {
  if (src.length > MAX_LINE) throw new MathError(`A line can have ${MAX_LINE} characters at most.`);
  let s = src.replace(/\*\*/g, '^');
  s = s.replace(/[×·⋅∙÷−–—π∞√∛²³⁴¹⁰½¼¾（），’‘′]/g, (c) => { const r = SIGNS[c]; return /^[a-z]/.test(r) ? ` ${r} ` : r; });
  const out: Tok[] = [];
  let i = 0;
  const blank = (c: string | undefined) => c === undefined || /\s/.test(c);
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const at = i, before = i === 0 || blank(s[i - 1]);
    let t: Tok['t'], v: string;
    const m = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s.slice(i));
    if (m) { t = 'num'; v = m[0]; }
    else if (/[A-Za-z_\u0370-\u03ff]/.test(c)) { t = 'name'; v = /^[A-Za-z_\u0370-\u03ff][A-Za-z_0-9\u0370-\u03ff]*/.exec(s.slice(i))![0]; }
    else if ('+-*/^()[],;=!\'|\\'.includes(c)) { t = 'op'; v = c; }
    else throw new MathError(`The sign ${c} is not known here.`);
    i += v.length;
    out.push({ t, v, at, before, after: blank(s[i]) });
  }
  out.push({ t: 'end', v: '', at: s.length, before: true, after: true });
  return out;
}

/** Names of functions that take what follows without brackets when written with the root sign. */
const BARE = new Set(['sqrt', 'cbrt']);

export function parse(src: string, isFunction: (name: string) => boolean): Ast {
  const toks = tokens(src);
  let p = 0, depth = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const is = (v: string) => peek().t === 'op' && peek().v === v;
  const expect = (v: string) => { if (!is(v)) throw new MathError(peek().t === 'end' ? `A ${v} is missing at the end.` : `A ${v} was expected before "${peek().v}".`); p++; };
  const starts = (t: Tok) => t.t === 'num' || t.t === 'name' || (t.t === 'op' && (t.v === '(' || t.v === '['));

  // Inside a matrix a blank parts two places: [1 -2] has two, [1 - 2] and [1-2] have one.
  const breaks = (inMat: boolean) => { const t = peek(); return inMat && t.before && (starts(t) || (t.t === 'op' && (t.v === '+' || t.v === '-') && !t.after)); };

  function statement(inMat = false): Ast {
    const l = sum(inMat);
    if (is('=')) { p++; if (is('=')) p++; return { k: 'eq', l, r: sum(inMat) }; }
    return l;
  }
  function sum(inMat: boolean): Ast {
    let l = product(inMat);
    while ((is('+') || is('-')) && !breaks(inMat)) { const op = next().v as '+' | '-'; l = { k: 'op', op, l, r: product(inMat) }; }
    return l;
  }
  function product(inMat: boolean): Ast {
    let l = unary(inMat);
    for (;;) {
      if (is('*') || is('/') || is('\\')) { const op = next().v as '*' | '/' | '\\'; l = { k: 'op', op, l, r: unary(inMat) }; }
      // Written side by side: 2x, 3(x + 1), x y.
      else if (starts(peek()) && !breaks(inMat)) l = { k: 'op', op: '*', l, r: power(inMat) };
      else return l;
    }
  }
  function unary(inMat: boolean): Ast {
    if (is('-')) { p++; return { k: 'neg', x: unary(inMat) }; }
    if (is('+')) { p++; return unary(inMat); }
    return power(inMat);
  }
  function power(inMat: boolean): Ast {
    const b = postfix(inMat);
    if (is('^')) { p++; return { k: 'op', op: '^', l: b, r: unary(inMat) }; }
    return b;
  }
  function postfix(inMat: boolean): Ast {
    let x = primary(inMat);
    while (is('!') || is("'")) x = { k: 'post', op: next().v as '!' | "'", x };
    return x;
  }
  function args(): Ast[] {
    const out: Ast[] = [];
    depth++;
    if (!is(')')) do out.push(statement()); while (is(',') && p++ >= 0);
    expect(')');
    depth--;
    return out;
  }
  function primary(inMat: boolean): Ast {
    const t = next();
    if (depth > 200) throw new MathError('Too many brackets inside each other.');
    if (t.t === 'num') return { k: 'num', text: t.v };
    if (t.t === 'name') {
      if (is('(') && isFunction(t.v) && !(inMat && peek().before)) { p++; return { k: 'call', name: t.v, args: args() }; }
      // "sin x" and "√2": a function takes what stands right after it.
      if ((BARE.has(t.v) || isFunction(t.v)) && starts(peek()) && !is('[') && !breaks(inMat)) return { k: 'call', name: t.v, args: [power(inMat)] };
      return { k: 'name', name: t.v };
    }
    if (t.t === 'op' && t.v === '(') { depth++; const x = statement(); expect(')'); depth--; return x; }
    if (t.t === 'op' && t.v === '|') { depth++; const x = sum(false); expect('|'); depth--; return { k: 'abs', x }; }
    if (t.t === 'op' && t.v === '[') {
      const rows: Ast[][] = [[]];
      depth++;
      while (!is(']')) {
        if (peek().t === 'end') throw new MathError('A ] is missing at the end.');
        if (is(';')) { p++; rows.push([]); continue; }
        if (is(',')) { p++; continue; }
        rows[rows.length - 1].push(statement(true));
      }
      p++; depth--;
      return { k: 'mat', rows: rows.filter((r) => r.length) };
    }
    if (t.t === 'end') throw new MathError('The line ends too early.');
    throw new MathError(`"${t.v}" stands where a number or a name was expected.`);
  }

  const out = statement();
  if (peek().t !== 'end') throw new MathError(is(')') ? 'There is a ) too many.' : `"${peek().v}" stands where the line should end or go on with a sign.`);
  return out;
}

/** "f(x, y) = …" at the start of a line: the name, its unknowns and the rest. */
export function definition(src: string): { name: string; params: string[]; body: string } | null {
  const m = /^\s*([A-Za-z_][A-Za-z_0-9]*)\s*\(\s*([A-Za-z_][A-Za-z_0-9]*(?:\s*,\s*[A-Za-z_][A-Za-z_0-9]*)*)\s*\)\s*:?=(?!=)(.*)$/s.exec(src);
  return m ? { name: m[1], params: m[2].split(',').map((s) => s.trim()), body: m[3] } : null;
}
