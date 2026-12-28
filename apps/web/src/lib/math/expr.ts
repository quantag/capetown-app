// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the Math tool works with: expressions in exact numbers. A fraction stays a fraction, a root stays a root, and
 * a decimal number is only made where somebody writes one or asks for it. Everything is built through add, mul, pow
 * and fn, which keep an expression in one tidy form (2·x + x is 3·x the moment it is made), so two expressions that
 * are equal after tidying have the same key().
 *
 * All of it is our own code and runs in the page: nothing is sent anywhere, and nothing is evaluated as a program.
 */
export type Num = { t: 'n'; n: bigint; d: bigint };
export type Flt = { t: 'f'; v: number };
export type Sym = { t: 's'; name: string };
export type Add = { t: '+'; a: E[] };
export type Mul = { t: '*'; a: E[] };
export type Pow = { t: '^'; b: E; e: E };
export type Fn = { t: 'fn'; name: string; a: E[] };
export type Mat = { t: 'm'; rows: E[][] };
export type Eq = { t: '='; l: E; r: E };
export type List = { t: 'l'; a: E[] };
export type E = Num | Flt | Sym | Add | Mul | Pow | Fn | Mat | Eq | List;

/** Something the person can be told as it is. */
export class MathError extends Error { constructor(m: string) { super(m); this.name = 'MathError'; } }

// A sum that never ends must not freeze the page: every step counts, and a command has so many.
let steps = 0, limit = 400_000;
// A line is also cut by the clock, so that no worksheet, typed here or arrived from another device, holds the page.
const WORK_MS = 4000;
let until = 0;
let looked = 0;
export const startWork = (max = 400_000): void => { steps = 0; limit = max; looked = 0; until = Date.now() + WORK_MS; };
export const tick = (n = 1): void => {
  if ((steps += n) > limit) throw new MathError('This is too large to work out here.');
  if (steps - looked >= 256) { looked = steps; if (Date.now() > until) throw new MathError('This takes too long to work out here.'); }
};

// ---------- numbers ----------
const abs = (a: bigint) => (a < 0n ? -a : a);
export function gcd(a: bigint, b: bigint): bigint { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a; }
const BIG = 1n << 20000n;
export function num(n: bigint | number, d: bigint | number = 1n): Num {
  let p = BigInt(n), q = BigInt(d);
  if (q === 0n) throw new MathError('Division by zero.');
  if (q < 0n) { p = -p; q = -q; }
  const g = gcd(p, q) || 1n;
  if (g !== 1n) { p /= g; q /= g; }
  if (abs(p) > BIG || q > BIG) throw new MathError('This number is too large to work out here.');
  return { t: 'n', n: p, d: q };
}
export const ZERO = num(0), ONE = num(1), TWO = num(2), MINUS = num(-1), HALF = num(1, 2);
export const flt = (v: number): Flt => ({ t: 'f', v });
export const sym = (name: string): Sym => ({ t: 's', name });
export const PI = sym('pi'), EU = sym('e'), IM = sym('i'), INF = sym('inf');
/** Names that are numbers, not unknowns. */
export const CONSTANTS = new Set(['pi', 'e', 'i', 'inf']);
export const isNum = (e: E): e is Num => e.t === 'n';
export const isInt = (e: E): e is Num & { d: 1n } => e.t === 'n' && e.d === 1n;
export const isNumeric = (e: E): e is Num | Flt => e.t === 'n' || e.t === 'f';
export const isZero = (e: E) => (e.t === 'n' && e.n === 0n) || (e.t === 'f' && e.v === 0);
export const isOne = (e: E) => e.t === 'n' && e.n === 1n && e.d === 1n;
export const toFloat = (x: Num | Flt): number => {
  if (x.t === 'f') return x.v;
  const v = Number(x.n) / Number(x.d);
  if (Number.isFinite(v) || x.d === 1n) return v;
  // Both too long for a float: shorten them together.
  const cut = BigInt(Math.max(x.n.toString(2).length, x.d.toString(2).length) - 1000);
  return Number(x.n >> cut) / Number(x.d >> cut);
};
/** A float that is a whole number or a short fraction of the kind people type (0.5, 0.25) becomes exact again where that is asked for. */
export function exact(v: number): Num | null {
  if (!Number.isFinite(v)) return null;
  if (Number.isInteger(v) && Math.abs(v) < 2 ** 53) return num(BigInt(v));
  for (const d of [2, 4, 5, 8, 10, 20, 25, 50, 100, 1000, 10000]) { const n = v * d; if (Math.abs(n - Math.round(n)) < 1e-9 * Math.max(1, Math.abs(n)) && Math.abs(n) < 2 ** 50) return num(BigInt(Math.round(n)), BigInt(d)); }
  return null;
}
const addN = (a: Num | Flt, b: Num | Flt): Num | Flt => (a.t === 'n' && b.t === 'n' ? num(a.n * b.d + b.n * a.d, a.d * b.d) : flt(toFloat(a) + toFloat(b)));
const mulN = (a: Num | Flt, b: Num | Flt): Num | Flt => (a.t === 'n' && b.t === 'n' ? num(a.n * b.n, a.d * b.d) : flt(toFloat(a) * toFloat(b)));
export const sign = (x: Num | Flt): number => (x.t === 'n' ? (x.n > 0n ? 1 : x.n < 0n ? -1 : 0) : Math.sign(x.v));
export const cmpNum = (a: Num, b: Num): number => { const x = a.n * b.d - b.n * a.d; return x > 0n ? 1 : x < 0n ? -1 : 0; };

