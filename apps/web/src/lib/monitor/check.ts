// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ApiError, api } from '../api';
import type { Mark, Want, Watched } from './store';

/**
 * One check of a web site or a server. The device cannot ask another site itself, so GateCape's server asks, about this
 * one address, and says what came back (apps/server/src/probe.ts). What that means for the person is decided here.
 */
export interface Result { up: boolean; ms?: number; status?: number; cert?: { until: number; ok: boolean; why?: string }; hello?: string; why?: string; /** An API: does its answer hold what was asked for; `miss` says why not. */ match?: boolean; miss?: string }

/** A certificate that ends within this many days is worth a warning: who renews by hand needs the time. */
export const CERT_WARN_DAYS = 14;
const SLOW_MS = 4000;
const WHY: Record<string, string> = {
  name: 'There is no site or server with this name.',
  private: 'This address is not on the internet, so GateCape cannot check it.',
  own: 'This site is on the server that GateCape itself runs on. There only the front page of a site can be checked (its address with nothing behind the name), unless you are an administrator.',
  'not-yet': 'GateCape\u2019s server cannot check addresses yet. It will in a few minutes.',
  timeout: 'No answer within 10 seconds.',
  refused: 'Nothing listens at this port: the connection was refused.',
  unreachable: 'It cannot be reached.',
  tls: 'The encrypted connection failed: its certificate or its settings are broken.',
  'not-http': 'Something answers at this port, but not as a web site.',
  'not-ssh': 'Something answers at this port, but not as an SSH server.',
};
const STATUS: Record<number, string> = { 400: 'Bad request', 401: 'Sign-in needed', 403: 'Forbidden', 404: 'Page not found', 408: 'Timed out', 429: 'Too many requests', 500: 'Server error', 502: 'Bad gateway', 503: 'Service unavailable', 504: 'Gateway timeout' };
const CERT: Record<string, string> = {
  CERT_HAS_EXPIRED: 'The certificate has expired.',
  ERR_TLS_CERT_ALTNAME_INVALID: 'The certificate is for another name.',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'The certificate is signed by the site itself, so browsers warn about it.',
  SELF_SIGNED_CERT_IN_CHAIN: 'The certificate is signed by an authority that browsers do not know.',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'The site does not send the whole chain of its certificate.',
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'The certificate is signed by an authority that browsers do not know.',
  CERT_NOT_YET_VALID: 'The certificate is not valid yet.',
};

const MISS = (w: Want): Record<string, string> => ({
  text: `Its answer does not hold \u201c${w.text}\u201d.`,
  'not-json': 'Its answer is not JSON.',
  field: `Its answer has no ${w.path}.`,
  value: `In its answer ${w.path} is not ${w.equals === '' ? 'empty' : w.equals}.`,
  long: 'Its answer is longer than 64 KB, too long to look into.',
});
/** What a result means. A site that answers with an error page is down for its visitors, so 4xx and 5xx are bad; a sign-in page (401, 403) is the site working. */
export function judge(r: Result, now = Date.now(), api?: Want): Mark {
  const t = Math.floor(now / 1000);
  if (!r.up) return { t, level: 'bad', note: WHY[r.why ?? ''] ?? 'It cannot be reached.' };
  const m: Mark = { t, level: 'ok', ...(r.ms !== undefined ? { ms: r.ms } : {}), ...(r.status ? { status: r.status } : {}), ...(r.hello ? { hello: r.hello } : {}) };
  if (r.cert) m.days = Math.floor((r.cert.until - t) / 86400);
  const say = (level: 'warn' | 'bad', note: string) => { if (m.level === 'ok' || level === 'bad' && m.level === 'warn') { m.level = level; m.note = note; } };
  // An API is well with the status that was named, or with any 2xx: a sign-in page or a redirect is no healthy service.
  if (api) {
    const s = r.status ?? 0;
    if (api.status !== undefined ? s !== api.status : s < 200 || s > 299) say('bad', `It answers with ${s}${STATUS[s] ? ` (${STATUS[s]})` : ''}, not with ${api.status ?? 'a status from 200 to 299'}.`);
    if (r.match === false) say('bad', MISS(api)[r.miss ?? 'value'] ?? 'Its answer is not what was asked for.');
    if (api.ms !== undefined && (r.ms ?? 0) > api.ms) say('bad', `It took ${r.ms} ms, longer than the ${api.ms} ms you allow.`);
  } else if (r.status !== undefined && r.status >= 400 && r.status !== 401 && r.status !== 403) say('bad', `It answers with an error: ${r.status}${STATUS[r.status] ? ` (${STATUS[r.status]})` : ''}.`);
  if (r.cert && !r.cert.ok) say('bad', CERT[r.cert.why ?? ''] ?? 'Browsers do not trust its certificate.');
  if (m.days !== undefined && r.cert?.ok && m.days <= CERT_WARN_DAYS) say('warn', m.days < 1 ? 'The certificate ends today.' : `The certificate ends in ${m.days} ${m.days === 1 ? 'day' : 'days'}.`);
  if ((r.ms ?? 0) > SLOW_MS) say('warn', `It answers slowly: ${(r.ms! / 1000).toFixed(1)} s.`);
  return m;
}

/** What the server is asked about an entry. */
export const asked = (w: Watched) => (w.kind === 'web' ? { kind: 'web', url: w.url } : w.kind === 'api' ? { kind: 'api', url: w.url, want: w.want } : { kind: 'ssh', host: w.host, port: w.port });

/** Asks. Throws when GateCape's server itself gave no result (no connection, too many checks): that says nothing about the site. */
export async function check(w: Watched): Promise<Mark> {
  try {
    const r = await api<Result>('POST', '/probe', asked(w));
    return judge(r, Date.now(), w.kind === 'api' ? w.want : undefined);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) throw new Error('GateCape\u2019s server has no Monitor yet. It comes with its next update.');
    throw e;
  }
}
