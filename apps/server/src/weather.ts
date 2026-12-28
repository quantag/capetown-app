// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from './config.js';
import { dropValues, getJson, setJson } from './shared.js';

/**
 * The forecast for the Weather tool, from MET Norway (api.met.no, CC BY 4.0). It is fetched here and not by the app, so
 * that MET Norway sees this server and no person; their terms ask for that too, and for a name in the User-Agent.
 *
 * What a person tells this server is a town, in hundredths of a degree. The app takes it from a list on the device and
 * never sends where the person is. The request carries no token, is a POST so that the place stands in no web server's
 * log of addresses, and nothing of it is written down: only the forecasts are kept, in memory, for everybody.
 *
 * MET Norway's rules, kept by `forecast`: nothing is asked again before its Expires, then with If-Modified-Since; far
 * below 20 requests a second; and silence for a while when they say no.
 */
export interface Step {
  /** When it begins, in seconds. */ t: number;
  /** How many hours its rain and sign are for: 1, 6, or 0 when there are none. */ n: number;
  /** Degrees Celsius. */ c: number;
  /** The sign of the sky, MET Norway's word, and the one for the six hours from here on. */ s?: string; s6?: string;
  /** Rain in mm. */ r?: number;
  /** Lowest and highest temperature of the six hours from here on. */ lo?: number; hi?: number;
  /** Wind and gusts in m/s, and where the wind comes from. */ w?: number; g?: number; d?: number;
  /** Humidity %, pressure hPa, UV index with a clear sky. */ h?: number; p?: number; u?: number;
}
export interface Forecast { /** When it was made, in seconds. */ made: number; steps: Step[] }

const num = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === 'number' && v >= lo && v <= hi ? Math.round(v * 10) / 10 : undefined);
const sign = (v: any): string | undefined => { const s = v?.summary?.symbol_code; return typeof s === 'string' && /^[a-z]{3,40}(_(day|night|polartwilight))?$/.test(s) ? s : undefined; };

/** From MET Norway's answer (about 100 KB) to what the app shows. Null: it is not a forecast. */
export function shorten(raw: any): Forecast | null {
  const made = Date.parse(raw?.properties?.meta?.updated_at), list = raw?.properties?.timeseries;
  if (!made || !Array.isArray(list)) return null;
  const steps: Step[] = [];
  for (const x of list.slice(0, 200)) {
    const now = x?.data?.instant?.details ?? {}, one = x?.data?.next_1_hours, six = x?.data?.next_6_hours, next = one ?? six;
    const t = Date.parse(x?.time) / 1000, c = num(now.air_temperature, -100, 70);
    if (!Number.isInteger(t) || c === undefined) continue;
    steps.push({
      t, n: one ? 1 : six ? 6 : 0, c, s: sign(next), s6: sign(six), r: num(next?.details?.precipitation_amount, 0, 2000),
      lo: num(six?.details?.air_temperature_min, -100, 70), hi: num(six?.details?.air_temperature_max, -100, 70),
      w: num(now.wind_speed, 0, 200), g: num(now.wind_speed_of_gust, 0, 200), d: num(now.wind_from_direction, 0, 360),
      h: num(now.relative_humidity, 0, 100), p: num(now.air_pressure_at_sea_level, 800, 1100), u: num(now.ultraviolet_index_clear_sky, 0, 30),
    });
  }
  return steps.length ? { made: made / 1000, steps } : null;
}

interface Kept { body: string; until: number; at: number; changed: string | null }
/**
 * Where forecasts are kept for all API nodes together (shared.ts), beside each node's own memory: MET Norway asks
 * to be asked once for a place while its forecast is good, however many nodes there are.
 */
export interface Far { get: (key: string) => Promise<Kept | null>; set: (key: string, k: Kept) => Promise<void> }
const KEEP = 3000, OLD_MS = 12 * 3600_000, MIN_MS = 10 * 60_000, MAX_MS = 6 * 3600_000, PER_SECOND = 8, PER_HOUR = 3000, BYTES_MAX = 4 * 1024 * 1024;

export class Weather {
  private kept = new Map<string, Kept>();
  private busy = new Map<string, Promise<string | null>>();
  private second = 0;
  private asked = 0;
  private hour = 0;
  private inHour = 0;
  private quietUntil = 0;
  constructor(private url: string, private agent: string, private get: typeof fetch = fetch, private now: () => number = Date.now, private far?: Far) {}

