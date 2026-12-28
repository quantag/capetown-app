// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createElement as el, memo, type ReactNode } from 'react';

/**
 * What an AI writes, drawn: headings, lists, tables, code, links and formulas (LaTeX, drawn by the browser as MathML).
 * An answer is a text from outside. It is taken apart into plain elements here and never becomes a page: no HTML of
 * it runs, no picture of it is fetched, and a link is only opened by a press.
 */

// ---------------------------------------------------------------- formulas
const SIGN: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', infty: '∞', partial: '∂', nabla: '∇', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', emptyset: '∅', varnothing: '∅', aleph: 'ℵ', degree: '°', ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', prime: '′', angle: '∠', triangle: '△',
};
const OP: Record<string, string> = {
  cdot: '⋅', times: '×', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '•', oplus: '⊕', otimes: '⊗', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝', ll: '≪', gg: '≫', in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', setminus: '∖', land: '∧', wedge: '∧', lor: '∨', vee: '∨', neg: '¬', lnot: '¬', forall: '∀', exists: '∃',
  to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', implies: '⟹', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⟺', mapsto: '↦', uparrow: '↑', downarrow: '↓', longrightarrow: '⟶', perp: '⊥', parallel: '∥', mid: '∣', therefore: '∴', because: '∵', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', lbrace: '{', rbrace: '}', lvert: '|', rvert: '|', vert: '|', Vert: '‖', lVert: '‖', rVert: '‖', colon: ':', models: '⊨', vdash: '⊢',
};
const BIG: Record<string, string> = { sum: '∑', prod: '∏', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', bigotimes: '⨂' };
const WORD = /^(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|lg|exp|lim|limsup|liminf|max|min|sup|inf|det|dim|ker|gcd|arg|argmax|argmin|deg|Pr|mod)$/;
const ACCENT: Record<string, string> = { hat: '^', widehat: '^', bar: '‾', overline: '‾', vec: '→', tilde: '~', widetilde: '~', dot: '˙', ddot: '¨' };
const FONT: Record<string, string> = { mathbf: 'bold', boldsymbol: 'bold', bm: 'bold', mathit: 'italic' };
const DOUBLE: Record<string, string> = { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' };
const SPACE: Record<string, string> = { ',': '0.17em', ':': '0.22em', '>': '0.22em', ';': '0.28em', ' ': '0.3em', quad: '1em', qquad: '2em' };
const FORMULA_MAX = 4000;

type Bit = { t: 'cmd' | 'chr'; v: string };
class Odd extends Error {}
function bits(s: string): Bit[] {
  const out: Bit[] = [];
  for (let i = 0; i < s.length;) {
    if (s[i] === '\\') { const m = /^\\([A-Za-z]+|[\s\S])/.exec(s.slice(i, i + 40)); if (!m) throw new Odd(); out.push({ t: 'cmd', v: m[1] }); i += m[0].length; if (/^[A-Za-z]/.test(m[1])) while (s[i] === ' ') i++; } else { const c = String.fromCodePoint(s.codePointAt(i)!); out.push({ t: 'chr', v: c }); i += c.length; }
  }
  return out;
}
/** Reads a formula. What it does not know it gives up on as a whole (Odd): then the formula stands as it was written. */
class Formula {
  private i = 0; private deep = 0;
  constructor(private b: Bit[], private block: boolean) {}
  private at = (v: string, t: Bit['t'] = 'chr') => this.b[this.i]?.t === t && this.b[this.i].v === v;
  private skip() { while (this.at(' ') || this.at('\n') || this.at('\t')) this.i++; }
  all(): ReactNode[] { const r = this.row(() => false); if (this.i < this.b.length) throw new Odd(); return r; }
  private row(end: () => boolean): ReactNode[] {
    if (++this.deep > 30) throw new Odd();
    const out: ReactNode[] = [];
    for (this.skip(); this.i < this.b.length && !end(); this.skip()) out.push(this.one(out.length));
    this.deep--;
    return out;
  }
  private group(k?: string | number): ReactNode {
    this.skip();
    if (!this.at('{')) return this.atom(k);
    this.i++; const r = this.row(() => this.at('}')); if (!this.at('}')) throw new Odd(); this.i++;
    return el('mrow', { key: k }, ...r);
  }
  /** The plain letters of {…}, for \text and the names of surroundings. */
  private raw(): string {
    this.skip(); if (!this.at('{')) throw new Odd();
    let s = ''; this.i++;
    for (let n = 1; ; this.i++) { const x = this.b[this.i]; if (!x) throw new Odd(); if (x.t === 'chr' && x.v === '{') n++; if (x.t === 'chr' && x.v === '}' && !--n) break; s += x.t === 'cmd' ? (/^[A-Za-z]/.test(x.v) ? `\\${x.v} ` : x.v) : x.v; }
    this.i++; return s;
  }
  private one(k: number): ReactNode {
    const from = this.b[this.i], big = from.t === 'cmd' && (from.v in BIG || /^(lim|max|min|sup|inf|argmax|argmin)$/.test(from.v)) && !/int$/.test(from.v);
    const base = this.atom(k); let sub: ReactNode = null, sup: ReactNode = null;
    for (this.skip(); ; this.skip()) {
      if (this.at('_') && !sub) { this.i++; sub = this.group(); }
      else if (this.at('^') && !sup) { this.i++; sup = this.group(); }
      else if (this.at("'") && !sup) { let n = ''; while (this.at("'")) { n += '′'; this.i++; } sup = el('mo', null, n); }
      else if (this.at('limits', 'cmd') || this.at('nolimits', 'cmd')) this.i++;
      else break;
    }
    if (!sub && !sup) return base;
    const over = big && this.block;
    return sub && sup ? el(over ? 'munderover' : 'msubsup', { key: k }, base, sub, sup) : sub ? el(over ? 'munder' : 'msub', { key: k }, base, sub) : el(over ? 'mover' : 'msup', { key: k }, base, sup);
  }
  private fence(k?: string | number): ReactNode {
    const x = this.b[this.i++]; if (!x) throw new Odd();
    const v = x.t === 'cmd' ? (x.v === '|' ? '‖' : OP[x.v] ?? (/^[{}]$/.test(x.v) ? x.v : '')) : x.v === '.' ? '' : x.v;
    if (x.t === 'cmd' && !v) throw new Odd();
    return el('mo', { key: k, stretchy: 'true', fence: 'true' }, v);
  }
  private table(name: string, k?: string | number): ReactNode {
    if (name === 'array') this.raw();
    const rows: ReactNode[] = [], close = () => this.at('end', 'cmd'); let cells: ReactNode[] = [];
    for (;;) {
      const c = this.row(() => close() || this.at('&') || this.at('\\', 'cmd'));
      cells.push(el('mtd', { key: cells.length, ...(/align|cases|split/.test(name) ? { style: { textAlign: name === 'cases' || cells.length % 2 ? 'left' : 'right' } } : {}) }, ...c));
      if (this.at('&')) { this.i++; continue; }
      if (cells.length > 1 || c.length) rows.push(el('mtr', { key: rows.length }, ...cells));
      cells = [];
      if (this.at('\\', 'cmd')) { this.i++; continue; }
      if (!close()) throw new Odd();
      this.i++; if (this.raw() !== name) throw new Odd();
      break;
    }
    const [l, r] = ({ pmatrix: '()', bmatrix: '[]', vmatrix: '||', Vmatrix: '‖‖', Bmatrix: '{}', cases: '{ ' } as Record<string, string>)[name] ?? '';
    return el('mrow', { key: k }, l && el('mo', { stretchy: 'true', fence: 'true' }, l), el('mtable', null, ...rows), r?.trim() && el('mo', { stretchy: 'true', fence: 'true' }, r));
  }
  private atom(k?: string | number): ReactNode {
    this.skip();
    const x = this.b[this.i++]; if (!x) throw new Odd();
    if (x.t === 'chr') {
      if (x.v === '{') { this.i--; return this.group(k); }
      if (/[0-9]/.test(x.v)) { let n = x.v; while (this.b[this.i]?.t === 'chr' && (/[0-9]/.test(this.b[this.i].v) || (/[.,]/.test(this.b[this.i].v) && this.b[this.i + 1]?.t === 'chr' && /[0-9]/.test(this.b[this.i + 1].v)))) n += this.b[this.i++].v; return el('mn', { key: k }, n); }
      if (/\p{L}/u.test(x.v)) return el('mi', { key: k }, x.v);
      if (x.v === '~') return el('mspace', { key: k, width: '0.3em' });
      if (/[}_^&$#%]/.test(x.v)) throw new Odd();
      return el('mo', { key: k, ...(/[()[\]|]/.test(x.v) ? { stretchy: 'false' } : {}) }, x.v === '-' ? '−' : x.v === '*' ? '∗' : x.v);
    }
    const c = x.v;
    if (c in SPACE) return el('mspace', { key: k, width: SPACE[c] });
    if (c === '!') return el('mspace', { key: k, width: '0' });
    if (/^[{}%$#&_]$/.test(c)) return el('mo', { key: k, stretchy: 'false' }, c);
    if (c === '|') return el('mo', { key: k, stretchy: 'false' }, '‖');
    if (c in SIGN) return el('mi', { key: k }, SIGN[c]);
    if (c in BIG) return el('mo', { key: k, ...(/int$/.test(c) ? {} : { movablelimits: 'false' }), largeop: 'true' }, BIG[c]);
    if (c in OP) return el('mo', { key: k, ...(/^(l|r)/.test(c) ? { stretchy: 'false' } : {}) }, OP[c]);
    if (WORD.test(c)) return el('mi', { key: k, mathvariant: 'normal' }, c);
    if (/^[dtc]?frac$/.test(c)) return el('mfrac', { key: k }, this.group(), this.group());
    if (/^[dt]?binom$/.test(c)) return el('mrow', { key: k }, el('mo', null, '('), el('mfrac', { linethickness: '0' }, this.group(), this.group()), el('mo', null, ')'));
    if (c === 'sqrt') {
      this.skip();
      if (!this.at('[')) return el('msqrt', { key: k }, this.group());
      this.i++; const n = el('mrow', null, ...this.row(() => this.at(']'))); if (!this.at(']')) throw new Odd(); this.i++;
      return el('mroot', { key: k }, this.group(), n);
    }
    if (/^(text|textrm|textit|textbf|mathrm|operatorname|mathsf|mathtt|mbox)$/.test(c)) return el('mtext', { key: k, ...(c === 'textbf' ? { style: { fontWeight: 700 } } : {}) }, this.raw().replace(/^ | $/g, '\u00a0'));
    if (c === 'mathbb') { const s = this.raw(); return el('mi', { key: k, mathvariant: 'normal' }, [...s].map((l) => DOUBLE[l] ?? l).join('')); }
    if (c in FONT) return el('mrow', { key: k, style: FONT[c] === 'bold' ? { fontWeight: 700 } : undefined }, this.group());
    if (/^(mathcal|mathscr|mathfrak|displaystyle|textstyle|mathop|mathbin|mathrel)$/.test(c)) { this.skip(); return /^(display|text)style$/.test(c) ? el('mrow', { key: k }) : this.group(k); }
    if (c in ACCENT) return el('mover', { key: k, accent: 'true' }, this.group(), el('mo', { stretchy: /wide|over|vec/.test(c) ? 'true' : 'false' }, ACCENT[c]));
    if (c === 'underline') return el('munder', { key: k }, this.group(), el('mo', { stretchy: 'true' }, '_'));
    if (c === 'boxed') return el('mrow', { key: k, className: 'mabox' }, this.group());
    if (c === 'left') {
      const l = this.fence('l'), r = this.row(() => this.at('right', 'cmd')); if (!this.at('right', 'cmd')) throw new Odd(); this.i++;
      return el('mrow', { key: k }, l, ...r, this.fence('r'));
    }
    if (/^([bB]ig+)[lrm]?$/.test(c)) return this.fence(k);
    if (c === 'begin') { const n = this.raw(); if (!/^([pbvVB]?matrix|smallmatrix|cases|aligned|align\*?|split|array|gathered)$/.test(n)) throw new Odd(); return this.table(n, k); }
    throw new Odd();
  }
}
/** A formula, or null when it holds something that is not known here. */
export function formula(tex: string, block: boolean, key?: string | number): ReactNode {
  const s = tex.trim();
  if (!s || s.length > FORMULA_MAX) return null;
  try { return el('math', { key, display: block ? 'block' : 'inline', 'data-tex': s }, el('mrow', null, ...new Formula(bits(s), block).all())); } catch (e) { if (e instanceof Odd) return null; throw e; }
}

// ---------------------------------------------------------------- text
const linkOf = (s: string): string | null => { try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; } };
const link = (href: string, inside: ReactNode, key: string) => <a key={key} href={href} target="_blank" rel="noopener noreferrer" title={href}>{inside}</a>;
/** What stands inside a line. Each kind once, the first that begins wins. Every repeat is bounded, so no text can make this slow. */
const INLINE = /(`{1,3})([^`\n]{1,2000})\1|\\\(([\s\S]{1,2000}?)\\\)|\\\[([\s\S]{1,4000}?)\\\]|\$\$([^$]{1,4000})\$\$|\$(?!\s)([^$\n]{1,1000}?)(?<!\s)\$(?!\d)|\*\*(?!\s)([^\n]{1,3000}?)\*\*|(?<![\w*])\*(?![\s*])([^*\n]{1,2000}?)\*(?![\w*])|(?<![\w_])_(?![\s_])([^_\n]{1,2000}?)_(?![\w_])|~~([^~\n]{1,2000})~~|\[([^\][\n]{1,500})\]\((https?:\/\/[^\s()]{1,1500})\)|(https?:\/\/[^\s<>()[\]"'`*]{4,1500})/;
/** A longer line is no prose; it is shown as it is. */
const LINE_MAX = 20_000;
export function inline(s: string, key = 'i', deep = 0): ReactNode[] {
  const out: ReactNode[] = []; let rest = s, n = 0;
  if (s.length > LINE_MAX) return [s];
  while (rest) {
    const m = deep < 6 ? INLINE.exec(rest) : null;
    if (!m) { out.push(rest); break; }
    if (m.index) out.push(rest.slice(0, m.index));
    const k = `${key}.${n++}`, tex = m[3] ?? m[4] ?? m[5] ?? m[6]; let whole = m[0];
    if (m[2] !== undefined) out.push(<code key={k}>{m[2]}</code>);
    else if (tex !== undefined) out.push(formula(tex, m[4] !== undefined || m[5] !== undefined, k) ?? <code key={k}>{tex}</code>);
    else if (m[7] !== undefined) out.push(<strong key={k}>{inline(m[7], k, deep + 1)}</strong>);
    else if (m[8] !== undefined || m[9] !== undefined) out.push(<em key={k}>{inline(m[8] ?? m[9], k, deep + 1)}</em>);
    else if (m[10] !== undefined) out.push(<s key={k}>{inline(m[10], k, deep + 1)}</s>);
    else { const bare = m[13]?.replace(/[.,;:!?]+$/, ''), href = linkOf(m[12] ?? bare ?? ''); if (bare) whole = bare; out.push(href ? link(href, m[11] !== undefined ? m[11] : bare, k) : whole); }
    rest = rest.slice(m.index + whole.length);
  }
  return out;
}
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const ITEM = /^(\s{0,12})([-*+]|\d{1,4}[.)])\s+(.*)$/;
/** The parts of a text, one below the other. */
export function blocks(text: string, deep = 0, key = 'b'): ReactNode[] {
  const l = text.split('\n'), out: ReactNode[] = []; let para: string[] = [];
  const k = () => `${key}${out.length}`;
  const flush = () => { if (para.length) { const at = k(); out.push(<p key={at}>{para.flatMap((x, i) => [...(i ? [<br key={`br${i}`} />] : []), ...inline(x, `${at}.${i}`)])}</p>); para = []; } };
  for (let i = 0; i < l.length; i++) {
    const s = l[i], t = s.trim(); let m: RegExpExecArray | null;
    if (!t) { flush(); continue; }
    if ((m = /^(`{3,}|~{3,})\s*([\w+#.-]{0,30})/.exec(t))) {
      flush(); const code: string[] = [], end = m[1]; i++;
      while (i < l.length && !(l[i].trim().startsWith(end) && !l[i].trim().slice(end.length).trim())) code.push(l[i++]);
      out.push(<pre key={k()} data-code={m[2] || undefined}><code>{code.join('\n')}</code></pre>); continue;
    }
    if ((m = /^(\$\$|\\\[)/.exec(t))) {
      const close = m[1] === '$$' ? '$$' : '\\]'; let j = i, tex = t.slice(2);
      while (!tex.includes(close) && j + 1 < l.length && j - i < 60) tex += `\n${l[++j]}`;
      const at = tex.indexOf(close);
      if (at >= 0) { flush(); const f = formula(tex.slice(0, at), true); out.push(f ? <div key={k()} className="maformula">{f}</div> : <pre key={k()}><code>{tex.slice(0, at).trim()}</code></pre>); i = j; const after = tex.slice(at + 2).trim(); if (after) para.push(after); continue; }
    }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(t))) { flush(); out.push(el(`h${Math.min(6, m[1].length + 2)}`, { key: k() }, ...inline(m[2], k()))); continue; }
    if (/^([-*_])(\s*\1){2,}$/.test(t)) { flush(); out.push(<hr key={k()} />); continue; }
    if (t.startsWith('>') && deep < 5) { flush(); const q: string[] = []; while (i < l.length && l[i].trim().startsWith('>')) q.push(l[i++].trim().replace(/^>\s?/, '')); i--; out.push(<blockquote key={k()}>{blocks(q.join('\n'), deep + 1, `${k()}q`)}</blockquote>); continue; }
    if (t.includes('|') && i + 1 < l.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l[i + 1]) && l[i + 1].includes('-')) {
      flush(); const head = cells(s), at = k(), side = cells(l[i + 1]).map((c) => (/^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'right' : undefined)), rows: string[][] = [];
      for (i += 2; i < l.length && l[i].trim() && l[i].includes('|') && rows.length < 500; i++) rows.push(cells(l[i])); i--;
      out.push(<div key={at} className="matable"><table><thead><tr>{head.map((c, n) => <th key={n} style={{ textAlign: side[n] }}>{inline(c, `${at}h${n}`)}</th>)}</tr></thead><tbody>{rows.map((r, y) => <tr key={y}>{head.map((_, n) => <td key={n} style={{ textAlign: side[n] }}>{inline(r[n] ?? '', `${at}.${y}.${n}`)}</td>)}</tr>)}</tbody></table></div>); continue;
    }
    if ((m = ITEM.exec(s)) && deep < 6) {
      flush(); const at = k(), indent = m[1].length, sorted = /\d/.test(m[2]), first = parseInt(m[2], 10), items: string[][] = [];
      for (; i < l.length; i++) {
        const x = ITEM.exec(l[i]);
        if (x && x[1].length <= indent + 1 && /\d/.test(x[2]) === sorted && x[1].length >= indent) { items.push([x[3]]); continue; }
        if (!l[i].trim()) { let j = i + 1; while (j < l.length && !l[j].trim()) j++; const next = l[j] as string | undefined; if (next !== undefined && (/^\s{2,}/.test(next) || (ITEM.exec(next)?.[1].length === indent && /\d/.test(ITEM.exec(next)![2]) === sorted))) { items[items.length - 1].push(''); continue; } break; }
        if (/^\s/.test(l[i]) && l[i].search(/\S/) > indent) { items[items.length - 1].push(l[i].slice(Math.min(l[i].search(/\S/), indent + (sorted ? 3 : 2)))); continue; }
        break;
      }
      i--;
      const inner = items.map((x, n) => { const only = x.filter((y) => y.trim()).length === 1; return <li key={n}>{only ? inline(x[0], `${at}.${n}`) : blocks(x.join('\n'), deep + 1, `${at}.${n}.`)}</li>; });
      out.push(sorted ? <ol key={at} start={first === 1 ? undefined : first}>{inner}</ol> : <ul key={at}>{inner}</ul>); continue;
    }
    para.push(t);
  }
  flush();
  return out;
}
/** A text of an AI. Drawn anew only when it changes: a long talk has many. */
export const MultiAiText = memo(function MultiAiText({ text }: { text: string }) { return <div className="matext">{blocks(text)}</div>; });