// ---------- keys ----------
const keys = new WeakMap<object, string>();
/** The same for two expressions that are the same. */
export function key(e: E): string {
  let k = keys.get(e);
  if (k !== undefined) return k;
  switch (e.t) {
    case 'n': k = e.d === 1n ? `${e.n}` : `${e.n}/${e.d}`; break;
    case 'f': k = `~${e.v}`; break;
    case 's': k = e.name; break;
    case '+': k = `(+ ${e.a.map(key).join(' ')})`; break;
    case '*': k = `(* ${e.a.map(key).join(' ')})`; break;
    case '^': k = `(^ ${key(e.b)} ${key(e.e)})`; break;
    case 'fn': k = `(${e.name} ${e.a.map(key).join(' ')})`; break;
    case 'm': k = `[${e.rows.map((r) => r.map(key).join(' ')).join(';')}]`; break;
    case '=': k = `(= ${key(e.l)} ${key(e.r)})`; break;
    case 'l': k = `{${e.a.map(key).join(' ')}}`; break;
  }
  keys.set(e, k!);
  return k!;
}
export const same = (a: E, b: E) => a === b || key(a) === key(b);
const order = (a: E, b: E) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; };

// ---------- sums ----------
/** A term as a number times the rest: 3·x·y is [3, x·y]. */
export function split(e: E): [Num | Flt, E] {
  if (isNumeric(e)) return [e, ONE];
  if (e.t === '*' && isNumeric(e.a[0])) return [e.a[0], e.a.length === 2 ? e.a[1] : { t: '*', a: e.a.slice(1) }];
  return [ONE, e];
}
const noTables = (e: E) => { if (e.t === '=' || e.t === 'l') throw new MathError(e.t === '=' ? 'An equation cannot be part of a sum or a product. Use its two sides.' : 'A list cannot be part of a sum or a product.'); };

export function add(...terms: E[]): E {
  tick(terms.length);
  let c: Num | Flt = ZERO, mat: Mat | null = null;
  const rest = new Map<string, [Num | Flt, E]>();
  const take = (e: E) => {
    if (isNumeric(e)) { c = addN(c, e); return; }
    if (e.t === '+') { for (const x of e.a) take(x); return; }
    if (e.t === 'm') { mat = mat ? matZip(mat, e, add) : e; return; }
    noTables(e);
    const [k, r] = split(e), id = key(r), had = rest.get(id);
    rest.set(id, [had ? addN(had[0], k) : k, r]);
  };
  for (const e of terms) take(e);
  const out: E[] = [];
  for (const [k, r] of rest.values()) if (!isZero(k)) out.push(isOne(k) ? r : timesNum(k, r));
  out.sort(order);
  if (!isZero(c)) out.unshift(c);
  const sum: E = !out.length ? ((c as Num | Flt).t === 'f' ? c : ZERO) : out.length === 1 ? out[0] : { t: '+', a: out };
  if (mat) return isZero(sum) ? mat : matMap(mat, (x) => add(x, sum));
  return sum;
}
/** A number times something that is not a number and not a sum of numbers. */
function timesNum(k: Num | Flt, r: E): E {
  if (r.t === '*') return { t: '*', a: [k, ...r.a] };
  return { t: '*', a: [k, r] };
}
export const neg = (e: E): E => mul(MINUS, e);
export const sub = (a: E, b: E): E => add(a, neg(b));

// ---------- products ----------
const baseExp = (e: E): [E, E] => (e.t === '^' ? [e.b, e.e] : [e, ONE]);

export function mul(...factors: E[]): E {
  tick(factors.length);
  let c: Num | Flt = ONE;
  const mats: Mat[] = [];
  const groups = new Map<string, [E, E[]]>();
  const take = (e: E) => {
    if (isNumeric(e)) { c = mulN(c, e); return; }
    if (e.t === '*') { for (const x of e.a) take(x); return; }
    if (e.t === 'm') { mats.push(e); return; }
    noTables(e);
    const [b, x] = baseExp(e), id = key(b), had = groups.get(id);
    if (had) had[1].push(x); else groups.set(id, [b, [x]]);
  };
  for (const e of factors) take(e);
  if (isZero(c) && !mats.length) { for (const [b, xs] of groups.values()) if (xs.some((x) => isNumeric(x) && sign(x) < 0) && isZero(b)) throw new MathError('Division by zero.'); return c; }
  const out: E[] = [];
  let again = false;
  for (const [b, xs] of groups.values()) {
    const p = xs.length === 1 ? (isOne(xs[0]) ? b : pow(b, xs[0])) : pow(b, add(...xs));
    if (isNumeric(p)) c = mulN(c, p);
    else { if (p.t === '*' || xs.length > 1) again = again || p.t === '*' || (p.t === '^' ? !same(p.b, b) : !same(p, b)); out.push(p); }
  }
  // Roots of the same kind go under one root: √2·√3 is √6, and √2·√8 is 4.
  const rootsOf = new Map<string, number[]>();
  out.forEach((p, i) => { if (p.t === '^' && isNum(p.b) && p.b.n > 0n && p.b.d === 1n && isNum(p.e) && p.e.n === 1n) { const k = key(p.e), l = rootsOf.get(k); if (l) l.push(i); else rootsOf.set(k, [i]); } });
  for (const l of rootsOf.values()) if (l.length > 1) {
    const e = (out[l[0]] as Pow).e, joined = pow(num(l.reduce((n, i) => n * ((out[i] as Pow).b as Num).n, 1n)), e);
    return mul(c, joined, ...out.filter((_, i) => !l.includes(i)), ...mats);
  }
  // A power that turned into a product or another base (i·i is −1, 8^(1/2) is 2·2^(1/2)) is sorted in once more.
  if (again) return mul(c, ...out, ...mats);
  if (isZero(c) && !mats.length) return c;
  out.sort(order);
  let scalar: E;
  if (!out.length) scalar = c;
  else if (out.length === 1 && isOne(c)) scalar = out[0];
  // A number times a sum goes into the sum: 2·(x + 1) is 2·x + 2, as people write it.
  else if (out.length === 1 && out[0].t === '+' && (c as E).t === 'n') scalar = add(...out[0].a.map((x) => mul(c, x)));
  else scalar = { t: '*', a: isOne(c) ? out : [c, ...out] };
  if (!mats.length) return scalar;
  const m = mats.reduce(matMul);
  // A row times a column is one number.
  if (m.rows.length === 1 && m.rows[0].length === 1 && mats.length > 1) return mul(scalar, m.rows[0][0]);
  return isOne(scalar) ? m : matMap(m, (x) => mul(scalar, x));
}
export const div = (a: E, b: E): E => mul(a, pow(b, MINUS));

