// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the Tester (Apps, Tools) checks in an answer of a service, and what it takes out of one for the next request.
 * Plain functions with nothing imported, so that the Monitor, a test and a server can use the same rules.
 */
export interface Answer {
  status: number;
  /** The words beside the status, as the service wrote them. */
  reason: string;
  /** In the order they came; names in small letters. */
  headers: [string, string][];
  /** The body as text. */
  text: string;
  /** How many bytes the body had. */
  size: number;
  /** From the request sent until the whole answer was here, in ms. */
  ms: number;
}

export type CheckOn = 'status' | 'time' | 'header' | 'body' | 'json';
export type CheckOp = 'is' | 'not' | 'has' | 'lacks' | 'matches' | 'under' | 'over' | 'exists' | 'missing';
export interface Check {
  on: CheckOn;
  /** The header's name, or the path into the JSON (`data.items[0].id`). */
  name?: string;
  op: CheckOp;
  value?: string;
}
/** A value of an answer that later requests use as {{name}}. */
export interface Taken { name: string; from: 'json' | 'header' | 'status'; path: string }

/** Which comparisons fit what. The first is what a new check starts with. */
export const OPS: Record<CheckOn, CheckOp[]> = {
  status: ['is', 'not'],
  time: ['under'],
  header: ['exists', 'missing', 'is', 'not', 'has', 'matches'],
  body: ['has', 'lacks', 'is', 'matches'],
  json: ['exists', 'missing', 'is', 'not', 'has', 'matches', 'over', 'under'],
};
export const OP_WORDS: Record<CheckOp, string> = { is: 'is', not: 'is not', has: 'contains', lacks: 'does not contain', matches: 'matches', under: 'is under', over: 'is over', exists: 'is there', missing: 'is not there' };
export const ON_WORDS: Record<CheckOn, string> = { status: 'Status', time: 'Time, ms', header: 'Header', body: 'Body', json: 'JSON field' };
export const needsName = (on: CheckOn) => on === 'header' || on === 'json';
export const needsValue = (op: CheckOp) => op !== 'exists' && op !== 'missing';
export const VAR = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;

export const headerOf = (a: Answer, name: string): string | undefined => {
  const n = name.trim().toLowerCase(), all = a.headers.filter(([k]) => k === n).map(([, v]) => v);
  return all.length ? all.join(', ') : undefined;
};

/** The body as JSON. `undefined`: it is none. */
export function jsonOf(a: Answer): unknown {
  const t = a.text.trim();
  if (!t) return undefined;
  try { return JSON.parse(t); } catch { return undefined; }
}

/**
 * A place in a JSON value: `a.b[0].c`, `$.a.b`, `["a key"].x`, and `length` of a list or a text.
 * `undefined`: there is nothing at that place.
 */
export function at(root: unknown, path: string): unknown {
  const p = path.trim().replace(/^\$\.?/, '');
  if (!p) return root;
  const parts: (string | number)[] = [];
  const re = /\.?([^.[\]]+)|\[(\d+)\]|\[(?:"([^"]*)"|'([^']*)')\]/y;
  for (let i = 0; i < p.length;) {
    re.lastIndex = i;
    const m = re.exec(p);
    if (!m) return undefined;
    parts.push(m[2] !== undefined ? Number(m[2]) : (m[1] ?? m[3] ?? m[4]));
    i = re.lastIndex;
  }
  let x: unknown = root;
  for (const k of parts) {
    if (x === null || x === undefined) return undefined;
    if (k === 'length' && (Array.isArray(x) || typeof x === 'string')) { x = x.length; continue; }
    if (typeof x !== 'object') return undefined;
    if (Array.isArray(x)) { if (typeof k !== 'number' && !/^\d+$/.test(k)) return undefined; x = x[Number(k)]; continue; }
    x = Object.prototype.hasOwnProperty.call(x, k) ? (x as Record<string, unknown>)[k] : undefined;
  }
  return x;
}

/** A value as the words that are compared and shown. */
export const shown = (x: unknown): string => (typeof x === 'string' ? x : x === undefined ? '' : JSON.stringify(x));
const short = (s: string, n = 200) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** `200`, `2xx`, `200-299`, and several with commas. */
export function statusFits(status: number, want: string): boolean {
  return want.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).some((w) => {
    if (/^\dxx$/.test(w)) return Math.floor(status / 100) === Number(w[0]);
    const r = /^(\d{3})\s*-\s*(\d{3})$/.exec(w);
    if (r) return status >= Number(r[1]) && status <= Number(r[2]);
    return /^\d{3}$/.test(w) && status === Number(w);
  });
}
/** A pattern of the person. Null: it is none. Long texts are cut before it runs, so a bad pattern cannot hang the window for long. */
function pattern(src: string): RegExp | null { try { return new RegExp(src); } catch { return null; } }
const MATCH_MAX = 200_000;

