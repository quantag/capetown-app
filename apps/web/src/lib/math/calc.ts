// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Calculus for the Math tool: derivatives, antiderivatives by the rules of a first course (tables, parts, substitution,
 * partial fractions), limits, series. An antiderivative is checked against the function at a few points before it is
 * given, so a rule that went wrong gives "not found" and never a wrong answer.
 */
import { E, EU, HALF, INF, MINUS, MathError, Num, ONE, PI, TWO, ZERO, add, compile, constant, div, flt, fn, has, isInt, isNum, isZero, key, map, mul, neg, num, pow, same, sign, sqrt, sub, subs, sym, tick, toReal, unknowns, value } from './expr';
import { Q, coeffs, expand, factorQ, fromCoeffs, fromInts, normal, numden, pdivmod, polyQ, simplify } from './algebra';

// ---------- derivatives ----------
const D1: Record<string, (u: E) => E> = {
  sin: (u) => fn('cos', [u]), cos: (u) => neg(fn('sin', [u])), tan: (u) => pow(fn('cos', [u]), num(-2)),
  asin: (u) => pow(sub(ONE, pow(u, TWO)), num(-1, 2)), acos: (u) => neg(pow(sub(ONE, pow(u, TWO)), num(-1, 2))), atan: (u) => pow(add(ONE, pow(u, TWO)), MINUS),
  sinh: (u) => fn('cosh', [u]), cosh: (u) => fn('sinh', [u]), tanh: (u) => pow(fn('cosh', [u]), num(-2)),
  asinh: (u) => pow(add(pow(u, TWO), ONE), num(-1, 2)), acosh: (u) => pow(sub(pow(u, TWO), ONE), num(-1, 2)), atanh: (u) => pow(sub(ONE, pow(u, TWO)), MINUS),
  ln: (u) => pow(u, MINUS), log10: (u) => pow(mul(u, fn('ln', [num(10)])), MINUS), log2: (u) => pow(mul(u, fn('ln', [TWO])), MINUS),
  abs: (u) => div(u, fn('abs', [u])),
};
export function diff(e: E, x: string): E {
  tick();
  if (!has(e, x)) return e.t === 'm' ? map(e, () => ZERO) : ZERO;
  switch (e.t) {
    case 's': return ONE;
    case '+': return add(...e.a.map((t) => diff(t, x)));
    case '*': return add(...e.a.map((f, i) => mul(diff(f, x), ...e.a.filter((_, j) => j !== i))));
    case '^': {
      if (!has(e.e, x)) return mul(e.e, pow(e.b, sub(e.e, ONE)), diff(e.b, x));
      if (!has(e.b, x)) return mul(e, fn('ln', [e.b]), diff(e.e, x));
      return mul(e, add(mul(diff(e.e, x), fn('ln', [e.b])), mul(e.e, diff(e.b, x), pow(e.b, MINUS))));
    }
    case 'fn': {
      const d = D1[e.name];
      if (!d || e.a.length !== 1) throw new MathError(`The derivative of ${e.name} is not known here.`);
      return mul(d(e.a[0]), diff(e.a[0], x));
    }
    case 'm': case '=': case 'l': return map(e, (v) => diff(v, x));
    default: return ZERO;
  }
}

