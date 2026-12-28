// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Solving equations by formulas: polynomials through their factors, the quadratic formula and roots; equations where
 * the unknown stands in one place by undoing what is done to it; equations in e^x, sin x or √x by naming that part.
 * Every answer is put back into the equation with decimal numbers, and what does not fit is left out. Only where no
 * formula is found are zeros looked for with decimal numbers, and the answer says so.
 */
import { E, EU, IM, MINUS, MathError, Num, ONE, PI, TWO, ZERO, add, constant, div, flt, fn, has, isInt, isNum, isNumeric, isZero, key, mul, neg, num, pow, same, sign, sqrt, sub, subs, sym, tick, toReal, unknowns, value } from './expr';
import { Q, coeffs, expand, factorQ, numden, numericRoots, simplify } from './algebra';
import { zeros } from './calc';

/** The whole number that the answers of sin, cos and tan run through. */
export const ANY = sym('_n');
export interface Solved { roots: E[]; /** Found with decimal numbers. */ approx: boolean; /** Every number is an answer. */ all?: boolean; note?: string }
class NoWay extends Error {}
const X = sym;

/** All k-th roots of c. */
function kthRoots(c: E, k: number): E[] {
  if (k === 1) return [c];
  if (isZero(c)) return [ZERO];
  const v = constant(c) ? toReal(c) : null, K = num(k);
  if (k === 2) { const r = sqrt(c); return [r, neg(r)]; }
  if (k > 12) { if (v === null) return [pow(c, num(1, k))]; return k % 2 ? [pow(c, num(1, k))] : v > 0 ? [pow(c, num(1, k)), neg(pow(c, num(1, k)))] : []; }
  const size = v !== null && v < 0 ? pow(neg(c), num(1, k)) : pow(c, num(1, k)), turn = v !== null && v < 0 ? ONE : ZERO;
  return Array.from({ length: k }, (_, j) => { const a = mul(add(turn, num(2 * j)), PI, pow(K, MINUS)); return simplify(mul(size, add(fn('cos', [a]), mul(IM, fn('sin', [a]))))); });
}
function quadraticRoots(a: E, b: E, c: E): E[] {
  const D = simplify(sub(pow(b, TWO), mul(num(4), a, c)));
  if (isZero(D)) return [simplify(div(neg(b), mul(TWO, a)))];
  const r = sqrt(D);
  return [simplify(div(sub(neg(b), r), mul(TWO, a))), simplify(div(add(neg(b), r), mul(TWO, a)))];
}
/** c[0] + c[1]·x + … = 0 */
function polyRoots(c: E[], out: Solved): E[] {
  while (c.length && isZero(c[c.length - 1])) c = c.slice(0, -1);
  const roots: E[] = [];
  let low = 0;
  while (low < c.length && isZero(c[low])) low++;
  if (low) { roots.push(ZERO); c = c.slice(low); }
  const n = c.length - 1;
  if (n < 1) return roots;
  if (n === 1) return [...roots, simplify(div(neg(c[0]), c[1]))];
  // Only x^k, x^2k, …: a polynomial in y = x^k.
  let step = 0;
  c.forEach((v, i) => { if (i && !isZero(v)) step = step ? Number(gcdInt(step, i)) : i; });
  if (step > 1) { const inner = polyRoots(c.filter((_, i) => i % step === 0), out); return [...roots, ...inner.flatMap((y) => kthRoots(y, step))]; }
  if (c.every(isNum)) {
    const { factors } = factorQ(c as Q);
    if (factors.length > 1 || factors[0][0].length - 1 < n) { for (const [w] of factors) roots.push(...polyRoots(w.map((k) => num(k)), out)); return roots; }
    if (n === 2) return [...roots, ...quadraticRoots(c[2], c[1], c[0])];
    out.approx = true;
    return [...roots, ...numericRoots(c as Q).map(([re, im]) => (im === 0 ? flt(re) : add(flt(re), mul(flt(im), IM))))];
  }
  if (n === 2) return [...roots, ...quadraticRoots(c[2], c[1], c[0])];
  throw new NoWay();
}
const gcdInt = (a: number, b: number): number => (b ? gcdInt(b, a % b) : a);

