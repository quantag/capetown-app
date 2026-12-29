// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';
import { OPS, VAR, type Check, type CheckOn, type Taken } from './checks';
import { METHODS, type Method } from './http';

/**
 * What the Tester keeps, encrypted on this device: the suites (sets of requests with their checks), and how the last
 * run of each went. The suites go to the person's other devices (lib/tools/sync.ts); results do not.
 *
 * No token and no password is in a suite. A secret value is an entry of the Vault, and the suite holds only the id of
 * that entry; the entry itself says which service it is for (`site`), and it is sent to that service alone (run.ts).
 */
export interface Var {
  name: string;
  /** A plain value, kept in the suite. */
  value?: string;
  /** A secret: never kept in the suite. With `vault` it is that entry of the Vault; without, it is asked for at a run. */
  secret?: true;
  vault?: string;
}
/**
 * How a request signs in. The fields are texts like any other of a request: a secret stands in them as {{name}}, never
 * as itself. `withAuth` writes them out as a header or a part of the address before the request is filled and sent.
 */
export type Auth = { kind: 'bearer'; token: string } | { kind: 'basic'; user: string; pass: string } | { kind: 'apikey'; name: string; value: string; in: 'header' | 'query' };
export interface Step { id: string; name: string; method: Method; url: string; headers: [string, string][]; body: string; checks: Check[]; take: Taken[]; auth?: Auth }
/** Stands around what becomes base64 once the variables are in (Basic sign-in). Nobody can type it: the store takes no such sign. */
export const B64 = '\u0001';
/** Stands around a value in the query that gets percent signs once the variables are in (an API key in the address). */
export const PCT = '\u0002';
/** A request with its sign-in written out as what is sent. */
export function withAuth(s: Step): Step {
  const a = s.auth;
  if (!a) return s;
  if (a.kind === 'bearer') return a.token.trim() ? { ...s, auth: undefined, headers: [...s.headers, ['Authorization', `Bearer ${a.token.trim()}`]] } : s;
  if (a.kind === 'basic') return a.user || a.pass ? { ...s, auth: undefined, headers: [...s.headers, ['Authorization', `Basic ${B64}${a.user}:${a.pass}${B64}`]] } : s;
  if (!a.name.trim()) return s;
  if (a.in === 'header') return { ...s, auth: undefined, headers: [...s.headers, [a.name.trim(), a.value]] };
  const hash = s.url.indexOf('#'), u = hash < 0 ? s.url : s.url.slice(0, hash);
  return { ...s, auth: undefined, url: `${u}${u.includes('?') ? '&' : '?'}${encodeURIComponent(a.name.trim())}=${PCT}${a.value}${PCT}` };
}
function readAuth(a: any): Auth | undefined {
  if (!a) return undefined;
  if (a.kind === 'bearer' && text(a.token, 4000)) return { kind: 'bearer', token: a.token };
  if (a.kind === 'basic' && text(a.user, 400) && text(a.pass, 4000)) return { kind: 'basic', user: a.user, pass: a.pass };
  if (a.kind === 'apikey' && text(a.name, 200) && text(a.value, 4000) && (a.in === 'header' || a.in === 'query')) return { kind: 'apikey', name: a.name, value: a.value, in: a.in };
  return undefined;
}
export interface Suite { id: string; v?: number; name: string; vars: Var[]; steps: Step[]; /** Stop the run at the first request that fails. */ halt?: true }
/** How a request went at the last run. Nothing of the answer itself. */
export interface StepLast { ok: boolean; status?: number; ms?: number; /** The failed checks or the error, in words. */ failed: string[] }
export interface Last { at: number; steps: Record<string, StepLast> }
export interface Kept { suites: Suite[]; gone: Record<string, number>; /** By lastKey(). */ last: Record<string, Last> }
/** Under what the last run of a suite is kept: the suite alone, or the suite against an environment of a project (lib/projects). */
export const lastKey = (suite: string, env?: string): string => (env ? `${suite}@${env}` : suite);
const suiteOfKey = (key: string) => key.split('@')[0];
const LASTS_MAX = 400;

export const SUITES_MAX = 40, STEPS_MAX = 60, VARS_MAX = 40, CHECKS_MAX = 20, HEADERS_MAX = 40, BODY_KEPT = 20_000, URL_MAX = 2000;
const NAME = 'tester';
export const newId = () => crypto.randomUUID();