// ---------- powers ----------
const PRIMES_TO = 100_000;
/** m^(p/q) for whole m > 1 and 0 < p < q, as [what comes out in front, what stays under the root, the root]. */
function root(m: bigint, p: bigint, q: bigint): [bigint, bigint, bigint] {
  const parts: [bigint, bigint][] = [];
  let left = m;
  if (m < 10n ** 30n) for (let f = 2n; f <= BigInt(PRIMES_TO) && f * f <= left; f += f === 2n ? 1n : 2n) { let k = 0n; while (left % f === 0n) { left /= f; k++; } if (k) parts.push([f, k]); }
  if (left > 1n) {
    // What is left may still be a whole power: 10^40 under a square root.
    const r = iroot(left, q);
    if (r !== null) parts.push([r, q]); else parts.push([left, 1n]);
  }
  let out = 1n, g = q;
  const inside: [bigint, bigint][] = [];
  for (const [f, k] of parts) { const all = k * p; out *= f ** (all / q); const r = all % q; if (r) { inside.push([f, r]); g = gcd(g, r); } }
  let under = 1n;
  for (const [f, r] of inside) under *= f ** (r / g);
  return [out, under, inside.length ? q / g : 1n];
}
/** The whole q-th root of m, if it has one. */
export function iroot(m: bigint, q: bigint): bigint | null {
  if (m < 0n) { if (q % 2n === 0n) return null; const r = iroot(-m, q); return r === null ? null : -r; }
  if (m < 2n) return m;
  let lo = 1n, hi = 1n << (BigInt(m.toString(2).length) / q + 1n);
  while (lo < hi) { const mid = (lo + hi + 1n) >> 1n; if (mid ** q <= m) lo = mid; else hi = mid - 1n; }
  return lo ** q === m ? lo : null;
}
const raw = (b: E, e: E): Pow => ({ t: '^', b, e });
function intPow(b: Num, e: bigint): Num {
  if (e < 0n) { if (b.n === 0n) throw new MathError('Division by zero.'); return intPow(num(b.d, b.n), -e); }
  if (e > 100_000n && abs(b.n) !== 1n && b.n !== 0n) throw new MathError('This number is too large to work out here.');
  if ((abs(b.n) > 1n || b.d > 1n) && BigInt(Math.max(b.n.toString(2).length, b.d.toString(2).length)) * e > 20000n) throw new MathError('This number is too large to work out here.');
  return num(b.n ** e, b.d ** e);
}
function numPow(b: Num, e: Num): E {
  if (e.d === 1n) return intPow(b, e.n);
  if (b.n === 0n) { if (e.n < 0n) throw new MathError('Division by zero.'); return ZERO; }
  // A negative number: the root of −1 apart. An odd root of it is −1 (the real one, as at school); a square root is i.
  if (b.n < 0n) {
    const pos = numPow(num(-b.n, b.d), e);
    if (e.d % 2n === 1n) return e.n % 2n === 0n ? pos : mul(MINUS, pos);
    if (e.d === 2n) return mul(pow(IM, num(e.n)), pos);
    return mul(raw(MINUS, e), pos);
  }
  // Whole part of the exponent in front, the rest under a root: 8^(1/2) is 2·2^(1/2), and (1/2)^(1/2) is 2^(1/2)/2.
  let whole = e.n / e.d, part = e.n % e.d;
  if (part < 0n) { part += e.d; whole -= 1n; }
  let front: Num = intPow(b, whole);
  const out: E[] = [];
  if (b.n > 1n) { const [o, u, q] = root(b.n, part, e.d); front = num(front.n * o, front.d); if (u > 1n) out.push(raw(num(u), num(1, q))); }
  if (b.d > 1n) {
    // 1/d^(p/q) = d^(1 − p/q) / d
    const [o, u, q] = root(b.d, e.d - part, e.d); front = num(front.n * o, front.d * b.d); if (u > 1n) out.push(raw(num(u), num(1, q)));
  }
  if (!out.length) return front;
  if (out.length === 2 && same((out[0] as Pow).e, (out[1] as Pow).e)) { const x = raw(num(((out[0] as Pow).b as Num).n * ((out[1] as Pow).b as Num).n), (out[0] as Pow).e); return isOne(front) ? x : { t: '*', a: [front, x] }; }
  out.sort(order);
  return isOne(front) && out.length === 1 ? out[0] : { t: '*', a: isOne(front) ? out : [front, ...out] };
}
function floatPow(b: number, e: number): E {
  const v = Math.pow(b, e);
  if (!Number.isNaN(v) || Number.isNaN(b) || Number.isNaN(e)) return flt(v);
  const r = Math.pow(-b, e), a = Math.PI * e;
  return add(flt(r * Math.cos(a)), mul(flt(r * Math.sin(a)), IM));
}

