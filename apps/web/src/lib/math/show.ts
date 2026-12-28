// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How an expression is written down. `text` is one line that the tool reads back as the same expression (for copying
 * and for putting an answer into the next line); `layout` is the picture of it, with fractions, powers and roots, that
 * ui/MathView.tsx draws.
 */
import { CONSTANTS, E, Num, isInt, isNum, isNumeric, isOne, key, sign, split } from './expr';

/** A decimal number as people write it: ten digits, no tail of zeros. */
export function decimalText(v: number, digits = 10): string {
  if (Number.isNaN(v)) return 'undefined';
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e15 || a < 1e-6) { const [m, e] = v.toExponential(digits - 1).split('e'); return `${m.replace(/\.?0+$/, '')}e${Number(e)}`; }
  return String(Number(v.toPrecision(digits)));
}
const NAMES: Record<string, string> = { pi: 'π', inf: '∞', _n: 'n', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', rho: 'ρ' };
export const nameText = (n: string) => NAMES[n] ?? n;

/** How high a term stands in a sum that is written down: x² before x before 1. */
function degree(e: E): number {
  switch (e.t) {
    case 's': return CONSTANTS.has(e.name) ? 0 : 1;
    case '*': return e.a.reduce((n, f) => n + degree(f), 0);
    case '^': return isNum(e.e) ? degree(e.b) * (Number(e.e.n) / Number(e.e.d)) : degree(e.b) ? 1 : 0;
    case 'fn': return e.a.some((x) => degree(x) > 0) ? 0.5 : 0;
    default: return 0;
  }
}
/** The letters of a term with their powers. */
function powers(e: E): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of e.t === '*' ? e.a : [e]) {
    if (f.t === 's' && !CONSTANTS.has(f.name)) out.set(f.name, 1);
    else if (f.t === '^' && f.b.t === 's' && !CONSTANTS.has(f.b.name) && isNum(f.e)) out.set(f.b.name, Number(f.e.n) / Number(f.e.d));
  }
  return out;
}
const hasName = (e: E, n: string): boolean => (e.t === 's' ? e.name === n : e.t === '*' ? e.a.some((x) => hasName(x, n)) : false);
const hasI = (e: E): boolean => (e.t === 's' ? e.name === 'i' : e.t === '*' ? e.a.some(hasI) : false);
/** The terms of a sum as they are written: highest power first, plain numbers last, the part with i after the real one. */
export function ordered(a: E[]): E[] {
  // With no unknown in it, the plain number leads: 1/2 − √5/2, and π/6 + 2·π·n.
  const plain = a.every((t) => degree(t) === 0 || hasName(t, '_n'));
  const neg = (t: E) => (isNumeric(t) ? sign(t) < 0 : t.t === '*' && isNumeric(t.a[0]) && sign(t.a[0]) < 0);
  // Among terms of one degree, the higher power of the first letter leads: a³ + 3a²b + 3ab² + b³.
  const letters = [...new Set(a.flatMap((t) => [...powers(t).keys()]))].sort();
  const lex = (p: E, q: E) => { const x = powers(p), y = powers(q); for (const l of letters) { const d = (y.get(l) ?? 0) - (x.get(l) ?? 0); if (d) return d; } return 0; };
  const out = a.map((t, i) => ({ t, i, d: plain ? (hasName(t, '_n') ? -2 : isNumeric(t) ? 1 : 0) : degree(t), im: hasI(t) ? 1 : 0, neg: neg(t) ? 1 : 0 })).sort((p, q) => q.d - p.d || p.im - q.im || lex(p.t, q.t) || p.neg - q.neg || (key(p.t) < key(q.t) ? -1 : 1));
  // A sum does not begin with a minus where a term of the same rank could lead: b² − 4ac, √2 − 1.
  if (out[0].neg) { const k = out.findIndex((p) => !p.neg && !p.im && (plain ? p.d > -2 : p.d === out[0].d)); if (k > 0) out.unshift(...out.splice(k, 1)); }
  return out.map((p) => p.t);
}
/** A product as what stands above and below a fraction line, with its sign and number apart. */
export function fraction(e: E): { minus: boolean; top: E[]; bottom: E[]; n: bigint; d: bigint; f: number | null } {
  const [c, rest] = split(e), fs = isOne(rest) && isNumeric(e) ? [] : rest.t === '*' ? rest.a : [rest], top: E[] = [], bottom: E[] = [];
  for (const f of fs) {
    const x = f.t === '^' ? f.e : null, lead = x && (x.t === '*' ? x.a[0] : x);
    if (x && lead && isNumeric(lead) && sign(lead) < 0) bottom.push(flip(f as Extract<E, { t: '^' }>)); else top.push(f);
  }
  const rank = (f: E) => (f.t === 's' && f.name === 'i' ? 3 : f.t === 's' && f.name === '_n' ? 2.5 : f.t === '+' ? 2 : f.t === 'fn' || (f.t === '^' && f.b.t === 'fn') ? 1.5 : f.t === '^' && isNumeric(f.b) && isNumeric(f.e) ? 0 : f.t === '^' && !isNumeric(f.e) ? 1.3 : f.t === 's' && CONSTANTS.has(f.name) ? 0.5 : 1);
  const letter = (f: E) => (f.t === 's' ? f.name : f.t === '^' && f.b.t === 's' ? f.b.name : '');
  const tidy = (l: E[]) => l.map((f, i) => ({ f, i })).sort((p, q) => rank(p.f) - rank(q.f) || (letter(p.f) && letter(q.f) && letter(p.f) !== letter(q.f) ? (letter(p.f) < letter(q.f) ? -1 : 1) : p.i - q.i)).map((p) => p.f);
  if (c.t === 'f') return { minus: c.v < 0, top: tidy(top), bottom: tidy(bottom), n: 1n, d: 1n, f: Math.abs(c.v) };
  return { minus: c.n < 0n, top: tidy(top), bottom: tidy(bottom), n: c.n < 0n ? -c.n : c.n, d: c.d, f: null };
}
/** b^(−e) as b^e, built by hand so that nothing is worked out again. */
function flip(p: Extract<E, { t: '^' }>): E {
  const x = p.e;
  if (isNumeric(x)) { const pos: E = x.t === 'n' ? { t: 'n', n: -x.n, d: x.d } : { t: 'f', v: -x.v }; return isOne(pos) ? p.b : { t: '^', b: p.b, e: pos }; }
  const m = x as Extract<E, { t: '*' }>, k = m.a[0] as Num | Extract<E, { t: 'f' }>, pos: E = k.t === 'n' ? { t: 'n', n: -k.n, d: k.d } : { t: 'f', v: -k.v };
  return { t: '^', b: p.b, e: isOne(pos) ? (m.a.length === 2 ? m.a[1] : { t: '*', a: m.a.slice(1) }) : { t: '*', a: [pos, ...m.a.slice(1)] } };
}

