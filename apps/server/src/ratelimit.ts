// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';
import { noteLimit } from './attacks.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { count, resetCounters } from './shared.js';

/**
 * Request limits per caller, counted in the shared store (shared.ts), so all API nodes count together. A caller is the session token when
 * there is one, otherwise the client address. Windows are fixed and one minute long unless stated.
 * The general limit is generous: it only stops loops and scripts, not people.
 */
interface Rule { name: string; match: (method: string, path: string) => boolean; max: number; windowMs: number; byIp?: boolean }

const MIN = 60_000;
const rules: Rule[] = [
  // Second sign-in step and confirmations: few tries, so recovery codes and tickets cannot be guessed at speed.
  { name: 'second-step', match: (m, p) => m === 'POST' && (p === '/auth/service-code' || p === '/auth/link-code' || p === '/auth/recovery' || p === '/auth/passkey/verify' || p === '/auth/confirm' || p === '/auth/new/verify' || p.startsWith('/auth/recovery-key/')), max: 20, windowMs: 10 * MIN, byIp: true },
  // The outside check asks a few times an hour; guessing its token gets nowhere at this pace.
  { name: 'sealed', match: (_m, p) => p === '/monitor/sealed', max: 20, windowMs: 10 * MIN, byIp: true },
  // A device that shows a QR code asks every few seconds whether it was scanned; the secret it asks with is 256 bits.
  { name: 'qr-claim', match: (_m, p) => p === '/auth/qr/claim', max: 240, windowMs: MIN, byIp: true },
  // Sign-in: per address, a token does not exist yet.
  { name: 'auth', match: (_m, p) => p.startsWith('/auth/') && p !== '/auth/qr/claim', max: 60, windowMs: MIN, byIp: true },
  // Finding people: slows down guessing emails and collecting profiles.
  { name: 'lookup', match: (_m, p) => p === '/users/lookup', max: 30, windowMs: MIN },
  { name: 'browse', match: (_m, p) => p === '/users/browse', max: 60, windowMs: MIN },
  // A new cover of one's page: each writes a picture of up to 400 KB into the account's row.
  { name: 'cover', match: (m, p) => m === 'PUT' && p === '/me/cover', max: 10, windowMs: 60 * MIN },
  // The catalogue of public channels (the app asks every few seconds while it is open), and asking to join.
  { name: 'channels', match: (m, p) => m === 'GET' && p === '/channels/public', max: 60, windowMs: MIN },
  { name: 'channel-join', match: (m, p) => m === 'POST' && /^\/channels\/[^/]+\/join$/.test(p), max: 120, windowMs: MIN },
  // Identity reset and account deletion are rare by nature.
  { name: 'reset', match: (m, p) => (m === 'POST' && p === '/identity/reset') || (m === 'DELETE' && p === '/me'), max: 5, windowMs: 60 * MIN },
  // Ways to sign in are changed a few times in an account's life; each try with Google costs a check of its token.
  { name: 'sign-ins', match: (m, p) => m !== 'GET' && p.startsWith('/me/sign-ins'), max: 20, windowMs: 60 * MIN },
  { name: 'devices', match: (m, p) => m === 'POST' && p === '/devices', max: 20, windowMs: 60 * MIN },
  { name: 'upload', match: (m, p) => m === 'POST' && p === '/attachments', max: 120, windowMs: MIN },
  // Many small files for the Disk in one request (disk.ts), up to 8 MB each time.
  { name: 'disk-pack', match: (m, p) => m === 'POST' && p === '/disk/pack', max: 60, windowMs: MIN },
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
  // Coins: found on the planet (ten a day) and won in games.
  { name: 'coins', match: (_m, p) => p === '/me/coins' || p.startsWith('/me/coins/'), max: 60, windowMs: MIN },
  // The public page of the halls: read with no account, so counted per address. The answer is the same for everyone and kept ready.
  { name: 'fame-public', match: (m, p) => m === 'GET' && p === '/fame/public', max: 60, windowMs: MIN, byIp: true },
  // How often the games were played: no account, so per address. A person starts a few games in ten minutes.
  // An app says which game or tool was opened, and for how long (appuse.ts): a few a minute at most.
  { name: 'app-use', match: (_m, p) => p.startsWith('/me/app-use'), max: 120, windowMs: 10 * MIN },
  // The stars of an account, sent some seconds after the last press (favorites.ts), and the day's numbers, which need no account.
  { name: 'favorites', match: (m, p) => m === 'PUT' && p === '/me/favorites', max: 60, windowMs: 10 * MIN },
  { name: 'favorites-read', match: (m, p) => m === 'GET' && p === '/favorites', max: 60, windowMs: MIN, byIp: true },
  // The steps of a visit (visits.ts): no account, so per address, which a school or an office may share.
  { name: 'visit', match: (m, p) => m === 'POST' && p === '/visit', max: 300, windowMs: 10 * MIN, byIp: true },
  { name: 'plays-read', match: (m, p) => m === 'GET' && p === '/plays', max: 60, windowMs: MIN, byIp: true },
  { name: 'plays-add', match: (m, p) => m === 'POST' && p === '/plays', max: 60, windowMs: 10 * MIN, byIp: true },
  // The forecast of a town: no account, so per address. Few can want more towns than this.
  { name: 'weather', match: (m, p) => m === 'POST' && p === '/weather', max: 60, windowMs: 10 * MIN, byIp: true },
  // The orbits of the satellites: no account, so per address. The app asks a few times a day.
  { name: 'sky', match: (m, p) => m === 'POST' && p === '/sky/satellites', max: 30, windowMs: 10 * MIN, byIp: true },
  { name: 'fame-web', match: (m, p) => m === 'POST' && p === '/fame/web', max: 20, windowMs: 60 * MIN },
  // Finding a player: the list is read every few seconds while it is open; picking somebody is one press.
  { name: 'seek-read', match: (m, p) => m === 'GET' && p === '/seek', max: 60, windowMs: MIN },
  { name: 'seek-sit', match: (m, p) => m === 'POST' && (p === '/seek' || p === '/seek/done'), max: 40, windowMs: MIN },
  { name: 'seek-take', match: (m, p) => m === 'POST' && /^\/seek\/[^/]+\/take$/.test(p), max: 20, windowMs: 10 * MIN },
  { name: 'gallery', match: (m, p) => m !== 'GET' && p.startsWith('/me/gallery'), max: 60, windowMs: MIN },
  { name: 'shared', match: (m, p) => m === 'GET' && p.startsWith('/shared/'), max: 120, windowMs: MIN, byIp: true },
  // A public profile by its address: read with no account, so per address. Slows down collecting profiles.
  // How the people one meets in the village look: asked once for each of them, with no account.
  { name: 'looks', match: (m, p) => m === 'GET' && p.startsWith('/looks/'), max: 240, windowMs: MIN, byIp: true },
  { name: 'profile-page', match: (m, p) => m === 'GET' && p.startsWith('/profiles/'), max: 40, windowMs: MIN, byIp: true },
  // The Market: read with no account, so per address (a page of the list asks for up to 24 small pictures).
  // Houses on the kind planet: read with no account, so per address. The list is asked for a few times a minute, a house when one comes near.
  { name: 'houses-read', match: (m, p) => m === 'GET' && (p === '/houses' || p.startsWith('/houses/')), max: 300, windowMs: MIN, byIp: true },
  { name: 'house-write', match: (m, p) => m !== 'GET' && p.startsWith('/me/house'), max: 40, windowMs: MIN },
  { name: 'market-read', match: (m, p) => m === 'GET' && (p === '/market' || p.startsWith('/market/')), max: 240, windowMs: MIN, byIp: true },
  // Publishing and changing a listing writes pictures into the database; asking for a seller starts a chat with a stranger.
  { name: 'market-write', match: (m, p) => m !== 'GET' && p.startsWith('/me/market'), max: 30, windowMs: 10 * MIN },
  { name: 'market-contact', match: (m, p) => m === 'POST' && /^\/market\/[^/]+\/contact$/.test(p), max: 20, windowMs: 10 * MIN },
  { name: 'shares', match: (m, p) => m === 'POST' && p === '/me/shares', max: 30, windowMs: MIN },
  { name: 'services', match: (m, p) => m === 'POST' && p === '/me/services', max: 30, windowMs: 60 * MIN },
  { name: 'quiet-chats', match: (m, p) => m === 'PUT' && p === '/me/quiet-chats', max: 30, windowMs: 60 * MIN },
  { name: 'push-test', match: (m, p) => m === 'POST' && p === '/push/test', max: 10, windowMs: 10 * MIN },
  // Taking other devices' key packages: adding people to chats needs a few, emptying someone's supply needs many.
  { name: 'claim', match: (m, p) => m === 'POST' && p === '/key-packages/claim', max: 120, windowMs: MIN },
  { name: 'calls', match: (m, p) => m === 'POST' && p === '/calls/token', max: 60, windowMs: MIN },
  // Where visitors of the village walk: one place every two seconds each, and many of them may share one address.
  { name: 'city-ghost', match: (m, p) => m === 'POST' && p === '/city/ghost', max: 1200, windowMs: MIN, byIp: true },
  { name: 'city-open', match: (m, p) => m === 'GET' && p === '/city/open', max: 60, windowMs: MIN, byIp: true },
  // An administrator's view asks every two seconds.
  { name: 'city-ghosts', match: (m, p) => m === 'GET' && p === '/city/ghosts', max: 90, windowMs: MIN },
  { name: 'city-rooms', match: (m, p) => m === 'POST' && p === '/city/rooms', max: 60, windowMs: MIN },
  // A pass for the city of apps: one is needed per visit, and a new one seats the account anew.
  { name: 'city', match: (m, p) => m === 'POST' && p === '/city/pass', max: 30, windowMs: 60 * MIN },
];
const general: Rule = { name: 'all', match: () => true, max: config.rateLimitPerMinute, windowMs: MIN };

