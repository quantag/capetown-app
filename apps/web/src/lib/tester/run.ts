// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { fill, judge, namesIn, pick, type Verdict } from './checks';
import { HttpError, send, target, type Got, type Target, type Wire } from './http';
import { B64, PCT, vaultSite, withAuth, type Last, type Step, type Suite } from './store';

/**
 * Runs the requests of a suite, one after the other. Values taken from an answer are there for the requests after it.
 *
 * A secret (a token from the Vault, or one typed for this run) is tied to one service: `site`. It is put into a
 * request only if that request goes to this service, and the service is read from the address as the suite has it,
 * before any value from an answer is put in. So nothing that a service answers can lead a token to another place.
 */
export interface Secret { value: string; /** The service it is for (vaultSite). */ site: string }
export interface StepResult {
  step: string;
  /** When it ended. */
  at: number;
  ok: boolean;
  /** The request could not be sent, or no answer came. */
  error?: string;
  /** What was asked, with secrets as dots. */
  asked?: string;
  got?: Got;
  verdicts: Verdict[];
  taken: { name: string; value?: string }[];
}
const DOTS = '\u2022\u2022\u2022\u2022\u2022\u2022';
/** Writes every secret that stands in a text as dots. */
export function masked(text: string, secrets: ReadonlyMap<string, Secret>): string {
  let out = text;
  // Also as it stands in an address, with percent signs: a service that echoes the request would show it so.
  for (const s of secrets.values()) if (s.value.length >= 4) { out = out.split(s.value).join(DOTS); const p = encodeURIComponent(s.value); if (p !== s.value) out = out.split(p).join(DOTS); }
  return out;
}
/** The names of the suite's secrets that these requests use. */
export function secretsUsed(suite: Suite, steps: Step[]): string[] {
  const secret = new Set(suite.vars.filter((v) => v.secret).map((v) => v.name)), used = new Set<string>();
  for (const s of steps) for (const n of namesIn(texts(s))) if (secret.has(n)) used.add(n);
  return [...used];
}
/** The texts of a request that variables stand in, its sign-in written out. */
const texts = (s0: Step): string => { const s = withAuth(s0); return [s.url, s.body, ...s.headers.flat()].join('\n'); };
/** What stands between the marks becomes base64, as a Basic sign-in wants it. */
const sealed = (v: string, made?: string[]): string => v
  .replace(new RegExp(`${B64}([^${B64}]*)${B64}`, 'g'), (_m, t: string) => { const b = btoa(String.fromCharCode(...new TextEncoder().encode(t))); made?.push(b); return b; })
  .replace(new RegExp(`${PCT}([^${PCT}]*)${PCT}`, 'g'), (_m, t: string) => encodeURIComponent(t));
