// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';
import { config } from './config.js';

/**
 * Request limits per caller, in memory (one API instance). A caller is the session token when
 * there is one, otherwise the client address. Windows are fixed and one minute long unless stated.
 * The general limit is generous: it only stops loops and scripts, not people.
 */
interface Rule { name: string; match: (method: string, path: string) => boolean; max: number; windowMs: number; byIp?: boolean }

const MIN = 60_000;
const rules: Rule[] = [
  // Second sign-in step and confirmations: few tries, so recovery codes and tickets cannot be guessed at speed.
  { name: 'second-step', match: (m, p) => m === 'POST' && (p === '/auth/service-code' || p === '/auth/link-code' || p === '/auth/recovery' || p === '/auth/passkey/verify' || p === '/auth/confirm'), max: 20, windowMs: 10 * MIN, byIp: true },
  // The outside check asks a few times an hour; guessing its token gets nowhere at this pace.
  { name: 'sealed', match: (_m, p) => p === '/monitor/sealed', max: 20, windowMs: 10 * MIN, byIp: true },
  // A device that shows a QR code asks every few seconds whether it was scanned; the secret it asks with is 256 bits.
  { name: 'qr-claim', match: (_m, p) => p === '/auth/qr/claim', max: 240, windowMs: MIN, byIp: true },
  // Sign-in: per address, a token does not exist yet.
  { name: 'auth', match: (_m, p) => p.startsWith('/auth/') && p !== '/auth/qr/claim', max: 60, windowMs: MIN, byIp: true },
  // Finding people: slows down guessing emails and collecting profiles.
  { name: 'lookup', match: (_m, p) => p === '/users/lookup', max: 30, windowMs: MIN },
  { name: 'browse', match: (_m, p) => p === '/users/browse', max: 60, windowMs: MIN },
  // The catalogue of public channels (the app asks every few seconds while it is open), and asking to join.
  { name: 'channels', match: (m, p) => m === 'GET' && p === '/channels/public', max: 60, windowMs: MIN },
  { name: 'channel-join', match: (m, p) => m === 'POST' && /^\/channels\/[^/]+\/join$/.test(p), max: 120, windowMs: MIN },
  // Identity reset and account deletion are rare by nature.
  { name: 'reset', match: (m, p) => (m === 'POST' && p === '/identity/reset') || (m === 'DELETE' && p === '/me'), max: 5, windowMs: 60 * MIN },
  { name: 'devices', match: (m, p) => m === 'POST' && p === '/devices', max: 20, windowMs: 60 * MIN },
  { name: 'upload', match: (m, p) => m === 'POST' && p === '/attachments', max: 120, windowMs: MIN },
  // Reports: per address as well as per account (the per-account day limit is in mod.ts).
  { name: 'report', match: (m, p) => m === 'POST' && p === '/reports', max: 20, windowMs: 60 * MIN, byIp: true },
  { name: 'report-acct', match: (m, p) => m === 'POST' && p === '/reports', max: 10, windowMs: 60 * MIN },
  { name: 'appeal', match: (m, p) => m === 'POST' && p === '/me/appeal', max: 5, windowMs: 60 * MIN },
  // Moderation is done by hand: a low limit costs staff nothing and slows a stolen session.
  { name: 'mod', match: (_m, p) => p.startsWith('/mod/'), max: 60, windowMs: MIN },
  // Halls of fame: a result is sent when a best changes, a name is chosen once.
  { name: 'fame-write', match: (m, p) => m === 'POST' && (p === '/fame/score' || p === '/fame/win' || p === '/fame/run'), max: 30, windowMs: MIN },
  { name: 'fame-name', match: (m, p) => m === 'POST' && p === '/fame/me', max: 10, windowMs: 60 * MIN },
  { name: 'fame-read', match: (m, p) => m === 'GET' && p === '/fame/top', max: 60, windowMs: MIN },
  // The public page of the halls: read with no account, so counted per address. The answer is the same for everyone and kept ready.
  { name: 'fame-public', match: (m, p) => m === 'GET' && p === '/fame/public', max: 60, windowMs: MIN, byIp: true },
  // How often the games were played: no account, so per address. A person starts a few games in ten minutes.
  { name: 'plays-read', match: (m, p) => m === 'GET' && p === '/plays', max: 60, windowMs: MIN, byIp: true },
  { name: 'plays-add', match: (m, p) => m === 'POST' && p === '/plays', max: 60, windowMs: 10 * MIN, byIp: true },
  { name: 'fame-web', match: (m, p) => m === 'POST' && p === '/fame/web', max: 20, windowMs: 60 * MIN },
  // Finding a player: the list is read every few seconds while it is open; picking somebody is one press.
  { name: 'seek-read', match: (m, p) => m === 'GET' && p === '/seek', max: 60, windowMs: MIN },
  { name: 'seek-sit', match: (m, p) => m === 'POST' && (p === '/seek' || p === '/seek/done'), max: 40, windowMs: MIN },
  { name: 'seek-take', match: (m, p) => m === 'POST' && /^\/seek\/[^/]+\/take$/.test(p), max: 20, windowMs: 10 * MIN },
  { name: 'gallery', match: (m, p) => m !== 'GET' && p.startsWith('/me/gallery'), max: 60, windowMs: MIN },
  { name: 'shared', match: (m, p) => m === 'GET' && p.startsWith('/shared/'), max: 120, windowMs: MIN, byIp: true },
  { name: 'shares', match: (m, p) => m === 'POST' && p === '/me/shares', max: 30, windowMs: MIN },
  { name: 'services', match: (m, p) => m === 'POST' && p === '/me/services', max: 30, windowMs: 60 * MIN },
  { name: 'quiet-chats', match: (m, p) => m === 'PUT' && p === '/me/quiet-chats', max: 30, windowMs: 60 * MIN },
  { name: 'push-test', match: (m, p) => m === 'POST' && p === '/push/test', max: 10, windowMs: 10 * MIN },
  // Taking other devices' key packages: adding people to chats needs a few, emptying someone's supply needs many.
  { name: 'claim', match: (m, p) => m === 'POST' && p === '/key-packages/claim', max: 120, windowMs: MIN },
  { name: 'calls', match: (m, p) => m === 'POST' && p === '/calls/token', max: 60, windowMs: MIN },
];
const general: Rule = { name: 'all', match: () => true, max: config.rateLimitPerMinute, windowMs: MIN };

