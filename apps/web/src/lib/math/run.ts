// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * A worksheet of the Math tool: lines are run one after the other, as in a small MATLAB. A line is an expression, an
 * equation (which is solved), a value given a name (a = 3), a function of one's own (f(x) = x^2) or a command like
 * diff, int, solve, plot. Names keep their values for the lines below.
 */
import { CONSTANTS, E, EU, FUNCTIONS, IM, INF, MathError, Mat, ONE, PI, TWO, ZERO, add, constant, decimal, det, div, exact, flt, fn, has, hasFloat, identity, inverse, isInt, isNum, isNumeric, isZero, mat, mul, neg, num, pow, reduce, reIm, same, sqrt, startWork, sub, subs, sym, toReal, transpose, unknowns } from './expr';
import { expand, factor, normal, numden, primes, simplify } from './algebra';
import { area, diff, integrate, limit, series, taylor } from './calc';
import { Ast, definition, parse } from './parse';
import { solve, solveSystem } from './solve';
import { text } from './show';

export interface Curve { e: E; label: string }
export interface Graph { curves: Curve[]; x: string; lo: number; hi: number }
export type Out =
  | { k: 'value'; e: E; /** "a =" in front. */ name?: string; /** The same as a decimal number, where that says more. */ about?: E; /** Found with decimal numbers. */ approx?: boolean; note?: string; /** It has one unknown and can be drawn. */ draw?: string }
  | { k: 'roots'; x: string; roots: E[]; about: (E | null)[]; approx: boolean; all?: boolean; note?: string; draw?: string }
  | { k: 'system'; vars: string[]; sets: E[][]; approx: boolean }
  | { k: 'graph'; graph: Graph }
  | { k: 'factors'; n: bigint; parts: [bigint, number][] }
  | { k: 'text'; text: string }
  | { k: 'help' }
  | { k: 'error'; text: string };

/** Other spellings people use for the same function. */
const ALIAS: Record<string, string> = { log: 'ln', lg: 'log10', arcsin: 'asin', arccos: 'acos', arctan: 'atan', arctg: 'atan', tg: 'tan', sh: 'sinh', ch: 'cosh', th: 'tanh', sgn: 'sign', nchoosek: 'binomial' };
const MADE = ['sqrt', 'cbrt', 'exp', 'root', 'nthroot', 'sec', 'csc', 'cot', 'ctg', 'logb'];
const COMMANDS = ['solve', 'nsolve', 'roots', 'diff', 'derivative', 'int', 'integrate', 'limit', 'taylor', 'sum', 'prod', 'product', 'expand', 'factor', 'simplify', 'subs', 'N', 'float', 'double', 'vpa', 'numeric', 'exact', 'plot', 'graph',
  'det', 'inv', 'transpose', 'rref', 'rank', 'trace', 'eye', 'zeros', 'ones', 'eig', 'dot', 'cross', 'norm', 'numer', 'denom'];
const RESERVED = new Set([...CONSTANTS, 'ans', 'deg', 'clear', 'help', 'vars', 'who', ...COMMANDS, ...MADE, ...Object.keys(FUNCTIONS), ...Object.keys(ALIAS)]);
export const MAX_NAMES = 200;

const nameOf = (a: Ast | undefined): string | null => (a && a.k === 'name' && !CONSTANTS.has(a.name) ? a.name : null);

export class Session {
  vars = new Map<string, E>();
  fns = new Map<string, { params: string[]; body: Ast; src: string }>();
  private depth = 0;

  private isFunction = (name: string): boolean => this.fns.has(name) || name in FUNCTIONS || name in ALIAS || MADE.includes(name) || COMMANDS.includes(name) || this.vars.get(name)?.t === 'm';
  /** What stands in the workspace, for the list above the lines. */
  names(): { name: string; text: string }[] {
    return [...[...this.vars].filter(([n]) => n !== 'ans').map(([name, e]) => ({ name, text: e.t === 'm' ? `${e.rows.length}×${e.rows[0].length} matrix` : text(e) })), ...[...this.fns].map(([name, f]) => ({ name: `${name}(${f.params.join(', ')})`, text: f.src.trim() }))];
  }