const line = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max && !/[\x00-\x08\x0b-\x1f\x7f]/.test(x.replace(/[\n\t]/g, ''));
function readCheck(c: any): Check | null {
  if (!c || !(c.on in OPS) || !OPS[c.on as CheckOn].includes(c.op)) return null;
  return { on: c.on, op: c.op, ...(text(c.name, 200, 1) ? { name: c.name } : {}), ...(line(c.value, 2000) ? { value: c.value } : {}) };
}
function readTaken(t: any): Taken | null {
  return t && VAR.test(t.name) && (t.from === 'json' || t.from === 'header' || t.from === 'status') && text(t.path, 200) ? { name: t.name, from: t.from, path: t.path } : null;
}
function readStep(s: any): Step | null {
  if (!s || !isId(s.id) || !text(s.name, 120) || !METHODS.includes(s.method) || !text(s.url, URL_MAX)) return null;
  const headers = (Array.isArray(s.headers) ? s.headers : []).filter((h: any) => Array.isArray(h) && text(h[0], 200) && text(h[1], 4000)).slice(0, HEADERS_MAX).map((h: any) => [h[0], h[1]] as [string, string]);
  return {
    id: s.id, name: s.name, method: s.method, url: s.url, headers, body: line(s.body, BODY_KEPT) ? s.body : '',
    checks: (Array.isArray(s.checks) ? s.checks : []).map(readCheck).filter((c: Check | null): c is Check => !!c).slice(0, CHECKS_MAX),
    take: (Array.isArray(s.take) ? s.take : []).map(readTaken).filter((t: Taken | null): t is Taken => !!t).slice(0, CHECKS_MAX),
    ...(readAuth(s.auth) ? { auth: readAuth(s.auth) } : {}),
  };
}
export function readVar(v: any, vaultToo: boolean): Var | null {
  if (!v || !VAR.test(v.name)) return null;
  if (v.secret === true || v.vault !== undefined) return { name: v.name, secret: true, ...(vaultToo && isId(v.vault) ? { vault: v.vault } : {}) };
  return { name: v.name, value: line(v.value, 4000) ? v.value : '' };
}
/**
 * A suite from storage, from another device, or from a file: only what is sound is taken. `vaultToo` false: the ids
 * of Vault entries are dropped (a file, which may come from somebody else, never names an entry of this Vault).
 */
export function readSuite(id: string, d: any, vaultToo = true): Suite | null {
  if (!isId(id) || !d || !text(d.name, 80, 1)) return null;
  const names = new Set<string>();
  const vars = (Array.isArray(d.vars) ? d.vars : []).map((v: any) => readVar(v, vaultToo)).filter((v: Var | null): v is Var => !!v && !names.has(v.name) && !!names.add(v.name)).slice(0, VARS_MAX);
  const ids = new Set<string>();
  const steps = (Array.isArray(d.steps) ? d.steps : []).map(readStep).filter((s: Step | null): s is Step => !!s && !ids.has(s.id) && !!ids.add(s.id)).slice(0, STEPS_MAX);
  return { id, name: d.name, vars, steps, ...(d.halt === true ? { halt: true as const } : {}) };
}
const pub = (s: Suite) => ({ name: s.name, vars: s.vars, steps: s.steps, ...(s.halt ? { halt: true } : {}) });

export async function read(): Promise<Kept> {
  const x = await secureGet<any>(NAME).catch(() => undefined);
  const k: Kept = { suites: [], gone: {}, last: {} };
  if (!x || typeof x !== 'object') return k;
  for (const s of Array.isArray(x.suites) ? x.suites.slice(0, SUITES_MAX) : []) { const r = readSuite(s?.id, s); if (r) { if (Number.isInteger(s.v) && s.v > 0) r.v = s.v; k.suites.push(r); } }
  for (const [id, v] of Object.entries(x.gone && typeof x.gone === 'object' ? x.gone : {})) if (isId(id) && typeof v === 'number') k.gone[id] = v;
  for (const [key, l] of Object.entries<any>(x.last && typeof x.last === 'object' ? x.last : {}).slice(0, LASTS_MAX)) {
    const s = k.suites.find((y) => y.id === suiteOfKey(key));
    if (!s || !l || typeof l.at !== 'number' || !l.steps || typeof l.steps !== 'object') continue;
    const steps: Record<string, StepLast> = {};
    for (const st of s.steps) { const r = l.steps[st.id]; if (r && typeof r.ok === 'boolean') steps[st.id] = { ok: r.ok, ...(Number.isInteger(r.status) ? { status: r.status } : {}), ...(Number.isFinite(r.ms) ? { ms: r.ms } : {}), failed: (Array.isArray(r.failed) ? r.failed : []).filter((f: unknown) => typeof f === 'string').slice(0, CHECKS_MAX + 2).map((f: string) => f.slice(0, 400)) }; }
    k.last[key] = { at: l.at, steps };
  }
  return k;
}

