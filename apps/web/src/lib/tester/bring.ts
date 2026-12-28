// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Requests brought into the Tester from elsewhere and given out again: a Postman collection (v2.0 and v2.1), a
 * Postman environment, a cURL line.
 *
 * Three rules hold for everything read here.
 * - Nothing of a file is run. Scripts of a collection are counted and said to be left out; only the two plainest
 *   assertions (the status, the time) are read out of their text as checks.
 * - No secret comes into a suite. A token, a password or a key written into the file becomes a secret variable
 *   with no value; its owner sets it once and it is kept in the Vault, for the service that uses it.
 * - What is made here goes through the store's own reader (readSuite), like a suite from any file.
 */
import { VAR, type Check } from './checks';
import { METHODS, type Method } from './http';
import { CHECKS_MAX, HEADERS_MAX, STEPS_MAX, VARS_MAX, BODY_KEPT, PCT, newId, readSuite, withAuth, type Auth, type Step, type Suite, type Var } from './store';

export interface Brought { suite: Suite; notes: string[] }

/** Names of headers and variables whose value is a secret wherever it stands. */
const SECRET_NAME = /(^|[^a-z])(authori[sz]ation|cookie|token|secret|passw(or)?d|pwd|api[-_ ]?key|apikey|access[-_ ]?key|private[-_ ]?key|credential|signature|session)/i;
const HAS_VAR = /\{\{[^{}]+\}\}/;
const OWN = { $guid: '$uuid', $randomUUID: '$uuid', $timestamp: '$time', $isoTimestamp: '$time', $randomInt: '$random' } as Record<string, string>;

/** A name that the Tester takes, made from any name. */
const nameOf = (raw: string): string => {
  const n = raw.trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^(\d)/, '_$1').slice(0, 40);
  return VAR.test(n) ? n : 'value';
};
/** {{names}} of a text written as the Tester's own. */
const renamed = (t: unknown): string => (typeof t === 'string' ? t : t === undefined || t === null ? '' : String(t))
  .replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_m, n: string) => `{{${n.startsWith('$') ? OWN[n] ?? n : nameOf(n)}}}`);

class Vars {
  list: Var[] = [];
  lost = 0;
  private has = (n: string) => this.list.some((v) => v.name === n);
  plain(raw: string, value: string) {
    const name = nameOf(raw);
    if (this.has(name)) return;
    if (SECRET_NAME.test(raw) && value && !HAS_VAR.test(value)) { this.lost++; this.push({ name, secret: true }); } else this.push({ name, value: renamed(value).slice(0, 4000) });
  }
  /** A secret variable for what stood in the file as itself; gives back how to write it in a request. */
  secret(wish: string): string {
    let name = nameOf(wish);
    for (let i = 2; this.list.some((v) => v.name === name && !v.secret); i++) name = `${nameOf(wish).slice(0, 37)}_${i}`;
    if (!this.has(name)) { this.push({ name, secret: true }); this.lost++; }
    return `{{${name}}}`;
  }
  /** A value of a sign-in: kept if it is written with variables, a secret variable otherwise. */
  held(value: unknown, wish: string): string {
    const v = renamed(value);
    return !v ? '' : HAS_VAR.test(v) ? v : this.secret(wish);
  }
  private push(v: Var) { if (this.list.length < VARS_MAX) this.list.push(v); }
}

/** A field of Postman's sign-in, which is a list of {key, value} in v2.1 and a plain object in v2.0. */
const field = (a: any, key: string): unknown => (Array.isArray(a) ? a.find((x: any) => x?.key === key)?.value : a?.[key]);
function authOf(a: any, vars: Vars, notes: Set<string>): Auth | null | undefined {
  if (!a || typeof a.type !== 'string') return undefined;
  if (a.type === 'noauth') return null;
  const p = a[a.type];
  if (a.type === 'bearer') return { kind: 'bearer', token: vars.held(field(p, 'token'), 'token') };
  if (a.type === 'basic') return { kind: 'basic', user: renamed(field(p, 'username')), pass: vars.held(field(p, 'password'), 'password') };
  if (a.type === 'apikey') return { kind: 'apikey', name: renamed(field(p, 'key')) || 'X-API-Key', value: vars.held(field(p, 'value'), 'api_key'), in: field(p, 'in') === 'query' ? 'query' : 'header' };
  notes.add(`The sign-in kind “${a.type.slice(0, 20)}” is not known here yet: those requests come without a sign-in.`);
  return null;
}