export function pow(b: E, e: E): E {
  tick();
  if (e.t === 'm' || e.t === '=' || e.t === 'l' || b.t === '=' || b.t === 'l') throw new MathError('This cannot be raised to a power.');
  if (b.t === 'm') { if (!isInt(e)) throw new MathError('A matrix can be raised to a whole power only.'); return matPow(b, e.n); }
  if (isNum(e) && e.n === 0n) return ONE;
  if (isOne(e)) return b;
  if (isNum(b) && isNum(e)) return numPow(b, e);
  if (isNumeric(b) && isNumeric(e)) return floatPow(toFloat(b), toFloat(e));
  if (isZero(b)) { if (isNumeric(e) && sign(e) < 0) throw new MathError('Division by zero.'); return b; }
  if (isOne(b)) return ONE;
  if (b.t === 's' && b.name === 'i' && isInt(e)) return [ONE, IM, MINUS, mul(MINUS, IM)][Number(((e.n % 4n) + 4n) % 4n)];
  if (b.t === 's' && b.name === 'e') {
    // e^(ln u) is u, and e^(c·ln u) is u^c.
    if (e.t === 'fn' && e.name === 'ln') return e.a[0];
    if (e.t === '*' && e.a.length === 2 && isNumeric(e.a[0]) && e.a[1].t === 'fn' && e.a[1].name === 'ln') return pow(e.a[1].a[0], e.a[0]);
    if (e.t === 'f') return flt(Math.exp(e.v));
    // Euler: e^(a + b·i) is e^a·(cos b + i·sin b).
    if (has(e, 'i') && constant(e)) { const p = reIm(e); if (p && !isZero(p[1])) return mul(pow(b, p[0]), add(fn('cos', [p[1]]), mul(IM, fn('sin', [p[1]])))); }
  }
  if (b.t === '^') {
    if (isInt(e)) return pow(b.b, mul(b.e, e));
    // (x^a)^b is x^(a·b) where that is always true: a positive number below, or an inner exponent like 1/2.
    if ((isNum(b.b) && b.b.n > 0n) || (b.b.t === 's' && (b.b.name === 'e' || b.b.name === 'pi')) || (isNum(b.e) && isNum(e) && b.e.n === 1n && b.e.d > 1n)) return pow(b.b, mul(b.e, e));
  }
  if (b.t === '*') {
    if (isInt(e)) return mul(...b.a.map((x) => pow(x, e)));
    // A positive number in front comes out of any power: (4·x)^(1/2) is 2·x^(1/2).
    if (isNumeric(b.a[0]) && sign(b.a[0]) > 0) return mul(pow(b.a[0], e), pow(split(b)[1], e));
    if (isNumeric(b.a[0]) && isNum(e) && e.d % 2n === 1n) return mul(pow(b.a[0], e), pow(split(b)[1], e));
  }
  return raw(b, e);
}
export const sqrt = (e: E): E => pow(e, HALF);

// ---------- matrices ----------
export const mat = (rows: E[][]): Mat => {
  if (!rows.length || !rows[0].length) throw new MathError('A matrix needs at least one number.');
  if (rows.some((r) => r.length !== rows[0].length)) throw new MathError('Every row of a matrix needs the same count of numbers.');
  if (rows.length * rows[0].length > 400) throw new MathError('A matrix can have 400 places at most here.');
  if (rows.some((r) => r.some((x) => x.t === 'm' || x.t === '=' || x.t === 'l'))) throw new MathError('A place in a matrix holds a number or an expression.');
  return { t: 'm', rows };
};
export const matMap = (m: Mat, f: (x: E) => E): Mat => ({ t: 'm', rows: m.rows.map((r) => r.map(f)) });
function matZip(a: Mat, b: Mat, f: (x: E, y: E) => E): Mat {
  if (a.rows.length !== b.rows.length || a.rows[0].length !== b.rows[0].length) throw new MathError(`These matrices have different sizes: ${a.rows.length}×${a.rows[0].length} and ${b.rows.length}×${b.rows[0].length}.`);
  return { t: 'm', rows: a.rows.map((r, i) => r.map((x, j) => f(x, b.rows[i][j]))) };
}
export function matMul(a: Mat, b: Mat): Mat {
  if (a.rows[0].length !== b.rows.length) throw new MathError(`These matrices cannot be multiplied: the first has ${a.rows[0].length} columns and the second ${b.rows.length} rows.`);
  return { t: 'm', rows: a.rows.map((r) => b.rows[0].map((_, j) => add(...r.map((x, k) => mul(x, b.rows[k][j]))))) };
}
export const identity = (n: number): Mat => ({ t: 'm', rows: Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO))) });
function matPow(m: Mat, e: bigint): Mat {
  if (m.rows.length !== m.rows[0].length) throw new MathError('Only a square matrix can be raised to a power.');
  if (e < 0n) return matPow(inverse(m), -e);
  if (e > 1000n) throw new MathError('This power is too large to work out here.');
  let out = identity(m.rows.length), b = m;
  for (let k = e; k > 0n; k >>= 1n) { if (k & 1n) out = matMul(out, b); if (k > 1n) b = matMul(b, b); }
  return out;
}
export const transpose = (m: Mat): Mat => ({ t: 'm', rows: m.rows[0].map((_, j) => m.rows.map((r) => r[j])) });
/** Rows brought to steps with ones in front, by exact arithmetic. Also says how many rows are not zero and the factor of the determinant. */
export function reduce(m: Mat, tidy: (e: E) => E): { rows: E[][]; rank: number; det: E } {
  const a = m.rows.map((r) => r.slice()), h = a.length, w = a[0].length;
  let det: E = ONE, row = 0;
  for (let col = 0; col < w && row < h; col++) {
    let p = -1;
    for (let i = row; i < h; i++) { a[i][col] = tidy(a[i][col]); if (p < 0 && !isZero(a[i][col])) p = i; }
    if (p < 0) { continue; }
    if (p !== row) { [a[p], a[row]] = [a[row], a[p]]; det = neg(det); }
    const lead = a[row][col];
    det = mul(det, lead);
    a[row] = a[row].map((x) => tidy(div(x, lead)));
    for (let i = 0; i < h; i++) if (i !== row && !isZero(a[i][col])) { const f = a[i][col]; a[i] = a[i].map((x, j) => tidy(sub(x, mul(f, a[row][j])))); }
    row++;
  }
  return { rows: a, rank: row, det: row === h && h === w ? tidy(det) : ZERO };
}
let tidyHook: (e: E) => E = (e) => e;
/** The tidying that matrices use on their places (lib/math/algebra.ts gives its own once it is loaded). */
export const setTidy = (f: (e: E) => E) => { tidyHook = f; };
export function inverse(m: Mat): Mat {
  const n = m.rows.length;
  if (n !== m.rows[0].length) throw new MathError('Only a square matrix has an inverse.');
  const wide: Mat = { t: 'm', rows: m.rows.map((r, i) => [...r, ...identity(n).rows[i]]) }, r = reduce(wide, tidyHook);
  for (let i = 0; i < n; i++) if (!isOne(r.rows[i][i])) throw new MathError('This matrix has no inverse: its determinant is 0.');
  return { t: 'm', rows: r.rows.map((x) => x.slice(n)) };
}
export function det(m: Mat): E {
  if (m.rows.length !== m.rows[0].length) throw new MathError('Only a square matrix has a determinant.');
  return reduce(m, tidyHook).det;
}