// ---------- antiderivatives ----------
/** a and b where the expression is a·x + b with no x in a and b, a not 0. */
function linear(u: E, x: string): [E, E] | null {
  if (u.t === 's' && u.name === x) return [ONE, ZERO];
  if (!has(u, x)) return null;
  const c = coeffs(expand(u), x);
  return c && c.length === 2 ? [c[1], c[0]] : null;
}
const X = (x: string) => sym(x);
const lnOf = (u: E) => fn('ln', [u]);
/** ∫ 1/(a·x² + b·x + c) and ∫ 1/√(a·x² + b·x + c), by the sign of what stands under the root of the quadratic formula. */
function quadratic(c: E[], x: string, half: boolean): E | null {
  const [c0, c1, c2] = c, D = simplify(sub(pow(c1, TWO), mul(num(4), c2, c0))), lin = add(mul(TWO, c2, X(x)), c1);
  const dv = constant(D) ? toReal(D) : null, av = constant(c2) ? toReal(c2) : null;
  if (dv === null) return null;
  if (!half) {
    if (dv === 0) return div(num(-2), lin);
    if (dv < 0) { const r = sqrt(neg(D)); return mul(TWO, pow(r, MINUS), fn('atan', [div(lin, r)])); }
    const r = sqrt(D);
    return mul(pow(r, MINUS), sub(lnOf(sub(lin, r)), lnOf(add(lin, r))));
  }
  if (av === null || dv === 0) return null;
  if (av < 0) return dv > 0 ? mul(pow(neg(c2), num(-1, 2)), fn('asin', [div(neg(lin), sqrt(D))])) : null;
  if (dv < 0 && isZero(c1)) return mul(pow(c2, num(-1, 2)), fn('asinh', [mul(X(x), sqrt(div(c2, c0)))]));
  return mul(pow(c2, num(-1, 2)), lnOf(add(lin, mul(TWO, sqrt(c2), sqrt(fromCoeffs(c, X(x)))))));
}
/** The one-step table: a known function of a·x + b, and a few friends. */
function table(e: E, x: string): E | null {
  const v = X(x);
  if (e.t === 's') return mul(HALF, pow(v, TWO));
  if (e.t === '^') {
    const l = linear(e.b, x);
    if (l && !has(e.e, x)) return same(e.e, MINUS) ? div(lnOf(e.b), l[0]) : div(pow(e.b, add(e.e, ONE)), mul(add(e.e, ONE), l[0]));
    const le = linear(e.e, x);
    if (le && !has(e.b, x)) return e.b.t === 's' && e.b.name === 'e' ? div(e, le[0]) : div(e, mul(le[0], lnOf(e.b)));
    if (e.b.t === 'fn' && e.b.a.length === 1 && isInt(e.e)) {
      const u = e.b.a[0], a = linear(u, x), n = e.e.n, name = e.b.name;
      if (a) {
        if (n === -2n && name === 'cos') return div(fn('tan', [u]), a[0]);
        if (n === -2n && name === 'sin') return div(neg(div(fn('cos', [u]), fn('sin', [u]))), a[0]);
        if (n === -2n && name === 'cosh') return div(fn('tanh', [u]), a[0]);
        if (n === 2n && name === 'tan') return sub(div(fn('tan', [u]), a[0]), v);
        if (n === -1n && name === 'cos') return div(lnOf(add(div(ONE, fn('cos', [u])), fn('tan', [u]))), a[0]);
        if (n === -1n && name === 'sin') return div(lnOf(fn('tan', [mul(HALF, u)])), a[0]);
      }
    }
    if (!has(e.e, x) && (same(e.e, MINUS) || same(e.e, num(-1, 2)))) {
      const c = coeffs(expand(e.b), x);
      // With plain fractions as coefficients, 1/(quadratic) goes by partial fractions, which gives the tidier logarithms.
      if (c && c.length === 3 && !(same(e.e, MINUS) && c.every(isNum))) return quadratic(c, x, !same(e.e, MINUS));
    }
    // ∫ √q for a quadratic q: (2ax + b)·√q/(4a) + (4ac − b²)/(8a)·∫ 1/√q.
    if (same(e.e, HALF)) {
      const c = coeffs(expand(e.b), x);
      if (c && c.length === 3) { const rest = quadratic(c, x, true); if (rest) return add(mul(add(mul(TWO, c[2], v), c[1]), e, pow(mul(num(4), c[2]), MINUS)), mul(sub(mul(num(4), c[2], c[0]), pow(c[1], TWO)), pow(mul(num(8), c[2]), MINUS), rest)); }
    }
    return null;
  }
  if (e.t === 'fn' && e.a.length === 1) {
    const u = e.a[0], l = linear(u, x);
    if (!l) return null;
    const a = l[0], by = (F: E) => div(F, a);
    switch (e.name) {
      case 'sin': return by(neg(fn('cos', [u])));
      case 'cos': return by(fn('sin', [u]));
      case 'tan': return by(neg(lnOf(fn('cos', [u]))));
      case 'sinh': return by(fn('cosh', [u]));
      case 'cosh': return by(fn('sinh', [u]));
      case 'tanh': return by(lnOf(fn('cosh', [u])));
      case 'ln': return by(sub(mul(u, lnOf(u)), u));
      case 'log10': return by(div(sub(mul(u, lnOf(u)), u), lnOf(num(10))));
      case 'log2': return by(div(sub(mul(u, lnOf(u)), u), lnOf(TWO)));
      case 'asin': return by(add(mul(u, e), sqrt(sub(ONE, pow(u, TWO)))));
      case 'acos': return by(sub(mul(u, e), sqrt(sub(ONE, pow(u, TWO)))));
      case 'atan': return by(sub(mul(u, e), mul(HALF, lnOf(add(ONE, pow(u, TWO))))));
      case 'abs': return by(mul(HALF, u, e));
    }
  }
  return null;
}
/** Solves a square system of fractions; null when it has not exactly one answer. */
function solveQ(m: Num[][]): Num[] | null {
  const n = m.length, a = m.map((r) => r.slice());
  const qsub = (p: Num, f: Num, r: Num) => num(p.n * f.d * r.d - f.n * r.n * p.d, p.d * f.d * r.d);
  for (let col = 0; col < n; col++) {
    const p = a.findIndex((r, i) => i >= col && r[col].n !== 0n);
    if (p < 0) return null;
    [a[col], a[p]] = [a[p], a[col]];
    const lead = a[col][col];
    a[col] = a[col].map((v) => num(v.n * lead.d, v.d * lead.n));
    for (let i = 0; i < n; i++) if (i !== col && a[i][col].n !== 0n) { tick(n); const f = a[i][col]; a[i] = a[i].map((v, j) => qsub(v, f, a[col][j])); }
  }
  return a.map((r) => r[n]);
}
/** ∫ of a fraction of two polynomials with exact coefficients, by partial fractions. */
function rational(P: Q, Qd: Q, x: string): E | null {
  const v = X(x), [S, R] = pdivmod(P, Qd);
  const whole = add(...S.map((c, i) => mul(c, pow(v, num(i + 1)), num(1, i + 1))));
  if (!R.length) return whole;
  const { front, factors } = factorQ(Qd);
  if (factors.some(([w, k]) => w.length > 3 || (w.length === 3 && k > 1))) return null;
  // One unknown for every degree of the bottom: A/L^k for a linear factor, (B·x + C)/q for a quadratic one.
  const basis: { top: Q; w: bigint[]; k: number }[] = [];
  for (const [w, k] of factors) for (let j = 1; j <= k; j++) { basis.push({ top: [ONE], w, k: j }); if (w.length === 3) basis.push({ top: [ZERO, ONE], w, k: j }); }
  const n = Qd.length - 1;
  if (basis.length !== n) return null;
  const whole1 = Qd.map((c) => num(c.n * front.d, c.d * front.n));
  const cols = basis.map((b) => {
    let den: Q = [ONE];
    for (let j = 0; j < b.k; j++) den = pmul(den, b.w.map((c) => num(c)));
    return pmul(b.top, pdivmod(whole1, den)[0]);
  });
  const sol = solveQ(Array.from({ length: n }, (_, i) => [...cols.map((c) => c[i] ?? ZERO), num((R[i] ?? ZERO).n * front.d, (R[i] ?? ZERO).d * front.n)]));
  if (!sol) return null;
  const out: E[] = [whole];
  basis.forEach((b, i) => {
    const A = sol[i];
    if (A.n === 0n) return;
    const L = fromInts(b.w, v);
    if (b.w.length === 2) { const a = num(b.w[1]); out.push(b.k === 1 ? mul(A, pow(a, MINUS), lnOf(L)) : mul(A, pow(mul(a, num(1 - b.k)), MINUS), pow(L, num(1 - b.k)))); return; }
    const [c0, c1, c2] = b.w.map((c) => num(c));
    if (b.top.length === 2) { out.push(mul(A, div(HALF, c2), lnOf(L)), mul(neg(A), div(c1, mul(TWO, c2)), quadratic([c0, c1, c2], x, false)!)); return; }
    out.push(mul(A, quadratic([c0, c1, c2], x, false)!));
  });
  return add(...out);
}
function pmul(a: Q, b: Q): Q {
  const out: Num[] = Array.from({ length: a.length + b.length - 1 }, () => ZERO);
  a.forEach((p, i) => b.forEach((q, j) => { out[i + j] = num(out[i + j].n * p.d * q.d + p.n * q.n * out[i + j].d, out[i + j].d * p.d * q.d); }));
  return out;
}
const TRIG = new Set(['sin', 'cos']);
/** The parts of an expression that a substitution could name: what stands inside functions, under powers and above them. */
function inner(e: E, x: string, out: Map<string, E>): void {
  const take = (u: E) => { if (has(u, x) && !(u.t === 's') && !linearPlain(u, x)) out.set(key(u), u); };
  switch (e.t) {
    case '+': case '*': e.a.forEach((t) => inner(t, x, out)); break;
    case '^': take(e.b); take(e.e); if (e.b.t === 's' && e.b.name === 'e') take(e); inner(e.b, x, out); inner(e.e, x, out); break;
    case 'fn': take(e); e.a.forEach((t) => { take(t); inner(t, x, out); }); break;
  }
}
/** c·x: naming it changes nothing worth a try. */
const linearPlain = (u: E, x: string) => { const l = linear(u, x); return !!l && isZero(l[1]) && !unknowns(l[0]).length; };