const hits = new Map<string, { n: number; reset: number }>();

/** For the browser tests only (see the DEV_LOGIN route in api.ts): each test starts with fresh counters. */
export function resetRateLimits(): void { hits.clear(); }

function take(key: string, rule: Rule, now: number): number {
  let h = hits.get(key);
  if (!h || h.reset <= now) hits.set(key, (h = { n: 0, reset: now + rule.windowMs }));
  h.n++;
  return h.n > rule.max ? Math.ceil((h.reset - now) / 1000) : 0;
}

function caller(req: FastifyRequest): { token: string | null; ip: string } {
  const a = req.headers.authorization;
  const token = a?.startsWith('Bearer ') ? createHash('sha256').update(a.slice(7)).digest('base64url').slice(0, 22) : null;
  return { token, ip: req.ip };
}

export function rateLimit(app: FastifyInstance) {
  if (config.rateLimitPerMinute <= 0) return;
  app.addHook('onRequest', async (req, reply) => {
    if (req.method === 'OPTIONS') return;
    const path = (req.url ?? '').split('?')[0];
    if (path === '/health') return;
    const { token, ip } = caller(req);
    const now = Date.now();
    for (const rule of [...rules.filter((r) => r.match(req.method, path)), general]) {
      // Without a token everything counts per address, and the address limit is wider (people share addresses).
      const key = `${rule.name}:${rule.byIp || !token ? `ip:${ip}` : `t:${token}`}`;
      const wait = take(key, rule === general && !token ? { ...rule, max: rule.max * 4 } : rule, now);
      if (wait) {
        req.log.warn({ rule: rule.name }, 'rate limited');
        return reply.code(429).header('retry-after', wait).send({ error: 'Too many requests. Please wait a moment and try again.' });
      }
    }
  });
  setInterval(() => {
    const now = Date.now();
    for (const [k, h] of hits) if (h.reset <= now) hits.delete(k);
  }, MIN).unref();
}