// ---------- walking ----------
/** The same expression with every part rebuilt by `f` first: the way to put values in. */
export function map(e: E, f: (x: E) => E): E {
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
}
/** `what` replaced by `by` everywhere. */
export function subs(e: E, what: E, by: E): E {
  const k = key(what);
  const go = (x: E): E => (key(x) === k ? by : x.t === 'n' || x.t === 'f' || x.t === 's' ? x : map(x, go));
  return go(e);
}
export function has(e: E, name: string): boolean {
  switch (e.t) {
    case 's': return e.name === name;
    case '+': case '*': case 'fn': case 'l': return e.a.some((x) => has(x, name));
    case '^': return has(e.b, name) || has(e.e, name);
    case 'm': return e.rows.some((r) => r.some((x) => has(x, name)));
    case '=': return has(e.l, name) || has(e.r, name);
    default: return false;
  }
}
/** The unknowns in it, in the order of the alphabet, x, y, z first. */
export function unknowns(e: E): string[] {
  const out = new Set<string>();
  const go = (x: E): void => {
    switch (x.t) {
      case 's': if (!CONSTANTS.has(x.name)) out.add(x.name); break;
      case '+': case '*': case 'fn': case 'l': x.a.forEach(go); break;
      case '^': go(x.b); go(x.e); break;
      case 'm': x.rows.forEach((r) => r.forEach(go)); break;
      case '=': go(x.l); go(x.r); break;
    }
  };
  go(e);
  const rank = (n: string) => { const i = ['x', 'y', 'z', 't'].indexOf(n); return i < 0 ? 9 : i; };
  return [...out].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
}
export function hasFloat(e: E): boolean {
  switch (e.t) {
    case 'f': return true;
    case '+': case '*': case 'fn': case 'l': return e.a.some(hasFloat);
    case '^': return hasFloat(e.b) || hasFloat(e.e);
    case 'm': return e.rows.some((r) => r.some(hasFloat));
    case '=': return hasFloat(e.l) || hasFloat(e.r);
    default: return false;
  }
}
export function size(e: E): number {
  switch (e.t) {
    case 'n': return e.d === 1n ? 1 : 2;
    case '+': case '*': case 'fn': case 'l': return 1 + e.a.reduce((n, x) => n + size(x), 0);
    case '^': return 1 + size(e.b) + size(e.e);
    case 'm': return 1 + e.rows.reduce((n, r) => n + r.reduce((k, x) => k + size(x), 0), 0);
    case '=': return 1 + size(e.l) + size(e.r);
    default: return 1;
  }
}

// ---------- functions ----------
/** q where the expression is q·π with q a fraction. */
export function piTimes(e: E): Num | null {
  if (isNum(e) && e.n === 0n) return ZERO;
  if (e.t === 's' && e.name === 'pi') return ONE;
  if (e.t === '*' && e.a.length === 2 && isNum(e.a[0]) && e.a[1].t === 's' && e.a[1].name === 'pi') return e.a[0];
  return null;
}
const S2 = () => mul(HALF, sqrt(TWO)), S3 = () => mul(HALF, sqrt(num(3)));
/** sin of k·π/12 for the angles with a short value. */
function sinAt(q: Num): E | null {
  if (![1n, 2n, 3n, 4n, 6n].includes(q.d)) return null;
  let k = Number((((q.n * (12n / q.d)) % 24n) + 24n) % 24n), s = 1;
  if (k >= 12) { k -= 12; s = -1; }
  if (k > 6) k = 12 - k;
  const v = k === 0 ? ZERO : k === 2 ? HALF : k === 3 ? S2() : k === 4 ? S3() : k === 6 ? ONE : null;
  return v && (s < 0 ? neg(v) : v);
}
const negative = (e: E): boolean => (isNumeric(e) ? sign(e) < 0 : e.t === '*' && isNumeric(e.a[0]) && sign(e.a[0]) < 0);
const INVERSE: [string, () => E, () => E][] = [
  ['0', () => ZERO, () => ZERO], ['1/2', () => HALF, () => mul(num(1, 6), PI)], [key(S2()), S2, () => mul(num(1, 4), PI)], [key(S3()), S3, () => mul(num(1, 3), PI)], ['1', () => ONE, () => mul(HALF, PI)],
];
const REAL: Record<string, (...x: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh, ln: Math.log, log10: Math.log10, log2: Math.log2, abs: Math.abs, floor: Math.floor, ceil: Math.ceil,
  round: (x) => Math.sign(x) * Math.round(Math.abs(x)), sign: Math.sign,
};
/** The functions the tool knows by name, each with how many values it takes. */
export const FUNCTIONS: Record<string, number> = { ...Object.fromEntries(Object.keys(REAL).map((k) => [k, 1])), min: -1, max: -1, mod: 2, gcd: -1, lcm: -1, factorial: 1, binomial: 2, re: 1, im: 1, conj: 1, arg: 1 };