function antiderivative(e: E, x: string, depth: number): E | null {
  tick(20);
  if (depth > 6) return null;
  const v = X(x);
  if (!has(e, x)) return mul(e, v);
  if (e.t === '+') { const parts = e.a.map((t) => antiderivative(t, x, depth)); return parts.every((p) => p) ? add(...(parts as E[])) : null; }
  if (e.t === '*') {
    const c = e.a.filter((f) => !has(f, x));
    if (c.length) { const r = antiderivative(mul(...e.a.filter((f) => has(f, x))), x, depth); return r && mul(...c, r); }
  }
  const direct = table(e, x);
  if (direct) return direct;
  // A fraction of two polynomials.
  const [n, d] = numden(e), pn = polyQ(n, x), pd = polyQ(d, x);
  if (pn && pd) { if (pd.length < 2) return antiderivative(expand(e), x, depth + 1); const r = rational(pn, pd, x); if (r) return r; }

  if (e.t === '^' && e.b.t === 'fn' && TRIG.has(e.b.name) && isInt(e.e) && e.e.n >= 2n && e.e.n <= 12n && linear(e.b.a[0], x)) {
    const u = e.b.a[0], s = e.b.name === 'sin', n2 = e.e.n;
    // An even power by the half-angle formula, an odd one by leaving one factor for the substitution.
    if (n2 % 2n === 0n) return antiderivative(expand(pow(mul(HALF, s ? sub(ONE, fn('cos', [mul(TWO, u)])) : add(ONE, fn('cos', [mul(TWO, u)]))), num(n2 / 2n))), x, depth + 1);
    const other = fn(s ? 'cos' : 'sin', [u]), w = sym('_u'), F = antiderivative(expand(pow(sub(ONE, pow(w, TWO)), num((n2 - 1n) / 2n))), '_u', depth + 1);
    return F && mul(s ? MINUS : ONE, pow(linear(u, x)![0], MINUS), subs(F, w, other));
  }
  if (e.t === '*') {
    const fs = e.a;
    // sin·cos, sin·sin, cos·cos of a·x + b: a sum of two by the product formulas.
    if (fs.length === 2 && fs.every((f) => f.t === 'fn' && TRIG.has(f.name) && linear(f.a[0], x))) {
      const [f, g] = fs as Extract<E, { t: 'fn' }>[], p = f.a[0], q2 = g.a[0];
      const sum = f.name === 'sin' && g.name === 'sin' ? sub(fn('cos', [sub(p, q2)]), fn('cos', [add(p, q2)])) : f.name === 'cos' && g.name === 'cos' ? add(fn('cos', [sub(p, q2)]), fn('cos', [add(p, q2)])) : f.name === 'sin' ? add(fn('sin', [add(p, q2)]), fn('sin', [sub(p, q2)])) : add(fn('sin', [add(p, q2)]), fn('sin', [sub(q2, p)]));
      return antiderivative(mul(HALF, sum), x, depth + 1);
    }
    // e^(a·x + c) times sin or cos of b·x + d.
    const ex = fs.find((f) => f.t === '^' && f.b.t === 's' && f.b.name === 'e' && linear(f.e, x)), tr = fs.find((f) => f.t === 'fn' && TRIG.has(f.name) && linear(f.a[0], x));
    if (fs.length === 2 && ex && tr && tr.t === 'fn' && ex.t === '^') {
      const a = linear(ex.e, x)![0], b = linear(tr.a[0], x)![0], u = tr.a[0], k = pow(add(pow(a, TWO), pow(b, TWO)), MINUS);
      return tr.name === 'sin' ? mul(ex, k, sub(mul(a, fn('sin', [u])), mul(b, fn('cos', [u])))) : mul(ex, k, add(mul(a, fn('cos', [u])), mul(b, fn('sin', [u]))));
    }
    // By parts. A polynomial times something whose antiderivatives never end: the polynomial goes down step by step.
    const poly = fs.filter((f) => (f.t === 's' && f.name === x) || (f.t === '^' && f.b.t === 's' && f.b.name === x && isInt(f.e) && f.e.n > 0n)), others = fs.filter((f) => !poly.includes(f));
    if (poly.length && others.length === 1) {
      const g = others[0], p = mul(...poly);
      const logLike = (g.t === 'fn' && ['ln', 'atan', 'asin', 'acos', 'log10', 'log2'].includes(g.name)) || (g.t === '^' && g.b.t === 'fn' && g.b.name === 'ln' && isInt(g.e) && g.e.n > 0n);
      if (logLike) { const P = antiderivative(p, x, depth + 1)!, rest = antiderivative(simplify(mul(P, diff(g, x))), x, depth + 1); return rest && sub(mul(P, g), rest); }
      let G: E | null = g, pk: E = p, s = 1;
      const out: E[] = [];
      for (let i = 0; i < 40 && G; i++) { G = table(G, x) ?? (depth < 3 ? antiderivative(G, x, depth + 3) : null); if (!G) break; out.push(s > 0 ? mul(pk, G) : neg(mul(pk, G))); pk = diff(pk, x); s = -s; if (isZero(pk)) return add(...out); }
    }
  }
  // ln(…)^n and friends alone: by parts with 1.
  if ((e.t === 'fn' && ['ln', 'atan', 'asin', 'acos'].includes(e.name)) || (e.t === '^' && e.b.t === 'fn' && e.b.name === 'ln' && isInt(e.e) && e.e.n > 0n && e.e.n < 8n)) {
    const rest = antiderivative(simplify(mul(v, diff(e, x))), x, depth + 1);
    if (rest) return sub(mul(v, e), rest);
  }
  // Substitution: with u a part of the expression, f(x) = g(u)·u′.
  const cand = new Map<string, E>();
  inner(e, x, cand);
  for (const u of [...cand.values()].slice(0, 12)) {
    let q2: E;
    try { q2 = simplify(div(e, diff(u, x))); } catch { continue; }
    const w = sym('_u');
    let g = subs(q2, u, w);
    // With u = e^x, e^(2x) is u² and e^(−x) is 1/u.
    if (has(g, x) && u.t === '^' && !has(u.b, x)) {
      const powers = (t: E): E => { if (t.t === '^' && same(t.b, u.b) && has(t.e, x)) { const k = simplify(div(t.e, u.e)); if (isNum(k)) return pow(w, k); } return t.t === 'n' || t.t === 'f' || t.t === 's' ? t : map(t, powers); };
      g = powers(q2);
    }
    if (has(g, x)) continue;
    const F = antiderivative(g, '_u', depth + 2);
    if (F) return subs(F, w, u);
  }
  const wide = expand(e);
  if (!same(wide, e)) return antiderivative(wide, x, depth + 2);
  return null;
}
const SAMPLE = [0.37, 1.13, -0.71, 2.29, 0.052, -2.6, 5.3];
/** True when F′ and f agree at the points where both have a value (and at two of them at least). */
function agrees(F: E, f: E, x: string): boolean {
  const others = Object.fromEntries(unknowns(add(f, F)).filter((n) => n !== x).map((n, i) => [n, 1.37 + 0.61 * i]));
  let seen = 0;
  for (const p of SAMPLE) {
    const h = 1e-5 * Math.max(1, Math.abs(p)), at = (t: number) => value(F, { ...others, [x]: t });
    const a = at(p - h), b = at(p + h), w = value(f, { ...others, [x]: p });
    if (![...a, ...b, ...w].every(Number.isFinite)) continue;
    const dr = (b[0] - a[0]) / (2 * h), di = (b[1] - a[1]) / (2 * h);
    if (Math.hypot(dr - w[0], di - w[1]) > 1e-4 * Math.max(1, Math.hypot(w[0], w[1]))) return false;
    seen++;
  }
  return seen >= 2;
}
/** An antiderivative of e in x, or null when the rules here find none. */
export function integrate(e: E, x: string): E | null {
  let F: E | null;
  try { F = antiderivative(simplify(e), x, 0); } catch (err) { if (err instanceof MathError && /too large/.test(err.message)) throw err; F = null; }
  if (!F) return null;
  F = simplify(F);
  return agrees(F, e, x) ? F : null;
}

