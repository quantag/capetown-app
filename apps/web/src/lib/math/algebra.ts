// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Algebra on the expressions of ./expr.ts: multiplying out, one fraction from many, polynomials with exact
 * coefficients (dividing, common divisors, factors with whole numbers, roots), and tidying a result to its shortest form.
 */
import { E, HALF, MINUS, MathError, Num, ONE, TWO, ZERO, add, div, fn, gcd, has, isInt, isNum, isNumeric, isOne, isZero, key, map, mul, neg, num, pow, same, setTidy, sign, size, sub, sym, tick, unknowns } from './expr';

// ---------- multiplying out ----------
const terms = (e: E): E[] => (e.t === '+' ? e.a : [e]);
function times(a: E[], b: E[]): E[] {
  tick(a.length * b.length);
  const out: E[] = [];
  for (const x of a) for (const y of b) out.push(mul(x, y));
  return terms(add(...out));
}
/** Every bracket multiplied out. */
export function expand(e: E): E {
  switch (e.t) {
    case '+': return add(...e.a.map(expand));
    case '*': {
      let out: E[] = [ONE];
      for (const f of e.a) out = times(out, terms(expand(f)));
      return add(...out);
    }
    case '^': {
      const b = expand(e.b), x = e.e.t === '+' || e.e.t === '*' ? expand(e.e) : e.e;
      if (isInt(x) && b.t === '+') {
        const n = x.n < 0n ? -x.n : x.n;
        if (n > 200n) throw new MathError('This power is too large to multiply out here.');
        let out: E[] = [ONE], sq = terms(b);
        for (let k = n; k > 0n; k >>= 1n) { if (k & 1n) out = times(out, sq); if (k > 1n) sq = times(sq, sq); }
        return x.n < 0n ? pow(add(...out), MINUS) : add(...out);
      }
      // a^(x + 2) is a²·a^x
      if (x.t === '+' && isInt(x.a[0])) return mul(pow(b, x.a[0]), pow(b, add(...x.a.slice(1))));
      return pow(b, x);
    }
    case 'fn': case 'm': case '=': case 'l': return map(e, expand);
    default: return e;
  }
}

/** The expression as one fraction: [what is above, what is below]. */
export function numden(e: E): [E, E] {
  switch (e.t) {
    case 'n': return [num(e.n), num(e.d)];
    case '+': {
      let n: E = ZERO, d: E = ONE;
      for (const t of e.a) {
        const [p, q] = numden(t);
        if (same(q, d)) n = add(n, p);
        else if (isNum(q) && isNum(d)) { const l = num((q.n * d.n) / gcd(q.n, d.n)); n = add(mul(n, div(l, d)), mul(p, div(l, q))); d = l; }
        else { n = add(mul(n, q), mul(p, d)); d = mul(d, q); }
      }
      return [n, d];
    }
    case '*': {
      const n: E[] = [], d: E[] = [];
      for (const f of e.a) { const [p, q] = numden(f); n.push(p); d.push(q); }
      return [mul(...n), mul(...d)];
    }
    case '^': {
      const lead = e.e.t === '*' ? e.e.a[0] : e.e;
      if (isNumeric(lead) && sign(lead) < 0) { const [p, q] = numden(pow(e.b, neg(e.e))); return [q, p]; }
      if (isInt(e.e)) { const [p, q] = numden(e.b); return [pow(p, e.e), pow(q, e.e)]; }
      return [e, ONE];
    }
    default: return [e, ONE];
  }
}