// ---------- one line ----------
const PREC = { sum: 1, prod: 2, neg: 2.5, pow: 3, atom: 4 };
function line(e: E): [string, number] {
  switch (e.t) {
    case 'n': return e.d === 1n ? [`${e.n}`, e.n < 0n ? PREC.neg : PREC.atom] : [`${e.n}/${e.d}`, e.n < 0n ? PREC.sum : PREC.prod];
    case 'f': { const s = decimalText(e.v); return [s, e.v < 0 || /e/.test(s) ? PREC.sum : PREC.atom]; }
    case 's': return [e.name === '_n' ? 'n' : e.name, PREC.atom];
    case '+': {
      let s = '';
      ordered(e.a).forEach((t, i) => { const fr = fraction(t), body = product(fr, false); s += i ? (fr.minus ? ' - ' : ' + ') + body : (fr.minus ? '-' : '') + body; });
      return [s, PREC.sum];
    }
    case '*': { const fr = fraction(e); return [(fr.minus ? '-' : '') + product(fr, false), fr.minus ? PREC.sum : PREC.prod]; }
    case '^': {
      if (isNum(e.e) && e.e.n === 1n && e.e.d === 2n) return [`sqrt(${text(e.b)})`, PREC.atom];
      if (isNumeric(e.e) && sign(e.e) < 0) { const fr = fraction(e); return [product(fr, false), PREC.prod]; }
      return [`${wrap(e.b, PREC.pow + 0.5)}^${wrap(e.e, PREC.atom)}`, PREC.pow];
    }
    case 'fn': return [`${e.name}(${e.a.map(text).join(', ')})`, PREC.atom];
    case 'm': return [`[${e.rows.map((r) => r.map(text).join(', ')).join('; ')}]`, PREC.atom];
    case '=': return [`${text(e.l)} = ${text(e.r)}`, 0];
    case 'l': return [`[${e.a.map(text).join(', ')}]`, PREC.atom];
  }
}
function product(fr: ReturnType<typeof fraction>, _: boolean): string {
  const num1 = fr.f !== null ? (fr.f === 1 && (fr.top.length || fr.bottom.length) ? '' : decimalText(fr.f)) : fr.n === 1n && fr.top.length ? '' : `${fr.n}`;
  const top = [num1, ...fr.top.map((f) => wrap(f, PREC.prod + 0.1))].filter(Boolean).join('*') || '1';
  const below = [fr.d === 1n ? '' : `${fr.d}`, ...fr.bottom.map((f) => wrap(f, PREC.pow))].filter(Boolean);
  if (!below.length) return top;
  return `${top}/${below.length > 1 ? `(${below.join('*')})` : below[0]}`;
}
const wrap = (e: E, min: number): string => { const [s, p] = line(e); return p < min ? `(${s})` : s; };
/** One line that reads back as the same expression. */
export const text = (e: E): string => line(e)[0];

