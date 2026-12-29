// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { SQUARE, STREET, allDoors, fromHouse, fromStreet, settle, type City } from './plan';

/**
 * What one can drive in the village: two small open cars and three electric scooters, each at a place of its own, far
 * from the others. Plain numbers and no picture; the picture is ui/city/rides.ts.
 *
 * Nothing of them is kept anywhere. Whoever drives says in the packet of their place which one it is (people.ts), and
 * everybody draws it under them. Left alone it stays for a minute where it was left and is then back at its place, so
 * that somebody who has just come sees the same village.
 */
export type RideKind = 'car' | 'scooter';
/** By number, from 1 on: the number travels in the packet, so the order never changes. */
export const RIDES: RideKind[] = ['car', 'scooter', 'car', 'scooter', 'scooter'];
/** How near one must be to take one, and how long it waits where it was left. */
export const TAKE_M = 2.7, WAITS_S = 60;

export interface Riding { x: number; z: number; /** The way it looks, as a figure's turn. */ face: number; /** Metres a second, below 0 backwards. */ v: number }
interface Habit { most: number; back: number; gain: number; brake: number; roll: number; turn: number; /** Its middle and its corners, seen from the driver: to the left, ahead. */ mid: [number, number]; rim: [number, number][] }
export const HABITS: Record<RideKind, Habit> = {
  car: { most: 13, back: 4, gain: 5.5, brake: 14, roll: 2.6, turn: 1.55, mid: [-0.27, 0.3], rim: [[0.4, 1.2], [-0.4, 1.2], [0.4, -1.2], [-0.4, -1.2]] },
  scooter: { most: 8.5, back: 1.6, gain: 4.5, brake: 11, roll: 2.2, turn: 2.1, mid: [0, 0.05], rim: [[0, 0.45], [0, -0.4]] },
};
/** A point beside or ahead of somebody who looks that way. */
export const off = (x: number, z: number, face: number, left: number, ahead: number): [number, number] => [x + Math.sin(face) * ahead + Math.cos(face) * left, z + Math.cos(face) * ahead - Math.sin(face) * left];

/** A moment of driving. `ahead` and `left` are the wishes of the driver, -1 to 1; `free` puts a point out of what stands in its way. */
export function drive(r: Riding, kind: RideKind, ahead: number, left: number, dt: number, free: (x: number, z: number) => [number, number]): Riding {
  const h = HABITS[kind]; let { x, z, face, v } = r;
  const most = v >= 0 ? h.most : h.back;
  if (ahead && (Math.abs(v) < 0.05 || Math.sign(ahead) === Math.sign(v))) { const to = (ahead > 0 ? h.most : h.back) * ahead; if (Math.abs(v) < Math.abs(to)) v += Math.sign(to) * h.gain * dt * (1 - 0.6 * Math.abs(v) / most); else v += Math.sign(to - v) * h.roll * dt; }
  else { const less = (ahead ? h.brake * Math.abs(ahead) : h.roll) * dt; v = Math.abs(v) <= less ? 0 : v - Math.sign(v) * less; }
  // Standing it does not turn, fast it turns in a wider bend.
  face += left * h.turn * Math.max(-1, Math.min(1, v / 2.6)) / (1 + Math.max(0, Math.abs(v) - 5) / 11) * dt;
  x += Math.sin(face) * v * dt; z += Math.cos(face) * v * dt;
  // Pushed out where a corner touches something; what goes against the way it drives is lost speed.
  let px = 0, pz = 0;
  for (const [l, a] of h.rim) { const [cx, cz] = off(x + px, z + pz, face, h.mid[0] + l, h.mid[1] + a), [fx, fz] = free(cx, cz); px += fx - cx; pz += fz - cz; }
  if (px || pz) { x += px; z += pz; const lost = (px * Math.sin(face) + pz * Math.cos(face)) / dt; if (lost * v < 0) v = Math.abs(lost) >= Math.abs(v) ? 0 : v + lost; }
  return { x, z, face, v };
}

/** Where they stand when nobody drives them: along the streets, out of the way of the doors, each far from the others; the first not far from the square, so that one is found soon. */
export function parked(c: City): Riding[] {
  const spots: Riding[] = [], doors = allDoors(c), fits = (r: Riding, kind: RideKind) => {
    const h = HABITS[kind], [mx, mz] = off(r.x, r.z, r.face, ...h.mid);
    if (Math.hypot(mx, mz) < SQUARE + 2 || Math.hypot(mx - c.start.x, mz - c.start.z) < 12 || Math.hypot(mx, mz) > c.edge - 4) return false;
    if (doors.some((d) => Math.hypot(d.sx - mx, d.sz - mz) < 3.4) || c.portals.some((d) => Math.hypot(d.x - mx, d.z - mz) < 14) || c.buildings.some((b) => fromHouse(b, mx, mz) < 1.4)) return false;
    return h.rim.every(([l, a]) => { const [x, z] = off(mx, mz, r.face, l, a), [fx, fz] = settle(c, x, z); return Math.hypot(fx - x, fz - z) < 0.01; });
  };
  RIDES.forEach((kind, n) => {
    let best: Riding | null = null, worth = -Infinity;
    for (const line of c.streets) for (let i = 2; i < line.length - 1; i += 2) for (const side of [1, -1]) {
      const [px, pz] = line[i], [qx, qz] = line[i + 1], l = Math.hypot(qx - px, qz - pz) || 1, by = (kind === 'car' ? STREET - 0.5 : STREET - 0.2) * side, face = Math.atan2(qx - px, qz - pz) + (side > 0 ? 0 : Math.PI);
      // The middle of it stands at the side of the street.
      const h = HABITS[kind], [mx, mz] = [px - (qz - pz) / l * by, pz + (qx - px) / l * by], [x, z] = off(mx, mz, face, -h.mid[0], -h.mid[1]), r = { x, z, face, v: 0 };
      if (fromStreet(c, mx, mz) < Math.abs(by) - 0.25 || !fits(r, kind)) continue;
      const w = n ? Math.min(...spots.map((s) => Math.hypot(s.x - x, s.z - z))) : -Math.hypot(x - c.start.x, z - c.start.z);
      if (w > worth) { worth = w; best = r; }
    }
    // A village too small for all of them has the rest on its meadow.
    spots.push(best ?? { x: Math.sin(n * 1.3 + 2) * (c.edge - 6), z: Math.cos(n * 1.3 + 2) * (c.edge - 6), face: n, v: 0 });
  });
  return spots;
}

/** Out of the way of what stands parked: a car is two circles, a scooter one. */
export function round(rides: { kind: RideKind; x: number; z: number; face: number }[], x: number, z: number): [number, number] {
  for (const r of rides) {
    if (Math.abs(r.x - x) > 4 || Math.abs(r.z - z) > 4) continue;
    const { mid: [ml, ma] } = HABITS[r.kind], car = r.kind === 'car';
    for (const a of car ? [0.8, 0, -0.8] : [0]) {
      const [cx, cz] = off(r.x, r.z, r.face, ml, ma + a), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), most = car ? 1.05 : 0.5;
      // A little sideways, so that walking straight at it leads past it.
      if (d < most) { const k = most / (d || 1), cs = Math.cos(0.06), sn = Math.sin(0.06), ux = (dx || 0.01) * k, uz = dz * k; x = cx + ux * cs - uz * sn; z = cz + ux * sn + uz * cs; }
    }
  }
  return [x, z];
}