// ---------- polynomials ----------
/** The coefficients of a multiplied-out expression as a polynomial in `x`, lowest first; null if it is none. */
export function coeffs(e: E, x: string): E[] | null {
  const out: E[][] = [];
  for (const t of terms(e)) {
    let deg = 0;
    const rest: E[] = [];
    for (const f of t.t === '*' ? t.a : [t]) {
      if (f.t === 's' && f.name === x) deg += 1;
      else if (f.t === '^' && f.b.t === 's' && f.b.name === x && isInt(f.e) && f.e.n > 0n && f.e.n <= 500n) deg += Number(f.e.n);
      else if (has(f, x)) return null;
      else rest.push(f);
    }
    (out[deg] ??= []).push(mul(...rest));
  }
  return Array.from(out, (c) => (c ? add(...c) : ZERO));
}
export const fromCoeffs = (c: E[], x: E): E => add(...c.map((k, i) => mul(k, pow(x, num(i)))));
export type Q = Num[];
/** A polynomial in `x` with fractions as coefficients, or null. */
export function polyQ(e: E, x: string): Q | null {
  const c = coeffs(expand(e), x);
  return c && c.every(isNum) ? (c as Q) : null;
}
const q = { add: (a: Num, b: Num) => num(a.n * b.d + b.n * a.d, a.d * b.d), mul: (a: Num, b: Num) => num(a.n * b.n, a.d * b.d), div: (a: Num, b: Num) => num(a.n * b.d, a.d * b.n), neg: (a: Num) => num(-a.n, a.d) };
const trim = (p: Q): Q => { let n = p.length; while (n && p[n - 1].n === 0n) n--; return n === p.length ? p : p.slice(0, n); };
const deg = (p: Q) => p.length - 1;
export function pdivmod(a: Q, b: Q): [Q, Q] {
  if (!b.length) throw new MathError('Division by zero.');
  const r = a.slice(), out: Q = [];
  for (let i = r.length - b.length; i >= 0; i--) {
    tick(b.length);
    const f = q.div(r[i + b.length - 1], b[b.length - 1]);
    out[i] = f;
    if (f.n !== 0n) for (let j = 0; j < b.length; j++) r[i + j] = q.add(r[i + j], q.neg(q.mul(f, b[j])));
  }
  return [trim(Array.from(out, (c) => c ?? ZERO)), trim(r.slice(0, b.length - 1))];
}
const monic = (p: Q): Q => (p.length ? p.map((c) => q.div(c, p[p.length - 1])) : p);
export function pgcd(a: Q, b: Q): Q {
  a = trim(a); b = trim(b);
  while (b.length) { [a, b] = [b, pdivmod(a, b)[1]]; if (b.length) b = monic(b); }
  return monic(a);
}
const pderiv = (p: Q): Q => p.slice(1).map((c, i) => q.mul(c, num(i + 1)));
const peval = (p: Q, x: Num): Num => p.reduceRight((s, c) => q.add(q.mul(s, x), c), ZERO);
/** The polynomial as a fraction in front and whole coefficients with no common divisor, the highest one positive. */
function primitive(p: Q): [Num, bigint[]] {
  let l = 1n, g = 0n;
  for (const c of p) l = (l * c.d) / gcd(l, c.d);
  const w = p.map((c) => (c.n * l) / c.d);
  for (const c of w) g = gcd(g, c);
  if (g === 0n) return [ZERO, []];
  if (w[w.length - 1] < 0n) g = -g;
  return [num(g, l), w.map((c) => c / g)];
}
const toQ = (w: bigint[]): Q => w.map((c) => num(c));
function divisors(n: bigint, max = 3000): bigint[] | null {
  if (n < 0n) n = -n;
  if (n === 0n) return null;
  let out = [1n], left = n;
  for (let f = 2n; f * f <= left && f < 200_000n; f += f === 2n ? 1n : 2n) {
    if (left % f) continue;
    const had = out.length; let p = 1n;
    while (left % f === 0n) { left /= f; p *= f; for (let i = 0; i < had; i++) out.push(out[i] * p); }
    if (out.length > max) return null;
  }
  if (left > 1n) out = out.concat(out.map((d) => d * left));
  return out.length > max ? null : out;
}
/** The roots that are fractions, each once. */
function rationalRoots(w: bigint[]): Num[] {
  const out: Num[] = [];
  let p = w;
  if (p[0] === 0n) { out.push(ZERO); while (p[0] === 0n) p = p.slice(1); }
  if (p.length < 2) return out;
  const top = divisors(p[p.length - 1]), low = divisors(p[0]);
  if (!top || !low || top.length * low.length > 40_000) return out;
  const P = toQ(p), seen = new Set<string>();
  for (const a of low) for (const b of top) {
    if (gcd(a, b) !== 1n) continue;
    for (const s of [1n, -1n]) { tick(p.length); const r = num(s * a, b), id = key(r); if (!seen.has(id) && peval(P, r).n === 0n) { seen.add(id); out.push(r); } }
  }
  return out;
}
/** Parts with no repeated factor, each with how often it stands in the polynomial. */
function squareFree(p: Q): [Q, number][] {
  const out: [Q, number][] = [];
  let c = pgcd(p, pderiv(p)), w = pdivmod(p, c)[0];
  for (let i = 1; deg(w) > 0 && i < 600; i++) {
    const y = pgcd(w, c), z = pdivmod(w, y)[0];
    if (deg(z) > 0) out.push([z, i]);
    w = y; c = pdivmod(c, y)[0];
  }
  return out;
}
/** A factor of degree two with whole coefficients, if a search of a sensible size finds one. */
function quadraticFactor(w: bigint[]): bigint[] | null {
  const n = w.length - 1, L = w[n], C = w[0];
  if (n < 4 || C === 0n) return null;
  const as = divisors(L, 60), cs = divisors(C, 200);
  if (!as || !cs) return null;
  let bound = 1;
  for (const c of w) bound = Math.max(bound, 1 + Math.abs(Number(c) / Number(L)));
  if (!Number.isFinite(bound) || bound > 400) return null;
  const P = toQ(w), at1 = w.reduce((s, c) => s + c, 0n), atm1 = w.reduce((s, c, i) => s + (i % 2 ? -c : c), 0n);
  let tries = 0;
  for (const a of as) {
    const bmax = BigInt(Math.ceil(2 * bound * Number(a)));
    for (const c0 of cs) for (const c of [c0, -c0]) for (let b = -bmax; b <= bmax; b++) {
      if (++tries > 150_000) return null;
      const v1 = a + b + c, v2 = a - b + c;
      if ((v1 === 0n ? at1 !== 0n : at1 % v1 !== 0n) || (v2 === 0n ? atm1 !== 0n : atm1 % v2 !== 0n)) continue;
      tick(n);
      if (!pdivmod(P, toQ([c, b, a]))[1].length) return [c, b, a];
    }
  }
  return null;
}
/** A polynomial with fractions as a number in front and factors with whole coefficients, each with its count. */
export function factorQ(p: Q): { front: Num; factors: [bigint[], number][] } {
  p = trim(p);
  const [front, w] = primitive(p), factors: [bigint[], number][] = [];
  if (w.length < 2) return { front: p.length ? p[0] : ZERO, factors };
  for (const [part, count] of squareFree(toQ(w))) {
    let left = primitive(part)[1];
    for (const r of rationalRoots(left)) { const f = [-r.n, r.d]; factors.push([f, count]); left = primitive(pdivmod(toQ(left), toQ(f))[0])[1]; }
    for (let two; left.length > 4 && (two = quadraticFactor(left));) { factors.push([two, count]); left = primitive(pdivmod(toQ(left), toQ(two))[0])[1]; }
    if (left.length > 1) factors.push([left, count]);
  }
  factors.sort((a, b) => a[0].length - b[0].length || (a[0].join() < b[0].join() ? 1 : -1));
  return { front, factors };
}
/** The whole number in its primes, smallest first; null when that would take too long. */
export function primes(n: bigint): [bigint, number][] | null {
  const out: [bigint, number][] = [];
  let left = n < 0n ? -n : n;
  for (let f = 2n; f * f <= left; f += f === 2n ? 1n : 2n) {
    if (f > 3_000_000n) return null;
    let k = 0;
    while (left % f === 0n) { left /= f; k++; }
    if (k) out.push([f, k]);
  }
  if (left > 1n) out.push([left, 1]);
  return out;
}
/** All roots of a polynomial as decimal numbers, complex ones too (Durand and Kerner's way). */
export function numericRoots(p: Q): [number, number][] {
  const c = p.map((x) => Number(x.n) / Number(x.d)), n = c.length - 1, lead = c[n];
  const a = c.map((x) => x / lead);
  let z: [number, number][] = Array.from({ length: n }, (_, k) => { const r = 1 + Math.max(...a.slice(0, n).map(Math.abs)), t = (2 * Math.PI * k) / n + 0.4; return [0.6 * r * Math.cos(t), 0.6 * r * Math.sin(t)]; });
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    z = z.map((zi, i) => {
      let pr = 1, pi = 0;
      for (let k = n - 1; k >= 0; k--) { const r = pr * zi[0] - pi * zi[1] + a[k]; pi = pr * zi[1] + pi * zi[0]; pr = r; }
      let dr = 1, di = 0;
      for (let j = 0; j < n; j++) if (j !== i) { const x = zi[0] - z[j][0], y = zi[1] - z[j][1], r = dr * x - di * y; di = dr * y + di * x; dr = r; }
      const m = dr * dr + di * di || 1e-300, sr = (pr * dr + pi * di) / m, si = (pi * dr - pr * di) / m;
      moved = Math.max(moved, Math.abs(sr) + Math.abs(si));
      return [zi[0] - sr, zi[1] - si];
    });
    if (moved < 1e-15) break;
  }
  return z.map(([r, i]): [number, number] => [Math.abs(r) < 1e-12 ? 0 : r, Math.abs(i) < 1e-9 * Math.max(1, Math.abs(r)) ? 0 : i]).sort((x, y) => (x[1] === 0 ? 0 : 1) - (y[1] === 0 ? 0 : 1) || x[0] - y[0] || x[1] - y[1]);
}
export const fromInts = (w: bigint[], x: E): E => fromCoeffs(toQ(w), x);

