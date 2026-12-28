// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Redis } from 'ioredis';
import { randomBytes } from 'node:crypto';
import { config } from './config.js';

/**
 * What several API nodes must see alike: counters of the limits, short-lived waits (QR codes, the games' waiting
 * rooms) and locks around them. Kept in Redis when REDIS_URL is set, so it does not matter which node a request
 * reaches, and a node can be stopped or added at any moment.
 *
 * Without REDIS_URL (one node, the tests) the same calls work on this process's memory.
 *
 * When Redis is set but does not answer, no request hangs. The counters fall back to this node's memory for a few
 * seconds and then try again: a limit is then counted per node, never switched off. The waits, tables and locks
 * do not fall back: half of one step in memory and the other half in Redis could hand out the same thing twice, so
 * they answer "busy, try again" (503) until Redis is back. Nothing here is kept for long or is needed after a
 * restart of Redis.
 *
 * Redis is trusted like the database. Whoever can write to it can put any account into a QR wait and collect a
 * sign-in for it, and can lift every limit by deleting keys. So its port is never published; only the API nodes
 * reach it, and across servers only with a password and over an encrypted private link (deploy/README.md).
 */
const P = 'capetown:s:';
let redis: Redis | null = null;
/** Redis failed a moment ago: do not ask it again before this time. */
let downUntil = 0;
const DOWN_MS = 5_000;

export function startShared(): void {
  if (!config.redisUrl || redis) return;
  // Fail at once when the connection is down and after a second when it is silent; a caller never waits for Redis.
  redis = new Redis(config.redisUrl, { enableOfflineQueue: false, maxRetriesPerRequest: 1, commandTimeout: 1000 });
  redis.on('error', () => {});
}
/** For tests of this module. */
export async function stopShared(): Promise<void> { const r = redis; redis = null; downUntil = 0; if (r) await r.quit().catch(() => {}); }

/** Runs `there` on Redis, or `here` on memory when there is no Redis or it does not answer. For counters only. */
async function on<T>(there: (r: Redis) => Promise<T>, here: () => T): Promise<T> {
  if (!redis || Date.now() < downUntil) return here();
  try { return await there(redis); } catch { downUntil = Date.now() + DOWN_MS; return here(); }
}
/** For waits, tables and locks: on Redis when one is set, and "busy" when it does not answer; memory only without one. */
async function only<T>(there: (r: Redis) => Promise<T>, here: () => T): Promise<T> {
  if (!redis) return here();
  try { return await there(redis); } catch { downUntil = Date.now() + DOWN_MS; throw new Busy(); }
}
/** Whether the shared store is reachable right now (for /health). "none": this node was not given one. */
export async function sharedState(): Promise<'ok' | 'down' | 'none'> {
  if (!redis) return 'none';
  try { await redis.ping(); return 'ok'; } catch { return 'down'; }
}

// ---------- memory twin ----------
const mem = new Map<string, { v: string; until: number }>();
const memHash = new Map<string, Map<string, string>>(), memHashUntil = new Map<string, number>();
/** A table in memory, gone when nothing was put into it for its idle time (as in Redis). */
function memTable(k: string): Map<string, string> | undefined {
  if ((memHashUntil.get(k) ?? 0) <= Date.now()) { memHash.delete(k); memHashUntil.delete(k); }
  return memHash.get(k);
}
function memGet(key: string, now = Date.now()): string | null {
  const e = mem.get(key);
  if (e && e.until > now) return e.v;
  if (e) mem.delete(key);
  return null;
}
setInterval(() => { const now = Date.now(); for (const [k, e] of mem) if (e.until <= now) mem.delete(k); }, 60_000).unref();

// ---------- counters ----------
// Adds `by` to a counter that starts a window of `windowMs` at its first use. With a `max`, an addition that would go
// past it is refused and adds nothing. Answers [taken (1/0), value now, milliseconds until the window ends].
const TAKE = `
local cur = tonumber(redis.call('GET', KEYS[1]) or '0')
local by, max, win = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local ttl = redis.call('PTTL', KEYS[1])
if max >= 0 and cur + by > max then return {0, cur, ttl < 0 and win or ttl} end
cur = redis.call('INCRBY', KEYS[1], by)
if ttl < 0 then redis.call('PEXPIRE', KEYS[1], win) ttl = win end
return {1, cur, ttl}`;

function memTake(key: string, by: number, max: number, windowMs: number): [number, number, number] {
  const now = Date.now();
  let e = mem.get(key);
  if (!e || e.until <= now) e = { v: '0', until: now + windowMs };
  const cur = Number(e.v);
  if (max >= 0 && cur + by > max) return [0, cur, e.until - now];
  e.v = String(cur + by);
  mem.set(key, e);
  return [1, cur + by, e.until - now];
}

/** Counts one more (or `by` more) in the key's fixed window. Answers the count and how long the window still runs. */
export async function count(key: string, windowMs: number, by = 1): Promise<{ n: number; leftMs: number }> {
  const k = `${P}n:${key}`;
  const [, n, leftMs] = await on(async (r) => (await r.eval(TAKE, 1, k, by, -1, windowMs)) as [number, number, number], () => memTake(k, by, -1, windowMs));
  return { n, leftMs };
}

