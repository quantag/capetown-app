// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { config } from './config.js';
import { drop, getJson, setJson } from './shared.js';

/**
 * The orbits of the satellites one can see with the eye, for the Astro tool, from CelesTrak (celestrak.org). They are
 * fetched here and not by the app, so that CelesTrak sees this server and no person, and is asked once for everybody.
 *
 * The app's question carries nothing: no token, no place, no body. Where a satellite passes is worked out on the
 * person's device. The answer is the same for everyone and nothing is written down.
 *
 * CelesTrak's rules (celestrak.org/usage-policy.php), kept by `orbits`: data are downloaded once per update, and GP
 * data change every two hours, so they are asked for every three at most; in the CSV form, which they ask for; and
 * after any answer that is not 200 nothing is asked for a while, long after a 403 or 404.
 */
export interface Sat { name: string; id: number; epoch: string; mm: number; ecc: number; inc: number; node: number; peri: number; anom: number; bstar: number; dot: number; ddot: number }
export interface Orbits { made: number; sats: Sat[] }

const MAX = 400, BYTES_MAX = 2 * 1024 * 1024;
const FRESH_MS = 3 * 3600_000, OLD_MS = 14 * 86_400_000, QUIET_MS = 30 * 60_000, QUIET_LONG_MS = 12 * 3600_000;
const num = (v: string | undefined, lo: number, hi: number): number | undefined => { const n = v === undefined || v.trim() === '' ? NaN : Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined; };

/** From CelesTrak's CSV to what the app works with. Rows that are not an orbit are left out; null: there is none at all. */
export function read(csv: string): Sat[] | null {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim()), head = lines.shift()?.split(',').map((h) => h.trim());
  if (!head || !head.includes('NORAD_CAT_ID') || !head.includes('MEAN_MOTION')) return null;
  const sats: Sat[] = [], seen = new Set<number>();
  for (const line of lines.slice(0, 2000)) {
    const cells = line.split(','), c = (name: string) => cells[head.indexOf(name)];
    const name = (c('OBJECT_NAME') ?? '').trim(), epoch = (c('EPOCH') ?? '').trim().replace(/Z$/, '');
    const id = num(c('NORAD_CAT_ID'), 1, 999_999_999);
    const s = { name, id, epoch, mm: num(c('MEAN_MOTION'), 0.5, 18), ecc: num(c('ECCENTRICITY'), 0, 0.9), inc: num(c('INCLINATION'), 0, 180), node: num(c('RA_OF_ASC_NODE'), 0, 360), peri: num(c('ARG_OF_PERICENTER'), 0, 360), anom: num(c('MEAN_ANOMALY'), 0, 360), bstar: num(c('BSTAR'), -1, 1), dot: num(c('MEAN_MOTION_DOT'), -1, 1), ddot: num(c('MEAN_MOTION_DDOT'), -1, 1) };
    if (!name || name.length > 40 || /[\x00-\x1f<>"]/.test(name) || !Number.isInteger(id) || seen.has(id!) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?$/.test(epoch) || Object.values(s).some((v) => v === undefined)) continue;
    seen.add(id!); sats.push(s as Sat);
    if (sats.length >= MAX) break;
  }
  return sats.length ? sats : null;
}

interface Kept { body: string; at: number }
/** Where the orbits are kept for all API nodes together (shared.ts): CelesTrak is asked once, however many nodes there are. */
export interface Far { get: () => Promise<Kept | null>; set: (k: Kept) => Promise<void> }

export class Sky {
  private kept: Kept | null = null;
  private busy: Promise<string | null> | null = null;
  private quietUntil = 0;
  constructor(private url: string, private agent: string, private get: typeof fetch = fetch, private now: () => number = Date.now, private far?: Far) {}

  /** The orbits as JSON; null: there are none right now. Older ones are better than none, for two weeks. */
  async orbits(): Promise<string | null> {
    if (this.kept && this.now() - this.kept.at < FRESH_MS) return this.kept.body;
    // Another node may have asked meanwhile.
    const theirs = this.far && !this.busy ? await this.far.get().catch(() => null) : null;
    if (theirs && typeof theirs.body === 'string' && Number.isFinite(theirs.at) && (!this.kept || theirs.at > this.kept.at)) {
      this.kept = theirs;
      if (this.now() - theirs.at < FRESH_MS) return theirs.body;
    }
    this.busy ??= this.ask().finally(() => { this.busy = null; });
    const fresh = await this.busy.catch(() => null);
    return fresh ?? (this.kept && this.now() - this.kept.at < OLD_MS ? this.kept.body : null);
  }

  private async ask(): Promise<string | null> {
    const now = this.now();
    if (now < this.quietUntil) return null;
    // Whatever happens, not again for a while: a fault here must not turn into a stream of requests there.
    this.quietUntil = now + QUIET_MS;
    const res = await this.get(this.url, { headers: { 'user-agent': this.agent, accept: 'text/csv' }, redirect: 'error', signal: AbortSignal.timeout(20_000) });
    if (res.status !== 200) {
      await res.body?.cancel();
      // 403 is their answer to too many requests, 404 to an address that is no longer right: asking on makes it worse.
      if (res.status === 403 || res.status === 404) this.quietUntil = now + QUIET_LONG_MS;
      console.warn(`sky: CelesTrak answered ${res.status}, not asking again for ${Math.round((this.quietUntil - now) / 60_000)} minutes`);
      return null;
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const x of res.body ?? []) { if ((size += x.length) > BYTES_MAX) return null; parts.push(x); }
    const sats = read(Buffer.concat(parts).toString());
    if (!sats) return null;
    const body = JSON.stringify({ made: now, sats } satisfies Orbits);
    this.kept = { body, at: now };
    this.quietUntil = 0;
    this.far?.set(this.kept).catch(() => {});
    return body;
  }
}

let sky: Sky | null = null;
const far: Far = { get: () => getJson<Kept>('sky:visual'), set: (k) => setJson('sky:visual', k, OLD_MS) };
const make = () => new Sky(config.sky.url, `GateCape-Astro/1.0 (${config.sky.contact})`, fetch, Date.now, far);
/** For the browser tests only (POST /dev/reset-limits): forget the orbits. */
export async function resetSky(): Promise<void> { if (!config.sky.on) return; sky = make(); await drop('sky:visual').catch(() => {}); }

export function skyRoutes(app: FastifyInstance) {
  if (!config.sky.on) return;
  sky = make();
  app.post('/sky/satellites', async (_req, reply) => {
    const body = await sky!.orbits();
    reply.header('cache-control', 'no-store');
    if (!body) return reply.code(503).send({ error: 'no orbits right now' });
    return reply.header('content-type', 'application/json; charset=utf-8').send(body);
  });
}