/** For the browser tests only (see the DEV_LOGIN route in api.ts): each test starts with fresh counters. */
export function resetRateLimits(): Promise<void> { return resetCounters(); }

async function take(key: string, rule: Rule): Promise<number> {
  const { n, leftMs } = await count(`rl:${key}`, rule.windowMs);
  return n > rule.max ? Math.max(1, Math.ceil(leftMs / 1000)) : 0;
}

function caller(req: FastifyRequest): { token: string | null; ip: string } {
  const a = req.headers.authorization;
  const token = a?.startsWith('Bearer ') ? createHash('sha256').update(a.slice(7)).digest('base64url').slice(0, 22) : null;
  return { token, ip: callerAddress(req.ip) };
}

export function rateLimit(app: FastifyInstance) {
  if (config.rateLimitPerMinute <= 0) return;
  app.addHook('onRequest', async (req, reply) => {
    if (req.method === 'OPTIONS') return;
    // The path as the router reads it: without a host in front, and decoded.
    const raw = (req.url ?? '').replace(/^https?:\/\/[^/]*/i, '').split(/[?#]/)[0];
    let path = raw;
    try { path = decodeURI(raw); } catch { /* the router refuses it */ }
    if (path === '/health' || path === '/ready') return;
    const { token, ip } = caller(req);
    // All the rules that fit are counted at once (one trip to the store), and the first one that is full answers.
    const mine = [...rules.filter((r) => r.match(req.method, path)), general];
    const waits = await Promise.all(mine.map((rule) => {
      // Without a token everything counts per address, and the address limit is wider (people share addresses).
      const key = `${rule.name}:${rule.byIp || !token ? `ip:${ip}` : `t:${token}`}`;
      return take(key, rule === general && !token ? { ...rule, max: rule.max * 4 } : rule);
    }));
    const i = waits.findIndex((w) => w > 0);
    if (i >= 0) {
      req.log.warn({ rule: mine[i]!.name }, 'rate limited');
      noteLimit(req, mine[i]!.name);
      return reply.code(429).header('retry-after', waits[i]).send({ error: 'Too many requests. Please wait a moment and try again.' });
    }
  });
}