  /** The forecast as JSON; null: there is none right now. An older one is better than none, for half a day. */
  async forecast(lat: number, lon: number): Promise<string | null> {
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    let had = this.kept.get(key);
    if (had && had.until > this.now()) return had.body;
    // Another node may have asked meanwhile. Should the shared store not answer, this node asks for itself.
    const theirs = this.far && !this.busy.has(key) ? await this.far.get(key).catch(() => null) : null;
    if (theirs && typeof theirs.body === 'string' && (!had || theirs.at > had.at)) {
      this.keep(key, theirs, false);
      had = theirs;
      if (had.until > this.now()) return had.body;
    }
    let run = this.busy.get(key);
    if (!run) {
      run = this.ask(key, lat, lon, had).finally(() => this.busy.delete(key));
      this.busy.set(key, run);
    }
    const old = had && this.now() - had.at < OLD_MS ? had.body : null;
    return (await run.catch(() => null)) ?? old;
  }

  private async ask(key: string, lat: number, lon: number, had?: Kept): Promise<string | null> {
    const now = this.now(), second = Math.floor(now / 1000);
    if (now < this.quietUntil) return null;
    if (second !== this.second) { this.second = second; this.asked = 0; }
    // Also by the hour, so that nobody can use this server to load theirs: after that only kept forecasts are given.
    const hour = Math.floor(now / 3600_000);
    if (hour !== this.hour) { this.hour = hour; this.inHour = 0; }
    if (this.inHour >= PER_HOUR || ++this.asked > PER_SECOND) return null;
    this.inHour++;
    const res = await this.get(`${this.url}?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, {
      headers: { 'user-agent': this.agent, accept: 'application/json', ...(had?.changed ? { 'if-modified-since': had.changed } : {}) },
      redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
    const expires = Date.parse(res.headers.get('expires') ?? ''), until = now + Math.min(MAX_MS, Math.max(MIN_MS, (expires || 0) - now));
    if (res.status === 304 && had) { this.keep(key, { ...had, until, at: now }); return had.body; }
    if (!res.ok) {
      await res.body?.cancel();
      // Too many requests, or refused: asking on would only make it worse. 422 is a place they have no forecast for.
      if (res.status === 429 || res.status === 403) { this.quietUntil = now + 5 * 60_000; console.warn(`weather: MET Norway answered ${res.status}, pausing for 5 minutes`); }
      return null;
    }
    // Counted while reading: the header would give the packed size, or none at all. Leaving the loop closes the stream.
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const x of res.body ?? []) { if ((size += x.length) > BYTES_MAX) return null; parts.push(x); }
    const f = shorten(JSON.parse(Buffer.concat(parts).toString()));
    if (!f) return null;
    const body = JSON.stringify(f);
    this.keep(key, { body, until, at: now, changed: res.headers.get('last-modified') });
    return body;
  }

  /** The one that was fetched longest ago makes room. */
  private keep(key: string, k: Kept, tell = true): void {
    if (tell) this.far?.set(key, k).catch(() => {});
    this.kept.delete(key);
    this.kept.set(key, k);
    if (this.kept.size > KEEP) this.kept.delete(this.kept.keys().next().value!);
  }
}

let weather: Weather | null = null;
/** For the browser tests only (POST /dev/reset-limits): forget all forecasts. */
export async function resetWeather(): Promise<void> { weather = make(); await dropValues('wx:').catch(() => {}); }
// Kept for the others as long as an old forecast is still better than none.
const far: Far = { get: (key) => getJson<Kept>(`wx:${key}`), set: (key, k) => setJson(`wx:${key}`, k, OLD_MS) };
const make = () => new Weather(config.weather.url, `GateCape-Weather/1.0 (${config.weather.contact})`, fetch, Date.now, far);

export function weatherRoutes(app: FastifyInstance) {
  if (!config.weather.on) return;
  weather = make();
  const Place = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
  app.post('/weather', async (req, reply) => {
    const { lat, lon } = Place.parse(req.body);
    const body = await weather!.forecast(lat, lon);
    reply.header('cache-control', 'no-store');
    if (!body) return reply.code(503).send({ error: 'no forecast right now' });
    return reply.header('content-type', 'application/json; charset=utf-8').send(body);
  });
}