/** Takes `by` out of a budget of `max` per window. False, and nothing taken, when that much is not left. */
export async function take(key: string, max: number, windowMs: number, by = 1): Promise<boolean> {
  const k = `${P}n:${key}`;
  by = Math.max(0, Math.ceil(by));
  const [ok] = await on(async (r) => (await r.eval(TAKE, 1, k, by, max, windowMs)) as [number, number, number], () => memTake(k, by, max, windowMs));
  return ok === 1;
}
/** Gives back what a take() took (the action it was for did not happen). */
export async function giveBack(key: string, by = 1): Promise<void> {
  const k = `${P}n:${key}`;
  await on(async (r) => { await r.eval(`if redis.call('EXISTS', KEYS[1]) == 1 and redis.call('DECRBY', KEYS[1], ARGV[1]) < 0 then redis.call('SET', KEYS[1], 0, 'KEEPTTL') end`, 1, k, by); },
    () => { const e = mem.get(k); if (e) e.v = String(Math.max(0, Number(e.v) - by)); });
}

/** For the browser tests only (POST /dev/reset-limits): every counter starts again. */
export async function resetCounters(): Promise<void> {
  for (const k of mem.keys()) if (k.startsWith(`${P}n:`)) mem.delete(k);
  await on(async (r) => {
    let cursor = '0';
    do {
      const [next, keys] = await r.scan(cursor, 'MATCH', `${P}n:*`, 'COUNT', 1000);
      cursor = next;
      if (keys.length) await r.del(...keys);
    } while (cursor !== '0');
  }, () => {});
}

// ---------- values that end by themselves ----------
export async function getJson<T>(key: string): Promise<T | null> {
  const k = `${P}v:${key}`;
  const raw = await only((r) => r.get(k), () => memGet(k));
  try { return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
export async function setJson(key: string, value: unknown, ttlMs: number): Promise<void> {
  const k = `${P}v:${key}`, v = JSON.stringify(value);
  await only(async (r) => { await r.set(k, v, 'PX', Math.max(1, Math.round(ttlMs))); }, () => { mem.set(k, { v, until: Date.now() + ttlMs }); });
}
export async function drop(key: string): Promise<void> {
  const k = `${P}v:${key}`;
  await only(async (r) => { await r.del(k); }, () => { mem.delete(k); });
}

/** For the browser tests only: forget every value whose key starts like this. */
export async function dropValues(start: string): Promise<void> {
  const k = `${P}v:${start}`;
  await only(async (r) => {
    let cursor = '0';
    do {
      const [next, keys] = await r.scan(cursor, 'MATCH', `${k}*`, 'COUNT', 1000);
      cursor = next;
      if (keys.length) await r.del(...keys);
    } while (cursor !== '0');
  }, () => { for (const key of mem.keys()) if (key.startsWith(k)) mem.delete(key); });
}

// ---------- a small table: field -> JSON ----------
export async function tableAll<T>(table: string): Promise<T[]> {
  const k = `${P}h:${table}`;
  const raw = await only((r) => r.hvals(k), () => [...(memTable(k)?.values() ?? [])]);
  const out: T[] = [];
  for (const v of raw) { try { out.push(JSON.parse(v) as T); } catch { /* not ours */ } }
  return out;
}
export async function tableGet<T>(table: string, field: string): Promise<T | null> {
  const k = `${P}h:${table}`;
  const raw = await only((r) => r.hget(k, field), () => memTable(k)?.get(field) ?? null);
  try { return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
/** `idleMs`: the whole table goes when nothing was put into it for that long (nothing is left behind for good). */
export async function tablePut(table: string, field: string, value: unknown, idleMs: number): Promise<void> {
  const k = `${P}h:${table}`, v = JSON.stringify(value);
  await only(async (r) => { await r.multi().hset(k, field, v).pexpire(k, idleMs).exec(); },
    () => { let h = memHash.get(k); if (!h) memHash.set(k, (h = new Map())); h.set(field, v); memHashUntil.set(k, Date.now() + idleMs); });
}
export async function tableDrop(table: string, field?: string): Promise<void> {
  const k = `${P}h:${table}`;
  await only(async (r) => { if (field === undefined) await r.del(k); else await r.hdel(k, field); },
    () => { if (field === undefined) memHash.delete(k); else memHash.get(k)?.delete(field); });
}

// ---------- locks ----------
const chains = new Map<string, Promise<unknown>>();
const UNLOCK = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export class Busy extends Error { statusCode = 503; code = 'BUSY'; constructor() { super('Busy right now. Please try again.'); } }

/**
 * Runs `fn` while nobody else, on this node or another, runs under the same name. The work must be short: the lock
 * is given up by itself after `holdMs`, in case its node stops in the middle. Whoever cannot get it within `waitMs`
 * is told to try again (503).
 */
export async function locked<T>(name: string, fn: () => Promise<T>, holdMs = 10_000, waitMs = 5_000): Promise<T> {
  // In this process first: one at a time, in order. That is all of it when there is no Redis.
  const before = chains.get(name) ?? Promise.resolve();
  let free!: () => void;
  const mine = new Promise<void>((r) => { free = r; });
  const tail = before.then(() => mine);
  chains.set(name, tail);
  await before;
  const k = `${P}l:${name}`, token = randomBytes(12).toString('base64url');
  let held = false;
  try {
    const until = Date.now() + waitMs;
    for (;;) {
      const got = await only(async (r) => (await r.set(k, token, 'PX', holdMs, 'NX')) === 'OK', () => true);
      if (got) { held = true; break; }
      if (Date.now() > until) throw new Busy();
      await sleep(15 + Math.random() * 25);
    }
    return await fn();
  } finally {
    // Should Redis not answer now, the lock ends by itself after holdMs.
    if (held) await only(async (r) => { await r.eval(UNLOCK, 1, k, token); }, () => {}).catch(() => {});
    free();
    if (chains.get(name) === tail) chains.delete(name);
  }
}