// ---------- the picture ----------
export type D =
  | { k: 'txt'; s: string; /** A name of a function or a sign, set upright. */ up?: boolean }
  | { k: 'row'; a: D[] }
  | { k: 'frac'; n: D; d: D }
  | { k: 'sup'; b: D; e: D }
  | { k: 'root'; x: D; n?: D }
  | { k: 'par'; x: D }
  | { k: 'abs'; x: D }
  | { k: 'mat'; rows: D[][] };
const T = (s: string, up = false): D => ({ k: 'txt', s, up });
const row = (a: D[]): D => (a.length === 1 ? a[0] : { k: 'row', a });
const par = (x: D): D => ({ k: 'par', x });
const digits = (n: bigint): string => { const s = `${n}`; return s.length > 60 ? `${s.slice(0, 24)}…${s.slice(-24)} (${s.length} digits)` : s; };
function draw(e: E): [D, number] {
  switch (e.t) {
    case 'n': return e.d === 1n ? [T(e.n < 0n ? `−${digits(-e.n)}` : digits(e.n)), e.n < 0n ? PREC.neg : PREC.atom] : [row([...(e.n < 0n ? [T('−')] : []), { k: 'frac', n: T(digits(e.n < 0n ? -e.n : e.n)), d: T(digits(e.d)) }]), e.n < 0n ? PREC.sum : PREC.pow + 0.2];
    case 'f': { const s = decimalText(e.v), m = /^(-?)([\d.]+)e(-?\d+)$/.exec(s); return m ? [row([T(`${m[1] ? '−' : ''}${m[2]}·10`), { k: 'sup', b: T(''), e: T(m[3].replace('-', '−')) }]), PREC.prod] : [T(s.replace('-', '−')), e.v < 0 ? PREC.neg : PREC.atom]; }
    case 's': return [T(nameText(e.name)), PREC.atom];
    case '+': {
      const out: D[] = [];
      ordered(e.a).forEach((t, i) => { const fr = fraction(t); out.push(T(i ? (fr.minus ? ' − ' : ' + ') : fr.minus ? '−' : '', true), productD(fr)); });
      return [row(out.filter((d) => !(d.k === 'txt' && !d.s))), PREC.sum];
    }
    case '*': { const fr = fraction(e); return [row([...(fr.minus ? [T('−')] : []), productD(fr)]), fr.minus ? PREC.sum : PREC.prod]; }
    case '^': {
      if (isNum(e.e) && e.e.n === 1n && e.e.d > 1n && e.e.d <= 9n) return [{ k: 'root', x: draw(e.b)[0], ...(e.e.d === 2n ? {} : { n: T(`${e.e.d}`) }) }, PREC.atom];
      if (isNumeric(e.e) && sign(e.e) < 0) return [productD(fraction(e)), PREC.prod];
      // sin²(x), as it is written by hand.
      if (e.b.t === 'fn' && isInt(e.e) && e.e.n > 1n && e.b.a.length === 1 && e.b.name !== 'abs') return [row([{ k: 'sup', b: T(e.b.name, true), e: draw(e.e)[0] }, par(draw(e.b.a[0])[0])]), PREC.atom];
      return [{ k: 'sup', b: wrapD(e.b, PREC.pow + 0.5), e: draw(e.e)[0] }, PREC.pow];
    }
    case 'fn':
      if (e.name === 'abs' && e.a.length === 1) return [{ k: 'abs', x: draw(e.a[0])[0] }, PREC.atom];
      if (e.name === 'factorial' && e.a.length === 1) return [row([wrapD(e.a[0], PREC.atom), T('!')]), PREC.pow];
      return [row([T(e.name, true), par(row(e.a.flatMap((x, i) => (i ? [T(', '), draw(x)[0]] : [draw(x)[0]]))))]), PREC.atom];
    case 'm': return [{ k: 'mat', rows: e.rows.map((r) => r.map((x) => draw(x)[0])) }, PREC.atom];
    case '=': return [row([draw(e.l)[0], T(' = ', true), draw(e.r)[0]]), 0];
    case 'l': return [row([T('['), ...e.a.flatMap((x, i) => (i ? [T(', '), draw(x)[0]] : [draw(x)[0]])), T(']')]), PREC.atom];
  }
}
const wrapD = (e: E, min: number): D => { const [d, p] = draw(e); return p < min ? par(d) : d; };
/** Factors side by side, with a dot only where two of them would run together. */
function side(fs: E[], lead: string): D {
  const out: D[] = lead ? [T(lead)] : [];
  let prev: 'num' | 'name' | 'other' | null = lead ? 'num' : null;
  for (const f of fs) {
    const base = f.t === '^' && !(isNum(f.e) && f.e.n === 1n && f.e.d > 1n) ? f.b : f;
    const kind = isNumeric(base) ? 'num' : base.t === 's' ? 'name' : 'other';
    const long = base.t === 's' && nameText(base.name).length > 1;
    if (prev && (kind === 'num' || (prev === 'name' && kind === 'name' && long))) out.push(T('·'));
    else if (prev && (long || f.t === 'fn' || (f.t === '^' && f.b.t === 'fn') || prev === 'other')) out.push(T('\u2009'));
    out.push(wrapD(f, PREC.prod + 0.1));
    prev = kind === 'name' && long ? 'other' : kind;
  }
  return row(out);
}
function productD(fr: ReturnType<typeof fraction>): D {
  const whole = fr.f !== null ? (fr.f === 1 && (fr.top.length || fr.bottom.length) ? '' : decimalText(fr.f)) : fr.n === 1n && fr.top.length ? '' : digits(fr.n);
  // A plain fraction in front of something long stays in front: ½·ln(x + 1), not ln(x + 1) over 2.
  const front = fr.d !== 1n && !fr.bottom.length && fr.top.length === 1 && (fr.top[0].t === 'fn' || fr.top[0].t === '+' || fr.top[0].t === 'm');
  if (front) return row([{ k: 'frac', n: T(digits(fr.n)), d: T(digits(fr.d)) }, T('\u2009'), wrapD(fr.top[0], PREC.prod + 0.1)]);
  const top = fr.top.length || whole ? side(fr.top, whole) : T('1');
  if (fr.d === 1n && !fr.bottom.length) return top;
  const single = (l: E[], lead: string) => (!lead && l.length === 1 ? draw(l[0])[0] : side(l, lead));
  return { k: 'frac', n: fr.top.length ? single(fr.top, whole) : T(whole || '1'), d: single(fr.bottom, fr.d === 1n ? '' : digits(fr.d)) };
}
export const layout = (e: E): D => draw(e)[0];