export function fn(name: string, a: E[]): E {
  tick();
  const x = a[0];
  if (a.some((v) => v.t === '=' || v.t === 'l')) throw new MathError(`${name} takes numbers and expressions.`);
  if (a.length === 1 && x.t === 'm') return matMap(x, (v) => fn(name, [v]));
  if (a.some((v) => v.t === 'm')) throw new MathError(`${name} does not take a matrix here.`);
  if (name in REAL && a.length === 1 && x.t === 'f') { const v = REAL[name](x.v); if (!Number.isNaN(v) || Number.isNaN(x.v)) return flt(v); return { t: 'fn', name, a }; }
  switch (name) {
    case 'sin': case 'cos': case 'tan': {
      if (negative(x)) return name === 'cos' ? fn('cos', [neg(x)]) : neg(fn(name, [neg(x)]));
      const q = piTimes(x);
      if (q) {
        const s = sinAt(q), c = sinAt(num(q.n * 2n + q.d, q.d * 2n));
        if (name === 'sin' && s) return s;
        if (name === 'cos' && c) return c;
        if (name === 'tan' && s && c) { if (isZero(c)) throw new MathError('tan has no value there.'); return div(s, c); }
      }
      if (x.t === 'fn' && x.name === `a${name}`) return x.a[0];
      break;
    }
    case 'asin': case 'acos': case 'atan': {
      if (negative(x)) return name === 'acos' ? sub(PI, fn('acos', [neg(x)])) : neg(fn(name, [neg(x)]));
      const k = key(x);
      if (name === 'atan') { if (isZero(x)) return ZERO; if (isOne(x)) return mul(num(1, 4), PI); if (k === key(sqrt(num(3)))) return mul(num(1, 3), PI); if (k === key(mul(num(1, 3), sqrt(num(3))))) return mul(num(1, 6), PI); break; }
      const hit = INVERSE.find(([id]) => id === k);
      if (hit) return name === 'asin' ? hit[2]() : sub(mul(HALF, PI), hit[2]());
      break;
    }
    case 'sinh': case 'tanh': case 'asinh': case 'atanh': if (isZero(x)) return ZERO; if (negative(x)) return neg(fn(name, [neg(x)])); break;
    case 'cosh': if (isZero(x)) return ONE; if (negative(x)) return fn(name, [neg(x)]); break;
    case 'ln':
      if (isZero(x)) throw new MathError('ln(0) has no value.');
      if (isOne(x)) return ZERO;
      if (x.t === 's' && x.name === 'e') return ONE;
      if (x.t === '^' && x.b.t === 's' && x.b.name === 'e') return x.e;
      // ln(1/n) is −ln(n), and the logarithm of a root comes out in front: both are always true for positive numbers.
      if (isNum(x) && x.n === 1n) return neg(fn('ln', [num(x.d)]));
      if (x.t === '^' && isNum(x.b) && x.b.n > 0n && isNum(x.e)) return mul(x.e, fn('ln', [x.b]));
      // ln(8) is 3·ln(2): a whole power comes out in front.
      if (isInt(x) && x.n > 3n && x.n < 10n ** 30n) for (let k = BigInt(x.n.toString(2).length); k >= 2n; k--) { const r = iroot(x.n, k); if (r !== null && r > 1n) return mul(num(k), fn('ln', [num(r)])); }
      break;
    case 'log10': case 'log2': {
      const base = name === 'log10' ? 10n : 2n;
      if (isNum(x) && x.n > 0n) { let k = 0n, v = x.n > x.d ? x.n / x.d : x.d / x.n; if ((x.n === 1n || x.d === 1n) && v > 0n) { while (v % base === 0n) { v /= base; k++; } if (v === 1n) return num(x.d === 1n ? k : -k); } }
      if (isNum(x) && x.n <= 0n) throw new MathError('A logarithm needs a positive number.');
      break;
    }
    case 'abs':
      if (isNum(x)) return num(abs(x.n), x.d);
      if (x.t === 's' && (x.name === 'pi' || x.name === 'e')) return x;
      if (x.t === 's' && x.name === 'i') return ONE;
      if (negative(x)) return fn('abs', [neg(x)]);
      if (x.t === 'fn' && x.name === 'abs') return x;
      if (x.t === '^' && isInt(x.e) && x.e.n % 2n === 0n && !has(x.b, 'i')) return x;
      if (constant(x)) { const v = toReal(x); if (v !== null && v !== 0) return v > 0 ? x : neg(x); }
      break;
    case 'floor': case 'ceil': case 'round': case 'sign': {
      if (isNum(x)) {
        if (name === 'sign') return num(sign(x));
        const f = x.n / x.d - (x.n < 0n && x.n % x.d !== 0n ? 1n : 0n);
        if (name === 'floor') return num(f);
        if (name === 'ceil') return num(x.n % x.d === 0n ? f : f + 1n);
        const twice = num(x.n * 2n, x.d), half = twice.d === 1n && twice.n % 2n !== 0n;
        return num(half ? (x.n > 0n ? f + 1n : f) : (x.n * 2n + x.d) / (x.d * 2n) - ((x.n * 2n + x.d) < 0n && (x.n * 2n + x.d) % (x.d * 2n) !== 0n ? 1n : 0n));
      }
      if (constant(x)) { const v = toReal(x); if (v !== null && Math.abs(v) < 2 ** 50 && Math.abs(v - Math.round(v)) > 1e-9) return num(BigInt(REAL[name](v))); }
      break;
    }
    case 'factorial': {
      if (isInt(x) && x.n >= 0n) { if (x.n > 2000n) throw new MathError('This factorial is too large to work out here.'); let f = 1n; for (let k = 2n; k <= x.n; k++) f *= k; return num(f); }
      if (isNumeric(x)) throw new MathError('A factorial needs a whole number that is not negative.');
      break;
    }
    case 'binomial': {
      const [n, k] = a;
      if (a.length === 2 && isInt(n) && isInt(k)) { if (k.n < 0n || k.n > n.n) return ZERO; if (n.n > 5000n) throw new MathError('This is too large to work out here.'); let v = 1n; for (let j = 1n; j <= k.n; j++) v = (v * (n.n - k.n + j)) / j; return num(v); }
      break;
    }
    case 'gcd': case 'lcm':
      if (a.length && a.every(isInt)) return num((a as Num[]).map((v) => v.n).reduce((p, q) => (name === 'gcd' ? gcd(p, q) : p === 0n || q === 0n ? 0n : abs(p * q) / gcd(p, q))));
      if (a.every(isNumeric)) throw new MathError(`${name} needs whole numbers.`);
      break;
    case 'mod':
      if (a.length === 2 && isNum(a[0]) && isNum(a[1])) { if (a[1].n === 0n) throw new MathError('Division by zero.'); const q = fn('floor', [div(a[0], a[1])]); return sub(a[0], mul(q, a[1])); }
      if (a.length === 2 && isNumeric(a[0]) && isNumeric(a[1])) { const p = toFloat(a[0]), q = toFloat(a[1]); return flt(p - q * Math.floor(p / q)); }
      break;
    case 'min': case 'max':
      if (a.length && a.every(isNumeric)) return (a as (Num | Flt)[]).reduce((p, q) => ((toFloat(q) < toFloat(p)) === (name === 'min') && toFloat(q) !== toFloat(p) ? q : p));
      if (a.length && a.every(constant)) { const v = a.map((p) => toReal(p)); if (v.every((r) => r !== null)) return a[v.indexOf(name === 'min' ? Math.min(...(v as number[])) : Math.max(...(v as number[])))]; }
      break;
    case 're': case 'im': case 'conj': case 'arg': {
      if (!constant(x)) break;
      const parts = reIm(x);
      if (!parts) break;
      if (name === 're') return parts[0];
      if (name === 'im') return parts[1];
      if (name === 'conj') return sub(parts[0], mul(parts[1], IM));
      if (isZero(parts[1])) { const v = toReal(parts[0]); if (v !== null && v !== 0) return v > 0 ? ZERO : PI; }
      break;
    }
  }
  return { t: 'fn', name, a };
}
/** No unknown in it: a number, whatever it looks like. */
export const constant = (e: E): boolean => !unknowns(e).length && e.t !== 'm' && e.t !== '=' && e.t !== 'l';
/** The real and the imaginary part of a sum like 2 + 3·i, where it is that plain. */
export function reIm(e: E): [E, E] | null {
  if (!has(e, 'i')) return [e, ZERO];
  const terms = e.t === '+' ? e.a : [e], re: E[] = [], im: E[] = [];
  for (const t of terms) {
    if (!has(t, 'i')) { re.push(t); continue; }
    const rest = t.t === 's' ? ONE : t.t === '*' && t.a.some((x) => x.t === 's' && x.name === 'i') ? mul(...t.a.filter((x) => !(x.t === 's' && x.name === 'i'))) : null;
    if (!rest || has(rest, 'i')) return null;
    im.push(rest);
  }
  return [add(...re), add(...im)];
}