/** How often the unknown stands in the expression. */
function count(e: E, x: string): number {
  switch (e.t) {
    case 's': return e.name === x ? 1 : 0;
    case '+': case '*': case 'fn': return e.a.reduce((n, t) => n + count(t, x), 0);
    case '^': return count(e.b, x) + count(e.e, x);
    default: return 0;
  }
}
const real = (e: E) => (constant(e) ? toReal(e) : null);
/** g = rhs for an expression g in which the unknown stands once: each thing done to it is undone in turn. */
function isolate(g: E, x: string, rhs: E): E[] {
  tick(5);
  if (g.t === 's') return [rhs];
  if (g.t === '+') { const mine = g.a.filter((t) => has(t, x)); if (mine.length !== 1) throw new NoWay(); return isolate(mine[0], x, sub(rhs, add(...g.a.filter((t) => !has(t, x))))); }
  if (g.t === '*') { const mine = g.a.filter((t) => has(t, x)); if (mine.length !== 1) throw new NoWay(); return isolate(mine[0], x, div(rhs, mul(...g.a.filter((t) => !has(t, x))))); }
  if (g.t === '^') {
    if (has(g.b, x) && has(g.e, x)) throw new NoWay();
    if (has(g.e, x)) {
      const v = real(rhs), b = real(g.b);
      if (v !== null && v <= 0 && (b === null || b > 0)) return [];
      return isolate(g.e, x, same(g.b, EU) ? fn('ln', [rhs]) : div(fn('ln', [rhs]), fn('ln', [g.b])));
    }
    if (isInt(g.e)) { if (g.e.n < 0n) return isZero(rhs) ? [] : isolate(pow(g.b, neg(g.e)), x, pow(rhs, MINUS)); return kthRoots(rhs, Number(g.e.n)).flatMap((r) => isolate(g.b, x, r)); }
    if (isNum(g.e)) { const v = real(rhs); if (v !== null && v < 0 && g.e.d % 2n === 0n) return []; return isolate(pow(g.b, num(g.e.n)), x, pow(rhs, num(g.e.d))); }
    return isolate(g.b, x, pow(rhs, pow(g.e, MINUS)));
  }
  if (g.t === 'fn' && g.a.length === 1) {
    const u = g.a[0], v = real(rhs), turn = mul(TWO, PI, ANY);
    const next = (list: E[]) => list.flatMap((r) => isolate(u, x, r));
    switch (g.name) {
      case 'sin': { if (v !== null && Math.abs(v) > 1 + 1e-12) return []; const a = fn('asin', [rhs]); return next(v !== null && Math.abs(Math.abs(v) - 1) < 1e-12 ? [add(a, turn)] : [add(a, turn), add(sub(PI, a), turn)]); }
      case 'cos': { if (v !== null && Math.abs(v) > 1 + 1e-12) return []; const a = fn('acos', [rhs]); return next(v !== null && Math.abs(Math.abs(v) - 1) < 1e-12 ? [add(a, turn)] : [add(a, turn), add(neg(a), turn)]); }
      case 'tan': return next([add(fn('atan', [rhs]), mul(PI, ANY))]);
      case 'ln': return next([pow(EU, rhs)]);
      case 'log10': return next([pow(num(10), rhs)]);
      case 'log2': return next([pow(TWO, rhs)]);
      case 'asin': return next([fn('sin', [rhs])]);
      case 'acos': return next([fn('cos', [rhs])]);
      case 'atan': return next([fn('tan', [rhs])]);
      case 'sinh': return next([fn('asinh', [rhs])]);
      case 'cosh': { if (v !== null && v < 1) return []; const a = fn('acosh', [rhs]); return next(v === 1 ? [ZERO] : [a, neg(a)]); }
      case 'tanh': return v !== null && Math.abs(v) >= 1 ? [] : next([fn('atanh', [rhs])]);
      case 'asinh': return next([fn('sinh', [rhs])]);
      case 'acosh': return next([fn('cosh', [rhs])]);
      case 'atanh': return next([fn('tanh', [rhs])]);
      case 'abs': return v !== null && v < 0 ? [] : isZero(rhs) ? next([ZERO]) : next([rhs, neg(rhs)]);
    }
  }
  throw new NoWay();
}