/** The expression as a product of factors with whole coefficients, where it is a polynomial in one unknown. */
export function factor(e: E): E {
  if (e.t === 'm' || e.t === '=' || e.t === 'l') return map(e, factor);
  const [n, d] = numden(e), names = unknowns(e);
  if (names.length !== 1) {
    // Several unknowns: what all terms share comes out in front, and a quadratic in one of them splits where its roots are plain.
    const x = expand(e), ts = terms(x);
    if (ts.length < 2) return x;
    const out = common(ts), rest = isOne(out) ? x : add(...ts.map((t) => div(t, out)));
    const parts: E[] = isOne(out) ? [] : out.t === '*' ? out.a.slice() : [out];
    let split: E[] | null = null;
    for (const v of unknowns(rest)) {
      const c = coeffs(rest, v);
      if (!c || c.length !== 3) continue;
      const D = expand(sub(pow(c[1], TWO), mul(num(4), c[2], c[0]))), r = wholeRoot(D);
      if (!r) continue;
      const r1 = normal(div(sub(neg(c[1]), r), mul(TWO, c[2]))), r2 = normal(div(add(neg(c[1]), r), mul(TWO, c[2])));
      const [n1, d1] = numden(r1), [n2, d2] = numden(r2), lead = normal(div(c[2], mul(d1, d2)));
      if (unknowns(d1).length || unknowns(d2).length) continue;
      split = [...(isOne(lead) ? [] : [lead]), sub(mul(d1, sym(v)), n1), sub(mul(d2, sym(v)), n2)];
      break;
    }
    if (!split && !parts.length) return x;
    const all = [...parts, ...(split ?? [rest])];
    if (split && split.length === 2 && same(split[0], split[1])) return mul(...parts, pow(split[0], TWO));
    return all.length === 1 ? all[0] : ({ t: '*', a: all } as E);
  }
  const x = names[0], pn = polyQ(n, x), pd = polyQ(d, x);
  if (!pn || !pd) return e;
  const build = (p: Q): [Num, E[]] => { const f = factorQ(p); return [f.front, f.factors.map(([w, k]) => pow(fromInts(w, sym(x)), num(k)))]; };
  const [fn_, ns] = build(pn), [fd, ds] = build(pd), front = q.div(fn_, fd);
  // Kept as it is written: the tidy form would multiply a lone bracket out again.
  const parts = [...ns, ...ds.map((f) => pow(f, MINUS))];
  if (!parts.length) return front;
  if (parts.length === 1 && isOne(front)) return parts[0];
  if (parts.length === 1 && parts[0].t === '+') return { t: '*', a: [front, parts[0]] };
  return mul(front, ...parts);
}