// ---------- to decimal numbers ----------
export type C = [number, number];
const NAN: C = [NaN, NaN];
const cmul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cexp = (a: C): C => { const r = Math.exp(a[0]); return a[1] === 0 ? [r, 0] : [r * Math.cos(a[1]), r * Math.sin(a[1])]; };
const cln = (a: C): C => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];
function cpow(b: C, e: C, odd: boolean): C {
  if (b[1] === 0 && e[1] === 0) {
    if (b[0] >= 0 || Number.isInteger(e[0])) return [Math.pow(b[0], e[0]), 0];
    // An odd root of a negative number is the real one, as in the exact arithmetic above.
    if (odd) return [-Math.pow(-b[0], e[0]), 0];
  }
  if (b[0] === 0 && b[1] === 0) return e[0] > 0 ? [0, 0] : NAN;
  if (e[1] === 0 && Number.isInteger(e[0]) && Math.abs(e[0]) <= 64) { let out: C = [1, 0]; for (let k = 0; k < Math.abs(e[0]); k++) out = cmul(out, b); if (e[0] < 0) { const d = out[0] * out[0] + out[1] * out[1]; return [out[0] / d, -out[1] / d]; } return out; }
  return cexp(cmul(e, cln(b)));
}
const csin = (a: C): C => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])];
const ccos = (a: C): C => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])];
const cdiv = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
/** The value as a complex decimal number; `at` gives the unknowns their values. NaN where it has none. */
export function value(e: E, at: Record<string, number> = {}): C {
  switch (e.t) {
    case 'n': case 'f': return [toFloat(e), 0];
    case 's': return e.name === 'pi' ? [Math.PI, 0] : e.name === 'e' ? [Math.E, 0] : e.name === 'i' ? [0, 1] : e.name === 'inf' ? [Infinity, 0] : e.name in at ? [at[e.name], 0] : NAN;
    case '+': { let re = 0, im = 0; for (const x of e.a) { const v = value(x, at); re += v[0]; im += v[1]; } return [re, im]; }
    case '*': { let out: C = [1, 0]; for (const x of e.a) out = cmul(out, value(x, at)); return out; }
    case '^': return cpow(value(e.b, at), value(e.e, at), isNum(e.e) && e.e.d % 2n === 1n);
    case 'fn': {
      const v = e.a.map((x) => value(x, at)), x = v[0];
      if (v.every((c) => c[1] === 0)) {
        const r = v.map((c) => c[0]);
        if (e.name in REAL) { const out = REAL[e.name](r[0]); if (!Number.isNaN(out)) return [out, 0]; if (e.name === 'ln' && r[0] < 0) return [Math.log(-r[0]), Math.PI]; return NAN; }
        if (e.name === 'min') return [Math.min(...r), 0];
        if (e.name === 'max') return [Math.max(...r), 0];
        if (e.name === 'mod') return [r[0] - r[1] * Math.floor(r[0] / r[1]), 0];
        if (e.name === 'factorial') return [gamma(r[0] + 1), 0];
        if (e.name === 'binomial') return [gamma(r[0] + 1) / gamma(r[1] + 1) / gamma(r[0] - r[1] + 1), 0];
      }
      switch (e.name) {
        case 'sin': return csin(x);
        case 'cos': return ccos(x);
        case 'tan': return cdiv(csin(x), ccos(x));
        case 'ln': return cln(x);
        case 'abs': return [Math.hypot(x[0], x[1]), 0];
        case 're': return [x[0], 0];
        case 'im': return [x[1], 0];
        case 'conj': return [x[0], -x[1]];
        case 'arg': return [Math.atan2(x[1], x[0]), 0];
        case 'sinh': { const p = cexp(x), m = cexp([-x[0], -x[1]]); return [(p[0] - m[0]) / 2, (p[1] - m[1]) / 2]; }
        case 'cosh': { const p = cexp(x), m = cexp([-x[0], -x[1]]); return [(p[0] + m[0]) / 2, (p[1] + m[1]) / 2]; }
      }
      return NAN;
    }
    default: return NAN;
  }
}
function gamma(x: number): number {
  if (Number.isInteger(x) && x > 0 && x < 171) { let f = 1; for (let k = 2; k < x; k++) f *= k; return f; }
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  x -= 1;
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  let a = c[0];
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  const t = x + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
}
/** The value as a real decimal number, or null where it has none or is not real. */
export function toReal(e: E, at: Record<string, number> = {}): number | null {
  const [re, im] = value(e, at);
  return Number.isFinite(re) && Math.abs(im) <= 1e-12 * Math.max(1, Math.abs(re)) ? re : null;
}
/** Every part with no unknown in it as a decimal number. */
export function decimal(e: E): E {
  if (e.t === 'n' || e.t === 'f') return flt(toFloat(e));
  if (e.t === 'm' || e.t === '=' || e.t === 'l') return map(e, decimal);
  if (constant(e)) {
    const [re, im] = value(e);
    if (Number.isNaN(re) || Number.isNaN(im)) return e;
    const tiny = (a: number, b: number) => Math.abs(a) < 1e-14 * Math.max(1, Math.abs(b));
    return tiny(im, re) ? flt(re) : tiny(re, im) ? mul(flt(im), IM) : add(flt(re), mul(flt(im), IM));
  }
  if (e.t === 's') return e;
  // An exponent that is a whole number or a fraction stays one: x^2 does not become x^2.0.
  if (e.t === '^' && isNum(e.e)) return pow(decimal(e.b), e.e);
  return map(e, decimal);
}