/** The parts with the unknown in them that are no polynomial: e^x, sin(x), √x. */
function kernels(e: E, x: string, out: Map<string, E>): void {
  switch (e.t) {
    case 's': if (e.name === x) out.set(x, e); break;
    case '+': case '*': e.a.forEach((t) => kernels(t, x, out)); break;
    case '^': if (!has(e, x)) break; if (isInt(e.e) && e.e.n > 0n) kernels(e.b, x, out); else out.set(key(e), e); break;
    case 'fn': if (has(e, x)) out.set(key(e), e); break;
  }
}
/** Solves f(u) = 0 for a part u, then u(x) = each answer. */
function through(n: E, x: string, u: E, f: E, out: Solved, depth: number): E[] {
  const t = '_t', inner = zero(f, t, out, depth + 1);
  return inner.flatMap((r) => { try { return isolate(u, x, r); } catch (e) { if (e instanceof NoWay) return zero(sub(u, r), x, out, depth + 1); throw e; } });
}
function byKernel(n: E, x: string, out: Solved, depth: number): E[] | null {
  const ks = new Map<string, E>();
  kernels(n, x, ks);
  const list = [...ks.values()], t = X('_t');
  if (!list.length) return null;
  const others = list.filter((k) => !(k.t === 's'));
  if (!others.length) return null;
  // Powers of the unknown with fractions above: x = t^q makes a polynomial.
  if (others.every((k) => k.t === '^' && k.b.t === 's' && k.b.name === x && isNum(k.e))) {
    let q = 1n;
    for (const k of others) { const d = ((k as { e: Num }).e).d; q = (q * d) / (gcdBig(q, d)); }
    if (q > 12n) return null;
    let f = n;
    for (const k of others) f = subs(f, k, pow(t, mul((k as { e: E }).e, num(q))));
    f = subs(f, X(x), pow(t, num(q)));
    if (has(f, x)) return null;
    return zero(f, '_t', out, depth + 1).map((r) => simplify(pow(r, num(q))));
  }
  if (ks.has(x)) {
    // One square root next to the unknown itself: A + B·√C = 0 gives A² = B²·C.
    if (others.length === 1 && others[0].t === '^' && isNum(others[0].e) && others[0].e.d === 2n) {
      const R = others[0] as { t: '^'; b: E; e: Num }, whole = expand(subs(n, R, pow(t, R.e.n < 0n ? MINUS : ONE))), c = coeffs(expand(numden(whole)[0]), '_t');
      if (c && c.length === 2 && !has(c[0], '_t')) return zero(sub(pow(c[0], TWO), mul(pow(c[1], TWO), pow(R.b, num(R.e.n < 0n ? -R.e.n : R.e.n)))), x, out, depth + 1);
    }
    return null;
  }
  // Exponentials with one base: e^(2x) is (e^x)².
  if (others.every((k) => k.t === '^' && !has(k.b, x) && same(k.b, (others[0] as { b: E }).b))) {
    const first = (others[0] as { e: E }).e, ratios = others.map((k) => simplify(div((k as { e: E }).e, first)));
    if (ratios.every(isNum)) {
      let l = 1n;
      for (const r of ratios as Num[]) l = (l * r.d) / gcdBig(l, r.d);
      const u = pow((others[0] as { b: E }).b, div(first, num(l)));
      let f = n;
      others.forEach((k, i) => { f = subs(f, k, pow(t, mul(ratios[i], num(l)))); });
      if (!has(f, x)) return through(n, x, u, f, out, depth).filter(Boolean);
    }
    return null;
  }
  if (others.length === 1) { const f = subs(n, others[0], t); return has(f, x) ? null : through(n, x, others[0], f, out, depth); }
  // sin and cos of the same thing.
  const s = others.find((k) => k.t === 'fn' && k.name === 'sin'), c = others.find((k) => k.t === 'fn' && k.name === 'cos');
  if (others.length === 2 && s && c && s.t === 'fn' && c.t === 'fn' && same(s.a[0], c.a[0])) {
    const S = X('_s'), C = X('_c'), f = expand(subs(subs(n, s, S), c, C));
    if (has(f, x)) return null;
    const cs = coeffs(f, '_s'), cc = coeffs(f, '_c');
    // a·sin + b·cos = 0: tan = −b/a.
    if (cs && cs.length === 2 && !has(cs[1], '_c')) { const b = coeffs(cs[0], '_c'); if (b && b.length === 2 && isZero(b[0])) return isolate(fn('tan', [s.a[0]]), x, simplify(div(neg(b[1]), cs[1]))); }
    // Only even powers of one of them: cos² is 1 − sin².
    if (cc && cc.every((v, i) => i % 2 === 0 || isZero(v))) { const g = add(...cc.map((v, i) => mul(v, pow(sub(ONE, pow(S, TWO)), num(i / 2 | 0))))); return through(n, x, s, subs(g, S, t), out, depth); }
    if (cs && cs.every((v, i) => i % 2 === 0 || isZero(v))) { const g = add(...cs.map((v, i) => mul(v, pow(sub(ONE, pow(C, TWO)), num(i / 2 | 0))))); return through(n, x, c, subs(g, C, t), out, depth); }
  }
  return null;
}
const gcdBig = (a: bigint, b: bigint): bigint => (b ? gcdBig(b, a % b) : a);