const plainVars = (suite: Suite) => new Map(suite.vars.filter((v) => !v.secret).map((v) => [v.name, v.value ?? '']));
/** The service a request goes to as the suite has it, with no value of an answer put in. Null: the address does not say. */
export function declared(suite: Suite, step: Step): { t: Target; site: string } | null {
  // Only what stands before the first ? or # can name a service, so only that part has to be known beforehand:
  // a secret may stand in the query (a key of an API), never in the name of the service or the path.
  const cut = step.url.search(/[?#]/);
  const f = fill(cut < 0 ? step.url : step.url.slice(0, cut), plainVars(suite));
  if (f.missing.length) return null;
  try { const t = target(f.text); return { t, site: vaultSite(t.host, t.port) }; } catch { return null; }
}
/** The service the first request that uses this secret goes to: what a new secret is kept for. */
export function siteFor(suite: Suite, name: string): string | null {
  for (const s of suite.steps) if (namesIn(texts(s)).includes(name)) return declared(suite, s)?.site ?? null;
  return null;
}

export async function runStep(suite: Suite, step0: Step, carried: Map<string, string>, secrets: ReadonlyMap<string, Secret>, open: (t: Target) => Promise<Wire>): Promise<StepResult> {
  // The sign-in of the request is written out first, so that every rule below sees it as the header or address it becomes.
  const step = withAuth(step0);
  const res: StepResult = { step: step.id, at: 0, ok: false, verdicts: [], taken: [] };
  try {
    const open1 = new Map([...plainVars(suite), ...carried]);
    const secretNames = new Set(suite.vars.filter((v) => v.secret).map((v) => v.name));
    const all = new Map(open1);
    const wanted = namesIn(texts(step)).filter((n) => secretNames.has(n));
    let site: string | null = null;
    if (wanted.length) {
      const d = declared(suite, step);
      if (!d) throw new HttpError(`This request uses the secret {{${wanted[0]}}}, so its address must name the service itself, without a value from an answer.`, 'request');
      site = d.site;
      for (const n of wanted) {
        const s = secrets.get(n);
        if (!s) throw new HttpError(`The secret {{${n}}} has no value.`, 'request');
        if (s.site !== d.site) throw new HttpError(`The secret {{${n}}} is kept for ${s.site} and is not sent to ${d.site}.`, 'request');
        all.set(n, s.value);
      }
      // The values of answers may fill the path, never move the request to another service.
      const final = target(fill(step.url, all).text);
      if (vaultSite(final.host, final.port) !== d.site) throw new HttpError('A value from an answer would send this request, with a secret in it, to another service. It was not sent.', 'request');
    }
    const url = fill(step.url, all), body = fill(step.body, all);
    const headers = step.headers.filter(([k, v]) => k.trim() || v.trim()).map(([k, v]) => [fill(k, open1).text, fill(v, all)] as const);
    const missing = [...new Set([...url.missing, ...body.missing, ...headers.flatMap(([, v]) => v.missing)])];
    if (missing.length) throw new HttpError(`No value for ${missing.map((m) => `{{${m}}}`).join(', ')}. A request before this one has to give it, or the suite's variables.`, 'request');
    // A Basic pair that holds a secret is a secret in that form too: an answer that sends it back shows dots.
    const pairs: string[] = [], address = sealed(url.text);
    const sent = headers.map(([k, v]) => [k, sealed(v.text, v.used.some((n) => secretNames.has(n)) ? pairs : undefined)] as [string, string]);
    const hide = (t: string) => { let o = masked(t, secrets); for (const p of pairs) if (p.length >= 8) o = o.split(p).join(DOTS); return o; };
    // Once more on the text that is really sent, so that the rule does not rest on what the marks above can and cannot do.
    if (site) { const real = target(address); if (vaultSite(real.host, real.port) !== site) throw new HttpError('This request, with a secret in it, would go to another service. It was not sent.', 'request'); }
    res.asked = hide(`${step.method} ${address}`);
    const got = await send({ method: step.method, url: address, headers: sent, body: body.text }, open);
    // What is shown and compared never holds a secret that the service sent back.
    got.text = hide(got.text); got.headers = got.headers.map(([k, v]) => [k, hide(v)]);
    res.got = got;
    res.verdicts = step.checks.map((c) => judge(c, got, fill(c.value ?? '', open1).text));
    for (const t of step.take) { const value = pick(t, got); res.taken.push({ name: t.name, ...(value === undefined ? {} : { value }) }); if (value !== undefined && !secretNames.has(t.name)) carried.set(t.name, value.slice(0, 20_000)); }
    res.ok = res.verdicts.every((v) => v.ok);
  } catch (e) { res.error = (e as Error)?.message || 'The request failed.'; }
  res.at = Date.now();
  return res;
}

/** Runs these requests of a suite in their order. `each` is told as every one begins and ends. */
export async function runSuite(suite: Suite, steps: Step[], secrets: ReadonlyMap<string, Secret>, open: (t: Target) => Promise<Wire>, each: (id: string, r: StepResult | null) => void, stop: AbortSignal, carried = new Map<string, string>()): Promise<StepResult[]> {
  const out: StepResult[] = [];
  for (const s of steps) {
    if (stop.aborted) break;
    each(s.id, null);
    const r = await runStep(suite, s, carried, secrets, open);
    if (stop.aborted) break;
    out.push(r); each(s.id, r);
    if (!r.ok && suite.halt) break;
  }
  return out;
}

/** What is kept of a run: whether each request passed, and what failed, in words. */
export function lastOf(results: StepResult[], had: Last | undefined, at = Date.now()): Last {
  const steps = { ...(had?.steps ?? {}) };
  for (const r of results) steps[r.step] = { ok: r.ok, ...(r.got ? { status: r.got.status, ms: r.got.ms } : {}), failed: r.error ? [r.error] : r.verdicts.filter((v) => !v.ok).map((v) => `${v.said} (${v.why ?? `it was: ${v.got}`})`) };
  return { at, steps };
}