function urlOf(u: any): string {
  if (typeof u === 'string') return renamed(u);
  if (typeof u?.raw === 'string') return renamed(u.raw);
  if (!u) return '';
  const host = Array.isArray(u.host) ? u.host.join('.') : String(u.host ?? ''), path = Array.isArray(u.path) ? u.path.join('/') : String(u.path ?? '');
  const q = (Array.isArray(u.query) ? u.query : []).filter((x: any) => x && !x.disabled && x.key).map((x: any) => `${x.key}=${x.value ?? ''}`).join('&');
  return renamed(`${u.protocol ? `${u.protocol}://` : ''}${host}${u.port ? `:${u.port}` : ''}${path ? `/${path}` : ''}${q ? `?${q}` : ''}`);
}

const pairs = (l: any): [string, string][] => (Array.isArray(l) ? l : []).filter((x: any) => x && !x.disabled && typeof x.key === 'string' && x.key).map((x: any) => [x.key, typeof x.value === 'string' ? x.value : String(x.value ?? '')]);
const form = (l: [string, string][]): string => l.map(([k, v]) => `${HAS_VAR.test(k) ? k : encodeURIComponent(k)}=${HAS_VAR.test(v) ? v : encodeURIComponent(v)}`).join('&');

function bodyOf(b: any, notes: Set<string>): { body: string; type?: string } {
  if (!b || b.disabled) return { body: '' };
  if (b.mode === 'raw') return { body: renamed(b.raw).replace(/\r\n?/g, '\n'), ...(b.options?.raw?.language === 'json' ? { type: 'application/json' } : b.options?.raw?.language === 'xml' ? { type: 'application/xml' } : {}) };
  if (b.mode === 'urlencoded') return { body: renamed(form(pairs(b.urlencoded))), type: 'application/x-www-form-urlencoded' };
  if (b.mode === 'graphql') {
    let v: unknown = {};
    try { v = b.graphql?.variables ? JSON.parse(b.graphql.variables) : {}; } catch { /* written with variables: left out */ }
    return { body: renamed(JSON.stringify({ query: String(b.graphql?.query ?? ''), variables: v })), type: 'application/json' };
  }
  if (b.mode === 'formdata') notes.add('A form with parts (form-data) is not sent yet: those requests come with no body.');
  if (b.mode === 'file') notes.add('A file as the body is not sent yet: those requests come with no body.');
  return { body: '' };
}

/** The two plainest assertions of a test script, read out of its text. Nothing of the script is run. */
function checksOf(events: any): { checks: Check[]; scripts: number } {
  const checks: Check[] = [];
  let scripts = 0;
  for (const e of Array.isArray(events) ? events : []) {
    const src = Array.isArray(e?.script?.exec) ? e.script.exec.join('\n') : typeof e?.script?.exec === 'string' ? e.script.exec : '';
    if (!src.trim()) continue;
    scripts++;
    if (e.listen !== 'test') continue;
    const st = /pm\.response\.to\.have\.status\(\s*(\d{3})\s*\)/.exec(src) ?? /pm\.response\.code\s*\)\s*\.to\.(?:eql|equal)\(\s*(\d{3})\s*\)/.exec(src);
    if (st && !checks.some((c) => c.on === 'status')) checks.push({ on: 'status', op: 'is', value: st[1] });
    const ms = /pm\.response\.responseTime\s*\)\s*\.to\.be\.below\(\s*(\d{1,6})\s*\)/.exec(src);
    if (ms && !checks.some((c) => c.on === 'time')) checks.push({ on: 'time', op: 'under', value: ms[1] });
  }
  return { checks, scripts };
}

/** A header that carries a secret as itself gets a secret variable in its place. */
function headersOf(l: [string, string][], vars: Vars): [string, string][] {
  return l.slice(0, HEADERS_MAX).map(([k, v]) => {
    const value = renamed(v);
    if (!SECRET_NAME.test(k) || !value || HAS_VAR.test(value)) return [renamed(k), value];
    const scheme = /^(Bearer|Basic|Token|ApiKey)\s+/i.exec(value);
    return [renamed(k), `${scheme ? scheme[0] : ''}${vars.secret(/authori[sz]ation/i.test(k) ? 'token' : k)}`];
  });
}