let last: Promise<unknown> = Promise.resolve();
function alter(f: (k: Kept) => boolean | void): Promise<Kept> {
  let told = false;
  const run = async () => { const k = await read(); told = f(k) === true; await secureSet(NAME, k); return k; };
  const next = last.then(() => (navigator.locks ? navigator.locks.request('gatecape-tester', run) as Promise<Kept> : run()));
  last = next.catch(() => {});
  return next.then((k) => { if (told) touched(); return k; });
}
/** Changes the suites. One change after the other, also between two windows of the app. What changed goes to the other devices. */
export const change = (f: (k: Kept) => void): Promise<Kept> => alter((k) => {
  const was = structuredClone(k.suites);
  f(k);
  k.suites = k.suites.slice(0, SUITES_MAX);
  for (const id of Object.keys(k.last)) if (!k.suites.some((s) => s.id === suiteOfKey(id))) delete k.last[id];
  return stamp(was, k.suites, k.gone, pub);
});
/** Keeps how a run went, in an environment if it ran against one. Stays on this device; the oldest make room. */
export const keepLast = (suite: string, l: Last, env?: string): Promise<Kept> => alter((k) => {
  if (!k.suites.some((s) => s.id === suite)) return;
  k.last[lastKey(suite, env)] = l;
  const keys = Object.keys(k.last).sort((a, b) => k.last[b].at - k.last[a].at);
  for (const old of keys.slice(LASTS_MAX)) delete k.last[old];
});

export const testerItems = async (): Promise<ToolItem[]> => { const k = await read(); return itemsOf('tester.suite', k.suites, k.gone, pub); };
/** Suites of another device of mine; the newest version of each wins. True: something changed. */
export async function takeTester(items: ToolItem[]): Promise<boolean> {
  const mine = items.filter((i) => i.k === 'tester.suite');
  if (!mine.length) return false;
  let changed = false;
  await alter((k) => {
    const r = merge(k.suites, k.gone, mine, SUITES_MAX, (id, d) => readSuite(id, d));
    k.suites = r.list; changed = r.changed;
    for (const id of Object.keys(k.last)) if (!k.suites.some((s) => s.id === suiteOfKey(id))) delete k.last[id];
  });
  if (changed) arrived();
  return changed;
}

// ---------- files ----------
const FILE = 'gatecape-tester-suite';
/** A suite as a file for somebody else, or for a copy. Secrets are named, never written: the file has no value and no Vault id for them. */
export const toFile = (s: Suite): string => JSON.stringify({ kind: FILE, version: 1, name: s.name, ...(s.halt ? { halt: true } : {}), vars: s.vars.map((v) => (v.secret ? { name: v.name, secret: true } : { name: v.name, value: v.value ?? '' })), steps: s.steps }, null, 2);
/** A suite from a file, with new ids. Null: the file is none of ours. */
export function fromFile(textOf: string): Suite | null {
  let d: any;
  try { d = JSON.parse(textOf); } catch { return null; }
  if (!d || d.kind !== FILE || !Array.isArray(d.steps)) return null;
  return readSuite(newId(), { ...d, name: typeof d.name === 'string' && d.name.trim() ? d.name.slice(0, 80) : 'Suite', steps: d.steps.map((s: any) => ({ ...s, id: newId() })) }, false);
}

/**
 * What an entry of the Vault that holds a secret of the Tester says it is for: the service, by scheme, host and port.
 * A secret is sent only to the service its own entry names.
 */
export const vaultSite = (host: string, port: number): string => `https://${host.includes(':') ? `[${host.toLowerCase()}]` : host.toLowerCase().replace(/\.$/, '')}${port === 443 ? '' : `:${port}`}`;
export const newStep = (): Step => ({ id: newId(), name: '', method: 'GET', url: '', headers: [], body: '', checks: [{ on: 'status', op: 'is', value: '2xx' }], take: [] });