// ---------- numbers where exact ways end ----------
/** ∫ from a to b as a decimal number (Simpson's rule, finer where the function bends). */
export function area(e: E, x: string, a: number, b: number): number {
  if (a === b) return 0;
  if (a > b) return -area(e, x, b, a);
  let f = compile(e, x);
  // An end at infinity is brought to a finite one: x = t/(1 − t²).
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    const g = f, lo = Number.isFinite(a) ? a : null, hi = Number.isFinite(b) ? b : null;
    if (lo !== null) { f = (t) => { const v = g(lo + t / (1 - t)) / ((1 - t) * (1 - t)); return Number.isFinite(v) ? v : 0; }; a = 0; b = 1; }
    else if (hi !== null) { f = (t) => { const v = g(hi - t / (1 - t)) / ((1 - t) * (1 - t)); return Number.isFinite(v) ? v : 0; }; a = 0; b = 1; }
    else { f = (t) => { const v = (g(t / (1 - t * t)) * (1 + t * t)) / ((1 - t * t) * (1 - t * t)); return Number.isFinite(v) ? v : 0; }; a = -1; b = 1; }
  }
  const safe = (t: number) => { const v = f(t); if (Number.isFinite(v)) return v; const w = f(t + (b - a) * 1e-9), u = f(t - (b - a) * 1e-9); return Number.isFinite(w) ? w : Number.isFinite(u) ? u : NaN; };
  let calls = 0;
  const go = (l: number, r: number, fl: number, fm: number, fr: number, whole: number, eps: number, depth: number): number => {
    const m = (l + r) / 2, lm = (l + m) / 2, rm = (m + r) / 2, flm = safe(lm), frm = safe(rm);
    if ((calls += 2) > 400_000) throw new MathError('This integral has no finite value, or the function has no value somewhere between the ends.');
    const left = ((m - l) / 6) * (fl + 4 * flm + fm), right = ((r - m) / 6) * (fm + 4 * frm + fr), both = left + right;
    if (depth <= 0 || Math.abs(both - whole) <= 15 * eps) return both + (both - whole) / 15;
    return go(l, m, fl, flm, fm, left, eps / 2, depth - 1) + go(m, r, fm, frm, fr, right, eps / 2, depth - 1);
  };
  let total = 0;
  const parts = 16, step = (b - a) / parts;
  for (let i = 0; i < parts; i++) { const l = a + i * step, r = l + step, fl = safe(l), fm = safe((l + r) / 2), fr = safe(r); total += go(l, r, fl, fm, fr, ((r - l) / 6) * (fl + 4 * fm + fr), 1e-11, 40); }
  if (!Number.isFinite(total)) throw new MathError('This integral has no finite value, or the function has no value somewhere between the ends.');
  return total;
}
/** Where a function of one unknown is zero between two ends: a look at many points, then halving. */
export function zeros(e: E, x: string, lo: number, hi: number, max = 400): number[] {
  const f = compile(e, x), out: number[] = [], N = 4000, step = (hi - lo) / N;
  const push = (r: number) => { if (!out.some((o) => Math.abs(o - r) < 1e-7 * Math.max(1, Math.abs(r)))) out.push(r); };
  let px = lo, pf = f(lo);
  for (let i = 1; i <= N && out.length < max; i++) {
    const cx = lo + i * step, cf = f(cx);
    if (pf === 0) push(px);
    else if (Number.isFinite(pf) && Number.isFinite(cf) && pf * cf < 0) {
      let a = px, b = cx, fa = pf;
      for (let k = 0; k < 80; k++) { const m = (a + b) / 2, fm = f(m); if (!Number.isFinite(fm)) break; if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
      const r = (a + b) / 2;
      // A jump through infinity (tan, 1/x) changes sign too, and is no zero.
      if (Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(pf), Math.abs(cf))) push(Math.abs(r) < 1e-12 ? 0 : r);
    }
    px = cx; pf = cf;
  }
  if (pf === 0) push(px);
  return out;
}