/** A function of one unknown for drawing: fast, real numbers only, NaN where it has no value. */
export function compile(e: E, name: string): (x: number) => number {
  switch (e.t) {
    case 'n': case 'f': { const v = toFloat(e); return () => v; }
    case 's': { if (e.name === name) return (x) => x; const v = e.name === 'pi' ? Math.PI : e.name === 'e' ? Math.E : e.name === 'inf' ? Infinity : NaN; return () => v; }
    case '+': { const f = e.a.map((x) => compile(x, name)); return (x) => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i](x); return s; }; }
    case '*': { const f = e.a.map((x) => compile(x, name)); return (x) => { let s = 1; for (let i = 0; i < f.length; i++) s *= f[i](x); return s; }; }
    case '^': {
      const b = compile(e.b, name), p = compile(e.e, name), odd = isNum(e.e) && e.e.d % 2n === 1n && e.e.d > 1n;
      if (e.b.t === 's' && e.b.name === 'e') return (x) => Math.exp(p(x));
      if (isInt(e.e)) { const k = Number(e.e.n); return k === 2 ? (x) => { const v = b(x); return v * v; } : k === -1 ? (x) => 1 / b(x) : (x) => Math.pow(b(x), k); }
      if (odd) { const k = toFloat(e.e as unknown as Num); return (x) => { const v = b(x); return v < 0 ? -Math.pow(-v, k) * (((e.e as unknown as Num).n % 2n === 0n) ? -1 : 1) : Math.pow(v, k); }; }
      return (x) => Math.pow(b(x), p(x));
    }
    case 'fn': {
      const a = e.a.map((x) => compile(x, name)), f = REAL[e.name];
      if (f && a.length === 1) return (x) => f(a[0](x));
      if (e.name === 'min') return (x) => Math.min(...a.map((g) => g(x)));
      if (e.name === 'max') return (x) => Math.max(...a.map((g) => g(x)));
      if (e.name === 'mod') return (x) => { const p = a[0](x), q = a[1](x); return p - q * Math.floor(p / q); };
      if (e.name === 'factorial') return (x) => gamma(a[0](x) + 1);
      return () => NaN;
    }
    default: return () => NaN;
  }
}