/** A Postman collection as a suite, or null when the text is not one. */
export function fromPostman(textOf: string): Brought | null {
  let d: any;
  try { d = JSON.parse(textOf); } catch { return null; }
  if (d?.collection?.info && Array.isArray(d.collection.item)) d = d.collection;
  if (!d || typeof d.info !== 'object' || !d.info || !Array.isArray(d.item) || !(typeof d.info.schema === 'string' ? /collection/.test(d.info.schema) : typeof d.info.name === 'string')) return null;
  const vars = new Vars(), notes = new Set<string>(), steps: Step[] = [];
  let scripts = checksOf(d.event).scripts, more = 0, plain = 0;
  for (const v of Array.isArray(d.variable) ? d.variable : []) if (v && typeof v.key === 'string' && !v.disabled) vars.plain(v.key, typeof v.value === 'string' ? v.value : String(v.value ?? ''));
  const walk = (items: any[], path: string, over: Auth | null, depth: number) => {
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const name = `${path}${typeof it.name === 'string' ? it.name : 'Request'}`;
      if (Array.isArray(it.item)) {
        scripts += checksOf(it.event).scripts;
        const a = authOf(it.auth, vars, notes);
        if (depth < 12) walk(it.item, `${name} / `, a === undefined ? over : a, depth + 1);
        continue;
      }
      const r = typeof it.request === 'string' ? { url: it.request, method: 'GET' } : it.request;
      if (!r) continue;
      if (steps.length >= STEPS_MAX) { more++; continue; }
      const m = String(r.method ?? 'GET').toUpperCase(), method = (METHODS as readonly string[]).includes(m) ? m as Method : 'GET';
      const url = urlOf(r.url), b = method === 'GET' || method === 'HEAD' ? { body: '' } as { body: string; type?: string } : bodyOf(r.body, notes);
      if (/^http:\/\//i.test(url)) plain++;
      const headers = headersOf(pairs(r.header), vars);
      if (b.type && !headers.some(([k]) => k.toLowerCase() === 'content-type')) headers.push(['Content-Type', b.type]);
      if (b.body.length > BODY_KEPT) { notes.add('A body over 20,000 signs was left out.'); b.body = ''; }
      const a = authOf(r.auth, vars, notes), auth = a === undefined ? over : a, c = checksOf(it.event);
      scripts += c.scripts;
      steps.push({ id: newId(), name: name.slice(-120), method, url, headers, body: b.body, checks: c.checks.length ? c.checks.slice(0, CHECKS_MAX) : [{ on: 'status', op: 'is', value: '2xx' }], take: [], ...(auth ? { auth } : {}) });
    }
  };
  walk(d.item, '', authOf(d.auth, vars, notes) ?? null, 0);
  const suite = readSuite(newId(), { name: (typeof d.info.name === 'string' && d.info.name.trim() ? d.info.name.trim() : 'Collection').slice(0, 80), vars: vars.list, steps }, false);
  if (!suite) return null;
  const out: string[] = [];
  if (suite.steps.length < steps.length) out.push(`${steps.length - suite.steps.length} requests could not be read and were left out.`);
  if (more) out.push(`A suite holds ${STEPS_MAX} requests: ${more} more were left out.`);
  if (scripts) out.push(`${scripts === 1 ? 'One script was' : `${scripts} scripts were`} not brought in and will not run. Checks of the status and the time were taken from them where they were written plainly.`);
  if (vars.lost) out.push(`${vars.lost === 1 ? 'One secret (a token, password or key) was' : `${vars.lost} secrets (tokens, passwords or keys) were`} not taken from the file. Set each once under “Variables and settings”: it is then kept in your Vault.`);
  if (plain) out.push(`${plain === 1 ? 'One request goes' : `${plain} requests go`} to an http:// address. The Tester sends to https only.`);
  return { suite, notes: [...out, ...notes] };
}

/** Variables of a Postman environment (or globals) file. Secret ones and those named like one come with no value. */
export function fromEnvironment(textOf: string): { name: string; vars: Var[]; lost: number } | null {
  let d: any;
  try { d = JSON.parse(textOf); } catch { return null; }
  if (d?.environment?.values) d = d.environment;
  if (!d || !Array.isArray(d.values) || d.info || d.item) return null;
  const vars = new Vars();
  for (const v of d.values) {
    if (!v || typeof v.key !== 'string' || !v.key || v.enabled === false) continue;
    const value = typeof v.value === 'string' ? v.value : String(v.value ?? '');
    if (v.type === 'secret') { if (!vars.list.some((x) => x.name === nameOf(v.key))) vars.secret(v.key); } else vars.plain(v.key, value);
  }
  return { name: typeof d.name === 'string' ? d.name.slice(0, 80) : 'Environment', vars: vars.list, lost: vars.lost };
}