/** The root of a square that is plain to see: one term with even powers, or a number. */
function wholeRoot(D: E): E | null {
  if (isZero(D)) return ZERO;
  if (D.t === '+') { const names = unknowns(D); if (names.length !== 1) return null; const p = polyQ(D, names[0]); if (!p) return null; const f = factorQ(p), k = pow(f.front, HALF); if (!isNum(k) || f.factors.some(([, c]) => c % 2)) return null; return mul(k, ...f.factors.map(([w, c]) => pow(fromInts(w, sym(names[0])), num(c / 2)))); }
  const out: E[] = [];
  for (const f of D.t === '*' ? D.a : [D]) {
    if (isNum(f)) { const r = pow(f, HALF); if (!isNum(r)) return null; out.push(r); }
    else if (f.t === '^' && isInt(f.e) && f.e.n % 2n === 0n) out.push(pow(f.b, num(f.e.n / 2n)));
    else return null;
  }
  return mul(...out);
}

// ---------- tidying ----------
/** One fraction with everything multiplied out and, with one unknown, the common factors of top and bottom cancelled. */
export function normal(e: E): E {
  if (e.t === 'm' || e.t === '=' || e.t === 'l') return map(e, normal);
  let [n, d] = numden(e);
  n = expand(n); d = expand(d);
  if (isZero(n)) return ZERO;
  if (isNum(d)) return div(n, d);
  const names = unknowns(d);
  if (names.length === 1) {
    const pn = polyQ(n, names[0]), pd = polyQ(d, names[0]);
    if (pn && pd) {
      const g = pgcd(pn, pd), a = pdivmod(pn, g)[0], b = pdivmod(pd, g)[0], [k, w] = primitive(b), x = sym(names[0]);
      return div(fromCoeffs(a.map((c) => q.div(c, k)), x), fromInts(w, x));
    }
  }
  if (same(n, d)) return ONE;
  // What all terms above and all terms below share is cancelled first: a²·d/(a³·d − a²·b·c) loses its a².
  const cn = common(terms(n)), cd = common(terms(d)), front = div(cn, cd);
  if (!isOne(cn)) n = add(...terms(n).map((t) => div(t, cn)));
  if (!isOne(cd)) d = add(...terms(d).map((t) => div(t, cd)));
  if (same(n, d)) return front;
  if (same(n, neg(d))) return neg(front);
  if (d.t !== '+') return add(...terms(n).map((t) => mul(front, div(t, d))));
  // Divides without a rest when the top is a multiple of the bottom.
  const whole = wholeQuotient(n, d);
  if (whole) return expand(mul(front, whole));
  const back = wholeQuotient(d, n);
  if (back) return div(front, back);
  return mul(front, n, pow(d, MINUS));
}
/** The number and the powers of letters that every one of the terms holds. */
function common(ts: E[]): E {
  let g = 0n, l = 1n;
  const shared = new Map<string, [E, bigint]>();
  ts.forEach((t, i) => {
    const k = t.t === '*' && isNum(t.a[0]) ? t.a[0] : isNum(t) ? t : ONE;
    g = gcd(g, k.n); l = (l * k.d) / gcd(l, k.d);
    const here = new Map<string, [E, bigint]>();
    for (const f of t.t === '*' ? t.a : [t]) { const p = f.t === '^' && isInt(f.e) && f.e.n > 0n ? f.e.n : 1n, b = p > 1n ? (f as { b: E }).b : f; if (!isNumeric(b)) here.set(key(b), [b, p]); }
    if (i === 0) for (const [id, v] of here) shared.set(id, v);
    else for (const [id, v] of [...shared]) { const h = here.get(id); if (!h) shared.delete(id); else if (h[1] < v[1]) shared.set(id, [v[0], h[1]]); }
  });
  return mul(num(g || 1n, l), ...[...shared.values()].map(([b, p]) => pow(b, num(p))));
}
/** n/d when d divides n as polynomials in one of the unknowns, with a quotient free of fractions in the others. */
function wholeQuotient(n: E, d: E): E | null {
  for (const x of unknowns(d)) {
    const a = coeffs(n, x), b = coeffs(d, x);
    if (!a || !b || b.length < 2 || a.length < b.length || b.length > 12 || a.length > 40) continue;
    const r = a.slice(), out: E[] = [], lead = b[b.length - 1];
    if (unknowns(lead).length) continue;
    for (let i = r.length - b.length; i >= 0; i--) { const f = expand(div(r[i + b.length - 1], lead)); out[i] = f; for (let j = 0; j < b.length; j++) r[i + j] = expand(sub(r[i + j], mul(f, b[j]))); }
    if (r.every(isZero)) return expand(fromCoeffs(Array.from(out, (c) => c ?? ZERO), sym(x)));
    return null;
  }
  return null;
}
/** sin² put in terms of cos², or the other way round. */
function pythagoras(e: E, from: 'sin' | 'cos'): E {
  const to = from === 'sin' ? 'cos' : 'sin';
  const go = (x: E): E => {
    if (x.t === '^' && x.b.t === 'fn' && x.b.name === from && isInt(x.e) && x.e.n >= 2n) { const u = map(x.b.a[0], go); return mul(sub(ONE, pow(fn(to, [u]), TWO)), pow(fn(from, [u]), num(x.e.n - 2n))); }
    return x.t === 'n' || x.t === 'f' || x.t === 's' ? x : map(x, go);
  };
  return go(e);
}
const hasFn = (e: E, names: string[]): boolean => (e.t === 'fn' && names.includes(e.name)) || (e.t === '+' || e.t === '*' || e.t === 'fn' ? e.a.some((x) => hasFn(x, names)) : e.t === '^' ? hasFn(e.b, names) || hasFn(e.e, names) : false);
const tanOut = (e: E): E => (e.t === 'fn' && e.name === 'tan' ? div(fn('sin', [tanOut(e.a[0])]), fn('cos', [tanOut(e.a[0])])) : e.t === 'n' || e.t === 'f' || e.t === 's' ? e : map(e, tanOut));
/** Roots of the same kind under one root where numbers allow it, and a root below turned into one above. */
function roots(e: E): E {
  // (a + b·√c) below a fraction: multiply by the other one.
  const [n, d] = numden(e);
  if (d.t === '+' && d.a.length === 2 && !unknowns(d).length) {
    const sq = d.a.filter((t) => (t.t === '^' && same(t.e, HALF) && isNum(t.b)) || (t.t === '*' && t.a.length === 2 && isNum(t.a[0]) && t.a[1].t === '^' && same(t.a[1].e, HALF) && isNum(t.a[1].b)));
    if (sq.length && d.a.every((t) => isNum(t) || sq.includes(t))) { const other = sub(d.a[0], d.a[1]), below = expand(mul(d, other)); if (isNum(below) && !isZero(below)) return div(expand(mul(n, other)), below); }
  }
  return e;
}
/** The shortest of the forms this tool knows for an expression. */
export function simplify(e: E): E {
  if (e.t === 'n' || e.t === 'f' || e.t === 's') return e;
  if (e.t === 'm' || e.t === '=' || e.t === 'l') return map(e, simplify);
  const inner = e.t === 'fn' ? fn(e.name, e.a.map(simplify)) : e.t === '^' ? pow(simplify(e.b), simplify(e.e)) : e;
  const tries: E[] = [inner];
  const attempt = (f: () => E) => { try { tries.push(f()); } catch (x) { if (x instanceof MathError && /zero/.test(x.message)) throw x; } };
  attempt(() => expand(inner));
  attempt(() => normal(inner));
  attempt(() => roots(inner));
  if (hasFn(inner, ['sin', 'cos', 'tan'])) {
    const flat = hasFn(inner, ['tan']) ? tanOut(inner) : inner;
    if (flat !== inner) attempt(() => normal(flat));
    attempt(() => normal(pythagoras(flat, 'sin')));
    attempt(() => normal(pythagoras(flat, 'cos')));
  }
  let best = tries[0], n = weight(best);
  for (const t of tries.slice(1)) { const k = weight(t); if (k < n) { best = t; n = k; } }
  return best;
}
/** How long an expression is to read; a fraction below counts a little more than the same above. */
const weight = (e: E): number => size(e) + (e.t === '*' ? e.a.filter((x) => x.t === '^' && isNumeric(x.e) && sign(x.e) < 0 && x.b.t === '+').length : 0);
setTidy(normal);
