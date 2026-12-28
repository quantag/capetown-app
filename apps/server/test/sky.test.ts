// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { Sky, read, type Far } from '../src/sky.js';

const HEAD = 'OBJECT_NAME,OBJECT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,EPHEMERIS_TYPE,CLASSIFICATION_TYPE,NORAD_CAT_ID,ELEMENT_SET_NO,REV_AT_EPOCH,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT';
const ISS = 'ISS (ZARYA),1998-067A,2026-12-27T12:20:35.123456,15.49512345,0.00041234,51.6331,120.4410,250.1100,109.9800,0,U,25544,999,54321,0.00021345,0.00011234,0';
const HST = 'HST,1990-037B,2026-12-27T08:00:00.000000,15.27,0.0002,28.4690,10.5,20.5,30.5,0,U,20580,999,1,0.0001,0.00005,0';
const T = Date.parse('2026-12-28T00:00:00Z'), H = 3600_000;

describe('the orbits of the satellites', () => {
  it('are read from the CSV by the names of the columns', () => {
    const sats = read(`${HEAD}\r\n${ISS}\r\n${HST}\r\n`)!;
    expect(sats).toHaveLength(2);
    expect(sats[0]).toEqual({ name: 'ISS (ZARYA)', id: 25544, epoch: '2026-12-27T12:20:35.123456', mm: 15.49512345, ecc: 0.00041234, inc: 51.6331, node: 120.441, peri: 250.11, anom: 109.98, bstar: 0.00021345, dot: 0.00011234, ddot: 0 });
    // The columns in another order, and a number with six digits, which the old two-line form cannot hold.
    const turned = read('NORAD_CAT_ID,OBJECT_NAME,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT\n100123,NEW ONE,2026-12-27T00:00:00,14.5,0.001,97.5,1,2,3,0.0001,0.00001,0\n')!;
    expect(turned[0]).toMatchObject({ id: 100123, name: 'NEW ONE', inc: 97.5 });
  });
  it('take nothing that is no orbit', () => {
    for (const bad of ['', 'hello', '<html>blocked</html>', HEAD, `${HEAD}\n`, 'A,B\n1,2']) expect(read(bad)).toBeNull();
    const rows = [
      ISS.replace('ISS (ZARYA)', '<img src=x>'), ISS.replace('25544', 'x'), ISS.replace('15.49512345', '99'), ISS.replace('51.6331', ''), ISS.replace('2026-12-27T12:20:35.123456', 'yesterday'),
      ISS.replace('0.00041234', '1.5'), ISS, ISS, 'too,short',
    ];
    const sats = read(`${HEAD}\n${rows.join('\n')}`)!;
    expect(sats.map((s) => s.id)).toEqual([25544]);
    const many = read(`${HEAD}\n${Array.from({ length: 900 }, (_, i) => ISS.replace('25544', String(1000 + i))).join('\n')}`)!;
    expect(many).toHaveLength(400);
  });

  const make = (reply: (n: number) => Response | Promise<Response>, far?: Far) => {
    let now = T; const asked: { url: string; headers: any }[] = [];
    const s = new Sky('http://ct/gp', 'me (https://me.example)', (async (url: string, init: any) => { asked.push({ url, headers: init.headers }); return reply(asked.length); }) as any, () => now, far);
    return { s, asked, pass: (ms: number) => { now += ms; } };
  };
  const good = () => new Response(`${HEAD}\n${ISS}\n${HST}\n`);

  it('are asked for once in three hours, by name, for everybody together', async () => {
    const { s, asked, pass } = make(good);
    const [a, b] = await Promise.all([s.orbits(), s.orbits()]);
    expect(a).toBe(b); expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe('http://ct/gp'); expect(asked[0].headers['user-agent']).toBe('me (https://me.example)');
    expect(JSON.parse(a!)).toMatchObject({ made: T, sats: [{ id: 25544 }, { id: 20580 }] });
    pass(2.9 * H); await s.orbits(); expect(asked).toHaveLength(1);
    pass(0.2 * H); await s.orbits(); expect(asked).toHaveLength(2);
  });
  it('are not asked for again for a while after a refusal, and old ones are given meanwhile', async () => {
    let status = 200;
    const { s, asked, pass } = make(() => (status === 200 ? good() : new Response('no', { status })));
    const first = await s.orbits();
    pass(4 * H); status = 500;
    expect(await s.orbits()).toBe(first); expect(asked).toHaveLength(2);
    pass(10 * 60_000); await s.orbits(); expect(asked).toHaveLength(2);
    pass(25 * 60_000); status = 403;
    expect(await s.orbits()).toBe(first); expect(asked).toHaveLength(3);
    pass(11 * H); await s.orbits(); expect(asked).toHaveLength(3);
    pass(2 * H); status = 200;
    expect(JSON.parse((await s.orbits())!).made).toBe(T + 4 * H + 35 * 60_000 + 13 * H); expect(asked).toHaveLength(4);
    // After two weeks without an answer the old ones are no longer given.
    status = 503; pass(15 * 24 * H);
    expect(await s.orbits()).toBeNull();
  });
  it('are not kept when the answer is something else, or does not come', async () => {
    const a = make(() => new Response('<html>Please slow down</html>'));
    expect(await a.s.orbits()).toBeNull();
    await a.s.orbits(); expect(a.asked).toHaveLength(1);
    const b = make(() => { throw new Error('no network'); });
    expect(await b.s.orbits()).toBeNull();
    const c = make(() => new Response('x'.repeat(3 * 1024 * 1024)));
    expect(await c.s.orbits()).toBeNull();
  });
  it('are shared by the nodes: one that has none takes what another fetched', async () => {
    let shared: any = null;
    const far: Far = { get: async () => shared, set: async (k) => { shared = k; } };
    const a = make(good, far), b = make(good, far);
    const first = await a.s.orbits();
    expect(await b.s.orbits()).toBe(first); expect(b.asked).toHaveLength(0);
    const down = make(good, { get: async () => { throw new Error('down'); }, set: async () => { throw new Error('down'); } });
    expect(await down.s.orbits()).toBeTruthy(); expect(down.asked).toHaveLength(1);
  });
});