// ---------- limits ----------
const tryAt = (e: E, x: string, a: E): E | null => { try { const v = simplify(subs(e, sym(x), a)); const [re, im] = value(v); return Number.isFinite(re) && Number.isFinite(im) ? v : null; } catch { return null; } };
/** What the function comes close to, looked at with decimal numbers from one side. */
function creep(e: E, x: string, a: number, side: 1 | -1): number | null {
  const f = compile(e, x);
  const seen: number[] = [];
  for (const h of [1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8, 1e-9]) seen.push(Number.isFinite(a) ? f(a + side * h) : f((a > 0 ? 1 : -1) / h));
  const last = seen[seen.length - 1], before = seen[seen.length - 2], first = seen[1];
  if (!seen.slice(1).every(Number.isFinite)) { return seen.slice(3).every((v) => v === Infinity) ? Infinity : seen.slice(3).every((v) => v === -Infinity) ? -Infinity : null; }
  if (Math.abs(last) > 1e5 && Math.abs(last) > 50 * Math.abs(first) && Math.abs(last) > Math.abs(before)) return last > 0 ? Infinity : -Infinity;
  if (Math.abs(last - before) <= 1e-5 * Math.max(1, Math.abs(last)) && Math.abs(last - before) <= Math.abs(before - seen[seen.length - 3]) + 1e-9) return last;
  return null;
}
export interface Limit { value: E; /** Found with decimal numbers, not by rules. */ approx: boolean }
const snap = (v: number): E => (Number.isFinite(v) ? (Math.abs(v) < 1e-6 ? ZERO : (Math.abs(v - Math.round(v)) < 1e-5 ? num(Math.round(v)) : flt(Number(v.toPrecision(7))))) : v > 0 ? INF : neg(INF));
export function limit(e: E, x: string, a: E, side: 0 | 1 | -1 = 0): Limit {
  const inf = has(a, 'inf'), av = inf ? (key(a) === key(INF) ? Infinity : -Infinity) : toReal(a);
  if (av === null || (inf && !same(a, INF) && !same(a, neg(INF)))) throw new MathError('The place of a limit is a number, inf or -inf.');
  if (!inf) {
    const direct = tryAt(e, x, a);
    // A value at the place is the limit when the function comes close to it from near by as well.
    if (direct) { const near = creep(e, x, av, 1), v = toReal(direct); if (near === null || v === null || Math.abs(near - v) < 1e-4 * Math.max(1, Math.abs(v))) return { value: direct, approx: false }; }
    // 0/0 or ∞/∞: l'Hôpital's rule, a few times.
    let [n, d] = numden(simplify(e));
    for (let i = 0; i < 6; i++) {
      const nv = tryAt(n, x, a), dv = tryAt(d, x, a);
      if (!nv || !dv) break;
      // A gap that tidying closes ((x² − 1)/(x − 1) at 1) has the tidy value as its limit.
      if (!isZero(dv)) return { value: simplify(div(nv, dv)), approx: false };
      if (!isZero(nv)) break;
      n = diff(n, x); d = diff(d, x);
    }
  } else {
    // A fraction of polynomials far out: the highest powers decide.
    const [n, d] = numden(normal(e)), pn = polyQ(n, x), pd = polyQ(d, x);
    if (pn && pd && pn.length && pd.length) {
      if (pn.length < pd.length) return { value: ZERO, approx: false };
      const lead = num(pn[pn.length - 1].n * pd[pd.length - 1].d, pn[pn.length - 1].d * pd[pd.length - 1].n);
      if (pn.length === pd.length) return { value: lead, approx: false };
      const s = sign(lead) * (av < 0 && (pn.length - pd.length) % 2 ? -1 : 1);
      return { value: s > 0 ? INF : neg(INF), approx: false };
    }
  }
  const sides = inf ? [1 as const] : side ? [side] : [1 as const, -1 as const], seen = sides.map((s) => creep(e, x, av, s));
  if (seen.some((v) => v === null)) throw new MathError('This limit was not found.');
  if (seen.length === 2 && seen[0] !== seen[1] && (!Number.isFinite(seen[0]!) || !Number.isFinite(seen[1]!) || Math.abs(seen[0]! - seen[1]!) > 1e-5 * Math.max(1, Math.abs(seen[0]!)))) throw new MathError(`This limit does not exist: from the right the function goes to ${show(seen[0]!)}, from the left to ${show(seen[1]!)}. Ask for one side with limit(f, x, a, 'right').`.replace(", 'right'", ', right'));
  const exactV = knownNumber(seen[0]!);
  return { value: exactV ?? snap(seen[0]!), approx: Number.isFinite(seen[0]!) };
}
const show = (v: number) => (v === Infinity ? 'infinity' : v === -Infinity ? 'minus infinity' : String(Number(v.toPrecision(6))));
/** A decimal number that is plainly a well-known one. */
function knownNumber(v: number): E | null {
  if (!Number.isFinite(v)) return null;
  for (const [n, e] of [[Math.E, EU], [Math.PI, PI], [1 / Math.E, pow(EU, MINUS)], [Math.SQRT2, sqrt(TWO)], [Math.PI / 2, mul(HALF, PI)]] as [number, E][]) if (Math.abs(v - n) < 1e-6) return e;
  for (const d of [1, 2, 3, 4, 5, 6, 8, 10, 12]) { const k = v * d; if (Math.abs(k - Math.round(k)) < 1e-6 * d && Math.abs(k) < 1e6) return num(Math.round(k), d); }
  return null;
}

// ---------- series, sums ----------
export function taylor(e: E, x: string, a: E, order: number): E {
  if (order < 0 || order > 30) throw new MathError('The order of a series is between 0 and 30.');
  const out: E[] = [];
  let d = e, f = 1n;
  for (let k = 0; k <= order; k++) {
    if (k) { d = simplify(diff(d, x)); f *= BigInt(k); }
    const c = tryAt(d, x, a);
    if (!c) throw new MathError('The function or one of its derivatives has no value at this place.');
    out.push(mul(c, num(1, f), pow(sub(sym(x), a), num(k))));
  }
  return add(...out);
}
export function series(e: E, k: string, from: E, to: E, product: boolean): E {
  if (!isInt(from) || !isInt(to)) throw new MathError('The ends of a sum are whole numbers here.');
  if (to.n - from.n > 20_000n) throw new MathError('A sum can have 20,000 terms at most here.');
  const parts: E[] = [];
  for (let i = from.n; i <= to.n; i++) parts.push(subs(e, sym(k), num(i)));
  return product ? mul(...parts) : add(...parts);
}