function compare(got: string | undefined, raw: unknown, op: CheckOp, value: string): { ok: boolean; why?: string } {
  switch (op) {
    case 'exists': return { ok: got !== undefined };
    case 'missing': return { ok: got === undefined };
    case 'is': return { ok: got !== undefined && got === value };
    case 'not': return { ok: got !== value };
    case 'has': return { ok: got !== undefined && got.includes(value) };
    case 'lacks': return { ok: got === undefined || !got.includes(value) };
    case 'matches': { const re = pattern(value); return re ? { ok: got !== undefined && re.test(got.slice(0, MATCH_MAX)) } : { ok: false, why: 'This is not a pattern (regular expression).' }; }
    case 'over': case 'under': {
      const n = typeof raw === 'number' ? raw : got !== undefined && got.trim() !== '' ? Number(got) : NaN, w = Number(value);
      if (value.trim() === '' || !Number.isFinite(w)) return { ok: false, why: 'The check needs a number.' };
      if (!Number.isFinite(n)) return { ok: false, why: 'The value is not a number.' };
      return { ok: op === 'over' ? n > w : n < w };
    }
  }
}

export interface Verdict { ok: boolean; /** The check in words. */ said: string; /** What the answer had there. */ got: string; why?: string }

/** One check against an answer. `value` is already filled with the variables. */
export function judge(c: Check, a: Answer, value = c.value ?? ''): Verdict {
  const what = `${ON_WORDS[c.on].replace(', ms', '')}${needsName(c.on) ? ` ${c.name ?? ''}` : ''} ${OP_WORDS[c.op]}${needsValue(c.op) ? ` ${short(value, 80)}` : ''}${c.on === 'time' ? ' ms' : ''}`;
  if (!OPS[c.on].includes(c.op)) return { ok: false, said: what, got: '', why: 'This check cannot be made.' };
  if (needsName(c.on) && !c.name?.trim()) return { ok: false, said: what, got: '', why: c.on === 'header' ? 'The check names no header.' : 'The check names no field.' };
  if (c.on === 'status') {
    if (!value.trim()) return { ok: false, said: what, got: String(a.status), why: 'The check names no status.' };
    const fits = statusFits(a.status, value);
    return { ok: c.op === 'is' ? fits : !fits, said: what, got: String(a.status) };
  }
  if (c.on === 'time') { const r = compare(String(a.ms), a.ms, c.op, value); return { ...r, said: what, got: `${a.ms} ms` }; }
  if (c.on === 'header') { const h = headerOf(a, c.name!); return { ...compare(h, h, c.op, value), said: what, got: h === undefined ? 'no such header' : short(h) }; }
  if (c.on === 'body') return { ...compare(a.text, a.text, c.op, value), said: what, got: a.text ? short(a.text, 120) : 'empty' };
  const j = jsonOf(a);
  if (j === undefined) return { ok: c.op === 'missing', said: what, got: 'the body is not JSON', ...(c.op === 'missing' ? {} : { why: 'The body is not JSON.' }) };
  const v = at(j, c.name!);
  return { ...compare(v === undefined ? undefined : shown(v), v, c.op, value), said: what, got: v === undefined ? 'no such field' : short(shown(v)) };
}

/** The value a later request gets. `undefined`: the answer has none there. */
export function pick(t: Taken, a: Answer): string | undefined {
  if (t.from === 'status') return String(a.status);
  if (t.from === 'header') return headerOf(a, t.path);
  const j = jsonOf(a);
  const v = j === undefined ? undefined : at(j, t.path);
  return v === undefined || v === null ? undefined : shown(v);
}

/**
 * Puts the variables into a text: {{name}}. `missing` names those that have no value; they stay as written.
 * {{$uuid}}, {{$time}} (seconds), {{$ms}} and {{$random}} are made new at each place.
 */
export function fill(text: string, vars: ReadonlyMap<string, string>, made: { uuid: () => string; now: () => number; random: () => number } = { uuid: () => crypto.randomUUID(), now: () => Date.now(), random: () => Math.floor(Math.random() * 1_000_000) }): { text: string; missing: string[]; used: string[] } {
  const missing: string[] = [], used: string[] = [];
  const out = text.replace(/\{\{\s*(\$?[A-Za-z_][A-Za-z0-9_]{0,39})\s*\}\}/g, (all, name: string) => {
    if (name === '$uuid') return made.uuid();
    if (name === '$time') return String(Math.floor(made.now() / 1000));
    if (name === '$ms') return String(made.now());
    if (name === '$random') return String(made.random());
    const v = vars.get(name);
    if (v === undefined) { if (!missing.includes(name)) missing.push(name); return all; }
    if (!used.includes(name)) used.push(name);
    return v;
  });
  return { text: out, missing, used };
}
/** The names of the variables a text uses. */
export const namesIn = (text: string): string[] => [...new Set([...text.matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]{0,39})\s*\}\}/g)].map((m) => m[1]))];
/** What to write as the name of a check, as an example. */
export const NEEDS: Record<string, string> = { header: 'content-type', json: 'data.items[0].id' };
