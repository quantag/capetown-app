// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash, createPublicKey, randomBytes, verify as verifySignature } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from './config.js';
import { pool } from './db.js';

/**
 * Signing in through an outside service that speaks OpenID Connect with the authorization code: Microsoft
 * (personal, work and school accounts) and ORCID. Google has its own, older path (auth.ts). Rules:
 * - A service is off unless the server has its client id and secret. The secret never leaves the server: the
 *   code is exchanged here, not in the app.
 * - Only the permanent id the service gives for the person is the way to sign in (signins.ts). For Microsoft
 *   that is the tenant and the object id, which stay the same if this app is ever registered anew; for ORCID the
 *   ORCID iD. A name is taken for display. An email or user name is never relied on: ORCID gives none, and
 *   Microsoft says of its own that it may be wrong and can change. What we keep of it is a label the owner sees
 *   beside the way in their own list.
 * - The answer is believed only as a signed id token: one algorithm, the service's own keys, issuer, audience,
 *   expiry and our own nonce are checked.
 * - The browser that started is the one that finishes. The app makes a secret, keeps it and sends only its hash
 *   at the start; the result is handed over for that secret alone. A link with somebody else's finished sign-in
 *   therefore neither signs a person in to a stranger's account nor adds a stranger's id to theirs.
 * - The way back is one of the app's own addresses (CORS_ORIGINS), taken from the request, never from the service.
 * - Every state and every result is used once and runs out after a few minutes.
 * - Only what signing in needs is asked for (openid, and the profile for Microsoft). Permissions for anything
 *   else, such as a mailbox, are asked where they are used, never here.
 */
export type OutsideKind = 'microsoft' | 'orcid';
export const OUTSIDE_KINDS: OutsideKind[] = ['microsoft', 'orcid'];
type Jwk = { kty?: string; kid?: string; [k: string]: unknown };
type Claims = Record<string, unknown>;
export interface OutsideIdentity { kind: OutsideKind; sub: string; name: string; label: string }

const STATE_MINUTES = 10, RESULT_MINUTES = 5;
const ORCID_ID = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const B64URL_256 = /^[A-Za-z0-9_-]{43}$/;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
/** A person's own text from a token: no control or direction characters, a sane length. */
const clean = (v: unknown, max: number) => str(v).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max);
/** A name for display; never something that looks like an address. */
const displayName = (c: Claims) => {
  const name = clean(c.name, 80) || clean([str(c.given_name), str(c.family_name)].filter(Boolean).join(' '), 80);
  return name && !name.includes('@') ? name : 'GateCape user';
};

interface Service {
  on: boolean; clientId: string; clientSecret: string;
  authorize: string; token: string; keys: string; scope: string;
  /** More for the authorize address. */
  extra: Record<string, string>;
  /** The id and the owner's label from claims whose signature, audience, expiry and nonce are already checked; null: not acceptable. */
  who(c: Claims): { sub: string; label: string } | null;
}
const services: Record<OutsideKind, () => Service> = {
  microsoft: () => {
    const m = config.microsoft;
    return {
      on: !!(m.clientId && m.clientSecret), clientId: m.clientId, clientSecret: m.clientSecret,
      authorize: `${m.base}/common/oauth2/v2.0/authorize`, token: `${m.base}/common/oauth2/v2.0/token`, keys: `${m.base}/common/discovery/v2.0/keys`,
      scope: 'openid profile', extra: { prompt: 'select_account', response_mode: 'query' },
      who: (c) => {
        const tid = str(c.tid).toLowerCase(), oid = str(c.oid).toLowerCase();
        // Any organization and personal accounts may sign in, so the issuer is the tenant's own, named in the token.
        if (!GUID.test(tid) || !GUID.test(oid) || c.iss !== `${m.base}/${tid}/v2.0`) return null;
        return { sub: `${tid}.${oid}`, label: clean(c.preferred_username, 120) || 'Microsoft account' };
      },
    };
  },
  orcid: () => {
    const o = config.orcid;
    return {
      on: !!(o.clientId && o.clientSecret), clientId: o.clientId, clientSecret: o.clientSecret,
      authorize: `${o.base}/oauth/authorize`, token: `${o.base}/oauth/token`, keys: `${o.base}/oauth/jwks`,
      scope: 'openid', extra: {},
      who: (c) => (c.iss === o.base && ORCID_ID.test(str(c.sub)) ? { sub: str(c.sub), label: str(c.sub) } : null),
    };
  },
};
export const outsideOn = (kind: OutsideKind) => services[kind]().on;
const redirectUri = (kind: OutsideKind) => `${config.publicUrl}/auth/${kind}/callback`;
const hash = (s: string) => createHash('sha256').update(s).digest('base64url');