/** Variables put into a suite: one of the same name gets the new value, a secret stays a secret. Gives the number taken. */
export function mergeVars(suite: Suite, vars: Var[]): number {
  let n = 0;
  for (const v of vars) {
    const i = suite.vars.findIndex((x) => x.name === v.name);
    if (i < 0) { if (suite.vars.length >= VARS_MAX) continue; suite.vars.push(v); n++; } else if (!suite.vars[i].secret && !v.secret) { suite.vars[i] = v; n++; } else if (!suite.vars[i].secret && v.secret) { suite.vars[i] = { name: v.name, secret: true }; n++; }
  }
  return n;
}

/** The words of a command line as a shell would cut it: quotes, $'…', a backslash before a line end. */
function words(line: string): string[] | null {
  const out: string[] = [];
  let cur = '', open = false, i = 0;
  const s = line.replace(/\\\r?\n/g, ' ').replace(/[`^]\r?\n/g, ' ');
  while (i < s.length) {
    const c = s[i];
    if (c === "'") { const j = s.indexOf("'", i + 1); if (j < 0) return null; cur += s.slice(i + 1, j); open = true; i = j + 1; continue; }
    if (c === '$' && s[i + 1] === "'") {
      i += 2; open = true;
      for (;; i++) {
        if (i >= s.length) return null;
        if (s[i] === "'") { i++; break; }
        if (s[i] === '\\' && i + 1 < s.length) { i++; cur += ({ n: '\n', r: '\r', t: '\t' } as Record<string, string>)[s[i]] ?? s[i]; } else cur += s[i];
      }
      continue;
    }
    if (c === '"') {
      i++; open = true;
      for (;; i++) {
        if (i >= s.length) return null;
        if (s[i] === '"') { i++; break; }
        if (s[i] === '\\' && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) i++;
        cur += s[i];
      }
      continue;
    }
    if (c === '\\' && i + 1 < s.length) { cur += s[i + 1]; open = true; i += 2; continue; }
    if (/\s/.test(c)) { if (open || cur) out.push(cur); cur = ''; open = false; i++; continue; }
    cur += c; i++;
  }
  if (open || cur) out.push(cur);
  return out;
}

/** Options of cURL that take a value and mean nothing for the request itself. */
const SKIP_VALUE = new Set(['-o', '--output', '-m', '--max-time', '--connect-timeout', '-w', '--write-out', '--retry', '-x', '--proxy', '--cacert', '--resolve', '-e', '--referer', '-A', '--user-agent', '-b', '--cookie', '--cert', '--key', '-E', '--max-redirs', '-c', '--cookie-jar']);
const DATA = new Set(['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '--json']);

/**
 * A cURL line as a request. A token or password written in it is not kept: `secrets` names the secret variables
 * that stand in its place and that the suite needs.
 */
export function fromCurl(line: string): { step: Step; secrets: string[]; notes: string[] } | null {
  const w = words(line.trim());
  if (!w || !/^curl(\.exe)?$/i.test(w[0] ?? '')) return null;
  const notes = new Set<string>(), secrets: string[] = [], headers: [string, string][] = [], data: string[] = [];
  let url = '', method = '', get = false, json = false, auth: Auth | undefined;
  const secret = (wish: string) => { const n = nameOf(wish); if (!secrets.includes(n)) secrets.push(n); return `{{${n}}}`; };
  const header = (h: string) => {
    const at = h.indexOf(':');
    if (at < 1) return;
    const k = h.slice(0, at).trim(), v = h.slice(at + 1).trim();
    if (!SECRET_NAME.test(k) || !v || HAS_VAR.test(v)) { headers.push([k, v]); return; }
    const scheme = /^(Bearer|Basic|Token|ApiKey)\s+/i.exec(v);
    if (/^authori[sz]ation$/i.test(k) && scheme && /^bearer/i.test(scheme[1])) auth = { kind: 'bearer', token: secret('token') };
    else headers.push([k, `${scheme ? scheme[0] : ''}${secret(/authori[sz]ation/i.test(k) ? 'token' : k)}`]);
  };
  for (let i = 1; i < w.length; i++) {
    let a = w[i], v: string | undefined;
    if (a.startsWith('--') && a.includes('=')) { v = a.slice(a.indexOf('=') + 1); a = a.slice(0, a.indexOf('=')); }
    else if (/^-[XHdu]./.test(a)) { v = a.slice(2); a = a.slice(0, 2); }
    const next = () => v ?? w[++i] ?? '';
    if (a === '-X' || a === '--request') method = next().toUpperCase();
    else if (a === '-H' || a === '--header') header(next());
    else if (DATA.has(a)) { const x = next(); if (x.startsWith('@') && a !== '--data-raw') notes.add('A body read from a file (@name) was left out.'); else data.push(x); if (a === '--json') json = true; }
    else if (a === '-u' || a === '--user') { const x = next(), at = x.indexOf(':'); auth = { kind: 'basic', user: at < 0 ? x : x.slice(0, at), pass: secret('password') }; }
    else if (a === '--url') url = next();
    else if (a === '-I' || a === '--head') method = 'HEAD';
    else if (a === '-G' || a === '--get') get = true;
    else if (a === '-F' || a === '--form') { next(); notes.add('A form with parts (-F) is not read from a cURL line yet.'); }
    else if (a === '-k' || a === '--insecure') notes.add('The Tester always checks the certificate of a service: “-k” was left out.');
    else if (a === '-L' || a === '--location') notes.add('Redirects are not followed: the answer of the first address is what is checked.');
    else if (SKIP_VALUE.has(a)) { if (a === '-b' || a === '--cookie') { next(); headers.push(['Cookie', secret('cookie')]); } else next(); }
    else if (a.startsWith('-')) continue;
    else if (!url) url = a;
  }
  if (!url) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !url.startsWith('{{')) url = `https://${url}`;
  if (/^http:\/\//i.test(url)) notes.add('This is an http:// address. The Tester sends to https only.');
  let body = data.join('&').replace(/\r\n?/g, '\n');
  if (get && body) { url += `${url.includes('?') ? '&' : '?'}${body}`; body = ''; }
  const m = method || (body ? 'POST' : 'GET');
  if (!(METHODS as readonly string[]).includes(m)) return null;
  if (body && !headers.some(([k]) => k.toLowerCase() === 'content-type')) headers.push(['Content-Type', json || /^\s*[[{]/.test(body) ? 'application/json' : 'application/x-www-form-urlencoded']);
  if (body.length > BODY_KEPT || url.length > 2000) return null;
  let name = url;
  try { const u = new URL(url); name = `${m} ${u.pathname}`; } catch { /* written with variables */ }
  if (secrets.length) notes.add(`${secrets.length === 1 ? 'The secret of the line was' : 'The secrets of the line were'} not kept. Set ${secrets.map((s) => `{{${s}}}`).join(', ')} under “Variables and settings”: it is then kept in your Vault.`);
  return { step: { id: newId(), name: name.slice(0, 120), method: m as Method, url, headers: headers.slice(0, HEADERS_MAX), body, checks: [{ on: 'status', op: 'is', value: '2xx' }], take: [], ...(auth ? { auth } : {}) }, secrets, notes: [...notes] };
}

const quoted = (t: string): string => `'${t.replace(/'/g, `'\\''`)}'`;
/**
 * A request as a cURL line. Plain variables of the suite stand in it with their values; a secret stays {{name}},
 * so that the line can be given to somebody else.
 */
export function toCurl(suite: Suite, step0: Step): string {
  const plain = new Map(suite.vars.filter((v) => !v.secret).map((v) => [v.name, v.value ?? '']));
  let put = (t: string): string => t;
  put = (t) => { let x = t; for (let i = 0; i < 4; i++) { const y = x.replace(/\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g, (m, n: string) => plain.get(n) ?? m); if (y === x) break; x = y; } return x; };
  const basic = step0.auth?.kind === 'basic' ? step0.auth : null;
  const step = withAuth(basic ? { ...step0, auth: undefined } : step0);
  const out = [`curl${step.method === 'GET' ? '' : step.method === 'HEAD' ? ' -I' : ` -X ${step.method}`} ${quoted(put(step.url).split(PCT).join(''))}`];
  if (basic) out.push(`-u ${quoted(put(`${basic.user}:${basic.pass}`))}`);
  for (const [k, v] of step.headers) if (k.trim()) out.push(`-H ${quoted(`${put(k).trim()}: ${put(v)}`)}`);
  if (step.body && step.method !== 'GET' && step.method !== 'HEAD') out.push(`--data-raw ${quoted(put(step.body))}`);
  return out.join(' \\\n  ');
}