/** The answers of e = 0. */
function zero(e: E, x: string, out: Solved, depth = 0): E[] {
  tick(10);
  if (depth > 8) throw new NoWay();
  let n = numden(e)[0];
  if (!has(n, x)) { if (isZero(simplify(n))) out.all = true; return []; }
  // A product is zero where one of its factors is.
  if (n.t === '*') return n.a.filter((f) => has(f, x)).flatMap((f) => (f.t === '^' && isNumeric(f.e) ? (sign(f.e) > 0 ? zero(f.b, x, out, depth + 1) : []) : zero(f, x, out, depth + 1)));
  if (n.t === '^' && isNumeric(n.e) && has(n.b, x)) return sign(n.e) > 0 ? zero(n.b, x, out, depth + 1) : [];
  const wide = expand(n);
  if (!has(wide, x)) { if (isZero(wide)) out.all = true; return []; }
  const c = coeffs(wide, x);
  if (c) return polyRoots(c, out);
  if (count(n, x) === 1) return isolate(n, x, ZERO);
  if (count(wide, x) === 1) return isolate(wide, x, ZERO);
  const k = byKernel(wide, x, out, depth);
  if (k) return k;
  // Terms with a common factor: e^x·x − e^x.
  const again = numden(simplify(e))[0];
  if (again.t === '*' && !same(again, n)) return zero(again, x, out, depth + 1);
  throw new NoWay();
}
const RANGE = 100, SHOWN = 12;
/** Whether a value fits the equation, as far as decimal numbers can tell. Null: it cannot be told. */
function fits(f: E, x: string, r: E): boolean | null {
  const names = unknowns(r).filter((n) => n !== '_n');
  if (names.length || unknowns(f).some((n) => n !== x)) return null;
  const check = (v: E): boolean | null => {
    let got: [number, number], at: [number, number];
    try { at = value(v); got = value(subs(f, X(x), v)); } catch { return false; }
    if (Number.isNaN(got[0]) || Number.isNaN(got[1])) {
      // The exact value can sit on an edge where decimal numbers fall off (ln of a rounded 0): a look beside it.
      if (at[1] !== 0 || !Number.isFinite(at[0])) return false;
      const g = (t: number) => value(f, { [x]: t }), h = 1e-6 * Math.max(1, Math.abs(at[0])), a = g(at[0] + h), b = g(at[0] - h), near = [a, b].filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
      return near.length > 0 && near.every((p) => Math.hypot(p[0], p[1]) < 1e-3);
    }
    const scale = Math.max(1, Math.hypot(at[0], at[1]));
    return Math.hypot(got[0], got[1]) < 1e-6 * scale ** 2 || Math.hypot(got[0], got[1]) < 1e-7;
  };
  if (!has(r, '_n')) return check(r);
  return [0, 1, -1].every((k) => check(subs(r, ANY, num(k))) !== false);
}
function order(roots: E[]): E[] {
  const seen = new Map<string, E>();
  for (const r of roots) if (!seen.has(key(r))) seen.set(key(r), r);
  const list = [...seen.values()].map((r) => ({ r, v: constant(r) ? value(r) : null }));
  // Two forms of one number stay once, the shorter one.
  const kept: typeof list = [];
  for (const a of list) { if (a.v && kept.some((b) => b.v && Math.hypot(a.v![0] - b.v[0], a.v![1] - b.v[1]) < 1e-9 * Math.max(1, Math.hypot(a.v![0], a.v![1])))) continue; kept.push(a); }
  kept.sort((a, b) => (!a.v || !b.v ? 0 : (a.v[1] === 0 ? 0 : 1) - (b.v[1] === 0 ? 0 : 1) || a.v[0] - b.v[0] || a.v[1] - b.v[1]));
  return kept.map((k) => k.r);
}

