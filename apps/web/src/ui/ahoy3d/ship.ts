// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, BufferGeometry, Group, Mesh } from 'three';
import { TAU } from './paint';
import { CylinderGeometry, SphereGeometry, TorusGeometry, Kit, hang, lathe, put, sheet, tube, type P3 } from './bits';
import type { Stuff } from './stuff';

/** The lines of the ship: x to the bow, y up, z to starboard. `s` runs from the stern (0) to the bow (1). */
const X0 = -10.5, X1 = 13, xOf = (s: number) => X0 + (X1 - X0) * s;
const wide = (s: number) => 6.1 * Math.min(1, 0.78 + s * 0.75) * Math.max(0.02, 1 - Math.max(0, (s - 0.42) / 0.58) ** 2.3);
const rail = (s: number) => 5.6 + 1.5 * (1 - s) ** 5 + 3.6 * Math.max(0, (s - 0.45) / 0.55) ** 2.4;
export const DECK = 3.4;
const side = (s: number, u: number, z: 1 | -1, inset = 0): P3 => { const low = -2.4 + 3 * Math.max(0, (s - 0.7) / 0.3) ** 2, y = low + (rail(s) - low) * u, w = Math.max(0, wide(s) * (1 - Math.max(0, 1 - u) ** 2.6 * 0.72) - inset); return [xOf(s) - (1 - u) * Math.max(0, s - 0.6) * 9, y, z * w]; };

