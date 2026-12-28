// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Weather, shorten } from '../src/weather.js';

const T = Date.parse('2026-12-27T10:00:00Z');
const step = (h: number, over: object = {}) => ({ time: new Date(T + h * 3600_000).toISOString(), data: { instant: { details: { air_temperature: 3.14, wind_speed: 4, relative_humidity: 80 } }, next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 0.4 } }, next_6_hours: { summary: { symbol_code: 'cloudy' }, details: { air_temperature_min: 1, air_temperature_max: 5, precipitation_amount: 2 } }, ...over } });
const answer = (steps: unknown[] = [step(0), step(1)]) => ({ properties: { meta: { updated_at: '2026-12-27T09:30:00Z' }, timeseries: steps } });

describe('the forecast', () => {
  it('is cut down to what the app shows', () => {
    const f = shorten(answer([step(0), step(60, { next_1_hours: undefined }), step(240, { next_1_hours: undefined, next_6_hours: undefined })]))!;
    expect(f.steps.map((s) => [s.n, s.s, s.r])).toEqual([[1, 'rain', 0.4], [6, 'cloudy', 2], [0, undefined, undefined]]);
    expect(f.steps[0]).toMatchObject({ t: T / 1000, c: 3.1, lo: 1, hi: 5, s6: 'cloudy', w: 4, h: 80 });
  });
  it('takes nothing that is no forecast', () => {
    for (const bad of [null, {}, 'x', { properties: { timeseries: [] } }, answer([]), answer([{ time: 'x' }, null, 5])]) expect(shorten(bad)).toBeNull();
    const odd = shorten(answer([step(0, { next_1_hours: { summary: { symbol_code: '<img src=x>' }, details: { precipitation_amount: 'much' } } })]))!;
    expect([odd.steps[0].s, odd.steps[0].r]).toEqual([undefined, undefined]);
  });

  const make = (reply: (n: number, init: any) => Response) => {
    let now = T; const asked: { url: string; headers: any }[] = [];
    const w = new Weather('http://met/f', 'me (https://me.example)', (async (url: string, init: any) => { asked.push({ url, headers: init.headers }); return reply(asked.length, init); }) as any, () => now);
    return { w, asked, pass: (ms: number) => { now += ms; } };
  };
  const good = (min = 30) => new Response(JSON.stringify(answer()), { headers: { expires: new Date(T + min * 60_000).toUTCString(), 'last-modified': 'Sun, 27 Dec 2026 09:30:00 GMT' } });

  it('is asked for once until it expires, and by name', async () => {
    const { w, asked, pass } = make((n) => (n === 1 ? good() : new Response(null, { status: 304 })));
    const [a, b] = await Promise.all([w.forecast(52.5243, 13.4105), w.forecast(52.52, 13.41)]);
    expect(a).toBe(b); expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe('http://met/f?lat=52.52&lon=13.41'); expect(asked[0].headers['user-agent']).toBe('me (https://me.example)');
    pass(29 * 60_000); await w.forecast(52.52, 13.41); expect(asked).toHaveLength(1);
    pass(2 * 60_000); expect(await w.forecast(52.52, 13.41)).toBe(a);
    expect(asked).toHaveLength(2); expect(asked[1].headers['if-modified-since']).toBe('Sun, 27 Dec 2026 09:30:00 GMT');
    await w.forecast(52.52, 13.41); expect(asked).toHaveLength(2);
  });
  it('stays for half a day when nothing newer comes', async () => {
    const { w, pass } = make((n) => { if (n === 1) return good(); throw new Error('down'); });
    const a = await w.forecast(1, 2);
    pass(3 * 3600_000); expect(await w.forecast(1, 2)).toBe(a);
    pass(10 * 3600_000); expect(await w.forecast(1, 2)).toBeNull();
  });
  it('is not asked for again for a while after a refusal', async () => {
    const { w, asked, pass } = make((n) => (n === 1 ? new Response(null, { status: 429 }) : good()));
    expect(await w.forecast(1, 1)).toBeNull(); expect(await w.forecast(2, 2)).toBeNull(); expect(asked).toHaveLength(1);
    pass(6 * 60_000); expect(await w.forecast(2, 2)).not.toBeNull();
  });
  it('is dropped when it unpacks to far too much', async () => {
    const packed = (pad: number) => gzipSync(JSON.stringify({ ...answer(), pad: ' '.repeat(pad) }));
    let body = packed(60 * 1024 * 1024);
    const srv = createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': body.length }); r.end(body); });
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
    const w = new Weather(`http://127.0.0.1:${(srv.address() as any).port}/f`, 'me');
    expect(await w.forecast(1, 1)).toBeNull();
    body = packed(10); expect(await w.forecast(1, 1)).not.toBeNull();
    srv.closeAllConnections(); srv.close();
  });
  it('is asked for only so often an hour', async () => {
    const { w, asked, pass } = make(() => good());
    for (let i = 0; i < 3100; i++) { if (i % 8 === 0) pass(1000); await w.forecast(i / 100, 5); }
    expect(asked.length).toBe(3000);
    pass(3600_000); expect(await w.forecast(80, 80)).not.toBeNull();
  });
  it('is asked for only so often a second', async () => {
    const { w, asked } = make(() => good());
    await Promise.all(Array.from({ length: 50 }, (_, i) => w.forecast(i, i)));
    expect(asked.length).toBe(8);
  });
});