  /** Runs one line. It never throws: what goes wrong is an answer too. */
  run(src: string): Out {
    startWork();
    this.depth = 0;
    try { return this.line(src.replace(/;\s*$/, '').trim()); } catch (e) {
      if (e instanceof MathError) return { k: 'error', text: e.message };
      if (e instanceof RangeError) return { k: 'error', text: 'This is too large to work out here.' };
      console.warn('math', e);
      return { k: 'error', text: 'This could not be worked out.' };
    }
  }
  private line(src: string): Out {
    if (!src || /^[%#]/.test(src)) return { k: 'text', text: '' };
    const word = /^(clear|help|vars|who|clc)\b\s*(.*)$/.exec(src);
    if (word && !/^[=(^+*/-]/.test(word[2])) {
      if (word[1] === 'help') return { k: 'help' };
      if (word[1] === 'clc') return { k: 'text', text: '' };
      if (word[1] === 'clear') {
        const which = word[2].split(/[\s,]+/).filter(Boolean);
        if (!which.length || which[0] === 'all') { this.vars.clear(); this.fns.clear(); return { k: 'text', text: 'All names are free again.' }; }
        const had = which.filter((n) => this.vars.delete(n) || this.fns.delete(n));
        return { k: 'text', text: had.length ? `${had.join(', ')} ${had.length > 1 ? 'are' : 'is'} free again.` : `There is no ${which.join(', ')} to clear.` };
      }
      const list = this.names();
      return { k: 'text', text: list.length ? list.map((n) => `${n.name} = ${n.text}`).join('\n') : 'No names have a value yet.' };
    }
    const def = definition(src);
    // f(x) = 0 for an f that is there already is an equation to solve, not a new f.
    const asks = def && this.fns.has(def.name) && !def.params.some((p) => new RegExp(`(^|[^A-Za-z_0-9])${p}([^A-Za-z_0-9]|$)`).test(def.body));
    if (def && !asks && !this.isBuiltin(def.name) && !(this.vars.get(def.name)?.t === 'm')) {
      if (new Set(def.params).size !== def.params.length) throw new MathError('The unknowns of a function need different names.');
      this.room(def.name);
      const names = new Set([...this.fns.keys(), def.name]), body = parse(def.body, (n) => names.has(n) || this.isFunction(n));
      const had = this.fns.get(def.name);
      this.fns.set(def.name, { params: def.params, body, src: def.body });
      this.vars.delete(def.name);
      // Run once with its own unknowns, to say now what is wrong with it and to show it tidy.
      try { const e = this.call(def.name, def.params.map((p) => sym(p))); return { k: 'value', name: `${def.name}(${def.params.join(', ')})`, e, ...(def.params.length === 1 && this.drawable(e, def.params[0]) ? { draw: `${def.name}(${def.params[0]})` } : {}) }; }
      catch (e) { if (had) this.fns.set(def.name, had); else this.fns.delete(def.name); throw e; }
    }
    const ast = parse(src, this.isFunction);
    if (ast.k === 'eq' && ast.l.k === 'name') {
      const name = ast.l.name;
      if (RESERVED.has(name)) throw new MathError(`${name} has a meaning of its own here and cannot be given a value.`);
      this.room(name);
      const e = this.tidy(this.ev(ast.r, new Map()));
      if (e.t === '=') throw new MathError('A name stands for a value, not for an equation.');
      if (has(e, name)) throw new MathError(`${name} cannot stand for something that holds ${name} itself.`);
      this.vars.set(name, e);
      this.fns.delete(name);
      return { k: 'value', name, e, ...this.about(e) };
    }
    const top = this.command(ast);
    if (top) return top;
    const e = this.tidy(this.ev(ast, new Map()));
    if (e.t === '=') {
      const names = unknowns(e);
      if (!names.length) {
        const d = simplify(sub(e.l, e.r)), yes = isZero(d) || (constant(d) && Math.abs(toReal(d) ?? 1) < 1e-12);
        const held = this.heldIn(ast);
        return { k: 'text', text: `${yes ? 'True' : 'Not true'}: ${text(e.l)} ${yes ? '=' : '≠'} ${text(e.r)}.${held.length ? ` ${held.map((n) => `${n} has the value ${text(this.vars.get(n)!)}`).join(', ')} here; "clear ${held[0]}" makes ${held.length > 1 ? 'a name' : 'it'} an unknown again.` : ''}` };
      }
      return this.roots(e, names[0], src);
    }
    this.vars.set('ans', e);
    const one = unknowns(e);
    return { k: 'value', e, ...this.about(e), ...(one.length === 1 && this.drawable(e, one[0]) ? { draw: src } : {}) };
  }
  private isBuiltin = (n: string) => RESERVED.has(n);
  private room(name: string) { if (!this.vars.has(name) && !this.fns.has(name) && this.vars.size + this.fns.size >= MAX_NAMES) throw new MathError(`A worksheet can hold ${MAX_NAMES} names. "clear" frees them.`); }
  private drawable = (e: E, x: string) => e.t !== 'm' && e.t !== 'l' && e.t !== '=' && !has(e, 'i') && unknowns(e).every((n) => n === x);
  /** The names in a line that stand for values. */
  private heldIn(a: Ast): string[] {
    const out = new Set<string>();
    const go = (x: Ast): void => { switch (x.k) { case 'name': if (this.vars.has(x.name) && x.name !== 'ans') out.add(x.name); break; case 'call': x.args.forEach(go); break; case 'op': case 'eq': go(x.l); go(x.r); break; case 'neg': case 'post': case 'abs': go(x.x); break; case 'mat': x.rows.forEach((r) => r.forEach(go)); break; } };
    go(a);
    return [...out];
  }
  /** A decimal number anywhere makes the numbers around it decimal too. */
  private tidy = (e: E): E => {
    if (hasFloat(e)) e = decimal(e);
    if (e.t === 'm' || e.t === 'l' || e.t === '=') return has(e, 'i') ? mapE(e, this.tidy) : e;
    // Numbers with i are worked out: (1 + 2i)(3 − i) is 5 + 5i, and i leaves the bottom of a fraction.
    if (has(e, 'i') && constant(e)) {
      let [n, d] = numden(e);
      n = expand(n); d = expand(d);
      const parts = has(d, 'i') ? reIm(d) : null;
      if (parts) { const other = sub(parts[0], mul(parts[1], IM)); n = expand(mul(n, other)); d = expand(mul(d, other)); }
      if (!has(d, 'i')) { const p = reIm(n); if (p) return add(simplify(div(p[0], d)), mul(simplify(div(p[1], d)), IM)); return expand(div(n, d)); }
    }
    return e;
  };
  /** The decimal value next to an exact one that is not a whole number. */
  private about(e: E): { about?: E } {
    if (e.t === 'm' || e.t === '=' || e.t === 'l' || hasFloat(e) || !constant(e) || isInt(e)) return {};
    const d = decimal(e);
    return hasFloat(d) && !same(d, e) && !has(e, 'inf') && text(d) !== text(e) ? { about: d } : {};
  }
  private roots(eq: E, x: string, src: string, lo?: number, hi?: number, numeric = false): Out {
    const s = solve(eq, x, lo, hi, numeric);
    const roots = s.roots.map((r) => (hasFloat(r) ? decimal(r) : r));
    return { k: 'roots', x, roots, about: roots.map((r) => this.about(r).about ?? null), approx: s.approx, ...(s.all ? { all: true } : {}), ...(s.note ? { note: s.note } : {}), ...(eq.t === '=' && unknowns(eq).length === 1 && !has(eq, 'i') ? { draw: `${text(eq.l)}, ${text(eq.r)}` } : eq.t !== '=' && this.drawable(eq, x) ? { draw: src.replace(/^\s*(solve|roots|nsolve)\s*\((.*)\)\s*$/s, '$2') } : {}) };
  }

  // ---------- values ----------
  private ev(a: Ast, scope: Map<string, E>): E {
    switch (a.k) {
      case 'num': return /[.eE]/.test(a.text) ? flt(Number(a.text)) : num(BigInt(a.text));
      case 'name': {
        const local = scope.get(a.name);
        if (local) return local;
        if (a.name === 'pi') return PI;
        if (a.name === 'e') return EU;
        if (a.name === 'i') return IM;
        if (a.name === 'inf' || a.name === 'Inf' || a.name === 'oo') return INF;
        if (a.name === 'deg') return mul(PI, num(1, 180));
        const v = this.vars.get(a.name);
        if (v) return v;
        if (this.fns.has(a.name)) throw new MathError(`${a.name} is a function: write ${a.name}(${this.fns.get(a.name)!.params.join(', ')}).`);
        if (a.name === 'ans') throw new MathError('There is no answer yet that ans could stand for.');
        return sym(a.name);
      }
      case 'neg': return neg(this.ev(a.x, scope));
      case 'abs': return fn('abs', [this.ev(a.x, scope)]);
      case 'post': { const x = this.ev(a.x, scope); return a.op === '!' ? fn('factorial', [x]) : x.t === 'm' ? transpose(x) : x; }
      case 'eq': return { t: '=', l: this.ev(a.l, scope), r: this.ev(a.r, scope) };
      case 'mat': {
        const rows = a.rows.map((r) => r.map((x) => this.ev(x, scope)));
        // A row of matrices side by side, or a column of them, is one matrix.
        if (rows.length && rows.every((r) => r.every((x) => x.t === 'm'))) return mat(rows.flatMap((r) => { const ms = r as Mat[]; if (ms.some((m) => m.rows.length !== ms[0].rows.length)) throw new MathError('These matrices do not fit side by side.'); return ms[0].rows.map((_, i) => ms.flatMap((m) => m.rows[i])); }));
        if (!rows.length) throw new MathError('A matrix needs at least one number.');
        return mat(rows);
      }
      case 'op': {
        const l = this.ev(a.l, scope), r = this.ev(a.r, scope);
        // The same thing done to both sides of an equation: (2x = 6)/2.
        if (l.t === '=' && r.t !== '=') { const f = (s: E) => this.bin(a.op, s, r); return { t: '=', l: f(l.l), r: f(l.r) }; }
        return this.bin(a.op, l, r);
      }
      case 'call': return this.callAst(a, scope);
    }
  }
  private bin(op: string, l: E, r: E): E {
    switch (op) {
      case '+': return add(l, r);
      case '-': return sub(l, r);
      case '*': return mul(l, r);
      case '/': return r.t === 'm' ? mul(l, inverse(r)) : div(l, r);
      // A\b: the x of A·x = b.
      case '\\': return l.t === 'm' ? mul(inverse(l), r) : div(r, l);
      default: return pow(l, r);
    }
  }
  private call(name: string, args: E[]): E {
    const f = this.fns.get(name)!;
    if (args.length !== f.params.length) throw new MathError(`${name} takes ${f.params.length} ${f.params.length === 1 ? 'value' : 'values'}: ${name}(${f.params.join(', ')}).`);
    if (++this.depth > 60) throw new MathError('A function calls itself without end.');
    try { return this.ev(f.body, new Map(f.params.map((p, i) => [p, args[i]]))); } finally { this.depth--; }
  }
  private callAst(a: Extract<Ast, { k: 'call' }>, scope: Map<string, E>): E {
    const name = a.name;
    if (scope.has(name)) return mul(scope.get(name)!, ...a.args.map((x) => this.ev(x, scope)));
    if (this.fns.has(name)) return this.call(name, a.args.map((x) => this.ev(x, scope)));
    const held = this.vars.get(name);
    if (held?.t === 'm') {
      const at = a.args.map((x) => this.ev(x, scope));
      if (!at.every((v) => isInt(v) && v.n >= 1n) || at.length < 1 || at.length > 2) throw new MathError(`A place in ${name} is named by its row and column, counted from 1: ${name}(1, 2).`);
      const [r, c] = at.length === 2 ? [Number((at[0] as { n: bigint }).n), Number((at[1] as { n: bigint }).n)] : held.rows.length === 1 ? [1, Number((at[0] as { n: bigint }).n)] : [Number((at[0] as { n: bigint }).n), 1];
      const v = held.rows[r - 1]?.[c - 1];
      if (!v) throw new MathError(`${name} has ${held.rows.length} ${held.rows.length === 1 ? 'row' : 'rows'} and ${held.rows[0].length} ${held.rows[0].length === 1 ? 'column' : 'columns'}.`);
      return v;
    }
    if (COMMANDS.includes(name)) { const out = this.command(a, scope); if (out && out.k === 'value') return out.e; if (out && out.k === 'roots') return { t: 'l', a: out.roots }; throw new MathError(`${name} gives no value that could be used inside a line.`); }
    const args = a.args.map((x) => this.ev(x, scope)), x = args[0];
    const need = (n: number, m = n) => { if (args.length < n || args.length > m) throw new MathError(`${name} takes ${n === m ? n : `${n} or ${m}`} ${m === 1 ? 'value' : 'values'}.`); };
    switch (name) {
      case 'sqrt': need(1); return sqrt(x);
      case 'cbrt': need(1); return pow(x, num(1, 3));
      case 'exp': need(1); return pow(EU, x);
      case 'root': case 'nthroot': need(2); return pow(x, div(ONE, args[1]));
      case 'sec': need(1); return div(ONE, fn('cos', [x]));
      case 'csc': need(1); return div(ONE, fn('sin', [x]));
      case 'cot': case 'ctg': need(1); return div(fn('cos', [x]), fn('sin', [x]));
      case 'logb': need(2); return div(fn('ln', [x]), fn('ln', [args[1]]));
    }
    const real = ALIAS[name] ?? name, takes = FUNCTIONS[real];
    // log(x, b), as some write the base.
    if (name === 'log' && args.length === 2) return simplify(div(fn('ln', [x]), fn('ln', [args[1]])));
    if (takes > 0) need(takes); else if (!args.length) throw new MathError(`${name} needs at least one value.`);
    if (args.length === 1 && x.t === 'm' && takes < 0) return fn(real, x.rows.flat());
    return fn(real, args);
  }

  // ---------- commands ----------
  /** A command at the start of a line, or null when the line is none. `scope`: called inside a function of one's own. */
  private command(a: Ast, scope: Map<string, E> = new Map()): Out | null {
    if (a.k !== 'call' || !COMMANDS.includes(a.name) || this.fns.has(a.name)) return null;
    const name = a.name, args = a.args, n = args.length;
    const bad = (how: string): never => { throw new MathError(`Write it like this: ${how}`); };
    /** A value with the named unknowns left as unknowns, whatever they stand for elsewhere. */
    const ev = (x: Ast, free: (string | null)[] = []) => { const s = new Map(scope); for (const f of free) if (f) s.set(f, sym(f)); return this.tidy(this.ev(x, s)); };
    const value = (e: E, more: Partial<Extract<Out, { k: 'value' }>> = {}): Out => { const one = unknowns(e); if (!scope.size) this.vars.set('ans', e); return { k: 'value', e, ...this.about(e), ...(one.length === 1 && this.drawable(e, one[0]) ? { draw: text(e) } : {}), ...more }; };
    /** The unknown a command works on: the one that is named, or the only one, or x. */
    const pick = (e: E, named: Ast | undefined, how: string): string => {
      if (named) return nameOf(named) ?? bad(how);
      const names = unknowns(e);
      if (!names.length) throw new MathError('There is no unknown in this.');
      return names[0];
    };
    const number = (x: Ast, what: string): number => { const v = ev(x), r = constant(v) ? (same(v, INF) ? Infinity : same(v, neg(INF)) ? -Infinity : toReal(v)) : null; if (r === null) throw new MathError(`${what} has to be a number.`); return r; };
    const matrix = (x: Ast | undefined, how: string): Mat => { const m = x ? ev(x) : bad(how); if (m.t !== 'm') throw new MathError(`${name} takes a matrix: ${how}`); return m; };
    switch (name) {
      case 'solve': case 'roots': case 'nsolve': {
        if (!n) bad('solve(x^2 = 4)  or  solve(x + y = 3, x - y = 1)');
        // Equations first, then the unknowns; both may also stand in square brackets.
        const flat = args.flatMap((x) => (x.k === 'mat' ? x.rows.flat() : [x]));
        let k = flat.length;
        if (name === 'nsolve') while (k > 1 && flat[k - 1].k !== 'name' && flat[k - 1].k !== 'eq' && k > flat.length - 2) k--;
        const range = flat.slice(k), body = flat.slice(0, k);
        const vars: string[] = [];
        while (body.length > 1 && nameOf(body[body.length - 1])) vars.unshift(nameOf(body.pop())!);
        const eqs = body.map((x) => ev(x, vars));
        if (eqs.some((e) => e.t === 'm' || e.t === 'l')) bad('solve(x^2 = 4)  or  solve(x + y = 3, x - y = 1)');
        if (eqs.length === 1) {
          const x = vars[0] ?? unknowns(eqs[0])[0];
          if (vars.length > 1) throw new MathError('One equation is solved for one unknown.');
          if (!x) return this.line(text(eqs[0].t === '=' ? eqs[0] : { t: '=', l: eqs[0], r: ZERO }));
          if (name === 'nsolve') { const lo = range[0] ? number(range[0], 'The left end') : -100, hi = range[1] ? number(range[1], 'The right end') : 100; if (!(lo < hi)) throw new MathError('The left end has to be below the right one.'); return this.roots(eqs[0], x, text(eqs[0]), lo, hi, true); }
          return this.roots(eqs[0], x, text(eqs[0]));
        }
        const all = [...new Set(eqs.flatMap((e) => unknowns(e)))], names = vars.length ? vars : all.slice(0, eqs.length);
        if (names.length > eqs.length && !vars.length) throw new MathError(`Name the unknowns to solve for: solve(…, ${all.slice(0, eqs.length).join(', ')}).`);
        const s = solveSystem(eqs, names);
        return { k: 'system', vars: s.vars, sets: s.sets.map((set) => set.map((e) => (hasFloat(e) ? decimal(e) : e))), approx: s.approx };
      }
      case 'diff': case 'derivative': {
        if (n < 1 || n > 3) bad('diff(x^3)  or  diff(f, x)  or  diff(f, x, 2)');
        const x0 = nameOf(args[1]), e = ev(args[0], [x0]), x = pick(e, args[1], 'diff(f, x)'), times = args[2] ? ev(args[2]) : ONE;
        if (!isInt(times) || times.n < 0n || times.n > 20n) throw new MathError('The count of derivatives is a whole number up to 20.');
        let out = e;
        for (let i = 0n; i < times.n; i++) out = simplify(diff(out, x));
        return value(out);
      }
      case 'int': case 'integrate': {
        if (n < 1 || n > 4 || n === 3) bad('int(x^2)  or  int(f, x)  or  int(f, x, 0, 1)');
        const x0 = nameOf(args[1]), e = ev(args[0], [x0]);
        if (e.t === 'm' || e.t === '=' || e.t === 'l') bad('int(f, x)');
        const x = !args[1] && !unknowns(e).length ? 'x' : pick(e, args[1], 'int(f, x)'), F = integrate(e, x);
        if (n < 4) { if (!F) throw new MathError('No antiderivative was found by the rules this tool knows. With two ends, int(f, x, a, b), the area is worked out with decimal numbers.'); return value(F, { note: 'Plus any constant.' }); }
        const A = ev(args[2]), B = ev(args[3]);
        if (F && !has(A, 'inf') && !has(B, 'inf')) {
          try {
            const v = simplify(sub(subs(F, sym(x), B), subs(F, sym(x), A)));
            // The rule holds only where the function has no gap between the ends: the area by decimal numbers must agree.
            if (constant(v) && constant(A) && constant(B) && !unknowns(e).some((u) => u !== x)) { const want = area(e, x, toReal(A)!, toReal(B)!), got = toReal(v); if (got !== null && Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want))) return value(v); }
            else return value(v);
          } catch (err) { if (!(err instanceof MathError)) throw err; }
        }
        if (unknowns(e).some((u) => u !== x)) throw new MathError('This integral was not found.');
        const a = number(args[2], 'The lower end'), b = number(args[3], 'The upper end'), v = area(e, x, a, b);
        return value(flt(Number(v.toPrecision(12))), { approx: true });
      }
      case 'limit': {
        if (n < 3 || n > 4) bad('limit(sin(x)/x, x, 0)  or  limit(1/x, x, 0, right)');
        const x = nameOf(args[1]) ?? bad('limit(f, x, a)'), e = ev(args[0], [x]), side = args[3] ? (nameOf(args[3]) === 'right' ? 1 : nameOf(args[3]) === 'left' ? -1 : bad('limit(f, x, a, left)  or  limit(f, x, a, right)')) : 0;
        const l = limit(e, x, ev(args[2]), side as 0 | 1 | -1);
        return value(l.value, l.approx ? { approx: true } : {});
      }
      case 'taylor': {
        if (n < 1 || n > 4) bad('taylor(sin(x))  or  taylor(f, x, a, order)');
        const x0 = nameOf(args[1]), e = ev(args[0], [x0]), x = pick(e, args[1], 'taylor(f, x, a, order)'), at = args[2] ? ev(args[2]) : ZERO, order = args[3] ? ev(args[3]) : num(5);
        if (!isInt(order)) throw new MathError('The order of a series is a whole number.');
        return value(taylor(e, x, at, Number(order.n)));
      }
      case 'sum': case 'prod': case 'product': {
        if (n === 1) { const m = ev(args[0]); if (m.t === 'm') return value(name === 'sum' ? add(...m.rows.flat()) : mul(...m.rows.flat())); }
        if (n !== 4) bad(`${name}(k^2, k, 1, 10)`);
        const k = nameOf(args[1]) ?? bad(`${name}(k^2, k, 1, 10)`);
        return value(series(ev(args[0], [k]), k, ev(args[2]), ev(args[3]), name !== 'sum'));
      }
      case 'expand': if (n !== 1) bad('expand((x + 1)^3)'); return value(expand(ev(args[0])));
      case 'simplify': if (n !== 1) bad('simplify((x^2 - 1)/(x - 1))'); return value(simplify(ev(args[0])));
      case 'numer': case 'denom': { if (n !== 1) bad(`${name}(a/b)`); const [p, q] = (() => { const v = normal(ev(args[0])); const fr = v.t === '*' || v.t === '^' || v.t === 'n' ? v : v; return fractionOf(fr); })(); return value(name === 'numer' ? p : q); }
      case 'factor': {
        if (n !== 1) bad('factor(x^2 - 5x + 6)  or  factor(360)');
        const e = ev(args[0]);
        if (isInt(e) && (e.n > 1n || e.n < -1n)) { const parts = primes(e.n); if (!parts) throw new MathError('This number is too large to split into primes here.'); return { k: 'factors', n: e.n, parts }; }
        return value(factor(e));
      }
      case 'subs': {
        if (n < 2) bad('subs(x^2 + y, x, 3)  or  subs(f, x = 3, y = 1)');
        const pairs: [string, Ast][] = [];
        for (let i = 1; i < n;) { const x = args[i]; if (x.k === 'eq' && nameOf(x.l)) { pairs.push([nameOf(x.l)!, x.r]); i++; } else if (nameOf(x) && args[i + 1]) { pairs.push([nameOf(x)!, args[i + 1]]); i += 2; } else bad('subs(f, x, 3)  or  subs(f, x = 3)'); }
        let e = ev(args[0], pairs.map((p) => p[0]));
        const vals = pairs.map(([, v]) => ev(v));
        // All at once, so that subs(f, x = y, y = x) swaps the two.
        const temp = pairs.map((_, i) => sym(`_s${i}`));
        pairs.forEach(([x], i) => { e = subs(e, sym(x), temp[i]); });
        pairs.forEach((_, i) => { e = subs(e, temp[i], vals[i]); });
        return value(this.tidy(e));
      }
      case 'N': case 'float': case 'double': case 'vpa': case 'numeric': if (n < 1 || n > 2) bad('N(pi)  or  N(sqrt(2))'); return value(decimal(ev(args[0])));
      case 'exact': { if (n !== 1) bad('exact(0.75)'); const back = (e: E): E => (e.t === 'f' ? exact(e.v) ?? e : e.t === 'n' || e.t === 's' ? e : mapE(e, back)); return value(back(ev(args[0]))); }
      case 'plot': case 'graph': {
        if (!n) bad('plot(sin(x))  or  plot(x^2, 2x + 1, -3, 3)');
        let list = args.slice();
        // Two numbers at the end are the left and the right edge; a lone name before them is the unknown.
        let lo = -10, hi = 10;
        const flatEnd = list[list.length - 1];
        if (flatEnd.k === 'mat' && flatEnd.rows.flat().length === 2 && list.length > 1) { const [p, q] = flatEnd.rows.flat(); list = [...list.slice(0, -1), p, q]; }
        const numeric = (x: Ast | undefined) => { if (!x) return false; try { return constant(ev(x)) && x.k !== 'mat'; } catch { return false; } };
        if (list.length >= 3 && numeric(list[list.length - 1]) && numeric(list[list.length - 2])) { hi = number(list.pop()!, 'The right edge'); lo = number(list.pop()!, 'The left edge'); if (!(lo < hi) || !Number.isFinite(lo) || !Number.isFinite(hi)) throw new MathError('The left edge has to be below the right one.'); }
        let x: string | null = null;
        if (list.length >= 2 && nameOf(list[list.length - 1]) && list.slice(0, -1).some((f) => this.mentions(f, nameOf(list[list.length - 1])!))) x = nameOf(list.pop())!;
        const es = list.flatMap((f) => { const e = ev(f, [x]); return e.t === '=' ? [e.l, e.r] : e.t === 'm' ? e.rows.flat() : e.t === 'l' ? e.a : [e]; });
        const names = [...new Set(es.flatMap((e) => unknowns(e)))];
        x = x ?? names[0] ?? 'x';
        const other = names.find((v) => v !== x);
        if (other) throw new MathError(`A graph needs one unknown; here are ${x} and ${other}. Give ${other} a value first, for example ${other} = 2.`);
        if (es.some((e) => has(e, 'i'))) throw new MathError('A graph shows real numbers; this has i in it.');
        if (es.length > 8) throw new MathError('A graph can show eight functions at most.');
        return { k: 'graph', graph: { curves: es.map((e) => ({ e, label: text(e) })), x, lo, hi } };
      }
      case 'det': if (n !== 1) bad('det([1 2; 3 4])'); return value(simplify(det(matrix(args[0], 'det([1 2; 3 4])'))));
      case 'inv': if (n !== 1) bad('inv([1 2; 3 4])'); return value(inverse(matrix(args[0], 'inv([1 2; 3 4])')));
      case 'transpose': if (n !== 1) bad('transpose([1 2; 3 4])'); return value(transpose(matrix(args[0], 'transpose([1 2; 3 4])')));
      case 'rref': if (n !== 1) bad('rref([1 2 3; 4 5 6])'); return value(mat(reduce(matrix(args[0], 'rref([1 2 3; 4 5 6])'), normal).rows));
      case 'rank': if (n !== 1) bad('rank([1 2; 2 4])'); return value(num(reduce(matrix(args[0], 'rank([1 2; 2 4])'), normal).rank));
      case 'trace': { if (n !== 1) bad('trace([1 2; 3 4])'); const m = matrix(args[0], 'trace([1 2; 3 4])'); if (m.rows.length !== m.rows[0].length) throw new MathError('Only a square matrix has a trace.'); return value(add(...m.rows.map((r, i) => r[i]))); }
      case 'eye': case 'zeros': case 'ones': {
        if (n < 1 || n > 2) bad(`${name}(3)`);
        const r = ev(args[0]), c = args[1] ? ev(args[1]) : r;
        if (!isInt(r) || !isInt(c) || r.n < 1n || c.n < 1n || r.n * c.n > 400n) throw new MathError('The size of a matrix is given by whole numbers, 400 places at most.');
        if (name === 'eye') return value(c.n === r.n ? identity(Number(r.n)) : mat(Array.from({ length: Number(r.n) }, (_, i) => Array.from({ length: Number(c.n) }, (_, j) => (i === j ? ONE : ZERO)))));
        return value(mat(Array.from({ length: Number(r.n) }, () => Array.from({ length: Number(c.n) }, () => (name === 'ones' ? ONE : ZERO)))));
      }
      case 'eig': {
        if (n !== 1) bad('eig([2 0; 0 3])');
        const m = matrix(args[0], 'eig([2 0; 0 3])'), size = m.rows.length;
        if (size !== m.rows[0].length) throw new MathError('Only a square matrix has eigenvalues.');
        if (size > 6) throw new MathError('Eigenvalues are worked out for matrices up to 6×6 here.');
        const l = sym('_l'), p = expand(det(mat(m.rows.map((r, i) => r.map((v, j) => (i === j ? sub(v, l) : v))))));
        const s = solve(p, '_l');
        return { k: 'roots', x: 'λ', roots: s.roots, about: s.roots.map((r) => this.about(r).about ?? null), approx: s.approx };
      }
      case 'dot': case 'cross': {
        if (n !== 2) bad(`${name}([1 2 3], [4 5 6])`);
        const p = matrix(args[0], `${name}([1 2 3], [4 5 6])`).rows.flat(), q = matrix(args[1], `${name}([1 2 3], [4 5 6])`).rows.flat();
        if (p.length !== q.length) throw new MathError('The two vectors need the same length.');
        if (name === 'dot') return value(add(...p.map((v, i) => mul(v, q[i]))));
        if (p.length !== 3) throw new MathError('The cross product is for vectors with three numbers.');
        return value(mat([[sub(mul(p[1], q[2]), mul(p[2], q[1])), sub(mul(p[2], q[0]), mul(p[0], q[2])), sub(mul(p[0], q[1]), mul(p[1], q[0]))]]));
      }
      case 'norm': { if (n !== 1) bad('norm([3 4])'); const v = matrix(args[0], 'norm([3 4])'); if (v.rows.length > 1 && v.rows[0].length > 1) throw new MathError('norm is for a vector here: one row or one column.'); return value(sqrt(add(...v.rows.flat().map((p) => pow(p, TWO))))); }
    }
    return null;
  }
  /** Whether a name stands in what was written (a function of one's own counts by its text). */
  private mentions(a: Ast, name: string): boolean {
    switch (a.k) {
      case 'name': return a.name === name;
      case 'call': return a.args.some((x) => this.mentions(x, name));
      case 'op': case 'eq': return this.mentions(a.l, name) || this.mentions(a.r, name);
      case 'neg': case 'post': case 'abs': return this.mentions(a.x, name);
      case 'mat': return a.rows.some((r) => r.some((x) => this.mentions(x, name)));
      default: return false;
    }
  }
}
const mapE = (e: E, f: (x: E) => E): E => {
  switch (e.t) {
    case '+': return add(...e.a.map(f));
    case '*': return mul(...e.a.map(f));
    case '^': return pow(f(e.b), f(e.e));
    case 'fn': return fn(e.name, e.a.map(f));
    case 'm': return mat(e.rows.map((r) => r.map(f)));
    case '=': return { t: '=', l: f(e.l), r: f(e.r) };
    case 'l': return { t: 'l', a: e.a.map(f) };
    default: return e;
  }
};
/** What stands above and below in a tidy fraction. */
function fractionOf(e: E): [E, E] {
  const top: E[] = [], bottom: E[] = [];
  for (const f of e.t === '*' ? e.a : [e]) {
    if (isNum(f)) { top.push(num(f.n)); bottom.push(num(f.d)); }
    else if (f.t === '^' && isNumeric(f.e) && (f.e.t === 'n' ? f.e.n < 0n : f.e.v < 0)) bottom.push(pow(f.b, neg(f.e)));
    else top.push(f);
  }
  return [mul(...top), mul(...bottom)];
}

/** What the help shows: lines to try, each with what it does. */
export const HELP: { title: string; lines: [string, string][] }[] = [
  { title: 'Numbers', lines: [['2/3 + 1/6', 'Fractions stay exact'], ['sqrt(8) * 2^10', 'Roots and powers'], ['N(pi)', 'As a decimal number'], ['a = 5', 'Give a value a name'], ['factor(360)', 'Into primes']] },
  { title: 'Equations', lines: [['x^2 - 5x + 6 = 0', 'An equation is solved as it is written'], ['solve(a x^2 + b x + c = 0, x)', 'For one of several letters'], ['solve(2x + y = 7, x - y = 2)', 'Several equations'], ['sin(x) = 1/2', 'All answers, with n for the turns'], ['nsolve(cos(x) = x)', 'With decimal numbers']] },
  { title: 'Algebra', lines: [['expand((x + 2)^3)', 'Multiply out'], ['factor(x^3 - 6x^2 + 11x - 6)', 'Into factors'], ['simplify((x^2 - 1)/(x - 1))', 'Shorter'], ['subs(x^2 + y, x = 3)', 'Put a value in'], ['f(x) = x^2 - 1', 'A function of your own']] },
  { title: 'Calculus', lines: [['diff(x^3 sin(x))', 'Derivative'], ['int(x e^x)', 'Antiderivative'], ['int(1/(1 + x^2), x, 0, 1)', 'Area between two ends'], ['limit(sin(x)/x, x, 0)', 'Limit'], ['taylor(cos(x))', 'Series'], ['sum(k^2, k, 1, 10)', 'Sum']] },
  { title: 'Graphs', lines: [['plot(sin(x))', 'One function'], ['plot(x^2, 2x + 1, -3, 3)', 'Several, between two edges'], ['plot(f(x))', 'A function of your own']] },
  { title: 'Matrices', lines: [['A = [1 2; 3 4]', 'Rows are parted by ;'], ['det(A)', 'Determinant'], ['inv(A)', 'Inverse'], ['A * A\'', 'Product, with A turned over'], ['eig(A)', 'Eigenvalues'], ['rref([1 2 3; 4 5 6])', 'Row steps']] },
];