interface State { kind: OutsideKind; challenge: string; back: string; nonce: string }
interface Result extends OutsideIdentity { challenge: string }

async function put(value: string, kind: string, data: object, minutes: number) {
  await pool.query(`DELETE FROM auth_challenges WHERE expires_at < now()`);
  await pool.query(`INSERT INTO auth_challenges (value, kind, data, expires_at) VALUES ($1,$2,$3, now() + make_interval(mins => $4))`, [value, kind, JSON.stringify(data), minutes]);
}
async function take<T>(value: string, kind: string): Promise<T | null> {
  const { rows } = await pool.query(`DELETE FROM auth_challenges WHERE value=$1 AND kind=$2 AND expires_at > now() RETURNING data`, [value, kind]);
  return (rows[0]?.data as T) ?? null;
}

// A service's signing keys, kept for an hour; asked again when a token names a key we do not have, at most once a
// minute, so that made-up tokens cannot make the server ask without end.
const keys = new Map<OutsideKind, { at: number; list: Jwk[] }>();
async function signingKeys(kind: OutsideKind, fresh: boolean): Promise<Jwk[]> {
  const have = keys.get(kind);
  if (have && Date.now() - have.at < (fresh ? 60_000 : 3600_000)) return have.list;
  const res = await fetch(services[kind]().keys, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error('signing keys not available');
  const list = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  keys.set(kind, { at: Date.now(), list });
  return list;
}

const json = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/** Checks an id token of the service and returns who it names. Throws on anything that does not fit. */
export async function verifyIdToken(kind: OutsideKind, idToken: string, nonce: string): Promise<OutsideIdentity> {
  const svc = services[kind]();
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('not a token');
  const [h, p, s] = parts as [string, string, string];
  const header = json(h) as { alg?: string; kid?: string };
  // One algorithm only: a token that names another one (or none) is not looked at further.
  if (header.alg !== 'RS256') throw new Error('unexpected algorithm');
  const find = (list: Jwk[]) => list.filter((k) => k.kty === 'RSA' && (!header.kid || k.kid === header.kid));
  let candidates = find(await signingKeys(kind, false));
  if (!candidates.length) candidates = find(await signingKeys(kind, true));
  const signed = Buffer.from(`${h}.${p}`), signature = Buffer.from(s, 'base64url');
  const key = candidates.find((k) => verifySignature('RSA-SHA256', signed, createPublicKey({ key: k as any, format: 'jwk' }), signature));
  if (!key) throw new Error('bad signature');
  const c = json(p) as Claims;
  // Microsoft's list says for each key whose tokens it may sign ("{tenantid}" stands for any one directory): a key
  // of the personal accounts must not speak for an organization, nor the other way round.
  if (typeof key.issuer === 'string' && key.issuer.replace('{tenantid}', str(c.tid)) !== c.iss) throw new Error('key not for this issuer');
  // Made out to this app; when to several, then asked for by this app.
  if (Array.isArray(c.aud) ? !(c.aud.includes(svc.clientId) && c.azp === svc.clientId) : c.aud !== svc.clientId) throw new Error('wrong audience');
  if (typeof c.exp !== 'number' || c.exp * 1000 < Date.now() - 60_000) throw new Error('expired');
  if (!c.nonce || c.nonce !== nonce) throw new Error('wrong nonce');
  const who = svc.who(c);
  if (!who) throw new Error('wrong issuer or no id');
  return { kind, sub: who.sub, label: who.label, name: displayName(c) };
}

/** The result of a finished sign-in at the service, for the browser that started it. Single use. */
export async function outsideIdentity(kind: OutsideKind, ticket: string, verifier: string): Promise<OutsideIdentity | null> {
  const r = await take<Result>(hash(ticket), 'outside-done');
  if (!r || r.kind !== kind || hash(verifier) !== r.challenge) return null;
  return { kind, sub: r.sub, name: r.name, label: r.label };
}
export const OUTSIDE_PROOF = z.object({ ticket: z.string().min(20).max(200), verifier: z.string().regex(B64URL_256) });

export function outsideRoutes(app: FastifyInstance) {
  for (const kind of OUTSIDE_KINDS) {
    if (!outsideOn(kind)) continue;
    const svc = services[kind]();

    app.post(`/auth/${kind}/start`, async (req, reply) => {
      const { challenge, path } = z.object({ challenge: z.string().regex(B64URL_256), path: z.string().max(200).regex(/^\/(?!\/)[A-Za-z0-9/_.~-]*$/).default('/') }).parse(req.body);
      const origin = req.headers.origin;
      if (!origin || !config.corsOrigins.includes(origin)) return reply.code(403).send({ error: 'Not from this address.' });
      const state = randomBytes(32).toString('base64url'), nonce = randomBytes(16).toString('base64url');
      await put(state, 'outside-state', { kind, challenge, back: origin + path, nonce } satisfies State, STATE_MINUTES);
      const q = new URLSearchParams({ client_id: svc.clientId, response_type: 'code', scope: svc.scope, redirect_uri: redirectUri(kind), state, nonce, ...svc.extra });
      return { url: `${svc.authorize}?${q}` };
    });

    // The service sends the person's browser here. Whatever happens, the person ends up back in the app with a
    // result or a short reason; details go to the log, without the code, the token or the id.
    app.get(`/auth/${kind}/callback`, async (req, reply) => {
      const q = z.object({ code: z.string().max(4000).optional(), state: z.string().max(200).optional(), error: z.string().max(100).optional() }).safeParse(req.query);
      const found = q.success && q.data.state ? await take<State>(q.data.state, 'outside-state') : null;
      const st = found?.kind === kind ? found : null;
      reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
      if (!st) return reply.code(400).type('text/plain').send('This sign-in has run out or was already used. Go back to GateCape and start again.');
      const back = (fragment: string) => reply.redirect(`${st.back}#${fragment}`, 302);
      if (!q.data!.code) return back(`signin-error=${kind}.${q.data!.error === 'access_denied' ? 'denied' : 'failed'}`);
      try {
        const res = await fetch(svc.token, {
          method: 'POST', signal: AbortSignal.timeout(10_000),
          headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: svc.clientId, client_secret: svc.clientSecret, grant_type: 'authorization_code', code: q.data!.code, redirect_uri: redirectUri(kind), scope: svc.scope }),
        });
        if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
        const body = (await res.json()) as { id_token?: unknown };
        if (typeof body.id_token !== 'string') throw new Error('no id token');
        const who = await verifyIdToken(kind, body.id_token, st.nonce);
        const ticket = randomBytes(32).toString('base64url');
        await put(hash(ticket), 'outside-done', { challenge: st.challenge, ...who } satisfies Result, RESULT_MINUTES);
        return back(`signin=${kind}.${ticket}`);
      } catch (e) {
        req.log.warn({ service: kind, why: e instanceof Error ? e.message : 'error' }, 'outside sign-in failed');
        return back(`signin-error=${kind}.failed`);
      }
    });
  }
}