/** Everything of a ship that does not move by itself. The player's own has no mast: it would hide the aim. */
export function buildShip(m: Stuff, i: number, own: boolean) {
  const k = new Kit(), NS = 26;
  for (const z of [1, -1] as const) {
    const flip = (g: BufferGeometry) => { if (z > 0) { const a = g.index!; for (let q = 0; q < a.count; q += 3) { const t = a.getX(q); a.setX(q, a.getX(q + 1)); a.setX(q + 1, t); } g.computeVertexNormals(); } return g; };
    k.add(m.hull, flip(sheet(NS, 9, (s, u) => side(s, u, z), (s, u) => [s * 1.7, u * 0.95])));
    // The inner side of the bulwark, and a strake in the pirate's colour with golden mouldings.
    k.add(m.deck, flip(sheet(NS, 2, (s, u) => { const p = side(s, 1, z, 0.55); return [p[0], rail(s) + (DECK - rail(s)) * u, p[2]]; }, (s, u) => [s * 2, u * 0.4])));
    const strake = (u0: number, u1: number, out: number) => flip(sheet(NS, 2, (s, u) => side(s, u0 + (u1 - u0) * u, z, -out)));
    k.add(m.coat[i], strake(0.7, 0.86, 0.12));
    const along = (u: number, r: number, out: number, to = 0.985) => tube(Array.from({ length: 13 }, (_, q): P3 => side(q / 12 * to, u, z, -out)), r, 44, 7);
    k.add(m.gold, along(0.69, 0.16, 0.12), along(0.87, 0.2, 0.14)); k.add(m.timber, along(1, 0.52, -0.2)); k.add(m.gold, along(1.075, 0.17, -0.2));
    // Round windows with golden rims, and ropes that hang along the side.
    for (const s of [0.22, 0.38, 0.54]) { const p = side(s, 0.5, z, -0.05), tilt: P3 = [z * -0.22, s > 0.5 ? z * 0.2 : 0, 0]; k.add(m.gold, put(new TorusGeometry(0.85, 0.24, 8, 20), p, tilt)); k.add(m.night, put(new SphereGeometry(0.8, 14, 8), p, tilt, [1, 1, 0.3])); }
    const pegs = [0.12, 0.3, 0.48, 0.66]; for (let q = 0; q < 3; q++) k.add(m.rope, hang(side(pegs[q], 0.93, z, -0.5), side(pegs[q + 1], 0.93, z, -0.5), 1.2, 0.2)); for (const s of pegs) k.add(m.gold, put(new SphereGeometry(0.36, 10, 8), side(s, 0.93, z, -0.42)));
    // Curls at the bow and the stern.
    const curl = (x: number, y: number, r: number, d: number, zz: number) => tube(Array.from({ length: 22 }, (_, q): P3 => { const a = q / 21 * TAU * 1.35, rr = r * (1 - q / 21 * 0.78); return [x + d * (Math.sin(a) * rr), y + r - Math.cos(a) * rr, zz]; }), 0.36, 44, 7);
    k.add(m.gold, curl(X0 - 0.3, rail(0) - 0.1, 1.35, -1, z * wide(0) * 0.96)); if (z > 0) k.add(m.gold, curl(X1 - 0.3, rail(1) - 0.5, 1.5, 1, 0));
  }
  // The stern: planks, two warm windows, a rudder.
  k.add(m.hull, sheet(8, 9, (a, u) => { const q = own ? u * 0.62 : u, w = side(0, q, 1)[2]; return [X0, side(0, q, 1)[1], w * (1 - a * 2)]; }, (a, u) => [a * 0.6, u]));
  for (const z of [-2.1, 2.1]) { k.add(m.glass, put(new BoxGeometry(0.3, 2.5, 2.3), [X0 - 0.12, own ? 1.2 : 4.1, z])); k.add(m.gold, ...[tube([[X0 - 0.25, 3, z - 1.25], [X0 - 0.25, 5.1, z - 1.25], [X0 - 0.25, 6, z], [X0 - 0.25, 5.1, z + 1.25], [X0 - 0.25, 3, z + 1.25]], 0.18, 30, 6, true), put(new BoxGeometry(0.2, 2.8, 0.16), [X0 - 0.3, 4.4, z]), put(new BoxGeometry(0.2, 0.16, 2.4), [X0 - 0.3, 4.3, z])].map((g) => g.translate(0, own ? -3 : 0, 0))); }
  k.add(m.gold, put(new BoxGeometry(0.5, 0.45, 9.2), [X0 - 0.15, own ? -0.6 : 2.3, 0]), put(new BoxGeometry(0.5, own ? 0.3 : 0.5, 9.4), [X0 - 0.1, own ? DECK + 0.5 : rail(0) - 0.1, 0])); k.add(m.dark, put(new BoxGeometry(1.8, 5.4, 0.6), [X0 - 0.9, 0, 0]));
  k.add(m.deck, sheet(24, 2, (s, v) => [xOf(s * 0.97), DECK + 0.02 + 0.25 * (1 - (v * 2 - 1) ** 2), (wide(s * 0.97) - 0.4) * (v * 2 - 1)], (s, v) => [s * 1.8, v * 0.9]));
  // Bollards with coiled rope, a barrel, balls, a chest, a lantern.
  const bollard = (s: number, z: number) => { const p = side(s, 1, z > 0 ? 1 : -1, 0.3); k.add(m.timber, put(lathe([[0, 0], [0.75, 0], [0.62, 0.5], [0.62, 1.7], [0.95, 1.9], [0.95, 2.3], [0.6, 2.6], [0, 2.65]], 14), [p[0], p[1] - 0.2, p[2]])); for (let q = 0; q < 3; q++) k.add(m.rope, put(new TorusGeometry(0.78, 0.2, 6, 16), [p[0], p[1] + 0.5 + q * 0.36, p[2]], [Math.PI / 2, 0, 0])); };
  if (own) { bollard(0.4, 1); bollard(0.4, -1); bollard(0.6, 1); bollard(0.6, -1); }
  const barrel: P3 = [1.6, DECK, -3.5]; k.add(m.hull, put(lathe([[0, 0], [1.1, 0], [1.42, 1.5], [1.1, 3], [0, 3]], 16), barrel)); for (const y of [0.7, 2.3]) k.add(m.iron, put(new TorusGeometry(1.32, 0.13, 6, 20), [barrel[0], barrel[1] + y, barrel[2]], [Math.PI / 2, 0, 0]));
  for (const p of [[3.4, 0.7, 3.1], [2, 0.7, 3.1], [2.7, 0.7, 4], [2.7, 1.8, 3.4]] as P3[]) k.add(m.iron, put(new SphereGeometry(0.75, 14, 10), [p[0], DECK + p[1], p[2]]));
  k.add(m.leather, put(new BoxGeometry(2.4, 1.6, 3), [-1.4, DECK + 0.9, 3.4])); k.add(m.gold, put(new BoxGeometry(2.5, 0.25, 3.1), [-1.4, DECK + 1.6, 3.4]), ...[[-0.6, 2.7], [-1.6, 3.3], [-1.1, 4.1], [-2, 2.8], [-1.9, 4], [-1.3, 3.3]].map(([x, z], q) => put(new CylinderGeometry(0.45, 0.45, 0.16, 12), [x, DECK + 1.95 + (q % 3) * 0.12, z], [0.4 * q, 0, 0.5]))); 
  if (!own) { const lz = -wide(0) * 0.8, ly = rail(0) + 0.4; k.add(m.iron, put(new CylinderGeometry(0.14, 0.14, 2.2, 6), [X0 + 0.3, ly + 0.8, lz]), put(new CylinderGeometry(0.1, 0.8, 0.7, 8), [X0 + 0.3, ly + 4, lz])); k.add(m.glass, put(new CylinderGeometry(0.65, 0.5, 1.6, 8), [X0 + 0.3, ly + 2.8, lz])); }

  const all = new Group(), body = k.build(); all.add(body);
  let sailMesh: Mesh | undefined, bare: Float32Array | undefined; const flags: Mesh[] = [], holes: Mesh[] = [];
  const banner = (mat: Stuff['sign'][number], x: number, y: number, z: number, w: number, h: number) => { const f = new Mesh(sheet(12, 4, (u, v) => [-u * w, -v * h, 0], (u, v) => [u, 1 - v]), mat); f.position.set(x, y, z); f.castShadow = true; all.add(f); flags.push(f); f.userData.w = w; return f; };
  if (own) {
    // The flag stands at the stern, on a golden staff beside the pirate.
    const s = new Kit(); s.add(m.timber, put(new CylinderGeometry(0.34, 0.4, 10, 12), [-7.6, DECK + 5, 5.1])); for (const [y, r] of [[0.4, 0.75], [4.4, 0.55], [9, 0.55]]) s.add(m.gold, put(lathe([[0, -0.45], [r, -0.35], [r * 0.8, 0], [r, 0.35], [0, 0.45]], 14), [-7.6, DECK + y, 5.1])); s.add(m.gold, put(new SphereGeometry(0.72, 16, 12), [-7.6, DECK + 10.5, 5.1])); all.add(s.build());
    const f = banner(m.sign[i], -7.6, DECK + 9.4, 5.3, 6.6, 4.4); f.rotation.y = 1.95;
  } else {
    const s = new Kit(), mx = 1.2; s.add(m.timber, put(new CylinderGeometry(0.42, 0.62, 19, 12), [mx, DECK + 9.5, 0]), put(new CylinderGeometry(0.42, 0.42, 14.4, 12), [mx + 0.6, 19.4, 0], [Math.PI / 2, 0, 0]), put(new CylinderGeometry(0.34, 0.34, 13.4, 10), [mx + 0.6, 9.3, 0], [Math.PI / 2, 0, 0]), put(lathe([[0, 0], [1.1, 0], [1.75, 1.6], [1.5, 1.6], [1, 0.3], [0, 0.3]], 16), [mx, 20.4, 0]));
    for (const z of [-7.2, 7.2]) s.add(m.gold, put(new SphereGeometry(0.62, 12, 10), [mx + 0.6, 19.4, z])); for (const z of [-6.7, 6.7]) s.add(m.gold, put(new SphereGeometry(0.5, 12, 10), [mx + 0.6, 9.3, z])); s.add(m.gold, put(new TorusGeometry(1.65, 0.17, 6, 20), [mx, 22, 0], [Math.PI / 2, 0, 0]), put(new SphereGeometry(0.62, 12, 10), [mx, 23.6, 0]), put(new SphereGeometry(0.4, 10, 8), [18.2, 12.2, 0]));
    s.add(m.timber, tube([[10, 7.8, 0], [18, 12, 0]], 0.36, 6, 8));
    for (const z of [1, -1]) { for (const x of [-4.4, -2.2, 0]) s.add(m.rope, tube([[x, rail(0.35), z * 5.8], [mx, 19.8, 0]], 0.11, 2, 4)); for (const u of [0.18, 0.36, 0.54]) s.add(m.rope, tube([[-4.4 + 5.6 * u, 5.6 + 14.2 * u, z * 5.8 * (1 - u)], [1.2 * u, 5.6 + 14.2 * u, z * 5.8 * (1 - u)]], 0.09, 2, 4)); }
    s.add(m.rope, tube([[18, 12, 0], [mx, 20, 0]], 0.1, 2, 4), tube([[X0 + 0.4, rail(0), 0], [mx, 20, 0]], 0.1, 2, 4)); all.add(s.build());
    const g = sheet(14, 10, (u, v) => [0, 19.2 - v * 9.8, (u - 0.5) * (12.6 - v * 0.4)], (u, v) => [u, 1 - v]); bare = Float32Array.from(g.attributes.position.array); sailMesh = new Mesh(g, m.sail[i]); sailMesh.position.x = mx + 0.9; sailMesh.castShadow = sailMesh.receiveShadow = true; all.add(sailMesh);
    banner(m.plain[i], mx, 23.2, 0, 5.4, 2.8);
    for (const [y, z] of [[12.4, -4.2], [16.6, 3.9]]) { const h = new Mesh(put(new CylinderGeometry(1.25, 1.25, 0.1, 7), [0, 0, 0], [0, 0, Math.PI / 2]), m.night); h.position.set(mx + 3.6, y, z); h.visible = false; all.add(h); holes.push(h); }
  }
  // The gun: a cast barrel with golden bands on a wooden carriage. It has a material of its own, because it glows while the fuse burns.
  const barrelM = m.iron.clone(), gun = new Group(), lie: P3 = [0, 0, -Math.PI / 2], g1 = new Kit(), g2 = new Kit();
  g1.add(barrelM, put(lathe([[0, -1.6], [0.5, -1.5], [0.62, -1.1], [1.5, -0.6], [1.85, 0.2], [1.8, 2.4], [1.55, 5.6], [1.5, 7.2], [1.95, 7.9], [2.05, 8.6], [1.75, 9], [1.25, 9], [1.2, 6], [0, 6]], 28), [0, 0, 0], lie)); g1.add(m.hole, put(new CylinderGeometry(1.24, 1.24, 0.1, 22), [8, 0, 0], lie)); g1.add(m.gold, ...[[0.4, 1.86, 0.3], [2.9, 1.74, 0.24], [5.7, 1.56, 0.24], [8.5, 1.98, 0.2]].map(([x, r, t]) => put(new TorusGeometry(r, t, 8, 28), [x, 0, 0], [0, Math.PI / 2, 0])), put(new SphereGeometry(0.62, 12, 10), [-1.7, 0, 0]));
  g2.add(m.hull, put(new BoxGeometry(6, 1.6, 0.7), [5.6, DECK + 1.7, 1.6], [0, 0, 0.12]), put(new BoxGeometry(6, 1.6, 0.7), [5.6, DECK + 1.7, -1.6], [0, 0, 0.12]), put(new BoxGeometry(1, 0.6, 4.6), [7.6, DECK + 0.9, 0])); for (const x of [3.6, 7.6]) for (const z of [-2.35, 2.35]) { g2.add(m.timber, put(new CylinderGeometry(1, 1, 0.6, 16), [x, DECK + 1, z], [Math.PI / 2, 0, 0])); g2.add(m.gold, put(new CylinderGeometry(0.34, 0.34, 0.72, 10), [x, DECK + 1, z], [Math.PI / 2, 0, 0])); }
  gun.add(g1.build()); gun.position.set(4.4, DECK + 4, 0); gun.rotation.z = own ? 0.34 : 0.22; all.add(g2.build(), gun);
  return {
    all, gun, barrel: barrelM, holes, foot: [-5.6, DECK + 0.2, own ? -0.4 : 0] as P3,
    /** Wind in the sail and the flags. */
    blow(t: number, v: number) {
      if (sailMesh && bare) { const p = sailMesh.geometry.attributes.position, belly = 1.5 + 2.3 * Math.min(1, v / 50); for (let q = 0; q < p.count; q++) { const y = bare[q * 3 + 1], z = bare[q * 3 + 2], a = Math.cos(z / 13 * Math.PI) * Math.sin(Math.min(1, (19.4 - y) / 9.8 * 0.86 + 0.06) * Math.PI); p.setX(q, belly * a + Math.sin(t * 3 + z * 0.6 + y * 0.4 + i) * 0.14); } p.needsUpdate = true; sailMesh.geometry.computeVertexNormals(); }
      for (const f of flags) { const p = f.geometry.attributes.position; for (let q = 0; q < p.count; q++) { const u = -p.getX(q) / f.userData.w; p.setZ(q, Math.sin(t * 5.5 - u * 5 + i) * 0.75 * u); } p.needsUpdate = true; f.geometry.computeVertexNormals(); }
    },
    flags,
  };
}
export type ShipModel = ReturnType<typeof buildShip>;