/** Solves left = right, or an expression = 0, for x. */
export function solve(eq: E, x: string, lo = -RANGE, hi = RANGE, numeric = false): Solved {
  const f = eq.t === '=' ? sub(eq.l, eq.r) : eq, out: Solved = { roots: [], approx: false };
  if (!has(f, x)) {
    if (unknowns(f).length) throw new MathError(`There is no ${x} in this equation.`);
    out.all = isZero(simplify(f));
    return out;
  }
  let found: E[] | null = null;
  if (!numeric) try { found = zero(f, x, out); } catch (e) { if (!(e instanceof NoWay)) throw e; }
  if (found) {
    const kept: E[] = [];
    for (const r of found) { const tidy = simplify(r), ok = fits(f, x, tidy); if (ok !== false) kept.push(tidy); }
    out.roots = order(kept);
    if (kept.some((r) => has(r, '_n'))) out.note = 'n is any whole number.';
    return out;
  }
  if (unknowns(f).some((n) => n !== x)) throw new MathError(`No formula for ${x} was found here.`);
  out.approx = true;
  const all = zeros(f, x, lo, hi), near = all.slice().sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, SHOWN).sort((a, b) => a - b);
  // A decimal answer that is plainly a short fraction is tried as one: if it fits exactly, it is exact.
  out.roots = near.map((v) => {
    for (const d of [1, 2, 3, 4, 5, 6, 8, 10]) { const k = Math.round(v * d); if (Math.abs(v * d - k) < 1e-7) { try { if (isZero(simplify(subs(f, X(x), num(k, d))))) return num(k, d); } catch { /* not a place the equation has a value at */ } break; } }
    return flt(Number(v.toPrecision(12)));
  });
  const where = `between ${lo} and ${hi}`;
  out.note = `${numeric ? `Looked for ${where}.` : `No formula was found, so the answers were looked for by trying numbers ${where}. There may be more outside.`}${all.length > SHOWN ? ` These are the ${SHOWN} closest to 0 of ${all.length >= 400 ? 'very many' : all.length}.` : ''}`;
  return out;
}

export interface SolvedSystem { vars: string[]; sets: E[][]; approx: boolean }
/** Several equations for several unknowns: one is solved for one unknown, put into the others, and so on. */
export function solveSystem(eqs: E[], vars: string[]): SolvedSystem {
  let approx = false, branches = 0;
  const go = (fs: E[], left: string[]): Map<string, E>[] => {
    tick(50);
    fs = fs.map(simplify).filter((f) => !isZero(f));
    if (fs.some((f) => !left.some((v) => has(f, v)))) return [];
    if (!left.length) return [new Map()];
    if (!fs.length) throw new MathError('There are endlessly many answers: the equations do not fix every unknown.');
    // The easiest pair first: an unknown that stands plainly (to the first power) in a short equation.
    let best: { f: E; v: string; cost: number } | null = null;
    for (const f of fs) for (const v of left) {
      if (!has(f, v)) continue;
      const c = coeffs(expand(numden(f)[0]), v), cost = (c ? (c.length === 2 ? (unknowns(c[1]).length ? 2 : 0) : c.length) : 6) * 100 + unknowns(f).length * 10 + count(f, v);
      if (!best || cost < best.cost) best = { f, v, cost };
    }
    const { f, v } = best!, s = solve(f, v);
    if (s.all) return go(fs.filter((g) => g !== f), left);
    if (s.roots.some((r) => has(r, '_n'))) throw new MathError('These equations have endlessly many answers that repeat; solve them one by one.');
    approx = approx || s.approx;
    const out: Map<string, E>[] = [];
    for (const r of s.roots) {
      if (++branches > 40) throw new MathError('These equations branch into too many cases to follow here.');
      const rest = fs.filter((g) => g !== f).map((g) => subs(g, X(v), r));
      for (const m of go(rest, left.filter((n) => n !== v))) {
        let val = r;
        for (const [n, e] of m) val = subs(val, X(n), e);
        m.set(v, simplify(val));
        out.push(m);
      }
    }
    return out;
  };
  const fs = eqs.map((e) => (e.t === '=' ? sub(e.l, e.r) : e));
  const sets = go(fs, vars).map((m) => vars.map((v) => m.get(v)!));
  const seen = new Set<string>();
  return { vars, sets: sets.filter((s) => { const id = s.map(key).join('|'); if (seen.has(id)) return false; seen.add(id); return true; }), approx };
}
